import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
} from "@vrpai/sdk";
import { uv2BoxGeometry, uv2SphereGeometry } from "../fx-cards.mjs";
import { SCENERY, colorHex, colorValue, mulberry32 } from "../stage-plan.mjs";

const GROUND_TOP = SCENERY.ground.y + SCENERY.ground.thickness / 2;
const CELL = SCENERY.cellSize;
const BOARD = SCENERY.ground.columns;
const PASSABLE = new Set(["empty", "trees", "player_spawn", "enemy_spawn"]);
const MIN_BARRIER_SPAN = 3;
const DECK_LIFT = 0.22;
const LAMP_COLOR = [1, 0.72, 0.4];

const sandCanvases = new Map();
const textures = new Map();
const materials = new Map();
const geometries = new Map();
const surroundCache = new Map();
let bagGeometryCache = null;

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

function canvasTexture(key, size, draw) {
  if (textures.has(key)) return textures.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  draw(canvas.getContext("2d"), size);
  const texture = new CanvasTexture(canvas);
  texture.name = key;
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

function sandCanvas(palette) {
  const key = `desert:sand:${colorHex(palette.ground)}`;
  if (sandCanvases.has(key)) return sandCanvases.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext("2d");
  const rand = mulberry32(0x5eed01);
  g.fillStyle = colorHex(palette.ground);
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 30; i += 1) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 40 + rand() * 110;
    g.globalAlpha = 0.05 + rand() * 0.04;
    g.fillStyle = rand() < 0.5 ? colorHex(shade(palette.ground, 0.88)) : colorHex(mix(palette.ground, palette.groundAccent, 0.5));
    g.beginPath();
    g.arc(x, y, r * 0.62, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(x + r * 0.34, y - r * 0.24, r * 0.5, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 44; i += 1) {
    const y0 = (i / 44) * 512 + rand() * 8;
    const amp = 3 + rand() * 6;
    const wave = 70 + rand() * 90;
    const phase = rand() * Math.PI * 2;
    g.globalAlpha = 0.05 + rand() * 0.05;
    g.strokeStyle = rand() < 0.55 ? colorHex(shade(palette.ground, 0.8)) : colorHex(mix(palette.ground, { r: 1, g: 0.98, b: 0.92 }, 0.4));
    g.lineWidth = 1.5 + rand() * 2.5;
    g.beginPath();
    for (let x = 0; x <= 512; x += 8) {
      const y = y0 + Math.sin((x / wave) * Math.PI * 2 + phase) * amp;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  g.globalAlpha = 0.09;
  g.strokeStyle = colorHex(shade(palette.ground, 0.55));
  g.lineWidth = 3;
  const lanes = [0.3, 0.62];
  for (const lane of lanes) {
    for (const off of [-4, 4]) {
      const y0 = lane * 512 + off;
      g.beginPath();
      for (let x = 0; x <= 512; x += 10) {
        const y = y0 + Math.sin(x * 0.05 + lane * 9) * 2;
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
  }
  g.globalAlpha = 0.07;
  g.fillStyle = "#ffffff";
  for (const lane of lanes) {
    g.fillRect(0, lane * 512 - 22, 512, 44);
  }
  g.globalAlpha = 0.08;
  g.fillStyle = colorHex(shade(palette.groundAccent, 0.9));
  for (let i = 0; i < 1400; i += 1) {
    g.fillRect(rand() * 512, rand() * 512, 1 + rand() * 2, 1 + rand() * 2);
  }
  g.globalAlpha = 0.05;
  g.strokeStyle = colorHex(shade(palette.ground, 0.6));
  g.lineWidth = 1;
  for (let line = 0; line <= SCENERY.ground.columns; line += 1) {
    const offset = Math.round((line * 512) / SCENERY.ground.columns);
    g.beginPath();
    g.moveTo(offset, 0);
    g.lineTo(offset, 512);
    g.stroke();
    g.beginPath();
    g.moveTo(0, offset);
    g.lineTo(512, offset);
    g.stroke();
  }
  g.globalAlpha = 1;
  sandCanvases.set(key, canvas);
  return canvas;
}

function groundTexture(palette) {
  const key = `desert:ground:${colorHex(palette.ground)}`;
  if (!textures.has(key)) {
    const texture = new CanvasTexture(sandCanvas(palette));
    texture.name = key;
    textures.set(key, texture);
  }
  return textures.get(key);
}

function skirtTexture(palette) {
  const key = `desert:skirt:${colorHex(palette.ground)}`;
  if (!textures.has(key)) {
    const texture = new CanvasTexture(sandCanvas(palette));
    texture.name = key;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat = [8, 8];
    textures.set(key, texture);
  }
  return textures.get(key);
}

function sharedTexture(key, canvas) {
  if (!textures.has(key)) {
    const texture = new CanvasTexture(canvas);
    texture.name = key;
    textures.set(key, texture);
  }
  return textures.get(key);
}

function sandbagCanvas() {
  const key = "desert:bagcanvas";
  if (sandCanvases.has(key)) return sandCanvases.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  g.fillStyle = "#8a6f4a";
  g.fillRect(0, 0, 64, 64);
  g.globalAlpha = 0.18;
  g.strokeStyle = "#5f4a30";
  g.lineWidth = 1;
  for (let y = 4; y < 64; y += 7) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(64, y);
    g.stroke();
  }
  for (let x = 4; x < 64; x += 9) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, 64);
    g.stroke();
  }
  g.globalAlpha = 1;
  sandCanvases.set(key, canvas);
  return canvas;
}

function woodCanvas() {
  const key = "desert:woodcanvas";
  if (sandCanvases.has(key)) return sandCanvases.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  const rand = mulberry32(0x900d01);
  g.fillStyle = "#7a5230";
  g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 10) {
    g.fillStyle = `rgba(${58 + Math.floor(rand() * 30)},${38 + Math.floor(rand() * 20)},${20 + Math.floor(rand() * 14)},0.85)`;
    g.fillRect(0, y, 64, 9);
    g.fillStyle = "rgba(30,18,8,0.8)";
    g.fillRect(0, y + 9, 64, 1);
    g.globalAlpha = 0.35;
    g.strokeStyle = "#4a2f18";
    g.lineWidth = 1;
    for (let i = 0; i < 3; i += 1) {
      const gy = y + 2 + rand() * 6;
      g.beginPath();
      g.moveTo(0, gy);
      g.lineTo(22, gy + rand() * 3 - 1.5);
      g.lineTo(44, gy + rand() * 3 - 1.5);
      g.lineTo(64, gy);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  sandCanvases.set(key, canvas);
  return canvas;
}

function waterClusters(cells) {
  const rows = cells.length;
  const cols = cells[0].length;
  const seen = new Set();
  const clusters = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (cells[r][c] !== "water" || seen.has(`${c},${r}`)) continue;
      const cluster = { cells: [], minC: c, maxC: c, minR: r, maxR: r };
      const queue = [{ c, r }];
      seen.add(`${c},${r}`);
      while (queue.length > 0) {
        const p = queue.pop();
        cluster.cells.push(p);
        cluster.minC = Math.min(cluster.minC, p.c);
        cluster.maxC = Math.max(cluster.maxC, p.c);
        cluster.minR = Math.min(cluster.minR, p.r);
        cluster.maxR = Math.max(cluster.maxR, p.r);
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nc = p.c + dc;
          const nr = p.r + dr;
          const key = `${nc},${nr}`;
          if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || seen.has(key) || cells[nr][nc] !== "water") continue;
          seen.add(key);
          queue.push({ c: nc, r: nr });
        }
      }
      clusters.push(cluster);
    }
  }
  return clusters;
}

export function canalCrossings(cells) {
  if (!cells || cells.length === 0) return [];
  const rows = cells.length;
  const cols = cells[0].length;
  const raw = [];
  for (const cluster of waterClusters(cells)) {
    const rowSpan = cluster.maxR - cluster.minR + 1;
    const colSpan = cluster.maxC - cluster.minC + 1;
    if (Math.max(rowSpan, colSpan) < MIN_BARRIER_SPAN) continue;
    const vertical = rowSpan >= colSpan;
    if (vertical) {
      let run = [];
      for (let r = cluster.minR; r <= cluster.maxR + 1; r += 1) {
        let clear = r <= cluster.maxR;
        if (clear) {
          for (let c = cluster.minC; c <= cluster.maxC; c += 1) {
            if (cells[r][c] === "water") {
              clear = false;
              break;
            }
          }
        }
        if (clear) {
          for (let c = cluster.minC; c <= cluster.maxC; c += 1) {
            if (PASSABLE.has(cells[r][c])) run.push({ column: c, row: r });
          }
        } else if (run.length > 0) {
          raw.push({ cells: run, width: new Set(run.map((p) => p.row)).size });
          run = [];
        }
      }
      for (const [edgeRow, gateRow] of [[cluster.minR, cluster.minR - 1], [cluster.maxR, cluster.maxR + 1]]) {
        if (gateRow < 0 || gateRow >= rows) continue;
        const mouth = new Set(cluster.cells.filter((p) => p.r === edgeRow).map((p) => p.c));
        const gate = [];
        for (const c of [...mouth].sort((a, b) => a - b)) {
          if (c >= cluster.minC && c <= cluster.maxC && PASSABLE.has(cells[gateRow][c])) gate.push({ column: c, row: gateRow });
        }
        if (gate.length > 0) raw.push({ cells: gate, width: new Set(gate.map((p) => p.column)).size });
      }
    } else {
      let run = [];
      for (let c = cluster.minC; c <= cluster.maxC + 1; c += 1) {
        let clear = c <= cluster.maxC;
        if (clear) {
          for (let r = cluster.minR; r <= cluster.maxR; r += 1) {
            if (cells[r][c] === "water") {
              clear = false;
              break;
            }
          }
        }
        if (clear) {
          for (let r = cluster.minR; r <= cluster.maxR; r += 1) {
            if (PASSABLE.has(cells[r][c])) run.push({ column: c, row: r });
          }
        } else if (run.length > 0) {
          raw.push({ cells: run, width: new Set(run.map((p) => p.column)).size });
          run = [];
        }
      }
      for (const [edgeCol, gateCol] of [[cluster.minC, cluster.minC - 1], [cluster.maxC, cluster.maxC + 1]]) {
        if (gateCol < 0 || gateCol >= cols) continue;
        const mouth = new Set(cluster.cells.filter((p) => p.c === edgeCol).map((p) => p.r));
        const gate = [];
        for (const r of [...mouth].sort((a, b) => a - b)) {
          if (r >= cluster.minR && r <= cluster.maxR && PASSABLE.has(cells[r][gateCol])) gate.push({ column: gateCol, row: r });
        }
        if (gate.length > 0) raw.push({ cells: gate, width: new Set(gate.map((p) => p.row)).size });
      }
    }
  }
  raw.sort((a, b) => a.cells[0].row - b.cells[0].row || a.cells[0].column - b.cells[0].column);
  const merged = [];
  for (const item of raw) {
    const last = merged[merged.length - 1];
    if (last && item.cells.every((p) => last.cells.some((q) => Math.abs(p.column - q.column) <= 2 && Math.abs(p.row - q.row) <= 2))) {
      last.cells.push(...item.cells);
      last.width = Math.max(last.width, item.width);
    } else {
      merged.push({ cells: [...item.cells], width: item.width });
    }
  }
  const waterSet = new Set();
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (cells[r][c] === "water") waterSet.add(`${c},${r}`);
    }
  }
  return merged.map((item) => {
    const colsHit = item.cells.map((p) => p.column);
    const rowsHit = item.cells.map((p) => p.row);
    const minC = Math.min(...colsHit);
    const maxC = Math.max(...colsHit);
    const minR = Math.min(...rowsHit);
    const maxR = Math.max(...rowsHit);
    const nCols = new Set();
    const sCols = new Set();
    const wRows = new Set();
    const eRows = new Set();
    for (const p of item.cells) {
      if (waterSet.has(`${p.column},${p.row - 1}`)) nCols.add(p.column);
      if (waterSet.has(`${p.column},${p.row + 1}`)) sCols.add(p.column);
      if (waterSet.has(`${p.column - 1},${p.row}`)) wRows.add(p.row);
      if (waterSet.has(`${p.column + 1},${p.row}`)) eRows.add(p.row);
    }
    let width;
    if (wRows.size > 0 && eRows.size > 0) {
      width = maxC - minC + 1;
    } else if (nCols.size > 0 && sCols.size > 0) {
      width = maxR - minR + 1;
    } else {
      width = Math.max(nCols.size, sCols.size, wRows.size, eRows.size);
    }
    return {
      cells: item.cells,
      minC,
      maxC,
      minR,
      maxR,
      deck: width >= 2,
      width,
      centerX: cellToWorld(minC) + ((maxC - minC + 1) * CELL) / 2,
      centerZ: cellToWorld(minR) + ((maxR - minR + 1) * CELL) / 2,
    };
  });
}

function cellToWorld(c) {
  return c * CELL - (BOARD * CELL) / 2;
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
      const nx = normal[p] / sx;
      const ny = normal[p + 1] / sy;
      const nz = normal[p + 2] / sz;
      const rotatedNormal = rotateVector(nx, ny, nz, rx, ry, rz);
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

function box(w, h, d) {
  return geometry(`desert:box:${w}:${h}:${d}`, () => uv2BoxGeometry(w, h, d));
}

function cappedCylinder(radiusTop, radiusBottom, height, segments = 10) {
  return geometry(`desert:ccyl:${radiusTop}:${radiusBottom}:${height}:${segments}`, () => {
    const half = height / 2;
    const stride = segments + 1;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    for (let row = 0; row <= 1; row += 1) {
      const y = row === 0 ? half : -half;
      const r = row === 0 ? radiusTop : radiusBottom;
      for (let i = 0; i <= segments; i += 1) {
        const theta = (i / segments) * Math.PI * 2;
        const sinT = Math.sin(theta);
        const cosT = Math.cos(theta);
        positions.push(r * sinT, y, r * cosT);
        normals.push(sinT, 0, cosT);
        uvs.push(i / segments, 1 - row);
      }
    }
    for (let i = 0; i < segments; i += 1) {
      const a = i;
      const b = i + stride;
      const c = i + stride + 1;
      const d = i + 1;
      indices.push(a, b, d, b, c, d);
    }
    const ringTop = positions.length / 3;
    for (let i = 0; i <= segments; i += 1) {
      const theta = (i / segments) * Math.PI * 2;
      positions.push(radiusTop * Math.sin(theta), half, radiusTop * Math.cos(theta));
      normals.push(0, 1, 0);
      uvs.push(0.5 + 0.5 * Math.sin(theta), 0.5 + 0.5 * Math.cos(theta));
    }
    const capCenter = positions.length / 3;
    positions.push(0, half, 0);
    normals.push(0, 1, 0);
    uvs.push(0.5, 0.5);
    for (let i = 0; i < segments; i += 1) {
      indices.push(capCenter, ringTop + i, ringTop + i + 1);
    }
    const ringBottom = positions.length / 3;
    for (let i = 0; i <= segments; i += 1) {
      const theta = (i / segments) * Math.PI * 2;
      positions.push(radiusBottom * Math.sin(theta), -half, radiusBottom * Math.cos(theta));
      normals.push(0, -1, 0);
      uvs.push(0.5 + 0.5 * Math.sin(theta), 0.5 - 0.5 * Math.cos(theta));
    }
    const bottomCenter = positions.length / 3;
    positions.push(0, -half, 0);
    normals.push(0, -1, 0);
    uvs.push(0.5, 0.5);
    for (let i = 0; i < segments; i += 1) {
      indices.push(bottomCenter, ringBottom + i + 1, ringBottom + i);
    }
    const geometry = new BufferGeometry();
    const vertexCount = positions.length / 3;
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(vertexCount * 2), 2));
    geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
    return geometry;
  });
}

function cyl(rt, rb, h, seg = 10) {
  return cappedCylinder(rt, rb, h, seg);
}

function sphere(r, w = 10, h = 7) {
  return geometry(`desert:sph:${r}:${w}:${h}`, () => uv2SphereGeometry(r, w, h));
}

function tentGeometry() {
  return geometry("desert:tent", () => {
    const w = 2.2;
    const h = 1.5;
    const d = 2.6;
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
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setIndex(new BufferAttribute(new Uint16Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]), 1));
    return geometry;
  });
}

function ringPoint(rand, rMin, rMax) {
  const r = rMin + rand() * (rMax - rMin);
  const a = rand() * Math.PI * 2;
  return { x: Math.cos(a) * r, z: Math.sin(a) * r };
}

function surroundParts(level) {
  const rand = mulberry32(0xd0511 + level * 7919);
  const parts = [];
  const placed = [];
  const spot = (rMin, rMax, minDist = 4.5) => {
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const p = ringPoint(rand, rMin, rMax);
      if (placed.every((q) => Math.hypot(p.x - q.x, p.z - q.z) >= minDist)) {
        placed.push(p);
        return p;
      }
    }
    const p = ringPoint(rand, rMin, rMax);
    placed.push(p);
    return p;
  };
  const duneColors = [
    { r: 0.78, g: 0.64, b: 0.42 },
    { r: 0.72, g: 0.58, b: 0.38 },
    { r: 0.84, g: 0.7, b: 0.48 },
  ];
  for (let i = 0; i < 5; i += 1) {
    const p = spot(17.5, 30);
    const color = duneColors[i % duneColors.length];
    parts.push({
      geometry: sphere(1, 12, 8),
      x: p.x,
      y: GROUND_TOP + 0.32,
      z: p.z,
      sx: 2 + rand() * 1.6,
      sy: 0.34 + rand() * 0.22,
      sz: 1.5 + rand() * 1.3,
      ry: rand() * Math.PI,
      color: shade(color, 0.92 + rand() * 0.14),
    });
  }
  for (let i = 0; i < 2; i += 1) {
    const p = spot(18, 28);
    const tint = 0.9 + rand() * 0.2;
    parts.push({
      geometry: tentGeometry(),
      x: p.x,
      y: GROUND_TOP + 0.02,
      z: p.z,
      ry: rand() * Math.PI,
      color: { r: 0.62 * tint, g: 0.5 * tint, b: 0.36 * tint },
    });
  }
  const drumColors = [
    { r: 0.36, g: 0.4, b: 0.28 },
    { r: 0.5, g: 0.3, b: 0.2 },
    { r: 0.58, g: 0.5, b: 0.34 },
  ];
  for (let i = 0; i < 3; i += 1) {
    const p = spot(17, 27, 5);
    const count = 2 + Math.floor(rand() * 2);
    for (let d = 0; d < count; d += 1) {
      parts.push({
        geometry: cyl(0.34, 0.34, 0.9, 10),
        x: p.x + (rand() - 0.5) * 1.4,
        y: GROUND_TOP + 0.47,
        z: p.z + (rand() - 0.5) * 1.4,
        ry: rand() * Math.PI,
        color: drumColors[Math.floor(rand() * drumColors.length)],
      });
    }
  }
  const mast = spot(19, 26, 6);
  const mastX = mast.x;
  const mastZ = mast.z;
  const mastY = GROUND_TOP + 0.02;
  const steel = { r: 0.48, g: 0.5, b: 0.55 };
  parts.push({ geometry: cyl(0.05, 0.1, 7.4, 6), x: mastX, y: mastY + 3.7, z: mastZ, color: steel });
  parts.push({ geometry: box(1.9, 0.07, 0.07), x: mastX, y: mastY + 5.6, z: mastZ, color: steel });
  parts.push({ geometry: box(1.4, 0.07, 0.07), x: mastX, y: mastY + 6.6, z: mastZ, color: steel });
  parts.push({ geometry: box(0.07, 0.07, 1.9), x: mastX, y: mastY + 5.6, z: mastZ, color: steel });
  if (level >= 4) {
    for (let i = 0; i < 3; i += 1) {
      const p = spot(18, 27, 5);
      const trunkColor = { r: 0.38, g: 0.28, b: 0.18 };
      const leafColor = shade({ r: 0.32, g: 0.5, b: 0.2 }, 0.85 + rand() * 0.3);
      parts.push({
        geometry: cyl(0.09, 0.17, 2.9, 6),
        x: p.x,
        y: GROUND_TOP + 1.45,
        z: p.z,
        rz: 0.12 + rand() * 0.1,
        ry: rand() * Math.PI,
        color: trunkColor,
      });
      const crownY = GROUND_TOP + 2.85;
      for (let blade = 0; blade < 6; blade += 1) {
        const angle = (blade / 6) * Math.PI * 2 + rand() * 0.4;
        parts.push({
          geometry: box(0.62, 0.04, 1.8),
          x: p.x + Math.cos(angle) * 0.1,
          y: crownY,
          z: p.z + Math.sin(angle) * 0.1,
          rx: -0.5 - rand() * 0.25,
          ry: -angle,
          color: leafColor,
        });
      }
    }
  }
  return { parts, mast: { x: mastX, y: mastY + 7.5, z: mastZ } };
}

function canalExtensionParts(cells) {
  const rows = cells.length;
  const cols = cells[0].length;
  const parts = [];
  const half = (BOARD * CELL) / 2;
  const length = 14;
  const clusters = waterClusters(cells);
  const barriers = clusters.filter((c) => Math.max(c.maxR - c.minR + 1, c.maxC - c.minC + 1) >= MIN_BARRIER_SPAN);
  for (const cluster of clusters) {
    if (!barriers.some((b) => (b.minR === cluster.minR && b.maxR === cluster.maxR) || (b.minC === cluster.minC && b.maxC === cluster.maxC))) continue;
    const sides = [];
    if (cluster.minR === 0) sides.push({ edge: "z", sign: -1, span: [cluster.minC, cluster.maxC] });
    if (cluster.maxR === rows - 1) sides.push({ edge: "z", sign: 1, span: [cluster.minC, cluster.maxC] });
    if (cluster.minC === 0) sides.push({ edge: "x", sign: -1, span: [cluster.minR, cluster.maxR] });
    if (cluster.maxC === cols - 1) sides.push({ edge: "x", sign: 1, span: [cluster.minR, cluster.maxR] });
    for (const side of sides) {
      const margin = CELL;
      const a0 = cellToWorld(side.span[0]) - margin;
      const a1 = cellToWorld(side.span[1]) + CELL + margin;
      const mid = (a0 + a1) / 2;
      const width = a1 - a0;
      const center = side.sign * (half + length / 2 - 0.5);
      parts.push(
        side.edge === "z"
          ? { x: mid, z: center, sx: width, sz: length }
          : { x: center, z: mid, sx: length, sz: width },
      );
    }
  }
  return parts;
}

function deckPartsFor(crossing, waterCells) {
  const waterAt = (c, r) => c >= 0 && r >= 0 && c < BOARD && r < BOARD && waterCells.has(`${c},${r}`);
  let ex0 = cellToWorld(crossing.minC);
  let ex1 = cellToWorld(crossing.maxC) + CELL;
  let ez0 = cellToWorld(crossing.minR);
  let ez1 = cellToWorld(crossing.maxR) + CELL;
  const touches = (dc, dr) => crossing.cells.some((p) => waterAt(p.column + dc, p.row + dr));
  if (touches(0, -1)) ez0 -= CELL;
  if (touches(0, 1)) ez1 += CELL;
  if (touches(-1, 0)) ex0 -= CELL;
  if (touches(1, 0)) ex1 += CELL;
  const w = ex1 - ex0;
  const d = ez1 - ez0;
  const cx = (ex0 + ex1) / 2;
  const cz = (ez0 + ez1) / 2;
  const deckY = GROUND_TOP + DECK_LIFT - 0.035;
  const parts = [];
  const horizontal = w >= d;
  const long = horizontal ? w : d;
  const short = horizontal ? d : w;
  const plankCount = Math.max(2, Math.floor(short / 0.58));
  const plankLong = long - 0.24;
  for (let i = 0; i < plankCount; i += 1) {
    const t = (i + 0.5) / plankCount;
    const off = -short / 2 + t * short;
    if (horizontal) {
      parts.push({ geometry: box(plankLong, 0.07, 0.5), x: cx, y: deckY, z: cz + off });
    } else {
      parts.push({ geometry: box(0.5, 0.07, plankLong), x: cx + off, y: deckY, z: cz });
    }
  }
  const railY = deckY + 0.24;
  const railLong = box(long + 0.1, 0.34, 0.09);
  const railShort = box(0.09, 0.34, long + 0.1);
  if (horizontal) {
    parts.push({ geometry: railLong, x: cx, y: railY, z: ez0 + 0.12 });
    parts.push({ geometry: railLong, x: cx, y: railY, z: ez1 - 0.12 });
  } else {
    parts.push({ geometry: railShort, x: ex0 + 0.12, y: railY, z: cz });
    parts.push({ geometry: railShort, x: ex1 - 0.12, y: railY, z: cz });
  }
  const post = box(0.12, 0.5, 0.12);
  for (const [px, pz] of [[ex0 + 0.15, ez0 + 0.15], [ex1 - 0.15, ez0 + 0.15], [ex0 + 0.15, ez1 - 0.15], [ex1 - 0.15, ez1 - 0.15]]) {
    parts.push({ geometry: post, x: px, y: deckY - 0.22, z: pz });
  }
  return parts;
}

function sandbagParts() {
  if (bagGeometryCache) return bagGeometryCache;
  const parts = [];
  const inner = SCENERY.boundary.span / 2 + SCENERY.boundary.offset;
  const run = SCENERY.boundary.length / 2 - 0.6;
  const bag = sphere(0.5, 8, 6);
  const color = { r: 0.62, g: 0.52, b: 0.38 };
  const rand = mulberry32(0xba65);
  for (const side of ["n", "s", "w", "e"]) {
    const alongX = side === "n" || side === "s";
    const sign = side === "n" || side === "w" ? -1 : 1;
    const face = sign * (inner - 0.18);
    for (const rowY of [GROUND_TOP + 0.32, GROUND_TOP + 0.66]) {
      const stagger = rowY > GROUND_TOP + 0.5 ? 0.42 : 0;
      for (let t = -run; t <= run; t += 0.84) {
        const jitter = (rand() - 0.5) * 0.06;
        const px = alongX ? t + stagger : face + jitter;
        const pz = alongX ? face + jitter : t + stagger;
        const shrink = 0.92 + rand() * 0.16;
        parts.push({
          geometry: bag,
          x: px,
          y: rowY,
          z: pz,
          sx: 0.92 * shrink,
          sy: 0.46 * shrink,
          sz: 0.44 * shrink,
          ry: alongX ? 0 : Math.PI / 2,
          color: shade(color, 0.9 + rand() * 0.2),
        });
      }
    }
  }
  bagGeometryCache = mergeParts(parts);
  return bagGeometryCache;
}

function bridgeGeometry(crossings, waterCells) {
  const parts = [];
  for (const crossing of crossings) {
    parts.push(...deckPartsFor(crossing, waterCells));
  }
  return parts.length > 0 ? mergeParts(parts) : null;
}

function bleached(palette) {
  const lift = (color) => mix(color, { r: 1, g: 1, b: 1 }, 0.12);
  return {
    ...palette,
    ground: lift(palette.ground),
    groundAccent: lift(palette.groundAccent),
    perimeter: lift(palette.perimeter),
  };
}

function bridgeLamps(cells) {
  const crossings = canalCrossings(cells).filter((c) => c.deck);
  crossings.sort((a, b) => b.width - a.width || Math.hypot(a.centerX, a.centerZ) - Math.hypot(b.centerX, b.centerZ));
  return crossings.slice(0, 2).map((c) => ({
    x: c.centerX,
    y: 2.3,
    z: c.centerZ,
    color: LAMP_COLOR,
    intensity: 22,
    range: 8,
  }));
}

export function createDesertKit() {
  let beaconMaterial = null;
  let clock = 0;
  return {
    biome: "desert",
    theme(level, base, stage) {
      if (level === 3) {
        return {
          ...base,
          grade: { ...base.grade, exposure: 1.05 },
          bloom: { ...base.bloom, intensity: 0.3, threshold: 1.05 },
          lamps: [],
          palette: bleached(base.palette),
        };
      }
      if (level === 4) {
        return { ...base, lamps: bridgeLamps(stage?.cells ?? []) };
      }
      return base;
    },
    groundMaterial(palette) {
      return material(`desert:groundmat:${colorHex(palette.ground)}`, {
        map: groundTexture(palette),
        roughness: 1,
        metalness: 0,
      });
    },
    skirtMaterial(palette) {
      return material(`desert:skirtmat:${colorHex(palette.ground)}`, {
        map: skirtTexture(palette),
        roughness: 1,
        metalness: 0,
      });
    },
    perimeterMaterial(palette) {
      return material(`desert:perim:${colorHex(palette.perimeter)}`, {
        map: canvasTexture(`desert:perimtex:${colorHex(palette.perimeter)}`, 128, (g, size) => {
          const rand = mulberry32(0xc0ffee);
          const baseCol = mix(palette.perimeter, { r: 0.55, g: 0.5, b: 0.45 }, 0.35);
          g.fillStyle = colorHex(baseCol);
          g.fillRect(0, 0, size, size);
          for (let x = 0; x < size; x += size / 16) {
            const t = (x % (size / 8)) / (size / 8);
            g.fillStyle = rgba(shade(baseCol, 0.72 + t * 0.55), 0.85);
            g.fillRect(x, 0, size / 32, size);
            g.fillStyle = rgba(shade(baseCol, 1.15 - t * 0.4), 0.5);
            g.fillRect(x + size / 32, 0, size / 32, size);
          }
          g.globalAlpha = 0.16;
          g.fillStyle = colorHex(shade(palette.groundAccent, 0.7));
          for (let i = 0; i < 26; i += 1) {
            g.fillRect(rand() * size, rand() * size, 2 + rand() * 5, 14 + rand() * 40);
          }
          g.globalAlpha = 1;
        }),
        roughness: 0.6,
        metalness: 0.45,
      });
    },
    bind({ theme, stage, add }) {
      const level = theme.level;
      if (!surroundCache.has(level)) {
        const { parts, mast } = surroundParts(level);
        surroundCache.set(level, { geometry: mergeParts(parts, { vertexColors: true }), mast });
      }
      const { geometry: propsGeometry, mast } = surroundCache.get(level);
      const propsMesh = new Mesh(
        propsGeometry,
        material("desert:props", { color: 0xffffff, vertexColors: true, roughness: 0.92, metalness: 0.02 }),
      );
      propsMesh.name = "desert:surround";
      propsMesh.castShadow = false;
      propsMesh.receiveShadow = false;
      add(propsMesh);
      const extensions = canalExtensionParts(stage.cells);
      if (extensions.length > 0) {
        const waterMesh = new Mesh(
          mergeParts(extensions.map((e) => ({
            geometry: box(e.sx, 0.08, e.sz),
            x: e.x,
            y: GROUND_TOP + 0.04,
            z: e.z,
          }))),
          material("desert:canal", {
            color: colorValue(theme.palette.water),
            roughness: 0.3,
            metalness: 0.1,
            transparent: true,
            opacity: 0.85,
          }),
        );
        waterMesh.name = "desert:canal";
        waterMesh.castShadow = false;
        waterMesh.receiveShadow = false;
        add(waterMesh);
      }
      beaconMaterial = new MeshStandardMaterial({
        color: 0x2a0805,
        emissive: 0xff3322,
        emissiveIntensity: 1.4,
        roughness: 0.5,
      });
      const beaconMesh = new Mesh(sphere(0.14, 8, 6), beaconMaterial);
      beaconMesh.name = "desert:beacon";
      beaconMesh.position.set(mast.x, mast.y, mast.z);
      beaconMesh.castShadow = false;
      beaconMesh.receiveShadow = false;
      add(beaconMesh);
      const bags = new Mesh(
        sandbagParts(),
        material("desert:bags", {
          map: sharedTexture("desert:bagtex", sandbagCanvas()),
          roughness: 0.95,
          metalness: 0,
        }),
      );
      bags.name = "desert:perimeter";
      bags.castShadow = true;
      bags.receiveShadow = false;
      add(bags);
      const waterCells = new Set();
      for (let r = 0; r < stage.cells.length; r += 1) {
        for (let c = 0; c < stage.cells[r].length; c += 1) {
          if (stage.cells[r][c] === "water") waterCells.add(`${c},${r}`);
        }
      }
      const crossings = canalCrossings(stage.cells).filter((c) => c.deck);
      const deckGeom = crossings.length > 0 ? bridgeGeometry(crossings, waterCells) : null;
      if (deckGeom) {
        const deckMesh = new Mesh(
          deckGeom,
          material("desert:wood", {
            map: sharedTexture("desert:woodtex", woodCanvas()),
            roughness: 0.85,
            metalness: 0,
          }),
        );
        deckMesh.name = "desert:bridge";
        deckMesh.castShadow = true;
        deckMesh.receiveShadow = true;
        add(deckMesh);
      }
    },
    update(dt) {
      if (!beaconMaterial) return false;
      clock += dt;
      beaconMaterial.emissiveIntensity = 0.7 + 0.7 * (0.5 + 0.5 * Math.sin(clock * 3.2));
      return true;
    },
    dispose() {
      beaconMaterial = null;
    },
  };
}
