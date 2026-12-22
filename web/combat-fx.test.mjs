import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { COMBAT_FX_CAP, createCombatFx } from "./combat-fx.mjs";
import { flatCardGeometry, uv2BoxGeometry } from "./fx-cards.mjs";
import { shown } from "./fx-park.mjs";

function makeFx() {
  const scene = new Scene();
  const fx = createCombatFx(scene, { groundTop: 0.4, shotAltitude: 0.95 });
  return { scene, fx };
}

function visibleFx(scene) {
  return scene.children.filter((child) => child.name.startsWith("fx:combat:") && shown(child) && child.visible);
}

test("non-lethal shell events are owned by shell fx while blocked hits keep their shield cue", () => {
  const { scene, fx } = makeFx();
  const fired = fx.handleEvents([
    { type: "shot-fired", x: 2, y: 3, direction: "up", source: "player" },
    { type: "enemy-shot-fired", enemy: "e1", x: -4, y: -2, direction: { x: 1, y: 0 }, damage: 1 },
    { type: "brick-hit", x: 1, y: 1 },
    { type: "wall-hit", element: "steel", x: 2, y: 0, damaged: false, destroyed: false },
    { type: "wall-hit", element: "boundary", x: 0, y: 9, damaged: false, destroyed: false },
    { type: "tank-hit", x: -1, y: -1, target: "e2", blocked: false, destroyed: false },
    { type: "shots-collided", x: 3, y: -3, sources: ["player", "enemy"] },
    { type: "shot-expired", x: 10, y: 0, cause: "bounds" },
  ]);
  assert.equal(fired, false);
  assert.equal(visibleFx(scene).length, 0);
  const blocked = fx.handleEvents([{ type: "tank-hit", x: 0.5, y: 0.5, target: "player", blocked: true, destroyed: false }]);
  assert.equal(blocked, true);
  fx.update(0.01);
  assert.equal(visibleFx(scene).length, 2);
  const snap = fx.snapshot();
  assert.equal(snap.live.total, 2);
  assert.ok(snap.live.box > 0 && snap.live.card > 0);
  assert.ok(snap.pool.box <= COMBAT_FX_CAP.box);
  assert.ok(snap.pool.card <= COMBAT_FX_CAP.card);
});

test("leaves share the unit fx geometries and a fixed material set", () => {
  const { scene, fx } = makeFx();
  fx.handleEvents([
    { type: "tank-hit", x: 0.5, y: 0.5, target: "player", blocked: true, destroyed: false },
  ]);
  fx.update(0.01);
  assert.ok(visibleFx(scene).length > 0);
  const sharedBox = uv2BoxGeometry(1, 1, 1);
  const sharedCard = flatCardGeometry(1, 1);
  for (const mesh of visibleFx(scene)) {
    assert.ok(mesh.geometry === sharedBox || mesh.geometry === sharedCard);
  }
  assert.ok(fx.snapshot().materials <= 16);
});

test("clear hides every batch and empties the pools", () => {
  const { scene, fx } = makeFx();
  fx.handleEvents([{ type: "tank-hit", x: 0, y: 0, target: "player", blocked: true, destroyed: false }]);
  fx.update(0.01);
  assert.ok(visibleFx(scene).length > 0);
  fx.clear();
  assert.equal(visibleFx(scene).length, 0);
  const snap = fx.snapshot();
  assert.equal(snap.live.total, 0);
  assert.equal(snap.pool.box, 0);
});
