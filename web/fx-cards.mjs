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
