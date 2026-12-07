import { createCitadelKit } from "./citadel.mjs";
import { createCourtyardKit } from "./courtyard.mjs";
import { createDesertKit } from "./desert.mjs";
import { createRiverKit } from "./river.mjs";
import { createSiegeKit } from "./siege.mjs";

const FACTORIES = Object.freeze({
  courtyard: createCourtyardKit,
  desert: createDesertKit,
  river: createRiverKit,
  citadel: createCitadelKit,
  siege: createSiegeKit,
});

const instances = new Map();

export function biomeKit(biome) {
  const factory = biome ? FACTORIES[biome] : null;
  if (!factory) return null;
  if (!instances.has(biome)) instances.set(biome, factory());
  return instances.get(biome);
}

export function createBiomeKits({ lightPool = null } = {}) {
  let active = null;

  return {
    bind(theme) {
      active = theme ? biomeKit(theme.biome) : null;
      active?.attachLightPool?.(lightPool);
      active?.select?.(theme);
      return active;
    },
    update(dt, stageTime) {
      return active?.update?.(dt, stageTime) ?? false;
    },
    setCardsVisible(visible) {
      return active?.setCardsVisible?.(visible) ?? false;
    },
    snapshot() {
      return active?.snapshot?.() ?? null;
    },
  };
}
