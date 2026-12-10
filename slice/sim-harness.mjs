import { BOSS_DUELS, DIRECTIONS, createSlice, stepSlice } from "./game-slice.mjs";
import { ENCOUNTERS } from "./encounters.mjs";
import { GRID, STAGES, TILE_RULES, cellCenter } from "./stage-layouts.mjs";
import { canSee } from "./ai/perception.mjs";
import { createBrain, createSquad, fireSquad, inRearArc, roleOf, rolesOf, thinkSquad } from "./ai/roles.mjs";
import { createNavigator, faceMove, findPathAvoiding, navigate } from "./ai/steering.mjs";
import { compileArena, navCellIndex } from "./arena/compile.mjs";
import { PROVING_GROUND } from "./arenas/proving-ground.mjs";
import { armTank, createBallistics, createShellState, fireShell, stepShells } from "./ballistics.mjs";
import { createSeededRng } from "./bomber-pass.mjs";
import { createFireControl, stepFireControl } from "./fire-control.mjs";
import { pointInPolygon } from "./geom.mjs";
import { createTank, stepTanks, tierAt } from "./kinematics.mjs";
import { createPlanner, lineOfSight } from "./nav.mjs";
import { ARMOUR, CROWN, DRIVE, DUEL, FIRE, NAV_COST, OBJECTIVES, SIM as STEP, SPECIALS, STALL, TANK, TOKENS, UNITS } from "./tuning.mjs";
import { DUEL_SPECS } from "./duel.mjs";
import { CARDS } from "./upgrades.mjs";
import { evaluateMedals } from "./medals.mjs";
import { hitWarned } from "./objectives.mjs";
import { arenaHash } from "./arena-snapshot.mjs";
import { createArenaSlice, stepArenaSlice } from "./arena-slice.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";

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
  overlapSlack: 0.1,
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
  return { arena: options.arena?.name ?? null, seeds, enemies: options.enemies ?? ARENA_SIM.enemies, seconds: options.seconds ?? ARENA_SIM.seconds, rows };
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
  const lines = [`arena sweep: ${table.arena ?? "proving ground"}, ${table.seeds} seeds × ${table.enemies} enemies × ${table.seconds} s per bot`];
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

export const ARENA_STAGE_SIM = Object.freeze({
  seconds: 300,
  seeds: 50,
  seedBase: 1,
  guardShare: 0.5,
  supplyReach: 0.5,
  huntPicks: Object.freeze(["ap-core", "bank-shot", "fast-traverse"]),
  escortReach: 12,
  circleCos: -0.5,
  flankRange: 4,
  aimTolerance: 4,
  convoyGuard: 3,
  holdSlack: 1,
  clearProbe: 3,
  clearAhead: 9,
  padSlack: 0.5,
  markClear: 1,
  dodge: 1,
});

export const OBJECTIVE_BOTS = Object.freeze(["escort", "breach", "hold"]);
export const DUEL_BOTS = Object.freeze(["front"]);
export const STAGE_BOT = "stage";
export const DUEL_SIM = Object.freeze({ seeds: 50, seedBase: 1, seconds: 300, frontRange: 9, frontSlack: 1.5, bots: Object.freeze(["idle", "hunter", "front"]) });
export const CROWN_SIM = Object.freeze({ range: 7, lead: 0.6, gapSlack: 0.1, sweepMargin: 2.5, markMargin: 2.2, sternRange: 6.5 });
export const DUEL_EVENTS = Object.freeze(["boss-incoming", "duel-entrance-completed", "duel-phase-broken", "boss-phase-changed", "duel-finale-started", "boss-destroyed", "level-complete"]);

function duelTarget(state) {
  const duel = state.duel;
  if (!duel || duel.boss === null) return null;
  return state.enemies.find((t) => t.id === duel.boss && t.sp > 0) ?? null;
}

function frontAction(sim, navigator) {
  const { state, ctx } = sim;
  const p = state.player;
  const boss = duelTarget(state);
  if (!boss) return { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false };
  const goal = { at: [boss.x + boss.fx * DUEL_SIM.frontRange, boss.y + boss.fy * DUEL_SIM.frontRange], radius: DUEL_SIM.frontSlack };
  const move = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies], goal, state.time, state.step, null) ?? faceMove(p, boss.x - p.x, boss.y - p.y) ?? { x: 0, y: 0 };
  const { aim, aligned } = stageAim(p, boss);
  return { move, aim, assist: true, fire: aligned };
}

function stageGoal(mode, sim) {
  const { state, ctx } = sim;
  const drop = state.upgrades.drop;
  if (drop && drop.phase === "ground") return { at: [drop.x, drop.y], radius: ARENA_STAGE_SIM.supplyReach };
  const p = state.player;
  if (mode === "defender") {
    const s = ctx.compiled.markers.start;
    const b = ctx.compiled.markers.beacon ?? s;
    const k = ARENA_STAGE_SIM.guardShare;
    return { at: [b[0] + (s[0] - b[0]) * k, b[1] + (s[1] - b[1]) * k], radius: ARENA_SIM.guardRadius };
  }
  if (OBJECTIVE_BOTS.includes(mode) && state.objective && state.intermission === null) {
    const o = state.objective;
    if (o.kind === "hold") {
      const zone = o.zones[o.index];
      if (zone) return { at: zone.at, radius: ARENA_STAGE_SIM.holdSlack };
    }
    if (o.kind === "breach") {
      const s = state.strongpoints.find((t) => t.sp > 0);
      if (s) return { at: [s.x - s.fx * ARENA_STAGE_SIM.flankRange, s.y - s.fy * ARENA_STAGE_SIM.flankRange], radius: ARENA_SIM.guardRadius };
    }
    if (o.kind === "escort" && state.convoy && state.convoy.sp > 0) return { at: convoyGuardPoint(o), radius: ARENA_SIM.guardRadius };
  }
  const marked = state.objective.kind === "hunt" && state.objective.target !== null ? state.enemies.find((t) => t.id === state.objective.target) : null;
  let near = marked ?? null;
  if (!near) {
    let best = Infinity;
    for (const t of state.enemies) {
      const d = Math.hypot(t.x - p.x, t.y - p.y);
      if (d < best) {
        best = d;
        near = t;
      }
    }
  }
  if (near && !ctx.visible(p, near)) {
    const spot = firingSpot(sim, p, near);
    if (spot !== null) return { at: spot, radius: ARENA_SIM.guardRadius };
  }
  return near ? { at: [near.x, near.y], radius: ARENA_SIM.huntRadius } : null;
}

function pickFor(mode, state) {
  if ((mode !== "defender" && mode !== STAGE_BOT && !OBJECTIVE_BOTS.includes(mode)) || !state.objective) return 0;
  const cards = state.upgrades.drop.cards.map((i) => CARDS[i].id);
  for (const id of ARENA_STAGE_SIM.huntPicks) {
    const k = cards.indexOf(id);
    if (k >= 0) return k;
  }
  return 0;
}

function armourZone(target, x, y) {
  const dx = x - target.x;
  const dy = y - target.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 1e-9) return "front";
  const c = (dx * target.fx + dy * target.fy) / d;
  const arc = UNITS[target.unit]?.frontArc ?? ARMOUR.frontArc;
  if (c >= Math.cos((arc * Math.PI) / 180)) return "front";
  if (-c >= Math.cos((ARMOUR.rearArc * Math.PI) / 180)) return "rear";
  return "side";
}

function stageAim(p, target) {
  const dx = target.x - p.x;
  const dy = target.y - p.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  const aim = { x: Math.round((dx / d) * DRIVE.axisMax), y: Math.round((dy / d) * DRIVE.axisMax) };
  const aligned = (p.tx * dx + p.ty * dy) / d >= Math.cos((ARENA_STAGE_SIM.aimTolerance * Math.PI) / 180);
  return { aim, aligned };
}

function flankGoal(p, marked) {
  const dx = p.x - marked.x;
  const dy = p.y - marked.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  const side = dx * -marked.fy + dy * marked.fx >= 0 ? 1 : -1;
  const c = ARENA_STAGE_SIM.circleCos;
  const sn = Math.sqrt(1 - c * c) * side;
  const r = ARENA_STAGE_SIM.flankRange;
  const ux = dx / d;
  const uy = dy / d;
  return [marked.x + (ux * c - uy * sn) * r, marked.y + (ux * sn + uy * c) * r];
}

function nearestShooter(sim, p) {
  let near = null;
  let best = FIRE.range;
  for (const t of sim.state.enemies) {
    if (!(t.sp > 0) || !sim.ctx.visible(p, t)) continue;
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d < best) {
      best = d;
      near = t;
    }
  }
  return near;
}

function gunboatAction(sim, navigator, boat) {
  const { state, ctx } = sim;
  const p = state.player;
  let gun = null;
  let best = Infinity;
  ctx.compiled.props.forEach((q) => {
    if (q.kind !== "emplacement" || !q.crew || state.world.props[q.id].state !== "active") return;
    const d = Math.hypot(boat.x - q.at[0], boat.y - q.at[1]);
    if (d < best) {
      best = d;
      gun = q;
    }
  });
  const support = state.pickups.supportCharges > 0 && state.enemies.length >= 3;
  if (!gun) return { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false, support };
  const pad = ctx.props.emplacements[gun.id].pad;
  let goal = { at: pad, radius: ARENA_STAGE_SIM.padSlack };
  const mark = boat.mark;
  if (mark) {
    const reach = OBJECTIVES.gunboat.blast + ARENA_STAGE_SIM.markClear;
    const dx = p.x - mark.x;
    const dy = p.y - mark.y;
    const d = Math.hypot(dx, dy);
    if (d < reach || Math.hypot(pad[0] - mark.x, pad[1] - mark.y) < reach) {
      const ux = d > 1e-6 ? dx / d : 1;
      const uy = d > 1e-6 ? dy / d : 0;
      goal = { at: [mark.x + ux * (reach + 0.5), mark.y + uy * (reach + 0.5)], radius: ARENA_SIM.guardRadius };
    }
  }
  const move = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies], goal, state.time, state.step, null) ?? { x: 0, y: 0 };
  const shooter = nearestShooter(sim, p);
  if (!shooter) return { move, aim: null, assist: false, fire: false, support };
  const { aim, aligned } = stageAim(p, shooter);
  return { move, aim, assist: true, fire: aligned, support };
}

function crownGoal(p, boss) {
  const c = boss.crown;
  const a = c.attack;
  const dx = p.x - boss.x;
  const dy = p.y - boss.y;
  const d = Math.hypot(dx, dy) || 1;
  const m = c.mark;
  const md = m ? Math.hypot(p.x - m.x, p.y - m.y) : Infinity;
  if (md < m?.radius + CROWN_SIM.markMargin) {
    const [ux, uy] = md > 0.3 ? [(p.x - m.x) / md, (p.y - m.y) / md] : [-dy / d, dx / d];
    const r = m.radius + CROWN_SIM.markMargin + 1;
    return [m.x + ux * r, m.y + uy * r];
  }
  if (a && a.kind === "sweep" && d < CROWN.sweep.range + CROWN_SIM.sweepMargin) {
    const r = CROWN.sweep.range + CROWN_SIM.sweepMargin + 1;
    return [boss.x + (dx / d) * r, boss.y + (dy / d) * r];
  }
  if (boss.gap !== undefined) {
    const k = CROWN.collar.turn * (Math.PI / 180) * CROWN_SIM.lead;
    const gx = boss.gap.x * Math.cos(k) - boss.gap.y * Math.sin(k);
    const gy = boss.gap.y * Math.cos(k) + boss.gap.x * Math.sin(k);
    return [boss.x + gx * CROWN_SIM.range, boss.y + gy * CROWN_SIM.range];
  }
  if (boss.weak.side === 0) return [boss.x - boss.fx * CROWN_SIM.sternRange, boss.y - boss.fy * CROWN_SIM.sternRange];
  return flankGoal(p, boss);
}

function crownOpen(p, boss) {
  if (boss.gap !== undefined) {
    const dx = p.x - boss.x;
    const dy = p.y - boss.y;
    const d = Math.hypot(dx, dy) || 1;
    return boss.gap.multiplier > 0 && (dx * boss.gap.x + dy * boss.gap.y) / d >= boss.gap.cos + CROWN_SIM.gapSlack;
  }
  const zone = armourZone(boss, p.x, p.y);
  return boss.weak.side === 0 ? zone === "rear" : zone !== "front";
}

function huntAction(sim, navigator) {
  const { state, ctx } = sim;
  if (state.gunboat && state.gunboat.sp > 0) return gunboatAction(sim, navigator, state.gunboat);
  const p = state.player;
  const objective = state.objective;
  const marked = objective.target !== null ? state.enemies.find((t) => t.id === objective.target) : null;
  const tanks = [p, ...state.enemies];
  const bounces = (t) => ARMOUR.classes[t.armor]?.front === 0 && !(p.mods?.frontShift > 0);
  const front = (t) => bounces(t) && armourZone(t, p.x, p.y) === "front";
  let escort = null;
  let best = ARENA_STAGE_SIM.escortReach;
  for (const t of state.enemies) {
    if (t === marked || !ctx.visible(p, t)) continue;
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d < best) {
      best = d;
      escort = t;
    }
  }
  let goal = null;
  const crown = marked?.crown ? marked : null;
  if (crown) {
    goal = { at: crownGoal(p, crown), radius: ARENA_SIM.guardRadius };
  } else if (marked) {
    const at = flankGoal(p, marked);
    goal = { at, radius: ARENA_SIM.guardRadius };
  } else if (escort === null) {
    goal = stageGoal("hunter", sim);
  }
  const move = navigate(ctx.planner, ctx.world, navigator, p, tanks, goal, state.time, state.step, null) ?? { x: 0, y: 0 };
  const support = state.pickups.supportCharges > 0 && state.enemies.length >= 3;
  const target = escort ?? (marked && ctx.visible(p, marked) ? marked : null);
  if (crown && target === crown) {
    const { aim, aligned } = stageAim(p, crown);
    return { move, aim, assist: true, fire: aligned && crownOpen(p, crown), support };
  }
  if (!target) return { move, aim: null, assist: false, fire: state.playerFc.target !== null && !(state.playerFc.target === marked && front(marked)), support };
  const { aim, aligned } = stageAim(p, target);
  return { move, aim, assist: true, fire: aligned && !front(target), support };
}

function pathPoint(objective, along) {
  const path = objective.path;
  const d = Math.max(0, Math.min(objective.total, along));
  let leg = 0;
  while (leg + 1 < objective.cum.length && objective.cum[leg + 1] < d) leg += 1;
  const seg = objective.cum[leg + 1] - objective.cum[leg];
  const t = seg > 0 ? (d - objective.cum[leg]) / seg : 0;
  const x = path[leg][0] + (path[leg + 1][0] - path[leg][0]) * t;
  const y = path[leg][1] + (path[leg + 1][1] - path[leg][1]) * t;
  return [x, y];
}

function convoyGuardPoint(objective) {
  return pathPoint(objective, objective.distance - ARENA_STAGE_SIM.convoyGuard);
}

function escortAction(sim, navigator) {
  const { state, ctx } = sim;
  const p = state.player;
  const convoy = state.convoy;
  const support = state.pickups.supportCharges > 0 && state.enemies.length >= 3;
  if (!convoy || !(convoy.sp > 0)) return { move: { x: 0, y: 0 }, aim: null, assist: false, fire: state.playerFc.target !== null, support };
  let threat = null;
  let best = Infinity;
  const waiting = state.objective.waiting === true;
  for (const t of state.enemies) {
    if (!(t.sp > 0)) continue;
    const d = Math.hypot(t.x - convoy.x, t.y - convoy.y);
    const firing = canSee(ctx.planner, t, convoy);
    if (!ctx.visible(p, t) && !firing && d >= TANK.radius * 4) continue;
    if (d >= ARENA_STAGE_SIM.escortReach && !(waiting && firing)) continue;
    if (d < best) {
      best = d;
      threat = t;
    }
  }
  let goal = { at: threat ? flankGoal(p, threat) : convoyGuardPoint(state.objective), radius: ARENA_SIM.guardRadius };
  if (threat !== null && !ctx.visible(p, threat) && findPathAvoiding(ctx.planner, [p.x, p.y], goal.at, [], {}) === null) {
    const spot = firingSpot(sim, p, threat);
    if (spot !== null) goal = { at: spot, radius: ARENA_SIM.guardRadius };
  }
  const b = state.objective.blockedAt;
  const nav = ctx.planner.nav;
  const bi = b !== null ? navCellIndex(nav, b[0], b[1]) : -1;
  const bSafe = bi >= 0 && nav.blocked[bi] === 0 && nav.cost[bi] < Math.min(NAV_COST.molten, NAV_COST.danger);
  const nearB = b !== null && Math.hypot(p.x - b[0], p.y - b[1]) < ARENA_STAGE_SIM.clearProbe;
  const enemyB = b !== null && state.enemies.some((t) => t.sp > 0 && Math.hypot(t.x - b[0], t.y - b[1]) < 2 * TANK.radius + TANK.radius);
  const engaged = state.objective.waiting && b !== null && bSafe && (nearB || enemyB || navigator.escortSide !== 0 || navigator.escortAhead === true);
  if (engaged) {
    const px = -convoy.fy;
    const py = convoy.fx;
    const s = ARENA_STAGE_SIM.convoyGuard;
    const ahead = (p.x - convoy.x) * convoy.fx + (p.y - convoy.y) * convoy.fy > 0 && Math.hypot(p.x - b[0], p.y - b[1]) >= 2 * TANK.radius;
    const clearAt = pathPoint(state.objective, state.objective.distance + ARENA_STAGE_SIM.clearAhead);
    const ci = navCellIndex(ctx.planner.nav, clearAt[0], clearAt[1]);
    const clearSafe = ci >= 0 && ctx.planner.nav.blocked[ci] === 0 && ctx.planner.nav.cost[ci] < Math.min(NAV_COST.molten, NAV_COST.danger);
    if (ahead && clearSafe) {
      goal = { at: clearAt, radius: ARENA_SIM.guardRadius };
      navigator.escortAhead = true;
      navigator.escortSide = 0;
    } else {
      const spot = (side) => [convoy.x + px * side * s - convoy.fx * 1, convoy.y + py * side * s - convoy.fy * 1];
      const open = (at) => {
        const i = navCellIndex(ctx.planner.nav, at[0], at[1]);
        return i >= 0 && ctx.planner.nav.blocked[i] === 0;
      };
      if (navigator.escortSide && !open(spot(navigator.escortSide))) navigator.escortSide = 0;
      if (!navigator.escortSide) {
        const o1 = open(spot(1));
        const o2 = open(spot(-1));
        navigator.escortSide = o1 !== o2 ? (o1 ? 1 : -1) : (p.x - b[0]) * px + (p.y - b[1]) * py >= 0 ? 1 : -1;
      }
      goal = { at: spot(navigator.escortSide), radius: ARENA_SIM.guardRadius * 0.5 };
      navigator.escortAhead = false;
    }
  } else {
    navigator.escortSide = 0;
    navigator.escortAhead = false;
  }
  const move = navigate(ctx.planner, ctx.world, navigator, p, [p, convoy, ...state.enemies], goal, state.time, state.step, null);
  return { move: move ?? { x: 0, y: 0 }, aim: null, assist: false, fire: state.playerFc.target !== null, support };
}

function firingSpot(sim, p, threat) {
  const { ctx } = sim;
  const planner = ctx.planner;
  const nav = planner.nav;
  const ft = tierAt(ctx.world, threat.x, threat.y);
  const cand = [];
  for (const r of [6, 9, 12, 16, 20]) {
    for (let k = 0; k < 12; k += 1) {
      const a = (Math.PI * 2 * k) / 12;
      const x = threat.x + Math.cos(a) * r;
      const y = threat.y + Math.sin(a) * r;
      const i = navCellIndex(nav, x, y);
      if (i < 0 || nav.blocked[i] !== 0) continue;
      if (!lineOfSight(planner, x, y, tierAt(ctx.world, x, y), threat.x, threat.y, ft)) continue;
      cand.push([Math.hypot(x - p.x, y - p.y), x, y]);
    }
  }
  cand.sort((a, b) => a[0] - b[0]);
  for (const [, x, y] of cand.slice(0, 8)) {
    if (findPathAvoiding(planner, [p.x, p.y], [x, y], [], {}) !== null) return [x, y];
  }
  return null;
}

function screenedBy(p, t, cover) {
  const dx = t.x - p.x;
  const dy = t.y - p.y;
  const l2 = dx * dx + dy * dy || 1;
  for (const c of cover) {
    if (!(c.sp > 0)) continue;
    const k = Math.max(0, Math.min(1, ((c.x - p.x) * dx + (c.y - p.y) * dy) / l2));
    if (Math.hypot(p.x + dx * k - c.x, p.y + dy * k - c.y) < TANK.radius * 1.5) return c;
  }
  return null;
}

function breachAction(sim, navigator) {
  const { state, ctx } = sim;
  const p = state.player;
  let s = null;
  let best = Infinity;
  for (const t of state.strongpoints) {
    if (!(t.sp > 0)) continue;
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d < best) {
      best = d;
      s = t;
    }
  }
  if (!s) return { move: { x: 0, y: 0 }, aim: null, assist: false, fire: state.playerFc.target !== null, support: state.pickups.supportCharges > 0 && state.enemies.length >= 3 };
  let threat = null;
  let near = FIRE.range;
  for (const t of state.enemies) {
    if (!(t.sp > 0) || !ctx.visible(p, t)) continue;
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d < near) {
      near = d;
      threat = t;
    }
  }
  const screen = threat ? screenedBy(p, threat, state.strongpoints) : null;
  const r = ARENA_STAGE_SIM.flankRange;
  const tanks = [p, ...state.enemies, ...state.strongpoints];
  const ahead = (p.x - s.x) * s.fx + (p.y - s.y) * s.fy > 0;
  const rear = [s.x - s.fx * r, s.y - s.fy * r];
  let goal = { at: screen ? flankGoal(p, screen) : ahead ? flankGoal(p, s) : rear, radius: ARENA_SIM.guardRadius };
  let move = navigate(ctx.planner, ctx.world, navigator, p, tanks, goal, state.time, state.step, null);
  if (!move) {
    goal = { at: ahead ? rear : flankGoal(p, s), radius: ARENA_SIM.guardRadius };
    move = navigate(ctx.planner, ctx.world, navigator, p, tanks, goal, state.time, state.step, null);
  }
  const mark = threat ?? s;
  const bounces = ARMOUR.classes[mark.armor]?.front === 0 && !(p.mods?.frontShift > 0);
  const front = bounces && armourZone(mark, p.x, p.y) === "front";
  const { aim, aligned } = stageAim(p, mark);
  return {
    move: move ?? { x: 0, y: 0 },
    aim,
    assist: true,
    fire: (aligned && !front) || state.playerFc.target !== null,
    support: state.pickups.supportCharges > 0 && state.enemies.length >= 3,
  };
}

function holdAction(sim, navigator) {
  const { state, ctx } = sim;
  const p = state.player;
  const zone = state.objective.zones[state.objective.index];
  if (!zone) return huntAction(sim, navigator);
  const move = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies], { at: zone.at, radius: ARENA_STAGE_SIM.holdSlack }, state.time, state.step, null);
  let mark = null;
  let best = Infinity;
  for (const t of state.enemies) {
    if (!(t.sp > 0)) continue;
    const d = Math.hypot(t.x - zone.at[0], t.y - zone.at[1]);
    if (d <= zone.radius + ARENA_STAGE_SIM.holdSlack && d < best && ctx.visible(p, t)) {
      best = d;
      mark = t;
    }
  }
  if (!mark) {
    for (const t of state.enemies) {
      if (!(t.sp > 0) || !ctx.visible(p, t)) continue;
      const d = Math.hypot(t.x - p.x, t.y - p.y);
      if (d < best) {
        best = d;
        mark = t;
      }
    }
  }
  if (!mark) return { move: move ?? { x: 0, y: 0 }, aim: null, assist: false, fire: state.playerFc.target !== null, support: state.pickups.supportCharges > 0 && state.enemies.length >= 3 };
  const { aim, aligned } = stageAim(p, mark);
  return { move: move ?? { x: 0, y: 0 }, aim, assist: true, fire: aligned, support: state.pickups.supportCharges > 0 && state.enemies.length >= 3 };
}

function faceThreat(sim) {
  const { state, ctx } = sim;
  const p = state.player;
  let near = null;
  let best = Infinity;
  for (const t of state.enemies) {
    if (!ctx.visible(p, t)) continue;
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d < best) {
      best = d;
      near = t;
    }
  }
  return near ? faceMove(p, near.x - p.x, near.y - p.y) : null;
}

function stageMode(state) {
  const kind = state.objective?.kind;
  return OBJECTIVE_BOTS.includes(kind) ? kind : "hunter";
}

function mortarMark(state) {
  const p = state.player;
  const reach = SPECIALS.mortar.blast + TANK.radius + ARENA_STAGE_SIM.dodge;
  for (const t of state.enemies) {
    const a = t.attack;
    if (a?.kind !== "mortar" || a.stage !== "aim") continue;
    const dx = p.x - a.aim.x;
    const dy = p.y - a.aim.y;
    const d = Math.hypot(dx, dy);
    if (d < reach) return d > 1e-6 ? { at: a.aim, ux: dx / d, uy: dy / d } : { at: a.aim, ux: p.fx, uy: p.fy };
  }
  return null;
}

function dodgeMortar(sim, navigator, action) {
  const { state, ctx } = sim;
  const mark = state.alive ? mortarMark(state) : null;
  if (!mark) return action;
  const p = state.player;
  const out = SPECIALS.mortar.blast + TANK.radius + 2 * ARENA_STAGE_SIM.dodge;
  const goal = { at: [mark.at.x + mark.ux * out, mark.at.y + mark.uy * out], radius: ARENA_STAGE_SIM.padSlack };
  const move = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies], goal, state.time, state.step, null) ?? { x: Math.round(mark.ux * DRIVE.axisMax), y: Math.round(mark.uy * DRIVE.axisMax) };
  return { ...action, move };
}

export function createStageBot(bot) {
  if (bot !== STAGE_BOT && !ARENA_BOTS.includes(bot) && !OBJECTIVE_BOTS.includes(bot) && !DUEL_BOTS.includes(bot)) throw new Error(`unknown arena bot ${bot}`);
  const navigator = createNavigator();
  return (sim) => {
    if (bot === STAGE_BOT) return dodgeMortar(sim, navigator, act(sim, stageMode(sim.state)));
    return act(sim, bot);
  };
  function act(sim, mode) {
    const { state, ctx } = sim;
    if (state.upgrades.drop?.phase === "offer") return { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false, pick: pickFor(bot === STAGE_BOT ? bot : mode, state) };
    if (mode === "idle" || !state.alive) return { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false };
    if (mode === "front") return frontAction(sim, navigator);
    if ((mode === "defender" || mode === "hunter" || OBJECTIVE_BOTS.includes(mode)) && state.objective.kind === "hunt" && state.intermission === null && (state.upgrades.drop?.phase ?? "none") !== "ground") return huntAction(sim, navigator);
    if (OBJECTIVE_BOTS.includes(mode) && state.objective.kind === mode) {
      if (mode === "escort") return escortAction(sim, navigator);
      if (mode === "breach") return breachAction(sim, navigator);
      return holdAction(sim, navigator);
    }
    const tanks = state.enemies.length > 0 ? [state.player, ...state.enemies] : [state.player];
    let move = navigate(ctx.planner, ctx.world, navigator, state.player, tanks, stageGoal(mode, sim), state.time, state.step, null);
    if (!move && mode === "defender") move = faceThreat(sim);
    return { move: move ?? { x: 0, y: 0 }, aim: null, assist: false, fire: state.playerFc.target !== null, support: state.pickups.supportCharges > 0 && state.enemies.length >= 3 };
  }
}

export function runArenaStage(options = {}) {
  const stage = options.stage ?? PROVING_STAGE;
  const seed = options.seed ?? ARENA_STAGE_SIM.seedBase;
  const mode = options.bot ?? "idle";
  const limit = Math.round((options.seconds ?? ARENA_STAGE_SIM.seconds) / STEP.dt);
  const sim = createArenaSlice(stage, { seed, phase: options.phase ?? 0 });
  if (options.invinciblePlayer === true) {
    sim.state.player.invincible = Infinity;
    sim.state.player.invincibleSource = null;
  }
  const bot = createStageBot(mode);
  const sweep = options.sweep === true ? createStageSweep(sim) : null;
  const actions = options.record ? [] : null;
  const log = options.medals === true ? [...sim.events] : null;
  const m = {
    seed,
    bot: mode,
    outcome: "timeout",
    cause: null,
    time: 0,
    score: 0,
    livesLost: 0,
    stars: 0,
    phase: 0,
    beaconSp: null,
    spawned: 0,
    blocked: 0,
    maxActive: 0,
    overCap: 0,
    refillMax: 0,
    refillPending: 0,
    threats: 0,
    beaconHits: 0,
    unwarnedHits: 0,
    picks: [],
    duel: [],
    steps: 0,
  };
  const warnings = [];
  let emptyAt = null;
  for (let k = 0; k < limit && sim.state.outcome === null; k += 1) {
    const action = bot(sim);
    actions?.push(action);
    const events = stepArenaSlice(sim, action);
    log?.push(...events);
    const { state } = sim;
    for (const e of events) {
      if (e.type === "enemy-spawned") m.spawned += 1;
      else if (e.type === "enemy-spawn-blocked") m.blocked += 1;
      else if (e.type === "eagle-threatened") {
        m.threats += 1;
        warnings.push(e);
      } else if (e.type === "tank-hit" && state.beacon && e.target === state.beacon.id && e.damage > 0) {
        m.beaconHits += 1;
        if (!hitWarned(e, warnings)) m.unwarnedHits += 1;
      } else if (e.type === "upgrade-picked") m.picks.push(e.card);
      else if (state.duel && DUEL_EVENTS.includes(e.type)) m.duel.push({ type: e.type, at: e.at });
    }
    const active = state.enemies.length;
    if (active > m.maxActive) m.maxActive = active;
    if (state.intermission === null && active > state.director.cap) m.overCap += 1;
    const waiting = active === 0 && state.director.queue.length > 0 && state.intermission === null;
    if (waiting && emptyAt === null) emptyAt = state.step;
    if (!waiting && emptyAt !== null) {
      m.refillMax = Math.max(m.refillMax, state.step - emptyAt);
      emptyAt = null;
    }
    if (sweep) sweep.step(sim, events);
    m.steps += 1;
  }
  const { state } = sim;
  if (state.outcome !== null) {
    m.outcome = state.outcome;
    m.cause = state.cause;
  }
  m.time = state.time;
  m.score = state.score;
  m.livesLost = state.livesLost;
  m.stars = state.result?.stars ?? 0;
  m.phase = state.phase;
  m.beaconSp = state.beacon ? state.beacon.sp : null;
  m.refillPending = emptyAt === null ? 0 : state.step - emptyAt;
  m.hash = arenaHash(sim);
  if (actions) m.actions = actions;
  if (log) m.medals = evaluateMedals(log, state, stage.medals ?? []).filter((x) => x.earned).map((x) => x.id);
  if (sweep) m.sweep = sweep.done();
  return m;
}

function createStageSweep(sim) {
  const outline = sim.ctx.compiled.outline;
  const r2 = 2 * TANK.radius;
  const stall = new Map();
  const glintAt = new Map();
  const w = { maxStall: 0, stallId: null, outside: 0, maxOverlap: 0, overlapSteps: 0, tokenMax: 0, tokenOver: 0, specialOver: 0, glintOver: 0, enemyShots: 0, stalls: 0, cap: sim.state.squad.cap };
  return {
    step(s, events) {
      const { state } = s;
      const step = state.step - 1;
      const time = step * STEP.dt;
      for (const e of events) {
        if (e.type === "barrel-glint") glintAt.set(e.owner, step);
        else if (e.type === "enemy-stalled") w.stalls += 1;
        else if (e.type === "shot-fired" && e.source === "enemy" && typeof e.owner === "number" && e.special === undefined) {
          w.enemyShots += 1;
          if (glintAt.get(e.owner) !== step - GLINT_STEPS) w.glintOver += 1;
        }
      }
      const tanks = state.alive ? [state.player, ...state.enemies] : state.enemies;
      let overlap = 0;
      for (let i = 0; i < tanks.length; i += 1) {
        const a = tanks[i];
        if (!pointInPolygon(outline, a.x, a.y)) w.outside += 1;
        for (let j = i + 1; j < tanks.length; j += 1) {
          const o = r2 - Math.hypot(tanks[j].x - a.x, tanks[j].y - a.y);
          if (o > overlap) overlap = o;
        }
      }
      if (overlap > w.maxOverlap) w.maxOverlap = overlap;
      if (overlap > ARENA_SIM.overlapSlack) w.overlapSteps += 1;
      w.tokenMax = Math.max(w.tokenMax, state.squad.tokens.size);
      if (state.squad.tokens.size > state.squad.cap) w.tokenOver += 1;
      if (state.enemies.filter((t) => t.attack?.stage === "aim").length > 1) w.specialOver += 1;
      const ids = new Set();
      for (const b of state.brains) {
        const tank = state.enemies.find((t) => t.id === b.id);
        if (!tank) continue;
        ids.add(b.id);
        let t = stall.get(b.id);
        if (!t) {
          t = { ax: tank.x, ay: tank.y, at: time };
          stall.set(b.id, t);
        }
        const moved = Math.hypot(tank.x - t.ax, tank.y - t.ay) >= STALL.progress;
        if (!b.navigator.wants || moved || tank.frozen === true) {
          t.ax = tank.x;
          t.ay = tank.y;
          t.at = time;
        } else if (time - t.at > w.maxStall) {
          w.maxStall = time - t.at;
          w.stallId = b.id;
        }
      }
      const boss = state.duel && state.duel.boss !== null ? state.enemies.find((t) => t.id === state.duel.boss) : null;
      if (boss) {
        ids.add(boss.id);
        let t = stall.get(boss.id);
        if (!t) {
          t = { ax: boss.x, ay: boss.y, at: time };
          stall.set(boss.id, t);
        }
        if (!state.duel.navigator.wants || Math.hypot(boss.x - t.ax, boss.y - t.ay) >= STALL.progress) {
          t.ax = boss.x;
          t.ay = boss.y;
          t.at = time;
        } else if (time - t.at > w.maxStall) {
          w.maxStall = time - t.at;
          w.stallId = boss.id;
        }
      }
      for (const id of stall.keys()) if (!ids.has(id)) stall.delete(id);
    },
    done: () => w,
  };
}

export function runArenaStageSweep(options = {}) {
  const seeds = options.seeds ?? ARENA_SIM.seeds;
  const base = options.seedBase ?? ARENA_SIM.seedBase;
  const bots = options.bots ?? ARENA_BOTS;
  const seconds = options.seconds ?? ARENA_SIM.seconds;
  const rows = [];
  for (const bot of bots) {
    const runs = [];
    for (let k = 0; k < seeds; k += 1) runs.push(runArenaStage({ ...options, bot, seed: base + k, seconds, sweep: true, invinciblePlayer: true }));
    const sw = runs.map((r) => r.sweep);
    const worst = runs.reduce((a, r) => (r.sweep.maxStall > a.sweep.maxStall ? r : a), runs[0]);
    rows.push({
      bot,
      seeds: runs.length,
      maxStall: worst.sweep.maxStall,
      worstSeed: worst.seed,
      stalledSeeds: runs.filter((r) => r.sweep.maxStall > ARENA_SIM.stallLimit).map((r) => r.seed),
      outside: sw.reduce((a, x) => a + x.outside, 0),
      maxOverlap: Math.max(...sw.map((x) => x.maxOverlap)),
      overlapSeeds: runs.filter((r) => r.sweep.overlapSteps > 0).map((r) => r.seed),
      tokenMax: Math.max(...sw.map((x) => x.tokenMax)),
      cap: sw[0].cap,
      tokenOver: sw.reduce((a, x) => a + x.tokenOver, 0),
      specialOver: sw.reduce((a, x) => a + x.specialOver, 0),
      glintOver: sw.reduce((a, x) => a + x.glintOver, 0),
      enemyShots: sw.reduce((a, x) => a + x.enemyShots, 0),
      stalls: sw.reduce((a, x) => a + x.stalls, 0),
      spawned: runs.reduce((a, r) => a + r.spawned, 0),
      overCap: runs.reduce((a, r) => a + r.overCap, 0),
      refillMax: Math.max(...runs.map((r) => Math.max(r.refillMax, r.refillPending))),
    });
  }
  return { stage: options.stage?.id ?? PROVING_STAGE.id, seeds, seconds, rows };
}

export function formatArenaStageSweep(table) {
  const lines = [`director sweep: ${table.stage}, ${table.seeds} seeds × ${table.seconds} s per bot, enemies from the director, player invincible`];
  lines.push("bot       | max stall s (seed) | >4 s | exits | max overlap m | tokens max/cap over | specials over | glint over | enemy shots | stall events | spawned | over cap | refill steps");
  for (const r of table.rows) {
    lines.push(
      [
        r.bot.padEnd(9),
        `${r.maxStall.toFixed(2)} (${r.worstSeed})`.padEnd(18),
        String(r.stalledSeeds.length).padStart(4),
        String(r.outside).padStart(5),
        r.maxOverlap.toFixed(3).padStart(13),
        `${r.tokenMax}/${r.cap} ${r.tokenOver}`.padStart(19),
        String(r.specialOver).padStart(13),
        String(r.glintOver).padStart(10),
        String(r.enemyShots).padStart(11),
        String(r.stalls).padStart(12),
        String(r.spawned).padStart(7),
        String(r.overCap).padStart(8),
        String(r.refillMax).padStart(12),
      ].join(" | "),
    );
  }
  for (const r of table.rows) lines.push(`${r.bot}: seeds stalled > ${ARENA_SIM.stallLimit} s: ${seedList(r.stalledSeeds)}; overlap > ${ARENA_SIM.overlapSlack} m: ${seedList(r.overlapSeeds)}`);
  return lines.join("\n");
}

export function bossPhaseOf(stage) {
  return stage.phases.findIndex((p) => p.objective.kind === "hunt" && typeof p.objective.boss === "string");
}

export function duelOrder(stage, phase = bossPhaseOf(stage)) {
  const breaks = Math.max(0, DUEL_SPECS[stage.phases[phase].objective.boss].phases.length - 1);
  const order = ["boss-incoming", "duel-entrance-completed"];
  for (let k = 0; k < breaks; k += 1) order.push("duel-phase-broken", "boss-phase-changed");
  order.push("duel-finale-started", "boss-destroyed");
  if (phase === stage.phases.length - 1) order.push("level-complete");
  return order;
}

function duelOrderKept(log, order) {
  const types = log.map((e) => e.type);
  if (types.length > order.length) return false;
  for (let k = 0; k < types.length; k += 1) if (types[k] !== order[k]) return false;
  const finale = log.find((e) => e.type === "duel-finale-started");
  const down = log.find((e) => e.type === "boss-destroyed");
  if (finale && down && Math.abs(down.at - finale.at - DUEL.finale) > 2 * STEP.dt) return false;
  return true;
}

export function runDuelTable(options = {}) {
  const stage = options.stage;
  const phase = bossPhaseOf(stage);
  if (phase < 0) throw new Error(`${stage.id} has no boss duel`);
  const seeds = options.seeds ?? DUEL_SIM.seeds;
  const base = options.seedBase ?? DUEL_SIM.seedBase;
  const seconds = options.seconds ?? DUEL_SIM.seconds;
  const order = duelOrder(stage, phase);
  const rows = [];
  for (const bot of options.bots ?? DUEL_SIM.bots) {
    const runs = [];
    for (let k = 0; k < seeds; k += 1) runs.push(runArenaStage({ stage, bot, seed: base + k, seconds, phase }));
    const wins = runs.filter((r) => r.outcome === "level-complete");
    const losses = {};
    for (const r of runs) if (r.outcome !== "level-complete") losses[r.cause ?? r.outcome] = (losses[r.cause ?? r.outcome] ?? 0) + 1;
    rows.push({
      bot,
      seeds: runs.length,
      wins: wins.length,
      losses,
      medianClear: wins.length ? median(wins.map((r) => r.time)) : null,
      medianLivesLost: median(runs.map((r) => r.livesLost)),
      broken: runs.filter((r) => r.duel.some((e) => e.type === "duel-phase-broken")).length,
      orderBroken: runs.filter((r) => !duelOrderKept(r.duel, order)).map((r) => r.seed),
      hashes: runs.map((r) => r.hash),
    });
  }
  return { stage: stage.id, phase, seeds, seconds, order, rows };
}

export function formatDuelTable(table) {
  const lines = [`duel table: ${table.stage} from phase ${table.phase + 1}, ${table.seeds} seeds per bot, ${table.seconds} s limit`];
  lines.push("bot       | won   | losses                      | median clear s | lives lost | phase broken | event order broken");
  for (const r of table.rows) {
    const losses = Object.keys(r.losses).sort().map((k) => `${k} ${r.losses[k]}`).join(", ") || "none";
    lines.push([r.bot.padEnd(9), `${r.wins}/${r.seeds}`.padEnd(5), losses.padEnd(27), fmt(r.medianClear, 1).padStart(14), fmt(r.medianLivesLost).padStart(10), String(r.broken).padStart(12), seedList(r.orderBroken).padStart(18)].join(" | "));
  }
  lines.push(`event order: ${table.order.join(" → ")}`);
  lines.push(`run digest: ${arenaTableDigest(table)}`);
  return lines.join("\n");
}

export function runArenaSeedSet(options = {}) {
  const stage = options.stage ?? PROVING_STAGE;
  const seeds = options.seeds ?? ARENA_STAGE_SIM.seeds;
  const base = options.seedBase ?? ARENA_STAGE_SIM.seedBase;
  const bots = options.bots ?? ARENA_BOTS;
  const rows = [];
  for (const bot of bots) {
    const runs = [];
    for (let k = 0; k < seeds; k += 1) runs.push(runArenaStage({ ...options, stage, bot, seed: base + k }));
    rows.push(summarizeArenaStage(bot, runs));
  }
  return { stage: stage.id, seeds, seconds: options.seconds ?? ARENA_STAGE_SIM.seconds, rows };
}

export function summarizeArenaStage(bot, runs) {
  const count = (f) => runs.filter(f).length;
  const sum = (f) => runs.reduce((a, r) => a + f(r), 0);
  const wins = runs.filter((r) => r.outcome === "level-complete");
  const causes = {};
  for (const r of runs) if (r.outcome !== "level-complete") causes[r.cause ?? r.outcome] = (causes[r.cause ?? r.outcome] ?? 0) + 1;
  return {
    bot,
    seeds: runs.length,
    wins: wins.length,
    losses: causes,
    medianClear: wins.length ? median(wins.map((r) => r.time)) : null,
    medianTime: median(runs.map((r) => r.time)),
    medianScore: median(runs.map((r) => r.score)),
    medianLivesLost: median(runs.map((r) => r.livesLost)),
    stars: [1, 2, 3].map((s) => count((r) => r.stars === s)),
    reachedHunt: count((r) => r.phase >= 1),
    medianBeacon: median(runs.filter((r) => r.beaconSp !== null).map((r) => r.beaconSp)),
    maxActive: Math.max(...runs.map((r) => r.maxActive)),
    overCap: sum((r) => r.overCap),
    refillMax: Math.max(...runs.map((r) => Math.max(r.refillMax, r.refillPending))),
    spawned: sum((r) => r.spawned),
    blocked: sum((r) => r.blocked),
    beaconHits: sum((r) => r.beaconHits),
    unwarnedHits: sum((r) => r.unwarnedHits),
    hashes: runs.map((r) => r.hash),
  };
}

export function formatArenaStageTable(table) {
  const lines = [`arena bot table: ${table.stage}, ${table.seeds} seeds per bot, ${table.seconds} s limit`];
  lines.push("bot       | won   | losses                      | median clear s | median s | median score | lives lost | stars 1/2/3 | reached hunt | beacon SP | max active | over cap | refill steps | spawned/blocked | beacon hits (unwarned)");
  for (const r of table.rows) {
    const losses = Object.keys(r.losses).sort().map((k) => `${k} ${r.losses[k]}`).join(", ") || "none";
    lines.push(
      [
        r.bot.padEnd(9),
        `${r.wins}/${r.seeds}`.padEnd(5),
        losses.padEnd(27),
        fmt(r.medianClear, 1).padStart(14),
        fmt(r.medianTime, 1).padStart(8),
        fmt(r.medianScore).padStart(12),
        fmt(r.medianLivesLost).padStart(10),
        r.stars.join("/").padStart(11),
        String(r.reachedHunt).padStart(12),
        fmt(r.medianBeacon).padStart(9),
        String(r.maxActive).padStart(10),
        String(r.overCap).padStart(8),
        String(r.refillMax).padStart(12),
        `${r.spawned}/${r.blocked}`.padStart(15),
        `${r.beaconHits} (${r.unwarnedHits})`.padStart(22),
      ].join(" | "),
    );
  }
  const digest = arenaTableDigest(table);
  lines.push(`run digest: ${digest}`);
  return lines.join("\n");
}

export function arenaTableDigest(table) {
  let a = 0x811c9dc5;
  for (const r of table.rows) {
    for (const h of r.hashes) {
      for (let i = 0; i < h.length; i += 1) a = Math.imul(a ^ h.charCodeAt(i), 0x01000193) >>> 0;
    }
  }
  return a.toString(16).padStart(8, "0");
}

export const CAMPAIGN_SIM = Object.freeze({
  seeds: 50,
  seedBase: 1,
  seconds: 600,
  parQuantile: 0.75,
  parStep: 5,
  parShare: 0.5,
  bands: Object.freeze([
    Object.freeze({ from: 1, to: 1, clear: Object.freeze([0.94, 1]), lives: 1 }),
    Object.freeze({ from: 2, to: 3, clear: Object.freeze([0.76, 0.96]), lives: 2 }),
    Object.freeze({ from: 4, to: 6, clear: Object.freeze([0.66, 0.9]), lives: 2 }),
    Object.freeze({ from: 7, to: 9, clear: Object.freeze([0.56, 0.86]), lives: 2 }),
    Object.freeze({ from: 10, to: 10, clear: Object.freeze([0.46, 0.8]), lives: 2 }),
  ]),
  duels: Object.freeze({ warden: 0.9, marshal: 0.8, crown: 0.6 }),
  duelFront: 0.1,
});

function quantile(values, q) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
}

export function campaignBand(number) {
  return CAMPAIGN_SIM.bands.find((b) => number >= b.from && number <= b.to) ?? null;
}

export function suggestedPar(p75, previous) {
  const step = CAMPAIGN_SIM.parStep;
  const own = p75 === null ? null : Math.ceil(p75 / step) * step;
  if (own === null) return null;
  return previous === null ? own : Math.max(own, previous + step);
}

export function runCampaignTable(options = {}) {
  const seeds = options.seeds ?? CAMPAIGN_SIM.seeds;
  const base = options.seedBase ?? CAMPAIGN_SIM.seedBase;
  const seconds = options.seconds ?? CAMPAIGN_SIM.seconds;
  const rows = [];
  let previousPar = null;
  let previousSuggested = null;
  for (const entry of options.registry) {
    const stage = entry.stage;
    const runs = [];
    const idle = [];
    for (let k = 0; k < seeds; k += 1) {
      runs.push(runArenaStage({ stage, bot: STAGE_BOT, seed: base + k, seconds, medals: true }));
      idle.push(runArenaStage({ stage, bot: "idle", seed: base + k, seconds }));
    }
    const wins = runs.filter((r) => r.outcome === "level-complete");
    const clears = wins.map((r) => r.time);
    const losses = {};
    for (const r of runs) if (r.outcome !== "level-complete") losses[r.cause ?? r.outcome] = (losses[r.cause ?? r.outcome] ?? 0) + 1;
    const medals = (stage.medals ?? []).map((md) => ({ id: md.id, earned: runs.filter((r) => r.medals.includes(md.id)).length }));
    const band = campaignBand(entry.number);
    const share = wins.length / runs.length;
    const medianClear = median(clears);
    const p75 = quantile(clears, CAMPAIGN_SIM.parQuantile);
    const medianLives = median(runs.map((r) => r.livesLost));
    const suggested = suggestedPar(p75, previousSuggested);
    const duel = bossPhaseOf(stage) >= 0 ? runDuelTable({ stage, seeds, seedBase: base }) : null;
    const boss = duel ? stage.phases[duel.phase].objective.boss : null;
    const duelRow = (bot) => duel.rows.find((r) => r.bot === bot);
    rows.push({
      number: entry.number,
      stage: stage.id,
      seeds: runs.length,
      wins: wins.length,
      losses,
      medianClear,
      p75,
      medianLives,
      medianScore: median(runs.map((r) => r.score)),
      stars: [1, 2, 3].map((n) => runs.filter((r) => r.stars === n).length),
      medals,
      idleWins: idle.filter((r) => r.outcome === "level-complete").length,
      par: stage.par,
      suggested,
      band,
      inBand: band !== null && share >= band.clear[0] - 1e-9 && share <= band.clear[1] + 1e-9 && medianLives <= band.lives,
      halfPar: medianClear !== null && medianClear >= CAMPAIGN_SIM.parShare * stage.par,
      rising: previousPar === null || stage.par > previousPar,
      duel: duel && { boss, hunter: duelRow("hunter").wins, front: duelRow("front").wins, idle: duelRow("idle").wins, seeds: duel.seeds, medianClear: duelRow("hunter").medianClear, medianLives: duelRow("hunter").medianLivesLost, inBand: duelRow("hunter").wins >= CAMPAIGN_SIM.duels[boss] * duel.seeds - 1e-9 && duelRow("front").wins <= CAMPAIGN_SIM.duelFront * duel.seeds + 1e-9 && duelRow("idle").wins === 0 },
      hashes: [...runs.map((r) => r.hash), ...idle.map((r) => r.hash), ...(duel ? duel.rows.flatMap((r) => r.hashes) : [])],
    });
    previousPar = stage.par;
    previousSuggested = suggested;
  }
  return { seeds, seedBase: base, seconds, rows };
}

export function formatCampaignTable(table) {
  const lines = [`campaign table: stage bot and idle bot, ${table.seeds} seeds per stage from seed ${table.seedBase}, ${table.seconds} s limit; par from the ${CAMPAIGN_SIM.parQuantile * 100}th-percentile clear in ${CAMPAIGN_SIM.parStep} s steps, rising`];
  lines.push("stage | won   | band        | lives (≤) | losses                     | median clear s | p75 s | par | suggested | ≥ ½ par | rising | idle won | stars 1/2/3 | medals");
  for (const r of table.rows) {
    const losses = Object.keys(r.losses).sort().map((k) => `${k} ${r.losses[k]}`).join(", ") || "none";
    const band = r.band ? `${Math.round(r.band.clear[0] * r.seeds)}–${Math.round(r.band.clear[1] * r.seeds)}` : "—";
    lines.push(
      [
        String(r.number).padStart(5),
        `${r.wins}/${r.seeds}`.padEnd(5),
        `${band} ${r.inBand ? "ok" : "OUT"}`.padEnd(11),
        `${fmt(r.medianLives)} (${r.band?.lives ?? "—"})`.padStart(9),
        losses.padEnd(26),
        fmt(r.medianClear, 1).padStart(14),
        fmt(r.p75, 1).padStart(5),
        String(r.par).padStart(3),
        String(r.suggested ?? "—").padStart(9),
        (r.halfPar ? "ok" : "NO").padStart(7),
        (r.rising ? "ok" : "NO").padStart(6),
        `${r.idleWins}/${r.seeds}`.padStart(8),
        r.stars.join("/").padStart(11),
        r.medals.map((m) => `${m.id} ${m.earned}`).join(", "),
      ].join(" | "),
    );
  }
  for (const r of table.rows) {
    if (!r.duel) continue;
    const d = r.duel;
    lines.push(`duel ${r.number} ${d.boss}: hunter ${d.hunter}/${d.seeds} (≥ ${Math.round(CAMPAIGN_SIM.duels[d.boss] * d.seeds)}), median clear ${fmt(d.medianClear, 1)} s, lives lost ${fmt(d.medianLives)}; front ${d.front}/${d.seeds} (≤ ${Math.round(CAMPAIGN_SIM.duelFront * d.seeds)}); idle ${d.idle}/${d.seeds}; ${d.inBand ? "ok" : "OUT"}`);
  }
  lines.push(`run digest: ${arenaTableDigest(table)}`);
  return lines.join("\n");
}
