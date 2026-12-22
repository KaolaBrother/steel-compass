import { pointInShape } from "../../slice/geom.mjs";
import { heightAt } from "../../slice/kinematics.mjs";
import { ARENA_VIEW } from "../../slice/tuning.mjs";
import { shapeCentre, shapeRing } from "./mesh-builder.mjs";

export const HARBOUR_LOOK = Object.freeze({
  name: "harbour",
  ground: Object.freeze([0.3, 0.33, 0.37]),
  seam: Object.freeze([0.22, 0.24, 0.28]),
  path: Object.freeze([0.38, 0.4, 0.43]),
  plank: Object.freeze([0.4, 0.31, 0.22]),
  plankDark: Object.freeze([0.27, 0.21, 0.15]),
  pile: Object.freeze([0.17, 0.14, 0.12]),
  bollard: Object.freeze([0.2, 0.21, 0.24]),
  tower: Object.freeze([0.84, 0.84, 0.8]),
  band: Object.freeze([0.66, 0.16, 0.13]),
  lantern: Object.freeze([1, 0.88, 0.55]),
  post: Object.freeze([0.16, 0.17, 0.2]),
  flame: Object.freeze([1, 0.8, 0.5]),
  lamp: Object.freeze({ color: Object.freeze([1, 0.76, 0.46]), intensity: 32, range: 10, height: 2.6 }),
  palette: Object.freeze({
    apron: Object.freeze([0.04, 0.08, 0.16]),
    kerb: Object.freeze([0.34, 0.36, 0.42]),
    water: Object.freeze({ deep: Object.freeze([0.07, 0.15, 0.3]), ford: Object.freeze([0.16, 0.27, 0.38]) }),
    bed: Object.freeze({ deep: Object.freeze([0.06, 0.1, 0.16]), ford: Object.freeze([0.26, 0.28, 0.3]), drained: Object.freeze([0.3, 0.25, 0.18]), bar: Object.freeze([0.55, 0.5, 0.38]), quay: Object.freeze([0.36, 0.37, 0.4]) }),
  }),
  seamStep: 2.6,
  seamWidth: 0.1,
  seamAngle: -18,
  pathWidth: 2.8,
  pathLength: 8,
  pierStep: 6,
  pierLength: 3.2,
  pierWidth: 1.6,
  pierClear: 3,
  pierHeight: 0.22,
  pileRadius: 0.12,
  bollardStep: 3,
  bollardRadius: 0.16,
  bollardHeight: 0.45,
  towerRadius: 1.3,
  towerHeight: 7.5,
  bandHeight: 0.8,
  lanternHeight: 0.9,
  postHeight: 2.4,
  bowlRadius: 0.24,
  breakwater: Object.freeze([0.26, 0.27, 0.3]),
  breakwaterTop: Object.freeze([0.36, 0.37, 0.4]),
  foam: Object.freeze([0.1, 0.16, 0.26]),
  breakwaterStep: 3.6,
  breakwaterSetback: 2.4,
  breakwaterDepth: 1.6,
  breakwaterHeight: 0.7,
  waveSetback: Object.freeze([6, 9.5, 13]),
  waveWidth: 0.14,
  lift: 0.014,
  gateClear: 4,
});

export const SIEGE_LOOK = Object.freeze({
  name: "siege",
  ground: Object.freeze([0.34, 0.25, 0.2]),
  ash: Object.freeze([0.27, 0.2, 0.16]),
  path: Object.freeze([0.36, 0.3, 0.25]),
  ember: Object.freeze([0.95, 0.36, 0.1]),
  rubble: Object.freeze([0.42, 0.37, 0.33]),
  ruin: Object.freeze([0.22, 0.19, 0.18]),
  ruinTop: Object.freeze([0.62, 0.2, 0.08]),
  keep: Object.freeze([0.52, 0.47, 0.42]),
  keepTop: Object.freeze([0.38, 0.34, 0.3]),
  brazier: Object.freeze([1, 0.52, 0.18]),
  post: Object.freeze([0.18, 0.14, 0.12]),
  flame: Object.freeze([1, 0.56, 0.22]),
  lamp: Object.freeze({ color: Object.freeze([1, 0.5, 0.22]), intensity: 36, range: 11, height: 2.2 }),
  palette: Object.freeze({
    apron: Object.freeze([0.12, 0.07, 0.06]),
    kerb: Object.freeze([0.3, 0.25, 0.23]),
    water: Object.freeze({ deep: Object.freeze([0.12, 0.13, 0.2]), ford: Object.freeze([0.22, 0.22, 0.27]) }),
    bed: Object.freeze({ deep: Object.freeze([0.08, 0.08, 0.1]), ford: Object.freeze([0.26, 0.24, 0.22]), drained: Object.freeze([0.3, 0.25, 0.18]), bar: Object.freeze([0.45, 0.39, 0.3]), quay: Object.freeze([0.32, 0.29, 0.27]) }),
  }),
  ashRadius: 1.8,
  ashStep: 8,
  pathWidth: 2.6,
  pathLength: 8,
  rubbleStep: 2.2,
  rubbleSize: 0.45,
  rubbleHeight: 0.3,
  rubbleSetback: 1.1,
  ruinStep: 5,
  ruinDepth: 3.5,
  ruinSetback: 2.5,
  ruinHeight: Object.freeze([2.4, 4.2]),
  keepRadius: 0.8,
  keepHeight: 5.5,
  merlon: 0.28,
  postHeight: 1.9,
  bowlRadius: 0.32,
  lift: 0.014,
  gateClear: 4,
});

export const BEACH_LOOK = Object.freeze({
  ...HARBOUR_LOOK,
  name: "beach",
  ground: Object.freeze([0.7, 0.6, 0.45]),
  seam: Object.freeze([0.76, 0.66, 0.5]),
  path: Object.freeze([0.56, 0.48, 0.37]),
  palette: Object.freeze({
    ...HARBOUR_LOOK.palette,
    apron: Object.freeze([0.3, 0.28, 0.24]),
    kerb: Object.freeze([0.5, 0.45, 0.37]),
    tier: Object.freeze([0.5, 0.48, 0.38]),
    ramp: Object.freeze([0.62, 0.54, 0.41]),
    cliff: Object.freeze([0.56, 0.55, 0.53]),
    cliffDark: Object.freeze([0.36, 0.36, 0.36]),
  }),
  seamStep: 3.4,
  seamWidth: 0.22,
  seamAngle: -5,
  breakwater: Object.freeze([0.5, 0.44, 0.35]),
  breakwaterTop: Object.freeze([0.66, 0.57, 0.43]),
  craft: Object.freeze({
    step: 13,
    length: 6,
    width: 3.2,
    floor: 0.76,
    side: 1.4,
    rail: 0.24,
    ramp: 2.4,
    hull: Object.freeze([0.3, 0.35, 0.36]),
    deck: Object.freeze([0.2, 0.23, 0.24]),
    stripe: Object.freeze([0.16, 0.52, 0.34]),
  }),
});

export const SIEGE_LOOKS = Object.freeze({ harbour: HARBOUR_LOOK, siege: SIEGE_LOOK, beach: BEACH_LOOK });

function insideOutline(outline, x, y) {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i, i += 1) {
    const [xi, yi] = outline[i];
    const [xj, yj] = outline[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function edges(ring) {
  return ring.map((a, i) => [a, ring[(i + 1) % ring.length]]);
}

function outward(outline, a, b) {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const len = Math.hypot(ex, ey) || 1;
  let ox = ey / len;
  let oy = -ex / len;
  if (insideOutline(outline, (a[0] + b[0]) / 2 + ox * 0.5, (a[1] + b[1]) / 2 + oy * 0.5)) {
    ox = -ox;
    oy = -oy;
  }
  return { ux: ex / len, uy: ey / len, ox, oy, len };
}

function nearGate(arena, x, y, clear) {
  return arena.markers.gates.some((g) => Math.hypot(g.at[0] - x, g.at[1] - y) < clear);
}

function strip(g, world, from, to, width, color, lift) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const d = Math.hypot(dx, dy) || 1;
  const nx = (-dy / d) * (width / 2);
  const ny = (dx / d) * (width / 2);
  const h = (x, y) => [x, heightAt(world, x, y) + lift, y];
  g.quad(h(from[0] + nx, from[1] + ny), h(from[0] - nx, from[1] - ny), h(to[0] - nx, to[1] - ny), h(to[0] + nx, to[1] + ny), color, [0, 1, 0]);
}

function towardStart(arena, at, length) {
  const [sx, sy] = arena.markers.start;
  const dx = sx - at[0];
  const dy = sy - at[1];
  const d = Math.hypot(dx, dy) || 1;
  const l = Math.min(length, d);
  return [at[0] + (dx / d) * l, at[1] + (dy / d) * l];
}

function bounds(outline) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of outline) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

function wet(arena, x, y) {
  return arena.water.some((w) => pointInShape(w.shape, x, y));
}

function clipLine(arena, a, b, step = 0.5) {
  const out = [];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.ceil(len / step));
  let from = null;
  let last = null;
  for (let k = 0; k <= n; k += 1) {
    const p = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
    const inside = insideOutline(arena.outline, p[0], p[1]) && !wet(arena, p[0], p[1]);
    if (inside && from === null) from = p;
    if (!inside && from !== null) {
      out.push([from, last]);
      from = null;
    }
    last = p;
  }
  if (from !== null) out.push([from, last]);
  return out.filter(([p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 1);
}

function lampPosts(arena, world, decor, L) {
  for (const [x, y] of arena.view.lamps) {
    const base = heightAt(world, x, y);
    decor.prism(shapeRing({ circle: [x, y, 0.12] }, 6), base, base + L.postHeight, L.post);
    decor.prism(shapeRing({ circle: [x, y, L.bowlRadius] }, 8), base + L.postHeight, base + L.postHeight + 0.24, L.post, L.flame);
  }
}

function paths(arena, world, ground, L) {
  for (const g of arena.markers.gates) {
    for (const [p, q] of clipLine(arena, g.at, towardStart(arena, g.at, L.pathLength))) strip(ground, world, p, q, L.pathWidth, L.path, L.lift * 1.5);
  }
}

function paving(arena, world, ground, L) {
  const b = bounds(arena.outline);
  const a = (L.seamAngle * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const span = Math.hypot(b.maxX - b.minX, b.maxY - b.minY);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  for (let s = -span / 2; s <= span / 2; s += L.seamStep) {
    const ox = cx - uy * s;
    const oy = cy + ux * s;
    for (const [p, q] of clipLine(arena, [ox - ux * span, oy - uy * span], [ox + ux * span, oy + uy * span])) strip(ground, world, p, q, L.seamWidth, L.seam, L.lift);
  }
}

function tidal(arena) {
  const names = new Set();
  for (const p of arena.props) if (p.kind === "tide") for (const n of [...p.bars, ...p.quays]) names.add(n);
  return names;
}

function shoreEdges(arena) {
  const tide = tidal(arena);
  const out = [];
  for (const w of arena.water) {
    if (w.depth !== "deep" || w.ravine || tide.has(w.name)) continue;
    const ring = shapeRing(w.shape, 20);
    for (const [a, b] of edges(ring)) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.5) continue;
      const ux = (b[0] - a[0]) / len;
      const uy = (b[1] - a[1]) / len;
      let nx = -uy;
      let ny = ux;
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      if (pointInShape(w.shape, mx + nx * 0.3, my + ny * 0.3)) {
        nx = -nx;
        ny = -ny;
      }
      const land = mx + nx * 0.6;
      const landY = my + ny * 0.6;
      if (!insideOutline(arena.outline, land, landY) || wet(arena, land, landY)) continue;
      out.push({ a, b, len, ux, uy, nx: -nx, ny: -ny });
    }
  }
  return out;
}

function piers(arena, world, decor, L) {
  for (const e of shoreEdges(arena)) {
    const count = Math.floor(e.len / L.pierStep);
    for (let k = 0; k < count; k += 1) {
      const s = ((k + 0.5) / count) * e.len;
      const x0 = e.a[0] + e.ux * s;
      const y0 = e.a[1] + e.uy * s;
      const x1 = x0 + e.nx * L.pierLength;
      const y1 = y0 + e.ny * L.pierLength;
      const fx = x0 + e.nx * (L.pierLength + L.pierClear);
      const fy = y0 + e.ny * (L.pierLength + L.pierClear);
      if (!insideOutline(arena.outline, fx, fy) || !wet(arena, x1, y1) || !wet(arena, fx, fy)) continue;
      const hw = L.pierWidth / 2;
      const deck = [[x0 - e.ux * hw, y0 - e.uy * hw], [x0 + e.ux * hw, y0 + e.uy * hw], [x1 + e.ux * hw, y1 + e.uy * hw], [x1 - e.ux * hw, y1 - e.uy * hw]];
      decor.prism(deck, L.pierHeight - 0.08, L.pierHeight, L.plankDark, L.plank);
      for (const t of [0.35, 1]) {
        for (const side of [-1, 1]) {
          const px = x0 + e.nx * L.pierLength * t + e.ux * hw * 0.8 * side;
          const py = y0 + e.ny * L.pierLength * t + e.uy * hw * 0.8 * side;
          decor.prism(shapeRing({ circle: [px, py, L.pileRadius] }, 5), -0.3, L.pierHeight - 0.08, L.pile);
        }
      }
    }
    const bollards = Math.floor(e.len / L.bollardStep);
    for (let k = 0; k < bollards; k += 1) {
      const s = ((k + 0.5) / bollards) * e.len;
      const x = e.a[0] + e.ux * s - e.nx * 0.55;
      const y = e.a[1] + e.uy * s - e.ny * 0.55;
      if (nearGate(arena, x, y, L.gateClear)) continue;
      const base = heightAt(world, x, y);
      decor.prism(shapeRing({ circle: [x, y, L.bollardRadius] }, 6), base, base + L.bollardHeight, L.bollard);
    }
  }
}

function landingCraft(arena, world, decor, { craft: C }) {
  for (const e of shoreEdges(arena)) {
    const count = Math.floor(e.len / C.step);
    for (let k = 0; k < count; k += 1) {
      const s = ((k + 0.5) / count) * e.len;
      const at = (along, out) => [e.a[0] + e.ux * (s + along) + e.nx * out, e.a[1] + e.uy * (s + along) + e.ny * out];
      const slab = (a0, a1, o0, o1, from, to, color, top) => decor.prism([at(a0, o0), at(a1, o0), at(a1, o1), at(a0, o1)], from, to, color, top);
      const w = C.width / 2;
      const [bow, stern] = [0.4, 0.4 + C.length];
      slab(-w, w, bow, stern, -0.3, C.floor, C.hull, C.deck);
      for (const side of [-1, 1]) slab(side * w - C.rail / 2, side * w + C.rail / 2, bow, stern, C.floor, C.side, C.hull, C.stripe);
      slab(-w, w, stern - 1.5, stern, C.floor, C.side + 0.7, C.hull, C.stripe);
      const lip = (along, out, h) => { const [x, y] = at(along, out); return [x, h, y]; };
      const toe = bow - C.ramp;
      const [sx, sy] = at(0, toe);
      const sand = heightAt(world, sx, sy) + 0.05;
      decor.quad(lip(-w, bow, C.floor), lip(w, bow, C.floor), lip(w, toe, sand), lip(-w, toe, sand), C.deck, [0, 1, 0]);
    }
  }
}

function lighthouses(arena, world, decor, L) {
  for (const s of arena.solids) {
    if (s.material !== "rock") continue;
    const [cx, cy] = shapeCentre(s.shape);
    if (!wet(arena, cx, cy)) continue;
    const base = heightAt(world, cx, cy) + ARENA_VIEW.heights.full;
    const r = L.towerRadius;
    const bands = Math.floor(L.towerHeight / (2 * L.bandHeight));
    let h = base;
    for (let k = 0; k < bands; k += 1) {
      const rk = r * (1 - 0.06 * k);
      decor.prism(shapeRing({ circle: [cx, cy, rk] }, 12), h, h + L.bandHeight, L.tower);
      decor.prism(shapeRing({ circle: [cx, cy, rk * 0.98] }, 12), h + L.bandHeight, h + 2 * L.bandHeight, L.band);
      h += 2 * L.bandHeight;
    }
    decor.prism(shapeRing({ circle: [cx, cy, r * 0.62] }, 10), h, h + L.lanternHeight, L.lantern, L.lantern);
    decor.prism(shapeRing({ circle: [cx, cy, r * 0.75] }, 10), h + L.lanternHeight, h + L.lanternHeight + 0.25, L.band, L.band);
  }
}

function breakwater(arena, backdrop, L) {
  const outline = arena.outline;
  for (const [a, b] of edges(outline)) {
    const { ux, uy, ox, oy, len } = outward(outline, a, b);
    const count = Math.floor(len / L.breakwaterStep);
    for (let k = 0; k < count; k += 1) {
      const s = ((k + 0.5) / count) * len;
      const x = a[0] + ux * s;
      const y = a[1] + uy * s;
      if (nearGate(arena, x, y, L.gateClear)) continue;
      const w = L.breakwaterStep * 0.42;
      const s0 = L.breakwaterSetback;
      const s1 = s0 + L.breakwaterDepth;
      const ring = [
        [x - ux * w + ox * s0, y - uy * w + oy * s0],
        [x + ux * w + ox * s0, y + uy * w + oy * s0],
        [x + ux * w + ox * s1, y + uy * w + oy * s1],
        [x - ux * w + ox * s1, y - uy * w + oy * s1],
      ];
      backdrop.prism(ring, -0.02, L.breakwaterHeight * (0.8 + 0.2 * (k % 2)), L.breakwater, L.breakwaterTop);
    }
    for (const d of L.waveSetback) {
      const h = (px, py) => [px, -0.03, py];
      const p = [a[0] + ox * d, a[1] + oy * d];
      const q = [b[0] + ox * d, b[1] + oy * d];
      const hw = L.waveWidth / 2;
      backdrop.quad(h(p[0] - ox * hw, p[1] - oy * hw), h(p[0] + ox * hw, p[1] + oy * hw), h(q[0] + ox * hw, q[1] + oy * hw), h(q[0] - ox * hw, q[1] - oy * hw), L.foam, [0, 1, 0]);
    }
  }
}

export function dressHarbour(arena, world, layers, L = HARBOUR_LOOK) {
  const ground = layers.get("ground");
  paving(arena, world, ground, L);
  paths(arena, world, ground, L);
  const decor = layers.get("decor");
  if (L.craft) landingCraft(arena, world, decor, L);
  else piers(arena, world, decor, L);
  lighthouses(arena, world, decor, L);
  lampPosts(arena, world, decor, L);
  breakwater(arena, layers.get("backdrop"), L);
}

function ashes(arena, world, ground, L) {
  const b = bounds(arena.outline);
  let n = 0;
  for (let x = b.minX + L.ashStep / 2; x < b.maxX; x += L.ashStep) {
    for (let y = b.minY + L.ashStep / 2; y < b.maxY; y += L.ashStep) {
      n += 1;
      const ox = x + ((n * 37) % 11) / 11 * 2 - 1;
      const oy = y + ((n * 53) % 13) / 13 * 2 - 1;
      if (!insideOutline(arena.outline, ox, oy) || wet(arena, ox, oy)) continue;
      const r = L.ashRadius * (0.7 + 0.3 * ((n * 7) % 5) / 4);
      ground.fill(shapeRing({ circle: [ox, oy, r] }, 10), (px, py) => heightAt(world, px, py) + L.lift * 0.6, L.ash);
      if (n % 3 === 0) ground.fill(shapeRing({ circle: [ox, oy, r * 0.22] }, 6), (px, py) => heightAt(world, px, py) + L.lift, L.ember);
    }
  }
}

function rubbleAlongWalls(arena, world, decor, L) {
  for (const chunk of arena.chunks) {
    const [ax, ay] = chunk.a;
    const [bx, by] = chunk.b;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const nx = -(by - ay) / len;
    const ny = (bx - ax) / len;
    const n = Math.max(1, Math.round(len / L.rubbleStep));
    for (let k = 0; k < n; k += 1) {
      const t = (k + 0.5) / n;
      const side = (chunk.id + k) % 2 === 0 ? 1 : -1;
      const x = ax + (bx - ax) * t + nx * L.rubbleSetback * side;
      const y = ay + (by - ay) * t + ny * L.rubbleSetback * side;
      if (wet(arena, x, y) || !insideOutline(arena.outline, x, y)) continue;
      const base = heightAt(world, x, y);
      decor.box(x, base, y, L.rubbleSize, L.rubbleHeight, L.rubbleSize * 0.7, (chunk.id * 0.7 + k) % Math.PI, L.rubble);
    }
  }
}

function ruins(arena, backdrop, L) {
  const outline = arena.outline;
  let n = 0;
  for (const [a, b] of edges(outline)) {
    const { ux, uy, ox, oy, len } = outward(outline, a, b);
    const count = Math.floor(len / L.ruinStep);
    for (let k = 0; k < count; k += 1) {
      const s = ((k + 0.5) / count) * len;
      const x = a[0] + ux * s + ox * L.ruinSetback;
      const y = a[1] + uy * s + oy * L.ruinSetback;
      if (nearGate(arena, x - ox * L.ruinSetback, y - oy * L.ruinSetback, L.gateClear)) continue;
      const w = L.ruinStep * 0.42;
      const d = L.ruinDepth / 2;
      const ring = [
        [x - ux * w - ox * d, y - uy * w - oy * d],
        [x + ux * w - ox * d, y + uy * w - oy * d],
        [x + ux * w + ox * d, y + uy * w + oy * d],
        [x - ux * w + ox * d, y - uy * w + oy * d],
      ];
      const h = L.ruinHeight[n % 2] * (0.85 + 0.15 * ((n * 5) % 3));
      backdrop.prism(ring, -0.02, h, L.ruin, n % 3 === 0 ? L.ruinTop : L.ruin);
      n += 1;
    }
  }
}

function keep(at, world, decor, L) {
  const [x, y] = at;
  const base = heightAt(world, x, y);
  decor.prism(shapeRing({ circle: [x, y, L.keepRadius] }, 12), base, base + L.keepHeight, L.keep, L.keepTop);
  for (let k = 0; k < 6; k += 1) {
    const a = (k / 6) * 2 * Math.PI;
    const mx = x + Math.cos(a) * (L.keepRadius - L.merlon / 2);
    const my = y + Math.sin(a) * (L.keepRadius - L.merlon / 2);
    decor.box(mx, base + L.keepHeight, my, L.merlon, 0.35, L.merlon, a, L.keep);
  }
  decor.prism(shapeRing({ circle: [x, y, L.keepRadius * 0.45] }, 8), base + L.keepHeight, base + L.keepHeight + 0.3, L.keepTop, L.brazier);
}

export function dressSiege(arena, world, layers, L = SIEGE_LOOK) {
  const ground = layers.get("ground");
  ashes(arena, world, ground, L);
  paths(arena, world, ground, L);
  const decor = layers.get("decor");
  rubbleAlongWalls(arena, world, decor, L);
  for (const at of [arena.markers.beacon, arena.markers.secondBeacon]) if (at) keep(at, world, decor, L);
  lampPosts(arena, world, decor, L);
  ruins(arena, layers.get("backdrop"), L);
}

export function dressSiegeKit(arena, world, layers, look) {
  if (look === HARBOUR_LOOK || look === "harbour") dressHarbour(arena, world, layers);
  else if (look === BEACH_LOOK) dressHarbour(arena, world, layers, BEACH_LOOK);
  else dressSiege(arena, world, layers);
}

export function alarmLevel(arena, worldState, time) {
  if (!worldState) return 0;
  let level = 0;
  for (const p of arena.props) {
    if (p.kind !== "collapse") continue;
    const s = worldState.props[p.id];
    if (s.state === "warning") level = Math.max(level, 1);
    else if (s.state === "fallen" && s.t < ARENA_VIEW.weather.alarm.linger) level = Math.max(level, 1 - s.t / ARENA_VIEW.weather.alarm.linger);
  }
  if (level === 0) return 0;
  const A = ARENA_VIEW.weather.alarm;
  return level * (0.5 + 0.5 * Math.sin(time * A.rate * 2 * Math.PI));
}

export function createAlarm(engine, { arena, base = {} }) {
  const A = ARENA_VIEW.weather.alarm;
  const active = arena.props.some((p) => p.kind === "collapse");
  let from = { tint: base.tint ?? 0, temperature: base.temperature ?? 0 };
  let written = null;
  let writes = 0;
  let peak = 0;

  function write(k) {
    const tint = from.tint + (A.tint - from.tint) * k;
    const temperature = from.temperature + (A.temperature - from.temperature) * k;
    if (written && Math.abs(written.tint - tint) < 1e-4 && Math.abs(written.temperature - temperature) < 1e-4) return false;
    if (typeof engine?.set_tint === "function") engine.set_tint(tint);
    if (typeof engine?.set_temperature === "function") engine.set_temperature(temperature);
    written = { tint, temperature };
    writes += 1;
    return true;
  }

  return {
    active,
    update(worldState, time) {
      if (!active) return false;
      const k = alarmLevel(arena, worldState, time) * A.mix;
      peak = Math.max(peak, k);
      if (k === 0 && written === null) return false;
      const changed = write(k);
      if (k === 0) written = null;
      return changed;
    },
    reset(next = base) {
      from = { tint: next.tint ?? 0, temperature: next.temperature ?? 0 };
      written = null;
      peak = 0;
    },
    snapshot() {
      return { active, writes, peak, tint: written?.tint ?? from.tint, temperature: written?.temperature ?? from.temperature };
    },
  };
}
