import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { RAIL_YARD, RAIL_YARD_ENCOUNTER, RAIL_YARD_MEDALS, TRACKS, WORKS, YARD_ROAD } from "./arenas/rail-yard.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { onTrack } from "./rails.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA_BUDGET, DIRECTOR, PROPS, SIM, TANK } from "./tuning.mjs";

const compiled = compileArena(RAIL_YARD);
const STILL = Object.freeze({ move: { x: 0, y: 0 }, aim: null, fire: false });

test("the rail yard passes every arena rule and keeps to the budget", () => {
  assert.deepEqual(evaluateArena(RAIL_YARD, { only: STAGE_RULE_NAMES }).failures, []);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("three live tracks cross the yard from edge to edge, and nothing that has to stand still stands on one", () => {
  const trains = compiled.props.filter((p) => p.kind === "freight");
  assert.equal(trains.length, Object.keys(TRACKS).length);
  for (const q of trains) assert.equal(q.line.span > RAIL_YARD.size.w, true);
  assert.ok(new Set(trains.map((q) => Math.sign(q.line.ux))).size === 2, "trains run both ways");
  assert.equal(new Set(trains.map((q) => q.period)).size, trains.length, "no two tracks keep the same time");
  const safe = PROPS.freight.margin;
  for (const at of [compiled.markers.start, ...compiled.markers.supply, ...compiled.markers.gates.map((g) => g.at), ...WORKS.map((w) => w.at), ...RAIL_YARD.lamps]) {
    assert.equal(onTrack(compiled.props, at[0], at[1], safe), false, `${at} is on a track`);
  }
  assert.ok(YARD_ROAD.some((_, k) => k > 0 && (YARD_ROAD[k][1] > 0) !== (YARD_ROAD[k - 1][1] > 0)), "the yard road crosses the tracks");
});

test("the encounter stops the supply column and then breaks the two loading works", () => {
  const { roster, problems } = validateStage(RAIL_YARD_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.deepEqual(RAIL_YARD_ENCOUNTER.phases.map((p) => p.objective.kind), ["intercept", "breach"]);
  assert.deepEqual(RAIL_YARD_ENCOUNTER.phases[1].objective.points.map((p) => p.name), WORKS.map((w) => w.name));
  const carried = RAIL_YARD_ENCOUNTER.phases.flatMap((p) => p.beats).flatMap((b) => b.units).map((u) => u.carrier).filter(Boolean);
  assert.ok(carried.includes("support-charge") && carried.length <= 6);
});

test("a goods train cuts the column in two: a lorry waits at the crossing, none is run over, and an idle player lets them through", () => {
  const sim = createArenaSlice(RAIL_YARD_ENCOUNTER, { seed: 1 });
  sim.state.player.invincible = Infinity;
  const stood = new Map();
  const log = [];
  while (sim.state.outcome === null && sim.state.time < 120) {
    log.push(...stepArenaSlice(sim, STILL));
    for (const t of sim.state.enemies.filter((e) => e.unit === "truck" && e.sp > 0)) {
      if (Math.hypot(t.vx, t.vy) < 0.1 && sim.state.time - (t.spawnedAt ?? 0) > 2) stood.set(t.id, (stood.get(t.id) ?? 0) + SIM.dt);
    }
  }
  assert.ok([...stood.values()].some((s) => s > 1.5), `waits ${[...stood.values()].map((s) => s.toFixed(1))}`);
  assert.equal(log.some((e) => e.type === "tank-hit" && e.cause === "crush" && e.unit === "truck"), false);
  assert.ok(log.filter((e) => e.type === "truck-escaped").length > RAIL_YARD_ENCOUNTER.phases[0].objective.limit);
  assert.equal(sim.state.outcome, "game-over");
});

test("the bot clears the yard, and each medal is earned by some of its runs and by none of an idle one", () => {
  const earned = new Set();
  for (const seed of [12, 29]) {
    const run = runArenaStage({ stage: RAIL_YARD_ENCOUNTER, bot: "stage", seed, medals: true });
    assert.equal(run.outcome, "level-complete", `seed ${seed}`);
    for (const id of run.medals) earned.add(id);
  }
  assert.deepEqual([...earned].sort(), RAIL_YARD_MEDALS.map((m) => m.id).sort());
  const idle = runArenaStage({ stage: RAIL_YARD_ENCOUNTER, bot: "idle", seed: 1, medals: true });
  assert.equal(idle.outcome, "game-over");
  assert.deepEqual(idle.medals, []);
});

test("a save in the middle of a passing train goes on step by step like the run it was taken from", () => {
  const sim = createArenaSlice(RAIL_YARD_ENCOUNTER, { seed: 5 });
  const bot = createStageBot("stage");
  while (!sim.state.world.props.some((p) => p.state === "passing") || sim.state.time < 14) stepArenaSlice(sim, bot(sim));
  const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [RAIL_YARD_ENCOUNTER] });
  assert.equal(arenaHash(copy), arenaHash(sim));
  const [a, b] = [createStageBot("stage"), createStageBot("stage")];
  for (let k = 0; k < 900; k += 1) {
    stepArenaSlice(sim, a(sim));
    stepArenaSlice(copy, b(copy));
  }
  assert.equal(arenaHash(copy), arenaHash(sim));
});
