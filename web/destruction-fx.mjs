import { Mesh, MeshStandardMaterial, Object3D } from "@vrpai/sdk";
import { unitBulk } from "./arena/explosions.mjs";
import { ALLY_DEBRIS, FORT_DEBRIS, allyKind, isAllyKind } from "./arena/sides.mjs";
import { uv2BoxGeometry } from "./fx-cards.mjs";
import { tankKindPalette } from "./tank-models.mjs";
import { prefersReducedMotion } from "./feel.mjs";
import { enter, leave, stow } from "./fx-park.mjs";

export const DESTRUCTION_FX_CAP = Object.freeze({
  sequences: 6,
  spheres: 14,
  debris: 32,
  beams: 2,
});

export const KILL = Object.freeze({
  radius: 1.75,
  lift: 0.75,
  debris: Object.freeze({ high: 9, medium: 7, low: 4 }),
  light: Object.freeze({ intensity: 17, range: 5.6, duration: 0.26, priority: 5, reach: 2.4 }),
  hot: 1.7,
  glare: 0.55,
  dome: 1.5,
  finale: Object.freeze({
    radius: 0.62,
    debris: Object.freeze({ high: 4, medium: 3, low: 2 }),
    steps: Object.freeze([
      Object.freeze([0.05, -0.72, 0.02]),
      Object.freeze([0.3, 0.55, -0.35]),
      Object.freeze([0.55, 0.02, 0.48]),
      Object.freeze([0.8, -0.38, 0.58]),
      Object.freeze([1.05, 0.72, 0.22]),
      Object.freeze([1.28, -0.1, -0.5]),
    ]),
  }),
});

const GRAVITY = 9.8;
const BOX_GEOMETRY = uv2BoxGeometry(1, 1, 1);
const WHITE = 0xffffff;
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

const ARENA_PALETTE = Object.freeze({
  masonry: Object.freeze({ hull: 0xb8573a, turret: 0x8e4a33, track: 0x6d5a4a, accent: 0xc9a27e }),
  barrel: Object.freeze({ hull: 0xbd3324, turret: 0x4d4d52, track: 0x2b2b2e, accent: 0xffb13c }),
  "ammo-dump": Object.freeze({ hull: 0x5c6b42, turret: 0x808452, track: 0x3a3a34, accent: 0xdbb233 }),
  topple: Object.freeze({ hull: 0x9e8f7a, turret: 0x75664f, track: 0x80402e, accent: 0xc8bba4 }),
  timber: Object.freeze({ hull: 0x80572f, turret: 0x5e3f22, track: 0x6d5a4a, accent: 0xb48a5c }),
  sandbag: Object.freeze({ hull: 0x9e8c66, turret: 0x7d6e50, track: 0x6d5a4a, accent: 0xc2b28a }),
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
    const rank = event.fort ? LETHAL_RANK["boss-destroyed"] : LETHAL_RANK[event.type];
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
  if (event.fort) return event.fort.form;
  if (event.friend === true) return event.variant ?? allyKind("basic");
  if (event.type === "player-destroyed" || event.target === "player" || event.faction === "player") return "player";
  if (event.type === "boss-destroyed") return event.encounter ?? event.variant ?? "boss";
  return event.variant ?? "basic";
}

function paletteFor(kind, painted) {
  if (isAllyKind(kind)) return ALLY_DEBRIS;
  if (kind === "player" && painted !== null) return painted;
  try {
    return tankKindPalette(kind);
  } catch {
    return tankKindPalette(kind === "player" ? "player" : "basic");
  }
}

export function createDestructionFx(scene, options) {
  const { explosions } = options;
  const groundTop = options.groundTop ?? 0;
  const playerPalette = options.playerPalette ?? (() => null);
  const isReducedMotion = typeof options.isReducedMotion === "function" ? options.isReducedMotion : prefersReducedMotion;
  const stats = { spawned: 0, dropped: 0, reclaimed: 0, started: 0 };
  const sequences = [];

  function addBeam(index) {
    const look = material({ color: GOLD, emissive: GOLD, emissiveIntensity: 3.4, opacity: 0.55 });
    const mesh = new Mesh(BOX_GEOMETRY, look);
    mesh.name = `fx:destruction:beam:${index}`;
    stow(scene, mesh);
    return leaf(mesh, look);
  }

  function leaf(mesh, look) {
    return {
      mesh,
      look,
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

  const loose = (count) => Array.from({ length: count }, () => leaf(new Object3D(), { color: WHITE, opacity: 1 }));
  const spheres = loose(DESTRUCTION_FX_CAP.spheres);
  const debris = loose(DESTRUCTION_FX_CAP.debris);
  const beams = Array.from({ length: DESTRUCTION_FX_CAP.beams }, (_, index) => addBeam(index));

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
      opacity0: spec.opacity ?? slot.look.opacity ?? 1,
      fadeAt: spec.fadeAt ?? 0.78,
      color0: spec.color0 ?? spec.color ?? slot.look.color,
      color1: spec.color1 ?? spec.color ?? slot.look.color,
      emissive0: spec.emissive0 ?? spec.emissiveIntensity ?? 0,
      emissive1: spec.emissive1 ?? spec.emissiveIntensity ?? 0,
      ease: spec.ease !== false,
    });
    slot.mesh.position.set(spec.x ?? 0, spec.y ?? groundTop, spec.z ?? 0);
    slot.mesh.rotation.set(spec.rx ?? 0, spec.ry ?? 0, spec.rz ?? 0);
    slot.look.color = slot.color0;
    slot.look.emissive = spec.emissive ?? slot.look.emissive ?? slot.color0;
    slot.look.emissiveIntensity = slot.emissive0;
    slot.look.opacity = slot.opacity0;
    if (pool === beams) enter(scene, slot.mesh);
    stats.spawned += 1;
    return slot;
  }

  function releaseLeaf(slot) {
    slot.active = false;
    leave(slot.mesh);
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

  function paint(kind, fort) {
    const p = fort ? FORT_DEBRIS[fort.side] : paletteFor(kind, playerPalette());
    return [p.hull, 0x2f2a24, p.turret, p.track, p.accent];
  }

  function burst(x, z, bulk, kind, share = 1, debris = KILL.debris, fort = null, altitude = explosions.groundAt(x, z)) {
    const radius = KILL.radius * bulk * share;
    const dim = Math.min(1, KILL.light.reach / radius);
    const { intensity, range, duration, priority } = KILL.light;
    explosions.blast(x, z, altitude + KILL.lift * bulk, radius, { paint: paint(kind, fort), debris, light: { intensity: intensity * dim, range: range * dim, duration, priority }, hot: KILL.hot, glare: KILL.glare });
  }

  function begin(steps) {
    if (sequences.length >= DESTRUCTION_FX_CAP.sequences) {
      sequences.shift();
      stats.dropped += 1;
    }
    const seq = { age: 0, steps, stepIndex: 0 };
    sequences.push(seq);
    stats.started += 1;
    runSteps(seq);
  }

  function kill(x, z, kind, fort = null, altitude = undefined) {
    const bulk = unitBulk(kind);
    if (isReducedMotion()) {
      explosions.calm(x, z, KILL.radius * bulk);
      return;
    }
    burst(x, z, bulk, kind, 1, KILL.debris, fort, altitude);
    stats.started += 1;
    if (fort) finale(x, z, kind, fort);
  }

  function finale(x, z, kind, fort = null) {
    const bulk = unitBulk(kind);
    if (isReducedMotion()) {
      explosions.calm(x, z, KILL.radius * bulk * KILL.finale.radius);
      return;
    }
    begin(KILL.finale.steps.map(([at, dx, dz]) => ({ at, run: () => burst(x + dx * bulk, z + dz * bulk, bulk, kind, KILL.finale.radius, KILL.finale.debris, fort) })));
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
    if ((event.type === "prop-triggered" || event.type === "chain-blast") && Number.isFinite(event.blast)) {
      const palette = ARENA_PALETTE[event.kind] ?? ARENA_PALETTE.barrel;
      const radius = event.blast / KILL.dome;
      if (isReducedMotion()) explosions.calm(event.x, event.y, radius);
      else explosions.blast(event.x, event.y, explosions.groundAt(event.x, event.y) + 0.5, radius, { paint: Object.values(palette), light: { intensity: KILL.light.intensity, range: KILL.light.range, duration: KILL.light.duration, priority: 6 } });
      return true;
    }
    if (event.type === "chunk-collapsed" || event.type === "chunk-cleared") {
      const collapsed = event.type === "chunk-collapsed";
      const seedBase = 31 + (event.chunk ?? 0) * 7 + (collapsed ? 0 : 3);
      spawnDebris(event.x, event.y, ARENA_PALETTE.masonry, collapsed ? 0.9 : 0.6, collapsed ? 6 : 3, 3, seedBase, headingOf(event.heading));
      spawnSmoke(event.x, event.y, collapsed ? 0.9 : 0.6, 1, seedBase, collapsed ? 0.8 : 0.5);
      return true;
    }
    if (event.type === "solid-broken" && Number.isFinite(event.x)) {
      const seedBase = 61 + (event.solid ?? 0) * 7;
      spawnDebris(event.x, event.y, ARENA_PALETTE[event.material] ?? ARENA_PALETTE.masonry, 0.9, 6, 3, seedBase, headingOf(event.heading));
      spawnSmoke(event.x, event.y, 0.9, 1, seedBase, 0.8);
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
      kill(cluster.x, cluster.z, destructionKind(cluster.event), cluster.event.fort, cluster.event.altitude);
      dirty = true;
    }
    for (const event of events ?? []) {
      if (event?.type === "duel-finale-started" && Number.isFinite(event.x) && Number.isFinite(event.y)) {
        finale(event.x, event.y, event.encounter ?? "boss");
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
    const fade = t <= slot.fadeAt ? 1 : Math.max(0, 1 - (t - slot.fadeAt) / Math.max(1e-6, 1 - slot.fadeAt));
    const s = Math.max(0.001, (slot.s0 + (slot.s1 - slot.s0) * ease) * (slot.kind === "debris" ? Math.sqrt(fade) : 1));
    slot.mesh.scale.set(slot.sx * s, slot.sy * s, slot.sz * s);
    slot.look.opacity = Math.max(0.02, slot.opacity0 * fade);
    slot.look.color = mixColor(slot.color0, slot.color1, t);
    slot.look.emissiveIntensity = Math.max(0, slot.emissive0 + (slot.emissive1 - slot.emissive0) * t);
    return true;
  }

  function update(dt) {
    if (!(dt > 0)) return false;
    let dirty = false;
    for (let index = sequences.length - 1; index >= 0; index -= 1) {
      const seq = sequences[index];
      seq.age += dt;
      if (runSteps(seq)) dirty = true;
      if (seq.stepIndex >= seq.steps.length) sequences.splice(index, 1);
    }
    for (const pool of [spheres, debris, beams]) {
      for (const slot of pool) if (slot.active && updateLeaf(slot, dt)) dirty = true;
    }
    for (const slot of debris) if (slot.active) explosions.drawChip(slot.mesh, slot.look.color);
    for (const slot of spheres) if (slot.active) explosions.drawSmoke(slot.mesh, slot.look.color, slot.look.opacity);
    return dirty;
  }

  function bind() {
    sequences.length = 0;
    for (const pool of [spheres, debris, beams]) {
      for (const slot of pool) releaseLeaf(slot);
    }
    return true;
  }

  function countActive(pool) {
    return pool.filter((slot) => slot.active).length;
  }

  function snapshot() {
    return {
      cap: { ...DESTRUCTION_FX_CAP },
      sequences: sequences.length,
      active: {
        spheres: countActive(spheres),
        debris: countActive(debris),
        beams: countActive(beams),
      },
      pool: {
        spheres: spheres.length,
        debris: debris.length,
        beams: beams.length,
      },
      ...stats,
    };
  }

  return { handleEvents, update, bind, snapshot, clear: bind, calm: isReducedMotion };
}
