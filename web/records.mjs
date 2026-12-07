import { SCREENS } from "../slice/screens.mjs";
import { STAGES } from "../slice/stage-layouts.mjs";
import { hasDirectStageQuery } from "./continue-flow.mjs";

export const RECORDS_VERSION = 1;
export const RECORDS_KEY = "3dbattlecity:records:v1";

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

function isStageLevel(level) {
  return Number.isInteger(level) && level >= 1 && level <= STAGES.length;
}

function isAmount(value) {
  return Number.isFinite(value) && value >= 0;
}

function sanitizeSeen(value) {
  if (!isPlainObject(value)) return {};
  const seen = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key.length > 0 && key.length <= 64 && entry === true) seen[key] = true;
  }
  return seen;
}

function seededRecords(checkpoint) {
  let unlockedThrough = 1;
  if (checkpoint && isStageLevel(checkpoint.level)) {
    const cleared = checkpoint.screen === SCREENS.levelComplete ? 1 : 0;
    unlockedThrough = Math.min(STAGES.length, checkpoint.level + cleared);
  }
  return { v: RECORDS_VERSION, unlockedThrough, stages: {}, seen: {} };
}

function parseRecords(raw) {
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (
    !isPlainObject(value)
    || value.v !== RECORDS_VERSION
    || !isStageLevel(value.unlockedThrough)
    || !isPlainObject(value.stages)
  ) {
    return null;
  }
  const stages = {};
  for (const [key, entry] of Object.entries(value.stages)) {
    if (
      isStageLevel(Number(key))
      && isPlainObject(entry)
      && isAmount(entry.bestScore)
      && isAmount(entry.bestTime)
      && [1, 2, 3].includes(entry.stars)
    ) {
      stages[key] = { bestScore: entry.bestScore, bestTime: entry.bestTime, stars: entry.stars };
    }
  }
  return {
    v: RECORDS_VERSION,
    unlockedThrough: value.unlockedThrough,
    stages,
    seen: sanitizeSeen(value.seen),
  };
}

export function createRecords(options = {}) {
  const key = options.key ?? RECORDS_KEY;
  const search = options.search ?? "";
  const storage = options.storage !== undefined ? options.storage : defaultStorage();
  const unlockAll = new URLSearchParams(search).get("unlock") === "all";
  const writable = !hasDirectStageQuery(search);

  function read() {
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  function write() {
    if (!writable) return false;
    try {
      if (!storage) return false;
      storage.setItem(key, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  const raw = read();
  const parsed = raw === null ? null : parseRecords(raw);
  const data = parsed ?? seededRecords(options.checkpoint ?? null);
  if (parsed === null) write();

  function stage(level) {
    const entry = data.stages[level];
    return entry ? { ...entry } : null;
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

  let lastClear = null;

  function observe(campaign, events = []) {
    const cleared = events.find((event) => event.type === "level-complete");
    if (!cleared || !writable) return false;
    const level = campaign.level;
    const score = campaign.state.stats.stageScore;
    const previous = data.stages[level];
    lastClear = {
      slice: campaign.slice,
      newBestScore: previous !== undefined && score > previous.bestScore,
      newBestTime: previous !== undefined && cleared.timeSeconds < previous.bestTime,
    };
    data.stages[level] = {
      bestScore: Math.max(score, previous?.bestScore ?? 0),
      bestTime: Math.min(cleared.timeSeconds, previous?.bestTime ?? cleared.timeSeconds),
      stars: Math.max(cleared.stars, previous?.stars ?? 0),
    };
    data.unlockedThrough = Math.max(data.unlockedThrough, Math.min(STAGES.length, level + 1));
    write();
    return true;
  }

  return {
    observe,
    stage,
    seen,
    markSeen,
    get lastClear() {
      return lastClear;
    },
    get unlockedThrough() {
      return unlockAll ? STAGES.length : data.unlockedThrough;
    },
    snapshot: () => ({
      key,
      unlockedThrough: unlockAll ? STAGES.length : data.unlockedThrough,
      stages: Object.fromEntries(Object.keys(data.stages).map((level) => [level, stage(level)])),
      seen: { ...data.seen },
    }),
  };
}
