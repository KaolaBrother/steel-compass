import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
} from "@vrpai/sdk";
import { flatCardGeometry, uv2PlaneGeometry } from "../fx-cards.mjs";
import { SCENERY, colorHex, colorValue, mulberry32 } from "../stage-plan.mjs";

export const RIVER_KIT = Object.freeze({
  biome: "river",
  levels: Object.freeze([5, 6]),
  textureSize: 512,
  surroundMeshes: 3,
  torches: 4,
  fireflies: 12,
});

const WHITE = Object.freeze({ r: 1, g: 1, b: 1 });
const BLACK = Object.freeze({ r: 0, g: 0, b: 0 });
const EARTH = Object.freeze({ r: 0.34, g: 0.31, b: 0.24 });
const SLATE = Object.freeze({ r: 0.52, g: 0.52, b: 0.49 });
const MOSS = Object.freeze({ r: 0.16, g: 0.3, b: 0.14 });

const TEXTURES = new Map();
const MATERIALS = new Map();

const SKIRT = Object.freeze({ size: 240, thickness: 0.1, drop: 0.02, tile: 18 });
const WALL_BASE = -0.62;
const WALL_HEIGHT = 2.2;
const MERLON = Object.freeze({ width: 0.52, height: 0.34, depth: 2, step: 1.4, endInset: 2.4 });
const TOWER = Object.freeze({ radiusTop: 1.6, radiusBottom: 1.95, height: 4.8, roof: 1.7, segments: 14, offset: 15.6 });
const RIVER = Object.freeze({ z: -22, depth: 8.5, width: 170, westX: -20.8, westWidth: 7.4, westEnd: 70, y: -0.578, bank: 0.6 });
const PINE = Object.freeze({ tiers: 3, segments: 7, minHeight: 3.6, maxHeight: 6.4, spacing: 3.1 });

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

function worldToPixels(value, size) {
  return ((value + SCENERY.ground.width / 2) / SCENERY.ground.width) * size;
}

function drawMoss(g, palette, rand, count) {
  const moss = mix(palette.groundAccent ?? palette.ground, palette.canopy ?? MOSS, 0.58);
  for (let index = 0; index < count; index += 1) {
    const x = rand() * 512;
    const y = rand() * 512;
    const radius = 6 + rand() * 30;
    g.fillStyle = rgba(moss, 0.05 + rand() * 0.1);
    g.beginPath();
    g.arc(x, y, radius, 0, Math.PI * 2);
    g.fill();
  }
}

function drawSpeckles(g, palette, rand, count) {
  for (let index = 0; index < count; index += 1) {
    const x = rand() * 512;
    const y = rand() * 512;
    const tone = rand();
    const color = tone < 0.5 ? scale(palette.ground, 0.7) : mix(palette.ground, WHITE, 0.12);
    g.fillStyle = rgba(color, 0.2 + rand() * 0.25);
    g.fillRect(x, y, 1 + rand() * 3, 1 + rand() * 3);
  }
}

function drawSlabs(g, palette, rand, rect) {
  const left = Math.max(0, rect.left);
  const top = Math.max(0, rect.top);
  const right = Math.min(512, rect.right);
  const bottom = Math.min(512, rect.bottom);
  if (right <= left || bottom <= top) return;
  const mortar = mix(palette.ground, BLACK, 0.35);
  g.fillStyle = rgba(mortar, 0.85);
  g.fillRect(left, top, right - left, bottom - top);
  const stone = mix(palette.perimeter ?? SLATE, palette.ground, 0.35);
  let y = top;
  let row = 0;
  while (y < bottom) {
    const rowHeight = 15 + rand() * 8;
    let x = left - rand() * 26;
    while (x < right) {
      const width = 20 + rand() * 28;
      const slabLeft = Math.max(left, x + 2);
      const slabRight = Math.min(right, x + width - 2);
      const slabTop = Math.max(top, y + 2);
      const slabBottom = Math.min(bottom, y + rowHeight - 2);
      if (slabRight > slabLeft && slabBottom > slabTop) {
        const tint = row % 2 === 0 ? 0.05 : -0.03;
          g.fillStyle = colorHex(scale(mix(stone, palette.ground, 0.45), 0.86 + rand() * 0.24 + tint));
        g.fillRect(slabLeft, slabTop, slabRight - slabLeft, slabBottom - slabTop);
        g.fillStyle = rgba(mix(stone, WHITE, 0.4), 0.16);
        g.fillRect(slabLeft + 1, slabTop + 1, slabRight - slabLeft - 2, 1.5);
        g.fillStyle = rgba(BLACK, 0.18);
        g.fillRect(slabLeft + 1, slabBottom - 2, slabRight - slabLeft - 2, 1.5);
      }
      x += width + 3;
    }
    y += rowHeight + 3;
    row += 1;
  }
}

function groundTexture(palette) {
  const key = `river:ground:${colorKey(palette.ground)}:${colorKey(palette.canopy)}`;
  return canvasTexture(key, RIVER_KIT.textureSize, RIVER_KIT.textureSize, (g) => {
    const rand = mulberry32(0x51a7e);
    g.fillStyle = colorHex(mix(palette.ground, EARTH, 0.35));
    g.fillRect(0, 0, 512, 512);
    drawSpeckles(g, palette, rand, 3400);
    drawMoss(g, palette, rand, 96);
    drawSlabs(g, palette, rand, {
      left: worldToPixels(-5.4, 512),
      right: worldToPixels(5.4, 512),
      top: worldToPixels(6.4, 512),
      bottom: worldToPixels(14.95, 512),
    });
    for (const center of [-4.6, 4.6]) {
      drawSlabs(g, palette, rand, {
        left: worldToPixels(center - 1.05, 512),
        right: worldToPixels(center + 1.05, 512),
        top: worldToPixels(-7, 512),
        bottom: worldToPixels(6.6, 512),
      });
    }
    g.strokeStyle = rgba(BLACK, 0.03);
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
    g.strokeStyle = rgba(mix(palette.ground, BLACK, 0.45), 0.55);
    g.lineWidth = 10;
    g.strokeRect(5, 5, 502, 502);
    drawMoss(g, palette, rand, 40);
  });
}

function wrappedCircle(g, x, y, radius, color, alpha) {
  g.fillStyle = rgba(color, alpha);
  for (const dx of [-512, 0, 512]) {
    for (const dy of [-512, 0, 512]) {
      const px = x + dx;
      const py = y + dy;
      if (px + radius < 0 || px - radius > 512 || py + radius < 0 || py - radius > 512) continue;
      g.beginPath();
      g.arc(px, py, radius, 0, Math.PI * 2);
      g.fill();
    }
  }
}

function wrappedRect(g, x, y, width, height, color, alpha) {
  g.fillStyle = rgba(color, alpha);
  for (const dx of [-512, 0, 512]) {
    for (const dy of [-512, 0, 512]) {
      g.fillRect(x + dx, y + dy, width, height);
    }
  }
}

function skirtTexture(palette) {
  const key = `river:skirt:${colorKey(palette.ground)}:${colorKey(palette.canopy)}`;
  return canvasTexture(key, RIVER_KIT.textureSize, RIVER_KIT.textureSize, (g) => {
    const rand = mulberry32(0x1c9f3);
    g.fillStyle = colorHex(mix(palette.ground, EARTH, 0.45));
    g.fillRect(0, 0, 512, 512);
    const moss = mix(palette.groundAccent ?? palette.ground, palette.canopy ?? MOSS, 0.5);
    for (let index = 0; index < 210; index += 1) {
      wrappedCircle(g, rand() * 512, rand() * 512, 5 + rand() * 26, moss, 0.04 + rand() * 0.07);
      wrappedCircle(g, rand() * 512, rand() * 512, 1 + rand() * 3, rand() < 0.5 ? scale(palette.ground, 0.7) : mix(palette.ground, WHITE, 0.14), 0.12 + rand() * 0.2);
    }
    for (let index = 0; index < 240; index += 1) {
      wrappedRect(g, rand() * 512, rand() * 512, 1 + rand() * 3, 1 + rand() * 2, rand() < 0.5 ? scale(palette.ground, 0.65) : mix(palette.ground, WHITE, 0.18), 0.1 + rand() * 0.2);
    }
  });
}

function stoneTexture(palette) {
  const key = `river:stone:${colorKey(palette.perimeter)}`;
  return canvasTexture(key, 512, 512, (g) => {
    const rand = mulberry32(0x2f13b);
    const base = mix(palette.perimeter ?? SLATE, SLATE, 0.4);
    g.fillStyle = colorHex(mix(base, BLACK, 0.32));
    g.fillRect(0, 0, 512, 512);
    const courses = 4;
    const courseHeight = 512 / courses;
    for (let course = 0; course < courses; course += 1) {
      let x = -rand() * 130;
      const top = course * courseHeight;
      while (x < 512) {
        const width = 110 + rand() * 90;
        const left = Math.max(0, x + 2);
        const right = Math.min(512, x + width - 2);
        const shade = 0.78 + rand() * 0.32;
        if (right > left) {
          g.fillStyle = colorHex(scale(base, shade));
          g.fillRect(left, top + 2, right - left, courseHeight - 4);
          g.fillStyle = rgba(mix(base, WHITE, 0.42), 0.3);
          g.fillRect(left + 1, top + 3, right - left - 2, 2);
          g.fillStyle = rgba(BLACK, 0.3);
          g.fillRect(left + 1, top + courseHeight - 6, right - left - 2, 2);
          for (let chip = 0; chip < 5; chip += 1) {
            g.fillStyle = rand() < 0.5 ? rgba(BLACK, 0.18) : rgba(WHITE, 0.12);
            g.fillRect(left + rand() * (right - left - 4), top + 4 + rand() * (courseHeight - 10), 2 + rand() * 4, 1 + rand() * 2);
          }
        }
        x += width;
      }
    }
    for (let index = 0; index < 26; index += 1) {
      const x = rand() * 512;
      const y = 360 + rand() * 152;
      g.fillStyle = rgba(mix(palette.canopy ?? MOSS, BLACK, 0.2), 0.08 + rand() * 0.16);
      g.beginPath();
      g.arc(x, y, 8 + rand() * 22, 0, Math.PI * 2);
      g.fill();
    }
  });
}

function waterTexture(palette) {
  const key = `river:water:${colorKey(palette.water)}`;
  return canvasTexture(key, 256, 256, (g) => {
    const rand = mulberry32(0x77c19);
    const base = mix(palette.water, { r: 0.05, g: 0.26, b: 0.3 }, 0.62);
    g.fillStyle = colorHex(base);
    g.fillRect(0, 0, 256, 256);
    for (let line = 0; line < 22; line += 1) {
      const y = rand() * 256;
      const length = 30 + rand() * 120;
      const x = rand() * 256;
      const lift = 0.18 + rand() * 0.3;
      g.strokeStyle = rgba(mix(base, { r: 0.48, g: 0.72, b: 0.7 }, lift), 0.3 + rand() * 0.35);
      g.lineWidth = 1 + rand() * 2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + length, y + (rand() - 0.5) * 6);
      g.stroke();
    }
    for (let index = 0; index < 90; index += 1) {
      g.fillStyle = rgba({ r: 0.6, g: 0.78, b: 0.75 }, 0.08 + rand() * 0.16);
      g.fillRect(rand() * 256, rand() * 256, 2 + rand() * 8, 1);
    }
  });
}

function flameTexture() {
  return canvasTexture("river:flame", 64, 64, (g) => {
    g.clearRect(0, 0, 64, 64);
    for (let step = 14; step >= 0; step -= 1) {
      const radius = 24 - step * 1.35;
      const inner = 1 - step / 14;
      g.fillStyle = rgba(
        {
          r: 1,
          g: 0.36 + inner * 0.5,
          b: 0.08 + inner * 0.42,
        },
        step === 0 ? 0.98 : 0.16 + inner * 0.12,
      );
      g.beginPath();
      g.arc(32, 38 + step * 0.35, radius, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "rgba(255,246,214,0.95)";
    g.beginPath();
    g.arc(32, 40, 5.5, 0, Math.PI * 2);
    g.fill();
  });
}

function fireflyTexture() {
  return canvasTexture("river:firefly", 32, 32, (g) => {
    g.clearRect(0, 0, 32, 32);
    for (let step = 9; step >= 0; step -= 1) {
      const radius = 10 - step * 0.85;
      g.fillStyle = rgba({ r: 1, g: 0.92 - step * 0.05, b: 0.5 - step * 0.04 }, 0.12 + step * 0.06);
      g.beginPath();
      g.arc(16, 16, radius, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "rgba(255,250,220,1)";
    g.beginPath();
    g.arc(16, 16, 2.4, 0, Math.PI * 2);
    g.fill();
  });
}

function groundMaterial(palette) {
  const key = `river:ground-mat:${colorKey(palette.ground)}`;
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: 0xffffff,
      map: groundTexture(palette),
      roughness: 1,
      metalness: 0,
    }));
  }
  return MATERIALS.get(key);
}

function skirtMaterial(palette) {
  const key = `river:skirt-mat:${colorKey(palette.ground)}`;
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
  const key = `river:stone-mat:${colorKey(palette.perimeter)}`;
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: 0xffffff,
      map: stoneTexture(palette),
      roughness: 0.92,
      metalness: 0.04,
    }));
  }
  return MATERIALS.get(key);
}

function waterMaterial(palette) {
  const key = `river:water-mat:${colorKey(palette.water)}`;
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: 0xffffff,
      map: waterTexture(palette),
      roughness: 0.34,
      metalness: 0.16,
    }));
  }
  return MATERIALS.get(key);
}

function pineMaterial(palette) {
  const key = `river:pine-mat:${colorKey(palette.canopy)}`;
  if (!MATERIALS.has(key)) {
    MATERIALS.set(key, new MeshStandardMaterial({
      color: colorValue(mix(palette.canopy, { r: 0.06, g: 0.18, b: 0.1 }, 0.22)),
      roughness: 0.94,
      metalness: 0,
    }));
  }
  return MATERIALS.get(key);
}

function torchMaterial() {
  if (!MATERIALS.has("river:torch-mat")) {
    MATERIALS.set("river:torch-mat", new MeshStandardMaterial({
      color: 0xffffff,
      map: flameTexture(),
      emissive: 0xffa24a,
      emissiveIntensity: 3.2,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }));
  }
  return MATERIALS.get("river:torch-mat");
}

function fireflyMaterial() {
  if (!MATERIALS.has("river:firefly-mat")) {
    MATERIALS.set("river:firefly-mat", new MeshStandardMaterial({
      color: 0xffffff,
      map: fireflyTexture(),
      emissive: 0xffe6a0,
      emissiveIntensity: 3.4,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }));
  }
  return MATERIALS.get("river:firefly-mat");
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
    addCylinder({ x = 0, y = 0, z = 0, radiusTop, radiusBottom, height, segments = 12, capTop = false }) {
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
    addCone({ x = 0, y = 0, z = 0, radius, height, segments = 12 }) {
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
      for (let index0 = 0; index0 < position.count; index0 += 1) {
        const px = position.getX(index0) * sx + tx;
        const py = position.getY(index0) * sy + ty;
        const pz = position.getZ(index0) * sz + tz;
        const nx = normal.getX(index0) / sx;
        const ny = normal.getY(index0) / sy;
        const nz = normal.getZ(index0) / sz;
        const length = Math.hypot(nx, ny, nz) || 1;
        push(
          px,
          py,
          pz,
          nx / length,
          ny / length,
          nz / length,
          uv ? uv.getX(index0) : 0,
          uv ? uv.getY(index0) : 0,
          uv2 ? uv2.getX(index0) : 0,
          uv2 ? uv2.getY(index0) : 0,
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

function riverMesh(geometry, material, name, shadows = {}) {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = Boolean(shadows.castShadow);
  mesh.receiveShadow = Boolean(shadows.receiveShadow);
  return mesh;
}

function addWall(builder, wall, merlons) {
  builder.addBox({
    x: wall.x,
    y: WALL_BASE + WALL_HEIGHT / 2,
    z: wall.z,
    width: wall.width,
    height: WALL_HEIGHT,
    depth: wall.depth,
    tile: 3.6,
    ySpan: 3.6,
  });
  if (!merlons) return;
  const horizontal = wall.width >= wall.depth;
  const length = horizontal ? wall.width : wall.depth;
  const count = Math.max(1, Math.floor((length - MERLON.endInset * 2) / MERLON.step));
  const step = (length - MERLON.endInset * 2) / count;
  const top = WALL_BASE + WALL_HEIGHT + MERLON.height / 2;
  for (let index = 0; index < count; index += 1) {
    const offset = -length / 2 + MERLON.endInset + step * (index + 0.5);
    builder.addBox({
      x: wall.x + (horizontal ? offset : 0),
      y: top,
      z: wall.z + (horizontal ? 0 : offset),
      width: horizontal ? MERLON.width : wall.width,
      height: MERLON.height,
      depth: horizontal ? wall.depth : MERLON.width,
      tile: 1.2,
    });
  }
}

function towerPositions() {
  const xs = [-TOWER.offset, TOWER.offset];
  const positions = [];
  for (const z of xs) {
    for (const x of xs) {
      positions.push({ x, z });
    }
  }
  return positions;
}

function pinePositions(seed) {
  const rand = mulberry32(seed);
  const positions = [];
  for (let index = 0; index < 10; index += 1) {
    positions.push({ x: -64 + index * 15 + rand() * 4, z: RIVER.z - RIVER.depth / 2 - 1.4 - rand() * 7, height: PINE.minHeight + rand() * (PINE.maxHeight - PINE.minHeight) });
  }
  for (let index = 0; index < 10; index += 1) {
    positions.push({ x: RIVER.westX - RIVER.westWidth / 2 - 1.6 - rand() * 4, z: -18 + index * 7 + rand() * 4, height: PINE.minHeight + rand() * (PINE.maxHeight - PINE.minHeight) });
  }
  for (let index = 0; index < 6; index += 1) {
    positions.push({ x: 22 + index * 5.5 + rand() * 3, z: -16 + index * 9 + rand() * 4, height: PINE.minHeight + rand() * (PINE.maxHeight - PINE.minHeight) });
  }
  positions.push({ x: -8, z: -34 - rand() * 4, height: 7 });
  positions.push({ x: 10, z: -33 - rand() * 4, height: 6.6 });
  return positions;
}

function addPine(builder, pine) {
  const tiers = [
    { base: 0.32, height: 0.36, radius: 0.26 },
    { base: 0.5, height: 0.32, radius: 0.2 },
    { base: 0.66, height: 0.28, radius: 0.14 },
  ];
  for (const tier of tiers) {
    builder.addCone({
      x: pine.x,
      y: pine.height * tier.base,
      z: pine.z,
      radius: pine.height * tier.radius,
      height: pine.height * tier.height,
      segments: PINE.segments,
    });
  }
}

function riverBanks(builder) {
  const rand = mulberry32(0x731);
  builder.addBox({
    x: 0,
    y: -0.42,
    z: RIVER.z + RIVER.depth / 2 + RIVER.bank / 2,
    width: RIVER.width,
    height: 0.42,
    depth: RIVER.bank,
    tile: 2.4,
  });
  builder.addBox({
    x: RIVER.westX + RIVER.westWidth / 2 + RIVER.bank / 2,
    y: -0.42,
    z: RIVER.z + RIVER.depth / 2 + RIVER.westEnd,
    width: RIVER.bank,
    height: 0.42,
    depth: RIVER.westEnd,
    tile: 2.4,
  });
  builder.addBox({
    x: 0,
    y: -0.42,
    z: RIVER.z - RIVER.depth / 2 - RIVER.bank / 2,
    width: RIVER.width,
    height: 0.42,
    depth: RIVER.bank,
    tile: 2.4,
  });
  builder.addBox({
    x: RIVER.westX - RIVER.westWidth / 2 - RIVER.bank / 2,
    y: -0.42,
    z: RIVER.z + RIVER.depth / 2 + RIVER.westEnd,
    width: RIVER.bank,
    height: 0.42,
    depth: RIVER.westEnd,
    tile: 2.4,
  });
  for (let index = 0; index < 16; index += 1) {
    builder.addBox({
      x: -66 + index * 8.6 + rand() * 3,
      y: -0.5,
      z: RIVER.z + RIVER.depth / 2 + 0.15 + rand() * 0.5,
      width: 1.2 + rand() * 1.7,
      height: 0.25 + rand() * 0.4,
      depth: 0.7 + rand() * 0.7,
      tile: 1.2,
    });
  }
  for (let index = 0; index < 10; index += 1) {
    builder.addBox({
      x: RIVER.westX + RIVER.westWidth / 2 + 0.2 + rand() * 0.5,
      y: -0.5,
      z: -12 + index * 7 + rand() * 3,
      width: 0.7 + rand() * 0.8,
      height: 0.25 + rand() * 0.35,
      depth: 1.2 + rand() * 1.7,
      tile: 1.2,
    });
  }
}

export function createRiverKit() {
  let level = null;
  let lampCount = 0;
  let reducedMotion = typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
  let time = 0;
  let riverTexture = null;
  let torchMesh = null;
  let fireflyMesh = null;
  let fireflies = [];
  let surroundMeshes = 0;
  let torches = 0;
  let shell = null;

  function select(theme) {
    level = theme?.level ?? null;
    lampCount = theme?.lamps?.length ?? 0;
    return api;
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
    const groundMesh = riverMesh(ground.build(), groundMaterial(palette), "ground", { receiveShadow: true });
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
    const skirtMesh = riverMesh(skirt.build(), skirtMaterial(palette), "ground:skirt", { receiveShadow: false });

    const horizontal = createBuilder();
    const vertical = createBuilder();
    for (const wall of plan.boundary) {
      const builder = wall.width >= wall.depth ? horizontal : vertical;
      addWall(builder, wall, true);
    }
    const horizontalMesh = riverMesh(horizontal.build(), stoneMaterial(palette), "rampart:horizontal", {
      castShadow: true,
      receiveShadow: true,
    });
    const verticalMesh = riverMesh(vertical.build(), stoneMaterial(palette), "rampart:vertical", {
      castShadow: true,
      receiveShadow: true,
    });
    shell = {
      level,
      ground: groundMesh,
      meshes: [groundMesh, skirtMesh, horizontalMesh, verticalMesh],
    };
    return shell.meshes;
  }

  function decorate({ plan, theme, palette, add }) {
    level = theme?.level ?? level;
    lampCount = theme?.lamps?.length ?? lampCount;
    const stone = createBuilder();
    const towers = towerPositions();
    for (const tower of towers) {
      stone.addCylinder({
        x: tower.x,
        y: WALL_BASE + TOWER.height / 2,
        z: tower.z,
        radiusTop: TOWER.radiusTop,
        radiusBottom: TOWER.radiusBottom,
        height: TOWER.height,
        segments: TOWER.segments,
        capTop: true,
      });
      for (let index = 0; index < 10; index += 1) {
        const angle = (index / 10) * Math.PI * 2;
        stone.addBox({
          x: tower.x + Math.cos(angle) * (TOWER.radiusTop - 0.1),
          y: WALL_BASE + TOWER.height + 0.17,
          z: tower.z + Math.sin(angle) * (TOWER.radiusTop - 0.1),
          width: 0.42,
          height: 0.34,
          depth: 0.42,
          tile: 1.1,
        });
      }
    }
    riverBanks(stone);
    const pines = createBuilder();
    for (const pine of pinePositions(0x9a1c)) {
      stone.addCylinder({
        x: pine.x,
        y: pine.height * 0.15,
        z: pine.z,
        radiusTop: 0.1,
        radiusBottom: 0.16,
        height: pine.height * 0.3,
        segments: 5,
      });
      addPine(pines, pine);
    }
    const stoneMesh = riverMesh(stone.build(), stoneMaterial(palette), "surround:stone", {
      castShadow: true,
      receiveShadow: true,
    });

    const water = createBuilder();
    water.addBox({
      x: 0,
      y: RIVER.y,
      z: RIVER.z,
      width: RIVER.width,
      height: 0.06,
      depth: RIVER.depth,
      tile: 6,
    });
    water.addBox({
      x: RIVER.westX,
      y: RIVER.y,
      z: RIVER.z + RIVER.depth / 2 + RIVER.westEnd / 2,
      width: RIVER.westWidth,
      height: 0.06,
      depth: RIVER.westEnd,
      tile: 6,
    });
    riverTexture = waterMaterial(palette).map;
    const waterMesh = riverMesh(water.build(), waterMaterial(palette), "surround:river", {
      castShadow: false,
      receiveShadow: true,
    });

    const pineMesh = riverMesh(pines.build(), pineMaterial(palette), "surround:pines", {
      castShadow: true,
      receiveShadow: true,
    });

    const flames = createBuilder();
    torches = towers.length;
    const quad = uv2PlaneGeometry(0.64, 1.1);
    for (const tower of towers) {
      flames.addGeometry(quad, {
        x: tower.x,
        y: WALL_BASE + TOWER.height - 1.35,
        z: tower.z + TOWER.radiusBottom + 0.06,
      });
    }
    torchMesh = riverMesh(flames.build(), torchMaterial(), "surround:torches", { castShadow: false, receiveShadow: false });
    torchMesh.castShadow = false;

    fireflyMesh = null;
    fireflies = [];
    if (level === 6) {
      const card = flatCardGeometry(0.22, 0.22);
      const trees = plan.tiles.filter((tile) => tile.kind === "trees");
      const count = Math.min(RIVER_KIT.fireflies, Math.max(1, trees.length));
      const slots = [];
      for (let index = 0; index < count; index += 1) {
        const tile = trees[(index * 7 + 3) % trees.length];
        const rand = mulberry32(0x4b1 + index * 97);
        slots.push({
          x: tile.x + (rand() - 0.5) * 0.9,
          z: tile.z + (rand() - 0.5) * 0.9,
          y: 2.55 + rand() * 0.65,
          phase: rand() * Math.PI * 2,
          speed: 0.35 + rand() * 0.45,
          radius: 0.35 + rand() * 0.55,
        });
      }
      const builder = createBuilder();
      for (const slot of slots) {
        builder.addGeometry(card, { x: slot.x, y: slot.y, z: slot.z });
      }
      fireflyMesh = riverMesh(builder.build(), fireflyMaterial(), "surround:fireflies", {
        castShadow: false,
        receiveShadow: false,
      });
      fireflies = slots;
    }

    surroundMeshes = 3;
    add(stoneMesh);
    add(waterMesh);
    add(pineMesh);
    add(torchMesh);
    if (fireflyMesh) add(fireflyMesh);
    return { meshes: [stoneMesh, waterMesh, pineMesh, torchMesh, fireflyMesh].filter(Boolean) };
  }

  function setCardsVisible(visible) {
    if (torchMesh) torchMesh.visible = Boolean(visible);
    if (fireflyMesh) fireflyMesh.visible = Boolean(visible);
    return true;
  }

  function update(dt) {
    if (!(dt > 0) || reducedMotion) return false;
    time += dt;
    if (riverTexture) riverTexture.offset.x = (time * 0.018) % 1;
    if (torchMesh) {
      torchMesh.material.opacity = 0.78 + Math.sin(time * 8.7) * 0.16;
    }
    if (fireflyMesh && fireflies.length > 0) {
      const attribute = fireflyMesh.geometry.getAttribute("position");
      const array = attribute.array;
      for (let index = 0; index < fireflies.length; index += 1) {
        const slot = fireflies[index];
        const dx = Math.sin(time * slot.speed + slot.phase) * slot.radius;
        const dz = Math.cos(time * slot.speed * 0.8 + slot.phase) * slot.radius;
        const base = index * 12;
        const corners = [
          [-0.11, 0, -0.11],
          [-0.11, 0, 0.11],
          [0.11, 0, 0.11],
          [0.11, 0, -0.11],
        ];
        for (let corner = 0; corner < 4; corner += 1) {
          const offset = base + corner * 3;
          array[offset] = slot.x + dx + corners[corner][0];
          array[offset + 1] = slot.y;
          array[offset + 2] = slot.z + dz + corners[corner][2];
        }
      }
      attribute.needsUpdate = true;
    }
    return true;
  }

  function snapshot() {
    return {
      biome: RIVER_KIT.biome,
      level,
      surroundMeshes,
      torches,
      fireflies: fireflies.length,
      lampCount,
      reducedMotion,
      shellMeshes: shell ? shell.meshes.length : 0,
    };
  }

  const api = {
    biome: RIVER_KIT.biome,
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
