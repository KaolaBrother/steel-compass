import { BufferAttribute, BufferGeometry, InstancedMesh, Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { createWorld, heightAt } from "../../slice/kinematics.mjs";
import { ARENA, ARENA_VIEW } from "../../slice/tuning.mjs";
import { detailMean } from "./detail-patterns.mjs";
import { createBuilder, toGeometry } from "./mesh-builder.mjs";
import { FORMS } from "./solid-forms.mjs";
import { BRICK, WORLD_DETAIL, worldUv } from "./world-detail.mjs";
import { brickMaterial } from "./world-mesh.mjs";

export const CHUNK_STATES = Object.freeze(["whole", "cracked", "rubble"]);

export const MASONRY_LOOK = Object.freeze({
  whole: Object.freeze({ color: BRICK.color, height: 1 }),
  cracked: Object.freeze({ color: Object.freeze([0.56, 0.28, 0.2]), height: 0.8 }),
  rubble: Object.freeze({ color: Object.freeze([0.42, 0.33, 0.27]), height: 0.25 }),
  overlap: 0.06,
  park: -60,
  hidden: 0.001,
  detail: WORLD_DETAIL.layers.masonry,
  tile: BRICK.tile,
  length: 2,
  cap: BRICK.cap,
  foot: 0.56,
  footHeight: 1.2,
});

export function chunkBoxes(arena) {
  const world = createWorld(arena);
  const width = ARENA.wallRadius.masonry * 2;
  return arena.chunks.map((chunk) => {
    const run = arena.view.runs.find((r) => r.chunks.includes(chunk.id));
    const [ax, ay] = chunk.a;
    const [bx, by] = chunk.b;
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy) + MASONRY_LOOK.overlap;
    const cx = (ax + bx) / 2;
    const cy = (ay + by) / 2;
    return {
      id: chunk.id,
      run: chunk.run,
      x: cx,
      y: cy,
      base: heightAt(world, cx, cy),
      length,
      width,
      height: ARENA_VIEW.heights[run?.height ?? "full"],
      yaw: Math.atan2(-dy, dx),
    };
  });
}

export function chunkMatrix(box, state, out = new Array(16)) {
  const look = MASONRY_LOOK[state];
  const rubble = state === "rubble";
  const h = rubble ? ARENA_VIEW.heights.low * ARENA_VIEW.world.rubble.height : box.height * look.height;
  const w = rubble ? box.width * ARENA_VIEW.world.rubble.spread : box.width;
  const c = Math.cos(box.yaw);
  const s = Math.sin(box.yaw);
  out[0] = c * box.length; out[1] = 0; out[2] = -s * box.length; out[3] = 0;
  out[4] = 0; out[5] = h; out[6] = 0; out[7] = 0;
  out[8] = s * w; out[9] = 0; out[10] = c * w; out[11] = 0;
  out[12] = box.x; out[13] = box.base + h / 2; out[14] = box.y; out[15] = 1;
  return out;
}

export function tippedMatrix(box, state, [dx, dy], angle, out = new Array(16)) {
  const m = chunkMatrix(box, state, out);
  const side = m[8] * dx + m[10] * dy < 0 ? -1 : 1;
  const w = side * Math.hypot(m[8], m[10]);
  const h = m[5];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  m[4] = h * s * dx; m[5] = h * c; m[6] = h * s * dy;
  m[8] = w * c * dx; m[9] = -w * s; m[10] = w * c * dy;
  const edge = Math.abs(w) / 2;
  m[12] = box.x + dx * edge + (m[4] - side * m[8]) / 2;
  m[13] = box.base + (m[5] - side * m[9]) / 2;
  m[14] = box.y + dy * edge + (m[6] - side * m[10]) / 2;
  return m;
}

export function hiddenMatrix(box, out = new Array(16)) {
  out.fill(0);
  out[0] = MASONRY_LOOK.hidden; out[5] = MASONRY_LOOK.hidden; out[10] = MASONRY_LOOK.hidden; out[15] = 1;
  out[12] = box.x; out[13] = box.base; out[14] = box.y;
  return out;
}

export function instanceShown(matrix) {
  return Math.hypot(matrix[0], matrix[1], matrix[2]) > MASONRY_LOOK.hidden * 10;
}

const materials = new Map();

function runMaterial(state) {
  const key = `${state}:run`;
  if (!materials.has(key)) materials.set(key, new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.88, metalness: 0 }));
  return materials.get(key);
}

export function runMeshes(arena, states) {
  const boxes = chunkBoxes(arena);
  const meshes = [];
  for (const run of arena.view.runs) {
    for (const state of CHUNK_STATES) {
      const g = createBuilder();
      for (const id of run.chunks) {
        if ((states[id] ?? "whole") !== state) continue;
        const box = boxes[id];
        const h = box.height * MASONRY_LOOK[state].height;
        g.box(box.x, box.base, box.y, box.length, h, box.width, box.yaw, MASONRY_LOOK[state].color);
      }
      if (g.vertexCount === 0) continue;
      const mesh = new Mesh(toGeometry(g), runMaterial(state));
      mesh.name = `arena:run:${run.run}:${state}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      meshes.push(mesh);
    }
  }
  return meshes;
}

const PLAIN = Object.freeze([1, 1, 1]);
const STONE = FORMS.brick.stone;

const UNIT_PIECES = Object.freeze({
  whole: Object.freeze([
    [-0.5, -0.5, -0.46, 1, 0.92, 0.92, 0],
    [-0.5, -0.5, -0.5, 1, 0.1, 1, 0],
    [-0.485, 0.42, -0.5, 0.47, 0.08, 1, 0, STONE],
    [0.015, 0.42, -0.5, 0.47, 0.08, 1, 0, STONE],
  ]),
  cracked: Object.freeze([
    [-0.5, -0.5, -0.46, 0.47, 0.9, 0.92, 0],
    [-0.01, -0.5, -0.46, 0.51, 0.84, 0.92, 0],
    [-0.5, -0.5, -0.5, 1, 0.1, 1, 0],
    [-0.485, 0.4, -0.5, 0.36, 0.1, 1, 0, STONE],
    [0.05, 0.34, -0.42, 0.3, 0.1, 0.62, 0.35, STONE],
  ]),
  rubble: Object.freeze([
    [-0.5, -0.5, -0.5, 1, 0.38, 1, 0],
    [-0.42, -0.12, -0.34, 0.36, 0.5, 0.42, 0.4],
    [-0.02, -0.12, -0.18, 0.4, 0.62, 0.38, -0.3],
    [0.22, -0.12, -0.42, 0.26, 0.36, 0.3, 0.9],
    [-0.3, -0.12, 0.12, 0.3, 0.32, 0.3, -0.7],
    [0.18, -0.12, 0.1, 0.28, 0.44, 0.34, 0.2],
  ]),
});

export function chunkMetres(state) {
  const rubble = state === "rubble";
  return [
    MASONRY_LOOK.length,
    rubble ? ARENA_VIEW.heights.low * ARENA_VIEW.world.rubble.height : ARENA_VIEW.heights.full * MASONRY_LOOK[state].height,
    ARENA.wallRadius.masonry * 2 * (rubble ? ARENA_VIEW.world.rubble.spread : 1),
  ];
}

export function chunkGeometry(state) {
  const g = createBuilder();
  for (const [x, y, z, sx, sy, sz, yaw, tint] of UNIT_PIECES[state]) g.box(x + sx / 2, y, z + sz / 2, sx, sy, sz, yaw, tint ?? PLAIN);
  const { positions, normals, colors: tints } = g.arrays();
  const count = positions.length / 3;
  const [length, height, width] = chunkMetres(state);
  const metres = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const gain = 1 / detailMean(MASONRY_LOOK.detail);
  const rise = Math.min(MASONRY_LOOK.footHeight, height);
  for (let i = 0; i < count; i += 1) {
    const up = (positions[i * 3 + 1] + 0.5) * height;
    metres[i * 3] = positions[i * 3] * length;
    metres[i * 3 + 1] = up;
    metres[i * 3 + 2] = positions[i * 3 + 2] * width;
    const t = Math.min(1, Math.max(0, up / rise));
    const side = MASONRY_LOOK.foot + (1 - MASONRY_LOOK.foot) * t * t * (3 - 2 * t);
    const shade = (normals[i * 3 + 1] >= 0.6 ? MASONRY_LOOK.cap : side) * gain;
    for (let k = 0; k < 3; k += 1) colors[i * 3 + k] = shade * tints[i * 3 + k];
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(worldUv(metres, normals, MASONRY_LOOK.tile), 2));
  geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(count * 2), 2));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  const indices = new Uint16Array(count);
  for (let i = 0; i < count; i += 1) indices[i] = i;
  geometry.setIndex(new BufferAttribute(indices, 1));
  return geometry;
}

export function createInstancedMasonry(arena, states) {
  const boxes = chunkBoxes(arena);
  const count = boxes.length;
  const scratch = new Array(16);
  const meshes = CHUNK_STATES.map((state) => {
    const mesh = new InstancedMesh(chunkGeometry(state), brickMaterial(MASONRY_LOOK[state].color), count);
    mesh.name = `arena:masonry:${state}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  });
  const current = boxes.map((box) => states[box.id] ?? "whole");
  for (const box of boxes) {
    CHUNK_STATES.forEach((state, k) => {
      meshes[k].setMatrixAt(box.id, state === current[box.id] ? chunkMatrix(box, state, scratch) : hiddenMatrix(box, scratch));
    });
  }
  let moves = 0;
  const tipped = new Set();
  function set(id, state) {
    const was = current[id];
    if (was === state || !boxes[id]) return false;
    const from = CHUNK_STATES.indexOf(was);
    const to = CHUNK_STATES.indexOf(state);
    if (from >= 0) meshes[from].setMatrixAt(id, hiddenMatrix(boxes[id], scratch));
    if (to >= 0) meshes[to].setMatrixAt(id, chunkMatrix(boxes[id], state, scratch));
    current[id] = state;
    tipped.delete(id);
    moves += 1;
    return true;
  }
  return {
    meshes,
    boxes,
    count,
    set,
    sync(chunks) {
      let changed = 0;
      for (const chunk of chunks) if (set(chunk.id, chunk.state)) changed += 1;
      return changed;
    },
    tip(id, dir, angle) {
      const k = CHUNK_STATES.indexOf(current[id]);
      if (k < 0 || (angle === 0 && !tipped.has(id))) return false;
      meshes[k].setMatrixAt(id, tippedMatrix(boxes[id], current[id], dir, angle, scratch));
      if (angle === 0) tipped.delete(id);
      else tipped.add(id);
      return true;
    },
    stateOf(id) {
      return current[id];
    },
    shown() {
      const out = { whole: 0, cracked: 0, rubble: 0, cleared: 0 };
      for (const state of current) out[state] = (out[state] ?? 0) + 1;
      return out;
    },
    get moves() {
      return moves;
    },
    nudge(ids, t) {
      for (const id of ids) {
        const box = boxes[id];
        const state = current[id];
        const k = CHUNK_STATES.indexOf(state);
        if (k < 0) continue;
        const m = chunkMatrix(box, state, scratch);
        m[13] += 0.06 * Math.sin(t * 9 + id);
        meshes[k].setMatrixAt(id, m);
      }
      return ids.length;
    },
  };
}
