import { heightAt } from "../../slice/kinematics.mjs";

export const BRICK = Object.freeze({ color: Object.freeze([0.72, 0.34, 0.22]), tile: 2, cap: 1.16 });

export const WORLD_DETAIL = Object.freeze({
  ground: Object.freeze({ courtyard: "paving", desert: "sand", salt: "sand", oasis: "sand", gorge: "sand", river: "turf", fort: "earth", forest: "turf", citadel: "slab", forecourt: "slab", foundry: "slab", harbour: "cobble", siege: "earth", beach: "sand" }),
  layers: Object.freeze({ backdrop: "masonry", cliffs: "crag", steel: "plate", rock: "crag", masonry: "masonry", timber: "plank", sandbag: "sack", decor: "crag" }),
  metres: Object.freeze({ paving: 4, cobble: 3.2, sand: 6, turf: 6, earth: 5, slab: 4, plate: 2, crag: 3, plank: 2, sack: 1.8, masonry: 3.2 }),
  fine: 0.5,
  coarse: 2,
  apron: 6,
  reach: 1.4,
  skirt: 0.55,
  mottle: 0.2,
  mottleScale: 7.5,
  foot: 0.4,
  footHeight: 1.3,
  cell: 4,
});

export function groundDetail(look) {
  return WORLD_DETAIL.ground[look] ?? "earth";
}

export function layerDetail(key, look) {
  if (key === "ground" || key === "apron") return groundDetail(look);
  if (key.startsWith("water")) return null;
  return WORLD_DETAIL.layers[key] ?? null;
}

function segmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const l = dx * dx + dy * dy;
  const t = l > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

export function shapeDistance(shape, x, y) {
  if (shape.circle) return Math.hypot(x - shape.circle[0], y - shape.circle[1]) - shape.circle[2];
  if (shape.capsule) return segmentDistance(x, y, shape.capsule[0], shape.capsule[1], shape.capsule[2], shape.capsule[3]) - shape.capsule[4];
  const ring = shape.polygon;
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    const d = segmentDistance(x, y, xi, yi, xj, yj);
    if (d < best) best = d;
  }
  return inside ? -best : best;
}

function shapeBox(shape) {
  if (shape.circle) return [shape.circle[0] - shape.circle[2], shape.circle[1] - shape.circle[2], shape.circle[0] + shape.circle[2], shape.circle[1] + shape.circle[2]];
  if (shape.capsule) {
    const [x0, y0, x1, y1, r] = shape.capsule;
    return [Math.min(x0, x1) - r, Math.min(y0, y1) - r, Math.max(x0, x1) + r, Math.max(y0, y1) + r];
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of shape.polygon) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return [minX, minY, maxX, maxY];
}

export function solidField(arena, reach = WORLD_DETAIL.reach + WORLD_DETAIL.coarse) {
  const cell = WORLD_DETAIL.cell;
  const grid = new Map();
  const shapes = [];
  for (const solid of arena.solids) {
    if (solid.material === "cliff") continue;
    const id = shapes.push(solid.shape) - 1;
    const [x0, y0, x1, y1] = shapeBox(solid.shape);
    for (let cy = Math.floor((y0 - reach) / cell); cy <= Math.floor((y1 + reach) / cell); cy += 1) {
      for (let cx = Math.floor((x0 - reach) / cell); cx <= Math.floor((x1 + reach) / cell); cx += 1) {
        const key = cx * 4096 + cy;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(id);
      }
    }
  }
  return (x, y) => {
    const near = grid.get(Math.floor(x / cell) * 4096 + Math.floor(y / cell));
    if (!near) return reach;
    let best = reach;
    for (const id of near) {
      const d = shapeDistance(shapes[id], x, y);
      if (d < best) best = d;
    }
    return best;
  };
}

function lattice(x, y, seed) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x, y, seed) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = lattice(x0, y0, seed);
  const b = lattice(x0 + 1, y0, seed);
  const c = lattice(x0, y0 + 1, seed);
  const d = lattice(x0 + 1, y0 + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

export function skirtShade(field, x, y) {
  const t = Math.min(1, Math.max(0, field(x, y) / WORLD_DETAIL.reach));
  return WORLD_DETAIL.skirt * (1 - t) * (1 - t);
}

function mottleNode(i, j, cell) {
  const s = WORLD_DETAIL.mottleScale;
  const x = i * cell;
  const y = j * cell;
  return (valueNoise(x / s, y / s, 5) - 0.5) * WORLD_DETAIL.mottle + (valueNoise(x / (s * 0.31), y / (s * 0.31), 9) - 0.5) * WORLD_DETAIL.mottle * 0.5;
}

export function mottleShade(x, y, cell = WORLD_DETAIL.coarse) {
  const i = Math.floor(x / cell);
  const j = Math.floor(y / cell);
  const tx = x / cell - i;
  const ty = y / cell - j;
  const a = mottleNode(i, j, cell);
  const b = mottleNode(i + 1, j, cell);
  const c = mottleNode(i, j + 1, cell);
  const d = mottleNode(i + 1, j + 1, cell);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

export function groundShade(field, x, y, cell = WORLD_DETAIL.coarse) {
  return (1 - skirtShade(field, x, y)) * (1 + mottleShade(x, y, cell));
}

function clipAxis(ring, axis, bound, keep) {
  const out = [];
  for (let i = 0; i < ring.length; i += 1) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    const pin = keep * (p[axis] - bound) >= 0;
    const qin = keep * (q[axis] - bound) >= 0;
    if (pin) out.push(p);
    if (pin !== qin) {
      const t = (bound - p[axis]) / (q[axis] - p[axis]);
      const m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
      m[axis] = bound;
      out.push(m);
    }
  }
  return out;
}

function clipCell(ring, x0, z0, size) {
  let out = clipAxis(ring, 0, x0, 1);
  if (out.length >= 3) out = clipAxis(out, 0, x0 + size, -1);
  if (out.length >= 3) out = clipAxis(out, 2, z0, 1);
  if (out.length >= 3) out = clipAxis(out, 2, z0 + size, -1);
  return out.length >= 3 ? out : null;
}

function span(ring, axis, size) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of ring) {
    if (p[axis] < lo) lo = p[axis];
    if (p[axis] > hi) hi = p[axis];
  }
  return [Math.floor(lo / size + 1e-9), Math.ceil(hi / size - 1e-9) - 1];
}

function seamed(ring, i, j, coarse, fine, isFine) {
  const out = [];
  const eps = 1e-6;
  for (let k = 0; k < ring.length; k += 1) {
    const p = ring[k];
    const q = ring[(k + 1) % ring.length];
    out.push(p);
    for (const [axis, other, cell] of [[0, 2, i], [2, 0, j]]) {
      if (Math.abs(p[axis] - q[axis]) > eps) continue;
      const low = Math.abs(p[axis] - cell * coarse) < eps;
      const high = Math.abs(p[axis] - (cell + 1) * coarse) < eps;
      if (!low && !high) continue;
      const step = low ? -1 : 1;
      if (!(axis === 0 ? isFine(i + step, j) : isFine(i, j + step))) continue;
      const from = p[other];
      const to = q[other];
      const dir = to > from ? 1 : -1;
      const first = dir > 0 ? Math.floor(from / fine + eps) + 1 : Math.ceil(from / fine - eps) - 1;
      for (let m = first; dir * (m * fine - to) < -eps; m += dir) {
        const t = (m * fine - from) / (to - from);
        const point = [p[0], p[1] + (q[1] - p[1]) * t, p[2]];
        point[other] = m * fine;
        out.push(point);
      }
    }
  }
  return out;
}

export function refineGround(arrays, { field, coarse = WORLD_DETAIL.coarse, fine = WORLD_DETAIL.fine, reach = WORLD_DETAIL.reach, shade = true }) {
  const { positions, normals, colors } = arrays;
  const position = [];
  const normal = [];
  const color = [];
  const index = [];
  const seen = new Map();
  const shadeAt = new Map();
  const fineAt = new Map();
  const isFine = (i, j) => {
    const key = i * 65536 + j;
    let v = fineAt.get(key);
    if (v === undefined) {
      v = field((i + 0.5) * coarse, (j + 0.5) * coarse) - coarse * Math.SQRT1_2 < reach;
      fineAt.set(key, v);
    }
    return v;
  };
  const vertex = (p, n, c) => {
    const key = `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)},${Math.round(p[2] * 1000)},${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${Math.round(n[0] * 8)},${Math.round(n[2] * 8)}`;
    let id = seen.get(key);
    if (id !== undefined) return id;
    id = position.length / 3;
    let k = 1;
    if (shade) {
      const at = `${Math.round(p[0] * 1000)},${Math.round(p[2] * 1000)}`;
      k = shadeAt.get(at);
      if (k === undefined) {
        k = groundShade(field, p[0], p[2], coarse);
        shadeAt.set(at, k);
      }
    }
    position.push(p[0], p[1], p[2]);
    normal.push(n[0], n[1], n[2]);
    color.push(c[0] * k, c[1] * k, c[2] * k);
    seen.set(key, id);
    return id;
  };
  const area = (a, b, d) => Math.abs((b[0] - a[0]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[0] - a[0]));
  const emit = (a, b, d, n, c) => {
    if (area(a, b, d) < 1e-7) return;
    const ia = vertex(a, n, c);
    const ib = vertex(b, n, c);
    const id = vertex(d, n, c);
    if (ia !== ib && ib !== id && id !== ia) index.push(ia, ib, id);
  };
  const fan = (ring, n, c) => {
    for (let k = 1; k + 1 < ring.length; k += 1) emit(ring[0], ring[k], ring[k + 1], n, c);
  };
  const hub = (ring, n, c) => {
    const centre = [0, 0, 0];
    for (const p of ring) {
      centre[0] += p[0] / ring.length;
      centre[1] += p[1] / ring.length;
      centre[2] += p[2] / ring.length;
    }
    for (let k = 0; k < ring.length; k += 1) emit(centre, ring[k], ring[(k + 1) % ring.length], n, c);
  };
  const ratio = Math.max(1, Math.round(coarse / fine));
  const step = coarse / ratio;
  for (let t = 0; t < positions.length; t += 9) {
    const n = [normals[t], normals[t + 1], normals[t + 2]];
    const c = [colors[t], colors[t + 1], colors[t + 2]];
    const triangle = [[positions[t], positions[t + 1], positions[t + 2]], [positions[t + 3], positions[t + 4], positions[t + 5]], [positions[t + 6], positions[t + 7], positions[t + 8]]];
    if (area(triangle[0], triangle[1], triangle[2]) < 1e-7) continue;
    const [i0, i1] = span(triangle, 0, coarse);
    const [j0, j1] = span(triangle, 2, coarse);
    for (let i = i0; i <= i1; i += 1) {
      for (let j = j0; j <= j1; j += 1) {
        const piece = clipCell(triangle, i * coarse, j * coarse, coarse);
        if (!piece) continue;
        if (!isFine(i, j)) {
          const ring = seamed(piece, i, j, coarse, step, isFine);
          if (ring.length === piece.length) fan(piece, n, c);
          else hub(ring, n, c);
          continue;
        }
        const [u0, u1] = span(piece, 0, step);
        const [v0, v1] = span(piece, 2, step);
        for (let u = u0; u <= u1; u += 1) {
          for (let v = v0; v <= v1; v += 1) {
            const sub = clipCell(piece, u * step, v * step, step);
            if (sub) fan(sub, n, c);
          }
        }
      }
    }
  }
  return { position, normal, color, index };
}

export function footShade(arrays, world) {
  const { positions, normals, colors } = arrays;
  for (let i = 0; i < positions.length; i += 3) {
    if (Math.abs(normals[i + 1]) > 0.5) continue;
    const lift = positions[i + 1] - heightAt(world, positions[i], positions[i + 2]);
    const t = Math.min(1, Math.max(0, lift / WORLD_DETAIL.footHeight));
    const k = 1 - WORLD_DETAIL.foot * (1 - t) * (1 - t);
    colors[i] *= k;
    colors[i + 1] *= k;
    colors[i + 2] *= k;
  }
}

export function worldUv(position, normal, metres) {
  const count = position.length / 3;
  const uv = new Float32Array(count * 2);
  const k = 1 / metres;
  for (let i = 0; i < count; i += 1) {
    const x = position[i * 3];
    const y = position[i * 3 + 1];
    const z = position[i * 3 + 2];
    const nx = normal[i * 3];
    const ny = normal[i * 3 + 1];
    const nz = normal[i * 3 + 2];
    if (Math.abs(ny) >= 0.6) {
      uv[i * 2] = x * k;
      uv[i * 2 + 1] = z * k;
    } else {
      const l = Math.hypot(nx, nz) || 1;
      uv[i * 2] = ((z * nx - x * nz) / l) * k;
      uv[i * 2 + 1] = y * k;
    }
  }
  return uv;
}
