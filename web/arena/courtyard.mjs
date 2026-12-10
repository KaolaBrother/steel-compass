import { heightAt } from "../../slice/kinematics.mjs";
import { ARENA_VIEW, TERRAIN } from "../../slice/tuning.mjs";
import { shapeCentre, shapeRing } from "./mesh-builder.mjs";

export const COURTYARD_LOOK = Object.freeze({
  ground: Object.freeze([0.53, 0.47, 0.38]),
  pavingDark: Object.freeze([0.45, 0.4, 0.32]),
  road: Object.freeze([0.4, 0.38, 0.36]),
  rim: Object.freeze([0.78, 0.74, 0.66]),
  rimTop: Object.freeze([0.86, 0.83, 0.76]),
  spray: Object.freeze([0.72, 0.86, 0.95]),
  plaster: Object.freeze([
    Object.freeze([0.86, 0.78, 0.62]),
    Object.freeze([0.8, 0.66, 0.5]),
    Object.freeze([0.9, 0.84, 0.72]),
    Object.freeze([0.74, 0.6, 0.48]),
  ]),
  roof: Object.freeze([
    Object.freeze([0.62, 0.27, 0.18]),
    Object.freeze([0.52, 0.24, 0.17]),
    Object.freeze([0.42, 0.33, 0.29]),
  ]),
  garden: Object.freeze([0.34, 0.46, 0.25]),
  capstone: Object.freeze([0.72, 0.68, 0.58]),
  capstoneDark: Object.freeze([0.5, 0.46, 0.39]),
  mortar: Object.freeze([0.3, 0.25, 0.21]),
  step: Object.freeze([0.62, 0.56, 0.45]),
  stepEdge: Object.freeze([0.4, 0.35, 0.29]),
  parapet: Object.freeze([0.68, 0.61, 0.5]),
  parapetTop: Object.freeze([0.82, 0.77, 0.66]),
  ringSegments: 48,
  ringStep: 2.6,
  ringWidth: 0.55,
  rimHeight: 0.45,
  rimWidth: 0.4,
  sprayHeight: 1.6,
  sprayRadius: 0.35,
  roadWidth: 3.2,
  roadLength: 7,
  houseDepth: 4,
  houseGap: 0.6,
  houseHeight: Object.freeze([3.2, 5.4]),
  southHeight: 1.1,
  southFacing: 0.35,
  setback: 0.9,
  lift: 0.014,
  gateClear: 4,
});

function plazaCentre(arena) {
  let best = null;
  for (const water of arena.water) {
    if (water.depth !== "deep" || !water.shape.circle) continue;
    const [x, y, r] = water.shape.circle;
    if (best === null || r > best.r) best = { x, y, r };
  }
  return best;
}

function ringBand(g, cx, cy, r0, r1, h, color, segments) {
  for (let k = 0; k < segments; k += 1) {
    const a0 = (2 * Math.PI * k) / segments;
    const a1 = (2 * Math.PI * (k + 1)) / segments;
    const p = (r, a) => [cx + Math.cos(a) * r, h, cy + Math.sin(a) * r];
    g.quad(p(r0, a0), p(r1, a0), p(r1, a1), p(r0, a1), color, [0, 1, 0]);
  }
}

function ringWall(g, cx, cy, r0, r1, base, top, side, cap, segments) {
  for (let k = 0; k < segments; k += 1) {
    const a0 = (2 * Math.PI * k) / segments;
    const a1 = (2 * Math.PI * (k + 1)) / segments;
    const p = (r, a, h) => [cx + Math.cos(a) * r, h, cy + Math.sin(a) * r];
    const mid = (a0 + a1) / 2;
    g.quad(p(r1, a0, base), p(r1, a1, base), p(r1, a1, top), p(r1, a0, top), side, [Math.cos(mid), 0, Math.sin(mid)]);
    g.quad(p(r0, a0, base), p(r0, a1, base), p(r0, a1, top), p(r0, a0, top), side, [-Math.cos(mid), 0, -Math.sin(mid)]);
    g.quad(p(r0, a0, top), p(r1, a0, top), p(r1, a1, top), p(r0, a1, top), cap, [0, 1, 0]);
  }
}

function insideOutline(outline, x, y) {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i, i += 1) {
    const [xi, yi] = outline[i];
    const [xj, yj] = outline[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function pavings(arena, world, ground, L) {
  const centre = plazaCentre(arena);
  if (centre === null) return;
  const lift = (x, y) => heightAt(world, x, y) + L.lift;
  for (let r = centre.r + L.ringStep; r < centre.r + L.ringStep * 6; r += L.ringStep) {
    ringBand(ground, centre.x, centre.y, r, r + L.ringWidth, lift(centre.x + r, centre.y), L.pavingDark, L.ringSegments);
  }
  for (const gate of arena.markers.gates) {
    const [gx, gy] = gate.at;
    const dx = centre.x - gx;
    const dy = centre.y - gy;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    const len = Math.min(L.roadLength, d - centre.r - L.ringStep);
    if (len <= 0) continue;
    const nx = -uy * (L.roadWidth / 2);
    const ny = ux * (L.roadWidth / 2);
    const back = 3;
    const a = [gx - ux * back + nx, gy - uy * back + ny];
    const b = [gx - ux * back - nx, gy - uy * back - ny];
    const c = [gx + ux * len - nx, gy + uy * len - ny];
    const e = [gx + ux * len + nx, gy + uy * len + ny];
    const h = (p) => [p[0], lift(p[0], p[1]) - 0.002, p[1]];
    ground.quad(h(a), h(b), h(c), h(e), L.road, [0, 1, 0]);
  }
}

function fountain(arena, world, decor, L) {
  const centre = plazaCentre(arena);
  if (centre === null) return;
  const base = heightAt(world, centre.x + centre.r + 1, centre.y);
  ringWall(decor, centre.x, centre.y, centre.r - L.rimWidth / 2, centre.r + L.rimWidth / 2, base - 0.02, base + L.rimHeight, L.rim, L.rimTop, L.ringSegments);
  let top = base;
  for (const solid of arena.solids) {
    if (solid.material === "boundary" || solid.material === "water" || solid.material === "cliff") continue;
    const shape = solid.shape;
    const at = shape.circle ? [shape.circle[0], shape.circle[1]] : null;
    if (at && Math.hypot(at[0] - centre.x, at[1] - centre.y) < centre.r * 0.5) top = base + 1.2;
  }
  const spray = [];
  for (let k = 0; k < 8; k += 1) {
    const a = (2 * Math.PI * k) / 8;
    spray.push([centre.x + Math.cos(a) * L.sprayRadius, centre.y + Math.sin(a) * L.sprayRadius]);
  }
  decor.prism(spray, top, top + L.sprayHeight, L.spray, L.spray);
}

function houses(arena, backdrop, L) {
  const outline = arena.outline;
  const n = outline.length;
  let k = 0;
  for (let i = 0; i < n; i += 1) {
    const a = outline[i];
    const b = outline[(i + 1) % n];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const len = Math.hypot(ex, ey);
    if (len < 2.4) continue;
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (arena.markers.gates.some((g) => Math.hypot(g.at[0] - mid[0], g.at[1] - mid[1]) < L.gateClear)) continue;
    const ux = ex / len;
    const uy = ey / len;
    let ox = uy;
    let oy = -ux;
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    if (insideOutline(outline, mx + ox * 0.5, my + oy * 0.5)) {
      ox = -ox;
      oy = -oy;
    }
    const south = oy > L.southFacing;
    const count = Math.max(1, Math.round(len / 5.5));
    const span = len / count;
    for (let j = 0; j < count; j += 1) {
      const s0 = j * span + L.houseGap / 2;
      const s1 = (j + 1) * span - L.houseGap / 2;
      const p0 = [a[0] + ux * s0 + ox * L.setback, a[1] + uy * s0 + oy * L.setback];
      const p1 = [a[0] + ux * s1 + ox * L.setback, a[1] + uy * s1 + oy * L.setback];
      const depth = south ? 1.2 : L.houseDepth;
      const ring = [p0, p1, [p1[0] + ox * depth, p1[1] + oy * depth], [p0[0] + ox * depth, p0[1] + oy * depth]];
      if (ring.some(([x, y]) => insideOutline(outline, x, y))) continue;
      const variant = (i * 7 + j * 3 + k) % L.plaster.length;
      k += 1;
      if (south) {
        backdrop.prism(ring, -0.02, L.southHeight, L.plaster[variant], L.garden);
        continue;
      }
      const [lo, hi] = L.houseHeight;
      const tall = lo + (((i * 13 + j * 5) % 7) / 6) * (hi - lo);
      backdrop.prism(ring, -0.02, tall, L.plaster[variant], L.roof[(variant + j) % L.roof.length]);
    }
  }
}


function lerpPoint(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function blocksAlong(g, a, b, heightOf, color, { size = 0.55, gap = 0.14, width = 0.32, height = 0.12 } = {}) {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const len = Math.hypot(ex, ey);
  if (len < 0.25) return;
  const ux = ex / len;
  const uy = ey / len;
  const count = Math.max(1, Math.round(len / (size + gap)));
  const yaw = Math.atan2(ux, uy);
  for (let k = 0; k < count; k += 1) {
    const t = (k + 0.5) / count;
    const x = a[0] + ex * t;
    const y = a[1] + ey * t;
    const base = typeof heightOf === "function" ? heightOf(x, y, t) : heightOf;
    g.box(x, base, y, width, height, Math.max(0.2, len / count - gap), yaw, color);
  }
}

function plateauSkin(arena, decor, L) {
  for (const tier of arena.tiers) {
    const ring = tier.shape.polygon;
    const top = tier.tier * TERRAIN.tierHeight - 0.01;
    for (let i = 0; i < ring.length; i += 1) {
      blocksAlong(decor, ring[i], ring[(i + 1) % ring.length], top, L.capstone, { width: 0.38, height: 0.13 });
    }
  }
}

function rampSkin(arena, world, ground, decor, L) {
  for (const ramp of arena.ramps) {
    const [q0, q1, q2, q3] = ramp.polygon;
    const steps = Math.max(2, Math.round(ramp.length / 0.72));
    for (let k = 1; k < steps; k += 1) {
      const t = k / steps;
      let a = lerpPoint(q0, q3, t);
      let b = lerpPoint(q1, q2, t);
      const wx = b[0] - a[0];
      const wy = b[1] - a[1];
      const wl = Math.hypot(wx, wy) || 1;
      a = [a[0] + (wx / wl) * 0.22, a[1] + (wy / wl) * 0.22];
      b = [b[0] - (wx / wl) * 0.22, b[1] - (wy / wl) * 0.22];
      const ox = ramp.axis[0] * 0.055;
      const oy = ramp.axis[1] * 0.055;
      const pts = [
        [a[0] - ox, a[1] - oy],
        [b[0] - ox, b[1] - oy],
        [b[0] + ox, b[1] + oy],
        [a[0] + ox, a[1] + oy],
      ];
      const h = ([x, y]) => [x, heightAt(world, x, y) + 0.018, y];
      ground.quad(h(pts[0]), h(pts[1]), h(pts[2]), h(pts[3]), L.stepEdge, [0, 1, 0]);
    }
    for (const [a, b] of [[q0, q3], [q1, q2]]) {
      blocksAlong(decor, a, b, (x, y) => heightAt(world, x, y) - 0.015, L.step, { size: 0.48, width: 0.22, height: 0.16 });
    }
  }
}

function cliffSkin(arena, world, cliffs, L) {
  for (const solid of arena.solids) {
    if (solid.material !== "cliff") continue;
    const [x0, y0, x1, y1] = solid.shape.capsule;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const span = (x, y) => {
      const a = heightAt(world, x + nx * 0.25, y + ny * 0.25);
      const c = heightAt(world, x - nx * 0.25, y - ny * 0.25);
      return [Math.min(a, c), Math.max(a, c)];
    };
    const [base0, top0] = span(x0, y0);
    const [base1, top1] = span(x1, y1);
    if (top0 - base0 < 0.05 && top1 - base1 < 0.05) continue;
    blocksAlong(cliffs, [x0, y0], [x1, y1], (x, y, t) => top0 + (top1 - top0) * t - 0.015, L.capstone, { size: 0.5, width: 0.28, height: 0.1 });
    const lowSign = heightAt(world, x0 + nx * 0.25, y0 + ny * 0.25) < heightAt(world, x0 - nx * 0.25, y0 - ny * 0.25) ? 1 : -1;
    const a = [x0 + nx * lowSign * 0.012, y0 + ny * lowSign * 0.012];
    const b = [x1 + nx * lowSign * 0.012, y1 + ny * lowSign * 0.012];
    for (const part of [0.34, 0.67]) {
      const h0 = base0 + (top0 - base0) * part;
      const h1 = base1 + (top1 - base1) * part;
      cliffs.wall(a, b, h0 - 0.012, h0 + 0.012, h1 - 0.012, h1 + 0.012, L.mortar);
    }
  }
}

function parapetSkin(arena, world, decor, L) {
  for (const group of arena.view.solids) {
    if (group.material !== "sandbag" || group.height !== "low") continue;
    for (const id of group.solids) {
      const solid = arena.solids[id];
      const [cx, cy] = shapeCentre(solid.shape);
      const top = heightAt(world, cx, cy) + ARENA_VIEW.heights.low - 0.015;
      const ring = shapeRing(solid.shape, 10);
      for (let i = 0; i < ring.length; i += 1) {
        blocksAlong(decor, ring[i], ring[(i + 1) % ring.length], top, L.parapetTop, { size: 0.42, gap: 0.08, width: 0.24, height: 0.1 });
      }
    }
  }
}

function terraces(arena, world, layers, L) {
  plateauSkin(arena, layers.get("decor"), L);
  rampSkin(arena, world, layers.get("ground"), layers.get("decor"), L);
  cliffSkin(arena, world, layers.get("cliffs"), L);
  parapetSkin(arena, world, layers.get("decor"), L);
}

export function dressCourtyard(arena, world, layers, L = COURTYARD_LOOK) {
  pavings(arena, world, layers.get("ground"), L);
  fountain(arena, world, layers.get("decor"), L);
  houses(arena, layers.get("backdrop"), L);
  terraces(arena, world, layers, L);
}
