import { createDesertKit } from "./desert.mjs";

const FACTORIES = { desert: createDesertKit };
const instances = new Map();

export function biomeKit(biome) {
  const factory = FACTORIES[biome];
  if (!factory) return null;
  if (!instances.has(biome)) instances.set(biome, factory());
  return instances.get(biome);
}
