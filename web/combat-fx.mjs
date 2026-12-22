import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { createFxBatch } from "./fx-batch.mjs";
import { flatCardGeometry, uv2BoxGeometry } from "./fx-cards.mjs";

export const COMBAT_FX_CAP = Object.freeze({ box: 32, card: 16 });

export const COMBAT_FX_EVENT_TYPES = Object.freeze([
  "shot-fired",
  "shot-expired",
  "wall-hit",
  "tank-hit",
  "shots-collided",
  "armour-hit",
]);

const PRIORITY = Object.freeze({
  blocked: 2,
});

const MATERIAL_DEFS = {
  block: { color: 0xd6e6f5, emissive: 0x9dc4ea, emissiveIntensity: 2, roughness: 0.35 },
  ringPlayer: { color: 0xbfe0ff, emissive: 0x7fb8ff, emissiveIntensity: 2, transparent: true, opacity: 0.5, roughness: 0.4 },
  ringNeutral: { color: 0xffe2a0, emissive: 0xffc845, emissiveIntensity: 2, transparent: true, opacity: 0.5, roughness: 0.4 },
};

export function createCombatFx(scene, options = {}) {
  const groundTop = options.groundTop ?? 0;
  const shotAltitude = options.shotAltitude ?? groundTop + 0.55;
  const materials = new Map();
  const boxPool = [];
  const cardPool = [];
  const batches = new Map();
  const stats = { spawned: 0, dropped: 0, reclaimed: 0, peak: 0 };
  let live = 0;

  function material(name) {
    let cached = materials.get(name);
    if (!cached) {
      cached = new MeshStandardMaterial(MATERIAL_DEFS[name]);
      materials.set(name, cached);
      const box = name === "block";
      batches.set(cached, createFxBatch(scene, { name: `fx:combat:${name}`, geometry: box ? uv2BoxGeometry(1, 1, 1) : flatCardGeometry(1, 1), material: cached, cap: box ? COMBAT_FX_CAP.box : COMBAT_FX_CAP.card }));
    }
    return cached;
  }

  function flush() {
    for (const pool of [boxPool, cardPool]) for (const leaf of pool) if (leaf.active) batches.get(leaf.mesh.material).add(leaf.mesh);
    for (const batch of batches.values()) batch.flush();
  }

  function makeLeaf(pool, poolName, geometry) {
    const leaf = {
      mesh: null,
      geometry,
      tag: `fx:combat:${poolName}:${pool.length}`,
      active: false,
      priority: 0,
      kind: "",
      age: 0,
      life: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      g: 0,
      spinX: 0,
      spinY: 0,
      spinZ: 0,
      mode: "pop",
      s0: 0,
      s1: 1,
      fadeAt: 0.75,
      bx: 1,
      by: 1,
      bz: 1,
    };
    pool.push(leaf);
    return leaf;
  }

  function acquire(pool, geometry, priority) {
    let slot = null;
    for (const leaf of pool) {
      if (!leaf.active) {
        slot = leaf;
        break;
      }
    }
    if (!slot && pool.length < COMBAT_FX_CAP[pool === boxPool ? "box" : "card"]) {
      slot = makeLeaf(pool, pool === boxPool ? "box" : "card", geometry);
    }
    if (slot) return slot;
    let victim = null;
    for (const leaf of pool) {
      if (leaf.priority >= priority) continue;
      if (!victim || leaf.age > victim.age) victim = leaf;
    }
    if (victim) {
      stats.reclaimed += 1;
      release(victim);
      return victim;
    }
    stats.dropped += 1;
    return null;
  }

  function release(leaf) {
    leaf.active = false;
    live -= 1;
  }

  function spawn(poolName, spec) {
    const pool = poolName === "card" ? cardPool : boxPool;
    const geometry = poolName === "card" ? flatCardGeometry(1, 1) : uv2BoxGeometry(1, 1, 1);
    const leaf = acquire(pool, geometry, spec.priority ?? 1);
    if (!leaf) return false;
    if (!leaf.mesh) {
      leaf.mesh = new Mesh(geometry, material(spec.material));
      leaf.mesh.name = leaf.tag;
    } else if (leaf.mesh.material !== material(spec.material)) {
      leaf.mesh.material = material(spec.material);
    }
    leaf.active = true;
    leaf.kind = spec.kind ?? poolName;
    leaf.priority = spec.priority ?? 1;
    leaf.age = 0;
    leaf.life = spec.life ?? 0.3;
    leaf.vx = spec.vx ?? 0;
    leaf.vy = spec.vy ?? 0;
    leaf.vz = spec.vz ?? 0;
    leaf.g = spec.g ?? 0;
    leaf.spinX = spec.spinX ?? 0;
    leaf.spinY = spec.spinY ?? 0;
    leaf.spinZ = spec.spinZ ?? 0;
    leaf.mode = spec.mode ?? "pop";
    leaf.s0 = spec.s0 ?? 0.05;
    leaf.s1 = spec.s1 ?? 1;
    leaf.fadeAt = spec.fadeAt ?? 0.75;
    leaf.bx = spec.bx ?? 1;
    leaf.by = spec.by ?? 1;
    leaf.bz = spec.bz ?? 1;
    leaf.mesh.position.set(spec.x, spec.y, spec.z);
    leaf.mesh.rotation.set(spec.rx ?? 0, spec.ry ?? 0, spec.rz ?? 0);
    stats.spawned += 1;
    live += 1;
    if (live > stats.peak) stats.peak = live;
    return true;
  }

  function scaleAt(leaf) {
    const t = leaf.age / leaf.life;
    if (leaf.mode === "grow") return leaf.s0 + (leaf.s1 - leaf.s0) * t;
    if (leaf.mode === "hold") {
      return leaf.s1 * (t < leaf.fadeAt ? 1 : Math.max(0, 1 - (t - leaf.fadeAt) / (1 - leaf.fadeAt)));
    }
    return leaf.s0 + (leaf.s1 - leaf.s0) * Math.sin(Math.PI * Math.min(1, t));
  }

  function blockedHit(x, z, shield = false) {
    spawn("box", {
      kind: "blocked",
      priority: PRIORITY.blocked,
      material: "block",
      x,
      y: shotAltitude,
      z,
      bx: 0.5,
      by: 0.5,
      bz: 0.5,
      s1: 1,
      life: 0.15,
      mode: "pop",
    });
    spawn("card", {
      kind: "blockedRing",
      priority: PRIORITY.blocked,
      material: shield ? "ringPlayer" : "ringNeutral",
      x,
      y: groundTop + 0.05,
      z,
      s0: 0.4,
      s1: shield ? 1.8 : 1.2,
      life: 0.25,
      mode: "grow",
    });
  }

  function isPlayerLethal(event) {
    return event.type === "player-destroyed" || event.target === "player" || (event.faction === "player" && event.friend !== true);
  }

  function handleEvents(events) {
    let dirty = false;
    for (const event of events) {
      if (event.type === "tank-hit" && event.blocked === true) {
        blockedHit(event.x, event.y, isPlayerLethal(event));
        dirty = true;
      } else if (event.type === "armour-hit" && event.multiplier === 0) {
        blockedHit(event.x, event.y, false);
        dirty = true;
      }
    }
    return dirty;
  }

  function update(dt) {
    let dirty = false;
    for (const pool of [boxPool, cardPool]) {
      for (const leaf of pool) {
        if (!leaf.active) continue;
        dirty = true;
        leaf.age += dt;
        if (leaf.age >= leaf.life) {
          release(leaf);
          continue;
        }
        leaf.vy += leaf.g * dt;
        const mesh = leaf.mesh;
        mesh.position.x += leaf.vx * dt;
        mesh.position.y += leaf.vy * dt;
        mesh.position.z += leaf.vz * dt;
        if (mesh.position.y < groundTop + 0.02 && leaf.g !== 0) {
          mesh.position.y = groundTop + 0.02;
          leaf.vy = 0;
          leaf.vx = 0;
          leaf.vz = 0;
          leaf.g = 0;
        }
        mesh.rotation.x += leaf.spinX * dt;
        mesh.rotation.y += leaf.spinY * dt;
        mesh.rotation.z += leaf.spinZ * dt;
        const s = Math.max(0.001, scaleAt(leaf));
        mesh.scale.set(leaf.bx * s, leaf.by * s, leaf.bz * s);
      }
    }
    flush();
    return dirty;
  }

  function clear() {
    for (const pool of [boxPool, cardPool]) {
      for (const leaf of pool) {
        leaf.mesh = null;
        leaf.active = false;
      }
      pool.length = 0;
    }
    live = 0;
    flush();
  }

  for (const name of Object.keys(MATERIAL_DEFS)) material(name);

  function snapshot() {
    let liveBox = 0;
    let liveCard = 0;
    for (const leaf of boxPool) if (leaf.active) liveBox += 1;
    for (const leaf of cardPool) if (leaf.active) liveCard += 1;
    return {
      cap: { ...COMBAT_FX_CAP },
      pool: { box: boxPool.length, card: cardPool.length },
      live: { box: liveBox, card: liveCard, total: live },
      spawned: stats.spawned,
      dropped: stats.dropped,
      reclaimed: stats.reclaimed,
      peak: stats.peak,
      materials: materials.size,
    };
  }

  return { handleEvents, update, clear, snapshot };
}
