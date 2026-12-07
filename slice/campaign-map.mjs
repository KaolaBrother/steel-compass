import { ENCOUNTERS } from "./encounters.mjs";
import { LEVELS } from "./screens.mjs";
import { STAGES } from "./stage-layouts.mjs";

export const CAMPAIGN_PHASES = Object.freeze(["morning", "noon", "dusk", "evening", "night"]);

const GROUP_SIZE = 2;

export const CAMPAIGN_GROUPS = Object.freeze(
  CAMPAIGN_PHASES.map((phase, index) =>
    Object.freeze({
      index,
      phase,
      stages: Object.freeze(
        Array.from({ length: GROUP_SIZE }, (_, offset) => index * GROUP_SIZE + offset + 1),
      ),
    }),
  ),
);

export function campaignLevels() {
  return CAMPAIGN_GROUPS.flatMap((group) => group.stages);
}

export function stageName(level) {
  const declared = STAGES[level - 1]?.name;
  if (typeof declared === "string" && declared.length > 0) return declared;
  return LEVELS[level - 1]?.theme ?? "";
}

export function openThrough(unlockedThrough, unlockAll = false) {
  if (unlockAll) return STAGES.length;
  const level = Number.isInteger(unlockedThrough) ? unlockedThrough : 1;
  return Math.max(1, Math.min(STAGES.length, level));
}

function stageStars(stars, level) {
  const value = stars?.[level];
  if (!Number.isInteger(value)) return 0;
  return Math.max(0, Math.min(3, value));
}

export function campaignNodes({ unlockedThrough = 1, unlockAll = false, stars = {} } = {}) {
  const open = openThrough(unlockedThrough, unlockAll);
  const nodes = CAMPAIGN_GROUPS.flatMap((group) =>
    group.stages.map((level) => {
      const earned = stageStars(stars, level);
      return {
        level,
        group: group.index,
        phase: group.phase,
        name: stageName(level),
        stars: earned,
        cleared: earned > 0,
        locked: level > open,
      };
    }),
  );
  const next = nodes.find((node) => !node.locked && !node.cleared) ?? null;
  for (const node of nodes) {
    node.highlighted = next !== null && node.level === next.level;
    node.focused = node.highlighted;
  }
  return nodes;
}

export function stageCard(level, record = null) {
  const encounter = ENCOUNTERS.find((entry) => entry.level === level) ?? null;
  const stars = Number.isInteger(record?.stars) ? Math.max(0, Math.min(3, record.stars)) : 0;
  return {
    level,
    name: stageName(level),
    parSeconds: Number.isFinite(encounter?.par) ? encounter.par : null,
    bestScore: Number.isFinite(record?.bestScore) ? record.bestScore : null,
    bestTime: Number.isFinite(record?.bestTime) ? record.bestTime : null,
    stars,
    cleared: stars > 0,
  };
}
