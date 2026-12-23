import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { validateStage } from "./ai/director.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { STAGE_10_ENCOUNTER } from "./arenas/stage-10.mjs";
import { EAST_FIRE, SIEGE_GUNS, TWIN_BEACONS, TWIN_BEACONS_ENCOUNTER, TWIN_BEACONS_MEDALS, WEST_FIRE } from "./arenas/twin-beacons.mjs";
import { arenaMarkers, createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { evaluateMedals } from "./medals.mjs";
import { applyMutators } from "./mutators.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA_BUDGET, DIRECTOR, SIM } from "./tuning.mjs";

const compiled = compileArena(TWIN_BEACONS);
const PARKED = { move: { x: 0, y: 0 }, aim: null, fire: false, assist: false };
const [DEFEND] = TWIN_BEACONS_ENCOUNTER.phases;

function play(bot, seed) {
  const sim = createArenaSlice(TWIN_BEACONS_ENCOUNTER, { seed });
  const act = createStageBot(bot);
  const log = [...sim.events];
  while (sim.state.outcome === null && sim.state.time < 600) log.push(...stepArenaSlice(sim, act(sim)));
  return { state: sim.state, log, earned: evaluateMedals(log, sim.state, TWIN_BEACONS_MEDALS).filter((m) => m.earned).map((m) => m.id) };
}

function run(sim, seconds, act = () => PARKED) {
  const log = [];
  for (let k = 0; k < Math.round(seconds / SIM.dt) && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, act(sim)));
  return log;
}

test("Twin Beacons passes every arena rule inside the budget", () => {
  assert.deepEqual(evaluateArena(TWIN_BEACONS, { only: STAGE_RULE_NAMES }).failures, []);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("Twin Beacons is a level 10 siege with two fires forty meters apart and a ridge between them", () => {
  assert.equal(TWIN_BEACONS.level, 10);
  assert.equal(TWIN_BEACONS.biome, "siege");
  assert.deepEqual(compiled.markers.beacon, [...WEST_FIRE]);
  assert.deepEqual(compiled.markers.secondBeacon, [...EAST_FIRE]);
  assert.ok(Math.hypot(EAST_FIRE[0] - WEST_FIRE[0], EAST_FIRE[1] - WEST_FIRE[1]) > 40);
  assert.equal(compiled.tiers.length, 1);
  assert.equal(compiled.markers.objectives.length, SIEGE_GUNS.length);
  const entry = ARENA_REGISTRY.find((e) => e.stage === TWIN_BEACONS_ENCOUNTER);
  assert.deepEqual([entry.name, entry.hour, entry.theme, entry.track], ["双烽火", "flame", 10, 10]);
});

test("the encounter defends both fires against a weight that turns three times, then breaks the guns", () => {
  const { roster, problems } = validateStage(TWIN_BEACONS_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.deepEqual(TWIN_BEACONS_ENCOUNTER.phases.map((p) => p.objective.kind), ["defend", "breach"]);
  assert.deepEqual(DEFEND.beats.map((b) => b.focus), [0, 0, 1, 1, 0, 0, 1, 1]);
  const carried = TWIN_BEACONS_ENCOUNTER.phases.flatMap((p) => p.beats).flatMap((b) => b.units).map((u) => u.carrier).filter(Boolean);
  assert.ok(carried.includes("support-charge"));
  assert.ok(carried.length <= 6);
});

test("each turn of the assault is announced by name and moves the aim of the squad", () => {
  const sim = createArenaSlice(TWIN_BEACONS_ENCOUNTER, { seed: 4 });
  const s = sim.state;
  const turns = [];
  const act = createStageBot("stage");
  s.player.invincible = Infinity;
  s.player.invincibleSource = null;
  while (s.phase === 0 && s.outcome === null && s.time < 200) {
    for (const e of stepArenaSlice(sim, act(sim))) {
      if (e.type !== "assault-shifted") continue;
      turns.push(e.name);
      assert.equal(s.squad.target, e.side === 0 ? s.beacon : s.secondBeacon);
      assert.deepEqual(s.squad.objective, e.side === 0 ? [...WEST_FIRE] : [...EAST_FIRE]);
    }
  }
  assert.deepEqual(turns, ["东烽火", "西烽火", "东烽火"]);
});

test("the fall of either fire loses the stage", () => {
  for (const which of ["beacon", "secondBeacon"]) {
    const sim = createArenaSlice(TWIN_BEACONS_ENCOUNTER, { seed: 1 });
    run(sim, 1);
    sim.state[which].sp = 0;
    run(sim, 0.1);
    assert.equal(sim.state.outcome, "game-over", which);
    assert.equal(sim.state.cause, "beacon", which);
  }
});

test("both fires are reported to the page, and a stage with one fire keeps its single marker", () => {
  const sim = createArenaSlice(TWIN_BEACONS_ENCOUNTER, { seed: 1 });
  assert.ok(sim.state.beacon.sp === sim.state.secondBeacon.sp && sim.state.beacon.id !== sim.state.secondBeacon.id);
  assert.deepEqual(sim.state.objective.names, ["西烽火", "东烽火"]);
  assert.ok(arenaMarkers(sim).secondBeacon);
  const single = createArenaSlice(STAGE_10_ENCOUNTER, { seed: 1 });
  assert.equal("secondBeacon" in single.state, false);
  assert.equal("secondBeacon" in arenaMarkers(single), false);
});

test("a saved defence goes on exactly as the one that was not saved, after the weight has turned", () => {
  const sim = createArenaSlice(TWIN_BEACONS_ENCOUNTER, { seed: 6 });
  sim.state.player.invincible = Infinity;
  const act = createStageBot("stage");
  while (!run(sim, SIM.dt, act).some((e) => e.type === "assault-shifted")) assert.ok(sim.state.time < 120);
  const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [TWIN_BEACONS_ENCOUNTER] });
  assert.equal(arenaHash(copy), arenaHash(sim));
  for (const game of [sim, copy]) run(game, 10);
  assert.equal(arenaHash(copy), arenaHash(sim));
});

test("a mirrored stage turns the second fire with the arena", () => {
  const { arena } = applyMutators(TWIN_BEACONS_ENCOUNTER, ["mirror"]);
  const middle = (arena.markers.start[0] + TWIN_BEACONS.markers.start[0]) / 2;
  assert.ok(Math.abs(arena.markers.secondBeacon[0] - (2 * middle - EAST_FIRE[0])) < 1e-3);
  assert.equal(arena.markers.secondBeacon[1], EAST_FIRE[1]);
});

test("an idle player loses while both fires are hit in turn, and earns nothing", () => {
  const { state, log, earned } = play("idle", 1);
  assert.equal(state.outcome, "game-over");
  assert.equal(state.phase, 0);
  assert.ok(log.some((e) => e.type === "objective-progress" && e.beacon === state.beacon.id));
  assert.ok(log.some((e) => e.type === "assault-shifted"));
  assert.deepEqual(earned, []);
});

test("runs of the stage bot earn each of the four medals, and no run gets them all", () => {
  const runs = [12, 2, 4].map((seed) => play("stage", seed));
  assert.deepEqual(runs.map((r) => r.state.outcome), ["level-complete", "level-complete", "level-complete"]);
  const all = new Set(runs.flatMap((r) => r.earned));
  assert.deepEqual(TWIN_BEACONS_MEDALS.map((m) => m.id).filter((id) => !all.has(id)), []);
  for (const r of runs) assert.ok(r.earned.length < TWIN_BEACONS_MEDALS.length);
});

test("most of eight games with the stage bot are won", () => {
  const won = Array.from({ length: 8 }, (_, k) => runArenaStage({ stage: TWIN_BEACONS_ENCOUNTER, bot: "stage", seed: k + 1 })).filter((r) => r.outcome === "level-complete");
  assert.ok(won.length >= 5, `${won.length} of 8`);
});
