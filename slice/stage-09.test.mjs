import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { ARENA_ALLOW, STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { STAGE_08_ENCOUNTER } from "./arenas/stage-08.mjs";
import { CONVOY, COASTAL_GUNS, DRAWBRIDGE, GUNBOAT, LIGHTHOUSE, STAGE_09, STAGE_09_ENCOUNTER } from "./arenas/stage-09.mjs";
import { evaluateMedals } from "./medals.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA_BUDGET, DIRECTOR, DRIVE, OBJECTIVES, SIM } from "./tuning.mjs";

const compiled = compileArena(STAGE_09);
const GUNS_AT = compiled.props.filter((p) => p.kind === "emplacement");
const ESCORT = STAGE_09_ENCOUNTER.phases[0];
const HUNT = STAGE_09_ENCOUNTER.phases[1];
const QUIET_HUNT = Object.freeze({ ...STAGE_09_ENCOUNTER, phases: [{ ...HUNT, beats: [] }] });

function run(sim, seconds, act = () => ({ move: { x: 0, y: 0 } })) {
  const log = [];
  for (let k = 0; k < Math.round(seconds / SIM.dt) && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, act(sim)));
  return log;
}

function shoot(sim, [x, y], fire = true) {
  const p = sim.state.player;
  const dx = x - p.x;
  const dy = y - p.y;
  const d = Math.hypot(dx, dy) || 1;
  return { move: { x: 0, y: 0 }, aim: { x: Math.round((dx / d) * DRIVE.axisMax), y: Math.round((dy / d) * DRIVE.axisMax) }, fire: fire && (p.tx * dx + p.ty * dy) / d > 0.995, assist: false };
}

function quietHunt() {
  const sim = createArenaSlice(QUIET_HUNT, { seed: 1 });
  sim.state.player.invincible = Infinity;
  return sim;
}

function play(script, seed) {
  const sim = createArenaSlice(STAGE_09_ENCOUNTER, { seed });
  const log = [...sim.events];
  for (let k = 0; k < Math.round(300 / SIM.dt) && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, script(sim)));
  return { sim, log };
}

test("Moonlit Harbour passes every arena rule with an empty allow-list and keeps to the budget", () => {
  assert.equal(ARENA_ALLOW.length, 0);
  assert.deepEqual(evaluateArena(STAGE_09, { only: STAGE_RULE_NAMES }).failures, []);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("Moonlit Harbour is stage 9 of the siege: a tidal sandbar, a drawbridge to the mole, two crewed coastal guns and the lighthouse", () => {
  assert.equal(STAGE_09.level, 9);
  assert.equal(STAGE_09.biome, "siege");
  assert.equal(STAGE_09.look, "harbour");
  assert.equal(compiled.markers.beacon, null);
  const tide = compiled.props.filter((p) => p.kind === "tide");
  assert.equal(tide.length, 1);
  assert.deepEqual(tide[0].bars, ["sandbar"]);
  const bridges = compiled.props.filter((p) => p.kind === "bridge" && p.drawbridge);
  assert.equal(bridges.length, 1);
  assert.equal(GUNS_AT.length, COASTAL_GUNS.length);
  assert.ok(GUNS_AT.every((p) => p.crew === true && p.capture === true));
  assert.ok(compiled.markers.gates.some((g) => g.name === "mole"));
  const end = CONVOY.at(-1);
  assert.ok(Math.hypot(end[0] - LIGHTHOUSE[0], end[1] - LIGHTHOUSE[1]) < 6);
  assert.ok(DRAWBRIDGE.width > 4);
});

test("the encounter escorts the convoy to the lighthouse and then hunts the gunboat, its par above stage 8's", () => {
  const { roster, problems } = validateStage(STAGE_09_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.deepEqual(STAGE_09_ENCOUNTER.phases.map((p) => p.objective.kind), ["escort", "hunt"]);
  assert.deepEqual(ESCORT.objective.path, CONVOY.map((p) => [...p]));
  assert.deepEqual(HUNT.objective.gunboat.stations, GUNBOAT.stations.map((p) => [...p]));
  assert.equal(HUNT.beats.flatMap((b) => b.units).filter((u) => u.mark).length, 0);
  assert.ok(STAGE_09_ENCOUNTER.par > STAGE_08_ENCOUNTER.par);
});

test("the gunboat takes no damage from the shore", () => {
  const sim = quietHunt();
  const boat = sim.state.gunboat;
  assert.equal(boat.unit, "gunboat");
  Object.assign(sim.state.player, { x: 6, y: -3 });
  const log = run(sim, 25, (s) => shoot(s, [s.state.gunboat.x, s.state.gunboat.y]));
  const hits = log.filter((e) => e.type === "tank-hit" && e.target === boat.id);
  assert.ok(hits.length >= 2, `${hits.length} shore hits`);
  assert.ok(hits.every((e) => e.damage === 0 && e.immune === true));
  assert.equal(boat.sp, boat.spMax);
  assert.equal(sim.state.outcome, null);
});

test("a captured coastal gun, held from its pad through three salvos, sinks the gunboat", () => {
  for (const [k, spec] of GUNS_AT.entries()) {
    const sim = quietHunt();
    const boat = sim.state.gunboat;
    const pad = sim.ctx.pads[k];
    Object.assign(sim.state.player, { x: pad[0], y: pad[1] });
    const log = run(sim, 60);
    const owner = `prop:${spec.id}`;
    const captured = log.findIndex((e) => e.type === "prop-triggered" && e.prop === spec.id && e.captured === true && e.faction === "player");
    assert.ok(captured >= 0, `gun ${k} is captured`);
    const salvos = log.filter((e) => e.type === "tank-hit" && e.target === boat.id && e.owner === owner && e.damage > 0);
    assert.equal(salvos.length, OBJECTIVES.gunboat.salvos, `gun ${k} salvos`);
    assert.equal(boat.sp, 0);
    assert.ok(log.some((e) => e.type === "objective-progress" && e.kind === "hunt" && e.status === "won"));
    assert.equal(sim.state.outcome, "level-complete");
    assert.ok(Math.hypot(sim.state.player.x - pad[0], sim.state.player.y - pad[1]) < 0.01);
  }
});

test("the gunboat marks the ground before each shelling and shells only the marked ground", () => {
  const sim = quietHunt();
  Object.assign(sim.state.player, { x: 6, y: -3 });
  const log = run(sim, 60);
  const marked = log.filter((e) => e.type === "gunboat-marked");
  const shelled = log.filter((e) => e.type === "gunboat-shelled");
  assert.ok(shelled.length >= 3, `${shelled.length} shellings`);
  for (const s of shelled) {
    const m = marked.find((e) => e.salvo === s.salvo);
    assert.ok(m, `salvo ${s.salvo} was marked`);
    assert.equal(m.x, s.x);
    assert.equal(m.y, s.y);
    assert.equal(m.radius, s.radius);
    assert.ok(s.at - m.at >= OBJECTIVES.gunboat.warn - SIM.dt / 2, `salvo ${s.salvo} warned ${s.at - m.at} s`);
  }
});

test("a captured crew gun stays silent once its pad is left", () => {
  const sim = quietHunt();
  const spec = GUNS_AT[0];
  const pad = sim.ctx.pads[0];
  Object.assign(sim.state.player, { x: pad[0], y: pad[1] });
  const before = run(sim, 3.5);
  assert.ok(before.some((e) => e.type === "prop-triggered" && e.prop === spec.id && e.captured === true));
  assert.equal(sim.state.world.props[spec.id].manned, true);
  Object.assign(sim.state.player, { x: -15, y: -11 });
  const after = run(sim, 20);
  assert.equal(sim.state.world.props[spec.id].faction, "player");
  assert.equal(sim.state.world.props[spec.id].manned, false);
  assert.equal(after.filter((e) => e.type === "shot-fired" && e.owner === `prop:${spec.id}`).length, 0);
  assert.ok(sim.state.gunboat.sp > 0);
});

test("the convoy waits at the sandbar while the tide is in and crosses at low water", () => {
  const sim = createArenaSlice(STAGE_09_ENCOUNTER, { seed: 5 });
  const bot = createStageBot("escort");
  const tide = compiled.props.find((p) => p.kind === "tide").id;
  const bar = compiled.water.find((w) => w.name === "sandbar");
  const shore = Math.min(...bar.shape.polygon.map((p) => p[0]));
  const waits = [];
  for (let k = 0; k < Math.round(300 / SIM.dt) && sim.state.phase === 0 && sim.state.outcome === null; k += 1) {
    for (const e of stepArenaSlice(sim, bot(sim))) {
      if (e.type === "objective-progress" && (e.cause === "blocked" || e.cause === "resumed")) waits.push({ cause: e.cause, tide: sim.state.world.props[tide].state, x: sim.state.convoy.x });
    }
  }
  const first = waits.findIndex((w) => w.cause === "blocked" && shore - w.x < OBJECTIVES.escort.lookAhead + 0.5);
  assert.ok(first >= 0, "the convoy stops at the shore");
  assert.notEqual(waits[first].tide, "low");
  assert.ok(waits[first].x < shore);
  const resumed = waits.slice(first).find((w) => w.cause === "resumed");
  assert.ok(resumed, "the convoy moves on");
  assert.equal(resumed.tide, "low");
  assert.equal(sim.state.phase, 1);
});

test("an unhindered convoy waits under fifteen seconds at the sandbar for the first ebb", () => {
  const sim = createArenaSlice({ ...STAGE_09_ENCOUNTER, phases: [{ objective: ESCORT.objective, cap: 1, beats: [] }] }, { seed: 1 });
  let stopped = null;
  let resumed = null;
  for (let k = 0; k < Math.round(120 / SIM.dt) && sim.state.objective.status === "active"; k += 1) {
    for (const e of stepArenaSlice(sim, {})) {
      if (e.type !== "objective-progress") continue;
      if (e.cause === "blocked" && stopped === null) stopped = e.at;
      if (e.cause === "resumed" && stopped !== null && resumed === null) resumed = e.at;
    }
  }
  assert.ok(stopped !== null && resumed !== null, "the convoy stops for the tide and moves on");
  assert.ok(resumed - stopped < 15, `the convoy waited ${(resumed - stopped).toFixed(1)} s for the ebb`);
  assert.equal(sim.state.objective.status, "won");
});

test("on a few seeds the unarmed bot loses and the stage bot clears both phases", () => {
  for (const seed of [1, 2, 3]) assert.equal(runArenaStage({ stage: STAGE_09_ENCOUNTER, bot: "unarmed", seed }).outcome, "game-over", `unarmed seed ${seed}`);
  const seeds = [9, 10, 11, 12, 13, 14, 15, 16];
  const cleared = seeds.filter((seed) => runArenaStage({ stage: STAGE_09_ENCOUNTER, bot: "stage", seed }).outcome === "level-complete");
  assert.ok(cleared.length >= 2, `the bot cleared ${cleared.length} of ${seeds.length}`);
});

test("one run delivers the convoy unhurt, and another sinks the gunboat within three salvos", () => {
  assert.equal(STAGE_09_ENCOUNTER.medals.length, 4);
  const earned = [31, 1].map((seed) => play(createStageBot("stage"), seed)).map((r) => evaluateMedals(r.log, r.sim.state, STAGE_09_ENCOUNTER.medals).filter((m) => m.earned).map((m) => m.id));
  assert.ok(earned[0].includes("clean-convoy"));
  assert.ok(earned[1].includes("quick-sink"));
  const slow = play(createStageBot("stage"), 12);
  assert.equal(evaluateMedals(slow.log, slow.sim.state, STAGE_09_ENCOUNTER.medals).find((m) => m.id === "quick-sink").earned, false);
});

test("raising the drawbridge under an enemy on the deck earns the bridge drop", () => {
  const ambush = Object.freeze({ ...STAGE_09_ENCOUNTER, phases: [{ ...ESCORT, beats: [{ id: "deck", gates: ["mole"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault" }] }] }] });
  const sim = createArenaSlice(ambush, { seed: 1 });
  sim.state.player.invincible = Infinity;
  const log = [...sim.events, ...run(sim, 2)];
  const rider = sim.state.enemies[0];
  assert.ok(rider, "the ambusher spawns");
  const deck = [(DRAWBRIDGE.from[0] + DRAWBRIDGE.to[0]) / 2, DRAWBRIDGE.from[1]];
  const rail = [deck[0] - 2, deck[1] - DRAWBRIDGE.width / 2];
  Object.assign(sim.state.player, { x: deck[0] - 6, y: deck[1] - 5 });
  log.push(...run(sim, 6, (s) => {
    Object.assign(rider, { x: deck[0], y: deck[1], vx: 0, vy: 0 });
    return shoot(s, rail, s.state.world.props.find((q) => q.kind === "bridge").state === "lowered");
  }));
  assert.ok(log.some((e) => e.type === "tank-hit" && e.cause === "fall" && e.target === rider.id));
  assert.equal(evaluateMedals(log, sim.state, STAGE_09_ENCOUNTER.medals).find((m) => m.id === "bridge-drop").earned, true);
});

test("an idle run earns no stage-9 medal: the convoy is hit before the hunt begins", () => {
  const sim = createArenaSlice(STAGE_09_ENCOUNTER, { seed: 3 });
  const idle = createStageBot("idle");
  const log = [...sim.events];
  for (let k = 0; k < Math.round(75 / SIM.dt) && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, idle(sim)));
  assert.equal(sim.state.outcome, "game-over");
  assert.equal(log.some((e) => e.type === "objective-progress" && e.kind === "escort"), true);
  assert.equal(log.some((e) => e.cause === "fall"), false);
  assert.deepEqual(evaluateMedals(log, sim.state, STAGE_09_ENCOUNTER.medals).map((m) => m.earned), [false, false, false, false]);
});

test("an enemy cut off on the mole by the raised bridge and the high tide holds instead of stalling", () => {
  const ambush = Object.freeze({ ...STAGE_09_ENCOUNTER, phases: [{ ...ESCORT, beats: [{ id: "mole", gates: ["mole"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault" }] }] }] });
  const sim = createArenaSlice(ambush, { seed: 1 });
  sim.state.player.invincible = Infinity;
  run(sim, 0.5);
  const brain = sim.state.brains[0];
  const tank = sim.state.enemies.find((t) => t.id === brain.id);
  const deck = [(DRAWBRIDGE.from[0] + DRAWBRIDGE.to[0]) / 2, DRAWBRIDGE.from[1]];
  Object.assign(sim.state.player, { x: deck[0] - 6, y: deck[1] - 5 });
  const bridge = () => sim.state.world.props.find((q) => q.kind === "bridge").state;
  const mole = CONVOY.at(-2);
  run(sim, 6, (s) => {
    Object.assign(tank, { x: mole[0], y: mole[1], vx: 0, vy: 0 });
    return shoot(s, [deck[0] - 2, deck[1] - DRAWBRIDGE.width / 2], bridge() === "lowered");
  });
  assert.equal(bridge(), "raised");
  const tide = sim.state.world.props.find((q) => q.kind === "tide");
  const log = run(sim, 12);
  assert.equal(tide.state, "high");
  assert.ok(tank.sp > 0 && tank.x > DRAWBRIDGE.to[0], "the enemy stays on the mole");
  assert.equal(brain.navigator.wants, false);
  assert.equal(log.filter((e) => e.type === "enemy-stalled").length, 0);
});
