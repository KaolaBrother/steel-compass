export const SHAPE_CIRCLE = 0;
export const SHAPE_CAPSULE = 1;
export const SHAPE_POLYGON = 2;
export const POLYGON_MAX_VERTICES = 8;

export function length(x, y) {
  return Math.sqrt(x * x + y * y);
}

export function dot(ax, ay, bx, by) {
  return ax * bx + ay * by;
}

export function cross(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

export function normalize(out, x, y) {
  const l = Math.sqrt(x * x + y * y);
  if (l === 0) return 0;
  out.x = x / l;
  out.y = y / l;
  return l;
}

export function stepRotation(radians) {
  return Object.freeze({ cos: Math.cos(radians), sin: Math.sin(radians) });
}

export function turnToward(out, fx, fy, dx, dy, cos, sin) {
  if (fx * dx + fy * dy >= cos) {
    out.x = dx;
    out.y = dy;
    return true;
  }
  const s = fx * dy - fy * dx < 0 ? -sin : sin;
  const nx = fx * cos - fy * s;
  const ny = fx * s + fy * cos;
  const l = Math.sqrt(nx * nx + ny * ny);
  out.x = nx / l;
  out.y = ny / l;
  return false;
}

function signedArea(points) {
  let a = 0;
  for (let i = 0; i < points.length; i += 1) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[(i + 1) % points.length];
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}

function preparePolygon(points) {
  if (!Array.isArray(points) || points.length < 3 || points.length > POLYGON_MAX_VERTICES) {
    throw new Error(`polygon needs 3–${POLYGON_MAX_VERTICES} vertices, got ${points?.length}`);
  }
  const ordered = signedArea(points) < 0 ? [...points].reverse() : points;
  const n = ordered.length;
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const nx = new Float64Array(n);
  const ny = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    xs[i] = ordered[i][0];
    ys[i] = ordered[i][1];
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    const ex = xs[j] - xs[i];
    const ey = ys[j] - ys[i];
    const l = Math.sqrt(ex * ex + ey * ey);
    if (l === 0) throw new Error("polygon has a repeated vertex");
    nx[i] = ey / l;
    ny[i] = -ex / l;
    const k = (j + 1) % n;
    if (cross(ex, ey, xs[k] - xs[j], ys[k] - ys[j]) < 0) throw new Error("polygon is not convex");
    minX = Math.min(minX, xs[i]);
    minY = Math.min(minY, ys[i]);
    maxX = Math.max(maxX, xs[i]);
    maxY = Math.max(maxY, ys[i]);
  }
  return { kind: SHAPE_POLYGON, n, xs, ys, nx, ny, minX, minY, maxX, maxY };
}

export function prepareShape(shape) {
  if (shape.circle) {
    const [x, y, r] = shape.circle;
    return { kind: SHAPE_CIRCLE, x, y, r, minX: x - r, minY: y - r, maxX: x + r, maxY: y + r };
  }
  if (shape.capsule) {
    const [x0, y0, x1, y1, r] = shape.capsule;
    const dx = x1 - x0;
    const dy = y1 - y0;
    return {
      kind: SHAPE_CAPSULE, x0, y0, x1, y1, r, dx, dy, len2: dx * dx + dy * dy,
      minX: Math.min(x0, x1) - r, minY: Math.min(y0, y1) - r,
      maxX: Math.max(x0, x1) + r, maxY: Math.max(y0, y1) + r,
    };
  }
  if (shape.polygon) return preparePolygon(shape.polygon);
  throw new Error(`unknown shape ${JSON.stringify(shape)}`);
}

function pointContact(out, px, py, cx, cy, reach) {
  const dx = cx - px;
  const dy = cy - py;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d === 0) {
    out.nx = 1;
    out.ny = 0;
  } else {
    out.nx = dx / d;
    out.ny = dy / d;
  }
  return reach - d;
}

function closestOnSegment(out, x0, y0, dx, dy, len2, px, py) {
  let t = len2 === 0 ? 0 : ((px - x0) * dx + (py - y0) * dy) / len2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  out.x = x0 + dx * t;
  out.y = y0 + dy * t;
  return t;
}

const closest = { x: 0, y: 0 };

function polygonContact(out, p, cx, cy, r) {
  let best = -Infinity;
  let bestEdge = 0;
  for (let i = 0; i < p.n; i += 1) {
    const s = (cx - p.xs[i]) * p.nx[i] + (cy - p.ys[i]) * p.ny[i];
    if (s > best) {
      best = s;
      bestEdge = i;
    }
  }
  if (best <= 0) {
    out.nx = p.nx[bestEdge];
    out.ny = p.ny[bestEdge];
    return r - best;
  }
  let bestD2 = Infinity;
  let bx = 0;
  let by = 0;
  for (let i = 0; i < p.n; i += 1) {
    const j = (i + 1) % p.n;
    const ex = p.xs[j] - p.xs[i];
    const ey = p.ys[j] - p.ys[i];
    closestOnSegment(closest, p.xs[i], p.ys[i], ex, ey, ex * ex + ey * ey, cx, cy);
    const ddx = cx - closest.x;
    const ddy = cy - closest.y;
    const d2 = ddx * ddx + ddy * ddy;
    if (d2 < bestD2) {
      bestD2 = d2;
      bx = closest.x;
      by = closest.y;
    }
  }
  const d = Math.sqrt(bestD2);
  out.nx = (cx - bx) / d;
  out.ny = (cy - by) / d;
  return r - d;
}

export function circleContact(out, shape, cx, cy, r) {
  if (shape.kind === SHAPE_CIRCLE) return pointContact(out, shape.x, shape.y, cx, cy, r + shape.r);
  if (shape.kind === SHAPE_CAPSULE) {
    closestOnSegment(closest, shape.x0, shape.y0, shape.dx, shape.dy, shape.len2, cx, cy);
    return pointContact(out, closest.x, closest.y, cx, cy, r + shape.r);
  }
  return polygonContact(out, shape, cx, cy, r);
}

export function pointInPolygon(points, x, y) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pointInShape(shape, x, y) {
  if (shape.circle) {
    const [cx, cy, r] = shape.circle;
    return (x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r;
  }
  if (shape.capsule) {
    const [x0, y0, x1, y1, r] = shape.capsule;
    const dx = x1 - x0;
    const dy = y1 - y0;
    closestOnSegment(closest, x0, y0, dx, dy, dx * dx + dy * dy, x, y);
    return (x - closest.x) * (x - closest.x) + (y - closest.y) * (y - closest.y) <= r * r;
  }
  if (shape.polygon) return pointInPolygon(shape.polygon, x, y);
  throw new Error(`unknown shape ${JSON.stringify(shape)}`);
}

function cellKey(ix, iy) {
  return (ix + 0x8000) * 0x10000 + (iy + 0x8000);
}

export function createSpatialHash(boxes, cell) {
  const buckets = new Map();
  for (let i = 0; i < boxes.length; i += 1) {
    const b = boxes[i];
    const x0 = Math.floor(b.minX / cell);
    const x1 = Math.floor(b.maxX / cell);
    const y0 = Math.floor(b.minY / cell);
    const y1 = Math.floor(b.maxY / cell);
    for (let ix = x0; ix <= x1; ix += 1) {
      for (let iy = y0; iy <= y1; iy += 1) {
        const key = cellKey(ix, iy);
        let list = buckets.get(key);
        if (!list) buckets.set(key, (list = []));
        list.push(i);
      }
    }
  }
  return { cell, buckets, stamp: new Uint32Array(boxes.length), tick: 0 };
}

export function queryCircle(hash, x, y, r, out) {
  hash.tick = (hash.tick + 1) >>> 0;
  if (hash.tick === 0) {
    hash.stamp.fill(0);
    hash.tick = 1;
  }
  const tick = hash.tick;
  const cell = hash.cell;
  const x0 = Math.floor((x - r) / cell);
  const x1 = Math.floor((x + r) / cell);
  const y0 = Math.floor((y - r) / cell);
  const y1 = Math.floor((y + r) / cell);
  out.length = 0;
  for (let ix = x0; ix <= x1; ix += 1) {
    for (let iy = y0; iy <= y1; iy += 1) {
      const list = hash.buckets.get(cellKey(ix, iy));
      if (!list) continue;
      for (let k = 0; k < list.length; k += 1) {
        const i = list[k];
        if (hash.stamp[i] === tick) continue;
        hash.stamp[i] = tick;
        out.push(i);
      }
    }
  }
  for (let i = 1; i < out.length; i += 1) {
    const v = out[i];
    let j = i - 1;
    while (j >= 0 && out[j] > v) {
      out[j + 1] = out[j];
      j -= 1;
    }
    out[j + 1] = v;
  }
  return out.length;
}

export const DIRECTIONS = Object.freeze({
  up: Object.freeze({ x: 0, y: -1 }),
  down: Object.freeze({ x: 0, y: 1 }),
  left: Object.freeze({ x: -1, y: 0 }),
  right: Object.freeze({ x: 1, y: 0 }),
});
