import test from "node:test";
import assert from "node:assert/strict";

import { compileArena, navCellIndex } from "./arena/compile.mjs";
import { STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { evaluateMedals } from "./medals.mjs";
import { concealedAt, findPath } from "./nav.mjs";
import { POSTS, ROADS, THREE_WAYS, THREE_WAYS_ENCOUNTER, THREE_WAYS_MEDALS } from "./arenas/three-ways.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA_BUDGET } from "./tuning.mjs";

const compiled = compileArena(THREE_WAYS);
const IDLE = { move: { x: 0, y: 0 }, aim: null, fire: false, assist: false };
const length = (path) => path.slice(1).reduce((n, p, k) => n + Math.hypot(p[0] - path[k][0], p[1] - path[k][1]), 0);
const earned = (log, state = {}) => evaluateMedals(log, state, THREE_WAYS_MEDALS).filter((m) => m.earned).map((m) => m.id);

function shoot(sim, from, at) {
  const p = sim.state.player;
  p.x = from[0];
  p.y = from[1];
  const d = Math.hypot(at[0] - p.x, at[1] - p.y);
  return { move: { x: 0, y: 0 }, aim: { x: ((at[0] - p.x) / d) * 127, y: ((at[1] - p.y) / d) * 127 }, fire: true, assist: false };
}

test("Three Ways passes every arena rule and stays inside the budget", () => {
  assert.deepEqual(evaluateArena(THREE_WAYS, { only: STAGE_RULE_NAMES }).failures, []);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("three lanes push at once: the middle road is the short one and each road passes its own post", () => {
  assert.deepEqual(validateStage(THREE_WAYS_ENCOUNTER, compiled).problems, []);
  const [phase] = THREE_WAYS_ENCOUNTER.phases;
  assert.equal(phase.objective.kind, "push");
  assert.deepEqual(phase.objective.lanes.map((l) => l.name), ["西路", "中路", "东路"]);
  assert.ok(length(ROADS.middle) < 0.8 * Math.min(length(ROADS.west), length(ROADS.east)));
  assert.equal(THREE_WAYS_MEDALS.filter((m) => m.secret && m.hint).length, 1);
});

test("the woods between the roads hide a vehicle, and the trails through them join the lanes", () => {
  assert.ok([[-9, 6], [-17, -11], [13, -10], [-8.8, -4]].every(([x, y]) => concealedAt(compiled, x, y) !== null));
  assert.ok(Object.values(POSTS).every(([x, y]) => concealedAt(compiled, x, y) === null));
  const sim = createArenaSlice(THREE_WAYS_ENCOUNTER, { seed: 1 });
  const walk = (a, b) => {
    const path = findPath(sim.ctx.planner, a, b);
    return path === null ? null : length(path.points);
  };
  const south = walk([-30, 13], [0, 12.6]);
  const north = walk([2, -8.6], [30, -10]);
  assert.ok(south !== null && south < 40, `south trail ${south}`);
  assert.ok(north !== null && north < 40, `north trail ${north}`);
});

test("without the player the three fronts hold for two minutes", () => {
  for (const seed of [1, 2, 3]) {
    const sim = createArenaSlice(THREE_WAYS_ENCOUNTER, { seed, lives: 9 });
    sim.state.player.invincible = Infinity;
    while (sim.state.outcome === null && sim.state.time < 120) stepArenaSlice(sim, IDLE);
    assert.equal(sim.state.outcome, null);
    assert.equal(sim.state.strongpoints.filter((s) => s.sp > 0).length, 8, `seed ${seed} lost a base`);
  }
});

test("a player who takes a post and helps one lane wins inside five minutes, an idle one loses", () => {
  const runs = [1, 2, 3, 4, 5, 6].map((seed) => runArenaStage({ stage: THREE_WAYS_ENCOUNTER, bot: "stage", seed }));
  const won = runs.filter((r) => r.outcome === "level-complete");
  assert.ok(won.length >= 3, `stage bot cleared ${won.length} of ${runs.length}`);
  assert.ok(won.every((r) => r.time < 300));
  for (const seed of [2, 4, 6]) {
    const idle = createArenaSlice(THREE_WAYS_ENCOUNTER, { seed, lives: 3 });
    while (idle.state.outcome === null && idle.state.time < 300) stepArenaSlice(idle, IDLE);
    assert.equal(idle.state.outcome, "game-over", `seed ${seed}`);
  }
});

test("the old tree falls over the gully and makes a crossing", () => {
  const sim = createArenaSlice(THREE_WAYS_ENCOUNTER, { seed: 2 });
  sim.state.player.invincible = Infinity;
  const { nav } = sim.ctx.planner;
  const cell = () => nav.blocked[navCellIndex(nav, -15.4, -2.7)];
  assert.ok(cell() > 0);
  const log = [];
  for (let k = 0; k < 1200 && !earned(log).includes("log-bridge"); k += 1) log.push(...stepArenaSlice(sim, shoot(sim, [-27, -3.3], [-20.6, -3])));
  assert.deepEqual(earned(log), ["log-bridge"]);
  assert.equal(cell(), 0);
});

test("a falling tree crushes the tank beside it", () => {
  const sim = createArenaSlice(THREE_WAYS_ENCOUNTER, { seed: 4 });
  sim.state.player.invincible = Infinity;
  const log = [];
  for (let k = 0; k < 60 * 60 && !log.some((e) => e.type === "style-kill" && e.kind === "crush"); k += 1) {
    const [t] = sim.state.enemies.filter((q) => q.sp > 0);
    if (t) Object.assign(t, { x: -4.6, y: 7, vx: 0, vy: 0 });
    log.push(...stepArenaSlice(sim, t ? shoot(sim, [-14, 10.4], [-8.4, 8.4]) : IDLE));
  }
  assert.ok(earned(log).includes("timber"));
});

test("a win keeps the posts, so the last two medals read the clock and the three roads", () => {
  const sim = createArenaSlice(THREE_WAYS_ENCOUNTER, { seed: 5 });
  sim.state.player.invincible = Infinity;
  const hq = sim.state.strongpoints.find((s) => s.base === "foe" && s.form === "hq");
  for (let k = 0; k < 60; k += 1) stepArenaSlice(sim, IDLE);
  for (const post of sim.state.lanes.outposts) Object.assign(post, { owner: "own", fill: 1 });
  hq.sp = 0;
  while (sim.state.outcome === null && sim.state.time < 30) stepArenaSlice(sim, IDLE);
  assert.equal(sim.state.outcome, "level-complete");
  assert.deepEqual(earned([], sim.state), ["short-cut", "all-roads"]);
  assert.deepEqual(earned([], { ...sim.state, time: 200, lanes: { outposts: [{ owner: "own" }, { owner: null }, { owner: "own" }] } }), []);
});

test("a save in the middle of the push goes on to the same end", () => {
  const sim = createArenaSlice(THREE_WAYS_ENCOUNTER, { seed: 3 });
  const bot = createStageBot("push");
  while (sim.state.time < 40) stepArenaSlice(sim, bot(sim));
  const twin = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [THREE_WAYS_ENCOUNTER] });
  for (let k = 0; k < 60 * 20; k += 1) {
    stepArenaSlice(sim, IDLE);
    stepArenaSlice(twin, IDLE);
  }
  assert.equal(arenaHash(twin), arenaHash(sim));
});
