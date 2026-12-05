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
