import test from "node:test";
import assert from "node:assert/strict";

import { stepArenaSlice } from "./arena-slice.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { createGauntlet, gauntletDay, gauntletDayKey, gauntletStageSeed, parseGauntlet, serializeGauntlet } from "./gauntlet.mjs";
import { MUTATOR_ORDER } from "./mutators.mjs";
import { createStageBot } from "./sim-harness.mjs";
import { STAKES } from "./stakes.mjs";
import { SIM } from "./tuning.mjs";
import { CARDS } from "./upgrades.mjs";

const DAY = "2026-01-05";
const NEXT_DAY = "2026-01-06";

const PHASE_BOTS = Object.freeze({ defend: "defender", escort: "escort", breach: "breach", hold: "hold", hunt: "hunter" });

function stageBot() {
  const cache = new Map();
  let lastX = null;
  let lastY = null;
  let still = 0;
  return (sim) => {
    const mode = PHASE_BOTS[sim.state.objective?.kind] ?? "defender";
    if (!cache.has(mode)) cache.set(mode, createStageBot(mode));
    const action = cache.get(mode)(sim);
    const p = sim.state.player;
    if (sim.state.upgrades.drop?.phase === "offer") {
      lastX = null;
      still = 0;
      return action;
    }
    if (lastX === null || Math.hypot(p.x - lastX, p.y - lastY) > 0.5) {
      lastX = p.x;
      lastY = p.y;
      still = sim.state.time;
    }
    if (sim.state.time - still < 6) return action;
    let goal = null;
    let best = Infinity;
    for (const e of sim.state.enemies) {
      if (!(e.sp > 0)) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < best) {
        best = d;
        goal = e;
      }
    }
    const at = goal ?? sim.state.objective?.markers?.[0] ?? null;
    if (at === null) return action;
    const dx = (goal ? at.x : at[0]) - p.x;
    const dy = (goal ? at.y : at[1]) - p.y;
    const d = Math.hypot(dx, dy) || 1;
    return { move: { x: Math.round((dx / d) * 127), y: Math.round((dy / d) * 127) }, aim: { x: Math.round((dx / d) * 127), y: Math.round((dy / d) * 127) }, assist: true, fire: true };
  };
}

function play(run, { seconds = 420 } = {}) {
  const sim = run.begin();
  assert.ok(sim !== null, `stage ${run.index + 1} begins`);
  sim.state.player.invincible = Infinity;
  sim.state.player.invincibleSource = null;
  if (sim.state.beacon) sim.state.beacon.invincible = Infinity;
  const bot = stageBot();
  const picks = [];
  const limit = Math.round(seconds / SIM.dt);
  for (let k = 0; k < limit && sim.state.outcome === null; k += 1) {
    if (sim.state.convoy) sim.state.convoy.invincible = Infinity;
    for (const e of stepArenaSlice(sim, bot(sim))) if (e.type === "upgrade-picked") picks.push(e.card);
  }
  return { sim, picks };
}

test("the day key fixes the seed and the day's two mutators", () => {
  const day = gauntletDay(DAY);
  assert.deepEqual(gauntletDay(DAY), day);
  assert.equal(day.key, DAY);
  assert.equal(day.mutators.length, 2);
  assert.notEqual(day.mutators[0], day.mutators[1]);
  for (const id of day.mutators) assert.ok(MUTATOR_ORDER.includes(id), `${id} is a mutator`);
  const other = gauntletDay(NEXT_DAY);
  assert.notEqual(other.seed, day.seed);
  assert.notDeepEqual(other.mutators, day.mutators);
  assert.equal(gauntletDayKey(new Date(2026, 0, 5)), DAY);
  assert.equal(gauntletStageSeed(day, 0), gauntletStageSeed(day, 0));
  assert.notEqual(gauntletStageSeed(day, 0), gauntletStageSeed(day, 1));
});

test("two runs on one day open with the same mutators and the same deck", () => {
  const day = gauntletDay(DAY);
  const a = createGauntlet({ day });
  const b = createGauntlet({ day: gauntletDay(DAY) });
  const simA = a.begin();
  const simB = b.begin();
  assert.deepEqual(simA.state.mutators.ids, MUTATOR_ORDER.filter((id) => day.mutators.includes(id)));
  assert.deepEqual(simB.state.mutators.ids, simA.state.mutators.ids);
  assert.deepEqual(simB.state.upgrades.deck, simA.state.upgrades.deck);
  const c = createGauntlet({ day: gauntletDay(NEXT_DAY) });
  const simC = c.begin();
  assert.notDeepEqual(simC.state.upgrades.deck, simA.state.upgrades.deck);
});

test("a seeded ten-stage run carries score, lives and upgrades to the end", () => {
  const day = gauntletDay(DAY);
  const run = createGauntlet({ day });
  assert.equal(run.lives, STAKES.startLives);
  const picks = [];
  for (let stage = 0; stage < ARENA_REGISTRY.length; stage += 1) {
    assert.equal(run.index, stage);
    const before = run.score;
    const { sim, picks: stagePicks } = play(run);
    picks.push(...stagePicks);
    assert.equal(sim.state.outcome, "level-complete", `stage ${stage + 1} clears`);
    assert.ok(sim.state.score > before, `stage ${stage + 1} scores`);
    assert.equal(run.settle(sim), true);
  }
  assert.ok(picks.length > 0, "bots pick field upgrades");
  assert.equal(run.outcome, "cleared");
  assert.equal(run.cleared, ARENA_REGISTRY.length);
  const result = run.result();
  assert.equal(result.day, DAY);
  assert.equal(result.cleared, ARENA_REGISTRY.length);
  assert.deepEqual(result.mutators, day.mutators);
  assert.ok(result.score > 0 && result.time > 0);
});

test("the same day replays the same draws through the run", () => {
  const day = gauntletDay(DAY);
  const a = createGauntlet({ day });
  const b = createGauntlet({ day });
  for (let k = 0; k < 2; k += 1) {
    const first = play(a);
    const second = play(b);
    assert.equal(first.sim.state.outcome, "level-complete");
    assert.equal(second.sim.state.outcome, "level-complete");
    assert.equal(second.sim.state.score, first.sim.state.score, `stage ${k + 1} score`);
    a.settle(first.sim);
    b.settle(second.sim);
  }
  assert.deepEqual(b.carry.picked, a.carry.picked);
  assert.deepEqual(b.carry.deck, a.carry.deck);
});

test("a run serializes mid-run and resumes with its day, lives and picked upgrades", () => {
  const day = gauntletDay(DAY);
  const run = createGauntlet({ day });
  const { sim, picks } = play(run);
  assert.equal(sim.state.outcome, "level-complete");
  run.settle(sim);
  const state = parseGauntlet(JSON.parse(JSON.stringify(serializeGauntlet(run))));
  assert.ok(state !== null);
  const resumed = createGauntlet({ day: gauntletDay(NEXT_DAY), state });
  assert.equal(resumed.day.key, DAY);
  assert.equal(resumed.index, 1);
  assert.equal(resumed.lives, run.lives);
  const next = resumed.begin();
  assert.equal(next.state.upgrades.picked.length, picks.length);
  assert.deepEqual(next.state.upgrades.picked, sim.state.upgrades.picked);
  assert.equal(next.state.score, run.score);
  assert.equal(next.state.pickups.lives, run.lives);
  assert.equal(parseGauntlet(null), null);
  assert.equal(parseGauntlet({ v: 99 }), null);
  assert.equal(parseGauntlet({ ...JSON.parse(JSON.stringify(serializeGauntlet(run))), index: -1 }), null);
});

test("a lost stage ends the run as game-over with its stages cleared kept", () => {
  const run = createGauntlet({ day: gauntletDay(DAY) });
  const sim = run.begin();
  sim.state.outcome = "game-over";
  sim.state.cause = "annihilated";
  sim.state.score = 777;
  assert.equal(run.settle(sim), true);
  assert.equal(run.outcome, "game-over");
  assert.equal(run.cleared, 0);
  assert.equal(run.result().score, 777);
  assert.equal(run.begin(), null);
  assert.equal(run.settle(sim), false);
});

test("the gauntlet run uses all ten arenas in registry order", () => {
  const run = createGauntlet({ day: gauntletDay(DAY) });
  const seen = [];
  for (let i = 0; i < ARENA_REGISTRY.length; i += 1) {
    seen.push(run.entry().number);
    const sim = run.begin();
    sim.state.outcome = "level-complete";
    run.settle(sim);
  }
  assert.deepEqual(seen, ARENA_REGISTRY.map((e) => e.number));
  assert.equal(run.outcome, "cleared");
  assert.equal(run.begin(), null);
});
