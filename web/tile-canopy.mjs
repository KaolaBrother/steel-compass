import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
} from "@vrpai/sdk";
import { flatRingGeometry, uv2CylinderGeometry, uv2SphereGeometry } from "./fx-cards.mjs";
import { SCENERY, colorHex, colorValue } from "./stage-plan.mjs";

export const CANOPY_SKINS = Object.freeze(["broadleaf", "palm", "pine", "net"]);

const SKIN_BY_BIOME = Object.freeze({
  courtyard: "broadleaf",
  desert: "palm",
  river: "pine",
  citadel: "net",
  siege: "pine",
});

const SKIN_TINT = Object.freeze({
  broadleaf: Object.freeze({ target: Object.freeze({ r: 0.13, g: 0.4, b: 0.12 }), amount: 0.22 }),
  palm: Object.freeze({ target: Object.freeze({ r: 0.44, g: 0.5, b: 0.16 }), amount: 0.42 }),
  pine: Object.freeze({ target: Object.freeze({ r: 0.05, g: 0.28, b: 0.17 }), amount: 0.4 }),
  net: Object.freeze({ target: Object.freeze({ r: 0.34, g: 0.42, b: 0.28 }), amount: 0.55 }),
});

const GOLD = Object.freeze({ r: 1, g: 0.78, b: 0.18 });
const WHITE = Object.freeze({ r: 1, g: 1, b: 1 });
const BLACK = Object.freeze({ r: 0, g: 0, b: 0 });

export const CANOPY = Object.freeze({
  maxTriangles: 120,
  swayDegrees: 1.5,
  swayPeriodSeconds: 7.2,
  swayStepRadians: 0.0009,
  footprint: SCENERY.footprint,
  locator: Object.freeze({
    outerRadius: 0.72,
    innerRadius: 0.47,
    segments: 24,
    lift: 0.2,
    opacity: 0.92,
  }),
});

const textures = new Map();
const materials = new Map();
const canopyCache = new Map();
const stumpCache = new Map();
const ringGeometry = flatRingGeometry(CANOPY.locator.outerRadius, CANOPY.locator.innerRadius, CANOPY.locator.segments);
const ringMaterial = new MeshStandardMaterial({
  color: colorValue(GOLD),
  emissive: colorValue(GOLD),
  emissiveIntensity: 1.35,
  roughness: 0.35,
  metalness: 0.2,
  transparent: true,
  opacity: CANOPY.locator.opacity,
  depthWrite: false,
  side: DoubleSide,
});

function mix(color, target, amount) {
  return {
    r: color.r + (target.r - color.r) * amount,
    g: color.g + (target.g - color.g) * amount,
    b: color.b + (target.b - color.b) * amount,
  };
}

export function canopySkinForBiome(biome) {
  return SKIN_BY_BIOME[biome] ?? "broadleaf";
}

export function canopyColor(skin, canopy) {
  const base = canopy ?? SCENERY.colors.trees;
  const tint = SKIN_TINT[skin] ?? SKIN_TINT.broadleaf;
  return mix(base, tint.target, tint.amount);
}

function bufferGeometry(positions, normals, uvs, indices) {
  const vertexCount = positions.length / 3;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(vertexCount * 2), 2));
  geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
  return geometry;
}

function rotateVector(x, y, z, rx, ry, rz) {
  const cosX = Math.cos(rx);
  const sinX = Math.sin(rx);
  const y1 = y * cosX - z * sinX;
  const z1 = y * sinX + z * cosX;
  const cosY = Math.cos(ry);
  const sinY = Math.sin(ry);
  const x2 = x * cosY + z1 * sinY;
  const z2 = -x * sinY + z1 * cosY;
  const cosZ = Math.cos(rz);
  const sinZ = Math.sin(rz);
  return [x2 * cosZ - y1 * sinZ, x2 * sinZ + y1 * cosZ, z2];
}

function mergeParts(parts) {
  let vertexCount = 0;
  let indexCount = 0;
  for (const part of parts) {
    vertexCount += part.geometry.getAttribute("position").count;
    indexCount += part.geometry.getIndex().count;
  }
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = new Uint16Array(indexCount);
  let vertexOffset = 0;
  let indexOffset = 0;
  let top = Number.NEGATIVE_INFINITY;
  for (const part of parts) {
    const source = part.geometry;
    const position = source.getAttribute("position").array;
    const normal = source.getAttribute("normal").array;
    const uv = source.getAttribute("uv").array;
    const index = source.getIndex().array;
    const rx = part.rx ?? 0;
    const ry = part.ry ?? 0;
    const rz = part.rz ?? 0;
    const sx = part.sx ?? 1;
    const sy = part.sy ?? 1;
    const sz = part.sz ?? 1;
    const ox = part.x ?? 0;
    const oy = part.y ?? 0;
    const oz = part.z ?? 0;
    const count = position.length / 3;
    for (let vertex = 0; vertex < count; vertex += 1) {
      const p = vertex * 3;
      const rotated = rotateVector(position[p] * sx, position[p + 1] * sy, position[p + 2] * sz, rx, ry, rz);
      const worldX = rotated[0] + ox;
      const worldY = rotated[1] + oy;
      const worldZ = rotated[2] + oz;
      const target = (vertexOffset + vertex) * 3;
      positions[target] = worldX;
      positions[target + 1] = worldY;
      positions[target + 2] = worldZ;
      top = Math.max(top, worldY);
      if (part.faceUp) {
        normals[target] = 0;
        normals[target + 1] = 1;
        normals[target + 2] = 0;
      } else {
        const nx = normal[p] / sx;
        const ny = normal[p + 1] / sy;
        const nz = normal[p + 2] / sz;
        const rotatedNormal = rotateVector(nx, ny, nz, rx, ry, rz);
        const length = Math.hypot(rotatedNormal[0], rotatedNormal[1], rotatedNormal[2]) || 1;
        normals[target] = rotatedNormal[0] / length;
        normals[target + 1] = rotatedNormal[1] / length;
        normals[target + 2] = rotatedNormal[2] / length;
      }
      const sourceUv = vertex * 2;
      const targetUv = (vertexOffset + vertex) * 2;
      uvs[targetUv] = uv[sourceUv] * (part.uvScale?.u ?? 1) + (part.uvOffset?.u ?? 0);
      uvs[targetUv + 1] = uv[sourceUv + 1] * (part.uvScale?.v ?? 1) + (part.uvOffset?.v ?? 0);
    }
    for (let k = 0; k < index.length; k += 1) {
      indices[indexOffset + k] = index[k] + vertexOffset;
    }
    vertexOffset += count;
    indexOffset += index.length;
  }
  return { geometry: bufferGeometry(positions, normals, uvs, indices), top };
}

function coneGeometry(radius, height, segments = 6) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const half = height / 2;
  const slope = radius / height;
  for (let index = 0; index < segments; index += 1) {
    const from = (index / segments) * Math.PI * 2;
    const to = ((index + 1) / segments) * Math.PI * 2;
    const mid = (from + to) / 2;
    const normalLength = Math.hypot(Math.sin(mid), slope, Math.cos(mid)) || 1;
    const nx = Math.sin(mid) / normalLength;
    const ny = slope / normalLength;
    const nz = Math.cos(mid) / normalLength;
    const base = positions.length / 3;
    positions.push(Math.sin(from) * radius, -half, Math.cos(from) * radius);
    positions.push(Math.sin(to) * radius, -half, Math.cos(to) * radius);
    positions.push(0, half, 0);
    for (let vertex = 0; vertex < 3; vertex += 1) normals.push(nx, ny, nz);
    uvs.push(0, 0, 1, 0, 0.5, 1);
    indices.push(base, base + 1, base + 2);
  }
  return bufferGeometry(positions, normals, uvs, indices);
}

function bladeGeometry(width, length, drop) {
  const positions = [0, 0.01, 0, -width / 2, 0.05, length * 0.45, 0, -drop, length, width / 2, 0.05, length * 0.45];
  const normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  const uvs = [0.5, 0.3, 0, 0.78, 0.5, 1, 1, 0.78];
  return bufferGeometry(positions, normals, uvs, [0, 1, 2, 0, 2, 3]);
}

function netPanelGeometry(size, sag, segments = 2) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const stride = segments + 1;
  for (let row = 0; row <= segments; row += 1) {
    for (let column = 0; column <= segments; column += 1) {
      const u = column / segments;
      const v = row / segments;
      const x = (u - 0.5) * size;
      const z = (v - 0.5) * size;
      const y = -sag * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
      positions.push(x, y, z);
      normals.push(0, 1, 0);
      uvs.push(u, v);
    }
  }
  for (let row = 0; row < segments; row += 1) {
    for (let column = 0; column < segments; column += 1) {
      const a = row * stride + column;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return bufferGeometry(positions, normals, uvs, indices);
}

function broadleafParts() {
  const lobe = uv2SphereGeometry(1, 6, 3);
  return [
    { geometry: uv2CylinderGeometry(0.11, 0.18, 1, 6), y: 0.5 },
    { geometry: lobe, y: 1.38, sx: 0.8, sy: 0.5, sz: 0.8 },
    { geometry: lobe, x: -0.52, y: 1.1, z: 0.32, sx: 0.58, sy: 0.42, sz: 0.58 },
    { geometry: lobe, x: 0.5, y: 1.18, z: -0.3, sx: 0.56, sy: 0.4, sz: 0.56 },
  ];
}

function palmParts() {
  const parts = [
    { geometry: uv2CylinderGeometry(0.11, 0.2, 1.78, 6), y: 0.89 },
    { geometry: uv2SphereGeometry(1, 6, 3), y: 1.82, sx: 0.24, sy: 0.18, sz: 0.24 },
  ];
  const frond = bladeGeometry(0.46, 1.45, 0.62);
  for (let index = 0; index < 6; index += 1) {
    parts.push({ geometry: frond, y: 1.76, ry: (index / 6) * Math.PI * 2, rx: 0.42 });
  }
  return parts;
}

function pineParts() {
  return [
    { geometry: uv2CylinderGeometry(0.1, 0.16, 1.1, 6), y: 0.55 },
    { geometry: coneGeometry(1.02, 0.86, 6), y: 1.1 },
    { geometry: coneGeometry(0.78, 0.7, 6), y: 1.6 },
    { geometry: coneGeometry(0.54, 0.6, 6), y: 2.0 },
  ];
}

function netParts() {
  const pole = uv2CylinderGeometry(0.06, 0.08, 1.7, 4);
  const parts = [];
  for (const [x, z] of [[-0.72, -0.72], [0.72, -0.72], [-0.72, 0.72], [0.72, 0.72]]) {
    parts.push({ geometry: pole, x, y: 0.85, z });
  }
  parts.push({ geometry: netPanelGeometry(1.6, 0.28, 2), y: 1.66 });
  for (let index = 0; index < 4; index += 1) {
    const yaw = (index / 4) * Math.PI * 2;
    parts.push({
      geometry: netPanelGeometry(1.6, 0.28, 2),
      x: Math.sin(yaw) * 0.74,
      y: 0.96,
      z: Math.cos(yaw) * 0.74,
      rx: Math.PI / 2,
      ry: yaw,
      faceUp: true,
    });
  }
  return parts;
}

function skinParts(skin) {
  if (skin === "broadleaf") return broadleafParts();
  if (skin === "palm") return palmParts();
  if (skin === "pine") return pineParts();
  if (skin === "net") return netParts();
  throw new Error(`unknown canopy skin: ${skin}`);
}

export function canopyGeometry(skin) {
  if (!canopyCache.has(skin)) {
    const merged = mergeParts(skinParts(skin));
    canopyCache.set(skin, {
      geometry: merged.geometry,
      top: merged.top,
      triangles: merged.geometry.getIndex().count / 3,
    });
  }
  return canopyCache.get(skin).geometry;
}

export function canopyMetrics(skin) {
  canopyGeometry(skin);
  const cached = canopyCache.get(skin);
  return { skin, triangles: cached.triangles, top: cached.top };
}

export function canopyMetricsBySkin() {
  return Object.fromEntries(CANOPY_SKINS.map((skin) => [skin, canopyMetrics(skin)]));
}

function canopyTexture(skin, color) {
  const key = `${skin}:${colorHex(color)}`;
  if (textures.has(key)) return textures.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  const light = mix(color, WHITE, 0.34);
  const dark = mix(color, BLACK, skin === "net" ? 0.26 : 0.44);
  for (let band = 0; band < 32; band += 1) {
    const y = 128 - (band + 1) * 4;
    context.fillStyle = colorHex(mix(light, dark, band / 31));
    context.fillRect(0, y, 128, 4);
  }
  if (skin === "net") {
    context.fillStyle = colorHex(mix(dark, BLACK, 0.24));
    for (let line = 0; line < 128; line += 8) {
      context.fillRect(line, 0, 1, 128);
      context.fillRect(0, line, 128, 1);
    }
    for (let y = 5; y < 128; y += 11) {
      for (let x = 4; x < 128; x += 11) {
        const cell = (x * 131 + y * 197) % 97;
        if (cell < 24) continue;
        context.clearRect(x, y, 4, 4);
      }
    }
    context.clearRect(30, 58, 9, 7);
    context.clearRect(84, 92, 11, 6);
    context.clearRect(62, 22, 6, 9);
  } else {
    for (let index = 0; index < 320; index += 1) {
      const x = (index * 73 + 19) % 128;
      const y = (index * 131 + 7) % 128;
      context.fillStyle = index % 3 === 0 ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.12)";
      context.fillRect(x, y, 2 + (index % 3), 1 + (index % 2));
    }
  }
  const texture = new CanvasTexture(canvas);
  textures.set(key, texture);
  return texture;
}

export function canopyMaterial(skin, color) {
  const key = `${skin}:${colorHex(color)}`;
  if (materials.has(key)) return materials.get(key);
  const net = skin === "net";
  const created = new MeshStandardMaterial({
    color: 0xffffff,
    map: canopyTexture(skin, color),
    roughness: net ? 0.92 : 0.86,
    metalness: 0,
    side: DoubleSide,
    ...(net ? { transparent: true, alphaTest: 0.5, depthWrite: false } : {}),
  });
  materials.set(key, created);
  return created;
}

function stumpTexture() {
  if (textures.has("stump")) return textures.get("stump");
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  for (let x = 0; x < 128; x += 4) {
    const shade = (x * 37) % 97;
    context.fillStyle = shade < 34 ? "#2b2119" : shade < 68 ? "#3a2c22" : "#4a382b";
    context.fillRect(x, 102, 2, 26);
  }
  const centerX = 64;
  const centerY = 52;
  const radius = 48;
  for (let y = 0; y < 102; y += 4) {
    for (let x = 0; x < 128; x += 4) {
      const distance = Math.hypot(x + 2 - centerX, y + 2 - centerY) / radius;
      if (distance > 1) continue;
      const grain = (x * 13 + y * 29) % 41;
      context.fillStyle = distance < 0.4
        ? (grain < 8 ? "#2a211a" : "#15100d")
        : distance < 0.72
          ? (grain < 10 ? "#4a3a2c" : "#241a14")
          : grain < 14 ? "#5e4c3a" : "#33261d";
      context.fillRect(x, y, 4, 4);
    }
  }
  const texture = new CanvasTexture(canvas);
  textures.set("stump", texture);
  return texture;
}

function stumpGeometry() {
  if (!stumpCache.has("geometry")) {
    const merged = mergeParts([
      {
        geometry: uv2CylinderGeometry(0.13, 0.21, 0.56, 6),
        y: 0.28,
        uvScale: { u: 1, v: 0.2 },
        uvOffset: { u: 0, v: 0.8 },
      },
      {
        geometry: uv2CylinderGeometry(0.03, 0.06, 0.3, 3),
        x: 0.15,
        y: 0.62,
        z: -0.05,
        rz: 0.5,
        uvScale: { u: 1, v: 0.2 },
        uvOffset: { u: 0, v: 0.8 },
      },
      {
        geometry: uv2CylinderGeometry(0.025, 0.05, 0.22, 3),
        x: -0.12,
        y: 0.5,
        z: 0.12,
        rx: 0.45,
        rz: -0.35,
        uvScale: { u: 1, v: 0.2 },
        uvOffset: { u: 0, v: 0.8 },
      },
      {
        geometry: netPanelGeometry(1.9, 0.02, 2),
        y: 0.012,
        uvScale: { u: 1, v: 0.78 },
        uvOffset: { u: 0, v: 0 },
      },
    ]);
    stumpCache.set("geometry", merged.geometry);
  }
  return stumpCache.get("geometry");
}

function stumpMaterial() {
  if (!stumpCache.has("material")) {
    stumpCache.set("material", new MeshStandardMaterial({
      color: 0xffffff,
      map: stumpTexture(),
      roughness: 1,
      transparent: true,
      alphaTest: 0.5,
      side: DoubleSide,
    }));
  }
  return stumpCache.get("material");
}

function cellPhase(column, row) {
  let hash = (column * 374761393 + row * 668265263) >>> 0;
  hash = (hash ^ (hash >>> 13)) >>> 0;
  hash = (hash * 1274126177) >>> 0;
  hash = (hash ^ (hash >>> 16)) >>> 0;
  return (hash / 4294967296) * Math.PI * 2;
}

function prefersReducedMotion() {
  return typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function createCanopy({ app, theme, reducedMotion = prefersReducedMotion() } = {}) {
  const skin = canopySkinForBiome(theme?.biome);
  const color = canopyColor(skin, theme?.palette?.canopy);
  const geometry = canopyGeometry(skin);
  const metrics = canopyMetrics(skin);
  const material = canopyMaterial(skin, color);
  const cells = new Map();
  let effects = null;
  let time = 0;
  let ring = null;
  let ringAt = null;
  let ringAttached = false;

  function bind(tiles, sceneEffects) {
    effects = sceneEffects;
    for (const tile of tiles ?? []) {
      const key = `${tile.column},${tile.row}`;
      if (cells.has(key)) continue;
      const mesh = new Mesh(geometry, material);
      mesh.name = `trees:canopy:${tile.column}:${tile.row}`;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.position.set(tile.x, 0, tile.z);
      const entry = {
        key,
        tile,
        mesh,
        stump: null,
        destroyed: false,
        phase: cellPhase(tile.column, tile.row),
        angle: 0,
      };
      effects.add(mesh);
      cells.set(key, entry);
    }
    if (cells.size > 0 && !ring) {
      ring = new Mesh(ringGeometry, ringMaterial);
      ring.name = "trees:locator";
      ring.castShadow = false;
      ring.receiveShadow = false;
      ring.position.set(0, metrics.top + CANOPY.locator.lift, 0);
    }
    return [...cells.values()];
  }

  function tileAt(x, y) {
    const half = CANOPY.footprint / 2;
    for (const entry of cells.values()) {
      if (entry.destroyed) continue;
      if (Math.abs(x - entry.tile.x) > half) continue;
      if (Math.abs(y - entry.tile.z) > half) continue;
      return entry;
    }
    return null;
  }

  function update(dt, at) {
    let dirty = false;
    if (dt > 0 && !reducedMotion) {
      time += dt;
      const radius = (CANOPY.swayDegrees * Math.PI) / 180;
      const speed = (Math.PI * 2) / CANOPY.swayPeriodSeconds;
      for (const entry of cells.values()) {
        if (entry.destroyed) continue;
        const angle = radius * Math.sin(time * speed + entry.phase);
        if (Math.abs(angle - entry.angle) < CANOPY.swayStepRadians) continue;
        entry.angle = angle;
        entry.mesh.rotation.y = angle;
        dirty = true;
      }
    }
    if (ring) {
      const under = at ? tileAt(at.x, at.y) : null;
      const show = under !== null;
      if (show && !ringAttached) {
        effects.add(ring);
        ringAttached = true;
        dirty = true;
      } else if (!show && ringAttached) {
        effects.drop(ring);
        ringAttached = false;
        dirty = true;
      }
      if (show) {
        const x = at.x;
        const y = at.y;
        if (!ringAt || Math.abs(ringAt.x - x) > 0.004 || Math.abs(ringAt.y - y) > 0.004) {
          ring.position.set(x, metrics.top + CANOPY.locator.lift, y);
          ringAt = { x, y };
          dirty = true;
        }
      }
    }
    return dirty;
  }

  function destroy(key) {
    const entry = cells.get(key);
    if (!entry || entry.destroyed) return false;
    entry.destroyed = true;
    entry.angle = 0;
    entry.mesh.rotation.y = 0;
    effects.drop(entry.mesh);
    const stump = new Mesh(stumpGeometry(), stumpMaterial());
    stump.name = `trees:stump:${entry.tile.column}:${entry.tile.row}`;
    stump.castShadow = false;
    stump.receiveShadow = true;
    stump.position.set(entry.tile.x, 0, entry.tile.z);
    effects.add(stump);
    entry.stump = stump;
    return true;
  }

  function restore(key) {
    const entry = cells.get(key);
    if (!entry || !entry.destroyed) return false;
    if (entry.stump) {
      effects.drop(entry.stump);
      entry.stump = null;
    }
    entry.destroyed = false;
    entry.mesh.rotation.y = entry.angle;
    effects.add(entry.mesh);
    return true;
  }

  function restoreAll() {
    let changed = false;
    for (const key of cells.keys()) {
      if (restore(key)) changed = true;
    }
    return changed;
  }

  function dispose() {
    for (const entry of cells.values()) {
      if (!entry.destroyed) effects?.drop(entry.mesh);
      if (entry.stump) effects?.drop(entry.stump);
      entry.stump = null;
      entry.destroyed = true;
    }
    if (ring) {
      if (ringAttached) effects?.drop(ring);
      ring = null;
      ringAttached = false;
    }
    cells.clear();
    effects = null;
    ringAt = null;
  }

  return {
    skin,
    color,
    top: metrics.top,
    triangles: metrics.triangles,
    cells,
    get ring() {
      return ring;
    },
    bind,
    update,
    destroy,
    restore,
    restoreAll,
    dispose,
    snapshot() {
      return {
        skin,
        top: metrics.top,
        triangles: metrics.triangles,
        tiles: cells.size,
        destroyed: [...cells.values()].filter((entry) => entry.destroyed).length,
        locator: ringAttached,
        muted: reducedMotion,
      };
    },
  };
}
