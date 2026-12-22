import assert from "node:assert/strict";
import test from "node:test";

import { STAGE_01_ENCOUNTER } from "./arenas/stage-01.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { createGauntlet, gauntletDay } from "./gauntlet.mjs";
import { applyRank, normalizeRank, perkText, servicePerks, serviceRank, serviceXp } from "./service.mjs";
import { DRIVE, LOADOUT, SERVICE, SIM } from "./tuning.mjs";
import { cardLevel } from "./upgrades.mjs";

const TOP = SERVICE.xp.length;
const EAST = { move: { x: DRIVE.axisMax, y: 0 } };

function run(sim, seconds, input = EAST) {
  const events = [];
  for (let i = 0; i < seconds / SIM.dt; i += 1) events.push(...stepArenaSlice(sim, input));
  return events;
}

test("ranks climb with experience, ten of them, and the last one has no next step", () => {
  assert.equal(TOP, 10);
  assert.equal(SERVICE.perks.length, TOP - 1);
  for (let i = 1; i < TOP; i += 1) assert.ok(SERVICE.xp[i] > SERVICE.xp[i - 1]);
  assert.deepEqual(serviceRank(undefined), { rank: 1, xp: 0, from: 0, to: SERVICE.xp[1], share: 0 });
  assert.equal(serviceRank(SERVICE.xp[1] - 1).rank, 1);
  assert.equal(serviceRank(SERVICE.xp[1]).rank, 2);
  assert.equal(serviceRank((SERVICE.xp[1] + SERVICE.xp[2]) / 2).share, 0.5);
  const top = serviceRank(SERVICE.xp[TOP - 1] * 3);
  assert.deepEqual([top.rank, top.to, top.share], [TOP, null, 1]);
  for (const bad of [null, NaN, -5, "9"]) assert.equal(serviceRank(bad).rank, 1);
  assert.deepEqual([0, 1, 4, 99, 2.5, "3", null].map(normalizeRank), [1, 1, 4, TOP, 1, 1, 1]);
});

test("a stage pays experience from its score and a lost one pays half", () => {
  assert.equal(serviceXp({ score: 12000, won: true }), 12000 / SERVICE.score);
  assert.equal(serviceXp({ score: 12000, won: false }), (12000 / SERVICE.score) * SERVICE.lost);
  assert.equal(serviceXp({ score: 0, won: true }), 0);
  assert.equal(serviceXp({ score: NaN, won: true }), 0);
});

test("each rank only adds, and the last one stays inside the cap", () => {
  let previous = servicePerks(1);
  assert.deepEqual(previous, { sp: 0, reload: 1, speed: 1 });
  assert.equal(perkText(1), "");
  for (let rank = 2; rank <= TOP; rank += 1) {
    const next = servicePerks(rank);
    assert.ok(next.sp >= previous.sp && next.reload <= previous.reload && next.speed >= previous.speed);
    assert.notDeepEqual(next, previous, `rank ${rank} gives something`);
    previous = next;
  }
  assert.ok(previous.sp <= 2 && previous.reload >= 0.9 && previous.speed <= 1.07, JSON.stringify(previous));
  assert.deepEqual(servicePerks(999), previous);
  assert.equal(perkText(TOP), "耐久 +2 · 装填 −8% · 移动 +6%");
});

test("rank 1 is the same simulation as before, step for step, on every stage", () => {
  for (const { stage } of ARENA_REGISTRY) {
    const plain = createArenaSlice(stage, { seed: 11 });
    const ranked = createArenaSlice(stage, { seed: 11, rank: 1 });
    assert.equal("rank" in ranked.state, false);
    assert.equal("perks" in ranked.state.player, false);
    run(plain, 4);
    run(ranked, 4);
    assert.equal(arenaHash(ranked), arenaHash(plain));
  }
});

test("a top-rank tank is a little tougher, faster and quicker to reload, and keeps that after a respawn", () => {
  const plain = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 3 });
  const ranked = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 3, rank: TOP });
  const perks = servicePerks(TOP);
  assert.equal(ranked.state.player.spMax, plain.state.player.spMax + perks.sp);
  assert.equal(ranked.state.player.sp, ranked.state.player.spMax);
  const from = ranked.state.player.x;
  run(plain, 1.5);
  run(ranked, 1.5);
  assert.ok(ranked.state.player.x - from > plain.state.player.x - from);
  assert.ok(Math.abs(ranked.state.player.mods.speed - perks.speed) < 1e-9);
  assert.ok(Math.abs(ranked.state.player.mods.reload - perks.reload) < 1e-9);
  const shots = (sim) => run(sim, 12, { fire: true, aim: { x: 1, y: 0 } }).filter((e) => e.type === "shot-fired" && e.owner === sim.state.player.id).length;
  assert.ok(shots(ranked) >= shots(plain));
  const idle = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 3, rank: TOP });
  let back = null;
  for (let i = 0; i < 240 / SIM.dt && back === null && idle.state.outcome === null; i += 1) back = stepArenaSlice(idle, null).find((e) => e.type === "player-respawned") ?? null;
  assert.equal(back?.sp, plain.state.player.spMax + perks.sp);
  assert.ok(Math.abs(idle.state.player.mods.speed - perks.speed) < 1e-9);
  assert.deepEqual(applyRank({ sp: 6, spMax: 6 }, 1), { sp: 6, spMax: 6, perks: { reload: 1, speed: 1 } });
});

test("a carried build stacks on the rank", () => {
  const build = ["tuned-engine", "fast-traverse"];
  const plain = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 3, build });
  const ranked = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 3, build, rank: TOP });
  const perks = servicePerks(TOP);
  assert.equal(cardLevel(ranked.state.upgrades.picked, "tuned-engine"), 1);
  assert.ok(Math.abs(ranked.state.player.mods.speed / plain.state.player.mods.speed - perks.speed) < 1e-9);
  assert.ok(Math.abs(ranked.state.player.mods.reloadCard / plain.state.player.mods.reloadCard - perks.reload) < 1e-9);
});

test("a ranked run saves mid-flight, hydrates to the same hash, and a stage restart keeps the rank", () => {
  const sim = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 9, rank: 6, loadout: { ...LOADOUT.start, hull: "scout" } });
  run(sim, 3);
  const saved = JSON.parse(JSON.stringify(captureArenaSnapshot(sim)));
  assert.equal(saved.rank, 6);
  const back = hydrateArenaSnapshot(saved);
  run(sim, 2);
  run(back, 2);
  assert.equal(arenaHash(back), arenaHash(sim));
  const restarted = hydrateArenaSnapshot({ ...saved, revision: "older" });
  assert.equal(restarted.stageStart, true);
  assert.equal(restarted.state.rank, 6);
  assert.equal(restarted.state.player.spMax, sim.state.player.spMax);
});

test("the gauntlet takes the rank into every stage", () => {
  const gauntlet = createGauntlet({ day: gauntletDay(new Date("2026-08-07T00:00:00Z")) });
  assert.equal(gauntlet.begin({ rank: 4 }).state.rank, 4);
  assert.equal("rank" in gauntlet.begin().state, false);
});
