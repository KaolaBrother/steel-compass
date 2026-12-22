import { turntableParapets } from "../../slice/arena/compile.mjs";
import { heightAt } from "../../slice/kinematics.mjs";
import { shapeRing } from "./mesh-builder.mjs";

export const FORECOURT_LOOK = Object.freeze({
  name: "forecourt",
  ground: Object.freeze([0.42, 0.43, 0.46]),
  seam: Object.freeze([0.3, 0.31, 0.34]),
  path: Object.freeze([0.5, 0.48, 0.45]),
  pillar: Object.freeze([0.5, 0.54, 0.62]),
  pillarTop: Object.freeze([0.62, 0.66, 0.74]),
  lintel: Object.freeze([0.36, 0.39, 0.46]),
  gallery: Object.freeze([0.56, 0.51, 0.45]),
  galleryTop: Object.freeze([0.34, 0.32, 0.31]),
  rail: Object.freeze([0.24, 0.25, 0.28]),
  post: Object.freeze([0.2, 0.21, 0.24]),
  flame: Object.freeze([1, 0.66, 0.32]),
  lamp: Object.freeze({ color: Object.freeze([1, 0.56, 0.22]), intensity: 34, range: 11, height: 2.6 }),
  palette: Object.freeze({ steel: Object.freeze([0.5, 0.54, 0.62]), kerb: Object.freeze([0.4, 0.42, 0.48]) }),
  seamStep: 3,
  seamWidth: 0.12,
  seamAngle: 28,
  pathWidth: 3,
  pathLength: 9,
  pillarStep: 3.4,
  pillarRadius: 0.42,
  pillarHeight: 4.2,
  pillarSetback: 1.4,
  lintelHeight: 0.35,
  galleryDepth: 3.4,
  galleryHeight: 3.2,
  gallerySetback: 3,
  railHeight: 0.5,
  postHeight: 2.2,
  bowlRadius: 0.26,
  lift: 0.014,
  gateClear: 4,
});

export const FOUNDRY_LOOK = Object.freeze({
  name: "foundry",
  ground: Object.freeze([0.21, 0.2, 0.21]),
  soot: Object.freeze([0.15, 0.145, 0.15]),
  belt: Object.freeze([0.1, 0.1, 0.11]),
  roller: Object.freeze([0.46, 0.44, 0.4]),
  hazard: Object.freeze([0.86, 0.66, 0.14]),
  deck: Object.freeze([0.34, 0.33, 0.33]),
  deckTop: Object.freeze([0.42, 0.4, 0.38]),
  strut: Object.freeze([0.26, 0.25, 0.25]),
  stack: Object.freeze([0.3, 0.27, 0.25]),
  stackTop: Object.freeze([0.72, 0.32, 0.12]),
  post: Object.freeze([0.18, 0.18, 0.19]),
  flame: Object.freeze([1, 0.74, 0.4]),
  lamp: Object.freeze({ color: Object.freeze([1, 0.62, 0.3]), intensity: 40, range: 12, height: 3 }),
  palette: Object.freeze({ steel: Object.freeze([0.42, 0.44, 0.5]), kerb: Object.freeze([0.3, 0.3, 0.33]) }),
  sootRadius: 2.4,
  beltWidth: 1.4,
  beltLength: 13,
  rollerStep: 0.9,
  rollerWidth: 0.12,
  hazardWidth: 0.22,
  deckWidth: 2,
  deckHeight: 3,
  deckThick: 0.25,
  deckSetback: 1.6,
  strutStep: 4,
  stackStep: 15,
  stackRadius: 1.2,
  stackHeight: 9,
  stackSetback: 6,
  postHeight: 2.8,
  bowlRadius: 0.28,
  lift: 0.014,
  gateClear: 4,
});

export const CITADEL_LOOKS = Object.freeze({ forecourt: FORECOURT_LOOK, foundry: FOUNDRY_LOOK });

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

function clipLine(outline, a, b, step = 0.5) {
  const out = [];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.ceil(len / step));
  let from = null;
  let last = null;
  for (let k = 0; k <= n; k += 1) {
    const p = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
    const inside = insideOutline(outline, p[0], p[1]);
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

function flagstones(arena, world, ground, L) {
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
    for (const [p, q] of clipLine(arena.outline, [ox - ux * span, oy - uy * span], [ox + ux * span, oy + uy * span])) {
      strip(ground, world, p, q, L.seamWidth, L.seam, L.lift);
    }
  }
  for (const g of arena.markers.gates) strip(ground, world, g.at, towardStart(arena, g.at, L.pathLength), L.pathWidth, L.path, L.lift * 1.5);
}

function colonnade(arena, backdrop, L) {
  const outline = arena.outline;
  for (const [a, b] of edges(outline)) {
    const { ux, uy, ox, oy, len } = outward(outline, a, b);
    const count = Math.max(1, Math.floor(len / L.pillarStep));
    let previous = null;
    for (let k = 0; k <= count; k += 1) {
      const s = (k / count) * len;
      const x = a[0] + ux * s + ox * L.pillarSetback;
      const y = a[1] + uy * s + oy * L.pillarSetback;
      if (nearGate(arena, x - ox * L.pillarSetback, y - oy * L.pillarSetback, L.gateClear)) {
        previous = null;
        continue;
      }
      backdrop.prism(shapeRing({ circle: [x, y, L.pillarRadius] }, 8), -0.02, L.pillarHeight, L.pillar, L.pillarTop);
      if (previous) {
        const r = L.pillarRadius * 0.7;
        backdrop.prism(shapeRing({ capsule: [previous[0], previous[1], x, y, r] }, 6), L.pillarHeight - L.lintelHeight, L.pillarHeight + 0.05, L.lintel, L.lintel);
      }
      previous = [x, y];
    }
    if (len < 2.4 || nearGate(arena, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, L.gateClear + 1)) continue;
    const s0 = L.gallerySetback;
    const s1 = s0 + L.galleryDepth;
    const ring = [
      [a[0] + ox * s0, a[1] + oy * s0],
      [b[0] + ox * s0, b[1] + oy * s0],
      [b[0] + ox * s1, b[1] + oy * s1],
      [a[0] + ox * s1, a[1] + oy * s1],
    ];
    backdrop.prism(ring, -0.02, L.galleryHeight, L.gallery, L.galleryTop);
    const rail = [
      [a[0] + ox * s0, a[1] + oy * s0],
      [b[0] + ox * s0, b[1] + oy * s0],
      [b[0] + ox * (s0 + 0.25), b[1] + oy * (s0 + 0.25)],
      [a[0] + ox * (s0 + 0.25), a[1] + oy * (s0 + 0.25)],
    ];
    backdrop.prism(rail, L.galleryHeight, L.galleryHeight + L.railHeight, L.rail, L.rail);
  }
}

export function dressForecourt(arena, world, layers, L = FORECOURT_LOOK) {
  flagstones(arena, world, layers.get("ground"), L);
  colonnade(arena, layers.get("backdrop"), L);
  lampPosts(arena, world, layers.get("decor"), L);
}

function lanesOf(arena, L) {
  const lanes = [];
  for (const p of arena.props) {
    if (p.kind !== "turntable") continue;
    for (const k of [0, 1]) {
      const [[a, b]] = turntableParapets(p, k);
      const ux = b[0] - a[0];
      const uy = b[1] - a[1];
      const l = Math.hypot(ux, uy) || 1;
      const reach = p.radius + L.beltLength;
      const [cx, cy] = p.at;
      lanes.push({ hub: p.at, radius: p.radius, from: [cx - (ux / l) * reach, cy - (uy / l) * reach], to: [cx + (ux / l) * reach, cy + (uy / l) * reach] });
    }
  }
  if (lanes.length === 0 && !arena.props.some((p) => p.kind === "freight")) {
    for (const g of arena.markers.gates) lanes.push({ hub: null, radius: 0, from: g.at, to: towardStart(arena, g.at, L.beltLength) });
  }
  return lanes;
}

function belt(g, world, from, to, L) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  strip(g, world, from, to, L.beltWidth, L.belt, L.lift);
  for (const side of [1, -1]) {
    const o = side * (L.beltWidth / 2 + L.hazardWidth / 2);
    strip(g, world, [from[0] + nx * o, from[1] + ny * o], [to[0] + nx * o, to[1] + ny * o], L.hazardWidth, L.hazard, L.lift);
  }
  const n = Math.floor(len / L.rollerStep);
  for (let k = 1; k < n; k += 1) {
    const cx = from[0] + ux * k * L.rollerStep;
    const cy = from[1] + uy * k * L.rollerStep;
    const w = L.beltWidth / 2 - 0.08;
    strip(g, world, [cx - ux * (L.rollerWidth / 2), cy - uy * (L.rollerWidth / 2)], [cx + ux * (L.rollerWidth / 2), cy + uy * (L.rollerWidth / 2)], w * 2, L.roller, L.lift * 1.6);
  }
}

function conveyors(arena, world, ground, L) {
  for (const lane of lanesOf(arena, L)) {
    for (const [p, q] of clipLine(arena.outline, lane.from, lane.to)) {
      if (!lane.hub) {
        belt(ground, world, p, q, L);
        continue;
      }
      const dp = Math.hypot(p[0] - lane.hub[0], p[1] - lane.hub[1]);
      const dq = Math.hypot(q[0] - lane.hub[0], q[1] - lane.hub[1]);
      const cut = lane.radius + 0.4;
      const ux = (q[0] - p[0]) / (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1);
      const uy = (q[1] - p[1]) / (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1);
      const s = (p[0] - lane.hub[0]) * ux + (p[1] - lane.hub[1]) * uy;
      const e = (q[0] - lane.hub[0]) * ux + (q[1] - lane.hub[1]) * uy;
      const at = (t) => [lane.hub[0] + ux * t, lane.hub[1] + uy * t];
      if (dp > cut && dq > cut && Math.sign(s) === Math.sign(e)) belt(ground, world, p, q, L);
      else {
        if (s < -cut) belt(ground, world, p, at(-cut), L);
        if (e > cut) belt(ground, world, at(cut), q, L);
      }
    }
  }
  const m = arena.markers;
  for (const at of [m.start, ...m.supply]) {
    ground.fill(shapeRing({ circle: [at[0], at[1], L.sootRadius] }, 16), (x, y) => heightAt(world, x, y) + L.lift * 0.5, L.soot);
  }
}

function catwalks(arena, backdrop, L) {
  const outline = arena.outline;
  let n = 0;
  for (const [a, b] of edges(outline)) {
    const { ux, uy, ox, oy, len } = outward(outline, a, b);
    if (len < 3) continue;
    const s0 = L.deckSetback;
    const s1 = s0 + L.deckWidth;
    const skip = nearGate(arena, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, L.gateClear + len / 2);
    if (!skip) {
      const ring = [
        [a[0] + ox * s0, a[1] + oy * s0],
        [b[0] + ox * s0, b[1] + oy * s0],
        [b[0] + ox * s1, b[1] + oy * s1],
        [a[0] + ox * s1, a[1] + oy * s1],
      ];
      backdrop.prism(ring, L.deckHeight - L.deckThick, L.deckHeight, L.deck, L.deckTop);
      const rail = [
        [a[0] + ox * s0, a[1] + oy * s0],
        [b[0] + ox * s0, b[1] + oy * s0],
        [b[0] + ox * (s0 + 0.1), b[1] + oy * (s0 + 0.1)],
        [a[0] + ox * (s0 + 0.1), a[1] + oy * (s0 + 0.1)],
      ];
      backdrop.prism(rail, L.deckHeight + 0.85, L.deckHeight + 0.95, L.strut, L.strut);
      const count = Math.max(1, Math.floor(len / L.strutStep));
      for (let k = 0; k <= count; k += 1) {
        const s = (k / count) * len;
        for (const off of [s0 + 0.15, s1 - 0.15]) {
          const x = a[0] + ux * s + ox * off;
          const y = a[1] + uy * s + oy * off;
          backdrop.prism(shapeRing({ circle: [x, y, 0.12] }, 5), -0.02, L.deckHeight - L.deckThick, L.strut, L.strut);
          if (off === s0 + 0.15) backdrop.prism(shapeRing({ circle: [x, y, 0.05] }, 4), L.deckHeight, L.deckHeight + 0.95, L.strut, L.strut);
        }
      }
    }
    const stacks = Math.floor(len / L.stackStep);
    for (let k = 0; k < stacks; k += 1) {
      const s = ((k + 0.5) / stacks) * len;
      const x = a[0] + ux * s + ox * L.stackSetback;
      const y = a[1] + uy * s + oy * L.stackSetback;
      if (nearGate(arena, x - ox * L.stackSetback, y - oy * L.stackSetback, L.gateClear)) continue;
      const h = L.stackHeight * (0.8 + 0.2 * ((n * 5) % 3) / 2);
      backdrop.prism(shapeRing({ circle: [x, y, L.stackRadius] }, 10), -0.02, h, L.stack, L.stackTop);
      n += 1;
    }
  }
}

export function dressFoundry(arena, world, layers, L = FOUNDRY_LOOK) {
  conveyors(arena, world, layers.get("ground"), L);
  catwalks(arena, layers.get("backdrop"), L);
  lampPosts(arena, world, layers.get("decor"), L);
}

export function dressCitadel(arena, world, layers, look) {
  if (look === FORECOURT_LOOK || look === "forecourt") dressForecourt(arena, world, layers);
  else dressFoundry(arena, world, layers);
}
