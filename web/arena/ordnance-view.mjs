import { Mesh, MeshStandardMaterial, Vector3 } from "@vrpai/sdk";
import { blastChannels, debrisOffsets } from "../blast-fx.mjs";
import { mergeUv2Geometries, uv2BoxGeometry, uv2SphereGeometry } from "../fx-cards.mjs";
import { enter, leave } from "../fx-park.mjs";
import { ordnanceShape } from "./ordnance-models.mjs";

export const ORDNANCE_VIEW = Object.freeze({
  scale: Object.freeze({ missile: 1.35, bomb: 1.3, bomber: 1.15, micro: 0.6, rocket: 0.95, grenade: 1.1 }),
  micro: Object.freeze({ blast: 0.7 }),
  rocket: Object.freeze({ lift: 0.9 }),
  flame: Object.freeze({ length: 0.55, width: 0.13, color: 0xffd27a, emissive: 0xff7a18, intensity: 4.2 }),
  trail: Object.freeze({ spacing: Object.freeze({ high: 0.5, low: 0.7 }), life: Object.freeze({ high: 0.9, low: 0.7 }), size: Object.freeze({ high: Object.freeze([0.3, 0.78]), low: Object.freeze([0.38, 0.88]) }), rise: 0.45, hot: 0xffb347, smoke: 0x9b9893, opacity: 0.72 }),
  launch: Object.freeze({ puffs: Object.freeze({ high: 6, low: 3 }), life: 1.3, size: Object.freeze([0.35, 1.25]), speed: 1.6, color: 0xb9b2a4 }),
  blast: Object.freeze({
    missile: 1.6,
    lift: 0.3,
    flash: Object.freeze({ life: 0.32, reach: 0.85, color: 0xfff2c4, emissive: 0xffc861, intensity: 5.5 }),
    fireball: Object.freeze({ life: 0.8, size: Object.freeze([0.5, 0.95]), rise: 1.3, color0: 0xffc04a, color1: 0x3b3430, emissive: 0xffa040, heat: 0.45, intensity: Object.freeze([3.8, 0]), opacity: 0.94 }),
    smoke: Object.freeze({ delay: 0.12, life: Object.freeze({ high: 1.9, low: 1.4 }), size: Object.freeze([0.5, 1.25]), rise: 1.1, color0: 0x8b867e, color1: 0x5d5b58, opacity: 0.46 }),
    dust: Object.freeze({ life: 0.62, size: Object.freeze([0.3, 1.5]), height: 0.24, color: 0xb9a17a, opacity: 0.6 }),
    debris: Object.freeze({ count: Object.freeze({ high: 7, low: 3 }), size: 0.14, life: 1.05, color: 0x2f2a24, ember: 0xff5a10, gravity: 9.8 }),
    light: Object.freeze({ color: Object.freeze([1, 0.62, 0.28]), intensity: 32, range: 7, duration: 0.36, priority: 5 }),
  }),
  caps: Object.freeze({
    high: Object.freeze({ puff: 40, flash: 8, fireball: 8, smoke: 8, dust: 8, debris: 48 }),
    low: Object.freeze({ puff: 22, flash: 6, fireball: 6, smoke: 6, dust: 6, debris: 18 }),
  }),
});

const BLAST_EVENTS = new Set(["missile-impact", "missile-wall-impact", "missile-ground-impact"]);
const UP = new Vector3(0, 1, 0);

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function easeOut(t) {
  return 1 - (1 - t) * (1 - t);
}

function mixColor(a, b, t) {
  const channel = (shift) => {
    const x = (a >> shift) & 255;
    const y = (b >> shift) & 255;
    return Math.round(x + (y - x) * t);
  };
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

function hash(seed, salt) {
  const value = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

let clusterCache = null;

export function clusterGeometries() {
  clusterCache ??= [3, 11, 29].map((seed) => {
    const lobes = [{ x: 0, y: 0, z: 0, s: 0.72 }];
    for (let i = 0; i < 6; i += 1) {
      const angle = i * 2.3999632 + hash(seed, i) * 0.6;
      const r = 0.42 + hash(seed, i + 10) * 0.22;
      const y = (hash(seed, i + 20) - 0.35) * 0.55;
      const s = 0.42 + hash(seed, i + 30) * 0.2;
      lobes.push({ x: Math.cos(angle) * r, y, z: Math.sin(angle) * r, s });
    }
    return mergeUv2Geometries(uv2SphereGeometry(1, 10, 7), lobes.map((l) => ({ x: l.x, y: l.y, z: l.z, sx: l.s, sy: l.s, sz: l.s })));
  });
  return clusterCache;
}

function sphere(segments, rings) {
  return uv2SphereGeometry(1, segments, rings);
}

export function createOrdnanceView(scene, { height = () => 0, quality = null, lightPool = null } = {}) {
  const tier = () => (quality?.preset?.name === "low" ? "low" : "high");
  const pools = new Map();
  const missiles = new Map();
  const bombs = new Map();
  let bomber = null;
  let seed = 0;
  const stats = { missiles: 0, bombs: 0, bombers: 0, blasts: 0, launches: 0, puffs: 0, reclaimed: 0 };
  const scratch = new Vector3();

  const bodyMaterial = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.25 });
  const flameMaterial = new MeshStandardMaterial({ color: ORDNANCE_VIEW.flame.color, emissive: ORDNANCE_VIEW.flame.emissive, emissiveIntensity: ORDNANCE_VIEW.flame.intensity, transparent: true, opacity: 0.9, depthWrite: false, roughness: 0.4, metalness: 0 });

  function body(kind, name, castShadow = false) {
    const shape = ordnanceShape(kind);
    const mesh = new Mesh(shape.geometry, bodyMaterial);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = false;
    return { mesh, forward: new Vector3(shape.forward.x, shape.forward.y, shape.forward.z), baked: shape.baked };
  }

  function orient(mesh, forward, dx, dy, dz) {
    const length = Math.hypot(dx, dy, dz);
    if (!(length > 1e-6)) return;
    scratch.set(dx / length, dy / length, dz / length);
    mesh.quaternion.setFromUnitVectors(forward, scratch);
  }

  const GEOMETRY = {
    puff: () => sphere(10, 8),
    flash: () => sphere(14, 10),
    fireball: (variant) => clusterGeometries()[variant % 3],
    smoke: (variant) => clusterGeometries()[(variant + 1) % 3],
    dust: () => sphere(18, 6),
    debris: () => uv2BoxGeometry(1, 1, 1),
  };

  function pool(kind) {
    if (!pools.has(kind)) pools.set(kind, []);
    return pools.get(kind);
  }

  function acquire(kind, variant = 0) {
    const list = pool(kind);
    let leaf = list.find((l) => !l.active && l.variant === variant % 3) ?? (kind === "fireball" || kind === "smoke" ? null : list.find((l) => !l.active));
    const cap = ORDNANCE_VIEW.caps[tier()][kind];
    if (!leaf && list.length < cap) {
      const material = new MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 1, depthWrite: kind === "debris", roughness: kind === "debris" ? 0.85 : 1, metalness: 0 });
      const mesh = new Mesh(GEOMETRY[kind](variant), material);
      mesh.name = `fx:ordnance:${kind}:${list.length}`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      leaf = { kind, variant: variant % 3, mesh, material, active: false };
      list.push(leaf);
    }
    if (!leaf) {
      let oldest = null;
      for (const l of list) if (l.active && (!oldest || l.age / l.life > oldest.age / oldest.life)) oldest = l;
      if (!oldest || oldest.age / oldest.life < 0.35) return null;
      leave(oldest.mesh);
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
    const s = leaf.scaleOf ? leaf.scaleOf(leaf.age) : leaf.s0 + (leaf.s1 - leaf.s0) * easeOut(t);
    leaf.mesh.scale.set(Math.max(0.001, leaf.sx * s), Math.max(0.001, leaf.sy * s), Math.max(0.001, leaf.sz * s));
    const heat = clamp01(t / leaf.heat);
    leaf.material.color = mixColor(leaf.color0, leaf.color1, heat);
    leaf.material.emissiveIntensity = Math.max(0, leaf.e0 + (leaf.e1 - leaf.e0) * heat);
    const fade = t <= leaf.fadeAt ? 1 : 1 - (t - leaf.fadeAt) / Math.max(1e-6, 1 - leaf.fadeAt);
    leaf.material.opacity = Math.max(0.02, leaf.opacity * fade);
    enter(scene, leaf.mesh);
  }

  function stepLeaves(dt) {
    for (const list of pools.values()) {
      for (const leaf of list) {
        if (!leaf.active) continue;
        leaf.age += dt;
        if (leaf.age >= leaf.life) {
          leaf.active = false;
          leave(leaf.mesh);
        } else if (leaf.age >= 0) place(leaf, dt);
      }
    }
  }

  function puff(x, y, z, scale = 1) {
    const T = ORDNANCE_VIEW.trail;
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

  function launch(event) {
    if (!Number.isFinite(event.x) || !Number.isFinite(event.y)) return;
    const L = ORDNANCE_VIEW.launch;
    const ground = height(event.x, event.y);
    const n = L.puffs[tier()];
    seed += 1;
    for (let i = 0; i < n; i += 1) {
      const angle = (i / n) * Math.PI * 2 + hash(seed, i) * 0.8;
      spawn("puff", {
        x: event.x + Math.cos(angle) * 0.3,
        y: ground + 0.35,
        z: event.y + Math.sin(angle) * 0.3,
        vx: Math.cos(angle) * L.speed,
        vy: 0.5,
        vz: Math.sin(angle) * L.speed,
        life: L.life,
        s0: L.size[0],
        s1: L.size[1],
        color0: 0xffc070,
        color1: L.color,
        emissive: 0xff7a18,
        heat: 0.12,
        e0: 1.8,
        e1: 0,
        opacity: 0.66,
        fadeAt: 0.35,
      });
    }
    stats.launches += 1;
  }

  function blast(x, z, altitude, radius) {
    const B = ORDNANCE_VIEW.blast;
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
      scaleOf: (age) => blastChannels(age, B.flash.life, radius * B.flash.reach).flash.scale,
      color0: B.flash.color,
      emissive: B.flash.emissive,
      e0: B.flash.intensity,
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
      life: B.fireball.life,
      sx: radius,
      s0: B.fireball.size[0],
      s1: B.fireball.size[1],
      color0: B.fireball.color0,
      color1: B.fireball.color1,
      emissive: B.fireball.emissive,
      heat: B.fireball.heat,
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
    spawn("dust", {
      x,
      y: ground + 0.06,
      z,
      life: B.dust.life,
      sx: radius,
      sy: radius * B.dust.height,
      sz: radius,
      scaleOf: (age) => Math.max(B.dust.size[0], blastChannels(age, B.dust.life, B.dust.size[1]).ring.radius),
      color0: B.dust.color,
      opacity: B.dust.opacity,
      fadeAt: 0.3,
    });
    const offsets = debrisOffsets(seed, B.debris.count[t]);
    for (const [i, off] of offsets.entries()) {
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
        color1: B.debris.color,
        emissive: B.debris.ember,
        heat: 0.35,
        e0: 2.2,
        e1: 0,
        opacity: 1,
        fadeAt: 0.75,
      });
    }
    if (lightPool && typeof lightPool.pulse === "function" && quality?.preset?.pulses !== false) {
      lightPool.pulse({ x, y: ground + 1.2 * k, z, color: B.light.color, intensity: B.light.intensity * k, range: B.light.range * k, duration: B.light.duration, priority: B.light.priority });
    }
    stats.blasts += 1;
  }

  function syncMissiles(list, dt) {
    const live = new Set();
    for (const m of list) {
      live.add(m.id);
      let view = missiles.get(m.id);
      if (!view) {
        const shape = body("missile", `fx:ordnance:missile:${m.id}`, true);
        const flame = new Mesh(GEOMETRY.puff(), flameMaterial);
        flame.name = `fx:ordnance:flame:${m.id}`;
        flame.castShadow = false;
        flame.receiveShadow = false;
        view = { ...shape, flame, last: null, age: 0, small: m.kind === "drone", burst: m.burst ?? 0, at: null };
        missiles.set(m.id, view);
        stats.missiles += 1;
      }
      view.age += dt;
      view.at = { x: m.x, a: m.altitude, y: m.y };
      const s = m.scale ?? (view.small ? ORDNANCE_VIEW.scale.micro : ORDNANCE_VIEW.scale.missile);
      const l = Math.hypot(m.dx, m.dy, m.dAltitude) || 1;
      const dx = m.dx / l;
      const dy = m.dy / l;
      const da = m.dAltitude / l;
      view.mesh.position.set(m.x, m.altitude, m.y);
      view.mesh.scale.set(s, s, s);
      orient(view.mesh, view.forward, dx, da, dy);
      enter(scene, view.mesh);
      const F = ORDNANCE_VIEW.flame;
      const flicker = 0.85 + 0.3 * hash(Math.floor(view.age * 30), m.x);
      const tail = 0.6 * s + F.length * 0.9 * flicker;
      view.flame.position.set(m.x - dx * tail, m.altitude - da * tail, m.y - dy * tail);
      view.flame.scale.set(F.width * s, F.length * flicker, F.width * s);
      orient(view.flame, UP, dx, da, dy);
      enter(scene, view.flame);
      const tx = m.x - dx * 0.8 * s;
      const ta = m.altitude - da * 0.8 * s;
      const ty = m.y - dy * 0.8 * s;
      const spacing = ORDNANCE_VIEW.trail.spacing[tier()];
      if (view.last === null) view.last = { x: tx, a: ta, y: ty };
      let gap = Math.hypot(tx - view.last.x, ta - view.last.a, ty - view.last.y);
      let emitted = 0;
      while (gap >= spacing && emitted < 4) {
        const f = spacing / gap;
        view.last = { x: view.last.x + (tx - view.last.x) * f, a: view.last.a + (ta - view.last.a) * f, y: view.last.y + (ty - view.last.y) * f };
        puff(view.last.x, view.last.a, view.last.y);
        gap -= spacing;
        emitted += 1;
      }
      if (emitted === 4) view.last = { x: tx, a: ta, y: ty };
    }
    for (const [id, view] of missiles) {
      if (live.has(id)) continue;
      if (view.burst > 0 && view.at) blast(view.at.x, view.at.y, view.at.a, view.burst);
      leave(view.mesh);
      leave(view.flame);
      missiles.delete(id);
    }
  }

  function syncBombs(list) {
    const live = new Set();
    for (const b of list) {
      const id = b.id ?? `${b.position.x}:${b.position.z}`;
      live.add(id);
      let view = bombs.get(id);
      if (!view) {
        view = { ...body("bomb", `fx:ordnance:bomb:${id}`), last: null };
        bombs.set(id, view);
        stats.bombs += 1;
      }
      const p = b.position;
      const s = b.scale ?? ORDNANCE_VIEW.scale.bomb;
      view.mesh.position.set(p.x, Math.max(p.y, height(p.x, p.z) + 0.3), p.z);
      view.mesh.scale.set(s, s, s);
      const v = view.last ? { x: p.x - view.last.x, y: p.y - view.last.y, z: p.z - view.last.z } : { x: 0, y: -1, z: 0 };
      if (Math.hypot(v.x, v.y, v.z) > 1e-5) orient(view.mesh, view.forward, v.x, Math.min(v.y, -1e-3), v.z);
      view.last = { x: p.x, y: p.y, z: p.z };
      enter(scene, view.mesh);
    }
    for (const [id, view] of bombs) {
      if (live.has(id)) continue;
      leave(view.mesh);
      bombs.delete(id);
    }
  }

  function syncBomber(pass) {
    const b = pass?.bomber;
    if (!b || b.active !== true) {
      if (bomber) leave(bomber.mesh);
      return;
    }
    if (!bomber) {
      bomber = body("bomber", "fx:ordnance:bomber", true);
      stats.bombers += 1;
    }
    const s = ORDNANCE_VIEW.scale.bomber;
    bomber.mesh.position.set(b.position.x, b.position.y, b.position.z);
    bomber.mesh.scale.set(s, s, s);
    orient(bomber.mesh, bomber.forward, b.direction.x, 0, b.direction.z);
    enter(scene, bomber.mesh);
  }

  return {
    frame({ dt = 0, missiles: list = [], rockets = [], grenades = [], air = null, events = [] }) {
      for (const event of events) {
        if (event.type === "missile-launched" && event.kind !== "drone") launch(event);
        else if (BLAST_EVENTS.has(event.type)) blast(event.x, event.y, event.altitude, missiles.get(event.id)?.small ? ORDNANCE_VIEW.micro.blast : ORDNANCE_VIEW.blast.missile);
        else if (event.type === "bomb-exploded" && event.position) blast(event.position.x, event.position.z, event.position.y, event.radius ?? 3);
        else if (event.type === "mortar-impact" && event.gun === "grenade") blast(event.x, event.y, height(event.x, event.y), event.blast);
      }
      syncMissiles(rockets.length > 0 ? [...list, ...rockets] : list, dt);
      syncBombs(grenades.length > 0 ? [...(air?.bombs ?? []), ...grenades] : air?.bombs ?? []);
      syncBomber(air);
      stepLeaves(dt);
    },
    clear() {
      for (const view of missiles.values()) {
        leave(view.mesh);
        leave(view.flame);
      }
      missiles.clear();
      for (const view of bombs.values()) leave(view.mesh);
      bombs.clear();
      if (bomber) leave(bomber.mesh);
      for (const list of pools.values()) {
        for (const leaf of list) {
          leaf.active = false;
          leave(leaf.mesh);
        }
      }
    },
    snapshot() {
      const active = {};
      const pooled = {};
      for (const [kind, list] of pools) {
        active[kind] = list.filter((l) => l.active && l.mesh.parent).length;
        pooled[kind] = list.length;
      }
      return {
        tier: tier(),
        baked: { missile: ordnanceShape("missile").baked, bomb: ordnanceShape("bomb").baked, bomber: ordnanceShape("bomber").baked },
        missiles: missiles.size,
        bombs: bombs.size,
        bomber: Boolean(bomber?.mesh.parent),
        active,
        pooled,
        started: { ...stats },
      };
    },
  };
}
