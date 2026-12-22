import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";

import { SUPPORT, UPGRADES } from "../slice/tuning.mjs";
import { createExplosions } from "./arena/explosions.mjs";
import { cueForEvent } from "./audio.mjs";
import { feelForEvent } from "./feel.mjs";
import { TURRET_VIEW, createTurretView, turretBaseGeometry, turretHeadGeometry } from "./arena/turret-view.mjs";

const HIGH = { preset: { name: "high", pulses: true } };

function gun(id, x, y, sp = 12) {
  return { id, unit: "turret", fixed: true, x, y, h: 0, fx: 1, fy: 0, tx: 1, ty: 0, sp, spMax: 12 };
}

function field() {
  const scene = new Scene();
  const explosions = createExplosions(scene, { quality: HIGH });
  const view = createTurretView(scene, { explosions });
  const meshes = [];
  scene.traverse((node) => node.name?.startsWith("arena:turret:") && meshes.push(node));
  return { scene, view, explosions, meshes };
}

const shown = (mesh) => Array.from({ length: mesh.count }, (_, i) => mesh.getMatrixAt(i)).filter((m) => m[5] > 0.001);
const counts = (meshes) => meshes.map((mesh) => (mesh.visible ? shown(mesh).length : 0));
const placed = (t) => ({ type: "turret-placed", turret: t.id, x: t.x, y: t.y });

test("any number of turrets draws three meshes, and none while no turret stands", () => {
  const { view, meshes } = field();
  assert.equal(meshes.length, 3);
  assert.deepEqual(meshes.map((m) => m.castShadow === true), [true, true, false]);
  view.frame({ dt: 1 / 60, state: {} });
  assert.deepEqual(counts(meshes), [0, 0, 0]);
  const allies = [gun(5, 0, 0), gun(6, 4, 0), gun(7, 8, 0), { id: 9, unit: "basic", x: 0, y: 5, sp: 3, spMax: 3 }];
  view.frame({ dt: 1 / 60, state: { allies } });
  assert.deepEqual(counts(meshes), [3, 3, 6]);
  assert.equal(view.snapshot().standing, 3);
  assert.ok(TURRET_VIEW.cap > Math.max(SUPPORT.turret.cap, ...UPGRADES.turretKit.cap), "room for one that folds away");
  for (const g of [turretBaseGeometry(), turretHeadGeometry()]) for (const name of ["position", "normal", "uv", "color"]) assert.ok(g.getAttribute(name), name);
});

test("a placed turret kicks up dust and unfolds, a replaced one folds away, a destroyed one is gone at once", () => {
  const { view, meshes, explosions } = field();
  const a = gun(5, 0, 0);
  const b = gun(6, 4, 0);
  const size = () => meshes[1].getMatrixAt(0)[5];
  view.frame({ dt: 0, state: { allies: [a] }, events: [placed(a)] });
  assert.equal(explosions.snapshot().active.puff, TURRET_VIEW.dust.count.high);
  const folded = size();
  for (let t = 0; t < TURRET_VIEW.deploy.seconds + 0.05; t += 1 / 60) view.frame({ dt: 1 / 60, state: { allies: [a] } });
  assert.ok(size() > folded * 2, `${folded} ${size()}`);
  view.frame({ dt: 1 / 60, state: { allies: [b] }, events: [{ type: "turret-removed", turret: a.id, x: a.x, y: a.y }, placed(b)] });
  assert.deepEqual([view.snapshot().standing, view.snapshot().folding, ...counts(meshes)], [1, 1, 2, 2, 2]);
  for (let t = 0; t < TURRET_VIEW.fold + 0.05; t += 1 / 60) view.frame({ dt: 1 / 60, state: { allies: [b] } });
  assert.deepEqual([view.snapshot().folding, ...counts(meshes)], [0, 1, 1, 2]);
  view.frame({ dt: 1 / 60, state: { allies: [] } });
  assert.deepEqual([view.snapshot().standing, ...counts(meshes)], [0, 0, 0, 0]);
});

test("a loaded stage shows its turrets unfolded, and a new stage starts without any", () => {
  const { view, meshes } = field();
  view.frame({ dt: 0, state: { allies: [gun(5, 0, 0)] } });
  assert.ok(Math.abs(meshes[1].getMatrixAt(0)[5] - TURRET_VIEW.scale) < 1e-6);
  view.clear();
  assert.deepEqual(counts(meshes), [0, 0, 0]);
  assert.equal(view.snapshot().standing, 0);
});

test("a turret's shots and hits are marked as a friend's, everything else passes unchanged", () => {
  const { view } = field();
  const a = gun(5, 0, 0);
  const plain = { type: "shot-fired", owner: 0 };
  const events = view.tag([placed(a), plain, { type: "barrel-glint", owner: 5, target: 8 }, { type: "shot-fired", owner: 5 }, { type: "tank-hit", owner: 8, target: 5 }]);
  assert.deepEqual(events.map((e) => e.type), ["turret-placed", "shot-fired", "shot-fired", "tank-hit"]);
  assert.equal(events[1], plain);
  assert.equal(events[2].helper, true);
  assert.deepEqual([events[3].friend, events[3].faction, events[3].variant], [true, "ally", "turret"]);
  assert.equal(cueForEvent({ ...events[2], source: "player" }), "enemy-shot", "a turret's gun does not sound like the player's");
  for (const e of events.slice(2)) assert.equal(feelForEvent({ ...e, source: "player", damage: 1 }).tier, "none");
});
