import { normalizeLoadout } from "../../slice/loadout.mjs";
import { LOADOUT } from "../../slice/tuning.mjs";

export const ARENA_RECORDS = Object.freeze({
  key: "3dbattlecity:records:v2",
  v1Key: "3dbattlecity:records:v1",
  version: 2,
  stages: 10,
});

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isStage(level) {
  return Number.isInteger(level) && level >= 1 && level <= ARENA_RECORDS.stages;
}

function isAmount(value) {
  return Number.isFinite(value) && value >= 0;
}

function emptyRecords() {
  return { v: ARENA_RECORDS.version, unlockedThrough: 1, stages: {}, seen: {}, loadout: { ...LOADOUT.start }, gauntlet: null, seeded: null };
}

function stageEntry(stars, bestScore = null, bestTime = null, medals = []) {
  return { stars, bestScore, bestTime, medals };
}

export function seedFromV1(raw) {
  const out = emptyRecords();
  let value = null;
  try {
    value = raw === null || raw === undefined ? null : JSON.parse(raw);
  } catch {
    value = null;
  }
  if (!isPlainObject(value) || value.v !== 1) return out;
  out.seeded = "v1";
  if (isStage(value.unlockedThrough)) out.unlockedThrough = value.unlockedThrough;
  if (isPlainObject(value.stages)) {
    for (const [key, entry] of Object.entries(value.stages)) {
      if (isStage(Number(key)) && isPlainObject(entry) && [1, 2, 3].includes(entry.stars)) out.stages[key] = stageEntry(entry.stars);
    }
  }
  return out;
}

export function parseArenaRecords(raw) {
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainObject(value) || value.v !== ARENA_RECORDS.version || !isStage(value.unlockedThrough) || !isPlainObject(value.stages)) return null;
  const stages = {};
  for (const [key, entry] of Object.entries(value.stages)) {
    if (!isStage(Number(key)) || !isPlainObject(entry) || ![1, 2, 3].includes(entry.stars)) continue;
    const bestScore = isAmount(entry.bestScore) ? entry.bestScore : null;
    const bestTime = isAmount(entry.bestTime) ? entry.bestTime : null;
    const medals = Array.isArray(entry.medals) ? entry.medals.filter((m) => typeof m === "string" && m.length > 0 && m.length <= 64) : [];
    stages[key] = stageEntry(entry.stars, bestScore, bestTime, medals);
  }
  const seen = {};
  if (isPlainObject(value.seen)) {
    for (const [key, entry] of Object.entries(value.seen)) if (key.length > 0 && key.length <= 64 && entry === true) seen[key] = true;
  }
  return {
    v: ARENA_RECORDS.version,
    unlockedThrough: value.unlockedThrough,
    stages,
    seen,
    loadout: normalizeLoadout(value.loadout),
    gauntlet: isPlainObject(value.gauntlet) ? value.gauntlet : null,
    seeded: value.seeded === "v1" ? "v1" : null,
  };
}

export function starTotal(stages) {
  return Object.values(stages).reduce((sum, entry) => sum + entry.stars, 0);
}

export function medalTotal(stages) {
  const ids = new Set();
  for (const entry of Object.values(stages)) for (const id of entry.medals ?? []) ids.add(id);
  return ids.size;
}

export function createArenaRecords({ storage = defaultStorage(), search = "" } = {}) {
  const unlockAll = new URLSearchParams(search).get("unlock") === "all";

  function read(key) {
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  function write() {
    try {
      if (!storage) return false;
      storage.setItem(ARENA_RECORDS.key, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  const raw = read(ARENA_RECORDS.key);
  const parsed = raw === null ? null : parseArenaRecords(raw);
  const data = parsed ?? seedFromV1(read(ARENA_RECORDS.v1Key));
  if (parsed === null) write();

  function stars() {
    return unlockAll ? Infinity : starTotal(data.stages);
  }

  function medals() {
    return unlockAll ? Infinity : medalTotal(data.stages);
  }

  function loadout() {
    return normalizeLoadout(data.loadout, { stars: stars() });
  }

  function setLoadout(next) {
    const clean = normalizeLoadout(next, { stars: stars() });
    data.loadout = clean;
    write();
    return clean;
  }

  function stage(level) {
    const entry = data.stages[level];
    return entry ? { ...entry, medals: [...entry.medals] } : null;
  }

  function seen(id) {
    return typeof id === "string" && data.seen[id] === true;
  }

  function markSeen(id) {
    if (typeof id !== "string" || id.length === 0 || id.length > 64) return false;
    if (data.seen[id] === true) return false;
    data.seen[id] = true;
    write();
    return true;
  }

  function recordClear(level, { stars: earned, score, time, medals: earnedMedals = [] }) {
    if (!isStage(level) || ![1, 2, 3].includes(earned)) return null;
    const previous = data.stages[level] ?? null;
    const best = {
      newBestScore: previous !== null && previous.bestScore !== null && score > previous.bestScore,
      newBestTime: previous !== null && previous.bestTime !== null && time < previous.bestTime,
    };
    const merged = [...(previous?.medals ?? [])];
    for (const id of earnedMedals) {
      if (typeof id === "string" && id.length > 0 && id.length <= 64 && !merged.includes(id)) merged.push(id);
    }
    data.stages[level] = stageEntry(
      Math.max(earned, previous?.stars ?? 0),
      Math.max(score, previous?.bestScore ?? 0),
      Math.min(time, previous?.bestTime ?? time),
      merged,
    );
    data.unlockedThrough = Math.max(data.unlockedThrough, Math.min(ARENA_RECORDS.stages, level + 1));
    write();
    return best;
  }

  return {
    stars,
    medals,
    loadout,
    setLoadout,
    stage,
    seen,
    markSeen,
    recordClear,
    get unlockedThrough() {
      return unlockAll ? ARENA_RECORDS.stages : data.unlockedThrough;
    },
    snapshot: () => ({
      key: ARENA_RECORDS.key,
      seeded: data.seeded,
      unlockedThrough: data.unlockedThrough,
      stars: starTotal(data.stages),
      loadout: { ...data.loadout },
      stages: Object.fromEntries(Object.keys(data.stages).map((level) => [level, stage(level)])),
    }),
  };
}
