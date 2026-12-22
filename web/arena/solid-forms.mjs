import { circleRing, counterClockwise, shapeCentre, shapeRing } from "./mesh-builder.mjs";

export const FORMS = Object.freeze({
  crate: Object.freeze({ frame: 0.17, sink: 0.07, bay: 2.1, plank: 1.14, beam: 0.6, brace: 0.74 }),
  steel: Object.freeze({ skin: 0.05, plinth: 0.2, lip: 0.3, bevel: 0.2, groove: 0.09, panel: 2.2, seam: 1.7, rivetStep: 0.7, rivet: 0.065, dark: 0.42, bright: 1.55, top: 0.84 }),
  brick: Object.freeze({ skin: 0.07, plinth: 0.24, coping: 0.2, rim: 0.34, sink: 0.09, core: 0.42, stone: Object.freeze([0.85, 3, 4.8]), foot: 0.8 }),
  rock: Object.freeze({ sides: 9, levels: Object.freeze([[0, 1, 0.04], [0.42, 0.98, 0.16], [0.86, 0.74, 0.3]]), step: 1.25, slant: 0.3, shade: 0.34, pile: 2.3, shelf: 0.5, brow: 0.35 }),
  canopy: Object.freeze({ trunk: 0.26, base: 2.2, skirt: 2.55, step: 1.7, puff: Object.freeze([1.05, 1.75]), drift: 0.55, lift: 0.2, rise: 1.05, sides: 8, shade: 0.4 }),
  house: Object.freeze({ eave: 0.28, pitch: 0.42, fascia: 0.14, window: Object.freeze([0.62, 0.8]), bay: 1.7, sill: 1.35, door: Object.freeze([0.85, 1.7]), glass: Object.freeze([0.2, 0.25, 0.3]), trim: Object.freeze([0.93, 0.89, 0.8]), wood: Object.freeze([0.36, 0.23, 0.14]), chimney: 0.62 }),
});

const UP = Object.freeze([0, 1, 0]);

export function chance(salt, k) {
  let h = Math.imul((salt | 0) + 1, 0x9e3779b1) ^ Math.imul((k | 0) + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

function tone(color, k) {
  return [color[0] * k, color[1] * k, color[2] * k];
}

function edgeOf(a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  return { a, b, length, ux, uy, nx: uy, ny: -ux };
}

function edgesOf(ring) {
  return ring.map((a, i) => edgeOf(a, ring[(i + 1) % ring.length]));
}

export function inward(input, depth) {
  const ring = counterClockwise(input);
  const edges = edgesOf(ring);
  return ring.map((p, i) => {
    const e = edges[(i + ring.length - 1) % ring.length];
    const f = edges[i];
    const mx = e.nx + f.nx;
    const my = e.ny + f.ny;
    const k = depth / Math.max(0.3, (mx * e.nx + my * e.ny));
    return [p[0] - mx * k, p[1] - my * k];
  });
}

export function room(ring) {
  const [cx, cy] = shapeCentre({ polygon: ring });
  return Math.min(...edgesOf(ring).map((e) => (e.a[0] - cx) * e.nx + (e.a[1] - cy) * e.ny));
}

function strip(g, e, s0, s1, h0, h1, depth, color) {
  const at = (s, h, d) => [e.a[0] + e.ux * s - e.nx * d, h, e.a[1] + e.uy * s - e.ny * d];
  g.quad(at(s0, h0, 0), at(s1, h0, 0), at(s1, h1, 0), at(s0, h1, 0), color, [e.nx, 0, e.ny]);
  g.quad(at(s0, h1, 0), at(s1, h1, 0), at(s1, h1, depth), at(s0, h1, depth), color, UP);
  g.quad(at(s0, h0, 0), at(s0, h1, 0), at(s0, h1, depth), at(s0, h0, depth), color, [-e.ux, 0, -e.uy]);
  g.quad(at(s1, h0, 0), at(s1, h1, 0), at(s1, h1, depth), at(s1, h0, depth), color, [e.ux, 0, e.uy]);
}

function brace(g, e, s0, s1, h0, h1, width, depth, color) {
  const at = (s, h) => [e.a[0] + e.ux * s - e.nx * depth, h, e.a[1] + e.uy * s - e.ny * depth];
  const l = Math.hypot(s1 - s0, h1 - h0) || 1;
  const os = (-(h1 - h0) / l) * (width / 2);
  const oh = ((s1 - s0) / l) * (width / 2);
  g.quad(at(s0 + os, h0 + oh), at(s0 - os, h0 - oh), at(s1 - os, h1 - oh), at(s1 + os, h1 + oh), color, [e.nx, 0, e.ny]);
}

function rim(g, outer, inner, height, drop, color) {
  for (let i = 0; i < outer.length; i += 1) {
    const j = (i + 1) % outer.length;
    const p = (q, h) => [q[0], h, q[1]];
    g.quad(p(outer[i], height), p(outer[j], height), p(inner[j], height), p(inner[i], height), color, UP);
    if (drop > 0) {
      const e = edgeOf(inner[i], inner[j]);
      g.quad(p(inner[i], height - drop), p(inner[j], height - drop), p(inner[j], height), p(inner[i], height), color, [-e.nx, 0, -e.ny]);
    }
  }
}

function slope(g, lower, h0, upper, h1, color) {
  for (let i = 0; i < lower.length; i += 1) {
    const j = (i + 1) % lower.length;
    const e = edgeOf(lower[i], lower[j]);
    g.quad([lower[i][0], h0, lower[i][1]], [lower[j][0], h0, lower[j][1]], [upper[j][0], h1, upper[j][1]], [upper[i][0], h1, upper[i][1]], color, [e.nx, 0.5, e.ny]);
  }
}

export function crate(g, input, base, top, color) {
  const F = FORMS.crate;
  const ring = counterClockwise(input);
  const frame = Math.min(F.frame, room(ring) * 0.3);
  const beam = tone(color, F.beam);
  const plank = tone(color, F.plank);
  g.prism(inward(ring, F.sink), base, top - F.sink, plank, plank);
  rim(g, ring, inward(ring, frame), top, F.sink, beam);
  const edges = edgesOf(ring);
  const bays = edges.map((e) => Math.max(1, Math.round(e.length / F.bay)));
  if (edges.length === 4) {
    bays[2] = bays[0];
    bays[3] = bays[1];
  }
  edges.forEach((e, i) => {
    if (e.length < frame * 2.5) {
      strip(g, e, 0, e.length, base, top, F.sink, beam);
      return;
    }
    strip(g, e, 0, e.length, base, base + frame, F.sink, beam);
    strip(g, e, 0, e.length, top - frame, top, F.sink, beam);
    const n = bays[i];
    for (let k = 0; k <= n; k += 1) {
      const s = Math.min(e.length - frame, Math.max(0, (e.length * k) / n - frame / 2));
      strip(g, e, s, s + frame, base + frame, top - frame, F.sink, beam);
      if (k === n) continue;
      const s0 = (e.length * k) / n + frame * 0.9;
      const s1 = (e.length * (k + 1)) / n - frame * 0.9;
      const [h0, h1] = k % 2 === 0 ? [base + frame, top - frame] : [top - frame, base + frame];
      brace(g, e, s0, s1, h0, h1, frame * 0.85, F.sink * 0.35, tone(color, F.brace));
    }
  });
  if (edges.length !== 4) return;
  for (const i of [0, 1]) {
    const e = edges[i];
    const f = edges[i + 2];
    for (let k = 1; k < bays[i]; k += 1) {
      const p = [e.a[0] + (e.b[0] - e.a[0]) * (k / bays[i]), e.a[1] + (e.b[1] - e.a[1]) * (k / bays[i])];
      const q = [f.b[0] + (f.a[0] - f.b[0]) * (k / bays[i]), f.b[1] + (f.a[1] - f.b[1]) * (k / bays[i])];
      const d = edgeOf(p, q);
      const w = frame / 2;
      const batten = [[p[0] + d.nx * w, p[1] + d.ny * w], [q[0] + d.nx * w, q[1] + d.ny * w], [q[0] - d.nx * w, q[1] - d.ny * w], [p[0] - d.nx * w, p[1] - d.ny * w]];
      const inset = Math.min(frame, d.length * 0.2);
      const run = (r, s) => [r[0] + d.ux * s, r[1] + d.uy * s];
      g.prism([run(batten[0], inset), run(batten[1], -inset), run(batten[2], -inset), run(batten[3], inset)], top - F.sink, top - 0.01, beam, beam);
    }
  }
}

export function plated(g, input, base, top, color) {
  const S = FORMS.steel;
  const ring = counterClockwise(input);
  const bevel = Math.min(S.bevel, room(ring) * 0.3);
  const skin = inward(ring, S.skin);
  const crown = inward(ring, bevel);
  const lip = top - S.lip;
  const dark = tone(color, S.dark);
  g.prism(ring, base, base + S.plinth, tone(color, 0.7), tone(color, 0.8));
  g.prism(skin, base + S.plinth, lip, color, color);
  slope(g, ring, lip, ring, top - bevel, tone(color, 1.08));
  slope(g, ring, top - bevel, crown, top, tone(color, S.bright));
  g.fill(crown, () => top, tone(color, S.top));
  for (const e of edgesOf(ring)) {
    const n = Math.floor(e.length / S.seam);
    for (let k = 1; k < n; k += 1) {
      const s = (e.length * k) / n;
      strip(g, e, s - 0.05, s + 0.05, base + S.plinth, lip, S.skin, dark);
    }
  }
  if (room(ring) < 0.55) return;
  rim(g, inward(ring, bevel + 0.27), inward(ring, bevel + 0.27 + S.groove), top + 0.006, 0, dark);
  const plate = edgesOf(inward(ring, bevel + 0.27));
  if (plate.length === 4) {
    const i = plate[0].length + plate[2].length >= plate[1].length + plate[3].length ? 0 : 1;
    const [e, f] = [plate[i], plate[i + 2]];
    const n = Math.round(e.length / S.panel);
    for (let k = 1; k < n; k += 1) {
      const p = [e.a[0] + ((e.b[0] - e.a[0]) * k) / n, e.a[1] + ((e.b[1] - e.a[1]) * k) / n];
      const q = [f.b[0] + ((f.a[0] - f.b[0]) * k) / n, f.b[1] + ((f.a[1] - f.b[1]) * k) / n];
      const d = edgeOf(p, q);
      const w = S.groove / 2;
      g.fill(counterClockwise([[p[0] + d.nx * w, p[1] + d.ny * w], [q[0] + d.nx * w, q[1] + d.ny * w], [q[0] - d.nx * w, q[1] - d.ny * w], [p[0] - d.nx * w, p[1] - d.ny * w]]), () => top + 0.006, dark);
    }
  }
  const line = inward(ring, bevel + 0.14);
  for (const e of edgesOf(line)) {
    const n = Math.max(1, Math.round(e.length / S.rivetStep));
    for (let k = 0; k < n; k += 1) {
      const t = (k + 0.5) / n;
      g.prism(circleRing(e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t, S.rivet, 5), top, top + 0.035, tone(color, S.bright));
    }
  }
}

export function coped(g, input, base, top, color) {
  const B = FORMS.brick;
  const ring = counterClockwise(input);
  const stone = [color[0] * B.stone[0], color[1] * B.stone[1], color[2] * B.stone[2]];
  g.prism(ring, base, base + B.plinth, tone(color, B.foot), color);
  g.prism(inward(ring, B.skin), base + B.plinth, top - B.coping, color, color);
  const edge = tone(stone, 0.86);
  if (room(ring) < B.rim * 2) {
    g.prism(ring, top - B.coping, top, edge, stone);
    return;
  }
  slope(g, ring, top - B.coping, ring, top, edge);
  rim(g, ring, inward(ring, B.rim), top, B.sink, stone);
  g.fill(inward(ring, B.rim), () => top - B.sink, tone(color, B.core));
}

function mound(g, outline, base, top, color, salt) {
  const R = FORMS.rock;
  const [cx, cy] = shapeCentre({ polygon: outline });
  const points = [];
  for (const e of edgesOf(outline)) {
    const n = Math.max(1, Math.round(e.length / R.step));
    for (let k = 0; k < n; k += 1) points.push([e.a[0] + ((e.b[0] - e.a[0]) * k) / n, e.a[1] + ((e.b[1] - e.a[1]) * k) / n]);
  }
  const turn = chance(salt, 1) * 2 * Math.PI;
  const reachOf = Math.max(...points.map(([x, y]) => Math.hypot(x - cx, y - cy))) || 1;
  const tilt = (x, y) => (((x - cx) * Math.cos(turn) + (y - cy) * Math.sin(turn)) / reachOf + 1) / 2;
  const levels = R.levels.map(([rise, reach, wander], j) => points.map(([x, y], i) => {
    const k = reach * (1 - wander * chance(salt + j * 131, i));
    const drop = j === 0 ? 0 : R.slant * tilt(x, y) + 0.12 * chance(salt + j * 57, i + 40);
    return [cx + (x - cx) * k, base + (top - base) * rise * (1 - drop), cy + (y - cy) * k];
  }));
  const shaded = (k) => tone(color, 1 - R.shade / 2 + R.shade * chance(salt, k));
  for (let j = 0; j + 1 < levels.length; j += 1) {
    for (let i = 0; i < points.length; i += 1) {
      const n = (i + 1) % points.length;
      const want = [levels[0][i][0] + levels[0][n][0] - cx * 2, 0.4 + j * 0.8, levels[0][i][2] + levels[0][n][2] - cy * 2];
      const [a, b, c, d] = [levels[j][i], levels[j][n], levels[j + 1][n], levels[j + 1][i]];
      const facet = shaded(j * 97 + (i >> 1) * 2);
      if ((i + j) % 2 === 0) {
        g.tri(a, b, c, facet, want);
        g.tri(a, c, d, shaded(j * 97 + i * 2 + 1), want);
      } else {
        g.tri(a, b, d, facet, want);
        g.tri(b, c, d, shaded(j * 97 + i * 2 + 1), want);
      }
    }
  }
  const last = levels[levels.length - 1];
  const off = Math.min(reachOf * 0.22, room(outline) * 0.4);
  const peak = [cx - Math.cos(turn) * off, top, cy - Math.sin(turn) * off];
  for (let i = 0; i < points.length; i += 1) g.tri(last[i], last[(i + 1) % points.length], peak, tone(shaded(900 + (i >> 1)), 1.14), UP);
}

export function boulder(g, shape, base, top, color, salt) {
  const R = FORMS.rock;
  const outline = counterClockwise(shapeRing(shape, R.sides));
  const reach = room(outline);
  if (reach < R.pile) {
    mound(g, outline, base, top, color, salt);
    return;
  }
  const shelf = base + (top - base) * R.shelf;
  const brow = inward(outline, R.brow);
  slope(g, outline, base, brow, shelf, tone(color, 0.86));
  g.fill(brow, () => shelf, tone(color, 0.94));
  const stone = (x, y, r, rise, k) => mound(g, counterClockwise(circleRing(x, y, r, R.sides)), shelf - 0.15, shelf + (top - shelf) * rise, tone(color, 0.92 + 0.16 * chance(salt, k)), salt * 13 + k);
  const [cx, cy] = shapeCentre(shape);
  const big = reach * 0.58;
  stone(cx, cy, big, 1, 0);
  const small = Math.min(reach * 0.42, 2.2);
  let k = 1;
  for (const e of edgesOf(inward(outline, small + R.brow * 0.6))) {
    const n = Math.max(1, Math.round(e.length / (small * 1.7)));
    for (let i = 0; i < n; i += 1) {
      const t = (i + 0.25 + 0.5 * chance(salt + 23, k)) / n;
      if (chance(salt + 29, k) > 0.1) stone(e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t, small * (0.66 + 0.34 * chance(salt + 31, k)), 0.35 + 0.5 * chance(salt + 37, k), k);
      k += 1;
    }
  }
}

function leafPuff(g, x, y, base, radius, rise, color, salt) {
  const C = FORMS.canopy;
  const turn = chance(salt, 3) * Math.PI;
  const rings = [[0, 1], [0.62, 0.78], [0.94, 0.36]].map(([up, out], j) => Array.from({ length: C.sides }, (_, i) => {
    const a = turn + (2 * Math.PI * (i + j * 0.5)) / C.sides;
    const r = radius * out * (0.88 + 0.2 * chance(salt + j * 17, i));
    return [x + Math.cos(a) * r, base + rise * up, y + Math.sin(a) * r];
  }));
  const hue = 0.82 + 0.36 * chance(salt, 77);
  const leaf = (k, lift) => tone([color[0] * (0.9 + 0.5 * chance(salt, 78)), color[1], color[2]], hue * lift * (1 - C.shade / 2 + C.shade * chance(salt, k)));
  for (let j = 0; j < 2; j += 1) {
    for (let i = 0; i < C.sides; i += 1) {
      const n = (i + 1) % C.sides;
      const want = [rings[0][i][0] + rings[0][n][0] - x * 2, 0.6 + j, rings[0][i][2] + rings[0][n][2] - y * 2];
      g.tri(rings[j][i], rings[j][n], rings[j + 1][i], leaf(j * 40 + i, 0.8 + j * 0.2), want);
      g.tri(rings[j][n], rings[j + 1][n], rings[j + 1][i], leaf(j * 40 + i + 20, 0.86 + j * 0.2), want);
    }
  }
  const tip = [x, base + rise, y];
  for (let i = 0; i < C.sides; i += 1) g.tri(rings[2][i], rings[2][(i + 1) % C.sides], tip, leaf(90 + i, 1.18), UP);
}

export function leafyCrown(g, shape, ground, color, bark, salt) {
  const C = FORMS.canopy;
  const [cx, cy] = shapeCentre(shape);
  const ring = counterClockwise(shapeRing(shape, 14));
  const base = ground + C.base;
  g.prism(circleRing(cx, cy, C.trunk, 7), ground, base + 0.2, bark);
  for (let k = 0; k < 4; k += 1) {
    const a = chance(salt, 60) * Math.PI + (k * Math.PI) / 2;
    const reach = Math.min(1.5, room(ring) * 0.55);
    g.prism(circleRing(cx + Math.cos(a) * reach, cy + Math.sin(a) * reach, C.trunk * 0.55, 5), ground, base + 0.2, tone(bark, 0.85));
  }
  g.prism(inward(ring, 0.22), base, ground + C.skirt, tone(color, 0.52), tone(color, 0.6));
  let n = 0;
  const put = (px, py, r, lift, loose) => {
    const x = px + (cx - px) * loose * chance(salt + 11, n) + (chance(salt + 13, n) - 0.5) * C.drift * (loose > 0 ? 0 : 1);
    const y = py + (cy - py) * loose * chance(salt + 11, n) + (chance(salt + 17, n) - 0.5) * C.drift * (loose > 0 ? 0 : 1);
    leafPuff(g, x, y, base + 0.12 + lift, r, C.rise * (0.8 + 0.35 * chance(salt, n)), color, salt * 31 + n);
    n += 1;
  };
  const [r0, r1] = C.puff;
  const reach = room(ring);
  const loops = Math.max(1, Math.round(reach / C.step));
  for (let j = 0; j < loops; j += 1) {
    const loop = inward(ring, Math.min(reach * 0.96, r0 * 1.1 + j * C.step));
    for (const e of edgesOf(loop)) {
      if (e.length < 0.2) continue;
      const count = Math.max(1, Math.round(e.length / C.step));
      for (let k = 0; k < count; k += 1) {
        const t = (k + 0.5 * (j % 2)) / count;
        put(e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t, j === 0 ? r0 * (0.72 + 0.5 * chance(salt + 5, n)) : r0 + (r1 - r0) * chance(salt + 5, n), j * C.lift + 0.22 * chance(salt + 19, n), j === 0 ? 0.24 : 0);
      }
    }
  }
  put(cx, cy, r1, loops * C.lift, 0);
}

function opening(g, e, s, width, h0, h1, fill, trim) {
  const at = (o, h, d) => [e.a[0] + e.ux * (s + o) + e.nx * d, h, e.a[1] + e.uy * (s + o) + e.ny * d];
  const out = [e.nx, 0, e.ny];
  const w = width / 2;
  const t = 0.09;
  g.quad(at(-w - t, h0 - t, 0.03), at(w + t, h0 - t, 0.03), at(w + t, h1 + t, 0.03), at(-w - t, h1 + t, 0.03), trim, out);
  g.quad(at(-w, h0, 0.05), at(w, h0, 0.05), at(w, h1, 0.05), at(-w, h1, 0.05), fill, out);
}

export function house(g, input, base, wallTop, plaster, tile, salt, { ridge = true } = {}) {
  const H = FORMS.house;
  const ring = counterClockwise(input);
  const edges = edgesOf(ring);
  g.prism(ring, base, wallTop, plaster, plaster);
  g.prism(inward(ring, -0.05), base, base + 0.35, tone(plaster, 0.62), tone(plaster, 0.7));
  edges.forEach((e, i) => {
    const n = Math.floor((e.length - 0.6) / H.bay);
    if (n < 1) return;
    const door = i === 0 ? Math.floor(n * chance(salt, 5)) : -1;
    for (let k = 0; k < n; k += 1) {
      const s = (e.length * (k + 0.5)) / n;
      if (k === door) opening(g, e, s, H.door[0], base + 0.04, base + H.door[1], H.wood, H.trim);
      else opening(g, e, s, H.window[0], base + H.sill, base + H.sill + H.window[1], H.glass, H.trim);
      if (wallTop - base > 4.2) opening(g, e, s, H.window[0], base + H.sill + 1.75, base + H.sill + 1.75 + H.window[1], H.glass, H.trim);
    }
  });
  if (!ridge || edges.length !== 4) return;
  const eaves = inward(ring, -H.eave);
  g.prism(eaves, wallTop, wallTop + H.fascia, tone(H.wood, 1.1), tile);
  const roof = edgesOf(eaves);
  const along = roof[0].length + roof[2].length >= roof[1].length + roof[3].length ? 0 : 1;
  const mid = (e, t) => [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
  const p = mid(roof[along + 1], 0.5);
  const q = mid(roof[(along + 3) % 4], 0.5);
  const half = (roof[along + 1].length + roof[(along + 3) % 4].length) / 4;
  const high = wallTop + H.fascia + half * 2 * H.pitch;
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const hip = Math.min(l * 0.3, half * 0.75);
  const r0 = [p[0] + ((q[0] - p[0]) / l) * hip, high, p[1] + ((q[1] - p[1]) / l) * hip];
  const r1 = [q[0] - ((q[0] - p[0]) / l) * hip, high, q[1] - ((q[1] - p[1]) / l) * hip];
  const lift = (c) => [c[0], wallTop + H.fascia, c[1]];
  const A = roof[along];
  const B = roof[along + 1];
  const C = roof[(along + 2) % 4];
  const D = roof[(along + 3) % 4];
  g.quad(lift(A.a), lift(A.b), r0, r1, tone(tile, 1.06), [A.nx, 0.8, A.ny]);
  g.tri(lift(B.a), lift(B.b), r0, tone(tile, 0.9), [B.nx, 0.8, B.ny]);
  g.quad(lift(C.a), lift(C.b), r1, r0, tone(tile, 0.96), [C.nx, 0.8, C.ny]);
  g.tri(lift(D.a), lift(D.b), r1, tone(tile, 0.86), [D.nx, 0.8, D.ny]);
  const cap = edgeOf([r0[0], r0[2]], [r1[0], r1[2]]);
  const w = 0.1;
  g.prism([[r0[0] + cap.nx * w, r0[2] + cap.ny * w], [r1[0] + cap.nx * w, r1[2] + cap.ny * w], [r1[0] - cap.nx * w, r1[2] - cap.ny * w], [r0[0] - cap.nx * w, r0[2] - cap.ny * w]], high - 0.08, high + 0.07, tone(tile, 0.72), tone(tile, 1.2));
  const t = 0.24 + 0.5 * chance(salt, 9);
  const at = [r0[0] + (r1[0] - r0[0]) * t + cap.nx * half * 0.4, r0[2] + (r1[2] - r0[2]) * t + cap.ny * half * 0.4];
  const yaw = Math.atan2(cap.ux, cap.uy);
  const c = H.chimney;
  g.box(at[0], wallTop, at[1], c, high - wallTop + 0.45, c, yaw, tone(plaster, 0.72));
  g.box(at[0], high + 0.45, at[1], c + 0.16, 0.14, c + 0.16, yaw, tone(plaster, 0.95));
  g.box(at[0], high + 0.59, at[1], c * 0.5, 0.05, c * 0.5, yaw, [0.05, 0.045, 0.04]);
}
