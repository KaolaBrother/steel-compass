import { Group, Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { flatRingGeometry, uv2BoxGeometry, uv2SphereGeometry } from "./fx-cards.mjs";
import { tankKindPalette } from "./tank-models.mjs";
import { prefersReducedMotion } from "./feel.mjs";
import { enter, leave } from "./fx-park.mjs";

export const DESTRUCTION_FX_CAP = Object.freeze({
  sequences: 6,
  spheres: 14,
  debris: 32,
  embers: 12,
  rings: 6,
  turrets: 4,
  cracks: 4,
  beams: 2,
});

export const DESTRUCTION_TIMING = Object.freeze({
  flashEnd: 0.08,
  fireballEnd: 0.4,
  tankEnd: 1.6,
  bossSecondariesEnd: 1.2,
  eagleEnd: 1.6,
  reducedEnd: 0.3,
});

const GRAVITY = 9.8;
const SPHERE_GEOMETRY = uv2SphereGeometry(1, 14, 10);
const BOX_GEOMETRY = uv2BoxGeometry(1, 1, 1);
const RING_GEOMETRY = flatRingGeometry(1, 0.76, 32);
const WHITE = 0xffffff;
const FIRE = 0xff7418;
const FIRE_DARK = 0x2a1008;
const SMOKE = 0x34393d;
const GOLD = 0xffcf55;

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function easeOut(t) {
  return 1 - (1 - t) * (1 - t);
}

function mixColor(a, b, t) {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const channel = (x, y) => Math.round(x + (y - x) * t);
  return (channel(ar, br) << 16) | (channel(ag, bg) << 8) | channel(ab, bb);
}

function randomUnit(seed, salt) {
  const value = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function material(definition) {
  return new MeshStandardMaterial({
    color: WHITE,
    roughness: 0.58,
    metalness: 0.02,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    ...definition,
  });
}

function setVisible(mesh, visible) {
  if (mesh.visible !== visible) mesh.visible = visible;
}

function hexRgb(color) {
  return [((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255];
}

const ARENA_PALETTE = Object.freeze({
  masonry: Object.freeze({ hull: 0xb8573a, turret: 0x8e4a33, track: 0x6d5a4a, accent: 0xc9a27e }),
  barrel: Object.freeze({ hull: 0xbd3324, turret: 0x4d4d52, track: 0x2b2b2e, accent: 0xffb13c }),
  "ammo-dump": Object.freeze({ hull: 0x5c6b42, turret: 0x808452, track: 0x3a3a34, accent: 0xdbb233 }),
  topple: Object.freeze({ hull: 0x9e8f7a, turret: 0x75664f, track: 0x80402e, accent: 0xc8bba4 }),
});

function headingOf(value) {
  const x = Number(value?.x ?? 0);
  const y = Number(value?.y ?? 0);
  const length = Math.hypot(x, y);
  return length > 0.0001 ? { x: x / length, y: y / length } : null;
}

const LETHAL_TYPES = new Set(["tank-destroyed", "enemy-destroyed", "player-destroyed", "boss-destroyed"]);
const LETHAL_RANK = Object.freeze({
  "tank-destroyed": 1,
  "enemy-destroyed": 2,
  "player-destroyed": 3,
  "boss-destroyed": 4,
});

export function lethalClusters(events) {
  const clusters = [];
  for (const event of events ?? []) {
    if (!LETHAL_TYPES.has(event?.type) || !Number.isFinite(event.x) || !Number.isFinite(event.y)) continue;
    let cluster = clusters.find((entry) => Math.hypot(entry.x - event.x, entry.z - event.y) < 1.8);
    if (!cluster) {
      cluster = { x: event.x, z: event.y, event, rank: 0 };
      clusters.push(cluster);
    }
    const rank = LETHAL_RANK[event.type];
    if (rank >= cluster.rank) {
      cluster.rank = rank;
      cluster.event = {
        ...event,
        variant: event.variant ?? cluster.event.variant,
        encounter: event.encounter ?? cluster.event.encounter,
        faction: event.faction ?? cluster.event.faction,
        target: event.target ?? cluster.event.target,
      };
      cluster.x = event.x;
      cluster.z = event.y;
    }
  }
  return clusters;
}

function destructionKind(event) {
  if (event.type === "player-destroyed" || event.target === "player" || event.faction === "player") return "player";
  if (event.type === "boss-destroyed") return event.encounter ?? "boss";
  return event.variant ?? "basic";
}

function paletteFor(kind) {
  try {
    return tankKindPalette(kind);
  } catch {
    return tankKindPalette(kind === "player" ? "player" : "basic");
  }
}

export function applyDestructionCamera(camera, baseView, cue, shake = { x: 0, y: 0, z: 0 }) {
  if (!camera || !baseView || !cue || !(cue.amount > 0)) return false;
  const amount = clamp01(cue.amount);
  const positionMix = 0.17 * amount;
  const targetMix = 0.46 * amount;
  const sx = shake.x ?? 0;
  const sy = shake.y ?? 0;
  const sz = shake.z ?? 0;
  camera.position.set(
    baseView.position.x + sx + (cue.x - baseView.position.x) * positionMix,
    baseView.position.y + sy - 1.15 * amount,
    baseView.position.z + sz + (cue.z - baseView.position.z) * positionMix,
  );
  camera.lookAt(
    baseView.target.x + sx + (cue.x - baseView.target.x) * targetMix,
    baseView.target.y + sy + ((cue.y ?? baseView.target.y) - baseView.target.y) * 0.28 * amount,
    baseView.target.z + sz + (cue.z - baseView.target.z) * targetMix,
  );
  return true;
}

export function createDestructionFx(scene, options = {}) {
  const groundTop = options.groundTop ?? 0;
  const lightPool = options.lightPool ?? null;
  const eagleHq = options.eagleHq ?? null;
  const onWreck = typeof options.onWreck === "function" ? options.onWreck : () => {};
  const isReducedMotion = typeof options.isReducedMotion === "function" ? options.isReducedMotion : prefersReducedMotion;
  const stats = { spawned: 0, dropped: 0, reclaimed: 0, started: 0, wrecks: 0, pulses: 0 };
  const sequences = [];
  let seed = 17;
  let pendingFinaleBoss = false;

  function addMesh(name, geometry, definition) {
    const mesh = new Mesh(geometry, material(definition));
    mesh.name = name;
    mesh.visible = false;
    return mesh;
  }

  function leaf(mesh) {
    return {
      mesh,
      active: false,
      age: 0,
      life: 1,
      priority: 0,
      kind: "",
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: 0,
      floorY: null,
      spinX: 0,
      spinY: 0,
      spinZ: 0,
      sx: 1,
      sy: 1,
      sz: 1,
      s0: 1,
      s1: 1,
      opacity0: 1,
      fadeAt: 0.8,
      color0: WHITE,
      color1: WHITE,
      emissive0: 0,
      emissive1: 0,
      ease: true,
    };
  }

  function makePool(name, count, geometry, definition) {
    const pool = [];
    for (let index = 0; index < count; index += 1) {
      pool.push(leaf(addMesh(`fx:destruction:${name}:${index}`, geometry, definition)));
    }
    return pool;
  }

  const spheres = makePool("sphere", DESTRUCTION_FX_CAP.spheres, SPHERE_GEOMETRY, {
    color: FIRE,
    emissive: FIRE,
    emissiveIntensity: 2.2,
    opacity: 0.9,
  });
  const debris = makePool("debris", DESTRUCTION_FX_CAP.debris, BOX_GEOMETRY, {
    color: 0x55504a,
    opacity: 0.96,
    depthWrite: true,
  });
  const embers = makePool("ember", DESTRUCTION_FX_CAP.embers, BOX_GEOMETRY, {
    color: 0xffb13c,
    emissive: 0xff5a00,
    emissiveIntensity: 3.2,
    opacity: 0.9,
  });
  const rings = makePool("ring", DESTRUCTION_FX_CAP.rings, RING_GEOMETRY, {
    color: 0xffa03c,
    emissive: 0xff5a00,
    emissiveIntensity: 2.4,
    opacity: 0.66,
    side: "double",
  });
  const cracks = makePool("crack", DESTRUCTION_FX_CAP.cracks, BOX_GEOMETRY, {
    color: 0x090807,
    opacity: 0.92,
    depthWrite: true,
  });
  const beams = makePool("beam", DESTRUCTION_FX_CAP.beams, BOX_GEOMETRY, {
    color: GOLD,
    emissive: GOLD,
    emissiveIntensity: 3.4,
    opacity: 0.55,
  });

  const turrets = [];
  for (let index = 0; index < DESTRUCTION_FX_CAP.turrets; index += 1) {
    const group = new Group();
    group.name = `fx:destruction:turret:${index}`;
    const base = new Mesh(BOX_GEOMETRY, material({ color: 0x777777, opacity: 0.98, depthWrite: true }));
    const barrel = new Mesh(BOX_GEOMETRY, material({ color: 0x333333, opacity: 0.98, depthWrite: true }));
    base.name = `fx:destruction:turret:${index}:base`;
    barrel.name = `fx:destruction:turret:${index}:barrel`;
    base.scale.set(0.72, 0.28, 0.72);
    barrel.scale.set(0.16, 0.16, 0.96);
    barrel.position.set(0, 0.05, -0.56);
    group.add(base, barrel);
    base.visible = false;
    barrel.visible = false;
    turrets.push({
      group,
      base,
      barrel,
      active: false,
      age: 0,
      life: 0.9,
      priority: 5,
      vx: 0,
      vy: 0,
      vz: 0,
      spin: 0,
      landed: false,
    });
  }

  function acquire(pool, priority) {
    let slot = pool.find((entry) => !entry.active);
    if (!slot) {
      let victim = null;
      for (const entry of pool) {
        if (entry.priority >= priority) continue;
        if (!victim || entry.age / entry.life > victim.age / victim.life) victim = entry;
      }
      if (victim) {
        stats.reclaimed += 1;
        slot = victim;
      }
    }
    if (!slot) {
      stats.dropped += 1;
      return null;
    }
    return slot;
  }

  function spawn(pool, spec) {
    const slot = acquire(pool, spec.priority ?? 1);
    if (!slot) return null;
    Object.assign(slot, {
      active: true,
      age: 0,
      life: spec.life ?? 0.5,
      priority: spec.priority ?? 1,
      kind: spec.kind ?? "part",
      vx: spec.vx ?? 0,
      vy: spec.vy ?? 0,
      vz: spec.vz ?? 0,
      gravity: spec.gravity ?? 0,
      floorY: spec.floorY ?? null,
      spinX: spec.spinX ?? 0,
      spinY: spec.spinY ?? 0,
      spinZ: spec.spinZ ?? 0,
      sx: spec.sx ?? 1,
      sy: spec.sy ?? spec.sx ?? 1,
      sz: spec.sz ?? spec.sx ?? 1,
      s0: spec.s0 ?? 1,
      s1: spec.s1 ?? 1,
      opacity0: spec.opacity ?? slot.mesh.material.opacity ?? 1,
      fadeAt: spec.fadeAt ?? 0.78,
      color0: spec.color0 ?? spec.color ?? slot.mesh.material.color,
      color1: spec.color1 ?? spec.color ?? slot.mesh.material.color,
      emissive0: spec.emissive0 ?? spec.emissiveIntensity ?? 0,
      emissive1: spec.emissive1 ?? spec.emissiveIntensity ?? 0,
      ease: spec.ease !== false,
    });
    slot.mesh.position.set(spec.x ?? 0, spec.y ?? groundTop, spec.z ?? 0);
    slot.mesh.rotation.set(spec.rx ?? 0, spec.ry ?? 0, spec.rz ?? 0);
    slot.mesh.material.color = slot.color0;
    slot.mesh.material.emissive = spec.emissive ?? slot.mesh.material.emissive ?? slot.color0;
    slot.mesh.material.emissiveIntensity = slot.emissive0;
    slot.mesh.material.opacity = slot.opacity0;
    slot.mesh.visible = true;
    enter(scene, slot.mesh);
    stats.spawned += 1;
    return slot;
  }

  function releaseLeaf(slot) {
    slot.active = false;
    slot.mesh.visible = false;
    leave(slot.mesh);
  }

  function releaseTurret(slot) {
    slot.active = false;
    slot.base.visible = false;
    slot.barrel.visible = false;
    leave(slot.group);
  }

  function pulse(x, z, color, intensity, range, duration, priority) {
    if (!lightPool || typeof lightPool.pulse !== "function") return;
    const id = lightPool.pulse({ x, y: groundTop + 1.1, z, color: hexRgb(color), intensity, range, duration, priority });
    if (id !== null && id !== undefined) stats.pulses += 1;
  }

  function spawnFlash(x, z, scale = 1, priority = 6) {
    spawn(spheres, {
      kind: "flash",
      priority,
      x,
      y: groundTop + 0.7 * scale,
      z,
      life: DESTRUCTION_TIMING.flashEnd,
      sx: 0.5 * scale,
      s0: 0.35,
      s1: 2.1,
      opacity: 0.92,
      fadeAt: 0.2,
      color0: WHITE,
      color1: WHITE,
      emissive: WHITE,
      emissiveIntensity: 4.8,
    });
  }

  function spawnFireball(x, z, scale = 1, priority = 5) {
    for (const [index, part] of [
      { dx: 0, dz: 0, y: 0.68, size: 0.78 },
      { dx: -0.22, dz: 0.13, y: 0.52, size: 0.55 },
    ].entries()) {
      spawn(spheres, {
        kind: "fireball",
        priority,
        x: x + part.dx * scale,
        y: groundTop + part.y * scale,
        z: z + part.dz * scale,
        life: 0.32,
        sx: part.size * scale,
        s0: 0.2 + index * 0.06,
        s1: 1.45,
        opacity: 0.9,
        fadeAt: 0.48,
        color0: 0xffb13c,
        color1: FIRE_DARK,
        emissive: 0xff5a00,
        emissive0: 4.2,
        emissive1: 0.15,
      });
    }
  }

  function spawnRing(x, z, scale = 1, priority = 4) {
    spawn(rings, {
      kind: "shock-ring",
      priority,
      x,
      y: groundTop + 0.045,
      z,
      life: 0.34,
      sx: 2.35 * scale,
      sy: 1,
      sz: 2.35 * scale,
      s0: 0.16,
      s1: 1,
      opacity: 0.68,
      fadeAt: 0.28,
      color0: 0xffc25c,
      color1: 0xff4d12,
      emissive: 0xff6a1a,
      emissive0: 2.8,
      emissive1: 0.2,
    });
  }

  function spawnDebris(x, z, palette, scale = 1, count = 8, priority = 4, seedBase = 1, heading = null) {
    const colors = [palette.hull, palette.turret, palette.track, palette.accent];
    for (let index = 0; index < count; index += 1) {
      const angle = heading
        ? Math.atan2(heading.y, heading.x) + (randomUnit(seedBase, index) - 0.5) * 1.4
        : index * 2.3999632 + randomUnit(seedBase, index) * 0.45;
      const speed = (2.1 + randomUnit(seedBase, index + 20) * 1.5) * scale;
      const size = (0.12 + randomUnit(seedBase, index + 40) * 0.14) * scale;
      spawn(debris, {
        kind: "debris",
        priority,
        x: x + Math.cos(angle) * 0.18 * scale,
        y: groundTop + 0.58 * scale,
        z: z + Math.sin(angle) * 0.18 * scale,
        vx: Math.cos(angle) * speed,
        vy: (2.7 + randomUnit(seedBase, index + 60) * 1.4) * scale,
        vz: Math.sin(angle) * speed,
        gravity: -GRAVITY,
        floorY: groundTop + size * 0.5,
        spinX: (randomUnit(seedBase, index + 80) - 0.5) * 12,
        spinY: (randomUnit(seedBase, index + 100) - 0.5) * 12,
        spinZ: (randomUnit(seedBase, index + 120) - 0.5) * 12,
        life: 0.78,
        sx: size,
        sy: size * (0.65 + randomUnit(seedBase, index + 140) * 0.7),
        sz: size * (0.8 + randomUnit(seedBase, index + 160) * 0.8),
        s0: 1,
        s1: 1,
        opacity: 0.96,
        fadeAt: 0.72,
        color: colors[index % colors.length],
        depthWrite: true,
      });
    }
  }

  function spawnSmoke(x, z, scale = 1, priority = 2, seedBase = 1, durationScale = 1) {
    for (let index = 0; index < 3; index += 1) {
      const angle = index * 2.1 + randomUnit(seedBase, index + 200) * 0.5;
      spawn(spheres, {
        kind: "smoke",
        priority,
        x: x + Math.cos(angle) * 0.22 * scale,
        y: groundTop + (0.62 + index * 0.12) * scale,
        z: z + Math.sin(angle) * 0.22 * scale,
        vx: Math.cos(angle) * 0.12,
        vy: 0.72 + index * 0.1,
        vz: Math.sin(angle) * 0.12,
        life: (0.95 + index * 0.08) * durationScale,
        sx: (0.34 + index * 0.05) * scale,
        s0: 0.36,
        s1: 2.25,
        opacity: 0.34,
        fadeAt: 0.2,
        color0: 0x555d62,
        color1: SMOKE,
        emissive: 0x111111,
        emissiveIntensity: 0.05,
      });
    }
  }

  function spawnEmbers(x, z, scale = 1, seedBase = 1) {
    for (let index = 0; index < 2; index += 1) {
      const angle = randomUnit(seedBase, index + 240) * Math.PI * 2;
      spawn(embers, {
        kind: "ember",
        priority: 2,
        x,
        y: groundTop + 0.7 * scale,
        z,
        vx: Math.cos(angle) * (0.5 + index * 0.3),
        vy: 1.3 + randomUnit(seedBase, index + 260),
        vz: Math.sin(angle) * (0.5 + index * 0.3),
        gravity: -2.8,
        life: 0.72,
        sx: 0.055 * scale,
        sy: 0.055 * scale,
        sz: 0.16 * scale,
        s0: 1,
        s1: 0.45,
        opacity: 0.92,
        fadeAt: 0.45,
        color0: 0xffc55a,
        color1: 0xff3d00,
        emissive: 0xff5a00,
        emissive0: 3.4,
        emissive1: 0.2,
      });
    }
  }

  function spawnTurret(x, z, palette, scale, seedBase) {
    let slot = turrets.find((entry) => !entry.active);
    if (!slot) {
      stats.dropped += 1;
      return;
    }
    const angle = randomUnit(seedBase, 300) * Math.PI * 2;
    Object.assign(slot, {
      active: true,
      age: 0,
      life: 0.92,
      vx: Math.cos(angle) * 0.8 * scale,
      vy: 4.2 * scale,
      vz: Math.sin(angle) * 0.8 * scale,
      spin: (randomUnit(seedBase, 301) > 0.5 ? 1 : -1) * (5 + randomUnit(seedBase, 302) * 4),
      landed: false,
    });
    slot.group.position.set(x, groundTop + 0.84 * scale, z);
    slot.group.rotation.set(0, angle, 0);
    slot.group.scale.setScalar(scale);
    slot.base.material.color = palette.turret;
    slot.barrel.material.color = palette.track;
    slot.base.material.opacity = 0.98;
    slot.barrel.material.opacity = 0.98;
    slot.base.visible = true;
    slot.barrel.visible = true;
    enter(scene, slot.group);
  }

  function spawnBeam(x, z) {
    spawn(beams, {
      kind: "respawn-beam",
      priority: 6,
      x,
      y: groundTop + 1.25,
      z,
      life: 0.72,
      sx: 0.52,
      sy: 2.5,
      sz: 0.52,
      s0: 0.18,
      s1: 1,
      opacity: 0.58,
      fadeAt: 0.3,
      color0: 0xfff0a0,
      color1: GOLD,
      emissive: GOLD,
      emissive0: 4.4,
      emissive1: 0.4,
    });
  }

  function spawnCrack(x, z, index) {
    const offsets = [
      [-0.34, 0.95, 0.94, -0.45],
      [0.12, 1.22, 0.96, 0.32],
      [0.38, 0.72, 0.95, -0.2],
      [-0.05, 1.48, 0.9, 0.55],
    ];
    const [dx, y, dz, rz] = offsets[index % offsets.length];
    spawn(cracks, {
      kind: "eagle-crack",
      priority: 7,
      x: x + dx,
      y: groundTop + y,
      z: z + dz,
      life: 0.48,
      sx: 0.045,
      sy: 0.62,
      sz: 0.035,
      s0: 0.15,
      s1: 1,
      rz,
      opacity: 0.94,
      fadeAt: 0.78,
      color: 0x090807,
    });
  }

  function smallBlast(x, z, palette, scale, seedBase) {
    spawnFireball(x, z, scale, 6);
    spawnRing(x, z, scale * 0.65, 5);
    spawnDebris(x, z, palette, scale * 0.7, 2, 5, seedBase);
  }

  function largeBlast(x, z, palette, scale, seedBase) {
    spawnFlash(x, z, scale * 1.2, 8);
    spawnFireball(x, z, scale * 1.35, 8);
    spawnRing(x, z, scale * 1.4, 8);
    spawnDebris(x, z, palette, scale, 6, 7, seedBase);
    pulse(x, z, 0xff6a1a, 38, 8, 0.32, 8);
  }

  function tankSteps(seq) {
    if (seq.reduced) {
      return [
        { at: 0, run: () => {
          spawnFlash(seq.x, seq.z, seq.scale, 6);
          spawnSmoke(seq.x, seq.z, seq.scale * 0.85, 2, seq.seed, 0.3);
        } },
      ];
    }
    return [
      { at: 0, run: () => {
        spawnFlash(seq.x, seq.z, seq.scale, 6);
        pulse(seq.x, seq.z, 0xff8a2a, 24, 6.5, 0.2, 5);
      } },
      { at: DESTRUCTION_TIMING.flashEnd, run: () => {
        spawnFireball(seq.x, seq.z, seq.scale, 5);
        spawnRing(seq.x, seq.z, seq.scale, 4);
        spawnDebris(seq.x, seq.z, seq.palette, seq.scale, 8, 4, seq.seed);
        spawnTurret(seq.x, seq.z, seq.palette, seq.scale, seq.seed);
      } },
      { at: DESTRUCTION_TIMING.fireballEnd, run: () => {
        spawnSmoke(seq.x, seq.z, seq.scale, 2, seq.seed);
        spawnEmbers(seq.x, seq.z, seq.scale, seq.seed);
      } },
    ];
  }

  function bossSteps(seq) {
    if (seq.reduced) return tankSteps(seq);
    const offsets = [
      [-0.72, 0.02],
      [0.55, -0.35],
      [0.02, 0.48],
      [-0.38, 0.58],
      [0.72, 0.22],
    ];
    const steps = [
      { at: 0, run: () => {
        spawnFlash(seq.x, seq.z, seq.scale, 7);
        pulse(seq.x, seq.z, 0xff6a1a, 28, 7, 0.24, 7);
      } },
    ];
    offsets.forEach(([dx, dz], index) => {
      steps.push({
        at: 0.05 + index * 0.25,
        run: () => smallBlast(seq.x + dx * seq.scale, seq.z + dz * seq.scale, seq.palette, seq.scale * 0.72, seq.seed + index * 31),
      });
    });
    steps.push({ at: DESTRUCTION_TIMING.bossSecondariesEnd, run: () => {
      largeBlast(seq.x, seq.z, seq.palette, seq.scale, seq.seed + 200);
    } });
    steps.push({ at: 1.34, run: () => {
      spawnSmoke(seq.x, seq.z, seq.scale * 1.25, 3, seq.seed);
      spawnEmbers(seq.x, seq.z, seq.scale, seq.seed);
    } });
    return steps;
  }

  function eagleSteps(seq) {
    if (seq.reduced) {
      return [
        { at: 0, run: () => {
          spawnFlash(seq.x, seq.z, 1.25, 8);
          spawnSmoke(seq.x, seq.z, 1.1, 3, seq.seed, 0.3);
          eagleHq?.setState?.("destroyed", 0);
        } },
      ];
    }
    return [
      { at: 0, run: () => {
        eagleHq?.setState?.("threatened", 1);
        spawnFlash(seq.x, seq.z, 1.05, 8);
        pulse(seq.x, seq.z, 0xffc34d, 30, 7, 0.3, 8);
      } },
      { at: 0.12, run: () => spawnCrack(seq.x, seq.z, 0) },
      { at: 0.25, run: () => spawnCrack(seq.x, seq.z, 1) },
      { at: 0.38, run: () => spawnCrack(seq.x, seq.z, 2) },
      { at: 0.55, run: () => {
        eagleHq?.setState?.("destroyed", 0);
        spawnFireball(seq.x, seq.z, 1.3, 8);
        spawnRing(seq.x, seq.z, 1.35, 8);
        spawnDebris(seq.x, seq.z, { hull: 0xd7d0bd, turret: GOLD, track: 0x696457, accent: GOLD }, 1.1, 6, 8, seq.seed);
      } },
      { at: 0.66, run: () => {
        spawnSmoke(seq.x, seq.z, 1.25, 4, seq.seed);
        spawnEmbers(seq.x, seq.z, 1.1, seq.seed);
      } },
    ];
  }

  function addSequence(type, x, z, kind) {
    if (sequences.length >= DESTRUCTION_FX_CAP.sequences) {
      sequences.shift();
      stats.dropped += 1;
    }
    seed += 1;
    const scale = type === "boss" ? 1.35 : type === "eagle" ? 1.25 : 1;
    const seq = {
      type,
      x,
      z,
      kind,
      scale,
      seed,
      age: 0,
      reduced: isReducedMotion(),
      palette: type === "eagle" ? null : paletteFor(kind),
      steps: [],
      stepIndex: 0,
      wrecked: false,
    };
    seq.duration = seq.reduced ? DESTRUCTION_TIMING.reducedEnd : type === "boss" ? 1.55 : DESTRUCTION_TIMING.tankEnd;
    seq.steps = type === "boss" ? bossSteps(seq) : type === "eagle" ? eagleSteps(seq) : tankSteps(seq);
    sequences.push(seq);
    stats.started += 1;
    runSteps(seq);
    return seq;
  }

  function runSteps(seq) {
    let changed = false;
    while (seq.stepIndex < seq.steps.length && seq.age + 1e-9 >= seq.steps[seq.stepIndex].at) {
      seq.steps[seq.stepIndex].run();
      seq.stepIndex += 1;
      changed = true;
    }
    return changed;
  }

  function arenaEvent(event) {
    if (!event || !Number.isFinite(event.x) || !Number.isFinite(event.y)) return false;
    if (event.type === "prop-triggered" && Number.isFinite(event.blast)) {
      const palette = ARENA_PALETTE[event.kind] ?? ARENA_PALETTE.barrel;
      const scale = event.blast / 3.5;
      seed += 1;
      if (event.kind === "ammo-dump") largeBlast(event.x, event.y, palette, scale, seed * 13 + event.prop);
      else {
        spawnFlash(event.x, event.y, scale, 6);
        smallBlast(event.x, event.y, palette, scale, seed * 13 + event.prop);
        spawnSmoke(event.x, event.y, scale, 2, seed);
        pulse(event.x, event.y, 0xff8a2a, 26, 6, 0.24, 6);
      }
      return true;
    }
    if (event.type === "chunk-collapsed" || event.type === "chunk-cleared") {
      const collapsed = event.type === "chunk-collapsed";
      const seedBase = 31 + (event.chunk ?? 0) * 7 + (collapsed ? 0 : 3);
      spawnDebris(event.x, event.y, ARENA_PALETTE.masonry, collapsed ? 0.9 : 0.6, collapsed ? 6 : 3, 3, seedBase, headingOf(event.heading));
      spawnSmoke(event.x, event.y, collapsed ? 0.9 : 0.6, 1, seedBase, collapsed ? 0.8 : 0.5);
      return true;
    }
    if (event.type === "prop-settled" && event.kind === "topple" && event.state === "fallen") {
      const heading = headingOf(event.heading);
      const reach = Number.isFinite(event.length) ? event.length : 6;
      for (let step = 1; step <= 3; step += 1) {
        const k = (step / 3) * reach;
        const x = event.x + (heading?.x ?? 0) * k;
        const z = event.y + (heading?.y ?? 0) * k;
        spawnSmoke(x, z, 1.1, 2, 400 + event.prop * 5 + step, 0.9);
      }
      spawnDebris(event.x + (heading?.x ?? 0) * reach, event.y + (heading?.y ?? 0) * reach, ARENA_PALETTE.topple, 1, 6, 3, 500 + event.prop, heading);
      return true;
    }
    return false;
  }

  function handleEvents(events) {
    let dirty = false;
    for (const cluster of lethalClusters(events)) {
      const type = cluster.event.type === "boss-destroyed" ? "boss" : "tank";
      if (type === "boss" && pendingFinaleBoss) {
        pendingFinaleBoss = false;
        dirty = true;
        continue;
      }
      addSequence(type, cluster.x, cluster.z, destructionKind(cluster.event));
      dirty = true;
    }
    for (const event of events ?? []) {
      if (event?.type === "duel-finale-started" && Number.isFinite(event.x) && Number.isFinite(event.y)) {
        if (!sequences.some((seq) => seq.type === "boss")) {
          addSequence("boss", event.x, event.y, event.encounter ?? "boss");
        }
        pendingFinaleBoss = true;
        dirty = true;
      }
      if (event?.type === "wall-destroyed" && event.element === "eagle" && !sequences.some((seq) => seq.type === "eagle")) {
        addSequence("eagle", event.x, event.y, "eagle");
        dirty = true;
      }
      if (event?.type === "player-respawned") {
        spawnBeam(event.x, event.y);
        dirty = true;
      }
      if (arenaEvent(event)) dirty = true;
    }
    return dirty;
  }

  function updateLeaf(slot, dt) {
    slot.age += dt;
    if (slot.age >= slot.life) {
      releaseLeaf(slot);
      return true;
    }
    const t = clamp01(slot.age / slot.life);
    slot.vy += slot.gravity * dt;
    slot.mesh.position.x += slot.vx * dt;
    slot.mesh.position.y += slot.vy * dt;
    slot.mesh.position.z += slot.vz * dt;
    if (slot.floorY !== null && slot.mesh.position.y < slot.floorY && slot.vy < 0) {
      slot.mesh.position.y = slot.floorY;
      slot.vx = 0;
      slot.vy = 0;
      slot.vz = 0;
      slot.gravity = 0;
      slot.spinX *= 0.2;
      slot.spinY *= 0.2;
      slot.spinZ *= 0.2;
    }
    slot.mesh.rotation.x += slot.spinX * dt;
    slot.mesh.rotation.y += slot.spinY * dt;
    slot.mesh.rotation.z += slot.spinZ * dt;
    const ease = slot.ease ? easeOut(t) : t;
    const s = Math.max(0.001, slot.s0 + (slot.s1 - slot.s0) * ease);
    slot.mesh.scale.set(slot.sx * s, slot.sy * s, slot.sz * s);
    const fade = t <= slot.fadeAt ? 1 : Math.max(0, 1 - (t - slot.fadeAt) / Math.max(1e-6, 1 - slot.fadeAt));
    slot.mesh.material.opacity = Math.max(0.02, slot.opacity0 * fade);
    slot.mesh.material.color = mixColor(slot.color0, slot.color1, t);
    slot.mesh.material.emissiveIntensity = Math.max(0, slot.emissive0 + (slot.emissive1 - slot.emissive0) * t);
    return true;
  }

  function updateTurret(slot, dt) {
    slot.age += dt;
    if (slot.age >= slot.life) {
      releaseTurret(slot);
      return true;
    }
    if (!slot.landed) {
      slot.vy -= GRAVITY * dt;
      slot.group.position.x += slot.vx * dt;
      slot.group.position.y += slot.vy * dt;
      slot.group.position.z += slot.vz * dt;
      slot.group.rotation.y += slot.spin * dt;
      slot.group.rotation.x += slot.spin * 0.35 * dt;
      if (slot.group.position.y <= groundTop + 0.22 && slot.vy < 0) {
        slot.group.position.y = groundTop + 0.22;
        slot.landed = true;
        slot.group.rotation.x = 0;
      }
    } else {
      slot.group.rotation.y += slot.spin * 0.12 * dt;
    }
    const fade = clamp01((slot.life - slot.age) / 0.16);
    slot.base.material.opacity = Math.max(0.02, 0.98 * fade);
    slot.barrel.material.opacity = Math.max(0.02, 0.98 * fade);
    return true;
  }

  function update(dt) {
    if (!(dt > 0)) return false;
    let dirty = false;
    for (let index = sequences.length - 1; index >= 0; index -= 1) {
      const seq = sequences[index];
      seq.age += dt;
      if (runSteps(seq)) dirty = true;
      if (seq.age >= seq.duration) {
        if (!seq.wrecked && seq.type !== "eagle") {
          seq.wrecked = true;
          stats.wrecks += 1;
          onWreck(seq.x, seq.z, seq.kind);
        }
        sequences.splice(index, 1);
        dirty = true;
      }
    }
    for (const pool of [spheres, debris, embers, rings, cracks, beams]) {
      for (const slot of pool) if (slot.active && updateLeaf(slot, dt)) dirty = true;
    }
    for (const slot of turrets) if (slot.active && updateTurret(slot, dt)) dirty = true;
    return dirty;
  }

  function bind() {
    sequences.length = 0;
    pendingFinaleBoss = false;
    for (const pool of [spheres, debris, embers, rings, cracks, beams]) {
      for (const slot of pool) releaseLeaf(slot);
    }
    for (const slot of turrets) releaseTurret(slot);
    return true;
  }

  function holdsGameOver() {
    return sequences.some((seq) => seq.type === "eagle" && seq.age < seq.duration);
  }

  function cameraCue() {
    const seq = sequences.find((entry) => entry.type === "eagle");
    if (!seq || seq.reduced) return null;
    return {
      x: seq.x,
      y: groundTop + 1.05,
      z: seq.z,
      amount: easeOut(clamp01(seq.age / 0.52)),
    };
  }

  function countActive(pool) {
    return pool.filter((slot) => slot.active).length;
  }

  function snapshot() {
    return {
      cap: { ...DESTRUCTION_FX_CAP },
      sequences: sequences.map((seq) => ({ type: seq.type, kind: seq.kind, age: seq.age, duration: seq.duration, reduced: seq.reduced })),
      active: {
        spheres: countActive(spheres),
        debris: countActive(debris),
        embers: countActive(embers),
        rings: countActive(rings),
        cracks: countActive(cracks),
        beams: countActive(beams),
        turrets: turrets.filter((slot) => slot.active).length,
      },
      pool: {
        spheres: spheres.length,
        debris: debris.length,
        embers: embers.length,
        rings: rings.length,
        cracks: cracks.length,
        beams: beams.length,
        turrets: turrets.length,
      },
      holdingGameOver: holdsGameOver(),
      ...stats,
    };
  }

  return { handleEvents, update, bind, holdsGameOver, cameraCue, snapshot, clear: bind };
}
