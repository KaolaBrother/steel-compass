import { createRiverKit } from "./river.mjs";

const FACTORIES = Object.freeze({
  river: createRiverKit,
});

export function createBiomeKits() {
  const instances = new Map();
  let active = null;

  function instance(biome) {
    const factory = biome ? FACTORIES[biome] : null;
    if (!factory) return null;
    if (!instances.has(biome)) instances.set(biome, factory());
    return instances.get(biome);
  }

  return {
    bind(theme) {
      const next = theme ? instance(theme.biome) : null;
      active = next;
      if (next) next.bind(theme);
      return next;
    },
    update(dt) {
      return active ? active.update(dt) : false;
    },
    setCardsVisible(visible) {
      return active ? active.setCardsVisible(visible) : false;
    },
    snapshot() {
      return active ? active.snapshot() : null;
    },
  };
}
