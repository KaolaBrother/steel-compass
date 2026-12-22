import { LEGACY_STAGE_IDS, numberStages, registeredStage } from "../arenas/registry.mjs";

export const TEN_STAGES = numberStages(Object.values(LEGACY_STAGE_IDS).map((id) => registeredStage(id)));

export function withNewStages(registry, index, entry, count = 1) {
  const stages = [...registry];
  for (let k = 0; k < count; k += 1) stages.splice(index + k, 0, { ...entry, stage: { ...entry.stage, id: count === 1 ? "stage-new" : `stage-new-${k}` }, name: count === 1 ? "新关" : `新关${k}` });
  return numberStages(stages);
}
