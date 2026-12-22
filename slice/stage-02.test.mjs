import test from "node:test";
import assert from "node:assert/strict";

import { validateStage } from "./ai/director.mjs";
import { compileArena } from "./arena/compile.mjs";
import { ARENA_ALLOW, evaluateArena } from "./arena/rules.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { CRESCENT_HOLD_ZONES, CRESCENT_TERRACE, STAGE_02, STAGE_02_ENCOUNTER } from "./arenas/stage-02.mjs";
import { STAGE_01_ENCOUNTER } from "./arenas/stage-01.mjs";
import { STAGE_03_ENCOUNTER } from "./arenas/stage-03.mjs";
import { armTank, createBallistics, createShellState, fireShell, stepShells } from "./ballistics.mjs";
import { circleContact, queryCircle } from "./geom.mjs";
import { createTank, createWorld, tierAt } from "./kinematics.mjs";
import { evaluateMedals } from "./medals.mjs";
import { ARENA_SIM, createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA_BUDGET, DIRECTOR, OBJECTIVES, PROPS, SIM, TANK, UPGRADES } from "./tuning.mjs";

const compiled = compileArena(STAGE_02);
const DEG = Math.PI / 180;
const polar = (r, deg) => [2 + Math.cos(deg * DEG) * r, -2 + Math.sin(deg * DEG) * r];

function tankAt(world, id, faction, x, y, fx, fy) {
  return armTank(createTank(world, { id, faction, hull: "vanguard", x, y, fx, fy }), "basic");
}

function shellEvents(shooter, target, world, ctx) {
  const state = createShellState();
  fireShell(state, shooter, null);
  const events = [];
  for (let k = 0; k < 600 && state.shells.length > 0; k += 1) stepShells(ctx, state, [shooter, target], events);
  return events;
}

function playBot(seed, { seconds = 120, until = null } = {}) {
  const sim = createArenaSlice(STAGE_02_ENCOUNTER, { seed });
  const bot = createStageBot("escort");
  const log = [...sim.events];
  for (let k = 0; k < Math.round(seconds / SIM.dt) && sim.state.outcome === null; k += 1) {
    if (until?.(sim, log)) break;
    log.push(...stepArenaSlice(sim, bot(sim)));
  }
  return { sim, log };
}

function earned(run, id) {
  return evaluateMedals(run.log, run.sim.state, STAGE_02_ENCOUNTER.medals).find((m) => m.id === id).earned;
}

test("Crescent Street passes every arena rule with an empty allow-list", () => {
  assert.equal(ARENA_ALLOW.length, 0);
  const result = evaluateArena(STAGE_02);
  assert.deepEqual(result.failures, []);
  assert.ok(result.measures.startExits >= 2);
  assert.ok(result.measures.mirror.leftRight < 0.6);
  assert.ok(result.measures.mirror.topBottom < 0.6);
});

test("Crescent Street is stage 2 of the courtyard: a crescent road, diagonal alleys, four gates and one supply point", () => {
  assert.equal(STAGE_02.level, 2);
  assert.equal(STAGE_02.biome, "courtyard");
  assert.deepEqual(compiled.markers.gates.map((g) => g.name), ["west", "northwest", "east", "southeast"]);
  assert.equal(compiled.markers.supply.length, 1);
  assert.ok(compiled.markers.convoy.length >= 2);
  assert.equal(compiled.surfaces.filter((s) => s.kind === "road").length, 4);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("the rooftop terrace has exactly two ramps and low parapets around its outer edge", () => {
  assert.equal(compiled.tiers.length, 1);
  assert.equal(compiled.tiers[0].tier, 1);
  assert.equal(compiled.ramps.length, 2);
  for (const ramp of compiled.ramps) {
    assert.equal(ramp.from, 0);
    assert.equal(ramp.to, 1);
  }
  assert.equal(CRESCENT_TERRACE.inner < CRESCENT_TERRACE.outer, true);
  const parapets = STAGE_02.solids.filter((s) => s.solid === "wall" && s.material === "sandbag" && s.height === "low");
  assert.equal(parapets.length, 3);
});

test("a shell from the terrace clears a low parapet that stops the return shot from below", () => {
  const world = createWorld(compiled);
  const ctx = createBallistics(compiled, world);
  const angle = -84;
  const ux = Math.cos(angle * DEG);
  const uy = Math.sin(angle * DEG);
  const upperAt = polar(10.2, angle);
  const lowerAt = polar(15.5, angle);
  const upper = tankAt(world, 1, "player", upperAt[0], upperAt[1], ux, uy);
  const lower = tankAt(world, 2, "enemy", lowerAt[0], lowerAt[1], -ux, -uy);
  upper.tx = ux;
  upper.ty = uy;
  assert.equal(upper.tier, 1);
  assert.equal(lower.tier, 0);
  const down = shellEvents(upper, lower, world, ctx);
  assert.equal(down.filter((e) => e.type === "wall-hit" && e.material === "sandbag").length, 0);
  assert.ok(down.some((e) => e.type === "armour-hit" && e.target === lower.id));

  const back = tankAt(world, 3, "enemy", lowerAt[0], lowerAt[1], -ux, -uy);
  const target = tankAt(world, 4, "player", upperAt[0], upperAt[1], ux, uy);
  back.tx = -ux;
  back.ty = -uy;
  const up = shellEvents(back, target, world, ctx);
  assert.ok(up.some((e) => e.type === "wall-hit" && e.material === "sandbag" && e.height === "low"));
  assert.equal(up.filter((e) => e.type === "armour-hit").length, 0);
});

function pointLegDistance(x, y, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
}

test("the convoy road is clear of the arena's static solids at the convoy's blocking radius", () => {
  const world = createWorld(compiled);
  const radius = TANK.radius + OBJECTIVES.escort.blockGap;
  const contact = { x: 0, y: 0, nx: 0, ny: 0 };
  const hits = new Set();
  const path = compiled.markers.convoy;
  for (let leg = 0; leg + 1 < path.length; leg += 1) {
    const [ax, ay] = path[leg];
    const [bx, by] = path[leg + 1];
    const length = Math.hypot(bx - ax, by - ay);
    for (let s = 0; s <= length; s += 0.5) {
      const x = ax + ((bx - ax) * s) / length;
      const y = ay + ((by - ay) * s) / length;
      const list = [];
      queryCircle(world.hash, x, y, radius, list);
      for (const id of list) {
        if ((world.masks[id] & 1) === 0) continue;
        if (circleContact(contact, world.shapes[id], x, y, radius) > 0) hits.add(id);
      }
    }
  }
  assert.deepEqual([...hits], []);
});

test("the eastern barrel pair stands on the terrace outside the convoy blast envelope", () => {
  const world = createWorld(compiled);
  const path = compiled.markers.convoy;
  for (const prop of STAGE_02.props.filter((q) => q.prop === "barrel" && q.at[0] > 0)) {
    assert.equal(tierAt(world, prop.at[0], prop.at[1]), 1);
    let nearest = Infinity;
    for (let leg = 0; leg + 1 < path.length; leg += 1) nearest = Math.min(nearest, pointLegDistance(prop.at[0], prop.at[1], path[leg], path[leg + 1]));
    assert.ok(nearest - TANK.hitbox.width / 2 > PROPS.barrel.blast, `${prop.at}: ${nearest}`);
  }
});

test("the encounter escorts the convoy, then holds the terrace, with alley pressure in both phases", () => {
  const { roster, problems } = validateStage(STAGE_02_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.equal(STAGE_02_ENCOUNTER.arena, STAGE_02);
  assert.equal(STAGE_02_ENCOUNTER.level, STAGE_02.level);
  assert.deepEqual(STAGE_02_ENCOUNTER.phases.map((p) => p.objective.kind), ["escort", "hold"]);
  assert.deepEqual(STAGE_02_ENCOUNTER.phases[1].objective.zones.map((z) => z.name), CRESCENT_HOLD_ZONES.map((z) => z.name));
  const alleys = STAGE_02_ENCOUNTER.phases.flatMap((p) => p.beats).filter((b) => b.gates.some((g) => g === "west" || g === "northwest"));
  assert.ok(alleys.length >= 2);
  assert.ok(alleys.some((b) => b.units.some((u) => u.unit === "fast")));
  assert.ok(STAGE_02_ENCOUNTER.par > STAGE_01_ENCOUNTER.par);
  assert.ok(STAGE_02_ENCOUNTER.par < STAGE_03_ENCOUNTER.par);
  const sim = createArenaSlice(STAGE_02_ENCOUNTER, { seed: 1 });
  assert.equal(sim.state.upgrades.dropsLeft, UPGRADES.supplies);
  assert.equal(sim.state.convoy.unit, "convoy");
  assert.equal(sim.state.convoy.faction, "player");
});

test("the escort bot reaches the hold phase and the hold fills only on the terrace zone", () => {
  const run = playBot(3, { seconds: 120 });
  assert.equal(run.sim.state.outcome, "level-complete");
  assert.equal(run.sim.state.cause, "captured");
  assert.equal(run.sim.state.phase, 1);
  assert.ok(run.log.some((e) => e.type === "objective-progress" && e.kind === "escort" && e.status === "won" && e.cause === "arrived"));
  assert.ok(run.log.some((e) => e.type === "objective-progress" && e.kind === "hold" && e.status === "won" && e.cause === "captured"));
});

test("on a few seeds the idle bot loses and the escort bot clears", () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
  for (const seed of [1, 2, 4]) assert.equal(runArenaStage({ stage: STAGE_02_ENCOUNTER, bot: "idle", seed }).outcome, "game-over");
  const cleared = seeds.filter((seed) => runArenaStage({ stage: STAGE_02_ENCOUNTER, bot: "escort", seed }).outcome === "level-complete");
  assert.ok(cleared.length >= 3, `escort bot cleared ${cleared.length} of ${seeds.length}`);
});

test("the southeast escort bend clears its proven traffic jams without a long enemy stall", () => {
  for (const [bot, seed] of [["defender", 66], ["hunter", 71]]) {
    const run = runArenaStage({ stage: STAGE_02_ENCOUNTER, bot, seed, seconds: 60, sweep: true, invinciblePlayer: true });
    assert.ok(run.sweep.maxStall <= ARENA_SIM.stallLimit, `${bot} seed ${seed} stall ${run.sweep.maxStall}`);
  }
});

test("scripted bot runs earn each stage-2 medal", () => {
  assert.equal(STAGE_02_ENCOUNTER.medals.length, 4);
  const high = playBot(3, { until: (sim, log) => log.some((e) => e.type === "style-kill" && e.kind === "high") });
  assert.equal(earned(high, "roof-shot"), true);
  const rear = [6, 9, 17, 20].map((seed) => playBot(seed, { until: (sim, log) => log.some((e) => e.type === "style-kill" && e.kind === "rear") }));
  assert.ok(rear.some((run) => earned(run, "rear-lane")));
  const untouched = [14, 41, 54, 57].map((seed) => playBot(seed, { seconds: 120 })).find((run) => earned(run, "untouched-convoy"));
  assert.equal(untouched?.sim.state.outcome, "level-complete");
  assert.ok(untouched.log.filter((e) => e.type === "tank-hit" && e.target === 1 && e.damage > 0).every((e) => e.sp >= 12));
});

test("an idle run earns no stage-2 medal: the convoy is hit and nothing is styled", () => {
  const sim = createArenaSlice(STAGE_02_ENCOUNTER, { seed: 3 });
  const idle = createStageBot("idle");
  const log = [...sim.events];
  for (let k = 0; k < Math.round(60 / SIM.dt) && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, idle(sim)));
  assert.equal(sim.state.outcome, "game-over");
  assert.deepEqual(log.filter((e) => e.type === "style-kill"), []);
  assert.equal(log.some((e) => e.type === "tank-hit" && e.target === 1 && e.damage > 0), true);
  assert.deepEqual(evaluateMedals(log, sim.state, STAGE_02_ENCOUNTER.medals).map((m) => m.earned), [false, false, false, false]);
});
