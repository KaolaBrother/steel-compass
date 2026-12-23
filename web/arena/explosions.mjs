import { Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D } from "@vrpai/sdk";
import { blastChannels, debrisOffsets } from "../blast-fx.mjs";
import { createFadeBatch, createFxBatch, linearRgb } from "../fx-batch.mjs";
import { mergeUv2Geometries, uv2BoxGeometry, uv2SphereGeometry } from "../fx-cards.mjs";
import { enter, leave, stow } from "../fx-park.mjs";
import { unitOf } from "./sides.mjs";

export const EXPLOSIONS = Object.freeze({
  blast: Object.freeze({
    missile: 1.6,
    lift: 0.3,
    flash: Object.freeze({ life: 0.32, grow: 0.09, reach: 0.85, color: 0xfff2c4, emissive: 0xffc861, intensity: 5.5 }),
    fireball: Object.freeze({ life: 0.8, size: Object.freeze([0.5, 0.95]), rise: 1.3, color0: 0xffc04a, color1: 0x3b3430, emissive: 0xffa040, heat: 0.45, intensity: Object.freeze([3.8, 0]), opacity: 0.94 }),
    smoke: Object.freeze({ delay: 0.12, life: Object.freeze({ high: 1.9, low: 1.4 }), size: Object.freeze([0.5, 1.25]), rise: 1.1, color0: 0x8b867e, color1: 0x5d5b58, opacity: 0.46 }),
    dust: Object.freeze({ life: 0.62, size: Object.freeze([0.3, 1.5]), height: 0.24, color: 0xb9a17a, opacity: 0.6 }),
    debris: Object.freeze({ count: Object.freeze({ high: 7, medium: 7, low: 3 }), size: 0.14, life: 1.05, color: 0x2f2a24, ember: 0xff5a10, gravity: 9.8 }),
    light: Object.freeze({ color: Object.freeze([1, 0.62, 0.28]), intensity: 32, range: 7, duration: 0.36, priority: 5 }),
  }),
  calm: Object.freeze({ flash: 0.16, smoke: 0.3, reach: 0.6, intensity: 2.4, opacity: 0.4 }),
  trail: Object.freeze({ life: Object.freeze({ high: 0.9, low: 0.7 }), size: Object.freeze({ high: Object.freeze([0.3, 0.78]), low: Object.freeze([0.38, 0.88]) }), rise: 0.45, hot: 0xffb347, smoke: 0x9b9893, opacity: 0.72 }),
  flame: Object.freeze({ life: 0.5, size: Object.freeze([0.5, 0.12]), rise: 1.9, color0: 0xffc65a, color1: 0xd8420e, emissive: 0xff7a1c, intensity: Object.freeze([3.4, 1.1]), opacity: 0.92 }),
  fume: Object.freeze({ life: 2, size: Object.freeze([0.26, 0.92]), rise: 1.25, drift: 0.35, color0: 0x4c453f, color1: 0x8d8983, opacity: 0.4 }),
  caps: Object.freeze({
    high: Object.freeze({ puff: 40, flash: 8, fireball: 8, smoke: 8, dust: 8, debris: 48, flame: 24, fume: 30 }),
    medium: Object.freeze({ puff: 32, flash: 8, fireball: 8, smoke: 8, dust: 8, debris: 36, flame: 14, fume: 18 }),
    low: Object.freeze({ puff: 22, flash: 6, fireball: 6, smoke: 6, dust: 6, debris: 18, flame: 6, fume: 7 }),
  }),
  batch: Object.freeze({
    fire: Object.freeze({ cap: 72, opacity: 0.92, body: 0.5, floor: 0.5, order: 1 }),
    chips: Object.freeze({ cap: 80 }),
    smoke: Object.freeze({ cap: 28, order: 2, shade: Object.freeze([0.74, 0.68, 0.62]), levels: Object.freeze([0.05, 0.11, 0.18, 0.26, 0.34, 0.42, 0.56, 0.72]) }),
  }),
});

export const UNIT_BULK = Object.freeze({
  wasp: 0.5, scout: 0.92, fast: 0.88, basic: 1, sapper: 1, mortar: 1.05, rail: 1.05, mender: 1.05, vanguard: 1.05, convoy: 1.1, hauler: 1.35, power: 1.12,
  aegis: 1.15, bastion: 1.2, armor: 1.22, bulwark: 1.35, strongpoint: 1.35, winch: 1.35, battery: 1.4, ram: 1.4, gunboat: 1.5,
  warden: 1.6, marshal: 1.75, crown: 2.3, hive: 2.3, barracks: 1.8, hq: 2.2,
  train: 2.1, "gun-car": 1.6, "troop-car": 1.6,
  command: 1.15, transport: 1.5, truck: 1.3, "drone-truck": 1.4, copter: 1.4,
});

export function unitBulk(kind) {
  return UNIT_BULK[unitOf(kind)] ?? 1;
}

const CLUSTERED = new Set(["fireball", "smoke"]);
const BATCHED = new Set(["puff", "debris", "flame", "fume"]);
const SHRINKING = new Set(["debris", "flame"]);

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function easeOut(t) {
  return 1 - (1 - t) * (1 - t);
}

function swell(age, grow, life) {
  if (age <= grow) return Math.max(0.01, easeOut(clamp01(age / grow)));
  const left = 1 - clamp01((age - grow) / (life - grow));
  return Math.max(0.01, left * left);
}

function mixColor(a, b, t) {
  const channel = (shift) => {
    const x = (a >> shift) & 255;
    const y = (b >> shift) & 255;
    return Math.round(x + (y - x) * t);
  };
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

export function hash(seed, salt) {
  const value = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

let clusterCache = null;
let emberCache = null;

function cluster(seed, segments, rings) {
  const lobes = [{ x: 0, y: 0, z: 0, s: 0.72 }];
  for (let i = 0; i < 6; i += 1) {
    const angle = i * 2.3999632 + hash(seed, i) * 0.6;
    const r = 0.42 + hash(seed, i + 10) * 0.22;
    const y = (hash(seed, i + 20) - 0.35) * 0.55;
    const s = 0.42 + hash(seed, i + 30) * 0.2;
    lobes.push({ x: Math.cos(angle) * r, y, z: Math.sin(angle) * r, s });
  }
  return mergeUv2Geometries(uv2SphereGeometry(1, segments, rings), lobes.map((l) => ({ x: l.x, y: l.y, z: l.z, sx: l.s, sy: l.s, sz: l.s })));
}

export function clusterGeometries() {
  clusterCache ??= [3, 11, 29].map((seed) => cluster(seed, 10, 7));
  return clusterCache;
}

function emberGeometry() {
  emberCache ??= cluster(5, 7, 5);
  return emberCache;
}

const GEOMETRY = Object.freeze({
  flash: () => uv2SphereGeometry(1, 14, 10),
  fireball: (variant) => clusterGeometries()[variant % 3],
  smoke: (variant) => clusterGeometries()[(variant + 1) % 3],
  dust: () => uv2SphereGeometry(1, 18, 6),
});

export function createExplosions(scene, { height = () => 0, quality = null, lightPool = null } = {}) {
  const level = () => (Object.hasOwn(EXPLOSIONS.caps, quality?.preset?.name ?? "") ? quality.preset.name : "high");
  const tier = () => (level() === "low" ? "low" : "high");
  const pools = new Map();
  const stats = { blasts: 0, calm: 0, puffs: 0, flames: 0, fumes: 0, reclaimed: 0 };
  const P = EXPLOSIONS.batch;
  const fire = createFxBatch(scene, { name: "fx:blast:fire", geometry: emberGeometry(), material: new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: P.fire.opacity, depthWrite: false }), cap: P.fire.cap, renderOrder: P.fire.order });
  const chips = createFxBatch(scene, { name: "fx:blast:chips", geometry: uv2BoxGeometry(1, 1, 1), material: new MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 }), cap: P.chips.cap });
  const smoke = createFadeBatch(scene, {
    name: "fx:blast:haze",
    geometry: emberGeometry(),
    levels: P.smoke.levels,
    material: (opacity) => new MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity, depthWrite: false, roughness: 1, metalness: 0 }),
    cap: P.smoke.cap,
    renderOrder: P.smoke.order,
  });
  let seed = 0;

  function pool(kind) {
    if (!pools.has(kind)) pools.set(kind, []);
    return pools.get(kind);
  }

  function grow(kind, variant) {
    const list = pool(kind);
    if (BATCHED.has(kind)) {
      const leaf = { kind, variant: 0, mesh: new Object3D(), material: {}, active: false };
      list.push(leaf);
      return leaf;
    }
    const material = new MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 1, depthWrite: false, roughness: 1, metalness: 0 });
    const mesh = new Mesh(GEOMETRY[kind](variant), material);
    mesh.name = `fx:blast:${kind}:${list.length}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    stow(scene, mesh);
    const leaf = { kind, variant: variant % 3, mesh, material, active: false };
    list.push(leaf);
    return leaf;
  }

  function drawChip(node, color, ember = 0, glow = 0) {
    if (glow <= P.fire.floor) return chips.add(node, linearRgb(color));
    return drawFire(node, color, ember, glow);
  }

  function drawFire(node, color, ember, glow) {
    const body = linearRgb(color, P.fire.body);
    const heat = linearRgb(ember, glow);
    return fire.add(node, [body[0] + heat[0], body[1] + heat[1], body[2] + heat[2]]);
  }

  function drawSmoke(node, color, opacity) {
    return smoke.add(node, opacity, linearRgb(color).map((v, i) => v * P.smoke.shade[i]));
  }

  function draw(leaf) {
    const { color, emissive, emissiveIntensity, opacity } = leaf.material;
    if (leaf.kind === "debris") {
      drawChip(leaf.mesh, color, emissive, emissiveIntensity);
      return;
    }
    if (leaf.kind === "flame" || emissiveIntensity > P.fire.floor) drawFire(leaf.mesh, color, emissive, emissiveIntensity);
    else drawSmoke(leaf.mesh, color, opacity);
  }

  function acquire(kind, variant = 0) {
    const list = pool(kind);
    let leaf = list.find((l) => !l.active && l.variant === variant % 3) ?? (CLUSTERED.has(kind) ? null : list.find((l) => !l.active));
    if (!leaf && list.length < EXPLOSIONS.caps[level()][kind]) leaf = grow(kind, variant);
    leaf ??= list.find((l) => !l.active);
    if (!leaf) {
      let oldest = null;
      for (const l of list) if (l.active && (!oldest || l.age / l.life > oldest.age / oldest.life)) oldest = l;
      if (!oldest || oldest.age / oldest.life < 0.35) return null;
      if (!BATCHED.has(kind)) leave(oldest.mesh);
      stats.reclaimed += 1;
      leaf = oldest;
    }
    return leaf;
  }

  function spawn(kind, spec, variant = 0) {
    const leaf = acquire(kind, variant);
    if (!leaf) return null;
    Object.assign(leaf, {
      active: true,
      age: -(spec.delay ?? 0),
      life: spec.life,
      x: spec.x,
      y: spec.y,
      z: spec.z,
      vx: spec.vx ?? 0,
      vy: spec.vy ?? 0,
      vz: spec.vz ?? 0,
      gravity: spec.gravity ?? 0,
      floor: spec.floor ?? null,
      spin: spec.spin ?? 0,
      yaw: spec.yaw ?? 0,
      sx: spec.sx ?? 1,
      sy: spec.sy ?? spec.sx ?? 1,
      sz: spec.sz ?? spec.sx ?? 1,
      s0: spec.s0 ?? 1,
      s1: spec.s1 ?? 1,
      scaleOf: spec.scaleOf ?? null,
      color0: spec.color0,
      color1: spec.color1 ?? spec.color0,
      heat: spec.heat ?? 1,
      e0: spec.e0 ?? 0,
      e1: spec.e1 ?? 0,
      emissive: spec.emissive ?? spec.color0,
      opacity: spec.opacity ?? 1,
      fadeAt: spec.fadeAt ?? 0.6,
    });
    leaf.mesh.position.set(leaf.x, leaf.y, leaf.z);
    leaf.mesh.rotation.set(spec.rx ?? 0, leaf.yaw, spec.rz ?? 0);
    leaf.material.emissive = leaf.emissive;
    if (leaf.age >= 0) place(leaf, 0);
    return leaf;
  }

  function place(leaf, dt) {
    const t = clamp01(leaf.age / leaf.life);
    leaf.vy -= leaf.gravity * dt;
    leaf.x += leaf.vx * dt;
    leaf.y += leaf.vy * dt;
    leaf.z += leaf.vz * dt;
    if (leaf.floor !== null && leaf.y < leaf.floor) {
      leaf.y = leaf.floor;
      leaf.vx *= 0.3;
      leaf.vz *= 0.3;
      leaf.vy = 0;
      leaf.gravity = 0;
      leaf.spin *= 0.3;
    }
    leaf.mesh.position.set(leaf.x, leaf.y, leaf.z);
    if (leaf.spin !== 0) leaf.mesh.rotation.set(leaf.spin * leaf.age, leaf.yaw + leaf.spin * 0.6 * leaf.age, 0);
    const fade = t <= leaf.fadeAt ? 1 : 1 - (t - leaf.fadeAt) / Math.max(1e-6, 1 - leaf.fadeAt);
    const s = (leaf.scaleOf ? leaf.scaleOf(leaf.age) : leaf.s0 + (leaf.s1 - leaf.s0) * easeOut(t)) * (SHRINKING.has(leaf.kind) ? Math.sqrt(Math.max(0, fade)) : 1);
    leaf.mesh.scale.set(Math.max(0.001, leaf.sx * s), Math.max(0.001, leaf.sy * s), Math.max(0.001, leaf.sz * s));
    const heat = clamp01(t / leaf.heat);
    leaf.material.color = mixColor(leaf.color0, leaf.color1, heat);
    leaf.material.emissiveIntensity = Math.max(0, leaf.e0 + (leaf.e1 - leaf.e0) * heat);
    leaf.material.opacity = Math.max(0.02, leaf.opacity * fade);
    if (!BATCHED.has(leaf.kind)) enter(scene, leaf.mesh);
  }

  function blast(x, z, altitude, radius, { paint = null, debris = null, light = {}, hot = 1, glare = 1 } = {}) {
    const B = EXPLOSIONS.blast;
    const t = tier();
    const ground = height(x, z);
    const k = radius / B.missile;
    const y = Math.max(Number.isFinite(altitude) ? altitude : ground, ground + B.lift * k);
    seed += 1;
    const yaw = hash(seed, 1) * Math.PI * 2;
    spawn("flash", {
      x,
      y,
      z,
      life: B.flash.life,
      scaleOf: (age) => radius * B.flash.reach * Math.sqrt(glare) * swell(age, B.flash.grow, B.flash.life),
      color0: B.flash.color,
      emissive: B.flash.emissive,
      e0: B.flash.intensity * glare,
      e1: 0.4,
      opacity: 0.96,
      fadeAt: 0.35,
    });
    spawn("fireball", {
      x,
      y: y + 0.15 * k,
      z,
      vy: B.fireball.rise * k,
      yaw,
      spin: 0.6,
      life: B.fireball.life * Math.sqrt(hot),
      sx: radius,
      s0: B.fireball.size[0],
      s1: B.fireball.size[1],
      color0: B.fireball.color0,
      color1: B.fireball.color1,
      emissive: B.fireball.emissive,
      heat: Math.min(1, B.fireball.heat * hot),
      e0: B.fireball.intensity[0],
      e1: B.fireball.intensity[1],
      opacity: B.fireball.opacity,
      fadeAt: 0.3,
    }, seed);
    spawn("smoke", {
      delay: B.smoke.delay,
      x,
      y: y + 0.35 * k,
      z,
      vy: B.smoke.rise * k,
      yaw: yaw + 1.3,
      spin: 0.25,
      life: B.smoke.life[t],
      sx: B.missile * Math.sqrt(k),
      s0: B.smoke.size[0],
      s1: B.smoke.size[1],
      color0: B.smoke.color0,
      color1: B.smoke.color1,
      opacity: B.smoke.opacity,
      fadeAt: 0.3,
    }, seed);
    dust(x, z, radius);
    for (const [i, off] of debrisOffsets(seed, (debris ?? B.debris.count)[level()]).entries()) {
      const size = B.debris.size * Math.sqrt(k) * (0.7 + hash(seed, i + 40) * 0.6);
      spawn("debris", {
        x: x + off.cos * 0.2 * k,
        y: y + 0.1,
        z: z + off.sin * 0.2 * k,
        vx: off.cos * off.speed * k,
        vy: off.lift * (0.9 + 0.3 * k),
        vz: off.sin * off.speed * k,
        gravity: B.debris.gravity,
        floor: ground + size * 0.5,
        spin: off.spin,
        yaw: hash(seed, i + 60) * Math.PI,
        life: B.debris.life,
        sx: size,
        sy: size * (0.6 + hash(seed, i + 80) * 0.6),
        sz: size * (0.8 + hash(seed, i + 90) * 0.7),
        color0: 0xff9a3c,
        color1: paint ? paint[i % paint.length] : B.debris.color,
        emissive: B.debris.ember,
        heat: 0.35,
        e0: 2.2,
        e1: 0,
        opacity: 1,
        fadeAt: 0.75,
      });
    }
    if (light && lightPool && typeof lightPool.pulse === "function" && quality?.preset?.pulses !== false) {
      const L = { ...B.light, ...light };
      lightPool.pulse({ x, y: ground + 1.2 * k, z, color: L.color, intensity: L.intensity * k, range: L.range * k, duration: L.duration, priority: L.priority });
    }
    stats.blasts += 1;
  }

  function dust(x, z, radius) {
    const D = EXPLOSIONS.blast.dust;
    spawn("dust", {
      x,
      y: height(x, z) + 0.06,
      z,
      life: D.life,
      sx: radius,
      sy: radius * D.height,
      sz: radius,
      scaleOf: (age) => Math.max(D.size[0], blastChannels(age, D.life, D.size[1]).ring.radius),
      color0: D.color,
      opacity: D.opacity,
      fadeAt: 0.3,
    });
  }

  function calm(x, z, radius) {
    const C = EXPLOSIONS.calm;
    const B = EXPLOSIONS.blast;
    const y = height(x, z) + 0.5 * radius;
    seed += 1;
    spawn("flash", { x, y, z, life: C.flash, s0: radius * 0.3, s1: radius * C.reach, color0: B.flash.color, emissive: B.flash.emissive, e0: C.intensity, e1: 0.4, opacity: 0.8, fadeAt: 0.2 });
    spawn("smoke", { x, y, z, life: C.smoke, sx: radius, s0: 0.5, s1: 0.8, color0: B.smoke.color0, color1: B.smoke.color1, opacity: C.opacity, fadeAt: 0.2 }, seed);
    stats.calm += 1;
  }

  function puff(x, y, z, scale = 1) {
    const T = EXPLOSIONS.trail;
    const leaf = spawn("puff", {
      x: x + (hash(stats.puffs, 1) - 0.5) * 0.1,
      y,
      z: z + (hash(stats.puffs, 2) - 0.5) * 0.1,
      vy: T.rise,
      life: T.life[tier()],
      sx: scale,
      s0: T.size[tier()][0],
      s1: T.size[tier()][1],
      color0: T.hot,
      color1: T.smoke,
      emissive: 0xff6a10,
      heat: 0.22,
      e0: 2.6,
      e1: 0,
      opacity: T.opacity,
      fadeAt: 0.3,
    });
    if (leaf) stats.puffs += 1;
  }

  function flame(x, y, z, scale = 1) {
    const F = EXPLOSIONS.flame;
    const n = stats.flames;
    const leaf = spawn("flame", {
      x: x + (hash(n, 3) - 0.5) * 0.5 * scale,
      y,
      z: z + (hash(n, 4) - 0.5) * 0.5 * scale,
      vy: F.rise * (0.8 + hash(n, 5) * 0.5) * Math.sqrt(scale),
      yaw: hash(n, 6) * Math.PI * 2,
      life: F.life * (0.8 + hash(n, 7) * 0.4),
      sx: scale * 0.85,
      sy: scale * 1.25,
      sz: scale * 0.85,
      s0: F.size[0],
      s1: F.size[1],
      color0: F.color0,
      color1: F.color1,
      emissive: F.emissive,
      e0: F.intensity[0],
      e1: F.intensity[1],
      opacity: F.opacity,
      fadeAt: 0.6,
    }, n);
    if (leaf) stats.flames += 1;
  }

  function fume(x, y, z, scale = 1) {
    const F = EXPLOSIONS.fume;
    const n = stats.fumes;
    const leaf = spawn("fume", {
      x: x + (hash(n, 8) - 0.5) * 0.3 * scale,
      y,
      z: z + (hash(n, 9) - 0.5) * 0.3 * scale,
      vx: F.drift,
      vy: F.rise * Math.sqrt(scale),
      vz: F.drift * 0.4,
      yaw: hash(n, 10) * Math.PI * 2,
      spin: 0.2,
      life: F.life,
      sx: scale,
      s0: F.size[0],
      s1: F.size[1],
      color0: F.color0,
      color1: F.color1,
      opacity: F.opacity,
      fadeAt: 0.25,
    }, n);
    if (leaf) stats.fumes += 1;
  }

  function flush() {
    fire.flush();
    chips.flush();
    smoke.flush();
  }

  for (const kind of Object.keys(GEOMETRY)) for (let i = 0; i < EXPLOSIONS.caps[level()][kind]; i += 1) grow(kind, i);

  return {
    level,
    tier,
    groundAt: height,
    drawChip,
    drawSmoke,
    spawn,
    blast,
    dust,
    calm,
    puff,
    flame,
    fume,
    step(dt) {
      for (const list of pools.values()) {
        for (const leaf of list) {
          if (!leaf.active) continue;
          leaf.age += dt;
          if (leaf.age >= leaf.life) {
            leaf.active = false;
            if (!BATCHED.has(leaf.kind)) leave(leaf.mesh);
          } else if (leaf.age >= 0) {
            place(leaf, dt);
            if (BATCHED.has(leaf.kind)) draw(leaf);
          }
        }
      }
      flush();
    },
    clear() {
      for (const list of pools.values()) {
        for (const leaf of list) {
          leaf.active = false;
          if (!BATCHED.has(leaf.kind)) leave(leaf.mesh);
        }
      }
      flush();
    },
    snapshot() {
      const active = {};
      const pooled = {};
      for (const [kind, list] of pools) {
        active[kind] = list.filter((l) => l.active && l.age >= 0).length;
        pooled[kind] = list.length;
      }
      return { level: level(), active, pooled, started: { ...stats } };
    },
  };
}
