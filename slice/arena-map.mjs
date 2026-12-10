import { ARENA_REGISTRY } from "./arenas/registry.mjs";

export function arenaMapLevels(registry = ARENA_REGISTRY) {
  return registry.map((entry) => entry.number);
}

function stageStars(record) {
  const value = record?.stars;
  if (!Number.isInteger(value)) return 0;
  return Math.max(0, Math.min(3, value));
}

function stageMedals(stage, record) {
  const earned = new Set(Array.isArray(record?.medals) ? record.medals : []);
  return (stage.medals ?? []).map((medal) => ({
    id: medal.id,
    name: medal.name,
    desc: medal.desc ?? "",
    earned: earned.has(medal.id),
  }));
}

export function openThrough(unlockedThrough, registry = ARENA_REGISTRY) {
  const level = Number.isInteger(unlockedThrough) ? unlockedThrough : 1;
  return Math.max(1, Math.min(registry.length, level));
}

export function arenaMapNodes({ unlockedThrough = 1, entries = {}, registry = ARENA_REGISTRY } = {}) {
  const open = openThrough(unlockedThrough, registry);
  const nodes = registry.map((entry) => {
    const record = entries[entry.number] ?? null;
    const stars = stageStars(record);
    return {
      level: entry.number,
      id: entry.stage.id,
      title: entry.title,
      name: entry.stage.name,
      hour: entry.hour,
      stars,
      medals: stageMedals(entry.stage, record),
      cleared: stars > 0,
      locked: entry.number > open,
    };
  });
  const next = nodes.find((node) => !node.locked && !node.cleared) ?? null;
  for (const node of nodes) {
    node.highlighted = next !== null && node.level === next.level;
    node.focused = node.highlighted;
  }
  return nodes;
}

export function arenaStageCard(level, record = null, registry = ARENA_REGISTRY) {
  const entry = registry.find((e) => e.number === level) ?? null;
  if (entry === null) return null;
  const stars = stageStars(record);
  return {
    level: entry.number,
    title: entry.title,
    name: entry.stage.name,
    hour: entry.hour,
    parSeconds: Number.isFinite(entry.stage.par) ? entry.stage.par : null,
    bestScore: Number.isFinite(record?.bestScore) ? record.bestScore : null,
    bestTime: Number.isFinite(record?.bestTime) ? record.bestTime : null,
    stars,
    medals: stageMedals(entry.stage, record),
    cleared: stars > 0,
  };
}
