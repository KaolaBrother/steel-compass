import test from "node:test";
import assert from "node:assert/strict";

import { createSlice, stepSlice } from "./game-slice.mjs";
import { GRID, STAGES, elementAt } from "./stage-layouts.mjs";
import { SIM, runSeedSet, runStage, summarize } from "./sim-harness.mjs";
import { breachCost } from "./stage-rules.mjs";

const HARBOUR = STAGES[8];
const SIEGE = STAGES[9];
const WEST_CAUSEWAY = ["1,4", "1,5", "1,6"];
const EAST_CAUSEWAY = ["9,4", "10,4", "9,5", "10,5", "9,6", "10,6"];
const CROWN_COVER = [["3,2", "2,2"], ["8,2", "11,2"], ["6,5", "6,7"]];
const DT = 1 / 30;

function cellKey(x, y) {
  return `${Math.round((x - GRID.origin.x) / GRID.cellSize)},${Math.round((y - GRID.origin.y) / GRID.cellSize)}`;
}

function groundComponents(stage, removed) {
  const blocked = new Set(removed);
  const open = (column, row) => {
    const element = elementAt(stage, column, row);
    return element !== null && element !== "water" && !blocked.has(`${column},${row}`);
  };
  const seen = new Set();
  let components = 0;
  for (let row = 0; row < GRID.rows; row += 1) {
    for (let column = 0; column < GRID.columns; column += 1) {
      if (!open(column, row) || seen.has(`${column},${row}`)) continue;
      components += 1;
      const queue = [[column, row]];
      seen.add(`${column},${row}`);
      for (let head = 0; head < queue.length; head += 1) {
        const [c, r] = queue[head];
        for (const [nc, nr] of [[c, r - 1], [c, r + 1], [c - 1, r], [c + 1, r]]) {
          if (!open(nc, nr) || seen.has(`${nc},${nr}`)) continue;
          seen.add(`${nc},${nr}`);
          queue.push([nc, nr]);
        }
      }
    }
  }
  return components;
}

function crownArena(seed, player = {}) {
  return createSlice({
    stage: SIEGE,
    wave: { encounter: 10, remaining: 1 },
    enemySeed: seed * SIM.seedStep,
    player: { invincible: 1e9, ...player },
  });
}

function eventLog(level, seed) {
  const slice = createSlice({
    stage: STAGES[level - 1],
    wave: { encounter: level },
    enemySeed: seed * SIM.seedStep,
    player: { invincible: 1e9 },
  });
  const log = [];
  for (let i = 0; i < 40 / DT && slice.outcome === null; i += 1) log.push(...stepSlice(slice, {}, DT));
  return log;
}

test("an idle player loses the Eagle on stages 9 and 10 in 20 of 20 seeds", () => {
  for (const level of [9, 10]) {
    const runs = runSeedSet({ level });
    assert.equal(runs.filter((run) => run.eagleLost).length, SIM.seeds, `stage ${level}`);
  }
});

test("about a quarter of stage 9 is water and the harbour is crossed by exactly two causeways", () => {
  const share = HARBOUR.cells.flat().filter((cell) => cell === "water").length / (GRID.columns * GRID.rows);
  assert.ok(share >= 0.22 && share <= 0.3, `water share ${share}`);
  assert.equal(groundComponents(HARBOUR, []), 1);
  assert.equal(groundComponents(HARBOUR, WEST_CAUSEWAY), 1);
  assert.equal(groundComponents(HARBOUR, EAST_CAUSEWAY), 1);
  assert.equal(groundComponents(HARBOUR, [...WEST_CAUSEWAY, ...EAST_CAUSEWAY]), 2);
});

test("enemies on stage 9 reach the bottom third at least a quarter of the time", () => {
  assert.ok(summarize(runSeedSet({ level: 9 })).bottomThirdPct >= 0.25);
});

test("the stage 9 start looks up the west causeway across water and the first rail tank aims from its far end", () => {
  const spawn = HARBOUR.spawns.player[0];
  assert.equal(spawn.column, 1);
  assert.deepEqual([9, 10].map((row) => elementAt(HARBOUR, spawn.column, row)), ["water", "water"]);
  for (let row = 3; row < spawn.row; row += 1) {
    assert.ok(["empty", "trees", "water"].includes(elementAt(HARBOUR, spawn.column, row)), `row ${row}`);
  }
  let farEnd = 0;
  for (let seed = 1; seed <= SIM.seeds; seed += 1) {
    const first = eventLog(9, seed).find((event) => event.type === "special-windup-started" && event.kind === "rail");
    if (first && cellKey(first.x, first.y) === "1,4") farEnd += 1;
  }
  assert.ok(farEnd >= 12, `${farEnd} first windups at the far end`);
});

test("stage 10 takes three bricks to breach", () => {
  assert.equal(breachCost(SIEGE), 3);
});

test("the Citadel Crown reaches its arena from the top-centre gate in 20 of 20 seeds", () => {
  assert.deepEqual([SIEGE.bossGate.column, SIEGE.bossGate.row], [6, 0]);
  for (let seed = 1; seed <= SIM.seeds; seed += 1) {
    const slice = crownArena(seed);
    let done = null;
    for (let i = 0; i < 20 / DT && done === null; i += 1) {
      done = stepSlice(slice, {}, DT).find((event) => event.type === "duel-entrance-completed") ?? null;
    }
    assert.ok(done, `seed ${seed}`);
    assert.equal(cellKey(done.x, done.y), "6,2", `seed ${seed}`);
  }
});

test("each of the Crown's firing lanes has two bricks of cover that its shells shoot away", () => {
  const spots = [{ x: -12, y: -8 }, { x: 12, y: -8 }, { x: 0, y: 6 }];
  CROWN_COVER.forEach((cover, lane) => {
    for (const key of cover) {
      const [column, row] = key.split(",").map(Number);
      assert.equal(elementAt(SIEGE, column, row), "brick", key);
    }
    const slice = crownArena(1, spots[lane]);
    for (let i = 0; i < 40 / DT; i += 1) stepSlice(slice, {}, DT);
    for (const key of cover) assert.equal(slice.stage.walls.get(key).alive, false, key);
  });
});

test("two runs of stages 9 and 10 with the same seed give the same event log", () => {
  for (const level of [9, 10]) {
    assert.deepEqual(eventLog(level, 7), eventLog(level, 7), `stage ${level}`);
    const a = runStage({ level, seed: 5, player: "defender" });
    const b = runStage({ level, seed: 5, player: "defender" });
    assert.deepEqual([a.outcome, a.time, a.counts], [b.outcome, b.time, b.counts], `stage ${level}`);
  }
});
