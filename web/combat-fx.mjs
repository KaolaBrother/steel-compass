import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { DIRECTIONS } from "../slice/game-slice.mjs";
import { flatCardGeometry, uv2BoxGeometry } from "./fx-cards.mjs";

export const COMBAT_FX_CAP = Object.freeze({ box: 32, card: 16 });

export const COMBAT_FX_EVENT_TYPES = Object.freeze([
  "shot-fired",
  "enemy-shot-fired",
  "shot-expired",
  "brick-hit",
  "wall-hit",
  "wall-destroyed",
  "tank-hit",
  "shots-collided",
  "tank-destroyed",
  "enemy-destroyed",
  "player-destroyed",
  "boss-destroyed",
]);

const PRIORITY = Object.freeze({
  tracer: 1,
  missPuff: 1,
  muzzle: 2,
  chip: 2,
  spark: 2,
  blocked: 2,
  smoke: 2,
  debris: 3,
  intercept: 3,
  ring: 4,
  core: 5,
});

const LETHAL_TYPES = new Set([
  "tank-destroyed",
  "enemy-destroyed",
  "player-destroyed",
  "boss-destroyed",
]);

const LETHAL_RANK = {
  "player-destroyed": 0,
  "boss-destroyed": 1,
  "tank-destroyed": 2,
  "enemy-destroyed": 3,
};

const LETHAL_DEDUPE_RADIUS = 1.8;

const MATERIAL_DEFS = {
  muzzlePlayer: { color: 0xfff3d0, emissive: 0xffc845, emissiveIntensity: 3, roughness: 0.35 },
  muzzleEnemy: { color: 0xffd9b0, emissive: 0xff7438, emissiveIntensity: 3, roughness: 0.35 },
  tracer: { color: 0xffe9a8, emissive: 0xffb52e, emissiveIntensity: 2.5, roughness: 0.3 },
  spark: { color: 0xfff6d8, emissive: 0xffe27a, emissiveIntensity: 3.5, roughness: 0.25 },
  block: { color: 0xd6e6f5, emissive: 0x9dc4ea, emissiveIntensity: 2, roughness: 0.35 },
  flash: { color: 0xffffff, emissive: 0xfff3c0, emissiveIntensity: 4, roughness: 0.2 },
  brick: { color: 0xa85a24, roughness: 0.85 },
  debris: { color: 0x55504a, roughness: 0.9 },
  coreEnemy: { color: 0xffb066, emissive: 0xff5a00, emissiveIntensity: 4, roughness: 0.3 },
  corePlayer: { color: 0xeaf6ff, emissive: 0x9fd4ff, emissiveIntensity: 4, roughness: 0.3 },
  ringEnemy: { color: 0xff9a4d, emissive: 0xff6a1a, emissiveIntensity: 2, transparent: true, opacity: 0.55, roughness: 0.4 },
  ringPlayer: { color: 0xbfe0ff, emissive: 0x7fb8ff, emissiveIntensity: 2, transparent: true, opacity: 0.5, roughness: 0.4 },
  ringNeutral: { color: 0xffe2a0, emissive: 0xffc845, emissiveIntensity: 2, transparent: true, opacity: 0.5, roughness: 0.4 },
  smoke: { color: 0x3c3c3c, transparent: true, opacity: 0.45, roughness: 1 },
  smokePlayer: { color: 0x8a97a6, transparent: true, opacity: 0.4, roughness: 1 },
  puff: { color: 0x9a9a9a, transparent: true, opacity: 0.35, roughness: 1 },
};

function directionOf(event) {
  const raw = event.direction;
  if (typeof raw === "string") return DIRECTIONS[raw] ?? null;
  if (raw && typeof raw.x === "number" && typeof raw.y === "number") {
    const length = Math.hypot(raw.x, raw.y);
    if (length > 0) return { x: raw.x / length, y: raw.y / length };
  }
  return null;
}

export function createCombatFx(scene, options = {}) {
  const groundTop = options.groundTop ?? 0;
  const shotAltitude = options.shotAltitude ?? groundTop + 0.55;
  const materials = new Map();
  const boxPool = [];
  const cardPool = [];
  const stats = { spawned: 0, dropped: 0, reclaimed: 0, peak: 0 };
  let live = 0;
  let seed = 0x9e3779b9;

  function material(name) {
    let cached = materials.get(name);
    if (!cached) {
      cached = new MeshStandardMaterial(MATERIAL_DEFS[name]);
      materials.set(name, cached);
    }
    return cached;
  }

  function nextRand() {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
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
    if (leaf.mesh) leaf.mesh.visible = false;
  }

  function spawn(poolName, spec) {
    const pool = poolName === "card" ? cardPool : boxPool;
    const geometry = poolName === "card" ? flatCardGeometry(1, 1) : uv2BoxGeometry(1, 1, 1);
    const leaf = acquire(pool, geometry, spec.priority ?? 1);
    if (!leaf) return false;
    if (!leaf.mesh) {
      leaf.mesh = new Mesh(geometry, material(spec.material));
      leaf.mesh.name = leaf.tag;
      scene.add(leaf.mesh);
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
    leaf.mesh.visible = true;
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

  function muzzleFire(x, z, dir, enemy) {
    spawn("box", {
      kind: "muzzle",
      priority: PRIORITY.muzzle,
      material: enemy ? "muzzleEnemy" : "muzzlePlayer",
      x,
      y: shotAltitude,
      z,
      bx: 0.55,
      by: 0.55,
      bz: 0.55,
      s1: 1,
      life: 0.1,
      mode: "pop",
    });
    spawn("box", {
      kind: "tracer",
      priority: PRIORITY.tracer,
      material: "tracer",
      x: x + dir.x * 0.7,
      y: shotAltitude,
      z: z + dir.y * 0.7,
      bx: 0.14,
      by: 0.14,
      bz: 1.9,
      ry: Math.atan2(dir.x, dir.y),
      vx: dir.x * 14,
      vz: dir.y * 14,
      s1: 1,
      life: 0.13,
      mode: "pop",
    });
  }

  function brickChips(x, z, strong = false) {
    const count = strong ? 7 : 5;
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + nextRand() * 0.8;
      const speed = 2.4 + nextRand() * 2;
      spawn("box", {
        kind: "chip",
        priority: PRIORITY.chip,
        material: "brick",
        x: x + Math.cos(angle) * 0.3,
        y: shotAltitude - 0.15,
        z: z + Math.sin(angle) * 0.3,
        bx: 0.22,
        by: 0.18,
        bz: 0.14,
        vx: Math.cos(angle) * speed,
        vy: 2 + nextRand() * 1.5,
        vz: Math.sin(angle) * speed,
        g: -9,
        spinX: 6,
        spinY: 5,
        s1: 1,
        life: 0.45,
        mode: "hold",
        fadeAt: 0.7,
      });
    }
  }

  function steelSparks(x, z) {
    spawn("box", {
      kind: "flash",
      priority: PRIORITY.spark,
      material: "flash",
      x,
      y: shotAltitude,
      z,
      bx: 0.5,
      by: 0.5,
      bz: 0.5,
      s1: 1,
      life: 0.14,
      mode: "pop",
    });
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * Math.PI * 2 + nextRand() * 0.7;
      spawn("box", {
        kind: "spark",
        priority: PRIORITY.spark,
        material: "spark",
        x,
        y: shotAltitude,
        z,
        bx: 0.08,
        by: 0.08,
        bz: 0.7,
        ry: Math.atan2(Math.cos(angle), Math.sin(angle)),
        vx: Math.cos(angle) * 5.5,
        vy: 1 + nextRand() * 2,
        vz: Math.sin(angle) * 5.5,
        g: -6,
        s1: 1,
        life: 0.22,
        mode: "pop",
      });
    }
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

  function interceptFlash(x, z) {
    spawn("box", {
      kind: "intercept",
      priority: PRIORITY.intercept,
      material: "flash",
      x,
      y: shotAltitude,
      z,
      bx: 1.3,
      by: 1.3,
      bz: 1.3,
      s1: 1,
      life: 0.18,
      mode: "pop",
    });
    spawn("card", {
      kind: "interceptRing",
      priority: PRIORITY.intercept,
      material: "ringNeutral",
      x,
      y: groundTop + 0.05,
      z,
      s0: 0.3,
      s1: 2.6,
      life: 0.3,
      mode: "grow",
    });
  }

  function hitSpark(x, z) {
    spawn("box", {
      kind: "spark",
      priority: PRIORITY.spark,
      material: "spark",
      x,
      y: shotAltitude,
      z,
      bx: 0.7,
      by: 0.7,
      bz: 0.7,
      s1: 1,
      life: 0.16,
      mode: "pop",
    });
    for (let i = 0; i < 3; i += 1) {
      const angle = nextRand() * Math.PI * 2;
      spawn("box", {
        kind: "spark",
        priority: PRIORITY.spark,
        material: "spark",
        x,
        y: shotAltitude,
        z,
        bx: 0.07,
        by: 0.07,
        bz: 0.6,
        ry: Math.atan2(Math.cos(angle), Math.sin(angle)),
        vx: Math.cos(angle) * 4.5,
        vy: 1.5 + nextRand(),
        vz: Math.sin(angle) * 4.5,
        g: -7,
        s1: 1,
        life: 0.2,
        mode: "pop",
      });
    }
  }

  function missPuff(x, z) {
    for (let i = 0; i < 2; i += 1) {
      spawn("card", {
        kind: "missPuff",
        priority: PRIORITY.missPuff,
        material: "puff",
        x: x + (nextRand() - 0.5) * 0.4,
        y: shotAltitude - 0.2,
        z: z + (nextRand() - 0.5) * 0.4,
        vy: 1.2 + nextRand() * 0.6,
        s0: 0.3,
        s1: 1.1,
        life: 0.5,
        mode: "grow",
      });
    }
  }

  function lethalBurst(x, z, playerVariant, big = false) {
    const scale = big ? 1.5 : 1;
    const core = playerVariant ? "corePlayer" : "coreEnemy";
    const ring = playerVariant ? "ringPlayer" : "ringEnemy";
    const smoke = playerVariant ? "smokePlayer" : "smoke";
    spawn("box", {
      kind: "lethalCore",
      priority: PRIORITY.core,
      material: core,
      x,
      y: shotAltitude,
      z,
      bx: 1.3 * scale,
      by: 1.3 * scale,
      bz: 1.3 * scale,
      s1: 1,
      life: 0.24,
      mode: "pop",
    });
    spawn("card", {
      kind: "lethalRing",
      priority: PRIORITY.ring,
      material: ring,
      x,
      y: groundTop + 0.04,
      z,
      s0: 0.5,
      s1: 3.6 * scale,
      life: 0.55,
      mode: "grow",
    });
    if (playerVariant) {
      for (let i = 0; i < 4; i += 1) {
        const angle = (i / 4) * Math.PI * 2 + nextRand() * 0.5;
        spawn("box", {
          kind: "spark",
          priority: PRIORITY.debris,
          material: "spark",
          x,
          y: shotAltitude,
          z,
          bx: 0.09,
          by: 0.09,
          bz: 0.9,
          ry: Math.atan2(Math.cos(angle), Math.sin(angle)),
          vx: Math.cos(angle) * 5,
          vy: 3 + nextRand() * 2,
          vz: Math.sin(angle) * 5,
          g: -8,
          s1: 1,
          life: 0.4,
          mode: "hold",
          fadeAt: 0.6,
        });
      }
    } else {
      for (let i = 0; i < 6; i += 1) {
        const angle = (i / 6) * Math.PI * 2 + nextRand() * 0.7;
        const speed = 2.8 + nextRand() * 2;
        spawn("box", {
          kind: "debris",
          priority: PRIORITY.debris,
          material: "debris",
          x: x + Math.cos(angle) * 0.4,
          y: shotAltitude - 0.1,
          z: z + Math.sin(angle) * 0.4,
          bx: 0.24,
          by: 0.2,
          bz: 0.16,
          vx: Math.cos(angle) * speed,
          vy: 2.5 + nextRand() * 1.5,
          vz: Math.sin(angle) * speed,
          g: -9,
          spinX: 7,
          spinY: 6,
          s1: 1,
          life: 0.55,
          mode: "hold",
          fadeAt: 0.7,
        });
      }
    }
    for (let i = 0; i < 4; i += 1) {
      const angle = (i / 4) * Math.PI * 2 + nextRand() * 0.9;
      spawn("card", {
        kind: "smoke",
        priority: PRIORITY.smoke,
        material: smoke,
        x: x + Math.cos(angle) * 0.35,
        y: shotAltitude - 0.1,
        z: z + Math.sin(angle) * 0.35,
        vy: 1.4 + nextRand() * 0.7,
        vx: Math.cos(angle) * 0.4,
        vz: Math.sin(angle) * 0.4,
        s0: 0.5,
        s1: 2.1 * scale,
        life: 0.95,
        mode: "grow",
      });
    }
  }

  function isPlayerLethal(event) {
    return event.type === "player-destroyed" || event.target === "player" || event.faction === "player";
  }

  function handleLethal(events) {
    const sorted = events
      .filter((event) => LETHAL_TYPES.has(event.type))
      .sort((a, b) => LETHAL_RANK[a.type] - LETHAL_RANK[b.type]);
    const clusters = [];
    for (const event of sorted) {
      const found = clusters.find(
        (cluster) => Math.hypot(cluster.x - event.x, cluster.z - event.y) < LETHAL_DEDUPE_RADIUS,
      );
      if (found) {
        found.player = found.player || isPlayerLethal(event);
        found.boss = found.boss || event.type === "boss-destroyed";
      } else {
        clusters.push({
          x: event.x,
          z: event.y,
          player: isPlayerLethal(event),
          boss: event.type === "boss-destroyed",
        });
      }
    }
    for (const cluster of clusters) {
      lethalBurst(cluster.x, cluster.z, cluster.player, cluster.boss);
    }
    return clusters.length > 0;
  }

  function handleEvents(events) {
    let dirty = handleLethal(events);
    for (const event of events) {
      switch (event.type) {
        case "shot-fired":
        case "enemy-shot-fired": {
          const dir = directionOf(event);
          if (dir) {
            muzzleFire(event.x, event.y, dir, event.type === "enemy-shot-fired" || event.source === "enemy");
            dirty = true;
          }
          break;
        }
        case "shot-expired":
          missPuff(event.x, event.y);
          dirty = true;
          break;
        case "brick-hit":
          brickChips(event.x, event.y);
          dirty = true;
          break;
        case "wall-hit":
          if (event.element === "steel") {
            steelSparks(event.x, event.y);
          } else if (event.damaged === false) {
            blockedHit(event.x, event.y);
          } else if (event.element === "brick" || event.element === "trees") {
            brickChips(event.x, event.y, event.destroyed === true);
          } else if (event.element === "eagle") {
            brickChips(event.x, event.y, true);
            interceptFlash(event.x, event.y);
          } else {
            blockedHit(event.x, event.y);
          }
          dirty = true;
          break;
        case "wall-destroyed":
          if (event.element === "brick" || event.element === "trees") brickChips(event.x, event.y, true);
          dirty = true;
          break;
        case "tank-hit":
          if (event.blocked === true) {
            blockedHit(event.x, event.y, isPlayerLethal(event));
          } else if (event.destroyed !== true) {
            hitSpark(event.x, event.y);
          }
          dirty = true;
          break;
        case "shots-collided":
          interceptFlash(event.x, event.y);
          dirty = true;
          break;
        default:
          break;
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
    return dirty;
  }

  function clear() {
    for (const pool of [boxPool, cardPool]) {
      for (const leaf of pool) {
        if (leaf.mesh) scene.remove(leaf.mesh);
        leaf.mesh = null;
        leaf.active = false;
      }
      pool.length = 0;
    }
    live = 0;
  }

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
