import assert from "node:assert/strict";
import test from "node:test";

import { ARENA_RECORDS, createArenaRecords, parseArenaRecords } from "./arena/records.mjs";
import { LOADOUT, UNLOCKS } from "../slice/tuning.mjs";

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  const writes = [];
  return {
    map,
    writes,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      writes.push(key);
      map.set(key, String(value));
    },
  };
}

const V1 = JSON.stringify({
  v: 1,
  unlockedThrough: 4,
  stages: {
    1: { bestScore: 5200, bestTime: 61.5, stars: 3 },
    2: { bestScore: 3100, bestTime: 90, stars: 2 },
    3: { bestScore: 900, bestTime: 140, stars: 1 },
  },
  seen: { fire: true, ward: true },
});

test("a v1 record with stars seeds v2 once: unlocks and stars carry, best score and time start empty, hints restart", () => {
  const storage = memoryStorage({ [ARENA_RECORDS.v1Key]: V1 });
  const records = createArenaRecords({ storage });
  const v2 = JSON.parse(storage.map.get(ARENA_RECORDS.key));
  assert.equal(v2.v, 2);
  assert.equal(v2.seeded, "v1");
  assert.equal(v2.unlockedThrough, 4);
  assert.deepEqual(v2.stages["1"], { stars: 3, bestScore: null, bestTime: null, medals: [] });
  assert.deepEqual(v2.stages["2"], { stars: 2, bestScore: null, bestTime: null, medals: [] });
  assert.deepEqual(v2.seen, {});
  assert.deepEqual(v2.loadout, LOADOUT.start);
  assert.equal(v2.gauntlet, null);
  assert.equal(records.stars(), 6);
  assert.equal(storage.map.get(ARENA_RECORDS.v1Key), V1, "the v1 key is byte-for-byte unchanged");
  assert.deepEqual([...new Set(storage.writes)], [ARENA_RECORDS.key]);
});

test("a second load does not seed again, even when the v1 record has moved on", () => {
  const storage = memoryStorage({ [ARENA_RECORDS.v1Key]: V1 });
  createArenaRecords({ storage });
  const later = JSON.stringify({ ...JSON.parse(V1), unlockedThrough: 9, stages: { ...JSON.parse(V1).stages, 4: { bestScore: 1, bestTime: 1, stars: 3 } } });
  storage.map.set(ARENA_RECORDS.v1Key, later);
  const before = storage.map.get(ARENA_RECORDS.key);
  const writes = storage.writes.length;
  const again = createArenaRecords({ storage });
  assert.equal(again.stars(), 6);
  assert.equal(again.unlockedThrough, 4);
  assert.equal(storage.map.get(ARENA_RECORDS.key), before);
  assert.equal(storage.writes.length, writes, "a valid v2 record is not rewritten on load");
  assert.equal(storage.map.get(ARENA_RECORDS.v1Key), later);
});

test("without a v1 record v2 starts empty, and a damaged v2 record is reseeded from v1", () => {
  const fresh = memoryStorage();
  const records = createArenaRecords({ storage: fresh });
  assert.equal(records.stars(), 0);
  assert.equal(JSON.parse(fresh.map.get(ARENA_RECORDS.key)).seeded, null);
  assert.equal(fresh.map.has(ARENA_RECORDS.v1Key), false);
  const damaged = memoryStorage({ [ARENA_RECORDS.v1Key]: V1, [ARENA_RECORDS.key]: "{broken" });
  assert.equal(createArenaRecords({ storage: damaged }).stars(), 6);
});

test("a clear writes the stage's stars, best score and best time to v2 and never touches v1", () => {
  const storage = memoryStorage({ [ARENA_RECORDS.v1Key]: V1 });
  const records = createArenaRecords({ storage });
  assert.deepEqual(records.recordClear(1, { stars: 2, score: 4000, time: 70 }), { newBestScore: false, newBestTime: false });
  assert.deepEqual(records.stage(1), { stars: 3, bestScore: 4000, bestTime: 70, medals: [] });
  assert.deepEqual(records.recordClear(1, { stars: 3, score: 4500, time: 65 }), { newBestScore: true, newBestTime: true });
  assert.deepEqual(records.recordClear(5, { stars: 1, score: 800, time: 200 }), { newBestScore: false, newBestTime: false });
  assert.equal(records.unlockedThrough, 6);
  const v2 = parseArenaRecords(storage.map.get(ARENA_RECORDS.key));
  assert.deepEqual(v2.stages["1"], { stars: 3, bestScore: 4500, bestTime: 65, medals: [] });
  assert.equal(v2.stages["5"].stars, 1);
  assert.equal(records.stars(), 3 + 2 + 1 + 1);
  assert.equal(storage.map.get(ARENA_RECORDS.v1Key), V1);
  assert.equal(records.recordClear(11, { stars: 3, score: 1, time: 1 }), null);
});

test("the chosen loadout is kept in v2, and a choice the stars do not buy falls back to the start", () => {
  const storage = memoryStorage({ [ARENA_RECORDS.v1Key]: V1 });
  const records = createArenaRecords({ storage });
  assert.ok(records.stars() >= UNLOCKS.gun.autocannon.stars && records.stars() < UNLOCKS.hull.bastion.stars);
  assert.deepEqual(records.setLoadout({ hull: "bastion", gun: "autocannon", support: "smoke" }), { hull: "vanguard", gun: "autocannon", support: "smoke" });
  assert.deepEqual(createArenaRecords({ storage }).loadout(), { hull: "vanguard", gun: "autocannon", support: "smoke" });
  const all = createArenaRecords({ storage, search: "?stage=1&unlock=all" });
  assert.deepEqual(all.setLoadout({ hull: "bastion", gun: "railgun", support: "air" }), { hull: "bastion", gun: "railgun", support: "air" });
  assert.deepEqual(createArenaRecords({ storage }).loadout(), { hull: "vanguard", gun: "cannon", support: "air" }, "the unlock-all view does not buy what the stars do not");
});

test("records survive a storage that throws", () => {
  const broken = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };
  const records = createArenaRecords({ storage: broken });
  assert.equal(records.stars(), 0);
  assert.deepEqual(records.recordClear(1, { stars: 2, score: 10, time: 30 }), { newBestScore: false, newBestTime: false });
  assert.equal(records.stars(), 2);
  assert.deepEqual(createArenaRecords({ storage: null }).loadout(), LOADOUT.start);
});
