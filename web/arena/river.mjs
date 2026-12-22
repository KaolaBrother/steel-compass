import { heightAt } from "../../slice/kinematics.mjs";
import { shapeCentre, shapeRing } from "./mesh-builder.mjs";

export const FORT_LOOK = Object.freeze({
  name: "fort",
  ground: Object.freeze([0.4, 0.41, 0.29]),
  turfDark: Object.freeze([0.33, 0.35, 0.24]),
  path: Object.freeze([0.5, 0.44, 0.34]),
  kerb: Object.freeze([0.66, 0.6, 0.5]),
  kerbTop: Object.freeze([0.76, 0.71, 0.6]),
  rampart: Object.freeze([0.58, 0.52, 0.43]),
  rampartTop: Object.freeze([0.38, 0.42, 0.27]),
  bastion: Object.freeze([0.7, 0.63, 0.52]),
  bastionTop: Object.freeze([0.5, 0.47, 0.4]),
  post: Object.freeze([0.2, 0.18, 0.17]),
  flame: Object.freeze([1, 0.62, 0.24]),
  lamp: Object.freeze({ color: Object.freeze([1, 0.6, 0.3]), intensity: 34, range: 9, height: 2.2 }),
  kerbHeight: 0.35,
  kerbWidth: 0.35,
  rampartDepth: 3.2,
  rampartHeight: 2.4,
  rampartSetback: 0.9,
  bastionReach: 3.4,
  bastionHeight: 3,
  furrowStep: 3.4,
  furrowWidth: 0.6,
  pathWidth: 2.6,
  pathLength: 8,
  postHeight: 1.6,
  bowlRadius: 0.32,
  lift: 0.014,
  gateClear: 4,
});

export const FOREST_LOOK = Object.freeze({
  name: "forest",
  ground: Object.freeze([0.22, 0.3, 0.22]),
  clearing: Object.freeze([0.36, 0.4, 0.28]),
  trail: Object.freeze([0.36, 0.3, 0.22]),
  rim: Object.freeze([0.42, 0.4, 0.37]),
  rimTop: Object.freeze([0.52, 0.5, 0.46]),
  bark: Object.freeze([0.28, 0.2, 0.14]),
  needles: Object.freeze([
    Object.freeze([0.12, 0.26, 0.16]),
    Object.freeze([0.15, 0.31, 0.18]),
    Object.freeze([0.1, 0.22, 0.15]),
  ]),
  post: Object.freeze([0.24, 0.18, 0.12]),
  flame: Object.freeze([1, 0.82, 0.5]),
  lamp: Object.freeze({ color: Object.freeze([1, 0.78, 0.5]), intensity: 30, range: 8.5, height: 2.4 }),
  clearingRadius: 4.2,
  trailWidth: 2.2,
  trailLength: 9,
  pineStep: 3.1,
  pineRows: Object.freeze([1.6, 4.4]),
  pineHeight: Object.freeze([4.2, 6.4]),
  pineRadius: 1.5,
  rimStep: 1.6,
  rimRadius: 0.45,
  rimHeight: 0.55,
  postHeight: 2,
  bowlRadius: 0.22,
  lift: 0.014,
  gateClear: 4,
});

export const RIVER_LOOKS = Object.freeze({ fort: FORT_LOOK, forest: FOREST_LOOK });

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
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  if (insideOutline(outline, mx + ox * 0.5, my + oy * 0.5)) {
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

function lampPosts(arena, world, decor, L) {
  for (const [x, y] of arena.view.lamps) {
    const base = heightAt(world, x, y);
    decor.prism(shapeRing({ circle: [x, y, 0.12] }, 6), base, base + L.postHeight, L.post);
    decor.prism(shapeRing({ circle: [x, y, L.bowlRadius] }, 8), base + L.postHeight, base + L.postHeight + 0.22, L.post, L.flame);
  }
}

function waterBodies(arena) {
  return arena.view.water.map((id) => arena.water[id]).filter((w) => w.ravine !== true);
}

function ravines(arena) {
  return arena.view.water.map((id) => arena.water[id]).filter((w) => w.ravine === true);
}

function kerbs(arena, world, decor, L) {
  for (const w of waterBodies(arena)) {
    for (const [a, b] of edges(shapeRing(w.shape, 20))) {
      const ex = b[0] - a[0];
      const ey = b[1] - a[1];
      const len = Math.hypot(ex, ey) || 1;
      const ox = (ey / len) * (L.kerbWidth / 2);
      const oy = (-ex / len) * (L.kerbWidth / 2);
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      if (!insideOutline(arena.outline, mx, my)) continue;
      const base = heightAt(world, mx, my);
      const ring = [[a[0] + ox, a[1] + oy], [b[0] + ox, b[1] + oy], [b[0] - ox, b[1] - oy], [a[0] - ox, a[1] - oy]];
      decor.prism(ring, base - 0.02, base + L.kerbHeight, L.kerb, L.kerbTop);
    }
  }
}

function furrows(arena, world, ground, L) {
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const [x, y] of arena.outline) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  for (let x = minX + L.furrowStep / 2; x < maxX; x += L.furrowStep) {
    let from = null;
    for (let y = Math.floor(minY); y <= Math.ceil(maxY) + 1; y += 1) {
      const inside = y <= maxY && insideOutline(arena.outline, x, y) && insideOutline(arena.outline, x + 1.2, y);
      if (inside && from === null) from = y;
      if (!inside && from !== null) {
        if (y - 1 - from > 2) strip(ground, world, [x, from + 0.5], [x + 1.2, y - 1.5], L.furrowWidth, L.turfDark, L.lift);
        from = null;
      }
    }
  }
}

function ramparts(arena, backdrop, L) {
  const outline = arena.outline;
  for (const [a, b] of edges(outline)) {
    const { ux, uy, ox, oy, len } = outward(outline, a, b);
    if (len < 2.4) continue;
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    if (nearGate(arena, mx, my, L.gateClear)) {
      const half = len / 2 - L.gateClear;
      if (half <= 0.5) continue;
      for (const side of [-1, 1]) {
        const c = [mx + ux * side * (L.gateClear + half / 2), my + uy * side * (L.gateClear + half / 2)];
        const h = half / 2;
        const s = L.rampartSetback;
        const ring = [
          [c[0] - ux * h + ox * s, c[1] - uy * h + oy * s],
          [c[0] + ux * h + ox * s, c[1] + uy * h + oy * s],
          [c[0] + ux * h + ox * (s + L.rampartDepth), c[1] + uy * h + oy * (s + L.rampartDepth)],
          [c[0] - ux * h + ox * (s + L.rampartDepth), c[1] - uy * h + oy * (s + L.rampartDepth)],
        ];
        backdrop.prism(ring, -0.02, L.rampartHeight, L.rampart, L.rampartTop);
      }
      continue;
    }
    const s = L.rampartSetback;
    const ring = [
      [a[0] + ox * s, a[1] + oy * s],
      [b[0] + ox * s, b[1] + oy * s],
      [b[0] + ox * (s + L.rampartDepth), b[1] + oy * (s + L.rampartDepth)],
      [a[0] + ox * (s + L.rampartDepth), a[1] + oy * (s + L.rampartDepth)],
    ];
    backdrop.prism(ring, -0.02, L.rampartHeight, L.rampart, L.rampartTop);
  }
  outline.forEach((p, i) => {
    const prev = outline[(i + outline.length - 1) % outline.length];
    const next = outline[(i + 1) % outline.length];
    const a = outward(outline, prev, p);
    const b = outward(outline, p, next);
    let dx = a.ox + b.ox;
    let dy = a.oy + b.oy;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d;
    dy /= d;
    if (nearGate(arena, p[0], p[1], L.gateClear + 1)) return;
    const tip = [p[0] + dx * (L.rampartSetback + L.rampartDepth + L.bastionReach), p[1] + dy * (L.rampartSetback + L.rampartDepth + L.bastionReach)];
    const side = 2.6;
    const root = [p[0] + dx * L.rampartSetback, p[1] + dy * L.rampartSetback];
    const ring = [
      [root[0] - dy * side, root[1] + dx * side],
      tip,
      [root[0] + dy * side, root[1] - dx * side],
    ];
    backdrop.prism(ring, -0.02, L.bastionHeight, L.bastion, L.bastionTop);
  });
}

function fortPaths(arena, world, ground, L) {
  for (const g of arena.markers.gates) strip(ground, world, g.at, towardStart(arena, g.at, L.pathLength), L.pathWidth, L.path, L.lift * 1.5);
}

export function dressFort(arena, world, layers, L = FORT_LOOK) {
  furrows(arena, world, layers.get("ground"), L);
  fortPaths(arena, world, layers.get("ground"), L);
  kerbs(arena, world, layers.get("decor"), L);
  ramparts(arena, layers.get("backdrop"), L);
  lampPosts(arena, world, layers.get("decor"), L);
}

function clearings(arena, world, ground, L) {
  const m = arena.markers;
  const spots = [m.start, ...m.supply, ...m.perches, ...m.gates.map((g) => g.at)];
  for (const [x, y] of spots) {
    ground.fill(shapeRing({ circle: [x, y, L.clearingRadius] }, 18), (px, py) => heightAt(world, px, py) + L.lift, L.clearing);
  }
  for (const g of m.gates) strip(ground, world, g.at, towardStart(arena, g.at, L.trailLength), L.trailWidth, L.trail, L.lift * 1.5);
}

function rimRocks(arena, world, rock, L) {
  for (const w of ravines(arena)) {
    const ring = shapeRing(w.shape, 20);
    const [cx, cy] = shapeCentre(w.shape);
    for (const [a, b] of edges(ring)) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.floor(len / L.rimStep));
      for (let k = 0; k < n; k += 1) {
        const t = (k + 0.5) / n;
        const x = a[0] + (b[0] - a[0]) * t;
        const y = a[1] + (b[1] - a[1]) * t;
        if (!insideOutline(arena.outline, x, y)) continue;
        const dx = x - cx;
        const dy = y - cy;
        const d = Math.hypot(dx, dy) || 1;
        const px = x + (dx / d) * 0.25;
        const py = y + (dy / d) * 0.25;
        const r = L.rimRadius * (0.75 + 0.5 * (((k * 7) % 5) / 4));
        const base = heightAt(world, px, py);
        rock.prism(shapeRing({ circle: [px, py, r] }, 6), base - 0.02, base + L.rimHeight * (0.6 + (((k * 3) % 4) / 6)), L.rim, L.rimTop);
      }
    }
  }
}

function pine(g, x, y, height, radius, color, bark) {
  g.prism(shapeRing({ circle: [x, y, radius * 0.18] }, 5), -0.02, height * 0.3, bark);
  const tiers = 3;
  for (let k = 0; k < tiers; k += 1) {
    const base = height * (0.22 + 0.24 * k);
    const r = radius * (1 - k * 0.28);
    g.prism(shapeRing({ circle: [x, y, r] }, 7), base, base + height * 0.3, color, color);
  }
}

function pines(arena, backdrop, L) {
  const outline = arena.outline;
  let n = 0;
  for (const [a, b] of edges(outline)) {
    const { ux, uy, ox, oy, len } = outward(outline, a, b);
    const count = Math.floor(len / L.pineStep);
    L.pineRows.forEach((offset, row) => {
      for (let k = 0; k <= count; k += 1) {
        const s = ((k + (row % 2) * 0.5) / Math.max(1, count)) * len;
        const x = a[0] + ux * s + ox * offset;
        const y = a[1] + uy * s + oy * offset;
        if (insideOutline(outline, x, y) || nearGate(arena, x, y, L.gateClear)) continue;
        const [lo, hi] = L.pineHeight;
        const h = lo + (((n * 5 + row * 3) % 7) / 6) * (hi - lo);
        pine(backdrop, x, y, h, L.pineRadius * (0.85 + ((n % 3) * 0.15)), L.needles[n % L.needles.length], L.bark);
        n += 1;
      }
    });
  }
}

export function dressForest(arena, world, layers, L = FOREST_LOOK) {
  clearings(arena, world, layers.get("ground"), L);
  rimRocks(arena, world, layers.get("rock"), L);
  pines(arena, layers.get("backdrop"), L);
  lampPosts(arena, world, layers.get("decor"), L);
}

export function dressRiver(arena, world, layers, look) {
  if (look === FOREST_LOOK || look === "forest") dressForest(arena, world, layers);
  else dressFort(arena, world, layers);
}
