import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { ARENA_VIEW, COMPANIONS, CROWN } from "../../slice/tuning.mjs";
import { uv2BoxGeometry } from "../fx-cards.mjs";
import { enter, leave, shown, stow } from "../fx-park.mjs";
import { cappedCylinderGeometry, tubeGeometry } from "../tank-geometry.mjs";
import { FORECOURT_LOOK } from "./citadel.mjs";
import { COURTYARD_LOOK } from "./courtyard.mjs";
import { DESERT_LOOK } from "./desert.mjs";
import { PAINTS, turretOf } from "./paints.mjs";
import { ALLY_PAINT, isAllyKind, unitOf } from "./sides.mjs";
import { HARBOUR_LOOK, SIEGE_LOOK } from "./siege.mjs";
import { TRAIN_VIEW_KINDS, trainBuilds } from "./train-models.mjs";
import { UNIT_ROLE_COLORS, unitGeometry, unitModel } from "./unit-models.mjs";

const { hull: GOLD, accent: TEAL } = PAINTS[0];
const ENEMY_HULL = [0.28, 0.34, 0.44];
const TRACK_RGB = [0.12, 0.12, 0.13];
const DARK = [0.07, 0.07, 0.08];

const RECOIL_TIME = 0.18;
const RECOIL_DEPTH = 0.26;
const KICK_TIME = 0.22;
const KICK_STRENGTH = 0.09;
const KICK_DV = 1.6;
const FLIGHT_LOOK = Object.freeze({ spin: 15, pitch: 0.045, roll: 0.05, bob: 0.07, rate: 2.6 });
const RAMP_SHUT = -Math.PI / 2;
const RAMP_DOWN = 0.3;

function hex(hex) {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

function darkened(rgb, k) {
  return rgb.map((c) => c * (1 - k));
}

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

function mergeColored(parts) {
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
  const uv2s = new Float32Array(vertexCount * 2);
  const colors = new Float32Array(vertexCount * 3);
  const indices = new Uint32Array(indexCount);
  let vertexBase = 0;
  let indexBase = 0;
  for (const part of parts) {
    const geometry = part.geometry;
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    const uv = geometry.getAttribute("uv");
    const index = geometry.getIndex();
    const [r, g, b] = part.color;
    for (let i = 0; i < position.count; i += 1) {
      const source = i * 3;
      const rotated = rotatePoint(
        position.array[source] * (part.sx ?? 1),
        position.array[source + 1] * (part.sy ?? 1),
        position.array[source + 2] * (part.sz ?? 1),
        part.rx ?? 0,
        part.ry ?? 0,
        part.rz ?? 0,
      );
      const target = (vertexBase + i) * 3;
      positions[target] = rotated[0] + (part.x ?? 0);
      positions[target + 1] = rotated[1] + (part.y ?? 0);
      positions[target + 2] = rotated[2] + (part.z ?? 0);
      const rotatedNormal = rotatePoint(
        normal?.array[source] ?? 0,
        normal?.array[source + 1] ?? 1,
        normal?.array[source + 2] ?? 0,
        part.rx ?? 0,
        part.ry ?? 0,
        part.rz ?? 0,
      );
      const length = Math.hypot(rotatedNormal[0], rotatedNormal[1], rotatedNormal[2]) || 1;
      normals[target] = rotatedNormal[0] / length;
      normals[target + 1] = rotatedNormal[1] / length;
      normals[target + 2] = rotatedNormal[2] / length;
      const uvSource = i * 2;
      const uvTarget = (vertexBase + i) * 2;
      uvs[uvTarget] = uv?.array[uvSource] ?? 0;
      uvs[uvTarget + 1] = uv?.array[uvSource + 1] ?? 0;
      const colorTarget = (vertexBase + i) * 3;
      colors[colorTarget] = r;
      colors[colorTarget + 1] = g;
      colors[colorTarget + 2] = b;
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
  merged.setAttribute("uv2", new BufferAttribute(uv2s, 2));
  merged.setAttribute("color", new BufferAttribute(colors, 3));
  merged.setIndex(new BufferAttribute(indices, 1));
  return merged;
}

function box(w, h, d, extra = {}) {
  return { geometry: uv2BoxGeometry(w, h, d), ...extra };
}

function drum(rt, rb, h, segments, extra = {}) {
  return { geometry: cappedCylinderGeometry(rt, rb, h, segments), ...extra };
}

function tube(outer, inner, h, segments, extra = {}) {
  return { geometry: tubeGeometry(outer, inner, h, segments), ...extra };
}

function barrel(radius, length, x, y, z, extra = {}) {
  return drum(radius, radius, length, 10, { x, y, z, rx: -Math.PI / 2, ...extra });
}

function frustumGeometry(bottomY, topY, bottomRing, topRing) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let cx = 0;
  let cz = 0;
  for (const [x, z] of bottomRing) {
    cx += x;
    cz += z;
  }
  cx /= bottomRing.length;
  cz /= bottomRing.length;
  function emit(face, want) {
    const base = positions.length / 3;
    const [a, b, c] = face;
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let nx = ab[1] * ac[2] - ab[2] * ac[1];
    let ny = ab[2] * ac[0] - ab[0] * ac[2];
    let nz = ab[0] * ac[1] - ab[1] * ac[0];
    let flip = false;
    if (want) {
      flip = nx * want[0] + ny * want[1] + nz * want[2] < 0;
    } else {
      const mx = (a[0] + b[0] + c[0]) / 3 - cx;
      const mz = (a[2] + b[2] + c[2]) / 3 - cz;
      flip = nx * mx + nz * mz < 0;
    }
    const order = flip ? [a, ...face.slice(1).reverse()] : face;
    if (flip) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const length = Math.hypot(nx, ny, nz) || 1;
    for (const p of order) {
      positions.push(p[0], p[1], p[2]);
      normals.push(nx / length, ny / length, nz / length);
      uvs.push(0, 0);
    }
    for (let i = 1; i < order.length - 1; i += 1) indices.push(base, base + i, base + i + 1);
  }
  for (let i = 0; i < bottomRing.length; i += 1) {
    const j = (i + 1) % bottomRing.length;
    emit([
      [bottomRing[i][0], bottomY, bottomRing[i][1]],
      [bottomRing[j][0], bottomY, bottomRing[j][1]],
      [topRing[j][0], topY, topRing[j][1]],
      [topRing[i][0], topY, topRing[i][1]],
    ]);
  }
  for (let i = 0; i < topRing.length - 2; i += 1) {
    emit([[topRing[0][0], topY, topRing[0][1]], [topRing[i + 2][0], topY, topRing[i + 2][1]], [topRing[i + 1][0], topY, topRing[i + 1][1]]], [0, 1, 0]);
    emit([[bottomRing[0][0], bottomY, bottomRing[0][1]], [bottomRing[i + 1][0], bottomY, bottomRing[i + 1][1]], [bottomRing[i + 2][0], bottomY, bottomRing[i + 2][1]]], [0, -1, 0]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(new BufferAttribute(new Uint32Array(indices), 1));
  return geometry;
}

const HULL_BOTTOM = 0.26;
const HULL_TOP = 0.92;
const HULL_RING_B = [[-0.95, 1.05], [0.95, 1.05], [0.78, -1.08], [-0.78, -1.08]];
const HULL_RING_T = [[-0.9, 0.95], [0.9, 0.95], [0.85, -0.68], [-0.85, -0.68]];

function scaleParts(parts, s) {
  if (s === 1) return parts;
  return parts.map((part) => ({
    ...part,
    x: (part.x ?? 0) * s,
    y: (part.y ?? 0) * s,
    z: (part.z ?? 0) * s,
    sx: (part.sx ?? 1) * s,
    sy: (part.sy ?? 1) * s,
    sz: (part.sz ?? 1) * s,
  }));
}

function baseHull(c) {
  return [
    { geometry: frustumGeometry(HULL_BOTTOM, HULL_TOP, HULL_RING_B, HULL_RING_T), color: c.hull },
  ];
}

function fenders(c) {
  return [
    box(0.1, 0.08, 2.1, { x: -0.97, y: HULL_TOP - 0.02, z: 0.02, color: c.accent }),
    box(0.1, 0.08, 2.1, { x: 0.97, y: HULL_TOP - 0.02, z: 0.02, color: c.accent }),
  ];
}

function skirts() {
  return [
    box(0.28, 0.52, 1.95, { x: -1.08, y: 0.42, color: DARK }),
    box(0.28, 0.52, 1.95, { x: 1.08, y: 0.42, color: DARK }),
  ];
}

function frontPlate(c) {
  return [box(1.55, 0.42, 0.2, { y: 0.62, z: -1.06, rx: -0.35, color: c.accent })];
}

function roundTurret(c, radius, height) {
  return [drum(radius, radius, height, 10, { y: height / 2, color: c.turret })];
}

export function crownCorners() {
  const a = (CROWN.length / 2) * CROWN.turrets.inset;
  const b = (CROWN.width / 2) * CROWN.turrets.inset;
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([sa, sb]) => [sb * b, -sa * a]);
}

const BUILDS = {
  basic(c) {
    return {
      hull: [...baseHull(c), ...fenders(c), box(1.4, 0.08, 0.3, { y: HULL_TOP + 0.01, z: -0.72, color: c.accent })],
      turret: [...roundTurret(c, 0.6, 0.4), barrel(0.09, 1.5, 0, 0.3, -0.9, { color: c.turret }), drum(0.13, 0.13, 0.14, 10, { y: 0.3, z: -1.52, rx: -Math.PI / 2, color: DARK })],
      track: {},
      muzzle: { x: 0, y: 0.3, z: -1.6 },
      turretY: HULL_TOP,
    };
  },
  fast(c) {
    const hull = [
      ...baseHull(c),
      box(0.34, 0.14, 0.78, { x: -0.74, y: 0.82, z: 1.02, ry: -0.28, color: c.accent }),
      box(0.34, 0.14, 0.78, { x: 0.74, y: 0.82, z: 1.02, ry: 0.28, color: c.accent }),
      box(1.5, 0.06, 0.24, { y: HULL_TOP + 0.01, z: -0.6, color: c.accent }),
    ];
    return {
      hull,
      turret: [...roundTurret(c, 0.46, 0.32), barrel(0.07, 1.25, 0, 0.24, -0.78, { color: c.turret })],
      track: { x: 0.95, len: 2.0 },
      muzzle: { x: 0, y: 0.24, z: -1.42 },
      turretY: HULL_TOP,
    };
  },
  power(c) {
    return {
      hull: [...baseHull(c), ...fenders(c), box(1.7, 0.1, 0.4, { y: HULL_TOP + 0.02, z: 0.5, color: c.accent })],
      turret: [
        box(1.24, 0.42, 1.04, { y: 0.21, color: c.turret }),
        box(0.9, 0.1, 0.2, { y: 0.46, z: 0.3, color: c.accent }),
        barrel(0.12, 1.7, 0, 0.26, -1.0, { color: c.turret }),
        drum(0.2, 0.2, 0.3, 10, { y: 0.26, z: -1.78, rx: -Math.PI / 2, color: c.accent }),
      ],
      track: {},
      muzzle: { x: 0, y: 0.26, z: -1.9 },
      turretY: HULL_TOP,
    };
  },
  armor(c) {
    return {
      hull: [...baseHull(c), ...skirts(), ...frontPlate(c), box(1.4, 0.08, 0.9, { y: HULL_TOP + 0.01, z: 0.5, color: c.accent })],
      turret: [box(1.3, 0.46, 1.1, { y: 0.23, color: c.turret }), barrel(0.1, 1.3, 0, 0.26, -0.85, { color: c.turret })],
      track: {},
      muzzle: { x: 0, y: 0.26, z: -1.52 },
      turretY: HULL_TOP,
    };
  },
  mortar(c) {
    return {
      hull: [
        box(1.8, 0.12, 2.05, { y: 0.34, color: c.hull }),
        box(0.26, 0.58, 2.05, { x: -0.77, y: 0.62, color: c.hull }),
        box(0.26, 0.58, 2.05, { x: 0.77, y: 0.62, color: c.hull }),
        box(1.8, 0.58, 0.24, { y: 0.62, z: -0.91, color: c.hull }),
        box(1.8, 0.58, 0.24, { y: 0.62, z: 0.91, color: c.hull }),
        box(1.7, 0.07, 0.14, { y: 0.93, z: -0.91, color: c.accent }),
        box(1.7, 0.07, 0.14, { y: 0.93, z: 0.91, color: c.accent }),
        box(0.2, 0.16, 0.9, { x: -1.05, y: 0.5, z: 0.75, ry: -0.7, color: DARK }),
        box(0.2, 0.16, 0.9, { x: 1.05, y: 0.5, z: 0.75, ry: 0.7, color: DARK }),
      ],
      turret: [
        drum(0.58, 0.68, 0.28, 12, { y: 0.14, color: c.turret }),
        tube(0.72, 0.46, 0.9, 16, { y: 0.72, color: c.accent }),
        tube(0.8, 0.46, 0.16, 16, { y: 1.14, color: c.accent }),
        drum(0.46, 0.46, 0.08, 16, { y: 0.58, color: DARK }),
      ],
      track: {},
      muzzle: { x: 0, y: 1.24, z: 0 },
      turretY: 0.94,
    };
  },
  rail(c) {
    return {
      hull: [...baseHull(c), ...fenders(c)],
      turret: [
        box(0.98, 0.36, 0.98, { y: 0.18, z: -0.05, color: c.turret }),
        box(0.86, 0.36, 0.56, { y: 0.42, z: -0.28, color: c.turret }),
        box(0.18, 0.22, 3.1, { x: -0.28, y: 0.42, z: -1.7, color: c.turret }),
        box(0.18, 0.22, 3.1, { x: 0.28, y: 0.42, z: -1.7, color: c.turret }),
        box(0.28, 0.3, 0.24, { x: -0.3, y: 0.42, z: -3.2, color: c.accent }),
        box(0.28, 0.3, 0.24, { x: 0.3, y: 0.42, z: -3.2, color: c.accent }),
        box(0.3, 0.1, 1.1, { y: 0.62, z: -0.55, color: c.accent }),
      ],
      track: {},
      muzzle: { x: 0, y: 0.45, z: -3.3 },
      turretY: HULL_TOP,
    };
  },
  bulwark(c) {
    return {
      hull: [
        ...baseHull(c),
        box(2.6, 0.78, 0.3, { y: 0.62, z: -1.3, color: c.accent }),
        box(0.62, 0.78, 0.26, { x: -1.55, y: 0.62, z: -1.14, ry: 0.6, color: c.accent }),
        box(0.62, 0.78, 0.26, { x: 1.55, y: 0.62, z: -1.14, ry: -0.6, color: c.accent }),
        box(2.62, 0.1, 0.34, { y: 1.05, z: -1.3, color: hex(0xffe2a8) }),
        box(0.64, 0.1, 0.3, { x: -1.55, y: 1.05, z: -1.14, ry: 0.6, color: hex(0xffe2a8) }),
        box(0.64, 0.1, 0.3, { x: 1.55, y: 1.05, z: -1.14, ry: -0.6, color: hex(0xffe2a8) }),
        box(1.4, 0.12, 0.82, { y: HULL_TOP + 0.02, z: 0.72, color: hex(0xff6a1a) }),
        box(1.55, 0.14, 0.14, { y: HULL_TOP + 0.04, z: 0.32, color: DARK }),
        box(1.55, 0.14, 0.14, { y: HULL_TOP + 0.04, z: 1.12, color: DARK }),
      ],
      turret: [drum(0.54, 0.54, 0.38, 8, { y: 0.19, z: -0.15, color: c.turret }), barrel(0.16, 1.15, 0, 0.3, -0.95, { color: c.turret })],
      track: { x: 1.12, w: 0.5 },
      muzzle: { x: 0, y: 0.3, z: -1.55 },
      turretY: HULL_TOP,
    };
  },
  sapper(c) {
    return {
      hull: [
        ...baseHull(c),
        box(2.1, 0.68, 0.14, { y: 0.5, z: -1.24, rx: -0.42, color: c.accent }),
        box(0.16, 0.16, 0.7, { x: -0.82, y: 0.62, z: -1.02, rx: -0.3, color: DARK }),
        box(0.16, 0.16, 0.7, { x: 0.82, y: 0.62, z: -1.02, rx: -0.3, color: DARK }),
        box(1.2, 0.5, 0.5, { y: 1.02, z: 0.78, color: c.accent }),
        drum(0.08, 0.08, 0.42, 8, { x: -0.4, y: 1.32, z: 0.78, color: hex(0xffe2a8) }),
        drum(0.08, 0.08, 0.42, 8, { x: 0, y: 1.32, z: 0.78, color: hex(0xffe2a8) }),
        drum(0.08, 0.08, 0.42, 8, { x: 0.4, y: 1.32, z: 0.78, color: hex(0xffe2a8) }),
      ],
      turret: [...roundTurret(c, 0.5, 0.36), barrel(0.11, 0.95, 0, 0.28, -0.7, { color: c.turret })],
      track: {},
      muzzle: { x: 0, y: 0.28, z: -1.2 },
      turretY: HULL_TOP,
    };
  },
  aegis(c) {
    return {
      hull: [
        ...baseHull(c),
        ...fenders(c),
        box(0.24, 0.2, 1.4, { x: -0.93, y: 0.8, color: c.accent }),
        box(0.24, 0.2, 1.4, { x: 0.93, y: 0.8, color: c.accent }),
      ],
      turret: [
        ...roundTurret(c, 0.6, 0.36),
        barrel(0.06, 0.7, 0, 0.2, -0.85, { color: c.turret }),
        drum(0.15, 0.15, 0.36, 8, { y: 0.5, color: DARK }),
        tube(0.74, 0.6, 0.12, 20, { y: 0.74, color: c.accent }),
        box(1.24, 0.06, 0.07, { y: 0.7, color: DARK }),
        box(0.07, 0.06, 1.24, { y: 0.7, color: DARK }),
        drum(0.18, 0.18, 0.24, 10, { y: 0.8, color: hex(0xffe2a8) }),
      ],
      track: {},
      muzzle: { x: 0, y: 0.2, z: -1.3 },
      turretY: HULL_TOP,
    };
  },
  ram(c) {
    const at = [[-0.27, -0.02], [0.27, -0.02], [-0.27, 0.5], [0.27, 0.5]];
    return {
      hull: [
        ...baseHull(c),
        box(1.05, 0.5, 0.18, { x: -0.5, y: 0.44, z: -1.3, ry: 0.3, color: c.accent }),
        box(1.05, 0.5, 0.18, { x: 0.5, y: 0.44, z: -1.3, ry: -0.3, color: c.accent }),
        box(0.16, 0.54, 0.22, { x: -0.5, y: 0.44, z: -1.3, ry: 0.3, color: DARK }),
        box(0.16, 0.54, 0.22, { x: 0.5, y: 0.44, z: -1.3, ry: -0.3, color: DARK }),
      ],
      turret: [
        ...at.map(([x, z]) => drum(0.22, 0.22, 0.54, 10, { x, y: 0.27, z, color: c.accent })),
        box(1.02, 0.12, 0.1, { y: 0.3, z: 0.24, color: DARK }),
        drum(0.1, 0.1, 0.2, 8, { y: 0.64, z: 0.24, color: hex(0xffe2a8) }),
      ],
      track: { x: 0.95, len: 2.0 },
      muzzle: { x: 0, y: 0.24, z: -1.2 },
      turretY: HULL_TOP,
    };
  },
  mender(c) {
    return {
      hull: [
        ...baseHull(c),
        box(0.3, 0.3, 0.9, { x: -0.64, y: 1.06, z: 0.54, color: c.accent }),
        box(0.3, 0.3, 0.9, { x: 0.64, y: 1.06, z: 0.54, color: c.accent }),
      ],
      turret: [
        box(0.74, 0.34, 0.74, { y: 0.17, color: c.turret }),
        box(0.66, 0.05, 0.66, { y: 0.37, color: hex(0xffe2a8) }),
        box(0.5, 0.05, 0.17, { y: 0.41, color: c.accent }),
        box(0.17, 0.05, 0.5, { y: 0.41, color: c.accent }),
        barrel(0.05, 0.7, 0, 0.2, -0.66, { color: c.turret }),
        box(0.13, 0.9, 0.13, { x: 0.5, y: 0.6, z: 0.36, rx: 0.4, color: c.accent }),
        box(0.13, 0.13, 1.1, { x: 0.46, y: 1.08, z: 0.06, rx: 0.2, color: c.accent }),
      ],
      track: {},
      muzzle: { x: 0, y: 0.2, z: -1 },
      turretY: HULL_TOP,
    };
  },
  vanguard(c) {
    return {
      hull: [
        ...baseHull(c),
        box(1.7, 0.07, 0.22, { y: HULL_TOP + 0.01, z: -0.5, color: c.accent }),
        box(0.4, 0.06, 0.32, { y: HULL_TOP + 0.03, z: 0.2, color: c.accent }),
      ],
      turret: [...roundTurret(c, 0.6, 0.4), barrel(0.09, 1.55, 0, 0.3, -0.95, { color: c.turret }), drum(0.12, 0.12, 0.16, 10, { y: 0.3, z: -1.6, rx: -Math.PI / 2, color: c.accent })],
      track: {},
      muzzle: { x: 0, y: 0.3, z: -1.72 },
      turretY: HULL_TOP,
    };
  },
  scout(c) {
    return {
      hull: [
        ...baseHull(c),
        box(1.5, 0.06, 0.2, { y: HULL_TOP + 0.01, z: -0.55, color: c.accent }),
        drum(0.03, 0.03, 1.1, 6, { x: 0.72, y: 1.4, z: 0.85, color: DARK }),
        box(0.2, 0.1, 0.3, { x: 0.72, y: 1.0, z: 0.85, color: c.accent }),
      ],
      turret: [...roundTurret(c, 0.48, 0.34), barrel(0.08, 1.35, 0, 0.26, -0.85, { color: c.turret })],
      track: { x: 0.95, len: 2.05 },
      muzzle: { x: 0, y: 0.26, z: -1.55 },
      turretY: HULL_TOP,
    };
  },
  courtyardConvoy() {
    const wood = [0.42, 0.27, 0.14];
    const canvas = COURTYARD_LOOK.plaster[2];
    const lamp = [1, 0.72, 0.32];
    const wheel = (z) => drum(0.28, 0.28, 0.18, 12, { y: 0.28, z, rz: Math.PI / 2, color: DARK });
    return {
      hull: [
        box(1.58, 0.34, 2.18, { y: 0.62, color: GOLD }),
        box(1.76, 0.16, 2.34, { y: 0.84, color: wood }),
        box(1.5, 0.28, 0.22, { y: 0.74, z: -1.1, rx: -0.16, color: TEAL }),
        box(0.28, 0.22, 0.1, { x: -0.54, y: 0.8, z: -1.18, color: lamp }),
        box(0.28, 0.22, 0.1, { x: 0.54, y: 0.8, z: -1.18, color: lamp }),
        box(0.2, 0.42, 0.72, { x: -0.68, y: 1.08, z: 0.78, color: wood }),
        box(0.2, 0.42, 0.72, { x: 0.68, y: 1.08, z: 0.78, color: wood }),
      ],
      turret: [
        box(1.34, 0.56, 1.42, { y: 0.28, z: 0.16, color: canvas }),
        box(1.46, 0.12, 1.54, { y: 0.62, z: 0.16, color: COURTYARD_LOOK.roof[0] }),
        box(0.14, 0.42, 1.46, { x: -0.66, y: 0.32, z: 0.16, color: wood }),
        box(0.14, 0.42, 1.46, { x: 0.66, y: 0.32, z: 0.16, color: wood }),
      ],
      sides: [
        box(0.18, 0.14, 2.05, { y: 0.28, color: wood }),
        wheel(-0.72),
        wheel(0),
        wheel(0.72),
      ],
      track: { x: 0.94, h: 0.56, len: 2.1 },
      muzzle: { x: 0, y: 0.3, z: -1.2 },
      turretY: 0.88,
    };
  },
  strongpoint(c) {
    const bottom = [[-1.25, 1.1], [1.25, 1.1], [1.25, -1.1], [-1.25, -1.1]];
    const top = bottom.map(([x, z]) => [x * 0.82, z * 0.8]);
    return {
      hull: [
        { geometry: frustumGeometry(0, 1.15, bottom, top), color: c.hull },
        box(2.25, 0.14, 1.95, { y: 1.22, color: DESERT_LOOK.roof }),
        box(1.3, 0.16, 0.14, { y: 0.82, z: -0.95, rx: -0.12, color: DESERT_LOOK.slit }),
        box(1, 0.9, 0.08, { y: 0.47, z: 1.07, color: DESERT_LOOK.slit }),
        box(0.78, 0.74, 0.1, { y: 0.42, z: 1.1, color: c.accent }),
      ],
      turret: [box(0.38, 0.22, 0.24, { z: -0.86, color: DESERT_LOOK.roof }), barrel(0.09, 0.8, 0, 0, -1.2, { color: DARK })],
      sides: [
        box(0.5, 0.42, 2.1, { color: DESERT_LOOK.berm }),
        box(0.36, 0.2, 1.7, { y: 0.28, color: DESERT_LOOK.palette.sandbag }),
      ],
      track: { x: 1.45, h: 0.42, len: 2.1 },
      muzzle: { x: 0, y: 0, z: -1.62 },
      turretY: 0.82,
    };
  },
  winch(c) {
    const F = FORECOURT_LOOK;
    const bottom = [[-1.3, 1.15], [1.3, 1.15], [1.3, -1.15], [-1.3, -1.15]];
    const top = bottom.map(([x, z]) => [x * 0.9, z * 0.88]);
    return {
      hull: [
        { geometry: frustumGeometry(0, 1.3, bottom, top), color: c.hull },
        box(2.5, 0.16, 2.2, { y: 1.38, color: F.lintel }),
        box(2.1, 0.9, 0.12, { y: 0.55, z: -1.08, color: F.palette.steel }),
        box(1.9, 0.08, 0.16, { y: 0.98, z: -1.12, color: F.rail }),
        box(0.9, 0.86, 0.08, { y: 0.45, z: 1.1, color: c.accent }),
      ],
      turret: [
        drum(0.34, 0.34, 1.7, 14, { y: 0.34, rz: Math.PI / 2, color: F.rail }),
        drum(0.4, 0.4, 0.1, 14, { x: -0.86, y: 0.34, rz: Math.PI / 2, color: F.post }),
        drum(0.4, 0.4, 0.1, 14, { x: 0.86, y: 0.34, rz: Math.PI / 2, color: F.post }),
        box(0.08, 0.08, 1.4, { y: 0.2, z: -0.75, color: DARK }),
      ],
      sides: [
        box(0.44, 1.1, 2.3, { y: 0.1, color: F.pillar }),
        box(0.5, 0.14, 2.36, { y: 0.68, color: F.pillarTop }),
      ],
      track: { x: 1.5, h: 0.42, len: 2.3 },
      muzzle: { x: 0, y: 0.34, z: -1.5 },
      turretY: 1.46,
    };
  },
  convoy(c, look) {
    if (look === "courtyard") return BUILDS.courtyardConvoy();
    const H = HARBOUR_LOOK;
    const bottom = [[-0.85, 1.3], [0.85, 1.3], [0.85, -1.3], [-0.85, -1.3]];
    const top = [[-0.72, 1.2], [0.72, 1.2], [0.72, -0.3], [-0.72, -0.3]];
    return {
      hull: [
        box(1.8, 0.22, 2.7, { y: 0.48, color: H.plankDark }),
        { geometry: frustumGeometry(0.59, 1.55, bottom.map(([x, z]) => [x, z > 0 ? z : -0.3]), top), color: c.hull },
        box(1.5, 0.08, 1.6, { y: 1.59, z: 0.45, color: c.accent }),
        box(1.6, 0.8, 0.9, { y: 0.99, z: -0.85, color: H.plank }),
        box(1.3, 0.3, 0.06, { y: 1.15, z: -1.31, color: H.lantern }),
        box(1.7, 0.1, 0.1, { y: 0.66, z: -1.4, color: DARK }),
      ],
      turret: [box(0.5, 0.36, 0.5, { y: 0.18, color: H.plankDark }), box(0.2, 0.2, 0.2, { y: 0.46, color: H.lantern })],
      sides: [
        drum(0.42, 0.42, 0.22, 14, { z: -0.85, rz: Math.PI / 2, color: TRACK_RGB }),
        drum(0.42, 0.42, 0.22, 14, { z: 0.85, rz: Math.PI / 2, color: TRACK_RGB }),
        drum(0.16, 0.16, 0.26, 8, { z: -0.85, rz: Math.PI / 2, color: H.band }),
        drum(0.16, 0.16, 0.26, 8, { z: 0.85, rz: Math.PI / 2, color: H.band }),
      ],
      track: { x: 0.98, h: 0.84, len: 2.6 },
      muzzle: { x: 0, y: 0.3, z: -0.4 },
      turretY: 1.55,
      turretZ: 0.9,
    };
  },
  hauler(c) {
    return BUILDS.convoy(c, "harbour");
  },
  battery(c) {
    const S = SIEGE_LOOK;
    const bottom = [[-1.35, 1.2], [1.35, 1.2], [1.35, -1.2], [-1.35, -1.2]];
    const top = bottom.map(([x, z]) => [x * 0.86, z * 0.86]);
    return {
      hull: [
        { geometry: frustumGeometry(0, 0.7, bottom, top), color: c.hull },
        box(2.4, 0.1, 2.1, { y: 0.74, color: S.keepTop }),
        box(2.5, 0.5, 0.36, { y: 0.95, z: -1.06, color: S.rubble }),
        box(0.3, 0.42, 0.3, { x: -1.05, y: 1.4, z: -1.06, color: S.keep }),
        box(0.3, 0.42, 0.3, { x: 1.05, y: 1.4, z: -1.06, color: S.keep }),
        box(0.7, 0.5, 0.5, { x: 0.7, y: 1.0, z: 0.8, color: S.post }),
        drum(0.16, 0.16, 0.08, 8, { x: -0.75, y: 0.82, z: 0.8, color: S.ember }),
        box(0.9, 0.06, 0.6, { y: 1.22, z: 0.8, x: 0.7, color: c.accent }),
      ],
      turret: [
        drum(0.42, 0.42, 0.7, 12, { y: 0.1, rz: Math.PI / 2, color: S.post }),
        drum(0.3, 0.22, 2.3, 12, { y: 0.16, z: -1.1, rx: -Math.PI / 2 + 0.16, color: DARK }),
        drum(0.34, 0.34, 0.16, 12, { y: 0.34, z: -2.2, rx: -Math.PI / 2 + 0.16, color: S.ruinTop }),
      ],
      sides: [
        drum(0.62, 0.62, 0.16, 16, { y: 0.1, rz: Math.PI / 2, color: S.post }),
        drum(0.2, 0.2, 0.22, 8, { y: 0.1, rz: Math.PI / 2, color: S.ruinTop }),
      ],
      track: { x: 1.05, h: 1.24, len: 2.3 },
      muzzle: { x: 0, y: 0.5, z: -2.35 },
      turretY: 1.0,
    };
  },
  gunboat(c) {
    const H = HARBOUR_LOOK;
    const keel = [[-0.98, 2.3], [0.98, 2.3], [0.98, -1.7], [0, -2.6], [-0.98, -1.7]];
    const deck = [[-1, 2.5], [1, 2.5], [1, -1.8], [0, -2.75], [-1, -1.8]];
    return {
      hull: [
        { geometry: frustumGeometry(-0.35, 0.55, keel.map(([x, z]) => [x * 0.7, z * 0.94]), deck), color: c.hull },
        { geometry: frustumGeometry(0.55, 0.62, deck, deck.map(([x, z]) => [x * 0.96, z * 0.97])), color: H.plankDark },
        box(1.94, 0.08, 4.4, { y: 0.24, z: -0.1, color: c.accent }),
        box(1.2, 0.85, 1.4, { y: 1.04, z: 1.1, color: H.tower }),
        box(1.3, 0.1, 1.5, { y: 1.5, z: 1.1, color: H.band }),
        box(1.0, 0.22, 0.06, { y: 1.18, z: 0.39, color: H.lantern }),
        drum(0.16, 0.2, 0.9, 10, { y: 1.95, z: 1.5, color: DARK }),
        box(0.06, 1.6, 0.06, { y: 2.2, z: 0.75, color: H.post }),
      ],
      turret: [
        drum(0.5, 0.56, 0.36, 12, { y: 0.18, color: c.turret }),
        drum(0.2, 0.17, 1.3, 10, { y: 0.42, z: -0.55, rx: -Math.PI / 2 + 0.5, color: DARK }),
      ],
      sides: [
        box(0.08, 0.16, 4.2, { y: 0.06, z: -0.1, color: H.bollard }),
        box(0.12, 0.12, 0.5, { y: 0.16, z: 1.6, color: H.band }),
        box(0.12, 0.12, 0.5, { y: 0.16, z: -1.2, color: H.band }),
      ],
      track: { x: 0.98, h: 1.12, len: 4.6 },
      muzzle: { x: 0, y: 0.9, z: -1.1 },
      turretY: 0.62,
      turretZ: -1.15,
    };
  },
  warden(c) {
    const lowB = [[-0.66, 1.4], [0.66, 1.4], [0.66, -1.24], [-0.66, -1.24]];
    const lowT = [[-0.7, 1.36], [0.7, 1.36], [0.7, -1.12], [-0.7, -1.12]];
    const caseB = [[-0.96, 1.06], [0.96, 1.06], [0.96, -1.02], [-0.96, -1.02]];
    const caseT = [[-0.76, 0.9], [0.76, 0.9], [0.76, -0.36], [-0.76, -0.36]];
    const slats = [0, 1, 2, 3].map((k) => box(1.2, 0.05, 0.08, { y: 0.74 + k * 0.09, z: 1.42, color: c.accent }));
    return {
      hull: [
        { geometry: frustumGeometry(0.24, 0.64, lowB, lowT), color: c.hull },
        { geometry: frustumGeometry(0.62, 1.22, caseB, caseT), color: c.turret },
        box(1.3, 0.44, 0.08, { y: 0.86, z: 1.37, color: DARK }),
        ...slats,
        box(2.3, 0.6, 0.16, { y: 0.44, z: -1.66, rx: 0.2, color: c.blade }),
        box(2.32, 0.09, 0.18, { y: 0.72, z: -1.72, rx: 0.2, color: c.accent }),
        box(0.12, 0.12, 0.62, { x: -0.62, y: 0.42, z: -1.3, color: DARK }),
        box(0.12, 0.12, 0.62, { x: 0.62, y: 0.42, z: -1.3, color: DARK }),
        drum(0.22, 0.24, 0.14, 10, { x: 0.38, y: 1.28, z: 0.36, color: c.hull }),
        box(1.6, 0.07, 0.5, { y: 1.24, z: 0.6, color: c.accent }),
      ],
      turret: [
        box(0.66, 0.5, 0.42, { color: c.turret }),
        barrel(0.13, 1.9, 0, 0, -1.1, { color: c.turret }),
        drum(0.19, 0.19, 0.26, 10, { z: -2.06, rx: -Math.PI / 2, color: DARK }),
      ],
      track: { x: 0.84, w: 0.4, h: 0.62, len: 2.8 },
      muzzle: { x: 0, y: 0, z: -2.2 },
      turretY: 0.92,
      turretZ: -0.86,
    };
  },
  marshal(c) {
    const lowB = [[-1.04, 1.52], [1.04, 1.52], [1.04, -1.5], [-1.04, -1.5]];
    const lowT = [[-1.1, 1.46], [1.1, 1.46], [1.1, -1.3], [-1.1, -1.3]];
    const deckB = [[-0.98, 1.36], [0.98, 1.36], [0.98, -1.04], [-0.98, -1.04]];
    const deckT = [[-0.9, 1.3], [0.9, 1.3], [0.9, -0.82], [-0.9, -0.82]];
    const rails = [-1, 1].flatMap((s) => [
      box(0.08, 0.1, 1.24, { x: s * 0.36, y: 0.94, z: 0.74, color: DARK }),
      box(0.08, 0.1, 1.24, { x: s * 0.9, y: 0.94, z: 0.74, color: DARK }),
      box(0.62, 0.06, 0.1, { x: s * 0.63, y: 0.92, z: 0.16, color: c.accent }),
    ]);
    return {
      hull: [
        { geometry: frustumGeometry(0.22, 0.6, lowB, lowT), color: c.hull },
        { geometry: frustumGeometry(0.58, 0.9, deckB, deckT), color: c.turret },
        box(2.06, 0.42, 0.14, { y: 0.5, z: -1.52, rx: -0.55, color: c.blade }),
        box(2.1, 0.07, 0.16, { y: 0.7, z: -1.42, rx: -0.55, color: c.accent }),
        ...rails,
        box(0.09, 1.3, 0.09, { y: 1.5, z: -0.12, color: DARK }),
        box(0.7, 0.05, 0.05, { y: 1.96, z: -0.12, color: DARK }),
        drum(0.34, 0.26, 0.08, 12, { y: 2.18, z: -0.12, rx: -0.35, color: c.turret }),
        drum(0.06, 0.06, 0.24, 6, { y: 2.3, z: -0.2, color: c.accent }),
        box(1.86, 0.06, 0.1, { y: 0.92, z: 1.36, color: c.accent }),
      ],
      turret: [
        box(0.78, 0.36, 0.72, { color: c.turret }),
        box(0.62, 0.08, 0.5, { y: 0.2, z: 0.06, color: c.hull }),
        barrel(0.11, 1.5, 0, 0.02, -0.98, { color: c.turret }),
        drum(0.16, 0.16, 0.2, 10, { z: -1.78, rx: -Math.PI / 2, color: DARK }),
      ],
      track: { x: 1.14, w: 0.44, h: 0.62, len: 3.14 },
      muzzle: { x: 0, y: 0.02, z: -1.9 },
      turretY: 1.06,
      turretZ: -0.5,
    };
  },
  crown(c) {
    const deckB = [[-2.0, 2.6], [2.0, 2.6], [2.0, -2.6], [-2.0, -2.6]];
    const deckT = [[-1.86, 2.44], [1.86, 2.44], [1.86, -2.36], [-1.86, -2.36]];
    const keepB = [[-1.32, 1.6], [1.32, 1.6], [1.32, -1.5], [-1.32, -1.5]];
    const keepT = [[-1.08, 1.34], [1.08, 1.34], [1.08, -1.12], [-1.08, -1.12]];
    const merlons = [];
    for (let k = 0; k < 4; k += 1) {
      const z = -1.0 + k * 0.66;
      merlons.push(box(0.26, 0.24, 0.34, { x: -1.0, y: 1.82, z, color: c.turret }));
      merlons.push(box(0.26, 0.24, 0.34, { x: 1.0, y: 1.82, z, color: c.turret }));
    }
    const bases = crownCorners().map(([x, z]) => drum(0.5, 0.56, 0.22, 12, { x, y: 1.1, z, color: DARK }));
    return {
      hull: [
        { geometry: frustumGeometry(0.3, 1.0, deckB, deckT), color: c.hull },
        { geometry: frustumGeometry(0.98, 1.7, keepB, keepT), color: c.turret },
        ...merlons,
        box(3.9, 0.12, 0.2, { y: 1.02, z: -2.42, color: c.accent }),
        box(3.9, 0.12, 0.2, { y: 1.02, z: 2.48, color: c.accent }),
        box(1.5, 0.62, 0.16, { y: 1.34, z: 1.56, color: DARK }),
        box(1.7, 0.08, 0.2, { y: 1.7, z: 1.5, color: c.accent }),
        box(2.6, 0.5, 0.22, { y: 0.62, z: -2.68, rx: 0.25, color: c.blade }),
        ...bases,
      ],
      turret: [
        drum(0.78, 0.86, 0.46, 14, { color: c.turret }),
        box(0.9, 0.2, 0.7, { y: 0.32, z: 0.1, color: c.hull }),
        box(0.12, 0.16, 2.5, { x: -0.22, y: 0.12, z: -1.6, color: DARK }),
        box(0.12, 0.16, 2.5, { x: 0.22, y: 0.12, z: -1.6, color: DARK }),
        box(0.56, 0.06, 0.3, { y: 0.24, z: -2.7, color: c.accent }),
        drum(0.14, 0.14, 0.26, 10, { y: 0.12, z: -2.84, rx: -Math.PI / 2, color: c.accent }),
      ],
      track: { x: 2.16, w: 0.62, h: 0.84, len: 5.0 },
      muzzle: { x: 0, y: 0.12, z: -2.9 },
      turretY: 1.72,
      turretZ: 0.1,
    };
  },
  hive(c) {
    const rim = [[-1.42, 2.62], [1.42, 2.62], [1.7, 2.3], [1.7, -1.8], [1.05, -2.6], [-1.05, -2.6], [-1.7, -1.8], [-1.7, 2.3]];
    const ring = (kx, kz) => rim.map(([x, z]) => [x * kx, z * kz]);
    const rubber = [0.1, 0.1, 0.12];
    const deck = [0.52, 0.47, 0.5];
    const fan = (x) => [
      tube(0.64, 0.54, 0.42, 16, { x, y: 1.44, z: 2.3, rx: Math.PI / 2, color: c.turret }),
      box(1.1, 0.07, 0.08, { x, y: 1.44, z: 2.24, color: DARK }),
      box(0.07, 1.1, 0.08, { x, y: 1.44, z: 2.24, color: DARK }),
      box(0.16, 0.3, 0.3, { x, y: 0.86, z: 2.3, color: DARK }),
    ];
    const edges = [-1, 1].flatMap((s) => [
      box(0.09, 0.16, 3.7, { x: s * 1.7, y: 0.66, z: 0.2, color: c.accent }),
      box(0.07, 0.03, 3.3, { x: s * 1.34, y: 0.92, z: 0.2, color: c.accent }),
      box(0.12, 0.16, 1.96, { x: s * 0.98, y: 0.97, z: 0.35, color: DARK }),
      box(2.08, 0.16, 0.12, { y: 0.97, z: 0.35 + s * 0.98, color: DARK }),
    ]);
    const teeth = [-0.72, -0.24, 0.24, 0.72].map((x) => box(0.2, 0.34, 0.06, { x, y: 0.66, z: -2.72, rx: 0.2, color: c.accent }));
    return {
      hull: [
        { geometry: frustumGeometry(0.03, 0.5, ring(0.98, 0.98), ring(1.06, 1.03)), color: rubber },
        { geometry: frustumGeometry(0.48, 0.86, ring(1.03, 1.01), ring(0.95, 0.97)), color: c.hull },
        { geometry: frustumGeometry(0.85, 0.89, ring(0.95, 0.97), ring(0.92, 0.95)), color: deck },
        box(2.15, 0.5, 0.16, { y: 0.64, z: -2.62, rx: 0.2, color: c.blade }),
        ...teeth,
        ...edges,
        box(0.5, 0.72, 0.86, { x: 1.2, y: 1.24, z: -1.02, color: c.turret }),
        box(0.54, 0.16, 0.9, { x: 1.2, y: 1.42, z: -1.04, color: [0.98, 0.62, 0.24] }),
        box(0.56, 0.07, 0.94, { x: 1.2, y: 1.63, z: -1.02, color: c.accent }),
        box(0.06, 0.6, 0.06, { x: 1.2, y: 1.94, z: -0.84, color: DARK }),
        box(0.5, 0.05, 0.05, { x: 1.2, y: 2.16, z: -0.84, color: DARK }),
        ...fan(-0.8),
        ...fan(0.8),
      ],
      turret: [
        drum(0.46, 0.54, 0.34, 12, { y: 0.17, color: c.turret }),
        box(0.44, 0.2, 0.5, { y: 0.4, z: 0.04, color: c.hull }),
        barrel(0.085, 1.2, -0.15, 0.22, -0.92, { color: DARK }),
        barrel(0.085, 1.2, 0.15, 0.22, -0.92, { color: DARK }),
        box(0.5, 0.1, 0.12, { y: 0.22, z: -1.44, color: c.accent }),
      ],
      sides: [
        drum(0.3, 0.3, 4.1, 10, { y: 0, z: 0.2, rx: -Math.PI / 2, color: rubber }),
        ...[-1.4, -0.6, 0.2, 1, 1.8].map((z) => drum(0.33, 0.33, 0.08, 10, { z, rx: -Math.PI / 2, color: DARK })),
      ],
      track: { x: 1.62, h: 0.56, len: 4.4 },
      muzzle: { x: 0, y: 0.22, z: -1.56 },
      turretY: 0.9,
      turretZ: -1.62,
    };
  },
  bastion(c) {
    return {
      hull: [
        { geometry: frustumGeometry(HULL_BOTTOM, HULL_TOP + 0.08, HULL_RING_B.map(([x, z]) => [x * 1.1, z * 1.08]), HULL_RING_T.map(([x, z]) => [x * 1.1, z * 1.08])), color: c.hull },
        ...skirts(),
        ...frontPlate(c),
        box(1.9, 0.1, 0.5, { y: HULL_TOP + 0.1, z: 0.4, color: c.accent }),
      ],
      turret: [box(1.4, 0.48, 1.15, { y: 0.24, color: c.turret }), barrel(0.13, 1.5, 0, 0.3, -0.95, { color: c.turret })],
      track: { x: 1.18, w: 0.52, len: 2.5 },
      muzzle: { x: 0, y: 0.3, z: -1.72 },
      turretY: HULL_TOP + 0.08,
    };
  },
  ...trainBuilds({ box, drum, barrel, frustumGeometry }),
  command(c) {
    const wheel = (z) => [
      drum(0.36, 0.36, 0.3, 14, { z, rz: Math.PI / 2, color: TRACK_RGB }),
      drum(0.17, 0.17, 0.34, 8, { z, rz: Math.PI / 2, color: c.turret }),
    ];
    const lowB = [[-0.8, 1.2], [0.8, 1.2], [0.7, -1.24], [-0.7, -1.24]];
    const lowT = [[-0.86, 1.14], [0.86, 1.14], [0.8, -0.74], [-0.8, -0.74]];
    const cabB = [[-0.82, 1.12], [0.82, 1.12], [0.82, -0.36], [-0.82, -0.36]];
    const cabT = [[-0.7, 1.04], [0.7, 1.04], [0.7, 0], [-0.7, 0]];
    return {
      hull: [
        { geometry: frustumGeometry(0.4, 0.98, lowB, lowT), color: c.hull },
        { geometry: frustumGeometry(0.96, 1.46, cabB, cabT), color: c.turret },
        box(1.3, 0.2, 0.08, { y: 1.22, z: -0.24, rx: 0.6, color: DARK }),
        box(1.72, 0.09, 0.26, { y: 0.98, z: -0.56, color: c.accent }),
        box(0.26, 0.14, 0.08, { x: -0.46, y: 0.78, z: -1.06, color: hex(0xffe2a8) }),
        box(0.26, 0.14, 0.08, { x: 0.46, y: 0.78, z: -1.06, color: hex(0xffe2a8) }),
        drum(0.05, 0.08, 3.3, 8, { x: 0.62, y: 2.9, z: 0.94, color: DARK }),
        box(0.95, 0.06, 0.06, { x: 0.62, y: 3.6, z: 0.94, color: DARK }),
        box(0.06, 0.06, 0.95, { x: 0.62, y: 3.85, z: 0.94, color: DARK }),
        drum(0.13, 0.13, 0.24, 8, { x: 0.62, y: 4.6, z: 0.94, color: c.accent }),
        box(1.5, 0.07, 0.95, { x: -0.16, y: 2.75, z: 0.94, rx: 0.3, color: c.accent }),
        box(1.5, 0.09, 0.24, { x: -0.16, y: 2.75, z: 0.94, rx: 0.3, color: [0.95, 0.93, 0.86] }),
      ],
      turret: [
        drum(0.2, 0.26, 0.3, 10, { y: 0.15, color: DARK }),
        drum(0.62, 0.2, 0.26, 16, { y: 0.52, z: -0.16, rx: -0.7, color: hex(0xffe2a8) }),
        drum(0.5, 0.5, 0.04, 16, { y: 0.62, z: -0.25, rx: -0.7, color: c.turret }),
        drum(0.05, 0.05, 0.5, 6, { y: 0.76, z: -0.36, rx: -0.7, color: c.accent }),
        barrel(0.05, 0.6, 0.34, 0.14, -0.4, { color: DARK }),
      ],
      sides: [...wheel(-0.78), ...wheel(0.08), ...wheel(0.84)],
      track: { x: 0.86, h: 0.72, len: 2.3 },
      muzzle: { x: 0.34, y: 0.14, z: -0.75 },
      turretY: 1.46,
      turretZ: 0.42,
    };
  },
  transport(c) {
    const bodyB = [[-0.98, 1.5], [0.98, 1.5], [0.98, -1.1], [-0.98, -1.1]];
    const bodyT = [[-0.84, 1.42], [0.84, 1.42], [0.84, -0.86], [-0.84, -0.86]];
    const ribs = [-0.5, 0.2, 0.9].map((z) => box(1.96, 0.09, 0.14, { y: 1.62, z, color: c.accent }));
    return {
      hull: [
        { geometry: frustumGeometry(0.3, 0.82, [[-0.96, 1.5], [0.96, 1.5], [0.8, -1.62], [-0.8, -1.62]], [[-0.98, 1.5], [0.98, 1.5], [0.98, -1.2], [-0.98, -1.2]]), color: c.hull },
        { geometry: frustumGeometry(0.8, 1.6, bodyB, bodyT), color: c.hull },
        ...ribs,
        box(1.7, 0.16, 0.08, { y: 1.02, z: -1.14, rx: 0.3, color: DARK }),
        box(1.34, 1, 0.06, { y: 0.98, z: 1.5, color: DARK }),
        box(1.1, 0.12, 0.08, { y: 1.34, z: 1.51, color: hex(0xffc86a) }),
      ],
      turret: [
        drum(0.38, 0.44, 0.28, 10, { y: 0.14, color: c.turret }),
        barrel(0.06, 0.85, 0, 0.16, -0.62, { color: c.turret }),
      ],
      ramp: [
        box(1.42, 0.1, 1.24, { z: 0.62, color: c.turret }),
        box(1.2, 0.04, 0.16, { y: 0.07, z: 0.28, color: c.accent }),
        box(1.2, 0.04, 0.16, { y: 0.07, z: 0.64, color: c.accent }),
        box(1.2, 0.04, 0.16, { y: 0.07, z: 1, color: c.accent }),
        box(0.1, 0.16, 1.24, { x: -0.7, z: 0.62, color: DARK }),
        box(0.1, 0.16, 1.24, { x: 0.7, z: 0.62, color: DARK }),
      ],
      hinge: { y: 0.42, z: 1.52 },
      track: { x: 1.08, w: 0.42, h: 0.66, len: 3 },
      muzzle: { x: 0, y: 0.16, z: -1.1 },
      turretY: 1.6,
      turretZ: -0.42,
    };
  },
  "drone-truck"(c) {
    const wheel = (z) => [
      drum(0.38, 0.38, 0.3, 14, { z, rz: Math.PI / 2, color: TRACK_RGB }),
      drum(0.16, 0.16, 0.34, 8, { z, rz: Math.PI / 2, color: c.accent }),
    ];
    const cabB = [[-0.86, -0.66], [0.86, -0.66], [0.86, -1.36], [-0.86, -1.36]];
    const cabT = [[-0.76, -0.68], [0.76, -0.68], [0.76, -1.1], [-0.76, -1.1]];
    const craft = (x, y, z) => [
      box(0.26, 0.2, 0.62, { x, y: y + 0.18, z, color: c.accent }),
      ...[0.78, -0.78].map((ry) => box(0.1, 0.06, 0.86, { x, y: y + 0.2, z, ry, color: DARK })),
    ];
    const deck = (x, y, z) => [
      box(0.92, 0.1, 0.92, { x, y, z, color: DARK }),
      box(0.8, 0.06, 0.8, { x, y: y + 0.06, z, color: c.turret }),
      ...craft(x, y, z),
    ];
    return {
      hull: [
        box(1.6, 0.22, 3.1, { y: 0.54, z: 0.05, color: DARK }),
        box(1.96, 0.3, 2.1, { y: 0.8, z: 0.52, color: c.hull }),
        ...[-1, 1].map((s) => box(0.08, 0.5, 2.1, { x: s * 0.98, y: 1.1, z: 0.52, color: c.accent })),
        { geometry: frustumGeometry(0.52, 1.46, cabB, cabT), color: c.hull },
        box(1.42, 0.34, 0.06, { y: 1.18, z: -1.24, rx: 0.24, color: hex(0x3a5a6a) }),
        box(1.72, 0.16, 0.1, { y: 0.74, z: -1.4, color: c.accent }),
        box(0.24, 0.16, 0.06, { x: -0.58, y: 0.7, z: -1.46, color: hex(0xffe2a8) }),
        box(0.24, 0.16, 0.06, { x: 0.58, y: 0.7, z: -1.46, color: hex(0xffe2a8) }),
        ...deck(-0.49, 1.02, 0.04),
        ...deck(0.49, 1.02, 0.04),
        ...deck(-0.49, 1.3, 1.04),
        ...deck(0.49, 1.3, 1.04),
        box(1.9, 0.3, 0.9, { y: 1.12, z: 1.06, color: DARK }),
      ],
      turret: [drum(0.2, 0.22, 0.12, 10, { y: 0.06, color: DARK }), drum(0.05, 0.05, 0.6, 6, { y: 0.36, color: DARK }), box(0.6, 0.2, 0.06, { y: 0.66, rx: -0.5, color: c.accent })],
      sides: [...wheel(-1.02), ...wheel(0.42), ...wheel(1.2)],
      track: { x: 0.9, h: 0.76, len: 2.9 },
      muzzle: { x: 0, y: 0.1, z: -1.2 },
      turretY: 1.46,
      turretZ: -0.86,
    };
  },
  copter(c) {
    const glass = hex(0x2c5a70);
    const noseB = [[-0.36, -0.7], [0.36, -0.7], [0.26, -1.62], [-0.26, -1.62]];
    const noseT = [[-0.38, -0.7], [0.38, -0.7], [0.2, -1.12], [-0.2, -1.12]];
    const bodyB = [[-0.44, 0.86], [0.44, 0.86], [0.44, -0.72], [-0.44, -0.72]];
    const bodyT = [[-0.34, 0.92], [0.34, 0.92], [0.38, -0.72], [-0.38, -0.72]];
    return {
      hull: [
        { geometry: frustumGeometry(0.22, 1.12, bodyB, bodyT), color: c.hull },
        { geometry: frustumGeometry(0.26, 0.62, noseB, noseB), color: c.hull },
        { geometry: frustumGeometry(0.62, 1.08, [[-0.36, -0.7], [0.36, -0.7], [0.26, -1.5], [-0.26, -1.5]], noseT), color: glass },
        box(0.5, 0.34, 1.05, { y: 1.22, z: 0.16, color: darkened(c.hull, 0.3) }),
        ...[-1, 1].map((s) => box(0.16, 0.24, 0.5, { x: s * 0.33, y: 1.2, z: 0.34, color: DARK })),
        box(0.24, 0.28, 1.7, { y: 0.92, z: 1.62, color: c.hull }),
        box(0.27, 0.31, 0.3, { y: 0.92, z: 1.84, color: c.accent }),
        box(0.09, 0.78, 0.44, { y: 1.28, z: 2.36, rx: -0.3, color: c.accent }),
        box(1.04, 0.07, 0.32, { y: 0.98, z: 2.06, color: c.accent }),
        drum(0.4, 0.4, 0.05, 14, { x: 0.12, y: 1.42, z: 2.42, rz: Math.PI / 2, color: DARK }),
        box(2.3, 0.1, 0.52, { y: 0.62, z: 0.1, color: c.accent }),
        ...[-1, 1].flatMap((s) => [
          drum(0.19, 0.19, 0.84, 10, { x: s * 1.02, y: 0.44, z: 0.06, rx: -Math.PI / 2, color: c.turret }),
          drum(0.13, 0.13, 0.06, 10, { x: s * 1.02, y: 0.44, z: -0.38, rx: -Math.PI / 2, color: DARK }),
        ]),
        box(0.3, 0.2, 0.34, { y: 0.16, z: -1.12, color: DARK }),
        barrel(0.07, 0.72, 0, 0.12, -1.5, { color: DARK }),
      ],
      turret: [
        drum(0.1, 0.12, 0.34, 8, { y: -0.12, color: DARK }),
        drum(0.2, 0.2, 0.12, 12, { y: 0.08, color: c.accent }),
        ...[0, 1].flatMap((k) => [
          box(0.26, 0.045, 3.5, { y: 0.1, ry: (k * Math.PI) / 2, color: c.turret }),
          ...[-1, 1].map((s) => box(0.27, 0.05, 0.3, { x: k * s * 1.6, y: 0.1, z: (1 - k) * s * 1.6, ry: (k * Math.PI) / 2, color: c.hull })),
        ]),
      ],
      sides: [box(0.09, 0.09, 1.9, { y: 0, z: -0.1, color: DARK }), ...[-0.5, 0.4].map((z) => box(0.07, 0.3, 0.07, { y: 0.14, z, color: DARK }))],
      track: { x: 0.52, h: 0.1, len: 1.9 },
      muzzle: { x: 0, y: 0.1, z: -1.8 },
      turretY: 1.56,
      turretZ: 0.1,
      rotor: true,
    };
  },
  truck(c) {
    const wheel = (z) => [
      drum(0.36, 0.36, 0.26, 14, { z, rz: Math.PI / 2, color: TRACK_RGB }),
      drum(0.15, 0.15, 0.3, 8, { z, rz: Math.PI / 2, color: c.accent }),
    ];
    const hoop = (z) => drum(0.93, 0.93, 0.09, 16, { y: 1.02, z, rx: -Math.PI / 2, sz: 0.86, color: darkened(c.turret, 0.45) });
    const cabB = [[-0.78, -0.58], [0.78, -0.58], [0.78, -1.24], [-0.78, -1.24]];
    const cabT = [[-0.7, -0.6], [0.7, -0.6], [0.7, -1.02], [-0.7, -1.02]];
    return {
      hull: [
        box(1.5, 0.2, 2.9, { y: 0.5, color: DARK }),
        box(1.84, 0.34, 1.9, { y: 0.78, z: 0.5, color: c.hull }),
        drum(0.9, 0.9, 1.84, 16, { y: 1.02, z: 0.5, rx: -Math.PI / 2, sz: 0.84, color: c.turret }),
        hoop(-0.3),
        hoop(0.23),
        hoop(0.77),
        hoop(1.3),
        { geometry: frustumGeometry(0.52, 1.44, cabB, cabT), color: c.accent },
        box(1.3, 0.34, 0.06, { y: 1.16, z: -1.14, rx: 0.22, color: hex(0x3a5a6a) }),
        box(1.5, 0.36, 0.34, { y: 0.66, z: -1.38, color: c.accent }),
        box(0.24, 0.16, 0.06, { x: -0.52, y: 0.7, z: -1.57, color: hex(0xffe2a8) }),
        box(0.24, 0.16, 0.06, { x: 0.52, y: 0.7, z: -1.57, color: hex(0xffe2a8) }),
      ],
      turret: [drum(0.2, 0.2, 0.1, 10, { y: 0.05, color: DARK }), drum(0.13, 0.13, 0.2, 10, { y: 0.12, color: hex(0xffa020) })],
      sides: [...wheel(-1), ...wheel(0.36), ...wheel(1.1)],
      track: { x: 0.86, h: 0.72, len: 2.7 },
      muzzle: { x: 0, y: 0.1, z: -1.2 },
      turretY: 1.44,
      turretZ: -0.8,
    };
  },
};

export const ENEMY_VIEW_KINDS = Object.freeze(["basic", "fast", "power", "armor", "mortar", "rail", "bulwark", "sapper", "aegis", "ram", "mender", "hauler", "command", "transport", "truck", "drone-truck", "copter"]);
export const PLAYER_VIEW_KINDS = Object.freeze(["vanguard", "scout", "bastion"]);
export const TANK_VIEW_KINDS = Object.freeze([...ENEMY_VIEW_KINDS, ...PLAYER_VIEW_KINDS]);
export const OBJECTIVE_VIEW_KINDS = Object.freeze(["strongpoint", "winch", "battery", "gunboat", "convoy"]);
export const BOSS_VIEW_KINDS = Object.freeze(["warden", "marshal", "crown", "hive", ...TRAIN_VIEW_KINDS]);

const KIND_INFO = Object.freeze({
  basic: Object.freeze({ faction: "enemy", hull: ENEMY_HULL, accent: hex(0x8f8a74), scale: 1 }),
  fast: Object.freeze({ faction: "enemy", hull: ENEMY_HULL, accent: hex(0x1d8f88), scale: 0.85 }),
  power: Object.freeze({ faction: "enemy", hull: ENEMY_HULL, accent: hex(0x99251c), scale: 1.05 }),
  armor: Object.freeze({ faction: "enemy", hull: ENEMY_HULL, accent: hex(0x8f781f), scale: 1.08 }),
  mortar: Object.freeze({ faction: "enemy", hull: ENEMY_HULL, accent: hex(0xb35910), scale: 1 }),
  rail: Object.freeze({ faction: "enemy", hull: ENEMY_HULL, accent: hex(0x123a80), scale: 1 }),
  bulwark: Object.freeze({ faction: "enemy", hull: ENEMY_HULL, accent: hex(0x4a3012), scale: 1.12 }),
  sapper: Object.freeze({ faction: "enemy", hull: ENEMY_HULL, accent: hex(0x6b7524), scale: 1 }),
  aegis: Object.freeze({ faction: "enemy", hull: ENEMY_HULL, accent: hex(0x6a48c8), scale: 1 }),
  ram: Object.freeze({ faction: "enemy", hull: ENEMY_HULL, accent: hex(0xe0a010), scale: 0.85 }),
  mender: Object.freeze({ faction: "enemy", hull: ENEMY_HULL, accent: hex(0x2f9a4a), scale: 0.95 }),
  hauler: Object.freeze({ faction: "enemy", hull: ENEMY_HULL, accent: hex(0xe08a1e), scale: 1 }),
  command: Object.freeze({ faction: "enemy", hull: [0.8, 0.8, 0.72], turret: [0.62, 0.63, 0.57], accent: hex(0xe0301c), scale: 1 }),
  transport: Object.freeze({ faction: "enemy", hull: [0.2, 0.26, 0.24], turret: [0.3, 0.37, 0.33], accent: hex(0xe8a41c), scale: 1 }),
  truck: Object.freeze({ faction: "enemy", hull: [0.24, 0.2, 0.12], turret: [0.62, 0.52, 0.3], accent: [0.3, 0.36, 0.2], scale: 1 }),
  "drone-truck": Object.freeze({ faction: "enemy", hull: [0.36, 0.38, 0.4], turret: [0.74, 0.74, 0.7], accent: hex(0xf08a14), scale: 1 }),
  copter: Object.freeze({ faction: "enemy", hull: hex(0xd8452a), turret: hex(0xe9dcc0), accent: hex(0xffb42c), scale: 1.42 }),
  strongpoint: Object.freeze({ faction: "enemy", hull: DESERT_LOOK.clay, accent: hex(0x7a3b1c), scale: 1 }),
  winch: Object.freeze({ faction: "enemy", hull: FORECOURT_LOOK.gallery, accent: hex(0x3a3f4c), scale: 1 }),
  battery: Object.freeze({ faction: "enemy", hull: SIEGE_LOOK.ruin, accent: hex(0xa8321a), scale: 1 }),
  gunboat: Object.freeze({ faction: "enemy", hull: hex(0x2b3442), accent: HARBOUR_LOOK.band, scale: 1 }),
  warden: Object.freeze({ faction: "enemy", hull: hex(0x3d4036), accent: hex(0xd07a18), blade: DESERT_LOOK.palette.steel, scale: 1 }),
  marshal: Object.freeze({ faction: "enemy", hull: hex(0x39414c), accent: hex(0xd88a1c), blade: hex(0x23272e), scale: 1 }),
  crown: Object.freeze({ faction: "enemy", hull: hex(0x4a3f38), accent: hex(0xc9a227), blade: hex(0x2a2522), scale: 1 }),
  hive: Object.freeze({ faction: "enemy", hull: hex(0xc8444a), accent: hex(0xffb62a), blade: hex(0x4a343c), scale: 1 }),
  convoy: Object.freeze({ faction: "player", hull: hex(0xc9b98f), accent: TEAL, scale: 1 }),
  vanguard: Object.freeze({ faction: "player", hull: GOLD, accent: TEAL, scale: 1 }),
  scout: Object.freeze({ faction: "player", hull: GOLD, accent: TEAL, scale: 0.9 }),
  bastion: Object.freeze({ faction: "player", hull: GOLD, accent: TEAL, scale: 1.12 }),
  train: Object.freeze({ faction: "enemy", hull: hex(0x363940), accent: hex(0xc23a1e), blade: hex(0x23252a), scale: 1 }),
  "gun-car": Object.freeze({ faction: "enemy", hull: hex(0x3c4048), accent: hex(0xc23a1e), scale: 1 }),
  "troop-car": Object.freeze({ faction: "enemy", hull: hex(0x40413c), accent: hex(0xc98a1c), scale: 1 }),
});

const YELLOW = Object.freeze([1, 0.88, 0.22]);
const ORANGE = Object.freeze([1, 0.5, 0.1]);
const STEEL = Object.freeze([0.66, 0.72, 0.8]);

export const COMPANION_KITS = Object.freeze({
  sparrow: Object.freeze({
    paint: Object.freeze({ hull: Object.freeze([0.12, 0.6, 0.86]), turret: Object.freeze([0.3, 0.8, 1]), accent: YELLOW }),
    hull: () => [-1, 1].flatMap((s) => [
      box(0.09, 0.1, 1.5, { x: s * 0.8, y: 0.84, z: 0.1, color: YELLOW }),
      box(0.32, 0.07, 0.72, { x: s * 0.5, y: 0.98, z: 1.12, rx: 0.42, rz: s * 0.5, color: YELLOW }),
    ]),
    turret: () => [
      drum(0.06, 0.08, 0.42, 6, { y: 0.8, z: 0.06, color: DARK }),
      drum(0.34, 0.24, 0.2, 14, { y: 1.12, z: -0.02, rx: -Math.PI / 2, color: DARK }),
      drum(0.27, 0.27, 0.05, 14, { y: 1.12, z: -0.14, rx: -Math.PI / 2, color: YELLOW }),
      box(0.05, 1.5, 0.05, { x: 0.32, y: 1.15, z: 0.3, color: DARK }),
      box(0.04, 0.3, 0.6, { x: 0.32, y: 1.7, z: 0.6, color: YELLOW }),
    ],
  }),
  wrench: Object.freeze({
    paint: Object.freeze({ accent: ORANGE }),
    hull: () => [
      box(1.9, 0.5, 0.56, { y: 0.92, z: 1.68, color: ORANGE }),
      box(1.98, 0.1, 0.62, { y: 1.2, z: 1.68, color: DARK }),
      box(0.5, 0.14, 0.1, { y: 1.3, z: 1.68, color: STEEL }),
    ],
    turret: () => [
      drum(0.17, 0.2, 0.7, 10, { x: 0.46, y: 1.32, z: 0.5, color: DARK }),
      box(0.22, 0.2, 2.5, { x: 0.46, y: 1.98, z: -0.52, rx: 0.32, color: ORANGE }),
      ...[-0.9, -0.1, 0.7].map((k) => box(0.24, 0.22, 0.24, { x: 0.46, y: 1.98 - k * 0.315, z: -0.52 + k * 0.95, rx: 0.32, color: DARK })),
      box(0.05, 0.95, 0.05, { x: 0.46, y: 1.84, z: -1.68, color: DARK }),
      box(0.26, 0.22, 0.26, { x: 0.46, y: 1.32, z: -1.68, color: STEEL }),
    ],
  }),
  anvil: Object.freeze({
    paint: Object.freeze({ hull: Object.freeze([0.03, 0.26, 0.56]), turret: Object.freeze([0.06, 0.42, 0.78]), accent: STEEL }),
    hull: () => [
      box(3, 0.78, 0.3, { y: 0.66, z: -1.5, rx: -0.3, color: STEEL }),
      box(3.02, 0.12, 0.32, { y: 0.94, z: -1.42, rx: -0.3, color: DARK }),
      ...[-1, 1].map((s) => box(0.2, 0.62, 2.2, { x: s * 1.5, y: 0.66, z: 0.1, color: STEEL })),
    ],
    turret: () => [
      ...[-1, 1].map((s) => box(0.72, 0.72, 0.24, { x: s * 0.6, y: 0.5, z: -0.86, ry: s * -0.42, color: STEEL })),
      box(1, 0.16, 0.44, { y: 1.42, z: 0.22, color: STEEL }),
      box(0.4, 0.2, 0.3, { y: 1.26, z: 0.22, color: STEEL }),
    ],
  }),
  swift: Object.freeze({
    paint: Object.freeze({ hull: Object.freeze([0.06, 0.42, 0.9]), turret: Object.freeze([0.86, 0.97, 1]), accent: Object.freeze([0.62, 0.95, 1]) }),
    hull: () => [
      ...[-1, 1].map((s) => box(0.05, 0.3, 1.1, { x: s * 0.45, y: 0.72, z: 0.1, color: Object.freeze([0.95, 0.98, 1]) })),
      box(0.5, 0.1, 0.12, { x: 0.52, y: 1.16, z: -0.2, color: STEEL }),
      drum(0.09, 0.09, 0.24, 8, { x: 0.74, y: 1.08, z: -0.2, color: YELLOW }),
      drum(0.15, 0.12, 0.12, 10, { y: 0.2, z: -0.66, color: YELLOW }),
    ],
    turret: () => [drum(0.12, 0.16, 0.14, 10, { y: 0.2, color: YELLOW })],
  }),
});

export function isCompanionKind(kind) {
  return isAllyKind(kind) && Object.hasOwn(COMPANION_KITS, unitOf(kind));
}

function kitOf(kind) {
  return isCompanionKind(kind) ? COMPANION_KITS[unitOf(kind)] : null;
}

function plainUnit(kind) {
  return isCompanionKind(kind) ? COMPANIONS.crew[unitOf(kind)].unit : unitOf(kind);
}

const allyInfo = new Map();

function infoOf(kind) {
  if (!isAllyKind(kind)) return KIND_INFO[kind];
  const unit = unitOf(kind);
  const plain = KIND_INFO[plainUnit(kind)];
  if (!plain) return undefined;
  if (!allyInfo.has(unit)) allyInfo.set(unit, Object.freeze({ ...plain, ...ALLY_PAINT, ...kitOf(kind)?.paint, faction: "player" }));
  return allyInfo.get(unit);
}

export function tankKindFaction(kind) {
  return infoOf(kind)?.faction ?? null;
}

let sharedMaterial = null;
let sharedAllyMaterial = null;

function tankMaterial(kind) {
  if (isAllyKind(kind)) {
    const { color, intensity } = ALLY_PAINT.glow;
    sharedAllyMaterial ??= new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: color, emissiveIntensity: intensity, roughness: 0.72, metalness: 0.12 });
    return sharedAllyMaterial;
  }
  if (!sharedMaterial) {
    sharedMaterial = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.72, metalness: 0.12 });
  }
  return sharedMaterial;
}

const geometryCache = new Map();

function kindGeometry(kind, slot, build) {
  const key = `${kind}:${slot}`;
  if (!geometryCache.has(key)) geometryCache.set(key, build());
  return geometryCache.get(key);
}

function trackGeometry(t) {
  const len = t.len ?? 2.3;
  const w = t.w ?? 0.44;
  const h = t.h ?? 0.56;
  const parts = [box(w, h * 0.86, len, { color: TRACK_RGB })];
  const pads = 7;
  for (let i = 0; i < pads; i += 1) {
    parts.push(box(w + 0.06, 0.06, len / (pads * 1.6), { y: h * 0.43 + 0.03, z: -len / 2 + (i + 0.5) * (len / pads), color: DARK }));
  }
  parts.push(box(w * 0.9, h * 0.3, 0.3, { y: -h * 0.2, z: -len / 2 - 0.02, rx: 0.5, color: TRACK_RGB }));
  parts.push(box(w * 0.9, h * 0.3, 0.3, { y: -h * 0.2, z: len / 2 + 0.02, rx: -0.5, color: TRACK_RGB }));
  return parts;
}

function modelParts(model, c, kind, skin) {
  const colorOf = (role, authored) => c[role] ?? UNIT_ROLE_COLORS[role] ?? authored;
  const cache = `model:${kind}:${model.name}${skin}`;
  const e = model.extras;
  const kit = kitOf(kind);
  const fitted = (slot) => {
    const geometry = unitGeometry(model, slot, colorOf);
    return kit === null ? geometry : joinGeometries([{ geometry }, { geometry: mergeColored(kit[slot]()) }]);
  };
  return {
    hull: kindGeometry(cache, "hull", () => fitted("hull")),
    turret: kindGeometry(cache, "turret", () => fitted("turret")),
    track: kindGeometry(cache, "track", () => unitGeometry(model, "track", colorOf)),
    trackRight: kindGeometry(cache, "track-right", () => unitGeometry(model, "track", colorOf, { mirror: true })),
    trackX: e.track.x,
    trackY: e.track.y,
    turretY: e.turret[1],
    turretZ: e.turret[2],
    muzzle: { x: e.muzzle[0], y: e.muzzle[1], z: e.muzzle[2] },
    wheelbase: e.track.length / 2 - 0.3,
    trackSpan: e.track.x,
  };
}

function convoyVariant(kind, look) {
  return kind === "convoy" ? (look === "courtyard" ? "courtyard" : "harbour") : null;
}

export function tankModelName(viewKind, look = null) {
  const kind = plainUnit(viewKind);
  if (kind === "hauler") return "convoy-harbour";
  const variant = convoyVariant(kind, look);
  return variant ? `${kind}-${variant}` : kind;
}

function kindParts(kind, look = null, paint = null) {
  const info = infoOf(kind);
  if (!info) throw new Error(`unknown tank view kind: ${kind}`);
  const painted = paint !== null && PLAYER_VIEW_KINDS.includes(kind) ? paint : null;
  const skin = painted === null ? "" : `:${painted.id}`;
  const c = painted === null
    ? { hull: info.hull, turret: info.turret ?? darkened(info.hull, 0.16), accent: info.accent, blade: info.blade ?? info.accent }
    : { hull: painted.hull, turret: turretOf(painted), accent: painted.accent, blade: painted.accent };
  const variant = convoyVariant(kind, look);
  const model = unitModel(tankModelName(kind, look));
  if (model) return modelParts(model, c, kind, skin);
  const built = BUILDS[plainUnit(kind)](c, variant);
  const kit = kitOf(kind);
  const cache = `${variant ? `${kind}:${variant}` : kind}${skin}`;
  const scale = info.scale;
  const track = built.track ?? {};
  return {
    hull: kindGeometry(cache, "hull", () => mergeColored(scaleParts([...built.hull, ...(kit?.hull() ?? [])], scale))),
    turret: kindGeometry(cache, "turret", () => mergeColored(scaleParts([...built.turret, ...(kit?.turret() ?? [])], scale))),
    track: kindGeometry(cache, "track", () => mergeColored(scaleParts(built.sides ?? trackGeometry(track), scale))),
    trackX: (track.x ?? 1.02) * scale,
    trackY: ((track.h ?? 0.56) / 2) * scale,
    turretY: (built.turretY ?? HULL_TOP) * scale,
    turretZ: (built.turretZ ?? 0) * scale,
    muzzle: {
      x: (built.muzzle?.x ?? 0) * scale,
      y: (built.muzzle?.y ?? 0.3) * scale,
      z: (built.muzzle?.z ?? -1.5) * scale,
    },
    wheelbase: ((track.len ?? 2.3) / 2 - 0.3) * scale,
    trackSpan: (track.x ?? 1.02) * scale,
    ...(built.rotor ? { rotor: true } : {}),
    ...(built.ramp ? { ramp: kindGeometry(cache, "ramp", () => mergeColored(scaleParts(built.ramp, scale))), hinge: { y: built.hinge.y * scale, z: built.hinge.z * scale } } : {}),
  };
}

function joinGeometries(parts) {
  let vertices = 0;
  let indices = 0;
  for (const { geometry } of parts) {
    vertices += geometry.getAttribute("position").count;
    indices += geometry.getIndex().array.length;
  }
  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  const out = new BufferGeometry();
  const slots = [["position", 3], ["normal", 3], ["uv", 2], ["uv2", 2], ["color", 3]].map(([name, size]) => ({ name, size, array: new Float32Array(vertices * size) }));
  let v = 0;
  let o = 0;
  for (const { geometry, x = 0, y = 0 } of parts) {
    for (const { name, size, array } of slots) array.set(geometry.getAttribute(name).array, v * size);
    const count = geometry.getAttribute("position").count;
    const { array: position } = slots[0];
    for (let i = v; i < v + count; i += 1) {
      position[i * 3] += x;
      position[i * 3 + 1] += y;
    }
    const source = geometry.getIndex().array;
    for (let i = 0; i < source.length; i += 1) index[o + i] = source[i] + v;
    v += count;
    o += source.length;
  }
  for (const { name, size, array } of slots) out.setAttribute(name, new BufferAttribute(array, size));
  out.setIndex(new BufferAttribute(index, 1));
  return out;
}

const joined = new WeakMap();

function joinedHull(parts) {
  if (!joined.has(parts.hull)) {
    joined.set(parts.hull, joinGeometries([
      { geometry: parts.hull },
      { geometry: parts.track, x: -parts.trackX, y: parts.trackY },
      { geometry: parts.trackRight ?? parts.track, x: parts.trackX, y: parts.trackY },
    ]));
  }
  return joined.get(parts.hull);
}

export function facingYaw(fx, fy) {
  return Math.atan2(-fx, -fy);
}

export function createTankView({ kind, id, label = id, height = () => 0, look = null, paint = null, slim = false }) {
  if (!infoOf(kind)) throw new Error(`unknown tank view kind: ${kind}`);
  let parts = kindParts(kind, look, paint);
  const root = new Group();
  const slope = new Group();
  root.add(slope);
  let material = tankMaterial(kind);
  let meshes = [];
  let turretMesh = null;
  let recoilClock = 0;
  let kickClock = 0;
  let kickPitch = 0;
  let kickRoll = 0;
  let lastV = null;
  let lastPose = null;
  let rampMesh = null;
  let airClock = 0;

  function setRamp(k) {
    if (rampMesh) rampMesh.rotation.x = RAMP_SHUT + (RAMP_DOWN - RAMP_SHUT) * k;
  }

  function buildRamp() {
    if (rampMesh) slope.remove(rampMesh);
    rampMesh = parts.ramp ? new Mesh(parts.ramp, material) : null;
    if (!rampMesh) return;
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;
    rampMesh.position.set(0, parts.hinge.y, parts.hinge.z);
    setRamp(0);
    slope.add(rampMesh);
  }

  function name() {
    root.name = `arena:tank:${label}`;
    slope.name = `arena:tank:${label}:slope`;
    const roles = slim ? ["hull", "turret"] : ["hull", "track-left", "track-right", "turret"];
    meshes.forEach((mesh, i) => {
      mesh.name = `arena:tank:${label}:${roles[i]}`;
    });
    if (rampMesh) rampMesh.name = `arena:tank:${label}:ramp`;
  }

  function layout() {
    if (!slim) {
      meshes[1].position.set(-parts.trackX, parts.trackY, 0);
      meshes[2].position.set(parts.trackX, parts.trackY, 0);
    }
    turretMesh.position.set(0, parts.turretY, parts.turretZ);
    turretMesh.rotation.set(0, 0, 0);
  }

  function rest() {
    recoilClock = 0;
    kickClock = 0;
    lastV = null;
    lastPose = null;
    setRamp(0);
  }

  function buildMeshes() {
    for (const mesh of meshes) slope.remove(mesh);
    turretMesh = new Mesh(parts.turret, material);
    meshes = slim
      ? [new Mesh(joinedHull(parts), material), turretMesh]
      : [new Mesh(parts.hull, material), new Mesh(parts.track, material), new Mesh(parts.trackRight ?? parts.track, material), turretMesh];
    for (const mesh of meshes) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      slope.add(mesh);
    }
    buildRamp();
    layout();
    name();
  }

  const view = {
    get id() {
      return id;
    },
    get kind() {
      return kind;
    },
    faction: infoOf(kind).faction,
    root,
    slope,
    get meshes() {
      return meshes;
    },
    get turret() {
      return turretMesh;
    },
    get ramp() {
      return rampMesh;
    },
    get inScene() {
      return shown(root);
    },
    get lastPose() {
      return lastPose;
    },
    pose(p) {
      lastPose = p;
      const yaw = facingYaw(p.fx, p.fy);
      root.position.set(p.x, p.h, p.y);
      root.rotation.y = yaw;
      const fx = p.fx;
      const fy = p.fy;
      const wb = parts.wheelbase;
      const ts = parts.trackSpan;
      if (lastV) {
        const dvx = p.vx - lastV[0];
        const dvy = p.vy - lastV[1];
        const localForward = dvx * fx + dvy * fy;
        const localLateral = dvx * -fy + dvy * fx;
        if (Math.hypot(dvx, dvy) > KICK_DV && kickClock < KICK_TIME * 0.4) view.kick(localLateral, localForward);
      }
      lastV = [p.vx, p.vy];
      if (parts.rotor) {
        const F = FLIGHT_LOOK;
        const up = p.air > 0 ? 1 : 0;
        slope.position.y = up * F.bob * Math.sin(airClock * F.rate);
        slope.rotation.x = -up * F.pitch * (p.vx * fx + p.vy * fy);
        slope.rotation.z = up * F.roll * (p.vx * fy - p.vy * fx);
        turretMesh.rotation.y = airClock * F.spin;
        turretMesh.position.set(0, parts.turretY, parts.turretZ);
        return;
      }
      slope.position.y = 0;
      const hFront = height(p.x + fx * wb, p.y + fy * wb);
      const hBack = height(p.x - fx * wb, p.y - fy * wb);
      const hRight = height(p.x - fy * ts, p.y + fx * ts);
      const hLeft = height(p.x + fy * ts, p.y - fx * ts);
      const kick = kickClock > 0 ? kickClock / KICK_TIME : 0;
      slope.rotation.x = Math.atan2(hFront - hBack, 2 * wb) + kickPitch * kick;
      slope.rotation.z = Math.atan2(hRight - hLeft, 2 * ts) + kickRoll * kick;
      const turretYaw = facingYaw(p.tx, p.ty) - yaw;
      turretMesh.rotation.y = turretYaw;
      const env = recoilClock > 0 ? Math.sin(Math.PI * (1 - recoilClock / RECOIL_TIME)) : 0;
      turretMesh.position.set(
        env * RECOIL_DEPTH * Math.sin(turretYaw),
        parts.turretY,
        parts.turretZ + env * RECOIL_DEPTH * Math.cos(turretYaw),
      );
    },
    lower(k) {
      setRamp(Math.min(1, Math.max(0, k)));
    },
    recoil() {
      recoilClock = RECOIL_TIME;
    },
    kick(dx, dy) {
      const magnitude = Math.hypot(dx, dy);
      if (!(magnitude > 0)) return;
      const strength = Math.min(1, magnitude / 4);
      kickPitch = (dy / magnitude) * KICK_STRENGTH * strength;
      kickRoll = (-dx / magnitude) * KICK_STRENGTH * strength;
      kickClock = KICK_TIME;
    },
    update(dt) {
      if (!(dt > 0)) return;
      airClock += dt;
      if (recoilClock > 0) recoilClock = Math.max(0, recoilClock - dt);
      if (kickClock > 0) kickClock = Math.max(0, kickClock - dt);
    },
    reskin(nextKind, nextId) {
      if (!infoOf(nextKind)) throw new Error(`unknown tank view kind: ${nextKind}`);
      const same = nextKind === kind;
      kind = nextKind;
      id = nextId;
      view.faction = infoOf(kind).faction;
      rest();
      if (same) {
        layout();
        return;
      }
      parts = kindParts(kind, look, paint);
      material = tankMaterial(kind);
      buildMeshes();
    },
    dress(next) {
      for (const mesh of meshes) mesh.material = next ?? material;
      if (rampMesh) rampMesh.material = next ?? material;
    },
    repaint(next) {
      if (next === paint) return;
      paint = next;
      parts = kindParts(kind, look, paint);
      buildMeshes();
    },
    enterScene(scene) {
      return enter(scene, root);
    },
    stow(scene) {
      return stow(scene, root);
    },
    park() {
      return leave(root);
    },
  };
  buildMeshes();
  return view;
}

export function createTankPool({ scene, size = ARENA_VIEW.budget.tanks, stock = ARENA_VIEW.budget.tankStock, height, look = null, slim = false }) {
  const active = new Map();
  const idle = [];
  let created = 0;

  function build(kind, id) {
    created += 1;
    return createTankView({ kind, id, label: `unit-${created}`, height, look, slim: slim || TRAIN_VIEW_KINDS.includes(kind) || isCompanionKind(kind) });
  }

  function take(kind, id) {
    let at = idle.findIndex((v) => v.kind === kind);
    if (at < 0 && created < stock) return build(kind, id);
    if (at < 0) at = 0;
    if (idle.length === 0) return null;
    const [view] = idle.splice(at, 1);
    view.reskin(kind, id);
    return view;
  }

  function put(view) {
    view.dress(null);
    view.park();
    if (!idle.includes(view)) idle.push(view);
  }

  return {
    get size() {
      return created;
    },
    get cap() {
      return size;
    },
    active,
    idle,
    prepare(roster) {
      for (const [kind, count] of Object.entries(roster)) {
        let have = views().filter((v) => v.kind === kind).length;
        for (; have < count && created < stock; have += 1) {
          const view = build(kind, `spare:${created}`);
          view.stow(scene);
          idle.push(view);
        }
      }
    },
    acquire(spec) {
      if (active.size >= size) return null;
      const view = take(spec.kind, spec.id);
      if (!view) return null;
      view.enterScene(scene);
      active.set(spec.id, view);
      return view;
    },
    release(idOrView) {
      const entry = typeof idOrView === "object" ? idOrView : active.get(idOrView);
      if (!entry) return false;
      active.delete(entry.id);
      put(entry);
      return true;
    },
    borrow(kind, id) {
      const view = take(kind, id);
      view?.enterScene(scene);
      return view;
    },
    giveBack: put,
    reinstate(view) {
      const index = idle.indexOf(view);
      if (index >= 0) idle.splice(index, 1);
      active.set(view.id, view);
      return true;
    },
    views,
  };

  function views() {
    return [...active.values(), ...idle];
  }
}
