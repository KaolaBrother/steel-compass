import { BufferAttribute, BufferGeometry } from "@vrpai/sdk";

function area2(ring) {
  let s = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[(i + 1) % ring.length];
    s += x0 * y1 - x1 * y0;
  }
  return s;
}

export function counterClockwise(ring) {
  return area2(ring) < 0 ? [...ring].reverse() : ring;
}

function inTriangle(p, a, b, c) {
  const d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1]);
  const d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1]);
  const d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1]);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

export function triangulate(input) {
  const ring = counterClockwise(input);
  const index = ring.map((_, i) => i);
  const out = [];
  let guard = ring.length * ring.length + 8;
  while (index.length > 3 && guard > 0) {
    guard -= 1;
    let clipped = false;
    for (let k = 0; k < index.length; k += 1) {
      const ia = index[(k + index.length - 1) % index.length];
      const ib = index[k];
      const ic = index[(k + 1) % index.length];
      const a = ring[ia];
      const b = ring[ib];
      const c = ring[ic];
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cross <= 1e-12) continue;
      let ear = true;
      for (const j of index) {
        if (j === ia || j === ib || j === ic) continue;
        if (inTriangle(ring[j], a, b, c)) {
          ear = false;
          break;
        }
      }
      if (!ear) continue;
      out.push([a, b, c]);
      index.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) {
      const [ia, ib, ic] = index;
      out.push([ring[ia], ring[ib], ring[ic]]);
      index.splice(1, 1);
    }
  }
  if (index.length === 3) out.push([ring[index[0]], ring[index[1]], ring[index[2]]]);
  return out;
}

export function circleRing(cx, cy, r, segments = 16) {
  const ring = [];
  for (let k = 0; k < segments; k += 1) {
    const a = (2 * Math.PI * k) / segments;
    ring.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return ring;
}

export function shapeRing(shape, segments = 16) {
  if (shape.polygon) return counterClockwise(shape.polygon);
  if (shape.circle) return circleRing(shape.circle[0], shape.circle[1], shape.circle[2], segments);
  if (shape.capsule) {
    const [x0, y0, x1, y1, r] = shape.capsule;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const l = Math.hypot(dx, dy) || 1;
    const ux = dx / l;
    const uy = dy / l;
    const nx = -uy * r;
    const ny = ux * r;
    return counterClockwise([
      [x0 - ux * r + nx, y0 - uy * r + ny],
      [x0 - ux * r - nx, y0 - uy * r - ny],
      [x1 + ux * r - nx, y1 + uy * r - ny],
      [x1 + ux * r + nx, y1 + uy * r + ny],
    ]);
  }
  throw new Error(`unknown shape ${JSON.stringify(shape)}`);
}

export function shapeCentre(shape) {
  if (shape.circle) return [shape.circle[0], shape.circle[1]];
  if (shape.capsule) return [(shape.capsule[0] + shape.capsule[2]) / 2, (shape.capsule[1] + shape.capsule[3]) / 2];
  const ring = shape.polygon;
  let x = 0;
  let y = 0;
  for (const p of ring) {
    x += p[0];
    y += p[1];
  }
  return [x / ring.length, y / ring.length];
}

export function createBuilder() {
  const positions = [];
  const normals = [];
  const colors = [];
  function vertex(p, n, c) {
    positions.push(p[0], p[1], p[2]);
    normals.push(n[0], n[1], n[2]);
    colors.push(c[0], c[1], c[2]);
  }
  function tri(a, b, c, color, want) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(l > 1e-12)) return;
    nx /= l;
    ny /= l;
    nz /= l;
    if (nx * want[0] + ny * want[1] + nz * want[2] < 0) {
      const n = [-nx, -ny, -nz];
      vertex(a, n, color);
      vertex(c, n, color);
      vertex(b, n, color);
      return;
    }
    const n = [nx, ny, nz];
    vertex(a, n, color);
    vertex(b, n, color);
    vertex(c, n, color);
  }
  const UP = [0, 1, 0];
  return {
    tri,
    quad(a, b, c, d, color, want) {
      tri(a, b, c, color, want);
      tri(a, c, d, color, want);
    },
    fill(ring, heightOf, color, colorOf = null) {
      for (const [a, b, c] of triangulate(ring)) {
        const pa = [a[0], heightOf(a[0], a[1]), a[1]];
        const pb = [b[0], heightOf(b[0], b[1]), b[1]];
        const pc = [c[0], heightOf(c[0], c[1]), c[1]];
        if (colorOf) {
          const cx = (a[0] + b[0] + c[0]) / 3;
          const cy = (a[1] + b[1] + c[1]) / 3;
          tri(pa, pb, pc, colorOf(cx, cy), UP);
        } else tri(pa, pb, pc, color, UP);
      }
    },
    prism(input, base, top, color, topColor = color) {
      const ring = counterClockwise(input);
      for (let i = 0; i < ring.length; i += 1) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        const ex = b[0] - a[0];
        const ey = b[1] - a[1];
        const out = [ey, 0, -ex];
        this.quad([a[0], base, a[1]], [b[0], base, b[1]], [b[0], top, b[1]], [a[0], top, a[1]], color, out);
      }
      this.fill(ring, () => top, topColor);
    },
    wall(a, b, base0, top0, base1, top1, color) {
      const ex = b[0] - a[0];
      const ey = b[1] - a[1];
      const n = [ey, 0, -ex];
      const m = [-ey, 0, ex];
      this.quad([a[0], base0, a[1]], [b[0], base1, b[1]], [b[0], top1, b[1]], [a[0], top0, a[1]], color, n);
      this.quad([a[0], base0, a[1]], [b[0], base1, b[1]], [b[0], top1, b[1]], [a[0], top0, a[1]], color, m);
    },
    box(cx, cy, cz, sx, sy, sz, yaw, color) {
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const hx = sx / 2;
      const hz = sz / 2;
      const corners = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([x, z]) => [cx + x * c + z * s, cz - x * s + z * c]);
      this.prism(corners, cy, cy + sy, color);
      const ring = counterClockwise(corners);
      for (const [p, q, r] of triangulate(ring)) {
        tri([p[0], cy, p[1]], [q[0], cy, q[1]], [r[0], cy, r[1]], color, [0, -1, 0]);
      }
    },
    get vertexCount() {
      return positions.length / 3;
    },
    get triangleCount() {
      return positions.length / 9;
    },
    arrays() {
      return { positions, normals, colors };
    },
  };
}

export function toGeometry(builder, { vertexColors = true } = {}) {
  const { positions, normals, colors } = builder.arrays();
  const count = positions.length / 3;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(count * 2), 2));
  geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(count * 2), 2));
  if (vertexColors) geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  const indices = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  for (let i = 0; i < count; i += 1) indices[i] = i;
  geometry.setIndex(new BufferAttribute(indices, 1));
  return geometry;
}
