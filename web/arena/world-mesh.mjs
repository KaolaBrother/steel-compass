import { BufferAttribute, BufferGeometry, DataTexture, Mesh, MeshStandardMaterial, RepeatWrapping } from "@vrpai/sdk";
import { createWorld, heightAt } from "../../slice/kinematics.mjs";
import { ARENA_VIEW, BIG_GUN, TERRAIN } from "../../slice/tuning.mjs";
import { sluiceWaters, tideWaters } from "../../slice/world-props.mjs";
import { CITADEL_LOOKS, dressCitadel } from "./citadel.mjs";
import { COURTYARD_LOOK, dressCourtyard, parapetSolid } from "./courtyard.mjs";
import { DESERT_LOOKS, dressDesert } from "./desert.mjs";
import { shoreEdges } from "./ambience.mjs";
import { RIVER_LOOKS, dressRiver } from "./river.mjs";
import { SIEGE_LOOKS, dressSiegeKit } from "./siege.mjs";
import { DETAIL_SIZE, detailMean, detailPixels } from "./detail-patterns.mjs";
import { counterClockwise, createBuilder, shapeCentre, shapeRing } from "./mesh-builder.mjs";
import { boulder, chance, coped, crate, inward, leafyCrown, plated, room } from "./solid-forms.mjs";
import { BRICK, WORLD_DETAIL, footShade, layerDetail, refineGround, solidField, worldUv } from "./world-detail.mjs";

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
  bed: Object.freeze({ deep: Object.freeze([0.12, 0.2, 0.26]), ford: Object.freeze([0.34, 0.36, 0.3]), drained: Object.freeze([0.3, 0.25, 0.18]) }),
  ravine: Object.freeze([0.05, 0.045, 0.04]),
  ravineRim: Object.freeze([0.16, 0.13, 0.1]),
  water: Object.freeze({ deep: Object.freeze([0.16, 0.36, 0.62]), ford: Object.freeze([0.34, 0.52, 0.66]) }),
  cliff: Object.freeze([0.5, 0.43, 0.35]),
  cliffDark: Object.freeze([0.38, 0.32, 0.26]),
  apron: Object.freeze([0.22, 0.22, 0.18]),
  kerb: Object.freeze([0.46, 0.45, 0.5]),
  steel: Object.freeze([0.55, 0.57, 0.66]),
  rock: Object.freeze([0.47, 0.45, 0.42]),
  masonry: Object.freeze([1, 1, 1]),
  timber: Object.freeze([0.5, 0.34, 0.2]),
  sandbag: Object.freeze([0.62, 0.55, 0.4]),
  canopy: Object.freeze([0.24, 0.52, 0.22]),
  trunk: Object.freeze([0.36, 0.26, 0.17]),
  mist: Object.freeze([0.74, 0.8, 0.82]),
  start: Object.freeze([0.3, 0.62, 0.34]),
  beacon: Object.freeze([0.86, 0.72, 0.3]),
  gate: Object.freeze([0.7, 0.3, 0.24]),
  lampPost: Object.freeze([0.25, 0.24, 0.22]),
  lampGlow: Object.freeze([1, 0.72, 0.28]),
});

export const WORLD_LAYERS = Object.freeze({ surface: 0.012, bed: 0.02, water: 0.05, ramp: 0.008, decal: 0.016, apron: -0.04 });

const MIST_WASH = Object.freeze([Object.freeze([0, 0.16, 0.01]), Object.freeze([0.22, 0.27, 0.018]), Object.freeze([0.5, 0.38, 0.026])]);

const WORLD_MATERIALS = Object.freeze({
  ground: { roughness: 0.95, metalness: 0 },
  apron: { roughness: 0.95, metalness: 0 },
  backdrop: { roughness: 0.95, metalness: 0 },
  cliffs: { roughness: 0.92, metalness: 0 },
  water: { roughness: 0.18, metalness: 0.1, transparent: true, opacity: 0.82 },
  flooded: { color: 0x7ab0f0, roughness: 0.18, metalness: 0.1, transparent: true, opacity: 0.86 },
  steel: { roughness: 0.4, metalness: 0.35 },
  rock: { roughness: 0.9, metalness: 0 },
  masonry: { roughness: 0.88, metalness: 0 },
  timber: { roughness: 0.85, metalness: 0 },
  sandbag: { roughness: 0.95, metalness: 0 },
  decor: { roughness: 0.85, metalness: 0 },
});

const SHADOW = Object.freeze({
  ground: [false, true],
  apron: [false, true],
  backdrop: [false, true],
  cliffs: [true, true],
  water: [false, true],
  steel: [true, true],
  rock: [true, true],
  masonry: [true, true],
  timber: [true, true],
  sandbag: [true, true],
  decor: [true, true],
});

const SOLID_LAYER = Object.freeze({ steel: "steel", rock: "rock", masonry: "masonry", timber: "timber", sandbag: "sandbag", boundary: "backdrop" });

function shade(color, k) {
  return [color[0] * k, color[1] * k, color[2] * k];
}

function mix(a, b, k) {
  return a.map((v, i) => v + (b[i] - v) * k);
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

function inset(ring, d) {
  const n = ring.length;
  let cx = 0;
  let cy = 0;
  for (const [x, y] of ring) {
    cx += x / n;
    cy += y / n;
  }
  return ring.map(([x, y]) => {
    const dx = x - cx;
    const dy = y - cy;
    const l = Math.hypot(dx, dy) || 1;
    const k = Math.max(0, l - d) / l;
    return [cx + dx * k, cy + dy * k];
  });
}

export function sluicedWater(arena) {
  const out = new Map();
  for (const sl of sluiceWaters(arena)) {
    for (const w of sl.drains) out.set(w, { prop: sl.prop, role: "drain" });
    for (const w of sl.floods) out.set(w, { prop: sl.prop, role: "flood" });
  }
  return out;
}

export function tidalWater(arena) {
  const out = new Map();
  for (const td of tideWaters(arena)) {
    for (const w of td.bars) out.set(w, { prop: td.prop, role: "bar" });
    for (const w of td.quays) out.set(w, { prop: td.prop, role: "quay" });
  }
  return out;
}

export const LOOKS = Object.freeze({ courtyard: COURTYARD_LOOK, ...DESERT_LOOKS, ...RIVER_LOOKS, ...CITADEL_LOOKS, ...SIEGE_LOOKS });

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
  for (const cover of arena.cover) {
    if (cover.kind !== "fog") continue;
    const ring = counterClockwise(shapeRing(cover.shape, 20));
    const reach = Math.max(0, room(ring));
    MIST_WASH.forEach(([share, k, lift]) => g.fill(inward(ring, reach * share), (x, y) => heightAt(world, x, y) + lift, mix(P.ground, WORLD_PALETTE.mist, k)));
  }
  const sluiced = sluicedWater(arena);
  const tidal = tidalWater(arena);
  for (const water of arena.water) {
    const ring = shapeRing(water.shape, 20);
    const lift = (x, y) => heightAt(world, x, y) + WORLD_LAYERS.bed;
    if (water.ravine) {
      g.fill(ring, lift, WORLD_PALETTE.ravineRim);
      g.fill(inset(ring, 0.8), (x, y) => lift(x, y) + 0.004, WORLD_PALETTE.ravine);
      continue;
    }
    const drained = sluiced.get(water.id)?.role === "drain";
    const tide = tidal.get(water.id)?.role;
    g.fill(ring, lift, drained ? P.bed.drained : (tide && P.bed[tide]) || P.bed[water.depth]);
  }
  return g;
}

function apronLayer(arena, b, P) {
  const g = createBuilder();
  const pad = ARENA_VIEW.camera.apronPadding;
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

const FOAM = Object.freeze({ color: Object.freeze([0.84, 0.94, 0.98]), lift: 0.012, bands: Object.freeze([Object.freeze([0, 0.26, 0.72]), Object.freeze([0.26, 0.62, 0.34])]), ragged: 0.55 });

function shoreFoam(g, arena, water, lift, color) {
  const ring = counterClockwise(shapeRing(water.shape, 20));
  const lines = new Map();
  const line = (depth) => {
    if (!lines.has(depth)) lines.set(depth, depth === 0 ? ring : inward(ring, depth));
    return lines.get(depth);
  };
  shoreEdges(arena, water).forEach((e, i) => {
    const at = (depth, t) => {
      const l = line(depth);
      const [a, b] = [l[e.edge], l[(e.edge + 1) % l.length]];
      const x = a[0] + (b[0] - a[0]) * t;
      const y = a[1] + (b[1] - a[1]) * t;
      return [x, lift(x, y) + FOAM.lift, y];
    };
    FOAM.bands.forEach(([near, far, k], band) => {
      const mid = near + (far - near) * (1 - FOAM.ragged * chance(water.id * 41 + band, i));
      const tint = mix(color, FOAM.color, k);
      g.tri(at(near, e.from), at(near, e.to), at(far, (e.from + e.to) / 2), tint, [0, 1, 0]);
      g.quad(at(near, e.from), at(near, e.to), at(mid, e.to), at(mid, e.from), tint, [0, 1, 0]);
    });
  });
}

function waterLayer(arena, world, pick = (water) => true, P = WORLD_PALETTE) {
  const g = createBuilder();
  for (const water of arena.water) {
    if (water.ravine || !pick(water)) continue;
    const lift = (x, y) => heightAt(world, x, y) + WORLD_LAYERS.water;
    g.fill(shapeRing(water.shape, 20), lift, P.water[water.depth]);
    shoreFoam(g, arena, water, lift, P.water[water.depth]);
  }
  return g;
}

export function sluiceLayerKey(prop, role) {
  return `water-${role}-${prop}`;
}

export function tideLayerKey(prop) {
  return `water-tide-${prop}`;
}

export function breakableSolids(arena) {
  const parts = new Set(arena.props.flatMap((p) => p.solids ?? []));
  const out = [];
  for (const group of arena.view.solids) {
    if (!BIG_GUN.breaks.includes(group.material) || SOLID_LAYER[group.material] === undefined) continue;
    for (const id of group.solids) if (!parts.has(id)) out.push(id);
  }
  return out;
}

function drawSolid(arena, world, g, id, group, P) {
  const key = SOLID_LAYER[group.material];
  const color = P[key === "backdrop" ? "kerb" : key];
  const tall = group.material === "boundary" ? 0.7 : solidHeight(group.height);
  const shape = arena.solids[id].shape;
  const [cx, cy] = shapeCentre(shape);
  const base = heightAt(world, cx, cy);
  const top = base + (group.material === "rock" ? tall * 0.85 : tall);
  if (key === "rock") {
    boulder(g, shape, base - 0.02, top, color, id);
    return;
  }
  const ring = shapeRing(shape, 12);
  if (key === "timber") crate(g, ring, base - 0.02, top - 0.012, color);
  else if (key === "steel") plated(g, ring, base - 0.02, top, color);
  else if (key === "masonry") coped(g, ring, base - 0.02, top, color);
  else g.prism(ring, base - 0.02, top, color, shade(color, 1.08));
}

function solidLayers(arena, world, layers, P) {
  const skip = new Set(breakableSolids(arena));
  for (const group of arena.view.solids) {
    const g = layers.get(SOLID_LAYER[group.material]);
    if (!g) continue;
    for (const id of group.solids) if (!skip.has(id)) drawSolid(arena, world, g, id, group, P);
  }
}

export function createBreakableMeshes(arena, { look = null } = {}) {
  const world = createWorld(arena);
  const P = paletteOf(look);
  const breakable = new Set(breakableSolids(arena));
  const out = [];
  for (const group of arena.view.solids) {
    const key = SOLID_LAYER[group.material];
    for (const id of group.solids) {
      if (!breakable.has(id)) continue;
      const g = createBuilder();
      drawSolid(arena, world, g, id, group, P);
      if (look === "courtyard" && group.material === "sandbag" && group.height === "low") parapetSolid(world, g, arena.solids[id]);
      const mesh = new Mesh(layerGeometry(key, g, { world, look }), worldMaterial(key, key, layerDetail(key, look)));
      mesh.name = `arena:breakable:${id}`;
      const [cast, receive] = SHADOW[key];
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      out.push({ solid: id, mesh });
    }
  }
  return out;
}

function decorLayer(arena, world) {
  const g = createBuilder();
  for (const id of arena.view.cover) {
    const cover = arena.cover[id];
    const [cx, cy] = shapeCentre(cover.shape);
    if (cover.kind === "awning") {
      const ring = shapeRing(cover.shape, 10);
      const step = Math.max(1, Math.floor(ring.length / 4));
      for (let i = 0; i < ring.length; i += step) {
        const [x, y] = ring[i];
        const base = heightAt(world, x, y);
        g.prism(shapeRing({ circle: [x, y, 0.07] }, 6), base, base + 2.55, WORLD_PALETTE.trunk);
      }
      continue;
    }
    if (cover.kind === "canopy") leafyCrown(g, cover.shape, heightAt(world, cx, cy), WORLD_PALETTE.canopy, WORLD_PALETTE.trunk, id);
  }
  for (const [x, y] of arena.view.lamps) {
    const base = heightAt(world, x, y);
    g.prism(shapeRing({ circle: [x, y, 0.09] }, 8), base, base + 2.15, WORLD_PALETTE.lampPost);
    g.prism(shapeRing({ circle: [x, y, 0.2] }, 8), base + 2.08, base + 2.42, WORLD_PALETTE.lampGlow, shade(WORLD_PALETTE.lampGlow, 1.1));
    g.prism(shapeRing({ circle: [x, y, 0.25] }, 8), base + 2.42, base + 2.52, WORLD_PALETTE.lampPost);
  }
  return g;
}

function paletteOf(look) {
  const dress = LOOKS[look] ?? null;
  return { ...WORLD_PALETTE, ...(dress?.palette ?? {}), ground: dress?.ground ?? WORLD_PALETTE.ground };
}

export function buildWorldLayers(arena, { look = null } = {}) {
  const world = createWorld(arena);
  const b = bounds(arena.outline);
  const P = paletteOf(look);
  const sluiced = sluicedWater(arena);
  const tidal = tidalWater(arena);
  const layers = new Map([
    ["ground", groundLayer(arena, world, b, P)],
    ["apron", apronLayer(arena, b, P)],
    ["backdrop", createBuilder()],
    ["cliffs", cliffLayer(arena, world, P)],
    ["water", waterLayer(arena, world, (water) => !sluiced.has(water.id) && !tidal.has(water.id), P)],
    ["steel", createBuilder()],
    ["rock", createBuilder()],
    ["masonry", createBuilder()],
    ["timber", createBuilder()],
    ["sandbag", createBuilder()],
    ["decor", decorLayer(arena, world)],
  ]);
  for (const sl of sluiceWaters(arena)) {
    for (const role of ["drain", "flood"]) {
      const ids = new Set(role === "drain" ? sl.drains : sl.floods);
      layers.set(sluiceLayerKey(sl.prop, role), waterLayer(arena, world, (water) => ids.has(water.id), P));
    }
  }
  for (const td of tideWaters(arena)) {
    const ids = new Set([...td.bars, ...td.quays]);
    layers.set(tideLayerKey(td.prop), waterLayer(arena, world, (water) => ids.has(water.id), P));
  }
  solidLayers(arena, world, layers, P);
  if (look === "courtyard") dressCourtyard(arena, world, layers);
  if (DESERT_LOOKS[look]) dressDesert(arena, world, layers, { top: solidHeight }, DESERT_LOOKS[look]);
  if (RIVER_LOOKS[look]) dressRiver(arena, world, layers, RIVER_LOOKS[look]);
  if (CITADEL_LOOKS[look]) dressCitadel(arena, world, layers, CITADEL_LOOKS[look]);
  if (SIEGE_LOOKS[look]) dressSiegeKit(arena, world, layers, SIEGE_LOOKS[look]);
  for (const [key, builder] of layers) if (builder.vertexCount === 0) layers.delete(key);
  return layers;
}

const materials = new Map();
const textures = new Map();

function baseKey(key) {
  return key.startsWith("water-") ? "water" : key;
}

export function detailTexture(kind) {
  if (!textures.has(kind)) {
    const texture = new DataTexture(detailPixels(kind), DETAIL_SIZE, DETAIL_SIZE);
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    textures.set(kind, texture);
  }
  return textures.get(kind);
}

export function brickMaterial([r, g, b]) {
  const color = (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
  const id = `brick:${color}`;
  if (!materials.has(id)) {
    materials.set(id, new MeshStandardMaterial({ color, vertexColors: true, map: detailTexture(WORLD_DETAIL.layers.masonry), ...WORLD_MATERIALS.masonry }));
  }
  return materials.get(id);
}

export function worldMaterial(key, def = baseKey(key), detail = null) {
  if (def === "masonry") return brickMaterial(BRICK.color);
  const id = `${key}:${def}:${detail ?? ""}`;
  if (!materials.has(id)) {
    const options = { color: 0xffffff, vertexColors: true, ...WORLD_MATERIALS[def] };
    if (detail) options.map = detailTexture(detail);
    materials.set(id, new MeshStandardMaterial(options));
  }
  return materials.get(id);
}

function geometryOf({ position, normal, color, index }, detail, tile = WORLD_DETAIL.metres[detail]) {
  const count = position.length / 3;
  const positions = Float32Array.from(position);
  const normals = Float32Array.from(normal);
  const colors = Float32Array.from(color);
  if (detail) {
    const gain = 1 / detailMean(detail);
    for (let i = 0; i < colors.length; i += 1) colors[i] *= gain;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new BufferAttribute(detail ? worldUv(positions, normals, tile) : new Float32Array(count * 2), 2));
  geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(count * 2), 2));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  const indices = count > 65535 ? new Uint32Array(index.length) : new Uint16Array(index.length);
  indices.set(index);
  geometry.setIndex(new BufferAttribute(indices, 1));
  return geometry;
}

export function layerGeometry(key, builder, { world, field, look = null }) {
  const arrays = builder.arrays();
  const detail = layerDetail(key, look);
  if (key === "ground") return geometryOf(refineGround(arrays, { field }), detail);
  if (key === "apron") return geometryOf(refineGround(arrays, { field: () => Infinity, coarse: WORLD_DETAIL.apron }), detail);
  if (!key.startsWith("water")) footShade(arrays, world);
  const count = arrays.positions.length / 3;
  const index = new Array(count);
  for (let i = 0; i < count; i += 1) index[i] = i;
  return geometryOf({ position: arrays.positions, normal: arrays.normals, color: arrays.colors, index }, detail, key === "masonry" ? BRICK.tile : undefined);
}

export function createWorldMeshes(arena, options = {}) {
  const meshes = [];
  const context = { world: createWorld(arena), field: solidField(arena), look: options.look ?? null };
  for (const [key, builder] of buildWorldLayers(arena, options)) {
    const mesh = new Mesh(layerGeometry(key, builder, context), worldMaterial(key, baseKey(key), layerDetail(key, context.look)));
    mesh.name = `arena:${key}`;
    const [cast, receive] = SHADOW[baseKey(key)];
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    meshes.push(mesh);
  }
  return meshes;
}
