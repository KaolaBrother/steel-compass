import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { enter, leave, shown, stow } from "../fx-park.mjs";
import { uv2BoxGeometry } from "../fx-cards.mjs";
import { facingYaw } from "./tank-view.mjs";

export const LOADOUT_FX = Object.freeze({
  beam: Object.freeze({ cap: 2, width: 0.2, life: 0.28, lift: 1.1, color: 0x9fe8ff }),
  laser: Object.freeze({ cap: 4, width: 0.08, life: 0.12, lift: 1.7, end: 0.9, color: 0xff4a3a }),
});

export function createLoadoutFx(scene, { height = () => 0 } = {}) {
  const beamMaterial = new MeshStandardMaterial({ color: LOADOUT_FX.beam.color, emissive: LOADOUT_FX.beam.color, emissiveIntensity: 2.4, roughness: 0.4, metalness: 0 });
  const laserMaterial = new MeshStandardMaterial({ color: LOADOUT_FX.laser.color, emissive: LOADOUT_FX.laser.color, emissiveIntensity: 3.2, roughness: 0.4, metalness: 0 });
  const beams = [];
  const lasers = [];
  const stats = { beams: 0, lasers: 0 };

  function mesh(geometry, material, name) {
    const m = new Mesh(geometry, material);
    m.name = name;
    m.castShadow = false;
    m.receiveShadow = false;
    return m;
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
      for (const slot of [beamSlot(), laserSlot(), laserSlot()]) stow(scene, slot.mesh);
    },
    frame({ time, events }) {
      for (const e of events) {
        if ((e.type !== "shot-fired" && e.type !== "enemy-shot-fired") || e.beam !== true) continue;
        if (e.laser === true) startLaser(e, time);
        else startBeam(e, time);
      }
      syncBeams(time);
    },
    clear() {
      for (const slot of [...beams, ...lasers]) {
        slot.until = 0;
        leave(slot.mesh);
      }
    },
    snapshot() {
      return {
        beams: beams.filter((s) => shown(s.mesh)).length,
        lasers: lasers.filter((s) => shown(s.mesh)).length,
        pool: { beams: beams.length, lasers: lasers.length },
        started: { ...stats },
      };
    },
  };
}
