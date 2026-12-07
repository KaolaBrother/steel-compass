import assert from "node:assert/strict";
import test from "node:test";

import { SCREENS } from "../slice/screens.mjs";
import { CHECKPOINT_KEY } from "./checkpoint.mjs";
import { RECORDS_KEY, createRecords } from "./records.mjs";

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

function clear(records, level, { score, time, stars }) {
  return records.observe(
    { level, state: { stats: { stageScore: score } } },
    [{ type: "level-complete", timeSeconds: time, stars }],
  );
}

test("a fresh profile has only stage 1 unlocked and a clear unlocks the next stage", () => {
  const records = createRecords({ storage: memoryStorage() });
  assert.equal(records.unlockedThrough, 1);
  assert.equal(records.stage(1), null);
  clear(records, 1, { score: 900, time: 80, stars: 2 });
  assert.equal(records.unlockedThrough, 2);
  clear(records, 10, { score: 1, time: 1, stars: 1 });
  assert.equal(records.unlockedThrough, 10);
});

test("records keep the best of each value and survive a reload under their own key", () => {
  const storage = memoryStorage({ [CHECKPOINT_KEY]: "untouched" });
  const records = createRecords({ storage });
  clear(records, 1, { score: 900, time: 80, stars: 2 });
  clear(records, 1, { score: 700, time: 60, stars: 1 });
  const reloaded = createRecords({ storage });
  assert.deepEqual(reloaded.stage(1), { bestScore: 900, bestTime: 60, stars: 2 });
  assert.equal(reloaded.unlockedThrough, 2);
  assert.equal(storage.values.get(CHECKPOINT_KEY), "untouched");
  assert.ok(storage.values.has(RECORDS_KEY));
});

test("a corrupt value is replaced by defaults without an error", () => {
  for (const raw of ["{not json", "null", "[]", '{"v":9}', '{"v":1,"unlockedThrough":99,"stages":{}}']) {
    const storage = memoryStorage({ [RECORDS_KEY]: raw });
    const records = createRecords({ storage });
    assert.equal(records.unlockedThrough, 1, raw);
    assert.deepEqual(JSON.parse(storage.values.get(RECORDS_KEY)), { v: 1, unlockedThrough: 1, stages: {}, seen: {} }, raw);
  }
  const partial = memoryStorage({
    [RECORDS_KEY]: '{"v":1,"unlockedThrough":3,"stages":{"1":{"bestScore":"x"},"2":{"bestScore":5,"bestTime":9,"stars":3}}}',
  });
  const records = createRecords({ storage: partial });
  assert.equal(records.unlockedThrough, 3);
  assert.equal(records.stage(1), null);
  assert.deepEqual(records.stage(2), { bestScore: 5, bestTime: 9, stars: 3 });
});

test("storage that throws never blocks play", () => {
  const broken = () => {
    throw new Error("denied");
  };
  const records = createRecords({ storage: { getItem: broken, setItem: broken } });
  assert.equal(records.unlockedThrough, 1);
  clear(records, 1, { score: 1, time: 1, stars: 1 });
  assert.equal(records.unlockedThrough, 2);
});

test("an existing checkpoint with no records unlocks up to its stage and the seed persists", () => {
  const storage = memoryStorage();
  const records = createRecords({ storage, checkpoint: { level: 6, screen: SCREENS.playing } });
  assert.equal(records.unlockedThrough, 6);
  assert.equal(createRecords({ storage }).unlockedThrough, 6);
  const cleared = createRecords({ storage: memoryStorage(), checkpoint: { level: 6, screen: SCREENS.levelComplete } });
  assert.equal(cleared.unlockedThrough, 7);
});

test("unlock=all opens every stage without saving it", () => {
  const storage = memoryStorage();
  assert.equal(createRecords({ storage, search: "?unlock=all" }).unlockedThrough, 10);
  assert.equal(createRecords({ storage }).unlockedThrough, 1);
});

test("a direct stage query writes no records", () => {
  const storage = memoryStorage();
  const records = createRecords({ storage, search: "?stage=4" });
  assert.equal(clear(records, 4, { score: 1, time: 1, stars: 1 }), false);
  assert.equal(storage.values.size, 0);
});

test("seen hint flags persist beside the stage records", () => {
  const storage = memoryStorage();
  const records = createRecords({ storage });
  assert.equal(records.seen("move"), false);
  assert.equal(records.markSeen("move"), true);
  assert.equal(records.markSeen("move"), false);
  assert.equal(records.seen("move"), true);
  const stored = JSON.parse(storage.values.get(RECORDS_KEY));
  assert.deepEqual(stored.seen, { move: true });
  const reloaded = createRecords({ storage });
  assert.equal(reloaded.seen("move"), true);
  assert.equal(reloaded.seen("fire"), false);
  assert.deepEqual(reloaded.snapshot().seen, { move: true });
});

test("corrupt or missing seen flags fall back to not seen without an error", () => {
  const bodies = [
    '{"v":1,"unlockedThrough":1,"stages":{},"seen":[]}',
    '{"v":1,"unlockedThrough":1,"stages":{},"seen":null}',
    '{"v":1,"unlockedThrough":1,"stages":{},"seen":"move"}',
    '{"v":1,"unlockedThrough":1,"stages":{},"seen":{"move":"yes","fire":1,"rail":true}}',
    '{"v":1,"unlockedThrough":1,"stages":{}}',
  ];
  for (const raw of bodies) {
    const storage = memoryStorage({ [RECORDS_KEY]: raw });
    const records = createRecords({ storage });
    assert.equal(records.seen("move"), false, raw);
    assert.equal(records.seen("rail"), raw.includes('"rail":true'), raw);
    assert.doesNotThrow(() => records.markSeen("move"), raw);
    assert.equal(records.seen("move"), true, raw);
    assert.equal(createRecords({ storage }).seen("move"), true, raw);
  }
});

test("a direct stage query keeps seen writes out of the profile", () => {
  const storage = memoryStorage();
  const records = createRecords({ storage, search: "?stage=4" });
  assert.equal(records.markSeen("move"), true);
  assert.equal(records.seen("move"), true);
  assert.equal(storage.values.size, 0);
  assert.equal(createRecords({ storage }).seen("move"), false);
});

test("storage that throws still answers seen reads and writes", () => {
  const broken = () => {
    throw new Error("denied");
  };
  const records = createRecords({ storage: { getItem: broken, setItem: broken } });
  assert.equal(records.seen("move"), false);
  assert.doesNotThrow(() => records.markSeen("move"));
  assert.equal(records.seen("move"), true);
});
