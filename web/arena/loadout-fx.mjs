import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { enter, leave } from "../fx-park.mjs";
import { mergeUv2Geometries, uv2BoxGeometry, uv2SphereGeometry } from "../fx-cards.mjs";
import { facingYaw } from "./tank-view.mjs";

export const LOADOUT_FX = Object.freeze({
  smoke: Object.freeze({ cap: 3, color: 0xb9bec4, opacity: 0.62, height: 0.55, grow: 0.4, fade: 0.8, floor: 0.2 }),
  beam: Object.freeze({ cap: 2, width: 0.2, life: 0.28, lift: 1.1, color: 0x9fe8ff }),
  bomber: Object.freeze({ color: 0x5d6b52 }),
  puffs: Object.freeze([
    Object.freeze({ x: 0, y: 0.35, z: 0, s: 0.62 }),
    Object.freeze({ x: 0.45, y: 0.25, z: 0.2, s: 0.48 }),
    Object.freeze({ x: -0.42, y: 0.22, z: 0.28, s: 0.46 }),
    Object.freeze({ x: 0.1, y: 0.2, z: -0.48, s: 0.5 }),
    Object.freeze({ x: -0.3, y: 0.5, z: -0.2, s: 0.4 }),
  ]),
});

let smokeGeometry = null;
let bomberGeometry = null;

export function cloudGeometry() {
  smokeGeometry ??= mergeUv2Geometries(uv2SphereGeometry(1, 12, 8), LOADOUT_FX.puffs.map((p) => ({ x: p.x, y: p.y, z: p.z, sx: p.s, sy: p.s, sz: p.s })));
  return smokeGeometry;
}

export function planeGeometry() {
  bomberGeometry ??= mergeUv2Geometries(uv2BoxGeometry(1, 1, 1), [
    { sx: 0.7, sy: 0.6, sz: 4.2 },
    { sx: 5.2, sy: 0.14, sz: 1.1, z: -0.2 },
    { sx: 1.9, sy: 0.12, sz: 0.6, z: 1.8 },
    { sx: 0.12, sy: 0.8, sz: 0.6, y: 0.4, z: 1.8 },
  ]);
  return bomberGeometry;
}

export function createLoadoutFx(scene, { height = () => 0 } = {}) {
  const smokeMaterial = new MeshStandardMaterial({ color: LOADOUT_FX.smoke.color, transparent: true, opacity: LOADOUT_FX.smoke.opacity, depthWrite: false, roughness: 1, metalness: 0 });
  const beamMaterial = new MeshStandardMaterial({ color: LOADOUT_FX.beam.color, emissive: LOADOUT_FX.beam.color, emissiveIntensity: 2.4, roughness: 0.4, metalness: 0 });
  const clouds = [];
  const beams = [];
  let bomber = null;
  let bomberShown = false;
  const stats = { clouds: 0, beams: 0, bomber: 0 };

  function mesh(geometry, material, name) {
    const m = new Mesh(geometry, material);
    m.name = name;
    m.castShadow = false;
    m.receiveShadow = false;
    return m;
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
        if (!slot && clouds.length < LOADOUT_FX.smoke.cap) {
          slot = { id: null, mesh: mesh(cloudGeometry(), smokeMaterial, `fx:arena:smoke:${clouds.length}`), born: 0 };
          clouds.push(slot);
        }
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
    if (!slot && beams.length < LOADOUT_FX.beam.cap) {
      slot = { mesh: mesh(uv2BoxGeometry(1, 1, 1), beamMaterial, `fx:arena:beam:${beams.length}`), until: 0 };
      beams.push(slot);
    }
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

  function syncBeams(time) {
    for (const slot of beams) {
      if (slot.mesh.parent && slot.until <= time) leave(slot.mesh);
    }
  }

  function syncBomber(pass) {
    const flying = pass !== null && pass !== undefined && pass.bomber?.active === true;
    if (flying && !bomber) bomber = mesh(planeGeometry(), new MeshStandardMaterial({ color: LOADOUT_FX.bomber.color, roughness: 0.7, metalness: 0.2 }), "fx:arena:bomber");
    if (flying !== bomberShown) {
      bomberShown = flying;
      if (flying) {
        enter(scene, bomber);
        stats.bomber += 1;
      } else if (bomber) leave(bomber);
    }
    if (!flying) return;
    const b = pass.bomber;
    bomber.position.set(b.position.x, b.position.y, b.position.z);
    bomber.rotation.y = facingYaw(b.direction.x, b.direction.z);
  }

  return {
    frame({ time, world, air, events }) {
      for (const e of events) if ((e.type === "shot-fired" || e.type === "enemy-shot-fired") && e.beam === true) startBeam(e, time);
      syncBeams(time);
      syncSmoke(world?.smoke ?? [], time);
      syncBomber(air);
    },
    clear() {
      for (const slot of clouds) {
        slot.id = null;
        leave(slot.mesh);
      }
      for (const slot of beams) {
        slot.until = 0;
        leave(slot.mesh);
      }
      if (bomber) leave(bomber);
      bomberShown = false;
    },
    snapshot() {
      return {
        clouds: clouds.filter((s) => s.id !== null).length,
        beams: beams.filter((s) => s.mesh.parent).length,
        bomber: bomberShown,
        pool: { clouds: clouds.length, beams: beams.length, bomber: bomber ? 1 : 0 },
        started: { ...stats },
      };
    },
  };
}

export function airShots(pass) {
  if (!pass) return [];
  return pass.bombs.map((bomb) => ({ id: `bomb:${bomb.id}`, x: bomb.position.x, y: bomb.position.z, h: bomb.position.y, dx: 0, dy: 1, faction: "player" }));
}

export function missileShots(missiles) {
  return missiles.map((m) => {
    const l = Math.hypot(m.dx ?? 0, m.dy ?? 0);
    return { id: m.id, x: m.x, y: m.y, h: m.altitude ?? 1.5, dx: l > 0 ? m.dx / l : 0, dy: l > 0 ? m.dy / l : 1, faction: m.source?.faction ?? "player" };
  });
}
