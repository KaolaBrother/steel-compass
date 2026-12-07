import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Mesh,
  MeshStandardMaterial,
} from "@vrpai/sdk";
import { flatCardGeometry } from "./fx-cards.mjs";
import { SCENERY, colorHex, colorValue, mulberry32 } from "./stage-plan.mjs";

export const TILE_WATER = Object.freeze({
  surfaceLift: 0.02,
  bankWidth: 0.15,
  bankInnerDrop: 0.012,
  bankOuterLift: 0.05,
  textureMargin: 0.4,
  fieldSize: 256,
  rippleFieldSize: 128,
  rippleCardsMax: 3,
  rippleLifeMin: 4.5,
  rippleLifeSpan: 2.4,
  rippleSpeedMin: 0.3,
  rippleSpeedSpan: 0.45,
  shallowDepth: 0.5,
  foamDepth: 0.18,
  bankNoiseScale: 0.21,
  bankDarken: 0.12,
});

const BLACK = Object.freeze({ r: 0, g: 0, b: 0 });
const WHITE = Object.freeze({ r: 1, g: 1, b: 1 });

const textureCache = new Map();
const materialCache = new Map();
const geometryCache = new Map();

function clamp01(value) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function smoothstep(edge0, edge1, value) {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function mix(a, b, t) {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

function scaleColor(color, factor) {
  return { r: color.r * factor, g: color.g * factor, b: color.b * factor };
}

function luminance(color) {
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
}

function hash2(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function byte(value) {
  return Math.max(0, Math.min(255, Math.round(value * 255)));
}

export function clusterWaterCells(tiles) {
  const byCell = new Map(tiles.map((tile) => [`${tile.column},${tile.row}`, tile]));
  const visited = new Set();
  const clusters = [];
  for (const tile of tiles) {
    const key = `${tile.column},${tile.row}`;
    if (visited.has(key)) continue;
    const cluster = [];
    const queue = [tile];
    visited.add(key);
    while (queue.length > 0) {
      const next = queue.pop();
      cluster.push(next);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const neighborKey = `${next.column + dc},${next.row + dr}`;
        const neighbor = byCell.get(neighborKey);
        if (neighbor && !visited.has(neighborKey)) {
          visited.add(neighborKey);
          queue.push(neighbor);
        }
      }
    }
    clusters.push(cluster);
  }
  return clusters;
}

function boundaryEdges(cells) {
  const present = new Set(cells.map((cell) => `${cell.column},${cell.row}`));
  const edges = [];
  for (const cell of cells) {
    const c = cell.column;
    const r = cell.row;
    if (!present.has(`${c},${r - 1}`)) edges.push({ x1: 2 * c - 1, z1: 2 * r - 1, x2: 2 * c + 1, z2: 2 * r - 1 });
    if (!present.has(`${c},${r + 1}`)) edges.push({ x1: 2 * c + 1, z1: 2 * r + 1, x2: 2 * c - 1, z2: 2 * r + 1 });
    if (!present.has(`${c - 1},${r}`)) edges.push({ x1: 2 * c - 1, z1: 2 * r + 1, x2: 2 * c - 1, z2: 2 * r - 1 });
    if (!present.has(`${c + 1},${r}`)) edges.push({ x1: 2 * c + 1, z1: 2 * r - 1, x2: 2 * c + 1, z2: 2 * r + 1 });
  }
  return edges;
}

export function clusterOutline(cells) {
  const edges = boundaryEdges(cells);
  const byStart = new Map(edges.map((edge) => [`${edge.x1},${edge.z1}`, edge]));
  const visited = new Set();
  const loops = [];
  for (const edge of edges) {
    const startKey = `${edge.x1},${edge.z1}`;
    if (visited.has(startKey)) continue;
    const loop = [];
    let cursor = edge;
    for (;;) {
      const key = `${cursor.x1},${cursor.z1}`;
      if (visited.has(key)) break;
      visited.add(key);
      loop.push({ x: cursor.x1 / 2, z: cursor.z1 / 2 });
      const next = byStart.get(`${cursor.x2},${cursor.z2}`);
      if (!next) break;
      cursor = next;
      if (`${cursor.x1},${cursor.z1}` === startKey) break;
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

function edgeOutwardNormals(loop) {
  const count = loop.length;
  const normals = [];
  for (let i = 0; i < count; i += 1) {
    const a = loop[i];
    const b = loop[(i + 1) % count];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz) || 1;
    normals.push({ x: dz / length, z: -dx / length });
  }
  return normals;
}

function clusterSignature(cells, originX, originZ, cellSize) {
  const keys = cells.map((cell) => `${cell.column},${cell.row}`).sort();
  return `${keys.join(";")}|${originX},${originZ},${cellSize}`;
}

function clusterDomain(cells, originX, originZ, cellSize, margin) {
  const half = cellSize / 2;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (const cell of cells) {
    const wx = originX + cell.column * cellSize;
    const wz = originZ + cell.row * cellSize;
    minX = Math.min(minX, wx - half);
    maxX = Math.max(maxX, wx + half);
    minZ = Math.min(minZ, wz - half);
    maxZ = Math.max(maxZ, wz + half);
  }
  return {
    x0: minX - margin,
    z0: minZ - margin,
    x1: maxX + margin,
    z1: maxZ + margin,
    w: maxX - minX + margin * 2,
    h: maxZ - minZ + margin * 2,
  };
}

function surfaceGeometry(cells, originX, originZ, cellSize, domain, y) {
  const half = cellSize / 2;
  const positions = [];
  const normals = [];
  const uvs = [];
  const uv2s = [];
  const indices = [];
  let vertex = 0;
  for (const cell of cells) {
    const cx = originX + cell.column * cellSize;
    const cz = originZ + cell.row * cellSize;
    const corners = [
      { x: cx - half, z: cz - half },
      { x: cx - half, z: cz + half },
      { x: cx + half, z: cz + half },
      { x: cx + half, z: cz - half },
    ];
    for (const corner of corners) {
      positions.push(corner.x, y, corner.z);
      normals.push(0, 1, 0);
      uvs.push((corner.x - domain.x0) / domain.w, (corner.z - domain.z0) / domain.h);
      uv2s.push(0, 0);
    }
    indices.push(vertex, vertex + 1, vertex + 2, vertex, vertex + 2, vertex + 3);
    vertex += 4;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(uv2s), 2));
  geometry.setIndex(new BufferAttribute(new Uint32Array(indices), 1));
  return geometry;
}

function pushQuad(positions, normals, uvs, uv2s, indices, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, un) {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;
  let nx = aby * acz - abz * acy;
  let ny = abz * acx - abx * acz;
  let nz = abx * acy - aby * acx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl;
  ny /= nl;
  nz /= nl;
  const downward = ny < 0;
  if (downward) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  const verts = [
    [ax, ay, az],
    [bx, by, bz],
    [cx, cy, cz],
    [dx, dy, dz],
  ];
  const base = positions.length / 3;
  for (const [x, y, z] of verts) {
    positions.push(x, y, z);
    normals.push(nx, ny, nz);
    uvs.push(x * un, z * un);
    uv2s.push(0, 0);
  }
  if (downward) indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  else indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function bankGeometry(cells, originX, originZ, cellSize, innerY, outerY) {
  const worldPerDoubled = cellSize / 2;
  const widthDoubled = TILE_WATER.bankWidth / worldPerDoubled;
  const positions = [];
  const normals = [];
  const uvs = [];
  const uv2s = [];
  const indices = [];
  for (const loop of clusterOutline(cells)) {
    const count = loop.length;
    const edgeNormals = edgeOutwardNormals(loop);
    const offsets = [];
    for (let i = 0; i < count; i += 1) {
      const prev = edgeNormals[(i - 1 + count) % count];
      const next = edgeNormals[i];
      const dot = prev.x * next.x + prev.z * next.z;
      const scale = widthDoubled / (1 + dot);
      offsets.push({
        x: loop[i].x + (prev.x + next.x) * scale,
        z: loop[i].z + (prev.z + next.z) * scale,
      });
    }
    for (let i = 0; i < count; i += 1) {
      const j = (i + 1) % count;
      const a2 = loop[i];
      const b2 = loop[j];
      const ax = originX + a2.x * worldPerDoubled;
      const az = originZ + a2.z * worldPerDoubled;
      const bx = originX + b2.x * worldPerDoubled;
      const bz = originZ + b2.z * worldPerDoubled;
      const cx = originX + offsets[j].x * worldPerDoubled;
      const cz = originZ + offsets[j].z * worldPerDoubled;
      const dx = originX + offsets[i].x * worldPerDoubled;
      const dz = originZ + offsets[i].z * worldPerDoubled;
      pushQuad(
        positions, normals, uvs, uv2s, indices,
        ax, innerY, az, bx, innerY, bz, cx, outerY, cz, dx, outerY, dz,
        TILE_WATER.bankNoiseScale,
      );
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(uv2s), 2));
  geometry.setIndex(new BufferAttribute(new Uint32Array(indices), 1));
  return geometry;
}

export function waterAlbedoField({ cells, originX, originZ, cellSize, domain, palette, size = TILE_WATER.fieldSize }) {
  const cellSet = new Set(cells.map((cell) => `${cell.column},${cell.row}`));
  const worldPerDoubled = cellSize / 2;
  const inside = new Uint8Array(size * size);
  for (let j = 0; j < size; j += 1) {
    const v = 1 - (j + 0.5) / size;
    const wz = domain.z0 + v * domain.h;
    const dz2 = (wz - originZ) / worldPerDoubled;
    const row = Math.floor((dz2 + 1) / 2);
    for (let i = 0; i < size; i += 1) {
      const u = (i + 0.5) / size;
      const wx = domain.x0 + u * domain.w;
      const dx2 = (wx - originX) / worldPerDoubled;
      const col = Math.floor((dx2 + 1) / 2);
      if (cellSet.has(`${col},${row}`)) inside[j * size + i] = 1;
    }
  }
  const dist = new Float32Array(size * size);
  const inf = size * size * 4;
  for (let i = 0; i < size * size; i += 1) dist[i] = inside[i] ? inf : 0;
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const k = j * size + i;
      let best = dist[k];
      if (i > 0) best = Math.min(best, dist[k - 1] + 1);
      if (j > 0) {
        best = Math.min(best, dist[k - size] + 1);
        if (i > 0) best = Math.min(best, dist[k - size - 1] + Math.SQRT2);
        if (i < size - 1) best = Math.min(best, dist[k - size + 1] + Math.SQRT2);
      }
      dist[k] = best;
    }
  }
  for (let j = size - 1; j >= 0; j -= 1) {
    for (let i = size - 1; i >= 0; i -= 1) {
      const k = j * size + i;
      let best = dist[k];
      if (i < size - 1) best = Math.min(best, dist[k + 1] + 1);
      if (j < size - 1) {
        best = Math.min(best, dist[k + size] + 1);
        if (i < size - 1) best = Math.min(best, dist[k + size + 1] + Math.SQRT2);
        if (i > 0) best = Math.min(best, dist[k + size - 1] + Math.SQRT2);
      }
      dist[k] = best;
    }
  }
  const texelWorld = (domain.w / size + domain.h / size) / 2;
  const deep = scaleColor(palette.water, 0.3);
  const shallow = mix(palette.water, WHITE, 0.14);
  const foamColor = mix(palette.water, WHITE, 0.5);
  const data = new Uint8ClampedArray(size * size * 4);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const k = j * size + i;
      const o = k * 4;
      const distWorld = dist[k] * texelWorld;
      const grain = 0.94 + 0.12 * hash2(i, j);
      let color;
      if (inside[k]) {
        const depthT = smoothstep(0, TILE_WATER.shallowDepth, distWorld);
        color = mix(shallow, deep, depthT);
        if (distWorld < TILE_WATER.foamDepth) {
          const dash = hash2(Math.floor(i / 6), Math.floor(j / 6));
          const foamT = (1 - distWorld / TILE_WATER.foamDepth) * smoothstep(0.35, 0.75, dash);
          color = mix(color, foamColor, clamp01(foamT * 1.4));
        }
      } else {
        color = shallow;
      }
      data[o] = byte(color.r * grain);
      data[o + 1] = byte(color.g * grain);
      data[o + 2] = byte(color.b * grain);
      data[o + 3] = 255;
    }
  }
  return { width: size, height: size, data };
}

export function rippleField(size = TILE_WATER.rippleFieldSize) {
  const data = new Uint8ClampedArray(size * size * 4);
  const center = (size - 1) / 2;
  const radius = size / 2;
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const o = (j * size + i) * 4;
      const dx = (i - center) / radius;
      const dz = (j - center) / radius;
      const d = Math.hypot(dx, dz);
      const ring =
        Math.exp(-(((d - 0.32) / 0.075) ** 2)) * 1 +
        Math.exp(-(((d - 0.54) / 0.095) ** 2)) * 0.75 +
        Math.exp(-(((d - 0.78) / 0.11) ** 2)) * 0.45;
      const edge = smoothstep(1.05, 0.8, d);
      const breakup = 0.72 + 0.28 * hash2(i, j);
      const alpha = clamp01(ring * edge * breakup);
      data[o] = 255;
      data[o + 1] = 255;
      data[o + 2] = 255;
      data[o + 3] = byte(alpha);
    }
  }
  return { width: size, height: size, data };
}

function canvasTexture(name, field) {
  if (textureCache.has(name)) return textureCache.get(name);
  const canvas = document.createElement("canvas");
  canvas.width = field.width;
  canvas.height = field.height;
  const context = canvas.getContext("2d");
  const image = context.createImageData(field.width, field.height);
  image.data.set(field.data);
  context.putImageData(image, 0, 0);
  const texture = new CanvasTexture(canvas);
  textureCache.set(name, texture);
  return texture;
}

function paletteKey(palette) {
  return ["water", "ground", "groundAccent", "perimeter"].map((key) => colorHex(palette[key])).join("");
}

function groundTop() {
  return SCENERY.ground.y + SCENERY.ground.thickness / 2;
}

function surfaceMaterial(cells, originX, originZ, cellSize, palette, domain) {
  const key = `tile-water:surface:${clusterSignature(cells, originX, originZ, cellSize)}:${paletteKey(palette)}`;
  if (materialCache.has(key)) return materialCache.get(key);
  const field = waterAlbedoField({ cells, originX, originZ, cellSize, domain, palette, size: TILE_WATER.fieldSize });
  const lum = luminance(palette.water);
  const dark = 1 - lum;
  const material = new MeshStandardMaterial({
    color: 0xffffff,
    map: canvasTexture(`${key}:map`, field),
    roughness: Math.min(0.55, Math.max(0.2, 0.52 - 0.32 * dark)),
    metalness: Math.min(0.16, Math.max(0.03, 0.04 + 0.12 * dark)),
    emissive: colorValue(mix(palette.water, WHITE, 0.3)),
    emissiveIntensity: 0.07 + 0.08 * dark,
  });
  materialCache.set(key, material);
  return material;
}

function bankTexture(palette) {
  const name = `tile-water:banktex:${paletteKey(palette)}`;
  if (textureCache.has(name)) return textureCache.get(name);
  const size = 128;
  const data = new Uint8ClampedArray(size * size * 4);
  const base = mix(palette.groundAccent, BLACK, TILE_WATER.bankDarken);
  const light = mix(palette.groundAccent, WHITE, 0.16);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const o = (j * size + i) * 4;
      const grain = hash2(i, j);
      const speck = hash2(i * 3 + 11, j * 5 + 7);
      const color = grain > 0.82 ? light : speck > 0.9 ? scaleColor(base, 0.82) : base;
      const shade = 0.9 + 0.2 * hash2(i + 31, j + 17);
      data[o] = byte(color.r * shade);
      data[o + 1] = byte(color.g * shade);
      data[o + 2] = byte(color.b * shade);
      data[o + 3] = 255;
    }
  }
  const texture = canvasTexture(name, { width: size, height: size, data });
  textureCache.set(name, texture);
  return texture;
}

function bankMaterial(palette) {
  const name = `tile-water:bank:${paletteKey(palette)}`;
  if (materialCache.has(name)) return materialCache.get(name);
  const base = mix(palette.groundAccent, BLACK, TILE_WATER.bankDarken);
  const material = new MeshStandardMaterial({
    color: colorValue(base),
    map: bankTexture(palette),
    roughness: 0.95,
    metalness: 0,
  });
  materialCache.set(name, material);
  return material;
}

function rippleTexture() {
  const name = "tile-water:rippletex";
  if (textureCache.has(name)) return textureCache.get(name);
  const texture = canvasTexture(name, rippleField());
  textureCache.set(name, texture);
  return texture;
}

function rippleCardMaterial(palette) {
  const tint = colorValue(mix(palette.water, WHITE, 0.62));
  const lum = luminance(palette.water);
  return new MeshStandardMaterial({
    color: tint,
    emissive: tint,
    emissiveIntensity: 0.8 + 0.9 * (1 - lum),
    map: rippleTexture(),
    transparent: true,
    opacity: 0,
    roughness: 0.6,
    metalness: 0,
    depthWrite: false,
  });
}

function rippleCardCount(cellCount) {
  if (cellCount >= 6) return TILE_WATER.rippleCardsMax;
  if (cellCount >= 2) return 2;
  return 1;
}

function pointInCluster(clusterSet, originX, originZ, cellSize, x, z) {
  const worldPerDoubled = cellSize / 2;
  const dx2 = (x - originX) / worldPerDoubled;
  const dz2 = (z - originZ) / worldPerDoubled;
  const col = Math.floor((dx2 + 1) / 2);
  const row = Math.floor((dz2 + 1) / 2);
  return clusterSet.has(`${col},${row}`);
}

export function createTileWater(scene) {
  const cardPool = [];
  const objects = [];
  let bound = null;

  function track(object) {
    objects.push(object);
    scene.add(object);
    return object;
  }

  function acquireCard(palette) {
    let card = cardPool.pop();
    if (!card) {
      const mesh = new Mesh(flatCardGeometry(1, 1), null);
      mesh.name = "water:ripple";
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.visible = false;
      card = { mesh, active: false };
    }
    card.material = rippleCardMaterial(palette);
    card.mesh.material = card.material;
    card.hidden = false;
    return card;
  }

  function spawnCard(card, cluster, rng) {
    const cell = cluster.cells[Math.floor(rng() * cluster.cells.length)];
    const half = cluster.cellSize / 2;
    card.x = cluster.originX + cell.column * cluster.cellSize + (rng() * 2 - 1) * half * 0.55;
    card.z = cluster.originZ + cell.row * cluster.cellSize + (rng() * 2 - 1) * half * 0.55;
    const heading = rng() * Math.PI * 2;
    const speed = TILE_WATER.rippleSpeedMin + rng() * TILE_WATER.rippleSpeedSpan;
    card.vx = Math.cos(heading) * speed;
    card.vz = Math.sin(heading) * speed;
    card.age = 0;
    card.life = TILE_WATER.rippleLifeMin + rng() * TILE_WATER.rippleLifeSpan;
  }

  function bind(plan, theme) {
    clear();
    const palette = theme?.palette;
    const tiles = plan?.tiles?.filter((tile) => tile.kind === "water") ?? [];
    if (!palette || tiles.length === 0) {
      bound = null;
      return;
    }
    const originX = plan.origin.x;
    const originZ = plan.origin.y;
    const cellSize = plan.cellSize;
    const surfaceY = groundTop() + TILE_WATER.surfaceLift;
    const bankInnerY = surfaceY - TILE_WATER.bankInnerDrop;
    const bankOuterY = groundTop() + TILE_WATER.bankOuterLift;
    bound = {
      palette,
      originX,
      originZ,
      cellSize,
      surfaceY,
      level: plan.level ?? 0,
      clusters: [],
    };
    for (const [index, clusterTiles] of clusterWaterCells(tiles).entries()) {
      const cells = clusterTiles.map((tile) => ({ column: tile.column, row: tile.row }));
      const signature = clusterSignature(cells, originX, originZ, cellSize);
      const domain = clusterDomain(cells, originX, originZ, cellSize, TILE_WATER.textureMargin);
      const surfaceGeoKey = `tile-water:surface:${signature}`;
      let surfaceGeo = geometryCache.get(surfaceGeoKey);
      if (!surfaceGeo) {
        surfaceGeo = surfaceGeometry(cells, originX, originZ, cellSize, domain, surfaceY);
        geometryCache.set(surfaceGeoKey, surfaceGeo);
      }
      const surface = new Mesh(surfaceGeo, surfaceMaterial(cells, originX, originZ, cellSize, palette, domain));
      surface.name = `water:surface:${index}`;
      surface.castShadow = false;
      surface.receiveShadow = true;
      track(surface);

      const bankGeoKey = `tile-water:bank:${signature}`;
      let bankGeo = geometryCache.get(bankGeoKey);
      if (!bankGeo) {
        bankGeo = bankGeometry(cells, originX, originZ, cellSize, bankInnerY, bankOuterY);
        geometryCache.set(bankGeoKey, bankGeo);
      }
      const bank = new Mesh(bankGeo, bankMaterial(palette));
      bank.name = `water:bank:${index}`;
      bank.castShadow = false;
      bank.receiveShadow = true;
      track(bank);

      const set = new Set(cells.map((cell) => `${cell.column},${cell.row}`));
      const spanX = domain.w - TILE_WATER.textureMargin * 2;
      const spanZ = domain.h - TILE_WATER.textureMargin * 2;
      const cardSize = Math.min(2.6, Math.max(1.2, Math.min(spanX, spanZ) * 0.42));
      const rng = mulberry32(((plan.level ?? 1) * 2654435761 + index * 40503 + cells.length * 97) >>> 0);
      const cluster = {
        cells,
        set,
        originX,
        originZ,
        cellSize,
        cardSize,
        rng,
        cards: [],
      };
      for (let cardIndex = 0; cardIndex < rippleCardCount(cells.length); cardIndex += 1) {
        const card = acquireCard(palette);
        card.mesh.name = `water:ripple:${index}:${cardIndex}`;
        const lum = luminance(palette.water);
        card.baseOpacity = 0.5 + 0.35 * (1 - lum);
        card.size = cardSize;
        spawnCard(card, cluster, rng);
        card.age = rng() * card.life * 0.6;
        card.mesh.visible = true;
        track(card.mesh);
        cluster.cards.push(card);
      }
      bound.clusters.push(cluster);
    }
  }

  function update(dt) {
    if (!bound || bound.clusters.length === 0) return false;
    const surfaceY = bound.surfaceY;
    for (const cluster of bound.clusters) {
      for (const card of cluster.cards) {
        card.age += dt;
        if (card.age >= card.life || !pointInCluster(cluster.set, bound.originX, bound.originZ, bound.cellSize, card.x, card.z)) {
          spawnCard(card, cluster, cluster.rng);
        } else {
          card.x += card.vx * dt;
          card.z += card.vz * dt;
        }
        const life = card.age / card.life;
        const fadeIn = smoothstep(0, 0.12, life);
        const fadeOut = smoothstep(0.72, 1, life);
        const opacity = card.baseOpacity * fadeIn * (1 - fadeOut);
        const scale = card.size * (0.72 + 0.55 * life);
        card.material.opacity = opacity;
        card.mesh.scale.set(scale, 1, scale);
        card.mesh.position.set(card.x, surfaceY + TILE_WATER.surfaceLift * 0.9, card.z);
        card.mesh.visible = card.hidden !== true && opacity > 0.01;
      }
    }
    return true;
  }

  function clear() {
    for (const object of objects.splice(0)) scene.remove(object);
    for (const cluster of bound?.clusters ?? []) {
      for (const card of cluster.cards) {
        card.active = false;
        card.mesh.visible = false;
        cardPool.push(card);
      }
    }
    bound = null;
  }

  function setRipplesVisible(visible) {
    for (const cluster of bound?.clusters ?? []) {
      for (const card of cluster.cards) card.hidden = !visible;
    }
  }

  function debug() {
    return (bound?.clusters ?? []).map((cluster, clusterIndex) => ({
      cluster: clusterIndex,
      cards: cluster.cards.map((card) => ({
        x: +card.x.toFixed(3),
        z: +card.z.toFixed(3),
        age: +card.age.toFixed(3),
        life: +card.life.toFixed(3),
        opacity: +card.material.opacity.toFixed(3),
        visible: card.mesh.visible,
        hidden: card.hidden === true,
      })),
    }));
  }

  function snapshot() {
    return {
      clusters: bound?.clusters.length ?? 0,
      surfaces: bound?.clusters.length ?? 0,
      banks: bound?.clusters.length ?? 0,
      ripples: bound?.clusters.reduce((sum, cluster) => sum + cluster.cards.length, 0) ?? 0,
    };
  }

  return { bind, update, clear, snapshot, setRipplesVisible, debug };
}
