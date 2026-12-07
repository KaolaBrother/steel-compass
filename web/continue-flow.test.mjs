import assert from "node:assert/strict";
import test from "node:test";

import { createCampaign } from "../slice/campaign.mjs";
import { ENCOUNTERS } from "../slice/encounters.mjs";
import { fireShot, spawnEnemy } from "../slice/game-slice.mjs";
import { ACTIONS, SCREENS } from "../slice/screens.mjs";
import { CHECKPOINT_KEY, CHECKPOINT_VERSION } from "./checkpoint.mjs";
import { createContinueFlow, hasDirectStageQuery } from "./continue-flow.mjs";

const DT = 1 / 30;

class FakeStorage {
  constructor() {
    this.map = new Map();
    this.getCount = 0;
    this.setCount = 0;
    this.removeCount = 0;
  }
  getItem(key) {
    this.getCount += 1;
    const value = this.map.get(key);
    return value === undefined ? null : value;
  }
  setItem(key, value) {
    this.setCount += 1;
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.removeCount += 1;
    this.map.delete(key);
  }
}

class FakeTarget {
  constructor() {
    this.handlers = new Map();
  }
  addEventListener(type, handler) {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type).push(handler);
  }
  removeEventListener(type, handler) {
    const list = this.handlers.get(type) ?? [];
    const index = list.indexOf(handler);
    if (index >= 0) list.splice(index, 1);
  }
  fire(type) {
    for (const handler of [...(this.handlers.get(type) ?? [])]) handler();
  }
}

function stored(storage) {
  const raw = storage.map.get(CHECKPOINT_KEY);
  return raw === undefined ? null : JSON.parse(raw);
}

function put(storage, snapshot, tick = 9) {
  storage.map.set(CHECKPOINT_KEY, JSON.stringify({ v: CHECKPOINT_VERSION, tick, state: snapshot }));
}

function playingSnapshot(options = {}) {
  const campaign = createCampaign({ enemySeed: options.seed ?? 0x717171 });
  campaign.action({ type: ACTIONS.selectLevel, level: options.level ?? 2 });
  for (let i = 0; i < (options.steps ?? 12); i += 1) {
    campaign.step({ direction: i % 2 === 0 ? "up" : null }, DT);
  }
  if (options.pause) campaign.action({ type: ACTIONS.pause });
  return campaign.capture();
}

function levelCompleteCampaign(level = 2) {
  const campaign = createCampaign({ enemySeed: 0xabc071 });
  campaign.action({ type: ACTIONS.selectLevel, level });
  campaign.slice.score = 1700;
  campaign.slice.lives = 12;
  campaign.slice.abilityCharges.missileStrike = 2;
  campaign.slice.abilityCharges.airSupport = 1;
  campaign.slice.wave.remaining = 0;
  const last = spawnEnemy(campaign.slice, { variant: "basic", x: 0, y: -10 });
  last.fromWave = true;
  campaign.slice.wave.active += 1;
  last.takeDamage(last.health);
  for (let i = 0; i < 90 && campaign.state.screen !== SCREENS.levelComplete; i += 1) {
    campaign.step({}, DT);
  }
  assert.equal(campaign.state.screen, SCREENS.levelComplete);
  return campaign;
}

function harness(options = {}) {
  const storage = options.storage ?? new FakeStorage();
  const events = new FakeTarget();
  const documentTarget = new FakeTarget();
  documentTarget.visibilityState = "visible";
  const campaign = options.campaign ?? createCampaign({ enemySeed: 0x71 });
  const clock = { now: 0 };
  const flow = createContinueFlow({
    campaign,
    storage,
    events,
    document: documentTarget,
    now: () => clock.now,
    search: options.search ?? "",
    intervalMs: 2000,
  });
  return { storage, events, documentTarget, campaign, flow, clock };
}

test("a valid saved run is offered with stage, score and lives and Continue restores its exact terrain and entities", () => {
  const source = createCampaign({ enemySeed: 0x7101 });
  source.action({ type: ACTIONS.selectLevel, level: 3 });
  for (let i = 0; i < 18; i += 1) source.step({ direction: "left" }, DT);
  const wall = [...source.slice.stage.walls.values()].find((entry) => entry.element === "brick");
  wall.alive = false;
  wall.health = 0;
  source.slice.score = 640;
  source.slice.lives = 17;
  const enemy = spawnEnemy(source.slice, { variant: "armor", x: 3, y: -5, direction: "down" });
  fireShot(source.slice, { x: 1, y: 1, direction: "up", faction: "player" });
  source.action({ type: ACTIONS.pause });
  const snapshot = source.capture();

  const storage = new FakeStorage();
  put(storage, snapshot, 42);
  const h = harness({ storage });
  const summary = h.flow.summary();
  assert.equal(summary.level, 3);
  assert.equal(summary.score, 640);
  assert.equal(summary.lives, 17);
  assert.match(summary.label, /继续游戏/);
  assert.match(summary.label, /第三关/);
  assert.match(summary.label, /640/);
  assert.match(summary.label, /17/);

  const result = h.flow.action({ type: ACTIONS.continueSaved });
  assert.equal(result.restored, true);
  assert.equal(h.campaign.state.screen, SCREENS.paused);
  assert.equal(h.campaign.level, 3);
  assert.equal(h.campaign.slice.time, snapshot.slice.time);
  assert.equal(h.campaign.slice.player.x, snapshot.slice.player.x);
  assert.equal(h.campaign.slice.player.direction, snapshot.slice.player.direction);
  assert.equal(h.campaign.slice.stage.walls.get(`${wall.column},${wall.row}`).alive, false);
  assert.equal(h.campaign.slice.enemies.length, snapshot.slice.enemies.length);
  assert.equal(h.campaign.slice.enemies.at(-1).id, enemy.id);
  assert.equal(h.campaign.slice.shots.length, snapshot.slice.shots.length);
  assert.equal(h.campaign.state.countdown, null);
  assert.ok(stored(storage) !== null);
});

test("a save with stale stage content offers a stage-start Continue and resumes at the stage's beginning", () => {
  const snapshot = playingSnapshot({ level: 3, steps: 18 });
  snapshot.slice.stage.revision += 1;
  const storage = new FakeStorage();
  put(storage, snapshot, 42);
  const h = harness({ storage });
  const summary = h.flow.summary();
  assert.equal(summary.stageStart, true);
  assert.equal(summary.level, 3);
  assert.equal(summary.score, snapshot.slice.score);
  assert.equal(summary.lives, snapshot.slice.lives);
  assert.match(summary.label, /继续游戏/);
  assert.match(summary.label, /第三关.*（从本关开头）/);

  const result = h.flow.action({ type: ACTIONS.continueSaved });
  assert.equal(result.restored, true);
  assert.equal(h.campaign.level, 3);
  assert.equal(h.campaign.state.screen, SCREENS.playing);
  assert.equal(h.campaign.slice.score, snapshot.slice.score);
  assert.equal(h.campaign.slice.lives, snapshot.slice.lives);
  assert.equal(h.campaign.slice.enemies.length, 0);
  assert.equal(h.campaign.slice.wave.active, 0);
  assert.equal(h.campaign.slice.wave.remaining, ENCOUNTERS[2].roster.length);
});

test("missing, malformed and decoder-rejected saves produce no Continue offer and leave a working fresh menu", () => {
  const missing = harness();
  assert.equal(missing.flow.summary(), null);
  assert.equal(missing.campaign.state.screen, SCREENS.menu);

  const malformedStorage = new FakeStorage();
  malformedStorage.map.set(CHECKPOINT_KEY, "not-json{");
  const malformed = harness({ storage: malformedStorage });
  assert.equal(malformed.flow.summary(), null);
  assert.equal(malformed.campaign.state.screen, SCREENS.menu);

  const bad = playingSnapshot();
  bad.version = 99;
  const rejectedStorage = new FakeStorage();
  put(rejectedStorage, bad);
  const rejected = harness({ storage: rejectedStorage });
  assert.equal(rejected.flow.summary(), null);
  assert.equal(rejected.flow.action({ type: ACTIONS.continueSaved }).missing, true);
  assert.equal(rejected.campaign.state.screen, SCREENS.menu);
});

test("New Game and explicit stage selection replace an existing save while level-select browsing preserves it", () => {
  const storage = new FakeStorage();
  put(storage, playingSnapshot({ level: 4 }), 20);
  const h = harness({ storage });
  assert.ok(h.flow.summary() !== null);

  h.flow.action({ type: ACTIONS.levelSelect });
  h.flow.action({ type: ACTIONS.back });
  assert.equal(storage.removeCount, 0);
  assert.equal(stored(storage).state.level, 4);

  h.flow.action({ type: ACTIONS.start });
  assert.equal(storage.removeCount, 1);
  assert.equal(stored(storage).state.level, 1);
  assert.equal(stored(storage).state.slice.score, 0);
  assert.equal(stored(storage).state.screen, SCREENS.playing);

  h.flow.action({ type: ACTIONS.menu });
  h.flow.action({ type: ACTIONS.levelSelect });
  h.flow.action({ type: ACTIONS.selectLevel, level: 5 });
  assert.equal(stored(storage).state.level, 5);
  assert.equal(stored(storage).state.slice.score, 0);
});

test("both direct-stage query aliases isolate lookup, writes and clears from the ordinary save", () => {
  assert.equal(hasDirectStageQuery("?stage=2"), true);
  assert.equal(hasDirectStageQuery("?level=3"), true);
  assert.equal(hasDirectStageQuery(""), false);
  for (const search of ["?stage=2", "?level=3"]) {
    const storage = new FakeStorage();
    put(storage, playingSnapshot({ level: 4 }), 20);
    const beforeSets = storage.setCount;
    const beforeRemovals = storage.removeCount;
    const beforeGets = storage.getCount;
    const h = harness({ storage, search });
    assert.equal(h.flow.enabled, false);
    assert.equal(h.flow.summary(), null);
    assert.equal(storage.getCount, beforeGets);
    h.flow.action({ type: ACTIONS.selectLevel, level: 2 });
    h.campaign.step({}, DT);
    h.flow.afterStep([]);
    h.flow.update();
    assert.equal(storage.setCount, beforeSets);
    assert.equal(storage.removeCount, beforeRemovals);
    assert.equal(stored(storage).state.level, 4);
  }
});

test("pause, player damage, pickup and enemy kills write immediate settled checkpoints", () => {
  const h = harness();
  h.flow.action({ type: ACTIONS.start });
  const initialWrites = storageWrites(h.storage);
  h.flow.action({ type: ACTIONS.pause });
  assert.equal(stored(h.storage).state.screen, SCREENS.paused);
  assert.ok(storageWrites(h.storage) > initialWrites);

  h.flow.action({ type: ACTIONS.pause });
  h.flow.afterStep([{ type: "tank-hit", target: "player", damage: 1 }]);
  assert.equal(stored(h.storage).state.screen, SCREENS.playing);
  const hitWrite = storageWrites(h.storage);
  h.flow.afterStep([{ type: "bonus-collected", bonusType: "extra-life" }]);
  assert.ok(storageWrites(h.storage) > hitWrite);
  const pickupWrite = storageWrites(h.storage);
  h.flow.afterStep([{ type: "enemy-destroyed" }]);
  assert.ok(storageWrites(h.storage) > pickupWrite);
  const enemyWrite = storageWrites(h.storage);
  h.flow.afterStep([{ type: "boss-destroyed" }]);
  assert.ok(storageWrites(h.storage) > enemyWrite);
  const bossWrite = storageWrites(h.storage);
  h.flow.afterStep([{ type: "missile-strike-started" }]);
  assert.ok(storageWrites(h.storage) > bossWrite);
  const strikeWrite = storageWrites(h.storage);
  h.flow.afterStep([{ type: "air-support-called" }]);
  assert.ok(storageWrites(h.storage) > strikeWrite);
});

function storageWrites(storage) {
  return storage.setCount;
}

test("advancing play is dirty and flushes within the interval without work on clean frames", () => {
  const h = harness();
  h.flow.action({ type: ACTIONS.start });
  const writes = storageWrites(h.storage);
  h.campaign.step({}, DT);
  h.flow.afterStep([]);
  assert.equal(h.flow.snapshot().saver.dirty, true);
  h.clock.now = 1999;
  assert.equal(h.flow.update(), false);
  h.clock.now = 2000;
  assert.equal(h.flow.update(), true);
  assert.equal(storageWrites(h.storage), writes + 1);
  h.clock.now = 4000;
  assert.equal(h.flow.update(), false);
  assert.equal(storageWrites(h.storage), writes + 1);
});

test("returning to menu flushes before the live slice drops, while terminal outcomes clear even a pending checkpoint", () => {
  const h = harness();
  h.flow.action({ type: ACTIONS.start });
  h.campaign.step({}, DT);
  h.flow.afterStep([]);
  h.flow.action({ type: ACTIONS.menu });
  assert.equal(h.campaign.slice, null);
  assert.equal(h.campaign.state.screen, SCREENS.menu);
  assert.ok(stored(h.storage) !== null);
  assert.equal(h.flow.summary().level, 1);

  h.flow.action({ type: ACTIONS.continueSaved });
  h.campaign.step({}, DT);
  h.flow.afterStep([]);
  assert.equal(h.flow.snapshot().saver.dirty, true);
  h.flow.afterStep([{ type: "game-over" }]);
  assert.equal(stored(h.storage), null);
  assert.equal(h.flow.summary(), null);
  assert.equal(h.flow.snapshot().saver.dirty, false);
  h.clock.now = 10000;
  assert.equal(h.flow.update(), false);
  assert.equal(stored(h.storage), null);
});

test("a non-final clear restores its summary and one advance carries score, lives and charges", () => {
  const complete = levelCompleteCampaign(2);
  const snapshot = complete.capture();
  const storage = new FakeStorage();
  put(storage, snapshot, 33);
  const h = harness({ storage });
  assert.equal(h.flow.summary().screen, SCREENS.levelComplete);
  const restored = h.flow.action({ type: ACTIONS.continueSaved });
  assert.equal(restored.restored, true);
  assert.equal(h.campaign.state.screen, SCREENS.levelComplete);

  h.flow.action({ type: ACTIONS.continue });
  assert.equal(h.campaign.state.screen, SCREENS.playing);
  assert.equal(h.campaign.level, 3);
  assert.equal(h.campaign.slice.score, snapshot.slice.score);
  assert.equal(h.campaign.slice.lives, 12);
  assert.equal(h.campaign.slice.abilityCharges.missileStrike, 2);
  assert.equal(h.campaign.slice.abilityCharges.airSupport, 1);
  assert.equal(stored(h.storage).state.level, 3);
  assert.equal(stored(h.storage).state.slice.score, snapshot.slice.score);
});

test("final stage completion clears rather than writing an unsupported terminal checkpoint", () => {
  const h = harness();
  h.flow.action({ type: ACTIONS.selectLevel, level: 10 });
  const writes = storageWrites(h.storage);
  h.campaign.step({}, DT);
  h.flow.afterStep([{ type: "level-complete" }]);
  assert.equal(stored(h.storage), null);
  assert.equal(h.flow.summary(), null);
  assert.equal(h.flow.snapshot().saver.dirty, false);
  assert.equal(storageWrites(h.storage), writes);
});
