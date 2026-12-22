import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { ARENA_VIEW } from "../../slice/tuning.mjs";
import { enter, leave, stow } from "../fx-park.mjs";
import { createBuilder, circleRing, toGeometry } from "./mesh-builder.mjs";

const W = ARENA_VIEW.world;
const FLAME = Object.freeze({ height: 1.3, tongues: 5, glow: Object.freeze([0.55, 0.16, 0.04]), core: Object.freeze([1, 0.62, 0.16]), tip: Object.freeze([1, 0.86, 0.4]) });

export function fireGeometry() {
  const g = createBuilder();
  g.fill(circleRing(0, 0, 1, 16), () => 0.03, FLAME.glow);
  for (let k = 0; k < FLAME.tongues; k += 1) {
    const a = (k / FLAME.tongues) * Math.PI;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const r = 0.55 + 0.12 * (k % 2);
    const h = FLAME.height * (0.7 + 0.3 * ((k * 7) % 3) / 2);
    g.tri([-c * r, 0.02, -s * r], [c * r, 0.02, s * r], [0, h, 0], FLAME.core, [s, 0, -c]);
    g.tri([-c * r, 0.02, -s * r], [c * r, 0.02, s * r], [0, h, 0], FLAME.core, [-s, 0, c]);
    g.tri([-c * r * 0.4, 0.3, -s * r * 0.4], [c * r * 0.4, 0.3, s * r * 0.4], [0, h * 1.12, 0], FLAME.tip, [s, 0, -c]);
    g.tri([-c * r * 0.4, 0.3, -s * r * 0.4], [c * r * 0.4, 0.3, s * r * 0.4], [0, h * 1.12, 0], FLAME.tip, [-s, 0, c]);
  }
  return toGeometry(g);
}

let geometry = null;
let material = null;

function fireMaterial() {
  material ??= new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: 0xff6a1a, emissiveIntensity: 2.2, transparent: true, opacity: 0.86, depthWrite: false, roughness: 0.9, metalness: 0 });
  return material;
}

export function createFirePool(scene, { lightPool = null, height = () => 0, cap = W.fires } = {}) {
  const slots = [];
  const byFire = new Map();
  const stats = { started: 0, ended: 0, dropped: 0, pulses: 0, peak: 0 };

  function slot() {
    const free = slots.find((entry) => entry.fire === null);
    if (free) return free;
    return slots.length < cap ? grow() : null;
  }

  function grow() {
    geometry ??= fireGeometry();
    const mesh = new Mesh(geometry, fireMaterial());
    mesh.name = `fx:arena:fire:${slots.length}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    const entry = { mesh, fire: null, x: 0, y: 0, base: 0, radius: 1, seed: slots.length };
    slots.push(entry);
    return entry;
  }

  function start(fire, time) {
    const entry = slot();
    if (!entry) {
      stats.dropped += 1;
      return;
    }
    entry.fire = fire.id;
    entry.x = fire.x;
    entry.y = fire.y;
    entry.base = height(fire.x, fire.y);
    entry.radius = fire.radius;
    entry.mesh.position.set(fire.x, entry.base, fire.y);
    entry.mesh.scale.set(fire.radius, 1, fire.radius);
    enter(scene, entry.mesh);
    byFire.set(fire.id, entry);
    stats.started += 1;
    const left = fire.until - time;
    if (lightPool && left > 0) {
      const p = W.firePulse;
      const id = lightPool.pulse({ x: fire.x, y: entry.base + 1, z: fire.y, color: [1, 0.5, 0.16], intensity: p.intensity, range: p.range, duration: left, priority: p.priority });
      if (id !== null && id !== undefined) stats.pulses += 1;
    }
  }

  function end(entry) {
    byFire.delete(entry.fire);
    entry.fire = null;
    leave(entry.mesh);
    stats.ended += 1;
  }

  return {
    prepare(count) {
      for (let k = 0; k < count; k += 1) stow(scene, grow().mesh);
    },
    sync(fires, time) {
      const live = new Set();
      for (const fire of fires) {
        live.add(fire.id);
        if (!byFire.has(fire.id)) start(fire, time);
      }
      for (const entry of [...byFire.values()]) if (!live.has(entry.fire)) end(entry);
      for (const entry of byFire.values()) {
        const k = 0.85 + 0.15 * Math.sin(time * W.fireFlicker + entry.seed * 1.7) + 0.08 * Math.sin(time * W.fireFlicker * 2.3 + entry.seed);
        entry.mesh.scale.set(entry.radius * (0.96 + 0.04 * k), k, entry.radius * (0.96 + 0.04 * k));
      }
      if (byFire.size > stats.peak) stats.peak = byFire.size;
      return byFire.size;
    },
    clear() {
      for (const entry of [...byFire.values()]) end(entry);
    },
    snapshot() {
      return { pool: slots.length, cap, live: byFire.size, ...stats };
    },
  };
}
