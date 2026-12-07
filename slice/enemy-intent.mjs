import { GRID, TILE_RULES, cellCenter } from "./stage-layouts.mjs";

export const ENEMY_INTENTS = Object.freeze(["raid", "hunt", "roam"]);

export const INTENT_BY_VARIANT = Object.freeze({
  basic: "mix",
  fast: "hunt",
  power: "raid",
  armor: "raid",
  mortar: "hunt",
  rail: "hunt",
  bulwark: "raid",
  boss: "roam",
});

export const INTENT_FALLBACK = Object.freeze({
  basic: "roam",
  fast: "hunt",
  power: "raid",
  armor: "raid",
  mortar: "hunt",
  rail: "hunt",
  bulwark: "raid",
  boss: "roam",
});

export const INTENT_MIX_RAID_CHANCE = 0.5;

export const FLOW_FIELD = Object.freeze({
  stepCost: 1,
  brickCost: 2,
  detourCost: 4,
  centreEpsilon: 0.3,
  waitRefresh: 1.0,
  avoidWindow: 5.0,
});

export const EAGLE_THREAT = Object.freeze({
  cells: 3,
  interval: 4.0,
});

export const INTENT_LANE = Object.freeze({
  targetHalf: 1.0,
  wallHalf: 1.0,
  facing: 0.9,
});

const NEIGHBOURS = Object.freeze([
  Object.freeze({ column: 0, row: -1, direction: Object.freeze({ x: 0, y: -1 }) }),
  Object.freeze({ column: 0, row: 1, direction: Object.freeze({ x: 0, y: 1 }) }),
  Object.freeze({ column: -1, row: 0, direction: Object.freeze({ x: -1, y: 0 }) }),
  Object.freeze({ column: 1, row: 0, direction: Object.freeze({ x: 1, y: 0 }) }),
]);

const ID_TAIL = /(\d+)$/;

export function defaultRaidCap(level) {
  if (!Number.isInteger(level)) return 1;
  return level <= 2 ? 1 : level <= 6 ? 2 : 3;
}

export function enemyIdRank(enemy) {
  const match = typeof enemy?.id === "string" ? ID_TAIL.exec(enemy.id) : null;
  return match === null ? Number.MAX_SAFE_INTEGER : Number(match[1]);
}

export function huntGoalCurrent(slice) {
  const goal = slice.huntGoal;
  return Boolean(goal)
    && goal.wallsRemoved === (slice.counters?.wallsRemoved ?? 0)
    && goal.wallRevision === (slice.stage?.wallRevision ?? 0);
}

export function createEnemyIntent() {
  const states = new WeakMap();

  function stateFor(slice) {
    let state = states.get(slice);
    if (!state) {
      state = { fields: new Map(), lastThreatAt: null };
      states.set(slice, state);
    }
    return state;
  }

  function cellOf(x, y) {
    return {
      column: Math.max(0, Math.min(GRID.columns - 1, Math.round((x - GRID.origin.x) / GRID.cellSize))),
      row: Math.max(0, Math.min(GRID.rows - 1, Math.round((y - GRID.origin.y) / GRID.cellSize))),
    };
  }

  function eagleCell(slice) {
    if (!slice.stage) return null;
    for (const wall of slice.stage.walls.values()) {
      if (wall.element === "eagle") return wall;
    }
    return null;
  }

  function cellCost(slice, column, row, goalKind) {
    const wall = slice.stage.walls.get(`${column},${row}`);
    if (!wall || !wall.alive) return FLOW_FIELD.stepCost;
    const rules = TILE_RULES[wall.element];
    if (!rules || rules.passable) return FLOW_FIELD.stepCost;
    if (wall.element === "brick") return FLOW_FIELD.stepCost + FLOW_FIELD.brickCost;
    if (goalKind === "eagle" && wall.element === "eagle") return FLOW_FIELD.stepCost;
    return Infinity;
  }

  function buildField(slice, goal, goalKind, blockedIndex = -1) {
    const width = GRID.columns;
    const size = width * GRID.rows;
    const dist = new Array(size).fill(Infinity);
    const settled = new Array(size).fill(false);
    dist[goal.row * width + goal.column] = 0;
    for (let n = 0; n < size; n += 1) {
      let index = -1;
      let lowest = Infinity;
      for (let i = 0; i < size; i += 1) {
        if (!settled[i] && dist[i] < lowest) {
          lowest = dist[i];
          index = i;
        }
      }
      if (index < 0) break;
      settled[index] = true;
      const column = index % width;
      const row = (index - column) / width;
      for (const step of NEIGHBOURS) {
        const nc = column + step.column;
        const nr = row + step.row;
        if (nc < 0 || nr < 0 || nc >= width || nr >= GRID.rows) continue;
        const ni = nr * width + nc;
        if (ni === blockedIndex) continue;
        const weight = cellCost(slice, nc, nr, goalKind);
        if (!Number.isFinite(weight)) continue;
        const next = dist[index] + weight;
        if (next < dist[ni]) dist[ni] = next;
      }
    }
    return { dist, goal, blockedIndex, builtWallsRemoved: slice.counters?.wallsRemoved ?? 0, builtWallRevision: slice.stage.wallRevision ?? 0, builtAt: slice.time };
  }

  function fieldFor(slice, kind, refreshInterval) {
    const state = stateFor(slice);
    if (kind === "eagle") {
      const eagle = eagleCell(slice);
      if (eagle === null || !eagle.alive) return null;
      const goal = { column: eagle.column, row: eagle.row };
      const player = slice.player;
      const blocked = player && player.active !== false ? cellOf(player.x, player.y) : null;
      const blockedIndex = blocked === null ? -1 : blocked.row * GRID.columns + blocked.column;
      const cached = state.fields.get("eagle");
      if (
        cached === undefined
        || cached.goal.column !== goal.column
        || cached.goal.row !== goal.row
        || cached.blockedIndex !== blockedIndex
        || cached.builtWallsRemoved !== (slice.counters?.wallsRemoved ?? 0)
        || cached.builtWallRevision !== (slice.stage.wallRevision ?? 0)
      ) {
        state.fields.set("eagle", buildField(slice, goal, "eagle", blockedIndex));
      }
      return state.fields.get("eagle");
    }
    const player = slice.player;
    if (!player || player.active === false) return null;
    if (!huntGoalCurrent(slice) || slice.time - slice.huntGoal.builtAt >= refreshInterval) {
      slice.huntGoal = {
        ...cellOf(player.x, player.y),
        builtAt: slice.time,
        wallsRemoved: slice.counters?.wallsRemoved ?? 0,
        wallRevision: slice.stage.wallRevision ?? 0,
      };
    }
    const cached = state.fields.get("player");
    if (cached === undefined || cached.record !== slice.huntGoal) {
      const { column, row } = slice.huntGoal;
      state.fields.set("player", { ...buildField(slice, { column, row }, "player"), record: slice.huntGoal });
    }
    return state.fields.get("player");
  }

  function liveRaidRank(slice, enemy) {
    let rank = 0;
    for (const other of slice.enemies) {
      if (other === enemy) return rank;
      if (other.alive && other.intent === "raid") rank += 1;
    }
    return rank;
  }

  function effective(slice, enemy) {
    const intent = enemy.intent ?? "roam";
    if (intent !== "raid") return intent;
    const cap = slice.wave?.raidCap ?? Number.POSITIVE_INFINITY;
    return liveRaidRank(slice, enemy) < cap ? "raid" : "roam";
  }

  function tankOccupant(slice, enemy, column, row) {
    const player = slice.player;
    if (player && player.active !== false) {
      const c = cellOf(player.x, player.y);
      if (c.column === column && c.row === row) return player;
    }
    for (const other of slice.enemies) {
      if (other === enemy || !other.alive) continue;
      const c = cellOf(other.x, other.y);
      if (c.column === column && c.row === row) return other;
    }
    return null;
  }

  function steer(slice, enemy, intent) {
    if (!slice.stage || intent === "roam") return null;
    const field = fieldFor(slice, intent === "raid" ? "eagle" : "player", enemy.thinkRefresh ?? 1.5);
    if (field === null) return null;
    const cell = cellOf(enemy.x, enemy.y);
    const key = `${cell.column},${cell.row}`;
    if (enemy.intentCell === key) return null;
    enemy.intentCell = key;
    const here = field.dist[cell.row * GRID.columns + cell.column];
    const record = (extra) => {
      enemy.lastSteerDetail = { cell: key, here, ...extra };
    };
    if (!Number.isFinite(here)) {
      record({ reason: "no-path" });
      return { decided: true };
    }
    const candidates = [];
    for (let i = 0; i < NEIGHBOURS.length; i += 1) {
      const step = NEIGHBOURS[i];
      const nc = cell.column + step.column;
      const nr = cell.row + step.row;
      if (nc < 0 || nr < 0 || nc >= GRID.columns || nr >= GRID.rows) continue;
      const d = field.dist[nr * GRID.columns + nc];
      if (!Number.isFinite(d)) continue;
      const gain = step.column * Math.sign(field.goal.column - cell.column)
        + step.row * Math.sign(field.goal.row - cell.row);
      candidates.push({ d, gain, order: i, direction: step.direction, column: nc, row: nr });
    }
    candidates.sort((a, b) => a.d - b.d || b.gain - a.gain || a.order - b.order);
    if (enemy.avoidCells === undefined) enemy.avoidCells = new Map();
    for (const [cellKey, until] of enemy.avoidCells) {
      if (until <= slice.time) enemy.avoidCells.delete(cellKey);
    }
    const avoided = (cand) => enemy.avoidCells.has(`${cand.column},${cand.row}`);
    let chosen = null;
    for (const cand of candidates) {
      if (cand.d >= here) break;
      if (avoided(cand)) continue;
      if (tankOccupant(slice, enemy, cand.column, cand.row) !== null) continue;
      chosen = cand;
      break;
    }
    if (chosen === null) {
      const limit = here + FLOW_FIELD.detourCost;
      const detours = candidates
        .filter((cand) => cand.d <= limit)
        .sort((a, b) => b.gain - a.gain || a.d - b.d || a.order - b.order);
      for (const cand of detours) {
        if (avoided(cand)) continue;
        if (tankOccupant(slice, enemy, cand.column, cand.row) !== null) continue;
        chosen = cand;
        break;
      }
    }
    if (chosen === null) {
      record({
        reason: "none",
        candidates: candidates.map((cand) => ({
          cell: `${cand.column},${cand.row}`,
          d: cand.d,
          gain: cand.gain,
          occupant: tankOccupant(slice, enemy, cand.column, cand.row) === null ? null
            : (tankOccupant(slice, enemy, cand.column, cand.row) === slice.player ? "player" : "enemy"),
          avoided: avoided(cand),
        })),
      });
      return { decided: true };
    }
    if (chosen.d >= here) enemy.avoidCells.set(key, slice.time + FLOW_FIELD.avoidWindow);
    const centre = cellCenter(chosen.column, chosen.row);
    const wall = slice.stage.walls.get(`${chosen.column},${chosen.row}`);
    const blocked = Boolean(wall && wall.alive && !(TILE_RULES[wall.element]?.passable));
    const decision = {
      decided: true,
      direction: chosen.direction,
      lane: chosen.direction.x !== 0 ? centre.y : centre.x,
      blocked,
    };
    record({
      chosen: `${chosen.column},${chosen.row}`,
      chosenD: chosen.d,
      candidates: candidates.map((cand) => ({
        cell: `${cand.column},${cand.row}`,
        d: cand.d,
        gain: cand.gain,
        occupant: tankOccupant(slice, enemy, cand.column, cand.row) === null ? null
          : (tankOccupant(slice, enemy, cand.column, cand.row) === slice.player ? "player" : "enemy"),
        avoided: avoided(cand),
      })),
    });
    return decision;
  }

  function laneTarget(slice, enemy) {
    const direction = enemy.direction;
    if (!direction) return null;
    let axis;
    let sign;
    if (Math.abs(direction.x) >= INTENT_LANE.facing && Math.abs(direction.y) < INTENT_LANE.facing) {
      axis = "x";
      sign = Math.sign(direction.x);
    } else if (Math.abs(direction.y) >= INTENT_LANE.facing && Math.abs(direction.x) < INTENT_LANE.facing) {
      axis = "y";
      sign = Math.sign(direction.y);
    } else {
      return null;
    }
    let steel = Infinity;
    if (slice.stage) {
      for (const wall of slice.stage.walls.values()) {
        if (!wall.alive || wall.element !== "steel") continue;
        const along = axis === "x" ? wall.x - enemy.x : wall.y - enemy.y;
        if (along * sign <= 0) continue;
        const off = axis === "x" ? wall.y - enemy.y : wall.x - enemy.x;
        if (Math.abs(off) <= INTENT_LANE.wallHalf) steel = Math.min(steel, along * sign);
      }
    }
    let best = null;
    const consider = (along, off, half, kind) => {
      const dist = along * sign;
      if (dist <= 0 || Math.abs(off) > half || dist >= steel) return;
      if (best === null || dist < best.dist) best = { dist, kind };
    };
    const player = slice.player;
    if (player && player.active !== false) {
      consider(
        axis === "x" ? player.x - enemy.x : player.y - enemy.y,
        axis === "x" ? player.y - enemy.y : player.x - enemy.x,
        INTENT_LANE.targetHalf,
        "player",
      );
    }
    if (slice.stage) {
      for (const wall of slice.stage.walls.values()) {
        if (!wall.alive || wall.element !== "eagle") continue;
        consider(
          axis === "x" ? wall.x - enemy.x : wall.y - enemy.y,
          axis === "x" ? wall.y - enemy.y : wall.x - enemy.x,
          INTENT_LANE.wallHalf,
          "eagle",
        );
      }
    }
    return best;
  }

  function noteThreat(slice, at, side) {
    const now = at();
    if (slice.eagleThreatAt !== null && now - slice.eagleThreatAt < EAGLE_THREAT.interval) return null;
    slice.eagleThreatAt = now;
    return { type: "eagle-threatened", at: now, side };
  }

  function watchThreat(slice, enemy, intent, events, at) {
    if (intent !== "raid" || !slice.stage) return;
    const eagle = eagleCell(slice);
    if (eagle === null || !eagle.alive) return;
    const cell = cellOf(enemy.x, enemy.y);
    if (
      Math.max(Math.abs(cell.column - eagle.column), Math.abs(cell.row - eagle.row))
      > EAGLE_THREAT.cells
    ) {
      return;
    }
    const dx = enemy.x - eagle.x;
    const dy = enemy.y - eagle.y;
    const side = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "west" : "east") : "north";
    const event = noteThreat(slice, at, side);
    if (event !== null) events.push(event);
  }

  function noteWallThreat(slice, wall, events, at) {
    if (!slice.stage || wall === null) return;
    const eagle = eagleCell(slice);
    if (eagle === null) return;
    if (
      Math.max(Math.abs(wall.column - eagle.column), Math.abs(wall.row - eagle.row))
      > 1
    ) {
      return;
    }
    const side = wall.column < eagle.column ? "west" : wall.column > eagle.column ? "east" : "north";
    const event = noteThreat(slice, at, side);
    if (event !== null) events.push(event);
  }

  function yieldDirection(slice, enemy, intent) {
    const direction = enemy.direction;
    const turns = [
      { x: -direction.y, y: direction.x },
      { x: direction.y, y: -direction.x },
    ];
    if (!slice.stage) return turns[0];
    const field = fieldFor(slice, intent === "raid" ? "eagle" : "player", enemy.thinkRefresh ?? 1.5);
    const cell = cellOf(enemy.x, enemy.y);
    let chosen = turns[0];
    let best = Infinity;
    for (const turn of turns) {
      const nc = cell.column + turn.x;
      const nr = cell.row + turn.y;
      const d = field !== null && nc >= 0 && nr >= 0 && nc < GRID.columns && nr < GRID.rows
        ? field.dist[nr * GRID.columns + nc]
        : Infinity;
      if (d < best) {
        best = d;
        chosen = turn;
      }
    }
    return chosen;
  }

  return {
    cellOf,
    eagleCell,
    effective,
    steer,
    laneTarget,
    watchThreat,
    noteWallThreat,
    yieldDirection,
  };
}
