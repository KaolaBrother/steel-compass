import { createSlice, stepSlice } from "./game-slice.mjs";
import { GRID, STAGES, TILE_RULES, cellCenter } from "./stage-layouts.mjs";

export const SIM = Object.freeze({
  seconds: 240,
  dt: 1 / 30,
  seeds: 20,
  seedStep: 7919,
  bottomThirdY: 4.0,
  defenderCells: 3,
});

function cellOf(x, y) {
  return {
    column: Math.max(0, Math.min(GRID.columns - 1, Math.round((x - GRID.origin.x) / GRID.cellSize))),
    row: Math.max(0, Math.min(GRID.rows - 1, Math.round((y - GRID.origin.y) / GRID.cellSize))),
  };
}

function steelBetween(slice, axis, from, to, offAxis, offValue, half) {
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
    return !steelBetween(slice, "y", enemy.y, eagle.y, "x", eagle.x, laneHalf);
  }
  if (cell.row === eagle.row) {
    return !steelBetween(slice, "x", enemy.x, eagle.x, "y", eagle.y, laneHalf);
  }
  return false;
}

const ROUTE_STEPS = Object.freeze([
  [0, -1, "up"],
  [0, 1, "down"],
  [-1, 0, "left"],
  [1, 0, "right"],
]);

function routeDirection(slice, from, to) {
  if (from.column === to.column && from.row === to.row) return null;
  const start = from.row * GRID.columns + from.column;
  const goal = to.row * GRID.columns + to.column;
  const prev = new Map([[start, -2]]);
  const queue = [start];
  for (let head = 0; head < queue.length; head += 1) {
    const index = queue[head];
    if (index === goal) break;
    const column = index % GRID.columns;
    const row = (index - column) / GRID.columns;
    for (const [dc, dr] of ROUTE_STEPS) {
      const nc = column + dc;
      const nr = row + dr;
      if (nc < 0 || nr < 0 || nc >= GRID.columns || nr >= GRID.rows) continue;
      const wall = slice.stage.walls.get(`${nc},${nr}`);
      if (wall && wall.alive && !(TILE_RULES[wall.element]?.passable) && !wall.destructible) continue;
      if (wall && wall.alive && wall.element === "eagle") continue;
      const ni = nr * GRID.columns + nc;
      if (prev.has(ni)) continue;
      prev.set(ni, index);
      queue.push(ni);
    }
  }
  if (!prev.has(goal)) return null;
  let index = goal;
  while (prev.get(index) !== start && prev.get(index) !== -2) index = prev.get(index);
  const column = index % GRID.columns;
  const row = (index - column) / GRID.columns;
  for (const [dc, dr, name] of ROUTE_STEPS) {
    if (from.column + dc === column && from.row + dr === row) {
      const wall = slice.stage.walls.get(`${column},${row}`);
      return { move: name, dig: Boolean(wall && wall.alive && wall.destructible) };
    }
  }
  return null;
}

export function createDefenderBot(stage) {
  const eagle = stage.base;
  const guardRow = Math.max(0, eagle.row - 2);
  let lastShot = Number.NEGATIVE_INFINITY;
  return (slice) => {
    const player = slice.player;
    if (!player || player.active === false) return {};
    const playerCell = cellOf(player.x, player.y);
    let lane = null;
    let threat = null;
    let threatDist = Infinity;
    for (const enemy of slice.enemies) {
      if (!enemy.alive) continue;
      const enemyCell = cellOf(enemy.x, enemy.y);
      if (enemyCell.column === playerCell.column) lane = enemy.y < player.y ? "up" : "down";
      else if (enemyCell.row === playerCell.row) lane = enemy.x < player.x ? "left" : "right";
      const d = Math.hypot(enemy.x - eagle.x, enemy.y - eagle.y);
      if (d < threatDist) {
        threatDist = d;
        threat = enemy;
      }
    }
    if (lane !== null) {
      if (slice.time - lastShot < (slice.fireRate ?? 0.4)) return {};
      lastShot = slice.time;
      return { fireShot: [{ source: player, direction: lane }] };
    }
    let want = { column: eagle.column, row: guardRow };
    if (threat !== null) {
      const threatCell = cellOf(threat.x, threat.y);
      if (threatCell.column < eagle.column) want = { column: eagle.column - 2, row: eagle.row };
      else if (threatCell.column > eagle.column) want = { column: eagle.column + 2, row: eagle.row };
    }
    const route = routeDirection(slice, playerCell, want);
    if (route === null) return {};
    const centre = cellCenter(playerCell.column, playerCell.row);
    if ((route.move === "up" || route.move === "down") && Math.abs(player.x - centre.x) > 0.15) {
      return { direction: player.x < centre.x ? "right" : "left", fire: route.dig };
    }
    if ((route.move === "left" || route.move === "right") && Math.abs(player.y - centre.y) > 0.15) {
      return { direction: player.y < centre.y ? "down" : "up", fire: route.dig };
    }
    return { direction: route.move, fire: route.dig };
  };
}

export function runStage(options = {}) {
  const level = options.level ?? 1;
  const stage = options.stage ?? STAGES.find((entry) => entry.level === level);
  if (!stage) throw new Error(`unknown stage level: ${level}`);
  const seed = options.seed ?? 1;
  const seconds = options.seconds ?? SIM.seconds;
  const dt = options.dt ?? SIM.dt;
  const mode = options.player ?? "idle";
  const playerSpec = mode === "idle" || mode === "defender" ? { invincible: 1e9 } : (options.playerSpec ?? {});
  const bot = mode === "defender"
    ? createDefenderBot(stage)
    : mode === "idle"
      ? () => ({})
      : mode;
  const slice = createSlice({
    stage,
    wave: { encounter: level },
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
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps && slice.outcome === null; i += 1) {
    const action = bot(slice);
    const events = stepSlice(slice, action, dt);
    for (const event of events) {
      counts[event.type] = (counts[event.type] ?? 0) + 1;
      if (event.type === "eagle-threatened") threatTimes.push(event.at);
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
    outcome: slice.outcome,
    gameOverCause,
    eagleLost: gameOverCause === "eagle",
    lossTime: gameOverCause === "eagle" ? slice.time : null,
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

export function summarize(runs) {
  const losses = runs.filter((run) => run.eagleLost);
  const lossTimes = losses.map((run) => run.lossTime).sort((a, b) => a - b);
  const median = lossTimes.length > 0 ? lossTimes[Math.floor(lossTimes.length / 2)] : null;
  const bottom = runs.reduce((sum, run) => sum + run.bottomThirdPct, 0) / runs.length;
  const unsatisfied = runs.flatMap((run) => run.raiders.filter((raider) => !raider.satisfied));
  const gaps = [];
  for (const run of runs) {
    for (let i = 1; i < run.threatTimes.length; i += 1) {
      gaps.push(run.threatTimes[i] - run.threatTimes[i - 1]);
    }
  }
  return {
    runs: runs.length,
    lost: losses.length,
    medianLoss: median,
    bottomThirdPct: bottom,
    threatStages: runs.filter((run) => run.threatCount > 0).length,
    minThreatGap: gaps.length > 0 ? Math.min(...gaps) : null,
    unsatisfiedRaiders: unsatisfied.length,
  };
}
