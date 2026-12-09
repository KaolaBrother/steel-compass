import assert from "node:assert/strict";
import test from "node:test";

import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { createArenaSlice, normalizeAction, stepArenaSlice } from "./arena-slice.mjs";
import { packActions, recordArenaRun, replayArena } from "./replay.mjs";
import { runArenaStage } from "./sim-harness.mjs";

function wire(value) {
  return JSON.parse(JSON.stringify(value));
}

test("a replay of the quantised action stream ends on the recorded hash, pick included", () => {
  const run = runArenaStage({ bot: "hunter", seed: 3, record: true });
  assert.equal(run.outcome, "level-complete");
  const record = wire(recordArenaRun(PROVING_STAGE, { seed: 3 }, run.actions));
  assert.equal(record.hash, run.hash);
  assert.equal(record.steps, run.actions.length);
  assert.ok(record.actions.some(([, a]) => a.pick !== null), "the stream holds the supply pick");
  assert.ok(record.actions.length < record.steps, "runs of equal actions are packed");
  const live = createArenaSlice(PROVING_STAGE, { seed: 3 });
  const liveEvents = [];
  run.actions.forEach((a, tick) => {
    for (const e of stepArenaSlice(live, a)) liveEvents.push({ tick, ...e });
  });
  const replayed = replayArena(record);
  assert.equal(replayed.matches, true);
  assert.equal(replayed.hash, record.hash);
  assert.equal(replayed.ticks, record.steps);
  assert.equal(replayed.sim.state.outcome, "level-complete");
  assert.deepEqual(replayed.events, liveEvents);
});

test("a changed action or a changed stage does not replay to the recorded hash", () => {
  const run = runArenaStage({ bot: "defender", seed: 4, record: true, seconds: 30 });
  const record = recordArenaRun(PROVING_STAGE, { seed: 4 }, run.actions);
  const tampered = wire(record);
  const k = tampered.actions.findIndex(([, a]) => a.move.x !== 0 || a.move.y !== 0);
  tampered.actions[k][1].move.x = -tampered.actions[k][1].move.x || 50;
  assert.equal(replayArena(tampered).matches, false);
  const changed = { ...PROVING_STAGE, par: 1 };
  assert.throws(() => replayArena(wire(record), { stages: [changed] }), /changed since the replay was recorded/);
  assert.throws(() => replayArena({ kind: "slice" }), /not an arena replay/);
});

test("packing keeps every step's applied action", () => {
  const actions = [{ move: { x: 3.4, y: 0 } }, { move: { x: 3, y: 0 } }, { fire: true }, null, {}];
  const packed = packActions(actions);
  assert.deepEqual(packed.map(([n]) => n), [2, 1, 2]);
  const unpacked = packed.flatMap(([n, a]) => Array.from({ length: n }, () => a));
  assert.deepEqual(unpacked, actions.map(normalizeAction));
});
