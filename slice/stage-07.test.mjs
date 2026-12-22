import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { ARENA_ALLOW, STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { createNavigator, navigate } from "./ai/steering.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { STAGE_04_ENCOUNTER } from "./arenas/stage-04.mjs";
import { COLONNADE, GALLERIES, PILLAR_RADIUS, STAGE_07, STAGE_07_ENCOUNTER, WINCH_HOUSES } from "./arenas/stage-07.mjs";
import { createTank } from "./kinematics.mjs";
import { evaluateMedals } from "./medals.mjs";
import { HOMING_MISSILE, createArenaMissileContext, createMissileState, launchHomingMissile, stepArenaMissiles } from "./missiles.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA_BUDGET, ARENA_RULES, DIRECTOR, DRIVE, SIM, UNITS } from "./tuning.mjs";

const compiled = compileArena(STAGE_07);
const GATE = compiled.markers.gates.find((g) => g.name === STAGE_07.boss.gate).at;

test("Citadel Gate passes every arena rule with an empty allow-list, its boss gate and duel floor included", () => {
  assert.equal(ARENA_ALLOW.length, 0);
  assert.deepEqual(evaluateArena(STAGE_07, { only: STAGE_RULE_NAMES }).failures, []);
  assert.ok(compiled.markers.gates.some((g) => g.name === STAGE_07.boss.gate), "the boss gate is a gate of the arena");
  assert.ok(2 * STAGE_07.boss.floor.circle[2] >= ARENA_RULES.duelFloor, "the duel floor is wide enough");
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("Citadel Gate is stage 7 of the citadel: a steel colonnade round the gate, two galleries with ammo hoists, two winch houses", () => {
  assert.equal(STAGE_07.level, 7);
  assert.equal(STAGE_07.look, "forecourt");
  assert.equal(compiled.markers.beacon, null);
  const pillars = compiled.solids.filter((s) => s.material === "steel" && s.height === "full" && s.shape?.circle?.[2] === PILLAR_RADIUS);
  assert.equal(pillars.length, COLONNADE.length);
  assert.equal(compiled.props.filter((p) => p.kind === "ammo-dump").length, 4);
  assert.deepEqual(compiled.markers.objectives.map((o) => o.name), WINCH_HOUSES.map((w) => w.name));
  for (const g of Object.values(GALLERIES)) {
    const i = Math.floor((g.perch[1] - compiled.nav.origin[1]) / compiled.nav.cell) * compiled.nav.columns + Math.floor((g.perch[0] - compiled.nav.origin[0]) / compiled.nav.cell);
    assert.equal(compiled.nav.tier[i], 1, "the gallery perch is high ground");
  }
});

test("a missile aimed at a player behind a colonnade pillar bursts on the pillar", () => {
  const pillar = COLONNADE[3];
  const ux = (pillar[0] - GATE[0]) / Math.hypot(pillar[0] - GATE[0], pillar[1] - GATE[1]);
  const uy = (pillar[1] - GATE[1]) / Math.hypot(pillar[0] - GATE[0], pillar[1] - GATE[1]);
  const ctx = createArenaMissileContext(compiled);
  const state = createMissileState();
  const player = createTank(ctx.world, { id: 1, faction: "player", hull: UNITS.player.hull, x: pillar[0] + ux * 1.8, y: pillar[1] + uy * 1.8, fx: -ux, fy: -uy });
  launchHomingMissile(state, {
    position: { x: pillar[0] - ux * 7, y: pillar[1] - uy * 7, altitude: HOMING_MISSILE.initialHeight },
    phase: "homing",
    heading: { x: ux, y: uy, altitude: 0 },
    target: player,
  });
  const events = [];
  for (let k = 0; k < 400 && state.missiles.length > 0; k += 1) stepArenaMissiles(ctx, state, SIM.dt, events);
  const burst = events.find((e) => e.type === "missile-wall-impact");
  assert.ok(burst, "the missile bursts on a wall");
  assert.equal(burst.material, "steel");
  assert.ok(Math.hypot(burst.x - pillar[0], burst.y - pillar[1]) <= PILLAR_RADIUS + 0.5, "it bursts on the pillar");
  assert.equal(events.some((e) => e.type === "missile-impact"), false, "the player behind the pillar is not hit");
});

test("the encounter breaches the two winch houses and then duels the Marshal, its par above stage 4's", () => {
  const { roster, problems } = validateStage(STAGE_07_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.deepEqual(STAGE_07_ENCOUNTER.phases.map((p) => p.objective.kind), ["breach", "hunt"]);
  assert.equal(STAGE_07_ENCOUNTER.phases[1].objective.boss, "marshal");
  const points = STAGE_07_ENCOUNTER.phases[0].objective.points;
  assert.deepEqual(points.map((p) => p.name), WINCH_HOUSES.map((w) => w.name));
  assert.ok(points.every((p) => p.form === "winch"));
  assert.ok(STAGE_07_ENCOUNTER.par > STAGE_04_ENCOUNTER.par);
});

test("on a few seeds the unarmed bot loses, the breach bot breaches both winch houses and meets the Marshal, and one of them clears the stage", () => {
  const seeds = Array.from({ length: 12 }, (_, k) => k + 1);
  for (const seed of seeds.slice(0, 3)) assert.equal(runArenaStage({ stage: STAGE_07_ENCOUNTER, bot: "unarmed", seed }).outcome, "game-over");
  const runs = seeds.map((seed) => runArenaStage({ stage: STAGE_07_ENCOUNTER, bot: "breach", seed }));
  assert.ok(runs.filter((r) => r.duel.some((e) => e.type === "boss-incoming")).length >= 3);
  assert.ok(seeds.some((seed) => runArenaStage({ stage: STAGE_07_ENCOUNTER, bot: "stage", seed }).outcome === "level-complete"));
});

function play(script, seed, seconds = 240) {
  const sim = createArenaSlice(STAGE_07_ENCOUNTER, { seed });
  const log = [...sim.events];
  for (let k = 0; k < Math.round(seconds / SIM.dt) && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, script(sim)));
  return { sim, log };
}

function earned(run, id) {
  return evaluateMedals(run.log, run.sim.state, STAGE_07_ENCOUNTER.medals).find((m) => m.id === id).earned;
}

function aimAt(p, x, y) {
  const dx = x - p.x;
  const dy = y - p.y;
  const d = Math.hypot(dx, dy) || 1;
  return { aim: { x: Math.round((dx / d) * DRIVE.axisMax), y: Math.round((dy / d) * DRIVE.axisMax) }, aligned: (p.tx * dx + p.ty * dy) / d > 0.995 };
}

function galleryBot(gallery, until) {
  const breach = createStageBot("breach");
  const navigator = createNavigator();
  return (sim) => {
    const { state, ctx } = sim;
    const p = state.player;
    if (!state.alive || state.time > until || state.upgrades.drop?.phase === "offer") return breach(sim);
    const move = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies, ...state.strongpoints], { at: gallery.perch, radius: 1 }, state.time, state.step, null) ?? { x: 0, y: 0 };
    const below = state.enemies.filter((e) => e.sp > 0 && (e.tier ?? 0) < (p.tier ?? 0) && ctx.visible(p, e));
    if (!below.length || (p.tier ?? 0) < 1) return { move, aim: null, assist: false, fire: false };
    const e = below.reduce((a, b) => (Math.hypot(a.x - p.x, a.y - p.y) <= Math.hypot(b.x - p.x, b.y - p.y) ? a : b));
    const { aim, aligned } = aimAt(p, e.x, e.y);
    return { move: { x: 0, y: 0 }, aim, assist: false, fire: aligned };
  };
}

function overlook(gallery) {
  const nav = compiled.nav;
  const [hx, hy] = gallery.hoist;
  const away = [hx - gallery.perch[0], hy - gallery.perch[1]];
  let best = null;
  for (let i = 0; i < nav.tier.length; i += 1) {
    if (nav.tier[i] !== 1 || nav.blocked[i] || nav.clearance[i] < 1.3) continue;
    const x = nav.origin[0] + ((i % nav.columns) + 0.5) * nav.cell;
    const y = nav.origin[1] + (Math.floor(i / nav.columns) + 0.5) * nav.cell;
    const d = Math.hypot(x - hx, y - hy);
    if (d < 6 || d > 9) continue;
    const score = (x - hx) * away[0] + (y - hy) * away[1];
    if (!best || score > best.score) best = { at: [x, y], score };
  }
  return best.at;
}

function hoistBot(gallery) {
  const breach = createStageBot("breach");
  const navigator = createNavigator();
  const stand = overlook(gallery);
  return (sim) => {
    const { state, ctx } = sim;
    const p = state.player;
    const act = breach(sim);
    const spec = ctx.compiled.props.find((q) => q.kind === "ammo-dump" && Math.hypot(q.at[0] - gallery.hoist[0], q.at[1] - gallery.hoist[1]) < 0.5);
    const [x, y] = spec.at;
    if (!state.alive || !["intact", "damaged"].includes(state.world.props[spec.id].state) || state.upgrades.drop?.phase === "offer") return act;
    const sniper = state.enemies.find((e) => e.sp > 0 && e.unit === "rail");
    if (!sniper) return act;
    const spare = act.aim && (act.aim.x * (sniper.x - p.x) + act.aim.y * (sniper.y - p.y)) / (Math.hypot(act.aim.x, act.aim.y) * Math.hypot(sniper.x - p.x, sniper.y - p.y) || 1) > 0.97;
    if (Math.hypot(sniper.x - x, sniper.y - y) >= 4) return { ...act, fire: act.fire && !spare };
    const move = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies, ...state.strongpoints], { at: stand, radius: 1 }, state.time, state.step, null);
    if (Math.hypot(stand[0] - p.x, stand[1] - p.y) > 1.5) return { ...act, move: move ?? { x: 0, y: 0 }, fire: act.fire && !spare };
    const { aim, aligned } = aimAt(p, x, y);
    return { move: { x: 0, y: 0 }, aim, assist: false, fire: aligned };
  };
}

test("a scripted run earns each stage-7 medal, and the plain breach runs do not", () => {
  assert.equal(STAGE_07_ENCOUNTER.medals.length, 4);
  const some = (make, want, id, seeds = 12) => Array.from({ length: seeds }, (_, k) => k + 1).some((seed) => earned(play(make(), seed), id) === want);
  const plain = () => createStageBot("breach");
  const guarded = () => {
    const bot = plain();
    return (sim) => {
      sim.state.player.invincible = 9;
      return bot(sim);
    };
  };
  assert.ok(some(guarded, true, "unbroken"));
  for (const id of ["unbroken", "gallery-gun", "hoist-blast"]) assert.ok(some(plain, false, id), id);
  assert.ok(some(() => galleryBot(GALLERIES.west, 60), true, "gallery-gun"));
  assert.ok(some(() => hoistBot(GALLERIES.west), true, "hoist-blast", 20));
});
