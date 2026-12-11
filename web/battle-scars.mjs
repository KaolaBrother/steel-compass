import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Mesh,
  MeshStandardMaterial,
} from "@vrpai/sdk";
import { GHOST } from "../slice/tuning.mjs";
import { flatCardGeometry, uv2BoxGeometry } from "./fx-cards.mjs";

const SPAWN_MARKER = Object.freeze({ radius: 0.5, height: 0.02, lift: 0.02 });

function colorHex(color) {
  const channel = (value) => {
    const byte = Math.max(0, Math.min(255, Math.round(value * 255)));
    return byte.toString(16).padStart(2, "0");
  };
  return `#${channel(color.r)}${channel(color.g)}${channel(color.b)}`;
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const SPAWN_PAD_TOP = SPAWN_MARKER.lift + SPAWN_MARKER.height / 2;

export const SCAR_LAYERS = Object.freeze([
  Object.freeze({ name: "ground", y: 0 }),
  Object.freeze({ name: "tracks", y: 0.003 }),
  Object.freeze({ name: "scorch", y: 0.006 }),
  Object.freeze({ name: "rubbleDust", y: 0.018 }),
  Object.freeze({ name: "wreckStain", y: 0.022 }),
  Object.freeze({ name: "spawnPads", y: SPAWN_PAD_TOP }),
  Object.freeze({ name: "telegraphs", y: 0.05 }),
  Object.freeze({ name: "pickupRings", y: 0.05 }),
]);

const LAYER = Object.freeze(Object.fromEntries(SCAR_LAYERS.map((layer) => [layer.name, layer.y])));

export const BATTLE_SCARS = Object.freeze({
  scorchCap: 48,
  wreckCap: 12,
  scorchStep: 0.0002,
  scorchOpacity: 0.92,
  fadeSeconds: 0.6,
  fadeFloor: 0.02,
  rubbleMaxHeight: 0.25,
  wreckMaxHeight: 0.2,
  bossWreckScale: 1.6,
  size: Object.freeze({ tank: 2.2, blast: 3, boss: 4.5, chunk: 2.4, track: 1.9 }),
  blastRadius: 3.5,
  trackCap: 24,
  trackOpacity: 0.85,
});

const SCORCH_VARIANTS = 3;
const RUBBLE_VARIANTS = 3;
const WRECK_VARIANTS = 3;
const CHUNK_RECT = Object.freeze([0.03, 0.03, 0.47, 0.97]);
const STAIN_RECT = Object.freeze([0.5, 0, 1, 1]);
const BLAST_EVENTS = new Set(["mortar-impact", "missile-impact", "missile-ground-impact", "missile-wall-impact"]);

const textures = new Map();
const materials = new Map();
const geometries = new Map();

function cached(store, key, create) {
  if (!store.has(key)) store.set(key, create());
  return store.get(key);
}

function canvasTexture(key, width, height, draw, scale = 1) {
  return cached(textures, key, () => {
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.scale(scale, scale);
    draw(context, width, height);
    return new CanvasTexture(canvas);
  });
}

function rgba(color, alpha, shade = 1) {
  const channel = (value) => Math.round(Math.max(0, Math.min(1, value * shade)) * 255);
  return `rgba(${channel(color.r)},${channel(color.g)},${channel(color.b)},${alpha})`;
}

function mix(a, b, amount) {
  return { r: a.r + (b.r - a.r) * amount, g: a.g + (b.g - a.g) * amount, b: a.b + (b.b - a.b) * amount };
}

const SOOT = Object.freeze({ r: 0.07, g: 0.06, b: 0.05 });
const CHAR = Object.freeze({ r: 0.2, g: 0.19, b: 0.18 });

function softBlob(g, x, y, radius, color, alpha) {
  const gradient = g.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, rgba(color, alpha));
  gradient.addColorStop(0.6, rgba(color, alpha * 0.78));
  gradient.addColorStop(1, rgba(color, 0));
  g.fillStyle = gradient;
  g.beginPath();
  g.arc(x, y, radius, 0, Math.PI * 2);
  g.fill();
}

export function scorchTexture(variant) {
  return canvasTexture(`scar:scorch:${variant}`, 128, 128, (g, width, height) => {
    g.clearRect(0, 0, width, height);
    const random = mulberry32(911 + variant * 131);
    const cx = width / 2;
    const cy = height / 2;
    softBlob(g, cx, cy, width * 0.49, SOOT, 0.85);
    softBlob(g, cx, cy, width * 0.34, SOOT, 0.9);
    const lobes = 5 + variant * 2;
    for (let index = 0; index < lobes; index += 1) {
      const angle = (index / lobes) * Math.PI * 2 + random() * 0.6;
      const reach = width * (0.16 + random() * 0.14);
      softBlob(g, cx + Math.cos(angle) * reach, cy + Math.sin(angle) * reach, width * (0.1 + random() * 0.1), SOOT, 0.6);
    }
    for (let index = 0; index < 60; index += 1) {
      const angle = random() * Math.PI * 2;
      const reach = random() * width * 0.42;
      g.fillStyle = rgba(SOOT, 0.25 + random() * 0.3);
      g.fillRect(cx + Math.cos(angle) * reach, cy + Math.sin(angle) * reach, 2, 2);
    }
  }, 0.5);
}

function rubbleTexture(palette) {
  const key = `scar:rubble:${colorHex(palette.brick)}:${colorHex(palette.mortar)}:${colorHex(palette.groundAccent)}`;
  return canvasTexture(key, 256, 128, (g, width, height) => {
    g.clearRect(0, 0, width, height);
    const half = width / 2;
    const random = mulberry32(4271);
    g.fillStyle = rgba(palette.brick, 1);
    g.fillRect(0, 0, half, height);
    for (let index = 0; index < 220; index += 1) {
      const tone = random() < 0.5 ? palette.mortar : mix(palette.brick, SOOT, 0.35);
      g.fillStyle = rgba(tone, 0.55);
      g.fillRect(random() * half, random() * height, 3, 3);
    }
    g.fillStyle = rgba(mix(palette.brick, { r: 1, g: 1, b: 1 }, 0.18), 1);
    g.fillRect(0, 0, half, 6);
    g.fillStyle = rgba(mix(mix(palette.groundAccent, palette.mortar, 0.5), SOOT, 0.25), 1);
    g.fillRect(half, 0, half, height);
    for (let index = 0; index < 90; index += 1) {
      g.fillStyle = rgba(mix(palette.mortar, palette.brick, random()), 1);
      g.fillRect(half + half * (0.25 + random() * 0.5), height * (0.25 + random() * 0.5), 2, 2);
    }
  });
}

function wreckTexture() {
  return canvasTexture("scar:wreck", 256, 128, (g, width, height) => {
    g.clearRect(0, 0, width, height);
    const half = width / 2;
    const random = mulberry32(6007);
    g.fillStyle = rgba(CHAR, 1);
    g.fillRect(0, 0, half, height);
    for (let index = 0; index < 160; index += 1) {
      g.fillStyle = rgba(random() < 0.5 ? SOOT : { r: 0.42, g: 0.2, b: 0.1 }, 0.6);
      g.fillRect(random() * half, random() * height, 3, 3);
    }
    g.fillStyle = rgba(SOOT, 1);
    g.fillRect(half, 0, half, height);
    g.fillStyle = rgba(CHAR, 1);
    const tread = height * 0.11;
    for (const offset of [-0.24, 0.24]) {
      const y = height / 2 + offset * height - tread / 2;
      g.fillRect(half + half * 0.16, y, half * 0.68, tread);
    }
    g.fillStyle = rgba(SOOT, 1);
    for (const offset of [-0.24, 0.24]) {
      const y = height / 2 + offset * height - tread / 2;
      for (let step = 0; step < 8; step += 1) {
        g.fillRect(half + half * (0.18 + step * 0.085), y, 3, tread);
      }
    }
    g.fillStyle = rgba({ r: 0.3, g: 0.28, b: 0.26 }, 1);
    for (const [px, py, pw, ph] of [[0.36, 0.38, 0.2, 0.12], [0.52, 0.5, 0.14, 0.16], [0.42, 0.58, 0.12, 0.08]]) {
      g.fillRect(half + half * px, height * py, half * pw, height * ph);
    }
  }, 0.5);
}

function trackTexture() {
  return canvasTexture("scar:track", 64, 128, (g, width, height) => {
    g.clearRect(0, 0, width, height);
    const tread = height * 0.09;
    for (const edge of [0.16, 0.62]) {
      for (let step = 0; step < 8; step += 1) {
        g.fillStyle = rgba(SOOT, 0.55 + (step % 2) * 0.2);
        g.fillRect(width * edge, height * 0.06 + step * (height * 0.11), width * 0.22, tread);
      }
    }
    for (let index = 0; index < 30; index += 1) {
      const random = mulberry32(733 + index * 17);
      g.fillStyle = rgba(SOOT, 0.15 + random() * 0.2);
      g.fillRect(width * (0.1 + random() * 0.8), random() * height, 2, 2);
    }
  }, 0.5);
}

function scarMaterial(key, map) {
  return cached(materials, key, () => new MeshStandardMaterial({
    color: 0xffffff,
    map,
    roughness: 0.95,
  }));
}

export function rubbleMaterial(palette) {
  const texture = rubbleTexture(palette);
  return scarMaterial(`rubble:${colorHex(palette.brick)}:${colorHex(palette.mortar)}:${colorHex(palette.groundAccent)}`, texture);
}

function wreckMaterial() {
  return scarMaterial("wreck", wreckTexture());
}

function appendPart(buffers, base, part) {
  const positions = base.getAttribute("position").array;
  const normals = base.getAttribute("normal").array;
  const uvs = base.getAttribute("uv").array;
  const indices = base.getIndex().array;
  const cos = Math.cos(part.yaw ?? 0);
  const sin = Math.sin(part.yaw ?? 0);
  const [u0, v0, u1, v1] = part.rect;
  const offset = buffers.positions.length / 3;
  for (let vertex = 0; vertex < positions.length / 3; vertex += 1) {
    const px = positions[vertex * 3] * part.sx;
    const py = positions[vertex * 3 + 1] * part.sy;
    const pz = positions[vertex * 3 + 2] * part.sz;
    buffers.positions.push(px * cos + pz * sin + part.x, py + part.y, -px * sin + pz * cos + part.z);
    const nx = normals[vertex * 3] / part.sx;
    const ny = normals[vertex * 3 + 1] / part.sy;
    const nz = normals[vertex * 3 + 2] / part.sz;
    const length = Math.hypot(nx, ny, nz) || 1;
    buffers.normals.push((nx * cos + nz * sin) / length, ny / length, (-nx * sin + nz * cos) / length);
    buffers.uvs.push(u0 + uvs[vertex * 2] * (u1 - u0), v0 + uvs[vertex * 2 + 1] * (v1 - v0));
  }
  for (const index of indices) buffers.indices.push(index + offset);
}

function stainFan(outline) {
  const positions = [0, 0, 0];
  const normals = [0, 1, 0];
  const uvs = [0.5, 0.5];
  const indices = [];
  const count = outline.length;
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    const x = Math.cos(angle) * outline[index];
    const z = Math.sin(angle) * outline[index];
    positions.push(x, 0, z);
    normals.push(0, 1, 0);
    uvs.push(x + 0.5, z + 0.5);
    indices.push(0, 1 + ((index + 1) % count), 1 + index);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
  return geometry;
}

function stainOutline(random) {
  return Array.from({ length: 14 }, () => 0.3 + random() * 0.14);
}

export function scarGeometry(parts) {
  const buffers = { positions: [], normals: [], uvs: [], indices: [] };
  for (const part of parts) {
    const base = part.kind === "box" ? uv2BoxGeometry(1, 1, 1) : stainFan(part.outline);
    appendPart(buffers, base, part);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(buffers.positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(buffers.normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(buffers.uvs), 2));
  geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(buffers.uvs.length), 2));
  geometry.setIndex(new BufferAttribute(new Uint16Array(buffers.indices), 1));
  return geometry;
}

export function rubbleParts(variant) {
  const random = mulberry32(1301 + variant * 977);
  const count = 5 + variant;
  const parts = [{ kind: "stain", outline: stainOutline(random), sx: 2.05, sy: 1, sz: 2.05, x: 0, y: LAYER.rubbleDust, z: 0, yaw: variant * 0.7, rect: STAIN_RECT }];
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2 + random() * 0.8;
    const reach = 0.15 + random() * 0.5;
    const height = 0.1 + random() * 0.1;
    const lift = index < 2 ? 0 : random() * 0.04;
    parts.push({
      kind: "box",
      sx: 0.28 + random() * 0.22,
      sy: height,
      sz: 0.2 + random() * 0.16,
      x: Math.cos(angle) * reach,
      y: lift + height / 2,
      z: Math.sin(angle) * reach,
      yaw: random() * Math.PI,
      rect: CHUNK_RECT,
    });
  }
  return parts;
}

export function wreckParts(variant) {
  const random = mulberry32(7717 + variant * 409);
  const count = 2 + (variant % 2);
  const parts = [{ kind: "stain", outline: stainOutline(random), sx: 1.5, sy: 1, sz: 1.5, x: 0, y: LAYER.wreckStain, z: 0, yaw: 0, rect: STAIN_RECT }];
  for (let index = 0; index < count; index += 1) {
    const angle = random() * Math.PI * 2;
    const reach = 0.15 + random() * 0.35;
    const height = 0.08 + random() * 0.1;
    parts.push({
      kind: "box",
      sx: 0.22 + random() * 0.2,
      sy: height,
      sz: 0.16 + random() * 0.14,
      x: Math.cos(angle) * reach,
      y: height / 2,
      z: Math.sin(angle) * reach,
      yaw: random() * Math.PI,
      rect: CHUNK_RECT,
    });
  }
  return parts;
}

function rubbleGeometry(variant) {
  return cached(geometries, `rubble:${variant}`, () => scarGeometry(rubbleParts(variant)));
}

function wreckGeometry(variant) {
  return cached(geometries, `wreck:${variant}`, () => scarGeometry(wreckParts(variant)));
}

export function cellHash(column, row) {
  let hash = (Math.imul(column + 101, 73856093) ^ Math.imul(row + 211, 19349663)) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 15), 2246822519) >>> 0;
  return (hash ^ (hash >>> 13)) >>> 0;
}

export function rubbleVariant(column, row) {
  return cellHash(column, row) % RUBBLE_VARIANTS;
}

function rubbleYaw(column, row) {
  return ((cellHash(column, row) >>> 4) % 4) * (Math.PI / 2);
}

export function scorchHeight(slot) {
  return LAYER.scorch + slot * BATTLE_SCARS.scorchStep;
}

function scarMesh(name, geometry, material) {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

export function createBattleScars(scene, options = {}) {
  const groundTop = options.groundTop ?? -0.55;
  const scorches = [];
  const wrecks = [];
  const tracks = [];
  const rubble = new Map();
  const chunkScars = new Map();
  let stageScene = null;
  let palette = null;
  let sequence = 0;
  let wreckSequence = 0;

  function placeTrack(x, z, fx, fy) {
    let card = tracks.find((entry) => !entry.active);
    if (!card && tracks.length < BATTLE_SCARS.trackCap) {
      const slot = tracks.length;
      const material = new MeshStandardMaterial({
        color: 0xffffff,
        map: trackTexture(),
        transparent: true,
        opacity: BATTLE_SCARS.trackOpacity,
        depthWrite: false,
        roughness: 1,
      });
      const mesh = new Mesh(flatCardGeometry(1, 1.6), material);
      mesh.name = `scar:track:${slot}`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = -1;
      mesh.visible = false;
      scene.add(mesh);
      card = { slot, mesh, material, active: false, age: 0 };
      tracks.push(card);
    }
    if (!card) card = tracks.reduce((oldest, entry) => (entry.age > oldest.age ? entry : oldest));
    card.active = true;
    card.age = 0;
    card.material.opacity = BATTLE_SCARS.trackOpacity;
    card.mesh.position.set(x, groundTop + LAYER.tracks + card.slot * BATTLE_SCARS.scorchStep, z);
    card.mesh.scale.set(BATTLE_SCARS.size.track, 1, BATTLE_SCARS.size.track);
    card.mesh.rotation.y = Math.atan2(-fx, -fy);
    card.mesh.visible = true;
  }

  function placeScorch(x, z, size) {
    sequence += 1;
    let card = scorches.find((entry) => !entry.active);
    if (!card && scorches.length < BATTLE_SCARS.scorchCap) {
      const slot = scorches.length;
      const material = new MeshStandardMaterial({
        color: 0xffffff,
        map: scorchTexture(slot % SCORCH_VARIANTS),
        transparent: true,
        opacity: BATTLE_SCARS.scorchOpacity,
        depthWrite: false,
        roughness: 1,
      });
      const mesh = new Mesh(flatCardGeometry(1, 1), material);
      mesh.name = `scar:scorch:${slot}`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = -1;
      mesh.visible = false;
      scene.add(mesh);
      card = { slot, mesh, material, active: false, fading: false, born: 0, opacity: BATTLE_SCARS.scorchOpacity };
      scorches.push(card);
    }
    if (!card) {
      card = scorches.find((entry) => entry.fading)
        ?? scorches.reduce((oldest, entry) => (entry.born < oldest.born ? entry : oldest));
    }
    card.active = true;
    card.fading = false;
    card.born = sequence;
    if (card.opacity !== BATTLE_SCARS.scorchOpacity) {
      card.opacity = BATTLE_SCARS.scorchOpacity;
      card.material.opacity = card.opacity;
    }
    card.mesh.position.set(x, groundTop + scorchHeight(card.slot), z);
    card.mesh.scale.set(size, 1, size);
    card.mesh.rotation.y = (sequence * 2.399963) % (Math.PI * 2);
    card.mesh.visible = true;
    const live = scorches.filter((entry) => entry.active && !entry.fading);
    if (live.length >= BATTLE_SCARS.scorchCap) {
      const oldest = live.reduce((first, entry) => (entry.born < first.born ? entry : first));
      oldest.fading = true;
    }
    return card;
  }

  function chunkScar(event) {
    const held = chunkScars.get(event.chunk);
    if (held && held.card.active && held.card.born === held.born) return false;
    const card = placeScorch(event.x, event.y, BATTLE_SCARS.size.chunk);
    chunkScars.set(event.chunk, { card, born: card.born });
    return true;
  }

  function placeWreck(x, z, scale) {
    wreckSequence += 1;
    let wreck = wrecks.find((entry) => !entry.active);
    if (!wreck && wrecks.length < BATTLE_SCARS.wreckCap) {
      const slot = wrecks.length;
      const mesh = scarMesh(`scar:wreck:${slot}`, wreckGeometry(slot % WRECK_VARIANTS), wreckMaterial());
      mesh.visible = false;
      scene.add(mesh);
      wreck = { slot, mesh, active: false, born: 0 };
      wrecks.push(wreck);
    }
    if (!wreck) wreck = wrecks.reduce((oldest, entry) => (entry.born < oldest.born ? entry : oldest));
    wreck.active = true;
    wreck.born = wreckSequence;
    wreck.mesh.position.set(x, groundTop, z);
    wreck.mesh.scale.set(scale, 1, scale);
    wreck.mesh.rotation.y = (wreckSequence * 1.618034) % (Math.PI * 2);
    wreck.mesh.visible = true;
  }

  function tankDeath(x, z, boss) {
    placeScorch(x, z, boss ? BATTLE_SCARS.size.boss : BATTLE_SCARS.size.tank);
    placeWreck(x, z, boss ? BATTLE_SCARS.bossWreckScale : 1);
  }

  function handle(event) {
    if (event.type === "enemy-destroyed") {
      tankDeath(event.x, event.y, event.variant === "boss");
      return true;
    }
    if (event.type === "player-destroyed") {
      tankDeath(event.x, event.y, false);
      return true;
    }
    if (BLAST_EVENTS.has(event.type)) {
      if (!Number.isFinite(event.x) || !Number.isFinite(event.y)) return false;
      placeScorch(event.x, event.y, BATTLE_SCARS.size.blast);
      return true;
    }
    if (event.type === "bomb-exploded" && event.position) {
      placeScorch(event.position.x, event.position.z, BATTLE_SCARS.size.blast);
      return true;
    }
    if (event.type === "prop-triggered" && Number.isFinite(event.blast) && Number.isFinite(event.x) && Number.isFinite(event.y)) {
      placeScorch(event.x, event.y, BATTLE_SCARS.size.blast * (event.blast / BATTLE_SCARS.blastRadius));
      return true;
    }
    if ((event.type === "chunk-collapsed" || event.type === "chunk-cleared") && Number.isInteger(event.chunk) && Number.isFinite(event.x)) {
      return chunkScar(event);
    }
    if (event.type === "ghost-track" && Number.isFinite(event.x) && Number.isFinite(event.y)) {
      placeTrack(event.x, event.y, Number.isFinite(event.fx) ? event.fx : 0, Number.isFinite(event.fy) ? event.fy : -1);
      return true;
    }
    return false;
  }

  function dropRubble(key, restoreWall) {
    const entry = rubble.get(key);
    if (!entry) return;
    scene.remove(entry.mesh);
    rubble.delete(key);
    if (!restoreWall || !stageScene) return;
    const wallMesh = stageScene.walls.cells.get(key)?.entry.mesh;
    if (wallMesh && wallMesh.parent !== scene) scene.add(wallMesh);
  }

  function reconcileRubble(walls) {
    if (!stageScene || !walls) return false;
    let changed = false;
    for (const [key, cell] of stageScene.walls.cells) {
      if (cell.tile.kind !== "brick") continue;
      const wall = walls.get(key);
      const rubbled = Boolean(wall) && !wall.alive && wall.element === "brick";
      const wallMesh = cell.entry.mesh;
      if (rubbled) {
        if (wallMesh.parent === scene) {
          scene.remove(wallMesh);
          changed = true;
        }
        if (!rubble.has(key)) {
          const { column, row } = cell.tile;
          const mesh = scarMesh(`scar:rubble:${column}:${row}`, rubbleGeometry(rubbleVariant(column, row)), rubbleMaterial(palette));
          mesh.position.set(cell.tile.x, groundTop, cell.tile.z);
          mesh.rotation.y = rubbleYaw(column, row);
          scene.add(mesh);
          rubble.set(key, { mesh, column, row });
          changed = true;
        }
      } else if (rubble.has(key)) {
        dropRubble(key, true);
        changed = true;
      } else if (wallMesh.parent !== scene) {
        scene.add(wallMesh);
        changed = true;
      }
    }
    return changed;
  }

  function clearTransient() {
    let changed = false;
    for (const card of scorches) {
      if (!card.active && !card.mesh.visible) continue;
      card.active = false;
      card.fading = false;
      card.mesh.visible = false;
      changed = true;
    }
    for (const wreck of wrecks) {
      if (!wreck.active && !wreck.mesh.visible) continue;
      wreck.active = false;
      wreck.mesh.visible = false;
      changed = true;
    }
    for (const card of tracks) {
      if (!card.active && !card.mesh.visible) continue;
      card.active = false;
      card.age = 0;
      card.mesh.visible = false;
      changed = true;
    }
    return changed;
  }

  return {
    bind(nextStageScene, slice, theme) {
      let changed = clearTransient();
      if (nextStageScene !== stageScene) {
        for (const key of [...rubble.keys()]) dropRubble(key, false);
        stageScene = nextStageScene;
        changed = true;
      }
      if (theme?.palette) palette = theme.palette;
      if (reconcileRubble(slice?.stage?.walls)) changed = true;
      return changed;
    },
    update(dt, events, slice) {
      let changed = false;
      for (const event of events ?? []) {
        if (handle(event)) changed = true;
      }
      for (const card of scorches) {
        if (!card.fading) continue;
        card.opacity -= (dt / BATTLE_SCARS.fadeSeconds) * BATTLE_SCARS.scorchOpacity;
        if (card.opacity <= BATTLE_SCARS.fadeFloor) {
          card.opacity = BATTLE_SCARS.fadeFloor;
          card.material.opacity = card.opacity;
          card.active = false;
          card.fading = false;
          card.mesh.visible = false;
        } else {
          card.material.opacity = card.opacity;
        }
        changed = true;
      }
      for (const card of tracks) {
        if (!card.active) continue;
        card.age += dt;
        const left = 1 - card.age / GHOST.trackFade;
        if (left <= BATTLE_SCARS.fadeFloor) {
          card.material.opacity = BATTLE_SCARS.fadeFloor;
          card.active = false;
          card.mesh.visible = false;
        } else {
          card.material.opacity = BATTLE_SCARS.trackOpacity * left;
        }
        changed = true;
      }
      if (reconcileRubble(slice?.stage?.walls)) changed = true;
      return changed;
    },
    clear() {
      const changed = clearTransient();
      chunkScars.clear();
      for (const key of [...rubble.keys()]) dropRubble(key, false);
      stageScene = null;
      return changed;
    },
    snapshot() {
      return {
        scorch: scorches.filter((card) => card.active).length,
        scorchFading: scorches.filter((card) => card.fading).length,
        scorchPool: scorches.length,
        wreck: wrecks.filter((wreck) => wreck.active).length,
        wreckPool: wrecks.length,
        chunkScars: [...chunkScars.keys()],
        rubble: [...rubble.values()].map((entry) => ({ column: entry.column, row: entry.row, variant: rubbleVariant(entry.column, entry.row) })),
        scorches: scorches.filter((card) => card.active).map((card) => ({ x: card.mesh.position.x, z: card.mesh.position.z, size: card.mesh.scale.x, opacity: card.opacity })),
        wrecks: wrecks.filter((wreck) => wreck.active).map((wreck) => ({ x: wreck.mesh.position.x, z: wreck.mesh.position.z, scale: wreck.mesh.scale.x })),
        tracks: tracks.filter((card) => card.active).map((card) => ({ x: card.mesh.position.x, z: card.mesh.position.z, opacity: card.material.opacity })),
        trackPool: tracks.length,
      };
    },
  };
}
