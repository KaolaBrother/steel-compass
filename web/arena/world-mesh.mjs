import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { createWorld, heightAt } from "../../slice/kinematics.mjs";
import { ARENA_VIEW, TERRAIN } from "../../slice/tuning.mjs";
import { COURTYARD_LOOK, dressCourtyard } from "./courtyard.mjs";
import { DESERT_LOOK, dressDesert } from "./desert.mjs";
import { createBuilder, shapeCentre, shapeRing, toGeometry } from "./mesh-builder.mjs";

export const WORLD_PALETTE = Object.freeze({
  ground: Object.freeze([0.44, 0.39, 0.31]),
  tier: Object.freeze([0.52, 0.47, 0.37]),
  ramp: Object.freeze([0.47, 0.42, 0.33]),
  surface: Object.freeze({
    road: Object.freeze([0.34, 0.33, 0.32]),
    sand: Object.freeze([0.62, 0.52, 0.34]),
    mud: Object.freeze([0.33, 0.26, 0.18]),
    ice: Object.freeze([0.78, 0.86, 0.92]),
    oil: Object.freeze([0.09, 0.09, 0.1]),
  }),
  bed: Object.freeze({ deep: Object.freeze([0.12, 0.2, 0.26]), ford: Object.freeze([0.34, 0.36, 0.3]) }),
  water: Object.freeze({ deep: Object.freeze([0.16, 0.36, 0.62]), ford: Object.freeze([0.34, 0.52, 0.66]) }),
  cliff: Object.freeze([0.5, 0.43, 0.35]),
  cliffDark: Object.freeze([0.38, 0.32, 0.26]),
  apron: Object.freeze([0.22, 0.22, 0.18]),
  kerb: Object.freeze([0.46, 0.45, 0.5]),
  steel: Object.freeze([0.55, 0.57, 0.66]),
  rock: Object.freeze([0.47, 0.45, 0.42]),
  timber: Object.freeze([0.5, 0.34, 0.2]),
  sandbag: Object.freeze([0.62, 0.55, 0.4]),
  canopy: Object.freeze([0.24, 0.52, 0.22]),
  trunk: Object.freeze([0.36, 0.26, 0.17]),
  start: Object.freeze([0.3, 0.62, 0.34]),
  beacon: Object.freeze([0.86, 0.72, 0.3]),
  gate: Object.freeze([0.7, 0.3, 0.24]),
  lampPost: Object.freeze([0.25, 0.24, 0.22]),
  lampGlow: Object.freeze([1, 0.72, 0.28]),
});

export const WORLD_LAYERS = Object.freeze({ surface: 0.012, bed: 0.02, water: 0.05, ramp: 0.008, decal: 0.016, apron: -0.04 });

const WORLD_MATERIALS = Object.freeze({
  ground: { roughness: 0.95, metalness: 0 },
  backdrop: { roughness: 0.95, metalness: 0 },
  cliffs: { roughness: 0.92, metalness: 0 },
  water: { roughness: 0.18, metalness: 0.1, transparent: true, opacity: 0.82 },
  steel: { roughness: 0.4, metalness: 0.35 },
  rock: { roughness: 0.9, metalness: 0 },
  timber: { roughness: 0.85, metalness: 0 },
  sandbag: { roughness: 0.95, metalness: 0 },
  decor: { roughness: 0.85, metalness: 0 },
});

const SHADOW = Object.freeze({
  ground: [false, true],
  backdrop: [false, true],
  cliffs: [true, true],
  water: [false, true],
  steel: [true, true],
  rock: [true, true],
  timber: [true, true],
  sandbag: [true, true],
  decor: [true, true],
});

const SOLID_LAYER = Object.freeze({ steel: "steel", rock: "rock", timber: "timber", sandbag: "sandbag", boundary: "backdrop" });

function shade(color, k) {
  return [color[0] * k, color[1] * k, color[2] * k];
}

function bounds(outline) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of outline) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

function rampHeightAt(ramp, x, y) {
  const s = ((x - ramp.origin[0]) * ramp.axis[0] + (y - ramp.origin[1]) * ramp.axis[1]) / ramp.length;
  const t = Math.min(1, Math.max(0, s));
  return (ramp.from + (ramp.to - ramp.from) * t) * TERRAIN.tierHeight;
}

function solidHeight(height) {
  return ARENA_VIEW.heights[height] ?? ARENA_VIEW.heights.full;
}

export const LOOKS = Object.freeze({ courtyard: COURTYARD_LOOK, desert: DESERT_LOOK });

function groundLayer(arena, world, b, P) {
  const g = createBuilder();
  g.fill(arena.outline, () => 0, P.ground);
  for (const tier of arena.tiers) {
    const h = tier.tier * TERRAIN.tierHeight;
    g.fill(tier.shape.polygon, () => h, P.tier);
  }
  for (const ramp of arena.ramps) {
    g.fill(ramp.polygon, (x, y) => rampHeightAt(ramp, x, y) + WORLD_LAYERS.ramp, P.ramp);
  }
  for (const surface of arena.surfaces) {
    const color = P.surface[surface.kind] ?? P.surface.road;
    g.fill(shapeRing(surface.shape, 20), (x, y) => heightAt(world, x, y) + WORLD_LAYERS.surface, color);
  }
  for (const water of arena.water) {
    g.fill(shapeRing(water.shape, 20), (x, y) => heightAt(world, x, y) + WORLD_LAYERS.bed, WORLD_PALETTE.bed[water.depth]);
  }
  return g;
}

function backdropLayer(arena, b, P) {
  const g = createBuilder();
  const pad = ARENA_VIEW.camera.outlineMargin + 14;
  const apron = [[b.minX - pad, b.minY - pad], [b.maxX + pad, b.minY - pad], [b.maxX + pad, b.maxY + pad], [b.minX - pad, b.maxY + pad]];
  g.fill(apron, () => WORLD_LAYERS.apron, P.apron);
  return g;
}

function cliffLayer(arena, world, P) {
  const g = createBuilder();
  for (const solid of arena.solids) {
    if (solid.material !== "cliff") continue;
    const [x0, y0, x1, y1] = solid.shape.capsule;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const l = Math.hypot(dx, dy) || 1;
    const nx = (-dy / l) * 0.25;
    const ny = (dx / l) * 0.25;
    const span = (x, y) => {
      const a = heightAt(world, x + nx, y + ny);
      const c = heightAt(world, x - nx, y - ny);
      return [Math.min(a, c), Math.max(a, c)];
    };
    const [base0, top0] = span(x0, y0);
    const [base1, top1] = span(x1, y1);
    if (top0 - base0 < 0.05 && top1 - base1 < 0.05) continue;
    g.wall([x0, y0], [x1, y1], base0 - 0.02, top0, base1 - 0.02, top1, P.cliff);
    g.wall([x0, y0], [x1, y1], top0 - 0.12, top0 + 0.06, top1 - 0.12, top1 + 0.06, P.cliffDark);
  }
  return g;
}

function waterLayer(arena, world) {
  const g = createBuilder();
  for (const water of arena.water) {
    g.fill(shapeRing(water.shape, 20), (x, y) => heightAt(world, x, y) + WORLD_LAYERS.water, WORLD_PALETTE.water[water.depth]);
  }
  return g;
}

function solidLayers(arena, world, layers, P) {
  for (const group of arena.view.solids) {
    const key = SOLID_LAYER[group.material];
    if (!key) continue;
    const g = layers.get(key);
    const color = P[key === "backdrop" ? "kerb" : key];
    const tall = group.material === "boundary" ? 0.7 : solidHeight(group.height);
    for (const id of group.solids) {
      const shape = arena.solids[id].shape;
      const [cx, cy] = shapeCentre(shape);
      const base = heightAt(world, cx, cy);
      const ring = shapeRing(shape, group.material === "rock" ? 9 : 12);
      const top = base + (group.material === "rock" ? tall * 0.85 : tall);
      g.prism(ring, base - 0.02, top, color, shade(color, 1.08));
    }
  }
}

function decorLayer(arena, world) {
  const g = createBuilder();
  for (const id of arena.view.cover) {
    const cover = arena.cover[id];
    const [cx, cy] = shapeCentre(cover.shape);
    const ring = shapeRing(cover.shape, 10);
    if (cover.kind === "awning") {
      const step = Math.max(1, Math.floor(ring.length / 4));
      for (let i = 0; i < ring.length; i += step) {
        const [x, y] = ring[i];
        const base = heightAt(world, x, y);
        g.prism(shapeRing({ circle: [x, y, 0.07] }, 6), base, base + 2.55, WORLD_PALETTE.trunk);
      }
      continue;
    }
    const base = heightAt(world, cx, cy);
    g.prism(shapeRing({ circle: [cx, cy, 0.25] }, 6), base, base + 2.6, WORLD_PALETTE.trunk);
    g.prism(ring, base + 2.6, base + 3.4, WORLD_PALETTE.canopy, shade(WORLD_PALETTE.canopy, 1.15));
  }
  for (const [x, y] of arena.view.lamps) {
    const base = heightAt(world, x, y);
    g.prism(shapeRing({ circle: [x, y, 0.09] }, 8), base, base + 2.15, WORLD_PALETTE.lampPost);
    g.prism(shapeRing({ circle: [x, y, 0.2] }, 8), base + 2.08, base + 2.42, WORLD_PALETTE.lampGlow, shade(WORLD_PALETTE.lampGlow, 1.1));
    g.prism(shapeRing({ circle: [x, y, 0.25] }, 8), base + 2.42, base + 2.52, WORLD_PALETTE.lampPost);
  }
  return g;
}

export function buildWorldLayers(arena, { look = null } = {}) {
  const world = createWorld(arena);
  const b = bounds(arena.outline);
  const dress = LOOKS[look] ?? null;
  const P = { ...WORLD_PALETTE, ...(dress?.palette ?? {}), ground: dress?.ground ?? WORLD_PALETTE.ground };
  const layers = new Map([
    ["ground", groundLayer(arena, world, b, P)],
    ["backdrop", backdropLayer(arena, b, P)],
    ["cliffs", cliffLayer(arena, world, P)],
    ["water", waterLayer(arena, world)],
    ["steel", createBuilder()],
    ["rock", createBuilder()],
    ["timber", createBuilder()],
    ["sandbag", createBuilder()],
    ["decor", decorLayer(arena, world)],
  ]);
  solidLayers(arena, world, layers, P);
  if (look === "courtyard") dressCourtyard(arena, world, layers);
  if (look === "desert") dressDesert(arena, world, layers, { top: solidHeight });
  for (const [key, builder] of layers) if (builder.vertexCount === 0) layers.delete(key);
  return layers;
}

const materials = new Map();

function worldMaterial(key) {
  if (!materials.has(key)) {
    materials.set(key, new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, ...WORLD_MATERIALS[key] }));
  }
  return materials.get(key);
}

export function createWorldMeshes(arena, options = {}) {
  const meshes = [];
  for (const [key, builder] of buildWorldLayers(arena, options)) {
    const mesh = new Mesh(toGeometry(builder), worldMaterial(key));
    mesh.name = `arena:${key}`;
    mesh.castShadow = SHADOW[key][0];
    mesh.receiveShadow = SHADOW[key][1];
    meshes.push(mesh);
  }
  return meshes;
}
