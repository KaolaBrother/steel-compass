import test from "node:test";
import assert from "node:assert/strict";

import { ENCOUNTERS } from "./encounters.mjs";
import { createSlice, stepSlice } from "./game-slice.mjs";
import { GRID, STAGES, elementAt } from "./stage-layouts.mjs";
import { SIM, runSeedSet, runStage } from "./sim-harness.mjs";

const BUNKER = STAGES[2];
const BRIDGE = STAGES[3];
const BRIDGE_CELLS = ["5,4", "6,4", "7,4", "5,5", "6,5", "7,5"];
const FORD_CELLS = ["1,4", "1,5"];
const DT = 1 / 30;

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

test("an idle player loses the Eagle on stages 3 and 4 in 20 of 20 seeds", () => {
  for (const level of [3, 4]) {
    const runs = runSeedSet({ level });
    assert.equal(runs.filter((run) => run.eagleLost).length, SIM.seeds, `stage ${level}`);
  }
});

test("the first mortar on stage 3 arrives alone and its first shell falls on open ground", () => {
  const encounter = ENCOUNTERS[2];
  assert.deepEqual(encounter.roster[0], { unit: "mortar", intent: "hunt" });
  const spawn = BUNKER.spawns.player[0];
  const open = [[0, -1], [-1, 0], [0, -2], [-1, -1]]
    .filter(([dc, dr]) => ["empty", "trees"].includes(elementAt(BUNKER, spawn.column + dc, spawn.row + dr)));
  assert.equal(open.length, 4);
  for (let seed = 1; seed <= SIM.seeds; seed += 1) {
    const log = eventLog(3, seed);
    const second = log.filter((event) => event.type === "enemy-spawned")[1];
    const impact = log.find((event) => event.type === "mortar-impact");
    assert.ok(impact.at < second.at, `seed ${seed}`);
    assert.deepEqual([impact.column, impact.row], [spawn.column, spawn.row], `seed ${seed}`);
  }
});

test("with an idle player a mortar shell lands within 3 cells of the Eagle in every seed", () => {
  const eagle = BUNKER.base;
  for (let seed = 1; seed <= SIM.seeds; seed += 1) {
    const near = eventLog(3, seed).filter((event) => event.type === "mortar-impact"
      && Math.max(Math.abs(event.column - eagle.column), Math.abs(event.row - eagle.row)) <= 3);
    assert.ok(near.length >= 1, `seed ${seed}`);
  }
});

test("the canal on stage 4 has exactly two crossings", () => {
  assert.equal(groundComponents(BRIDGE, []), 1);
  assert.equal(groundComponents(BRIDGE, BRIDGE_CELLS), 1);
  assert.equal(groundComponents(BRIDGE, FORD_CELLS), 1);
  assert.equal(groundComponents(BRIDGE, [...BRIDGE_CELLS, ...FORD_CELLS]), 2);
});

test("enemies on stage 4 use both the bridge and the ford, mostly the bridge", () => {
  let ford = 0;
  let bridge = 0;
  for (let seed = 1; seed <= SIM.seeds; seed += 1) {
    const slice = createSlice({
      stage: BRIDGE,
      wave: { encounter: 4 },
      enemySeed: seed * SIM.seedStep,
      player: { invincible: 1e9 },
    });
    const crossed = new Set();
    for (let i = 0; i < SIM.seconds / DT && slice.outcome === null; i += 1) {
      stepSlice(slice, {}, DT);
      for (const enemy of slice.enemies) {
        const column = Math.round((enemy.x - GRID.origin.x) / GRID.cellSize);
        const row = Math.round((enemy.y - GRID.origin.y) / GRID.cellSize);
        const key = `${column},${row}`;
        if (crossed.has(enemy.id) || ![...BRIDGE_CELLS, ...FORD_CELLS].includes(key)) continue;
        crossed.add(enemy.id);
        if (FORD_CELLS.includes(key)) ford += 1;
        else bridge += 1;
      }
    }
  }
  const share = ford / (ford + bridge);
  assert.ok(share > 0.2 && share < 0.4, `ford share ${share}`);
});

test("the Bridge Guard reaches its arena in 20 of 20 seeds", () => {
  const gate = BRIDGE.bossGate;
  for (let seed = 1; seed <= SIM.seeds; seed += 1) {
    const slice = createSlice({
      stage: BRIDGE,
      wave: { encounter: 4, remaining: 1 },
      enemySeed: seed * SIM.seedStep,
      player: { invincible: 1e9 },
    });
    let done = null;
    for (let i = 0; i < 20 / DT && done === null; i += 1) {
      done = stepSlice(slice, {}, DT).find((event) => event.type === "duel-entrance-completed") ?? null;
    }
    assert.ok(done, `seed ${seed}`);
    assert.ok(BRIDGE_CELLS.includes(`${Math.round((done.x - GRID.origin.x) / GRID.cellSize)},${Math.round((done.y - GRID.origin.y) / GRID.cellSize)}`), `seed ${seed}`);
    assert.deepEqual([gate.column, gate.row], [6, 3]);
  }
});

test("two runs of stages 3 and 4 with the same seed give the same event log", () => {
  for (const level of [3, 4]) {
    assert.deepEqual(eventLog(level, 7), eventLog(level, 7), `stage ${level}`);
    const a = runStage({ level, seed: 5, player: "defender" });
    const b = runStage({ level, seed: 5, player: "defender" });
    assert.deepEqual([a.outcome, a.time, a.counts], [b.outcome, b.time, b.counts], `stage ${level}`);
  }
});
