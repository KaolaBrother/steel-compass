import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from "@vrpai/sdk";
import { canonicalPickupType } from "../slice/pickups.mjs";
import { uv2BoxGeometry } from "./fx-cards.mjs";
import { createPickupGlyph } from "./pickup-symbols.mjs";
import { BOSS_MODEL_SCALE, attachEliteParts, eliteDesignFor } from "./elite-tank-models.mjs";
import {
  ATLAS_HULL_UV,
  ATLAS_TREAD_UV,
  ATLAS_TURRET_UV,
  boxPart,
  cappedCylinderGeometry,
  mergeGeometryParts,
} from "./tank-geometry.mjs";

export const TANK_CLASSIC_KINDS = Object.freeze(["basic", "fast", "power", "armor"]);
export const TANK_SPECIALIST_KINDS = Object.freeze(["mortar", "rail", "bulwark"]);
export const TANK_STAGE_BOSS_KINDS = Object.freeze(["guard", "marshal", "crown"]);
const STAGE_BOSS_KIND_SET = new Set(TANK_STAGE_BOSS_KINDS);

export function tankModelKindForEnemy(enemy) {
  if (enemy?.variant === "boss" && STAGE_BOSS_KIND_SET.has(enemy.encounter)) {
    return enemy.encounter;
  }
  return enemy?.variant ?? "basic";
}
export const TANK_FAMILY_KINDS = Object.freeze([
  ...TANK_CLASSIC_KINDS,
  ...TANK_SPECIALIST_KINDS,
  ...TANK_STAGE_BOSS_KINDS,
]);

export const TANK_KINDS = Object.freeze([
  "player",
  ...TANK_CLASSIC_KINDS,
  "boss",
  ...TANK_SPECIALIST_KINDS,
  ...TANK_STAGE_BOSS_KINDS,
]);

export const TANK_KIND_LABELS = Object.freeze({
  player: "PLAYER",
  basic: "BASIC",
  fast: "FAST",
  power: "POWER",
  armor: "ARMOR",
  boss: "BOSS",
  mortar: "MORTAR",
  rail: "RAIL",
  bulwark: "BULWARK",
  guard: "GUARD",
  marshal: "MARSHAL",
  crown: "CROWN",
});

const KIND_RGB = {
  player: [0.0, 0.7, 0.0],
  basic: [0.7, 0.7, 0.7],
  fast: [0.0, 0.7, 0.7],
  power: [0.7, 0.0, 0.0],
  armor: [0.7, 0.7, 0.0],
  boss: [0.7, 0.0, 0.7],
};

const CLASSIC_KIND_SET = new Set(["player", ...TANK_CLASSIC_KINDS]);
const PLAYER_HULL_RGB = [0xf2 / 255, 0xb8 / 255, 0x24 / 255];
const ENEMY_HULL_RGB = [0x7d / 255, 0x95 / 255, 0xb5 / 255];
const PLAYER_ACCENT_RGB = [0x1f / 255, 0xc0 / 255, 0xb2 / 255];
const HULL_GLOW_INTENSITY = new Map([
  [PLAYER_HULL_RGB, 0.3],
  [ENEMY_HULL_RGB, 0.6],
]);
const CLASSIC_HULL_RGB = Object.freeze({
  player: PLAYER_HULL_RGB,
  basic: ENEMY_HULL_RGB,
  fast: ENEMY_HULL_RGB,
  power: ENEMY_HULL_RGB,
  armor: ENEMY_HULL_RGB,
});
const CLASSIC_TYPE_RGB = Object.freeze({
  player: PLAYER_ACCENT_RGB,
  basic: [0xc9 / 255, 0xc2 / 255, 0xad / 255],
  fast: [0x2e / 255, 0xd3 / 255, 0xd0 / 255],
  power: [0xe0 / 255, 0x45 / 255, 0x3a / 255],
  armor: [0xc8 / 255, 0xb4 / 255, 0x32 / 255],
});
const CLASSIC_MODEL_SCALE = Object.freeze({
  player: 1,
  basic: 1,
  fast: 0.85,
  power: 1.05,
  armor: 1.12,
});
const CLASSIC_TRACK_PAD_COUNT = 1;
const ATLAS_SIZE = 128;
const ATLAS_SCORCH_UV = Object.freeze([0.5, 0.75, 1, 1]);
const SCORCH_HEALTH_FRACTION = 2 / 3;
const SMOKE_HEALTH_FRACTION = 1 / 3;
const FLASH_DECAY_PER_SECOND = 3.2;
const KICK_TIME = 0.2;

const TRACK_RGB = [0.2, 0.2, 0.2];
const DAMAGE_RGB = [0.8, 0.2, 0.2];
const FROST_RGB = [0.55, 0.9, 1.0];
const FROST_BLEND = 0.28;
const FROST_EMISSIVE = 0x2a7fa0;
const FROST_EMISSIVE_INTENSITY = 0.45;
const BOSS_FROST_EMISSIVE_INTENSITY = 0.85;
const BOSS_HUE_INTERVAL = 0.05;
const BOSS_HUE_STEP = 0.01;
const BOSS_HUE_SATURATION = 0.8;
const BOSS_HUE_VALUE = 0.8;
const BOSS_DAMAGE_DARKEN = 0.55;
const BOSS_PANEL_LIGHTEN = 0.2;
const BOSS_SMOKE_LIFT = 0.5;
const TRACK_SIDE_X = 0.8;
const TRACK_CENTER_Y = -0.3;
const TRACK_PAD_COUNT = 2;
const TRACK_LOOP_RADIUS = 0.24;
const TRACK_LOOP_HALF = 1.1;
const TRACK_LOOP_STRAIGHT = 2 * TRACK_LOOP_HALF;
const TRACK_LOOP_ARC = Math.PI * TRACK_LOOP_RADIUS;
const TRACK_LOOP_LENGTH = 2 * TRACK_LOOP_STRAIGHT + 2 * TRACK_LOOP_ARC;
const BARREL_POSITION_Z = -0.8;
const MUZZLE_Z = 2.4;
const ELITE_MUZZLE_Y = 0.6;
const RECOIL_TIME = 0.18;
const RECOIL_DEPTH = 0.28;

const KIND_MODEL_PROFILES = {
  player: { chassis: [1, 1, 1], turret: [1, 1, 1] },
  basic: { chassis: [1, 1, 1], turret: [1, 1, 1] },
  fast: { chassis: [0.78, 0.72, 1], turret: [0.68, 0.75, 0.68] },
  power: { chassis: [0.98, 1.04, 0.96], turret: [1.26, 0.95, 1.12] },
  armor: { chassis: [0.96, 1.1, 0.98], turret: [1, 1, 1] },
  boss: { chassis: [1, 1.08, 1], turret: [1.1, 1, 1.1] },
};

function setSubtreeVisible(node, visible) {
  let changed = false;
  if (node._type !== "Group" && node.visible !== visible) {
    node.visible = visible;
    changed = true;
  }
  if (node.children) {
    for (const child of node.children) {
      if (setSubtreeVisible(child, visible)) changed = true;
    }
  }
  return changed;
}

function hexOf(rgb) {
  return (
    (Math.round(Math.max(0, Math.min(1, rgb[0])) * 255) << 16)
    | (Math.round(Math.max(0, Math.min(1, rgb[1])) * 255) << 8)
    | Math.round(Math.max(0, Math.min(1, rgb[2])) * 255)
  );
}

function darkened(rgb, amount) {
  return rgb.map((c) => c * (1 - amount));
}

function lightened(rgb, amount) {
  return rgb.map((c) => c + (1 - c) * amount);
}

function mixRgb(a, b, amount) {
  return [
    a[0] + (b[0] - a[0]) * amount,
    a[1] + (b[1] - a[1]) * amount,
    a[2] + (b[2] - a[2]) * amount,
  ];
}

function hsv(h, s, v) {
  const f = ((h % 1) + 1) % 1 * 6;
  const i = Math.floor(f) % 6;
  const p = v * (1 - s);
  const q = v * (1 - f % 1 * s);
  const t = v * (1 - (1 - f % 1) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, v, q], [t, p, v], [v, p, q]][i];
}

let sharedTankAtlas = null;

function atlasNoise(x, y) {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

function putAtlasPixel(data, x, y, r, g, b, a) {
  const offset = (y * ATLAS_SIZE + x) * 4;
  data[offset] = r;
  data[offset + 1] = g;
  data[offset + 2] = b;
  data[offset + 3] = a;
}

function fillAtlasPanel(data, x0, y0, width, height, hatchFlip) {
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const edge = x < 2 || y < 2 || x >= width - 2 || y >= height - 2;
      const seam = x % 16 === 0 || y % 16 === 0;
      const hatchX = hatchFlip ? 35 : 18;
      const hatchY = hatchFlip ? 18 : 34;
      const hatch = x >= hatchX && x < hatchX + 18 && y >= hatchY && y < hatchY + 12
        && (x < hatchX + 2 || x >= hatchX + 16 || y < hatchY + 2 || y >= hatchY + 10);
      const noise = atlasNoise(x0 + x, y0 + y);
      let value = 214 + Math.floor(noise * 24);
      if (seam) value = 128 + Math.floor(noise * 18);
      if (hatch) value = 82;
      if (edge) value = 244;
      putAtlasPixel(data, x0 + x, y0 + y, value, value, value, 255);
    }
  }
}

function fillAtlasTread(data, x0, y0, width, height) {
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const noise = atlasNoise(x0 + x, y0 + y);
      const rib = x % 8 < 3;
      const edge = y < 2 || y >= height - 2;
      let value = rib ? 66 + Math.floor(noise * 16) : 142 + Math.floor(noise * 28);
      if (edge) value = 220;
      putAtlasPixel(data, x0 + x, y0 + y, value, value, value, 255);
    }
  }
}

function fillAtlasScorch(data, x0, y0, width, height) {
  const blobs = [
    [0.34, 0.42, 0.24, 0.32],
    [0.58, 0.52, 0.31, 0.25],
    [0.68, 0.3, 0.18, 0.2],
    [0.44, 0.68, 0.22, 0.18],
  ];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const u = x / Math.max(1, width - 1);
      const v = y / Math.max(1, height - 1);
      let cover = 0;
      for (const [cx, cy, rx, ry] of blobs) {
        const d = ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2;
        cover = Math.max(cover, 1 - d);
      }
      const noise = atlasNoise(x0 + x, y0 + y);
      const alpha = cover <= 0 ? 0 : Math.max(0, Math.min(220, Math.floor((cover * 1.5 + noise * 0.25) * 170)));
      const value = 24 + Math.floor(noise * 34);
      putAtlasPixel(data, x0 + x, y0 + y, value, value, value, alpha);
    }
  }
}

function tankAtlasTexture() {
  if (sharedTankAtlas) return sharedTankAtlas;
  const data = new Uint8Array(ATLAS_SIZE * ATLAS_SIZE * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = 255;
  }
  fillAtlasPanel(data, 0, 0, 64, 64, false);
  fillAtlasPanel(data, 64, 0, 64, 64, true);
  fillAtlasTread(data, 0, 64, 64, 32);
  fillAtlasScorch(data, 64, 96, 64, 32);
  sharedTankAtlas = new DataTexture(data, ATLAS_SIZE, ATLAS_SIZE);
  return sharedTankAtlas;
}

function remapGeometryUv(geometry, rect) {
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i += 1) {
    const offset = i * 2;
    uv.array[offset] = rect[0] + uv.array[offset] * (rect[2] - rect[0]);
    uv.array[offset + 1] = rect[1] + uv.array[offset + 1] * (rect[3] - rect[1]);
  }
  return geometry;
}

function facetedGeometry(faces, uvRect = ATLAS_HULL_UV) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (const face of faces) {
    const base = positions.length / 3;
    const [a, b, c] = face;
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const normal = [
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0],
    ];
    const length = Math.hypot(normal[0], normal[1], normal[2]) || 1;
    const faceUv = [[0, 1], [0, 0], [1, 0], [1, 1]];
    for (let i = 0; i < face.length; i += 1) {
      positions.push(face[i][0], face[i][1], face[i][2]);
      normals.push(normal[0] / length, normal[1] / length, normal[2] / length);
      uvs.push(
        uvRect[0] + faceUv[i][0] * (uvRect[2] - uvRect[0]),
        uvRect[1] + faceUv[i][1] * (uvRect[3] - uvRect[1]),
      );
    }
    indices.push(base, base + 1, base + 2);
    if (face.length === 4) indices.push(base, base + 2, base + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(new BufferAttribute(new Uint32Array(indices), 1));
  return geometry;
}

function classicHullGeometry() {
  const lbr = [-0.9, -0.35, 1];
  const rbr = [0.9, -0.35, 1];
  const ltr = [-0.9, 0.35, 1];
  const rtr = [0.9, 0.35, 1];
  const lbf = [-0.75, -0.35, -1.05];
  const rbf = [0.75, -0.35, -1.05];
  const ltf = [-0.85, 0.35, -0.72];
  const rtf = [0.85, 0.35, -0.72];
  return facetedGeometry([
    [lbr, rbr, rtr, ltr],
    [rbf, lbf, ltf, rtf],
    [ltr, rtr, rtf, ltf],
    [lbr, lbf, rbf, rbr],
    [lbr, ltr, ltf, lbf],
    [rbr, rbf, rtf, rtr],
  ]);
}

function classicTrackGeometry() {
  const parts = [boxPart(0.42, 0.42, 2.15, { uvRect: ATLAS_TREAD_UV })];
  for (let i = 0; i < 9; i += 1) {
    parts.push(boxPart(0.48, 0.055, 0.075, { y: 0.235, z: -0.88 + i * 0.22, uvRect: ATLAS_TREAD_UV }));
  }
  return mergeGeometryParts(parts);
}

function classicBarrelGeometry() {
  const radial = 12;
  const rings = [
    [0.75, 0.1],
    [0.45, 0.11],
    [-0.35, 0.11],
    [-0.52, 0.16],
    [-0.68, 0.16],
    [-0.75, 0.12],
  ];
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (let r = 0; r < rings.length; r += 1) {
    const [y, radius] = rings[r];
    for (let i = 0; i <= radial; i += 1) {
      const u = i / radial;
      const angle = u * Math.PI * 2;
      const x = Math.sin(angle) * radius;
      const z = Math.cos(angle) * radius;
      positions.push(x, y, z);
      normals.push(Math.sin(angle), 0, Math.cos(angle));
      uvs.push(u, r / (rings.length - 1));
    }
  }
  const stride = radial + 1;
  for (let r = 0; r < rings.length - 1; r += 1) {
    for (let i = 0; i < radial; i += 1) {
      const a = r * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const rearCenter = positions.length / 3;
  positions.push(0, 0.75, 0);
  normals.push(0, 1, 0);
  uvs.push(0.5, 0);
  const frontCenter = positions.length / 3;
  positions.push(0, -0.75, 0);
  normals.push(0, -1, 0);
  uvs.push(0.5, 1);
  for (let i = 0; i < radial; i += 1) {
    indices.push(rearCenter, i, i + 1);
    const ring = (rings.length - 1) * stride;
    indices.push(frontCenter, ring + i + 1, ring + i);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(new BufferAttribute(new Uint32Array(indices), 1));
  return remapGeometryUv(geometry, ATLAS_TURRET_UV);
}

function typeDetailGeometry() {
  return mergeGeometryParts([
    boxPart(1.28, 0.055, 0.16, { y: 0.13, z: -0.91, rx: -0.55, uvRect: ATLAS_TURRET_UV }),
    boxPart(0.055, 0.11, 1.3, { x: -0.93, y: 0.07, z: 0.12, uvRect: ATLAS_TURRET_UV }),
    boxPart(0.055, 0.11, 1.3, { x: 0.93, y: 0.07, z: 0.12, uvRect: ATLAS_TURRET_UV }),
    boxPart(0.82, 0.045, 0.16, { y: 0.865, z: 0.42, uvRect: ATLAS_TURRET_UV }),
    boxPart(0.34, 0.055, 0.18, { y: 0.39, z: 0.86, uvRect: ATLAS_TURRET_UV }),
  ]);
}

function headlampGeometry() {
  return mergeGeometryParts([
    boxPart(0.18, 0.12, 0.1, { x: -0.42, y: 0.08, z: -1.08, rx: -0.55, uvRect: ATLAS_TURRET_UV }),
    boxPart(0.18, 0.12, 0.1, { x: 0.42, y: 0.08, z: -1.08, rx: -0.55, uvRect: ATLAS_TURRET_UV }),
  ]);
}

function fastFinGeometry() {
  return mergeGeometryParts([
    boxPart(0.32, 0.14, 0.72, { x: -0.72, y: 0.32, z: 1.08, ry: -0.28, uvRect: ATLAS_HULL_UV }),
    boxPart(0.32, 0.14, 0.72, { x: 0.72, y: 0.32, z: 1.08, ry: 0.28, uvRect: ATLAS_HULL_UV }),
  ]);
}

function armorShellGeometry() {
  return mergeGeometryParts([
    boxPart(0.28, 0.5, 1.85, { x: -1.04, y: -0.08, z: 0, uvRect: ATLAS_HULL_UV }),
    boxPart(0.28, 0.5, 1.85, { x: 1.04, y: -0.08, z: 0, uvRect: ATLAS_HULL_UV }),
    boxPart(1.55, 0.42, 0.18, { y: 0.03, z: -1.05, rx: -0.35, uvRect: ATLAS_HULL_UV }),
  ]);
}

function carrierBandGeometry() {
  return mergeGeometryParts([
    boxPart(0.1, 0.14, 2.15, { x: -0.93, y: 0.1, z: 0, uvRect: ATLAS_TURRET_UV }),
    boxPart(0.1, 0.14, 2.15, { x: 0.93, y: 0.1, z: 0, uvRect: ATLAS_TURRET_UV }),
    boxPart(2.05, 0.14, 0.1, { y: 0.1, z: -1.03, uvRect: ATLAS_TURRET_UV }),
    boxPart(2.05, 0.14, 0.1, { y: 0.1, z: 1.03, uvRect: ATLAS_TURRET_UV }),
  ]);
}

function scorchCardGeometry() {
  const width = 1.72;
  const depth = 1.78;
  const hx = width / 2;
  const hz = depth / 2;
  const positions = new Float32Array([
    -hx, 0, -hz, -hx, 0, hz, hx, 0, hz, hx, 0, -hz,
  ]);
  const normals = new Float32Array([
    0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
  ]);
  const uvs = new Float32Array([
    ATLAS_SCORCH_UV[0], ATLAS_SCORCH_UV[3],
    ATLAS_SCORCH_UV[0], ATLAS_SCORCH_UV[1],
    ATLAS_SCORCH_UV[2], ATLAS_SCORCH_UV[1],
    ATLAS_SCORCH_UV[2], ATLAS_SCORCH_UV[3],
  ]);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(8), 2));
  geometry.setIndex(new BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1));
  return geometry;
}

function starGeometry() {
  const points = [];
  const positions = [0, 0, 0];
  const normals = [0, 1, 0];
  const uvs = [0.5, 0.5];
  const indices = [];
  for (let i = 0; i < 10; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? 0.34 : 0.145;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    points.push([x, z]);
    positions.push(x, 0, z);
    normals.push(0, 1, 0);
    uvs.push(0.5 + x, 0.5 + z);
  }
  for (let i = 0; i < 10; i += 1) {
    const current = i + 1;
    const next = ((i + 1) % 10) + 1;
    indices.push(0, next, current);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
  return geometry;
}

function damageColor(ratio) {
  return darkened(DAMAGE_RGB, 0.5 - ratio * 0.5);
}

const SMOKE_DEFS = {
  damaged: { puffs: 6, color: 0x808080, opacity: 0.55, rise: 1.1, speed: 0.5, baseSize: 0.16, grow: 0.05, position: [0, 1.0, 0] },
  blue: { puffs: 5, color: 0x7fbfbf, opacity: 0.5, rise: 0.9, speed: 0.4, baseSize: 0.12, grow: 0.04, position: [0, 0.9, -0.3] },
  black: { puffs: 7, color: 0x1a1a1a, opacity: 0.7, rise: 1.3, speed: 0.55, baseSize: 0.18, grow: 0.07, position: [0, 0.9, -0.3] },
};

const TANK_GEOMETRIES = {
  chassis: null,
  classicHull: null,
  classicTrack: null,
  classicBarrel: null,
  classicTurret: null,
  classicArmorTurret: null,
  typeDetails: null,
  headlamps: null,
  fastFins: null,
  armorShell: null,
  carrierBand: null,
  scorchCard: null,
  playerStar: null,
  track: null,
  trackPad: null,
  turretBase: null,
  barrel: null,
  fastRearWing: null,
  powerMuzzle: null,
  armorSkirt: null,
  armorFrontPlate: null,
  armorTurret: null,
  bossLauncherRack: null,
  bossLauncherTube: null,
  carrierBandSide: null,
  carrierBandFront: null,
  smoke: new Map(),
};
let sharedBandMaterial = null;
let sharedHeadlampMaterial = null;
let sharedScorchMaterial = null;
let sharedPlayerStarMaterial = null;
const sharedTypeMaterials = new Map();

function tankClassicHullGeometry() {
  if (!TANK_GEOMETRIES.classicHull) TANK_GEOMETRIES.classicHull = classicHullGeometry();
  return TANK_GEOMETRIES.classicHull;
}

function tankClassicTrackGeometry() {
  if (!TANK_GEOMETRIES.classicTrack) TANK_GEOMETRIES.classicTrack = classicTrackGeometry();
  return TANK_GEOMETRIES.classicTrack;
}

function tankClassicBarrelGeometry() {
  if (!TANK_GEOMETRIES.classicBarrel) TANK_GEOMETRIES.classicBarrel = classicBarrelGeometry();
  return TANK_GEOMETRIES.classicBarrel;
}

function tankClassicTurretGeometry(kind) {
  if (kind === "armor") {
    if (!TANK_GEOMETRIES.classicArmorTurret) {
      TANK_GEOMETRIES.classicArmorTurret = mergeGeometryParts([
        { geometry: uv2BoxGeometry(1.35, 0.45, 1.1), uvRect: ATLAS_TURRET_UV },
      ]);
    }
    return TANK_GEOMETRIES.classicArmorTurret;
  }
  if (!TANK_GEOMETRIES.classicTurret) {
    TANK_GEOMETRIES.classicTurret = mergeGeometryParts([
      { geometry: cappedCylinderGeometry(0.7, 0.7, 0.5, 8), uvRect: ATLAS_TURRET_UV },
    ]);
  }
  return TANK_GEOMETRIES.classicTurret;
}

function tankTypeDetailGeometry() {
  if (!TANK_GEOMETRIES.typeDetails) TANK_GEOMETRIES.typeDetails = typeDetailGeometry();
  return TANK_GEOMETRIES.typeDetails;
}

function tankHeadlampGeometry() {
  if (!TANK_GEOMETRIES.headlamps) TANK_GEOMETRIES.headlamps = headlampGeometry();
  return TANK_GEOMETRIES.headlamps;
}

function tankFastFinGeometry() {
  if (!TANK_GEOMETRIES.fastFins) TANK_GEOMETRIES.fastFins = fastFinGeometry();
  return TANK_GEOMETRIES.fastFins;
}

function tankArmorShellGeometry() {
  if (!TANK_GEOMETRIES.armorShell) TANK_GEOMETRIES.armorShell = armorShellGeometry();
  return TANK_GEOMETRIES.armorShell;
}

function tankCarrierBandGeometry() {
  if (!TANK_GEOMETRIES.carrierBand) TANK_GEOMETRIES.carrierBand = carrierBandGeometry();
  return TANK_GEOMETRIES.carrierBand;
}

function tankScorchCardGeometry() {
  if (!TANK_GEOMETRIES.scorchCard) TANK_GEOMETRIES.scorchCard = scorchCardGeometry();
  return TANK_GEOMETRIES.scorchCard;
}

function tankPlayerStarGeometry() {
  if (!TANK_GEOMETRIES.playerStar) TANK_GEOMETRIES.playerStar = starGeometry();
  return TANK_GEOMETRIES.playerStar;
}

function tankChassisGeometry() {
  if (!TANK_GEOMETRIES.chassis) TANK_GEOMETRIES.chassis = new BoxGeometry(1.8, 0.8, 2.0);
  return TANK_GEOMETRIES.chassis;
}

function tankTrackGeometry() {
  if (!TANK_GEOMETRIES.track) TANK_GEOMETRIES.track = new BoxGeometry(0.4, 0.4, 2.2);
  return TANK_GEOMETRIES.track;
}

function tankTurretBaseGeometry() {
  if (!TANK_GEOMETRIES.turretBase) TANK_GEOMETRIES.turretBase = new CylinderGeometry(0.7, 0.7, 0.5, 8);
  return TANK_GEOMETRIES.turretBase;
}

function tankTrackPadGeometry() {
  if (!TANK_GEOMETRIES.trackPad) TANK_GEOMETRIES.trackPad = new BoxGeometry(0.46, 0.08, 0.34);
  return TANK_GEOMETRIES.trackPad;
}

function tankBarrelGeometry() {
  if (!TANK_GEOMETRIES.barrel) TANK_GEOMETRIES.barrel = new CylinderGeometry(0.2, 0.2, 1.5, 8);
  return TANK_GEOMETRIES.barrel;
}

function tankFastRearWingGeometry() {
  if (!TANK_GEOMETRIES.fastRearWing) TANK_GEOMETRIES.fastRearWing = new BoxGeometry(1.9, 0.16, 0.32);
  return TANK_GEOMETRIES.fastRearWing;
}

function tankPowerMuzzleGeometry() {
  if (!TANK_GEOMETRIES.powerMuzzle) TANK_GEOMETRIES.powerMuzzle = new CylinderGeometry(0.42, 0.42, 0.5, 8);
  return TANK_GEOMETRIES.powerMuzzle;
}

function tankArmorSkirtGeometry() {
  if (!TANK_GEOMETRIES.armorSkirt) TANK_GEOMETRIES.armorSkirt = new BoxGeometry(0.3, 0.5, 1.9);
  return TANK_GEOMETRIES.armorSkirt;
}

function tankArmorFrontPlateGeometry() {
  if (!TANK_GEOMETRIES.armorFrontPlate) TANK_GEOMETRIES.armorFrontPlate = new BoxGeometry(1.55, 0.42, 0.22);
  return TANK_GEOMETRIES.armorFrontPlate;
}

function tankArmorTurretGeometry() {
  if (!TANK_GEOMETRIES.armorTurret) TANK_GEOMETRIES.armorTurret = new BoxGeometry(1.35, 0.45, 1.1);
  return TANK_GEOMETRIES.armorTurret;
}

function tankBossLauncherRackGeometry() {
  if (!TANK_GEOMETRIES.bossLauncherRack) TANK_GEOMETRIES.bossLauncherRack = new BoxGeometry(0.86, 0.22, 0.58);
  return TANK_GEOMETRIES.bossLauncherRack;
}

function tankBossLauncherTubeGeometry() {
  if (!TANK_GEOMETRIES.bossLauncherTube) TANK_GEOMETRIES.bossLauncherTube = new CylinderGeometry(0.16, 0.16, 0.92, 8);
  return TANK_GEOMETRIES.bossLauncherTube;
}

function classicTypeMaterial(kind) {
  if (!sharedTypeMaterials.has(kind)) {
    const color = hexOf(CLASSIC_TYPE_RGB[kind]);
    sharedTypeMaterials.set(kind, new MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.52,
      roughness: 0.58,
      metalness: 0.04,
    }));
  }
  return sharedTypeMaterials.get(kind);
}

function classicHeadlampMaterial() {
  if (!sharedHeadlampMaterial) {
    sharedHeadlampMaterial = new MeshStandardMaterial({
      color: 0xfff1b8,
      emissive: 0xfff1b8,
      emissiveIntensity: 1.8,
      roughness: 0.35,
      metalness: 0,
    });
  }
  return sharedHeadlampMaterial;
}

function classicScorchMaterial() {
  if (!sharedScorchMaterial) {
    sharedScorchMaterial = new MeshStandardMaterial({
      color: 0xffffff,
      map: tankAtlasTexture(),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      roughness: 1,
      metalness: 0,
    });
  }
  return sharedScorchMaterial;
}

function playerStarMaterial() {
  if (!sharedPlayerStarMaterial) {
    sharedPlayerStarMaterial = new MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 0.28,
      roughness: 0.5,
      metalness: 0,
      side: DoubleSide,
    });
  }
  return sharedPlayerStarMaterial;
}

function attachmentLeaf(mesh) {
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

function addFastRearWing(model, material, tag) {
  const wing = attachmentLeaf(new Mesh(tankFastRearWingGeometry(), material));
  wing.name = `FastRearWing_${tag}`;
  wing.position.set(0, 0.3, 1.0);
  model.add(wing);
}

function addPowerMuzzle(barrel, material, tag) {
  const muzzle = attachmentLeaf(new Mesh(tankPowerMuzzleGeometry(), material));
  muzzle.name = `PowerMuzzle_${tag}`;
  muzzle.position.set(0, -0.58, 0);
  barrel.add(muzzle);
}

function addArmorPlates(model, material, tag) {
  for (const side of [-0.84, 0.84]) {
    const skirt = attachmentLeaf(new Mesh(tankArmorSkirtGeometry(), material));
    skirt.name = `ArmorSkirt_${tag}_${side < 0 ? "L" : "R"}`;
    skirt.position.set(side, -0.15, 0);
    model.add(skirt);
  }
  const front = attachmentLeaf(new Mesh(tankArmorFrontPlateGeometry(), material));
  front.name = `ArmorFrontPlate_${tag}`;
  front.position.set(0, 0, -1.02);
  model.add(front);
}

function addBossLauncher(turret, material, tag) {
  const rack = attachmentLeaf(new Mesh(tankBossLauncherRackGeometry(), material));
  rack.name = `BossLauncherRack_${tag}`;
  rack.position.set(0, 0.34, 0.28);
  turret.add(rack);
  for (const side of [-0.22, 0.22]) {
    const tube = attachmentLeaf(new Mesh(tankBossLauncherTubeGeometry(), material));
    tube.name = `BossLauncherTube_${tag}_${side < 0 ? "L" : "R"}`;
    tube.rotation.x = Math.PI / 2;
    tube.position.set(side, 0.52, 0.05);
    turret.add(tube);
  }
}

function trackLoopPoint(travel) {
  let s = ((travel % TRACK_LOOP_LENGTH) + TRACK_LOOP_LENGTH) % TRACK_LOOP_LENGTH;
  if (s < TRACK_LOOP_STRAIGHT) {
    return { y: -TRACK_LOOP_RADIUS, z: -TRACK_LOOP_HALF + s, rot: 0 };
  }
  s -= TRACK_LOOP_STRAIGHT;
  if (s < TRACK_LOOP_ARC) {
    const a = s / TRACK_LOOP_RADIUS;
    return {
      y: -TRACK_LOOP_RADIUS * Math.cos(a),
      z: TRACK_LOOP_HALF + TRACK_LOOP_RADIUS * Math.sin(a),
      rot: -a,
    };
  }
  s -= TRACK_LOOP_ARC;
  if (s < TRACK_LOOP_STRAIGHT) {
    return { y: TRACK_LOOP_RADIUS, z: TRACK_LOOP_HALF - s, rot: Math.PI };
  }
  s -= TRACK_LOOP_STRAIGHT;
  const a = s / TRACK_LOOP_RADIUS;
  return {
    y: TRACK_LOOP_RADIUS * Math.cos(a),
    z: -TRACK_LOOP_HALF - TRACK_LOOP_RADIUS * Math.sin(a),
    rot: Math.PI - a,
  };
}

function smokePuffGeometry(size) {
  let geometry = TANK_GEOMETRIES.smoke.get(size);
  if (!geometry) {
    geometry = new SphereGeometry(size, 12);
    TANK_GEOMETRIES.smoke.set(size, geometry);
  }
  return geometry;
}

function makeSmoke(kind, tag) {
  const def = SMOKE_DEFS[kind];
  const group = new Group();
  group.name = `Smoke_${kind}_${tag}`;
  group.position.set(def.position[0], def.position[1], def.position[2]);
  const puffs = [];
  for (let i = 0; i < def.puffs; i += 1) {
    const size = def.baseSize + i * def.grow;
    const material = new MeshStandardMaterial({
      color: def.color,
      transparent: true,
      opacity: def.opacity * (1 - i / (def.puffs + 1)),
      roughness: 1,
      metalness: 0,
    });
    const puff = new Mesh(smokePuffGeometry(size), material);
    puff.name = `SmokePuff_${kind}_${tag}_${i}`;
    puff.castShadow = false;
    puff.receiveShadow = false;
    puff.position.set(Math.sin(i * 2.4) * 0.14, i * 0.16, Math.cos(i * 2.4) * 0.12);
    group.add(puff);
    puffs.push({ mesh: puff, baseX: puff.position.x, phase: i * 0.37 });
  }
  group.userData.smoke = { def, puffs, clock: Math.PI };
  return group;
}

function updateSmoke(group, dt) {
  const state = group.userData.smoke;
  if (!state) return;
  state.clock += dt * state.def.speed;
  const rise = state.def.rise;
  for (const puff of state.puffs) {
    const t = (state.clock + puff.phase) % rise;
    const f = t / rise;
    puff.mesh.position.y = t;
    puff.mesh.position.x = puff.baseX + Math.sin(state.clock * 3 + puff.phase * 7) * 0.05;
    const scale = 0.6 + f * 0.9;
    puff.mesh.scale.setScalar(scale);
    puff.mesh.material.opacity = state.def.opacity * (1 - f);
  }
}

let tankSeq = 0;

export function facingYaw(dx, dz) {
  return Math.atan2(-dx, -dz);
}

export function tankKindPalette(kind) {
  if (!TANK_KINDS.includes(kind)) {
    throw new Error(`unknown tank kind: ${kind}`);
  }
  const isClassic = CLASSIC_KIND_SET.has(kind);
  const elite = isClassic || kind === "boss" ? null : eliteDesignFor(kind, null);
  const isStageBoss = elite?.boss === true;
  const isFaction = isClassic || elite !== null;
  const baseRgb = isClassic ? CLASSIC_HULL_RGB[kind]
    : isStageBoss ? elite.typeRgb
    : elite ? ENEMY_HULL_RGB
    : KIND_RGB[kind];
  const typeRgb = isClassic ? CLASSIC_TYPE_RGB[kind] : elite?.typeRgb ?? null;
  return Object.freeze({
    hull: hexOf(baseRgb),
    turret: hexOf(darkened(baseRgb, isFaction ? 0.1 : 0.2)),
    track: hexOf(TRACK_RGB),
    accent: hexOf(typeRgb ?? lightened(baseRgb, 0.25)),
  });
}

export function createTankModel(kind) {
  if (!TANK_KINDS.includes(kind)) {
    throw new Error(`unknown tank kind: ${kind}`);
  }
  const isClassic = CLASSIC_KIND_SET.has(kind);
  const elite = isClassic || kind === "boss" ? null : eliteDesignFor(kind, tankClassicHullGeometry());
  const isStageBoss = elite?.boss === true;
  const isFaction = isClassic || elite !== null;
  const baseRgb = isClassic ? CLASSIC_HULL_RGB[kind]
    : isStageBoss ? elite.typeRgb
    : elite ? ENEMY_HULL_RGB
    : KIND_RGB[kind];
  const typeRgb = isClassic ? CLASSIC_TYPE_RGB[kind] : elite?.typeRgb ?? null;
  const profile = KIND_MODEL_PROFILES[kind];
  const isBoss = kind === "boss";
  const tag = ++tankSeq;
  const atlas = isFaction ? tankAtlasTexture() : null;

  const chassisMaterial = new MeshStandardMaterial({
    color: hexOf(baseRgb),
    map: atlas,
    roughness: isFaction ? 0.82 : 1.0,
    metalness: isFaction ? 0.06 : 0,
  });
  const turretMaterial = new MeshStandardMaterial({
    color: hexOf(darkened(baseRgb, isFaction ? 0.1 : 0.2)),
    map: atlas,
    roughness: isFaction ? 0.78 : 1.0,
    metalness: isFaction ? 0.08 : 0,
  });
  const trackMaterial = new MeshStandardMaterial({
    color: hexOf(TRACK_RGB),
    map: atlas,
    roughness: isFaction ? 0.9 : 1.0,
    metalness: isFaction ? 0.04 : 0,
  });
  if (isBoss) {
    const emission = hexOf(lightened(baseRgb, 0.5));
    chassisMaterial.emissive = emission;
    chassisMaterial.emissiveIntensity = 1.0;
    turretMaterial.emissive = emission;
    turretMaterial.emissiveIntensity = 1.0;
  }
  const materials = [chassisMaterial, turretMaterial, trackMaterial];
  if (isClassic) {
    materials.push(classicTypeMaterial(kind), classicHeadlampMaterial(), classicScorchMaterial());
    if (kind === "player") materials.push(playerStarMaterial());
  }
  const panelMaterial = isStageBoss
    ? new MeshStandardMaterial({
        color: hexOf(lightened(baseRgb, BOSS_PANEL_LIGHTEN)),
        map: atlas,
        roughness: 0.72,
        metalness: 0.08,
      })
    : null;
  if (elite) {
    materials.push(elite.weaponMaterial(), classicHeadlampMaterial(), classicScorchMaterial());
    if (panelMaterial) materials.push(panelMaterial);
  }

  const root = new Group();
  root.name = `Tank_${tag}`;
  const model = new Group();
  model.name = `Model_${tag}`;
  if (isClassic) model.scale.setScalar(CLASSIC_MODEL_SCALE[kind]);
  if (isStageBoss) model.scale.set(BOSS_MODEL_SCALE, elite.heightScale, BOSS_MODEL_SCALE);
  root.add(model);

  const chassis = new Mesh(
    elite ? elite.chassisGeometry() : isClassic ? tankClassicHullGeometry() : tankChassisGeometry(),
    chassisMaterial,
  );
  chassis.name = `Chassis_${tag}`;
  const chassisScale = isFaction ? [1, 1, 1] : profile.chassis;
  chassis.scale.set(chassisScale[0], chassisScale[1], chassisScale[2]);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  model.add(chassis);

  const trackGeometry = isFaction ? tankClassicTrackGeometry() : tankTrackGeometry();
  const trackSideX = isFaction ? 1.02 : TRACK_SIDE_X;
  const leftTrack = new Mesh(trackGeometry, trackMaterial);
  leftTrack.name = `LeftTrack_${tag}`;
  leftTrack.castShadow = true;
  leftTrack.receiveShadow = true;
  leftTrack.position.set(-trackSideX, TRACK_CENTER_Y, 0);
  const rightTrack = new Mesh(trackGeometry, trackMaterial);
  rightTrack.name = `RightTrack_${tag}`;
  rightTrack.castShadow = true;
  rightTrack.receiveShadow = true;
  rightTrack.position.set(trackSideX, TRACK_CENTER_Y, 0);
  model.add(leftTrack, rightTrack);

  const trackPadGeometry = tankTrackPadGeometry();
  const trackPads = [];
  const trackPadCount = isFaction ? CLASSIC_TRACK_PAD_COUNT : TRACK_PAD_COUNT;
  for (const side of [-trackSideX, trackSideX]) {
    for (let i = 0; i < trackPadCount; i += 1) {
      const pad = new Mesh(trackPadGeometry, trackMaterial);
      pad.name = `TrackPad_${tag}_${side < 0 ? "L" : "R"}_${i}`;
      pad.castShadow = false;
      pad.receiveShadow = false;
      model.add(pad);
      trackPads.push({ mesh: pad, side, phase: i / trackPadCount });
    }
  }
  let trackTravel = 0;
  function layoutTrackPads() {
    for (const pad of trackPads) {
      const point = trackLoopPoint(trackTravel + pad.phase * TRACK_LOOP_LENGTH);
      pad.mesh.position.set(pad.side, TRACK_CENTER_Y + point.y, point.z);
      pad.mesh.rotation.x = point.rot;
    }
  }
  layoutTrackPads();

  const turret = new Group();
  turret.name = `Turret_${tag}`;
  turret.position.set(0, elite ? 0 : 0.6, isClassic ? 0.18 : 0);
  model.add(turret);

  const turretBase = new Mesh(
    elite ? elite.turretGeometry()
      : isClassic ? tankClassicTurretGeometry(kind)
      : kind === "armor" ? tankArmorTurretGeometry() : tankTurretBaseGeometry(),
    turretMaterial,
  );
  turretBase.name = `TurretBase_${tag}`;
  const turretScale = isFaction ? [1, 1, 1] : profile.turret;
  turretBase.scale.set(turretScale[0], turretScale[1], turretScale[2]);
  turretBase.castShadow = true;
  turretBase.receiveShadow = true;
  const barrelHomeZ = elite ? 0 : isClassic ? -0.62 : BARREL_POSITION_Z;
  const barrel = new Mesh(
    elite ? elite.weaponGeometry() : isClassic ? tankClassicBarrelGeometry() : tankBarrelGeometry(),
    elite ? elite.weaponMaterial() : turretMaterial,
  );
  barrel.name = `Barrel_${tag}`;
  barrel.castShadow = true;
  barrel.receiveShadow = true;
  if (!elite) barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0, barrelHomeZ);
  if (kind === "power") barrel.scale.set(1.22, 1.26, 1.22);
  turret.add(turretBase, barrel);
  if (isClassic) {
    const details = attachmentLeaf(new Mesh(tankTypeDetailGeometry(), classicTypeMaterial(kind)));
    details.name = `TypeDetails_${tag}`;
    details.receiveShadow = false;
    model.add(details);
    const headlamps = attachmentLeaf(new Mesh(tankHeadlampGeometry(), classicHeadlampMaterial()));
    headlamps.name = `Headlamps_${tag}`;
    headlamps.receiveShadow = false;
    model.add(headlamps);
    if (kind === "player") {
      const star = attachmentLeaf(new Mesh(tankPlayerStarGeometry(), playerStarMaterial()));
      star.name = `PlayerStar_${tag}`;
      star.position.set(0, 0.865, 0.18);
      star.receiveShadow = false;
      model.add(star);
    }
    if (kind === "fast") {
      const fins = attachmentLeaf(new Mesh(tankFastFinGeometry(), chassisMaterial));
      fins.name = `FastRearFins_${tag}`;
      model.add(fins);
    }
    if (kind === "armor") {
      const shell = attachmentLeaf(new Mesh(tankArmorShellGeometry(), chassisMaterial));
      shell.name = `ArmorShell_${tag}`;
      model.add(shell);
    }
  } else if (elite) {
    if (elite.headlamps) {
      const headlamps = attachmentLeaf(new Mesh(tankHeadlampGeometry(), classicHeadlampMaterial()));
      headlamps.name = `Headlamps_${tag}`;
      headlamps.receiveShadow = false;
      model.add(headlamps);
    }
  } else {
    if (kind === "fast") addFastRearWing(model, chassisMaterial, tag);
    if (kind === "power") addPowerMuzzle(barrel, trackMaterial, tag);
    if (kind === "armor") addArmorPlates(model, turretMaterial, tag);
  }
  if (isBoss) addBossLauncher(turret, trackMaterial, tag);
  const eliteParts = elite
    ? attachEliteParts(elite, { kind, tag, root, model, turret, trackMaterial, panelMaterial })
    : null;

  if (!sharedBandMaterial) {
    sharedBandMaterial = new MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffd75e,
      emissiveIntensity: 1.5,
      roughness: 0.45,
      metalness: 0.1,
    });
  }
  const bandMaterial = sharedBandMaterial;
  materials.push(bandMaterial);

  const carrierBadge = new Group();
  carrierBadge.name = `CarrierBadge_${tag}`;
  const carrierBand = new Group();
  carrierBand.name = `CarrierBand_${tag}`;
  carrierBand.scale.set(chassisScale[0], chassisScale[1], chassisScale[2]);
  const bandMesh = new Mesh(tankCarrierBandGeometry(), bandMaterial);
  bandMesh.name = `CarrierBandMesh_${tag}`;
  bandMesh.castShadow = false;
  bandMesh.receiveShadow = false;
  carrierBand.add(bandMesh);
  carrierBadge.add(carrierBand);

  const carrierGlyph = new Group();
  carrierGlyph.name = `CarrierGlyph_${tag}`;
  carrierGlyph.position.set(0, 1.7, 0);
  carrierBadge.add(carrierGlyph);
  model.add(carrierBadge);
  setSubtreeVisible(carrierBadge, false);

  function makeScorchOverlay() {
    const overlay = attachmentLeaf(new Mesh(tankScorchCardGeometry(), classicScorchMaterial()));
    overlay.name = `ScorchOverlay_${tag}`;
    overlay.position.set(0, elite?.scorchY ?? 0.39, -0.02);
    overlay.receiveShadow = false;
    return overlay;
  }

  let scorchOverlay = null;
  if (isClassic) {
    scorchOverlay = makeScorchOverlay();
    scorchOverlay.visible = false;
    model.add(scorchOverlay);
  }

  const shootPoint = new Group();
  shootPoint.name = `ShootPoint_${tag}`;
  if (elite) shootPoint.position.set(0, ELITE_MUZZLE_Y / model.scale.y, -MUZZLE_Z / model.scale.z);
  else shootPoint.position.set(-barrel.position.x, -(MUZZLE_Z + barrelHomeZ), 0);
  barrel.add(shootPoint);

  let missileLaunchPoint = null;
  if (isBoss) {
    missileLaunchPoint = new Group();
    missileLaunchPoint.name = `MissileLaunchPoint_${tag}`;
    missileLaunchPoint.position.set(0, 0.5, 0);
    turretBase.add(missileLaunchPoint);
  }

  let smoke = null;
  let smokeKind = null;
  let hueOffset = 0;
  let hueClock = 0;
  let cycling = isBoss;
  let bossHueApplied = false;
  let frozen = false;
  let damageRatio = 0;
  let carrierType = null;
  let carrierClock = 0;
  let recoilClock = 0;
  let flashLevel = 0;
  let flashDecay = FLASH_DECAY_PER_SECOND;
  let kickClock = 0;
  let kickPitch = 0;
  let kickRoll = 0;
  let lastChassisColor = chassisMaterial.color;
  let lastTurretColor = turretMaterial.color;
  let lastTrackColor = trackMaterial.color;
  let lastEmissive = isBoss ? chassisMaterial.emissive : 0;
  let lastEmissiveIntensity = chassisMaterial.emissiveIntensity;
  let lastHealth = null;
  let lastMaxHealth = null;

  function setColors(chassisHex, turretHex, trackHex) {
    let changed = false;
    if (lastChassisColor !== chassisHex) {
      chassisMaterial.color = chassisHex;
      lastChassisColor = chassisHex;
      changed = true;
    }
    if (lastTurretColor !== turretHex) {
      turretMaterial.color = turretHex;
      lastTurretColor = turretHex;
      changed = true;
    }
    if (lastTrackColor !== trackHex) {
      trackMaterial.color = trackHex;
      lastTrackColor = trackHex;
      changed = true;
    }
    return changed;
  }

  function setPanelColor(hex) {
    if (!panelMaterial || panelMaterial.color === hex) return false;
    panelMaterial.color = hex;
    return true;
  }

  function setEmissive(emissiveHex, intensity) {
    let changed = false;
    if (lastEmissive !== emissiveHex) {
      chassisMaterial.emissive = emissiveHex;
      turretMaterial.emissive = emissiveHex;
      if (panelMaterial) panelMaterial.emissive = emissiveHex;
      lastEmissive = emissiveHex;
      changed = true;
    }
    if (lastEmissiveIntensity !== intensity) {
      chassisMaterial.emissiveIntensity = intensity;
      turretMaterial.emissiveIntensity = intensity;
      if (panelMaterial) panelMaterial.emissiveIntensity = intensity;
      lastEmissiveIntensity = intensity;
      changed = true;
    }
    return changed;
  }

  function removeSubtree(parent, node) {
    for (const child of [...node.children]) {
      removeSubtree(node, child);
    }
    parent.remove(node);
  }

  function setScorchVisible(next) {
    if (elite) {
      if (next === (scorchOverlay !== null)) return false;
      if (next) {
        scorchOverlay = makeScorchOverlay();
        model.add(scorchOverlay);
      } else {
        model.remove(scorchOverlay);
        scorchOverlay = null;
      }
      return true;
    }
    if (!scorchOverlay || scorchOverlay.visible === next) return false;
    scorchOverlay.visible = next;
    return true;
  }

  function setSmoke(nextKind) {
    if (smokeKind === nextKind) return false;
    if (smoke) {
      removeSubtree(root, smoke);
      smoke = null;
      smokeKind = null;
    }
    if (nextKind) {
      smoke = makeSmoke(nextKind, tag);
      if (isStageBoss) smoke.position.y += BOSS_SMOKE_LIFT;
      smokeKind = nextKind;
      root.add(smoke);
    }
    return true;
  }

  function resolveAppearance() {
    if (isBoss) {
      if (bossHueApplied) {
        const rgb = hsv(hueOffset, BOSS_HUE_SATURATION, BOSS_HUE_VALUE);
        const tinted = damageRatio > 0 ? darkened(rgb, damageRatio * BOSS_DAMAGE_DARKEN) : rgb;
        return {
          chassis: tinted,
          turret: tinted,
          track: tinted,
          emissiveRgb: lightened(tinted, 0.5),
          emissiveIntensity: 1.0,
        };
      }
      if (damageRatio > 0) {
        const damaged = damageColor(damageRatio);
        return {
          chassis: damaged,
          turret: damaged,
          track: damaged,
          emissiveRgb: lightened(baseRgb, 0.5),
          emissiveIntensity: 1.0,
        };
      }
      return {
        chassis: baseRgb,
        turret: darkened(baseRgb, 0.2),
        track: TRACK_RGB,
        emissiveRgb: lightened(baseRgb, 0.5),
        emissiveIntensity: 1.0,
      };
    }
    if (isFaction) {
      return {
        chassis: baseRgb,
        turret: darkened(baseRgb, 0.1),
        track: TRACK_RGB,
        emissiveRgb: HULL_GLOW_INTENSITY.has(baseRgb) ? baseRgb : null,
        emissiveIntensity: HULL_GLOW_INTENSITY.get(baseRgb) ?? 1.0,
      };
    }
    if (damageRatio > 0) {
      const damaged = damageColor(damageRatio);
      return {
        chassis: damaged,
        turret: damaged,
        track: damaged,
        emissiveRgb: null,
        emissiveIntensity: 1.0,
      };
    }
    return {
      chassis: baseRgb,
      turret: darkened(baseRgb, 0.2),
      track: TRACK_RGB,
      emissiveRgb: null,
      emissiveIntensity: 1.0,
    };
  }

  function applyAppearance() {
    const base = resolveAppearance();
    let chassisRgb = frozen ? mixRgb(base.chassis, FROST_RGB, FROST_BLEND) : base.chassis;
    if (frozen && isFaction && !isStageBoss && kind !== "player") chassisRgb = mixRgb(chassisRgb, typeRgb, 0.1);
    const turretRgb = frozen ? mixRgb(base.turret, FROST_RGB, FROST_BLEND) : base.turret;
    const trackRgb = frozen ? mixRgb(base.track, FROST_RGB, FROST_BLEND) : base.track;
    let colorChanged = setColors(hexOf(chassisRgb), hexOf(turretRgb), hexOf(trackRgb));
    if (panelMaterial) {
      const panelRgb = lightened(baseRgb, BOSS_PANEL_LIGHTEN);
      const tinted = frozen ? mixRgb(panelRgb, FROST_RGB, FROST_BLEND) : panelRgb;
      if (setPanelColor(hexOf(tinted))) colorChanged = true;
    }
    let emissiveHex = base.emissiveRgb ? hexOf(base.emissiveRgb) : 0;
    let emissiveIntensity = base.emissiveIntensity;
    if (frozen) {
      if (base.emissiveRgb) {
        emissiveHex = hexOf(mixRgb(base.emissiveRgb, FROST_RGB, 0.35));
        emissiveIntensity = BOSS_FROST_EMISSIVE_INTENSITY;
      } else {
        emissiveHex = FROST_EMISSIVE;
        emissiveIntensity = FROST_EMISSIVE_INTENSITY;
      }
    }
    if (flashLevel > 0) {
      emissiveHex = 0xffffff;
      emissiveIntensity = Math.max(emissiveIntensity, 0.4 + flashLevel * 2.0);
    }
    const emissiveChanged = setEmissive(emissiveHex, emissiveIntensity);
    return colorChanged || emissiveChanged;
  }

  function setDamage(health, maxHealth = 3) {
    if (health === lastHealth && maxHealth === lastMaxHealth) return false;
    lastHealth = health;
    lastMaxHealth = maxHealth;
    if (isFaction) {
      const healthFraction = Math.max(0, Math.min(1, health / Math.max(1, maxHealth)));
      damageRatio = 1 - healthFraction;
      const scorchChanged = setScorchVisible(healthFraction <= SCORCH_HEALTH_FRACTION + 1e-6);
      const smokeKind = healthFraction <= SMOKE_HEALTH_FRACTION + 1e-6 ? kind === "player" ? "black" : "damaged" : null;
      const smokeChanged = setSmoke(smokeKind);
      return scorchChanged || smokeChanged;
    }
    const ratio = Math.max(0, Math.min(1, 1 - health / Math.max(1, maxHealth)));
    damageRatio = ratio;
    if (isBoss && cycling) bossHueApplied = true;
    const colorChanged = applyAppearance();
    const smokeChanged = ratio <= 0 ? setSmoke(null) : ratio > 0.5 ? setSmoke("damaged") : false;
    return colorChanged || smokeChanged;
  }

  function setFrozen(next) {
    const target = Boolean(next);
    if (frozen === target) return false;
    frozen = target;
    return applyAppearance();
  }

  function advance(distance) {
    if (!Number.isFinite(distance) || distance === 0) return false;
    trackTravel += distance;
    layoutTrackPads();
    return true;
  }

  function recoil() {
    recoilClock = RECOIL_TIME;
    return true;
  }

  function flash(strength = 1, seconds = null) {
    if (!Number.isFinite(strength) || strength <= 0) return false;
    flashLevel = Math.max(flashLevel, Math.min(1.5, strength));
    flashDecay = Number.isFinite(seconds) && seconds > 0 ? flashLevel / seconds : FLASH_DECAY_PER_SECOND;
    applyAppearance();
    return true;
  }

  function applyKick(fraction) {
    if (fraction === 0) {
      model.rotation.x = 0;
      model.rotation.z = 0;
      return;
    }
    model.rotation.x = kickPitch * fraction;
    model.rotation.z = kickRoll * fraction;
  }

  function kick(dx, dz) {
    if (!Number.isFinite(dx) || !Number.isFinite(dz)) return false;
    const magnitude = Math.hypot(dx, dz);
    if (magnitude === 0) return false;
    const strength = Math.min(1, magnitude);
    kickPitch = (dz / magnitude) * 0.1 * strength;
    kickRoll = (-dx / magnitude) * 0.1 * strength;
    kickClock = KICK_TIME;
    applyKick(1);
    return true;
  }

  function setBossHueOffset(offset) {
    cycling = false;
    hueOffset = offset;
    if (isBoss) {
      bossHueApplied = true;
      applyAppearance();
    }
  }

  function sync(enemy) {
    return eliteParts ? eliteParts.sync(enemy) : false;
  }

  function setWeak(on) {
    return eliteParts ? eliteParts.setWeak(on) : false;
  }

  function setCycling(next) {
    cycling = Boolean(next) && isBoss;
  }

  function setCarrier(type) {
    const next = typeof type === "string" ? canonicalPickupType(type) : null;
    if (next === carrierType) return false;
    carrierType = next;
    setSubtreeVisible(carrierBadge, next !== null);
    if (next !== null) {
      for (const child of [...carrierGlyph.children]) carrierGlyph.remove(child);
      const glyph = createPickupGlyph(next, `${next}_${tag}`);
      glyph.scale.setScalar(0.8);
      carrierGlyph.add(glyph);
    }
    return true;
  }

  function hasCarrier() {
    return carrierType !== null;
  }

  function update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return false;
    let changed = false;
    if (smoke) {
      updateSmoke(smoke, dt);
      changed = true;
    }
    if (recoilClock > 0) {
      recoilClock = Math.max(0, recoilClock - dt);
      const t = 1 - recoilClock / RECOIL_TIME;
      barrel.position.z = barrelHomeZ + RECOIL_DEPTH * Math.sin(Math.PI * t);
      changed = true;
    }
    if (flashLevel > 0) {
      flashLevel = Math.max(0, flashLevel - dt * flashDecay);
      applyAppearance();
      changed = true;
    }
    if (kickClock > 0) {
      kickClock = Math.max(0, kickClock - dt);
      applyKick(kickClock / KICK_TIME);
      if (kickClock === 0) applyKick(0);
      changed = true;
    }
    if (carrierType !== null) {
      carrierClock += dt;
      carrierGlyph.rotation.y = carrierClock * 2.4;
      carrierGlyph.position.y = 1.7 + Math.sin(carrierClock * 2.2) * 0.06;
      changed = true;
    }
    if (!isBoss || !cycling || frozen) return changed;
    hueClock += dt;
    while (hueClock >= BOSS_HUE_INTERVAL) {
      hueClock -= BOSS_HUE_INTERVAL;
      hueOffset += BOSS_HUE_STEP;
      if (hueOffset > 1) hueOffset = 0;
      bossHueApplied = true;
      if (applyAppearance()) changed = true;
    }
    return changed;
  }

  function dispose() {
    if (root.parent) removeSubtree(root.parent, root);
  }

  applyAppearance();

  return {
    kind,
    root,
    model,
    turret,
    shootPoint,
    missileLaunchPoint,
    setDamage,
    setFrozen,
    sync,
    setWeak,
    setCarrier,
    hasCarrier,
    setBossHueOffset,
    setCycling,
    advance,
    recoil,
    flash,
    kick,
    update,
    hasSmoke: () => smoke !== null,
    isCycling: () => cycling,
    isFrozen: () => frozen,
    dispose,
    materials,
  };
}
