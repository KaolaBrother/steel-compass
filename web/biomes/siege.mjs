import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
} from "@vrpai/sdk";
import { flatCardGeometry, uv2PlaneGeometry, uv2SphereGeometry } from "../fx-cards.mjs";
import { SCENERY, colorHex, colorValue, mulberry32 } from "../stage-plan.mjs";

export const SIEGE_KIT = Object.freeze({
  biome: "siege",
  levels: Object.freeze([9, 10]),
  textureSize: 512,
  surroundMeshes: 3,
  lamps: 4,
  embers: 16,
  fires: 2,
});

const WHITE = Object.freeze({ r: 1, g: 1, b: 1 });
const BLACK = Object.freeze({ r: 0, g: 0, b: 0 });
const COBBLE = Object.freeze({ r: 0.4, g: 0.39, b: 0.42 });
const MORTAR = Object.freeze({ r: 0.16, g: 0.15, b: 0.17 });
const SCORCH = Object.freeze({ r: 0.05, g: 0.045, b: 0.05 });
const PUDDLE = Object.freeze({ r: 0.55, g: 0.62, b: 0.72 });
const RUBBLE = Object.freeze({ r: 0.26, g: 0.25, b: 0.28 });

const TEXTURES = new Map();
const MATERIALS = new Map();

const SKIRT = Object.freeze({ size: 240, thickness: 0.1, drop: 0.02, tile: 18 });
const GROUND_TOP = SCENERY.ground.y + SCENERY.ground.thickness / 2;
const WALL_BASE = -0.62;
const WALL_HEIGHT = 1.9;
const BREACH = Object.freeze({ width: 1.8, height: 0.55, count: 2 });
const MERLON = Object.freeze({ width: 0.5, height: 0.3 });
const HARBOUR = Object.freeze({
  north: { x: 0, z: -48, width: 170, depth: 64, y: -0.5 },
  west: { x: -48, z: 24, width: 64, depth: 78, y: -0.5 },
});
const PIER = Object.freeze({ deckY: -0.42, deckHeight: 0.12, width: 3.2, post: 0.18 });
const BOAT = Object.freeze({ length: 4.6, beam: 1.7, hull: 0.85, freeboard: 0.5 });
const BUILDING = Object.freeze({ zMin: -46, zMax: -22, xMin: -52, xMax: 52, minHeight: 4.5, maxHeight: 10 });
const FLASH = Object.freeze({ z: -62, yMin: 3, yMax: 9, count: 5, span: 64 });
const FIRE = Object.freeze({ y: GROUND_TOP + 0.15, lift: 0.55, reach: 2.7 });
const EMBERS = 16;
const FIRES_MAX = 2;
const ALARM = Object.freeze({ poleHeight: 2.4, headY: 2.35 });

function mix(a, b, amount) {
  return {
    r: a.r + (b.r - a.r) * amount,
    g: a.g + (b.g - a.g) * amount,
    b: a.b + (b.b - a.b) * amount,
  };
}

function scale(color, factor) {
  return { r: color.r * factor, g: color.g * factor, b: color.b * factor };
}

function rgba(color, alpha) {
  return `rgba(${Math.round(color.r * 255)},${Math.round(color.g * 255)},${Math.round(color.b * 255)},${alpha})`;
}

function colorKey(color) {
  return colorHex(color);
}

function canvasTexture(key, width, height, draw) {
  if (TEXTURES.has(key)) return TEXTURES.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  draw(context, width, height);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  TEXTURES.set(key, texture);
  return texture;
}

function drawCobbleField(g, rand, rect, base, mortar) {
  const left = Math.max(0, rect.left);
  const top = Math.max(0, rect.top);
  const right = Math.min(512, rect.right);
  const bottom = Math.min(512, rect.bottom);
  if (right <= left || bottom <= top) return;
  g.fillStyle = rgba(mortar, 0.9);
  g.fillRect(left, top, right - left, bottom - top);
  const course = 22;
  let y = top - rand() * 8;
  while (y < bottom) {
    let x = left - rand() * 30;
    while (x < right) {
      const width = 26 + rand() * 22;
      const cx = Math.max(left, x + 1.5);
      const cy = Math.max(top, y + 1.5);
      const cw = Math.min(right, x + width - 1.5) - cx;
      const ch = Math.min(bottom, y + course - 1.5) - cy;
      if (cw > 2 && ch > 2) {
        const tint = 0.82 + rand() * 0.3;
        const wet = rand() < 0.16;
        g.fillStyle = colorHex(scale(mix(base, wet ? PUDDLE : WHITE, wet ? 0.16 : 0.05), tint));
        g.fillRect(cx, cy, cw, ch);
        g.fillStyle = rgba(WHITE, 0.07 + rand() * 0.06);
        g.fillRect(cx + 1, cy + 1, cw - 2, Math.min(3, ch - 2));
        g.fillStyle = rgba(BLACK, 0.22);
        g.fillRect(cx + 1, cy + ch - 2, cw - 2, 1.6);
      }
      x += width + 2.5;
    }
    y += course + 2.5;
  }
}

function drawScorch(g, rand, count, strength) {
  for (let index = 0; index < count; index += 1) {
    const x = rand() * 512;
    const y = rand() * 512;
    const radius = 14 + rand() * 60;
    const gradient = g.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, rgba(SCORCH, strength * (0.5 + rand() * 0.5)));
    gradient.addColorStop(0.65, rgba(SCORCH, strength * 0.35));
    gradient.addColorStop(1, rgba(SCORCH, 0));
    g.fillStyle = gradient;
    g.beginPath();
    g.arc(x, y, radius, 0, Math.PI * 2);
    g.fill();
  }
}

function drawPuddles(g, rand, count) {
  for (let index = 0; index < count; index += 1) {
    const x = rand() * 512;
    const y = rand() * 512;
    const rx = 7 + rand() * 26;
    const ry = rx * (0.45 + rand() * 0.4);
    g.fillStyle = rgba(PUDDLE, 0.16 + rand() * 0.14);
    g.beginPath();
    g.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = rgba(WHITE, 0.1 + rand() * 0.08);
    g.beginPath();
    g.ellipse(x - rx * 0.2, y - ry * 0.25, rx * 0.45, ry * 0.4, rand() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
}

function drawCraters(g, rand, count) {
  for (let index = 0; index < count; index += 1) {
    const x = rand() * 512;
    const y = rand() * 512;
    const radius = 8 + rand() * 22;
    g.fillStyle = rgba(SCORCH, 0.5);
    g.beginPath();
    g.arc(x, y, radius, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = rgba(mix(COBBLE, WHITE, 0.2), 0.4);
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(x, y, radius + 2, Math.PI * 0.9, Math.PI * 1.9);
    g.stroke();
    g.strokeStyle = rgba(BLACK, 0.5);
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, y, radius * 0.55, Math.PI * 0.4, Math.PI * 1.4);
    g.stroke();
  }
}

function groundTexture(palette) {
  const key = `siege:ground:${colorKey(palette.ground)}:${colorKey(palette.groundAccent)}`;
  return canvasTexture(key, SIEGE_KIT.textureSize, SIEGE_KIT.textureSize, (g) => {
    const rand = mulberry32(0x519e9);
    g.fillStyle = colorHex(mix(palette.groundAccent ?? palette.ground, SCORCH, 0.4));
    g.fillRect(0, 0, 512, 512);
    drawCobbleField(g, rand, { left: 0, right: 512, top: 0, bottom: 512 }, mix(COBBLE, palette.ground, 0.6), MORTAR);
    drawScorch(g, rand, 22, 0.42);
    drawCraters(g, rand, 9);
    drawPuddles(g, rand, 22);
    drawScorch(g, rand, 10, 0.3);
    g.strokeStyle = rgba(BLACK, 0.04);
    g.lineWidth = 1;
    for (let line = 0; line <= SCENERY.ground.columns; line += 1) {
      const offset = Math.round((line * 512) / SCENERY.ground.columns) + 0.5;
      g.beginPath();
      g.moveTo(offset, 0);
      g.lineTo(offset, 512);
      g.stroke();
      g.beginPath();
      g.moveTo(0, offset);
      g.lineTo(512, offset);
      g.stroke();
    }
    g.strokeStyle = rgba(SCORCH, 0.55);
    g.lineWidth = 10;
    g.strokeRect(5, 5, 502, 502);
    for (let index = 0; index < 700; index += 1) {
      g.fillStyle = rgba(rand() < 0.6 ? SCORCH : mix(COBBLE, WHITE, 0.25), 0.1 + rand() * 0.16);
      g.fillRect(rand() * 512, rand() * 512, 1 + rand() * 2.5, 1 + rand() * 2);
    }
  });
}

function wrappedBlob(g, x, y, radius, color, alpha, rand) {
  g.fillStyle = rgba(color, alpha);
  for (const dx of [-512, 0, 512]) {
    for (const dy of [-512, 0, 512]) {
      const px = x + dx;
      const py = y + dy;
      if (px + radius < 0 || px - radius > 512 || py + radius < 0 || py - radius > 512) continue;
      g.beginPath();
      g.ellipse(px, py, radius * (0.7 + rand() * 0.5), radius * (0.45 + rand() * 0.3), rand() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
  }
}

function skirtTexture(palette) {
  const key = `siege:skirt:${colorKey(palette.ground)}:${colorKey(palette.groundAccent)}`;
  return canvasTexture(key, SIEGE_KIT.textureSize, SIEGE_KIT.textureSize, (g) => {
    const rand = mulberry32(0x5ca7e);
    g.fillStyle = colorHex(mix(palette.groundAccent ?? palette.ground, SCORCH, 0.55));
    g.fillRect(0, 0, 512, 512);
    for (let index = 0; index < 240; index += 1) {
      wrappedBlob(g, rand() * 512, rand() * 512, 5 + rand() * 30, rand() < 0.55 ? SCORCH : mix(COBBLE, palette.ground, 0.3), 0.05 + rand() * 0.09, rand);
    }
    for (let index = 0; index < 320; index += 1) {
      g.fillStyle = rgba(rand() < 0.6 ? scale(COBBLE, 0.7) : mix(COBBLE, WHITE, 0.2), 0.08 + rand() * 0.14);
      g.fillRect(rand() * 512, rand() * 512, 1 + rand() * 3, 1 + rand() * 2);
    }
  });
}

function stoneTexture(palette) {
  const key = `siege:stone:${colorKey(palette.perimeter)}`;
  return canvasTexture(key, 512, 512, (g) => {
    const rand = mulberry32(0x2b7d1);
    const base = mix(palette.perimeter ?? RUBBLE, RUBBLE, 0.55);
    g.fillStyle = colorHex(mix(base, BLACK, 0.4));
    g.fillRect(0, 0, 512, 512);
    const courses = 5;
    const courseHeight = 512 / courses;
    for (let course = 0; course < courses; course += 1) {
      let x = -rand() * 120;
      const top = course * courseHeight;
      while (x < 512) {
        const width = 90 + rand() * 110;
        const left = Math.max(0, x + 2);
        const right = Math.min(512, x + width - 2);
        const shadeFactor = 0.62 + rand() * 0.4;
        if (right > left) {
          g.fillStyle = colorHex(scale(base, shadeFactor));
          g.fillRect(left, top + 2, right - left, courseHeight - 4);
          g.fillStyle = rgba(mix(base, WHITE, 0.35), 0.14);
          g.fillRect(left + 1, top + 3, right - left - 2, 1.6);
          g.fillStyle = rgba(BLACK, 0.4);
          g.fillRect(left + 1, top + courseHeight - 5, right - left - 2, 2);
          for (let crack = 0; crack < 4; crack += 1) {
            g.fillStyle = rand() < 0.5 ? rgba(BLACK, 0.3) : rgba(WHITE, 0.08);
            g.fillRect(left + rand() * (right - left - 4), top + 4 + rand() * (courseHeight - 12), 1 + rand() * 3, 2 + rand() * 8);
          }
        }
        x += width;
      }
    }
    for (let index = 0; index < 30; index += 1) {
      const x = rand() * 512;
      const y = rand() * 512;
      const radius = 12 + rand() * 42;
      const gradient = g.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, rgba(SCORCH, 0.3 + rand() * 0.25));
      gradient.addColorStop(1, rgba(SCORCH, 0));
      g.fillStyle = gradient;
      g.beginPath();
      g.arc(x, y, radius, 0, Math.PI * 2);
      g.fill();
    }
  });
}

function waterTexture(palette) {
  const key = `siege:water:${colorKey(palette.water)}`;
  return canvasTexture(key, 256, 256, (g) => {
    const rand = mulberry32(0x71d19);
    const base = mix(palette.water ?? { r: 0.04, g: 0.08, b: 0.14 }, { r: 0.02, g: 0.04, b: 0.08 }, 0.5);
    g.fillStyle = colorHex(base);
    g.fillRect(0, 0, 256, 256);
    for (let line = 0; line < 26; line += 1) {
      const y = rand() * 256;
      const length = 16 + rand() * 60;
      const x = rand() * 256;
      g.strokeStyle = rgba(mix(base, { r: 0.7, g: 0.8, b: 0.95 }, 0.5 + rand() * 0.4), 0.25 + rand() * 0.4);
      g.lineWidth = 1 + rand() * 1.5;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + length, y + (rand() - 0.5) * 3);
      g.stroke();
    }
    for (let index = 0; index < 40; index += 1) {
      g.fillStyle = rgba({ r: 0.75, g: 0.85, b: 1 }, 0.15 + rand() * 0.25);
      g.fillRect(rand() * 256, rand() * 256, 3 + rand() * 10, 1);
    }
  });
}

function woodTexture() {
  return canvasTexture("siege:wood", 128, 128, (g) => {
    const rand = mulberry32(0x90a11);
    g.fillStyle = "#241a12";
    g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 16) {
      g.fillStyle = `rgba(${30 + Math.floor(rand() * 18)},${22 + Math.floor(rand() * 12)},${14 + Math.floor(rand() * 8)},0.9)`;
      g.fillRect(0, y, 128, 14);
      g.fillStyle = "rgba(8,6,4,0.9)";
      g.fillRect(0, y + 14, 128, 2);
      g.globalAlpha = 0.3;
      g.strokeStyle = "#0e0a06";
      g.lineWidth = 1;
      for (let i = 0; i < 4; i += 1) {
        const gy = y + 2 + rand() * 10;
        g.beginPath();
        g.moveTo(0, gy);
        g.lineTo(30, gy + rand() * 2 - 1);
        g.lineTo(70, gy + rand() * 2 - 1);
        g.lineTo(128, gy);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
  });
}

function windowTexture() {
  return canvasTexture("siege:window", 32, 48, (g) => {
    const gradient = g.createLinearGradient(0, 0, 0, 48);
    gradient.addColorStop(0, "rgba(255,196,110,1)");
    gradient.addColorStop(0.55, "rgba(255,140,60,0.9)");
    gradient.addColorStop(1, "rgba(160,60,20,0.55)");
    g.fillStyle = gradient;
    g.fillRect(0, 0, 32, 48);
    g.fillStyle = "rgba(30,14,6,0.85)";
    g.fillRect(14, 0, 4, 48);
    g.fillRect(0, 20, 32, 4);
    g.fillStyle = "rgba(255,230,170,0.5)";
    g.fillRect(3, 3, 10, 8);
  });
}

function flameTexture() {
  return canvasTexture("siege:flame", 64, 64, (g) => {
    g.clearRect(0, 0, 64, 64);
    for (let step = 14; step >= 0; step -= 1) {
      const radius = 26 - step * 1.5;
      const inner = 1 - step / 14;
      g.fillStyle = rgba(
        { r: 1, g: 0.4 + inner * 0.48, b: 0.1 + inner * 0.4 },
        step === 0 ? 0.98 : 0.15 + inner * 0.13,
      );
      g.beginPath();
      g.ellipse(32, 40 + step * 0.4, radius * 0.82, radius, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "rgba(255,248,220,0.95)";
    g.beginPath();
    g.ellipse(32, 42, 6, 9, 0, 0, Math.PI * 2);
    g.fill();
  });
}

function emberTexture() {
  return canvasTexture("siege:ember", 32, 32, (g) => {
    g.clearRect(0, 0, 32, 32);
    for (let step = 10; step >= 0; step -= 1) {
      const radius = 11 - step * 0.9;
      g.fillStyle = rgba({ r: 1, g: 0.62 - step * 0.03, b: 0.25 - step * 0.02 }, 0.1 + step * 0.07);
      g.beginPath();
      g.arc(16, 16, radius, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "rgba(255,236,190,1)";
    g.beginPath();
    g.arc(16, 16, 2.6, 0, Math.PI * 2);
    g.fill();
  });
}

function flashTexture() {
  return canvasTexture("siege:flash", 64, 64, (g) => {
    g.clearRect(0, 0, 64, 64);
    const gradient = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    gradient.addColorStop(0, "rgba(255,244,220,0.95)");
    gradient.addColorStop(0.4, "rgba(255,200,130,0.5)");
    gradient.addColorStop(1, "rgba(255,160,80,0)");
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
  });
}

function groundMaterial(palette) {
  const key = `siege:ground-mat:${colorKey(palette.ground)}`;
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: 0xffffff,
      map: groundTexture(palette),
      roughness: 0.62,
      metalness: 0.05,
    }));
  }
  return MATERIALS.get(key);
}

function skirtMaterial(palette) {
  const key = `siege:skirt-mat:${colorKey(palette.ground)}`;
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: 0xffffff,
      map: skirtTexture(palette),
      roughness: 1,
      metalness: 0,
    }));
  }
  return MATERIALS.get(key);
}

function stoneMaterial(palette) {
  const key = `siege:stone-mat:${colorKey(palette.perimeter)}`;
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: 0xffffff,
      map: stoneTexture(palette),
      roughness: 0.95,
      metalness: 0.03,
    }));
  }
  return MATERIALS.get(key);
}

function waterMaterial(palette) {
  const key = `siege:water-mat:${colorKey(palette.water)}`;
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: 0xffffff,
      map: waterTexture(palette),
      roughness: 0.22,
      metalness: 0.3,
    }));
  }
  return MATERIALS.get(key);
}

function woodMaterial() {
  const key = "siege:wood-mat";
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: 0xffffff,
      map: woodTexture(),
      roughness: 0.9,
      metalness: 0,
    }));
  }
  return MATERIALS.get(key);
}

function darkMaterial(tint) {
  const key = `siege:dark:${colorHex(tint)}`;
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: colorValue(tint),
      roughness: 0.96,
      metalness: 0.02,
    }));
  }
  return MATERIALS.get(key);
}

function flameMaterial(index) {
  const key = `siege:flame-mat:${index}`;
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: 0xffffff,
      map: flameTexture(),
      emissive: 0xff8830,
      emissiveIntensity: 2.6,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }));
  }
  return MATERIALS.get(key);
}

function emberMaterial() {
  const key = "siege:ember-mat";
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: 0xffffff,
      map: emberTexture(),
      emissive: 0xffa040,
      emissiveIntensity: 3.4,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }));
  }
  return MATERIALS.get(key);
}

function windowMaterial(index) {
  const key = `siege:window-mat:${index}`;
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: 0xffffff,
      map: windowTexture(),
      emissive: 0xffa050,
      emissiveIntensity: 1.5,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }));
  }
  return MATERIALS.get(key);
}

function flashMaterial() {
  const key = "siege:flash-mat";
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: 0xffffff,
      map: flashTexture(),
      emissive: 0xffc070,
      emissiveIntensity: 0,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }));
  }
  return MATERIALS.get(key);
}

function beaconMaterial() {
  const key = "siege:beacon-mat";
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: 0x1a0505,
      emissive: 0xff2214,
      emissiveIntensity: 1.6,
      roughness: 0.5,
    }));
  }
  return MATERIALS.get(key);
}

function alarmMaterial() {
  const key = "siege:alarm-mat";
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: 0x180404,
      emissive: 0xff1a0c,
      emissiveIntensity: 1.8,
      roughness: 0.45,
    }));
  }
  return MATERIALS.get(key);
}

function createBuilder() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const uv2s = [];
  const indices = [];
  let vertexCount = 0;

  function push(px, py, pz, nx, ny, nz, u, v, u2, v2) {
    positions.push(px, py, pz);
    normals.push(nx, ny, nz);
    uvs.push(u, v);
    uv2s.push(u2, v2);
    vertexCount += 1;
    return vertexCount - 1;
  }

  function face(vertices, normal, tile) {
    const base = vertexCount;
    const [a, b, c, d] = vertices;
    const uA = Math.abs(b[0] - a[0]) + Math.abs(b[2] - a[2]);
    const vA = Math.abs(c[0] - b[0]) + Math.abs(c[1] - b[1]) + Math.abs(c[2] - b[2]);
    const uSpan = Math.max(uA, 0.001) / tile;
    const vSpan = Math.max(vA, 0.001) / tile;
    push(a[0], a[1], a[2], normal[0], normal[1], normal[2], 0, vSpan, 0, 0);
    push(b[0], b[1], b[2], normal[0], normal[1], normal[2], uSpan, vSpan, 0, 0);
    push(c[0], c[1], c[2], normal[0], normal[1], normal[2], uSpan, 0, 0, 0);
    push(d[0], d[1], d[2], normal[0], normal[1], normal[2], 0, 0, 0, 0);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  return {
    addBox({ x = 0, y = 0, z = 0, width, height, depth, tile = 3, ySpan = null }) {
      const hx = width / 2;
      const hy = height / 2;
      const hz = depth / 2;
      const span = ySpan ?? Math.max(width, depth);
      const sideTile = Math.max(0.4, Math.min(tile, span));
      face([[hx, hy, hz], [hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz]].map((p) => [p[0] + x, p[1] + y, p[2] + z]), [1, 0, 0], sideTile);
      face([[-hx, hy, -hz], [-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz]].map((p) => [p[0] + x, p[1] + y, p[2] + z]), [-1, 0, 0], sideTile);
      face([[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]].map((p) => [p[0] + x, p[1] + y, p[2] + z]), [0, 1, 0], tile);
      face([[-hx, -hy, hz], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]].map((p) => [p[0] + x, p[1] + y, p[2] + z]), [0, -1, 0], tile);
      face([[-hx, hy, hz], [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz]].map((p) => [p[0] + x, p[1] + y, p[2] + z]), [0, 0, 1], sideTile);
      face([[hx, hy, -hz], [hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz]].map((p) => [p[0] + x, p[1] + y, p[2] + z]), [0, 0, -1], sideTile);
    },
    addCylinder({ x = 0, y = 0, z = 0, radiusTop, radiusBottom, height, segments = 8, capTop = false }) {
      const half = height / 2;
      const slope = (radiusBottom - radiusTop) / height;
      for (let index = 0; index < segments; index += 1) {
        const a0 = (index / segments) * Math.PI * 2;
        const a1 = ((index + 1) / segments) * Math.PI * 2;
        const c0 = Math.cos(a0);
        const s0 = Math.sin(a0);
        const c1 = Math.cos(a1);
        const s1 = Math.sin(a1);
        const n0 = Math.hypot(c0, slope, s0) || 1;
        const n1 = Math.hypot(c1, slope, s1) || 1;
        const base = vertexCount;
        push(x + c0 * radiusTop, y + half, z + s0 * radiusTop, c0 / n0, slope / n0, s0 / n0, index / segments, 1, 0, 0);
        push(x + c1 * radiusTop, y + half, z + s1 * radiusTop, c1 / n1, slope / n1, s1 / n1, (index + 1) / segments, 1, 0, 0);
        push(x + c1 * radiusBottom, y - half, z + s1 * radiusBottom, c1 / n1, slope / n1, s1 / n1, (index + 1) / segments, 0, 0, 0);
        push(x + c0 * radiusBottom, y - half, z + s0 * radiusBottom, c0 / n0, slope / n0, s0 / n0, index / segments, 0, 0, 0);
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      if (capTop) {
        const center = vertexCount;
        push(x, y + half, z, 0, 1, 0, 0.5, 0.5, 0, 0);
        for (let index = 0; index < segments; index += 1) {
          const a0 = (index / segments) * Math.PI * 2;
          const a1 = ((index + 1) / segments) * Math.PI * 2;
          const p0 = vertexCount;
          push(x + Math.cos(a0) * radiusTop, y + half, z + Math.sin(a0) * radiusTop, 0, 1, 0, 0.5 + Math.cos(a0) * 0.5, 0.5 + Math.sin(a0) * 0.5, 0, 0);
          push(x + Math.cos(a1) * radiusTop, y + half, z + Math.sin(a1) * radiusTop, 0, 1, 0, 0.5 + Math.cos(a1) * 0.5, 0.5 + Math.sin(a1) * 0.5, 0, 0);
          indices.push(center, p0 + 1, p0);
        }
      }
    },
    addCone({ x = 0, y = 0, z = 0, radius, height, segments = 4 }) {
      const slope = radius / height;
      for (let index = 0; index < segments; index += 1) {
        const a0 = (index / segments) * Math.PI * 2;
        const a1 = ((index + 1) / segments) * Math.PI * 2;
        const c0 = Math.cos(a0);
        const s0 = Math.sin(a0);
        const c1 = Math.cos(a1);
        const s1 = Math.sin(a1);
        const n0 = Math.hypot(c0, slope, s0) || 1;
        const n1 = Math.hypot(c1, slope, s1) || 1;
        const base = vertexCount;
        push(x + c0 * radius, y, z + s0 * radius, c0 / n0, slope / n0, s0 / n0, index / segments, 0, 0, 0);
        push(x, y + height, z, 0, 1, 0, (index + 0.5) / segments, 1, 0, 0);
        push(x + c1 * radius, y, z + s1 * radius, c1 / n1, slope / n1, s1 / n1, (index + 1) / segments, 0, 0, 0);
        indices.push(base, base + 1, base + 2);
      }
    },
    addGeometry(geometry, transform = {}) {
      const position = geometry.getAttribute("position");
      const normal = geometry.getAttribute("normal");
      const uv = geometry.getAttribute("uv");
      const uv2 = geometry.getAttribute("uv2");
      const index = geometry.getIndex();
      const sx = transform.sx ?? 1;
      const sy = transform.sy ?? 1;
      const sz = transform.sz ?? 1;
      const tx = transform.x ?? 0;
      const ty = transform.y ?? 0;
      const tz = transform.z ?? 0;
      const base = vertexCount;
      for (let item = 0; item < position.count; item += 1) {
        const px = position.getX(item) * sx + tx;
        const py = position.getY(item) * sy + ty;
        const pz = position.getZ(item) * sz + tz;
        const nx = normal.getX(item) / sx;
        const ny = normal.getY(item) / sy;
        const nz = normal.getZ(item) / sz;
        const length = Math.hypot(nx, ny, nz) || 1;
        push(
          px,
          py,
          pz,
          nx / length,
          ny / length,
          nz / length,
          uv ? uv.getX(item) : 0,
          uv ? uv.getY(item) : 0,
          uv2 ? uv2.getX(item) : 0,
          uv2 ? uv2.getY(item) : 0,
        );
      }
      if (index) {
        for (let item = 0; item < index.count; item += 1) indices.push(index.getX(item) + base);
      } else {
        for (let item = 0; item < position.count; item += 1) indices.push(base + item);
      }
    },
    build() {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
      geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
      geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
      geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(uv2s), 2));
      geometry.setIndex(new BufferAttribute(new Uint32Array(indices), 1));
      return geometry;
    },
  };
}

function siegeMesh(geometry, material, name, shadows = {}) {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = Boolean(shadows.castShadow);
  mesh.receiveShadow = Boolean(shadows.receiveShadow);
  return mesh;
}

function wallAxis(wall) {
  return wall.width >= wall.depth ? "x" : "z";
}

function laneLines(plan) {
  const x = new Set();
  const z = new Set();
  for (let column = 0; column < 13; column += 1) x.add(-12 + column * 2);
  for (let row = 0; row < 13; row += 1) z.add(-12 + row * 2);
  for (const spawn of plan.spawns) {
    x.add(spawn.x);
    z.add(spawn.z);
  }
  return { x, z };
}

function breachCenters(axis, lanes, seed) {
  const rand = mulberry32(seed);
  const lines = axis === "x" ? [...lanes.x] : [...lanes.z];
  const candidates = [];
  for (let value = -11; value <= 11; value += 1) {
    if (Math.abs(value % 2) !== 1) continue;
    if (lines.every((lane) => Math.abs(lane - value) > BREACH.width / 2)) candidates.push(value);
  }
  const centers = [];
  while (centers.length < BREACH.count && candidates.length > 0) {
    const index = Math.floor(rand() * candidates.length);
    const center = candidates.splice(index, 1)[0];
    if (centers.every((other) => Math.abs(other - center) > BREACH.width + 1.2)) centers.push(center);
  }
  return centers.sort((a, b) => a - b);
}

function wallLayout(wall, plan, lanes, seed) {
  const axis = wallAxis(wall);
  const horizontal = axis === "x";
  const along = horizontal ? wall.width : wall.depth;
  const across = horizontal ? wall.depth : wall.width;
  const center = horizontal ? wall.x : wall.z;
  const fixed = horizontal ? wall.z : wall.x;
  const breaches = breachCenters(axis, lanes, seed);
  const half = BREACH.width / 2;
  const intervals = [];
  let cursor = -along / 2;
  for (const breach of breaches) {
    const from = breach - half;
    const to = breach + half;
    if (from - cursor > 0.4) intervals.push({ from: cursor, to: from, breach: false });
    intervals.push({ from, to, breach: true });
    cursor = to;
  }
  if (along / 2 - cursor > 0.4) intervals.push({ from: cursor, to: along / 2, breach: false });
  return {
    axis,
    horizontal,
    along,
    across,
    center,
    fixed,
    breaches,
    intervals,
    rand: mulberry32(seed ^ 0x5f3759df),
  };
}

export function siegeWallIntervals(plan) {
  const lanes = laneLines(plan);
  return plan.boundary.map((wall, index) => {
    const layout = wallLayout(wall, plan, lanes, 0x9e37 + index * 977);
    return {
      axis: layout.axis,
      intervals: layout.intervals
        .filter((interval) => interval.breach)
        .map((interval) => ({
          from: layout.center + interval.from,
          to: layout.center + interval.to,
        })),
    };
  });
}

function addRuinedWall(builder, wire, layout) {
  const { horizontal, across, center, fixed, intervals, rand } = layout;
  const place = (alongOffset, acrossOffset = 0) => (horizontal
    ? { x: center + alongOffset, z: fixed + acrossOffset }
    : { x: fixed + acrossOffset, z: center + alongOffset });
  for (const interval of intervals) {
    const length = interval.to - interval.from;
    const mid = (interval.from + interval.to) / 2;
    if (interval.breach) {
      const stubCount = Math.max(1, Math.round(length / 0.9));
      const stub = length / stubCount;
      for (let index = 0; index < stubCount; index += 1) {
        const offset = interval.from + stub * (index + 0.5);
        const height = BREACH.height + rand() * 0.25;
        const at = place(offset);
        builder.addBox({
          x: at.x,
          y: WALL_BASE + height / 2,
          z: at.z,
          width: horizontal ? stub - 0.1 : across,
          height,
          depth: horizontal ? across : stub - 0.1,
          tile: 1.8,
          ySpan: 1.8,
        });
      }
      for (let chunk = 0; chunk < 5; chunk += 1) {
        const spread = interval.from + rand() * length;
        const chunkHeight = 0.45 + rand() * 0.75;
        const acrossOffset = (rand() - 0.5) * across * 0.5;
        const at = place(spread, acrossOffset);
        builder.addBox({
          x: at.x,
          y: WALL_BASE + chunkHeight / 2 - 0.05,
          z: at.z,
          width: horizontal ? 0.8 + rand() * 0.9 : across * (0.7 + rand() * 0.3),
          height: chunkHeight,
          depth: horizontal ? across * (0.7 + rand() * 0.3) : 0.8 + rand() * 0.9,
          tile: 1.6,
        });
        if (rand() < 0.5) {
          builder.addBox({
            x: at.x,
            y: WALL_BASE + chunkHeight + 0.2,
            z: at.z,
            width: horizontal ? 0.7 : across * 0.6,
            height: 0.5,
            depth: horizontal ? across * 0.6 : 0.7,
            tile: 1.2,
          });
        }
      }
      for (const strand of [0.16, -0.1]) {
        const at = place(mid);
        wire.addBox({
          x: at.x,
          y: WALL_BASE + WALL_HEIGHT * 0.72 + strand,
          z: at.z,
          width: horizontal ? length * 0.9 : 0.05,
          height: 0.05,
          depth: horizontal ? 0.05 : length * 0.9,
          tile: 1,
        });
      }
      continue;
    }
    const count = Math.max(1, Math.round(length / 1.4));
    const seg = length / count;
    for (let index = 0; index < count; index += 1) {
      const offset = interval.from + seg * (index + 0.5);
      const height = WALL_HEIGHT * (0.62 + rand() * 0.36);
      const at = place(offset);
      builder.addBox({
        x: at.x,
        y: WALL_BASE + height / 2,
        z: at.z,
        width: horizontal ? seg - 0.1 : across,
        height,
        depth: horizontal ? across : seg - 0.1,
        tile: 3.4,
        ySpan: 3.4,
      });
      if (height > WALL_HEIGHT * 0.82 && rand() < 0.3) {
        const merlon = place(offset + (rand() - 0.5) * seg * 0.3, (rand() - 0.5) * across * 0.25);
        builder.addBox({
          x: merlon.x,
          y: WALL_BASE + height + MERLON.height / 2 - 0.05,
          z: merlon.z,
          width: horizontal ? MERLON.width : across,
          height: MERLON.height,
          depth: horizontal ? across : MERLON.width,
          tile: 1.2,
        });
      }
      if (rand() < 0.35) {
        const top = WALL_BASE + height + 0.1;
        const strand = place(offset, (rand() - 0.5) * across * 0.3);
        for (const lane of [0.1, -0.1]) {
          wire.addBox({
            x: strand.x,
            y: top + lane,
            z: strand.z,
            width: horizontal ? seg * 0.9 : 0.045,
            height: 0.045,
            depth: horizontal ? 0.045 : seg * 0.9,
            tile: 1,
          });
        }
      }
    }
  }
}

function harbourWater(builder) {
  builder.addBox({
    x: HARBOUR.north.x,
    y: HARBOUR.north.y,
    z: HARBOUR.north.z,
    width: HARBOUR.north.width,
    height: 0.08,
    depth: HARBOUR.north.depth,
    tile: 9,
  });
  builder.addBox({
    x: HARBOUR.west.x,
    y: HARBOUR.west.y,
    z: HARBOUR.west.z,
    width: HARBOUR.west.width,
    height: 0.08,
    depth: HARBOUR.west.depth,
    tile: 9,
  });
}

function addPier(builder, x, z0, z1, rand) {
  const length = z1 - z0;
  const mid = (z0 + z1) / 2;
  builder.addBox({
    x,
    y: PIER.deckY,
    z: mid,
    width: PIER.width,
    height: PIER.deckHeight,
    depth: length,
    tile: 2.2,
  });
  for (let index = 0; index <= Math.floor(length / 3); index += 1) {
    const pz = z0 + index * 3;
    for (const side of [-1, 1]) {
      builder.addCylinder({
        x: x + side * (PIER.width / 2 - 0.15),
        y: PIER.deckY - 0.55,
        z: pz,
        radiusTop: PIER.post / 2,
        radiusBottom: PIER.post / 2 + 0.04,
        height: 1.3,
        segments: 6,
      });
    }
  }
  for (let index = 0; index < 3; index += 1) {
    const crate = 0.7 + rand() * 0.5;
    builder.addBox({
      x: x + (rand() - 0.5) * (PIER.width - 0.8),
      y: PIER.deckY + PIER.deckHeight / 2 + crate / 2 - 0.05,
      z: z0 + 1 + rand() * (length - 2),
      width: crate,
      height: crate,
      depth: crate,
      tile: 1.1,
    });
  }
}

function addBoat(builder, x, z, rand) {
  const { length, beam, hull, freeboard } = BOAT;
  const y = HARBOUR.north.y + 0.02;
  builder.addBox({
    x,
    y: y + hull / 2 - 0.12,
    z,
    width: beam,
    height: hull,
    depth: length * 0.8,
    tile: 2.4,
  });
  builder.addBox({
    x,
    y: y + hull / 2 - 0.16,
    z: z - length * 0.36,
    width: beam * 0.55,
    height: hull * 0.75,
    depth: length * 0.22,
    tile: 2.2,
  });
  builder.addBox({
    x,
    y: y + hull / 2 + freeboard / 2 - 0.05,
    z: z + length * 0.08,
    width: beam * 0.62,
    height: freeboard,
    depth: length * 0.3,
    tile: 1.6,
  });
  builder.addCylinder({
    x: x + beam * 0.1,
    y: y + hull + freeboard + 1.1,
    z: z - length * 0.05,
    radiusTop: 0.05,
    radiusBottom: 0.07,
    height: 2.4,
    segments: 5,
  });
  if (rand() < 0.5) {
    builder.addBox({
      x: x + (rand() - 0.5) * beam * 0.4,
      y: y + hull / 2 + freeboard + 0.3,
      z: z + (rand() - 0.5) * length * 0.2,
      width: beam * 0.5,
      height: 0.5,
      depth: length * 0.22,
      tile: 1.4,
    });
  }
}

function harbourPiers(builder) {
  const rand = mulberry32(0x6441);
  addPier(builder, -7, -16.2, -30, rand);
  addPier(builder, 6.5, -16.2, -25, rand);
  addPier(builder, -19, -16.2, -24, rand);
  addBoat(builder, -7, -33, rand);
  addBoat(builder, 9.5, -29, rand);
  addBoat(builder, -22, -27, rand);
  addBoat(builder, 2, -38, rand);
}

function harbourHorizon(builder) {
  const rand = mulberry32(0x5110e);
  for (let index = 0; index < 9; index += 1) {
    const x = -58 + index * 14.5 + rand() * 6;
    const z = -56 - rand() * 14;
    const h = 6 + rand() * 12;
    builder.addBox({
      x,
      y: GROUND_TOP + h / 2 - 0.4,
      z,
      width: 5 + rand() * 7,
      height: h,
      depth: 4 + rand() * 6,
      tile: 5,
    });
    if (rand() < 0.5) {
      builder.addCylinder({
        x: x + (rand() - 0.5) * 4,
        y: GROUND_TOP + h + 1.6,
        z,
        radiusTop: 0.12,
        radiusBottom: 0.2,
        height: 3.4,
        segments: 5,
      });
    }
  }
  for (let index = 0; index < 6; index += 1) {
    const x = -52 + index * 21 + rand() * 8;
    const z = -21 - rand() * 8;
    builder.addBox({
      x,
      y: GROUND_TOP + 2.2,
      z,
      width: 6 + rand() * 5,
      height: 4.4 + rand() * 3,
      depth: 4 + rand() * 3,
      tile: 4,
    });
  }
}

function buildingSpecs() {
  const rand = mulberry32(0xb011d);
  const specs = [];
  let x = BUILDING.xMin;
  while (x < BUILDING.xMax) {
    const width = 6 + rand() * 8;
    const depth = 5 + rand() * 5;
    const height = BUILDING.minHeight + rand() * (BUILDING.maxHeight - BUILDING.minHeight);
    const cz = BUILDING.zMin - rand() * (BUILDING.zMin - BUILDING.zMax);
    specs.push({ x, z: cz, width, depth, height });
    x += width + 2.5 + rand() * 5;
  }
  return specs;
}

function buildingRow(builder, specs) {
  const rand = mulberry32(0xb011d ^ 0x77aa);
  for (const spec of specs) {
    builder.addBox({
      x: spec.x,
      y: GROUND_TOP + spec.height / 2 - 0.5,
      z: spec.z,
      width: spec.width,
      height: spec.height,
      depth: spec.depth,
      tile: 4.4,
    });
    const floors = Math.max(1, Math.floor(spec.height / 2.6));
    for (let floor = 0; floor < floors; floor += 1) {
      if (rand() < 0.4) continue;
      const wy = GROUND_TOP + 1.6 + floor * 2.6;
      if (wy > GROUND_TOP + spec.height - 0.8) continue;
      builder.addBox({
        x: spec.x - spec.width / 2 - 0.06,
        y: wy,
        z: spec.z,
        width: 0.12,
        height: 0.9,
        depth: 0.8 + rand() * 0.8,
        tile: 1,
      });
    }
    if (rand() < 0.6) {
      builder.addBox({
        x: spec.x + spec.width * 0.24,
        y: GROUND_TOP + spec.height + 0.5,
        z: spec.z,
        width: spec.width * 0.4,
        height: 1 + rand(),
        depth: spec.depth * 0.5,
        tile: 3,
      });
    }
  }
}

function siegeWorks(builder) {
  const rand = mulberry32(0x77c1);
  for (let index = 0; index < 8; index += 1) {
    const side = index % 2 === 0 ? -1 : 1;
    const x = side * (18 + rand() * 26);
    const z = -18 - rand() * 22;
    builder.addBox({
      x,
      y: GROUND_TOP + 1.4 + rand() * 2.2,
      z,
      width: 3 + rand() * 5,
      height: 2.8 + rand() * 4.4,
      depth: 3 + rand() * 4,
      tile: 3.4,
    });
  }
  for (let index = 0; index < 5; index += 1) {
    const px = -40 + index * 20 + rand() * 6;
    const pz = -56 - rand() * 8;
    const ph = 7 + rand() * 5;
    builder.addCylinder({
      x: px,
      y: GROUND_TOP + ph / 2,
      z: pz,
      radiusTop: 0.16,
      radiusBottom: 0.3,
      height: ph,
      segments: 5,
    });
    builder.addBox({
      x: px,
      y: GROUND_TOP + ph + 0.4,
      z: pz,
      width: 4 + rand() * 3,
      height: 0.3,
      depth: 0.3,
      tile: 2,
    });
  }
}

function windowCards(builder, specs, group) {
  const rand = mulberry32(0x41764 + group * 131);
  const quad = uv2PlaneGeometry(0.85, 1.25);
  let placed = 0;
  for (const spec of specs) {
    const frontZ = spec.z + spec.depth / 2 + 0.1;
    const floors = Math.max(1, Math.floor(spec.height / 2.8));
    const cols = Math.max(1, Math.floor(spec.width / 1.8));
    for (let floor = 0; floor < floors && placed < 40; floor += 1) {
      for (let col = 0; col < cols && placed < 40; col += 1) {
        if (rand() < 0.45 || (floor * 7 + col * 3 + group) % 3 !== group) continue;
        const wx = spec.x - spec.width / 2 + 1 + col * ((spec.width - 2) / Math.max(1, cols - 1));
        const wy = GROUND_TOP + 1.7 + floor * 2.8;
        if (wy > GROUND_TOP + spec.height - 1) continue;
        builder.addGeometry(quad, { x: wx, y: wy, z: frontZ });
        placed += 1;
      }
    }
  }
  return placed;
}

function flashCards(builder) {
  const rand = mulberry32(0xf14a4);
  const quad = uv2PlaneGeometry(FLASH.span / FLASH.count, FLASH.span / 2.4);
  for (let index = 0; index < FLASH.count; index += 1) {
    const fx = -FLASH.span / 2 + (index + 0.5) * (FLASH.span / FLASH.count) + (rand() - 0.5) * 6;
    const fy = FLASH.yMin + rand() * (FLASH.yMax - FLASH.yMin);
    builder.addGeometry(quad, { x: fx, y: fy, z: FLASH.z + rand() * 6 });
  }
}

function lampKind(lamp) {
  const [r, g, b] = lamp.color;
  if (r > 0.9 && g < 0.4 && b < 0.35) return "red";
  if (r > 0.9 && g >= 0.45 && g <= 0.68 && b < 0.33) return "fire";
  return "warm";
}

function beaconLamps(lamps) {
  return lamps.filter((lamp) => lampKind(lamp) === "red");
}

function fireLamps(lamps) {
  return lamps.filter((lamp) => lampKind(lamp) === "fire");
}

function addBeaconPosts(builder, lamps) {
  for (const lamp of beaconLamps(lamps)) {
    builder.addBox({
      x: lamp.x,
      y: lamp.y - 0.75,
      z: lamp.z,
      width: 0.14,
      height: 1.7,
      depth: 0.14,
      tile: 0.8,
    });
  }
}

function addBeaconBulbs(builder, lamps) {
  const bulb = uv2SphereGeometry(0.22, 10, 8);
  for (const lamp of beaconLamps(lamps)) {
    builder.addGeometry(bulb, { x: lamp.x, y: lamp.y + 0.4, z: lamp.z });
  }
}

function addAlarm(builder, lamp) {
  if (!lamp) return;
  builder.addCylinder({
    x: lamp.x,
    y: GROUND_TOP + ALARM.poleHeight / 2,
    z: lamp.z,
    radiusTop: 0.07,
    radiusBottom: 0.12,
    height: ALARM.poleHeight,
    segments: 6,
    capTop: true,
  });
}

function addAlarmHead(builder, lamp) {
  if (!lamp) return;
  builder.addBox({
    x: lamp.x,
    y: GROUND_TOP + ALARM.headY,
    z: lamp.z,
    width: 0.5,
    height: 0.34,
    depth: 0.34,
    tile: 0.7,
  });
}

function fireBase(builder, x, z) {
  const rand = mulberry32(Math.trunc((x + 40) * 131 + (z + 40) * 17));
  for (let index = 0; index < 5; index += 1) {
    const angle = rand() * Math.PI * 2;
    const radius = rand() * 0.55;
    builder.addBox({
      x: x + Math.cos(angle) * radius,
      y: FIRE.y + rand() * 0.22,
      z: z + Math.sin(angle) * radius,
      width: 0.4 + rand() * 0.5,
      height: 0.22 + rand() * 0.3,
      depth: 0.35 + rand() * 0.45,
      tile: 1.1,
    });
  }
  builder.addCylinder({
    x,
    y: FIRE.y + 0.1,
    z,
    radiusTop: 0.34,
    radiusBottom: 0.44,
    height: 0.3,
    segments: 7,
    capTop: true,
  });
}

function flicker(clock, phase, speed) {
  return 1 + 0.2 * Math.sin(clock * speed + phase) + 0.05 * Math.sin(clock * speed * 2.63 + phase * 1.7);
}

function flashEnvelope(clock) {
  let value = 0;
  for (let index = 0; index < 4; index += 1) {
    const period = 6.4 + index * 1.9;
    const offset = index * 2.7 + 1.1;
    const local = ((clock + offset) % period + period) % period;
    if (local < 0.55) {
      const t = local / 0.55;
      value = Math.max(value, Math.sin(t * Math.PI) * (0.7 + 0.3 * Math.sin(index * 7.3)));
    }
  }
  return Math.min(1, value);
}

export function createSiegeKit() {
  let level = null;
  let lampCount = 0;
  let lamps = [];
  let reducedMotion = typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
  let clock = 0;
  let waterTextureRef = null;
  let flameMeshes = [];
  let emberMesh = null;
  let emberSlots = [];
  let windowMeshes = [];
  let flashMesh = null;
  let beaconMesh = null;
  let beaconPostMesh = null;
  let alarmMesh = null;
  let alarmPostMesh = null;
  let surroundMeshes = 0;
  let shell = null;

  function select(theme) {
    level = theme?.level ?? null;
    lampCount = theme?.lamps?.length ?? 0;
    lamps = theme?.lamps ?? [];
    return api;
  }

  function resetStageRefs() {
    waterTextureRef = null;
    flameMeshes = [];
    emberMesh = null;
    emberSlots = [];
    windowMeshes = [];
    flashMesh = null;
    beaconMesh = null;
    beaconPostMesh = null;
    alarmMesh = null;
    alarmPostMesh = null;
    surroundMeshes = 0;
  }

  function buildShell({ plan, palette }) {
    const ground = createBuilder();
    ground.addBox({
      x: 0,
      y: SCENERY.ground.y,
      z: 0,
      width: SCENERY.ground.width,
      height: SCENERY.ground.thickness,
      depth: SCENERY.ground.depth,
      tile: SCENERY.ground.width,
    });
    const groundMesh = siegeMesh(ground.build(), groundMaterial(palette), "ground", { receiveShadow: true });
    const skirt = createBuilder();
    skirt.addBox({
      x: 0,
      y: SCENERY.ground.y - SKIRT.drop,
      z: 0,
      width: SKIRT.size,
      height: SKIRT.thickness,
      depth: SKIRT.size,
      tile: SKIRT.tile,
    });
    const skirtMesh = siegeMesh(skirt.build(), skirtMaterial(palette), "ground:skirt", { receiveShadow: false });

    const horizontal = createBuilder();
    const vertical = createBuilder();
    const wire = createBuilder();
    const lanes = laneLines(plan);
    let wallIndex = 0;
    for (const wall of plan.boundary) {
      const layout = wallLayout(wall, plan, lanes, 0x9e37 + wallIndex * 977);
      const builder = wallAxis(wall) === "x" ? horizontal : vertical;
      addRuinedWall(builder, wire, layout);
      wallIndex += 1;
    }
    const horizontalMesh = siegeMesh(horizontal.build(), stoneMaterial(palette), "rampart:horizontal", {
      castShadow: true,
      receiveShadow: true,
    });
    const verticalMesh = siegeMesh(vertical.build(), stoneMaterial(palette), "rampart:vertical", {
      castShadow: true,
      receiveShadow: true,
    });
    const wireMesh = siegeMesh(wire.build(), darkMaterial({ r: 0.04, g: 0.04, b: 0.05 }), "rampart:wire", {
      castShadow: false,
      receiveShadow: false,
    });
    shell = {
      level,
      ground: groundMesh,
      meshes: [groundMesh, skirtMesh, horizontalMesh, verticalMesh, wireMesh],
    };
    return shell.meshes;
  }

  function decorateHarbour({ palette, add }) {
    const water = createBuilder();
    harbourWater(water);
    waterTextureRef = waterMaterial(palette).map;
    const waterMesh = siegeMesh(water.build(), waterMaterial(palette), "surround:water", {
      castShadow: false,
      receiveShadow: true,
    });

    const props = createBuilder();
    harbourPiers(props);
    const propMesh = siegeMesh(props.build(), woodMaterial(), "surround:piers", {
      castShadow: true,
      receiveShadow: true,
    });

    const horizon = createBuilder();
    harbourHorizon(horizon);
    const horizonMesh = siegeMesh(horizon.build(), darkMaterial({ r: 0.05, g: 0.06, b: 0.1 }), "surround:horizon", {
      castShadow: false,
      receiveShadow: false,
    });

    const posts = createBuilder();
    addBeaconPosts(posts, lamps);
    beaconPostMesh = siegeMesh(posts.build(), darkMaterial({ r: 0.08, g: 0.05, b: 0.05 }), "surround:beacon-posts", {
      castShadow: false,
      receiveShadow: false,
    });

    const bulbs = createBuilder();
    addBeaconBulbs(bulbs, lamps);
    beaconMesh = siegeMesh(bulbs.build(), beaconMaterial(), "surround:beacons", {
      castShadow: false,
      receiveShadow: false,
    });

    surroundMeshes = 3;
    add(waterMesh);
    add(propMesh);
    add(horizonMesh);
    add(beaconPostMesh);
    add(beaconMesh);
    return { meshes: [waterMesh, propMesh, horizonMesh, beaconPostMesh, beaconMesh] };
  }

  function decorateSiege({ palette, add }) {
    const specs = buildingSpecs();
    const buildings = createBuilder();
    buildingRow(buildings, specs);
    const buildingMesh = siegeMesh(buildings.build(), stoneMaterial(palette), "surround:buildings", {
      castShadow: true,
      receiveShadow: true,
    });

    const works = createBuilder();
    siegeWorks(works);
    const worksMesh = siegeMesh(works.build(), darkMaterial({ r: 0.07, g: 0.06, b: 0.08 }), "surround:works", {
      castShadow: false,
      receiveShadow: false,
    });

    windowMeshes = [];
    for (let group = 0; group < 3; group += 1) {
      const builder = createBuilder();
      windowCards(builder, specs, group);
      const mesh = siegeMesh(builder.build(), windowMaterial(group), `surround:windows:${group}`, {
        castShadow: false,
        receiveShadow: false,
      });
      windowMeshes.push(mesh);
    }

    const flashes = createBuilder();
    flashCards(flashes);
    flashMesh = siegeMesh(flashes.build(), flashMaterial(), "surround:flashes", {
      castShadow: false,
      receiveShadow: false,
    });
    flashMesh.material.emissiveIntensity = 0;

    const fires = fireLamps(lamps).slice(0, FIRES_MAX);
    const bases = createBuilder();
    for (const fire of fires) {
      fireBase(bases, fire.x, fire.z);
    }
    const baseMesh = siegeMesh(bases.build(), stoneMaterial(palette), "surround:burning", {
      castShadow: true,
      receiveShadow: true,
    });

    flameMeshes = [];
    fires.forEach((fire, index) => {
      const builder = createBuilder();
      builder.addGeometry(uv2PlaneGeometry(0.9, 1.35), { x: fire.x, y: FIRE.y + FIRE.lift, z: fire.z });
      const mesh = siegeMesh(builder.build(), flameMaterial(index), `surround:flame:${index}`, {
        castShadow: false,
        receiveShadow: false,
      });
      mesh.rotation.y = index === 0 ? 0.3 : -0.4;
      flameMeshes.push(mesh);
    });

    emberMesh = null;
    emberSlots = [];
    if (fires.length > 0) {
      const card = flatCardGeometry(1, 1);
      const builder = createBuilder();
      for (let index = 0; index < EMBERS; index += 1) {
        const origin = fires[index % fires.length];
        builder.addGeometry(card, { x: origin.x, y: FIRE.y + FIRE.lift, z: origin.z });
        emberSlots.push({
          x: origin.x,
          z: origin.z,
          baseY: FIRE.y + FIRE.lift,
          phase: (index * 0.6180339) % 1,
          drift: 0.14 + (index % 4) * 0.05,
        });
      }
      emberMesh = siegeMesh(builder.build(), emberMaterial(), "surround:embers", {
        castShadow: false,
        receiveShadow: false,
      });
    }

    alarmPostMesh = null;
    alarmMesh = null;
    const alarmLamp = beaconLamps(lamps)[0] ?? null;
    if (level === 10 && alarmLamp) {
      const post = createBuilder();
      addAlarm(post, alarmLamp);
      alarmPostMesh = siegeMesh(post.build(), darkMaterial({ r: 0.08, g: 0.05, b: 0.05 }), "surround:alarm-post", {
        castShadow: false,
        receiveShadow: false,
      });
      const head = createBuilder();
      addAlarmHead(head, alarmLamp);
      alarmMesh = siegeMesh(head.build(), alarmMaterial(), "surround:alarm", {
        castShadow: false,
        receiveShadow: false,
      });
    }

    surroundMeshes = 2;
    add(buildingMesh);
    add(worksMesh);
    for (const mesh of windowMeshes) add(mesh);
    add(flashMesh);
    add(baseMesh);
    for (const mesh of flameMeshes) add(mesh);
    if (emberMesh) add(emberMesh);
    if (alarmPostMesh) add(alarmPostMesh);
    if (alarmMesh) add(alarmMesh);
    return {
      meshes: [
        buildingMesh,
        worksMesh,
        ...windowMeshes,
        flashMesh,
        baseMesh,
        ...flameMeshes,
        emberMesh,
        alarmPostMesh,
        alarmMesh,
      ].filter(Boolean),
    };
  }

  function decorate({ plan, theme, palette, add }) {
    level = theme?.level ?? level;
    lampCount = theme?.lamps?.length ?? lampCount;
    lamps = theme?.lamps ?? lamps;
    resetStageRefs();
    if (level === 9) return decorateHarbour({ palette, add });
    return decorateSiege({ palette, add });
  }

  function setCardsVisible(visible) {
    let touched = false;
    const flag = (mesh) => {
      if (mesh) {
        mesh.visible = Boolean(visible);
        touched = true;
      }
    };
    for (const mesh of flameMeshes) flag(mesh);
    flag(emberMesh);
    for (const mesh of windowMeshes) flag(mesh);
    flag(flashMesh);
    flag(beaconMesh);
    flag(alarmMesh);
    return touched;
  }

  function update(dt) {
    if (!(dt > 0) || reducedMotion) return false;
    clock += dt;
    if (waterTextureRef) waterTextureRef.offset.x = (clock * 0.012) % 1;
    if (beaconMesh) {
      beaconMesh.material.emissiveIntensity = 0.5 + 1.3 * (0.5 + 0.5 * Math.sin(clock * 2.1));
    }
    if (level === 10) {
      flameMeshes.forEach((mesh, index) => {
        const phase = index * 2.4;
        mesh.material.emissiveIntensity = 2.6 * Math.min(1.25, Math.max(0.75, flicker(clock, phase, 9.5)));
      });
      for (const mesh of windowMeshes) {
        const group = Number(mesh.name.split(":").pop());
        mesh.material.emissiveIntensity = 1.5 * Math.min(1.25, Math.max(0.75, flicker(clock, group * 1.9, 2.2 + group * 0.7)));
      }
      if (flashMesh) {
        flashMesh.material.emissiveIntensity = 2.4 * flashEnvelope(clock);
      }
      if (alarmMesh) {
        const pulse = 0.5 + 0.5 * Math.sin(clock * 4.6);
        alarmMesh.material.emissiveIntensity = 1.8 * (0.72 + 0.28 * pulse);
      }
      if (emberMesh && emberSlots.length > 0) {
        const attribute = emberMesh.geometry.getAttribute("position");
        const array = attribute.array;
        for (let index = 0; index < emberSlots.length; index += 1) {
          const slot = emberSlots[index];
          const t = ((clock * 0.5 + slot.phase) % 1 + 1) % 1;
          const y = slot.baseY + t * FIRE.reach;
          const x = slot.x + Math.sin(t * 8 + slot.phase * 40) * slot.drift;
          const z = slot.z + Math.cos(t * 6.5 + slot.phase * 29) * slot.drift;
          const size = 0.16 * (1 - t) + 0.045;
          const base = index * 12;
          const corners = [
            [-size, 0, -size],
            [-size, 0, size],
            [size, 0, size],
            [size, 0, -size],
          ];
          for (let corner = 0; corner < 4; corner += 1) {
            const offset = base + corner * 3;
            array[offset] = x + corners[corner][0];
            array[offset + 1] = y;
            array[offset + 2] = z + corners[corner][2];
          }
        }
        attribute.needsUpdate = true;
      }
    }
    return true;
  }

  function snapshot() {
    return {
      biome: SIEGE_KIT.biome,
      level,
      surroundMeshes,
      lamps: lampCount,
      fires: flameMeshes.length,
      embers: emberSlots.length,
      beacons: beaconMesh ? beaconLamps(lamps).length : 0,
      alarm: alarmMesh ? 1 : 0,
      shellMeshes: shell ? shell.meshes.length : 0,
      reducedMotion,
    };
  }

  const api = {
    biome: SIEGE_KIT.biome,
    theme(level, base) {
      if (level !== 10) return base;
      return {
        ...base,
        lamps: base.lamps.map((entry) => (lampKind(entry) === "fire" ? { ...entry, intensity: 10, range: 5.5 } : entry)),
        palette: {
          ...base.palette,
          ground: { r: 0.36, g: 0.35, b: 0.39 },
          groundAccent: { r: 0.1, g: 0.09, b: 0.13 },
          brick: { r: 0.34, g: 0.21, b: 0.18 },
          mortar: { r: 0.15, g: 0.14, b: 0.15 },
          steel: { r: 0.27, g: 0.29, b: 0.35 },
          perimeter: { r: 0.19, g: 0.18, b: 0.24 },
        },
      };
    },
    select,
    buildShell,
    decorate,
    setCardsVisible,
    update,
    snapshot,
    get reducedMotion() {
      return reducedMotion;
    },
  };
  return api;
}
