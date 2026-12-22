import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { ARENA_ALLOW, STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { STAGE_01, STAGE_01_ENCOUNTER } from "./arenas/stage-01.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { staticPenetration } from "./kinematics.mjs";
import { ARENA_BUDGET, ARMOUR, COLLISION, DIRECTOR, PROPS, UNITS, UPGRADES } from "./tuning.mjs";

const compiled = compileArena(STAGE_01);

test("Market Plaza passes every arena rule with an empty allow-list", () => {
  assert.equal(ARENA_ALLOW.length, 0);
  const result = evaluateArena(STAGE_01, { only: STAGE_RULE_NAMES });
  assert.deepEqual(result.failures, []);
  assert.equal(result.measures.breach, 1);
  assert.ok(result.measures.startExits >= 2);
});

test("Market Plaza is stage 1 of the courtyard: a fountain, five streets, a bell tower and one supply point", () => {
  assert.equal(STAGE_01.level, 1);
  assert.equal(STAGE_01.biome, "courtyard");
  assert.equal(compiled.markers.gates.length, 5);
  assert.equal(compiled.markers.supply.length, 1);
  assert.ok(compiled.markers.beacon);
  assert.equal(compiled.water.length, 1);
  assert.equal(compiled.water[0].depth, "deep");
  const towers = compiled.props.filter((p) => p.kind === "topple" && p.form === "tower");
  assert.equal(towers.length, 1);
  assert.ok(towers[0].falls.length >= 2);
});

test("Market Plaza stays inside the arena budget", () => {
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
  assert.ok(compiled.budget.lamps > 0);
});

test("the encounter defends the beacon, then hunts one Heavy, with three supplies on the way", () => {
  const { roster, marked, problems } = validateStage(STAGE_01_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.equal(marked, 1);
  assert.equal(STAGE_01_ENCOUNTER.arena, STAGE_01);
  assert.equal(STAGE_01_ENCOUNTER.level, STAGE_01.level);
  assert.deepEqual(STAGE_01_ENCOUNTER.phases.map((p) => p.objective.kind), ["defend", "hunt"]);
  const target = STAGE_01_ENCOUNTER.phases[1].beats.flatMap((b) => b.units).find((u) => u.mark);
  assert.equal(UNITS[target.unit].armor, "heavy");
  assert.equal(ARMOUR.classes[UNITS[target.unit].armor].front, 0);
  const sim = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 1 });
  assert.equal(sim.state.upgrades.dropsLeft, UPGRADES.supplies);
});

test("a defender run lands its supplies, picks a card from each and reaches the hunt", () => {
  const sim = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 1 });
  sim.state.player.invincible = Infinity;
  sim.state.player.invincibleSource = null;
  const bot = createStageBot("defender");
  const seen = [];
  for (let k = 0; k < 20000 && sim.state.outcome === null; k += 1) {
    for (const e of stepArenaSlice(sim, bot(sim))) seen.push(e.type);
  }
  const count = (type) => seen.filter((t) => t === type).length;
  assert.equal(count("supply-landed"), UPGRADES.supplies);
  assert.equal(count("upgrade-offered"), UPGRADES.supplies);
  assert.equal(count("upgrade-picked"), UPGRADES.supplies);
  assert.ok(seen.includes("phase-changed"));
  assert.equal(sim.state.phase, 1);
});

test("on a few seeds the idle bot loses and the defender bot clears", () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
  for (const seed of seeds) assert.equal(runArenaStage({ stage: STAGE_01_ENCOUNTER, bot: "idle", seed }).outcome, "game-over");
  const cleared = seeds.filter((seed) => runArenaStage({ stage: STAGE_01_ENCOUNTER, bot: "defender", seed }).outcome === "level-complete");
  assert.ok(cleared.length >= seeds.length / 2, `defender cleared ${cleared.length} of ${seeds.length}`);
});

function fallOnShielded(stage, kind, along, side) {
  const sim = createArenaSlice(stage, { seed: 1 });
  sim.state.director.queue = [];
  sim.state.director.fired = sim.state.director.fired.map(() => true);
  const i = sim.ctx.compiled.props.findIndex((q) => q.kind === "topple" && q.becomes === kind);
  const q = sim.ctx.compiled.props[i];
  const [fx, fy] = q.falls[0];
  const length = PROPS.topple.length[q.form];
  const p = sim.state.player;
  const start = [q.at[0] + fx * length * along - fy * side, q.at[1] + fy * length * along + fx * side];
  Object.assign(p, { x: start[0], y: start[1], vx: 0, vy: 0, invincible: Infinity });
  Object.assign(sim.state.world.props[i], { dir: 0, state: "creaking", t: PROPS.topple.creak });
  const log = [];
  for (let k = 0; k < 3; k += 1) log.push(...stepArenaSlice(sim, { move: { x: 0, y: 0 } }));
  return { sim, log, start, p };
}

test("the bell tower sets a tank it cannot crush beside its fallen length in the same step", () => {
  const { sim, log, start, p } = fallOnShielded(STAGE_01_ENCOUNTER, "low-cover", 0.5, 0);
  const fell = log.find((e) => e.type === "prop-settled" && e.state === "fallen");
  assert.ok(fell, "the tower falls");
  assert.ok(sim.state.alive && p.sp > 0);
  assert.equal(staticPenetration(sim.ctx.world, p), 0);
  assert.ok(Math.hypot(p.x - start[0], p.y - start[1]) <= COLLISION.clearReach);
});
