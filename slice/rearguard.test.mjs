import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { validateStage } from "./ai/director.mjs";
import { GREAT_BRIDGE, PLUNGER, REARGUARD, REARGUARD_ENCOUNTER, REARGUARD_MEDALS } from "./arenas/rearguard.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { fireShell } from "./ballistics.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { evaluateMedals } from "./medals.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA_BUDGET, DIRECTOR, PROPS, SIM } from "./tuning.mjs";

const compiled = compileArena(REARGUARD);
const PARKED = { move: { x: 0, y: 0 }, aim: null, fire: false, assist: false };
const LAST = REARGUARD_ENCOUNTER.phases.length - 1;
const earnedBy = (log, state) => evaluateMedals(log, state, REARGUARD_MEDALS).filter((m) => m.earned).map((m) => m.id);

function play(bot, seed) {
  const sim = createArenaSlice(REARGUARD_ENCOUNTER, { seed });
  const act = createStageBot(bot);
  const log = [...sim.events];
  while (sim.state.outcome === null && sim.state.time < 600) log.push(...stepArenaSlice(sim, act(sim)));
  return { state: sim.state, log, earned: earnedBy(log, sim.state) };
}

function atPlunger() {
  const sim = createArenaSlice(REARGUARD_ENCOUNTER, { seed: 3, phase: LAST });
  Object.assign(sim.state.player, { x: PLUNGER.at[0], y: PLUNGER.at[1], invincible: Infinity, invincibleSource: null });
  return sim;
}

function until(sim, done, each = null) {
  const log = [];
  for (let k = 0; k < Math.round(60 / SIM.dt) && !done(sim.state); k += 1) {
    each?.(sim.state);
    log.push(...stepArenaSlice(sim, PARKED));
  }
  assert.ok(done(sim.state), "the wait ended");
  return log;
}

function deckPoint(k) {
  const { from, to } = GREAT_BRIDGE;
  return { x: from[0] + (to[0] - from[0]) * k, y: from[1] + (to[1] - from[1]) * k };
}

test("Rearguard passes every arena rule inside the budget", () => {
  assert.deepEqual(evaluateArena(REARGUARD, { only: STAGE_RULE_NAMES }).failures, []);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("Rearguard is a level 9 siege with one mined bridge over a deep river and a ford far to the east", () => {
  assert.equal(REARGUARD.level, 9);
  assert.equal(REARGUARD.biome, "siege");
  const bridges = compiled.props.filter((p) => p.kind === "bridge");
  assert.deepEqual(bridges.map((p) => p.mined), [true]);
  assert.equal(compiled.water.filter((w) => w.depth === "ford").length, 1);
  const entry = ARENA_REGISTRY.find((e) => e.stage === REARGUARD_ENCOUNTER);
  assert.deepEqual([entry.name, entry.hour, entry.theme, entry.track], ["断后", "flame", 10, 6]);
});

test("the encounter escorts the car, holds the bridgehead for the trucks and ends at the plunger", () => {
  const { roster, problems } = validateStage(REARGUARD_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.deepEqual(REARGUARD_ENCOUNTER.phases.map((p) => p.objective.kind), ["escort", "hold", "hold"]);
  assert.equal(REARGUARD_ENCOUNTER.phases[LAST].objective.zones[0].blows, true);
  assert.deepEqual(REARGUARD_ENCOUNTER.allies.map((a) => [a.unit, a.phase]), Array(4).fill(["truck", 1]));
  const carried = REARGUARD_ENCOUNTER.phases.flatMap((p) => p.beats).flatMap((b) => b.units).map((u) => u.carrier).filter(Boolean);
  assert.ok(carried.includes("support-charge"));
  assert.ok(carried.length <= 6);
});

test("no gun breaks the mined bridge before its time", () => {
  const sim = createArenaSlice({ ...REARGUARD_ENCOUNTER, phases: [{ ...REARGUARD_ENCOUNTER.phases[0], beats: [] }] }, { seed: 1, loadout: { gun: "rocket" } });
  const s = sim.state;
  Object.assign(s.player, { invincible: Infinity, invincibleSource: null, x: 9, y: 3.4 });
  let hits = 0;
  for (let n = 0; n < 6; n += 1) {
    fireShell(s.shells, s.player, [], { dx: -1, dy: 0 });
    for (let k = 0; k < 60; k += 1) for (const e of stepArenaSlice(sim, PARKED)) if (e.type === "wall-hit" && e.prop === 0) hits += 1;
  }
  assert.equal(hits, 6);
  assert.equal(s.world.props[0].state, "intact");
});

test("the plunger lights the charges, and the blast drops every tank on the deck", () => {
  const sim = atPlunger();
  const s = sim.state;
  const log = until(sim, (st) => st.objective.charge, (st) => { for (const foe of st.enemies) Object.assign(foe, { x: 0, y: -24, vx: 0, vy: 0 }); });
  assert.equal(s.world.props[0].state, "lit");
  assert.ok(s.enemies.length >= 4);
  const [heavy] = s.enemies.filter((t) => t.armor === "heavy");
  const riders = [heavy, ...s.enemies.filter((t) => t !== heavy).slice(0, 2)];
  const hold = () => riders.forEach((t, k) => { if (t.sp > 0) Object.assign(t, deckPoint(0.3 + k * 0.2), { vx: 0, vy: 0 }); });
  const lit = s.time;
  log.push(...until(sim, (st) => st.outcome !== null, (st) => { if (st.world.props[0].state === "lit") hold(); }));
  const blown = log.find((e) => e.type === "bridge-blown");
  assert.deepEqual([blown.fallen, blown.heavy], [3, 1]);
  assert.ok(blown.at - lit < 1.6);
  const blasts = log.filter((e) => e.type === "prop-triggered" && e.prop === 0 && e.blast > 0);
  assert.equal(blasts.length, PROPS.bridge.charges + 1);
  assert.equal(blasts.at(-1).blast, PROPS.bridge.finale);
  assert.ok(riders.every((t) => !(t.sp > 0)));
  assert.equal(s.world.props[0].state, "destroyed");
  assert.equal(s.outcome, "level-complete");
  assert.ok(s.time - lit > PROPS.bridge.aftermath - 0.1, "the picture stands before the stage ends");
  const earned = earnedBy(log, s);
  assert.ok(earned.includes("full-bridge") && earned.includes("big-fish"));
});

test("a bridge that falls empty earns neither medal of the blast", () => {
  const sim = atPlunger();
  const log = until(sim, (st) => st.outcome !== null, (st) => { for (const foe of st.enemies) Object.assign(foe, { x: 0, y: -24, vx: 0, vy: 0 }); });
  assert.equal(log.find((e) => e.type === "bridge-blown").fallen, 0);
  assert.deepEqual(earnedBy(log, sim.state).filter((id) => id === "full-bridge" || id === "big-fish"), []);
});

test("a game saved while the fuse burns goes on exactly as the one that was not saved", () => {
  const sim = atPlunger();
  until(sim, (st) => st.world.props[0].blown >= 2);
  const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [REARGUARD_ENCOUNTER] });
  assert.equal(arenaHash(copy), arenaHash(sim));
  for (const run of [sim, copy]) until(run, (st) => st.outcome !== null);
  assert.equal(arenaHash(copy), arenaHash(sim));
});

test("the four trucks drive over the bridge by themselves and park on the south bank", () => {
  const stage = { ...REARGUARD_ENCOUNTER, phases: REARGUARD_ENCOUNTER.phases.map((p) => ({ ...p, beats: [] })) };
  const sim = createArenaSlice(stage, { seed: 1, phase: 1 });
  sim.state.player.invincible = Infinity;
  for (let k = 0; k < Math.round(75 / SIM.dt); k += 1) stepArenaSlice(sim, PARKED);
  const trucks = sim.state.allies.filter((a) => a.unit === "truck");
  assert.equal(trucks.length, 4);
  assert.ok(trucks.every((t) => t.y > GREAT_BRIDGE.to[1] + 10), trucks.map((t) => t.y.toFixed(1)).join(" "));
});

test("an idle player loses the car on the road and earns nothing", () => {
  for (const seed of [1, 2]) {
    const { state, earned } = play("idle", seed);
    assert.equal(state.outcome, "game-over");
    assert.equal(state.phase, 0);
    assert.deepEqual(earned, []);
  }
});

test("runs of the stage bot earn the medals of the column, the lives and the full bridge, and no run gets all", () => {
  const runs = [16, 17, 20].map((seed) => play("stage", seed));
  assert.deepEqual(runs.map((r) => r.state.outcome), ["level-complete", "level-complete", "level-complete"]);
  const all = new Set(runs.flatMap((r) => r.earned));
  assert.deepEqual(["full-bridge", "whole-column", "last-man"].filter((id) => !all.has(id)), []);
  for (const r of runs) assert.ok(r.earned.length < REARGUARD_MEDALS.length);
});

test("most of eight games with the stage bot are won", () => {
  const won = Array.from({ length: 8 }, (_, k) => runArenaStage({ stage: REARGUARD_ENCOUNTER, bot: "stage", seed: k + 1 })).filter((r) => r.outcome === "level-complete");
  assert.ok(won.length >= 5, `${won.length} of 8`);
});
