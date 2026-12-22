import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { createWorld, heightAt } from "../../slice/kinematics.mjs";
import { BURN } from "../../slice/tuning.mjs";
import { enter, leave, shown } from "../fx-park.mjs";
import { createBuilder, shapeCentre, shapeRing, toGeometry } from "./mesh-builder.mjs";

export const COVER_LOOK = Object.freeze({
  clothA: Object.freeze([0.82, 0.28, 0.18]),
  clothB: Object.freeze([0.9, 0.78, 0.55]),
  edge: Object.freeze([0.48, 0.12, 0.1]),
});

const MATERIAL_DEFS = Object.freeze({
  awning: { color: 0xffffff, roughness: 0.86, metalness: 0 },
  burning: { color: 0xffb08a, emissive: 0xff4a12, emissiveIntensity: 1.5, roughness: 0.8, metalness: 0 },
  charred: { color: 0x30261f, emissive: 0x521500, emissiveIntensity: 0.25, roughness: 0.95, metalness: 0 },
});

const materials = new Map();

export function coverMaterial(name) {
  if (!materials.has(name)) materials.set(name, new MeshStandardMaterial({ vertexColors: true, ...MATERIAL_DEFS[name] }));
  return materials.get(name);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clothGeometry(cover) {
  const [cx, cy] = shapeCentre(cover.shape);
  const ring = shapeRing(cover.shape, 16).map(([x, y]) => [x - cx, y - cy]);
  let radius = 0;
  for (const [x, y] of ring) radius = Math.max(radius, Math.hypot(x, y));
  const first = ring[0] ?? [1, 0];
  const second = ring[1] ?? [0, 1];
  const ex = second[0] - first[0];
  const ey = second[1] - first[1];
  const el = Math.hypot(ex, ey) || 1;
  const ux = ex / el;
  const uy = ey / el;
  const heightOf = (x, y) => 2.76 - 0.16 * clamp01(Math.hypot(x, y) / Math.max(radius, 0.001));
  const colorOf = (x, y) => {
    const along = x * ux + y * uy;
    return Math.floor((along + 100) / 0.58) % 2 === 0 ? COVER_LOOK.clothA : COVER_LOOK.clothB;
  };
  const g = createBuilder();
  const nx = -uy;
  const ny = ux;
  const uv = ring.map(([x, y]) => [x * ux + y * uy, x * nx + y * ny]);
  const us = uv.map(([u]) => u);
  const vs = uv.map(([, v]) => v);
  const u0 = Math.min(...us);
  const u1 = Math.max(...us);
  const v0 = Math.min(...vs);
  const v1 = Math.max(...vs);
  const striped = cover.shape.polygon && u1 - u0 > 0.2 && v1 - v0 > 0.2;
  if (striped) {
    const stripes = Math.max(2, Math.ceil((u1 - u0) / 0.58));
    const point = (u, v) => [u * ux + v * nx, u * uy + v * ny];
    for (let k = 0; k < stripes; k += 1) {
      const a = u0 + ((u1 - u0) * k) / stripes;
      const b = u0 + ((u1 - u0) * (k + 1)) / stripes;
      const q = [point(a, v0), point(a, v1), point(b, v1), point(b, v0)].map(([x, y]) => [x, heightOf(x, y), y]);
      g.quad(q[0], q[1], q[2], q[3], k % 2 === 0 ? COVER_LOOK.clothA : COVER_LOOK.clothB, [0, 1, 0]);
    }
  } else g.fill(ring, heightOf, COVER_LOOK.clothA, colorOf);
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const ha = heightOf(...a);
    const hb = heightOf(...b);
    g.wall(a, b, ha - 0.22, ha, hb - 0.22, hb, COVER_LOOK.edge);
  }
  return { geometry: toGeometry(g), cx, cy };
}

function setMaterial(entry, name) {
  if (entry.material === name) return false;
  entry.material = name;
  entry.mesh.material = coverMaterial(name);
  entry.writes += 1;
  return true;
}

export function createCoverViews(scene, arena) {
  const world = createWorld(arena);
  const entries = [];
  for (const cover of arena.cover) {
    if (cover.kind !== "awning") continue;
    const built = clothGeometry(cover);
    const mesh = new Mesh(built.geometry, coverMaterial("awning"));
    mesh.name = `arena:cover:${cover.id}:awning`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(built.cx, heightAt(world, built.cx, built.cy), built.cy);
    entries.push({ cover, mesh, cx: built.cx, cy: built.cy, material: "awning", state: "intact", writes: 0 });
  }
  const byId = new Map(entries.map((entry) => [entry.cover.id, entry]));
  let writes = 0;
  function show(entry) {
    if (enter(scene, entry.mesh)) entry.writes += 1;
  }
  function hide(entry) {
    if (leave(entry.mesh)) entry.writes += 1;
  }
  return {
    entries,
    meshes: entries.map((entry) => entry.mesh),
    sync(coverStates = [], time = 0) {
      let changed = 0;
      for (const s of coverStates) {
        const entry = byId.get(s.id);
        if (!entry) continue;
        entry.state = s.state;
        if (s.state === "burned") {
          changed += setMaterial(entry, "charred") ? 1 : 0;
          hide(entry);
          continue;
        }
        show(entry);
        if (s.state === "burning") {
          changed += setMaterial(entry, "burning") ? 1 : 0;
          const k = clamp01((s.t ?? 0) / BURN.awning.time);
          const width = 1 - 0.22 * k;
          entry.mesh.scale.set(width, 1 - 0.72 * k, width);
          entry.mesh.rotation.z = 0.08 * k * Math.sin(time * 31);
        } else {
          changed += setMaterial(entry, "awning") ? 1 : 0;
          entry.mesh.scale.set(1, 1, 1);
          entry.mesh.rotation.z = 0;
        }
      }
      writes += changed;
      return changed;
    },
    reset() {
      for (const entry of entries) {
        setMaterial(entry, "awning");
        entry.state = "intact";
        entry.mesh.scale.set(1, 1, 1);
        entry.mesh.rotation.z = 0;
        show(entry);
      }
    },
    snapshot() {
      return {
        covers: entries.length,
        shown: entries.filter((entry) => shown(entry.mesh)).length,
        writes,
        states: entries.map((entry) => ({ id: entry.cover.id, kind: entry.cover.kind, state: entry.state, material: entry.material })),
      };
    },
  };
}
