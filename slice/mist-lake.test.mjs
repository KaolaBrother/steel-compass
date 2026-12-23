import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { circleContact, pointInShape, prepareShape } from "./geom.mjs";
import { evaluateMedals } from "./medals.mjs";
import { LAKE, MIST_LAKE, MIST_LAKE_ENCOUNTER, MIST_LAKE_MEDALS } from "./arenas/mist-lake.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { along, measure } from "./train.mjs";
import { ARENA_BUDGET, HIVE } from "./tuning.mjs";

const compiled = compileArena(MIST_LAKE);
const IDLE = { move: { x: 0, y: 0 }, aim: null, fire: false, assist: false };
const deep = (x, y) => compiled.water.some((w) => w.depth === "deep" && pointInShape(w.shape, x, y));
const earned = (log, state = {}) => evaluateMedals(log, state, MIST_LAKE_MEDALS).filter((m) => m.earned).map((m) => m.id);

test("Mist Lake passes every arena rule and stays inside the budget", () => {
  assert.deepEqual(evaluateArena(MIST_LAKE, { only: STAGE_RULE_NAMES }).failures, []);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("first two landings to hold, then the hive, with a support charge on the way", () => {
  assert.deepEqual(validateStage(MIST_LAKE_ENCOUNTER, compiled).problems, []);
  assert.deepEqual(MIST_LAKE_ENCOUNTER.phases.map((p) => p.objective.kind), ["hold", "hunt"]);
  assert.equal(MIST_LAKE_ENCOUNTER.phases[1].objective.boss, "hive");
  assert.deepEqual(MIST_LAKE_ENCOUNTER.phases[0].objective.zones.map((z) => z.name), [LAKE.landings[0].name, LAKE.landings[2].name]);
  const carried = MIST_LAKE_ENCOUNTER.phases.flatMap((p) => p.beats).flatMap((b) => b.units).map((u) => u.carrier).filter(Boolean);
  assert.ok(carried.length <= 6 && carried.includes("support-charge"));
  assert.equal(MIST_LAKE_MEDALS.filter((m) => m.secret && m.hint).length, 1);
});

test("the hive swims on deep water from its entry to every station and between them", () => {
  const spots = [LAKE.entry, ...LAKE.stations];
  for (const spot of spots) assert.ok(deep(...spot), `${spot}`);
  for (const [k, a] of LAKE.stations.entries()) for (const b of LAKE.stations.slice(k + 1)) {
    let wet = 0;
    for (let i = 0; i <= 20; i += 1) wet += deep(a[0] + ((b[0] - a[0]) * i) / 20, a[1] + ((b[1] - a[1]) * i) / 20) ? 1 : 0;
    assert.ok(wet >= 17, `${a} to ${b}: ${wet} of 21 on the water`);
  }
});

test("each landing starts and ends in the lake, crosses the shore and has room for the hull", () => {
  assert.equal(LAKE.landings.length, 3);
  const walls = compiled.solids.filter((s) => s.material !== "water").map((s) => ({ material: s.material, shape: prepareShape(s.shape) }));
  for (const { name, path } of LAKE.landings) {
    const track = measure(path, false);
    assert.ok(deep(...path[0]) && deep(...path.at(-1)), name);
    let dry = 0;
    for (let s = 0; s <= track.length; s += 0.5) {
      const [x, y] = along(track, s);
      if (!deep(x, y)) dry += 0.5;
      for (const wall of walls) assert.ok(circleContact({}, wall.shape, x, y, HIVE.width / 2) <= 0, `${name} meets ${wall.material} at ${x.toFixed(1)}, ${y.toFixed(1)}`);
    }
    assert.ok(dry > 12, `${name} has ${dry} m of beach`);
  }
});

test("an idle player does not win and the bot does", () => {
  for (const seed of [5, 9, 13]) {
    const sim = createArenaSlice(MIST_LAKE_ENCOUNTER, { seed, lives: 3 });
    while (sim.state.outcome === null && sim.state.time < 240) stepArenaSlice(sim, IDLE);
    assert.notEqual(sim.state.outcome, "level-complete", `seed ${seed}`);
    assert.equal(sim.state.phase, 0, "an idle player does not get past the first task");
  }
  const wins = [1, 2, 3, 4, 5, 6].map((seed) => runArenaStage({ stage: MIST_LAKE_ENCOUNTER, bot: "stage", seed, lives: 3 }).outcome).filter((o) => o === "level-complete").length;
  assert.ok(wins >= 3, `${wins} of 6`);
});

test("a run without a sting earns its medal, one sting loses it", () => {
  const won = { outcome: "level-complete" };
  assert.ok(earned([], won).includes("unstung"));
  assert.ok(!earned([{ type: "wasp-struck", faction: "player" }], won).includes("unstung"));
  assert.ok(earned([{ type: "wasp-struck", faction: "enemy" }], won).includes("unstung"));
  assert.ok(!earned([], { outcome: "game-over" }).includes("unstung"));
});

test("a whole run survives a snapshot in the middle", () => {
  const sim = createArenaSlice(MIST_LAKE_ENCOUNTER, { seed: 2, lives: 3 });
  const bot = createStageBot("stage");
  while (sim.state.time < 25) stepArenaSlice(sim, bot(sim));
  const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [MIST_LAKE_ENCOUNTER] });
  for (let k = 0; k < 1200; k += 1) {
    stepArenaSlice(sim, IDLE);
    stepArenaSlice(copy, IDLE);
  }
  assert.equal(arenaHash(copy), arenaHash(sim));
});
