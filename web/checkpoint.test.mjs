import assert from "node:assert/strict";
import test from "node:test";
import {
  CHECKPOINT_INTERVAL_MS,
  CHECKPOINT_KEY,
  CHECKPOINT_VERSION,
  createCheckpointSaver,
} from "./checkpoint.mjs";

class FakeStorage {
  constructor() {
    this.map = new Map();
    this.getCount = 0;
    this.setCount = 0;
    this.removeCount = 0;
    this.failGet = null;
    this.failSet = null;
    this.failRemove = null;
  }

  getItem(key) {
    this.getCount += 1;
    if (this.failGet !== null) throw this.failGet;
    const value = this.map.get(key);
    return value === undefined ? null : value;
  }

  setItem(key, value) {
    this.setCount += 1;
    if (this.failSet !== null) throw this.failSet;
    this.map.set(key, String(value));
  }

  removeItem(key) {
    this.removeCount += 1;
    if (this.failRemove !== null) throw this.failRemove;
    this.map.delete(key);
  }

  stored() {
    const raw = this.map.get(CHECKPOINT_KEY);
    return raw === undefined ? null : JSON.parse(raw);
  }
}

class FakeTarget {
  constructor() {
    this.handlers = new Map();
    this.addCount = 0;
    this.removeCount = 0;
  }

  addEventListener(type, handler) {
    this.addCount += 1;
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type).push(handler);
  }

  removeEventListener(type, handler) {
    this.removeCount += 1;
    const list = this.handlers.get(type) ?? [];
    const index = list.indexOf(handler);
    if (index >= 0) list.splice(index, 1);
  }

  fire(type) {
    for (const handler of [...(this.handlers.get(type) ?? [])]) handler();
  }

  listenerCount(type) {
    return (this.handlers.get(type) ?? []).length;
  }
}

function makeSaver(overrides = {}) {
  const storage = new FakeStorage();
  const events = new FakeTarget();
  const doc = new FakeTarget();
  doc.visibilityState = "visible";
  const counts = { captures: 0, stringifies: 0 };
  const live = { tick: 0, score: 0 };
  const saver = createCheckpointSaver({
    storage,
    events,
    document: doc,
    now: () => live.now,
    capture: () => {
      counts.captures += 1;
      return { tick: live.tick, score: live.score };
    },
    stringify: (value) => {
      counts.stringifies += 1;
      return JSON.stringify(value);
    },
    ...overrides,
  });
  live.now = 0;
  return {
    saver,
    storage,
    events,
    doc,
    counts,
    live,
    setNow(value) {
      live.now = value;
    },
  };
}

test("high-frequency dirty ticks flush once per interval with the latest settled state", () => {
  const h = makeSaver();
  let tick = 0;
  for (let frame = 0; frame <= 6100; frame += 16) {
    h.setNow(frame);
    tick += 1;
    h.live.tick = tick;
    h.live.score = tick * 10;
    h.saver.markDirty(tick);
    h.saver.update();
  }
  assert.equal(h.counts.captures, 3);
  assert.equal(h.counts.stringifies, 3);
  assert.equal(h.storage.setCount, 3);
  assert.equal(h.storage.map.size, 1);
  const record = h.storage.stored();
  assert.equal(record.v, CHECKPOINT_VERSION);
  assert.equal(record.tick, 378);
  assert.equal(record.state.score, 3780);
  assert.equal(h.saver.snapshot().writes, 3);
});

test("a dirty mark is flushed within the configured interval and never earlier", () => {
  const h = makeSaver();
  h.setNow(5000);
  h.saver.markDirty(7);
  for (const now of [5000, 6000, 6999]) {
    h.setNow(now);
    assert.equal(h.saver.update(), false);
  }
  assert.equal(h.storage.setCount, 0);
  h.setNow(7000);
  assert.equal(h.saver.update(), true);
  assert.equal(h.storage.stored().tick, 7);
  h.saver.markDirty(8);
  h.setNow(7000 + CHECKPOINT_INTERVAL_MS - 1);
  assert.equal(h.saver.update(), false);
  h.setNow(7000 + CHECKPOINT_INTERVAL_MS);
  assert.equal(h.saver.update(), true);
  assert.equal(h.storage.stored().tick, 8);
});

test("clean frames do no capture, stringify or write work", () => {
  const h = makeSaver();
  for (let frame = 0; frame <= 10000; frame += 16) {
    h.setNow(frame);
    assert.equal(h.saver.update(), false);
  }
  assert.equal(h.counts.captures, 0);
  assert.equal(h.counts.stringifies, 0);
  assert.equal(h.storage.setCount, 0);
  h.saver.transition(1);
  assert.equal(h.storage.setCount, 1);
  const sets = h.storage.setCount;
  for (let frame = 0; frame <= 10000; frame += 16) {
    h.setNow(frame);
    h.saver.update();
  }
  assert.equal(h.storage.setCount, sets);
});

test("same-step transitions coalesce into a single checkpoint", () => {
  const h = makeSaver();
  assert.equal(h.saver.transition(10), true);
  assert.equal(h.saver.transition(10), false);
  assert.equal(h.saver.transition(10), false);
  assert.equal(h.storage.setCount, 1);
  assert.equal(h.counts.captures, 1);
  assert.equal(h.storage.stored().tick, 10);
  h.saver.markDirty(10);
  assert.equal(h.saver.dirty, false);
  assert.equal(h.saver.transition(10), false);
  h.setNow(100000);
  assert.equal(h.saver.update(), false);
  assert.equal(h.storage.setCount, 1);
  assert.equal(h.saver.transition(11), true);
  assert.equal(h.storage.stored().tick, 11);
  assert.equal(h.storage.setCount, 2);
});

test("visibility hidden, pagehide and beforeunload flush immediately without a frame", () => {
  const h = makeSaver();
  h.saver.markDirty(3);
  h.doc.visibilityState = "hidden";
  h.doc.fire("visibilitychange");
  assert.equal(h.storage.setCount, 1);
  assert.equal(h.storage.stored().tick, 3);
  h.saver.markDirty(4);
  h.events.fire("pagehide");
  assert.equal(h.storage.setCount, 2);
  assert.equal(h.storage.stored().tick, 4);
  h.saver.markDirty(5);
  h.events.fire("beforeunload");
  assert.equal(h.storage.setCount, 3);
  assert.equal(h.storage.stored().tick, 5);
});

test("a visibilitychange to visible does not flush", () => {
  const h = makeSaver();
  h.saver.markDirty(3);
  h.doc.fire("visibilitychange");
  assert.equal(h.storage.setCount, 0);
  assert.equal(h.saver.dirty, true);
});

test("clean lifecycle events never produce a duplicate write", () => {
  const h = makeSaver();
  h.saver.transition(9);
  assert.equal(h.storage.setCount, 1);
  h.doc.visibilityState = "hidden";
  h.doc.fire("visibilitychange");
  h.events.fire("pagehide");
  h.events.fire("beforeunload");
  h.saver.flush();
  assert.equal(h.storage.setCount, 1);
  assert.equal(h.counts.captures, 1);
});

test("clear cancels a pending flush so it cannot resurrect a deleted run", () => {
  const h = makeSaver();
  h.saver.markDirty(4);
  h.saver.transition(4);
  assert.equal(h.storage.stored().tick, 4);
  h.saver.markDirty(5);
  h.saver.clear();
  assert.equal(h.storage.removeCount, 1);
  assert.equal(h.storage.stored(), null);
  assert.equal(h.saver.dirty, false);
  for (let frame = 100; frame <= 20000; frame += 16) {
    h.setNow(frame);
    h.saver.update();
  }
  h.doc.visibilityState = "hidden";
  h.doc.fire("visibilitychange");
  h.events.fire("pagehide");
  assert.equal(h.storage.setCount, 1);
  assert.equal(h.storage.stored(), null);
});

test("a cleared saver serves a replacement run from a fresh tick base", () => {
  const h = makeSaver();
  h.saver.transition(500);
  h.saver.clear();
  h.saver.markDirty(1);
  h.saver.transition(1);
  assert.equal(h.storage.setCount, 2);
  assert.equal(h.storage.stored().tick, 1);
  h.saver.markDirty(2);
  h.saver.clear();
  assert.equal(h.storage.stored(), null);
});

test("load round-trips the record through the decode callback", () => {
  const decoded = [];
  const h = makeSaver({
    decode: (state) => {
      decoded.push(state);
      return state && typeof state === "object" ? { restored: state } : null;
    },
  });
  assert.equal(h.saver.load(), null);
  h.live.tick = 42;
  h.live.score = 900;
  h.saver.transition(42);
  const loaded = h.saver.load();
  assert.equal(loaded.tick, 42);
  assert.deepEqual(loaded.state, { restored: { tick: 42, score: 900 } });
  assert.deepEqual(decoded, [{ tick: 42, score: 900 }]);
});

test("load accepts a truthy predicate decode and returns the raw state", () => {
  const h = makeSaver({ decode: (state) => Boolean(state && state.ok) });
  h.storage.map.set(
    CHECKPOINT_KEY,
    JSON.stringify({ v: CHECKPOINT_VERSION, tick: 12, state: { ok: true, hp: 3 } }),
  );
  assert.deepEqual(h.saver.load(), { tick: 12, state: { ok: true, hp: 3 } });
});

test("malformed, wrong-version and decoder-rejected records yield no resumable run", () => {
  const h = makeSaver({ decode: (state) => (state?.valid ? state : null) });
  h.storage.map.set(CHECKPOINT_KEY, "not-json{");
  assert.equal(h.saver.load(), null);
  h.storage.map.set(CHECKPOINT_KEY, JSON.stringify([1, 2, 3]));
  assert.equal(h.saver.load(), null);
  h.storage.map.set(CHECKPOINT_KEY, JSON.stringify({ v: 2, tick: 1, state: { valid: true } }));
  assert.equal(h.saver.load(), null);
  h.storage.map.set(CHECKPOINT_KEY, JSON.stringify({ v: CHECKPOINT_VERSION, state: { valid: true } }));
  assert.equal(h.saver.load(), null);
  h.storage.map.set(
    CHECKPOINT_KEY,
    JSON.stringify({ v: CHECKPOINT_VERSION, tick: 8, state: { valid: false } }),
  );
  assert.equal(h.saver.load(), null);
  h.storage.map.set(
    CHECKPOINT_KEY,
    JSON.stringify({ v: CHECKPOINT_VERSION, tick: 8, state: { valid: true } }),
  );
  assert.equal(h.saver.load().tick, 8);
});

test("a throwing decoder rejects the load without escaping", () => {
  const h = makeSaver({
    decode: () => {
      throw new Error("bad schema");
    },
  });
  h.saver.transition(1);
  assert.equal(h.saver.load(), null);
  assert.match(h.saver.snapshot().lastError, /bad schema/);
});

test("inaccessible storage keeps every operation safe and usable", () => {
  const denied = new Error("SecurityError: storage denied");
  const h = makeSaver({ storage: null });
  h.saver.markDirty(1);
  h.setNow(5000);
  assert.equal(h.saver.update(), false);
  assert.equal(h.saver.transition(1), false);
  assert.equal(h.saver.load(), null);
  h.saver.clear();
  h.saver.dispose();
  const failing = new FakeStorage();
  failing.failGet = denied;
  failing.failSet = denied;
  failing.failRemove = denied;
  const h2 = makeSaver({ storage: failing });
  h2.saver.markDirty(1);
  h2.setNow(5000);
  assert.equal(h2.saver.update(), false);
  assert.equal(h2.saver.transition(1), false);
  assert.equal(h2.saver.load(), null);
  h2.saver.clear();
  assert.equal(h2.saver.dirty, false);
  assert.match(h2.saver.snapshot().lastError, /storage denied/);
});

test("a failed periodic write preserves the last successful checkpoint", () => {
  const h = makeSaver();
  h.saver.transition(1);
  assert.equal(h.storage.stored().tick, 1);
  h.storage.failSet = new Error("QuotaExceededError");
  h.saver.markDirty(2);
  h.setNow(CHECKPOINT_INTERVAL_MS);
  assert.equal(h.saver.update(), false);
  assert.equal(h.saver.dirty, true);
  assert.equal(h.storage.stored().tick, 1);
  assert.match(h.saver.snapshot().lastError, /QuotaExceededError/);
  assert.equal(h.saver.snapshot().savedTick, 1);
  h.storage.failSet = null;
  h.setNow(CHECKPOINT_INTERVAL_MS * 2);
  assert.equal(h.saver.update(), true);
  assert.equal(h.storage.stored().tick, 2);
  assert.equal(h.saver.snapshot().lastError, null);
});

test("failed writes retry at most once per interval, not every frame", () => {
  const h = makeSaver();
  h.storage.failSet = new Error("quota");
  h.saver.markDirty(1);
  h.setNow(3000);
  h.saver.update();
  const setsAfterFirst = h.storage.setCount;
  for (let frame = 3016; frame < 5000; frame += 16) {
    h.setNow(frame);
    h.saver.update();
  }
  assert.equal(h.storage.setCount, setsAfterFirst);
  h.setNow(5000);
  h.saver.update();
  assert.equal(h.storage.setCount, setsAfterFirst + 1);
});

test("dispose detaches the listeners and stops all later writes", () => {
  const h = makeSaver();
  assert.equal(h.doc.listenerCount("visibilitychange"), 1);
  assert.equal(h.events.listenerCount("pagehide"), 1);
  assert.equal(h.events.listenerCount("beforeunload"), 1);
  h.saver.markDirty(2);
  h.saver.dispose();
  assert.equal(h.doc.listenerCount("visibilitychange"), 0);
  assert.equal(h.events.listenerCount("pagehide"), 0);
  assert.equal(h.events.listenerCount("beforeunload"), 0);
  h.saver.markDirty(3);
  h.setNow(10000);
  assert.equal(h.saver.update(), false);
  assert.equal(h.saver.transition(3), false);
  h.events.fire("pagehide");
  assert.equal(h.storage.setCount, 0);
});
