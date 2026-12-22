import { Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D } from "@vrpai/sdk";
import { SPECIALISTS } from "../../slice/tuning.mjs";
import { createFxBatch } from "../fx-batch.mjs";
import { enter, leave, stow } from "../fx-park.mjs";
import { uv2BoxGeometry, uv2SphereGeometry } from "../fx-cards.mjs";
import { createBuilder, toGeometry } from "./mesh-builder.mjs";
import { shellingRingGeometry } from "./shelling.mjs";
import { SIDE_LOOK } from "./sides.mjs";
import { facingYaw } from "./tank-view.mjs";

export const SPECIALIST_FX = Object.freeze({
  ward: Object.freeze({ cap: 6, radius: 1.72, lift: 0.72, squash: 0.86, color: 0x8f7bff, emissive: 0x6a4dff, glow: 0.8, opacity: 0.28, grow: 0.25, breathe: 0.03, rate: 4, pop: 0.28, swell: 0.4, burst: 3.2 }),
  link: Object.freeze({ cap: 4, width: 0.1, lift: 1.5, life: 0.42, opacity: 0.9, ward: 0x8f7bff, mend: 0x5dff8a, glow: 2.6 }),
  fuse: Object.freeze({ cap: 4, lift: 0.09, emissive: 0xff4a14, glow: Object.freeze([1.4, 4.2]), opacity: Object.freeze([0.55, 0.95]), pulse: Object.freeze([8, 26]) }),
  reach: Object.freeze({ cap: 2, lift: 0.08, band: 0.26, dashes: 24, fill: 0.62, opacity: 0.5, spin: 0.12 }),
  rally: Object.freeze({ cap: 14, lift: 2.1, back: 1.1, tilt: (32 * Math.PI) / 180, width: 0.62, rise: 0.4, thick: 0.24, gap: 0.42, bob: 0.1, rate: 5, color: 0xffd23c }),
});

const UP = Object.freeze([0, 1, 0]);

export function reachRingGeometry(radius, L = SPECIALIST_FX.reach) {
  const g = createBuilder();
  const steps = 3;
  for (let d = 0; d < L.dashes; d += 1) {
    for (let k = 0; k < steps; k += 1) {
      const a = ((d + (L.fill * k) / steps) / L.dashes) * 2 * Math.PI;
      const b = ((d + (L.fill * (k + 1)) / steps) / L.dashes) * 2 * Math.PI;
      const q = radius - L.band;
      g.quad([radius * Math.cos(a), 0, radius * Math.sin(a)], [radius * Math.cos(b), 0, radius * Math.sin(b)], [q * Math.cos(b), 0, q * Math.sin(b)], [q * Math.cos(a), 0, q * Math.sin(a)], [1, 1, 1], UP);
    }
  }
  return toGeometry(g);
}

export function rallySignGeometry(L = SPECIALIST_FX.rally) {
  const g = createBuilder();
  const chevron = (z, grow, color, lift) => {
    for (const side of [-1, 1]) g.quad([0, lift, z - L.rise - grow], [side * (L.width + grow), lift, z - grow * 0.4], [side * (L.width + grow), lift, z + L.thick + grow], [0, lift, z - L.rise + L.thick + grow], color, UP);
  };
  for (const z of [0, L.gap]) chevron(z, 0.09, [0.02, 0.02, 0.025], 0);
  for (const z of [0, L.gap]) chevron(z, 0, [1, 1, 1], 0.03);
  return toGeometry(g);
}

export function rampShare(tank, time) {
  if (tank.emptied === true) return 1;
  if (tank.unloadAt === undefined) return 0;
  return Math.min(1, Math.max(0, 1 - (tank.unloadAt - time) / SPECIALISTS.transport.open));
}

function fxMesh(geometry, material, name) {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

export function createSpecialistFx(scene, { height = () => 0, F = SPECIALIST_FX } = {}) {
  const wards = [];
  const links = [];
  const fuses = [];
  const stats = { wards: 0, pops: 0, links: 0, fuses: 0 };
  let bubble = null;
  let ring = null;
  const reaches = [];
  const sign = new Object3D();
  let circle = null;
  let signs = null;
  let rallied = 0;

  function wardSlot() {
    bubble ??= uv2SphereGeometry(1, 16, 12);
    const material = new MeshStandardMaterial({ color: F.ward.color, emissive: F.ward.emissive, emissiveIntensity: F.ward.glow, transparent: true, opacity: F.ward.opacity, depthWrite: false, roughness: 0.3, metalness: 0 });
    const slot = { id: null, material, mesh: fxMesh(bubble, material, `fx:arena:ward:${wards.length}`), born: 0, popped: null };
    wards.push(slot);
    return slot;
  }

  function freeWard() {
    return wards.find((w) => w.id === null) ?? (wards.length < F.ward.cap ? wardSlot() : null);
  }

  function dropWard(slot) {
    slot.id = null;
    slot.popped = null;
    leave(slot.mesh);
  }

  function placeWard(slot, pose, time) {
    const W = F.ward;
    let size = W.radius;
    let opacity = W.opacity;
    let glow = W.glow;
    if (slot.popped === null) {
      size *= Math.min(1, 0.3 + (0.7 * (time - slot.born)) / W.grow) * (1 + W.breathe * Math.sin(time * W.rate));
    } else {
      const k = Math.min(1, (time - slot.popped) / W.pop);
      size *= 1 + W.swell * k;
      opacity = Math.max(0.02, W.opacity * 1.8 * (1 - k));
      glow = W.burst * (1 - k);
    }
    if (pose) slot.mesh.position.set(pose.x, pose.h + W.lift, pose.y);
    slot.mesh.scale.set(size, size * W.squash, size);
    slot.material.opacity = opacity;
    slot.material.emissiveIntensity = glow;
  }

  function syncWards(enemies, at, time) {
    const live = new Set(enemies.filter((t) => t.sp > 0 && t.absorb === true && t.warder !== undefined).map((t) => t.id));
    for (const slot of wards) {
      if (slot.id === null) continue;
      if (slot.popped === null && !live.has(slot.id)) {
        slot.popped = time;
        stats.pops += 1;
      }
      if (slot.popped !== null && (time - slot.popped >= F.ward.pop || time < slot.popped)) dropWard(slot);
    }
    for (const id of live) {
      if (wards.some((w) => w.id === id && w.popped === null)) continue;
      const slot = freeWard();
      if (!slot) break;
      slot.id = id;
      slot.born = time;
      slot.popped = null;
      stats.wards += 1;
      enter(scene, slot.mesh);
    }
    for (const slot of wards) if (slot.id !== null) placeWard(slot, at.get(slot.id) ?? null, time);
  }

  function linkSlot(kind) {
    const material = new MeshStandardMaterial({ color: F.link[kind], emissive: F.link[kind], emissiveIntensity: F.link.glow, transparent: true, opacity: F.link.opacity, depthWrite: false, roughness: 0.5, metalness: 0 });
    const slot = { material, mesh: fxMesh(uv2BoxGeometry(1, 1, 1), material, `fx:arena:link:${links.length}`), from: null, to: null, until: 0 };
    links.push(slot);
    return slot;
  }

  function fuseSlot() {
    ring ??= shellingRingGeometry();
    const R = F.fuse;
    const material = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: R.emissive, emissiveIntensity: R.glow[0], transparent: true, opacity: R.opacity[0], depthWrite: false, roughness: 0.9, metalness: 0 });
    const slot = { id: null, material, mesh: fxMesh(ring, material, `fx:arena:fuse:${fuses.length}`) };
    fuses.push(slot);
    return slot;
  }

  function startLink(event, kind, time) {
    let slot = links.find((l) => l.until <= time);
    if (!slot && links.length < F.link.cap) slot = linkSlot(kind);
    if (!slot) return;
    slot.material.color = F.link[kind];
    slot.material.emissive = F.link[kind];
    slot.from = event.by;
    slot.to = event.enemy;
    slot.until = time + F.link.life;
    enter(scene, slot.mesh);
    stats.links += 1;
  }

  function syncLinks(at, time) {
    const L = F.link;
    for (const slot of links) {
      if (slot.until <= 0) continue;
      const a = at.get(slot.from);
      const b = at.get(slot.to);
      const left = slot.until - time;
      if (!a || !b || left <= 0 || left > L.life) {
        slot.until = 0;
        leave(slot.mesh);
        continue;
      }
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const run = Math.hypot(dx, dy);
      const k = left / L.life;
      slot.mesh.position.set((a.x + b.x) / 2, (a.h + b.h) / 2 + L.lift, (a.y + b.y) / 2);
      if (run > 0) slot.mesh.rotation.y = facingYaw(dx / run, dy / run);
      slot.mesh.scale.set(L.width * (0.5 + k), L.width * (0.5 + k), Math.max(0.01, run));
      slot.material.opacity = Math.max(0.02, L.opacity * k);
    }
  }

  function reachSlot() {
    circle ??= { geometry: reachRingGeometry(SPECIALISTS.command.reach, F.reach), material: new MeshBasicMaterial({ color: SIDE_LOOK.foe.color, transparent: true, opacity: F.reach.opacity, depthWrite: false }) };
    const slot = { id: null, mesh: fxMesh(circle.geometry, circle.material, `fx:arena:reach:${reaches.length}`) };
    reaches.push(slot);
    return slot;
  }

  function syncReaches(enemies, at, time) {
    const leaders = enemies.filter((t) => t.unit === "command" && t.sp > 0 && t.hidden !== true);
    for (const slot of reaches) {
      if (slot.id === null || leaders.some((t) => t.id === slot.id)) continue;
      slot.id = null;
      leave(slot.mesh);
    }
    for (const tank of leaders) {
      let slot = reaches.find((r) => r.id === tank.id);
      if (!slot) {
        slot = reaches.find((r) => r.id === null) ?? (reaches.length < F.reach.cap ? reachSlot() : null);
        if (!slot) continue;
        slot.id = tank.id;
        enter(scene, slot.mesh);
      }
      const p = at.get(tank.id) ?? tank;
      slot.mesh.position.set(p.x, height(p.x, p.y) + F.reach.lift, p.y);
      slot.mesh.rotation.y = time * F.reach.spin;
    }
  }

  function rallyBatch() {
    signs ??= createFxBatch(scene, { name: "fx:arena:rally", geometry: rallySignGeometry(F.rally), material: new MeshBasicMaterial({ color: F.rally.color, vertexColors: true }), cap: F.rally.cap, renderOrder: 5 });
    return signs;
  }

  function syncRally(enemies, at, time) {
    const R = F.rally;
    const list = enemies.filter((t) => t.rallied !== undefined && t.sp > 0 && t.hidden !== true);
    if (list.length === 0 && rallied === 0) return;
    const batch = rallyBatch();
    rallied = 0;
    for (const tank of list) {
      const p = at.get(tank.id);
      if (!p) continue;
      sign.position.set(p.x, p.h + R.lift + R.bob * Math.sin(time * R.rate), p.y - R.back);
      sign.rotation.x = R.tilt;
      if (batch.add(sign)) rallied += 1;
    }
    batch.flush();
  }

  function syncFuses(enemies, at, time) {
    const R = F.fuse;
    const armed = enemies.filter((t) => t.unit === "ram" && t.sp > 0 && t.fuse !== undefined);
    for (const slot of fuses) {
      if (slot.id === null || armed.some((t) => t.id === slot.id)) continue;
      slot.id = null;
      leave(slot.mesh);
    }
    for (const tank of armed) {
      let slot = fuses.find((f) => f.id === tank.id);
      if (!slot) {
        slot = fuses.find((f) => f.id === null);
        if (!slot && fuses.length < R.cap) slot = fuseSlot();
        if (!slot) continue;
        slot.id = tank.id;
        slot.span = Math.max(tank.fuse, 0.01);
        stats.fuses += 1;
        enter(scene, slot.mesh);
      }
      const p = at.get(tank.id) ?? { x: tank.x, y: tank.y };
      const urgency = Math.min(1, Math.max(0, 1 - tank.fuse / slot.span));
      const beat = 0.5 + 0.5 * Math.sin(time * (R.pulse[0] + (R.pulse[1] - R.pulse[0]) * urgency));
      const r = SPECIALISTS.ram.blast;
      slot.mesh.position.set(p.x, height(p.x, p.y) + R.lift, p.y);
      slot.mesh.scale.set(r, 1, r);
      slot.material.emissiveIntensity = R.glow[0] + (R.glow[1] - R.glow[0]) * Math.max(urgency, beat * 0.7);
      slot.material.opacity = R.opacity[0] + (R.opacity[1] - R.opacity[0]) * urgency;
    }
  }

  return {
    prepare(kinds) {
      const slots = [];
      if (kinds.includes("aegis")) slots.push(wardSlot(), wardSlot(), wardSlot());
      if (kinds.includes("aegis") || kinds.includes("mender")) slots.push(linkSlot("ward"), linkSlot("mend"));
      if (kinds.includes("ram")) slots.push(fuseSlot(), fuseSlot());
      if (kinds.includes("command")) {
        slots.push(reachSlot());
        rallyBatch();
      }
      for (const slot of slots) stow(scene, slot.mesh);
    },
    frame({ time, enemies = [], poses = [], events = [] }) {
      const at = new Map(poses.map((p) => [p.id, p]));
      for (const e of events) {
        if (e.type === "ward-raised") startLink(e, "ward", time);
        else if (e.type === "unit-mended") startLink(e, "mend", time);
      }
      syncWards(enemies, at, time);
      syncLinks(at, time);
      syncFuses(enemies, at, time);
      syncReaches(enemies, at, time);
      syncRally(enemies, at, time);
    },
    clear() {
      for (const slot of wards) dropWard(slot);
      for (const slot of links) {
        slot.until = 0;
        leave(slot.mesh);
      }
      for (const slot of [...fuses, ...reaches]) {
        slot.id = null;
        leave(slot.mesh);
      }
      syncRally([], new Map(), 0);
    },
    snapshot() {
      return {
        wards: wards.filter((w) => w.id !== null && w.popped === null).length,
        links: links.filter((l) => l.until > 0).length,
        fuses: fuses.filter((f) => f.id !== null).length,
        ...(reaches.length > 0 ? { reaches: reaches.filter((r) => r.id !== null).length, rallied } : {}),
        pool: { wards: wards.length, links: links.length, fuses: fuses.length },
        started: { ...stats },
      };
    },
  };
}
