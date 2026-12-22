import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "./arena/compile.mjs";
import { ARENA_ALLOW, STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { ARCH_POST, TWIN_GORGE, TWIN_GORGE_ENCOUNTER, TWIN_GORGE_MEDALS, WEST_POST } from "./arenas/twin-gorge.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { evaluateMedals } from "./medals.mjs";
import { createStageBot } from "./sim-harness.mjs";
import { ARENA_BUDGET, SIM, SPECIALISTS } from "./tuning.mjs";

const compiled = compileArena(TWIN_GORGE);
const PARKED = { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false };

function play(seed, bot, lives = 3) {
  const sim = createArenaSlice(TWIN_GORGE_ENCOUNTER, { seed, lives });
  const act = createStageBot(bot);
  const log = [...sim.events];
  while (sim.state.outcome === null && sim.state.time < 600) log.push(...stepArenaSlice(sim, act(sim)));
  return { state: sim.state, log, earned: evaluateMedals(log, sim.state, TWIN_GORGE_MEDALS).filter((m) => m.earned).map((m) => m.id) };
}

test("Twin Gorge passes every arena rule with an empty allow-list and stays inside the budget", () => {
  assert.equal(ARENA_ALLOW.length, 0);
  assert.deepEqual(evaluateArena(TWIN_GORGE, { only: STAGE_RULE_NAMES }).failures, []);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("one mesa stands between the two canyons, and only its two ends lead down", () => {
  assert.deepEqual([TWIN_GORGE.level, TWIN_GORGE.biome, TWIN_GORGE.look], [5, "desert", "gorge"]);
  assert.equal(TWIN_GORGE.terrain.filter((t) => t.terrain === "plateau").length, 1);
  const ramps = TWIN_GORGE.terrain.filter((t) => t.terrain === "ramp");
  assert.equal(ramps.length, 2);
  const middle = ramps.map((r) => r.quad.reduce((sum, [, y]) => sum + y, 0) / 4).sort((a, b) => a - b);
  assert.ok(middle[0] < -14 && middle[1] > 14, "one ramp at the north end, one at the south end");
});

test("the encounter pushes two unlike lanes and sends one transport", () => {
  assert.deepEqual(validateStage(TWIN_GORGE_ENCOUNTER, compiled).problems, []);
  const [phase] = TWIN_GORGE_ENCOUNTER.phases;
  assert.equal(phase.objective.kind, "push");
  assert.deepEqual(phase.objective.lanes.map((l) => l.outpost), [[...WEST_POST], [...ARCH_POST]]);
  const wander = (path) => Math.max(...path.map((p) => p[0])) - Math.min(...path.map((p) => p[0]));
  const [west, east] = phase.objective.lanes.map((l) => wander(l.path));
  assert.ok(west < 3 && east > 8, `west ${west}, east ${east}`);
  assert.equal(phase.beats.flatMap((b) => b.units).filter((u) => u.unit === "transport").length, 1);
  assert.equal(TWIN_GORGE_MEDALS.length, 4);
});

test("without the player's help the front holds for two minutes", () => {
  for (const seed of [1, 2, 3]) {
    const sim = createArenaSlice(TWIN_GORGE_ENCOUNTER, { seed });
    sim.state.player.invincible = Infinity;
    const log = [];
    for (let k = 0; k < Math.round(120 / SIM.dt); k += 1) log.push(...stepArenaSlice(sim, PARKED));
    assert.equal(sim.state.outcome, null);
    assert.equal(log.some((e) => e.type === "base-destroyed"), false);
  }
});

test("shelling both enemy barracks behind held outposts earns the barracks medal", () => {
  const sim = createArenaSlice(TWIN_GORGE_ENCOUNTER, { seed: 1 });
  const { state } = sim;
  const log = [];
  for (const [k, base] of state.strongpoints.filter((s) => s.base === "foe" && s.form === "barracks").entries()) {
    for (let n = 0; n < Math.round(200 / SIM.dt) && base.sp > 0 && state.outcome === null; n += 1) {
      state.lanes.outposts[k].owner = "own";
      state.lanes.outposts[k].fill = 1;
      Object.assign(state.player, { invincible: Infinity, x: base.x, y: base.y + 6 });
      log.push(...stepArenaSlice(sim, { move: { x: 0, y: 0 }, aim: { x: 0, y: -127 }, assist: false, fire: true }));
    }
    log.push(...stepArenaSlice(sim, PARKED));
  }
  assert.equal(evaluateMedals(log, state, TWIN_GORGE_MEDALS).find((m) => m.id === "both-roots").earned, true);
});

test("a transport shot from beyond its reach dies with its hatch shut", () => {
  const [phase] = TWIN_GORGE_ENCOUNTER.phases;
  const [ride] = phase.beats.filter((b) => b.units.some((u) => u.unit === "transport"));
  const sim = createArenaSlice({ ...TWIN_GORGE_ENCOUNTER, phases: [{ ...phase, beats: [{ ...ride, trigger: { at: 1 }, units: ride.units.filter((u) => u.unit === "transport") }] }] }, { seed: 1 });
  const { state, ctx } = sim;
  const away = SPECIALISTS.transport.reach + 3;
  const log = [...sim.events];
  for (let k = 0; k < Math.round(40 / SIM.dt) && !log.some((e) => e.type === "tank-destroyed" && e.target === log.find((q) => q.unit === "transport")?.enemy); k += 1) {
    const t = state.enemies.find((e) => e.unit === "transport");
    let aim = null;
    for (let a = 0; t && aim === null && a < 24; a += 1) {
      const [ux, uy] = [Math.cos((a * Math.PI) / 12), Math.sin((a * Math.PI) / 12)];
      Object.assign(state.player, { invincible: Infinity, x: t.x + ux * away, y: t.y + uy * away });
      if (ctx.visible(state.player, t)) aim = { x: -ux * 127, y: -uy * 127 };
    }
    log.push(...stepArenaSlice(sim, { move: { x: 0, y: 0 }, aim, assist: false, fire: aim !== null }));
  }
  const ridden = log.find((e) => e.type === "enemy-spawned" && e.unit === "transport");
  assert.ok(log.some((e) => e.type === "tank-destroyed" && e.target === ridden.enemy));
  const hatch = (events) => evaluateMedals(events, { outcome: "level-complete" }, TWIN_GORGE_MEDALS).find((m) => m.id === "shut-hatch").earned;
  assert.equal(hatch(log), true);
  assert.equal(hatch([...log, { type: "transport-emptied" }]), false);
  assert.equal(hatch(log.filter((e) => e !== ridden)), false);
});

test("a snapshot in the middle of the fight plays on to the same state", () => {
  const sim = createArenaSlice(TWIN_GORGE_ENCOUNTER, { seed: 4 });
  const opening = createStageBot("push");
  for (let k = 0; k < Math.round(30 / SIM.dt); k += 1) stepArenaSlice(sim, opening(sim));
  assert.equal(sim.state.outcome, null);
  const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))));
  assert.equal(arenaHash(copy), arenaHash(sim));
  const [a, b] = [createStageBot("push"), createStageBot("push")];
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

test("whole games of the bot clear the stage and earn two of its medals", () => {
  const missing = new Set(["from-above", "no-inch"]);
  let won = 0;
  for (let seed = 1; seed <= 60 && missing.size > 0; seed += 1) {
    const { state, earned } = play(seed, "push");
    if (state.outcome === "level-complete") won += 1;
    for (const id of earned) missing.delete(id);
  }
  assert.deepEqual([...missing], []);
  assert.ok(won > 0);
});
