import { BOSS_DUELS, DIRECTIONS, createSlice, stepSlice } from "./game-slice.mjs";
import { ENCOUNTERS } from "./encounters.mjs";
import { GRID, STAGES, TILE_RULES, cellCenter } from "./stage-layouts.mjs";

export const SIM = Object.freeze({
  seconds: 300,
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
    if (along <= 0 || along > SIM.dodgeRange || across > SIM.laneHalf + 0.3) continue;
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
      return { attack, axis: null, from: attack.aim };
    }
    const dir = attack.direction;
    if (dir && (attack.kind === "rail" || attack.lane === true)) {
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const along = dx * dir.x + dy * dir.y;
      const across = Math.abs(dx * dir.y - dy * dir.x);
      if (along > -1 && across <= SIM.laneHalf + 1.1) return { attack, axis: dir.x !== 0 ? "x" : "y", from: enemy };
    }
  }
  return null;
}

function sidestep(slice, player, axis, away) {
  const here = cellOf(player.x, player.y);
  const options = axis === "x" ? ["up", "down"] : axis === "y" ? ["left", "right"] : ["up", "down", "left", "right"];
  let best = null;
  for (const name of options) {
    const vector = DIRECTIONS[name];
    if (!walkable(slice, here.column + vector.x, here.row + vector.y)) continue;
    const gain = away ? (player.x + vector.x - away.x) ** 2 + (player.y + vector.y - away.y) ** 2 : 0;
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
      const axis = threat.shot.dx !== 0 ? "x" : "y";
      const direction = sidestep(slice, player, axis, null);
      if (direction !== null) return { direction };
    }
  }
  const mark = markThreat(slice, player);
  if (mark !== null) {
    const direction = dodgeChoice.get(mark.attack) ?? sidestep(slice, player, mark.axis, mark.from);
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
  const seconds = options.seconds ?? SIM.seconds;
  const dt = options.dt ?? SIM.dt;
  const mode = options.player ?? "idle";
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
