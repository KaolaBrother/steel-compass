import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { ARENA_ALLOW, STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { twinsTogether } from "./ai/roles.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { STAGE_07_ENCOUNTER } from "./arenas/stage-07.mjs";
import { BARRELS, CRUCIBLE, HUB, POST, RELAYS, STAGE_08, STAGE_08_ENCOUNTER } from "./arenas/stage-08.mjs";
import { evaluateMedals } from "./medals.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA_BUDGET, DIRECTOR, DRIVE, PROPS, ROLES, SIM } from "./tuning.mjs";

const compiled = compileArena(STAGE_08);
const HUNT = Object.freeze({ ...STAGE_08_ENCOUNTER, phases: [STAGE_08_ENCOUNTER.phases[1]] });
const FURNACES = Object.freeze({ ...HUNT, phases: [{ ...HUNT.phases[0], beats: HUNT.phases[0].beats.slice(0, 2) }] });

test("Foundry Crossfire passes every arena rule with an empty allow-list and keeps to the budget", () => {
  assert.equal(ARENA_ALLOW.length, 0);
  assert.deepEqual(evaluateArena(STAGE_08, { only: STAGE_RULE_NAMES }).failures, []);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("Foundry Crossfire is stage 8 of the citadel: a turntable at the crossing, a crucible pour, a catwalk and three relays", () => {
  assert.equal(STAGE_08.level, 8);
  assert.equal(STAGE_08.look, "foundry");
  assert.equal(compiled.markers.beacon, null);
  assert.equal(compiled.props.filter((p) => p.kind === "turntable").length, 1);
  assert.equal(compiled.props.filter((p) => p.kind === "crucible").length, 1);
  assert.equal(compiled.props.filter((p) => p.kind === "barrel").length, BARRELS.length);
  assert.ok(compiled.markers.gates.some((g) => g.name === "furnace"));
  assert.ok(compiled.markers.perches.length >= 1);
});

test("the encounter holds the three relays in turn and then hunts the twin furnaces, its par above stage 7's", () => {
  const { roster, problems } = validateStage(STAGE_08_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.deepEqual(STAGE_08_ENCOUNTER.phases.map((p) => p.objective.kind), ["hold", "hunt"]);
  const zones = STAGE_08_ENCOUNTER.phases[0].objective.zones;
  assert.deepEqual(zones.map((z) => z.name), RELAYS.map((r) => r.name));
  assert.ok(zones.every((z) => z.form === "relay"));
  const twins = STAGE_08_ENCOUNTER.phases[1].beats.flatMap((b) => b.units).filter((u) => u.mark);
  assert.equal(twins.length, 2);
  assert.ok(twins.every((u) => u.unit === "armor" && u.role === "twin"));
  assert.ok(STAGE_08_ENCOUNTER.par > STAGE_07_ENCOUNTER.par);
});

function furnaces(seed) {
  const sim = createArenaSlice(FURNACES, { seed });
  sim.state.player.invincible = Infinity;
  return sim;
}

function pair(sim) {
  return sim.state.enemies.filter((t) => t.marked).sort((a, b) => a.id - b.id);
}

function place(sim, lead, face, mate) {
  const [a, b] = pair(sim);
  Object.assign(a, { x: lead[0], y: lead[1], fx: face[0], fy: face[1], vx: 0, vy: 0 });
  Object.assign(b, { x: mate[0], y: mate[1], fx: -face[0], fy: -face[1], vx: 0, vy: 0 });
}

function run(sim, seconds, act = () => ({ move: { x: 0, y: 0 } })) {
  const log = [];
  for (let k = 0; k < Math.round(seconds / SIM.dt); k += 1) log.push(...stepArenaSlice(sim, act(sim)));
  return log;
}

function settle(sim) {
  while (pair(sim).length < 2) stepArenaSlice(sim, { move: { x: 0, y: 0 } });
}

function shoot(sim, [x, y]) {
  const p = sim.state.player;
  const dx = x - p.x;
  const dy = y - p.y;
  const d = Math.hypot(dx, dy) || 1;
  return { move: { x: 0, y: 0 }, aim: { x: Math.round((dx / d) * DRIVE.axisMax), y: Math.round((dy / d) * DRIVE.axisMax) }, fire: (p.tx * dx + p.ty * dy) / d > 0.995 };
}

test("the twin furnaces stay back to back while nothing disturbs them", () => {
  const door = compiled.markers.gates.find((g) => g.name === "furnace").at;
  for (const seed of [1, 4, 5]) {
    const sim = furnaces(seed);
    Object.assign(sim.state.player, { x: door[0] + 4, y: door[1] + 18 });
    let after = 0;
    let together = 0;
    for (let k = 0; k < Math.round(60 / SIM.dt); k += 1) {
      stepArenaSlice(sim, { move: { x: 0, y: 0 } });
      const tw = pair(sim);
      if (tw.length < 2) continue;
      const joined = twinsTogether(tw[0], tw[1]);
      if (after === 0 && !joined) continue;
      after += 1;
      if (joined) together += 1;
    }
    assert.ok(after > 0, `seed ${seed}: the pair forms`);
    assert.ok(together / after >= 0.9, `seed ${seed}: together ${together} of ${after} steps after forming`);
  }
});

test("a shot at the turntable post while one twin is on the disc turns them apart", () => {
  const sim = furnaces(1);
  settle(sim);
  run(sim, 4);
  const u = [2 / Math.hypot(2, 1), 1 / Math.hypot(2, 1)];
  const g = ROLES.twin.gap;
  Object.assign(sim.state.player, { x: 12, y: -6 });
  place(sim, [HUB[0] + u[0] * 2.4, HUB[1] + u[1] * 2.4], [-u[0], -u[1]], [HUB[0] + u[0] * (2.4 + g), HUB[1] + u[1] * (2.4 + g)]);
  const log = run(sim, 8, (s) => (s.state.twins?.together ? shoot(s, POST) : { move: { x: 0, y: 0 } }));
  assert.ok(log.some((e) => e.type === "prop-triggered" && e.kind === "turntable"));
  const split = log.find((e) => e.type === "twins-split");
  assert.ok(split, "the twins split");
  assert.equal(split.cause, "turntable");
  assert.equal(evaluateMedals(log, sim.state, STAGE_08_ENCOUNTER.medals).find((m) => m.id === "turned-apart").earned, true);
});

test("the crucible's pour drives a pair lying in the channel to opposite banks", () => {
  const sim = furnaces(1);
  settle(sim);
  run(sim, 1);
  const [c, d] = [CRUCIBLE.path[1], CRUCIBLE.path[2]];
  const m = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2];
  const l = Math.hypot(d[0] - c[0], d[1] - c[1]);
  const t = [(d[0] - c[0]) / l, (d[1] - c[1]) / l];
  const n = [-t[1], t[0]];
  const g = ROLES.twin.gap / 2;
  Object.assign(sim.state.player, { x: -14, y: -4 });
  place(sim, [m[0] + n[0] * 0.4 + t[0] * g, m[1] + n[1] * 0.4 + t[1] * g], t, [m[0] - n[0] * 0.4 - t[0] * g, m[1] - n[1] * 0.4 - t[1] * g]);
  const log = run(sim, 12);
  const split = log.find((e) => e.type === "twins-split");
  assert.ok(split, "the twins split");
  assert.equal(split.cause, "pour");
  assert.equal(evaluateMedals(log, sim.state, STAGE_08_ENCOUNTER.medals).find((m) => m.id === "pour-apart").earned, true);
});

test("the hunter bot wins the hunt for the twin furnaces", () => {
  const wins = [1, 2, 3, 4, 5].filter((seed) => runArenaStage({ stage: HUNT, bot: "hunter", seed }).outcome === "level-complete");
  assert.ok(wins.length >= 3, `the hunter wins ${wins.length} of 5`);
});

test("on a few seeds the unarmed bot loses and the hold bot clears both phases", () => {
  const seeds = [20, 21, 22, 28, 33, 44];
  for (const seed of seeds.slice(0, 3)) assert.equal(runArenaStage({ stage: STAGE_08_ENCOUNTER, bot: "unarmed", seed }).outcome, "game-over");
  const cleared = seeds.filter((seed) => runArenaStage({ stage: STAGE_08_ENCOUNTER, bot: "hold", seed }).outcome === "level-complete");
  assert.ok(cleared.length >= 2, `hold bot cleared ${cleared.length} of ${seeds.length}`);
});

function barrelBot() {
  const hold = createStageBot("hold");
  return (sim) => {
    const act = hold(sim);
    const { state, ctx } = sim;
    if (!state.alive) return act;
    for (const spec of ctx.compiled.props.filter((q) => q.kind === "barrel")) {
      if (state.world.props[spec.id].state !== "idle") continue;
      const [x, y] = spec.at;
      const p = state.player;
      if (Math.hypot(x - p.x, y - p.y) < PROPS.barrel.blast + 1.5) continue;
      if (!state.enemies.some((e) => e.sp > 0 && Math.hypot(e.x - x, e.y - y) < PROPS.barrel.blast * 0.5 + 0.9)) continue;
      return { ...shoot(sim, [x, y]), move: act.move, assist: false };
    }
    return act;
  };
}

function play(script, seed) {
  const sim = createArenaSlice(STAGE_08_ENCOUNTER, { seed });
  const log = [...sim.events];
  for (let k = 0; k < Math.round(300 / SIM.dt) && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, script(sim)));
  return { sim, log };
}

test("a stage-8 medal is no gift to plain hold runs, and a barrel run earns the barrel chain", () => {
  assert.equal(STAGE_08_ENCOUNTER.medals.length, 4);
  const won = (r) => evaluateMedals(r.log, r.sim.state, STAGE_08_ENCOUNTER.medals).filter((m) => m.earned).map((m) => m.id);
  const plain = [4, 6, 7, 9].map((seed) => won(play(createStageBot("hold"), seed)));
  for (const { id } of STAGE_08_ENCOUNTER.medals) assert.ok(plain.some((ids) => !ids.includes(id)), `${id} in every plain run`);
  assert.ok([1, 2, 3, 4, 5, 6].some((seed) => won(play(barrelBot(), seed)).includes("barrel-chain")));
});
