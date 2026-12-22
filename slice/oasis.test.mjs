import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "./arena/compile.mjs";
import { ARENA_ALLOW, STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { ANVIL_POST, OASIS, OASIS_ENCOUNTER, OASIS_MEDALS, WELLS } from "./arenas/oasis.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { evaluateMedals } from "./medals.mjs";
import { createStageBot } from "./sim-harness.mjs";
import { ARENA_BUDGET, SIM } from "./tuning.mjs";

const compiled = compileArena(OASIS);
const PARKED = { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false };

function play(seed, bot, lives = 3) {
  const sim = createArenaSlice(OASIS_ENCOUNTER, { seed, lives });
  const act = createStageBot(bot);
  const log = [...sim.events];
  while (sim.state.outcome === null && sim.state.time < 600) log.push(...stepArenaSlice(sim, act(sim)));
  return { state: sim.state, log, earned: evaluateMedals(log, sim.state, OASIS_MEDALS).filter((m) => m.earned).map((m) => m.id) };
}

test("Oasis Camp passes every arena rule with an empty allow-list and stays inside the budget", () => {
  assert.equal(ARENA_ALLOW.length, 0);
  assert.deepEqual(evaluateArena(OASIS, { only: STAGE_RULE_NAMES }).failures, []);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("the oasis is a walled camp round a deep pool, with palms and two wells", () => {
  assert.deepEqual([OASIS.level, OASIS.biome, OASIS.look], [4, "desert", "oasis"]);
  assert.equal(compiled.water.filter((w) => w.depth === "deep").length, 1);
  assert.equal(compiled.props.filter((p) => p.form === "tree").length, 4);
  assert.equal(WELLS.length, 2);
});

test("the encounter frees the heavy tank, then holds both wells", () => {
  assert.deepEqual(validateStage(OASIS_ENCOUNTER, compiled).problems, []);
  assert.deepEqual(OASIS_ENCOUNTER.phases.map((p) => p.objective.kind), ["rescue", "hold"]);
  const [anvil] = OASIS_ENCOUNTER.phases[0].objective.captives;
  assert.deepEqual([anvil.name, anvil.unit, anvil.at], ["铁砧", "armor", [...ANVIL_POST]]);
  assert.equal(OASIS_MEDALS.length, 4);
});

test("the guards stay in a ring round the captive while the player waits at the start", () => {
  const sim = createArenaSlice(OASIS_ENCOUNTER, { seed: 1 });
  sim.state.player.invincible = Infinity;
  const guards = OASIS_ENCOUNTER.phases[0].objective.captives[0].guards.length;
  for (let k = 0; k < Math.round(10 / SIM.dt); k += 1) stepArenaSlice(sim, PARKED);
  const near = sim.state.enemies.filter((t) => Math.hypot(t.x - ANVIL_POST[0], t.y - ANVIL_POST[1]) < 16);
  assert.ok(near.length >= guards, `${near.length} tanks round him`);
});

test("a blow by the captive before he is freed earns nothing", () => {
  const blow = { type: "tank-hit", faction: "enemy", source: "player", owner: 9, zone: "rear", sp: 0 };
  const hammer = (log) => evaluateMedals(log, {}, OASIS_MEDALS).find((m) => m.id === "hammer-blow").earned;
  assert.equal(hammer([blow]), false);
  assert.equal(hammer([{ type: "captive-freed" }, blow]), true);
});

test("a snapshot in the middle of the fight plays on to the same state", () => {
  const sim = createArenaSlice(OASIS_ENCOUNTER, { seed: 4 });
  const opening = createStageBot("stage");
  for (let k = 0; k < Math.round(30 / SIM.dt); k += 1) stepArenaSlice(sim, opening(sim));
  assert.equal(sim.state.outcome, null);
  const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))));
  assert.equal(arenaHash(copy), arenaHash(sim));
  const [a, b] = [createStageBot("stage"), createStageBot("stage")];
  for (let k = 0; k < Math.round(10 / SIM.dt); k += 1) {
    stepArenaSlice(sim, a(sim));
    stepArenaSlice(copy, b(copy));
  }
  assert.equal(arenaHash(copy), arenaHash(sim));
});

test("a player who does nothing loses and earns no medal", () => {
  for (const seed of [1, 2, 3, 4]) {
    const { state, earned } = play(seed, "idle");
    assert.equal(state.outcome, "game-over");
    assert.deepEqual(earned, []);
  }
});

test("whole games of the bot clear the stage and earn all four medals", () => {
  const missing = new Set(["first-well", "palm-fall", "anvil-stands", "hammer-blow"]);
  let won = 0;
  for (let seed = 1; seed <= 60 && missing.size > 0; seed += 1) {
    const { state, earned } = play(seed, "stage");
    if (state.outcome === "level-complete") won += 1;
    for (const id of earned) missing.delete(id);
  }
  assert.deepEqual([...missing], []);
  assert.ok(won > 0);
});
