import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { OBJECTIVES } from "../../slice/tuning.mjs";
import { enter, leave, shown, stow } from "../fx-park.mjs";
import { createBuilder, toGeometry } from "./mesh-builder.mjs";

export const SHELLING_LOOK = Object.freeze({
  segments: 32,
  band: 0.14,
  cross: 0.05,
  color: Object.freeze([1, 0.32, 0.12]),
  lift: 0.07,
  glow: Object.freeze([1.2, 3.6]),
  opacity: Object.freeze([0.55, 0.95]),
  pulse: Object.freeze([4, 14]),
});

export function shellingRingGeometry(L = SHELLING_LOOK) {
  const g = createBuilder();
  const up = [0, 1, 0];
  const inner = 1 - L.band;
  for (let k = 0; k < L.segments; k += 1) {
    const a = (k / L.segments) * 2 * Math.PI;
    const b = ((k + 1) / L.segments) * 2 * Math.PI;
    g.quad([Math.cos(a), 0, Math.sin(a)], [Math.cos(b), 0, Math.sin(b)], [inner * Math.cos(b), 0, inner * Math.sin(b)], [inner * Math.cos(a), 0, inner * Math.sin(a)], L.color, up);
  }
  const w = L.cross;
  const r = inner * 0.6;
  g.quad([-r, 0, -w], [r, 0, -w], [r, 0, w], [-r, 0, w], L.color, up);
  g.quad([-w, 0, -r], [w, 0, -r], [w, 0, r], [-w, 0, r], L.color, up);
  return toGeometry(g);
}

export function createShellingMark(scene, { name = "mark", height = () => 0, radius = OBJECTIVES.gunboat.blast, warn = OBJECTIVES.gunboat.warn, L = SHELLING_LOOK } = {}) {
  let mesh = null;
  let material = null;
  let salvo = null;
  const stats = { shown: 0 };

  function build() {
    material = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: 0xff4a14, emissiveIntensity: L.glow[0], transparent: true, opacity: L.opacity[0], depthWrite: false, roughness: 0.9, metalness: 0 });
    mesh = new Mesh(shellingRingGeometry(L), material);
    mesh.name = `fx:arena:shelling:${name}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
  }

  function hide() {
    if (mesh) leave(mesh);
    salvo = null;
  }

  return {
    prepare() {
      if (mesh) return;
      build();
      stow(scene, mesh);
    },
    sync(mark, time) {
      if (!mark) {
        hide();
        return false;
      }
      if (!mesh) build();
      if (salvo !== mark.salvo) {
        salvo = mark.salvo;
        mesh.position.set(mark.x, height(mark.x, mark.y) + L.lift, mark.y);
        mesh.scale.set(radius, 1, radius);
        enter(scene, mesh);
        stats.shown += 1;
      }
      const urgency = Math.min(1, Math.max(0, 1 - (mark.until - time) / warn));
      const rate = L.pulse[0] + (L.pulse[1] - L.pulse[0]) * urgency;
      const beat = 0.5 + 0.5 * Math.sin(time * rate);
      material.emissiveIntensity = L.glow[0] + (L.glow[1] - L.glow[0]) * Math.max(urgency, beat * 0.6);
      material.opacity = L.opacity[0] + (L.opacity[1] - L.opacity[0]) * urgency;
      return true;
    },
    clear: hide,
    get mesh() {
      return mesh;
    },
    snapshot() {
      return { shown: stats.shown, live: shown(mesh), salvo };
    },
  };
}
