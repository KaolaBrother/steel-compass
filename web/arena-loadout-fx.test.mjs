import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";

import { LOADOUT_FX, cloudGeometry, createLoadoutFx, missileShots, planeGeometry } from "./arena/loadout-fx.mjs";

function meshesIn(scene) {
  const out = [];
  scene.traverse((node) => {
    if (node.isMesh) out.push(node);
  });
  return out;
}

test("the smoke and bomber geometries carry the position/normal/uv/uv2/index layout", () => {
  for (const geometry of [cloudGeometry(), planeGeometry()]) {
    for (const name of ["position", "normal", "uv", "uv2"]) assert.ok(geometry.getAttribute(name), name);
    assert.ok(geometry.getIndex());
  }
});

test("smoke clouds, rail beams and the bomber enter the scene while live and leave it after", () => {
  const scene = new Scene();
  const fx = createLoadoutFx(scene);
  const air = { bomber: { active: true, position: { x: 0, y: 8, z: 0 }, direction: { x: 1, y: 0, z: 0 } }, bombs: [] };
  const world = { smoke: [{ id: 1, x: 2, y: 3, radius: 3.5, until: 8 }] };
  fx.frame({ time: 0, world, air, events: [{ type: "shot-fired", beam: true, x: 0, y: 0, end: { x: 10, y: 0 } }] });
  let shot = fx.snapshot();
  assert.deepEqual([shot.clouds, shot.beams, shot.bomber], [1, 1, true]);
  assert.equal(meshesIn(scene).length, 3);
  for (const mesh of meshesIn(scene)) assert.equal(mesh.castShadow, false);
  fx.frame({ time: 0.2, world, air, events: [] });
  const cloud = meshesIn(scene).find((m) => m.name.startsWith("fx:arena:smoke"));
  assert.ok(cloud.scale.x > 0 && cloud.scale.y < cloud.scale.x);
  fx.frame({ time: 7.9, world, air: null, events: [] });
  assert.ok(cloud.scale.x >= world.smoke[0].radius * LOADOUT_FX.smoke.floor - 1e-9, "a fading cloud never shrinks to nothing");
  shot = fx.snapshot();
  assert.deepEqual([shot.beams, shot.bomber], [0, false]);
  fx.frame({ time: 8.1, world: { smoke: [] }, air: null, events: [] });
  assert.equal(meshesIn(scene).length, 0, "idle members leave the scene");
  for (let k = 0; k < 5; k += 1) fx.frame({ time: 9 + k, world: { smoke: [1, 2, 3, 4, 5].map((id) => ({ id, x: id, y: 0, radius: 2, until: 30 })) }, air: null, events: [] });
  assert.equal(fx.snapshot().clouds, LOADOUT_FX.smoke.cap);
  fx.clear();
  assert.equal(meshesIn(scene).length, 0);
});

test("falling bombs and both blast sources use pooled meshes independent of bloom", () => {
  const scene = new Scene();
  const fx = createLoadoutFx(scene, { height: () => 2 });
  const position = { x: 1, y: 6, z: -2 };
  const air = { bombs: [{ position, rotationZ: 1 }], explosions: [{ position, age: 0.2, maxRadius: 3 }] };
  const effects = [{ type: "missile-explosion", x: 3, y: 4, altitude: -0.1, age: 0.1, radius: 1.6 }];
  const frame = { time: 0, air, effects, events: [] };
  fx.frame(frame);
  const meshes = meshesIn(scene);
  assert.equal(meshes.length, 5);
  assert.equal(meshes.find((m) => m.name === "fx:arena:bomb:0").position.y, 6);
  assert.ok(meshes.every((m) => m.position.y > 2 && !m.castShadow));
  fx.frame({ time: 1, events: [] });
  assert.equal(meshesIn(scene).length, 0);
  fx.frame(frame);
  assert.ok(meshesIn(scene).every((m) => meshes.includes(m)));
  fx.clear();
  assert.equal(meshesIn(scene).length, 0);
});

test("missiles keep their flight height through the shell effect", () => {
  const [m] = missileShots([{ id: "missile-2", x: 4, y: 5, altitude: 2, dx: 0, dy: 0, source: { faction: "player" } }]);
  assert.deepEqual([m.id, m.h, m.dx, m.dy, m.faction], ["missile-2", 2, 0, 1, "player"]);
});
