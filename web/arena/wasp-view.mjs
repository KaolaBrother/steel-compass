import { MeshStandardMaterial, Object3D } from "@vrpai/sdk";
import { FLIGHT } from "../../slice/tuning.mjs";
import { createFxBatch } from "../fx-batch.mjs";
import { circleRing, createBuilder, toGeometry } from "./mesh-builder.mjs";
import { facingYaw } from "./tank-view.mjs";

export const SWARM_KIND = "wasp";

export const WASP_LOOK = Object.freeze({
  hover: 2,
  rise: 1.1,
  lift: 2.6,
  low: 0.55,
  bob: 0.09,
  rate: 5,
  tilt: 0.16,
  nose: 0.55,
  scale: 1.5,
  cap: 12,
  body: Object.freeze([0.95, 0.42, 0.04]),
  band: Object.freeze([0.05, 0.045, 0.05]),
  sting: Object.freeze([0.9, 0.08, 0.04]),
  rotor: Object.freeze([0.1, 0.1, 0.12]),
  emissive: 0xff5a10,
  glow: 0.12,
  alarm: Object.freeze({ paint: Object.freeze([0.95, 0.03, 0.02]), rotor: Object.freeze([0.5, 0.02, 0.02]), emissive: 0xff0a04, glow: 0.9, scale: 1.8 }),
});

export function waspGeometry(L = WASP_LOOK) {
  const g = createBuilder();
  g.box(0, -0.14, -0.3, 0.3, 0.26, 0.3, 0, L.band);
  g.box(0, -0.17, 0, 0.4, 0.34, 0.24, 0, L.body);
  g.box(0, -0.16, 0.2, 0.36, 0.3, 0.16, 0, L.band);
  g.box(0, -0.14, 0.38, 0.28, 0.24, 0.2, 0, L.body);
  g.box(0, -0.06, -0.62, 0.09, 0.09, 0.36, 0, L.sting);
  for (const [x, z] of [[-0.52, -0.2], [0.52, -0.2], [-0.46, 0.3], [0.46, 0.3]]) {
    g.box(x / 2, 0.02, z * 0.8, Math.abs(x), 0.06, 0.07, 0, L.band);
    g.prism(circleRing(x, z, 0.27, 10), 0.09, 0.115, L.rotor);
  }
  return toGeometry(g);
}

export function waspLift(w, L = WASP_LOOK) {
  if (w.stage === "rise") return L.rise + (L.hover - L.rise) * Math.min(1, w.t / FLIGHT.wasp.rise);
  if (w.stage === "mark") return L.hover + (L.lift - L.hover) * Math.min(1, w.t / FLIGHT.wasp.mark);
  if (w.stage !== "dive") return L.hover;
  const flown = FLIGHT.wasp.dive * w.t;
  return L.lift + (L.low - L.lift) * Math.min(1, flown / Math.max(0.01, flown + w.left - FLIGHT.wasp.over));
}

export function createWaspView(scene, { height = () => 0, L = WASP_LOOK } = {}) {
  const node = new Object3D();
  let calm = null;
  let hot = null;
  let shown = new Set();
  let diving = new Set();
  const stats = { dives: 0 };

  function batch(name, geometry, look) {
    const material = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: look.emissive, emissiveIntensity: look.glow, roughness: 0.5, metalness: 0.2 });
    return createFxBatch(scene, { name: `fx:arena:wasps:${name}`, geometry, material, cap: L.cap, castShadow: true });
  }

  return {
    prepare() {
      if (calm !== null) return;
      const { paint, rotor } = L.alarm;
      calm = batch("calm", waspGeometry(L), L);
      hot = batch("hot", waspGeometry({ ...L, body: paint, band: paint, sting: paint, rotor }), L.alarm);
    },
    sync(wasps, { time, poses = [] }) {
      if (calm === null) return;
      const at = new Map(poses.map((p) => [p.id, p]));
      const live = new Set();
      const down = new Set();
      for (const w of wasps) {
        const p = at.get(w.id);
        if (!p) continue;
        live.add(w.id);
        const alarmed = w.stage === "mark" || w.stage === "dive";
        const bob = w.stage === "dive" ? 0 : Math.sin(time * L.rate + w.n * 1.7) * L.bob;
        const scale = alarmed ? L.alarm.scale : L.scale;
        node.position.set(p.x, height(p.x, p.y) + waspLift(w, L) + bob, p.y);
        node.rotation.set(w.stage === "dive" ? -L.nose : w.stage === "mark" ? L.tilt : -L.tilt, facingYaw(p.fx, p.fy), 0, "YXZ");
        node.scale.set(scale, scale, scale);
        (alarmed ? hot : calm).add(node);
        if (w.stage !== "dive") continue;
        down.add(w.id);
        if (!diving.has(w.id)) stats.dives += 1;
      }
      calm.flush();
      hot.flush();
      shown = live;
      diving = down;
    },
    has: (id) => shown.has(id),
    clear() {
      shown = new Set();
      diving = new Set();
      calm?.flush();
      hot?.flush();
    },
    get meshes() {
      return calm === null ? [] : [calm.mesh, hot.mesh];
    },
    snapshot() {
      return { wasps: shown.size, hot: hot?.live ?? 0, ...stats };
    },
  };
}
