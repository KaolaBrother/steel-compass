import { STAGE_01_ENCOUNTER } from "./stage-01.mjs";

export const ARENA_REGISTRY = Object.freeze([
  Object.freeze({ number: 1, stage: STAGE_01_ENCOUNTER, title: "第一关 · 集市广场", hour: "sunrise" }),
]);

export function registeredStage(key, registry = ARENA_REGISTRY) {
  return registry.find((entry) => String(entry.number) === String(key) || entry.stage.id === key) ?? null;
}

export function nextRegisteredStage(number, registry = ARENA_REGISTRY) {
  const index = registry.findIndex((entry) => entry.number === number);
  return index >= 0 && index + 1 < registry.length ? registry[index + 1] : null;
}
