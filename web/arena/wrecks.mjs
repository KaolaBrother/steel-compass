import { MeshStandardMaterial, Quaternion, Vector3 } from "@vrpai/sdk";
import { hash, unitBulk } from "./explosions.mjs";
import { createTankPool, facingYaw } from "./tank-view.mjs";

export const WRECKS = Object.freeze({
  cap: Object.freeze({ high: 6, medium: 4, low: 2 }),
  burn: Object.freeze({ high: 5, medium: 4, low: 3 }),
  sink: 1.6,
  hurry: 2.6,
  char: 0xa0958a,
  glow: Object.freeze({ color: 0xff4a0c, intensity: 0.16, seconds: 1.2 }),
  flame: Object.freeze({ high: 0.1, medium: 0.15, low: 0.28, scale: 0.95, ebb: 1.4 }),
  fume: Object.freeze({ high: 0.24, medium: 0.34, low: 0.6, scale: 0.72 }),
  turret: Object.freeze({
    lift: 7,
    gravity: 9.8,
    drift: Object.freeze([1.7, 2.6]),
    tilt: 0.24,
    hop: Object.freeze({ lift: 1.7, drift: 0.3, tilt: 0.3 }),
    trail: 0.07,
    tries: 8,
  }),
});

const UP = new Vector3(0, 1, 0);
const spans = new WeakMap();

function span(geometry) {
  if (!spans.has(geometry)) {
    const position = geometry.getAttribute("position").array;
    let low = Infinity;
    let high = -Infinity;
    for (let i = 1; i < position.length; i += 3) {
      low = Math.min(low, position[i]);
      high = Math.max(high, position[i]);
    }
    spans.set(geometry, { low, high });
  }
  return spans.get(geometry);
}

function ballistic(h0, h1, lift, gravity) {
  return (lift + Math.sqrt(Math.max(0, lift * lift + 2 * gravity * (h0 - h1)))) / gravity;
}

export function createWrecks(scene, { explosions, height = () => 0, open = () => true, look = null, tanks = createTankPool({ scene, height, look }) } = {}) {
  const slots = [];
  const stats = { started: 0, landed: 0, sunk: 0, evicted: 0 };
  const axis = new Vector3();
  const spin = new Quaternion();
  const tilt = new Quaternion();
  const at = new Vector3();
  let serial = 0;

  function end(slot) {
    tanks.giveBack(slot.view);
    slot.view = null;
    slot.turret = null;
  }

  function claim() {
    const cap = WRECKS.cap[explosions.level()];
    let slot = slots.find((s) => s.view === null);
    if (!slot && slots.length < cap) {
      slot = {
        index: slots.length,
        view: null,
        turret: null,
        material: new MeshStandardMaterial({ color: WRECKS.char, roughness: 0.96, metalness: 0.04, emissive: WRECKS.glow.color, emissiveIntensity: 0 }),
      };
      slots.push(slot);
    }
    if (!slot) {
      slot = slots.reduce((a, b) => (b.age > a.age ? b : a));
      end(slot);
      stats.evicted += 1;
    }
    return slot;
  }

  function aim(x, y, bulk) {
    const T = WRECKS.turret;
    const first = hash(serial, 11) * Math.PI * 2;
    const reach = (T.drift[0] + (T.drift[1] - T.drift[0]) * hash(serial, 12)) * Math.sqrt(bulk);
    for (let i = 0; i < T.tries; i += 1) {
      const angle = first + i * 2.3999632;
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      if (open(x + ux * reach, y + uy * reach) && height(x + ux * reach, y + uy * reach) <= height(x, y)) return { ux, uy, reach };
    }
    return null;
  }

  function start(kind, pose) {
    if (!pose) return false;
    const slot = claim();
    serial += 1;
    const bulk = unitBulk(kind);
    const view = tanks.borrow(kind, `wreck:${slot.index}`);
    if (!view) return false;
    const air = pose.air ?? 0;
    view.pose({ ...pose, h: pose.h - air, air: 0, vx: 0, vy: 0 });
    view.lower(1);
    const hull = view.meshes[0];
    const mesh = view.turret;
    const yaw = view.root.rotation.y;
    const ring = { x: view.root.position.x + Math.sin(yaw) * mesh.position.z, y: view.root.position.y + mesh.position.y, z: view.root.position.z + Math.cos(yaw) * mesh.position.z };
    view.dress(slot.material);
    const flight = aim(ring.x, ring.z, bulk);
    const foot = -span(mesh.geometry).low + 0.08;
    const to = flight
      ? { x: ring.x + flight.ux * flight.reach, z: ring.z + flight.uy * flight.reach }
      : { x: ring.x, z: ring.z };
    to.y = flight ? height(to.x, to.z) + foot : ring.y;
    Object.assign(slot, {
      kind,
      bulk,
      age: 0,
      view,
      base: view.root.position.y,
      air,
      frame: new Quaternion().copy(view.root.quaternion).multiply(view.slope.quaternion).invert(),
      ring,
      depth: Math.max(span(hull.geometry).high, 0.6) + 0.4,
      burn: WRECKS.burn[explosions.level()],
      flameAt: 0.1,
      fumeAt: 0.3,
      turret: {
        mesh,
        from: ring,
        to,
        ux: flight?.ux ?? 1,
        uy: flight?.uy ?? 0,
        hop: flight ? 1 : 0,
        time: ballistic(ring.y, to.y, WRECKS.turret.lift, WRECKS.turret.gravity),
        yaw: new Quaternion().setFromAxisAngle(UP, facingYaw(pose.tx, pose.ty)),
        trailAt: 0,
        landed: false,
        still: false,
      },
    });
    slot.material.emissiveIntensity = WRECKS.glow.intensity;
    placeTurret(slot);
    stats.started += 1;
    return true;
  }

  function placeTurret(slot) {
    const T = WRECKS.turret;
    const t = slot.turret;
    const k = Math.min(1, slot.age / t.time);
    const hopTime = (2 * T.hop.lift) / T.gravity;
    const hop = Math.min(1, Math.max(0, slot.age - t.time) / hopTime);
    const extra = hop * T.hop.drift * t.hop;
    let y = t.to.y + Math.sin(hop * Math.PI) * 0.12 * t.hop;
    if (k < 1) y = t.from.y + T.lift * slot.age - 0.5 * T.gravity * slot.age * slot.age;
    t.x = t.from.x + (t.to.x - t.from.x) * k + t.ux * extra;
    t.y = y;
    t.z = t.from.z + (t.to.z - t.from.z) * k + t.uy * extra;
    const root = slot.view.root.position;
    at.set(t.x - root.x, t.y - slot.base, t.z - root.z).applyQuaternion(slot.frame);
    t.mesh.position.set(at.x, at.y, at.z);
    const angle = k * (Math.PI * 2 + T.tilt) + Math.sin(hop * Math.PI) * T.hop.tilt * t.hop;
    axis.set(t.uy, 0, -t.ux);
    t.mesh.quaternion.copy(tilt.copy(slot.frame).multiply(spin.setFromAxisAngle(axis, angle)).multiply(t.yaw));
    t.still = k >= 1 && hop >= 1;
    return k < 1;
  }

  function step(dt) {
    if (!(dt > 0)) return;
    const level = explosions.level();
    for (const slot of slots) {
      if (slot.view === null) continue;
      slot.age += dt;
      const sinking = slot.age - slot.burn;
      if (sinking >= WRECKS.sink) {
        end(slot);
        stats.sunk += 1;
        continue;
      }
      const fall = Math.max(0, slot.air - 0.5 * WRECKS.turret.gravity * slot.age * slot.age);
      if (slot.air > 0) {
        slot.view.root.position.y = slot.base + fall;
        if (fall === 0) {
          slot.air = 0;
          explosions.dust(slot.ring.x, slot.ring.z, 1.5 * Math.sqrt(slot.bulk));
        }
      }
      const s = sinking > 0 ? (sinking / WRECKS.sink) ** 2 * slot.depth : 0;
      if (s > 0) slot.view.root.position.y = slot.base - s;
      const flying = slot.turret.still ? false : placeTurret(slot);
      const heat = Math.max(0, 1 - slot.age / WRECKS.glow.seconds);
      slot.material.emissiveIntensity = WRECKS.glow.intensity * heat * heat;
      const t = slot.turret;
      if (flying && level !== "low" && slot.age >= t.trailAt) {
        t.trailAt = slot.age + WRECKS.turret.trail;
        explosions.puff(t.x, t.y, t.z, 0.55);
      }
      if (!flying && !t.landed) {
        t.landed = true;
        stats.landed += 1;
        if (t.hop > 0) explosions.dust(t.to.x, t.to.z, 0.9 * Math.sqrt(slot.bulk));
      }
      if (sinking > 0) continue;
      const left = Math.min(1, (slot.burn - slot.age) / WRECKS.flame.ebb);
      const scale = Math.sqrt(slot.bulk) * (0.45 + 0.55 * left);
      if (slot.age >= slot.flameAt) {
        slot.flameAt = slot.age + WRECKS.flame[level];
        explosions.flame(slot.ring.x, slot.ring.y + fall + 0.05, slot.ring.z, WRECKS.flame.scale * scale);
      }
      if (slot.age >= slot.fumeAt) {
        slot.fumeAt = slot.age + WRECKS.fume[level];
        explosions.fume(slot.ring.x, slot.ring.y + fall + 0.55 * scale, slot.ring.z, WRECKS.fume.scale * scale);
      }
    }
  }

  return {
    start,
    step,
    yieldTo(x, y) {
      for (const slot of slots) {
        if (slot.view === null || Math.hypot(slot.ring.x - x, slot.ring.z - y) > WRECKS.hurry) continue;
        slot.burn = Math.min(slot.burn, slot.age);
      }
    },
    clear() {
      for (const slot of slots) if (slot.view !== null) end(slot);
    },
    snapshot() {
      return { cap: WRECKS.cap[explosions.level()], pooled: slots.length, active: slots.filter((s) => s.view !== null).map((s) => ({ kind: s.kind, age: s.age, flying: !s.turret.landed })), ...stats };
    },
  };
}
