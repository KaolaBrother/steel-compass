import { BufferAttribute, BufferGeometry, CanvasTexture, Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { SCENERY, colorHex, colorValue } from "./stage-plan.mjs";

const WALL_KINDS = Object.freeze(["brick", "steel"]);
export const WALL_TRIANGLE_LIMIT = 60;

const ATLAS = 256;
const CELL = 128;
const PAD = 3;
const HEIGHT = SCENERY.heights.brick;
const HALF = SCENERY.footprint / 2;
const BRICK_FULL_HEALTH = SCENERY.rules.brick.health;

const BRICK = Object.freeze({ plinth: 0.12, inset: 0.04, chamfer: 0.08, biteFloor: 0.95, bite: 0.78, notchFloor: 1.02, notchFrom: -0.22, notchTo: 0.24 });
const STEEL = Object.freeze({ chamfer: 0.14, rim: 0.15, recess: 0.08 });

const REGION = Object.freeze({
  side: Object.freeze({ x: 0, y: 0 }),
  top: Object.freeze({ x: CELL, y: 0 }),
  damagedSide: Object.freeze({ x: 0, y: CELL }),
  damagedTop: Object.freeze({ x: CELL, y: CELL }),
  bevel: Object.freeze({ x: 0, y: CELL }),
  inner: Object.freeze({ x: CELL, y: CELL }),
});

const WHITE = Object.freeze({ r: 1, g: 1, b: 1 });
const BLACK = Object.freeze({ r: 0, g: 0, b: 0 });
const SAND = Object.freeze({ r: 0.86, g: 0.7, b: 0.48 });
const STONE = Object.freeze({ r: 0.5, g: 0.47, b: 0.42 });
const CONCRETE = Object.freeze({ r: 0.56, g: 0.52, b: 0.46 });
const HAZARD = Object.freeze({ r: 0.95, g: 0.72, b: 0.12 });
const MOSS = Object.freeze({ r: 0.3, g: 0.42, b: 0.16 });

const textures = new Map();
const materials = new Map();
const geometries = new Map();

function mix(color, target, amount) {
  return {
    r: color.r + (target.r - color.r) * amount,
    g: color.g + (target.g - color.g) * amount,
    b: color.b + (target.b - color.b) * amount,
  };
}

function scale(color, factor) {
  return {
    r: Math.min(1, Math.max(0, color.r * factor)),
    g: Math.min(1, Math.max(0, color.g * factor)),
    b: Math.min(1, Math.max(0, color.b * factor)),
  };
}

function rgba(color, alpha) {
  return `rgba(${Math.round(color.r * 255)},${Math.round(color.g * 255)},${Math.round(color.b * 255)},${alpha})`;
}

function cellHash(column, row) {
  let value = Math.imul(column + 1, 0x27d4eb2d) ^ Math.imul(row + 7, 0x165667b1);
  value = Math.imul(value ^ (value >>> 15), 0x85ebca6b);
  value ^= value >>> 13;
  return value >>> 0;
}

function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function brickStyle(biome, palette) {
  const warm = palette.brick;
  if (biome === "desert") {
    return { courses: 4, perCourse: 2, joint: 3, jitter: 0.07, base: scale(mix(warm, SAND, 0.3), 0.82), mortar: scale(mix(palette.mortar, SAND, 0.2), 0.85), irregular: false, capRows: 2, capColumns: 2 };
  }
  if (biome === "river") {
    return { courses: 5, perCourse: 3, joint: 3, jitter: 0.1, base: mix(warm, STONE, 0.6), mortar: scale(palette.mortar, 0.85), irregular: true, moss: true, capRows: 3, capColumns: 2 };
  }
  if (biome === "citadel") {
    return { courses: 3, perCourse: 2, joint: 2, jitter: 0.04, base: mix(warm, CONCRETE, 0.62), mortar: scale(palette.mortar, 0.9), irregular: false, hazard: true, capRows: 1, capColumns: 2 };
  }
  if (biome === "siege") {
    return { courses: 6, perCourse: 3, joint: 3, jitter: 0.12, base: scale(mix(warm, STONE, 0.35), 0.78), mortar: scale(palette.mortar, 0.7), irregular: true, soot: true, capRows: 3, capColumns: 3 };
  }
  return { courses: 8, perCourse: 4, joint: 2, jitter: 0.08, base: warm, mortar: palette.mortar, irregular: false, capRows: 2, capColumns: 4 };
}

function brickColor(style, rand) {
  const shade = 1 + (rand() * 2 - 1) * style.jitter;
  const warmth = (rand() * 2 - 1) * style.jitter * 0.5;
  return scale({ r: style.base.r * (1 + warmth), g: style.base.g, b: style.base.b * (1 - warmth) }, shade);
}

function drawCourses(g, x0, y0, style, seed) {
  const rand = random(seed);
  g.fillStyle = colorHex(style.mortar);
  g.fillRect(x0, y0, CELL, CELL);
  let y = 0;
  for (let course = 0; course < style.courses; course += 1) {
    const height = style.irregular
      ? (course === style.courses - 1 ? CELL - y : Math.round((CELL / style.courses) * (0.8 + rand() * 0.4)))
      : CELL / style.courses;
    const width = CELL / style.perCourse;
    let x = course % 2 === 0 ? 0 : -width / 2;
    while (x < CELL) {
      const span = style.irregular ? width * (0.7 + rand() * 0.6) : width;
      const left = Math.max(0, x) + style.joint / 2;
      const right = Math.min(CELL, x + span) - style.joint / 2;
      const top = y + style.joint / 2;
      const bottom = y + height - style.joint / 2;
      if (right > left && bottom > top) {
        const color = brickColor(style, rand);
        g.fillStyle = colorHex(color);
        g.fillRect(x0 + left, y0 + top, right - left, bottom - top);
        g.fillStyle = rgba(mix(color, WHITE, 0.5), 0.35);
        g.fillRect(x0 + left, y0 + top, right - left, 1.5);
        g.fillStyle = rgba(BLACK, 0.22);
        g.fillRect(x0 + left, y0 + bottom - 1.5, right - left, 1.5);
        for (let speck = 0; speck < 10; speck += 1) {
          g.fillStyle = rand() < 0.5 ? rgba(BLACK, 0.12) : rgba(WHITE, 0.08);
          g.fillRect(x0 + left + rand() * (right - left - 2), y0 + top + rand() * (bottom - top - 2), 1 + rand() * 2, 1 + rand() * 2);
        }
      }
      x += span;
    }
    y += height;
  }
}

function drawCap(g, x0, y0, style, seed) {
  const rand = random(seed);
  g.fillStyle = colorHex(style.mortar);
  g.fillRect(x0, y0, CELL, CELL);
  const rows = style.capRows;
  const columns = style.capColumns;
  const joint = style.joint + 1;
  for (let row = 0; row < rows; row += 1) {
    const offset = row % 2 === 0 ? 0 : CELL / columns / 2;
    for (let column = -1; column < columns; column += 1) {
      const left = Math.max(0, column * (CELL / columns) + offset) + joint / 2;
      const right = Math.min(CELL, (column + 1) * (CELL / columns) + offset) - joint / 2;
      const top = row * (CELL / rows) + joint / 2;
      const bottom = (row + 1) * (CELL / rows) - joint / 2;
      if (right - left < 2) continue;
      const color = mix(brickColor(style, rand), WHITE, 0.12);
      g.fillStyle = colorHex(color);
      g.fillRect(x0 + left, y0 + top, right - left, bottom - top);
      g.fillStyle = rgba(WHITE, 0.16);
      g.fillRect(x0 + left, y0 + top, right - left, 2);
      g.fillRect(x0 + left, y0 + top, 2, bottom - top);
      g.fillStyle = rgba(BLACK, 0.18);
      g.fillRect(x0 + left, y0 + bottom - 2, right - left, 2);
      g.fillRect(x0 + right - 2, y0 + top, 2, bottom - top);
      for (let speck = 0; speck < 14; speck += 1) {
        g.fillStyle = rand() < 0.5 ? rgba(BLACK, 0.1) : rgba(WHITE, 0.08);
        g.fillRect(x0 + left + rand() * (right - left - 2), y0 + top + rand() * (bottom - top - 2), 1 + rand() * 2, 1 + rand() * 2);
      }
    }
  }
  g.strokeStyle = rgba(BLACK, 0.25);
  g.lineWidth = 3;
  g.strokeRect(x0 + 1.5, y0 + 1.5, CELL - 3, CELL - 3);
}

function drawMoss(g, x0, y0, seed, band) {
  const rand = random(seed);
  for (let blob = 0; blob < 26; blob += 1) {
    const radius = 2 + rand() * 6;
    const x = x0 + radius + rand() * (CELL - radius * 2);
    const y = y0 + radius + (band ? rand() * rand() * 30 : rand() * (CELL - radius * 2));
    g.fillStyle = rgba(mix(MOSS, BLACK, rand() * 0.3), 0.55 + rand() * 0.3);
    g.beginPath();
    g.arc(x, y, radius, 0, Math.PI * 2);
    g.fill();
  }
}

function drawHazard(g, x0, y0, band) {
  const top = y0 + CELL - band;
  g.fillStyle = colorHex(scale(HAZARD, 0.9));
  g.fillRect(x0, top, CELL, band - 3);
  g.fillStyle = "rgba(24,22,20,0.92)";
  for (let stripe = -band; stripe < CELL + band; stripe += 16) {
    g.beginPath();
    g.moveTo(x0 + Math.max(0, stripe), top);
    g.lineTo(x0 + Math.min(CELL, stripe + 8), top);
    g.lineTo(x0 + Math.min(CELL, Math.max(0, stripe + 8 - (band - 3))), top + band - 3);
    g.lineTo(x0 + Math.min(CELL, Math.max(0, stripe - (band - 3))), top + band - 3);
    g.fill();
  }
  g.fillStyle = rgba(BLACK, 0.3);
  g.fillRect(x0, top - 1, CELL, 1);
}

function drawSoot(g, x0, y0, seed, strength, patches = 5) {
  const rand = random(seed);
  for (let patch = 0; patch < patches; patch += 1) {
    const radius = 18 + rand() * 30;
    const x = x0 + radius + rand() * (CELL - radius * 2);
    const y = y0 + radius + rand() * (CELL - radius * 2) * 0.75;
    for (let layer = 0; layer < 6; layer += 1) {
      g.fillStyle = rgba({ r: 0.07, g: 0.05, b: 0.04 }, strength * 0.07);
      g.beginPath();
      g.arc(x, y, radius * (1 - layer / 7), 0, Math.PI * 2);
      g.fill();
    }
  }
}

function drawCracks(g, x0, y0, seed, count) {
  const rand = random(seed);
  for (let crack = 0; crack < count; crack += 1) {
    let x = x0 + 16 + rand() * (CELL - 32);
    let y = y0 + rand() * 18;
    const points = [[x, y]];
    const steps = 5 + Math.floor(rand() * 4);
    for (let step = 0; step < steps; step += 1) {
      x += (rand() * 2 - 1) * 14;
      y += 8 + rand() * 12;
      points.push([Math.min(x0 + CELL - 2, Math.max(x0 + 2, x)), Math.min(y0 + CELL - 2, y)]);
    }
    g.strokeStyle = "rgba(255,236,210,0.28)";
    g.lineWidth = 3.5;
    g.beginPath();
    g.moveTo(points[0][0] + 1, points[0][1] + 1);
    for (const [px, py] of points.slice(1)) g.lineTo(px + 1, py + 1);
    g.stroke();
    g.strokeStyle = "rgba(14,10,8,0.92)";
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(points[0][0], points[0][1]);
    for (const [px, py] of points.slice(1)) g.lineTo(px, py);
    g.stroke();
  }
}

function drawChips(g, x0, y0, seed) {
  const rand = random(seed);
  for (let chip = 0; chip < 6; chip += 1) {
    const x = x0 + 8 + rand() * (CELL - 24);
    const y = y0 + 8 + rand() * (CELL - 24);
    const size = 5 + rand() * 7;
    g.fillStyle = "rgba(22,16,12,0.7)";
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + size, y + size * (0.2 + rand() * 0.4));
    g.lineTo(x + size * (0.2 + rand() * 0.5), y + size);
    g.fill();
    g.strokeStyle = "rgba(255,240,220,0.22)";
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + size, y + size * 0.3);
    g.stroke();
  }
}

function drawBrickAtlas(g, biome, palette) {
  const style = brickStyle(biome, palette);
  drawCourses(g, REGION.side.x, REGION.side.y, style, 11);
  drawCap(g, REGION.top.x, REGION.top.y, style, 23);
  drawCourses(g, REGION.damagedSide.x, REGION.damagedSide.y, style, 11);
  drawCap(g, REGION.damagedTop.x, REGION.damagedTop.y, style, 23);
  if (style.moss) {
    drawMoss(g, REGION.side.x, REGION.side.y, 5, true);
    drawMoss(g, REGION.top.x, REGION.top.y, 6, false);
    drawMoss(g, REGION.damagedSide.x, REGION.damagedSide.y, 5, true);
    drawMoss(g, REGION.damagedTop.x, REGION.damagedTop.y, 6, false);
  }
  if (style.hazard) {
    drawHazard(g, REGION.side.x, REGION.side.y, 20);
    drawHazard(g, REGION.damagedSide.x, REGION.damagedSide.y, 20);
    drawHazard(g, REGION.top.x, REGION.top.y, 16);
    drawHazard(g, REGION.damagedTop.x, REGION.damagedTop.y, 16);
  }
  if (style.soot) {
    drawSoot(g, REGION.side.x, REGION.side.y, 31, 0.6);
    drawSoot(g, REGION.top.x, REGION.top.y, 37, 0.5);
    drawSoot(g, REGION.damagedSide.x, REGION.damagedSide.y, 31, 0.6);
    drawSoot(g, REGION.damagedTop.x, REGION.damagedTop.y, 37, 0.5);
  }
  drawSoot(g, REGION.damagedSide.x, REGION.damagedSide.y, 41, 1.8, 4);
  drawSoot(g, REGION.damagedTop.x, REGION.damagedTop.y, 43, 2.2, 5);
  drawChips(g, REGION.damagedSide.x, REGION.damagedSide.y, 47);
  drawChips(g, REGION.damagedTop.x, REGION.damagedTop.y, 53);
  drawCracks(g, REGION.damagedSide.x, REGION.damagedSide.y, 59, 3);
  drawCracks(g, REGION.damagedTop.x, REGION.damagedTop.y, 61, 3);
}

function drawRivet(g, x, y, base) {
  g.fillStyle = rgba(mix(base, BLACK, 0.55), 0.9);
  g.beginPath();
  g.arc(x + 0.8, y + 0.8, 5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = colorHex(mix(base, WHITE, 0.25));
  g.beginPath();
  g.arc(x, y, 4, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = rgba(WHITE, 0.75);
  g.beginPath();
  g.arc(x - 1.3, y - 1.3, 1.6, 0, Math.PI * 2);
  g.fill();
}

function drawPlate(g, x0, y0, base, brushed) {
  g.fillStyle = colorHex(base);
  g.fillRect(x0, y0, CELL, CELL);
  if (brushed) {
    for (let line = 0; line < CELL; line += 2) {
      g.fillStyle = line % 4 === 0 ? rgba(WHITE, 0.06) : rgba(BLACK, 0.05);
      g.fillRect(x0, y0 + line, CELL, 1);
    }
  } else {
    for (let index = 0; index < 64; index += 1) {
      const x = (index * 37 + 13) % (CELL - 12) + 6;
      const y = (index * 59 + 29) % (CELL - 12) + 6;
      g.fillStyle = "rgba(0,0,0,0.12)";
      g.fillRect(x0 + x, y0 + y, 5, 2);
      g.fillStyle = "rgba(255,255,255,0.12)";
      g.fillRect(x0 + x, y0 + y - 1, 5, 1);
    }
  }
  g.strokeStyle = rgba(mix(base, BLACK, 0.5), 0.6);
  g.lineWidth = 2;
  g.strokeRect(x0 + 12, y0 + 12, CELL - 24, CELL - 24);
  g.strokeStyle = rgba(WHITE, 0.22);
  g.lineWidth = 1;
  g.strokeRect(x0 + 13.5, y0 + 13.5, CELL - 24, CELL - 24);
  for (const [x, y] of [[10, 10], [CELL - 10, 10], [10, CELL - 10], [CELL - 10, CELL - 10]]) {
    drawRivet(g, x0 + x, y0 + y, base);
  }
}

function drawDent(g, x0, y0, base, seed) {
  const rand = random(seed);
  const cx = x0 + CELL * (0.4 + rand() * 0.2);
  const cy = y0 + CELL * (0.4 + rand() * 0.2);
  g.fillStyle = "rgba(20,18,16,0.35)";
  g.beginPath();
  g.arc(cx, cy, 30, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = colorHex(mix(base, BLACK, 0.45));
  g.beginPath();
  g.arc(cx, cy, 17, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = colorHex(mix(base, BLACK, 0.7));
  g.beginPath();
  g.arc(cx + 2, cy + 2, 10, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = colorHex(mix(base, WHITE, 0.75));
  g.lineWidth = 3;
  g.beginPath();
  g.arc(cx, cy, 18, Math.PI * 0.95, Math.PI * 1.75);
  g.stroke();
  g.strokeStyle = "rgba(15,12,10,0.7)";
  g.lineWidth = 1.5;
  for (let ray = 0; ray < 6; ray += 1) {
    const angle = rand() * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(angle) * 17, cy + Math.sin(angle) * 17);
    g.lineTo(cx + Math.cos(angle) * (26 + rand() * 10), cy + Math.sin(angle) * (26 + rand() * 10));
    g.stroke();
  }
}

function drawSteelAtlas(g, color, dented) {
  const base = mix(color, WHITE, 0.18);
  drawPlate(g, REGION.side.x, REGION.side.y, base, true);
  drawPlate(g, REGION.top.x, REGION.top.y, mix(base, WHITE, 0.05), false);
  g.fillStyle = colorHex(mix(base, WHITE, 0.72));
  g.fillRect(REGION.bevel.x, REGION.bevel.y, CELL, CELL);
  g.fillStyle = rgba(WHITE, 0.5);
  g.fillRect(REGION.bevel.x, REGION.bevel.y, CELL, CELL / 2);
  g.fillStyle = colorHex(mix(base, BLACK, 0.35));
  g.fillRect(REGION.inner.x, REGION.inner.y, CELL, CELL);
  if (dented) {
    drawDent(g, REGION.side.x, REGION.side.y, base, 71);
    drawDent(g, REGION.top.x, REGION.top.y, base, 73);
  }
}

function atlasTexture(key, draw) {
  if (textures.has(key)) return textures.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS;
  canvas.height = ATLAS;
  draw(canvas.getContext("2d"));
  const texture = new CanvasTexture(canvas);
  textures.set(key, texture);
  return texture;
}

function cached(store, key, create) {
  if (!store.has(key)) store.set(key, create());
  return store.get(key);
}

export function brickMaterial(biome, palette) {
  const key = `brick:${biome}:${colorHex(palette.brick)}:${colorHex(palette.mortar)}`;
  return cached(materials, key, () => new MeshStandardMaterial({
    color: 0xffffff,
    map: atlasTexture(key, (g) => drawBrickAtlas(g, biome, palette)),
    roughness: 0.92,
  }));
}

export function steelMaterial(color, dented = false) {
  const key = `steel:${colorHex(color)}:${dented ? "dented" : "whole"}`;
  return cached(materials, key, () => new MeshStandardMaterial({
    color: 0xffffff,
    map: atlasTexture(key, (g) => drawSteelAtlas(g, color, dented)),
    emissive: colorValue(mix(color, WHITE, 0.45)),
    emissiveIntensity: 0.12,
    metalness: SCENERY.steelRenderMetalness,
    roughness: SCENERY.steelRenderRoughness,
  }));
}

function regionUv(region, u, v) {
  const span = CELL - PAD * 2;
  const px = region.x + PAD + Math.min(1, Math.max(0, u)) * span;
  const py = region.y + PAD + (1 - Math.min(1, Math.max(0, v))) * span;
  return [px / ATLAS, py / ATLAS];
}

function sideCoordinate(point, normal) {
  if (Math.abs(normal[0]) >= Math.abs(normal[2])) return normal[0] > 0 ? -point[2] : point[2];
  return normal[2] > 0 ? point[0] : -point[0];
}

function mapping(kind, regions) {
  if (kind === "top") {
    return (point) => regionUv(regions.top, (point[0] + HALF) / SCENERY.footprint, (point[2] + HALF) / SCENERY.footprint);
  }
  const region = kind === "bevel" ? regions.bevel : kind === "inner" ? regions.inner : regions.side;
  return (point, normal) => regionUv(region, (sideCoordinate(point, normal) + HALF) / SCENERY.footprint, point[1] / HEIGHT);
}

function builder() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  return {
    face(points, hint, uvOf) {
      const [a, b, c] = points;
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let normal = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
      const length = Math.hypot(normal[0], normal[1], normal[2]);
      if (length < 1e-9) return;
      normal = normal.map((value) => value / length);
      const ordered = normal[0] * hint[0] + normal[1] * hint[1] + normal[2] * hint[2] < 0 ? [...points].reverse() : points;
      if (ordered !== points) normal = normal.map((value) => -value);
      const base = positions.length / 3;
      for (const point of ordered) {
        positions.push(point[0], point[1], point[2]);
        normals.push(normal[0], normal[1], normal[2]);
        uvs.push(...uvOf(point, normal));
      }
      for (let index = 1; index < ordered.length - 1; index += 1) indices.push(base, base + index, base + index + 1);
    },
    build() {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
      geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
      geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
      geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
      return geometry;
    },
  };
}

function block(target, box, chamfer, regions, bevelKind = "side") {
  const { x0, x1, y0, y1, z0, z1 } = box;
  const c = chamfer;
  const side = mapping("side", regions);
  const top = mapping("top", regions);
  const bevel = mapping(bevelKind, regions);
  const yEdge = y1 - c;
  target.face([[x1, y0, z0], [x1, y0, z1], [x1, yEdge, z1], [x1, yEdge, z0]], [1, 0, 0], side);
  target.face([[x0, y0, z1], [x0, y0, z0], [x0, yEdge, z0], [x0, yEdge, z1]], [-1, 0, 0], side);
  target.face([[x0, y0, z1], [x1, y0, z1], [x1, yEdge, z1], [x0, yEdge, z1]], [0, 0, 1], side);
  target.face([[x1, y0, z0], [x0, y0, z0], [x0, yEdge, z0], [x1, yEdge, z0]], [0, 0, -1], side);
  if (c > 0) {
    target.face([[x1, yEdge, z0], [x1, yEdge, z1], [x1 - c, y1, z1 - c], [x1 - c, y1, z0 + c]], [1, 1, 0], bevel);
    target.face([[x0, yEdge, z1], [x0, yEdge, z0], [x0 + c, y1, z0 + c], [x0 + c, y1, z1 - c]], [-1, 1, 0], bevel);
    target.face([[x0, yEdge, z1], [x1, yEdge, z1], [x1 - c, y1, z1 - c], [x0 + c, y1, z1 - c]], [0, 1, 1], bevel);
    target.face([[x1, yEdge, z0], [x0, yEdge, z0], [x0 + c, y1, z0 + c], [x1 - c, y1, z0 + c]], [0, 1, -1], bevel);
  }
  target.face([[x0 + c, y1, z0 + c], [x1 - c, y1, z0 + c], [x1 - c, y1, z1 - c], [x0 + c, y1, z1 - c]], [0, 1, 0], top);
}

const INTACT_BRICK = Object.freeze({ side: REGION.side, top: REGION.top, bevel: REGION.side, inner: REGION.side });
const DAMAGED_BRICK = Object.freeze({ side: REGION.damagedSide, top: REGION.damagedTop, bevel: REGION.damagedSide, inner: REGION.damagedSide });
const STEEL_REGIONS = Object.freeze({ side: REGION.side, top: REGION.top, bevel: REGION.bevel, inner: REGION.inner });

function plinth(target, regions) {
  block(target, { x0: -HALF, x1: HALF, y0: 0, y1: BRICK.plinth, z0: -HALF, z1: HALF }, 0, regions);
}

function brickGeometry(variant) {
  return cached(geometries, `brick:${variant}`, () => {
    const target = builder();
    const edge = HALF - BRICK.inset;
    const c = BRICK.chamfer;
    if (variant === "intact") {
      plinth(target, INTACT_BRICK);
      block(target, { x0: -edge, x1: edge, y0: BRICK.plinth, y1: HEIGHT, z0: -edge, z1: edge }, c, INTACT_BRICK);
      return target.build();
    }
    plinth(target, DAMAGED_BRICK);
    if (variant === "bite") {
      const cut = edge - BRICK.bite;
      block(target, { x0: -edge, x1: edge, y0: BRICK.plinth, y1: BRICK.biteFloor, z0: -edge, z1: edge }, 0, DAMAGED_BRICK);
      block(target, { x0: -edge, x1: cut, y0: BRICK.biteFloor, y1: HEIGHT, z0: -edge, z1: edge }, c, DAMAGED_BRICK);
      block(target, { x0: cut, x1: edge, y0: BRICK.biteFloor, y1: HEIGHT, z0: -edge, z1: cut }, c, DAMAGED_BRICK);
      return target.build();
    }
    block(target, { x0: -edge, x1: edge, y0: BRICK.plinth, y1: BRICK.notchFloor, z0: -edge, z1: edge }, 0, DAMAGED_BRICK);
    block(target, { x0: -edge, x1: BRICK.notchFrom, y0: BRICK.notchFloor, y1: HEIGHT, z0: -edge, z1: edge }, c, DAMAGED_BRICK);
    block(target, { x0: BRICK.notchTo, x1: edge, y0: BRICK.notchFloor, y1: HEIGHT, z0: -edge, z1: edge }, c, DAMAGED_BRICK);
    return target.build();
  });
}

function steelGeometry() {
  return cached(geometries, "steel", () => {
    const target = builder();
    const side = mapping("side", STEEL_REGIONS);
    const top = mapping("top", STEEL_REGIONS);
    const bevel = mapping("bevel", STEEL_REGIONS);
    const inner = mapping("inner", STEEL_REGIONS);
    const e = HALF;
    const c = STEEL.chamfer;
    const yEdge = HEIGHT - c;
    const r = e - c;
    const i = r - STEEL.rim;
    const floor = HEIGHT - STEEL.recess;
    const sides = [
      [[1, 0, 0], (a, h) => [e, h, a], (a, h) => [r, h, a]],
      [[-1, 0, 0], (a, h) => [-e, h, a], (a, h) => [-r, h, a]],
      [[0, 0, 1], (a, h) => [a, h, e], (a, h) => [a, h, r]],
      [[0, 0, -1], (a, h) => [a, h, -e], (a, h) => [a, h, -r]],
    ];
    for (const [axis] of sides) {
      const at = (offset, along, h) => (axis[0] !== 0 ? [axis[0] * offset, h, along] : [along, h, axis[2] * offset]);
      target.face([at(e, -e, 0), at(e, e, 0), at(e, e, yEdge), at(e, -e, yEdge)], axis, side);
      target.face([at(e, -e, yEdge), at(e, e, yEdge), at(r, r, HEIGHT), at(r, -r, HEIGHT)], [axis[0], 1, axis[2]], bevel);
      target.face([at(r, -r, HEIGHT), at(r, r, HEIGHT), at(i, i, HEIGHT), at(i, -i, HEIGHT)], [0, 1, 0], bevel);
      target.face([at(i, -i, HEIGHT), at(i, i, HEIGHT), at(i, i, floor), at(i, -i, floor)], [-axis[0], 0, -axis[2]], inner);
    }
    target.face([[-i, floor, -i], [i, floor, -i], [i, floor, i], [-i, floor, i]], [0, 1, 0], top);
    return target.build();
  });
}

export function triangleCount(geometry) {
  return geometry.getIndex().count / 3;
}

function brickVariant(column, row) {
  return cellHash(column, row) % 2 === 0 ? "bite" : "notch";
}

function variantRotation(column, row) {
  return ((cellHash(column, row) >>> 3) % 4) * (Math.PI / 2);
}

export function wallView(wall, column, row) {
  const kind = wall.kind;
  if (!WALL_KINDS.includes(kind) || !wall.alive) {
    return { kind, visible: false, variant: null, damaged: false };
  }
  if (kind === "brick") {
    const damaged = wall.health < BRICK_FULL_HEALTH;
    return { kind, visible: true, variant: damaged ? brickVariant(column, row) : "intact", damaged };
  }
  const damaged = (wall.missileHits ?? 0) >= 1;
  return { kind, visible: true, variant: damaged ? "dented" : "whole", damaged };
}

export function createTileWalls({ biome, palette, add, swap }) {
  const cells = new Map();

  const look = (view) => {
    if (view.kind === "steel") {
      return { geometry: steelGeometry(), material: steelMaterial(palette.steel, view.variant === "dented") };
    }
    return { geometry: brickGeometry(view.variant), material: brickMaterial(biome, palette) };
  };

  const makeMesh = (cell, geometry, material, rotation) => {
    const mesh = new Mesh(geometry, material);
    mesh.name = `${cell.kind}:${cell.tile.column}:${cell.tile.row}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(cell.tile.x, 0, cell.tile.z);
    if (rotation) mesh.rotation.y = rotation;
    return mesh;
  };

  const apply = (cell, wall) => {
    const view = wallView(wall, cell.tile.column, cell.tile.row);
    const mesh = cell.entry.mesh;
    if (!view.visible) {
      if (!mesh.visible) return false;
      mesh.visible = false;
      return true;
    }
    let changed = false;
    if (view.kind !== cell.view.kind || view.variant !== cell.view.variant) {
      const next = look(view);
      const rotation = view.damaged && view.kind === "brick" ? variantRotation(cell.tile.column, cell.tile.row) : 0;
      cell.kind = view.kind;
      if (next.geometry === mesh.geometry && mesh.rotation.y === rotation) {
        mesh.material = next.material;
        mesh.name = `${cell.kind}:${cell.tile.column}:${cell.tile.row}`;
      } else {
        const replacement = makeMesh(cell, next.geometry, next.material, rotation);
        replacement.visible = true;
        swap(mesh, replacement);
        cell.entry.mesh = replacement;
      }
      changed = true;
    }
    if (!cell.entry.mesh.visible) {
      cell.entry.mesh.visible = true;
      changed = true;
    }
    cell.view = view;
    return changed;
  };

  const planWall = (cell) => ({
    kind: cell.tile.kind,
    alive: true,
    health: cell.tile.kind === "brick" ? BRICK_FULL_HEALTH : SCENERY.rules.steel.health,
    missileHits: 0,
  });

  return {
    cells,
    place(tile) {
      const cell = { tile, kind: tile.kind, entry: { tile, mesh: null }, view: null };
      cell.view = wallView(planWall(cell), tile.column, tile.row);
      const { geometry, material } = look(cell.view);
      cell.entry.mesh = add(makeMesh(cell, geometry, material, 0));
      cells.set(`${tile.column},${tile.row}`, cell);
      return cell.entry;
    },
    view(key) {
      const cell = cells.get(key);
      if (!cell) return null;
      const mesh = cell.entry.mesh;
      return {
        kind: cell.view.kind,
        variant: cell.view.variant,
        damaged: cell.view.damaged,
        visible: mesh.visible,
        mesh,
        triangles: triangleCount(mesh.geometry),
      };
    },
    update(walls) {
      let changed = false;
      for (const [key, cell] of cells) {
        const wall = walls.get(key);
        if (!wall) continue;
        if (apply(cell, { kind: wall.element, alive: wall.alive, health: wall.health, missileHits: wall.missileHits })) changed = true;
      }
      return changed;
    },
    reset() {
      let changed = false;
      for (const cell of cells.values()) {
        if (apply(cell, planWall(cell))) changed = true;
      }
      return changed;
    },
  };
}
