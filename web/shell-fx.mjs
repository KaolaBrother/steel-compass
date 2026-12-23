import {
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  TorusGeometry,
  Vector3,
} from "@vrpai/sdk";
import { DIRECTIONS } from "../slice/geom.mjs";
import { flatCardGeometry, uv2BoxGeometry } from "./fx-cards.mjs";
import { createFxBatch } from "./fx-batch.mjs";

export const SHELL_FX_CAP = Object.freeze({
  shells: 16,
  tracerCards: 36,
  particles: 36,
  cards: 16,
});

export const SHELL_FX_EVENT_TYPES = Object.freeze([
  "shot-fired",
  "enemy-shot-fired",
  "brick-hit",
  "wall-hit",
  "tank-hit",
  "shots-collided",
  "shot-expired",
  "shell-ricochet",
  "armour-hit",
]);

const ARENA_ELEMENT = Object.freeze({ steel: "steel", rock: "steel", boundary: "boundary", cliff: "boundary", water: "water" });

const PLAYER_GEOMETRY = new LatheGeometry([
  [0, -0.36],
  [0.1, -0.3],
  [0.16, -0.14],
  [0.16, 0.1],
  [0.13, 0.23],
  [0.07, 0.32],
  [0, 0.36],
], 12);
const ENEMY_GEOMETRY = new LatheGeometry([
  [0, -1],
  [0.09, -0.72],
  [0.2, -0.36],
  [0.3, -0.02],
  [0.32, 0.16],
  [0.27, 0.32],
  [0.15, 0.44],
  [0, 0.48],
], 16);
const RING_GEOMETRY = new TorusGeometry(0.27, 0.045, 6, 16);
const PARTICLE_GEOMETRY = uv2BoxGeometry(1, 1, 1);
const CARD_GEOMETRY = flatCardGeometry(1, 1);
const BATCHES = Object.freeze({
  shellPlayer: [PLAYER_GEOMETRY, SHELL_FX_CAP.shells],
  shellEnemy: [ENEMY_GEOMETRY, SHELL_FX_CAP.shells],
  heavyRing: [RING_GEOMETRY, SHELL_FX_CAP.shells],
  tracerPlayer0: [CARD_GEOMETRY, SHELL_FX_CAP.shells],
  tracerPlayer1: [CARD_GEOMETRY, SHELL_FX_CAP.shells],
  tracerPlayer2: [CARD_GEOMETRY, SHELL_FX_CAP.shells],
  tracerEnemy0: [CARD_GEOMETRY, SHELL_FX_CAP.shells],
  tracerEnemy1: [CARD_GEOMETRY, SHELL_FX_CAP.shells],
  tracerEnemy2: [CARD_GEOMETRY, SHELL_FX_CAP.shells],
  flashPlayer: [CARD_GEOMETRY, SHELL_FX_CAP.cards],
  flashEnemy: [CARD_GEOMETRY, SHELL_FX_CAP.cards],
  smoke: [CARD_GEOMETRY, SHELL_FX_CAP.cards],
  brickDust: [CARD_GEOMETRY, SHELL_FX_CAP.cards],
  brickChip: [PARTICLE_GEOMETRY, SHELL_FX_CAP.particles],
  spark: [PARTICLE_GEOMETRY, SHELL_FX_CAP.particles],
  hotSpark: [PARTICLE_GEOMETRY, SHELL_FX_CAP.particles],
  armorChip: [PARTICLE_GEOMETRY, SHELL_FX_CAP.particles],
  shellPop: [PARTICLE_GEOMETRY, SHELL_FX_CAP.particles],
  spentPlayer: [PARTICLE_GEOMETRY, SHELL_FX_CAP.particles],
  spentEnemy: [PARTICLE_GEOMETRY, SHELL_FX_CAP.particles],
});
const SHELL_AXIS = new Vector3(0, 1, 0);
const RING_AXIS = new Vector3(0, 0, 1);
const scratchDirection = new Vector3();

function rgbValue(color) {
  if (typeof color === "number") return color;
  const channel = (value) => Math.max(0, Math.min(255, Math.round((value ?? 0) * 255)));
  return (channel(color?.r) << 16) | (channel(color?.g) << 8) | channel(color?.b);
}

function makeMaterial(definition) {
  return new MeshStandardMaterial({
    metalness: 0,
    roughness: 0.65,
    ...definition,
  });
}

function materialDefinitions(brickHex) {
  return {
    shellPlayer: { color: 0xfff7d6, emissive: 0xffe58a, emissiveIntensity: 3.8, roughness: 0.28 },
    shellEnemy: { color: 0xff2010, emissive: 0xff1406, emissiveIntensity: 2.5, roughness: 0.4 },
    heavyRing: { color: 0xfff2a8, emissive: 0xffc94d, emissiveIntensity: 2.8, metalness: 0.25, roughness: 0.32 },
    tracerPlayer0: { color: 0xfff7c6, emissive: 0xffe89a, emissiveIntensity: 2.7, transparent: true, opacity: 0.78, depthWrite: false, side: "double" },
    tracerPlayer1: { color: 0xffe7a0, emissive: 0xffcf68, emissiveIntensity: 2.2, transparent: true, opacity: 0.43, depthWrite: false, side: "double" },
    tracerPlayer2: { color: 0xffd987, emissive: 0xffb54e, emissiveIntensity: 1.7, transparent: true, opacity: 0.19, depthWrite: false, side: "double" },
    tracerEnemy0: { color: 0xff3a24, emissive: 0xff2410, emissiveIntensity: 2.2, transparent: true, opacity: 0.88, depthWrite: false, side: "double" },
    tracerEnemy1: { color: 0xff2e20, emissive: 0xff1c0c, emissiveIntensity: 1.9, transparent: true, opacity: 0.6, depthWrite: false, side: "double" },
    tracerEnemy2: { color: 0xf0261c, emissive: 0xe0140a, emissiveIntensity: 1.6, transparent: true, opacity: 0.32, depthWrite: false, side: "double" },
    flashPlayer: { color: 0xfff8dd, emissive: 0xffe58a, emissiveIntensity: 4.2, transparent: true, opacity: 0.92, depthWrite: false, side: "double" },
    flashEnemy: { color: 0xff8e4a, emissive: 0xff2d08, emissiveIntensity: 4, transparent: true, opacity: 0.9, depthWrite: false, side: "double" },
    smoke: { color: 0x8c8275, emissive: 0x161310, emissiveIntensity: 0.2, transparent: true, opacity: 0.34, depthWrite: false, side: "double" },
    brickChip: { color: brickHex, emissive: brickHex, emissiveIntensity: 0.45, transparent: true, opacity: 0.96 },
    brickDust: { color: brickHex, emissive: 0x2a1710, emissiveIntensity: 0.35, transparent: true, opacity: 0.5, depthWrite: false, side: "double" },
    spark: { color: 0xfff4b8, emissive: 0xffc94d, emissiveIntensity: 4.5, transparent: true, opacity: 0.95, depthWrite: false },
    hotSpark: { color: 0xffffff, emissive: 0xfff0a0, emissiveIntensity: 5, transparent: true, opacity: 0.96, depthWrite: false },
    armorChip: { color: 0x9aa2ad, emissive: 0x343b44, emissiveIntensity: 0.7, metalness: 0.35, roughness: 0.42, transparent: true, opacity: 0.95 },
    shellPop: { color: 0xfff1bb, emissive: 0xffbb55, emissiveIntensity: 3.8, transparent: true, opacity: 0.9, depthWrite: false },
    spentPlayer: { color: 0xffe9a8, emissive: 0xffc95f, emissiveIntensity: 2.2, transparent: true, opacity: 0.94 },
    spentEnemy: { color: 0xff5a24, emissive: 0xe82a08, emissiveIntensity: 2.1, transparent: true, opacity: 0.94 },
  };
}

function directionVector(value) {
  if (typeof value === "string" && DIRECTIONS[value]) return { x: DIRECTIONS[value].x, y: DIRECTIONS[value].y };
  const x = Number(value?.x ?? 0);
  const y = Number(value?.y ?? 0);
  const length = Math.hypot(x, y);
  if (length > 0.0001) return { x: x / length, y: y / length };
  return { x: 1, y: 0 };
}

function shotDirection(shot) {
  if (Number.isFinite(shot?.dx) || Number.isFinite(shot?.dy)) return directionVector({ x: shot.dx, y: shot.dy });
  return directionVector(shot?.direction);
}

function randomUnit(seed) {
  let value = (seed + 0x6d2b79f5) >>> 0;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}

function setScale(mesh, x, y, z) {
  mesh.scale.set(x, y, z);
}

export function createShellFx(scene, options = {}) {
  const groundTop = options.groundTop ?? 0;
  const shotAltitude = options.shotAltitude ?? 0.55;
  const lightPool = options.lightPool ?? null;
  const quality = options.quality ?? null;
  let brickHex = rgbValue(options.brickColor ?? { r: 0.7, g: 0.3, b: 0.2 });
  const materials = new Map();
  const batches = new Map();
  const shellSlots = [];
  const tracerPool = [];
  const particlePool = [];
  const cardPool = [];
  const shellById = new Map();
  let impactSeed = 1;
  let droppedShells = 0;

  function material(name) {
    const key = name === "brickChip" || name === "brickDust" ? `${name}:${brickHex}` : name;
    if (!materials.has(key)) {
      const made = makeMaterial(materialDefinitions(brickHex)[name]);
      const [geometry, cap] = BATCHES[name];
      materials.set(key, made);
      batches.set(made, createFxBatch(scene, { name: `fx:shell:${key}`, geometry, material: made, cap }));
    }
    return materials.get(key);
  }

  function drawn() {
    const out = [];
    for (const slot of shellSlots) for (const mesh of [slot.playerBody, slot.enemyBody, slot.ring]) if (mesh.visible) out.push(mesh);
    for (const mesh of tracerPool) if (mesh.visible) out.push(mesh);
    for (const leaf of particlePool) if (leaf.active) out.push(leaf.mesh);
    for (const leaf of cardPool) if (leaf.active) out.push(leaf.mesh);
    return out;
  }

  function flush() {
    for (const mesh of drawn()) batches.get(mesh.material).add(mesh);
    for (const batch of batches.values()) batch.flush();
  }

  function idle(mesh) {
    mesh.visible = false;
    return mesh;
  }

  function show(mesh, shown) {
    mesh.visible = shown;
  }

  function createShellSlot() {
    const index = shellSlots.length;
    const playerBody = idle(new Mesh(PLAYER_GEOMETRY, material("shellPlayer")));
    const enemyBody = idle(new Mesh(ENEMY_GEOMETRY, material("shellEnemy")));
    const ring = idle(new Mesh(RING_GEOMETRY, material("heavyRing")));
    playerBody.name = `fx:shell:body:${index}:player`;
    enemyBody.name = `fx:shell:body:${index}:enemy`;
    ring.name = `fx:shell:ring:${index}`;
    const slot = {
      index,
      playerBody,
      enemyBody,
      ring,
      active: false,
      shotId: null,
      faction: "player",
      heavy: false,
      x: 0,
      z: 0,
      dx: 1,
      dz: 0,
    };
    shellSlots.push(slot);
    return slot;
  }

  function createTracer(index) {
    const mesh = new Mesh(CARD_GEOMETRY, material("tracerPlayer0"));
    mesh.visible = false;
    mesh.name = `fx:shell:tracer:${index}`;
    mesh.userData.rank = 0;
    return mesh;
  }

  function createParticle() {
    const index = particlePool.length;
    const mesh = idle(new Mesh(PARTICLE_GEOMETRY, material("spark")));
    mesh.name = `fx:shell:part:${index}`;
    const leaf = { mesh, active: false, age: 0, life: 1, priority: 0 };
    particlePool.push(leaf);
    return leaf;
  }

  function createCard() {
    const index = cardPool.length;
    const mesh = idle(new Mesh(CARD_GEOMETRY, material("smoke")));
    mesh.name = `fx:shell:card:${index}`;
    const leaf = { mesh, active: false, age: 0, life: 1, priority: 0 };
    cardPool.push(leaf);
    return leaf;
  }

  function acquireLeaf(pool, cap, create, priority) {
    let leaf = pool.find((entry) => !entry.active);
    if (!leaf && pool.length < cap) leaf = create();
    if (!leaf) {
      const candidates = pool.filter((entry) => entry.priority <= priority);
      leaf = candidates.sort((a, b) => (a.priority - b.priority) || ((b.life - b.age) - (a.life - a.age)))[0] ?? null;
    }
    if (!leaf) return null;
    leaf.active = true;
    leaf.age = 0;
    leaf.priority = priority;
    show(leaf.mesh, true);
    leaf.mesh.rotation.set(0, 0, 0);
    return leaf;
  }

  function configureParticle(leaf, spec) {
    const mesh = leaf.mesh;
    leaf.life = spec.life;
    mesh.material = spec.material;
    mesh.position.set(spec.x, spec.y, spec.z);
    mesh.rotation.set(spec.rx ?? 0, spec.ry ?? 0, spec.rz ?? 0);
    setScale(mesh, spec.sx ?? 0.1, spec.sy ?? 0.1, spec.sz ?? 0.1);
    mesh.userData = {
      ...mesh.userData,
      kind: spec.kind,
      vx: spec.vx ?? 0,
      vy: spec.vy ?? 0,
      vz: spec.vz ?? 0,
      gravity: spec.gravity ?? 0,
      spinX: spec.spinX ?? 0,
      spinY: spec.spinY ?? 0,
      spinZ: spec.spinZ ?? 0,
      bounces: 0,
      bounce: spec.bounce ?? false,
      floorY: spec.floorY ?? groundTop,
      startScale: spec.startScale ?? 1,
      endScale: spec.endScale ?? 0.2,
      baseX: spec.sx ?? 0.1,
      baseY: spec.sy ?? 0.1,
      baseZ: spec.sz ?? 0.1,
    };
  }

  function configureCard(leaf, spec) {
    const mesh = leaf.mesh;
    leaf.life = spec.life;
    mesh.material = spec.material;
    mesh.position.set(spec.x, spec.y, spec.z);
    setScale(mesh, spec.sx ?? 0.4, 1, spec.sz ?? 0.4);
    mesh.rotation.set(spec.rx ?? 0, spec.ry ?? 0, spec.rz ?? 0);
    mesh.userData = {
      ...mesh.userData,
      kind: spec.kind,
      cross: spec.cross ?? 0,
      vx: spec.vx ?? 0,
      vy: spec.vy ?? 0,
      vz: spec.vz ?? 0,
      growth: spec.growth ?? 0,
      startScale: spec.startScale ?? 1,
      endScale: spec.endScale ?? 1,
      baseX: spec.sx ?? 0.4,
      baseZ: spec.sz ?? 0.4,
    };
  }

  function spawnParticle(spec, priority = 1) {
    const leaf = acquireLeaf(particlePool, SHELL_FX_CAP.particles, createParticle, priority);
    if (!leaf) return null;
    configureParticle(leaf, spec);
    return leaf;
  }

  function spawnCard(spec, priority = 1) {
    const leaf = acquireLeaf(cardPool, SHELL_FX_CAP.cards, createCard, priority);
    if (!leaf) return null;
    configureCard(leaf, spec);
    return leaf;
  }

  function acquireShell(shot) {
    if (shellById.has(shot.id)) return shellById.get(shot.id);
    let slot = shellSlots.find((entry) => !entry.active);
    if (!slot && shellSlots.length < SHELL_FX_CAP.shells) slot = createShellSlot();
    if (!slot) {
      droppedShells += 1;
      return null;
    }
    slot.active = true;
    slot.shotId = shot.id;
    shellById.set(shot.id, slot);
    return slot;
  }

  function hideShell(slot) {
    slot.active = false;
    slot.shotId = null;
    show(slot.playerBody, false);
    show(slot.enemyBody, false);
    show(slot.ring, false);
  }

  function syncShots(shots) {
    const liveIds = new Set();
    for (const shot of shots ?? []) {
      if (!shot || shot.id == null) continue;
      liveIds.add(shot.id);
      const slot = acquireShell(shot);
      if (!slot) continue;
      const direction = shotDirection(shot);
      const faction = shot.faction === "enemy" || shot.enemy === true ? "enemy" : "player";
      const heavy = shot.enemyDamage !== undefined;
      slot.faction = faction;
      slot.heavy = heavy;
      slot.x = shot.x;
      slot.z = shot.y;
      slot.lift = Number.isFinite(shot.h) ? shot.h : 0;
      slot.dx = direction.x;
      slot.dz = direction.y;
      const body = faction === "player" ? slot.playerBody : slot.enemyBody;
      const other = faction === "player" ? slot.enemyBody : slot.playerBody;
      show(body, true);
      show(other, false);
      body.position.set(shot.x, shotAltitude + slot.lift, shot.y);
      scratchDirection.set(direction.x, 0, direction.y).normalize();
      body.quaternion.setFromUnitVectors(SHELL_AXIS, scratchDirection);
      const heavyScale = heavy ? 1.34 : 1;
      setScale(body, heavyScale, heavyScale, heavyScale);
      body.userData = { ...body.userData, faction, heavy, shotId: shot.id };
      show(slot.ring, heavy);
      if (heavy) {
        slot.ring.position.copy(body.position);
        slot.ring.quaternion.setFromUnitVectors(RING_AXIS, scratchDirection);
        slot.ring.scale.set(heavyScale, heavyScale, heavyScale);
        slot.ring.userData = { ...slot.ring.userData, faction, shotId: shot.id };
      }
    }
    for (const [id, slot] of [...shellById]) {
      if (!liveIds.has(id)) {
        shellById.delete(id);
        hideShell(slot);
      }
    }
    updateTracers();
    return liveIds.size > 0;
  }

  function updateTracers() {
    while (tracerPool.length < SHELL_FX_CAP.tracerCards) tracerPool.push(createTracer(tracerPool.length));
    const active = shellSlots.filter((slot) => slot.active);
    const perShell = Math.max(1, Math.min(3, Math.floor(SHELL_FX_CAP.tracerCards / Math.max(1, active.length))));
    let cursor = 0;
    for (const slot of active) {
      for (let rank = 0; rank < perShell && cursor < tracerPool.length; rank += 1) {
        const mesh = tracerPool[cursor];
        const enemy = slot.faction === "enemy";
        const spacing = enemy ? 0.62 : 0.3;
        const distance = (enemy ? 0.5 : 0.26) + (rank + 1) * spacing;
        const length = (enemy ? 0.7 : 0.34) + rank * 0.1;
        const width = Math.max(0.055, enemy ? 0.26 - rank * 0.07 : 0.105 - rank * 0.018);
        show(mesh, true);
        mesh.material = material(`tracer${enemy ? "Enemy" : "Player"}${rank}`);
        mesh.position.set(slot.x - slot.dx * distance, shotAltitude + (slot.lift ?? 0), slot.z - slot.dz * distance);
        mesh.rotation.set(0, Math.atan2(slot.dx, slot.dz), 0);
        mesh.scale.set(width, 1, length);
        mesh.userData = { ...mesh.userData, faction: slot.faction, rank, shotId: slot.shotId };
        cursor += 1;
      }
    }
    for (; cursor < tracerPool.length; cursor += 1) {
      const mesh = tracerPool[cursor];
      show(mesh, false);
    }
  }

  function pulseMuzzle(event, direction, enemy) {
    if (!lightPool || quality?.preset?.pulses === false) return;
    lightPool.pulse({
      x: event.x,
      y: shotAltitude + 0.2,
      z: event.y,
      color: enemy ? [1, 74 / 255, 24 / 255] : [1, 229 / 255, 154 / 255],
      intensity: enemy ? 1.1 : 1.25,
      range: 4,
      duration: 0.08,
      priority: 1,
    });
  }

  function muzzle(event, enemy) {
    const direction = directionVector(event.heading ?? event.direction);
    const yaw = Math.atan2(direction.x, direction.y);
    const materialName = enemy ? "flashEnemy" : "flashPlayer";
    for (const cross of [0, 1]) {
      spawnCard({
        kind: "muzzle-flash",
        cross,
        x: event.x + direction.x * 0.18,
        y: shotAltitude + 0.25,
        z: event.y + direction.y * 0.18,
        life: 0.06,
        material: material(materialName),
        sx: 0.84,
        sz: 0.3,
        ry: yaw + cross * Math.PI * 0.5,
        rx: cross === 0 ? 0.18 : -0.18,
        startScale: 1,
        endScale: 0.55,
      }, 2);
    }
    spawnCard({
      kind: "muzzle-smoke",
      x: event.x + direction.x * 0.382,
      y: shotAltitude + 0.03,
      z: event.y + direction.y * 0.382,
      life: 0.45,
      material: material("smoke"),
      sx: 0.28,
      sz: 0.28,
      ry: yaw,
      vx: direction.x * 0.55,
      vy: 0.25,
      vz: direction.y * 0.55,
      growth: 1.8,
      endScale: 1.9,
    }, 1);
    pulseMuzzle(event, direction, enemy);
  }

  function impactDirection(event) {
    if (event.heading) return directionVector(event.heading);
    if (event.direction) return directionVector(event.direction);
    let best = null;
    let bestDistance = Infinity;
    for (const slot of shellSlots) {
      if (!slot.active) continue;
      const distance = Math.hypot(slot.x - event.x, slot.z - event.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = slot;
      }
    }
    return best && bestDistance < 1.25 ? { x: best.dx, y: best.dz } : { x: 1, y: 0 };
  }

  function seed() {
    impactSeed = (impactSeed + 1) >>> 0;
    return impactSeed;
  }

  function brickImpact(event) {
    const direction = impactDirection(event);
    const baseX = event.x - direction.x * 0.46;
    const baseY = shotAltitude;
    const baseZ = event.y - direction.y * 0.46;
    const count = 6 + Math.floor(randomUnit(seed()) * 3);
    spawnCard({
      kind: "brick-dust",
      x: event.x,
      y: baseY,
      z: event.y,
      life: 0.5,
      material: material("brickDust"),
      sx: 0.42,
      sz: 0.42,
      ry: Math.atan2(direction.x, direction.y),
      vx: -direction.x * 0.25,
      vy: 0.25,
      vz: -direction.y * 0.25,
      growth: 1.6,
      endScale: 2.2,
    }, 1);
    for (let i = 0; i < count; i += 1) {
      const a = randomUnit(seed()) * Math.PI * 2;
      const speed = 1.4 + randomUnit(seed()) * 1.9;
      spawnParticle({
        kind: "brick-chip",
        x: baseX,
        y: baseY,
        z: baseZ,
        life: 0.72 + randomUnit(seed()) * 0.24,
        material: material("brickChip"),
        sx: 0.11 + randomUnit(seed()) * 0.08,
        sy: 0.08 + randomUnit(seed()) * 0.06,
        sz: 0.12 + randomUnit(seed()) * 0.08,
        vx: Math.cos(a) * speed - direction.x * 1.6,
        vy: 2 + randomUnit(seed()) * 2.4,
        vz: Math.sin(a) * speed - direction.y * 1.6,
        gravity: 8.5,
        spinX: 5 + randomUnit(seed()) * 8,
        spinY: 4 + randomUnit(seed()) * 8,
        spinZ: 5 + randomUnit(seed()) * 8,
        bounce: true,
        floorY: groundTop + 0.05,
        endScale: 0.35,
      }, 1);
    }
  }

  function sparkBurst(kind, event, count, materialName, speed, life, priority = 2) {
    const direction = impactDirection(event);
    const baseX = event.x - direction.x * 0.38;
    const baseY = shotAltitude;
    const baseZ = event.y - direction.y * 0.38;
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + randomUnit(seed()) * 0.24;
      spawnParticle({
        kind,
        x: baseX,
        y: baseY,
        z: baseZ,
        life: life * (0.85 + randomUnit(seed()) * 0.3),
        material: material(materialName),
        sx: 0.065,
        sy: 0.065,
        sz: 0.3,
        ry: Math.atan2(Math.cos(angle), Math.sin(angle)),
        vx: Math.cos(angle) * speed,
        vy: 0.5 + randomUnit(seed()) * 1.1,
        vz: Math.sin(angle) * speed,
        gravity: 2.2,
        spinX: 9,
        spinY: 7,
        spinZ: 8,
        endScale: 0.2,
      }, priority);
    }
  }

  function steelImpact(event) {
    const direction = impactDirection(event);
    sparkBurst("steel-spark", event, 6, "hotSpark", 3.2, 0.22, 2);
    const enemy = event.source === "enemy" || event.enemy === true;
    spawnParticle({
      kind: "spent-shell",
      x: event.x - direction.x * 0.38,
      y: shotAltitude,
      z: event.y - direction.y * 0.38,
      life: 0.9,
      material: material(enemy ? "spentEnemy" : "spentPlayer"),
      sx: 0.13,
      sy: 0.13,
      sz: 0.42,
      vx: -direction.x * 4.3 + direction.y * 0.55,
      vy: 2.5,
      vz: -direction.y * 4.3 - direction.x * 0.55,
      gravity: 7.5,
      spinX: 11,
      spinY: 8,
      spinZ: 13,
      bounce: true,
      floorY: groundTop + 0.1,
      endScale: 0.55,
    }, 2);
  }

  function boundaryImpact(event) {
    sparkBurst("boundary-spark", event, 2, "spark", 1.8, 0.16, 1);
  }

  function tankImpact(event) {
    sparkBurst("tank-spark", event, 4, "spark", 2.6, 0.2, 2);
    const direction = impactDirection(event);
    spawnParticle({
      kind: "armor-chip",
      x: event.x - direction.x * 0.38,
      y: shotAltitude,
      z: event.y - direction.y * 0.38,
      life: 0.62,
      material: material("armorChip"),
      sx: 0.14,
      sy: 0.09,
      sz: 0.12,
      vx: -direction.x * 1.8,
      vy: 2.4,
      vz: -direction.y * 1.8,
      gravity: 8,
      spinX: 7,
      spinY: 9,
      spinZ: 6,
      bounce: true,
      floorY: groundTop + 0.06,
      endScale: 0.35,
    }, 2);
  }

  function armourImpact(event) {
    if (event.zone === "rear") {
      sparkBurst("armour-spark", event, 7, "hotSpark", 3, 0.24, 3);
      tankImpact(event);
    } else if (event.zone === "side") tankImpact(event);
    else sparkBurst("armour-spark", event, 2, "spark", 2, 0.16, 1);
  }

  function shellPop(event) {
    sparkBurst("shell-pop", event, 3, "shellPop", 1.5, 0.14, 1);
  }

  function expiredPuff(event) {
    spawnCard({
      kind: "expired-puff",
      x: event.x,
      y: shotAltitude,
      z: event.y,
      life: 0.24,
      material: material("smoke"),
      sx: 0.18,
      sz: 0.18,
      growth: 1.3,
      endScale: 1.8,
    }, 0);
  }

  function handleEvent(event) {
    if (!event || typeof event.type !== "string") return false;
    if (event.type === "shot-fired" || event.type === "enemy-shot-fired") {
      muzzle(event, event.type === "enemy-shot-fired" || event.enemy === true || event.source === "enemy");
      return true;
    }
    if (event.type === "brick-hit") {
      brickImpact(event);
      return true;
    }
    if (event.type === "wall-hit") {
      const element = event.element ?? ARENA_ELEMENT[event.material];
      if (element === "water" || Number.isFinite(event.altitude)) return false;
      if (element === "steel") steelImpact(event);
      else if (element === "boundary") boundaryImpact(event);
      else brickImpact(event);
      return true;
    }
    if (event.type === "shell-ricochet") {
      sparkBurst("ricochet-spark", event, 5, "hotSpark", 3.4, 0.2, 2);
      return true;
    }
    if (event.type === "armour-hit") {
      if (event.ricochet === true) return false;
      armourImpact(event);
      return true;
    }
    if (event.type === "tank-hit") {
      if (event.destroyed === true || event.blocked === true || event.zone !== undefined) return false;
      tankImpact(event);
      return true;
    }
    if (event.type === "shots-collided") {
      shellPop(event);
      return true;
    }
    if (event.type === "shot-expired") {
      if (event.cause === "bounds") boundaryImpact(event);
      else if (event.cause === "lifetime") expiredPuff(event);
      else return false;
      return true;
    }
    return false;
  }

  function stepLeaf(leaf, dt) {
    const mesh = leaf.mesh;
    const data = mesh.userData;
    leaf.age += dt;
    if (leaf.age >= leaf.life) {
      leaf.active = false;
      show(mesh, false);
      return;
    }
    mesh.position.x += (data.vx ?? 0) * dt;
    mesh.position.y += (data.vy ?? 0) * dt;
    mesh.position.z += (data.vz ?? 0) * dt;
    if ((data.gravity ?? 0) !== 0) data.vy -= data.gravity * dt;
    if (data.bounce && data.vy < 0 && mesh.position.y <= data.floorY && data.bounces < 1) {
      mesh.position.y = data.floorY;
      data.vy = -data.vy * 0.38;
      data.vx *= 0.55;
      data.vz *= 0.55;
      data.bounces += 1;
    }
    mesh.rotation.x += (data.spinX ?? 0) * dt;
    mesh.rotation.y += (data.spinY ?? 0) * dt;
    mesh.rotation.z += (data.spinZ ?? 0) * dt;
    const t = Math.max(0, Math.min(1, leaf.age / leaf.life));
    const factor = Math.max(0.001, (data.startScale ?? 1) + ((data.endScale ?? 1) - (data.startScale ?? 1)) * t);
    mesh.scale.set((data.baseX ?? 0.1) * factor, (data.baseY ?? 1) * (data.baseY === undefined ? 1 : factor), (data.baseZ ?? 0.1) * factor);
    if (data.growth) mesh.position.y += 0.02 * dt;
  }

  function step(dt) {
    let active = false;
    for (const pool of [particlePool, cardPool]) {
      for (const leaf of pool) {
        if (!leaf.active) continue;
        stepLeaf(leaf, dt);
        if (leaf.active) active = true;
      }
    }
    return active;
  }

  function clear() {
    shellSlots.length = 0;
    tracerPool.length = 0;
    particlePool.length = 0;
    cardPool.length = 0;
    shellById.clear();
    droppedShells = 0;
    flush();
  }

  for (const name of Object.keys(BATCHES)) material(name);

  return {
    bindStage({ brickColor } = {}) {
      clear();
      brickHex = rgbValue(brickColor ?? options.brickColor ?? { r: 0.7, g: 0.3, b: 0.2 });
    },
    update(slice, events = [], dt = 0) {
      let dirty = false;
      for (const event of events ?? []) dirty = handleEvent(event) || dirty;
      dirty = syncShots(slice?.shots) || dirty;
      dirty = step(Math.max(0, dt)) || dirty;
      flush();
      return dirty;
    },
    clear,
    drawn,
    snapshot() {
      const liveParticles = particlePool.filter((leaf) => leaf.active).length;
      const liveCards = cardPool.filter((leaf) => leaf.active).length;
      const liveShells = shellSlots.filter((slot) => slot.active).length;
      const liveTracers = tracerPool.filter((mesh) => mesh.visible !== false).length;
      return {
        pools: {
          shells: shellSlots.length,
          tracerCards: tracerPool.length,
          particles: particlePool.length,
          cards: cardPool.length,
        },
        live: {
          shells: liveShells,
          tracerCards: liveTracers,
          particles: liveParticles,
          cards: liveCards,
          total: liveShells + liveTracers + liveParticles + liveCards,
        },
        caps: SHELL_FX_CAP,
        droppedShells,
        materials: materials.size,
      };
    },
  };
}
