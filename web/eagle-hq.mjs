import { BufferAttribute, BufferGeometry, CanvasTexture, Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { flatCardGeometry, uv2BoxGeometry, uv2CylinderGeometry } from "./fx-cards.mjs";
import { SCENERY, colorValue } from "./stage-plan.mjs";

export const EAGLE_HQ = Object.freeze({
  gold: 0xf3c34b,
  goldEmissive: 0x815512,
  red: 0xe2361f,
  ward: 0x6cf0c8,
  wardEmissive: 0x28c795,
  chargeWindow: 1.0,
  breakDuration: 0.6,
  threatRadius: 9,
  maxGates: 7,
  monumentMeshes: 4,
  gateMeshes: 2,
});

export const EAGLE_HQ_STATES = Object.freeze(["intact", "threatened", "destroyed"]);

const WHITE = Object.freeze({ r: 1, g: 1, b: 1 });
const BLACK = Object.freeze({ r: 0, g: 0, b: 0 });

function clamp01(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(1, number));
}

function mixRgb(color, target, amount) {
  return {
    r: color.r + (target.r - color.r) * amount,
    g: color.g + (target.g - color.g) * amount,
    b: color.b + (target.b - color.b) * amount,
  };
}

export function spawnCharge(wave, window = EAGLE_HQ.chargeWindow) {
  if (!wave) return 0;
  if (!(wave.remaining > 0)) return 0;
  if (!(wave.active < wave.maxActive)) return 0;
  const timer = Number(wave.timer);
  if (!Number.isFinite(timer) || timer <= 0) return 0;
  const span = Number(window);
  if (!Number.isFinite(span) || span <= 0 || timer >= span) return 0;
  return clamp01((span - timer) / span);
}

export function threatLevel(enemies, eagle, radius = EAGLE_HQ.threatRadius) {
  if (!Array.isArray(enemies) || !eagle) return 0;
  const reach = Number(radius);
  if (!Number.isFinite(reach) || reach <= 0) return 0;
  let closest = Infinity;
  for (const enemy of enemies) {
    if (!enemy || enemy.alive === false) continue;
    const dx = Number(enemy.x) - eagle.x;
    const dz = Number(enemy.y) - eagle.z;
    if (!Number.isFinite(dx) || !Number.isFinite(dz)) continue;
    closest = Math.min(closest, Math.hypot(dx, dz));
  }
  if (!Number.isFinite(closest) || closest >= reach) return 0;
  return clamp01(1 - closest / reach);
}

export function wardPulse(time) {
  const wave = 0.5 + 0.5 * Math.sin(Number(time) * 1.5);
  return {
    opacity: 0.22 + 0.08 * wave,
    emissiveIntensity: 0.5 + 0.35 * wave,
    scale: 1,
  };
}

export function wardBreak(age, duration = EAGLE_HQ.breakDuration) {
  const span = Number(duration) > 0 ? Number(duration) : EAGLE_HQ.breakDuration;
  const progress = clamp01(Number(age) / span);
  return {
    active: progress < 1,
    opacity: Math.max(0, 0.78 * (1 - progress)),
    emissiveIntensity: 0.4 + 3.8 * (1 - progress),
    scale: 1 + 0.22 * progress,
  };
}

const textures = new Map();
const geometries = new Map();

function canvasTexture(name, width, height, draw) {
  if (textures.has(name)) return textures.get(name);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"), width, height);
  const texture = new CanvasTexture(canvas);
  textures.set(name, texture);
  return texture;
}

function warningTexture() {
  return canvasTexture("eaglehq:warning", 128, 128, (g, width, height) => {
    g.fillStyle = "#241d1a";
    g.fillRect(0, 0, width, height);
    g.strokeStyle = "#f2b134";
    g.lineWidth = 16;
    for (let offset = -height; offset < width + height; offset += 42) {
      g.beginPath();
      g.moveTo(offset, height);
      g.lineTo(offset + height, 0);
      g.stroke();
    }
    g.strokeStyle = "rgba(0,0,0,0.55)";
    g.lineWidth = 10;
    g.strokeRect(5, 5, width - 10, height - 10);
  });
}

function hexTexture() {
  return canvasTexture("eaglehq:hex", 256, 128, (g, width, height) => {
    const radius = 14;
    const stepX = radius * 1.5;
    const stepY = radius * Math.sqrt(3);
    g.strokeStyle = "rgba(255,255,255,0.95)";
    g.lineWidth = 3;
    for (let row = -1; row < height / stepY + 1; row += 1) {
      for (let column = -1; column < width / stepX + 1; column += 1) {
        const cx = column * stepX;
        const cy = row * stepY + (column % 2 === 0 ? 0 : stepY / 2);
        g.beginPath();
        for (let corner = 0; corner < 6; corner += 1) {
          const angle = (Math.PI / 3) * corner + Math.PI / 6;
          const x = cx + Math.cos(angle) * radius;
          const y = cy + Math.sin(angle) * radius;
          if (corner === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.closePath();
        g.stroke();
      }
    }
  });
}

function chevronTexture() {
  return canvasTexture("eaglehq:chevron", 256, 256, (g, width, height) => {
    g.lineCap = "butt";
    g.lineJoin = "miter";
    for (let band = 0; band < 2; band += 1) {
      const inset = 16 + band * 46;
      const apex = height - 42 - band * 54;
      g.strokeStyle = "rgba(74,44,4,0.9)";
      g.lineWidth = 40;
      g.beginPath();
      g.moveTo(inset, 30);
      g.lineTo(width / 2, apex);
      g.lineTo(width - inset, 30);
      g.stroke();
      g.strokeStyle = band === 0 ? "rgba(255,206,74,1)" : "rgba(255,238,176,0.95)";
      g.lineWidth = 28;
      g.beginPath();
      g.moveTo(inset, 30);
      g.lineTo(width / 2, apex);
      g.lineTo(width - inset, 30);
      g.stroke();
    }
  });
}

function cachedGeometry(name, create) {
  if (!geometries.has(name)) geometries.set(name, create());
  return geometries.get(name);
}

function scaleNormal(nx, ny, nz, sx, sy, sz) {
  const x = nx / sx;
  const y = ny / sy;
  const z = nz / sz;
  const length = Math.hypot(x, y, z) || 1;
  return { x: x / length, y: y / length, z: z / length };
}

function mergeParts(parts) {
  let vertexCount = 0;
  let indexCount = 0;
  for (const part of parts) {
    vertexCount += part.geometry.getAttribute("position").array.length / 3;
    indexCount += part.geometry.getIndex().array.length;
  }
  if (vertexCount > 65535) throw new Error(`eagle-hq geometry exceeds 16 bit indices: ${vertexCount}`);
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const uv2s = new Float32Array(vertexCount * 2);
  const indices = new Uint16Array(indexCount);
  let vertexBase = 0;
  let indexBase = 0;
  for (const part of parts) {
    const source = part.geometry;
    const position = source.getAttribute("position").array;
    const normal = source.getAttribute("normal").array;
    const uv = source.getAttribute("uv").array;
    const index = source.getIndex().array;
    const sx = part.sx ?? 1;
    const sy = part.sy ?? 1;
    const sz = part.sz ?? 1;
    const tx = part.x ?? 0;
    const ty = part.y ?? 0;
    const tz = part.z ?? 0;
    for (let vertex = 0; vertex < position.length / 3; vertex += 1) {
      const source3 = vertex * 3;
      const target3 = (vertexBase + vertex) * 3;
      positions[target3] = position[source3] * sx + tx;
      positions[target3 + 1] = position[source3 + 1] * sy + ty;
      positions[target3 + 2] = position[source3 + 2] * sz + tz;
      const scaled = scaleNormal(normal[source3], normal[source3 + 1], normal[source3 + 2], sx, sy, sz);
      normals[target3] = scaled.x;
      normals[target3 + 1] = scaled.y;
      normals[target3 + 2] = scaled.z;
      const source2 = vertex * 2;
      const target2 = (vertexBase + vertex) * 2;
      uvs[target2] = uv[source2];
      uvs[target2 + 1] = uv[source2 + 1];
    }
    for (let at = 0; at < index.length; at += 1) {
      indices[indexBase + at] = index[at] + vertexBase;
    }
    vertexBase += position.length / 3;
    indexBase += index.length;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setAttribute("uv2", new BufferAttribute(uv2s, 2));
  geometry.setIndex(new BufferAttribute(indices, 1));
  return geometry;
}

function trianglePoints(length, breadth, direction) {
  const halfLength = length / 2;
  const halfBreadth = breadth / 2;
  if (direction === "+z") {
    return [[-halfBreadth, -halfLength], [halfBreadth, -halfLength], [0, halfLength]];
  }
  if (direction === "-z") {
    return [[halfBreadth, halfLength], [-halfBreadth, halfLength], [0, -halfLength]];
  }
  if (direction === "+x") {
    return [[-halfLength, halfBreadth], [-halfLength, -halfBreadth], [halfLength, 0]];
  }
  return [[halfLength, -halfBreadth], [halfLength, halfBreadth], [-halfLength, 0]];
}

function prismGeometry(length, breadth, height, direction) {
  const key = `eaglehq:prism:${length}:${breadth}:${height}:${direction}`;
  return cachedGeometry(key, () => {
    const points = trianglePoints(length, breadth, direction);
    const halfHeight = height / 2;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    const center = {
      x: (points[0][0] + points[1][0] + points[2][0]) / 3,
      y: 0,
      z: (points[0][1] + points[1][1] + points[2][1]) / 3,
    };
    const extent = Math.max(length, breadth, 0.001);
    const pushTriangle = (a, b, c) => {
      const ab = { x: b[0] - a[0], y: b[1] - a[1], z: b[2] - a[2] };
      const ac = { x: c[0] - a[0], y: c[1] - a[1], z: c[2] - a[2] };
      let normal = {
        x: ab.y * ac.z - ab.z * ac.y,
        y: ab.z * ac.x - ab.x * ac.z,
        z: ab.x * ac.y - ab.y * ac.x,
      };
      const lengthOfNormal = Math.hypot(normal.x, normal.y, normal.z);
      if (lengthOfNormal === 0) return;
      normal = { x: normal.x / lengthOfNormal, y: normal.y / lengthOfNormal, z: normal.z / lengthOfNormal };
      const face = {
        x: (a[0] + b[0] + c[0]) / 3,
        y: (a[1] + b[1] + c[1]) / 3,
        z: (a[2] + b[2] + c[2]) / 3,
      };
      const outward = normal.x * (face.x - center.x) + normal.y * (face.y - center.y) + normal.z * (face.z - center.z);
      if (outward < 0) {
        const swap = b;
        b = c;
        c = swap;
        normal = { x: -normal.x, y: -normal.y, z: -normal.z };
      }
      const base = positions.length / 3;
      for (const point of [a, b, c]) {
        positions.push(point[0], point[1], point[2]);
        normals.push(normal.x, normal.y, normal.z);
        uvs.push(0.5 + point[0] / (2 * extent), 0.5 + point[2] / (2 * extent));
      }
      indices.push(base, base + 1, base + 2);
    };
    const top = points.map(([x, z]) => [x, halfHeight, z]);
    const bottom = points.map(([x, z]) => [x, -halfHeight, z]);
    pushTriangle(top[0], top[1], top[2]);
    pushTriangle(bottom[0], bottom[1], bottom[2]);
    for (let edge = 0; edge < 3; edge += 1) {
      const next = (edge + 1) % 3;
      const quad = [bottom[edge], bottom[next], top[next], top[edge]];
      pushTriangle(quad[0], quad[1], quad[2]);
      pushTriangle(quad[0], quad[2], quad[3]);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setAttribute("uv2", new BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
    geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
    return geometry;
  });
}

function domeGeometry(radius, widthSegments = 28, heightSegments = 9) {
  const key = `eaglehq:dome:${radius}:${widthSegments}:${heightSegments}`;
  return cachedGeometry(key, () => {
    const strides = widthSegments + 1;
    const rows = heightSegments + 1;
    const positions = new Float32Array(strides * rows * 3);
    const normals = new Float32Array(strides * rows * 3);
    const uvs = new Float32Array(strides * rows * 2);
    let vertex = 0;
    for (let row = 0; row < rows; row += 1) {
      const v = row / heightSegments;
      const theta = v * (Math.PI / 2);
      const sinTheta = Math.sin(theta);
      const cosTheta = Math.cos(theta);
      for (let column = 0; column < strides; column += 1) {
        const u = column / widthSegments;
        const phi = u * Math.PI * 2;
        const nx = -Math.cos(phi) * sinTheta;
        const ny = cosTheta;
        const nz = Math.sin(phi) * sinTheta;
        const offset = vertex * 3;
        positions[offset] = nx * radius;
        positions[offset + 1] = ny * radius;
        positions[offset + 2] = nz * radius;
        normals[offset] = nx;
        normals[offset + 1] = ny;
        normals[offset + 2] = nz;
        uvs[vertex * 2] = u;
        uvs[vertex * 2 + 1] = 1 - v;
        vertex += 1;
      }
    }
    const indexList = [];
    for (let row = 0; row < heightSegments; row += 1) {
      for (let column = 0; column < widthSegments; column += 1) {
        const a = row * strides + column + 1;
        const b = row * strides + column;
        const c = (row + 1) * strides + column;
        const d = (row + 1) * strides + column + 1;
        if (row !== 0) indexList.push(a, b, d);
        indexList.push(b, c, d);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new BufferAttribute(normals, 3));
    geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
    geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(strides * rows * 2), 2));
    geometry.setIndex(new BufferAttribute(new Uint16Array(indexList), 1));
    return geometry;
  });
}

function boxPart(width, height, depth, x, y, z) {
  return { geometry: uv2BoxGeometry(1, 1, 1), x, y, z, sx: width, sy: height, sz: depth };
}

function plinthParts() {
  const base = 1.9;
  return [
    boxPart(base, 0.75, base, 0, 0.375, 0),
    boxPart(base * 0.82, 0.5, base * 0.82, 0, 1, 0),
    boxPart(base * 0.63, 0.45, base * 0.63, 0, 1.475, 0),
  ];
}

function trimParts() {
  const width = 1.26;
  return [
    boxPart(width, 0.14, 0.07, 0, 1.62, 0.6),
    boxPart(width, 0.14, 0.07, 0, 1.62, -0.6),
    boxPart(0.07, 0.14, width, 0.6, 1.62, 0),
    boxPart(0.07, 0.14, width, -0.6, 1.62, 0),
    boxPart(0.11, 0.3, 0.11, 0.6, 1.55, 0.6),
    boxPart(0.11, 0.3, 0.11, -0.6, 1.55, 0.6),
    boxPart(0.11, 0.3, 0.11, 0.6, 1.55, -0.6),
    boxPart(0.11, 0.3, 0.11, -0.6, 1.55, -0.6),
  ];
}

function eagleParts() {
  const base = 1.7;
  const parts = [
    boxPart(0.34, 0.3, 0.78, 0, base + 0.18, 0),
    boxPart(0.4, 0.34, 0.34, 0, base + 0.32, 0.14),
    boxPart(0.2, 0.2, 0.2, 0, base + 0.5, 0.44),
    { geometry: prismGeometry(0.2, 0.13, 0.13, "+z"), x: 0, y: base + 0.5, z: 0.56 },
    boxPart(0.42, 0.1, 0.42, 0.32, base + 0.28, 0),
    boxPart(0.42, 0.1, 0.42, -0.32, base + 0.28, 0),
    boxPart(0.34, 0.09, 0.34, 0.62, base + 0.23, -0.04),
    boxPart(0.34, 0.09, 0.34, -0.62, base + 0.23, -0.04),
    { geometry: prismGeometry(0.32, 0.3, 0.08, "+x"), x: 0.85, y: base + 0.19, z: -0.08 },
    { geometry: prismGeometry(0.32, 0.3, 0.08, "-x"), x: -0.85, y: base + 0.19, z: -0.08 },
    { geometry: prismGeometry(0.42, 0.16, 0.07, "-z"), x: 0, y: base + 0.05, z: -0.52 },
    { geometry: prismGeometry(0.36, 0.14, 0.07, "-z"), x: 0.17, y: base + 0.06, z: -0.48 },
    { geometry: prismGeometry(0.36, 0.14, 0.07, "-z"), x: -0.17, y: base + 0.06, z: -0.48 },
    boxPart(0.09, 0.22, 0.09, 0.12, base + 0.02, 0.24),
    boxPart(0.09, 0.22, 0.09, -0.12, base + 0.02, 0.24),
  ];
  return parts;
}

function flagParts() {
  return [
    { geometry: uv2CylinderGeometry(0.035, 0.035, 1.2, 8), x: 0, y: 0.6, z: 0 },
    boxPart(0.58, 0.3, 0.04, 0.32, 1.02, 0),
    { geometry: prismGeometry(0.16, 0.3, 0.04, "+x"), x: 0.69, y: 1.02, z: 0 },
    boxPart(0.06, 0.06, 0.06, 0, 1.21, 0),
  ];
}

function rubbleParts() {
  return [
    boxPart(0.9, 0.34, 0.8, -0.32, 0.17, 0.2),
    boxPart(0.7, 0.26, 0.62, 0.42, 0.13, -0.28),
    boxPart(0.5, 0.42, 0.46, 0.16, 0.21, 0.48),
    boxPart(0.42, 0.22, 0.4, -0.55, 0.11, -0.5),
    boxPart(0.34, 0.5, 0.34, 0.55, 0.25, 0.42),
    boxPart(0.6, 0.18, 0.3, -0.05, 0.09, -0.62),
    boxPart(0.24, 0.24, 0.24, 0.05, 0.12, 0.72),
  ];
}

function brokenEagleParts() {
  const parts = [
    boxPart(0.62, 0.12, 0.4, -0.42, 0.62, 0.12),
    boxPart(0.34, 0.3, 0.62, 0.28, 0.55, -0.05),
    boxPart(0.2, 0.18, 0.2, 0.02, 0.48, 0.35),
    { geometry: prismGeometry(0.2, 0.13, 0.13, "+z"), x: 0.02, y: 0.48, z: 0.5 },
    boxPart(0.16, 0.42, 0.3, 0.5, 0.72, 0.3),
    { geometry: prismGeometry(0.3, 0.16, 0.07, "-z"), x: -0.1, y: 0.32, z: 0.5 },
    boxPart(0.05, 0.05, 0.9, 0.48, 0.28, -0.3),
  ];
  return parts;
}

function gateArchParts() {
  return [
    boxPart(0.32, 2.55, 0.4, 1.0, 1.275, 0),
    boxPart(0.32, 2.55, 0.4, -1.0, 1.275, 0),
    boxPart(2.32, 0.4, 0.46, 0, 2.75, 0),
    boxPart(0.5, 0.2, 0.56, 1.0, 0.1, 0),
    boxPart(0.5, 0.2, 0.56, -1.0, 0.1, 0),
    boxPart(0.2, 0.26, 0.2, 0.86, 3.08, 0),
    boxPart(0.2, 0.26, 0.2, -0.86, 3.08, 0),
    boxPart(0.3, 0.3, 0.3, 0, 3.05, 0),
  ];
}

function gateBarParts() {
  return [boxPart(1.55, 0.16, 0.12, 0.775, 0, 0)];
}

function buildParts(parts) {
  return mergeParts(parts);
}

const MESH_NAMES = Object.freeze({
  plinth: "eaglehq:plinth",
  trim: "eaglehq:trim",
  eagle: "eaglehq:eagle",
  flag: "eaglehq:flag",
  dome: "eaglehq:dome",
  pad: "eaglehq:pad",
  rubble: "eaglehq:rubble",
  broken: "eaglehq:broken",
});

function makeMesh(name, geometry, material, shadows) {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = Boolean(shadows.castShadow);
  mesh.receiveShadow = Boolean(shadows.receiveShadow);
  return mesh;
}

export function createEagleHq(scene) {
  if (!scene) throw new Error("createEagleHq needs a scene");
  const groundTop = SCENERY.ground.y + SCENERY.ground.thickness / 2;
  const plinthMaterial = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.05 });
  const trimMaterial = new MeshStandardMaterial({
    color: EAGLE_HQ.gold,
    emissive: EAGLE_HQ.goldEmissive,
    emissiveIntensity: 1.6,
    metalness: 0.45,
    roughness: 0.3,
  });
  const eagleMaterial = new MeshStandardMaterial({
    color: EAGLE_HQ.gold,
    emissive: EAGLE_HQ.goldEmissive,
    emissiveIntensity: 1.9,
    metalness: 0.35,
    roughness: 0.32,
  });
  const flagMaterial = new MeshStandardMaterial({
    color: EAGLE_HQ.gold,
    emissive: EAGLE_HQ.goldEmissive,
    emissiveIntensity: 1.8,
    metalness: 0.35,
    roughness: 0.36,
  });
  const domeMaterial = new MeshStandardMaterial({
    color: EAGLE_HQ.ward,
    emissive: EAGLE_HQ.wardEmissive,
    emissiveIntensity: 0.6,
    map: hexTexture(),
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    metalness: 0.1,
    roughness: 0.4,
  });
  const gateMaterial = new MeshStandardMaterial({
    color: 0xffffff,
    map: warningTexture(),
    emissive: 0x2a0c05,
    emissiveIntensity: 0.35,
    metalness: 0.2,
    roughness: 0.65,
  });
  const barMaterial = new MeshStandardMaterial({
    color: 0xff6a2f,
    emissive: 0xff4a12,
    emissiveIntensity: 0.4,
    transparent: true,
    opacity: 0.55,
    metalness: 0.15,
    roughness: 0.35,
  });
  const padMaterial = new MeshStandardMaterial({
    color: 0xffffff,
    map: chevronTexture(),
    emissive: EAGLE_HQ.gold,
    emissiveIntensity: 1.9,
    transparent: true,
    opacity: 0.96,
    metalness: 0.45,
    roughness: 0.38,
  });
  const plinth = makeMesh(MESH_NAMES.plinth, buildParts(plinthParts()), plinthMaterial, { castShadow: true, receiveShadow: true });
  const trim = makeMesh(MESH_NAMES.trim, buildParts(trimParts()), trimMaterial, { castShadow: true, receiveShadow: true });
  const eagle = makeMesh(MESH_NAMES.eagle, buildParts(eagleParts()), eagleMaterial, { castShadow: true, receiveShadow: true });
  const flag = makeMesh(MESH_NAMES.flag, buildParts(flagParts()), flagMaterial, { castShadow: true, receiveShadow: true });
  const pad = makeMesh(MESH_NAMES.pad, flatCardGeometry(1.62, 1.24), padMaterial, { castShadow: false, receiveShadow: false });
  const archGeometry = buildParts(gateArchParts());
  const barGeometry = buildParts(gateBarParts());
  const standingMeshes = [plinth, trim, eagle, flag];
  for (const mesh of [...standingMeshes, pad]) {
    mesh.visible = false;
    scene.add(mesh);
  }

  let dome = null;
  let rubble = null;
  let broken = null;
  let state = "intact";
  let level = 0;
  let time = 0;
  let locked = false;
  let wardShown = false;
  let breakAge = -1;
  let stage = null;
  let eaglePos = null;
  let padSpawn = null;
  let charge = 0;
  let alertLeft = 0;
  let heldGate = null;
  let gates = [];

  function setVisible(mesh, visible) {
    if (mesh.visible === visible) return false;
    mesh.visible = visible;
    return true;
  }

  function hideOptional() {
    let changed = false;
    for (const mesh of [dome, rubble, broken]) {
      if (mesh && setVisible(mesh, false)) changed = true;
    }
    return changed;
  }

  function ensureDome() {
    if (!eaglePos) return null;
    if (!dome) {
      dome = makeMesh(MESH_NAMES.dome, domeGeometry(3), domeMaterial, { castShadow: false, receiveShadow: false });
      dome.position.set(eaglePos.x, groundTop, eaglePos.z);
      scene.add(dome);
    }
    return dome;
  }

  function ensureRuins() {
    if (!eaglePos) return;
    if (!rubble) {
      rubble = makeMesh(MESH_NAMES.rubble, buildParts(rubbleParts()), plinthMaterial, { castShadow: true, receiveShadow: true });
      rubble.position.set(eaglePos.x, groundTop, eaglePos.z);
      scene.add(rubble);
    }
    if (!broken) {
      broken = makeMesh(MESH_NAMES.broken, buildParts(brokenEagleParts()), eagleMaterial, { castShadow: true, receiveShadow: true });
      broken.position.set(eaglePos.x, groundTop, eaglePos.z);
      scene.add(broken);
    }
  }

  function removeGates() {
    for (const gate of gates) {
      scene.remove(gate.arch);
      scene.remove(gate.bar);
    }
    gates = [];
  }

  function addGates(spawns) {
    removeGates();
    for (const spawn of spawns.slice(0, EAGLE_HQ.maxGates)) {
      const north = spawn.row <= 6;
      const z = spawn.z + (north ? -0.85 : 0.85);
      const arch = makeMesh(`eaglehq:gate:${gates.length}:arch`, archGeometry, gateMaterial, { castShadow: true, receiveShadow: true });
      const bar = makeMesh(`eaglehq:gate:${gates.length}:bar`, barGeometry, barMaterial, { castShadow: false, receiveShadow: false });
      arch.position.set(spawn.x, groundTop, z);
      bar.position.set(spawn.x - 0.775, groundTop + 2.35, z + 0.26);
      bar.scale.set(0.001, 1, 1);
      if (!north) {
        arch.rotation.y = Math.PI;
        bar.rotation.y = Math.PI;
      }
      scene.add(arch);
      scene.add(bar);
      gates.push({ arch, bar, x: spawn.x, z, north });
    }
    return gates.length;
  }

  function applyState(next, nextLevel) {
    if (!EAGLE_HQ_STATES.includes(next)) throw new Error(`unknown eagle headquarters state: ${next}`);
    let changed = false;
    if (next !== state) {
      state = next;
      changed = true;
      const destroyed = state === "destroyed";
      if (destroyed) ensureRuins();
      for (const mesh of standingMeshes) {
        if (setVisible(mesh, !destroyed)) changed = true;
      }
      for (const mesh of [rubble, broken]) {
        if (mesh && setVisible(mesh, destroyed)) changed = true;
      }
    }
    const clamped = clamp01(nextLevel);
    if (clamped !== level) {
      level = clamped;
      changed = true;
    }
    return changed;
  }

  function bind(options = {}) {
    const plan = options.plan ?? null;
    const theme = options.theme ?? null;
    stage = plan && theme ? { plan, theme } : null;
    removeGates();
    padSpawn = null;
    eaglePos = null;
    wardShown = false;
    breakAge = -1;
    charge = 0;
    alertLeft = 0;
    heldGate = null;
    locked = false;
    time = 0;
    for (const mesh of [...standingMeshes, pad]) setVisible(mesh, false);
    hideOptional();
    if (!stage) {
      applyState("intact", 0);
      return snapshot();
    }
    const eagleTile = plan.tiles.find((tile) => tile.kind === "eagle") ?? null;
    const playerSpawn = plan.spawns.find((spawn) => spawn.kind === "player_spawn") ?? null;
    const enemySpawns = plan.spawns.filter((spawn) => spawn.kind === "enemy_spawn");
    const base = mixRgb(theme.palette?.perimeter ?? { r: 0.48, g: 0.47, b: 0.52 }, theme.palette?.groundAccent ?? { r: 0.48, g: 0.42, b: 0.33 }, 0.35);
    const stone = mixRgb(base, WHITE, 0.55);
    plinthMaterial.color = colorValue(stone);
    plinthMaterial.emissive = colorValue(mixRgb(stone, WHITE, 0.25));
    plinthMaterial.emissiveIntensity = 0.42;
    if (eagleTile) {
      eaglePos = { x: eagleTile.x, z: eagleTile.z };
      plinth.position.set(eaglePos.x, groundTop, eaglePos.z);
      trim.position.set(eaglePos.x, groundTop, eaglePos.z);
      eagle.position.set(eaglePos.x, groundTop, eaglePos.z);
      flag.position.set(eaglePos.x - 0.45, groundTop + 1.7, eaglePos.z - 0.5);
      for (const mesh of [dome, rubble, broken]) {
        if (mesh) mesh.position.set(eaglePos.x, groundTop, eaglePos.z);
      }
      for (const mesh of standingMeshes) setVisible(mesh, true);
    }
    if (playerSpawn) {
      padSpawn = { x: playerSpawn.x, column: playerSpawn.column, row: playerSpawn.row };
      pad.position.set(playerSpawn.x, groundTop + 0.03, playerSpawn.z);
      setVisible(pad, true);
    }
    addGates(enemySpawns);
    applyState("intact", 0);
    syncBars();
    return snapshot();
  }

  function syncBars() {
    const pulse = alertLeft > 0 ? 0.6 + 0.4 * Math.sin(time * 9) : 0;
    let brightest = charge;
    for (const gate of gates) {
      const side = gate.north ? 1 : -1;
      const glow = Math.max(charge, pulse, gate === heldGate ? 1 : 0);
      brightest = Math.max(brightest, glow);
      gate.bar.scale.set(Math.max(glow, 0.001), 1, 1);
      gate.bar.position.set(gate.x - 0.775 * side, groundTop + 2.35, gate.z + 0.26 * side);
    }
    barMaterial.emissiveIntensity = 0.3 + brightest * 3.4;
    barMaterial.opacity = 0.35 + brightest * 0.65;
  }

  function duelAlert(seconds) {
    const span = Number(seconds);
    if (!Number.isFinite(span) || span <= 0 || gates.length === 0) return false;
    alertLeft = Math.max(alertLeft, span);
    syncBars();
    return true;
  }

  function duelGateHold(x) {
    let best = null;
    for (const gate of gates) {
      const distance = Math.abs(gate.x - x);
      if (distance < 1.5 && (best === null || distance < best.distance)) best = { gate, distance };
    }
    heldGate = best?.gate ?? null;
    syncBars();
    return heldGate !== null;
  }

  function duelGateRelease() {
    if (heldGate === null) return false;
    heldGate = null;
    syncBars();
    return true;
  }

  function findEagleWall(slice) {
    if (!slice?.stage?.walls) return null;
    for (const wall of slice.stage.walls.values()) {
      if (wall.element === "eagle") return wall;
    }
    return null;
  }

  function update(slice, dt = 0) {
    let changed = false;
    if (dt > 0) time += dt;
    if (!stage || !eaglePos || !slice) {
      for (const mesh of [...standingMeshes, pad]) {
        if (setVisible(mesh, false)) changed = true;
      }
      if (hideOptional()) changed = true;
      for (const gate of gates) {
        if (setVisible(gate.arch, false)) changed = true;
        if (setVisible(gate.bar, false)) changed = true;
      }
      return changed;
    }
    const eagleWall = findEagleWall(slice);
    const destroyed = eagleWall !== null && eagleWall.alive === false;
    if (!locked) {
      const threat = destroyed ? 0 : threatLevel(slice?.enemies ?? [], { x: eaglePos.x, z: eaglePos.z });
      const next = destroyed ? "destroyed" : threat > 0 ? "threatened" : "intact";
      if (applyState(next, threat)) changed = true;
    }
    const warded = !destroyed && slice?.eagleWard === true;
    if (wardShown && !warded && !destroyed) breakAge = 0;
    if (warded) breakAge = -1;
    let domeVisible = false;
    if (warded) {
      if (!dome) {
        ensureDome();
        changed = true;
      }
      const pulse = wardPulse(time);
      domeMaterial.opacity = pulse.opacity;
      domeMaterial.emissiveIntensity = pulse.emissiveIntensity;
      dome.scale.set(pulse.scale, pulse.scale, pulse.scale);
      domeVisible = true;
    } else if (breakAge >= 0) {
      breakAge += dt;
      const brokenWard = wardBreak(breakAge);
      if (brokenWard.active) {
        domeMaterial.opacity = brokenWard.opacity;
        domeMaterial.emissiveIntensity = brokenWard.emissiveIntensity;
        dome.scale.set(brokenWard.scale, brokenWard.scale, brokenWard.scale);
        domeVisible = true;
      } else {
        breakAge = -1;
      }
    }
    wardShown = warded;
    if (dome && setVisible(dome, domeVisible)) changed = true;
    if (state === "threatened") {
      const pulse = 0.5 + 0.5 * Math.sin(time * 6.5);
      trimMaterial.emissive = EAGLE_HQ.red;
      trimMaterial.emissiveIntensity = 0.7 + 2.2 * pulse * level;
      flagMaterial.emissive = EAGLE_HQ.red;
      flagMaterial.emissiveIntensity = 0.6 + 1.8 * pulse * level;
    } else if (state === "intact") {
      trimMaterial.emissive = EAGLE_HQ.goldEmissive;
      trimMaterial.emissiveIntensity = 1.8;
      flagMaterial.emissive = EAGLE_HQ.goldEmissive;
      flagMaterial.emissiveIntensity = 1.8;
    }
    if (flag.visible && dt > 0) {
      flag.rotation.y = Math.sin(time * 2.2) * 0.14;
      changed = true;
    }
    const nextCharge = destroyed ? 0 : spawnCharge(slice?.wave);
    if (nextCharge !== charge) {
      charge = nextCharge;
      syncBars();
      changed = true;
    }
    if (dt > 0 && alertLeft > 0) {
      alertLeft = Math.max(0, alertLeft - dt);
      syncBars();
      changed = true;
    }
    return changed;
  }

  function setState(next, nextLevel = 0) {
    locked = true;
    return applyState(next, nextLevel);
  }

  function follow() {
    locked = false;
  }

  function snapshot() {
    const visibleMeshes = standingMeshes.filter((mesh) => mesh.visible);
    if (pad.visible) visibleMeshes.push(pad);
    for (const mesh of [dome, rubble, broken]) {
      if (mesh?.visible) visibleMeshes.push(mesh);
    }
    for (const gate of gates) {
      if (gate.arch.visible) visibleMeshes.push(gate.arch);
      if (gate.bar.visible) visibleMeshes.push(gate.bar);
    }
    return {
      state,
      level,
      locked,
      ward: wardShown,
      charge,
      breakAge,
      alert: alertLeft > 0,
      gateHeld: heldGate !== null,
      gates: gates.length,
      allocatedGates: EAGLE_HQ.maxGates,
      meshes: {
        visible: visibleMeshes.length,
        monument: standingMeshes.filter((mesh) => mesh.visible).length,
        ruins: [rubble, broken].filter((mesh) => mesh && mesh.visible).length,
        limit: EAGLE_HQ.monumentMeshes,
        dome: dome?.visible ? 1 : 0,
        pad: pad.visible ? 1 : 0,
        gateMeshes: gates.length * EAGLE_HQ.gateMeshes,
        sceneChildren: scene.children.length,
      },
      eagle: eaglePos ?? null,
      pad: padSpawn ?? null,
      gatePositions: gates.map((gate) => ({ x: gate.x, z: gate.z, north: gate.north })),
    };
  }

  function dispose() {
    removeGates();
    for (const mesh of [...standingMeshes, pad, dome, rubble, broken]) {
      if (mesh) scene.remove(mesh);
    }
    dome = null;
    rubble = null;
    broken = null;
    stage = null;
    eaglePos = null;
    padSpawn = null;
    alertLeft = 0;
    heldGate = null;
  }

  return { bind, update, setState, follow, duelAlert, duelGateHold, duelGateRelease, snapshot, dispose };
}
