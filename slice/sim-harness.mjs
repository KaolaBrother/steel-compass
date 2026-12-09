import { BOSS_DUELS, DIRECTIONS, createSlice, stepSlice } from "./game-slice.mjs";
import { ENCOUNTERS } from "./encounters.mjs";
import { GRID, STAGES, TILE_RULES, cellCenter } from "./stage-layouts.mjs";
import { canSee } from "./ai/perception.mjs";
import { createBrain, createSquad, fireSquad, inRearArc, roleOf, rolesOf, thinkSquad } from "./ai/roles.mjs";
import { createNavigator, navigate } from "./ai/steering.mjs";
import { compileArena, navCellIndex } from "./arena/compile.mjs";
import { PROVING_GROUND } from "./arenas/proving-ground.mjs";
import { armTank, createBallistics, createShellState, fireShell, stepShells } from "./ballistics.mjs";
import { createSeededRng } from "./bomber-pass.mjs";
import { createFireControl, stepFireControl } from "./fire-control.mjs";
import { pointInPolygon } from "./geom.mjs";
import { createTank, stepTanks } from "./kinematics.mjs";
import { createPlanner } from "./nav.mjs";
import { FIRE, SIM as STEP, STALL, TANK, TOKENS, UNITS } from "./tuning.mjs";

export const SIM = Object.freeze({
  seconds: 300,
  idleSeconds: 600,
  dt: 1 / 30,
  seeds: 20,
  tableSeeds: 50,
  seedStep: 7919,
  bottomThirdY: 4.0,
  defenderCells: 3,
  laneHalf: 0.9,
  dodgeRange: 9,
  pickupReach: 6,
  duelSeconds: 200,
});

export const BOTS = Object.freeze(["idle", "defender", "hunter"]);

const BOSS_STAGES = Object.freeze({ guard: 4, marshal: 7, crown: 10 });

const STEPS = Object.freeze([
  Object.freeze([0, -1, "up"]),
  Object.freeze([0, 1, "down"]),
  Object.freeze([-1, 0, "left"]),
  Object.freeze([1, 0, "right"]),
]);

function clampCell(value, size) {
  return Math.max(0, Math.min(size - 1, value));
}

function cellOf(x, y) {
  return {
    column: clampCell(Math.round((x - GRID.origin.x) / GRID.cellSize), GRID.columns),
    row: clampCell(Math.round((y - GRID.origin.y) / GRID.cellSize), GRID.rows),
  };
}

function inGrid(column, row) {
  return column >= 0 && row >= 0 && column < GRID.columns && row < GRID.rows;
}

function wallAt(slice, column, row) {
  const wall = slice.stage.walls.get(`${column},${row}`);
  return wall && wall.alive ? wall : null;
}

function walkable(slice, column, row) {
  if (!inGrid(column, row)) return false;
  const wall = wallAt(slice, column, row);
  return wall === null || TILE_RULES[wall.element]?.passable === true;
}

function steelBetween(slice, axis, from, to, offValue, half) {
  for (const wall of slice.stage.walls.values()) {
    if (!wall.alive || wall.element !== "steel") continue;
    const along = axis === "x" ? wall.x : wall.y;
    const off = axis === "x" ? wall.y : wall.x;
    if (along > Math.min(from, to) && along < Math.max(from, to) && Math.abs(off - offValue) <= half) {
      return true;
    }
  }
  return false;
}

export function raiderHasFireLine(slice, enemy, eagle) {
  const cell = cellOf(enemy.x, enemy.y);
  const laneHalf = GRID.cellSize / 2;
  if (cell.column === eagle.column) {
    return !steelBetween(slice, "y", enemy.y, eagle.y, eagle.x, laneHalf);
  }
  if (cell.row === eagle.row) {
    return !steelBetween(slice, "x", enemy.x, eagle.x, eagle.y, laneHalf);
  }
  return false;
}

function fortressCell(base, column, row) {
  return Math.abs(column - base.column) <= 1 && Math.abs(row - base.row) <= 1;
}

function laneTo(from, target) {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  if (Math.abs(dx) < SIM.laneHalf && Math.abs(dy) >= SIM.laneHalf) return dy < 0 ? "up" : "down";
  if (Math.abs(dy) < SIM.laneHalf && Math.abs(dx) >= SIM.laneHalf) return dx < 0 ? "left" : "right";
  return null;
}

function lineClear(slice, from, direction, target, keep) {
  const vector = DIRECTIONS[direction];
  const start = cellOf(from.x, from.y);
  const end = cellOf(target.x, target.y);
  let column = start.column;
  let row = start.row;
  for (let i = 0; i < GRID.columns + GRID.rows; i += 1) {
    column += vector.x;
    row += vector.y;
    if (!inGrid(column, row)) return false;
    if (column === end.column && row === end.row) return true;
    const wall = wallAt(slice, column, row);
    if (wall === null || TILE_RULES[wall.element]?.shotPasses) continue;
    if (wall.element !== "brick") return false;
    if (keep && keep(column, row)) return false;
  }
  return false;
}

function shotThreat(slice, player) {
  let best = null;
  for (const shot of slice.shots) {
    if (shot.faction !== "enemy") continue;
    const dx = player.x - shot.x;
    const dy = player.y - shot.y;
    const along = dx * shot.dx + dy * shot.dy;
    const across = Math.abs(dx * shot.dy - dy * shot.dx);
    if (along <= 0 || along > SIM.dodgeRange || across > SIM.laneHalf + 1.1) continue;
    if (best === null || along < best.along) best = { shot, along };
  }
  return best;
}

const dodgeChoice = new WeakMap();

function markThreat(slice, player) {
  for (const enemy of slice.enemies) {
    const attack = enemy.alive ? enemy.attack : null;
    if (!attack || (attack.stage !== "aim" && attack.stage !== "volley")) continue;
    if (attack.aim && Math.abs(player.x - attack.aim.x) <= 1.9 && Math.abs(player.y - attack.aim.y) <= 1.9) {
      return { attack, line: null, from: attack.aim };
    }
    const dir = attack.direction;
    if (dir) {
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const along = dx * dir.x + dy * dir.y;
      const across = Math.abs(dx * dir.y - dy * dir.x);
      if (along > -1 && across <= SIM.laneHalf + 1.1) return { attack, line: { x: enemy.x, y: enemy.y, dir }, from: enemy };
    }
  }
  return null;
}

function sidestep(slice, player, line, away) {
  const here = cellOf(player.x, player.y);
  let best = null;
  for (const [dc, dr, name] of STEPS) {
    if (!walkable(slice, here.column + dc, here.row + dr)) continue;
    const x = player.x + dc;
    const y = player.y + dr;
    const gain = line
      ? Math.abs((x - line.x) * line.dir.y - (y - line.y) * line.dir.x)
      : away ? (x - away.x) ** 2 + (y - away.y) ** 2 : 0;
    if (best === null || gain > best.gain) best = { name, gain };
  }
  return best?.name ?? null;
}

function aimAt(slice, direction) {
  if (slice.player.direction !== direction) return { direction };
  return slice.fireCooldown <= 0 ? { fire: true } : {};
}

function route(slice, goals, options = {}) {
  const player = slice.player;
  const start = cellOf(player.x, player.y);
  const startKey = start.row * GRID.columns + start.column;
  if (goals.has(startKey)) return { here: true };
  const blocked = new Set();
  for (const enemy of slice.enemies) {
    if (!enemy.alive) continue;
    const cell = cellOf(enemy.x, enemy.y);
    blocked.add(cell.row * GRID.columns + cell.column);
  }
  const cost = new Map([[startKey, 0]]);
  const first = new Map([[startKey, null]]);
  const frontier = [startKey];
  while (frontier.length > 0) {
    let pick = 0;
    for (let i = 1; i < frontier.length; i += 1) {
      if (cost.get(frontier[i]) < cost.get(frontier[pick])) pick = i;
    }
    const index = frontier.splice(pick, 1)[0];
    if (goals.has(index)) {
      const step = first.get(index);
      const column = step % GRID.columns;
      const row = (step - column) / GRID.columns;
      const wall = wallAt(slice, column, row);
      return { column, row, dig: wall !== null && wall.element === "brick", cost: cost.get(index) };
    }
    const column = index % GRID.columns;
    const row = (index - column) / GRID.columns;
    for (const [dc, dr] of STEPS) {
      const nc = column + dc;
      const nr = row + dr;
      if (!inGrid(nc, nr)) continue;
      const next = nr * GRID.columns + nc;
      const wall = wallAt(slice, nc, nr);
      let stepCost = 1;
      if (wall !== null && TILE_RULES[wall.element]?.passable !== true) {
        if (wall.element !== "brick" || !options.dig) continue;
        if (options.keep && options.keep(nc, nr)) continue;
        stepCost = 4;
      }
      if (blocked.has(next) && !goals.has(next)) stepCost += 3;
      const total = cost.get(index) + stepCost;
      if (cost.has(next) && cost.get(next) <= total) continue;
      cost.set(next, total);
      first.set(next, first.get(index) ?? next);
      if (!frontier.includes(next)) frontier.push(next);
    }
  }
  return null;
}

function steer(slice, step) {
  const player = slice.player;
  const here = cellOf(player.x, player.y);
  const centre = cellCenter(here.column, here.row);
  const goal = cellCenter(step.column, step.row);
  const name = step.column > here.column ? "right" : step.column < here.column ? "left" : step.row > here.row ? "down" : "up";
  if (name === "left" || name === "right") {
    if (Math.abs(player.y - centre.y) > 0.15) return { direction: player.y < centre.y ? "down" : "up" };
  } else if (Math.abs(player.x - centre.x) > 0.15) {
    return { direction: player.x < centre.x ? "right" : "left" };
  }
  if (step.dig) {
    if (player.direction !== name) return { direction: name };
    return slice.fireCooldown <= 0 ? { fire: true } : {};
  }
  if (Math.abs(player.x - goal.x) <= 0.05 && Math.abs(player.y - goal.y) <= 0.05) return {};
  return { direction: name };
}

function settle(slice) {
  const player = slice.player;
  const here = cellOf(player.x, player.y);
  const centre = cellCenter(here.column, here.row);
  if (Math.abs(player.x - centre.x) > 0.2) return { direction: player.x < centre.x ? "right" : "left" };
  if (Math.abs(player.y - centre.y) > 0.2) return { direction: player.y < centre.y ? "down" : "up" };
  return {};
}

function cellKey(column, row) {
  return row * GRID.columns + column;
}

function firingCells(slice, target, limit, guardBase) {
  const goals = new Set();
  const cell = cellOf(target.x, target.y);
  const facing = target.variant === "bulwark" && target.direction ? target.direction : null;
  for (const [dc, dr] of STEPS) {
    for (let d = 1; d <= limit; d += 1) {
      const column = cell.column + dc * d;
      const row = cell.row + dr * d;
      if (!inGrid(column, row)) break;
      const wall = wallAt(slice, column, row);
      if (wall !== null && !TILE_RULES[wall.element]?.shotPasses) break;
      if (d < 2 || !walkable(slice, column, row)) continue;
      if (facing && facing.x * dc + facing.y * dr > 0.5) continue;
      if (guardBase && !guardBase(column, row)) continue;
      goals.add(cellKey(column, row));
    }
  }
  return goals;
}

function laneShot(slice, keep) {
  const player = slice.player;
  let best = null;
  for (const enemy of slice.enemies) {
    if (!enemy.alive) continue;
    const direction = laneTo(player, enemy);
    if (direction === null) continue;
    if (!lineClear(slice, player, direction, enemy, keep)) continue;
    const front = enemy.variant === "bulwark" && enemy.direction
      ? -(enemy.direction.x * DIRECTIONS[direction].x + enemy.direction.y * DIRECTIONS[direction].y) > 0.5
      : false;
    const distance = Math.abs(enemy.x - player.x) + Math.abs(enemy.y - player.y);
    const score = distance + (front ? 20 : 0);
    if (best === null || score < best.score) best = { direction, score };
  }
  return best === null ? null : aimAt(slice, best.direction);
}

function face(slice, target) {
  const player = slice.player;
  const dx = target.x - player.x;
  const dy = target.y - player.y;
  const direction = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "left" : "right") : (dy < 0 ? "up" : "down");
  const here = cellOf(player.x, player.y);
  const centre = cellCenter(here.column, here.row);
  if (Math.abs(player.x - centre.x) > 0.4 || Math.abs(player.y - centre.y) > 0.4) return settle(slice);
  return player.direction === direction ? {} : { direction };
}

function evade(slice) {
  const player = slice.player;
  const threat = shotThreat(slice, player);
  if (threat !== null) {
    const back = threat.shot.dx > 0.5 ? "left" : threat.shot.dx < -0.5 ? "right" : threat.shot.dy > 0.5 ? "up" : threat.shot.dy < -0.5 ? "down" : null;
    if (back !== null && player.direction === back && slice.fireCooldown <= 0) return { fire: true };
    if (back !== null && slice.fireCooldown <= 0 && threat.along > 2.5) return { direction: back };
    if (threat.along < 6) {
      const direction = sidestep(slice, player, { x: threat.shot.x, y: threat.shot.y, dir: { x: threat.shot.dx, y: threat.shot.dy } }, null);
      if (direction !== null) return { direction };
    }
  }
  const mark = markThreat(slice, player);
  if (mark !== null) {
    const direction = dodgeChoice.get(mark.attack) ?? sidestep(slice, player, mark.line ?? null, mark.from);
    if (direction !== null) {
      dodgeChoice.set(mark.attack, direction);
      return { direction };
    }
  }
  return null;
}

function abilities(slice) {
  const alive = slice.enemies.filter((enemy) => enemy.alive).length;
  if (alive < 2) return {};
  if (slice.abilityCharges.missileStrike > 0 && slice.missileStrike === null) return { missileStrike: true };
  if (slice.abilityCharges.airSupport > 0 && slice.bomberPasses.length === 0) return { airSupport: true };
  return {};
}

function nearestBonus(slice, accept) {
  let best = null;
  for (const bonus of slice.bonuses) {
    if (bonus.collected) continue;
    const cell = cellOf(bonus.x, bonus.y);
    if (!accept(cell.column, cell.row)) continue;
    const distance = Math.abs(bonus.x - slice.player.x) + Math.abs(bonus.y - slice.player.y);
    if (distance > SIM.pickupReach * GRID.cellSize) continue;
    if (best === null || distance < best.distance) best = { cell, distance, bonus };
  }
  return best;
}

function collect(slice, found, keep) {
  const step = route(slice, new Set([cellKey(found.cell.column, found.cell.row)]), { dig: true, keep });
  if (step === null) return null;
  if (!step.here) return steer(slice, step);
  const dx = found.bonus.x - slice.player.x;
  const dy = found.bonus.y - slice.player.y;
  if (Math.abs(dx) >= Math.abs(dy)) return { direction: dx < 0 ? "left" : "right" };
  return { direction: dy < 0 ? "up" : "down" };
}

function duelBoss(slice) {
  return slice.enemies.find((enemy) => enemy.alive && enemy.duel) ?? null;
}

function withAbilities(slice, action) {
  return { ...abilities(slice), ...action };
}

function zoneCellNear(slice, target, near) {
  let best = null;
  for (let column = 0; column < GRID.columns; column += 1) {
    for (let row = 0; row < GRID.rows; row += 1) {
      if (!near(column, row) || !walkable(slice, column, row)) continue;
      const d = Math.abs(column - target.column) + Math.abs(row - target.row);
      if (best === null || d < best.d) best = { d, column, row };
    }
  }
  return best;
}

export function createDefenderBot(stage) {
  const eagle = stage.base;
  const near = (column, row) => Math.max(Math.abs(column - eagle.column), Math.abs(row - eagle.row)) <= SIM.defenderCells;
  const keep = (column, row) => fortressCell(eagle, column, row);
  const post = (column, row) => near(column, row) && !keep(column, row);
  const guard = { column: eagle.column, row: Math.max(0, eagle.row - 2) };
  return (slice) => {
    const player = slice.player;
    if (!player || player.active === false) return {};
    const dodge = evade(slice);
    if (dodge !== null) return withAbilities(slice, dodge);
    if (duelBoss(slice) !== null) return withAbilities(slice, windowBot(slice));
    const shot = laneShot(slice, keep);
    if (shot !== null) return withAbilities(slice, shot);
    const bonus = nearestBonus(slice, near);
    if (bonus !== null) {
      const action = collect(slice, bonus, keep);
      if (action !== null) return withAbilities(slice, action);
    }
    let threat = null;
    let threatDist = Infinity;
    for (const enemy of slice.enemies) {
      if (!enemy.alive) continue;
      const d = Math.hypot(enemy.x - eagle.x, enemy.y - eagle.y);
      if (d < threatDist) {
        threatDist = d;
        threat = enemy;
      }
    }
    let goals;
    if (threat !== null) {
      goals = firingCells(slice, threat, GRID.columns, post);
      if (goals.size === 0) {
        const best = zoneCellNear(slice, cellOf(threat.x, threat.y), post);
        if (best !== null) goals.add(cellKey(best.column, best.row));
      }
    } else {
      const best = zoneCellNear(slice, guard, post);
      goals = new Set(best === null ? [] : [cellKey(best.column, best.row)]);
    }
    const step = route(slice, goals, { dig: true, keep });
    if (step === null || step.here) return withAbilities(slice, threat === null ? settle(slice) : face(slice, threat));
    return withAbilities(slice, steer(slice, step));
  };
}

function hunt(slice, target, guardBase) {
  const goals = firingCells(slice, target, 6, null);
  const step = route(slice, goals, { dig: true, keep: guardBase });
  if (step === null || step.here) {
    const direction = laneTo(slice.player, target);
    if (direction !== null) return aimAt(slice, direction);
    return face(slice, target);
  }
  return steer(slice, step);
}

export function createHunterBot() {
  return (slice) => {
    const player = slice.player;
    if (!player || player.active === false) return {};
    const dodge = evade(slice);
    if (dodge !== null) return withAbilities(slice, dodge);
    if (duelBoss(slice) !== null) return withAbilities(slice, windowBot(slice));
    const shot = laneShot(slice, null);
    if (shot !== null) return withAbilities(slice, shot);
    const bonus = nearestBonus(slice, () => true);
    if (bonus !== null) {
      const action = collect(slice, bonus, null);
      if (action !== null) return withAbilities(slice, action);
    }
    let target = null;
    let best = Infinity;
    for (const enemy of slice.enemies) {
      if (!enemy.alive) continue;
      const d = Math.abs(enemy.x - player.x) + Math.abs(enemy.y - player.y);
      if (d < best) {
        best = d;
        target = enemy;
      }
    }
    if (target === null) return withAbilities(slice, settle(slice));
    return withAbilities(slice, hunt(slice, target, null));
  };
}

function botFor(mode, stage) {
  if (mode === "idle") return () => ({});
  if (mode === "defender") return createDefenderBot(stage);
  if (mode === "hunter") return createHunterBot(stage);
  return mode;
}

export function runStage(options = {}) {
  const level = options.level ?? 1;
  const stage = options.stage ?? STAGES.find((entry) => entry.level === level);
  if (!stage) throw new Error(`unknown stage level: ${level}`);
  const seed = options.seed ?? 1;
  const mode = options.player ?? "idle";
  const seconds = options.seconds ?? (mode === "idle" ? SIM.idleSeconds : SIM.seconds);
  const dt = options.dt ?? SIM.dt;
  const playerSpec = mode === "idle" ? { invincible: 1e9 } : (options.playerSpec ?? {});
  const bot = botFor(mode, stage);
  const slice = createSlice({
    stage,
    wave: { encounter: options.encounter ?? level },
    enemySeed: seed * SIM.seedStep,
    player: playerSpec,
  });
  const eagle = stage.base;
  const counts = {};
  const threatTimes = [];
  const raiders = new Map();
  let enemySeconds = 0;
  let bottomSeconds = 0;
  let gameOverCause = null;
  let clearTime = null;
  let bossIncoming = null;
  let duelTime = null;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps && slice.outcome === null; i += 1) {
    const action = bot(slice);
    const events = stepSlice(slice, action, dt);
    for (const event of events) {
      counts[event.type] = (counts[event.type] ?? 0) + 1;
      if (event.type === "eagle-threatened") threatTimes.push(event.at);
      if (event.type === "boss-incoming" && bossIncoming === null) bossIncoming = event.at;
      if (event.type === "boss-destroyed" && bossIncoming !== null && duelTime === null) duelTime = event.at - bossIncoming;
      if (event.type === "enemy-spawned") {
        const spawned = slice.enemies.find((enemy) => enemy.id === event.enemy);
        if (spawned && spawned.intent === "raid") {
          raiders.set(spawned.id, { enemy: spawned, intent: spawned.intent, destroyed: false });
        }
      }
      if (event.type === "enemy-destroyed") {
        const record = raiders.get(event.enemy);
        if (record) record.destroyed = true;
      }
      if (event.type === "game-over") gameOverCause = event.cause;
      if (event.type === "level-complete") clearTime = event.timeSeconds;
    }
    for (const enemy of slice.enemies) {
      if (!enemy.alive) continue;
      enemySeconds += dt;
      if (enemy.y >= SIM.bottomThirdY) bottomSeconds += dt;
      const record = raiders.get(enemy.id);
      if (record && !record.fireLine && raiderHasFireLine(slice, enemy, eagle)) {
        record.fireLine = true;
      }
    }
  }
  const eagleWall = [...slice.stage.walls.values()].find((wall) => wall.element === "eagle");
  const raiderList = [...raiders.values()].map((record) => ({
    id: record.enemy.id,
    intent: record.intent,
    destroyed: record.destroyed,
    satisfied: record.destroyed || record.fireLine === true || gameOverCause === "eagle",
  }));
  return {
    level,
    seed,
    player: typeof mode === "string" ? mode : "custom",
    outcome: slice.outcome,
    gameOverCause,
    eagleLost: gameOverCause === "eagle",
    lossTime: gameOverCause === "eagle" ? slice.time : null,
    cleared: slice.outcome === "level-complete",
    clearTime,
    duelTime,
    livesLost: slice.livesLost ?? 0,
    time: slice.time,
    enemySeconds,
    bottomSeconds,
    bottomThirdPct: enemySeconds > 0 ? bottomSeconds / enemySeconds : 0,
    threatTimes,
    threatCount: threatTimes.length,
    eagleAlive: eagleWall?.alive === true,
    raiders: raiderList,
    counts,
    slice,
  };
}

export function runSeedSet(options = {}) {
  const seeds = options.seeds ?? SIM.seeds;
  const runs = [];
  for (let seed = 1; seed <= seeds; seed += 1) {
    runs.push(runStage({ ...options, seed }));
  }
  return runs;
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export function summarize(runs) {
  const losses = runs.filter((run) => run.eagleLost);
  const clears = runs.filter((run) => run.cleared);
  const unsatisfied = runs.flatMap((run) => run.raiders.filter((raider) => !raider.satisfied));
  const gaps = [];
  for (const run of runs) {
    for (let i = 1; i < run.threatTimes.length; i += 1) {
      gaps.push(run.threatTimes[i] - run.threatTimes[i - 1]);
    }
  }
  const minutes = runs.reduce((sum, run) => sum + run.time, 0) / 60;
  return {
    runs: runs.length,
    lost: losses.length,
    lostPct: losses.length / runs.length,
    medianLoss: median(losses.map((run) => run.lossTime)),
    cleared: clears.length,
    clearedPct: clears.length / runs.length,
    medianClear: median(clears.map((run) => run.clearTime)),
    livesLost: runs.reduce((sum, run) => sum + run.livesLost, 0) / runs.length,
    livesOut: runs.filter((run) => run.gameOverCause === "lives").length,
    timeouts: runs.filter((run) => run.outcome === null).length,
    threatsPerMinute: minutes > 0 ? runs.reduce((sum, run) => sum + run.threatCount, 0) / minutes : 0,
    medianDuel: median(runs.filter((run) => run.duelTime !== null).map((run) => run.duelTime)),
    bottomThirdPct: runs.reduce((sum, run) => sum + run.bottomThirdPct, 0) / runs.length,
    threatStages: runs.filter((run) => run.threatCount > 0).length,
    minThreatGap: gaps.length > 0 ? Math.min(...gaps) : null,
    unsatisfiedRaiders: unsatisfied.length,
  };
}

function lineOpen(slice, ax, ay, bx, by) {
  for (const wall of slice.stage.walls.values()) {
    if (!wall.alive || wall.shotPasses) continue;
    if (Math.abs(ax - bx) < 0.01) {
      if (Math.abs(wall.x - ax) < 1.0 && wall.y > Math.min(ay, by) && wall.y < Math.max(ay, by)) return false;
    } else if (Math.abs(wall.y - ay) < 1.0 && wall.x > Math.min(ax, bx) && wall.x < Math.max(ax, bx)) {
      return false;
    }
  }
  return true;
}

function windowBot(slice) {
  const player = slice.player;
  const boss = duelBoss(slice);
  if (boss === null || player.active === false) return {};
  const dodge = evade(slice);
  if (dodge !== null) return dodge;
  const escorts = slice.enemies.filter((enemy) => enemy.alive && enemy.escort);
  for (const escort of escorts) {
    const direction = laneTo(player, escort);
    if (direction !== null && lineClear(slice, player, direction, escort, null)) return aimAt(slice, direction);
  }
  const window = boss.attack?.stage === "recover";
  const facing = laneTo(player, boss);
  if (window && facing !== null && lineOpen(slice, player.x, player.y, facing === "up" || facing === "down" ? player.x : boss.x, facing === "up" || facing === "down" ? boss.y : player.y)) {
    return aimAt(slice, facing);
  }
  const step = route(slice, firingCells(slice, boss, GRID.columns, null), { dig: true });
  if (step === null || step.here) return settle(slice);
  return steer(slice, step);
}

export function runDuel(encounter, options = {}) {
  const level = BOSS_STAGES[encounter];
  const stage = STAGES.find((entry) => entry.level === level);
  const dt = options.dt ?? SIM.dt;
  const slice = createSlice({
    stage,
    enemySeed: (options.seed ?? 1) * SIM.seedStep,
    wave: { encounter: level, remaining: 1 },
  });
  let incoming = null;
  for (let i = 0; i < (options.seconds ?? SIM.duelSeconds) / dt; i += 1) {
    slice.player.health = 3;
    slice.lives = 9;
    for (const wall of slice.stage.walls.values()) if (wall.element === "eagle") wall.health = 99;
    for (const event of stepSlice(slice, windowBot(slice), dt)) {
      if (event.type === "boss-incoming") incoming = event.at;
      if (event.type === "boss-destroyed") return { encounter, seed: options.seed ?? 1, time: event.at - incoming };
    }
    if (slice.outcome !== null) break;
  }
  return { encounter, seed: options.seed ?? 1, time: null };
}

export function bossEncounters() {
  return Object.keys(BOSS_DUELS).filter((key) => BOSS_STAGES[key] !== undefined);
}

export function balanceTable(options = {}) {
  const seeds = options.seeds ?? SIM.tableSeeds;
  const levels = options.levels ?? STAGES.map((stage) => stage.level);
  const rows = [];
  for (const level of levels) {
    const row = { level, par: ENCOUNTERS.find((entry) => entry.level === level)?.par ?? null };
    for (const bot of BOTS) row[bot] = summarize(runSeedSet({ level, player: bot, seeds }));
    rows.push(row);
  }
  const duels = {};
  for (const encounter of bossEncounters()) {
    const times = [];
    for (let seed = 1; seed <= (options.duelSeeds ?? 20); seed += 1) times.push(runDuel(encounter, { seed }).time);
    const won = times.filter((time) => time !== null);
    duels[encounter] = { runs: times.length, won: won.length, median: median(won), min: won.length ? Math.min(...won) : null, max: won.length ? Math.max(...won) : null };
  }
  return { seeds, rows, duels };
}

function fmt(value, digits = 0) {
  if (value === null || value === undefined) return "—";
  return value.toFixed(digits);
}

function pct(value) {
  return `${Math.round(value * 100)}%`;
}

export function formatBalanceTable(table) {
  const lines = [];
  lines.push(`seeds per stage per bot: ${table.seeds}`);
  lines.push("| stage | idle lost | idle median loss s | defender cleared | defender median clear s | par s | defender lives lost | defender threats/min | defender eagle lost | hunter eagle lost | hunter cleared |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|---|");
  for (const row of table.rows) {
    lines.push(`| ${row.level} | ${pct(row.idle.lostPct)} | ${fmt(row.idle.medianLoss)} | ${pct(row.defender.clearedPct)} | ${fmt(row.defender.medianClear)} | ${fmt(row.par)} | ${fmt(row.defender.livesLost, 2)} | ${fmt(row.defender.threatsPerMinute, 2)} | ${pct(row.defender.lostPct)} | ${pct(row.hunter.lostPct)} | ${pct(row.hunter.clearedPct)} |`);
  }
  lines.push("");
  lines.push("| boss | won | median duel s | min | max |");
  lines.push("|---|---|---|---|---|");
  for (const [encounter, duel] of Object.entries(table.duels)) {
    lines.push(`| ${encounter} | ${duel.won}/${duel.runs} | ${fmt(duel.median, 1)} | ${fmt(duel.min, 1)} | ${fmt(duel.max, 1)} |`);
  }
  return lines.join("\n");
}

export const ARENA_SIM = Object.freeze({
  seconds: 60,
  seeds: 200,
  enemies: 6,
  seedBase: 1,
  stallLimit: 4,
  flankWindow: 20,
  flankShare: 0.7,
  bulwarkCone: 25,
  bulwarkShare: 0.8,
  overlapSlack: 0.05,
  spawnSpread: 4,
  spawnGap: 2.4,
  guardRadius: 1.5,
  huntRadius: 8,
});

export const ARENA_BOTS = Object.freeze(["idle", "defender", "hunter"]);

const ARENA_ROSTER = Object.freeze(["basic", "power", "mortar", "rail", "armor", "sapper", "fast", "bulwark"]);
const GLINT_STEPS = Math.round(FIRE.glint / STEP.dt);
const BULWARK_COS = Math.cos((ARENA_SIM.bulwarkCone * Math.PI) / 180);
const compiledArenas = new WeakMap();

function compiledArena(spec) {
  let arena = compiledArenas.get(spec);
  if (!arena) {
    arena = compileArena(spec);
    compiledArenas.set(spec, arena);
  }
  return arena;
}

function arenaUnits(rng, count) {
  const units = ["fast", "bulwark"];
  while (units.length < count) units.push(ARENA_ROSTER[Math.floor(rng() * ARENA_ROSTER.length)]);
  return units.slice(0, count);
}

function spawnPoint(planner, rng, gate, placed) {
  const nav = planner.nav;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const x = gate[0] + (rng() * 2 - 1) * ARENA_SIM.spawnSpread;
    const y = gate[1] + (rng() * 2 - 1) * ARENA_SIM.spawnSpread;
    const i = navCellIndex(nav, x, y);
    if (i < 0 || nav.blocked[i] !== 0) continue;
    if (placed.some((p) => Math.hypot(p.x - x, p.y - y) < ARENA_SIM.spawnGap)) continue;
    return [x, y];
  }
  throw new Error(`no spawn point near ${gate}`);
}

function arenaBot(mode, planner, arena) {
  const navigator = createNavigator();
  const fc = createFireControl();
  if (mode === "idle") return { fc, act: () => ({ move: { x: 0, y: 0 }, aim: null, assist: false, fire: false }) };
  if (mode === "defender") {
    const b = arena.markers.beacon ?? arena.markers.start;
    const s = arena.markers.start;
    const guard = [b[0] + (s[0] - b[0]) * 0.5, b[1] + (s[1] - b[1]) * 0.5];
    const goal = { at: guard, radius: ARENA_SIM.guardRadius };
    return {
      fc,
      act: (sim) => {
        const move = navigate(planner, sim.world, navigator, sim.player, sim.tanks, goal, sim.time, sim.step, null);
        return { move: move ?? { x: 0, y: 0 }, aim: null, assist: false, fire: fc.target !== null };
      },
    };
  }
  if (mode === "hunter") {
    return {
      fc,
      act: (sim) => {
        let near = null;
        let best = Infinity;
        for (const t of sim.tanks) {
          if (t.faction === sim.player.faction || !(t.sp > 0)) continue;
          const d = Math.hypot(t.x - sim.player.x, t.y - sim.player.y);
          if (d < best) {
            best = d;
            near = t;
          }
        }
        const goal = near ? { at: [near.x, near.y], radius: ARENA_SIM.huntRadius } : null;
        const move = navigate(planner, sim.world, navigator, sim.player, sim.tanks, goal, sim.time, sim.step, null);
        return { move: move ?? { x: 0, y: 0 }, aim: null, assist: false, fire: fc.target !== null };
      },
    };
  }
  throw new Error(`unknown arena bot ${mode}`);
}

export function runArenaRound(options = {}) {
  const spec = options.arena ?? PROVING_GROUND;
  const arena = compiledArena(spec);
  const seed = options.seed ?? ARENA_SIM.seedBase;
  const count = options.enemies ?? ARENA_SIM.enemies;
  const seconds = options.seconds ?? ARENA_SIM.seconds;
  const rng = createSeededRng(seed);
  const planner = createPlanner(arena);
  const world = planner.world;
  const ctx = createBallistics(arena, world);
  const shells = createShellState();

  const heading = rng() * 2 * Math.PI;
  const [sx, sy] = arena.markers.start;
  const player = armTank(createTank(world, { id: 0, faction: "player", hull: UNITS.player.hull, x: sx, y: sy, fx: Math.cos(heading), fy: Math.sin(heading) }), "player");
  const tanks = [player];
  const brains = [];
  const gates = arena.markers.gates.map((g) => g.at);
  arenaUnits(rng, count).forEach((unit, k) => {
    const [x, y] = spawnPoint(planner, rng, gates[k % gates.length], tanks);
    const [px, py] = [player.x - x, player.y - y];
    const tank = armTank(createTank(world, { id: k + 1, faction: "enemy", hull: UNITS[unit].hull, x, y, fx: px, fy: py }), unit);
    tanks.push(tank);
    brains.push(createBrain(tank, roleOf(unit, Math.floor(rng() * rolesOf(unit).length)), rng));
  });
  if (options.lethal !== true) for (const t of tanks) t.invincible = Infinity;

  const squad = createSquad(arena, planner, { level: options.level ?? spec.level ?? 1, intel: player });
  const bot = arenaBot(options.bot ?? "idle", planner, arena);
  const visible = (a, b) => canSee(planner, a, b);
  const sim = { world, player, tanks, time: 0, step: 0 };
  const outline = arena.outline;
  const r2 = 2 * TANK.radius;

  const stall = brains.map((b) => ({ id: b.id, ax: 0, ay: 0, at: 0, max: 0 }));
  const glintAt = new Map();
  const m = {
    seed,
    bot: options.bot ?? "idle",
    units: tanks.slice(1).map((t, k) => `${t.unit}:${brains[k].role}`),
    maxStall: 0,
    stallId: null,
    outside: 0,
    maxOverlap: 0,
    overlapSteps: 0,
    tokenMax: 0,
    tokenOver: 0,
    specialOver: 0,
    specials: 0,
    glintOver: 0,
    flankAt: null,
    bulwarkEngaged: 0,
    bulwarkFacing: 0,
    enemyShots: 0,
    playerShots: 0,
    enemyHits: 0,
    playerHits: 0,
    stalls: 0,
    cap: squad.cap,
  };
  const steps = Math.round(seconds / STEP.dt);
  let specialUntil = -Infinity;
  for (let step = 0; step < steps; step += 1) {
    const time = step * STEP.dt;
    sim.time = time;
    sim.step = step;
    const events = [];
    const playerAction = bot.act(sim);
    const enemyActions = thinkSquad(squad, brains, tanks, player, time, step, events);
    const actions = tanks.map((t) => (t === player ? playerAction : enemyActions.get(t.id) ?? null));
    stepTanks(world, tanks, actions);

    if (stepFireControl(bot.fc, player, playerAction, { tanks, visible })) {
      fireShell(shells, player, events, { at: time });
      m.playerShots += 1;
    }
    const glintsBefore = events.length;
    for (const shooter of fireSquad(squad, brains, tanks, player, time, events)) {
      fireShell(shells, shooter, events, { at: time });
      m.enemyShots += 1;
      if (glintAt.get(shooter.id) !== step - GLINT_STEPS) m.glintOver += 1;
    }
    for (let e = glintsBefore; e < events.length; e += 1) {
      const ev = events[e];
      if (ev.type !== "barrel-glint") continue;
      glintAt.set(ev.owner, step);
      if (ev.target === player.id) {
        const p = brains.find((b) => b.id === ev.owner).perception;
        if (!(time - p.sightAt >= p.delay - 1e-9)) m.glintOver += 1;
      }
    }
    stepShells(ctx, shells, tanks, events, { at: time });

    for (const ev of events) {
      if (ev.type === "enemy-stalled") m.stalls += 1;
      else if (ev.type === "armour-hit") {
        if (ev.source === "enemy") m.enemyHits += 1;
        else m.playerHits += 1;
      }
    }
    for (const b of brains) {
      if (!b.special) continue;
      m.specials += 1;
      if (time < specialUntil - 1e-9) m.specialOver += 1;
      specialUntil = time + TOKENS.windup;
    }
    m.tokenMax = Math.max(m.tokenMax, squad.tokens.size);
    if (squad.tokens.size > squad.cap) m.tokenOver += 1;

    let stepOverlap = 0;
    for (let i = 0; i < tanks.length; i += 1) {
      const a = tanks[i];
      if (!pointInPolygon(outline, a.x, a.y)) m.outside += 1;
      for (let j = i + 1; j < tanks.length; j += 1) {
        const b = tanks[j];
        const o = r2 - Math.hypot(b.x - a.x, b.y - a.y);
        if (o > stepOverlap) stepOverlap = o;
      }
    }
    if (stepOverlap > m.maxOverlap) m.maxOverlap = stepOverlap;
    options.probe?.({ step, time, tanks, brains, squad, events, stepOverlap });
    if (stepOverlap > ARENA_SIM.overlapSlack) m.overlapSteps += 1;

    brains.forEach((b, k) => {
      const tank = tanks[k + 1];
      const s = stall[k];
      const moved = Math.hypot(tank.x - s.ax, tank.y - s.ay) >= STALL.progress;
      if (!b.navigator.wants || moved || step === 0) {
        s.ax = tank.x;
        s.ay = tank.y;
        s.at = time;
      } else if (time - s.at > s.max) {
        s.max = time - s.at;
        if (s.max > m.maxStall) {
          m.maxStall = s.max;
          m.stallId = b.id;
        }
      }
      if (b.role === "flanker" && m.flankAt === null && inRearArc(player, tank.x, tank.y) && visible(tank, player)) m.flankAt = time;
      if (b.role === "bulwark" && b.perception.sees) {
        m.bulwarkEngaged += 1;
        const dx = player.x - tank.x;
        const dy = player.y - tank.y;
        const l = Math.hypot(dx, dy);
        if (l > 0 && (tank.fx * dx + tank.fy * dy) / l >= BULWARK_COS) m.bulwarkFacing += 1;
      }
    });
  }
  m.bulwarkEngaged *= STEP.dt;
  m.bulwarkFacing *= STEP.dt;
  return m;
}

export function runArenaSweep(options = {}) {
  const seeds = options.seeds ?? ARENA_SIM.seeds;
  const base = options.seedBase ?? ARENA_SIM.seedBase;
  const bots = options.bots ?? ARENA_BOTS;
  const rows = [];
  for (const bot of bots) {
    const runs = [];
    for (let k = 0; k < seeds; k += 1) runs.push(runArenaRound({ ...options, bot, seed: base + k }));
    rows.push(summarizeArena(bot, runs));
  }
  return { seeds, enemies: options.enemies ?? ARENA_SIM.enemies, seconds: options.seconds ?? ARENA_SIM.seconds, rows };
}

export function summarizeArena(bot, runs) {
  const sum = (f) => runs.reduce((a, r) => a + f(r), 0);
  const worst = runs.reduce((w, r) => (r.maxStall > w.maxStall ? r : w), runs[0]);
  const flank = runs.filter((r) => r.flankAt !== null && r.flankAt <= ARENA_SIM.flankWindow).length;
  const engaged = sum((r) => r.bulwarkEngaged);
  return {
    bot,
    seeds: runs.length,
    maxStall: worst.maxStall,
    worstSeed: worst.seed,
    stalledSeeds: runs.filter((r) => r.maxStall > ARENA_SIM.stallLimit).map((r) => r.seed),
    outside: sum((r) => r.outside),
    maxOverlap: Math.max(...runs.map((r) => r.maxOverlap)),
    overlapSeeds: runs.filter((r) => r.overlapSteps > 0).map((r) => r.seed),
    tokenMax: Math.max(...runs.map((r) => r.tokenMax)),
    cap: runs[0].cap,
    tokenOver: sum((r) => r.tokenOver),
    specials: sum((r) => r.specials),
    specialOver: sum((r) => r.specialOver),
    glintOver: sum((r) => r.glintOver),
    flankShare: flank / runs.length,
    flankMissed: runs.filter((r) => r.flankAt === null || r.flankAt > ARENA_SIM.flankWindow).map((r) => r.seed),
    bulwarkShare: engaged > 0 ? sum((r) => r.bulwarkFacing) / engaged : null,
    bulwarkEngaged: engaged,
    stalls: sum((r) => r.stalls),
    enemyShots: sum((r) => r.enemyShots),
    enemyHits: sum((r) => r.enemyHits),
    playerShots: sum((r) => r.playerShots),
    playerHits: sum((r) => r.playerHits),
  };
}

function seedList(list) {
  if (list.length === 0) return "none";
  const head = list.slice(0, 12).join(" ");
  return list.length > 12 ? `${head} …(+${list.length - 12})` : head;
}

export function formatArenaSweep(table) {
  const lines = [`arena sweep: proving ground, ${table.seeds} seeds × ${table.enemies} enemies × ${table.seconds} s per bot`];
  lines.push("bot       | max stall s (seed) | >4 s | exits | max overlap m | tokens max/cap over | specials over | glint over | flank ≤20 s | bulwark facing | stall events | enemy shots/hits | player shots/hits");
  for (const r of table.rows) {
    lines.push(
      [
        r.bot.padEnd(9),
        `${r.maxStall.toFixed(2)} (${r.worstSeed})`.padEnd(18),
        String(r.stalledSeeds.length).padStart(4),
        String(r.outside).padStart(5),
        r.maxOverlap.toFixed(3).padStart(13),
        `${r.tokenMax}/${r.cap} ${r.tokenOver}`.padStart(19),
        `${r.specials} ${r.specialOver}`.padStart(13),
        String(r.glintOver).padStart(10),
        `${(r.flankShare * 100).toFixed(1)} %`.padStart(11),
        (r.bulwarkShare === null ? "-" : `${(r.bulwarkShare * 100).toFixed(1)} %`).padStart(14),
        String(r.stalls).padStart(12),
        `${r.enemyShots}/${r.enemyHits}`.padStart(16),
        `${r.playerShots}/${r.playerHits}`.padStart(17),
      ].join(" | "),
    );
  }
  for (const r of table.rows) {
    lines.push(`${r.bot}: seeds stalled > ${ARENA_SIM.stallLimit} s: ${seedList(r.stalledSeeds)}; overlap > ${ARENA_SIM.overlapSlack} m: ${seedList(r.overlapSeeds)}; flank missed: ${seedList(r.flankMissed)}`);
  }
  return lines.join("\n");
}
