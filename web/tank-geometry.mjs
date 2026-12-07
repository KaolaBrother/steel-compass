import { BufferAttribute, BufferGeometry } from "@vrpai/sdk";
import { uv2BoxGeometry } from "./fx-cards.mjs";

export const ATLAS_HULL_UV = Object.freeze([0, 0, 0.5, 0.5]);
export const ATLAS_TURRET_UV = Object.freeze([0.5, 0, 1, 0.5]);
export const ATLAS_TREAD_UV = Object.freeze([0, 0.5, 0.5, 0.75]);

function rotatePoint(x, y, z, rx, ry, rz) {
  let px = x;
  let py = y;
  let pz = z;
  if (rx) {
    const c = Math.cos(rx);
    const s = Math.sin(rx);
    const ny = py * c - pz * s;
    const nz = py * s + pz * c;
    py = ny;
    pz = nz;
  }
  if (ry) {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const nx = px * c + pz * s;
    const nz = -px * s + pz * c;
    px = nx;
    pz = nz;
  }
  if (rz) {
    const c = Math.cos(rz);
    const s = Math.sin(rz);
    const nx = px * c - py * s;
    const ny = px * s + py * c;
    px = nx;
    py = ny;
  }
  return [px, py, pz];
}

export function mergeGeometryParts(parts) {
  let vertexCount = 0;
  let indexCount = 0;
  for (const part of parts) {
    const geometry = part.geometry;
    vertexCount += geometry.getAttribute("position").count;
    indexCount += geometry.getIndex() ? geometry.getIndex().array.length : geometry.getAttribute("position").count;
  }
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = new Uint32Array(indexCount);
  let vertexBase = 0;
  let indexBase = 0;
  for (const part of parts) {
    const geometry = part.geometry;
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    const uv = geometry.getAttribute("uv");
    const index = geometry.getIndex();
    const rect = part.uvRect ?? ATLAS_HULL_UV;
    const sx = part.sx ?? 1;
    const sy = part.sy ?? 1;
    const sz = part.sz ?? 1;
    const rx = part.rx ?? 0;
    const ry = part.ry ?? 0;
    const rz = part.rz ?? 0;
    for (let i = 0; i < position.count; i += 1) {
      const source = i * 3;
      const rotated = rotatePoint(
        position.array[source] * sx,
        position.array[source + 1] * sy,
        position.array[source + 2] * sz,
        rx,
        ry,
        rz,
      );
      const target = (vertexBase + i) * 3;
      positions[target] = rotated[0] + (part.x ?? 0);
      positions[target + 1] = rotated[1] + (part.y ?? 0);
      positions[target + 2] = rotated[2] + (part.z ?? 0);
      const rotatedNormal = rotatePoint(
        normal?.array[source] ?? 0,
        normal?.array[source + 1] ?? 1,
        normal?.array[source + 2] ?? 0,
        rx,
        ry,
        rz,
      );
      const length = Math.hypot(rotatedNormal[0], rotatedNormal[1], rotatedNormal[2]) || 1;
      normals[target] = rotatedNormal[0] / length;
      normals[target + 1] = rotatedNormal[1] / length;
      normals[target + 2] = rotatedNormal[2] / length;
      const uvSource = i * 2;
      const u = uv?.array[uvSource] ?? 0;
      const v = uv?.array[uvSource + 1] ?? 0;
      const uvTarget = (vertexBase + i) * 2;
      uvs[uvTarget] = rect[0] + u * (rect[2] - rect[0]);
      uvs[uvTarget + 1] = rect[1] + v * (rect[3] - rect[1]);
    }
    if (index) {
      for (let i = 0; i < index.array.length; i += 1) indices[indexBase + i] = index.array[i] + vertexBase;
      indexBase += index.array.length;
    } else {
      for (let i = 0; i < position.count; i += 1) indices[indexBase + i] = i + vertexBase;
      indexBase += position.count;
    }
    vertexBase += position.count;
  }
  const merged = new BufferGeometry();
  merged.setAttribute("position", new BufferAttribute(positions, 3));
  merged.setAttribute("normal", new BufferAttribute(normals, 3));
  merged.setAttribute("uv", new BufferAttribute(uvs, 2));
  merged.setIndex(new BufferAttribute(indices, 1));
  return merged;
}

export function boxPart(width, height, depth, transform = {}) {
  return { geometry: uv2BoxGeometry(width, height, depth), ...transform };
}

export function cappedCylinderGeometry(radiusTop, radiusBottom, height, segments = 8) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const half = height / 2;
  for (const [row, radius, y] of [[0, radiusTop, half], [1, radiusBottom, -half]]) {
    for (let i = 0; i <= segments; i += 1) {
      const u = i / segments;
      const angle = u * Math.PI * 2;
      const x = Math.sin(angle) * radius;
      const z = Math.cos(angle) * radius;
      positions.push(x, y, z);
      normals.push(Math.sin(angle), 0, Math.cos(angle));
      uvs.push(u, row);
    }
  }
  const stride = segments + 1;
  for (let i = 0; i < segments; i += 1) {
    const a = i;
    const b = i + 1;
    const c = i + stride;
    const d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  const topCenter = positions.length / 3;
  positions.push(0, half, 0);
  normals.push(0, 1, 0);
  uvs.push(0.5, 0.5);
  const bottomCenter = positions.length / 3;
  positions.push(0, -half, 0);
  normals.push(0, -1, 0);
  uvs.push(0.5, 0.5);
  for (let i = 0; i < segments; i += 1) {
    indices.push(topCenter, i, i + 1);
    indices.push(bottomCenter, stride + i + 1, stride + i);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(new BufferAttribute(new Uint32Array(indices), 1));
  return geometry;
}

function ringIndexed(vertices, indices) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices.positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(vertices.normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(vertices.uvs), 2));
  geometry.setIndex(new BufferAttribute(new Uint32Array(indices), 1));
  return geometry;
}

function addBand(vertices, indices, segments, from, to) {
  const base = vertices.positions.length / 3;
  for (const edge of [from, to]) {
    for (let i = 0; i <= segments; i += 1) {
      const angle = (i / segments) * Math.PI * 2;
      const x = Math.sin(angle);
      const z = Math.cos(angle);
      vertices.positions.push(x * edge.radius, edge.y, z * edge.radius);
      vertices.normals.push(x * edge.normal[0], edge.normal[1], z * edge.normal[0]);
      vertices.uvs.push(i / segments, edge.v);
    }
  }
  const stride = segments + 1;
  for (let i = 0; i < segments; i += 1) {
    const a = base + i;
    const b = a + 1;
    const c = a + stride;
    const d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
}

export function annulusGeometry(outer, inner, segments = 16) {
  const vertices = { positions: [], normals: [], uvs: [] };
  const indices = [];
  addBand(vertices, indices, segments,
    { radius: inner, y: 0, normal: [0, 1], v: 0 },
    { radius: outer, y: 0, normal: [0, 1], v: 1 });
  return ringIndexed(vertices, indices);
}

export function tubeGeometry(outer, inner, height, segments = 16) {
  const vertices = { positions: [], normals: [], uvs: [] };
  const indices = [];
  const half = height / 2;
  addBand(vertices, indices, segments,
    { radius: outer, y: half, normal: [1, 0], v: 0 },
    { radius: outer, y: -half, normal: [1, 0], v: 1 });
  addBand(vertices, indices, segments,
    { radius: inner, y: -half, normal: [-1, 0], v: 1 },
    { radius: inner, y: half, normal: [-1, 0], v: 0 });
  addBand(vertices, indices, segments,
    { radius: inner, y: half, normal: [0, 1], v: 0 },
    { radius: outer, y: half, normal: [0, 1], v: 1 });
  return ringIndexed(vertices, indices);
}
