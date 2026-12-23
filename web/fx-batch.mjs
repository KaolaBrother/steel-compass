import { InstancedMesh } from "@vrpai/sdk";
import { enter } from "./fx-park.mjs";

export const FX_BATCH = Object.freeze({
  span: 60,
  top: 12,
  speck: 1e-4,
});

const LINEAR = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

const round = (value) => Math.round(value * 1e4) / 1e4;

export function linearRgb(hex, gain = 1) {
  return [LINEAR[(hex >> 16) & 255] * gain, LINEAR[(hex >> 8) & 255] * gain, LINEAR[hex & 255] * gain];
}

function speck(i) {
  const s = FX_BATCH.speck;
  const x = i % 2 === 0 ? -FX_BATCH.span : FX_BATCH.span;
  const y = i % 4 < 2 ? 0 : FX_BATCH.top;
  const z = i % 4 === 0 || i % 4 === 3 ? -FX_BATCH.span : FX_BATCH.span;
  return [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, x, y, z, 1];
}

export function createFxBatch(scene, { name, geometry, material, cap, castShadow = false, receiveShadow = false, renderOrder = 0 }) {
  const mesh = new InstancedMesh(geometry, material, cap);
  mesh.name = name;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  if (renderOrder !== 0) mesh.renderOrder = renderOrder;
  for (let i = 0; i < cap; i += 1) mesh.setMatrixAt(i, speck(i));
  enter(scene, mesh);
  mesh.visible = false;
  let used = 0;
  let live = 0;
  return {
    mesh,
    cap,
    get live() {
      return live;
    },
    add(node, tint = null) {
      if (used >= cap) return false;
      node.updateMatrix();
      mesh.setMatrixAt(used, Array.from(node.matrix.elements, round));
      if (tint) mesh.setColorAt(used, [round(tint[0]), round(tint[1]), round(tint[2]), 1]);
      used += 1;
      return true;
    },
    flush() {
      for (let i = used; i < live; i += 1) mesh.setMatrixAt(i, speck(i));
      live = used;
      used = 0;
      if (mesh.visible !== live > 0) mesh.visible = live > 0;
    },
  };
}

export function createFadeBatch(scene, { name, levels, material, ...rest }) {
  const steps = levels.map((opacity, i) => createFxBatch(scene, { ...rest, name: `${name}:${i}`, material: material(opacity) }));
  return {
    steps,
    get live() {
      return steps.reduce((sum, step) => sum + step.live, 0);
    },
    add(node, opacity, tint = null) {
      let at = 0;
      while (at + 1 < levels.length && opacity > (levels[at] + levels[at + 1]) / 2) at += 1;
      for (let i = at; i >= 0; i -= 1) if (steps[i].add(node, tint)) return true;
      return false;
    },
    flush() {
      for (const step of steps) step.flush();
    },
  };
}
