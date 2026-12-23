import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { ARSENAL_AVENUE, ARSENAL_AVENUE_ENCOUNTER, ARSENAL_AVENUE_MEDALS, FOE_CAMPS, GANTRY, OUTPOSTS } from "./arenas/arsenal-avenue.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { evaluateMedals } from "./medals.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA_BUDGET, DIRECTOR, DRIVE, LANES, PROPS, SIM } from "./tuning.mjs";

const compiled = compileArena(ARSENAL_AVENUE);
const STILL = Object.freeze({ move: { x: 0, y: 0 }, aim: null, fire: false });
const PUSH = ARSENAL_AVENUE_ENCOUNTER.phases[0];
const earnedBy = (log, state) => evaluateMedals(log, state, ARSENAL_AVENUE_MEDALS).filter((m) => m.earned).map((m) => m.id);

function begin(seed) {
  const sim = createArenaSlice(ARSENAL_AVENUE_ENCOUNTER, { seed });
  sim.state.player.invincible = Infinity;
  return sim;
}

function run(sim, seconds, act = () => STILL) {
  const log = [];
  const until = sim.state.time + seconds;
  while (sim.state.outcome === null && sim.state.time < until) log.push(...stepArenaSlice(sim, act(sim)));
  return log;
}

test("the avenue passes every arena rule and keeps to the budget", () => {
  assert.deepEqual(evaluateArena(ARSENAL_AVENUE, { only: STAGE_RULE_NAMES }).failures, []);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("three streets are pushed, and the enemy's barracks and headquarters are tougher than ours", () => {
  const { roster, problems } = validateStage(ARSENAL_AVENUE_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster <= DIRECTOR.roster[1]);
  assert.equal(PUSH.objective.lanes.length, 3);
  const { strongpoints } = begin(1).state;
  const sp = (side, form) => strongpoints.filter((s) => s.base === side && s.form === form).map((s) => s.sp);
  assert.deepEqual([sp("own", "hq"), sp("own", "barracks")], [[LANES.hq.sp], [150, 150, 150].map(() => LANES.barracks.sp)]);
  assert.ok(Math.min(...sp("foe", "barracks")) > LANES.barracks.sp && Math.min(...sp("foe", "hq")) > LANES.hq.sp);
  const carried = PUSH.beats.flatMap((b) => b.units).map((u) => u.carrier).filter(Boolean);
  assert.ok(carried.includes("support-charge") && carried.length <= 6);
});

test("a heavy comes out of a workshop door at its own time and never earlier, however empty the field is", () => {
  const sim = begin(4);
  const doors = compiled.markers.gates.filter((g) => g.name.startsWith("hall-"));
  const seen = [];
  while (sim.state.time < 140) {
    for (const e of stepArenaSlice(sim, STILL)) if (e.type === "enemy-spawned" && e.unit === "armor" && e.role !== "troop") seen.push(e);
    for (const t of sim.state.enemies.filter((x) => x.troop !== true)) sim.state.enemies.splice(sim.state.enemies.indexOf(t), 1);
  }
  const due = PUSH.beats.filter((b) => b.units.some((u) => u.unit === "armor")).map((b) => b.trigger.at).filter((at) => at < 135);
  assert.equal(seen.length, due.length);
  seen.forEach((e, k) => {
    assert.ok(e.at >= due[k] && e.at < due[k] + 5, `heavy ${k} at ${e.at}`);
    assert.ok(doors.some((g) => Math.hypot(e.x - g.at[0], e.y - g.at[1]) < 8), `heavy ${k} from ${e.x},${e.y}`);
  });
});

test("the gantry crane falls across the avenue on the edge of the middle outpost, crushes what stands there and leaves the road open", () => {
  const sim = begin(1);
  const { player } = sim.state;
  const west = { move: { x: 0, y: 0 }, aim: { x: -DRIVE.axisMax, y: 0 }, fire: true };
  [player.x, player.y] = [GANTRY[0] + 2.4, GANTRY[1]];
  const log = [];
  while (sim.state.enemies.length === 0) stepArenaSlice(sim, STILL);
  const foe = sim.state.enemies[0];
  while (!log.some((e) => e.type === "prop-triggered" && e.kind === "topple") && sim.state.time < 40) log.push(...stepArenaSlice(sim, west));
  while (!log.some((e) => e.type === "prop-settled" && e.kind === "topple") && sim.state.time < 60) {
    [foe.x, foe.y] = [GANTRY[0] - PROPS.topple.length.crane / 2, GANTRY[1] - 0.3];
    log.push(...stepArenaSlice(sim, STILL));
  }
  assert.ok(log.some((e) => e.type === "style-kill" && e.kind === "crush"));
  assert.ok(earnedBy(log, sim.state).includes("crane-down"));
  [player.x, player.y] = ARSENAL_AVENUE.markers.start;
  const north = new Set();
  const passed = new Set();
  const until = sim.state.time + 90;
  while (sim.state.time < until) {
    stepArenaSlice(sim, STILL);
    for (const t of sim.state.enemies) {
      if (Math.abs(t.x - OUTPOSTS.avenue[0]) > 9) continue;
      if (t.y < GANTRY[1] - 2) north.add(t.id);
      else if (t.y > GANTRY[1] + 2 && north.has(t.id)) passed.add(t.id);
    }
  }
  assert.ok(passed.size >= 2, `${passed.size} pass the fallen crane`);
});

test("without the player the front stays near the middle for two minutes", () => {
  for (const seed of [2, 3]) {
    const sim = begin(seed);
    const log = run(sim, 120);
    assert.equal(log.some((e) => e.type === "base-destroyed"), false, `seed ${seed}`);
    assert.equal(sim.state.outcome, null);
  }
});

test("the push bot takes the works in under five minutes, and a player who stands still loses", () => {
  const earned = new Set();
  for (const seed of [9, 14]) {
    const result = runArenaStage({ stage: ARSENAL_AVENUE_ENCOUNTER, bot: "push", seed, medals: true });
    assert.equal(result.outcome, "level-complete", `seed ${seed}`);
    assert.ok(result.time < 300);
    for (const id of result.medals) earned.add(id);
  }
  assert.ok(earned.has("three-camps"));
  const idle = runArenaStage({ stage: ARSENAL_AVENUE_ENCOUNTER, bot: "idle", seed: 2, medals: true });
  assert.equal(idle.outcome, "game-over");
  assert.deepEqual(idle.medals, []);
});

test("all three enemy camps must fall for the sweep medal, and a chain of blasts earns the secret one", () => {
  const sim = begin(2);
  const log = [];
  run(sim, 5);
  for (const name of FOE_CAMPS) {
    assert.equal(earnedBy(log, sim.state).includes("clean-sweep"), false);
    sim.state.strongpoints.find((s) => s.name === name).sp = 0;
    log.push(...run(sim, 1));
  }
  assert.ok(earnedBy(log, sim.state).includes("clean-sweep"));
  assert.ok(compiled.props.filter((p) => p.kind === "barrel" || p.kind === "ammo-dump").length >= 4);
  assert.ok(earnedBy([{ type: "style-kill", kind: "chain" }], sim.state).includes("powder-street"));
});

test("a save in the middle of the push goes on step by step like the run it was taken from", () => {
  const sim = createArenaSlice(ARSENAL_AVENUE_ENCOUNTER, { seed: 5 });
  const bot = createStageBot("push");
  while (sim.state.time < 40) stepArenaSlice(sim, bot(sim));
  const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [ARSENAL_AVENUE_ENCOUNTER] });
  assert.equal(arenaHash(copy), arenaHash(sim));
  const [a, b] = [createStageBot("push"), createStageBot("push")];
  for (let k = 0; k < Math.round(15 / SIM.dt); k += 1) {
    stepArenaSlice(sim, a(sim));
    stepArenaSlice(copy, b(copy));
  }
  assert.equal(arenaHash(copy), arenaHash(sim));
});
