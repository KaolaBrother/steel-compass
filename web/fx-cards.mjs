import { BufferAttribute, BufferGeometry } from "@vrpai/sdk";

const geometries = new Map();

export function uv2BoxGeometry(width, height, depth) {
  const key = `uv2box:${width}:${height}:${depth}`;
  if (geometries.has(key)) return geometries.get(key);
  const hx = width / 2;
  const hy = height / 2;
  const hz = depth / 2;
  const positions = new Float32Array([
    hx, hy, hz, hx, -hy, hz, hx, -hy, -hz, hx, hy, -hz,
    -hx, hy, -hz, -hx, -hy, -hz, -hx, -hy, hz, -hx, hy, hz,
    -hx, hy, -hz, -hx, hy, hz, hx, hy, hz, hx, hy, -hz,
    -hx, -hy, hz, -hx, -hy, -hz, hx, -hy, -hz, hx, -hy, hz,
    -hx, hy, hz, -hx, -hy, hz, hx, -hy, hz, hx, hy, hz,
    hx, hy, -hz, hx, -hy, -hz, -hx, -hy, -hz, -hx, hy, -hz,
  ]);
  const normals = new Float32Array([
    1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0,
    -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
    0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
    0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0,
    0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
    0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1,
  ]);
  const uvs = new Float32Array([
    0, 1, 0, 0, 1, 0, 1, 1,
    0, 1, 0, 0, 1, 0, 1, 1,
    0, 1, 0, 0, 1, 0, 1, 1,
    0, 1, 0, 0, 1, 0, 1, 1,
    0, 1, 0, 0, 1, 0, 1, 1,
    0, 1, 0, 0, 1, 0, 1, 1,
  ]);
  const uv2s = new Float32Array(48);
  const indices = new Uint16Array(36);
  for (let face = 0; face < 6; face += 1) {
    const base = face * 4;
    const offset = face * 6;
    indices[offset] = base;
    indices[offset + 1] = base + 1;
    indices[offset + 2] = base + 2;
    indices[offset + 3] = base;
    indices[offset + 4] = base + 2;
    indices[offset + 5] = base + 3;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setAttribute("uv2", new BufferAttribute(uv2s, 2));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometries.set(key, geometry);
  return geometry;
}

export function flatRingGeometry(outerRadius, innerRadius, segments = 24) {
  const key = `fxring:${outerRadius}:${innerRadius}:${segments}`;
  if (geometries.has(key)) return geometries.get(key);
  const positions = new Float32Array(segments * 2 * 3);
  const normals = new Float32Array(segments * 2 * 3);
  const uvs = new Float32Array(segments * 2 * 2);
  const uv2s = new Float32Array(segments * 2 * 2);
  const indices = new Uint16Array(segments * 12);
  for (let i = 0; i < segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const v = i * 6;
    positions[v] = cos * innerRadius;
    positions[v + 1] = 0;
    positions[v + 2] = sin * innerRadius;
    positions[v + 3] = cos * outerRadius;
    positions[v + 4] = 0;
    positions[v + 5] = sin * outerRadius;
    normals[v] = 0;
    normals[v + 1] = 1;
    normals[v + 2] = 0;
    normals[v + 3] = 0;
    normals[v + 4] = 1;
    normals[v + 5] = 0;
    const u = i * 4;
    uvs[u] = i / segments;
    uvs[u + 1] = 0;
    uvs[u + 2] = i / segments;
    uvs[u + 3] = 1;
    const base = i * 2;
    const next = ((i + 1) % segments) * 2;
    const k = i * 12;
    indices[k] = base;
    indices[k + 1] = base + 1;
    indices[k + 2] = next + 1;
    indices[k + 3] = base;
    indices[k + 4] = next + 1;
    indices[k + 5] = next;
    indices[k + 6] = base;
    indices[k + 7] = next + 1;
    indices[k + 8] = base + 1;
    indices[k + 9] = base;
    indices[k + 10] = next;
    indices[k + 11] = next + 1;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setAttribute("uv2", new BufferAttribute(uv2s, 2));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometries.set(key, geometry);
  return geometry;
}

export function flatCardGeometry(width, depth) {
  const key = `fxcard:${width}:${depth}`;
  if (geometries.has(key)) return geometries.get(key);
  const hx = width / 2;
  const hz = depth / 2;
  const positions = new Float32Array([
    -hx, 0, -hz, -hx, 0, hz, hx, 0, hz, hx, 0, -hz,
  ]);
  const normals = new Float32Array([
    0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
  ]);
  const uvs = new Float32Array([0, 1, 0, 0, 1, 0, 1, 1]);
  const uv2s = new Float32Array(8);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setAttribute("uv2", new BufferAttribute(uv2s, 2));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometries.set(key, geometry);
  return geometry;
}

export function uv2PlaneGeometry(width, height) {
  const key = `uv2plane:${width}:${height}`;
  if (geometries.has(key)) return geometries.get(key);
  const hx = width / 2;
  const hy = height / 2;
  const positions = new Float32Array([
    -hx, hy, 0, hx, hy, 0, hx, -hy, 0, -hx, -hy, 0,
  ]);
  const normals = new Float32Array([
    0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
  ]);
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const uv2s = new Float32Array(8);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setAttribute("uv2", new BufferAttribute(uv2s, 2));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometries.set(key, geometry);
  return geometry;
}

export function uv2SphereGeometry(radius = 1, widthSegments = 16, heightSegments = 12) {
  const wSegs = Math.max(3, Math.floor(widthSegments));
  const hSegs = Math.max(2, Math.floor(heightSegments));
  const key = `uv2sphere:${radius}:${wSegs}:${hSegs}`;
  if (geometries.has(key)) return geometries.get(key);
  const stride = wSegs + 1;
  const vertCount = stride * (hSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const uv2s = new Float32Array(vertCount * 2);
  let p = 0;
  let u = 0;
  for (let iy = 0; iy <= hSegs; iy += 1) {
    const v = iy / hSegs;
    const theta = v * Math.PI;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);
    for (let ix = 0; ix <= wSegs; ix += 1) {
      const s = ix / wSegs;
      const phi = s * Math.PI * 2;
      const nx = -Math.cos(phi) * sinTheta;
      const ny = cosTheta;
      const nz = Math.sin(phi) * sinTheta;
      positions[p] = nx * radius;
      positions[p + 1] = ny * radius;
      positions[p + 2] = nz * radius;
      normals[p] = nx;
      normals[p + 1] = ny;
      normals[p + 2] = nz;
      p += 3;
      uvs[u] = s;
      uvs[u + 1] = 1 - v;
      u += 2;
    }
  }
  const indexList = [];
  for (let iy = 0; iy < hSegs; iy += 1) {
    for (let ix = 0; ix < wSegs; ix += 1) {
      const a = iy * stride + ix + 1;
      const b = iy * stride + ix;
      const c = (iy + 1) * stride + ix;
      const d = (iy + 1) * stride + ix + 1;
      if (iy !== 0) indexList.push(a, b, d);
      if (iy !== hSegs - 1) indexList.push(b, c, d);
    }
  }
  const indices = new Uint16Array(indexList);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setAttribute("uv2", new BufferAttribute(uv2s, 2));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometries.set(key, geometry);
  return geometry;
}

export function uv2CylinderGeometry(radiusTop, radiusBottom, height, radialSegments = 8) {
  const segs = Math.max(3, Math.floor(radialSegments));
  const key = `uv2cyl:${radiusTop}:${radiusBottom}:${height}:${segs}`;
  if (geometries.has(key)) return geometries.get(key);
  const halfH = height / 2;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const stride = segs + 1;
  for (let row = 0; row <= 1; row += 1) {
    const y = row === 0 ? halfH : -halfH;
    const r = row === 0 ? radiusTop : radiusBottom;
    for (let i = 0; i <= segs; i += 1) {
      const u = i / segs;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      positions.push(r * sinT, y, r * cosT);
      normals.push(sinT, 0, cosT);
      uvs.push(u, 1 - row);
    }
  }
  for (let i = 0; i < segs; i += 1) {
    const a = i;
    const b = i + stride;
    const c = i + stride + 1;
    const d = i + 1;
    indices.push(a, b, d, b, c, d);
  }
  const vertCount = positions.length / 3;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(vertCount * 2), 2));
  geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
  geometries.set(key, geometry);
  return geometry;
}

export function mergeUv2Geometries(baseGeometry, transforms) {
  const srcPos = baseGeometry.getAttribute("position").array;
  const srcNorm = baseGeometry.getAttribute("normal").array;
  const srcUv = baseGeometry.getAttribute("uv").array;
  const srcIdx = baseGeometry.getIndex().array;
  const vertCount = srcPos.length / 3;
  const idxCount = srcIdx.length;
  const count = transforms.length;
  const positions = new Float32Array(vertCount * count * 3);
  const normals = new Float32Array(vertCount * count * 3);
  const uvs = new Float32Array(vertCount * count * 2);
  const uv2s = new Float32Array(vertCount * count * 2);
  const indices = new Uint16Array(idxCount * count);
  for (let t = 0; t < count; t += 1) {
    const item = transforms[t];
    const sx = item.sx ?? 1;
    const sy = item.sy ?? 1;
    const sz = item.sz ?? 1;
    const tx = item.x ?? 0;
    const ty = item.y ?? 0;
    const tz = item.z ?? 0;
    const vBase = t * vertCount;
    const pBase = vBase * 3;
    const uBase = vBase * 2;
    for (let v = 0; v < vertCount; v += 1) {
      const sp = v * 3;
      const dp = pBase + sp;
      positions[dp] = srcPos[sp] * sx + tx;
      positions[dp + 1] = srcPos[sp + 1] * sy + ty;
      positions[dp + 2] = srcPos[sp + 2] * sz + tz;
      const nx = srcNorm[sp] / sx;
      const ny = srcNorm[sp + 1] / sy;
      const nz = srcNorm[sp + 2] / sz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      normals[dp] = nx / nl;
      normals[dp + 1] = ny / nl;
      normals[dp + 2] = nz / nl;
      const su = v * 2;
      const du = uBase + su;
      uvs[du] = srcUv[su];
      uvs[du + 1] = srcUv[su + 1];
    }
    const iBase = t * idxCount;
    for (let k = 0; k < idxCount; k += 1) {
      indices[iBase + k] = srcIdx[k] + vBase;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setAttribute("uv2", new BufferAttribute(uv2s, 2));
  geometry.setIndex(new BufferAttribute(indices, 1));
  return geometry;
}
