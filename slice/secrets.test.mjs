import assert from "node:assert/strict";
import test from "node:test";

import { arenaStageCard } from "./arena-map.mjs";
import { ARENA_REGISTRY, LEGACY_STAGE_IDS, registeredStage } from "./arenas/registry.mjs";
import { fireShell } from "./ballistics.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { SECRET_NAME, evaluateMedals } from "./medals.mjs";
import { runArenaStage } from "./sim-harness.mjs";
import { SIM } from "./tuning.mjs";
import { tideOpen } from "./world-props.mjs";

const IDLE = Object.freeze({ move: { x: 0, y: 0 } });
const stageOf = (number) => registeredStage(LEGACY_STAGE_IDS[number]).stage;
const secretOf = (number) => stageOf(number).medals.at(-1);
const found = (number, log, state = {}) => evaluateMedals(log, state, [secretOf(number)])[0].earned;

function play(number, seconds, act, { seed = 1 } = {}) {
  const sim = createArenaSlice(stageOf(number), { seed });
  const log = [];
  for (let k = 0; k < Math.round(seconds / SIM.dt) && sim.state.outcome === null && !found(number, log, sim.state); k += 1) {
    sim.state.player.invincible = 9;
    sim.state.drones = [];
    act(sim, log);
    log.push(...stepArenaSlice(sim, IDLE));
  }
  return { sim, log };
}

test("each stage hides one objective of its own behind a hint", () => {
  for (const { number, stage } of ARENA_REGISTRY) {
    assert.equal(stage.medals.length, 4, `stage ${number}`);
    assert.deepEqual(stage.medals.map((m) => m.secret === true), [false, false, false, true], `stage ${number}`);
    const secret = stage.medals.at(-1);
    assert.ok(secret.hint.length > 4 && secret.hint !== secret.desc && !secret.hint.includes(secret.name), `stage ${number}`);
  }
  const all = ARENA_REGISTRY.map(({ stage }) => stage.medals.at(-1));
  assert.equal(new Set(all.map((m) => m.id)).size, all.length);
  assert.equal(new Set(all.map((m) => m.hint)).size, all.length);
});

test("a secret shows its hint until it is found, now or in an earlier run", () => {
  const secret = secretOf(1);
  const [hidden] = evaluateMedals([], {}, [secret]);
  assert.deepEqual([hidden.name, hidden.desc, hidden.earned, hidden.secret], [SECRET_NAME, secret.hint, false, true]);
  const [now] = evaluateMedals([{ type: "ace-destroyed", trait: "mending" }], {}, [secret]);
  assert.deepEqual([now.name, now.desc, now.earned], [secret.name, secret.desc, true]);
  const [before] = evaluateMedals([], {}, [secret], [secret.id]);
  assert.deepEqual([before.name, before.desc, before.earned], [secret.name, secret.desc, false]);
  assert.equal(arenaStageCard(stageOf(1).id, null).medals.at(-1).name, SECRET_NAME);
  assert.equal(arenaStageCard(stageOf(1).id, { stars: 1, medals: [secret.id] }).medals.at(-1).name, secret.name);
});

test("the stage bot finds the secrets that ask for a target or a clean run", () => {
  for (const number of [1, 2, 6]) {
    let got = false;
    for (let seed = 1; seed <= 24 && !got; seed += 1) got = runArenaStage({ stage: stageOf(number), bot: "stage", seed, seconds: 300, medals: true }).medals.includes(secretOf(number).id);
    assert.ok(got, `stage ${number}`);
  }
});

test("stage 3: a tank lured under the enemy's own shelling is a borrowed gun", () => {
  const seed = [1, 2, 3, 4, 5, 6, 7, 8].find((s) => createArenaSlice(stageOf(3), { seed: s }).state.field.plan[0].kind === "shelling");
  const { sim, log } = play(3, 90, ({ state }) => {
    const mark = state.field.live?.mark;
    if (mark) for (const t of state.enemies) Object.assign(t, { x: mark.x, y: mark.y, sp: Math.min(t.sp, 1) });
  }, { seed });
  assert.ok(found(3, log, sim.state));
});

test("stage 5: a barrel or an ammo dump set off by the player finishes a tank", () => {
  const { sim, log } = play(5, 60, ({ state, ctx }) => {
    const barrel = ctx.compiled.props.find((q) => q.kind === "barrel" && state.world.props[q.id].state === "idle");
    const foe = state.enemies[0];
    if (!barrel || !foe) return;
    Object.assign(foe, { x: barrel.at[0] + 1.6, y: barrel.at[1], vx: 0, vy: 0, sp: 1 });
    if (!state.shells.shells.some((s) => s.owner === state.player.id)) fireShell(state.shells, state.player, [], { x: barrel.at[0] - 1.4, y: barrel.at[1], dx: 1, dy: 0, breach: true });
  });
  assert.ok(found(5, log, sim.state));
});

test("stage 8: only a win inside the time limit counts", () => {
  const limit = secretOf(8).check.state["result.timeSeconds"].lte;
  assert.ok(limit < stageOf(8).par);
  const state = (outcome, timeSeconds) => ({ outcome, result: { timeSeconds } });
  assert.equal(found(8, [], state("level-complete", limit)), true);
  assert.equal(found(8, [], state("level-complete", limit + 1)), false);
  assert.equal(found(8, [], { outcome: "game-over", result: null }), false);
});

test("stage 9: a tank caught on the flats by the tide drowns", () => {
  const { sim, log } = play(9, 120, ({ state, ctx }) => {
    const tide = ctx.compiled.props.find((q) => q.kind === "tide");
    const ring = ctx.compiled.water[ctx.props.tides[tide.id].drains[0]].shape.polygon;
    const at = ring.reduce((sum, p) => [sum[0] + p[0] / ring.length, sum[1] + p[1] / ring.length], [0, 0]);
    state.convoy.sp = state.convoy.spMax;
    if (tideOpen(state.world.props[tide.id])) for (const t of state.enemies) Object.assign(t, { x: at[0], y: at[1], vx: 0, vy: 0 });
  });
  assert.ok(found(9, log, sim.state));
});
