import assert from "node:assert/strict";
import test from "node:test";

import { ARENA_RECORDS, CHAPTER_SEEN, createArenaRecords, migrateRecords, parseArenaRecords } from "./arena/records.mjs";
import { createGauntlet, gauntletDay } from "../slice/gauntlet.mjs";
import { STAKES } from "../slice/stakes.mjs";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { TEN_STAGES, withNewStages } from "../slice/fixtures/ten-stages.mjs";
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

const V2 = JSON.stringify({
  v: 2,
  unlockedThrough: 4,
  stages: {
    1: { stars: 3, bestScore: 11100, bestTime: 52.35, medals: [], build: ["tuned-engine", "bank-shot", "side-skirts"] },
    2: { stars: 3, bestScore: 28500, bestTime: 94.967, medals: ["roof-shot", "rear-lane", "untouched-convoy", "hijack"], build: ["tuned-engine", "bank-shot", "side-skirts", "reactive-plate", "bank-shot"] },
    3: { stars: 3, bestScore: 31100, bestTime: 55.85, medals: ["under-the-shells"], build: ["tuned-engine", "bank-shot", "side-skirts", "reactive-plate", "bank-shot", "bank-shot", "he-shells", "wide-tracks"] },
  },
  seen: { aim: true, "unit-basic": true, drive: true },
  loadout: { hull: "scout", gun: "autocannon", drone: "gun", support: "air" },
  difficulty: "easy",
  quality: "medium",
  service: { vanguard: 707 },
  paint: "porcelain",
  gauntlet: { day: "2026-01-04", cleared: 7, score: 9000, time: 500, mutators: ["rush", "blackout"] },
  seeded: null,
});

const EMPTY_V2 = JSON.stringify({ v: 2, unlockedThrough: 1, stages: {}, seen: {}, loadout: LOADOUT.start, gauntlet: null, seeded: null });

function widerRegistry() {
  return withNewStages(TEN_STAGES, 2, { ...TEN_STAGES[1], stage: { ...TEN_STAGES[1].stage, medals: [] } });
}

test("a v2 save moves to stage ids with every star, medal, build, rank, purchase, choice and expedition record", () => {
  const storage = memoryStorage({ [ARENA_RECORDS.v2Key]: V2 });
  const records = createArenaRecords({ storage, registry: TEN_STAGES });
  const old = JSON.parse(V2);
  const kept = JSON.parse(storage.map.get(ARENA_RECORDS.key));
  assert.equal(kept.v, 3);
  assert.equal(kept.seeded, "v2");
  assert.deepEqual(kept.passed, ["stage-01", "stage-02", "stage-03"]);
  assert.deepEqual(kept.stages, { "stage-01": old.stages["1"], "stage-02": old.stages["2"], "stage-03": old.stages["3"] });
  for (const field of ["seen", "loadout", "difficulty", "quality", "service", "paint", "gauntlet"]) assert.deepEqual(kept[field], old[field], field);
  assert.deepEqual([records.stars(), records.medals(), records.paint(), records.service("vanguard").xp], [9, 5, "porcelain", 707]);
  assert.deepEqual([records.story().entry.stage.id, records.story().started], ["stage-04", true]);
  assert.equal(storage.map.get(ARENA_RECORDS.v2Key), V2, "the v2 key is byte-for-byte unchanged");
  assert.deepEqual([...new Set(storage.writes)], [ARENA_RECORDS.key]);
});

test("moving an old save twice gives the same record, and a moved save is never read from the old key again", () => {
  assert.deepEqual(migrateRecords({ v2: V2, v1: V1 }), migrateRecords({ v2: V2, v1: V1 }));
  const storage = memoryStorage({ [ARENA_RECORDS.v2Key]: V2 });
  createArenaRecords({ storage }).recordClear("stage-04", { stars: 2, score: 50, time: 60 });
  const before = storage.map.get(ARENA_RECORDS.key);
  const again = createArenaRecords({ storage });
  assert.equal(storage.map.get(ARENA_RECORDS.key), before);
  assert.deepEqual(again.passed(), ["stage-01", "stage-02", "stage-03", "stage-04"]);
  const damaged = memoryStorage({ [ARENA_RECORDS.key]: "{broken", [ARENA_RECORDS.v2Key]: V2, [ARENA_RECORDS.v1Key]: V1 });
  assert.equal(createArenaRecords({ storage: damaged }).stars(), 9);
});

test("an old save that opened a stage without a record keeps it passed", () => {
  const storage = memoryStorage({ [ARENA_RECORDS.v2Key]: JSON.stringify({ ...JSON.parse(V2), unlockedThrough: 6 }) });
  const records = createArenaRecords({ storage, registry: TEN_STAGES });
  assert.deepEqual(records.passed(), ["stage-01", "stage-02", "stage-03", "stage-04", "stage-05"]);
  assert.equal(records.story().entry.stage.id, "stage-06");
});

test("a stage put in the middle moves the numbers and no record", () => {
  const registry = widerRegistry();
  assert.equal(registry.length, TEN_STAGES.length + 1);
  assert.deepEqual(registry.slice(0, 4).map((entry) => [entry.number, entry.stage.id]), [[1, "stage-01"], [2, "stage-02"], [3, "stage-new"], [4, "stage-03"]]);
  assert.equal(registry[3].title, `第四关 · ${TEN_STAGES[2].name}`);
  for (const [name, source] of [["an old save", ARENA_RECORDS.v2Key], ["a moved save", ARENA_RECORDS.key]]) {
    const first = memoryStorage({ [ARENA_RECORDS.v2Key]: V2 });
    createArenaRecords({ storage: first });
    const storage = memoryStorage({ [source]: first.map.get(source) });
    const records = createArenaRecords({ storage, registry });
    const old = JSON.parse(V2);
    assert.deepEqual(records.stage("stage-03"), old.stages["3"], name);
    assert.equal(records.stage("stage-new"), null, name);
    assert.deepEqual([records.stars(), records.medals()], [9, 5], name);
    assert.deepEqual(records.passed(), ["stage-01", "stage-02", "stage-03"], name);
    assert.equal(records.story().entry.stage.id, "stage-new", `${name}: the story leads to the first stage not passed`);
    records.recordClear("stage-new", { stars: 1, score: 1, time: 1, build: ["mines"] });
    assert.equal(records.story().entry.stage.id, "stage-04", name);
    assert.deepEqual(records.build("stage-03"), ["mines"], name);
  }
});

test("new stages behind the farthest one: the story leads to them, and the player can go on from the farthest and come back", () => {
  const registry = withNewStages(TEN_STAGES, 2, TEN_STAGES[1], 2);
  const storage = memoryStorage({ [ARENA_RECORDS.v2Key]: JSON.stringify({ ...JSON.parse(V2), unlockedThrough: 9 }) });
  const open = () => createArenaRecords({ storage, registry });
  const at = (records) => [records.story().entry?.stage.id ?? null, records.story().other?.entry.stage.id ?? null, records.story().other?.ahead ?? null];
  const records = open();
  const { passed, stages } = records.snapshot();
  assert.deepEqual(at(records), ["stage-new-0", "stage-09", true]);
  assert.equal(records.switchStory(), true);
  assert.deepEqual(at(open()), ["stage-09", "stage-new-0", false], "the choice survives a reload");
  assert.deepEqual([records.snapshot().passed, records.snapshot().stages], [passed, stages], "the choice changes no record");
  records.recordClear("stage-09", { stars: 1, score: 1, time: 1 });
  assert.deepEqual(at(records), ["stage-10", "stage-new-0", false]);
  records.switchStory();
  assert.deepEqual(at(records), ["stage-new-0", "stage-10", true]);
  records.recordClear("stage-new-0", { stars: 1, score: 1, time: 1 });
  records.recordClear("stage-new-1", { stars: 1, score: 1, time: 1 });
  assert.deepEqual(at(records), ["stage-10", null, null], "past the new stages the story skips what was passed");
  assert.equal(records.switchStory(), false);
  records.recordClear("stage-10", { stars: 1, score: 1, time: 1 });
  assert.deepEqual(at(records), [null, null, null]);
  records.restartStory();
  assert.deepEqual(at(records), ["stage-01", null, null]);
});

test("a player who had finished the old story keeps the expedition and is led to the new stages", () => {
  const registry = widerRegistry();
  const storage = memoryStorage({ [ARENA_RECORDS.v2Key]: JSON.stringify({ ...JSON.parse(V2), unlockedThrough: 10, stages: { ...JSON.parse(V2).stages, 10: { stars: 1, bestScore: 1, bestTime: 1, medals: [], build: [] } } }) });
  const records = createArenaRecords({ storage, registry });
  assert.equal(records.gauntlet().unlocked, true);
  assert.deepEqual([records.story().entry.stage.id, records.story().other], ["stage-new", null]);
  records.recordClear("stage-new", { stars: 1, score: 1, time: 1 });
  assert.equal(records.story().entry, null);
});

test("the expedition opens on the last stage of the registry, whatever its number", () => {
  const registry = widerRegistry();
  const records = createArenaRecords({ storage: memoryStorage(), registry });
  assert.equal(records.gauntlet().unlocked, false);
  records.recordClear("stage-10", { stars: 1, score: 1, time: 1 });
  assert.equal(records.gauntlet().unlocked, true);
  assert.deepEqual(records.recordGauntlet({ day: "2026-01-09", cleared: 11, score: 1, time: 1, mutators: [] }), { newBest: true });
  assert.equal(records.recordGauntlet({ day: "2026-01-09", cleared: 12, score: 1, time: 1, mutators: [] }), null);
});

test("the story runs from the first stage to the last and can start again without losing a record", () => {
  const storage = memoryStorage();
  const records = createArenaRecords({ storage });
  assert.deepEqual([records.story().entry.stage.id, records.story().started], ["stage-01", false]);
  assert.equal(records.markSeen(`${CHAPTER_SEEN}old-town`), true);
  assert.equal(records.markSeen("drive"), true);
  for (const { stage } of ARENA_REGISTRY) {
    assert.equal(records.story().entry.stage.id, stage.id);
    records.recordClear(stage.id, { stars: 2, score: 100, time: 50, medals: [stage.medals[0].id] });
  }
  assert.equal(records.story().entry, null);
  records.setDifficulty("easy");
  const kept = records.snapshot().stages;
  records.restartStory();
  const again = createArenaRecords({ storage });
  assert.deepEqual([again.story().entry.stage.id, again.story().started], ["stage-01", true]);
  assert.deepEqual(again.snapshot().stages, kept);
  assert.equal(again.passed().length, ARENA_REGISTRY.length);
  assert.deepEqual([again.seen(`${CHAPTER_SEEN}old-town`), again.seen("drive")], [false, true], "chapter cards show again, hints do not");
  again.recordClear("stage-05", { stars: 1, score: 1, time: 90 });
  assert.equal(again.story().entry.stage.id, "stage-01", "a replayed stage does not move the story");
  again.recordClear("stage-01", { stars: 1, score: 1, time: 90 });
  assert.equal(createArenaRecords({ storage }).story().entry.stage.id, ARENA_REGISTRY[1].stage.id);
  assert.equal(again.stage("stage-01").stars, 2);
  for (const { stage } of ARENA_REGISTRY.slice(1)) again.recordClear(stage.id, { stars: 1, score: 1, time: 90 });
  assert.equal(again.story().entry, null);
});

test("a v1 record with stars seeds v3 once: passed stages and stars carry, best score and time start empty, hints restart", () => {
  const storage = memoryStorage({ [ARENA_RECORDS.v1Key]: V1 });
  const records = createArenaRecords({ storage });
  const kept = JSON.parse(storage.map.get(ARENA_RECORDS.key));
  assert.equal(kept.v, 3);
  assert.equal(kept.seeded, "v1");
  assert.deepEqual(kept.passed, ["stage-01", "stage-02", "stage-03"]);
  assert.deepEqual(kept.stages["stage-01"], { stars: 3, bestScore: null, bestTime: null, medals: [], build: [] });
  assert.deepEqual(kept.stages["stage-02"], { stars: 2, bestScore: null, bestTime: null, medals: [], build: [] });
  assert.deepEqual(kept.seen, {});
  assert.deepEqual(kept.loadout, LOADOUT.start);
  assert.equal(kept.gauntlet, null);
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
  assert.deepEqual(again.passed(), ["stage-01", "stage-02", "stage-03"]);
  assert.equal(storage.map.get(ARENA_RECORDS.key), before);
  assert.equal(storage.writes.length, writes, "a valid record is not rewritten on load");
  assert.equal(storage.map.get(ARENA_RECORDS.v1Key), later);
});

test("without an old record the record starts empty, and a damaged one is seeded from v1 again", () => {
  const fresh = memoryStorage();
  const records = createArenaRecords({ storage: fresh });
  assert.equal(records.stars(), 0);
  assert.equal(JSON.parse(fresh.map.get(ARENA_RECORDS.key)).seeded, null);
  assert.equal(fresh.map.has(ARENA_RECORDS.v1Key), false);
  const damaged = memoryStorage({ [ARENA_RECORDS.v1Key]: V1, [ARENA_RECORDS.key]: "{broken" });
  assert.equal(createArenaRecords({ storage: damaged }).stars(), 6);
});

test("a clear writes the stage's stars, best score and best time by stage id and never touches v1", () => {
  const storage = memoryStorage({ [ARENA_RECORDS.v1Key]: V1 });
  const records = createArenaRecords({ storage, registry: TEN_STAGES });
  assert.deepEqual(records.recordClear("stage-01", { stars: 2, score: 4000, time: 70 }), { newBestScore: false, newBestTime: false });
  assert.deepEqual(records.stage("stage-01"), { stars: 3, bestScore: 4000, bestTime: 70, medals: [], build: [] });
  assert.deepEqual(records.recordClear("stage-01", { stars: 3, score: 4500, time: 65 }), { newBestScore: true, newBestTime: true });
  assert.deepEqual(records.recordClear("stage-05", { stars: 1, score: 800, time: 200 }), { newBestScore: false, newBestTime: false });
  assert.deepEqual(records.passed(), ["stage-01", "stage-02", "stage-03", "stage-05"]);
  assert.equal(records.story().entry.stage.id, "stage-04");
  const kept = parseArenaRecords(storage.map.get(ARENA_RECORDS.key));
  assert.deepEqual(kept.stages["stage-01"], { stars: 3, bestScore: 4500, bestTime: 65, medals: [], build: [] });
  assert.equal(kept.stages["stage-05"].stars, 1);
  assert.equal(records.stars(), 3 + 2 + 1 + 1);
  assert.equal(storage.map.get(ARENA_RECORDS.v1Key), V1);
  assert.equal(records.recordClear("stage-11", { stars: 3, score: 1, time: 1 }), null);
});

test("the chosen loadout is kept, and a choice the stars do not buy falls back to the start", () => {
  const storage = memoryStorage({ [ARENA_RECORDS.v1Key]: V1 });
  const records = createArenaRecords({ storage });
  assert.ok(records.stars() >= UNLOCKS.gun.autocannon.stars && records.stars() < UNLOCKS.hull.bastion.stars);
  assert.deepEqual(records.setLoadout({ hull: "bastion", gun: "autocannon", drone: "laser", support: "smoke" }), { hull: "vanguard", gun: "autocannon", drone: "gun", support: "missiles" }, "smoke is gone: an old choice becomes missiles");
  assert.deepEqual(createArenaRecords({ storage }).loadout(), { hull: "vanguard", gun: "autocannon", drone: "gun", support: "missiles", companion: "sparrow" }, "the first friend comes along once she is there");
  const all = createArenaRecords({ storage, search: "?stage=1&unlock=all" });
  assert.deepEqual(all.setLoadout({ hull: "bastion", gun: "railgun", drone: "micro", support: "air" }), { hull: "bastion", gun: "railgun", drone: "micro", support: "air" });
  assert.deepEqual(createArenaRecords({ storage }).loadout(), { hull: "vanguard", gun: "cannon", drone: "gun", support: "air", companion: "sparrow" }, "the unlock-all view does not buy what the stars do not");
});

test("the turret comes with 扳手, and a record that already held it keeps it", () => {
  const passing = (passed, loadout = LOADOUT.start) => JSON.stringify({ v: 3, passed, stages: {}, loadout });
  const load = (raw) => createArenaRecords({ storage: memoryStorage({ [ARENA_RECORDS.key]: raw }) });
  const kit = { ...LOADOUT.start, support: "turret" };
  const early = load(passing(["stage-01", "stage-02"]));
  assert.equal(early.setLoadout(kit).support, LOADOUT.start.support);
  assert.equal(load(passing(["stage-01", "stage-02", "south-gate", "twin-towers", "ring-line"])).setLoadout(kit).support, "turret");
  const kept = load(passing(["stage-01", "stage-02"], kit));
  assert.equal(kept.loadout().support, "turret");
  assert.equal(kept.setLoadout({ ...kit, support: "air" }).support, "air");
  assert.equal(kept.setLoadout(kit).support, "turret", "it can be put away and taken again");
});

test("records survive a storage that throws", () => {
  const broken = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };
  const records = createArenaRecords({ storage: broken });
  assert.equal(records.stars(), 0);
  assert.deepEqual(records.recordClear("stage-01", { stars: 2, score: 10, time: 30 }), { newBestScore: false, newBestTime: false });
  assert.equal(records.stars(), 2);
  assert.deepEqual(createArenaRecords({ storage: null }).loadout(), LOADOUT.start);
});

test("the gauntlet entry unlocks once the last stage is cleared and the best run is kept", () => {
  const storage = memoryStorage();
  const records = createArenaRecords({ storage });
  assert.deepEqual(records.gauntlet(), { unlocked: false, best: null });
  records.recordClear(ARENA_REGISTRY.at(-1).stage.id, { stars: 1, score: 100, time: 10 });
  assert.equal(records.gauntlet().unlocked, true);
  const run = { day: "2026-01-05", cleared: 7, score: 9000, time: 500, mutators: ["rush", "blackout"] };
  assert.deepEqual(records.recordGauntlet(run), { newBest: true });
  assert.deepEqual(records.gauntlet().best, run);
  assert.deepEqual(records.recordGauntlet({ day: "2026-01-06", cleared: 4, score: 99999, time: 10, mutators: ["mirror"] }), { newBest: false });
  assert.deepEqual(records.recordGauntlet({ day: "2026-01-06", cleared: 7, score: 9500, time: 600, mutators: ["mirror"] }), { newBest: true });
  assert.deepEqual(records.recordGauntlet({ day: "2026-01-07", cleared: 7, score: 9500, time: 550, mutators: [] }), { newBest: true });
  assert.deepEqual(records.recordGauntlet({ day: "2026-01-08", cleared: 7, score: 9500, time: 999, mutators: [] }), { newBest: false });
  assert.deepEqual(records.recordGauntlet({ day: "2026-01-09", cleared: ARENA_REGISTRY.length, score: 1, time: 9999, mutators: [] }), { newBest: true });
  const again = createArenaRecords({ storage });
  assert.equal(again.gauntlet().best.day, "2026-01-09");
  assert.equal(again.gauntlet().best.cleared, ARENA_REGISTRY.length);
  assert.equal(again.recordGauntlet({ day: "", cleared: 1, score: 1, time: 1, mutators: [] }), null);
  assert.equal(again.recordGauntlet({ day: "2026-01-10", cleared: ARENA_REGISTRY.length + 1, score: 1, time: 1, mutators: [] }), null);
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

test("the chosen difficulty is kept; saves without it read as standard", () => {
  const legacy = JSON.stringify({ ...JSON.parse(EMPTY_V2), unlockedThrough: 3, stages: { 1: { stars: 2, bestScore: 10, bestTime: 20, medals: [], build: [] } } });
  assert.equal(migrateRecords({ v2: legacy }).difficulty, "normal");
  const storage = memoryStorage({ [ARENA_RECORDS.v2Key]: legacy });
  const records = createArenaRecords({ storage });
  assert.equal(records.difficulty(), "normal");
  assert.deepEqual(records.passed(), ["stage-01", "stage-02"]);
  assert.deepEqual(records.stage("stage-01"), { stars: 2, bestScore: 10, bestTime: 20, medals: [], build: [] });
  assert.equal(records.setDifficulty("easy"), "easy");
  assert.equal(JSON.parse(storage.map.get(ARENA_RECORDS.key)).difficulty, "easy");
  assert.equal(createArenaRecords({ storage }).difficulty(), "easy");
  assert.equal(records.snapshot().difficulty, "easy");
  assert.equal(records.setDifficulty("hard"), "easy", "an unknown choice changes nothing");
  assert.equal(records.setDifficulty("normal"), "normal");
  assert.equal(createArenaRecords({ storage }).difficulty(), "normal");
  const damaged = JSON.parse(legacy);
  damaged.difficulty = "nightmare";
  assert.equal(migrateRecords({ v2: JSON.stringify(damaged) }).difficulty, "normal");
  assert.equal(createArenaRecords({ storage: memoryStorage() }).difficulty(), "normal");
  assert.equal(createArenaRecords({ storage: null }).setDifficulty("easy"), "easy");
});

test("the chosen quality is kept; saves without it read as auto", () => {
  const legacy = JSON.stringify({ ...JSON.parse(EMPTY_V2), difficulty: "easy" });
  assert.equal(migrateRecords({ v2: legacy }).quality, "auto");
  const storage = memoryStorage({ [ARENA_RECORDS.v2Key]: legacy });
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
  assert.equal(migrateRecords({ v2: JSON.stringify(damaged) }).quality, "auto");
  assert.equal(createArenaRecords({ storage: null }).setQuality("low"), "low");
});

test("what the quality monitor learns lives in session storage and never in the record", () => {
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
  assert.deepEqual(records.build("stage-01"), []);
  records.recordClear("stage-01", { ...clear, build: ["mines", "ap-core", "nonsense", "wide-tracks", "wide-tracks"] });
  assert.deepEqual(records.build("stage-02"), ["mines", "ap-core", "wide-tracks"], "unknown and over-levelled cards are dropped");
  assert.deepEqual(records.build("stage-01"), [], "stage 1 always starts bare");
  records.recordClear("stage-01", { ...clear, build: ["he-shells"] });
  assert.deepEqual(records.build("stage-02"), ["mines", "ap-core", "wide-tracks"]);
  records.recordClear("stage-01", { ...clear, build: ["he-shells", "he-shells", "mines"] });
  assert.deepEqual(createArenaRecords({ storage }).build("stage-02"), ["he-shells", "he-shells", "mines"], "an equal build replaces it and survives a reload");
  assert.deepEqual(records.build("stage-05"), ["he-shells", "he-shells", "mines"], "a stage opened past a gap takes the nearest earlier build");
  const old = JSON.parse(storage.map.get(ARENA_RECORDS.key));
  delete old.stages["stage-01"].build;
  const read = createArenaRecords({ storage: memoryStorage({ [ARENA_RECORDS.key]: JSON.stringify(old) }) });
  assert.deepEqual(read.build("stage-02"), []);
  assert.equal(read.stage("stage-01").stars, 2);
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
  const secrets = TEN_STAGES.map(({ stage }) => stage.medals.find((medal) => medal.secret === true).id);
  for (const level of [1, 2, 3]) records.recordClear(`stage-0${level}`, { stars: 3, score: 10, time: 30, medals: [secrets[level - 1]] });
  assert.deepEqual(records.paints(), ["gold", "porcelain", "neon"]);
  assert.equal(records.setPaint("neon"), "neon");
  assert.equal(createArenaRecords({ storage }).paint(), "neon");
  records.addService("bastion", SERVICE.xp[4]);
  assert.ok(records.paints().includes("sunset"));
  assert.ok(!records.paints().includes("monarch"));
  assert.equal(createArenaRecords({ storage: memoryStorage(), search: "?unlock=all" }).paints().length, 8);
});
