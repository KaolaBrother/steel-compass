import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { validateStage } from "./ai/director.mjs";
import { BEACHHEAD, BEACHHEAD_ENCOUNTER, BEACHHEAD_MEDALS, EAST_POST, STORM_GATE, WEST_POST } from "./arenas/beachhead.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { evaluateMedals } from "./medals.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA_BUDGET, DIRECTOR, DRIVE, LANES, SIM } from "./tuning.mjs";

const compiled = compileArena(BEACHHEAD);
const PARKED = { move: { x: 0, y: 0 }, aim: null, fire: false, assist: false };

function play(bot, seed, seconds = 600) {
  const sim = createArenaSlice(BEACHHEAD_ENCOUNTER, { seed });
  const act = createStageBot(bot);
  const log = [...sim.events];
  while (sim.state.outcome === null && sim.state.time < seconds) log.push(...stepArenaSlice(sim, act(sim)));
  return { state: sim.state, log, earned: evaluateMedals(log, sim.state, BEACHHEAD_MEDALS).filter((m) => m.earned).map((m) => m.id) };
}

function safe(options = {}) {
  const sim = createArenaSlice(BEACHHEAD_ENCOUNTER, { seed: 1, ...options });
  sim.state.player.invincible = Infinity;
  sim.state.player.invincibleSource = null;
  return sim;
}

test("Beachhead passes every arena rule inside the budget", () => {
  assert.deepEqual(evaluateArena(BEACHHEAD, { only: STAGE_RULE_NAMES }).failures, []);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("Beachhead is a level 9 siege: boats in the south, a sea wall with three ways up and one gun above them", () => {
  assert.equal(BEACHHEAD.level, 9);
  assert.equal(BEACHHEAD.biome, "siege");
  assert.equal(BEACHHEAD.look, "beach");
  assert.equal(compiled.tiers.length, 1);
  assert.equal(compiled.ramps.length, 3);
  assert.equal(compiled.markers.gates.length, 3);
  assert.equal(compiled.props[0].kind, "emplacement");
  assert.ok(compiled.chunks.some((c) => c.run === 0), "masonry closes the middle ramp");
  const entry = ARENA_REGISTRY.find((e) => e.stage === BEACHHEAD_ENCOUNTER);
  assert.deepEqual([entry.name, entry.hour, entry.theme, entry.track], ["滩头", "moon", 9, 9]);
});

test("the encounter is a push over two lanes with a guard and few supplies", () => {
  const { roster, problems } = validateStage(BEACHHEAD_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.equal(BEACHHEAD_ENCOUNTER.level, BEACHHEAD.level);
  const [phase, ...rest] = BEACHHEAD_ENCOUNTER.phases;
  assert.equal(rest.length, 0);
  assert.equal(phase.objective.kind, "push");
  assert.deepEqual(phase.objective.lanes.map((l) => l.held), ["foe", "foe"]);
  const carried = phase.beats.flatMap((b) => b.units).map((u) => u.carrier).filter(Boolean);
  assert.ok(carried.includes("support-charge"));
  assert.ok(carried.length <= 6);
});

test("the enemy starts on both outposts, so the boats lie open and the forts behind him are shielded", () => {
  const sim = safe();
  stepArenaSlice(sim, PARKED);
  const { lanes, strongpoints } = sim.state;
  assert.deepEqual(lanes.outposts.map((p) => p.owner), ["foe", "foe"]);
  const forts = (side, form) => strongpoints.filter((s) => s.base === side && s.form === form);
  assert.ok(forts("own", "barracks").every((s) => s.invincible !== Infinity));
  assert.ok(forts("foe", "barracks").every((s) => s.invincible === Infinity));
  assert.equal(sim.state.allies.filter((a) => a.unit === "basic").length, 3);
});

test("a saved landing goes on exactly as the one that was not saved", () => {
  const sim = safe({ seed: 4 });
  const bot = createStageBot("push");
  for (let k = 0; k < Math.round(20 / SIM.dt); k += 1) stepArenaSlice(sim, bot(sim));
  const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [BEACHHEAD_ENCOUNTER] });
  for (const run of [sim, copy]) for (let k = 0; k < Math.round(8 / SIM.dt); k += 1) stepArenaSlice(run, PARKED);
  assert.equal(arenaHash(copy), arenaHash(sim));
});

test("without the player the beach holds for two minutes and never wins", () => {
  for (const seed of [1, 2, 3]) {
    const sim = safe({ seed });
    while (sim.state.outcome === null && sim.state.time < 120) stepArenaSlice(sim, PARKED);
    assert.equal(sim.state.outcome, null);
    assert.ok(sim.state.strongpoints.filter((s) => s.base === "foe").every((s) => s.sp > 0));
  }
});

test("an idle player loses and earns nothing", () => {
  for (const seed of [1, 2]) {
    const { state, earned } = play("idle", seed);
    assert.equal(state.outcome, "game-over");
    assert.deepEqual(earned, []);
  }
});

test("the push bot storms the wall inside five minutes and its runs earn two of the medals", () => {
  const runs = [3, 5, 17].map((seed) => play("push", seed, 300));
  assert.deepEqual(runs.map((r) => r.state.outcome), ["level-complete", "level-complete", "level-complete"]);
  const all = new Set(runs.flatMap((r) => r.earned));
  assert.deepEqual(["first-ashore", "boats-afloat"].filter((id) => !all.has(id)), []);
  assert.ok(runs.some((r) => !r.earned.includes("storm-gate")));
});

test("shooting the bricked-up gate in the middle of the wall earns the secret medal", () => {
  const sim = safe();
  const { player } = sim.state;
  const [x, y] = STORM_GATE[2];
  const log = [];
  while (!log.some((e) => e.type === "chunk-cleared" && e.run === 0) && sim.state.time < 30) {
    Object.assign(player, { x, y: y + 5, vx: 0, vy: 0 });
    log.push(...stepArenaSlice(sim, { move: { x: 0, y: 0 }, aim: { x: 0, y: -DRIVE.axisMax }, fire: true, assist: false }));
  }
  assert.ok(evaluateMedals(log, sim.state, BEACHHEAD_MEDALS).find((m) => m.id === "storm-gate").earned);
});

test("waiting on the pad of the gun on the wall turns it round and earns its medal", () => {
  const sim = safe();
  const log = [];
  const [x, y] = sim.ctx.props.emplacements[0].pad;
  for (let k = 0; k < Math.round(12 / SIM.dt); k += 1) {
    Object.assign(sim.state.player, { x, y, vx: 0, vy: 0 });
    for (const foe of sim.state.enemies) foe.sp = 0;
    log.push(...stepArenaSlice(sim, PARKED));
  }
  assert.equal(sim.state.world.props[0].faction, "player");
  assert.ok(evaluateMedals(log, sim.state, BEACHHEAD_MEDALS).find((m) => m.id === "turned-gun").earned);
});

test("both outposts stand on the wall, above the beach the boats land on", () => {
  for (const [x, y] of [WEST_POST, EAST_POST]) {
    assert.ok(y < -LANES.outpost.radius);
    assert.ok(Math.abs(x) > 15);
  }
  assert.ok(compiled.markers.start[1] > 20);
});

test("most of eight games with the push bot are won", () => {
  const won = Array.from({ length: 8 }, (_, k) => runArenaStage({ stage: BEACHHEAD_ENCOUNTER, bot: "push", seed: k + 1 })).filter((r) => r.outcome === "level-complete");
  assert.ok(won.length >= 5, `${won.length} of 8`);
});
