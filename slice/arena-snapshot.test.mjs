import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { OBJECTIVE_STAGES } from "./arenas/proving-objectives.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import {
  ARENA_SNAPSHOT_VERSION,
  arenaHash,
  captureArenaSnapshot,
  decodeGraph,
  encodeGraph,
  hydrateArenaSnapshot,
  readSnapshot,
} from "./arena-snapshot.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { createSeededRng } from "./bomber-pass.mjs";
import { SNAPSHOT_VERSION, SnapshotError, hydrateCampaignSnapshot } from "./campaign-snapshot.mjs";
import { runArenaStage } from "./sim-harness.mjs";

function wire(value) {
  return JSON.parse(JSON.stringify(value));
}

function recorded(bot, seed, extra = {}, stage = PROVING_STAGE) {
  const run = runArenaStage({ bot, seed, record: true, seconds: 240, stage, ...extra });
  const sim = createArenaSlice(stage, { seed });
  if (extra.invinciblePlayer) {
    sim.state.player.invincible = Infinity;
    sim.state.player.invincibleSource = null;
  }
  const events = [];
  for (const action of run.actions) events.push(stepArenaSlice(sim, action));
  assert.equal(arenaHash(sim), run.hash, "the recorded actions rebuild the run");
  return { run, seed, extra, events, stage };
}

function cutAndContinue({ run, seed, extra, events, stage }, cut) {
  const sim = createArenaSlice(stage, { seed });
  if (extra.invinciblePlayer) {
    sim.state.player.invincible = Infinity;
    sim.state.player.invincibleSource = null;
  }
  for (let k = 0; k < cut; k += 1) stepArenaSlice(sim, run.actions[k]);
  const before = arenaHash(sim);
  const hydrated = hydrateArenaSnapshot(wire(captureArenaSnapshot(sim)), { stages: [stage] });
  assert.equal(hydrated.stageStart, false);
  assert.equal(arenaHash(hydrated), before, `cut ${cut}: hydrated state hashes as saved`);
  for (let k = cut; k < run.actions.length; k += 1) {
    const out = stepArenaSlice(hydrated, run.actions[k]);
    assert.deepEqual(out, events[k], `cut ${cut}: events of step ${k} match the uninterrupted run`);
  }
  assert.equal(arenaHash(hydrated), run.hash, `cut ${cut}: the continued run ends on the uninterrupted hash`);
  assert.equal(hydrated.state.outcome, run.outcome === "timeout" ? null : run.outcome);
}

function cuts(rng, steps, n) {
  const out = new Set();
  while (out.size < n) out.add(1 + Math.floor(rng() * (steps - 2)));
  return [...out].sort((a, b) => a - b);
}

test("save → hydrate → continue equals the uninterrupted run at 20 random cut points", () => {
  const clear = recorded("hunter", 3);
  assert.equal(clear.run.outcome, "level-complete", "the recorded run crosses both phases and the pick");
  const rng = createSeededRng(152);
  const points = cuts(rng, clear.run.actions.length, 20);
  assert.equal(points.length, 20);
  for (const cut of points) cutAndContinue(clear, cut);
});

test("the cut points also hold through a breached beacon ring and a stale flow field", () => {
  const siege = recorded("idle", 9, { invinciblePlayer: true });
  assert.equal(siege.run.outcome, "game-over");
  assert.ok(siege.events.flat().some((e) => e.type === "chunk-cleared" || e.type === "chunk-collapsed"), "the ring is breached");
  for (const cut of cuts(createSeededRng(9152), siege.run.actions.length, 10)) cutAndContinue(siege, cut);
  const sim = createArenaSlice(PROVING_STAGE, { seed: 9 });
  sim.state.player.invincible = Infinity;
  sim.state.player.invincibleSource = null;
  let stale = -1;
  for (let k = 0; k < siege.run.actions.length - 1 && stale < 0; k += 1) {
    stepArenaSlice(sim, siege.run.actions[k]);
    if (captureArenaSnapshot(sim).nav.fields.some((f) => f.dist !== undefined)) stale = k + 1;
  }
  assert.ok(stale > 0, "some step leaves a flow field older than the nav");
  cutAndContinue(siege, stale);
});

test("a mid-objective snapshot hydrates to the same hash on each objective stage", () => {
  const bots = { escort: "escort", breach: "breach", hold: "hold" };
  for (const stage of OBJECTIVE_STAGES) {
    const rec = recorded(bots[stage.phases[0].objective.kind], 5, {}, stage);
    const sim = createArenaSlice(stage, { seed: 5 });
    const active = [];
    for (let k = 0; k < rec.run.actions.length; k += 1) {
      stepArenaSlice(sim, rec.run.actions[k]);
      if (sim.state.objective.status === "active") active.push(k + 1);
    }
    assert.ok(active.length > 0, `${stage.id}: the objective is active mid-run`);
    const points = [active[0], active[Math.floor(active.length / 2)], active[active.length - 1]];
    for (const cut of new Set(points)) cutAndContinue(rec, cut);
  }
});

test("a version-2 snapshot stores heading vectors, chunk ids and the arena revision, and no rebuildable cache", () => {
  const sim = createArenaSlice(PROVING_STAGE, { seed: 1 });
  for (let k = 0; k < 600; k += 1) stepArenaSlice(sim, { move: { x: 60, y: 90 }, fire: true });
  const snap = wire(captureArenaSnapshot(sim));
  assert.equal(snap.version, ARENA_SNAPSHOT_VERSION);
  assert.equal(snap.version, 2);
  assert.equal(snap.kind, "arena");
  assert.equal(snap.stage, PROVING_STAGE.id);
  assert.equal(snap.arena.revision, sim.ctx.compiled.revision);
  assert.match(snap.arena.revision, /^[0-9a-f]{16}$/);
  const state = hydrateArenaSnapshot(snap).state;
  assert.equal(typeof state.player.fx, "number");
  assert.equal(typeof state.player.ty, "number");
  assert.equal(state.player.direction, undefined, "no heading strings");
  assert.deepEqual(state.world.chunks.map((c) => c.id), sim.ctx.compiled.chunks.map((c) => c.id));
  const text = JSON.stringify(snap.state);
  for (const cache of ["clearance", "distance", "masks", "shapes", "heap", "solids", "fields"]) assert.ok(!text.includes(`"${cache}"`), `no ${cache} in the snapshot`);
  assert.ok(text.includes('{"$x":"planner"}'), "the planner is referenced, not stored");
  assert.ok(JSON.stringify(snap).length < 64 * 1024, `snapshot ${JSON.stringify(snap).length} bytes`);
  for (const f of snap.nav.fields) if (f.revision === snap.nav.revision) assert.equal(f.dist, undefined, "a current flow field is rebuilt, not stored");
});

test("the reader still reads version 1, and the version-1 path still refuses version 2", () => {
  const dir = new URL("./fixtures/v1/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  assert.equal(files.length, 10);
  for (const file of files) {
    const v1 = JSON.parse(readFileSync(new URL(file, dir), "utf8"));
    const read = readSnapshot(v1);
    assert.equal(read.version, SNAPSHOT_VERSION);
    assert.equal(read.version, 1);
    const direct = hydrateCampaignSnapshot(v1);
    assert.equal(read.campaign.level, direct.level, file);
    assert.equal(read.campaign.screen, direct.screen, file);
    assert.equal(read.campaign.stageStart, direct.stageStart, file);
    assert.equal(read.campaign.slice.score, direct.slice.score, file);
    assert.equal(read.campaign.slice.lives, direct.slice.lives, file);
  }
  const sim = createArenaSlice(PROVING_STAGE, { seed: 2 });
  stepArenaSlice(sim, null);
  const v2 = wire(captureArenaSnapshot(sim));
  assert.equal(readSnapshot(v2).version, 2);
  assert.equal(arenaHash(readSnapshot(v2).arena), arenaHash(sim));
  assert.throws(() => hydrateCampaignSnapshot(v2), (e) => e instanceof SnapshotError && e.code === "unsupported-version");
});

test("a version-2 save of a stage whose content changed restarts that stage with its score and lives", () => {
  const sim = createArenaSlice(PROVING_STAGE, { seed: 5, score: 700, lives: 4 });
  for (let k = 0; k < 300; k += 1) stepArenaSlice(sim, { fire: true });
  const snap = wire(captureArenaSnapshot(sim));
  const changed = { ...PROVING_STAGE, par: 99 };
  const back = hydrateArenaSnapshot(snap, { stages: [changed] });
  assert.equal(back.stageStart, true);
  assert.equal(back.state.step, 0);
  assert.equal(back.state.score, snap.score);
  assert.equal(back.state.pickups.lives, snap.lives);
  assert.equal(back.state.enemies.length, 0);
});

test("the carried build survives a resume and a stage restart, and a save from before it existed still resumes", () => {
  const build = ["ap-core", "mines", "mines"];
  const sim = createArenaSlice(PROVING_STAGE, { seed: 5, build });
  for (let k = 0; k < 300; k += 1) stepArenaSlice(sim, { fire: true });
  const snap = wire(captureArenaSnapshot(sim));
  assert.deepEqual(snap.build, build);
  const resumed = hydrateArenaSnapshot(snap, { stages: [PROVING_STAGE] });
  assert.equal(arenaHash(resumed), arenaHash(sim));
  assert.deepEqual(resumed.state.upgrades.picked, build);
  const restarted = hydrateArenaSnapshot(snap, { stages: [{ ...PROVING_STAGE, par: 99 }] });
  assert.equal(restarted.stageStart, true);
  assert.deepEqual(restarted.state.upgrades.picked, build);
  assert.deepEqual(restarted.state.player.mods, sim.state.player.mods);

  const bare = createArenaSlice(PROVING_STAGE, { seed: 5 });
  for (let k = 0; k < 300; k += 1) stepArenaSlice(bare, { fire: true });
  delete bare.state.upgrades.due;
  delete bare.state.upgrades.kills;
  const old = wire(captureArenaSnapshot(bare));
  assert.equal("build" in old, false);
  const back = hydrateArenaSnapshot(old, { stages: [PROVING_STAGE] });
  assert.equal(back.stageStart, false);
  for (let k = 0; k < 600; k += 1) stepArenaSlice(back, { fire: true });
  assert.deepEqual([back.state.upgrades.due, back.state.upgrades.kills], [0, []]);
});

test("malformed version-2 envelopes are rejected with a code", () => {
  const sim = createArenaSlice(PROVING_STAGE, { seed: 6 });
  stepArenaSlice(sim, null);
  const snap = wire(captureArenaSnapshot(sim));
  const cases = [
    ["wrong kind", { ...snap, kind: "campaign" }, "invalid-shape"],
    ["unknown stage", { ...snap, stage: "nowhere" }, "invalid-stage"],
    ["missing state", { ...snap, state: null }, "invalid-shape"],
    ["bad reference", { ...snap, state: { table: [], root: { $r: 4 } } }, "invalid-shape"],
    ["unknown external", { ...snap, state: { table: [], root: { $x: "renderer" } } }, "invalid-shape"],
    ["no random source", { ...snap, state: { table: [], root: { step: 0 } } }, "invalid-shape"],
    ["summary score disagrees with state", { ...snap, score: snap.score + 1 }, "invalid-checkpoint"],
    ["summary lives are malformed", { ...snap, lives: 0 }, "invalid-number"],
    ["summary loadout is malformed", { ...snap, loadout: null }, "invalid-shape"],
  ];
  for (const [label, bad, code] of cases) {
    assert.throws(() => hydrateArenaSnapshot(bad), (e) => e instanceof SnapshotError && e.code === code, label);
  }
  assert.throws(() => hydrateArenaSnapshot({ ...snap, version: 3 }), (e) => e.code === "unsupported-version");
  const lost = createArenaSlice(PROVING_STAGE, { seed: 2 });
  lost.state.playerFc.reload = Infinity;
  for (let k = 0; k < 60 * 120 && lost.state.outcome === null; k += 1) stepArenaSlice(lost, null);
  assert.equal(lost.state.outcome, "game-over");
  assert.throws(() => captureArenaSnapshot(lost), (e) => e.code === "invalid-checkpoint");
});

test("the state graph keeps shared references, Maps, Sets and non-finite numbers", () => {
  const shared = { x: 1 };
  const root = { a: shared, b: [shared, -0, Infinity, -Infinity, NaN, undefined], m: new Map([[1, shared]]), s: new Set(["k"]), t: Float64Array.of(1, Infinity) };
  root.self = root;
  const back = decodeGraph(wire(encodeGraph(root, new Map())), new Map());
  assert.equal(back.a, back.b[0]);
  assert.equal(back.m.get(1), back.a);
  assert.equal(back.self, back);
  assert.ok(Object.is(back.b[1], -0));
  assert.deepEqual(back.b.slice(2, 4), [Infinity, -Infinity]);
  assert.ok(Number.isNaN(back.b[4]));
  assert.ok(5 in back.b && back.b[5] === undefined);
  assert.ok(back.s.has("k"));
  assert.deepEqual([...back.t], [1, Infinity]);
  assert.throws(() => encodeGraph({ f: () => 1 }, new Map()), /unknown function/);
  assert.throws(() => encodeGraph({ $bad: 1 }, new Map()), /reserved/);
});
