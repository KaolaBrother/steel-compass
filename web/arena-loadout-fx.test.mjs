import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";

import { LOADOUT_FX, cloudGeometry, createLoadoutFx } from "./arena/loadout-fx.mjs";

function meshesIn(scene) {
  const out = [];
  scene.traverse((node) => {
    if (node.isMesh && node.visible) out.push(node);
  });
  return out;
}

test("the smoke geometry carries the position/normal/uv/uv2/index layout", () => {
  for (const geometry of [cloudGeometry()]) {
    for (const name of ["position", "normal", "uv", "uv2"]) assert.ok(geometry.getAttribute(name), name);
    assert.ok(geometry.getIndex());
  }
});

test("smoke clouds and rail beams show while live and are hidden after", () => {
  const scene = new Scene();
  const fx = createLoadoutFx(scene);
  const world = { smoke: [{ id: 1, x: 2, y: 3, radius: 3.5, until: 8 }] };
  fx.frame({ time: 0, world, events: [{ type: "shot-fired", beam: true, x: 0, y: 0, end: { x: 10, y: 0 } }] });
  let shot = fx.snapshot();
  assert.deepEqual([shot.clouds, shot.beams], [1, 1]);
  assert.equal(meshesIn(scene).length, 2);
  for (const mesh of meshesIn(scene)) assert.equal(mesh.castShadow, false);
  fx.frame({ time: 0.2, world, events: [] });
  const cloud = meshesIn(scene).find((m) => m.name.startsWith("fx:arena:smoke"));
  assert.ok(cloud.scale.x > 0 && cloud.scale.y < cloud.scale.x);
  fx.frame({ time: 7.9, world, events: [] });
  assert.ok(cloud.scale.x >= world.smoke[0].radius * LOADOUT_FX.smoke.floor - 1e-9, "a fading cloud never shrinks to nothing");
  shot = fx.snapshot();
  assert.equal(shot.beams, 0);
  fx.frame({ time: 8.1, world: { smoke: [] }, events: [] });
  assert.equal(meshesIn(scene).length, 0, "idle members are hidden");
  for (let k = 0; k < 5; k += 1) fx.frame({ time: 9 + k, world: { smoke: [1, 2, 3, 4, 5].map((id) => ({ id, x: id, y: 0, radius: 2, until: 30 })) }, events: [] });
  assert.equal(fx.snapshot().clouds, LOADOUT_FX.smoke.cap);
  fx.clear();
  assert.equal(meshesIn(scene).length, 0);
});
