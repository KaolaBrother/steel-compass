import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";

import { LOADOUT_FX, createLoadoutFx } from "./arena/loadout-fx.mjs";

function meshesIn(scene) {
  const out = [];
  scene.traverse((node) => {
    if (node.isMesh && node.visible) out.push(node);
  });
  return out;
}

test("rail beams show while live and are hidden after", () => {
  const scene = new Scene();
  const fx = createLoadoutFx(scene);
  const beam = { type: "shot-fired", beam: true, x: 0, y: 0, end: { x: 10, y: 0 } };
  fx.frame({ time: 0, events: [beam] });
  assert.equal(fx.snapshot().beams, 1);
  assert.equal(meshesIn(scene).length, 1);
  for (const mesh of meshesIn(scene)) assert.equal(mesh.castShadow, false);
  fx.frame({ time: LOADOUT_FX.beam.life + 0.01, events: [] });
  assert.equal(fx.snapshot().beams, 0);
  assert.equal(meshesIn(scene).length, 0, "idle members are hidden");
  fx.frame({ time: 9, events: [beam, beam, beam] });
  assert.equal(fx.snapshot().beams, LOADOUT_FX.beam.cap);
  fx.clear();
  assert.equal(meshesIn(scene).length, 0);
});
