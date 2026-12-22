import { chapterGroups } from "./arenas/chapters.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { medalFace } from "./medals.mjs";

function stageStars(record) {
  const value = record?.stars;
  if (!Number.isInteger(value)) return 0;
  return Math.max(0, Math.min(3, value));
}

function stageMedals(stage, record) {
  const earned = new Set(Array.isArray(record?.medals) ? record.medals : []);
  return (stage.medals ?? []).map((medal) => medalFace(medal, earned.has(medal.id)));
}

export function chapterReview({ passed = [], stage = () => null, registry = ARENA_REGISTRY } = {}) {
  return chapterGroups(registry)
    .map((chapter) => ({
      ...chapter,
      stages: chapter.entries
        .filter((entry) => passed.includes(entry.stage.id))
        .map((entry) => {
          const record = stage(entry.stage.id);
          return { id: entry.stage.id, number: entry.number, title: entry.title, name: entry.name, stars: stageStars(record), medals: stageMedals(entry.stage, record) };
        }),
    }))
    .filter((chapter) => chapter.stages.length > 0);
}

export function arenaStageCard(id, record = null, registry = ARENA_REGISTRY) {
  const entry = registry.find((e) => e.stage.id === id) ?? null;
  if (entry === null) return null;
  return {
    id,
    title: entry.title,
    name: entry.stage.name,
    hour: entry.hour,
    parSeconds: Number.isFinite(entry.stage.par) ? entry.stage.par : null,
    bestScore: Number.isFinite(record?.bestScore) ? record.bestScore : null,
    bestTime: Number.isFinite(record?.bestTime) ? record.bestTime : null,
    stars: stageStars(record),
    medals: stageMedals(entry.stage, record),
  };
}
