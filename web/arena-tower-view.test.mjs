import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";

import { compiledArena } from "../slice/game-slice.mjs";
import { towerOf } from "../slice/launch-tower.mjs";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { SUPPORT } from "../slice/tuning.mjs";
import { createExplosions } from "./arena/explosions.mjs";
import { TOWER_VIEW, createTowerView, hatchGeometry, towerGeometry } from "./arena/tower-view.mjs";

const HIGH = { preset: { name: "high", pulses: true } };
const { stage } = ARENA_REGISTRY[0];
const spot = towerOf(stage, compiledArena(stage.arena));
const launch = { type: "missile-launched", tower: true, x: spot.x, y: spot.y, altitude: spot.h + SUPPORT.tower.height };

function tower() {
  const scene = new Scene();
  const pulses = [];
  const explosions = createExplosions(scene, { quality: HIGH });
  const view = createTowerView(scene, { spot, explosions, lightPool: { pulse: (p) => pulses.push(p) } });
  return { scene, view, explosions, pulses, doors: view.root.children.slice(1).map((side) => side.children[0]) };
}

test("the tower stands beside the base in three draws, taller than a tank, with its missiles under the hatch", () => {
  const { view, scene } = tower();
  assert.deepEqual([view.root.position.x, view.root.position.y, view.root.position.z], [spot.x, spot.h, spot.y]);
  const meshes = [];
  scene.traverse((node) => node.name.startsWith("arena:launch-tower:") && meshes.push(node));
  assert.equal(meshes.length, 3);
  assert.deepEqual(meshes.map((m) => m.castShadow), [true, false, false]);
  const box = towerGeometry();
  box.computeBoundingBox();
  assert.ok(box.boundingBox.max.y > 4 && box.boundingBox.max.y < 7);
  for (const g of [box, hatchGeometry()]) for (const name of ["position", "normal", "uv", "color"]) assert.ok(g.getAttribute(name), name);
  assert.ok(SUPPORT.tower.height > TOWER_VIEW.lid);
});

test("the hatch opens before the first missile, stays open for the salvo and closes after it", () => {
  const { view, doors, explosions, pulses } = tower();
  assert.equal(view.snapshot().open, 0);
  view.frame({ dt: 0, events: [{ type: "missile-strike-started" }] });
  for (let t = 0; t < SUPPORT.lead; t += 1 / 60) view.frame({ dt: 1 / 60 });
  assert.equal(view.snapshot().open, 1, "open when the first missile leaves");
  assert.ok(doors.every((door) => door.rotation.z > 1.5));
  const puffs = explosions.snapshot().active.puff ?? 0;
  view.frame({ dt: 1 / 60, events: [launch] });
  assert.equal(explosions.snapshot().active.puff - puffs, TOWER_VIEW.exhaust.count.high);
  assert.equal(explosions.snapshot().active.flash, 1);
  assert.equal(pulses.length, 1);
  view.frame({ dt: 1 / 60, events: [launch] });
  assert.equal(pulses.length, 1, "a quick salvo shares one light pulse");
  for (let t = 0; t < TOWER_VIEW.hold + TOWER_VIEW.close + 0.1; t += 1 / 60) view.frame({ dt: 1 / 60 });
  assert.equal(view.snapshot().open, 0);
  assert.ok(doors.every((door) => door.rotation.z === 0));
});

test("only missiles from the tower light it up, and a new stage starts with it shut", () => {
  const { view } = tower();
  view.frame({ dt: 1 / 60, events: [{ ...launch, tower: undefined }] });
  assert.equal(view.snapshot().shots, 0);
  view.frame({ dt: 1 / 60, events: [{ type: "tower-watch-fired" }] });
  assert.ok(view.snapshot().open > 0);
  view.clear();
  assert.equal(view.snapshot().open, 0);
});
