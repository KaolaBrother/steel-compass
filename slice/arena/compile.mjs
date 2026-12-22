import { circleContact, pointInPolygon, pointInShape, prepareShape, queryCircle } from "../geom.mjs";
import { createWorld, rampAt, surfaceAt, tierAt } from "../kinematics.mjs";
import { ARENA, NAV_COST, PROPS, TANK } from "../tuning.mjs";

const DEG = Math.PI / 180;
const ALL_TIERS = (1 << ARENA.tiers) - 1;
const EPS = 1e-6;
const contact = { nx: 0, ny: 0 };

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  }
  return value === undefined ? "null" : JSON.stringify(value);
}

export function arenaRevision(spec) {
  const text = canonical(spec);
  let a = 0x811c9dc5;
  let b = 5381;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = (Math.imul(b, 33) + c) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

function signedArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    s += x0 * y1 - x1 * y0;
  }
  return s / 2;
}

function ccw(pts) {
  return signedArea(pts) < 0 ? [...pts].reverse() : pts;
}

function circlePoints(cx, cy, r) {
  const n = Math.max(12, Math.ceil((2 * Math.PI * r) / ARENA.chunkLength));
  const pts = [];
  for (let k = 0; k < n; k += 1) {
    const a = (2 * Math.PI * k) / n;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

export function ringOf(shape) {
  if (shape.polygon) return ccw(shape.polygon);
  if (shape.circle) return circlePoints(...shape.circle);
  throw new Error(`a region must be a polygon or a circle, got ${JSON.stringify(shape)}`);
}

export function edgesOf(ring) {
  return ring.map((a, i) => [a, ring[(i + 1) % ring.length]]);
}

function arcPoints([cx, cy, r, from, to]) {
  const span = Math.abs(to - from) * DEG * r;
  const n = Math.max(1, Math.round(span / ARENA.chunkLength));
  const pts = [];
  for (let k = 0; k <= n; k += 1) {
    const a = (from + ((to - from) * k) / n) * DEG;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

function split(a, b) {
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / ARENA.chunkLength));
  const out = [];
  for (let k = 0; k < n; k += 1) {
    out.push([
      [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n],
      [a[0] + ((b[0] - a[0]) * (k + 1)) / n, a[1] + ((b[1] - a[1]) * (k + 1)) / n],
    ]);
  }
  return out;
}

function pathSegments(path, chunked) {
  if (path.arc) {
    const pts = arcPoints(path.arc);
    return pts.slice(1).map((b, k) => [pts[k], b]);
  }
  const pts = path.polyline;
  const segs = [];
  for (let k = 1; k < pts.length; k += 1) {
    if (chunked) segs.push(...split(pts[k - 1], pts[k]));
    else segs.push([pts[k - 1], pts[k]]);
  }
  return segs;
}

function onSegment(p, a, b) {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const l2 = ex * ex + ey * ey;
  const t = ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / l2;
  if (t < -EPS || t > 1 + EPS) return null;
  const dx = a[0] + ex * t - p[0];
  const dy = a[1] + ey * t - p[1];
  return dx * dx + dy * dy <= EPS * EPS ? t : null;
}

export function clipOutside(a, b, deck) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let enter = 0;
  let exit = 1;
  for (let i = 0; i < deck.n; i += 1) {
    const num = (deck.xs[i] - a[0]) * deck.nx[i] + (deck.ys[i] - a[1]) * deck.ny[i];
    const den = dx * deck.nx[i] + dy * deck.ny[i];
    if (den === 0) {
      if (num < 0) return [[a, b]];
    } else if (den > 0) exit = Math.min(exit, num / den);
    else enter = Math.max(enter, num / den);
  }
  if (enter >= exit) return [[a, b]];
  const at = (t) => [a[0] + dx * t, a[1] + dy * t];
  const out = [];
  if (enter > EPS) out.push([a, at(enter)]);
  if (exit < 1 - EPS) out.push([at(exit), b]);
  return out;
}

function pipelineSections(p) {
  let along = 0;
  return pathSegments(p.path, true).map(([a, b]) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const mid = along + length / 2;
    along += length;
    return { a: [...a], b: [...b], buried: p.buried.some(([from, to]) => mid >= from && mid <= to), solid: null };
  });
}

export function turntableParapets(p, k) {
  const T = PROPS.turntable;
  const a = (k * T.step * DEG);
  const c = Math.cos(a);
  const sn = Math.sin(a);
  const ux = p.axis[0] * c - p.axis[1] * sn;
  const uy = p.axis[0] * sn + p.axis[1] * c;
  const half = Math.sqrt(p.radius * p.radius - T.lane * T.lane) - T.rimGap;
  const [cx, cy] = p.at;
  return [1, -1].map((side) => {
    const ox = -uy * T.lane * side;
    const oy = ux * T.lane * side;
    return [[cx + ox - ux * half, cy + oy - uy * half], [cx + ox + ux * half, cy + oy + uy * half]];
  });
}

export function turntableTurns() {
  return Math.round(360 / PROPS.turntable.step);
}

export function railLine(path) {
  const [a, b] = path.polyline;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const span = Math.sqrt(dx * dx + dy * dy);
  return { ax: a[0], ay: a[1], ux: dx / span, uy: dy / span, span };
}

export function crucibleSegments(p) {
  const out = [];
  const pts = p.path.polyline;
  for (let i = 0; i + 1 < pts.length; i += 1) out.push([pts[i], pts[i + 1]]);
  return out;
}

export function inChannel(p, x, y, reach = p.width / 2) {
  const r2 = reach * reach;
  for (const [a, b] of crucibleSegments(p)) {
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const l2 = ex * ex + ey * ey;
    let t = l2 === 0 ? 0 : ((x - a[0]) * ex + (y - a[1]) * ey) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = a[0] + ex * t - x;
    const dy = a[1] + ey * t - y;
    if (dx * dx + dy * dy <= r2) return true;
  }
  return false;
}

function along(pts, x, y) {
  let best = Infinity;
  let at = 0;
  let base = 0;
  let dir = [1, 0];
  for (let k = 1; k < pts.length; k += 1) {
    const [ax, ay] = pts[k - 1];
    const ex = pts[k][0] - ax;
    const ey = pts[k][1] - ay;
    const l2 = ex * ex + ey * ey;
    const l = Math.sqrt(l2);
    let t = l2 === 0 ? 0 : ((x - ax) * ex + (y - ay) * ey) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = ax + ex * t - x;
    const dy = ay + ey * t - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < best) {
      best = d2;
      at = base + t * l;
      dir = l === 0 ? dir : [ex / l, ey / l];
    }
    base += l;
  }
  return { s: at, d: Math.sqrt(best), dir };
}

function collapseSection(p, chunks, wallRadius) {
  const C = PROPS.collapse;
  const pts = pathSegments(p.path, false).reduce((out, [a, b], k) => (k === 0 ? [a, b] : [...out, b]), []);
  const picked = [];
  for (const chunk of chunks) {
    const mx = (chunk.a[0] + chunk.b[0]) / 2;
    const my = (chunk.a[1] + chunk.b[1]) / 2;
    const hit = along(pts, mx, my);
    if (hit.d > C.match) continue;
    const ex = chunk.b[0] - chunk.a[0];
    const ey = chunk.b[1] - chunk.a[1];
    const flip = ex * hit.dir[0] + ey * hit.dir[1] < 0;
    picked.push({ id: chunk.id, s: hit.s, a: flip ? chunk.b : chunk.a, b: flip ? chunk.a : chunk.b });
  }
  picked.sort((u, v) => u.s - v.s);
  const sections = picked.map((c) => [[...c.a], [...c.b]]);
  const slab = [];
  let total = 0;
  for (const [a, b] of sections) total += Math.hypot(b[0] - a[0], b[1] - a[1]);
  const offset = wallRadius + C.reach / 2;
  let s0 = 0;
  for (const [a, b] of sections) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const lo = Math.max(0, (C.inset - s0) / l);
    const hi = Math.min(1, (total - C.inset - s0) / l);
    s0 += l;
    if (!(hi > lo) || l === 0) continue;
    const nx = (-(b[1] - a[1]) / l) * p.side * offset;
    const ny = ((b[0] - a[0]) / l) * p.side * offset;
    const at = (t) => [a[0] + (b[0] - a[0]) * t + nx, a[1] + (b[1] - a[1]) * t + ny];
    slab.push([at(lo), at(hi)]);
  }
  return { chunks: picked.map((c) => c.id), sections, slab, length: total };
}

export function collapseSlab(p) {
  return p.slab;
}

export function inFall(p, x, y, pad = 0) {
  const reach = ARENA.wallRadius.masonry + PROPS.collapse.reach + pad;
  for (const [a, b] of p.sections) {
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const l2 = ex * ex + ey * ey;
    if (l2 === 0) continue;
    const t = ((x - a[0]) * ex + (y - a[1]) * ey) / l2;
    if (t < 0 || t > 1) continue;
    const d = (((x - a[0]) * -ey + (y - a[1]) * ex) / Math.sqrt(l2)) * p.side;
    if (d > 0 && d <= reach) return true;
  }
  return false;
}

function compileWeather(weather, outline) {
  if (!weather) return { storm: null };
  const l = Math.hypot(weather.heading[0], weather.heading[1]);
  const heading = [weather.heading[0] / l, weather.heading[1] / l];
  let lo = Infinity;
  let hi = -Infinity;
  for (const [x, y] of outline) {
    const s = x * heading[0] + y * heading[1];
    if (s < lo) lo = s;
    if (s > hi) hi = s;
  }
  const storm = { kind: weather.storm, heading, from: lo, to: hi };
  if (weather.first !== undefined) storm.first = weather.first;
  return { storm };
}

export function deckPolygon(from, to, width) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const l = Math.hypot(dx, dy);
  const ox = (-dy / l) * (width / 2);
  const oy = (dx / l) * (width / 2);
  return [
    [from[0] + ox, from[1] + oy],
    [from[0] - ox, from[1] - oy],
    [to[0] - ox, to[1] - oy],
    [to[0] + ox, to[1] + oy],
  ];
}

function boxPolygon([cx, cy], [w, h], angle) {
  const a = angle * DEG;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
}

function compileRamp(r, id) {
  const [q0, q1, q2, q3] = r.quad;
  const ex = q1[0] - q0[0];
  const ey = q1[1] - q0[1];
  const el = Math.hypot(ex, ey);
  let ax = -ey / el;
  let ay = ex / el;
  const toward = (q2[0] - q0[0]) * ax + (q2[1] - q0[1]) * ay;
  if (toward < 0) {
    ax = -ax;
    ay = -ay;
  }
  const l2 = (q2[0] - q0[0]) * ax + (q2[1] - q0[1]) * ay;
  const l3 = (q3[0] - q0[0]) * ax + (q3[1] - q0[1]) * ay;
  if (!(l2 > EPS) || Math.abs(l2 - l3) > EPS) throw new Error(`ramp ${id}: the from edge and the to edge must be parallel`);
  prepareShape({ polygon: r.quad });
  return { id, from: r.from, to: r.to, polygon: r.quad.map((p) => [...p]), origin: [...q0], axis: [ax, ay], length: l2 };
}

function plateauCliffs(plateaus, ramps, terrain) {
  const openings = plateaus.map((p) => p.ring.map(() => []));
  const sides = [];
  for (const r of ramps) {
    const [q0, q1, q2, q3] = r.polygon;
    const up = r.to > r.from;
    const [h0, h1] = up ? [q2, q3] : [q0, q1];
    const [l0, l1] = up ? [q0, q1] : [q2, q3];
    const high = Math.max(r.from, r.to);
    const low = Math.min(r.from, r.to);
    let found = false;
    plateaus.forEach((p, pi) => {
      if (found || p.tier !== high) return;
      p.ring.forEach(([a, b], ei) => {
        if (found) return;
        const t0 = onSegment(h0, a, b);
        const t1 = onSegment(h1, a, b);
        if (t0 === null || t1 === null) return;
        openings[pi][ei].push([Math.min(t0, t1), Math.max(t0, t1)]);
        found = true;
      });
    });
    if (!found) throw new Error(`ramp ${r.id}: its tier ${high} edge does not lie on a tier ${high} plateau edge`);
    const mx = (l0[0] + l1[0]) / 2 - r.axis[0] * 0.01 * (up ? 1 : -1);
    const my = (l0[1] + l1[1]) / 2 - r.axis[1] * 0.01 * (up ? 1 : -1);
    if (tierAt(terrain, mx, my) !== low) throw new Error(`ramp ${r.id}: its tier ${low} edge does not meet tier ${low} ground`);
    sides.push({ a: q1, b: q2, mask: (1 << r.from) | (1 << r.to) });
    sides.push({ a: q3, b: q0, mask: (1 << r.from) | (1 << r.to) });
  }
  const cliffs = [];
  plateaus.forEach((p, pi) => {
    p.ring.forEach(([a, b], ei) => {
      const ex = b[0] - a[0];
      const ey = b[1] - a[1];
      const el = Math.hypot(ex, ey);
      const ox = (a[0] + b[0]) / 2 + (ey / el) * 0.05;
      const oy = (a[1] + b[1]) / 2 - (ex / el) * 0.05;
      let outer = 0;
      plateaus.forEach((q, qi) => {
        if (qi !== pi && q.tier > outer && pointInShape(q.shape, ox, oy)) outer = q.tier;
      });
      const mask = (1 << p.tier) | (1 << outer);
      const cuts = openings[pi][ei].sort((u, v) => u[0] - v[0]);
      let t = 0;
      for (const [c0, c1] of [...cuts, [1, 1]]) {
        if (c0 - t > EPS) {
          cliffs.push({ a: [a[0] + ex * t, a[1] + ey * t], b: [a[0] + ex * c0, a[1] + ey * c0], mask });
        }
        t = Math.max(t, c1);
      }
    });
  });
  return [...cliffs, ...sides];
}

export function maskOf(terrain, pts) {
  let mask = 0;
  for (const [x, y] of pts) mask |= 1 << tierAt(terrain, x, y);
  return mask;
}

export function shapePoints(shape) {
  if (shape.circle) return [[shape.circle[0], shape.circle[1]]];
  if (shape.capsule) {
    const [x0, y0, x1, y1] = shape.capsule;
    return [[x0, y0], [x1, y1], [(x0 + x1) / 2, (y0 + y1) / 2]];
  }
  const pts = shape.polygon;
  const c = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length], [0, 0]);
  return [...pts, c];
}

export function capsule([a, b], r) {
  return { capsule: [a[0], a[1], b[0], b[1], r] };
}

export function navCellIndex(nav, x, y) {
  const c = Math.floor((x - nav.origin[0]) / nav.cell);
  const r = Math.floor((y - nav.origin[1]) / nav.cell);
  if (c < 0 || r < 0 || c >= nav.columns || r >= nav.rows) return -1;
  return r * nav.columns + c;
}

export function navCellCentre(nav, i) {
  const c = i % nav.columns;
  const r = (i - c) / nav.columns;
  return [nav.origin[0] + (c + 0.5) * nav.cell, nav.origin[1] + (r + 0.5) * nav.cell];
}

export function createNav(arena) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of arena.outline) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const cell = ARENA.navCell;
  const origin = [Math.floor(minX / cell) * cell, Math.floor(minY / cell) * cell];
  const columns = Math.ceil((maxX - origin[0]) / cell);
  const rows = Math.ceil((maxY - origin[1]) / cell);
  const n = columns * rows;
  const nav = {
    origin,
    cell,
    columns,
    rows,
    blocked: new Uint8Array(n),
    lane: new Uint8Array(n),
    chunk: new Int32Array(n),
    tier: new Int8Array(n),
    ramp: new Int16Array(n),
    distance: new Float64Array(n),
    clearance: new Float64Array(n),
    cost: new Float64Array(n),
    ground: null,
  };
  return nav;
}

function layGround(world, nav) {
  const { arena } = world;
  const n = nav.columns * nav.rows;
  const outside = new Uint8Array(n);
  const step = new Float64Array(n);
  const wet = arena.water.map(() => new Uint8Array(n));
  for (let i = 0; i < n; i += 1) {
    const [x, y] = navCellCentre(nav, i);
    if (!pointInPolygon(arena.outline, x, y)) {
      outside[i] = 1;
      continue;
    }
    step[i] = NAV_COST.step + NAV_COST.surface[surfaceAt(world, x, y)];
    const onRamp = rampAt(world, x, y);
    nav.tier[i] = tierAt(world, x, y);
    nav.ramp[i] = onRamp ? world.ramps.indexOf(onRamp) + 1 : 0;
    arena.water.forEach((w, k) => {
      if (pointInShape(w.shape, x, y)) wet[k][i] = 1;
    });
  }
  return { outside, step, wet };
}

function inFlames(arena, x, y) {
  const reach = PROPS.pipeline.fire * PROPS.pipeline.fire;
  for (const p of arena.props) {
    if (!p.flames) continue;
    for (const k of p.flames) {
      const { a, b } = p.sections[k];
      const ex = b[0] - a[0];
      const ey = b[1] - a[1];
      let t = ((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = a[0] + ex * t - x;
      const dy = a[1] + ey * t - y;
      if (dx * dx + dy * dy <= reach) return true;
    }
  }
  return false;
}

function wetWith(ground, bodies, i) {
  for (const k of bodies) if (ground.wet[k][i] === 1) return true;
  return false;
}

function inDeepWater(arena, ground, deep, i, x, y, active) {
  if (!wetWith(ground, deep, i)) return false;
  for (const p of arena.props) {
    if (!p.deck) continue;
    if (active && !active(p.deckSolid ?? p.solids[0])) continue;
    if (pointInPolygon(p.deck, x, y)) return false;
  }
  return true;
}

function inMolten(arena, x, y) {
  for (const p of arena.props) {
    if (p.molten === true && inChannel(p, x, y, p.width / 2 + TANK.radius)) return true;
  }
  return false;
}

function inDanger(arena, x, y) {
  for (const p of arena.props) {
    if (p.warning === true && inFall(p, x, y, TANK.radius)) return true;
  }
  return false;
}

function waterWith(arena, test) {
  const out = [];
  arena.water.forEach((w, k) => {
    if (test(w)) out.push(k);
  });
  return out;
}

function liveHazards(arena, active) {
  const out = [];
  for (const p of arena.props) {
    const blast = p.kind === "barrel" ? PROPS.barrel.blast : p.kind === "ammo-dump" ? PROPS.ammoDump.blast : 0;
    if (blast > 0 && (!active || active(p.solids[0]))) out.push([p.at[0], p.at[1], blast * blast]);
  }
  return out;
}

function cellCost(arena, nav, i, x, y, live) {
  let cost = nav.ground.step[i];
  if (live.molten && inMolten(arena, x, y)) cost += NAV_COST.molten;
  if (wetWith(nav.ground, live.rising, i) || (live.warned && inDanger(arena, x, y))) cost += NAV_COST.danger;
  if (wetWith(nav.ground, live.ford, i)) cost += NAV_COST.ford;
  for (const [hx, hy, reach] of live.hazards) {
    if ((x - hx) ** 2 + (y - hy) ** 2 <= reach) {
      cost += NAV_COST.hazard;
      break;
    }
  }
  if (nav.clearance[i] < NAV_COST.nearDistance) cost += NAV_COST.near;
  return cost;
}

export function rasterizeNav(world, nav, { rect = null, active = null } = {}) {
  const arena = world.arena;
  const c0 = rect ? Math.max(0, Math.floor((rect[0] - nav.origin[0]) / nav.cell)) : 0;
  const r0 = rect ? Math.max(0, Math.floor((rect[1] - nav.origin[1]) / nav.cell)) : 0;
  const c1 = rect ? Math.min(nav.columns - 1, Math.floor((rect[2] - nav.origin[0]) / nav.cell)) : nav.columns - 1;
  const r1 = rect ? Math.min(nav.rows - 1, Math.floor((rect[3] - nav.origin[1]) / nav.cell)) : nav.rows - 1;
  const probe = Math.max(ARENA.clearanceProbe, TANK.radius);
  const list = [];
  nav.ground ??= layGround(world, nav);
  const { ground } = nav;
  const deep = waterWith(arena, (w) => w.depth === "deep");
  for (let r = r0; r <= r1; r += 1) {
    for (let c = c0; c <= c1; c += 1) {
      const i = r * nav.columns + c;
      const x = nav.origin[0] + (c + 0.5) * nav.cell;
      const y = nav.origin[1] + (r + 0.5) * nav.cell;
      nav.chunk[i] = 0;
      if (ground.outside[i] === 1) {
        nav.blocked[i] = 1;
        nav.distance[i] = 0;
        continue;
      }
      if (inDeepWater(arena, ground, deep, i, x, y, active) || inFlames(arena, x, y)) {
        nav.blocked[i] = 1;
        nav.distance[i] = 0;
        continue;
      }
      const bit = 1 << nav.tier[i];
      queryCircle(world.hash, x, y, probe, list);
      let nearest = Infinity;
      let hard = false;
      let chunk = -1;
      let chunkDistance = Infinity;
      for (let k = 0; k < list.length; k += 1) {
        const s = list[k];
        if ((world.masks[s] & bit) === 0) continue;
        if (active && !active(s)) continue;
        const d = -circleContact(contact, world.shapes[s], x, y, 0);
        if (d > probe) continue;
        if (d < nearest) nearest = d;
        if (d >= TANK.radius) continue;
        const owner = arena.solids[s].chunkOf;
        if (owner === null) hard = true;
        else if (d < chunkDistance) {
          chunkDistance = d;
          chunk = owner;
        }
      }
      nav.distance[i] = nearest < 0 ? 0 : nearest;
      nav.blocked[i] = nearest < TANK.radius ? 1 : 0;
      if (nav.blocked[i] && !hard) nav.chunk[i] = chunk + 1;
    }
  }
  clearanceTransform(nav);
  const live = {
    molten: arena.props.some((p) => p.molten === true),
    warned: arena.props.some((p) => p.warning === true),
    rising: waterWith(arena, (w) => w.rising === true),
    ford: waterWith(arena, (w) => w.depth === "ford"),
    hazards: liveHazards(arena, active),
  };
  for (let i = 0; i < nav.blocked.length; i += 1) {
    if (nav.blocked[i] && nav.chunk[i] === 0) {
      nav.cost[i] = Infinity;
      continue;
    }
    const x = nav.origin[0] + ((i % nav.columns) + 0.5) * nav.cell;
    const y = nav.origin[1] + (Math.floor(i / nav.columns) + 0.5) * nav.cell;
    nav.cost[i] = cellCost(arena, nav, i, x, y, live) + (nav.blocked[i] ? NAV_COST.breach : 0);
  }
  return nav;
}

function clearanceTransform(nav) {
  const { columns, rows, cell } = nav;
  const d = nav.clearance;
  d.set(nav.distance);
  const diag = Math.SQRT2 * cell;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < columns; c += 1) {
      const i = r * columns + c;
      let v = d[i];
      if (c > 0) v = Math.min(v, d[i - 1] + cell);
      if (r > 0) {
        v = Math.min(v, d[i - columns] + cell);
        if (c > 0) v = Math.min(v, d[i - columns - 1] + diag);
        if (c < columns - 1) v = Math.min(v, d[i - columns + 1] + diag);
      }
      d[i] = v;
    }
  }
  for (let r = rows - 1; r >= 0; r -= 1) {
    for (let c = columns - 1; c >= 0; c -= 1) {
      const i = r * columns + c;
      let v = d[i];
      if (c < columns - 1) v = Math.min(v, d[i + 1] + cell);
      if (r < rows - 1) {
        v = Math.min(v, d[i + columns] + cell);
        if (c < columns - 1) v = Math.min(v, d[i + columns + 1] + diag);
        if (c > 0) v = Math.min(v, d[i + columns - 1] + diag);
      }
      d[i] = v;
    }
  }
}

function groupBy(items, key) {
  const groups = [];
  const at = new Map();
  for (const [index, item] of items) {
    const k = key(item);
    if (!at.has(k)) {
      at.set(k, groups.length);
      groups.push({ ...JSON.parse(k), solids: [] });
    }
    groups[at.get(k)].solids.push(index);
  }
  return groups;
}

export function compileArena(spec) {
  if (!spec?.outline?.polygon) throw new Error("arena outline must be a polygon");
  const outline = ccw(spec.outline.polygon).map((p) => [...p]);
  const solids = [];
  const add = (shape, material, height, tierMask, chunkOf = null) => {
    solids.push({ id: solids.length, shape, material, height, tierMask, chunkOf });
    return solids.length - 1;
  };

  for (const edge of edgesOf(outline)) add(capsule(edge, ARENA.boundaryRadius), "boundary", "full", ALL_TIERS);

  const plateaus = [];
  const ramps = [];
  const water = [];
  const surfaces = [];
  for (const t of spec.terrain) {
    if (t.terrain === "plateau") {
      const ring = ccw(t.shape.polygon);
      plateaus.push({ tier: t.tier, shape: { polygon: ring.map((p) => [...p]) }, ring: edgesOf(ring) });
    } else if (t.terrain === "ramp") ramps.push(compileRamp(t, ramps.length));
    else if (t.terrain === "water") water.push({ id: water.length, depth: t.depth, flow: [...t.flow], shape: t.shape, ...(t.name ? { name: t.name } : {}) });
    else if (t.terrain === "ravine") water.push({ id: water.length, depth: "deep", flow: [0, 0], shape: t.shape, ravine: true, ...(t.name ? { name: t.name } : {}) });
    else if (t.terrain === "surface") surfaces.push({ kind: t.kind, shape: t.shape });
    else throw new Error(`unknown terrain ${JSON.stringify(t)}`);
  }
  const tiers = plateaus.map((p) => ({ tier: p.tier, shape: p.shape }));
  const terrain = createWorld({ solids: [], tiers, ramps, surfaces });

  for (const cliff of plateauCliffs(plateaus, ramps, terrain)) {
    add(capsule([cliff.a, cliff.b], ARENA.cliffRadius), "cliff", "full", cliff.mask);
  }

  const named = new Set();
  for (const w of water) {
    if (w.name === undefined) continue;
    if (named.has(w.name)) throw new Error(`two water bodies are named ${w.name}`);
    named.add(w.name);
  }
  const props = spec.props.map((p, id) => {
    const { prop, ...rest } = p;
    const out = { id, kind: prop, ...rest, solids: [] };
    if (prop === "bridge") out.deck = deckPolygon(p.from, p.to, p.width);
    if (prop === "sluice") {
      for (const name of [...p.drains, ...p.floods]) {
        const body = water.find((w) => w.name === name);
        if (!body || body.ravine) throw new Error(`sluice ${id}: no water body is named ${name}`);
      }
      if (p.drains.some((name) => p.floods.includes(name))) throw new Error(`sluice ${id}: a water body cannot both drain and flood`);
    }
    if (prop === "turntable") {
      const T = PROPS.turntable;
      const l = Math.hypot(p.axis[0], p.axis[1]);
      out.axis = [p.axis[0] / l, p.axis[1] / l];
      out.radius = p.radius ?? T.radius;
      if (!(out.radius > T.lane + T.parapetRadius + T.rimGap)) throw new Error(`turntable ${id}: radius ${out.radius} leaves no room for its lane`);
      if (Math.hypot(p.post[0] - p.at[0], p.post[1] - p.at[1]) < out.radius + T.postRadius) throw new Error(`turntable ${id}: its post stands on the disc`);
    }
    if (prop === "crucible") {
      const C = PROPS.crucible;
      out.width = p.width ?? C.width;
      out.period = p.period ?? C.period;
      out.first = p.first ?? C.first;
      if (out.period < C.warn + C.pour + C.cool) throw new Error(`crucible ${id}: a period of ${out.period} s is shorter than one pour`);
      if (out.first < C.warn) throw new Error(`crucible ${id}: the first pour comes before its warning`);
    }
    if (prop === "tide") {
      const T = PROPS.tide;
      out.period = p.period ?? T.period;
      out.first = p.first ?? T.first;
      for (const name of [...p.bars, ...p.quays]) {
        const body = water.find((w) => w.name === name);
        if (!body || body.ravine) throw new Error(`tide ${id}: no water body is named ${name}`);
        if (body.depth !== "deep") throw new Error(`tide ${id}: ${name} must be deep at high tide`);
      }
      if (p.bars.some((name) => p.quays.includes(name))) throw new Error(`tide ${id}: a water body cannot be both a sandbar and a quay`);
      if (out.period < 2 * T.travel + T.low) throw new Error(`tide ${id}: a period of ${out.period} s is shorter than one ebb and flood`);
    }
    if (prop === "collapse") {
      if (p.time < PROPS.collapse.warn) throw new Error(`collapse ${id}: it falls before its warning`);
      out.warn = PROPS.collapse.warn;
    }
    if (prop === "freight") {
      const F = PROPS.freight;
      for (const key of ["length", "speed", "period", "first"]) out[key] = p[key] ?? F[key];
      out.line = railLine(p.path);
      if (out.first < F.warn) throw new Error(`freight ${id}: the first train comes before its warning`);
      if (out.period < (out.line.span + out.length) / out.speed + F.warn) throw new Error(`freight ${id}: a period of ${out.period} s is shorter than one passage`);
    }
    return out;
  });
  const decks = props.filter((p) => p.kind === "bridge").map((p) => prepareShape({ polygon: p.deck }));
  for (const w of water) {
    if (w.depth !== "deep") continue;
    const mask = maskOf(terrain, shapePoints(w.shape).slice(-1));
    let banks = edgesOf(ringOf(w.shape));
    for (const deck of decks) banks = banks.flatMap(([a, b]) => clipOutside(a, b, deck));
    for (const bank of banks) add(capsule(bank, ARENA.bankRadius), "water", "none", mask);
  }

  const chunks = [];
  const runs = [];
  spec.solids.forEach((s, index) => {
    if (s.solid === "wall") {
      const run = runs.length;
      const masonry = s.material === "masonry";
      const entry = { id: run, material: s.material, height: s.height, chunks: [] };
      for (const seg of pathSegments(s.path, masonry)) {
        const shape = capsule(seg, ARENA.wallRadius[s.material]);
        const mask = maskOf(terrain, shapePoints(shape));
        if (masonry) {
          const chunk = chunks.length;
          const solid = add(shape, s.material, s.height, mask, chunk);
          chunks.push({ id: chunk, run, solid, a: [...seg[0]], b: [...seg[1]] });
          entry.chunks.push(chunk);
        } else add(shape, s.material, s.height, mask);
      }
      runs.push(entry);
    } else if (s.solid === "block") {
      add(s.shape, s.material, s.height, maskOf(terrain, shapePoints(s.shape)));
    } else throw new Error(`unknown solid ${index}: ${JSON.stringify(s)}`);
  });

  for (const p of props) {
    const shapes = [];
    let height = "full";
    if (p.kind === "barrel") {
      shapes.push({ circle: [p.at[0], p.at[1], PROPS.barrel.radius] });
      height = PROPS.barrel.height;
    } else if (p.kind === "ammo-dump") {
      shapes.push({ polygon: boxPolygon(p.at, PROPS.ammoDump.size, p.angle) });
      height = PROPS.ammoDump.height;
    } else if (p.kind === "topple") {
      shapes.push({ circle: [p.at[0], p.at[1], PROPS.topple.radius] });
      height = PROPS.topple.height;
    } else if (p.kind === "barrier") {
      for (const seg of pathSegments(p.path, false)) shapes.push(capsule(seg, PROPS.barrier.radius));
      height = PROPS.barrier.height;
    } else if (p.kind === "bridge") {
      const [d0, d1, d2, d3] = p.deck;
      shapes.push(capsule([d0, d3], PROPS.bridge.railRadius), capsule([d1, d2], PROPS.bridge.railRadius));
      height = PROPS.bridge.height;
    } else if (p.kind === "emplacement") {
      shapes.push({ circle: [p.at[0], p.at[1], PROPS.emplacement.radius] });
      height = PROPS.emplacement.height;
    } else if (p.kind === "sluice") {
      shapes.push({ circle: [p.at[0], p.at[1], PROPS.sluice.radius] });
      height = PROPS.sluice.height;
    } else if (p.kind === "turntable") {
      const T = PROPS.turntable;
      p.solids.push(add({ circle: [p.post[0], p.post[1], T.postRadius] }, "prop", T.postHeight, maskOf(terrain, [p.post])));
      for (const seg of turntableParapets(p, 0)) {
        const shape = capsule(seg, T.parapetRadius);
        p.solids.push(add(shape, "prop", T.parapetHeight, maskOf(terrain, shapePoints(shape))));
      }
      continue;
    } else if (p.kind === "crucible") {
      shapes.push({ circle: [p.at[0], p.at[1], PROPS.crucible.radius] });
      height = PROPS.crucible.height;
    } else if (p.kind === "tide" || p.kind === "freight") {
      continue;
    } else if (p.kind === "collapse") {
      const section = collapseSection(p, chunks, ARENA.wallRadius.masonry);
      if (section.chunks.length === 0) throw new Error(`collapse ${p.id}: no masonry chunk lies on its path`);
      Object.assign(p, section);
      let left = section.length / 2;
      for (const [a, b] of section.sections) {
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (left <= l || b === section.sections.at(-1)[1]) {
          const t = l === 0 ? 0 : Math.min(1, left / l);
          p.at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          break;
        }
        left -= l;
      }
      continue;
    } else if (p.kind === "pipeline") {
      p.sections = pipelineSections(p);
      for (const section of p.sections) if (!section.buried) shapes.push(capsule([section.a, section.b], PROPS.pipeline.radius));
      height = PROPS.pipeline.height;
    } else throw new Error(`unknown prop ${p.id}: ${p.kind}`);
    for (const shape of shapes) p.solids.push(add(shape, "prop", height, maskOf(terrain, shapePoints(shape))));
    if (p.kind === "pipeline") {
      let k = 0;
      for (const section of p.sections) section.solid = section.buried ? null : p.solids[k++];
    }
  }

  const cover = spec.cover.map((c, id) => ({ id, kind: c.cover, shape: c.shape }));
  const m = spec.markers;
  const markers = {
    start: [...m.start],
    beacon: m.beacon ? [...m.beacon] : null,
    ...(m.secondBeacon ? { secondBeacon: [...m.secondBeacon] } : {}),
    gates: m.gates.map((g) => ({ name: g.name, at: [...g.at] })),
    perches: m.perches.map((p) => [...p]),
    supply: m.supply.map((p) => [...p]),
    objectives: m.objectives.map((o) => (o.form ? { name: o.name, at: [...o.at], form: o.form } : { name: o.name, at: [...o.at] })),
    convoy: m.convoy.map((p) => [...p]),
  };

  const compiled = {
    revision: arenaRevision(spec),
    size: { w: spec.size.w, h: spec.size.h },
    outline,
    solids,
    chunks,
    tiers,
    ramps,
    water,
    surfaces,
    props,
    cover,
    markers,
    weather: compileWeather(spec.weather, outline),
    nav: null,
    budget: null,
    view: null,
  };
  const world = createWorld(compiled);
  compiled.nav = rasterizeNav(world, createNav(compiled));

  let navCells = 0;
  for (let i = 0; i < compiled.nav.blocked.length; i += 1) {
    const [x, y] = navCellCentre(compiled.nav, i);
    if (pointInPolygon(outline, x, y)) navCells += 1;
  }
  compiled.budget = {
    wallRuns: runs.length,
    chunks: chunks.length,
    props: props.length,
    concealment: cover.length,
    lamps: spec.lamps.length,
    navCells,
  };

  const inRun = new Set(chunks.map((c) => c.solid));
  compiled.view = {
    solids: groupBy(
      solids.filter((s) => !inRun.has(s.id)).map((s) => [s.id, s]),
      (s) => JSON.stringify({ material: s.material, height: s.height }),
    ),
    runs: runs.filter((r) => r.chunks.length > 0).map((r) => ({ run: r.id, material: r.material, height: r.height, chunks: r.chunks })),
    terrain: { tiers: tiers.map((_, i) => i), ramps: ramps.map((_, i) => i), surfaces: surfaces.map((_, i) => i) },
    water: water.map((_, i) => i),
    cover: cover.map((_, i) => i),
    props: props.map((_, i) => i),
    lamps: spec.lamps.map((p) => [...p]),
  };
  return compiled;
}
