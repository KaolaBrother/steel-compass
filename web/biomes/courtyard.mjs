import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
} from "@vrpai/sdk";
import { uv2BoxGeometry, uv2CylinderGeometry } from "../fx-cards.mjs";
import { SCENERY, colorHex, mulberry32 } from "../stage-plan.mjs";

const SKIRT_TOP = -0.57;
const WALL_TOP = SCENERY.boundary.height;

const WHITE = Object.freeze({ r: 1, g: 1, b: 1 });
const BLACK = Object.freeze({ r: 0, g: 0, b: 0 });

const canvases = new Map();
const textures = new Map();
const materials = new Map();
const geometries = new Map();
const surroundCache = new Map();
const trimCache = new Map();

function mix(a, b, t) {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

function shade(color, f) {
  return { r: color.r * f, g: color.g * f, b: color.b * f };
}

function rgba(color, alpha) {
  const channel = (value) => Math.max(0, Math.min(255, Math.round(value * 255)));
  return `rgba(${channel(color.r)},${channel(color.g)},${channel(color.b)},${alpha})`;
}

function canvasTexture(key, canvas, repeat = null) {
  if (textures.has(key)) return textures.get(key);
  const texture = new CanvasTexture(canvas);
  texture.name = key;
  if (repeat) {
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat = repeat;
  }
  textures.set(key, texture);
  return texture;
}

function material(key, params) {
  if (!materials.has(key)) materials.set(key, new MeshStandardMaterial(params));
  return materials.get(key);
}

function geometry(key, make) {
  if (!geometries.has(key)) geometries.set(key, make());
  return geometries.get(key);
}

function paintCanvas(key, size, draw) {
  if (canvases.has(key)) return canvases.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  draw(canvas.getContext("2d"), size);
  canvases.set(key, canvas);
  return canvas;
}

function groundCanvas(palette) {
  const key = `courtyard:ground:${colorHex(palette.ground)}`;
  return paintCanvas(key, 512, (g, w) => {
    const h = w;
    const rand = mulberry32(0x9e3779b9);
    const earth = shade(palette.ground, 0.58);
    const earthDark = shade(mix(earth, BLACK, 0.22), 0.96);
    const earthLight = shade(mix(earth, WHITE, 0.1), 1.02);
    g.fillStyle = colorHex(earth);
    g.fillRect(0, 0, w, h);
    for (let index = 0; index < 26; index += 1) {
      const cx = rand() * w;
      const cy = rand() * h;
      const radius = 40 + rand() * 110;
      g.fillStyle = rgba(rand() < 0.5 ? earthDark : earthLight, 0.16);
      g.beginPath();
      g.arc(cx, cy, radius, 0, Math.PI * 2);
      g.fill();
    }
    for (let index = 0; index < 5200; index += 1) {
      g.fillStyle = rand() < 0.5 ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.05)";
      g.fillRect(Math.floor(rand() * w), Math.floor(rand() * h), 1 + Math.floor(rand() * 2), 1 + Math.floor(rand() * 2));
    }
    const margin = 0.05;
    const x0 = margin * w;
    const y0 = margin * h;
    const x1 = (1 - margin) * w;
    const y1 = (1 - margin) * h;
    const cobble = mix(earth, WHITE, 0.32);
    const cobbleDark = shade(mix(earth, BLACK, 0.18), 0.98);
    const joint = shade(mix(earth, BLACK, 0.42), 0.82);
    const spanX = x1 - x0;
    const spanY = y1 - y0;
    const cols = 15;
    const rows = 15;
    const cw = spanX / cols;
    const ch = spanY / rows;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const offset = row % 2 === 0 ? 0 : cw * 0.5;
        const px = x0 + ((col * cw + offset) % spanX);
        const py = y0 + row * ch;
        const jitter = rand();
        if (jitter < 0.07) continue;
        const inset = 1.6 + rand() * 1.6;
        const base = rand() < 0.1 ? cobbleDark : cobble;
        const shadeFactor = 0.94 + rand() * 0.12;
        g.fillStyle = colorHex(shade(base, shadeFactor));
        g.fillRect(px + inset, py + inset, cw - inset * 2, ch - inset * 2);
        g.fillStyle = rgba(mix(base, WHITE, 0.4), 0.28);
        g.fillRect(px + inset, py + inset, cw - inset * 2, 1.4);
      }
    }
    g.fillStyle = rgba(joint, 0.42);
    for (let line = 0; line <= rows; line += 1) {
      g.fillRect(x0, y0 + line * ch - 0.7, spanX, 1.4);
    }
    for (let line = 0; line <= cols; line += 1) {
      g.fillRect(x0 + line * cw - 0.7, y0, 1.4, spanY);
    }
    const lane = (u0, v0, u1, v1) => {
      const gx0 = u0 * w;
      const gx1 = u1 * w;
      const gy0 = v0 * h;
      const gy1 = v1 * h;
      g.fillStyle = rgba(earth, 0.88);
      g.fillRect(gx0, gy0, gx1 - gx0, gy1 - gy0);
      g.fillStyle = rgba(shade(earth, 0.92), 0.4);
      g.fillRect(gx0 + 3, gy0 + 3, gx1 - gx0 - 6, gy1 - gy0 - 6);
      for (let rut = 0; rut < 2; rut += 1) {
        const inset = 8 + rut * 12;
        g.fillStyle = rgba(shade(earth, 0.7), 0.55);
        g.fillRect(gx0 + inset, gy0, 3, gy1 - gy0);
        g.fillRect(gx1 - inset - 3, gy0, 3, gy1 - gy0);
      }
    };
    lane(0.078, 0.353, 0.922, 0.665);
    lane(0.152, 0.097, 0.317, 0.903);
    lane(0.683, 0.097, 0.848, 0.903);
    for (let index = 0; index < 2600; index += 1) {
      g.fillStyle = rand() < 0.5 ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.05)";
      g.fillRect(Math.floor(rand() * w), Math.floor(rand() * h), 1 + Math.floor(rand() * 2), 1 + Math.floor(rand() * 2));
    }
  });
}

function skirtCanvas(palette) {
  const key = `courtyard:skirt:${colorHex(palette.groundAccent)}`;
  return paintCanvas(key, 512, (g, w) => {
    const rand = mulberry32(0x51a7e);
    const dirt = mix(palette.ground, palette.groundAccent, 0.55);
    const dirtDark = shade(mix(dirt, BLACK, 0.2), 0.95);
    const dirtLight = shade(mix(dirt, WHITE, 0.12), 1.03);
    g.fillStyle = colorHex(dirt);
    g.fillRect(0, 0, w, w);
    for (let index = 0; index < 30; index += 1) {
      const cx = rand() * w;
      const cy = rand() * w;
      const radius = 36 + rand() * 100;
      g.fillStyle = rgba(rand() < 0.5 ? dirtDark : dirtLight, 0.14 + rand() * 0.08);
      g.beginPath();
      g.arc(cx, cy, radius, 0, Math.PI * 2);
      g.fill();
    }
    for (let index = 0; index < 9000; index += 1) {
      g.fillStyle = rand() < 0.5 ? "rgba(0,0,0,0.09)" : "rgba(255,255,255,0.05)";
      g.fillRect(Math.floor(rand() * w), Math.floor(rand() * w), 1 + Math.floor(rand() * 2), 1 + Math.floor(rand() * 2));
    }
    g.fillStyle = rgba(shade(dirtDark, 0.9), 0.35);
    for (let index = 0; index < 700; index += 1) {
      const x = rand() * w;
      const y = rand() * w;
      g.beginPath();
      g.arc(x, y, 0.8 + rand() * 1.6, 0, Math.PI * 2);
      g.fill();
    }
  });
}

function brickCanvas(palette) {
  const key = `courtyard:brick:${colorHex(palette.brick)}`;
  return paintCanvas(key, 256, (g, w) => {
    const h = w;
    const rand = mulberry32(0x51ed);
    const mortar = shade(mix(palette.mortar, WHITE, 0.45), 1.06);
    const brick = mix(palette.brick, palette.ground, 0.12);
    g.fillStyle = colorHex(mortar);
    g.fillRect(0, 0, w, h);
    const courses = 8;
    const courseH = h / courses;
    const bricksPerCourse = 8;
    const brickW = w / bricksPerCourse;
    for (let course = 0; course < courses; course += 1) {
      const y = course * courseH;
      const offset = course % 2 === 0 ? 0 : brickW * 0.5;
      for (let col = -1; col <= bricksPerCourse; col += 1) {
        const x = col * brickW + offset;
        const left = Math.max(0, x) + 2;
        const right = Math.min(w, x + brickW) - 2;
        const top = y + 2;
        const bottom = y + courseH - 2;
        if (right <= left || bottom <= top) continue;
        const factor = 0.86 + rand() * 0.26;
        const warmth = (rand() - 0.5) * 0.08;
        g.fillStyle = colorHex(shade({ r: brick.r * (1 + warmth), g: brick.g, b: brick.b * (1 - warmth) }, factor));
        g.fillRect(left, top, right - left, bottom - top);
        g.fillStyle = rgba(mix(brick, WHITE, 0.45), 0.22);
        g.fillRect(left, top, right - left, 1.6);
        g.fillStyle = rgba(BLACK, 0.16);
        g.fillRect(left, bottom - 1.6, right - left, 1.6);
      }
    }
    for (let index = 0; index < 260; index += 1) {
      g.fillStyle = rand() < 0.5 ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.05)";
      g.fillRect(Math.floor(rand() * w), Math.floor(rand() * h), 1 + Math.floor(rand() * 2), 1);
    }
  });
}

function groundMaterial(palette) {
  return material(`courtyard:groundmat:${colorHex(palette.ground)}`, {
    map: canvasTexture(`courtyard:groundtex:${colorHex(palette.ground)}`, groundCanvas(palette)),
    roughness: 1,
    metalness: 0,
  });
}

function skirtMaterial(palette) {
  return material(`courtyard:skirtmat:${colorHex(palette.groundAccent)}`, {
    map: canvasTexture(`courtyard:skirttex:${colorHex(palette.groundAccent)}`, skirtCanvas(palette), [8, 8]),
    roughness: 1,
    metalness: 0,
  });
}

function perimeterMaterial(palette) {
  return material(`courtyard:perim:${colorHex(palette.brick)}`, {
    map: canvasTexture(`courtyard:perimtex:${colorHex(palette.brick)}`, brickCanvas(palette), [7, 1]),
    roughness: 0.95,
    metalness: 0,
  });
}

function box(w, h, d) {
  return geometry(`courtyard:box:${w}:${h}:${d}`, () => uv2BoxGeometry(w, h, d));
}

function cyl(rt, rb, h, seg = 10) {
  return geometry(`courtyard:cyl:${rt}:${rb}:${h}:${seg}`, () => uv2CylinderGeometry(rt, rb, h, seg));
}

function gable(w, h, d) {
  return geometry(`courtyard:gable:${w}:${h}:${d}`, () => {
    const hw = w / 2;
    const hd = d / 2;
    const positions = [
      -hw, 0, -hd, hw, 0, -hd, 0, h, -hd,
      -hw, 0, hd, hw, 0, hd, 0, h, hd,
      -hw, 0, -hd, 0, h, -hd, -hw, 0, hd,
      hw, 0, hd, 0, h, hd, hw, 0, -hd,
    ];
    const normals = [
      0, 0.6, -0.8, 0, 0.6, -0.8, 0, 0.6, -0.8,
      0, 0.6, 0.8, 0, 0.6, 0.8, 0, 0.6, 0.8,
      -0.8, 0.6, 0, -0.8, 0.6, 0, -0.8, 0.6, 0,
      0.8, 0.6, 0, 0.8, 0.6, 0, 0.8, 0.6, 0,
    ];
    const uvs = [
      0, 0, 1, 0, 0.5, 1,
      0, 0, 1, 0, 0.5, 1,
      0, 0, 1, 0, 0.5, 1,
      0, 0, 1, 0, 0.5, 1,
    ];
    const result = new BufferGeometry();
    result.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    result.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
    result.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
    result.setIndex(new BufferAttribute(new Uint16Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]), 1));
    return result;
  });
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

function mergeParts(parts, { vertexColors = false } = {}) {
  let vertexCount = 0;
  let indexCount = 0;
  for (const part of parts) {
    vertexCount += part.geometry.getAttribute("position").count;
    indexCount += part.geometry.getIndex().count;
  }
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const colors = vertexColors ? new Float32Array(vertexCount * 3) : null;
  const indices = new Uint16Array(indexCount);
  let vertexOffset = 0;
  let indexOffset = 0;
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
      const target = (vertexOffset + vertex) * 3;
      positions[target] = rotated[0] + ox;
      positions[target + 1] = rotated[1] + oy;
      positions[target + 2] = rotated[2] + oz;
      const rotatedNormal = rotateVector(normal[p] / sx, normal[p + 1] / sy, normal[p + 2] / sz, rx, ry, rz);
      const length = Math.hypot(rotatedNormal[0], rotatedNormal[1], rotatedNormal[2]) || 1;
      normals[target] = rotatedNormal[0] / length;
      normals[target + 1] = rotatedNormal[1] / length;
      normals[target + 2] = rotatedNormal[2] / length;
      const sourceUv = vertex * 2;
      const targetUv = (vertexOffset + vertex) * 2;
      uvs[targetUv] = uv[sourceUv];
      uvs[targetUv + 1] = uv[sourceUv + 1];
      if (colors && part.color) {
        colors[target] = part.color.r;
        colors[target + 1] = part.color.g;
        colors[target + 2] = part.color.b;
      }
    }
    for (let k = 0; k < index.length; k += 1) {
      indices[indexOffset + k] = index[k] + vertexOffset;
    }
    vertexOffset += count;
    indexOffset += index.length;
  }
  const merged = new BufferGeometry();
  merged.setAttribute("position", new BufferAttribute(positions, 3));
  merged.setAttribute("normal", new BufferAttribute(normals, 3));
  merged.setAttribute("uv", new BufferAttribute(uvs, 2));
  merged.setAttribute("uv2", new BufferAttribute(new Float32Array(vertexCount * 2), 2));
  if (colors) merged.setAttribute("color", new BufferAttribute(colors, 3));
  merged.setIndex(new BufferAttribute(indices, 1));
  return merged;
}

function trimParts(plan, palette) {
  const parts = [];
  const stone = shade(mix(palette.mortar, WHITE, 0.62), 1.04);
  const brick = mix(palette.brick, palette.ground, 0.12);
  for (const wall of plan.boundary) {
    parts.push({
      geometry: box(wall.width + 0.7, 0.26, wall.depth + 0.7),
      x: wall.x,
      y: WALL_TOP + 0.13,
      z: wall.z,
      color: stone,
    });
  }
  const pillarBody = shade(brick, 0.92);
  const pillarCap = stone;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * (SCENERY.boundary.span / 2 + SCENERY.boundary.offset + SCENERY.boundary.thickness / 2);
      const pz = sz * (SCENERY.boundary.span / 2 + SCENERY.boundary.offset + SCENERY.boundary.thickness / 2);
      parts.push({ geometry: box(2.5, WALL_TOP + 1.1, 2.5), x: px, y: (WALL_TOP + 1.1) / 2, z: pz, color: pillarBody });
      parts.push({ geometry: box(2.9, 0.3, 2.9), x: px, y: WALL_TOP + 1.25, z: pz, color: pillarCap });
    }
  }
  return parts;
}

function surroundParts(level, palette) {
  const rand = mulberry32(0xc0a7d + level * 7919);
  const parts = [];
  const plaster = mix(palette.mortar, WHITE, 0.5);
  const plasterShade = shade(plaster, 0.88);
  const roofTile = shade(mix(palette.brick, BLACK, 0.12), 0.95);
  const roofTileDark = shade(roofTile, 0.82);
  const brick = mix(palette.brick, palette.ground, 0.12);
  const stone = shade(mix(palette.mortar, WHITE, 0.62), 1.04);
  const wood = { r: 0.42, g: 0.3, b: 0.18 };
  const woodDark = shade(wood, 0.78);
  const base = SKIRT_TOP;

  const house = (x, z, w, d, ry = 0) => {
    const bodyH = 2.4 + rand() * 0.5;
    parts.push({ geometry: box(w, bodyH, d), x, y: base + bodyH / 2, z, ry, color: rand() < 0.5 ? plaster : plasterShade });
    parts.push({ geometry: gable(w + 0.5, 1.5 + rand() * 0.3, d + 0.5), x, y: base + bodyH, z, ry, color: rand() < 0.5 ? roofTile : roofTileDark });
  };

  house(-9, -20.5, 5.4, 4.2, 0.04);
  house(0.5, -21, 6, 4.4, -0.03);
  house(9.5, -20, 5, 4, 0.05);

  const wellX = -21.5;
  const wellZ = -4;
  parts.push({ geometry: cyl(0.95, 1.05, 1.0, 12), x: wellX, y: base + 0.5, z: wellZ, color: stone });
  parts.push({ geometry: cyl(0.07, 0.07, 1.7, 6), x: wellX - 0.75, y: base + 0.85, z: wellZ, color: woodDark });
  parts.push({ geometry: cyl(0.07, 0.07, 1.7, 6), x: wellX + 0.75, y: base + 0.85, z: wellZ, color: woodDark });
  parts.push({ geometry: gable(2.2, 0.7, 1.6), x: wellX, y: base + 1.7, z: wellZ, ry: Math.PI / 2, color: roofTile });

  const crate = (x, z, s, ry = 0, y = 0) => {
    parts.push({ geometry: box(s, s, s), x, y: base + y + s / 2, z, ry, color: rand() < 0.5 ? wood : woodDark });
  };
  crate(-19.8, 3.5, 1.0, 0.2);
  crate(-18.9, 4.1, 0.8, -0.15, 1.0);
  crate(-20.4, 5.6, 0.9, 0.5);
  crate(17.5, 8.5, 1.0, 0.1);
  crate(18.6, 9.2, 0.8, -0.3, 1.0);
  crate(-8, 21.5, 1.1, 0.25);
  crate(-6.9, 22.1, 0.85, -0.1, 1.1);
  crate(7.5, 21, 0.95, 0.4);

  house(14.5, 21.5, 4.6, 3.8, -0.06);
  house(-15, 20.5, 4.2, 3.6, 0.08);

  if (level >= 2) {
    const awningColors = [
      { r: 0.66, g: 0.32, b: 0.26 },
      { r: 0.85, g: 0.78, b: 0.64 },
      { r: 0.66, g: 0.32, b: 0.26 },
    ];
    for (let i = 0; i < 3; i += 1) {
      const ax = 15.8 + i * 3.1;
      const az = 14.5 + (i % 2) * 2.2;
      parts.push({ geometry: box(2.4, 0.55, 1.3), x: ax, y: base + 0.75, z: az, color: woodDark });
      for (const [ox, oz] of [[-1.05, -0.55], [1.05, -0.55], [-1.05, 0.55], [1.05, 0.55]]) {
        parts.push({ geometry: cyl(0.05, 0.05, 1.9, 6), x: ax + ox, y: base + 0.95, z: az + oz, color: wood });
      }
      parts.push({ geometry: box(2.9, 0.09, 1.9), x: ax, y: base + 1.95, z: az, rx: -0.38, color: awningColors[i] });
    }
    const towerX = 16.9;
    const towerZ = -14.4;
    parts.push({ geometry: box(1.9, 6.6, 1.9), x: towerX, y: base + 3.3, z: towerZ, color: shade(brick, 0.9) });
    parts.push({ geometry: box(2.4, 1.5, 2.4), x: towerX, y: base + 7.35, z: towerZ, color: plasterShade });
    for (const [ox, oz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) {
      parts.push({ geometry: cyl(0.09, 0.09, 1.1, 6), x: towerX + ox, y: base + 8.3, z: towerZ + oz, color: woodDark });
    }
    parts.push({ geometry: cyl(0.02, 1.7, 1.9, 4), x: towerX, y: base + 9.6, z: towerZ, color: roofTile });
    parts.push({ geometry: cyl(0.55, 0.55, 0.1, 12), x: towerX, y: base + 6.4, z: towerZ - 1.22, rx: Math.PI / 2, color: stone });
  }
  return parts;
}

export function createCourtyardKit() {
  return {
    biome: "courtyard",
    groundMaterial,
    skirtMaterial,
    perimeterMaterial,
    bind({ theme, plan, add }) {
      const level = theme.level;
      const trimKey = `courtyard:trim:${colorHex(theme.palette.mortar)}`;
      if (!trimCache.has(trimKey)) {
        trimCache.set(trimKey, mergeParts(trimParts(plan, theme.palette), { vertexColors: true }));
      }
      const trimMesh = new Mesh(
        trimCache.get(trimKey),
        material("courtyard:trim", { color: 0xffffff, vertexColors: true, roughness: 0.9, metalness: 0 }),
      );
      trimMesh.name = "courtyard:trim";
      trimMesh.castShadow = true;
      trimMesh.receiveShadow = true;
      add(trimMesh);
      if (!surroundCache.has(level)) {
        surroundCache.set(level, mergeParts(surroundParts(level, theme.palette), { vertexColors: true }));
      }
      const surroundMesh = new Mesh(
        surroundCache.get(level),
        material("courtyard:props", { color: 0xffffff, vertexColors: true, roughness: 0.92, metalness: 0.02 }),
      );
      surroundMesh.name = "courtyard:surround";
      surroundMesh.castShadow = level >= 2;
      surroundMesh.receiveShadow = false;
      add(surroundMesh);
    },
  };
}
