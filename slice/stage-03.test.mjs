import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { ARENA_ALLOW, STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { STAGE_01_ENCOUNTER } from "./arenas/stage-01.mjs";
import { BUNKER_SP, BUNKERS, STAGE_03, STAGE_03_ENCOUNTER } from "./arenas/stage-03.mjs";
import { evaluateMedals } from "./medals.mjs";
import { findPath } from "./nav.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA_BUDGET, ARMOUR, BIG_GUN, DIRECTOR, DRIVE, OBJECTIVES, SIM, UPGRADES } from "./tuning.mjs";

const compiled = compileArena(STAGE_03);
const beside = ([x, y], dx, dy) => [x + dx, y + dy];
const BANK_SPOT = beside(BUNKERS[0].at, -9.5, -6.5);
const BANK_HEADING = 16.5;
const FRONT_SPOT = beside(BUNKERS[0].at, -0.5, 4.5);

function axis(dx, dy) {
  const d = Math.hypot(dx, dy) || 1;
  return { x: Math.round((dx / d) * DRIVE.axisMax), y: Math.round((dy / d) * DRIVE.axisMax) };
}

function shooter(spot, aimAt) {
  let route = null;
  return (sim) => {
    const p = sim.state.player;
    for (const d of sim.state.drones) d.reload = Infinity;
    if (!sim.state.alive) return { move: { x: 0, y: 0 } };
    if (route === null || (route.length === 0 && Math.hypot(spot[0] - p.x, spot[1] - p.y) > 1.2)) route = findPath(sim.ctx.planner, [p.x, p.y], spot).points.slice(1);
    while (route.length > 0 && Math.hypot(route[0][0] - p.x, route[0][1] - p.y) < 0.5) route.shift();
    if (route.length > 0) return { move: axis(route[0][0] - p.x, route[0][1] - p.y), aim: null, fire: false };
    const [dx, dy] = aimAt(p);
    const aligned = (p.tx * dx + p.ty * dy) / Math.hypot(dx, dy) > Math.cos((0.4 * Math.PI) / 180);
    return { move: { x: 0, y: 0 }, aim: axis(dx, dy), fire: aligned };
  };
}

const bankShot = () => shooter(BANK_SPOT, () => [Math.cos((BANK_HEADING * Math.PI) / 180), Math.sin((BANK_HEADING * Math.PI) / 180)]);
const frontShot = () => shooter(FRONT_SPOT, (p) => [BUNKERS[0].at[0] - p.x, BUNKERS[0].at[1] - p.y]);

function play(script, { seed = 1, seconds = 40, until = () => false } = {}) {
  const sim = createArenaSlice(STAGE_03_ENCOUNTER, { seed });
  const log = [...sim.events];
  for (let k = 0; k < Math.round(seconds / SIM.dt) && sim.state.outcome === null && !until(sim); k += 1) log.push(...stepArenaSlice(sim, script(sim)));
  return { sim, log };
}

const westBunker = (sim) => sim.state.strongpoints.find((s) => s.name === BUNKERS[0].name);

test("Bunker Arc passes every arena rule with an empty allow-list", () => {
  assert.equal(ARENA_ALLOW.length, 0);
  const result = evaluateArena(STAGE_03, { only: STAGE_RULE_NAMES });
  assert.deepEqual(result.failures, []);
  assert.ok(result.measures.startExits >= 2);
});

test("Bunker Arc is stage 3 of the desert: three bunkers, a beacon pass and a sandstorm", () => {
  assert.equal(STAGE_03.level, 3);
  assert.equal(STAGE_03.biome, "desert");
  assert.ok(compiled.markers.beacon);
  assert.equal(compiled.markers.supply.length, 1);
  assert.deepEqual(compiled.markers.objectives.map((o) => o.name), BUNKERS.map((b) => b.name));
  assert.equal(compiled.weather.storm.kind, "sand");
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("the encounter breaches three bunkers, then defends the pass, with three supplies on the way", () => {
  const { roster, problems } = validateStage(STAGE_03_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.equal(STAGE_03_ENCOUNTER.arena, STAGE_03);
  assert.deepEqual(STAGE_03_ENCOUNTER.phases.map((p) => p.objective.kind), ["breach", "defend"]);
  assert.equal(STAGE_03_ENCOUNTER.phases[0].objective.points.length, 3);
  assert.ok(STAGE_03_ENCOUNTER.par > STAGE_01_ENCOUNTER.par);
  const sim = createArenaSlice(STAGE_03_ENCOUNTER, { seed: 1 });
  assert.equal(sim.state.upgrades.dropsLeft, UPGRADES.supplies);
  assert.equal(sim.state.strongpoints.length, 3);
});

test("a banked shell through the rear door destroys a bunker", () => {
  const run = play(bankShot(), { until: (sim) => !(westBunker(sim).sp > 0) });
  const bunker = westBunker(run.sim);
  const hits = run.log.filter((e) => e.type === "tank-hit" && e.target === bunker.id);
  assert.ok(hits.length > 0);
  for (const h of hits) {
    assert.equal(h.zone, "rear");
    assert.equal(h.bounced, true);
    assert.equal(h.damage, BIG_GUN.damage * ARMOUR.classes[OBJECTIVES.strongpoint.armor].rear);
  }
  assert.ok(!(bunker.sp > 0), "the bunker falls to banked rear hits");
  assert.ok(run.log.some((e) => e.type === "tank-destroyed" && e.target === bunker.id));
});

test("a shell on a bunker's front does nothing", () => {
  const run = play(frontShot(), { seconds: 20 });
  const bunker = westBunker(run.sim);
  const hits = run.log.filter((e) => e.type === "armour-hit" && e.target === bunker.id);
  assert.ok(hits.length >= 3, `front hits ${hits.length}`);
  assert.equal(ARMOUR.classes[OBJECTIVES.strongpoint.armor].front, 0);
  for (const h of hits) {
    assert.equal(h.zone, "front");
    assert.equal(h.damage, 0);
  }
  assert.equal(run.log.filter((e) => e.type === "tank-hit" && e.target === bunker.id && e.damage > 0).length, 0);
  assert.equal(bunker.sp, BUNKER_SP);
});

test("a sandstorm front passes during each phase", () => {
  for (const seed of [10, 11]) {
    const sim = createArenaSlice(STAGE_03_ENCOUNTER, { seed });
    sim.state.player.invincible = Infinity;
    sim.state.player.invincibleSource = null;
    const bot = createStageBot("breach");
    const storm = STAGE_03_ENCOUNTER.phases.map(() => false);
    for (let k = 0; k < Math.round(240 / SIM.dt) && sim.state.outcome === null; k += 1) {
      stepArenaSlice(sim, bot(sim));
      if (sim.state.intermission === null && sim.state.world.storm) storm[sim.state.phase] = true;
    }
    assert.equal(sim.state.outcome, "level-complete", `seed ${seed}`);
    assert.deepEqual(storm, STAGE_03_ENCOUNTER.phases.map(() => true), `seed ${seed}`);
  }
});

test("on a few seeds the unarmed bot loses and the stage bot clears", () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
  for (const seed of seeds.slice(0, 3)) assert.notEqual(runArenaStage({ stage: STAGE_03_ENCOUNTER, bot: "unarmed", seed }).outcome, "level-complete");
  const cleared = seeds.filter((seed) => runArenaStage({ stage: STAGE_03_ENCOUNTER, bot: "stage", seed }).outcome === "level-complete");
  assert.ok(cleared.length >= 2, `stage bot cleared ${cleared.length} of ${seeds.length}`);
});

function earned(log, sim, id) {
  return evaluateMedals(log, sim.state, STAGE_03_ENCOUNTER.medals).find((m) => m.id === id).earned;
}

function botRun(seed) {
  return play(createStageBot("stage"), { seed, seconds: 240 });
}

test("a scripted run earns each stage-3 medal, and other runs do not", () => {
  assert.equal(STAGE_03_ENCOUNTER.medals.length, 4);
  assert.ok(STAGE_03_ENCOUNTER.arena.props.some((p) => p.prop === "pipeline"));
  assert.equal(STAGE_03_ENCOUNTER.arena.props.some((p) => p.prop === "ammo-dump"), false);
  assert.match(STAGE_03_ENCOUNTER.medals.find((m) => m.id === "fire-line").desc, /输油管/);
  const bank = play(bankShot(), { until: (sim) => !(westBunker(sim).sp > 0) });
  assert.equal(earned(bank.log, bank.sim, "rear-door"), true);
  const front = play(frontShot(), { seconds: 20 });
  assert.equal(earned(front.log, front.sim, "rear-door"), false);
  const runs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(botRun);
  for (const id of ["under-the-shells", "fire-line"]) {
    const won = runs.filter((r) => earned(r.log, r.sim, id)).length;
    assert.ok(won >= 1 && won < runs.length, `${id} in ${won} of ${runs.length} runs`);
  }
});
