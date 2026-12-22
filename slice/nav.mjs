import { navCellIndex, rasterizeNav } from "./arena/compile.mjs";
import { pointInPolygon, pointInShape } from "./geom.mjs";
import { createWorld } from "./kinematics.mjs";
import { ARENA, NAV, NAV_COST, TANK } from "./tuning.mjs";

const LETHAL = Math.min(NAV_COST.molten, NAV_COST.danger);
const PROBES = Object.freeze([0.25, 0.5, 0.75, 1]);

function distPointSegment2(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = ax + dx * t - px;
  const ey = ay + dy * t - py;
  return ex * ex + ey * ey;
}

function segmentsCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function segmentDistance2(ax, ay, bx, by, cx, cy, dx, dy) {
  if (segmentsCross(ax, ay, bx, by, cx, cy, dx, dy)) return 0;
  return Math.min(
    distPointSegment2(ax, ay, cx, cy, dx, dy),
    distPointSegment2(bx, by, cx, cy, dx, dy),
    distPointSegment2(cx, cy, ax, ay, bx, by),
    distPointSegment2(dx, dy, ax, ay, bx, by),
  );
}

function ringHits(ring, ax, ay, bx, by) {
  if (pointInPolygon(ring, ax, ay) || pointInPolygon(ring, bx, by)) return true;
  for (let i = 0; i < ring.length; i += 1) {
    const [cx, cy] = ring[i];
    const [dx, dy] = ring[(i + 1) % ring.length];
    if (segmentDistance2(ax, ay, bx, by, cx, cy, dx, dy) === 0) return true;
  }
  return false;
}

function segmentHitsShape(shape, ax, ay, bx, by) {
  if (shape.circle) {
    const [x, y, r] = shape.circle;
    return distPointSegment2(x, y, ax, ay, bx, by) < r * r;
  }
  if (shape.capsule) {
    const [x0, y0, x1, y1, r] = shape.capsule;
    return segmentDistance2(ax, ay, bx, by, x0, y0, x1, y1) < r * r;
  }
  return ringHits(shape.polygon, ax, ay, bx, by);
}

function lowestBit(mask) {
  let t = 0;
  while (t < 31 && (mask & (1 << t)) === 0) t += 1;
  return t;
}

function highestBit(mask) {
  let t = 30;
  while (t > 0 && (mask & (1 << t)) === 0) t -= 1;
  return t;
}

export function sightSolids(arena, world) {
  return arena.solids.map((solid, i) => ({
    solid,
    box: world.shapes[i],
    top: highestBit(solid.tierMask),
    base: lowestBit(solid.tierMask),
  }));
}

export function lineCost(solids, cover, ax, ay, atier, bx, by, btier, sight, countChunks, active) {
  if (bx < ax || (bx === ax && by < ay)) {
    const x = ax;
    const y = ay;
    const t = atier;
    ax = bx;
    ay = by;
    atier = btier;
    bx = x;
    by = y;
    btier = t;
  }
  const minX = Math.min(ax, bx);
  const maxX = Math.max(ax, bx);
  const minY = Math.min(ay, by);
  const maxY = Math.max(ay, by);
  const high = Math.max(atier, btier);
  let chunks = 0;
  for (let k = 0; k < solids.length; k += 1) {
    const s = solids[k];
    const b = s.box;
    if (b.maxX < minX || b.minX > maxX || b.maxY < minY || b.minY > maxY) continue;
    const solid = s.solid;
    if (solid.material === "water") continue;
    if (active && !active(k)) continue;
    if (solid.material === "cliff") {
      if (high >= s.top) continue;
    } else if (solid.height === "low" && high > s.base) continue;
    if (!segmentHitsShape(solid.shape, ax, ay, bx, by)) continue;
    if (!countChunks || solid.chunkOf === null) return Infinity;
    chunks += 1;
  }
  if (sight) {
    for (const c of cover) {
      if (c.active === 0) continue;
      if (segmentHitsShape(c.shape, ax, ay, bx, by)) return Infinity;
    }
  }
  return chunks;
}

export function concealedAt(arena, x, y) {
  for (const c of arena.cover) {
    if (pointInShape(c.shape, x, y)) return c;
  }
  return null;
}

export function navLinked(nav, i, j) {
  return nav.tier[i] === nav.tier[j] || nav.ramp[i] > 0 || nav.ramp[j] > 0;
}

export function navPassable(nav, i, breach) {
  return breach ? nav.cost[i] < Infinity : nav.blocked[i] === 0;
}

function copyNav(src) {
  return {
    origin: [...src.origin],
    cell: src.cell,
    columns: src.columns,
    rows: src.rows,
    blocked: src.blocked.slice(),
    lane: src.lane.slice(),
    chunk: src.chunk.slice(),
    tier: src.tier.slice(),
    ramp: src.ramp.slice(),
    distance: src.distance.slice(),
    clearance: src.clearance.slice(),
    cost: src.cost.slice(),
    ground: src.ground,
  };
}

export function createPlanner(arena) {
  const world = createWorld(arena);
  const nav = copyNav(arena.nav);
  const n = nav.columns * nav.rows;
  const active = new Uint8Array(arena.solids.length).fill(1);
  return {
    arena,
    world,
    nav,
    n,
    revision: 0,
    active,
    isActive: (s) => active[s] === 1,
    grounded: null,
    sight: sightSolids(arena, world),
    storm: null,
    rails: null,
    fields: new Map(),
    lastBuild: null,
    builds: 0,
    heap: { key: new Float64Array(5 * n + 8), cell: new Int32Array(5 * n + 8), size: 0 },
    settled: new Uint8Array(n),
    g: new Float64Array(n),
    prev: new Int32Array(n),
    mark: new Uint8Array(n),
    open: new Uint8Array(n),
  };
}

export function refreshNav(planner, rect) {
  rasterizeNav(planner.world, planner.nav, { rect, active: planner.grounded ?? planner.isActive });
  planner.revision += 1;
  return planner.revision;
}

export function setSolidsActive(planner, ids, on) {
  const pad = Math.max(ARENA.clearanceProbe, TANK.radius) + planner.nav.cell;
  let rect = null;
  for (const id of ids) {
    planner.active[id] = on ? 1 : 0;
    const b = planner.world.shapes[id];
    if (!rect) rect = [b.minX - pad, b.minY - pad, b.maxX + pad, b.maxY + pad];
    else {
      rect[0] = Math.min(rect[0], b.minX - pad);
      rect[1] = Math.min(rect[1], b.minY - pad);
      rect[2] = Math.max(rect[2], b.maxX + pad);
      rect[3] = Math.max(rect[3], b.maxY + pad);
    }
  }
  return rect ? refreshNav(planner, rect) : planner.revision;
}

function push(heap, key, cell) {
  const { key: keys, cell: cells } = heap;
  let i = heap.size;
  heap.size += 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (keys[p] < key || (keys[p] === key && cells[p] <= cell)) break;
    keys[i] = keys[p];
    cells[i] = cells[p];
    i = p;
  }
  keys[i] = key;
  cells[i] = cell;
}

function pop(heap) {
  heap.size -= 1;
  const n = heap.size;
  if (n === 0) return;
  const { key: keys, cell: cells } = heap;
  const key = keys[n];
  const cell = cells[n];
  let i = 0;
  for (;;) {
    let m = 2 * i + 1;
    if (m >= n) break;
    const r = m + 1;
    if (r < n && (keys[r] < keys[m] || (keys[r] === keys[m] && cells[r] < cells[m]))) m = r;
    if (key < keys[m] || (key === keys[m] && cell <= cells[m])) break;
    keys[i] = keys[m];
    cells[i] = cells[m];
    i = m;
  }
  keys[i] = key;
  cells[i] = cell;
}

function centreX(nav, i) {
  return nav.origin[0] + ((i % nav.columns) + 0.5) * nav.cell;
}

function centreY(nav, i) {
  return nav.origin[1] + (Math.floor(i / nav.columns) + 0.5) * nav.cell;
}

function goalCells(planner, at, radius, breach) {
  const { nav, n } = planner;
  const out = [];
  let best = -1;
  let bestD = Infinity;
  const r2 = radius * radius;
  for (let i = 0; i < n; i += 1) {
    const dx = centreX(nav, i) - at[0];
    const dy = centreY(nav, i) - at[1];
    const d = dx * dx + dy * dy;
    if (d > r2 && d >= bestD) continue;
    if (!navPassable(nav, i, breach)) continue;
    if (d <= r2) out.push(i);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (out.length === 0 && best >= 0) out.push(best);
  return out;
}

function forLinked(nav, i, visit) {
  const c = i % nav.columns;
  if (c > 0) visit(i - 1);
  if (c < nav.columns - 1) visit(i + 1);
  if (i >= nav.columns) visit(i - nav.columns);
  if (i + nav.columns < nav.blocked.length) visit(i + nav.columns);
}

function openCells(planner, breach) {
  const { nav, n, open } = planner;
  for (let i = 0; i < n; i += 1) open[i] = navPassable(nav, i, breach) ? 1 : 0;
  return open;
}

function flood(planner, dist, open) {
  const { nav, n, heap, settled } = planner;
  const { cost, columns, tier, ramp } = nav;
  const half = nav.cell / 2;
  while (heap.size > 0) {
    const i = heap.cell[0];
    const d = heap.key[0];
    pop(heap);
    if (settled[i]) continue;
    settled[i] = 1;
    const c = i % columns;
    const linked = ramp[i] > 0;
    for (let k = 0; k < 4; k += 1) {
      let j;
      if (k === 0) {
        if (c === 0) continue;
        j = i - 1;
      } else if (k === 1) {
        if (c === columns - 1) continue;
        j = i + 1;
      } else j = k === 2 ? i - columns : i + columns;
      if (j < 0 || j >= n || open[j] === 0 || settled[j] === 1) continue;
      if (!linked && tier[i] !== tier[j] && !(ramp[j] > 0)) continue;
      const nd = d + (cost[i] + cost[j]) * half;
      if (nd < dist[j]) {
        dist[j] = nd;
        push(heap, nd, j);
      }
    }
  }
}

export function buildField(planner, at, { radius = 0, breach = false } = {}) {
  const { nav, n, heap, settled } = planner;
  const dist = new Float64Array(n).fill(Infinity);
  settled.fill(0);
  heap.size = 0;
  for (const s of goalCells(planner, at, radius, breach)) {
    dist[s] = 0;
    push(heap, 0, s);
  }
  flood(planner, dist, openCells(planner, breach));
  planner.builds += 1;
  return {
    revision: planner.revision,
    goal: navCellIndex(nav, at[0], at[1]),
    at: [at[0], at[1]],
    radius,
    breach,
    dist,
    step: null,
  };
}

export function fieldFor(planner, key, at, step, { radius = 0, breach = false } = {}) {
  const current = planner.fields.get(key);
  if (current) {
    const goal = navCellIndex(planner.nav, at[0], at[1]);
    const fresh = current.revision === planner.revision && current.goal === goal && current.radius === radius && current.breach === breach;
    if (fresh) return current;
    if (planner.lastBuild !== null && step - planner.lastBuild < NAV.fieldInterval) return current;
  }
  const field = buildField(planner, at, { radius, breach });
  field.step = step;
  planner.fields.set(key, field);
  planner.lastBuild = step;
  return field;
}

export function fieldNext(planner, field, i) {
  const nav = planner.nav;
  const dist = field.dist;
  if (i < 0 || !(dist[i] > 0)) return -1;
  let best = -1;
  let bestD = dist[i];
  forLinked(nav, i, (j) => {
    if (!navPassable(nav, j, field.breach) || !navLinked(nav, i, j)) return;
    const dj = dist[j];
    if (dj < bestD || (dj === bestD && best >= 0 && j < best)) {
      bestD = dj;
      best = j;
    }
  });
  return best;
}

function onField(nav, field, i) {
  return i >= 0 && field.dist[i] < Infinity && navPassable(nav, i, field.breach);
}

function probeClear(nav, field, i, x, y, dx, dy) {
  let prev = i;
  let pc = i % nav.columns;
  let pr = Math.floor(i / nav.columns);
  for (const t of PROBES) {
    const k = navCellIndex(nav, x + dx * t * nav.cell, y + dy * t * nav.cell);
    if (k === prev) continue;
    if (!onField(nav, field, k) || !navLinked(nav, prev, k)) return false;
    const kc = k % nav.columns;
    const kr = Math.floor(k / nav.columns);
    if (Math.abs(kc - pc) + Math.abs(kr - pr) !== 1) {
      if (Math.abs(kc - pc) > 1 || Math.abs(kr - pr) > 1) return false;
      const a = pr * nav.columns + kc;
      const b = kr * nav.columns + pc;
      if (!onField(nav, field, a) || !onField(nav, field, b) || !navLinked(nav, prev, a) || !navLinked(nav, prev, b)) return false;
    }
    prev = k;
    pc = kc;
    pr = kr;
  }
  return field.dist[prev] <= field.dist[i];
}

function toward(out, x, y, tx, ty) {
  const dx = tx - x;
  const dy = ty - y;
  const l = Math.sqrt(dx * dx + dy * dy);
  if (l === 0) return false;
  out.x = dx / l;
  out.y = dy / l;
  return true;
}

export function fieldDirection(planner, field, x, y, out) {
  const nav = planner.nav;
  const dist = field.dist;
  const i = navCellIndex(nav, x, y);
  if (i < 0) return false;
  if (!onField(nav, field, i)) {
    let best = -1;
    forLinked(nav, i, (j) => {
      if (onField(nav, field, j) && navLinked(nav, i, j) && (best < 0 || dist[j] < dist[best] || (dist[j] === dist[best] && j < best))) best = j;
    });
    return best >= 0 && toward(out, x, y, centreX(nav, best), centreY(nav, best));
  }
  if (dist[i] === 0) return false;
  const u = (x - nav.origin[0]) / nav.cell - 0.5;
  const v = (y - nav.origin[1]) / nav.cell - 0.5;
  const c0 = Math.floor(u);
  const r0 = Math.floor(v);
  const tx = u - c0;
  const ty = v - r0;
  const corner = (c, r) => {
    if (c < 0 || r < 0 || c >= nav.columns || r >= nav.rows) return Infinity;
    const k = r * nav.columns + c;
    return onField(nav, field, k) && (k === i || navLinked(nav, i, k)) ? dist[k] : Infinity;
  };
  let v00 = corner(c0, r0);
  let v10 = corner(c0 + 1, r0);
  let v01 = corner(c0, r0 + 1);
  let v11 = corner(c0 + 1, r0 + 1);
  let top = -Infinity;
  for (const value of [v00, v10, v01, v11]) if (value < Infinity && value > top) top = value;
  const ridge = top + nav.cell * NAV_COST.step;
  if (v00 === Infinity) v00 = ridge;
  if (v10 === Infinity) v10 = ridge;
  if (v01 === Infinity) v01 = ridge;
  if (v11 === Infinity) v11 = ridge;
  const gx = (1 - ty) * (v10 - v00) + ty * (v11 - v01);
  const gy = (1 - tx) * (v01 - v00) + tx * (v11 - v10);
  const l = Math.sqrt(gx * gx + gy * gy);
  if (l > 1e-9) {
    const dx = -gx / l;
    const dy = -gy / l;
    if (probeClear(nav, field, i, x, y, dx, dy)) {
      out.x = dx;
      out.y = dy;
      return true;
    }
  }
  const next = fieldNext(planner, field, i);
  return next >= 0 && toward(out, x, y, centreX(nav, next), centreY(nav, next));
}

function endCell(planner, p, breach) {
  const i = navCellIndex(planner.nav, p[0], p[1]);
  if (i >= 0 && navPassable(planner.nav, i, breach)) return i;
  const near = goalCells(planner, p, 0, breach);
  return near.length > 0 ? near[0] : -1;
}

function segmentClear(nav, ax, ay, bx, by, breach, mark) {
  const ox = nav.origin[0];
  const oy = nav.origin[1];
  const cell = nav.cell;
  let c = Math.floor((ax - ox) / cell);
  let r = Math.floor((ay - oy) / cell);
  const ce = Math.floor((bx - ox) / cell);
  const re = Math.floor((by - oy) / cell);
  const ok = (cc, rr, prev) => {
    if (cc < 0 || rr < 0 || cc >= nav.columns || rr >= nav.rows) return false;
    const k = rr * nav.columns + cc;
    const open = (nav.blocked[k] === 0 && (nav.cost[k] < LETHAL || mark[k] === 1)) || (breach && mark[k] === 1 && navPassable(nav, k, true));
    return open && (prev < 0 || navLinked(nav, prev, k));
  };
  if (!ok(c, r, -1)) return false;
  const dx = bx - ax;
  const dy = by - ay;
  const sc = ce > c ? 1 : ce < c ? -1 : 0;
  const sr = re > r ? 1 : re < r ? -1 : 0;
  const tdx = dx !== 0 ? Math.abs(cell / dx) : Infinity;
  const tdy = dy !== 0 ? Math.abs(cell / dy) : Infinity;
  let tmx = sc > 0 ? (ox + (c + 1) * cell - ax) / dx : sc < 0 ? (ox + c * cell - ax) / dx : Infinity;
  let tmy = sr > 0 ? (oy + (r + 1) * cell - ay) / dy : sr < 0 ? (oy + r * cell - ay) / dy : Infinity;
  let steps = Math.abs(ce - c) + Math.abs(re - r);
  while (steps > 0) {
    const prev = r * nav.columns + c;
    const stepC = r === re || (c !== ce && tmx < tmy);
    const stepR = c === ce || (r !== re && tmy < tmx);
    if (stepC && !stepR) {
      c += sc;
      tmx += tdx;
      steps -= 1;
    } else if (stepR && !stepC) {
      r += sr;
      tmy += tdy;
      steps -= 1;
    } else {
      if (!ok(c + sc, r, prev) || !ok(c, r + sr, prev)) return false;
      c += sc;
      r += sr;
      tmx += tdx;
      tmy += tdy;
      steps -= 2;
    }
    if (!ok(c, r, prev)) return false;
  }
  return true;
}

function pull(planner, cells, from, to, breach) {
  const nav = planner.nav;
  const mark = planner.mark;
  for (const i of cells) mark[i] = 1;
  const last = cells.length - 1;
  const at = (k) => (k === last ? to : [centreX(nav, cells[k]), centreY(nav, cells[k])]);
  const points = [from];
  let anchor = from;
  let anchorK = 0;
  for (let k = 1; k <= last; k += 1) {
    const p = at(k);
    if (segmentClear(nav, anchor[0], anchor[1], p[0], p[1], breach, mark)) continue;
    const corner = k - 1 > anchorK ? at(k - 1) : p;
    points.push(corner);
    anchor = corner;
    anchorK = k - 1 > anchorK ? k - 1 : k;
  }
  if (last > 0 || to[0] !== from[0] || to[1] !== from[1]) points.push(to);
  for (const i of cells) mark[i] = 0;
  return points;
}

export function findPath(planner, from, to, { breach = false } = {}) {
  const { nav, n, heap, settled, g, prev } = planner;
  const start = endCell(planner, from, breach);
  const goal = endCell(planner, to, breach);
  if (start < 0 || goal < 0) return null;
  const cost = nav.cost;
  const half = nav.cell / 2;
  const gc = goal % nav.columns;
  const gr = Math.floor(goal / nav.columns);
  const h = (j) => (Math.abs((j % nav.columns) - gc) + Math.abs(Math.floor(j / nav.columns) - gr)) * nav.cell * NAV_COST.step;
  g.fill(Infinity);
  prev.fill(-1);
  settled.fill(0);
  heap.size = 0;
  g[start] = 0;
  push(heap, h(start), start);
  const { columns, tier, ramp } = nav;
  const open = openCells(planner, breach);
  while (heap.size > 0) {
    const i = heap.cell[0];
    pop(heap);
    if (settled[i]) continue;
    settled[i] = 1;
    if (i === goal) break;
    const c = i % columns;
    const linked = ramp[i] > 0;
    for (let k = 0; k < 4; k += 1) {
      let j;
      if (k === 0) {
        if (c === 0) continue;
        j = i - 1;
      } else if (k === 1) {
        if (c === columns - 1) continue;
        j = i + 1;
      } else j = k === 2 ? i - columns : i + columns;
      if (j < 0 || j >= n || open[j] === 0 || settled[j] === 1) continue;
      if (!linked && tier[i] !== tier[j] && !(ramp[j] > 0)) continue;
      const ng = g[i] + (cost[i] + cost[j]) * half;
      if (ng < g[j]) {
        g[j] = ng;
        prev[j] = i;
        push(heap, ng + h(j), j);
      }
    }
  }
  if (g[goal] === Infinity) return null;
  const cells = [];
  for (let k = goal; k >= 0; k = prev[k]) cells.push(k);
  cells.reverse();
  const a = navCellIndex(nav, from[0], from[1]) === start ? [from[0], from[1]] : [centreX(nav, start), centreY(nav, start)];
  const b = navCellIndex(nav, to[0], to[1]) === goal ? [to[0], to[1]] : [centreX(nav, goal), centreY(nav, goal)];
  return {
    revision: planner.revision,
    target: navCellIndex(nav, to[0], to[1]),
    breach,
    cost: g[goal],
    cells,
    points: pull(planner, cells, a, b, breach),
  };
}

export function pathStale(planner, path, to) {
  return path.revision !== planner.revision || path.target !== navCellIndex(planner.nav, to[0], to[1]);
}

export function lineOfSight(planner, ax, ay, atier, bx, by, btier) {
  return lineCost(planner.sight, planner.arena.cover, ax, ay, atier, bx, by, btier, true, false, planner.isActive) === 0;
}

export function lineOfFire(planner, ax, ay, atier, bx, by, btier) {
  return lineCost(planner.sight, planner.arena.cover, ax, ay, atier, bx, by, btier, false, false, planner.isActive) === 0;
}
