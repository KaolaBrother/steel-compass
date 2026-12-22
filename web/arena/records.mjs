import { ARENA_REGISTRY } from "../../slice/arenas/registry.mjs";
import { LOADOUT_CHOICES, normalizeLoadout } from "../../slice/loadout.mjs";
import { parseGauntlet, serializeGauntlet } from "../../slice/gauntlet.mjs";
import { serviceRank } from "../../slice/service.mjs";
import { DIFFICULTY, LOADOUT, difficultyKey } from "../../slice/tuning.mjs";
import { normalizeBuild } from "../../slice/upgrades.mjs";
import { QUALITY_SETTINGS, qualitySetting, rememberedQuality } from "../quality.mjs";
import { PAINT_START, openPaints, paintById } from "./paints.mjs";

export const ARENA_RECORDS = Object.freeze({
  key: "3dbattlecity:records:v2",
  v1Key: "3dbattlecity:records:v1",
  runKey: "3dbattlecity:gauntlet:run",
  qualityKey: "3dbattlecity:quality:session",
  version: 2,
  stages: 10,
});

const HULLS = Object.freeze(LOADOUT_CHOICES.hull.map((choice) => choice.id));
const SECRET_MEDALS = new Set(ARENA_REGISTRY.flatMap((entry) => (entry.stage.medals ?? []).filter((medal) => medal.secret === true).map((medal) => medal.id)));

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function defaultSession() {
  try {
    return globalThis.sessionStorage ?? null;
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
  return { v: ARENA_RECORDS.version, unlockedThrough: 1, stages: {}, seen: {}, loadout: { ...LOADOUT.start }, difficulty: DIFFICULTY.default, quality: QUALITY_SETTINGS[0], service: {}, paint: PAINT_START, gauntlet: null, seeded: null };
}

function stageEntry(stars, bestScore = null, bestTime = null, medals = [], build = []) {
  return { stars, bestScore, bestTime, medals, build };
}

function gauntletEntry({ day, cleared, score, time, mutators }) {
  return { day, cleared, score, time, mutators: [...mutators] };
}

function isGauntletRun(value) {
  return (
    isPlainObject(value) &&
    typeof value.day === "string" &&
    value.day.length > 0 &&
    value.day.length <= 24 &&
    Number.isInteger(value.cleared) &&
    value.cleared >= 0 &&
    value.cleared <= ARENA_RECORDS.stages &&
    isAmount(value.score) &&
    isAmount(value.time) &&
    Array.isArray(value.mutators) &&
    value.mutators.every((id) => typeof id === "string" && id.length <= 32)
  );
}

function betterGauntlet(next, previous) {
  if (next.cleared !== previous.cleared) return next.cleared > previous.cleared;
  if (next.score !== previous.score) return next.score > previous.score;
  return next.time < previous.time;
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
    stages[key] = stageEntry(entry.stars, bestScore, bestTime, medals, normalizeBuild(entry.build));
  }
  const seen = {};
  if (isPlainObject(value.seen)) {
    for (const [key, entry] of Object.entries(value.seen)) if (key.length > 0 && key.length <= 64 && entry === true) seen[key] = true;
  }
  const service = {};
  for (const hull of HULLS) if (isAmount(value.service?.[hull])) service[hull] = Math.floor(value.service[hull]);
  return {
    v: ARENA_RECORDS.version,
    unlockedThrough: value.unlockedThrough,
    stages,
    seen,
    loadout: normalizeLoadout(value.loadout),
    difficulty: difficultyKey(value.difficulty),
    quality: qualitySetting(value.quality),
    service,
    paint: paintById(value.paint).id,
    gauntlet: isGauntletRun(value.gauntlet) ? gauntletEntry(value.gauntlet) : null,
    seeded: value.seeded === "v1" ? "v1" : null,
  };
}

export function starTotal(stages) {
  return Object.values(stages).reduce((sum, entry) => sum + entry.stars, 0);
}

function medalIds(stages) {
  return new Set(Object.values(stages).flatMap((entry) => entry.medals ?? []));
}

export function medalTotal(stages) {
  return medalIds(stages).size;
}

export function secretTotal(stages) {
  return [...medalIds(stages)].filter((id) => SECRET_MEDALS.has(id)).length;
}

export function createArenaRecords({ storage = defaultStorage(), session = defaultSession(), search = "" } = {}) {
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

  function difficulty() {
    return difficultyKey(data.difficulty);
  }

  function setDifficulty(next) {
    const clean = difficultyKey(next);
    if (clean !== next) return difficulty();
    data.difficulty = clean;
    write();
    return clean;
  }

  function quality() {
    return qualitySetting(data.quality);
  }

  function setQuality(next) {
    if (qualitySetting(next) !== next) return quality();
    data.quality = next;
    write();
    return next;
  }

  const qualityMemory = {
    read() {
      try {
        return rememberedQuality(JSON.parse(session?.getItem(ARENA_RECORDS.qualityKey) ?? "null"));
      } catch {
        return null;
      }
    },
    write(value) {
      try {
        const clean = rememberedQuality(value);
        if (!session || clean === null) return false;
        session.setItem(ARENA_RECORDS.qualityKey, JSON.stringify(clean));
        return true;
      } catch {
        return false;
      }
    },
  };

  function service(hull) {
    return serviceRank(data.service[hull]);
  }

  function addService(hull, xp) {
    if (!HULLS.includes(hull) || !isAmount(xp)) return null;
    const before = service(hull);
    data.service[hull] = before.xp + Math.floor(xp);
    write();
    return { hull, gained: Math.floor(xp), before, after: service(hull) };
  }

  function paints() {
    const secrets = unlockAll ? Infinity : secretTotal(data.stages);
    const rank = unlockAll ? Infinity : Math.max(...HULLS.map((hull) => service(hull).rank));
    return openPaints({ stars: stars(), medals: medals(), secrets, rank });
  }

  function paint() {
    return paints().includes(data.paint) ? data.paint : PAINT_START;
  }

  function setPaint(id) {
    if (!paints().includes(id)) return paint();
    data.paint = id;
    write();
    return id;
  }

  function stage(level) {
    const entry = data.stages[level];
    return entry ? { ...entry, medals: [...entry.medals], build: [...entry.build] } : null;
  }

  function build(level) {
    for (let k = level - 1; k >= 1; k -= 1) {
      const kept = data.stages[k]?.build ?? [];
      if (kept.length > 0) return [...kept];
    }
    return [];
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

  function recordClear(level, { stars: earned, score, time, medals: earnedMedals = [], build: picked = [] }) {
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
    const carried = normalizeBuild(picked);
    const kept = previous?.build ?? [];
    data.stages[level] = stageEntry(
      Math.max(earned, previous?.stars ?? 0),
      Math.max(score, previous?.bestScore ?? 0),
      Math.min(time, previous?.bestTime ?? time),
      merged,
      carried.length >= kept.length ? carried : kept,
    );
    data.unlockedThrough = Math.max(data.unlockedThrough, Math.min(ARENA_RECORDS.stages, level + 1));
    write();
    return best;
  }

  function gauntlet() {
    return { unlocked: unlockAll || (data.stages[ARENA_RECORDS.stages]?.stars ?? 0) > 0, best: data.gauntlet ? { ...data.gauntlet, mutators: [...data.gauntlet.mutators] } : null };
  }

  function recordGauntlet(run) {
    if (!isGauntletRun(run)) return null;
    const previous = data.gauntlet;
    if (previous !== null && !betterGauntlet(run, previous)) return { newBest: false };
    data.gauntlet = gauntletEntry(run);
    write();
    return { newBest: true };
  }

  function loadRun() {
    let parsed = null;
    try {
      const raw = session?.getItem(ARENA_RECORDS.runKey) ?? null;
      parsed = raw === null ? null : parseGauntlet(JSON.parse(raw));
    } catch {
      parsed = null;
    }
    return parsed !== null && parsed.outcome === null ? parsed : null;
  }

  function saveRun(run) {
    try {
      if (!session) return false;
      session.setItem(ARENA_RECORDS.runKey, JSON.stringify(serializeGauntlet(run)));
      return true;
    } catch {
      return false;
    }
  }

  function clearRun() {
    try {
      session?.removeItem(ARENA_RECORDS.runKey);
      return true;
    } catch {
      return false;
    }
  }

  return {
    stars,
    medals,
    loadout,
    setLoadout,
    difficulty,
    setDifficulty,
    quality,
    setQuality,
    qualityMemory,
    service,
    addService,
    paints,
    paint,
    setPaint,
    stage,
    build,
    seen,
    markSeen,
    recordClear,
    gauntlet,
    recordGauntlet,
    loadRun,
    saveRun,
    clearRun,
    get unlockedThrough() {
      return unlockAll ? ARENA_RECORDS.stages : data.unlockedThrough;
    },
    snapshot: () => ({
      key: ARENA_RECORDS.key,
      seeded: data.seeded,
      unlockedThrough: data.unlockedThrough,
      stars: starTotal(data.stages),
      loadout: { ...data.loadout },
      difficulty: difficulty(),
      quality: quality(),
      service: { ...data.service },
      paint: paint(),
      stages: Object.fromEntries(Object.keys(data.stages).map((level) => [level, stage(level)])),
      gauntlet: data.gauntlet ? { ...data.gauntlet, mutators: [...data.gauntlet.mutators] } : null,
    }),
  };
}
