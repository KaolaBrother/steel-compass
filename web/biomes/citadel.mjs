import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
} from "@vrpai/sdk";
import { uv2PlaneGeometry } from "../fx-cards.mjs";
import { SCENERY, colorHex, colorValue } from "../stage-plan.mjs";

const TEXTURE_SIZE = 512;
const BOARD_WIDTH = SCENERY.ground.width;
const WALL_HEIGHT = SCENERY.boundary.height;
const GROUND_TOP = SCENERY.ground.y + SCENERY.ground.thickness / 2;
const SKIRT = Object.freeze({ size: 240, thickness: 0.1, drop: 0.02 });
const SURROUND_LIMIT = 3;
const STEAM_LIMIT = 4;
const SEARCHLIGHT_LAMP = 3;
const MAST = Object.freeze({ x: 0, z: -16.5 });

const rgb = (r, g, b) => Object.freeze({ r, g, b });
const WHITE = rgb(1, 1, 1);
const BLACK = rgb(0, 0, 0);
const SODIUM = Object.freeze([1, 0.56, 0.22]);
const SEARCHLIGHT_HEIGHT = 6.2;
const SEARCHLIGHT_COLOR = Object.freeze([1, 0.9, 0.72]);

const REGIONS = Object.freeze({
  side: Object.freeze([0, 0, 0.72, 1]),
  top: Object.freeze([0.74, 0, 1, 0.48]),
  end: Object.freeze([0.74, 0.52, 1, 1]),
  full: Object.freeze([0, 0, 1, 1]),
});

const FACE_SIDE = 0;
const FACE_END = 1;
const FACE_CAP = 2;
const FACE_FULL = 3;
const REGION_LIST = Object.freeze([REGIONS.side, REGIONS.top, REGIONS.end, REGIONS.full]);

const lamp = (x, y, z, color, intensity, range) => ({ x, y, z, color, intensity, range });

export const CITADEL = Object.freeze({
  biome: "citadel",
  levels: Object.freeze([7, 8]),
  lamps: 4,
  surroundMeshes: SURROUND_LIMIT,
  steamVents: STEAM_LIMIT,
  searchlightLamp: SEARCHLIGHT_LAMP,
});

export const CITADEL_PALETTE = Object.freeze({
  ground: rgb(0.46, 0.46, 0.49),
  groundAccent: rgb(0.36, 0.36, 0.39),
  brick: rgb(0.58, 0.53, 0.47),
  mortar: rgb(0.24, 0.24, 0.25),
  steel: rgb(0.58, 0.62, 0.72),
  water: rgb(0.09, 0.15, 0.24),
  canopy: rgb(0.2, 0.3, 0.2),
  perimeter: rgb(0.36, 0.38, 0.42),
});

export const CITADEL_STAGE_THEMES = Object.freeze({
  7: Object.freeze({
    hour: "overcast evening",
    sun: Object.freeze({ azimuthDeg: 248, elevationDeg: 34, intensity: 0.85, color: Object.freeze([0.88, 0.88, 0.92]) }),
    ambient: Object.freeze([0.56, 0.57, 0.61]),
    hemisphere: Object.freeze({ sky: Object.freeze([0.64, 0.67, 0.73]), ground: Object.freeze([0.25, 0.25, 0.26]), intensity: 1.25 }),
    clear: Object.freeze([0.18, 0.19, 0.22]),
    fog: Object.freeze({ density: 0.006, color: Object.freeze([0.18, 0.19, 0.22]) }),
    bloom: Object.freeze({ intensity: 0.4, threshold: 1, radius: 0.5 }),
    grade: Object.freeze({ contrast: 1.06, saturation: 0.8, temperature: -0.01, exposure: 1.2 }),
    vignette: Object.freeze({ strength: 0.32, radius: 0.76 }),
    lamps: Object.freeze([
      lamp(-9.5, 3, 9.5, SODIUM, 34, 11),
      lamp(9.5, 3, 9.5, SODIUM, 34, 11),
      lamp(-9.5, 3, -9.5, SODIUM, 34, 11),
      lamp(9.5, 3, -9.5, SODIUM, 34, 11),
    ]),
  }),
  8: Object.freeze({
    hour: "night",
    sun: Object.freeze({ azimuthDeg: 286, elevationDeg: 40, intensity: 0.65, color: Object.freeze([0.55, 0.66, 1]) }),
    ambient: Object.freeze([0.3, 0.32, 0.38]),
    hemisphere: Object.freeze({ sky: Object.freeze([0.3, 0.34, 0.46]), ground: Object.freeze([0.13, 0.11, 0.1]), intensity: 1.1 }),
    clear: Object.freeze([0.035, 0.04, 0.055]),
    fog: Object.freeze({ density: 0.0025, color: Object.freeze([0.06, 0.065, 0.08]) }),
    bloom: Object.freeze({ intensity: 0.6, threshold: 0.92, radius: 0.65 }),
    grade: Object.freeze({ exposure: 1.4, contrast: 1.08, saturation: 0.8, temperature: 0.02 }),
    vignette: Object.freeze({ strength: 0.42, radius: 0.7 }),
    lamps: Object.freeze([
      lamp(-9, 3, 7, SODIUM, 42, 12),
      lamp(9, 3, 7, SODIUM, 42, 12),
      lamp(0, 3, -9, SODIUM, 38, 12),
      lamp(MAST.x, SEARCHLIGHT_HEIGHT, MAST.z, SEARCHLIGHT_COLOR, 22, 10),
    ]),
  }),
});

export const SEARCHLIGHT = Object.freeze({
  periodSeconds: 17,
  height: SEARCHLIGHT_HEIGHT,
  intensity: 38,
  range: 12,
  centerZ: 0.5,
  radiusX: 8.2,
  radiusZ: 5.8,
});

export function searchlightAt(seconds) {
  const safe = Number.isFinite(seconds) ? seconds : 0;
  const phase = (safe / SEARCHLIGHT.periodSeconds) * Math.PI * 2;
  return {
    x: Math.sin(phase) * SEARCHLIGHT.radiusX,
    z: SEARCHLIGHT.centerZ + Math.cos(phase * 2) * SEARCHLIGHT.radiusZ,
  };
}

export const STEAM_VENTS = Object.freeze([
  Object.freeze({ x: -17.5, z: -8.5 }),
  Object.freeze({ x: 16.5, z: -3.5 }),
  Object.freeze({ x: -15.5, z: 8.5 }),
  Object.freeze({ x: 18.5, z: 10.5 }),
]);

const STEAM = Object.freeze({ periodSeconds: 5.6, rise: 2.6, scaleMin: 0.7, scaleMax: 1.7, opacity: 0.62 });

function mix(color, target, amount) {
  return {
    r: color.r + (target.r - color.r) * amount,
    g: color.g + (target.g - color.g) * amount,
    b: color.b + (target.b - color.b) * amount,
  };
}

function shade(color, factor) {
  return {
    r: Math.max(0, Math.min(1, color.r * factor)),
    g: Math.max(0, Math.min(1, color.g * factor)),
    b: Math.max(0, Math.min(1, color.b * factor)),
  };
}

function rgba(color, alpha) {
  return `rgba(${Math.round(color.r * 255)},${Math.round(color.g * 255)},${Math.round(color.b * 255)},${alpha})`;
}

function hash2(column, row) {
  let value = Math.imul(column + 17, 0x9e3779b1) ^ Math.imul(row + 31, 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 15), 0x2c1b3c6d);
  value ^= value >>> 12;
  return (value >>> 0) / 4294967296;
}

const textures = new Map();
const materials = new Map();
const geometries = new Map();
const surroundCache = new Map();

function texture(name, draw) {
  if (textures.has(name)) return textures.get(name);
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  draw(canvas.getContext("2d"));
  const created = new CanvasTexture(canvas);
  textures.set(name, created);
  return created;
}

function material(name, create) {
  if (materials.has(name)) return materials.get(name);
  const created = create();
  materials.set(name, created);
  return created;
}

function surfaceKinds(plan) {
  const kinds = new Map();
  for (const tile of plan.tiles) kinds.set(`${tile.column},${tile.row}`, tile.kind);
  return kinds;
}

function passable(kind) {
  return kind === "empty" || kind === "player_spawn" || kind === "enemy_spawn";
}

function toTexture(value) {
  return ((value + BOARD_WIDTH / 2) / BOARD_WIDTH) * TEXTURE_SIZE;
}

function toTextureZ(value) {
  return TEXTURE_SIZE - toTexture(value);
}

function drawNoise(context, palette, count) {
  for (let index = 0; index < count; index += 1) {
    const x = (hash2(index, 3) * TEXTURE_SIZE) | 0;
    const y = (hash2(index, 9) * TEXTURE_SIZE) | 0;
    const dark = hash2(index, 21) < 0.55;
    context.fillStyle = dark ? rgba(BLACK, 0.08) : rgba(WHITE, 0.05);
    context.fillRect(x, y, 2, 2);
  }
  for (let index = 0; index < 14; index += 1) {
    context.fillStyle = rgba(mix(palette.ground, BLACK, 0.16), 0.18);
    context.beginPath();
    context.ellipse(
      hash2(index, 41) * TEXTURE_SIZE,
      hash2(index, 43) * TEXTURE_SIZE,
      12 + hash2(index, 47) * 34,
      5 + hash2(index, 53) * 12,
      hash2(index, 59) * Math.PI,
      0,
      Math.PI * 2,
    );
    context.fill();
  }
}

function drawLaneRuns(context, plan) {
  const kinds = surfaceKinds(plan);
  const columns = 13;
  const rows = 13;
  const cell = TEXTURE_SIZE / columns;
  const center = (index) => index * cell + cell / 2;
  context.strokeStyle = "rgba(226, 196, 112, 0.62)";
  context.lineWidth = 3.6;
  context.setLineDash([cell * 0.42, cell * 0.36]);
  for (let row = 0; row < rows; row += 1) {
    let run = 0;
    let start = 0;
    for (let column = 0; column <= columns; column += 1) {
      const open = column < columns && passable(kinds.get(`${column},${row}`));
      if (open) {
        if (run === 0) start = column;
        run += 1;
      } else {
        if (run >= 9) {
          context.beginPath();
          context.moveTo(start * cell + 2, center(row));
          context.lineTo((start + run) * cell - 2, center(row));
          context.stroke();
        }
        run = 0;
      }
    }
  }
  for (let column = 0; column < columns; column += 1) {
    let run = 0;
    let start = 0;
    for (let row = 0; row <= rows; row += 1) {
      const open = row < rows && passable(kinds.get(`${column},${row}`));
      if (open) {
        if (run === 0) start = row;
        run += 1;
      } else {
        if (run >= 9) {
          context.beginPath();
          context.moveTo(center(column), start * cell + 2);
          context.lineTo(center(column), (start + run) * cell - 2);
          context.stroke();
        }
        run = 0;
      }
    }
  }
  context.setLineDash([]);
}

function drawDeckPlates(context, plan, palette) {
  const plates = [
    { x: -5.5, z: -5.5, width: 11, depth: 7 },
    { x: -6, z: 3.5, width: 12, depth: 5.5 },
    { x: 4, z: -1, width: 7, depth: 12 },
  ];
  for (const plate of plates) {
    const left = toTexture(plate.x - plate.width / 2);
    const right = toTexture(plate.x + plate.width / 2);
    const top = toTextureZ(plate.z + plate.depth / 2);
    const bottom = toTextureZ(plate.z - plate.depth / 2);
    context.fillStyle = rgba(mix(palette.ground, WHITE, 0.14), 0.5);
    context.fillRect(left, top, right - left, bottom - top);
    context.strokeStyle = rgba(BLACK, 0.45);
    context.lineWidth = 3;
    context.strokeRect(left, top, right - left, bottom - top);
    context.strokeStyle = rgba(WHITE, 0.12);
    context.lineWidth = 1.6;
    context.strokeRect(left + 4, top + 4, right - left - 8, bottom - top - 8);
    const rivetStep = 22;
    context.fillStyle = rgba(BLACK, 0.3);
    for (let x = left + 10; x < right - 4; x += rivetStep) {
      context.fillRect(x, top + 6, 2.5, 2.5);
      context.fillRect(x, bottom - 9, 2.5, 2.5);
    }
    for (let z = top + 10; z < bottom - 4; z += rivetStep) {
      context.fillRect(left + 6, z, 2.5, 2.5);
      context.fillRect(right - 9, z, 2.5, 2.5);
    }
    for (let seam = left + 60; seam < right - 12; seam += 90) {
      context.strokeStyle = rgba(BLACK, 0.18);
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(seam, top + 3);
      context.lineTo(seam, bottom - 3);
      context.stroke();
    }
  }
}

function drawDrains(context, plan) {
  const kinds = surfaceKinds(plan);
  for (const tile of plan.tiles) {
    if (!passable(tile.kind)) continue;
    if (tile.row < 2 || tile.row > 10) continue;
    if ((tile.column * 5 + tile.row * 7) % 23 !== 0) continue;
    if (kinds.get(`${tile.column},${tile.row}`) === "enemy_spawn") continue;
    const x = toTexture(tile.x);
    const z = toTextureZ(tile.z);
    const width = 22;
    const height = 13;
    context.fillStyle = "rgba(12, 13, 15, 0.82)";
    context.fillRect(x - width / 2, z - height / 2, width, height);
    context.strokeStyle = "rgba(90, 96, 104, 0.9)";
    context.lineWidth = 1.6;
    context.strokeRect(x - width / 2, z - height / 2, width, height);
    context.fillStyle = "rgba(120, 126, 134, 0.55)";
    for (let slot = 1; slot < 5; slot += 1) {
      context.fillRect(x - width / 2 + 3, z - height / 2 + slot * 2.6, width - 6, 1);
    }
  }
}

function drawGateChevrons(context, plan) {
  for (const spawn of plan.spawns) {
    if (spawn.kind !== "enemy_spawn") continue;
    const x = toTexture(spawn.x);
    const z = toTextureZ(spawn.z + 1.6);
    const width = 34;
    const height = 19;
    context.save();
    context.beginPath();
    context.rect(x - width / 2, z - height / 2, width, height);
    context.clip();
    context.fillStyle = "rgba(24, 22, 16, 0.9)";
    context.fillRect(x - width / 2, z - height / 2, width, height);
    context.fillStyle = "rgba(222, 176, 38, 0.9)";
    for (let stripe = -height; stripe < width + height; stripe += 12) {
      context.save();
      context.translate(x - width / 2 + stripe, z - height / 2);
      context.rotate(Math.PI / 4);
      context.fillRect(0, -6, 6, height * 2 + 12);
      context.restore();
    }
    context.restore();
    context.strokeStyle = "rgba(238, 198, 62, 0.85)";
    context.lineWidth = 2;
    context.strokeRect(x - width / 2, z - height / 2, width, height);
  }
}

function groundTexture(level, palette, plan) {
  return texture(`citadel-ground:${level}:${colorHex(palette.ground)}`, (context) => {
    context.fillStyle = colorHex(palette.ground);
    context.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    const plates = 8;
    const step = TEXTURE_SIZE / plates;
    for (let row = 0; row < plates; row += 1) {
      for (let column = 0; column < plates; column += 1) {
        const value = hash2(column + 4, row + 10);
        context.fillStyle = rgba(value < 0.5 ? BLACK : WHITE, 0.03);
        context.fillRect(column * step, row * step, step, step);
      }
    }
    drawNoise(context, palette, 3200);
    drawDeckPlates(context, plan, palette);
    drawLaneRuns(context, plan);
    drawDrains(context, plan);
    drawGateChevrons(context, plan);
    context.strokeStyle = "rgba(0,0,0,0.28)";
    context.lineWidth = 6;
    context.strokeRect(3, 3, TEXTURE_SIZE - 6, TEXTURE_SIZE - 6);
    context.strokeStyle = "rgba(214, 184, 96, 0.38)";
    context.lineWidth = 4;
    context.strokeRect(14, 14, TEXTURE_SIZE - 28, TEXTURE_SIZE - 28);
  });
}

function asphaltTexture(palette) {
  return texture(`citadel-asphalt:${colorHex(palette.ground)}`, (context) => {
    context.fillStyle = colorHex(palette.groundAccent);
    context.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    for (let index = 0; index < 90; index += 1) {
      context.fillStyle = rgba(hash2(index, 211) < 0.5 ? BLACK : WHITE, 0.03);
      context.fillRect(hash2(index, 213) * TEXTURE_SIZE, hash2(index, 217) * TEXTURE_SIZE, 40 + hash2(index, 219) * 120, 22 + hash2(index, 223) * 80);
    }
    for (let index = 0; index < 3200; index += 1) {
      const x = hash2(index, 227) * TEXTURE_SIZE;
      const y = hash2(index, 229) * TEXTURE_SIZE;
      context.fillStyle = hash2(index, 233) < 0.55 ? rgba(BLACK, 0.07) : rgba(WHITE, 0.05);
      context.fillRect(x, y, 2, 2);
    }
    for (let crack = 0; crack < 10; crack += 1) {
      context.strokeStyle = rgba(BLACK, 0.16);
      context.lineWidth = 1.2;
      context.beginPath();
      let x = hash2(crack, 239) * TEXTURE_SIZE;
      let y = hash2(crack, 241) * TEXTURE_SIZE;
      context.moveTo(x, y);
      for (let step = 0; step < 5; step += 1) {
        x += (hash2(crack, step + 243) - 0.5) * 46;
        y += (hash2(crack, step + 247) - 0.5) * 46;
        context.lineTo(x, y);
      }
      context.stroke();
    }
  });
}

function drawPanel(context, x, y, width, height, base) {
  context.fillStyle = colorHex(shade(base, 0.9 + hash2(x, y) * 0.16));
  context.fillRect(x, y, width, height);
  context.strokeStyle = "rgba(8, 10, 12, 0.55)";
  context.lineWidth = 2;
  context.strokeRect(x + 1, y + 1, width - 2, height - 2);
  context.strokeStyle = "rgba(255, 255, 255, 0.1)";
  context.lineWidth = 1;
  context.strokeRect(x + 4, y + 4, width - 8, height - 8);
  context.fillStyle = "rgba(12, 14, 16, 0.5)";
  const rivets = [[x + 8, y + 8], [x + width - 10, y + 8], [x + 8, y + height - 10], [x + width - 10, y + height - 10]];
  for (const [rx, ry] of rivets) {
    context.beginPath();
    context.arc(rx, ry, 2.4, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "rgba(255, 255, 255, 0.18)";
    context.beginPath();
    context.arc(rx - 0.8, ry - 0.8, 1.1, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "rgba(12, 14, 16, 0.5)";
  }
}

function perimeterTexture(palette) {
  return texture(`citadel-wall:${colorHex(palette.perimeter)}`, (context) => {
    const base = palette.perimeter;
    context.fillStyle = colorHex(base);
    context.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    const sideWidth = Math.round(TEXTURE_SIZE * REGIONS.side[2]);
    const hazardHeight = 96;
    const panelWidth = sideWidth / 4;
    for (let panel = 0; panel < 4; panel += 1) {
      drawPanel(context, panel * panelWidth, 0, panelWidth, TEXTURE_SIZE, base);
    }
    const stripTop = TEXTURE_SIZE - hazardHeight;
    context.save();
    context.beginPath();
    context.rect(0, stripTop, sideWidth, hazardHeight);
    context.clip();
    context.fillStyle = "rgba(22, 20, 16, 0.92)";
    context.fillRect(0, stripTop, sideWidth, hazardHeight);
    context.fillStyle = "rgba(224, 178, 40, 0.92)";
    for (let stripe = -hazardHeight; stripe < sideWidth + hazardHeight; stripe += 34) {
      context.save();
      context.translate(stripe, stripTop);
      context.rotate(Math.PI / 4);
      context.fillRect(0, -10, 17, hazardHeight * 2);
      context.restore();
    }
    context.restore();
    context.strokeStyle = "rgba(10, 12, 14, 0.7)";
    context.lineWidth = 3;
    context.strokeRect(0, stripTop, sideWidth, hazardHeight);
    for (let streak = 0; streak < 18; streak += 1) {
      const x = hash2(streak, 61) * sideWidth;
      const top = hash2(streak, 67) * stripTop * 0.7;
      context.fillStyle = rgba(mix(base, rgb(0.32, 0.22, 0.14), 0.7), 0.2);
      context.fillRect(x, top, 2 + hash2(streak, 71) * 3, 20 + hash2(streak, 73) * 60);
    }
    const capX = Math.round(TEXTURE_SIZE * REGIONS.top[0]) + 4;
    const capWidth = TEXTURE_SIZE - capX - 4;
    context.fillStyle = colorHex(shade(base, 0.78));
    context.fillRect(capX, 4, capWidth, TEXTURE_SIZE - 8);
    context.strokeStyle = "rgba(255,255,255,0.08)";
    context.lineWidth = 2;
    for (let line = 0; line < 5; line += 1) {
      const x = capX + 8 + (line * (capWidth - 16)) / 4;
      context.beginPath();
      context.moveTo(x, 8);
      context.lineTo(x, TEXTURE_SIZE - 8);
      context.stroke();
    }
    context.fillStyle = "rgba(10, 12, 14, 0.5)";
    for (let y = 16; y < TEXTURE_SIZE - 8; y += 26) {
      context.beginPath();
      context.arc(capX + 10, y, 2.2, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(TEXTURE_SIZE - 12, y, 2.2, 0, Math.PI * 2);
      context.fill();
    }
  });
}

function metalTexture(palette) {
  return texture(`citadel-metal:${colorHex(palette.steel)}`, (context) => {
    const base = shade(palette.steel, 0.95);
    context.fillStyle = colorHex(base);
    context.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    for (let row = 0; row < 8; row += 1) {
      for (let column = 0; column < 4; column += 1) {
        drawPanel(context, column * 128, row * 64, 128, 64, base);
      }
    }
    for (let streak = 0; streak < 26; streak += 1) {
      const x = hash2(streak, 83) * TEXTURE_SIZE;
      const top = hash2(streak, 89) * TEXTURE_SIZE * 0.8;
      context.fillStyle = rgba(mix(base, rgb(0.34, 0.2, 0.12), 0.72), 0.22);
      context.fillRect(x, top, 2 + hash2(streak, 97) * 4, 16 + hash2(streak, 101) * 50);
    }
    context.fillStyle = "rgba(8, 9, 11, 0.5)";
    for (let y = 0; y < TEXTURE_SIZE; y += 64) {
      context.fillRect(0, y, TEXTURE_SIZE, 2);
    }
  });
}

function concreteTexture(palette) {
  return texture(`citadel-concrete:${colorHex(palette.brick)}`, (context) => {
    const base = mix(palette.brick, rgb(0.52, 0.52, 0.52), 0.62);
    context.fillStyle = colorHex(base);
    context.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    for (let index = 0; index < 2200; index += 1) {
      const x = hash2(index, 107) * TEXTURE_SIZE;
      const y = hash2(index, 109) * TEXTURE_SIZE;
      context.fillStyle = hash2(index, 113) < 0.5 ? rgba(BLACK, 0.07) : rgba(WHITE, 0.05);
      context.fillRect(x, y, 2, 2);
    }
    for (let crack = 0; crack < 12; crack += 1) {
      context.strokeStyle = rgba(BLACK, 0.18);
      context.lineWidth = 1.4;
      context.beginPath();
      let x = hash2(crack, 127) * TEXTURE_SIZE;
      let y = hash2(crack, 131) * TEXTURE_SIZE;
      context.moveTo(x, y);
      for (let step = 0; step < 4; step += 1) {
        x += (hash2(crack, step + 137) - 0.5) * 40;
        y += (hash2(crack, step + 139) - 0.5) * 40;
        context.lineTo(x, y);
      }
      context.stroke();
    }
  });
}

function steamTexture() {
  return texture("citadel-steam", (context) => {
    context.clearRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    const gradient = context.createRadialGradient(256, 280, 10, 256, 280, 220);
    gradient.addColorStop(0, "rgba(226, 232, 236, 0.55)");
    gradient.addColorStop(0.45, "rgba(206, 214, 220, 0.3)");
    gradient.addColorStop(1, "rgba(198, 206, 214, 0)");
    context.fillStyle = gradient;
    context.beginPath();
    context.ellipse(256, 280, 180, 220, 0, 0, Math.PI * 2);
    context.fill();
    for (let puff = 0; puff < 9; puff += 1) {
      const x = 150 + hash2(puff, 149) * 210;
      const y = 140 + hash2(puff, 151) * 230;
      const radius = 26 + hash2(puff, 157) * 52;
      const soft = context.createRadialGradient(x, y, 0, x, y, radius);
      soft.addColorStop(0, "rgba(236, 240, 244, 0.18)");
      soft.addColorStop(1, "rgba(236, 240, 244, 0)");
      context.fillStyle = soft;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }
  });
}

function coneTexture() {
  return texture("citadel-searchlight", (context) => {
    context.clearRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    const pool = context.createRadialGradient(256, 300, 8, 256, 300, 190);
    pool.addColorStop(0, "rgba(255, 244, 214, 0.5)");
    pool.addColorStop(0.55, "rgba(255, 236, 190, 0.24)");
    pool.addColorStop(1, "rgba(255, 232, 184, 0)");
    context.fillStyle = pool;
    context.beginPath();
    context.ellipse(256, 300, 178, 176, 0, 0, Math.PI * 2);
    context.fill();
    const wedge = context.createLinearGradient(0, 512, 0, 120);
    wedge.addColorStop(0, "rgba(255, 240, 200, 0.34)");
    wedge.addColorStop(1, "rgba(255, 240, 200, 0)");
    context.fillStyle = wedge;
    context.beginPath();
    context.moveTo(256, 512);
    context.lineTo(150, 150);
    context.lineTo(362, 150);
    context.closePath();
    context.fill();
  });
}

function boxGeometry(width, height, depth, faceRegions) {
  const key = `citadel-box:${width}:${height}:${depth}:${faceRegions.join("|")}`;
  if (geometries.has(key)) return geometries.get(key);
  const hx = width / 2;
  const hy = height / 2;
  const hz = depth / 2;
  const positions = new Float32Array([
    hx, hy, hz, hx, -hy, hz, hx, -hy, -hz, hx, hy, -hz,
    -hx, hy, -hz, -hx, -hy, -hz, -hx, -hy, hz, -hx, hy, hz,
    -hx, hy, -hz, -hx, hy, hz, hx, hy, hz, hx, hy, -hz,
    -hx, -hy, hz, -hx, -hy, -hz, hx, -hy, -hz, hx, -hy, hz,
    -hx, hy, hz, -hx, -hy, hz, hx, -hy, hz, hx, hy, hz,
    hx, hy, -hz, hx, -hy, -hz, -hx, -hy, -hz, -hx, hy, -hz,
  ]);
  const normals = new Float32Array([
    1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0,
    -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
    0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
    0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0,
    0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
    0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1,
  ]);
  const uvs = new Float32Array(48);
  const uv2s = new Float32Array(48);
  const indices = new Uint16Array(36);
  for (let face = 0; face < 6; face += 1) {
    const region = REGION_LIST[faceRegions[face]];
    const base = face * 4;
    const offset = face * 6;
    indices[offset] = base;
    indices[offset + 1] = base + 1;
    indices[offset + 2] = base + 2;
    indices[offset + 3] = base;
    indices[offset + 4] = base + 2;
    indices[offset + 5] = base + 3;
    uvs.set([region[0], region[3], region[0], region[1], region[2], region[1], region[2], region[3]], face * 8);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setAttribute("uv2", new BufferAttribute(uv2s, 2));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometries.set(key, geometry);
  return geometry;
}

function tiledBoxGeometry(width, thickness, depth, repeats) {
  const key = `citadel-tiled:${width}:${thickness}:${depth}:${repeats}`;
  if (geometries.has(key)) return geometries.get(key);
  const geometry = boxGeometry(width, thickness, depth, [FACE_FULL, FACE_FULL, FACE_FULL, FACE_FULL, FACE_FULL, FACE_FULL]);
  const original = geometry.getAttribute("uv");
  const uvs = new Float32Array(48);
  for (let index = 0; index < 48; index += 1) uvs[index] = original.array[index];
  for (let index = 16; index < 24; index += 2) {
    uvs[index] *= repeats;
    uvs[index + 1] *= repeats;
  }
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometries.set(key, geometry);
  return geometry;
}

function wallGeometry(width, depth, horizontal) {
  const regions = horizontal
    ? [FACE_END, FACE_END, FACE_CAP, FACE_CAP, FACE_SIDE, FACE_SIDE]
    : [FACE_SIDE, FACE_SIDE, FACE_CAP, FACE_CAP, FACE_END, FACE_END];
  return boxGeometry(width, WALL_HEIGHT, depth, regions);
}

function createBuilder() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const uv2s = [];
  const indices = [];

  function vertex(px, py, pz, nx, ny, nz, u, v) {
    positions.push(px, py, pz);
    normals.push(nx, ny, nz);
    uvs.push(u, v);
    uv2s.push(0, 0);
  }

  function face(points, normal, coords, flip = false) {
    const base = positions.length / 3;
    for (let index = 0; index < points.length; index += 1) {
      const point = points[index];
      vertex(point[0], point[1], point[2], normal[0], normal[1], normal[2], coords[index][0], coords[index][1]);
    }
    if (flip) indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    else indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  function boxPart({ x, y, z, width, height, depth, rotY = 0 }) {
    const hx = width / 2;
    const hy = height / 2;
    const hz = depth / 2;
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const place = (px, py, pz) => [x + px * cos + pz * sin, y + py, z - px * sin + pz * cos];
    const rotateNormal = (nx, nz) => [nx * cos + nz * sin, 0, -nx * sin + nz * cos];
    const coords = [[0, 1], [0, 0], [1, 0], [1, 1]];
    const faces = [
      { points: [[hx, hy, hz], [hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz]], normal: [1, 0, 0] },
      { points: [[-hx, hy, -hz], [-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz]], normal: [-1, 0, 0] },
      { points: [[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]], normal: [0, 1, 0] },
      { points: [[-hx, -hy, hz], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]], normal: [0, -1, 0] },
      { points: [[-hx, hy, hz], [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz]], normal: [0, 0, 1] },
      { points: [[hx, hy, -hz], [hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz]], normal: [0, 0, -1] },
    ];
    for (const entry of faces) {
      const rotated = entry.normal[1] !== 0 ? entry.normal : rotateNormal(entry.normal[0], entry.normal[2]);
      face(entry.points.map((point) => place(point[0], point[1], point[2])), rotated, coords);
    }
  }

  function cylinderPart({ x, y, z, radiusTop, radiusBottom, height, segments = 12, axis = "y", capTop = true, capBottom = false }) {
    const half = height / 2;
    const flip = axis !== "y";
    const map = (px, py, pz) => {
      if (axis === "x") return [x + py, y + px, z + pz];
      if (axis === "z") return [x + px, y + pz, z + py];
      return [x + px, y + py, z + pz];
    };
    const mapNormal = (nx, ny, nz) => {
      if (axis === "x") return [ny, nx, nz];
      if (axis === "z") return [nx, nz, ny];
      return [nx, ny, nz];
    };
    for (let segment = 0; segment < segments; segment += 1) {
      const a = (segment / segments) * Math.PI * 2;
      const b = ((segment + 1) / segments) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const cosB = Math.cos(b);
      const sinB = Math.sin(b);
      const points = [
        [cosA * radiusBottom, -half, sinA * radiusBottom],
        [cosB * radiusBottom, -half, sinB * radiusBottom],
        [cosB * radiusTop, half, sinB * radiusTop],
        [cosA * radiusTop, half, sinA * radiusTop],
      ];
      const normalA = mapNormal(cosA, 0, sinA);
      const normalB = mapNormal(cosB, 0, sinB);
      const normalQuad = [
        (normalA[0] + normalB[0]) / 2,
        (normalA[1] + normalB[1]) / 2,
        (normalA[2] + normalB[2]) / 2,
      ];
      const coords = [];
      for (let index = 0; index < 4; index += 1) {
        const point = points[index];
        coords.push([segment / segments + (index === 1 || index === 2 ? 1 / segments : 0), point[1] > 0 ? 1 : 0]);
      }
      const base = positions.length / 3;
      for (let index = 0; index < 4; index += 1) {
        const point = points[index];
        const mapped = map(point[0], point[1], point[2]);
        vertex(mapped[0], mapped[1], mapped[2], normalQuad[0], normalQuad[1], normalQuad[2], coords[index][0], coords[index][1]);
      }
      if (flip) indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
    if (capTop) {
      const normal = mapNormal(0, 1, 0);
      const center = map(0, half, 0);
      const base = positions.length / 3;
      vertex(center[0], center[1], center[2], normal[0], normal[1], normal[2], 0.5, 0.5);
      for (let segment = 0; segment <= segments; segment += 1) {
        const angle = (segment / segments) * Math.PI * 2;
        const point = map(Math.cos(angle) * radiusTop, half, Math.sin(angle) * radiusTop);
        vertex(point[0], point[1], point[2], normal[0], normal[1], normal[2], 0.5 + Math.cos(angle) * 0.5, 0.5 + Math.sin(angle) * 0.5);
      }
      for (let segment = 0; segment < segments; segment += 1) {
        if (flip) indices.push(base, base + 1 + segment, base + 2 + segment);
        else indices.push(base, base + 2 + segment, base + 1 + segment);
      }
    }
    if (capBottom) {
      const normal = mapNormal(0, -1, 0);
      const center = map(0, -half, 0);
      const base = positions.length / 3;
      vertex(center[0], center[1], center[2], normal[0], normal[1], normal[2], 0.5, 0.5);
      for (let segment = 0; segment <= segments; segment += 1) {
        const angle = (segment / segments) * Math.PI * 2;
        const point = map(Math.cos(angle) * radiusBottom, -half, Math.sin(angle) * radiusBottom);
        vertex(point[0], point[1], point[2], normal[0], normal[1], normal[2], 0.5 + Math.cos(angle) * 0.5, 0.5 + Math.sin(angle) * 0.5);
      }
      for (let segment = 0; segment < segments; segment += 1) {
        if (flip) indices.push(base, base + 2 + segment, base + 1 + segment);
        else indices.push(base, base + 1 + segment, base + 2 + segment);
      }
    }
  }

  function build() {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(uv2s), 2));
    const IndexArray = positions.length / 3 > 65535 ? Uint32Array : Uint16Array;
    geometry.setIndex(new BufferAttribute(new IndexArray(indices), 1));
    return geometry;
  }

  return { box: boxPart, cylinder: cylinderPart, build };
}

function surroundingParts() {
  const metal = createBuilder();
  const concrete = createBuilder();
  const emissive = createBuilder();

  const tank = (x, z, radius, height) => {
    concrete.box({ x, y: GROUND_TOP + 0.22, z, width: radius * 2.3, height: 0.44, depth: radius * 2.3 });
    metal.cylinder({ x, y: GROUND_TOP + 0.44 + height / 2, z, radiusTop: radius, radiusBottom: radius, height });
    metal.cylinder({ x, y: GROUND_TOP + 0.44 + height + 0.12, z, radiusTop: radius * 0.35, radiusBottom: radius * 0.75, height: 0.3, segments: 12 });
    metal.cylinder({ x, y: GROUND_TOP + height * 0.72, z, radiusTop: radius * 1.02, radiusBottom: radius * 1.02, height: 0.18, segments: 12 });
  };
  const silo = (x, z, radius, height) => {
    concrete.box({ x, y: GROUND_TOP + 0.16, z, width: radius * 2.4, height: 0.32, depth: radius * 2.4 });
    metal.cylinder({ x, y: GROUND_TOP + 0.32 + height / 2, z, radiusTop: radius, radiusBottom: radius, height });
    metal.cylinder({ x, y: GROUND_TOP + 0.32 + height + radius * 0.55, z, radiusTop: 0.16, radiusBottom: radius, height: radius * 1.1, segments: 12 });
  };
  const chimney = (x, z, radius, height) => {
    concrete.box({ x, y: GROUND_TOP + 0.35, z, width: radius * 2.8, height: 0.7, depth: radius * 2.8 });
    metal.cylinder({ x, y: GROUND_TOP + 0.7 + height / 2, z, radiusTop: radius * 0.78, radiusBottom: radius, height, segments: 14 });
    emissive.cylinder({ x, y: GROUND_TOP + 0.7 + height + 0.28, z, radiusTop: radius * 0.52, radiusBottom: radius * 0.56, height: 0.56, segments: 14 });
    concrete.cylinder({ x, y: GROUND_TOP + height * 0.62, z, radiusTop: radius * 0.9, radiusBottom: radius * 0.9, height: 0.3, segments: 14 });
  };
  const pipe = (x, y, z, radius, length, axis) => {
    metal.cylinder({ x, y, z, radiusTop: radius, radiusBottom: radius, height: length, axis, segments: 10, capTop: true });
  };

  tank(-20, -23, 3.4, 7);
  tank(-21.5, -14.5, 2.4, 5.4);
  tank(20.5, -26, 3, 6.5);
  tank(-20.5, 2.5, 2.6, 6);
  tank(20.5, -1.5, 2.8, 6.6);
  silo(15, -19, 2, 13);
  silo(18.5, -21.5, 1.6, 11);
  silo(19, 9.5, 1.7, 10);
  silo(18, -12, 1.5, 11);
  chimney(-22.5, -12, 2.0, 16);
  chimney(23, -13, 1.8, 14);
  chimney(-23, -20, 1.6, 11);
  chimney(24, -21, 1.8, 13);
  for (const ladder of [[-20, -23, 7], [-21.5, -14.5, 5.4], [20.5, -1.5, 6.6], [-20.5, 2.5, 6]]) {
    const [x, z, height] = ladder;
    metal.box({ x: x + 1.2, y: GROUND_TOP + 0.44 + height / 2, z: z - 1.4, width: 0.12, height, depth: 0.12 });
    for (let rung = 1; rung < height; rung += 0.8) {
      metal.box({ x: x + 1.2, y: GROUND_TOP + 0.44 + rung, z: z - 1.4, width: 0.6, height: 0.06, depth: 0.06 });
    }
  }

  pipe(0, GROUND_TOP + 2.6, -17.5, 0.42, 22, "x");
  pipe(-17.5, GROUND_TOP + 1.9, -4, 0.34, 20, "z");
  pipe(17.5, GROUND_TOP + 2.3, -8, 0.38, 18, "z");
  for (const support of [-8, -3, 3, 8]) {
    metal.box({ x: support, y: GROUND_TOP + 1.3, z: -17.5, width: 0.28, height: 2.6, depth: 0.28 });
    metal.cylinder({ x: support, y: GROUND_TOP + 1.3, z: -17.5, radiusTop: 0.34, radiusBottom: 0.34, height: 0.24, axis: "z", segments: 10 });
  }
  metal.box({ x: 0, y: GROUND_TOP + 0.2, z: -17.5, width: 22, height: 0.4, depth: 1.1 });
  metal.cylinder({ x: -11, y: GROUND_TOP + 1.5, z: -17.5, radiusTop: 0.42, radiusBottom: 0.42, height: 3, axis: "y", segments: 10 });
  metal.cylinder({ x: 11, y: GROUND_TOP + 1.5, z: -17.5, radiusTop: 0.42, radiusBottom: 0.42, height: 3, axis: "y", segments: 10 });
  metal.cylinder({ x: -17.5, y: GROUND_TOP + 3.2, z: -8, radiusTop: 0.3, radiusBottom: 0.3, height: 0.5, axis: "x", segments: 8 });
  metal.cylinder({ x: 17.5, y: GROUND_TOP + 3.4, z: -14, radiusTop: 0.32, radiusBottom: 0.32, height: 0.5, axis: "x", segments: 8 });

  const crane = { x: 0, z: -21.5, span: 16, height: 11.5 };
  for (const side of [-1, 1]) {
    const legX = crane.x + side * (crane.span / 2);
    metal.box({ x: legX - 1.2, y: GROUND_TOP + crane.height / 2, z: crane.z, width: 0.4, height: crane.height, depth: 0.4 });
    metal.box({ x: legX + 1.2, y: GROUND_TOP + crane.height / 2, z: crane.z, width: 0.4, height: crane.height, depth: 0.4 });
    for (let level = 1; level <= 4; level += 1) {
      const y = GROUND_TOP + (crane.height * level) / 5;
      metal.box({ x: legX, y, z: crane.z, width: 2.8, height: 0.24, depth: 0.24 });
    }
    concrete.box({ x: legX, y: GROUND_TOP + 0.2, z: crane.z, width: 4.2, height: 0.4, depth: 3 });
  }
  metal.box({ x: crane.x, y: GROUND_TOP + crane.height + 0.2, z: crane.z, width: crane.span + 3.4, height: 0.7, depth: 0.7 });
  metal.box({ x: crane.x + 2.4, y: GROUND_TOP + crane.height - 0.5, z: crane.z, width: 1.8, height: 0.9, depth: 1.1 });
  metal.box({ x: crane.x + 2.4, y: GROUND_TOP + crane.height - 3.4, z: crane.z, width: 0.12, height: 5, depth: 0.12 });
  metal.box({ x: crane.x + 2.4, y: GROUND_TOP + crane.height - 5.9, z: crane.z, width: 1.4, height: 0.3, depth: 0.3 });
  emissive.box({ x: crane.x + 7.4, y: GROUND_TOP + crane.height + 0.7, z: crane.z, width: 0.5, height: 0.5, depth: 0.5 });
  emissive.box({ x: -20, y: GROUND_TOP + 7.4, z: -23, width: 0.4, height: 0.4, depth: 0.4 });
  emissive.box({ x: 20.5, y: GROUND_TOP + 6.9, z: -26, width: 0.4, height: 0.4, depth: 0.4 });
  emissive.box({ x: -21.5, y: GROUND_TOP + 5.7, z: -14.5, width: 0.35, height: 0.35, depth: 0.35 });

  concrete.box({ x: MAST.x, y: GROUND_TOP + 0.3, z: MAST.z, width: 3.4, height: 0.6, depth: 3.4 });
  for (const side of [-1, 1]) {
    for (const sideZ of [-1, 1]) {
      metal.box({ x: MAST.x + side * 0.7, y: GROUND_TOP + 6 + 0.3, z: MAST.z + sideZ * 0.7, width: 0.22, height: 12, depth: 0.22 });
    }
  }
  for (let level = 1; level <= 5; level += 1) {
    const y = GROUND_TOP + 0.6 + level * 2.1;
    metal.box({ x: MAST.x, y, z: MAST.z, width: 1.7, height: 0.14, depth: 0.14 });
    metal.box({ x: MAST.x, y, z: MAST.z, width: 0.14, height: 0.14, depth: 1.7 });
  }
  for (const [x, z] of [[-11, 17], [11, 17], [-4, 20], [4, 20]]) {
    concrete.box({ x, y: GROUND_TOP + 0.18, z, width: 2.8, height: 0.36, depth: 2.2 });
    metal.cylinder({ x, y: GROUND_TOP + 0.36 + 0.7, z, radiusTop: 0.75, radiusBottom: 0.75, height: 1.4, segments: 10 });
    metal.cylinder({ x, y: GROUND_TOP + 1.55, z, radiusTop: 0.82, radiusBottom: 0.82, height: 0.14, segments: 10 });
  }
  metal.box({ x: 0, y: GROUND_TOP + 0.55, z: 21.5, width: 26, height: 1.1, depth: 0.5 });
  for (const x of [-12, -6, 0, 6, 12]) {
    metal.box({ x, y: GROUND_TOP + 0.28, z: 21.5, width: 0.3, height: 0.56, depth: 0.3 });
  }
  metal.cylinder({ x: 0, y: GROUND_TOP + 1.35, z: 23.5, radiusTop: 0.32, radiusBottom: 0.32, height: 20, axis: "x", segments: 10 });
  metal.box({ x: MAST.x, y: GROUND_TOP + 12.4, z: MAST.z, width: 2.2, height: 0.7, depth: 1.6 });
  emissive.box({ x: MAST.x, y: GROUND_TOP + 12.35, z: MAST.z + 0.9, width: 1.2, height: 0.5, depth: 0.2 });

  return [
    { name: "surround:metal", geometry: metal.build(), material: metalMaterial() },
    { name: "surround:concrete", geometry: concrete.build(), material: concreteMaterial() },
    { name: "surround:emissive", geometry: emissive.build(), material: emissiveMaterial() },
  ];
}

function metalMaterial() {
  return material("citadel:surround-metal", () => new MeshStandardMaterial({
    color: 0xffffff,
    map: metalTexture(CITADEL_PALETTE),
    emissive: 0x0b0d10,
    emissiveIntensity: 0.35,
    metalness: 0.2,
    roughness: 0.62,
  }));
}

function concreteMaterial() {
  return material("citadel:surround-concrete", () => new MeshStandardMaterial({
    color: 0xffffff,
    map: concreteTexture(CITADEL_PALETTE),
    emissive: 0x090a0c,
    emissiveIntensity: 0.35,
    metalness: 0.05,
    roughness: 0.88,
  }));
}

function emissiveMaterial() {
  return material("citadel:surround-emissive", () => new MeshStandardMaterial({
    color: 0x2a0d06,
    emissive: 0xff2a12,
    emissiveIntensity: 0.9,
    roughness: 0.45,
  }));
}

function steamMaterial() {
  return new MeshStandardMaterial({
    color: 0xd8e0e6,
    map: steamTexture(),
    transparent: true,
    opacity: STEAM.opacity,
    depthWrite: false,
    side: DoubleSide,
    roughness: 1,
    emissive: 0xdfe7ec,
    emissiveIntensity: 0.16,
  });
}

function coneMaterial() {
  return material("citadel:searchlight-cone", () => new MeshStandardMaterial({
    color: 0xfff0cc,
    map: coneTexture(),
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    roughness: 1,
    emissive: 0xffe6b8,
    emissiveIntensity: 0.4,
  }));
}

function prefersReducedMotion() {
  return typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function groundMaterial(level, palette, plan) {
  return material(`citadel:ground:${level}:${colorHex(palette.ground)}`, () => new MeshStandardMaterial({
    color: 0xffffff,
    map: groundTexture(level, palette, plan),
    roughness: 0.96,
  }));
}

function skirtMaterial(palette) {
  return material(`citadel:skirt:${colorHex(palette.ground)}`, () => {
    const created = new MeshStandardMaterial({
      color: 0xffffff,
      map: asphaltTexture(palette),
      roughness: 0.97,
    });
    created.map.wrapS = RepeatWrapping;
    created.map.wrapT = RepeatWrapping;
    created.map.needsUpdate = true;
    return created;
  });
}

function perimeterMaterial(palette) {
  return material(`citadel:perimeter:${colorHex(palette.perimeter)}`, () => new MeshStandardMaterial({
    color: 0xffffff,
    map: perimeterTexture(palette),
    emissive: 0x0a0c0f,
    emissiveIntensity: 0.4,
    metalness: 0.08,
    roughness: 0.62,
  }));
}

export function surroundMeshes() {
  if (!surroundCache.has("meshes")) {
    surroundCache.set("meshes", surroundingParts());
  }
  return surroundCache.get("meshes");
}

export function createCitadelKit({ reducedMotion = prefersReducedMotion() } = {}) {
  let level = null;
  let theme = null;
  let lightPool = null;
  let cone = null;
  let steam = [];
  let lastSearchlight = null;
  let time = 0;
  let alphaVisible = true;

  function attachLightPool(pool) {
    lightPool = pool;
    return api;
  }

  function cacheKey(plan) {
    return `citadel:${plan?.level ?? level ?? "unknown"}`;
  }

  function aimSearchlight(seconds) {
    const target = searchlightAt(seconds);
    if (lastSearchlight
      && Math.abs(lastSearchlight.x - target.x) < 0.0001
      && Math.abs(lastSearchlight.z - target.z) < 0.0001) {
      return false;
    }
    lastSearchlight = target;
    if (lightPool && !reducedMotion) {
      lightPool.aimLamp(SEARCHLIGHT_LAMP, {
        x: target.x,
        y: SEARCHLIGHT.height,
        z: target.z,
        color: SEARCHLIGHT_COLOR,
        intensity: SEARCHLIGHT.intensity,
        range: SEARCHLIGHT.range,
      });
    }
    if (cone) {
      cone.position.set(target.x, GROUND_TOP + 0.035, target.z);
      cone.rotation.y = Math.atan2(target.x - MAST.x, target.z - MAST.z);
      cone.visible = !reducedMotion && alphaVisible;
    }
    return true;
  }

  function applySteam(seconds) {
    if (steam.length === 0) return false;
    let dirty = false;
    for (let index = 0; index < steam.length; index += 1) {
      const entry = steam[index];
      const phase = reducedMotion ? 0.35 : (seconds / STEAM.periodSeconds + 0.12 + index * 0.24) % 1;
      const y = GROUND_TOP + 1.2 + phase * STEAM.rise;
      const scale = STEAM.scaleMin + phase * (STEAM.scaleMax - STEAM.scaleMin);
      const opacity = Math.sin(phase * Math.PI) * STEAM.opacity;
      if (Math.abs(entry.card.position.y - y) > 0.0005) {
        entry.card.position.y = y;
        dirty = true;
      }
      if (Math.abs(entry.card.scale.x - scale) > 0.0005) {
        entry.card.scale.setScalar(scale);
        dirty = true;
      }
      if (Math.abs(entry.card.material.opacity - opacity) > 0.0005) {
        entry.card.material.opacity = opacity;
        dirty = true;
      }
      const visible = alphaVisible && opacity > 0.02;
      if (entry.card.visible !== visible) {
        entry.card.visible = visible;
        dirty = true;
      }
      entry.phase = phase;
    }
    return dirty;
  }

  function applySelection() {
    if (level !== 8) {
      if (cone) cone.visible = false;
      for (const entry of steam) entry.card.visible = false;
      lastSearchlight = null;
      return;
    }
    if (reducedMotion) {
      if (lightPool) lightPool.parkLamp(SEARCHLIGHT_LAMP);
      if (cone) cone.visible = false;
      applySteam(0);
      return;
    }
    aimSearchlight(time);
    applySteam(time);
  }

  function select(nextTheme) {
    theme = nextTheme ?? theme;
    level = theme?.level ?? level;
    alphaVisible = true;
    applySelection();
    return api;
  }

  function buildShell({ plan, palette }) {
    level = plan?.level ?? level;
    const objects = [];
    const ground = groundMaterial(level, palette, plan);
    const skirt = new Mesh(
      tiledBoxGeometry(SKIRT.size, SKIRT.thickness, SKIRT.size, 10),
      skirtMaterial(palette),
    );
    skirt.name = "citadel:skirt";
    skirt.castShadow = false;
    skirt.receiveShadow = false;
    skirt.position.set(0, GROUND_TOP - SKIRT.thickness / 2 - SKIRT.drop, 0);
    objects.push(skirt);

    const floor = new Mesh(
      boxGeometry(BOARD_WIDTH, SCENERY.ground.thickness, BOARD_WIDTH, [FACE_FULL, FACE_FULL, FACE_FULL, FACE_FULL, FACE_FULL, FACE_FULL]),
      ground,
    );
    floor.name = "citadel:ground";
    floor.castShadow = false;
    floor.receiveShadow = true;
    floor.position.set(0, SCENERY.ground.y, 0);
    objects.push(floor);

    const wallMaterial = perimeterMaterial(palette);
    for (const wall of plan.boundary) {
      const horizontal = wall.width >= wall.depth;
      const mesh = new Mesh(
        wallGeometry(wall.width, wall.depth, horizontal),
        wallMaterial,
      );
      mesh.name = `citadel:perimeter:${wall.name}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.set(wall.x, WALL_HEIGHT / 2, wall.z);
      objects.push(mesh);
    }

    for (const entry of surroundMeshes()) {
      const mesh = new Mesh(entry.geometry, entry.material);
      mesh.name = entry.name;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      objects.push(mesh);
    }

    steam = [];
    if (level === 8) {
      for (let index = 0; index < STEAM_LIMIT; index += 1) {
        const vent = STEAM_VENTS[index];
        const card = new Mesh(uv2PlaneGeometry(2.8, 3.4), steamMaterial());
        card.name = `citadel:steam:${index}`;
        card.castShadow = false;
        card.receiveShadow = false;
        card.position.set(vent.x, GROUND_TOP + 1.95, vent.z);
        card.visible = true;
        objects.push(card);
        steam.push({ card, vent });
      }
    }

    cone = null;
    if (level === 8) {
      cone = new Mesh(uv2PlaneGeometry(8.4, 7.2), coneMaterial());
      cone.name = "citadel:searchlight:cone";
      cone.castShadow = false;
      cone.receiveShadow = false;
      cone.rotation.order = "YXZ";
      cone.rotation.x = Math.PI / 2;
      cone.visible = false;
      objects.push(cone);
    }

    lastSearchlight = null;
    applySelection();
    return objects;
  }

  function update(dt, stageTime) {
    if (!(dt > 0) || level !== 8 || reducedMotion) return false;
    time = Number.isFinite(stageTime) ? stageTime : time + dt;
    const moved = aimSearchlight(time);
    const steamed = applySteam(time);
    return moved || steamed;
  }

  function restore() {
    applySelection();
    return true;
  }

  function setCardsVisible(visible) {
    alphaVisible = Boolean(visible);
    if (cone) cone.visible = alphaVisible && !reducedMotion && level === 8;
    for (const entry of steam) entry.card.visible = alphaVisible && (entry.phase ?? 0) !== 1;
    return true;
  }

  function dispose() {
    if (cone) cone.visible = false;
    for (const entry of steam) entry.card.visible = false;
    if (lightPool) lightPool.parkLamp(SEARCHLIGHT_LAMP);
    lastSearchlight = null;
  }

  function snapshot() {
    return {
      biome: "citadel",
      level,
      surroundMeshes: surroundMeshes().length,
      steamMeshes: steam.length,
      cone: Boolean(cone),
      coneVisible: cone?.visible ?? false,
      reducedMotion,
      alphaVisible,
      lamps: theme?.lamps?.length ?? 0,
      searchlight: cone
        ? { x: cone.position.x, z: cone.position.z, yaw: cone.rotation.y }
        : null,
    };
  }

  const api = {
    biome: "citadel",
    cacheKey,
    attachLightPool,
    select,
    buildShell,
    update,
    setCardsVisible,
    restore,
    dispose,
    snapshot,
    get reducedMotion() {
      return reducedMotion;
    },
  };
  return api;
}
