import test from "node:test";
import assert from "node:assert/strict";
import { ENCOUNTERS } from "./encounters.mjs";
import { GRID, STAGES } from "./stage-layouts.mjs";

const passable = new Set(["empty", "trees", "player_spawn", "enemy_spawn"]);
const steps = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function element(stage, column, row) {
  if (column < 0 || column >= GRID.columns || row < 0 || row >= GRID.rows) return "steel";
  return stage.cells[row][column];
}

function neighbors(stage, column, row) {
  return steps
    .map(([dc, dr]) => [column + dc, row + dr])
    .filter(([c, r]) => passable.has(element(stage, c, r)));
}

function distance(stage, from, to, blocked) {
  const key = ([c, r]) => `${c},${r}`;
  const seen = new Set([key(from), blocked]);
  const queue = [[...from, 0]];
  for (let head = 0; head < queue.length; head += 1) {
    const [c, r, d] = queue[head];
    if (c === to[0] && r === to[1]) return d;
    for (const next of neighbors(stage, c, r)) {
      const nk = key(next);
      if (seen.has(nk)) continue;
      seen.add(nk);
      queue.push([...next, d + 1]);
    }
  }
  return Infinity;
}

function shortestLoop(stage, column, row) {
  const starts = neighbors(stage, column, row);
  let best = Infinity;
  for (let a = 0; a < starts.length; a += 1) {
    for (let b = a + 1; b < starts.length; b += 1) {
      best = Math.min(best, distance(stage, starts[a], starts[b], `${column},${row}`) + 2);
    }
  }
  return best;
}

test("citadel corridors give every bulwark cell a loop of at most fourteen cells", () => {
  const stage = STAGES[6];
  const failures = [];
  for (let row = 0; row < GRID.rows; row += 1) {
    for (let column = 0; column < GRID.columns; column += 1) {
      if (!passable.has(element(stage, column, row))) continue;
      const loop = shortestLoop(stage, column, row);
      if (loop > 14) failures.push([column, row, loop]);
    }
  }
  assert.deepEqual(failures, []);
});

test("citadel gate opens into a five-by-five pillar arena and a mixed-material fortress", () => {
  const stage = STAGES[6];
  assert.deepEqual(stage.bossGate, { column: 6, row: 1 });
  for (let row = 3; row <= 7; row += 1) {
    for (let column = 4; column <= 8; column += 1) {
      const pillar = (column === 5 || column === 7) && (row === 5 || row === 7);
      assert.equal(element(stage, column, row), pillar ? "steel" : "empty", `${column},${row}`);
    }
  }
  assert.equal(element(stage, 5, 10), "steel");
  assert.equal(element(stage, 6, 10), "brick");
  assert.equal(element(stage, 7, 10), "steel");
  assert.equal(element(stage, 6, 12), "eagle");
});

test("citadel roster opens with a lone bulwark and carries shell and freeze before the marshal", () => {
  const encounter = ENCOUNTERS[6];
  assert.equal(encounter.revision, 2);
  assert.deepEqual(encounter.roster[0], { unit: "bulwark", intent: "raid" });
  assert.equal(encounter.roster.at(-1), "marshal");
  assert.equal(encounter.maxActive, 3);
  const bossOrdinal = encounter.roster.length;
  const carriers = encounter.carriers.map((carrier) => [carrier.ordinal, carrier.pickup]);
  assert.ok(carriers.some(([ordinal, pickup]) => pickup === "heavy-shell" && ordinal < bossOrdinal));
  assert.ok(carriers.some(([ordinal, pickup]) => pickup === "freeze-enemies" && ordinal < bossOrdinal));
});

const laneA = [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [3, 2], [3, 3], [4, 3], [4, 4], [5, 4], [5, 5], [6, 5], [6, 6], [6, 7], [7, 7], [7, 8], [8, 8], [8, 9], [9, 9], [9, 10], [10, 10], [10, 11], [11, 11], [11, 12], [12, 12]];
const laneB = [[12, 0], [12, 1], [11, 1], [11, 2], [10, 2], [10, 3], [9, 3], [9, 4], [8, 4], [8, 5], [7, 5], [7, 6], [6, 6], [5, 6], [5, 7], [4, 7], [4, 8], [3, 8], [3, 9], [2, 9], [2, 10], [1, 10], [1, 11], [1, 12], [0, 12]];

test("foundry lanes run corner to corner in steps and share only the centre crossing", () => {
  const stage = STAGES[7];
  for (const lane of [laneA, laneB]) {
    assert.ok(lane.length >= 9);
    for (const [column, row] of lane) assert.ok(passable.has(element(stage, column, row)), `${column},${row}`);
  }
  const a = new Set(laneA.map((cell) => cell.join(",")));
  const shared = laneB.filter((cell) => a.has(cell.join(",")));
  assert.deepEqual(shared, [[6, 6]]);
});

test("foundry depots carry brick cover and side canopy over a wedge fortress", () => {
  const stage = STAGES[7];
  let bricks = 0;
  let westTrees = 0;
  let eastTrees = 0;
  for (let row = 1; row <= 11; row += 1) {
    for (let column = 0; column < GRID.columns; column += 1) {
      if (element(stage, column, row) === "brick") bricks += 1;
      if (element(stage, column, row) !== "trees") continue;
      if (column < 6 && row >= 3 && row <= 9) westTrees += 1;
      if (column > 6 && row >= 3 && row <= 9) eastTrees += 1;
    }
  }
  assert.ok(bricks >= 20);
  assert.ok(westTrees >= 4);
  assert.ok(eastTrees >= 4);
  assert.equal(element(stage, 6, 10), "brick");
  assert.equal(element(stage, 5, 11), "brick");
  assert.equal(element(stage, 6, 11), "brick");
  assert.equal(element(stage, 7, 11), "brick");
  assert.equal(element(stage, 6, 12), "eagle");
});

test("foundry roster fields fourteen mixed-intent raiders with the required support carriers", () => {
  const encounter = ENCOUNTERS[7];
  assert.equal(encounter.revision, 2);
  assert.equal(encounter.roster.length, 14);
  assert.equal(encounter.maxActive, 4);
  assert.deepEqual(new Set(encounter.roster.map((entry) => entry.intent)), new Set(["raid", "hunt", "roam"]));
  assert.ok(encounter.roster.some((entry) => entry.unit === "rail" && entry.intent === "hunt"));
  assert.ok(encounter.roster.filter((entry) => entry.unit === "mortar" && entry.intent === "hunt").length >= 2);
  const pickups = encounter.carriers.map((carrier) => carrier.pickup);
  assert.ok(pickups.includes("eagle-ward"));
  assert.ok(pickups.includes("air-support"));
  assert.ok(pickups.includes("rapid-fire"));
});
