import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { enter, leave, shown, stow } from "../fx-park.mjs";
import { mergeUv2Geometries, uv2BoxGeometry, uv2SphereGeometry } from "../fx-cards.mjs";
import { facingYaw } from "./tank-view.mjs";

export const LOADOUT_FX = Object.freeze({
  smoke: Object.freeze({ cap: 3, color: 0xb9bec4, opacity: 0.62, height: 0.55, grow: 0.4, fade: 0.8, floor: 0.2 }),
  beam: Object.freeze({ cap: 2, width: 0.2, life: 0.28, lift: 1.1, color: 0x9fe8ff }),
  laser: Object.freeze({ cap: 4, width: 0.08, life: 0.12, lift: 1.7, end: 0.9, color: 0xff4a3a }),
  puffs: Object.freeze([
    Object.freeze({ x: 0, y: 0.35, z: 0, s: 0.62 }),
    Object.freeze({ x: 0.45, y: 0.25, z: 0.2, s: 0.48 }),
    Object.freeze({ x: -0.42, y: 0.22, z: 0.28, s: 0.46 }),
    Object.freeze({ x: 0.1, y: 0.2, z: -0.48, s: 0.5 }),
    Object.freeze({ x: -0.3, y: 0.5, z: -0.2, s: 0.4 }),
  ]),
});

let smokeGeometry = null;

export function cloudGeometry() {
  smokeGeometry ??= mergeUv2Geometries(uv2SphereGeometry(1, 12, 8), LOADOUT_FX.puffs.map((p) => ({ x: p.x, y: p.y, z: p.z, sx: p.s, sy: p.s, sz: p.s })));
  return smokeGeometry;
}

export function createLoadoutFx(scene, { height = () => 0 } = {}) {
  const smokeMaterial = new MeshStandardMaterial({ color: LOADOUT_FX.smoke.color, transparent: true, opacity: LOADOUT_FX.smoke.opacity, depthWrite: false, roughness: 1, metalness: 0 });
  const beamMaterial = new MeshStandardMaterial({ color: LOADOUT_FX.beam.color, emissive: LOADOUT_FX.beam.color, emissiveIntensity: 2.4, roughness: 0.4, metalness: 0 });
  const laserMaterial = new MeshStandardMaterial({ color: LOADOUT_FX.laser.color, emissive: LOADOUT_FX.laser.color, emissiveIntensity: 3.2, roughness: 0.4, metalness: 0 });
  const clouds = [];
  const beams = [];
  const lasers = [];
  const stats = { clouds: 0, beams: 0, lasers: 0 };

  function mesh(geometry, material, name) {
    const m = new Mesh(geometry, material);
    m.name = name;
    m.castShadow = false;
    m.receiveShadow = false;
    return m;
  }

  function cloudSlot() {
    const slot = { id: null, mesh: mesh(cloudGeometry(), smokeMaterial, `fx:arena:smoke:${clouds.length}`), born: 0 };
    clouds.push(slot);
    return slot;
  }

  function beamSlot() {
    const slot = { mesh: mesh(uv2BoxGeometry(1, 1, 1), beamMaterial, `fx:arena:beam:${beams.length}`), until: 0 };
    beams.push(slot);
    return slot;
  }

  function laserSlot() {
    const slot = { mesh: mesh(uv2BoxGeometry(1, 1, 1), laserMaterial, `fx:arena:laser:${lasers.length}`), until: 0 };
    lasers.push(slot);
    return slot;
  }

  function syncSmoke(list, time) {
    const live = new Set(list.map((c) => c.id));
    for (const slot of clouds) {
      if (slot.id !== null && !live.has(slot.id)) {
        slot.id = null;
        leave(slot.mesh);
      }
    }
    for (const cloud of list) {
      let slot = clouds.find((s) => s.id === cloud.id);
      if (!slot) {
        slot = clouds.find((s) => s.id === null);
        if (!slot && clouds.length < LOADOUT_FX.smoke.cap) slot = cloudSlot();
        if (!slot) continue;
        slot.id = cloud.id;
        slot.born = time;
        slot.mesh.position.set(cloud.x, height(cloud.x, cloud.y), cloud.y);
        enter(scene, slot.mesh);
        stats.clouds += 1;
      }
      const s = LOADOUT_FX.smoke;
      const grow = Math.min(1, (time - slot.born) / s.grow);
      const fade = Math.min(1, Math.max(0, (cloud.until - time) / s.fade));
      const k = Math.max(s.floor, Math.min(grow, fade));
      const r = cloud.radius * k;
      slot.mesh.scale.set(r, r * s.height, r);
    }
  }

  function startBeam(event, time) {
    if (!event.end) return;
    let slot = beams.find((b) => b.until <= time);
    if (!slot && beams.length < LOADOUT_FX.beam.cap) slot = beamSlot();
    if (!slot) return;
    const dx = event.end.x - event.x;
    const dy = event.end.y - event.y;
    const length = Math.hypot(dx, dy);
    if (!(length > 0)) return;
    const w = LOADOUT_FX.beam.width;
    slot.mesh.position.set((event.x + event.end.x) / 2, height(event.x, event.y) + LOADOUT_FX.beam.lift, (event.y + event.end.y) / 2);
    slot.mesh.rotation.y = facingYaw(dx / length, dy / length);
    slot.mesh.scale.set(w, w, length);
    slot.until = time + LOADOUT_FX.beam.life;
    enter(scene, slot.mesh);
    stats.beams += 1;
  }

  function startLaser(event, time) {
    if (!event.end) return;
    const L = LOADOUT_FX.laser;
    let slot = lasers.find((b) => b.until <= time);
    if (!slot && lasers.length < L.cap) slot = laserSlot();
    if (!slot) return;
    const dx = event.end.x - event.x;
    const dy = event.end.y - event.y;
    const length = Math.hypot(dx, dy);
    if (!(length > 0)) return;
    const y0 = height(event.x, event.y) + L.lift;
    const y1 = height(event.end.x, event.end.y) + L.end;
    const run = Math.hypot(length, y1 - y0);
    slot.mesh.position.set((event.x + event.end.x) / 2, (y0 + y1) / 2, (event.y + event.end.y) / 2);
    slot.mesh.rotation.set(Math.atan2(y1 - y0, length), facingYaw(dx / length, dy / length), 0, "YXZ");
    slot.mesh.scale.set(L.width, L.width, run);
    slot.until = time + L.life;
    enter(scene, slot.mesh);
    stats.lasers += 1;
  }

  function syncBeams(time) {
    for (const slot of beams) {
      if (slot.until <= time) leave(slot.mesh);
    }
    for (const slot of lasers) {
      if (slot.until <= time) leave(slot.mesh);
    }
  }

  return {
    prepare() {
      for (const slot of [cloudSlot(), beamSlot(), laserSlot(), laserSlot()]) stow(scene, slot.mesh);
    },
    frame({ time, world, events }) {
      for (const e of events) {
        if ((e.type !== "shot-fired" && e.type !== "enemy-shot-fired") || e.beam !== true) continue;
        if (e.laser === true) startLaser(e, time);
        else startBeam(e, time);
      }
      syncBeams(time);
      syncSmoke(world?.smoke ?? [], time);
    },
    clear() {
      for (const slot of clouds) {
        slot.id = null;
        leave(slot.mesh);
      }
      for (const slot of [...beams, ...lasers]) {
        slot.until = 0;
        leave(slot.mesh);
      }
    },
    snapshot() {
      return {
        clouds: clouds.filter((s) => s.id !== null).length,
        beams: beams.filter((s) => shown(s.mesh)).length,
        lasers: lasers.filter((s) => shown(s.mesh)).length,
        pool: { clouds: clouds.length, beams: beams.length, lasers: lasers.length },
        started: { ...stats },
      };
    },
  };
}
