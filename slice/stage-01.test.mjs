import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { ARENA_ALLOW, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { createArenaSlice, stepArenaSlice } from "./arena-slice.mjs";
import { STAGE_01, STAGE_01_ENCOUNTER } from "./arenas/stage-01.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA_BUDGET, ARMOUR, DIRECTOR, UNITS } from "./tuning.mjs";

const compiled = compileArena(STAGE_01);

test("Market Plaza passes every arena rule with an empty allow-list", () => {
  assert.equal(ARENA_ALLOW.length, 0);
  const result = evaluateArena(STAGE_01);
  assert.deepEqual(result.failures, []);
  assert.equal(result.measures.breach, 1);
  assert.ok(result.measures.startExits >= 2);
});

test("Market Plaza is stage 1 of the courtyard: a fountain, five streets, a bell tower and one supply point", () => {
  assert.equal(STAGE_01.level, 1);
  assert.equal(STAGE_01.biome, "courtyard");
  assert.equal(compiled.markers.gates.length, 5);
  assert.equal(compiled.markers.supply.length, 1);
  assert.ok(compiled.markers.beacon);
  assert.equal(compiled.water.length, 1);
  assert.equal(compiled.water[0].depth, "deep");
  const towers = compiled.props.filter((p) => p.kind === "topple" && p.form === "tower");
  assert.equal(towers.length, 1);
  assert.ok(towers[0].falls.length >= 2);
});

test("Market Plaza stays inside the arena budget", () => {
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
  assert.ok(compiled.budget.lamps > 0);
});

test("the encounter defends the beacon, then hunts one Heavy, with one supply drop between", () => {
  const { roster, marked, problems } = validateStage(STAGE_01_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.equal(marked, 1);
  assert.equal(STAGE_01_ENCOUNTER.arena, STAGE_01);
  assert.equal(STAGE_01_ENCOUNTER.level, STAGE_01.level);
  assert.deepEqual(STAGE_01_ENCOUNTER.phases.map((p) => p.objective.kind), ["defend", "hunt"]);
  const target = STAGE_01_ENCOUNTER.phases[1].beats.flatMap((b) => b.units).find((u) => u.mark);
  assert.equal(UNITS[target.unit].armor, "heavy");
  assert.equal(ARMOUR.classes[UNITS[target.unit].armor].front, 0);
  const sim = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 1 });
  assert.equal(sim.state.upgrades.dropsLeft, STAGE_01_ENCOUNTER.phases.length - 1);
});

test("a defender run lands one supply drop, picks a card and reaches the hunt", () => {
  const sim = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 2 });
  const bot = createStageBot("defender");
  const seen = [];
  for (let k = 0; k < 20000 && sim.state.outcome === null; k += 1) {
    for (const e of stepArenaSlice(sim, bot(sim))) seen.push(e.type);
  }
  const count = (type) => seen.filter((t) => t === type).length;
  assert.equal(count("supply-landed"), 1);
  assert.equal(count("upgrade-offered"), 1);
  assert.equal(count("upgrade-picked"), 1);
  assert.ok(seen.includes("phase-changed"));
  assert.equal(sim.state.phase, 1);
});

test("on a few seeds the idle bot loses and the defender bot clears", () => {
  const seeds = [1, 2, 3, 4];
  for (const seed of seeds) assert.equal(runArenaStage({ stage: STAGE_01_ENCOUNTER, bot: "idle", seed }).outcome, "game-over");
  const cleared = seeds.filter((seed) => runArenaStage({ stage: STAGE_01_ENCOUNTER, bot: "defender", seed }).outcome === "level-complete");
  assert.ok(cleared.length >= seeds.length - 1, `defender cleared ${cleared.length} of ${seeds.length}`);
});
