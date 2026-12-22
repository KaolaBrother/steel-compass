import test from "node:test";
import assert from "node:assert/strict";

import { evaluateArena } from "./arena/rules.mjs";
import { raisedArmour } from "./ballistics.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import {
  MUTATOR_ORDER,
  applyMutators,
  isMutatorUnlocked,
  mirrorArenaSpec,
  mutatorMultiplier,
  mutatorUnlocks,
  normalizeMutators,
} from "./mutators.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA, MUTATORS, SIM, UNLOCKS } from "./tuning.mjs";
import { STAGE_01_ENCOUNTER } from "./arenas/stage-01.mjs";
import { STAGE_02_ENCOUNTER } from "./arenas/stage-02.mjs";
import { STAGE_03_ENCOUNTER } from "./arenas/stage-03.mjs";
import { STAGE_04_ENCOUNTER } from "./arenas/stage-04.mjs";
import { STAGE_05_ENCOUNTER } from "./arenas/stage-05.mjs";
import { STAGE_06_ENCOUNTER } from "./arenas/stage-06.mjs";
import { STAGE_07_ENCOUNTER } from "./arenas/stage-07.mjs";
import { STAGE_08_ENCOUNTER } from "./arenas/stage-08.mjs";
import { STAGE_09_ENCOUNTER } from "./arenas/stage-09.mjs";
import { STAGE_10_ENCOUNTER } from "./arenas/stage-10.mjs";

const STAGE_01 = STAGE_01_ENCOUNTER;
const STAGE_02 = STAGE_02_ENCOUNTER;
const STAGES = [
  STAGE_01_ENCOUNTER,
  STAGE_02_ENCOUNTER,
  STAGE_03_ENCOUNTER,
  STAGE_04_ENCOUNTER,
  STAGE_05_ENCOUNTER,
  STAGE_06_ENCOUNTER,
  STAGE_07_ENCOUNTER,
  STAGE_08_ENCOUNTER,
  STAGE_09_ENCOUNTER,
  STAGE_10_ENCOUNTER,
];

function playEvents(stage, mode, seconds, seed = 1) {
  const sim = createArenaSlice(stage, { seed });
  const bot = createStageBot(mode);
  const limit = Math.round(seconds / SIM.dt);
  const seen = [];
  for (let k = 0; k < limit && sim.state.outcome === null; k += 1) seen.push(...stepArenaSlice(sim, bot(sim)));
  return { state: sim.state, seen };
}

test("normalizeMutators keeps only unlocked ids in canonical order", () => {
  assert.deepEqual(normalizeMutators("rush,mirror", { medals: 5 }), ["mirror", "rush"]);
  assert.deepEqual(normalizeMutators(["ironRain", "mirror"], { medals: 5 }), ["mirror"]);
  assert.deepEqual(normalizeMutators("ironRain,blackout,rush,elite,mirror", { medals: Infinity }), MUTATOR_ORDER);
  assert.deepEqual(normalizeMutators("bogus,mirror", { medals: Infinity }), ["mirror"]);
  assert.deepEqual(normalizeMutators(null, { medals: Infinity }), []);
});

test("mutator unlocks follow the medal prices", () => {
  assert.deepEqual(MUTATOR_ORDER.map((id) => UNLOCKS.mutator[id].medals), [2, 14, 9, 18, 5]);
  assert.equal(isMutatorUnlocked("mirror", 1), false);
  assert.equal(isMutatorUnlocked("mirror", 2), true);
  assert.equal(isMutatorUnlocked("blackout", 17), false);
  assert.equal(isMutatorUnlocked("blackout", 18), true);
  const open = mutatorUnlocks(9);
  assert.equal(open.mirror.unlocked, true);
  assert.equal(open.rush.unlocked, true);
  assert.equal(open.ironRain.unlocked, true);
  assert.equal(open.elite.unlocked, false);
  assert.equal(open.blackout.unlocked, false);
});

test("mutatorMultiplier multiplies each picked mutator", () => {
  assert.equal(mutatorMultiplier([]), 1);
  assert.equal(mutatorMultiplier(["mirror"]), 1.1);
  assert.equal(mutatorMultiplier(MUTATOR_ORDER), 1.1 * 1.3 * 1.25 * 1.15 * 1.15);
  const stage = applyMutators(STAGE_01, ["elite", "rush"]);
  assert.equal(stage.mutators.multiplier, MUTATORS.elite.multiplier * MUTATORS.rush.multiplier);
});

test("rush compresses timed beats", () => {
  const stage = applyMutators(STAGE_01, ["rush"]);
  assert.equal(stage.mutators.rush, true);
  let checked = 0;
  for (let p = 0; p < stage.phases.length; p += 1) {
    for (let b = 0; b < stage.phases[p].beats.length; b += 1) {
      const at = STAGE_01.phases[p].beats[b].trigger?.at;
      if (!Number.isFinite(at)) continue;
      checked += 1;
      assert.equal(stage.phases[p].beats[b].trigger.at, at * MUTATORS.rush.pace);
    }
  }
  assert.ok(checked > 0);
});

test("mirrored arena specs pass the arena rules on all ten arenas", () => {
  for (const stage of STAGES) {
    const failures = evaluateArena(mirrorArenaSpec(stage.arena)).failures;
    assert.deepEqual(failures, [], `${stage.arena.name}: ${JSON.stringify(failures)}`);
  }
});

test("mirror flips markers horizontally and objectives with the arena", () => {
  const stage = applyMutators(STAGE_01, ["mirror"]);
  assert.equal(stage.mutators.mirror, true);
  const cell = ARENA.navCell;
  const xs = STAGE_01.arena.outline.polygon.map((p) => p[0]);
  const origin = Math.floor(Math.min(...xs) / cell) * cell;
  const c = 2 * origin + Math.ceil((Math.max(...xs) - origin) / cell) * cell;
  const eps = cell * 1e-6;
  const orig = STAGE_01.arena.markers.start;
  const next = stage.arena.markers.start;
  assert.equal(next[1], orig[1]);
  assert.ok(Math.abs(next[0] - (c - orig[0] - eps)) < 1e-9);
  const outline = stage.arena.outline.polygon;
  for (let i = 0; i < outline.length; i += 1) {
    assert.ok(Math.abs(outline[i][0] - (c - STAGE_01.arena.outline.polygon[i][0])) < 1e-9);
    assert.equal(outline[i][1], STAGE_01.arena.outline.polygon[i][1]);
  }
});

test("mirrored trees, cranes and towers fall in mirrored directions on all ten arenas", () => {
  for (const stage of STAGES) {
    const falls = (arena) => arena.props.filter((p) => p.prop === "topple").map((p) => p.falls);
    assert.deepEqual(falls(mirrorArenaSpec(stage.arena)), falls(stage.arena).map((f) => f.map(([x, y]) => [-x, y])), stage.arena.name);
  }
});

test("a bot still clears a mirrored arena", () => {
  const stage = applyMutators(STAGE_01, ["mirror"]);
  const seeds = [1, 2, 3, 4, 5];
  const cleared = seeds.filter((seed) => runArenaStage({ stage, seed, bot: "defender", seconds: 240 }).outcome === "level-complete");
  assert.ok(cleared.length >= 2, `cleared ${cleared.length} of ${seeds.length}`);
});

test("elite raises enemy armour one rung", () => {
  const plain = createArenaSlice(STAGE_02, { seed: 4 });
  const hardened = createArenaSlice(applyMutators(STAGE_02, ["elite"]), { seed: 4 });
  const bot = createStageBot("idle");
  let compared = 0;
  for (let k = 0; k < Math.round(30 / SIM.dt) && compared < 2; k += 1) {
    stepArenaSlice(plain, bot(plain));
    stepArenaSlice(hardened, bot(hardened));
    for (let i = 0; i < Math.min(plain.state.enemies.length, hardened.state.enemies.length); i += 1) {
      const base = plain.state.enemies[i].armor;
      const raised = hardened.state.enemies[i].armor;
      if (base !== raised) {
        compared += 1;
        assert.equal(raised, raisedArmour(base, 1));
      }
    }
  }
  assert.ok(compared > 0);
});

test("iron rain marks and shells around the player", () => {
  const stage = applyMutators(STAGE_01, ["ironRain"]);
  const sim = createArenaSlice(stage, { seed: 2 });
  sim.state.player.invincible = Infinity;
  const seen = [];
  for (let k = 0; k < Math.round(60 / SIM.dt); k += 1) seen.push(...stepArenaSlice(sim, null));
  const marks = seen.filter((e) => e.type === "iron-rain-mark");
  const shells = seen.filter((e) => e.type === "iron-rain-shell");
  assert.ok(marks.length > 0);
  assert.ok(shells.length === marks.length || shells.length === marks.length - 1);
  for (const m of marks) assert.equal(m.radius, MUTATORS.ironRain.blast);
});

test("a shell of the iron rain that empties the player's SP costs a life, and the player comes back", () => {
  const sim = createArenaSlice(applyMutators(STAGE_01, ["ironRain"]), { seed: 3 });
  const { state } = sim;
  const lives = state.pickups.lives;
  let killed = false;
  for (let k = 0; k < 6000 && !killed; k += 1) {
    const mark = state.rain.mark;
    state.player.invincibleSource = null;
    state.player.invincible = mark ? 0 : 9;
    if (mark) Object.assign(state.player, { x: mark.x, y: mark.y, sp: 1 });
    killed = stepArenaSlice(sim, { move: { x: 0, y: 0 } }).some((e) => e.type === "player-destroyed");
  }
  assert.ok(killed);
  assert.equal(state.alive, false);
  assert.equal(state.pickups.lives, lives - 1);
  for (let k = 0; k < 600 && !state.alive; k += 1) stepArenaSlice(sim, { move: { x: 0, y: 0 } });
  assert.equal(state.alive, true);
  assert.equal(state.player.sp, state.player.spMax);
});

test("score multiplier lands on level-complete", () => {
  const stage = applyMutators(STAGE_01, ["mirror", "rush"]);
  const { seen } = playEvents(stage, "defender", 240, 1);
  const done = seen.find((e) => e.type === "level-complete");
  assert.ok(done);
  assert.equal(done.scoreMultiplier, MUTATORS.mirror.multiplier * MUTATORS.rush.multiplier);
});

test("blackout flags the stage without touching other mutator state", () => {
  const stage = applyMutators(STAGE_01, ["blackout"]);
  assert.equal(stage.mutators.blackout, true);
  assert.equal(stage.mutators.mirror, false);
  assert.equal(stage.mutators.ironRain ?? null, null);
});
