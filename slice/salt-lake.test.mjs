import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "./arena/compile.mjs";
import { ARENA_ALLOW, STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { PUMP_RIG, SALT_LAKE, SALT_LAKE_ENCOUNTER, SALT_LAKE_MEDALS } from "./arenas/salt-lake.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { evaluateMedals } from "./medals.mjs";
import { createStageBot } from "./sim-harness.mjs";
import { ARENA_BUDGET, SIM } from "./tuning.mjs";

const compiled = compileArena(SALT_LAKE);

function play(seed, bot, lives = 3) {
  const sim = createArenaSlice(SALT_LAKE_ENCOUNTER, { seed, lives });
  const act = createStageBot(bot);
  const log = [...sim.events];
  while (sim.state.outcome === null && sim.state.time < 600) log.push(...stepArenaSlice(sim, act(sim)));
  return { state: sim.state, log, earned: evaluateMedals(log, sim.state, SALT_LAKE_MEDALS).filter((m) => m.earned).map((m) => m.id) };
}

test("White Salt Lake passes every arena rule with an empty allow-list and stays inside the budget", () => {
  assert.equal(ARENA_ALLOW.length, 0);
  assert.deepEqual(evaluateArena(SALT_LAKE, { only: STAGE_RULE_NAMES }).failures, []);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("the salt lake is the widest and emptiest field of the desert, with a causeway from side to side and a storm", () => {
  assert.deepEqual([SALT_LAKE.level, SALT_LAKE.biome, SALT_LAKE.look], [4, "desert", "salt"]);
  assert.deepEqual([SALT_LAKE.size.w, SALT_LAKE.size.h], [88, 70]);
  assert.ok(compiled.weather.storm);
  const { path } = SALT_LAKE_ENCOUNTER.phases[0].objective;
  assert.ok(path.at(-1)[0] - path[0][0] > 70, "the road crosses the lake");
});

test("the encounter stops a column of trucks, then hunts one marked commander among command cars", () => {
  assert.deepEqual(validateStage(SALT_LAKE_ENCOUNTER, compiled).problems, []);
  assert.deepEqual(SALT_LAKE_ENCOUNTER.phases.map((p) => p.objective.kind), ["intercept", "hunt"]);
  const units = SALT_LAKE_ENCOUNTER.phases[1].beats.flatMap((b) => b.units);
  assert.equal(units.filter((u) => u.mark).length, 1);
  assert.equal(units.filter((u) => u.unit === "command").length, 2);
  assert.equal(SALT_LAKE_MEDALS.length, 4);
});

test("the pump rig falls across the road and crushes the truck under it", () => {
  const sim = createArenaSlice({ ...SALT_LAKE_ENCOUNTER, phases: [{ ...SALT_LAKE_ENCOUNTER.phases[0], beats: [] }] }, { seed: 1 });
  const { state } = sim;
  const { at, north } = PUMP_RIG;
  const l = Math.hypot(...north);
  const [ux, uy] = [north[0] / l, north[1] / l];
  const log = [];
  for (let k = 0; k < Math.round(60 / SIM.dt) && state.outcome === null; k += 1) {
    state.player.invincible = Infinity;
    state.player.x = at[0] - ux * 5;
    state.player.y = at[1] - uy * 5;
    for (const t of state.enemies) Object.assign(t, { x: at[0] + ux * 5, y: at[1] + uy * 5, vx: 0, vy: 0 });
    log.push(...stepArenaSlice(sim, { move: { x: 0, y: 0 }, aim: { x: ux * 127, y: uy * 127 }, assist: false, fire: state.enemies.length > 0 }));
    if (log.some((e) => e.type === "style-kill" && e.kind === "crush")) break;
  }
  assert.equal(evaluateMedals(log, state, SALT_LAKE_MEDALS).find((m) => m.id === "rig-drop").earned, true);
});

test("a snapshot in the middle of the fight plays on to the same state", () => {
  const sim = createArenaSlice(SALT_LAKE_ENCOUNTER, { seed: 4 });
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

test("whole games of the bot clear the stage and earn three of its medals", () => {
  const missing = new Set(["dead-end", "no-farewell", "roadside-crate"]);
  let won = 0;
  for (let seed = 1; seed <= 60 && missing.size > 0; seed += 1) {
    const { state, earned } = play(seed, "stage");
    if (state.outcome === "level-complete") won += 1;
    for (const id of earned) missing.delete(id);
  }
  assert.deepEqual([...missing], []);
  assert.ok(won > 0);
});
