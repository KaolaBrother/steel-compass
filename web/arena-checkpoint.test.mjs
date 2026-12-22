import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createArenaSlice, stepArenaSlice } from "../slice/game-slice.mjs";
import { STAGE_01_ENCOUNTER } from "../slice/arenas/stage-01.mjs";
import { applyMutators } from "../slice/mutators.mjs";
import { ARENA_CHECKPOINT, arenaCheckpointSummary, createArenaCheckpoint, sameArenaCheckpointMutators } from "./arena/checkpoint.mjs";

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  const writes = [];
  const removes = [];
  return {
    map,
    writes,
    removes,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      writes.push(key);
      map.set(key, String(value));
    },
    removeItem: (key) => {
      removes.push(key);
      map.delete(key);
    },
  };
}

function fixture(name) {
  return JSON.parse(readFileSync(new URL(`../slice/fixtures/v1/${name}`, import.meta.url), "utf8"));
}

function liveCheckpoint(storage, { stage = STAGE_01_ENCOUNTER.id, screen = "play" } = {}) {
  const sim = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 5 });
  for (let k = 0; k < 120; k += 1) stepArenaSlice(sim, { move: { x: 0, y: 1 }, fire: k % 30 === 0 });
  const current = { sim, screen };
  let now = 0;
  let restored = null;
  const checkpoint = createArenaCheckpoint({
    storage,
    events: null,
    document: null,
    now: () => now,
    stage: () => stage,
    current: () => current,
    restore: (snapshot) => {
      restored = snapshot;
      return true;
    },
  });
  return { checkpoint, current, sim, restored: () => restored, tick: (ms) => { now += ms; } };
}

test("the arena checkpoint writes a version-2 campaign envelope under its own key and never the v9 key", () => {
  const storage = memoryStorage();
  const { checkpoint, sim } = liveCheckpoint(storage);
  assert.equal(checkpoint.summary(), null);
  assert.equal(checkpoint.writeCheckpoint(), true);
  const raw = JSON.parse(storage.map.get(ARENA_CHECKPOINT.key));
  assert.equal(raw.v, 2);
  assert.equal(raw.state.version, 2);
  assert.equal(raw.state.kind, "campaign");
  assert.equal(raw.state.screen, "play");
  assert.equal(raw.state.arena.kind, "arena");
  assert.equal(raw.state.arena.stage, STAGE_01_ENCOUNTER.id);
  assert.equal(raw.state.score, sim.state.score);
  assert.equal(raw.state.lives, sim.state.pickups.lives);
  assert.equal(storage.map.has("3dbattlecity:checkpoint:v1"), false);
  assert.deepEqual([...new Set(storage.writes)], [ARENA_CHECKPOINT.key]);
  const summary = checkpoint.summary();
  assert.equal(summary.stage, STAGE_01_ENCOUNTER.id);
  assert.equal(summary.stageStart, false);
  assert.match(summary.label, /^继续游戏 · 第一关 · 集市广场 · 分数 /);
  assert.doesNotMatch(summary.label, /从本关开头/);
});

test("autosave waits for its interval, boundary events write at once, pause is stored, and a terminal event clears the save", () => {
  const storage = memoryStorage();
  const { checkpoint, current, tick } = liveCheckpoint(storage);
  checkpoint.afterStep([]);
  assert.equal(checkpoint.update(), false);
  tick(2000);
  assert.equal(checkpoint.update(), true);
  const writes = storage.writes.length;
  checkpoint.afterStep([{ type: "player-respawned" }]);
  assert.equal(storage.writes.length, writes + 1);
  current.screen = "paused";
  assert.equal(checkpoint.writeCheckpoint(), true);
  assert.equal(JSON.parse(storage.map.get(ARENA_CHECKPOINT.key)).state.screen, "paused");
  checkpoint.afterStep([{ type: "level-complete" }]);
  assert.equal(storage.map.has(ARENA_CHECKPOINT.key), false);
  assert.equal(checkpoint.summary(), null);
  assert.ok(storage.removes.includes(ARENA_CHECKPOINT.key));
});

test("a stored version-2 checkpoint is offered, validated and passed to the restore callback", () => {
  const storage = memoryStorage();
  const first = liveCheckpoint(storage);
  assert.equal(first.checkpoint.writeCheckpoint(), true);
  const second = liveCheckpoint(storage);
  assert.ok(second.checkpoint.summary());
  const result = second.checkpoint.continueSaved();
  assert.equal(result.restored, true);
  assert.equal(second.restored().kind, "campaign");
  assert.equal(second.restored().arena.stage, STAGE_01_ENCOUNTER.id);
});


test("a mutator checkpoint is offered only to the same stage variant", () => {
  const storage = memoryStorage();
  const stage = applyMutators(STAGE_01_ENCOUNTER, ["elite"]);
  const sim = createArenaSlice(stage, { seed: 6 });
  for (let k = 0; k < 60; k += 1) stepArenaSlice(sim, null);
  const make = (ids) => createArenaCheckpoint({
    storage,
    events: null,
    document: null,
    stage: () => STAGE_01_ENCOUNTER.id,
    accepts: (snapshot) => sameArenaCheckpointMutators(snapshot, ids),
    current: () => ({ sim, screen: "play", medalEvents: [{ type: "style-kill", kind: "crush", target: 8 }] }),
    restore: () => true,
  });
  assert.equal(make([]).writeCheckpoint(), true);
  const wire = JSON.parse(storage.map.get(ARENA_CHECKPOINT.key)).state;
  assert.deepEqual(wire.arena.mutators, ["elite"]);
  assert.deepEqual(wire.medalEvents, [{ type: "style-kill", kind: "crush", target: 8 }]);
  assert.equal(sameArenaCheckpointMutators(wire, ["elite"]), true);
  assert.equal(sameArenaCheckpointMutators(wire, []), false);
  assert.equal(sameArenaCheckpointMutators(fixture("v1-stage1-brick-courtyard.json"), []), true);
  assert.equal(sameArenaCheckpointMutators(fixture("v1-stage1-brick-courtyard.json"), ["elite"]), false);
  assert.equal(make(["elite"]).summary().stage, STAGE_01_ENCOUNTER.id);
  assert.equal(make([]).summary(), null);
  assert.equal(make([]).continueSaved().restored, false);
  assert.equal(make(["elite"]).continueSaved().restored, true);
});

test("a v1 campaign state under the version-2 key reads as a stage restart and Continue says so", () => {
  const state = fixture("v1-stage1-brick-courtyard.json");
  const storage = memoryStorage({
    [ARENA_CHECKPOINT.key]: JSON.stringify({ v: 2, tick: 8, state }),
  });
  const { checkpoint } = liveCheckpoint(storage);
  const summary = checkpoint.summary();
  assert.equal(summary.sourceVersion, 1);
  assert.equal(summary.stageStart, true);
  assert.equal(summary.score, state.slice.score);
  assert.equal(summary.lives, state.slice.lives);
  assert.match(summary.label, /从本关开头/);
  assert.equal(arenaCheckpointSummary(state).label, summary.label);
});


test("a v9 checkpoint under the v1 key is a read-only migration source and the first arena write lands under v2", () => {
  const state = fixture("v1-stage1-brick-courtyard.json");
  const legacyText = JSON.stringify({ v: 1, tick: 42, state });
  const storage = memoryStorage({ [ARENA_CHECKPOINT.legacyKey]: legacyText });
  const { checkpoint } = liveCheckpoint(storage);
  const summary = checkpoint.summary();
  assert.equal(summary.sourceVersion, 1);
  assert.equal(summary.stageStart, true);
  assert.match(summary.label, /从本关开头/);
  assert.equal(checkpoint.continueSaved().restored, true);
  assert.equal(storage.map.get(ARENA_CHECKPOINT.legacyKey), legacyText);
  assert.equal(checkpoint.writeCheckpoint(), true);
  assert.ok(storage.map.has(ARENA_CHECKPOINT.key));
  assert.equal(storage.map.get(ARENA_CHECKPOINT.legacyKey), legacyText);
  assert.deepEqual([...new Set(storage.writes)], [ARENA_CHECKPOINT.key]);
  checkpoint.clear();
  assert.deepEqual(storage.removes, [ARENA_CHECKPOINT.key]);
  assert.equal(storage.map.get(ARENA_CHECKPOINT.legacyKey), legacyText);
});

test("a version-2 checkpoint takes precedence over the read-only v1 migration source", () => {
  const storage = memoryStorage();
  const first = liveCheckpoint(storage);
  first.checkpoint.writeCheckpoint();
  const state = fixture("v1-stage1-brick-courtyard.json");
  storage.map.set(ARENA_CHECKPOINT.legacyKey, JSON.stringify({ v: 1, tick: 99, state }));
  const second = liveCheckpoint(storage);
  const summary = second.checkpoint.summary();
  assert.equal(summary.sourceVersion, 2);
  assert.equal(summary.stageStart, false);
  assert.doesNotMatch(summary.label, /从本关开头/);
});

test("malformed, wrong-stage and disabled checkpoints are not offered or written", () => {
  const malformed = memoryStorage({ [ARENA_CHECKPOINT.key]: "{broken" });
  assert.equal(liveCheckpoint(malformed).checkpoint.summary(), null);
  const wrongStage = memoryStorage();
  const writer = liveCheckpoint(wrongStage);
  writer.checkpoint.writeCheckpoint();
  assert.equal(liveCheckpoint(wrongStage, { stage: "stage-02" }).checkpoint.summary(), null);
  const storage = memoryStorage();
  const sim = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 1 });
  const checkpoint = createArenaCheckpoint({
    enabled: false,
    storage,
    events: null,
    document: null,
    stage: () => STAGE_01_ENCOUNTER.id,
    current: () => ({ sim, screen: "play" }),
  });
  assert.equal(checkpoint.writeCheckpoint(), false);
  checkpoint.afterStep([{ type: "player-respawned" }]);
  assert.equal(storage.map.size, 0);
});
