import { InstancedMesh, Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { createWorld, heightAt } from "../../slice/kinematics.mjs";
import { ARENA, ARENA_VIEW } from "../../slice/tuning.mjs";
import { uv2BoxGeometry } from "../fx-cards.mjs";
import { createBuilder, toGeometry } from "./mesh-builder.mjs";

export const CHUNK_STATES = Object.freeze(["whole", "cracked", "rubble"]);

export const MASONRY_LOOK = Object.freeze({
  whole: Object.freeze({ color: Object.freeze([0.72, 0.34, 0.22]), height: 1 }),
  cracked: Object.freeze({ color: Object.freeze([0.56, 0.28, 0.2]), height: 0.8 }),
  rubble: Object.freeze({ color: Object.freeze([0.42, 0.33, 0.27]), height: 0.25 }),
  overlap: 0.06,
  park: -60,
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
  const h = box.height * look.height;
  const c = Math.cos(box.yaw);
  const s = Math.sin(box.yaw);
  out[0] = c * box.length; out[1] = 0; out[2] = -s * box.length; out[3] = 0;
  out[4] = 0; out[5] = h; out[6] = 0; out[7] = 0;
  out[8] = s * box.width; out[9] = 0; out[10] = c * box.width; out[11] = 0;
  out[12] = box.x; out[13] = box.base + h / 2; out[14] = box.y; out[15] = 1;
  return out;
}

export function parkedMatrix(out = new Array(16)) {
  out.fill(0);
  out[0] = 1; out[5] = 1; out[10] = 1; out[15] = 1;
  out[13] = MASONRY_LOOK.park;
  return out;
}

const materials = new Map();

function masonryMaterial(state, vertexColors) {
  const key = `${state}:${vertexColors}`;
  if (!materials.has(key)) {
    const [r, g, b] = MASONRY_LOOK[state].color;
    const color = vertexColors ? 0xffffff : (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
    materials.set(key, new MeshStandardMaterial({ color, vertexColors, roughness: 0.88, metalness: 0 }));
  }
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
      const mesh = new Mesh(toGeometry(g), masonryMaterial(state, true));
      mesh.name = `arena:run:${run.run}:${state}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      meshes.push(mesh);
    }
  }
  return meshes;
}

export function createInstancedMasonry(arena, states) {
  const boxes = chunkBoxes(arena);
  const count = boxes.length;
  const scratch = new Array(16);
  const meshes = CHUNK_STATES.map((state) => {
    const mesh = new InstancedMesh(uv2BoxGeometry(1, 1, 1), masonryMaterial(state, false), count);
    mesh.name = `arena:masonry:${state}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  });
  const current = boxes.map((box) => states[box.id] ?? "whole");
  for (const box of boxes) {
    CHUNK_STATES.forEach((state, k) => {
      meshes[k].setMatrixAt(box.id, state === current[box.id] ? chunkMatrix(box, state, scratch) : parkedMatrix(scratch));
    });
  }
  return {
    meshes,
    boxes,
    count,
    nudge(ids, t) {
      for (const id of ids) {
        const box = boxes[id];
        const state = current[id];
        const m = chunkMatrix(box, state, scratch);
        m[13] += 0.06 * Math.sin(t * 9 + id);
        meshes[CHUNK_STATES.indexOf(state)].setMatrixAt(id, m);
      }
      return ids.length;
    },
  };
}
