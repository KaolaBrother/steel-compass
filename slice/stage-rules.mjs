import { GRID, STAGES, TILE_RULES, elementAt } from "./stage-layouts.mjs";
import { BOSSES, ENCOUNTERS } from "./encounters.mjs";

export const FORTRESS = Object.freeze({ columns: 5, rows: 3 });

export const BREACH_BANDS = Object.freeze([
  Object.freeze({ levels: [1, 2], min: 1, max: 1 }),
  Object.freeze({ levels: [3, 4, 5, 6], min: 1, max: 2 }),
  Object.freeze({ levels: [7, 8, 9, 10], min: 2, max: 3 }),
]);

export const MIRROR_LIMIT = 0.6;
export const FAIR_START_EXITS = 2;
export const BOSS_ARENA = Object.freeze({ columns: 3, rows: 3 });

const STEPS = Object.freeze([
  Object.freeze({ column: 0, row: -1 }),
  Object.freeze({ column: 0, row: 1 }),
  Object.freeze({ column: -1, row: 0 }),
  Object.freeze({ column: 1, row: 0 }),
]);

const MARKERS = new Set(["player_spawn", "enemy_spawn"]);

function ruleFor(element) {
  return TILE_RULES[element] ?? null;
}

function isMarker(element) {
  return MARKERS.has(element);
}

function normalized(element) {
  return isMarker(element) ? "empty" : element;
}

function walkable(element, bricksPassable) {
  if (element === null || element === undefined) return false;
  if (isMarker(element)) return true;
  const rules = ruleFor(element);
  if (!rules) return true;
  if (element === "eagle") return false;
  if (rules.passable) return true;
  return bricksPassable && element === "brick";
}

function standable(element) {
  if (element === null || element === undefined) return false;
  if (isMarker(element)) return true;
  const rules = ruleFor(element);
  if (!rules) return true;
  return rules.passable;
}

function diggable(element) {
  return standable(element) || element === "brick";
}

function shotOpaque(element) {
  const rules = ruleFor(element);
  return rules !== null && !rules.passable && rules.shotPasses === false;
}

function inside(column, row) {
  return column >= 0 && column < GRID.columns && row >= 0 && row < GRID.rows;
}

export function fortressCells(stage) {
  const eagle = stage.base;
  const cells = [];
  for (let row = eagle.row - (FORTRESS.rows - 1); row <= eagle.row; row += 1) {
    for (let column = eagle.column - 2; column <= eagle.column + 2; column += 1) {
      cells.push({ column, row });
    }
  }
  return cells;
}

function fortressKeys(stage) {
  const keys = new Set();
  for (const cell of fortressCells(stage)) {
    if (inside(cell.column, cell.row)) keys.add(`${cell.column},${cell.row}`);
  }
  const eagle = stage.base;
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      const column = eagle.column + dc;
      const row = eagle.row + dr;
      if (inside(column, row)) keys.add(`${column},${row}`);
    }
  }
  return keys;
}

export function fortressPattern(stage) {
  return fortressCells(stage).map((cell) => {
    const element = elementAt(stage, cell.column, cell.row);
    return element === null ? "void" : normalized(element);
  });
}

function breachBand(level) {
  return BREACH_BANDS.find((band) => band.levels.includes(level)) ?? null;
}

export function digDistance(stage) {
  const width = GRID.columns;
  const dist = new Array(width * GRID.rows).fill(Infinity);
  const deque = [];
  const push = (column, row, cost, front) => {
    if (!inside(column, row)) return;
    const element = elementAt(stage, column, row);
    if (!diggable(element)) return;
    const index = row * width + column;
    if (dist[index] <= cost) return;
    dist[index] = cost;
    if (front) deque.unshift(index);
    else deque.push(index);
  };
  for (const gate of stage.spawns.enemy) {
    dist[gate.row * width + gate.column] = 0;
    deque.push(gate.row * width + gate.column);
  }
  while (deque.length > 0) {
    const index = deque.shift();
    const column = index % width;
    const row = (index - column) / width;
    for (const step of STEPS) {
      const nc = column + step.column;
      const nr = row + step.row;
      const element = inside(nc, nr) ? elementAt(stage, nc, nr) : null;
      if (!diggable(element)) continue;
      push(nc, nr, dist[index] + (element === "brick" ? 1 : 0), element !== "brick");
    }
  }
  return dist;
}

function lineBricks(stage, from, to) {
  const column = from.column === to.column ? from.column : null;
  const row = from.row === to.row ? from.row : null;
  if (column === null && row === null) return null;
  const dc = column === null ? Math.sign(to.column - from.column) : 0;
  const dr = row === null ? Math.sign(to.row - from.row) : 0;
  let bricks = 0;
  let c = from.column + dc;
  let r = from.row + dr;
  while (c !== to.column || r !== to.row) {
    const element = elementAt(stage, c, r);
    if (element === "brick") bricks += 1;
    else if (element === "steel" || element === "eagle" || element === null) return null;
    c += dc;
    r += dr;
  }
  return bricks;
}

export function breachCost(stage) {
  const eagle = stage.base;
  const dist = digDistance(stage);
  let best = Infinity;
  for (let row = 0; row < GRID.rows; row += 1) {
    for (let column = 0; column < GRID.columns; column += 1) {
      if (column === eagle.column && row === eagle.row) continue;
      if (column !== eagle.column && row !== eagle.row) continue;
      const dig = dist[row * GRID.columns + column];
      if (!Number.isFinite(dig)) continue;
      const line = lineBricks(stage, { column, row }, eagle);
      if (line === null) continue;
      best = Math.min(best, dig + line);
    }
  }
  return best;
}

function shotBlockedBetween(stage, from, to) {
  const column = from.column === to.column ? from.column : null;
  const row = from.row === to.row ? from.row : null;
  if (column === null && row === null) return null;
  const dc = column === null ? Math.sign(to.column - from.column) : 0;
  const dr = row === null ? Math.sign(to.row - from.row) : 0;
  let c = from.column + dc;
  let r = from.row + dr;
  while (c !== to.column || r !== to.row) {
    if (shotOpaque(elementAt(stage, c, r))) return true;
    c += dc;
    r += dr;
  }
  return false;
}

function disjointLanes(stage, wanted) {
  const width = GRID.columns;
  const size = width * GRID.rows;
  const fort = fortressKeys(stage);
  const node = (column, row) => row * width + column;
  const inNode = (index) => index * 2;
  const outNode = (index) => index * 2 + 1;
  const source = size * 2;
  const sink = size * 2 + 1;
  const graph = new Map();
  const link = (a, b, cap) => {
    if (!graph.has(a)) graph.set(a, new Map());
    const edges = graph.get(a);
    edges.set(b, (edges.get(b) ?? 0) + cap);
    if (!graph.has(b)) graph.set(b, new Map());
    if (!graph.get(b).has(a)) graph.get(b).set(a, 0);
  };
  for (let row = 0; row < GRID.rows; row += 1) {
    for (let column = 0; column < GRID.columns; column += 1) {
      const element = elementAt(stage, column, row);
      if (!walkable(element, true)) continue;
      const index = node(column, row);
      const fortCell = fort.has(`${column},${row}`);
      link(inNode(index), outNode(index), fortCell ? GRID.rows * GRID.columns : 1);
      if (fortCell) link(outNode(index), sink, GRID.rows * GRID.columns);
      for (const step of STEPS) {
        const nc = column + step.column;
        const nr = row + step.row;
        if (!inside(nc, nr)) continue;
        if (!walkable(elementAt(stage, nc, nr), true)) continue;
        link(outNode(index), inNode(node(nc, nr)), GRID.rows * GRID.columns);
      }
    }
  }
  for (const gate of stage.spawns.enemy) {
    if (!inside(gate.column, gate.row)) continue;
    if (!walkable(elementAt(stage, gate.column, gate.row), true)) continue;
    link(source, inNode(node(gate.column, gate.row)), 1);
  }
  let flow = 0;
  while (flow < wanted) {
    const prev = new Map([[source, -1]]);
    const queue = [source];
    for (let head = 0; head < queue.length && !prev.has(sink); head += 1) {
      const at = queue[head];
      for (const [next, cap] of graph.get(at) ?? []) {
        if (cap <= 0 || prev.has(next)) continue;
        prev.set(next, at);
        queue.push(next);
        if (next === sink) break;
      }
    }
    if (!prev.has(sink)) break;
    let at = sink;
    while (at !== source) {
      const before = prev.get(at);
      const edges = graph.get(before);
      edges.set(at, edges.get(at) - 1);
      graph.get(at).set(before, graph.get(at).get(before) + 1);
      at = before;
    }
    flow += 1;
  }
  return flow;
}

function reachFailures(stage) {
  const failures = [];
  const fort = fortressKeys(stage);
  const targets = new Set();
  for (const key of fort) {
    const [column, row] = key.split(",").map(Number);
    if (walkable(elementAt(stage, column, row), true)) targets.add(`${column},${row}`);
  }
  for (const gate of stage.spawns.enemy) {
    const seen = new Set([`${gate.column},${gate.row}`]);
    const queue = [[gate.column, gate.row]];
    let found = targets.has(`${gate.column},${gate.row}`);
    for (let head = 0; head < queue.length && !found; head += 1) {
      const [column, row] = queue[head];
      for (const step of STEPS) {
        const nc = column + step.column;
        const nr = row + step.row;
        const key = `${nc},${nr}`;
        if (!inside(nc, nr) || seen.has(key)) continue;
        if (!walkable(elementAt(stage, nc, nr), true)) continue;
        seen.add(key);
        if (targets.has(key)) {
          found = true;
          break;
        }
        queue.push([nc, nr]);
      }
    }
    if (!found) {
      failures.push({
        rule: "reach",
        cells: [[gate.column, gate.row]],
        detail: `gate (${gate.column},${gate.row}) has no path to the fortress`,
      });
    }
  }
  const lanes = disjointLanes(stage, 2);
  if (lanes < 2) {
    failures.push({
      rule: "reach",
      cells: stage.spawns.enemy.map((gate) => [gate.column, gate.row]),
      detail: `only ${lanes} approach lane${lanes === 1 ? "" : "s"} disjoint outside the fortress`,
    });
  }
  return failures;
}

function breachFailures(stage) {
  const band = breachBand(stage.level);
  if (band === null) return [];
  const cost = breachCost(stage);
  if (cost >= band.min && cost <= band.max) return [];
  const cells = [];
  if (Number.isFinite(cost)) {
    const eagle = stage.base;
    const dist = digDistance(stage);
    for (let row = 0; row < GRID.rows; row += 1) {
      for (let column = 0; column < GRID.columns; column += 1) {
        if (column !== eagle.column && row !== eagle.row) continue;
        if (column === eagle.column && row === eagle.row) continue;
        const line = lineBricks(stage, { column, row }, eagle);
        if (line === null) continue;
        if (dist[row * GRID.columns + column] + line === cost) cells.push([column, row]);
      }
    }
  }
  return [{
    rule: "breach-cost",
    cells,
    detail: `breach cost ${Number.isFinite(cost) ? cost : "none"} outside band ${band.min}–${band.max}`,
  }];
}

function uniqueFortressFailures(stage, stages) {
  const pattern = JSON.stringify(fortressPattern(stage));
  const failures = [];
  for (const other of stages) {
    if (other.level === stage.level) continue;
    if (JSON.stringify(fortressPattern(other)) !== pattern) continue;
    failures.push({
      rule: "unique-fortress",
      cells: fortressCells(stage).map((cell) => [cell.column, cell.row]),
      detail: `fortress pattern matches stage ${other.level}`,
    });
    break;
  }
  return failures;
}

export function mirrorRatio(stage) {
  let equal = 0;
  let total = 0;
  for (let row = 0; row < GRID.rows; row += 1) {
    for (let column = 0; column < GRID.columns; column += 1) {
      total += 1;
      const here = elementAt(stage, column, row);
      const there = elementAt(stage, GRID.columns - 1 - column, row);
      if (normalized(here) === normalized(there)) equal += 1;
    }
  }
  return total === 0 ? 0 : equal / total;
}

function asymmetryFailures(stage) {
  if (stage.level === 1) return [];
  const ratio = mirrorRatio(stage);
  if (ratio <= MIRROR_LIMIT) return [];
  return [{
    rule: "asymmetry",
    cells: [],
    detail: `mirror-equal cell share ${(ratio * 100).toFixed(1)}% exceeds ${MIRROR_LIMIT * 100}%`,
  }];
}

function fairStartFailures(stage) {
  const failures = [];
  const spawns = stage.spawns.player;
  const spawn = spawns[0];
  if (spawn) {
    const exits = [];
    for (const step of STEPS) {
      const column = spawn.column + step.column;
      const row = spawn.row + step.row;
      if (inside(column, row) && standable(elementAt(stage, column, row))) exits.push([column, row]);
    }
    if (exits.length < FAIR_START_EXITS) {
      failures.push({
        rule: "fair-start",
        cells: [[spawn.column, spawn.row]],
        detail: `player spawn has ${exits.length} exit${exits.length === 1 ? "" : "s"}`,
      });
    }
    for (const gate of stage.spawns.enemy) {
      const blocked = shotBlockedBetween(stage, gate, spawn);
      if (blocked === false) {
        failures.push({
          rule: "fair-start",
          cells: [[gate.column, gate.row], [spawn.column, spawn.row]],
          detail: `gate (${gate.column},${gate.row}) has a line of fire to the player spawn`,
        });
      }
    }
  }
  return failures;
}

function identityFailures(stage, encounter) {
  const failures = [];
  if (typeof stage.landmark !== "string" || stage.landmark.length === 0) {
    failures.push({ rule: "identity", cells: [], detail: "no landmark declared" });
  }
  if (typeof stage.tacticalIdea !== "string" || stage.tacticalIdea.length === 0) {
    failures.push({ rule: "identity", cells: [], detail: "no tacticalIdea declared" });
  }
  const hasBoss = encounter !== null
    && encounter.roster.some((entry) => BOSSES[typeof entry === "string" ? entry : entry?.unit]);
  if (hasBoss) {
    const gate = stage.bossGate ?? null;
    if (gate === null || !Number.isInteger(gate.column) || !Number.isInteger(gate.row)) {
      failures.push({ rule: "identity", cells: [], detail: "boss stage declares no bossGate" });
    } else {
      for (let row = gate.row + 1; row <= gate.row + BOSS_ARENA.rows; row += 1) {
        for (let column = gate.column - 1; column <= gate.column + BOSS_ARENA.columns - 2; column += 1) {
          if (!inside(column, row) || !walkable(elementAt(stage, column, row), false)) {
            failures.push({
              rule: "identity",
              cells: [[column, row]],
              detail: `boss arena cell (${column},${row}) is not open`,
            });
          }
        }
      }
    }
  }
  return failures;
}

function onePlayerSpawnFailures(stage) {
  if (stage.spawns.player.length === 1) return [];
  return [{
    rule: "one-player-spawn",
    cells: stage.spawns.player.map((spawn) => [spawn.column, spawn.row]),
    detail: `${stage.spawns.player.length} player spawns`,
  }];
}

export function stageFailures(stage, { stages = STAGES, encounters = ENCOUNTERS } = {}) {
  const encounter = encounters.find((entry) => entry.level === stage.level) ?? null;
  return [
    ...reachFailures(stage),
    ...breachFailures(stage),
    ...uniqueFortressFailures(stage, stages),
    ...asymmetryFailures(stage),
    ...fairStartFailures(stage),
    ...identityFailures(stage, encounter),
    ...onePlayerSpawnFailures(stage),
  ].map((failure) => ({ stage: stage.level, ...failure }));
}

export function evaluateStages(stages = STAGES, encounters = ENCOUNTERS) {
  const report = new Map();
  for (const stage of stages) {
    report.set(stage.level, stageFailures(stage, { stages, encounters }));
  }
  return report;
}

export function rulesBroken(failures) {
  return [...new Set(failures.map((failure) => failure.rule))].sort();
}

export function longestOpenRun(stage, cells) {
  const keys = new Set(cells.map(([column, row]) => `${column},${row}`));
  let longest = 0;
  for (const [column, row] of cells) {
    for (const step of [STEPS[1], STEPS[3]]) {
      let c = column + step.column;
      let r = row + step.row;
      while (inside(c, r) && !shotOpaque(elementAt(stage, c, r))) {
        if (keys.has(`${c},${r}`)) longest = Math.max(longest, Math.abs(c - column) + Math.abs(r - row) + 1);
        c += step.column;
        r += step.row;
      }
    }
  }
  return longest;
}

export function canopy(stage) {
  const seen = new Set();
  let cells = 0;
  let groves = 0;
  for (let row = 0; row < GRID.rows; row += 1) {
    for (let column = 0; column < GRID.columns; column += 1) {
      if (elementAt(stage, column, row) !== "trees") continue;
      cells += 1;
      if (seen.has(`${column},${row}`)) continue;
      groves += 1;
      seen.add(`${column},${row}`);
      const stack = [[column, row]];
      while (stack.length > 0) {
        const [c, r] = stack.pop();
        for (const step of STEPS) {
          const nc = c + step.column;
          const nr = r + step.row;
          const key = `${nc},${nr}`;
          if (seen.has(key) || elementAt(stage, nc, nr) !== "trees") continue;
          seen.add(key);
          stack.push([nc, nr]);
        }
      }
    }
  }
  return { cells, share: cells / (GRID.columns * GRID.rows), groves };
}
