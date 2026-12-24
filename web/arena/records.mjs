import { ARENA_REGISTRY, LEGACY_STAGE_IDS } from "../../slice/arenas/registry.mjs";
import { COMPANION_IDS, companionGate, openCompanions } from "../../slice/companions.mjs";
import { LOADOUT_CHOICES, normalizeLoadout } from "../../slice/loadout.mjs";
import { parseGauntlet, serializeGauntlet } from "../../slice/gauntlet.mjs";
import { serviceRank } from "../../slice/service.mjs";
import { DIFFICULTY, LOADOUT, difficultyKey } from "../../slice/tuning.mjs";
import { normalizeBuild } from "../../slice/upgrades.mjs";
import { QUALITY_SETTINGS, qualitySetting, rememberedQuality } from "../quality.mjs";
import { PAINT_START, openPaints, paintById } from "./paints.mjs";

export const ARENA_RECORDS = Object.freeze({
  key: "3dbattlecity:records:v3",
  v2Key: "3dbattlecity:records:v2",
  v1Key: "3dbattlecity:records:v1",
  runKey: "3dbattlecity:gauntlet:run",
  qualityKey: "3dbattlecity:quality:session",
  version: 3,
});

export const CHAPTER_SEEN = "chapter:";
export const SCENE_SEEN = "scene:";

const HULLS = Object.freeze(LOADOUT_CHOICES.hull.map((choice) => choice.id));
const SECRET_MEDALS = new Set(ARENA_REGISTRY.flatMap((entry) => (entry.stage.medals ?? []).filter((medal) => medal.secret === true).map((medal) => medal.id)));

function voiceSetting(value) {
  return value === "soft" ? value : value !== false;
}

function languageSetting(value) {
  return value === "en" ? value : "zh";
}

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

function isId(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 64;
}

function isAmount(value) {
  return Number.isFinite(value) && value >= 0;
}

function emptyRecords() {
  return { v: ARENA_RECORDS.version, passed: [], story: null, stages: {}, seen: {}, loadout: { ...LOADOUT.start }, difficulty: DIFFICULTY.default, quality: QUALITY_SETTINGS[0], service: {}, paint: PAINT_START, gauntlet: null, seeded: null, dialogue: true, voice: true, language: "zh", turret: false };
}

function stageEntry(stars, bestScore = null, bestTime = null, medals = [], build = []) {
  return { stars, bestScore, bestTime, medals, build };
}

function gauntletEntry({ day, cleared, score, time, mutators }) {
  return { day, cleared, score, time, mutators: [...mutators] };
}

function isGauntletRun(value, registry) {
  return (
    isPlainObject(value) &&
    typeof value.day === "string" &&
    value.day.length > 0 &&
    value.day.length <= 24 &&
    Number.isInteger(value.cleared) &&
    value.cleared >= 0 &&
    value.cleared <= registry.length &&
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

function parseVersion(raw, version) {
  try {
    const value = JSON.parse(raw);
    return isPlainObject(value) && value.v === version && isPlainObject(value.stages) ? value : null;
  } catch {
    return null;
  }
}

function byStageId({ unlockedThrough, stages }) {
  const numbers = Object.keys(LEGACY_STAGE_IDS);
  return {
    passed: numbers.filter((number) => Number(number) < unlockedThrough).map((number) => LEGACY_STAGE_IDS[number]),
    stages: Object.fromEntries(numbers.filter((number) => isPlainObject(stages[number])).map((number) => [LEGACY_STAGE_IDS[number], stages[number]])),
  };
}

function keptLoadout(value) {
  const kit = normalizeLoadout(value);
  return value?.companion === "none" ? { ...kit, companion: "none" } : kit;
}

function cleanRecords(value, registry) {
  const stages = {};
  for (const [id, entry] of Object.entries(value.stages)) {
    if (!isId(id) || !isPlainObject(entry) || ![1, 2, 3].includes(entry.stars)) continue;
    const bestScore = isAmount(entry.bestScore) ? entry.bestScore : null;
    const bestTime = isAmount(entry.bestTime) ? entry.bestTime : null;
    const medals = Array.isArray(entry.medals) ? entry.medals.filter(isId) : [];
    stages[id] = stageEntry(entry.stars, bestScore, bestTime, medals, normalizeBuild(entry.build));
  }
  const seen = {};
  if (isPlainObject(value.seen)) {
    for (const [key, entry] of Object.entries(value.seen)) if (isId(key) && entry === true) seen[key] = true;
  }
  const service = {};
  for (const hull of HULLS) if (isAmount(value.service?.[hull])) service[hull] = Math.floor(value.service[hull]);
  return {
    v: ARENA_RECORDS.version,
    passed: [...new Set([...(Array.isArray(value.passed) ? value.passed.filter(isId) : []), ...Object.keys(stages)])],
    story: isId(value.story) ? value.story : null,
    stages,
    seen,
    loadout: keptLoadout(value.loadout),
    difficulty: difficultyKey(value.difficulty),
    quality: qualitySetting(value.quality),
    service,
    paint: paintById(value.paint).id,
    gauntlet: isGauntletRun(value.gauntlet, registry) ? gauntletEntry(value.gauntlet) : null,
    seeded: ["v1", "v2"].includes(value.seeded) ? value.seeded : null,
    dialogue: value.dialogue !== false,
    voice: voiceSetting(value.voice),
    language: languageSetting(value.language),
    turret: value.turret === true || value.loadout?.support === "turret",
  };
}

export function parseArenaRecords(raw, registry = ARENA_REGISTRY) {
  const value = parseVersion(raw, ARENA_RECORDS.version);
  return value && cleanRecords(value, registry);
}

export function migrateRecords({ v1 = null, v2 = null }, registry = ARENA_REGISTRY) {
  const second = parseVersion(v2, 2);
  if (second) return cleanRecords({ ...second, ...byStageId(second), seeded: "v2" }, registry);
  const first = parseVersion(v1, 1);
  if (!first) return emptyRecords();
  const { passed, stages } = byStageId(first);
  return cleanRecords({ passed, stages: Object.fromEntries(Object.entries(stages).map(([id, entry]) => [id, { stars: entry.stars }])), seeded: "v1" }, registry);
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

export function createArenaRecords({ storage = defaultStorage(), session = defaultSession(), search = "", registry = ARENA_REGISTRY } = {}) {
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
  const parsed = raw === null ? null : parseArenaRecords(raw, registry);
  const data = parsed ?? migrateRecords({ v1: read(ARENA_RECORDS.v1Key), v2: read(ARENA_RECORDS.v2Key) }, registry);
  if (parsed === null) write();

  function stars() {
    return unlockAll ? Infinity : starTotal(data.stages);
  }

  function medals() {
    return unlockAll ? Infinity : medalTotal(data.stages);
  }

  function openCrew() {
    return unlockAll ? [...COMPANION_IDS] : openCompanions(passed(), registry);
  }

  function gifts() {
    return data.turret ? [...openCrew(), "turret"] : openCrew();
  }

  function companions() {
    return {
      open: openCrew(),
      gifts: gifts(),
      gates: Object.fromEntries(COMPANION_IDS.map((who) => [who, companionGate(who, registry)?.number ?? null])),
    };
  }

  function loadout() {
    const open = openCrew();
    const kit = normalizeLoadout(data.loadout, { stars: stars(), companions: gifts() });
    return data.loadout.companion === undefined && open.length > 0 ? { ...kit, companion: open[0] } : kit;
  }

  function setLoadout(next, { out = [] } = {}) {
    const open = openCrew();
    const clean = normalizeLoadout(next, { stars: stars(), companions: gifts() });
    const before = data.loadout.companion;
    const asked = next?.companion === "none" && !out.includes(before) && open.some((who) => !out.includes(who)) ? "none" : before;
    const companion = clean.companion ?? asked;
    data.loadout = companion === undefined ? clean : { ...clean, companion };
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

  function setSwitch(key, on) {
    data[key] = on === true;
    write();
    return data[key];
  }

  function setVoice(value) {
    data.voice = voiceSetting(value);
    write();
    return data.voice;
  }

  function setLanguage(value) {
    data.language = languageSetting(value);
    write();
    return data.language;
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

  function place(id) {
    return registry.findIndex((entry) => entry.stage.id === id);
  }

  function stage(id) {
    const entry = data.stages[id];
    return entry ? { ...entry, medals: [...entry.medals], build: [...entry.build] } : null;
  }

  function build(id) {
    for (let k = place(id) - 1; k >= 0; k -= 1) {
      const kept = data.stages[registry[k].stage.id]?.build ?? [];
      if (kept.length > 0) return [...kept];
    }
    return [];
  }

  function passed() {
    return registry.map((entry) => entry.stage.id).filter((id) => unlockAll || data.passed.includes(id));
  }

  function story() {
    const behind = registry.find(({ stage: { id } }) => !data.passed.includes(id)) ?? null;
    const ahead = registry[Math.max(...data.passed.map(place)) + 1] ?? null;
    const entry = registry[place(data.story)] ?? behind;
    let other = null;
    if (entry !== null && ahead !== null && ahead.number > entry.number) other = { entry: ahead, ahead: true };
    else if (entry !== null && behind !== null && behind.number < entry.number) other = { entry: behind, ahead: false };
    return { entry, started: data.passed.length > 0, other };
  }

  function switchStory() {
    const { other } = story();
    if (other === null) return false;
    data.story = other.ahead ? other.entry.stage.id : null;
    write();
    return true;
  }

  function restartStory() {
    data.story = registry[0].stage.id;
    for (const key of Object.keys(data.seen)) if (key.startsWith(CHAPTER_SEEN) || key.startsWith(SCENE_SEEN)) delete data.seen[key];
    write();
  }

  function seen(id) {
    return typeof id === "string" && data.seen[id] === true;
  }

  function markSeen(id) {
    if (!isId(id)) return false;
    if (data.seen[id] === true) return false;
    data.seen[id] = true;
    write();
    return true;
  }

  function recordClear(id, { stars: earned, score, time, medals: earnedMedals = [], build: picked = [] }) {
    if (place(id) < 0 || ![1, 2, 3].includes(earned)) return null;
    const previous = data.stages[id] ?? null;
    const best = {
      newBestScore: previous !== null && previous.bestScore !== null && score > previous.bestScore,
      newBestTime: previous !== null && previous.bestTime !== null && time < previous.bestTime,
    };
    const merged = [...(previous?.medals ?? [])];
    for (const medal of earnedMedals) if (isId(medal) && !merged.includes(medal)) merged.push(medal);
    const carried = normalizeBuild(picked);
    const kept = previous?.build ?? [];
    data.stages[id] = stageEntry(
      Math.max(earned, previous?.stars ?? 0),
      Math.max(score, previous?.bestScore ?? 0),
      Math.min(time, previous?.bestTime ?? time),
      merged,
      carried.length >= kept.length ? carried : kept,
    );
    if (!data.passed.includes(id)) data.passed.push(id);
    if (data.story === id) data.story = registry[place(id) + 1]?.stage.id ?? null;
    write();
    return best;
  }

  function gauntlet() {
    return { unlocked: passed().includes(registry.at(-1).stage.id), best: data.gauntlet ? { ...data.gauntlet, mutators: [...data.gauntlet.mutators] } : null };
  }

  function recordGauntlet(run) {
    if (!isGauntletRun(run, registry)) return null;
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
    companions,
    loadout,
    setLoadout,
    difficulty,
    setDifficulty,
    quality,
    setQuality,
    qualityMemory,
    dialogue: () => data.dialogue,
    setDialogue: (on) => setSwitch("dialogue", on),
    voice: () => data.voice,
    setVoice,
    language: () => data.language,
    setLanguage,
    service,
    addService,
    paints,
    paint,
    setPaint,
    stage,
    build,
    passed,
    story,
    restartStory,
    switchStory,
    seen,
    markSeen,
    recordClear,
    gauntlet,
    recordGauntlet,
    loadRun,
    saveRun,
    clearRun,
    snapshot: () => ({
      key: ARENA_RECORDS.key,
      seeded: data.seeded,
      passed: [...data.passed],
      story: data.story,
      stars: starTotal(data.stages),
      loadout: { ...data.loadout },
      difficulty: difficulty(),
      quality: quality(),
      service: { ...data.service },
      paint: paint(),
      stages: Object.fromEntries(Object.keys(data.stages).map((id) => [id, stage(id)])),
      gauntlet: data.gauntlet ? { ...data.gauntlet, mutators: [...data.gauntlet.mutators] } : null,
    }),
  };
}
