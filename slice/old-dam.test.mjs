import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { evaluateMedals } from "./medals.mjs";
import { DAM, OLD_DAM, OLD_DAM_ENCOUNTER, OLD_DAM_MEDALS } from "./arenas/old-dam.mjs";
import { runArenaStage } from "./sim-harness.mjs";
import { ARENA_BUDGET, PROPS } from "./tuning.mjs";

const compiled = compileArena(OLD_DAM);
const QUIET = {
  ...OLD_DAM_ENCOUNTER,
  events: [],
  phases: OLD_DAM_ENCOUNTER.phases.map((phase, k) => (k === 1 ? { ...phase, beats: [{ id: "late", gates: ["northeast"], trigger: { at: 280 }, units: [{ unit: "basic", role: "assault" }] }] } : phase)),
};
const earned = (log, state = {}) => evaluateMedals(log, state, OLD_DAM_MEDALS).filter((m) => m.earned).map((m) => m.id);

function wheelman(sim, { lead = 2.6 } = {}) {
  const p = sim.state.player;
  p.x = 13;
  p.y = 12.5;
  const [wx, wy] = DAM.wheel;
  const d = Math.hypot(wx - p.x, wy - p.y);
  const wheel = sim.state.world.props.find((q) => q.kind === "sluice");
  const bait = sim.state.enemies.some((t) => t.unit === "truck" && t.sp > 0 && t.x + t.vx * lead > -1 && t.x + t.vx * lead < 8);
  return { move: { x: 0, y: 0 }, aim: { x: ((wx - p.x) / d) * 127, y: ((wy - p.y) / d) * 127 }, fire: wheel.state === "idle" && bait, assist: false };
}

test("the Old Dam passes every arena rule and stays inside the budget", () => {
  assert.deepEqual(evaluateArena(OLD_DAM, { only: STAGE_RULE_NAMES }).failures, []);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("a rescue comes first, then a column on the lower road, with a captive who changes sides", () => {
  assert.deepEqual(validateStage(OLD_DAM_ENCOUNTER, compiled).problems, []);
  assert.deepEqual(OLD_DAM_ENCOUNTER.phases.map((p) => p.objective.kind), ["rescue", "intercept"]);
  const [captive] = OLD_DAM_ENCOUNTER.phases[0].objective.captives;
  assert.deepEqual([captive.name, captive.unit], ["摆渡人", "fast"]);
  assert.equal(OLD_DAM_MEDALS.length, 4);
  assert.equal(OLD_DAM_MEDALS.filter((m) => m.secret && m.hint).length, 1);
});

test("the wheel empties the lake onto the lower road: the lake bed opens, the road turns deep, and both turn back", () => {
  const sluice = compiled.props.find((p) => p.kind === "sluice");
  assert.deepEqual([[...sluice.drains], [...sluice.floods]], [["reservoir"], ["spillway", "lower-road"]]);
  const sim = createArenaSlice(QUIET, { seed: 1, phase: 1 });
  sim.state.player.invincible = Infinity;
  const depth = (name) => sim.ctx.props.arena.water.find((w) => w.name === name).depth;
  assert.deepEqual(["reservoir", "lower-road"].map(depth), ["deep", "ford"]);
  let drained = null;
  let back = null;
  for (let k = 0; k < 60 * 60 && back === null; k += 1) {
    for (const e of stepArenaSlice(sim, wheelman(sim))) {
      if (e.type !== "prop-settled" || e.kind !== "sluice") continue;
      if (e.state === "drained") {
        drained = e.at;
        assert.deepEqual(["reservoir", "spillway", "lower-road"].map(depth), ["dry", "deep", "deep"]);
      } else back = e.at;
    }
  }
  assert.ok(Math.abs(back - drained - PROPS.sluice.hold - PROPS.sluice.travel) < 0.05);
  assert.deepEqual(["reservoir", "lower-road"].map(depth), ["deep", "ford"]);
});

test("a player who only works the wheel drowns trucks on the lower road and holds the rest up", () => {
  const run = (wheel) => {
    const sim = createArenaSlice(QUIET, { seed: 1, phase: 1 });
    sim.state.player.invincible = Infinity;
    const log = [];
    while (sim.state.outcome === null && sim.state.time < 60) {
      const input = wheelman(sim);
      log.push(...stepArenaSlice(sim, wheel ? input : { ...input, fire: false }));
    }
    return { log, x: Math.max(...sim.state.enemies.filter((t) => t.unit === "truck").map((t) => t.x), -40), sim };
  };
  const flooded = run(true);
  const drowned = flooded.log.filter((e) => e.type === "tank-hit" && e.cause === "drown" && e.faction === "enemy");
  assert.ok(drowned.length >= 2, `${drowned.length} trucks drowned`);
  assert.ok(earned(flooded.log).includes("open-dam"));
  assert.ok(!earned(run(false).log).includes("open-dam"));
});

test("a tank on the dry lake bed goes down when the water comes home", () => {
  const sim = createArenaSlice(OLD_DAM_ENCOUNTER, { seed: 2, phase: 1 });
  sim.state.player.invincible = Infinity;
  const log = [];
  let lured = false;
  while (sim.state.time < 90 && !log.some((e) => e.type === "tank-hit" && e.cause === "drown" && e.y < -13)) {
    const wheel = sim.state.world.props.find((q) => q.kind === "sluice");
    if (!lured && wheel.state === "filling" && sim.state.enemies.length > 0) {
      const [t] = sim.state.enemies;
      Object.assign(t, { x: 6, y: -22, vx: 0, vy: 0 });
      lured = true;
    }
    log.push(...stepArenaSlice(sim, wheelman(sim)));
  }
  assert.ok(earned(log).includes("lake-returns"));
});

test("the two medals about 摆渡人 follow his rescue and his return", () => {
  const freed = (at) => ({ type: "captive-freed", at, ally: 7 });
  const done = { outcome: "level-complete" };
  assert.deepEqual(earned([freed(21)], done), ["ferryman", "before-count"]);
  assert.deepEqual(earned([freed(41), { type: "ally-destroyed", ally: 7 }], done), []);
});

test("the stage bot clears most seeds, an idle player loses", () => {
  const seeds = [1, 2, 3, 4, 5, 6];
  assert.ok(seeds.slice(0, 2).every((seed) => runArenaStage({ stage: OLD_DAM_ENCOUNTER, bot: "idle", seed }).outcome === "game-over"));
  const cleared = seeds.filter((seed) => runArenaStage({ stage: OLD_DAM_ENCOUNTER, bot: "stage", seed }).outcome === "level-complete");
  assert.ok(cleared.length >= 3, `stage bot cleared ${cleared.length} of ${seeds.length}`);
});

test("a save in the middle of the flood goes on to the same end", () => {
  const sim = createArenaSlice(OLD_DAM_ENCOUNTER, { seed: 3, phase: 1 });
  sim.state.player.invincible = Infinity;
  while (sim.state.world.props.find((q) => q.kind === "sluice").state !== "drained" && sim.state.time < 90) stepArenaSlice(sim, wheelman(sim));
  const twin = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [OLD_DAM_ENCOUNTER] });
  for (let k = 0; k < 60 * 30; k += 1) {
    stepArenaSlice(sim, wheelman(sim));
    stepArenaSlice(twin, wheelman(twin));
  }
  assert.equal(arenaHash(twin), arenaHash(sim));
});
