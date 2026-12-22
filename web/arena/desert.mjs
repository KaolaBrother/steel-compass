import { heightAt, tierAt } from "../../slice/kinematics.mjs";
import { navCellIndex } from "../../slice/arena/compile.mjs";
import { pointInShape } from "../../slice/geom.mjs";
import { shapeCentre, shapeRing } from "./mesh-builder.mjs";

export const DESERT_LOOK = Object.freeze({
  ground: Object.freeze([0.72, 0.6, 0.44]),
  palette: Object.freeze({
    tier: Object.freeze([0.86, 0.71, 0.47]),
    ramp: Object.freeze([0.8, 0.65, 0.43]),
    cliff: Object.freeze([0.76, 0.58, 0.37]),
    cliffDark: Object.freeze([0.6, 0.45, 0.29]),
    apron: Object.freeze([0.62, 0.49, 0.33]),
    kerb: Object.freeze([0.58, 0.47, 0.34]),
    steel: Object.freeze([0.5, 0.5, 0.44]),
    rock: Object.freeze([0.64, 0.45, 0.33]),
    sandbag: Object.freeze([0.74, 0.62, 0.43]),
    surface: Object.freeze({
      road: Object.freeze([0.56, 0.48, 0.38]),
      sand: Object.freeze([0.88, 0.74, 0.51]),
      mud: Object.freeze([0.42, 0.33, 0.22]),
      ice: Object.freeze([0.78, 0.86, 0.92]),
      oil: Object.freeze([0.09, 0.09, 0.1]),
    }),
  }),
  ripple: Object.freeze([0.76, 0.61, 0.4]),
  rippleTier: Object.freeze([0.74, 0.59, 0.38]),
  rut: Object.freeze([0.45, 0.38, 0.3]),
  clay: Object.freeze([0.64, 0.52, 0.38]),
  pebble: Object.freeze([0.5, 0.44, 0.38]),
  roof: Object.freeze([0.36, 0.36, 0.32]),
  slit: Object.freeze([0.12, 0.12, 0.11]),
  berm: Object.freeze([0.8, 0.66, 0.45]),
  dune: Object.freeze([
    Object.freeze([0.84, 0.68, 0.45]),
    Object.freeze([0.78, 0.62, 0.4]),
    Object.freeze([0.88, 0.73, 0.5]),
  ]),
  duneCrest: Object.freeze([0.93, 0.8, 0.58]),
  wind: Object.freeze([1, 0.4]),
  rippleStep: 1.7,
  rippleWidth: 0.14,
  rippleSample: 0.5,
  rippleWave: 0.35,
  rutGap: 0.85,
  rutWidth: 0.28,
  clayStep: 3.2,
  clayRadius: Object.freeze([0.5, 1]),
  pebbles: 70,
  pebbleRadius: Object.freeze([0.1, 0.24]),
  roofLift: 0.16,
  roofScale: 1.12,
  slitDrop: 0.55,
  slitHeight: 0.18,
  bermScale: 1.14,
  bermHeight: 0.24,
  duneSetback: 3,
  duneDepth: Object.freeze([6, 11]),
  duneHeight: Object.freeze([1.4, 3.6]),
  duneStep: 7,
  gateClear: 4,
  lift: 0.014,
});

const SALT_LOOK = Object.freeze({
  ...DESERT_LOOK,
  ground: Object.freeze([0.57, 0.6, 0.64]),
  palette: Object.freeze({
    ...DESERT_LOOK.palette,
    tier: Object.freeze([0.88, 0.85, 0.79]),
    ramp: Object.freeze([0.8, 0.76, 0.69]),
    cliff: Object.freeze([0.76, 0.72, 0.67]),
    cliffDark: Object.freeze([0.58, 0.55, 0.52]),
    apron: Object.freeze([0.53, 0.55, 0.57]),
    kerb: Object.freeze([0.62, 0.59, 0.55]),
    rock: Object.freeze([0.74, 0.7, 0.66]),
    surface: Object.freeze({ ...DESERT_LOOK.palette.surface, road: Object.freeze([0.54, 0.48, 0.41]), sand: Object.freeze([0.64, 0.65, 0.64]) }),
    bed: Object.freeze({ deep: Object.freeze([0.3, 0.42, 0.44]), ford: Object.freeze([0.62, 0.66, 0.62]), drained: Object.freeze([0.6, 0.56, 0.5]) }),
    water: Object.freeze({ deep: Object.freeze([0.3, 0.56, 0.6]), ford: Object.freeze([0.56, 0.76, 0.76]) }),
  }),
  ripple: Object.freeze([0.55, 0.57, 0.59]),
  rippleTier: Object.freeze([0.78, 0.74, 0.67]),
  clay: Object.freeze([0.64, 0.67, 0.71]),
  pebble: Object.freeze([0.66, 0.63, 0.6]),
  berm: Object.freeze([0.86, 0.84, 0.79]),
  dune: Object.freeze([Object.freeze([0.8, 0.78, 0.74]), Object.freeze([0.74, 0.71, 0.67]), Object.freeze([0.86, 0.84, 0.8])]),
  duneCrest: Object.freeze([0.93, 0.92, 0.89]),
});

const OASIS_LOOK = Object.freeze({
  ...DESERT_LOOK,
  palette: Object.freeze({
    ...DESERT_LOOK.palette,
    bed: Object.freeze({ deep: Object.freeze([0.1, 0.3, 0.3]), ford: Object.freeze([0.5, 0.5, 0.38]), drained: Object.freeze([0.5, 0.42, 0.3]) }),
    water: Object.freeze({ deep: Object.freeze([0.12, 0.5, 0.56]), ford: Object.freeze([0.3, 0.62, 0.62]) }),
  }),
  palms: 3,
});

const GORGE_LOOK = Object.freeze({
  ...DESERT_LOOK,
  ground: Object.freeze([0.7, 0.54, 0.39]),
  palette: Object.freeze({
    ...DESERT_LOOK.palette,
    tier: Object.freeze([0.66, 0.35, 0.22]),
    ramp: Object.freeze([0.88, 0.72, 0.5]),
    cliff: Object.freeze([0.56, 0.28, 0.17]),
    cliffDark: Object.freeze([0.4, 0.2, 0.12]),
    rock: Object.freeze([0.66, 0.4, 0.27]),
  }),
  rippleTier: Object.freeze([0.56, 0.29, 0.18]),
  dune: Object.freeze([Object.freeze([0.64, 0.4, 0.27]), Object.freeze([0.58, 0.35, 0.24]), Object.freeze([0.7, 0.45, 0.31])]),
  duneCrest: Object.freeze([0.78, 0.53, 0.37]),
  arch: Object.freeze({ from: Object.freeze([12.2, -0.2]), to: Object.freeze([26, 0.8]), rise: 4.4, thick: 1.1, width: 1.7, steps: 12 }),
});

export const DESERT_LOOKS = Object.freeze({ desert: DESERT_LOOK, salt: SALT_LOOK, oasis: OASIS_LOOK, gorge: GORGE_LOOK });

const PALM = Object.freeze({
  bark: Object.freeze([0.5, 0.37, 0.23]),
  ring: Object.freeze([0.4, 0.29, 0.18]),
  leaf: Object.freeze([Object.freeze([0.3, 0.5, 0.2]), Object.freeze([0.38, 0.58, 0.24])]),
  fronds: 9,
  reach: 2.2,
  droop: 1.1,
  lift: 0.45,
  width: 0.62,
  sections: 5,
  trunk: 0.26,
});

function hash(i, salt) {
  let t = (Math.imul(i + 1, 0x9e3779b1) ^ salt) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function bounds(ring) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

function unit([x, y]) {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}

function strokes(ring, inside, along, step, sample, offset = 0) {
  const [ux, uy] = along;
  const nx = -uy;
  const ny = ux;
  const b = bounds(ring);
  const corners = [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]];
  const across = corners.map(([x, y]) => x * nx + y * ny);
  const lengthwise = corners.map(([x, y]) => x * ux + y * uy);
  const s0 = Math.min(...lengthwise);
  const s1 = Math.max(...lengthwise);
  const out = [];
  for (let t = Math.min(...across) + step / 2 + offset; t <= Math.max(...across); t += step) {
    let run = null;
    for (let s = s0; s <= s1 + 1e-9; s += sample) {
      const x = ux * s + nx * t;
      const y = uy * s + ny * t;
      if (inside(x, y)) {
        if (run === null) run = [];
        run.push([x, y]);
      } else if (run !== null) {
        if (run.length > 1) out.push(run);
        run = null;
      }
    }
    if (run !== null && run.length > 1) out.push(run);
  }
  return out;
}

function ribbon(g, run, width, height, color, wave, n) {
  for (let k = 0; k + 1 < run.length; k += 1) {
    const [ax, ay] = run[k];
    const [bx, by] = run[k + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const l = Math.hypot(dx, dy) || 1;
    const ox = (-dy / l) * (width / 2);
    const oy = (dx / l) * (width / 2);
    const wa = wave * Math.sin((k + n) * 1.3);
    const wb = wave * Math.sin((k + 1 + n) * 1.3);
    const a = [ax + (-dy / l) * wa, ay + (dx / l) * wa];
    const b = [bx + (-dy / l) * wb, by + (dx / l) * wb];
    const p = (q, sx, sy) => [q[0] + sx, height(q[0] + sx, q[1] + sy), q[1] + sy];
    g.quad(p(a, ox, oy), p(b, ox, oy), p(b, -ox, -oy), p(a, -ox, -oy), color, [0, 1, 0]);
  }
}

function ripples(arena, world, ground, L, wind) {
  const lift = (x, y) => heightAt(world, x, y) + L.lift + 0.004;
  const across = [-wind[1], wind[0]];
  let n = 0;
  for (const surface of arena.surfaces) {
    if (surface.kind !== "sand") continue;
    const ring = shapeRing(surface.shape, 20);
    const inside = (x, y) => pointInShape(surface.shape, x, y) && tierAt(world, x, y) === 0 && !arena.surfaces.some((s) => s !== surface && s.kind !== "sand" && pointInShape(s.shape, x, y));
    for (const run of strokes(ring, inside, across, L.rippleStep, L.rippleSample)) ribbon(ground, run, L.rippleWidth, lift, L.ripple, L.rippleWave, (n += 3));
  }
  for (const tier of arena.tiers) {
    const ring = tier.shape.polygon;
    const inside = (x, y) => pointInShape(tier.shape, x, y) && tierAt(world, x, y) === tier.tier;
    for (const run of strokes(ring, inside, across, L.rippleStep * 1.2, L.rippleSample, 0.6)) ribbon(ground, run, L.rippleWidth * 1.2, lift, L.rippleTier, L.rippleWave, (n += 5));
  }
}

function ruts(arena, world, ground, L) {
  const lift = (x, y) => heightAt(world, x, y) + L.lift + 0.006;
  for (const surface of arena.surfaces) {
    if (surface.kind !== "road") continue;
    const ring = shapeRing(surface.shape, 20);
    let best = null;
    for (let i = 0; i < ring.length; i += 1) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!best || l > best.l) best = { l, d: unit([b[0] - a[0], b[1] - a[1]]) };
    }
    const [cx, cy] = shapeCentre(surface.shape);
    const nx = -best.d[1];
    const ny = best.d[0];
    const centre = cx * nx + cy * ny;
    const inside = (x, y) => pointInShape(surface.shape, x, y);
    for (const side of [-1, 1]) {
      const t = centre + side * L.rutGap;
      const s = ring.map(([x, y]) => x * best.d[0] + y * best.d[1]);
      const run = [];
      for (let u = Math.min(...s); u <= Math.max(...s); u += L.rippleSample) {
        const x = best.d[0] * u + nx * t;
        const y = best.d[1] * u + ny * t;
        if (inside(x, y)) run.push([x, y]);
        else if (run.length > 1) {
          ribbon(ground, run.splice(0), L.rutWidth, lift, L.rut, 0.04, side * 7);
        } else run.length = 0;
      }
      if (run.length > 1) ribbon(ground, run, L.rutWidth, lift, L.rut, 0.04, side * 7);
    }
  }
}

function open(arena, world, x, y) {
  if (!pointInShape({ polygon: arena.outline }, x, y)) return false;
  if (tierAt(world, x, y) !== 0) return false;
  if (arena.surfaces.some((s) => pointInShape(s.shape, x, y))) return false;
  const i = navCellIndex(arena.nav, x, y);
  return i >= 0 && arena.nav.blocked[i] === 0;
}

function wadi(arena, world, ground, decor, L) {
  const b = bounds(arena.outline);
  let k = 0;
  for (let y = b.minY + L.clayStep / 2; y < b.maxY; y += L.clayStep) {
    for (let x = b.minX + L.clayStep / 2; x < b.maxX; x += L.clayStep) {
      k += 1;
      const px = x + (hash(k, 11) - 0.5) * L.clayStep * 0.6;
      const py = y + (hash(k, 23) - 0.5) * L.clayStep * 0.6;
      if (!open(arena, world, px, py)) continue;
      const [r0, r1] = L.clayRadius;
      const r = r0 + (r1 - r0) * hash(k, 37);
      const h = heightAt(world, px, py) + L.lift + 0.002;
      ground.fill(shapeRing({ circle: [px, py, r] }, 6).map(([qx, qy], j) => [px + (qx - px) * (0.75 + 0.5 * hash(k * 7 + j, 41)), py + (qy - py) * (0.75 + 0.5 * hash(k * 7 + j, 43))]), () => h, L.clay);
    }
  }
  let placed = 0;
  for (let j = 0; j < L.pebbles * 6 && placed < L.pebbles; j += 1) {
    const px = b.minX + (b.maxX - b.minX) * hash(j, 101);
    const py = b.minY + (b.maxY - b.minY) * hash(j, 131);
    if (!open(arena, world, px, py)) continue;
    const [r0, r1] = L.pebbleRadius;
    const r = r0 + (r1 - r0) * hash(j, 151);
    const base = heightAt(world, px, py);
    decor.prism(shapeRing({ circle: [px, py, r] }, 5), base - 0.02, base + r * 0.5, L.pebble);
    placed += 1;
  }
}

function scaled(ring, k) {
  let cx = 0;
  let cy = 0;
  for (const [x, y] of ring) {
    cx += x / ring.length;
    cy += y / ring.length;
  }
  return ring.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
}

function bunkers(arena, world, layers, L, top) {
  const steel = layers.get("steel");
  const decor = layers.get("decor");
  for (const group of arena.view.solids) {
    if (group.material !== "steel") continue;
    for (const id of group.solids) {
      const shape = arena.solids[id].shape;
      if (!shape.polygon) continue;
      const ring = shapeRing(shape, 12);
      const [cx, cy] = shapeCentre(shape);
      const base = heightAt(world, cx, cy);
      const h = base + top(group.height);
      steel.prism(scaled(ring, L.roofScale), h, h + L.roofLift, L.roof);
      steel.prism(scaled(ring, 1.015), h - L.slitDrop - L.slitHeight, h - L.slitDrop, L.slit);
      decor.prism(scaled(ring, L.bermScale), base - 0.03, base + L.bermHeight, L.berm);
    }
  }
}

function insideOutline(outline, x, y) {
  return pointInShape({ polygon: outline }, x, y);
}

function dunes(arena, backdrop, L) {
  const outline = arena.outline;
  const n = outline.length;
  let k = 0;
  for (let i = 0; i < n; i += 1) {
    const a = outline[i];
    const b = outline[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 2) continue;
    const [ux, uy] = unit([b[0] - a[0], b[1] - a[1]]);
    let ox = uy;
    let oy = -ux;
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    if (insideOutline(outline, mx + ox * 0.5, my + oy * 0.5)) {
      ox = -ox;
      oy = -oy;
    }
    for (let s = L.duneStep / 2; s < len; s += L.duneStep) {
      k += 1;
      const px = a[0] + ux * s;
      const py = a[1] + uy * s;
      if (arena.markers.gates.some((g) => Math.hypot(g.at[0] - px, g.at[1] - py) < L.gateClear)) continue;
      const [d0, d1] = L.duneDepth;
      const depth = d0 + (d1 - d0) * hash(k, 211);
      const cx = px + ox * (L.duneSetback + depth / 2);
      const cy = py + oy * (L.duneSetback + depth / 2);
      const ring = [];
      for (let j = 0; j < 9; j += 1) {
        const t = (2 * Math.PI * j) / 9;
        const along = Math.cos(t) * L.duneStep * 0.75;
        const out = Math.sin(t) * (depth / 2);
        ring.push([cx + ux * along + ox * out, cy + uy * along + oy * out]);
      }
      if (ring.some(([x, y]) => insideOutline(outline, x, y))) continue;
      const [h0, h1] = L.duneHeight;
      const tall = h0 + (h1 - h0) * hash(k, 223);
      const color = L.dune[k % L.dune.length];
      backdrop.prism(ring, -0.02, tall * 0.55, color, color);
      backdrop.prism(scaled(ring, 0.62), tall * 0.55, tall, color, L.duneCrest);
    }
  }
}

export function palm(g, x, y, base, height, salt = 0) {
  const step = height / PALM.sections;
  const lean = 0.08 * (hash(salt, 311) - 0.5);
  for (let k = 0; k < PALM.sections; k += 1) {
    const r = PALM.trunk * (1.25 - (0.55 * k) / PALM.sections);
    const at = shapeRing({ circle: [x + lean * k * step, y, r] }, 8);
    g.prism(at, base + k * step, base + (k + 1) * step - 0.08, PALM.bark);
    g.prism(at, base + (k + 1) * step - 0.08, base + (k + 1) * step, PALM.ring);
  }
  const cx = x + lean * (PALM.sections - 1) * step;
  const top = base + height;
  for (let k = 0; k < PALM.fronds; k += 1) {
    const a = (2 * Math.PI * (k + 0.6 * hash(salt * 17 + k, 331))) / PALM.fronds;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const reach = PALM.reach * (0.85 + 0.3 * hash(salt * 17 + k, 347));
    const color = PALM.leaf[k % PALM.leaf.length];
    const spot = (along, side, h) => [cx + ux * reach * along - uy * side, top + h, y + uy * reach * along + ux * side];
    const w = PALM.width / 2;
    const heart = spot(0, 0, 0);
    const rib = spot(0.45, 0, PALM.lift);
    const left = spot(0.5, w, PALM.lift - 0.24);
    const right = spot(0.5, -w, PALM.lift - 0.24);
    const tip = spot(1, 0, PALM.lift - PALM.droop);
    for (const [p, q, r] of [[heart, rib, left], [heart, right, rib], [rib, tip, left], [rib, right, tip]]) {
      g.tri(p, q, r, color, [0, 1, 0]);
      g.tri(p, q, r, color, [0, -1, 0]);
    }
  }
}

function groves(arena, world, decor, L) {
  for (const cover of arena.cover) {
    if (cover.kind !== "canopy") continue;
    const [cx, cy] = shapeCentre(cover.shape);
    const base = heightAt(world, cx, cy);
    for (let k = 0; k < L.palms; k += 1) {
      const a = (2 * Math.PI * (k + hash(cover.id, 353))) / L.palms;
      const n = cover.id * 11 + k;
      palm(decor, cx + Math.cos(a) * 1.7, cy + Math.sin(a) * 1.7, base, 4.2 + 1.2 * hash(n, 359), n);
    }
  }
}

function rockArch(rock, { from, to, rise, thick, width, steps }, color) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const l = Math.hypot(dx, dy);
  const nx = (-dy / l) * (width / 2);
  const ny = (dx / l) * (width / 2);
  const rib = (k, over) => {
    const t = k / steps;
    const h = rise * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
    const wide = 1 + 0.5 * Math.abs(2 * t - 1);
    const y = over ? h + thick * wide : h;
    const x0 = from[0] + dx * t;
    const y0 = from[1] + dy * t;
    return [[x0 + nx * wide, y, y0 + ny * wide], [x0 - nx * wide, y, y0 - ny * wide]];
  };
  const dark = color.map((c) => c * 0.72);
  const crest = color.map((c) => Math.min(1, c * 1.16));
  const side = [nx, 0, ny];
  const back = [-nx, 0, -ny];
  for (let k = 0; k < steps; k += 1) {
    const [a, b] = rib(k, true);
    const [c, d] = rib(k + 1, true);
    const [e, f] = rib(k, false);
    const [g, h] = rib(k + 1, false);
    rock.quad(a, c, d, b, crest, [0, 1, 0]);
    rock.quad(e, g, h, f, dark, [0, -1, 0]);
    rock.quad(e, g, c, a, color, side);
    rock.quad(f, h, d, b, color, back);
  }
}

export function dressDesert(arena, world, layers, { top }, L = DESERT_LOOK) {
  const wind = unit(arena.weather?.storm?.heading ?? L.wind);
  ripples(arena, world, layers.get("ground"), L, wind);
  ruts(arena, world, layers.get("ground"), L);
  wadi(arena, world, layers.get("ground"), layers.get("decor"), L);
  if (layers.has("steel")) bunkers(arena, world, layers, L, top);
  dunes(arena, layers.get("backdrop"), L);
  if (L.palms) groves(arena, world, layers.get("decor"), L);
  if (L.arch) rockArch(layers.get("rock"), L.arch, L.palette.rock);
}
