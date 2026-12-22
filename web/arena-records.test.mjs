import assert from "node:assert/strict";
import test from "node:test";

import { ARENA_RECORDS, createArenaRecords, parseArenaRecords } from "./arena/records.mjs";
import { createGauntlet, gauntletDay } from "../slice/gauntlet.mjs";
import { STAKES } from "../slice/stakes.mjs";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { LOADOUT, SERVICE, UNLOCKS } from "../slice/tuning.mjs";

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
    removeItem: (key) => {
      map.delete(key);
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
  assert.deepEqual(v2.stages["1"], { stars: 3, bestScore: null, bestTime: null, medals: [], build: [] });
  assert.deepEqual(v2.stages["2"], { stars: 2, bestScore: null, bestTime: null, medals: [], build: [] });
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
  assert.deepEqual(records.stage(1), { stars: 3, bestScore: 4000, bestTime: 70, medals: [], build: [] });
  assert.deepEqual(records.recordClear(1, { stars: 3, score: 4500, time: 65 }), { newBestScore: true, newBestTime: true });
  assert.deepEqual(records.recordClear(5, { stars: 1, score: 800, time: 200 }), { newBestScore: false, newBestTime: false });
  assert.equal(records.unlockedThrough, 6);
  const v2 = parseArenaRecords(storage.map.get(ARENA_RECORDS.key));
  assert.deepEqual(v2.stages["1"], { stars: 3, bestScore: 4500, bestTime: 65, medals: [], build: [] });
  assert.equal(v2.stages["5"].stars, 1);
  assert.equal(records.stars(), 3 + 2 + 1 + 1);
  assert.equal(storage.map.get(ARENA_RECORDS.v1Key), V1);
  assert.equal(records.recordClear(11, { stars: 3, score: 1, time: 1 }), null);
});

test("the chosen loadout is kept in v2, and a choice the stars do not buy falls back to the start", () => {
  const storage = memoryStorage({ [ARENA_RECORDS.v1Key]: V1 });
  const records = createArenaRecords({ storage });
  assert.ok(records.stars() >= UNLOCKS.gun.autocannon.stars && records.stars() < UNLOCKS.hull.bastion.stars);
  assert.deepEqual(records.setLoadout({ hull: "bastion", gun: "autocannon", drone: "laser", support: "smoke" }), { hull: "vanguard", gun: "autocannon", drone: "gun", support: "smoke" });
  assert.deepEqual(createArenaRecords({ storage }).loadout(), { hull: "vanguard", gun: "autocannon", drone: "gun", support: "smoke" });
  const all = createArenaRecords({ storage, search: "?stage=1&unlock=all" });
  assert.deepEqual(all.setLoadout({ hull: "bastion", gun: "railgun", drone: "micro", support: "air" }), { hull: "bastion", gun: "railgun", drone: "micro", support: "air" });
  assert.deepEqual(createArenaRecords({ storage }).loadout(), { hull: "vanguard", gun: "cannon", drone: "gun", support: "air" }, "the unlock-all view does not buy what the stars do not");
});

test("records survive a storage that throws", () => {
  const broken = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };
  const records = createArenaRecords({ storage: broken });
  assert.equal(records.stars(), 0);
  assert.deepEqual(records.recordClear(1, { stars: 2, score: 10, time: 30 }), { newBestScore: false, newBestTime: false });
  assert.equal(records.stars(), 2);
  assert.deepEqual(createArenaRecords({ storage: null }).loadout(), LOADOUT.start);
});

test("the gauntlet entry unlocks once stage ten is cleared and the best run is kept", () => {
  const storage = memoryStorage();
  const records = createArenaRecords({ storage });
  assert.deepEqual(records.gauntlet(), { unlocked: false, best: null });
  records.recordClear(10, { stars: 1, score: 100, time: 10 });
  assert.equal(records.gauntlet().unlocked, true);
  const run = { day: "2026-01-05", cleared: 7, score: 9000, time: 500, mutators: ["rush", "blackout"] };
  assert.deepEqual(records.recordGauntlet(run), { newBest: true });
  assert.deepEqual(records.gauntlet().best, run);
  assert.deepEqual(records.recordGauntlet({ day: "2026-01-06", cleared: 4, score: 99999, time: 10, mutators: ["mirror"] }), { newBest: false });
  assert.deepEqual(records.recordGauntlet({ day: "2026-01-06", cleared: 7, score: 9500, time: 600, mutators: ["mirror"] }), { newBest: true });
  assert.deepEqual(records.recordGauntlet({ day: "2026-01-07", cleared: 7, score: 9500, time: 550, mutators: [] }), { newBest: true });
  assert.deepEqual(records.recordGauntlet({ day: "2026-01-08", cleared: 7, score: 9500, time: 999, mutators: [] }), { newBest: false });
  assert.deepEqual(records.recordGauntlet({ day: "2026-01-09", cleared: 10, score: 1, time: 9999, mutators: [] }), { newBest: true });
  const again = createArenaRecords({ storage });
  assert.equal(again.gauntlet().best.day, "2026-01-09");
  assert.equal(again.gauntlet().best.cleared, 10);
  assert.equal(again.recordGauntlet({ day: "", cleared: 1, score: 1, time: 1, mutators: [] }), null);
  assert.equal(again.recordGauntlet({ day: "2026-01-10", cleared: 11, score: 1, time: 1, mutators: [] }), null);
  assert.equal(again.recordGauntlet(null), null);
  const unlocked = createArenaRecords({ storage: memoryStorage(), search: "?unlock=all" });
  assert.equal(unlocked.gauntlet().unlocked, true);
  assert.equal(parseArenaRecords(storage.map.get(ARENA_RECORDS.key)).gauntlet.day, "2026-01-09");
});

test("a gauntlet in flight lives in session storage and a finished or damaged run is dropped", () => {
  const storage = memoryStorage();
  const session = memoryStorage();
  const records = createArenaRecords({ storage, session });
  assert.equal(records.loadRun(), null);
  const run = createGauntlet({ day: gauntletDay("2026-01-05") });
  assert.equal(records.saveRun(run), true);
  const stored = records.loadRun();
  assert.equal(stored.day.key, "2026-01-05");
  assert.equal(stored.index, 0);
  assert.equal(stored.lives, STAKES.startLives);
  const finished = JSON.parse(session.map.get(ARENA_RECORDS.runKey));
  finished.outcome = "cleared";
  session.map.set(ARENA_RECORDS.runKey, JSON.stringify(finished));
  assert.equal(records.loadRun(), null);
  session.map.set(ARENA_RECORDS.runKey, "{broken");
  assert.equal(records.loadRun(), null);
  session.map.set(ARENA_RECORDS.runKey, JSON.stringify({ v: 1, day: { key: "2026-01-05", seed: 9, mutators: ["rush", "blackout"] }, index: 2, cleared: 2, score: 400, lives: 1, time: 100, outcome: null, carry: null }));
  const mid = records.loadRun();
  assert.equal(mid.index, 2);
  assert.equal(records.clearRun(), true);
  assert.equal(records.loadRun(), null);
  const silent = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); }, removeItem() { throw new Error("denied"); } };
  const denied = createArenaRecords({ storage: memoryStorage(), session: silent });
  assert.equal(denied.loadRun(), null);
  assert.equal(denied.saveRun(run), false);
  assert.equal(denied.clearRun(), false);
});

test("the chosen difficulty is kept in v2; saves without it read as standard", () => {
  const legacy = JSON.stringify({ v: 2, unlockedThrough: 3, stages: { 1: { stars: 2, bestScore: 10, bestTime: 20, medals: [], build: [] } }, seen: {}, loadout: LOADOUT.start, gauntlet: null, seeded: null });
  assert.equal(parseArenaRecords(legacy).difficulty, "normal");
  const storage = memoryStorage({ [ARENA_RECORDS.key]: legacy });
  const records = createArenaRecords({ storage });
  assert.equal(records.difficulty(), "normal");
  assert.equal(records.unlockedThrough, 3);
  assert.deepEqual(records.stage(1), { stars: 2, bestScore: 10, bestTime: 20, medals: [], build: [] });
  assert.equal(records.setDifficulty("easy"), "easy");
  assert.equal(JSON.parse(storage.map.get(ARENA_RECORDS.key)).difficulty, "easy");
  assert.equal(createArenaRecords({ storage }).difficulty(), "easy");
  assert.equal(records.snapshot().difficulty, "easy");
  assert.equal(records.setDifficulty("hard"), "easy", "an unknown choice changes nothing");
  assert.equal(records.setDifficulty("normal"), "normal");
  assert.equal(createArenaRecords({ storage }).difficulty(), "normal");
  const damaged = JSON.parse(legacy);
  damaged.difficulty = "nightmare";
  assert.equal(parseArenaRecords(JSON.stringify(damaged)).difficulty, "normal");
  assert.equal(createArenaRecords({ storage: memoryStorage() }).difficulty(), "normal");
  assert.equal(createArenaRecords({ storage: null }).setDifficulty("easy"), "easy");
});

test("the chosen quality is kept in v2; saves without it read as auto", () => {
  const legacy = JSON.stringify({ v: 2, unlockedThrough: 3, stages: {}, seen: {}, loadout: LOADOUT.start, difficulty: "easy", gauntlet: null, seeded: null });
  assert.equal(parseArenaRecords(legacy).quality, "auto");
  const storage = memoryStorage({ [ARENA_RECORDS.key]: legacy });
  const records = createArenaRecords({ storage });
  assert.equal(records.quality(), "auto");
  assert.equal(records.setQuality("low"), "low");
  assert.equal(JSON.parse(storage.map.get(ARENA_RECORDS.key)).quality, "low");
  assert.equal(JSON.parse(storage.map.get(ARENA_RECORDS.key)).difficulty, "easy");
  assert.equal(createArenaRecords({ storage }).quality(), "low");
  assert.equal(records.snapshot().quality, "low");
  assert.equal(records.setQuality("ultra"), "low", "an unknown choice changes nothing");
  assert.equal(records.setQuality("high"), "high");
  assert.equal(createArenaRecords({ storage }).quality(), "high");
  const damaged = JSON.parse(legacy);
  damaged.quality = "lite";
  assert.equal(parseArenaRecords(JSON.stringify(damaged)).quality, "auto");
  assert.equal(createArenaRecords({ storage: null }).setQuality("low"), "low");
});

test("what the quality monitor learns lives in session storage and never in the v2 record", () => {
  const storage = memoryStorage();
  const session = memoryStorage();
  const { qualityMemory } = createArenaRecords({ storage, session });
  assert.equal(qualityMemory.read(), null);
  const learned = { tier: "low", step: 1, settled: false, trail: [{ tier: "high", step: 0, pace: 33.3 }, { tier: "low", step: 0, pace: 33.4 }] };
  assert.equal(qualityMemory.write(learned), true);
  assert.deepEqual(session.writes, [ARENA_RECORDS.qualityKey]);
  assert.deepEqual(storage.writes.filter((key) => key === ARENA_RECORDS.qualityKey), []);
  assert.deepEqual(qualityMemory.read(), learned);
  assert.deepEqual(createArenaRecords({ storage, session }).qualityMemory.read(), learned);
  assert.equal(qualityMemory.write({ tier: "ultra", step: 0 }), false);
  assert.deepEqual(qualityMemory.read(), learned);
  session.map.set(ARENA_RECORDS.qualityKey, "{broken");
  assert.equal(qualityMemory.read(), null);
  session.map.set(ARENA_RECORDS.qualityKey, JSON.stringify({ tier: "low", step: 7 }));
  assert.equal(qualityMemory.read(), null);
  const silent = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); }, removeItem() { throw new Error("denied"); } };
  const denied = createArenaRecords({ storage: memoryStorage(), session: silent }).qualityMemory;
  assert.equal(denied.read(), null);
  assert.equal(denied.write(learned), false);
  const none = createArenaRecords({ storage: memoryStorage(), session: null }).qualityMemory;
  assert.equal(none.read(), null);
  assert.equal(none.write(learned), false);
});

test("a clear keeps the build for the next stage, a shorter replay never replaces it, and an old record has none", () => {
  const storage = memoryStorage();
  const records = createArenaRecords({ storage });
  const clear = { stars: 2, score: 10, time: 30 };
  assert.deepEqual(records.build(1), []);
  records.recordClear(1, { ...clear, build: ["mines", "ap-core", "nonsense", "wide-tracks", "wide-tracks"] });
  assert.deepEqual(records.build(2), ["mines", "ap-core", "wide-tracks"], "unknown and over-levelled cards are dropped");
  assert.deepEqual(records.build(1), [], "stage 1 always starts bare");
  records.recordClear(1, { ...clear, build: ["he-shells"] });
  assert.deepEqual(records.build(2), ["mines", "ap-core", "wide-tracks"]);
  records.recordClear(1, { ...clear, build: ["he-shells", "he-shells", "mines"] });
  assert.deepEqual(createArenaRecords({ storage }).build(2), ["he-shells", "he-shells", "mines"], "an equal build replaces it and survives a reload");
  assert.deepEqual(records.build(5), ["he-shells", "he-shells", "mines"], "a stage opened past a gap takes the nearest earlier build");
  const old = JSON.parse(storage.map.get(ARENA_RECORDS.key));
  delete old.stages["1"].build;
  const read = createArenaRecords({ storage: memoryStorage({ [ARENA_RECORDS.key]: JSON.stringify(old) }) });
  assert.deepEqual(read.build(2), []);
  assert.equal(read.stage(1).stars, 2);
});

test("each hull keeps its own experience across a reload, and an old record starts at rank 1 with the default paint", () => {
  const storage = memoryStorage();
  const records = createArenaRecords({ storage });
  assert.equal(records.service("scout").rank, 1);
  const paid = records.addService("scout", SERVICE.xp[2] + 3);
  assert.deepEqual([paid.gained, paid.before.rank, paid.after.rank], [SERVICE.xp[2] + 3, 1, 3]);
  assert.equal(records.addService("hovercraft", 50), null);
  assert.equal(records.addService("scout", NaN), null);
  const read = createArenaRecords({ storage });
  assert.equal(read.service("scout").xp, SERVICE.xp[2] + 3);
  assert.equal(read.service("vanguard").xp, 0);
  const old = JSON.parse(storage.map.get(ARENA_RECORDS.key));
  delete old.service;
  delete old.paint;
  const before = createArenaRecords({ storage: memoryStorage({ [ARENA_RECORDS.key]: JSON.stringify(old) }) });
  assert.deepEqual([before.service("scout").rank, before.paint()], [1, "gold"]);
  const damaged = parseArenaRecords(JSON.stringify({ ...old, service: { scout: -4, vanguard: "9", bastion: 12.7, tank: 5 }, paint: "plaid" }));
  assert.deepEqual([damaged.service, damaged.paint], [{ bastion: 12 }, "gold"]);
});

test("stars, medals, hidden goals and rank each open their paints, and the pick survives a reload", () => {
  const storage = memoryStorage();
  const records = createArenaRecords({ storage });
  assert.deepEqual(records.paints(), ["gold"]);
  assert.equal(records.setPaint("porcelain"), "gold", "a locked paint is refused");
  const secrets = ARENA_REGISTRY.map(({ stage }) => stage.medals.find((medal) => medal.secret === true).id);
  for (const level of [1, 2, 3]) records.recordClear(level, { stars: 3, score: 10, time: 30, medals: [secrets[level - 1]] });
  assert.deepEqual(records.paints(), ["gold", "porcelain", "neon"]);
  assert.equal(records.setPaint("neon"), "neon");
  assert.equal(createArenaRecords({ storage }).paint(), "neon");
  records.addService("bastion", SERVICE.xp[4]);
  assert.ok(records.paints().includes("sunset"));
  assert.ok(!records.paints().includes("monarch"));
  assert.equal(createArenaRecords({ storage: memoryStorage(), search: "?unlock=all" }).paints().length, 8);
});
