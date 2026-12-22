import test from "node:test";
import assert from "node:assert/strict";

import { collapseSlab, compileArena, inFall } from "./arena/compile.mjs";
import { ARENA_ALLOW, STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { STAGE_09_ENCOUNTER } from "./arenas/stage-09.mjs";
import { BATTERIES, BATTERY_SP, HUB, SECTIONS, STAGE_10, STAGE_10_ENCOUNTER } from "./arenas/stage-10.mjs";
import { evaluateMedals } from "./medals.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA, ARENA_BUDGET, DIRECTOR, SIM, TANK } from "./tuning.mjs";

const compiled = compileArena(STAGE_10);
const DEFEND = STAGE_10_ENCOUNTER.phases[0];
const BREACH = Object.freeze({ ...STAGE_10_ENCOUNTER, phases: [STAGE_10_ENCOUNTER.phases[1]] });

function run(sim, seconds, act = () => ({ move: { x: 0, y: 0 } })) {
  const log = [];
  for (let k = 0; k < Math.round(seconds / SIM.dt) && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, act(sim)));
  return log;
}

function play(stage, script, seed) {
  const sim = createArenaSlice(stage, { seed });
  const log = [...sim.events];
  for (let k = 0; k < Math.round(300 / SIM.dt) && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, script(sim)));
  return { sim, log };
}

function medal(r, id) {
  return evaluateMedals(r.log, r.sim.state, STAGE_10_ENCOUNTER.medals).find((m) => m.id === id).earned;
}

test("The Last Siege passes every arena rule with an empty allow-list and keeps to the budget", () => {
  assert.equal(ARENA_ALLOW.length, 0);
  assert.deepEqual(evaluateArena(STAGE_10, { only: STAGE_RULE_NAMES }).failures, []);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("The Last Siege is stage 10 of the siege: the beacon inside two rings, five timed wall sections and a boss floor of twelve metres beside its gate", () => {
  assert.equal(STAGE_10.level, 10);
  assert.equal(STAGE_10.biome, "siege");
  assert.equal(STAGE_10.look, "siege");
  assert.deepEqual(compiled.markers.beacon, [...HUB]);
  const sections = compiled.props.filter((p) => p.kind === "collapse");
  assert.equal(sections.length, SECTIONS.length);
  assert.deepEqual(sections.map((p) => p.time), SECTIONS.map((s) => s.time));
  for (const p of sections) assert.ok(collapseSlab(p).length > 0, `section ${p.id} leaves rubble`);
  assert.equal(STAGE_10.boss.gate, "east");
  const gate = compiled.markers.gates.find((g) => g.name === STAGE_10.boss.gate);
  const floor = STAGE_10.boss.floor;
  assert.ok(2 * floor.circle[2] >= 12, `floor ${2 * floor.circle[2]} m`);
  assert.ok(Math.hypot(gate.at[0] - floor.circle[0], gate.at[1] - floor.circle[1]) < 2 * floor.circle[2], "the crawler enters the floor straight from its gate");
});

test("the encounter defends the beacon, breaches the two siege batteries and then duels the Crown, its par above stage 9's", () => {
  const { roster, problems } = validateStage(STAGE_10_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.deepEqual(STAGE_10_ENCOUNTER.phases.map((p) => p.objective.kind), ["defend", "breach", "hunt"]);
  assert.equal(STAGE_10_ENCOUNTER.phases[2].objective.boss, "crown");
  const points = BREACH.phases[0].objective.points;
  assert.deepEqual(points.map((p) => p.name), BATTERIES.map((b) => b.name));
  assert.ok(points.every((p) => p.form === "battery" && p.sp === BATTERY_SP));
  assert.ok(STAGE_10_ENCOUNTER.par > STAGE_09_ENCOUNTER.par);
});

test("a breach run holds the beacon, then breaks both batteries while a wall section falls in play, and meets the Crown", () => {
  const met = (r) => r.log.some((e) => e.type === "boss-incoming") && medal(r, "beacon-unscathed") && !medal(r, "unbroken");
  let r = null;
  for (let seed = 1; seed <= 12 && (r === null || !met(r)); seed += 1) r = play(STAGE_10_ENCOUNTER, createStageBot("breach"), seed);
  const settled = r.log.filter((e) => e.type === "objective-progress" && e.status !== "active").map((e) => [e.kind, e.status]);
  assert.deepEqual(settled.slice(0, 2), [["defend", "won"], ["breach", "won"]]);
  assert.ok(r.log.some((e) => e.type === "boss-incoming" && e.encounter === "crown"));
  const fell = r.log.filter((e) => e.type === "prop-settled" && e.kind === "collapse");
  assert.ok(fell.length >= 2, `${fell.length} sections fell`);
  const breachAt = r.log.find((e) => e.type === "objective-progress" && e.kind === "defend" && e.status === "won").at;
  assert.ok(fell.some((e) => e.at < breachAt) && fell.some((e) => e.at > breachAt));
  assert.ok(r.log.some((e) => e.type === "chunk-cleared" && e.prop !== undefined));
  assert.equal(medal(r, "beacon-unscathed"), true);
  assert.equal(medal(r, "unbroken"), false);
});

test("on a few seeds the idle bot loses, the breach bot reaches the Crown, and one of them clears the stage", () => {
  for (const seed of [1, 2, 3]) assert.equal(runArenaStage({ stage: STAGE_10_ENCOUNTER, bot: "idle", seed }).outcome, "game-over", `idle seed ${seed}`);
  const runs = Array.from({ length: 12 }, (_, k) => k + 1).map((seed) => runArenaStage({ stage: STAGE_10_ENCOUNTER, bot: "breach", seed, seconds: 420 }));
  assert.ok(runs.filter((r) => r.duel.some((e) => e.type === "boss-incoming")).length >= 3);
  assert.ok(runs.some((r) => r.outcome === "level-complete"));
});

test("a tank held under a wall section when it falls is crushed and earns the wall crush", () => {
  const lure = Object.freeze({ ...STAGE_10_ENCOUNTER, phases: [{ ...DEFEND, beats: [{ id: "lure", gates: ["west"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault" }] }] }] });
  const sim = createArenaSlice(lure, { seed: 1 });
  sim.state.player.invincible = Infinity;
  const log = [...sim.events, ...run(sim, 2)];
  const victim = sim.state.enemies[0];
  assert.ok(victim, "the lure spawns");
  const q = compiled.props.filter((p) => p.kind === "collapse").sort((a, b) => a.time - b.time)[0];
  const [a, b] = q.sections[Math.floor(q.sections.length / 2)];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const d = ARENA.wallRadius.masonry + TANK.radius + 0.2;
  const spot = [(a[0] + b[0]) / 2 + (q.side * -(b[1] - a[1]) * d) / l, (a[1] + b[1]) / 2 + (q.side * (b[0] - a[0]) * d) / l];
  assert.ok(inFall(q, spot[0], spot[1], TANK.radius));
  log.push(...run(sim, q.time + 1 - sim.state.time, () => {
    if (victim.sp > 0) Object.assign(victim, { x: spot[0], y: spot[1], vx: 0, vy: 0 });
    return { move: { x: 0, y: 0 } };
  }));
  assert.ok(log.some((e) => e.type === "tank-hit" && e.cause === "crush" && e.target === victim.id));
  assert.equal(evaluateMedals(log, sim.state, STAGE_10_ENCOUNTER.medals).find((m) => m.id === "wall-crush").earned, true);
});

test("a breach without losing a tank earns the unbroken medal", () => {
  const r = play(BREACH, createStageBot("breach"), 4);
  assert.equal(r.sim.state.outcome, "level-complete");
  assert.equal(r.sim.state.livesLost, 0);
  assert.equal(medal(r, "unbroken"), true);
  assert.equal(STAGE_10_ENCOUNTER.medals.length, 4);
});

test("an idle run earns no stage-10 medal: the defence falls before any breach", () => {
  const sim = createArenaSlice(STAGE_10_ENCOUNTER, { seed: 3 });
  const idle = createStageBot("idle");
  const log = [...sim.events];
  for (let k = 0; k < Math.round(75 / SIM.dt) && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, idle(sim)));
  assert.equal(sim.state.outcome, "game-over");
  assert.equal(log.some((e) => e.cause === "crush" && e.faction === "enemy"), false);
  assert.equal(log.some((e) => e.type === "objective-progress" && e.status === "won"), false);
  assert.deepEqual(evaluateMedals(log, sim.state, STAGE_10_ENCOUNTER.medals).map((m) => m.earned), [false, false, false, false]);
});
