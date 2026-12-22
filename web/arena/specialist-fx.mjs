import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { SPECIALISTS } from "../../slice/tuning.mjs";
import { enter, leave, stow } from "../fx-park.mjs";
import { uv2BoxGeometry, uv2SphereGeometry } from "../fx-cards.mjs";
import { shellingRingGeometry } from "./shelling.mjs";
import { facingYaw } from "./tank-view.mjs";

export const SPECIALIST_FX = Object.freeze({
  ward: Object.freeze({ cap: 6, radius: 1.72, lift: 0.72, squash: 0.86, color: 0x8f7bff, emissive: 0x6a4dff, glow: 0.8, opacity: 0.28, grow: 0.25, breathe: 0.03, rate: 4, pop: 0.28, swell: 0.4, burst: 3.2 }),
  link: Object.freeze({ cap: 4, width: 0.1, lift: 1.5, life: 0.42, opacity: 0.9, ward: 0x8f7bff, mend: 0x5dff8a, glow: 2.6 }),
  fuse: Object.freeze({ cap: 4, lift: 0.09, emissive: 0xff4a14, glow: Object.freeze([1.4, 4.2]), opacity: Object.freeze([0.55, 0.95]), pulse: Object.freeze([8, 26]) }),
});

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
    },
    clear() {
      for (const slot of wards) dropWard(slot);
      for (const slot of links) {
        slot.until = 0;
        leave(slot.mesh);
      }
      for (const slot of fuses) {
        slot.id = null;
        leave(slot.mesh);
      }
    },
    snapshot() {
      return {
        wards: wards.filter((w) => w.id !== null && w.popped === null).length,
        links: links.filter((l) => l.until > 0).length,
        fuses: fuses.filter((f) => f.id !== null).length,
        pool: { wards: wards.length, links: links.length, fuses: fuses.length },
        started: { ...stats },
      };
    },
  };
}
