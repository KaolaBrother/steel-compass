import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { COMBAT_FX_CAP, createCombatFx } from "./combat-fx.mjs";
import { flatCardGeometry, uv2BoxGeometry } from "./fx-cards.mjs";

function makeFx() {
  const scene = new Scene();
  const fx = createCombatFx(scene, { groundTop: 0.4, shotAltitude: 0.95 });
  return { scene, fx };
}

function visibleFx(scene) {
  return scene.children.filter((child) => child.name.startsWith("fx:combat:") && child.visible !== false);
}

test("combat fx maps each fire and contact event to bounded pooled leaves", () => {
  const { scene, fx } = makeFx();
  const fired = fx.handleEvents([{ type: "shot-fired", x: 2, y: 3, direction: "up", source: "player" }]);
  assert.equal(fired, true);
  assert.equal(visibleFx(scene).length, 2);

  fx.handleEvents([
    { type: "enemy-shot-fired", enemy: "e1", x: -4, y: -2, direction: { x: 1, y: 0 }, damage: 1 },
    { type: "brick-hit", x: 1, y: 1 },
    { type: "wall-hit", element: "steel", x: 2, y: 0, damaged: false, destroyed: false },
    { type: "wall-hit", element: "boundary", x: 0, y: 9, damaged: false, destroyed: false },
    { type: "tank-hit", x: 0.5, y: 0.5, target: "player", blocked: true, destroyed: false },
    { type: "tank-hit", x: -1, y: -1, target: "e2", blocked: false, destroyed: false },
    { type: "shots-collided", x: 3, y: -3, sources: ["player", "enemy"] },
    { type: "shot-expired", x: 10, y: 0, cause: "bounds" },
  ]);
  const snap = fx.snapshot();
  assert.equal(snap.live.total, visibleFx(scene).length);
  assert.ok(snap.live.box > 0 && snap.live.card > 0);
  assert.ok(snap.pool.box <= COMBAT_FX_CAP.box);
  assert.ok(snap.pool.card <= COMBAT_FX_CAP.card);
});

test("overlapping lethal notifications deduplicate to one burst at the contact", () => {
  const { scene, fx } = makeFx();
  fx.handleEvents([
    { type: "tank-destroyed", x: 5, y: 5, target: "e7", faction: "enemy" },
    { type: "enemy-destroyed", enemy: "e7", x: 5.4, y: 5.2, variant: "basic" },
    { type: "boss-destroyed", enemy: "e9", x: -8, y: -8 },
  ]);
  const first = visibleFx(scene).length;
  assert.equal(first, 12 + 12);
  fx.handleEvents([
    { type: "tank-destroyed", x: 0, y: 0, target: "player", faction: null },
    { type: "player-destroyed", x: 0.2, y: 0.1 },
  ]);
  const added = visibleFx(scene).length - first;
  assert.equal(added, 10);
});

test("pool stays bounded under sustained fire and returns to idle", () => {
  const { scene, fx } = makeFx();
  for (let i = 0; i < 40; i += 1) {
    fx.handleEvents([
      { type: "shot-fired", x: 0, y: 0, direction: "right", source: "player" },
      { type: "enemy-destroyed", enemy: `e${i}`, x: i % 7, y: i % 5, variant: "basic" },
      { type: "shots-collided", x: i % 4, y: -(i % 4) },
    ]);
    fx.update(0.05);
  }
  const peak = fx.snapshot();
  assert.ok(peak.pool.box <= COMBAT_FX_CAP.box);
  assert.ok(peak.pool.card <= COMBAT_FX_CAP.card);
  assert.ok(peak.peak <= COMBAT_FX_CAP.box + COMBAT_FX_CAP.card);
  assert.ok(peak.live.total <= COMBAT_FX_CAP.box + COMBAT_FX_CAP.card);
  for (let i = 0; i < 60; i += 1) fx.update(0.05);
  assert.equal(fx.snapshot().live.total, 0);
  assert.equal(visibleFx(scene).length, 0);
});

test("overflow reclaims a lower priority leaf before dropping a higher priority spawn", () => {
  const { scene, fx } = makeFx();
  for (let i = 0; i < COMBAT_FX_CAP.card; i += 1) {
    fx.handleEvents([{ type: "shot-expired", x: i, y: 0, cause: "lifetime" }]);
  }
  fx.update(0.001);
  assert.equal(fx.snapshot().pool.card, COMBAT_FX_CAP.card);
  fx.handleEvents([{ type: "enemy-destroyed", enemy: "e1", x: 0, y: 0, variant: "basic" }]);
  const snap = fx.snapshot();
  assert.ok(snap.reclaimed > 0);
  assert.ok(snap.live.card > 0, `expected live card leaves, snapshot ${JSON.stringify(snap)}`);
});

test("leaves share the unit fx geometries and a fixed material set", () => {
  const { scene, fx } = makeFx();
  fx.handleEvents([
    { type: "shot-fired", x: 0, y: 0, direction: "down", source: "player" },
    { type: "brick-hit", x: 0, y: 1 },
    { type: "shots-collided", x: 1, y: 1 },
    { type: "player-destroyed", x: 2, y: 2 },
  ]);
  const sharedBox = uv2BoxGeometry(1, 1, 1);
  const sharedCard = flatCardGeometry(1, 1);
  for (const mesh of visibleFx(scene)) {
    assert.ok(mesh.geometry === sharedBox || mesh.geometry === sharedCard);
  }
  assert.ok(fx.snapshot().materials <= 16);
});

test("clear removes every pooled leaf from the scene", () => {
  const { scene, fx } = makeFx();
  fx.handleEvents([{ type: "player-destroyed", x: 0, y: 0 }]);
  fx.update(0.01);
  assert.ok(visibleFx(scene).length > 0);
  fx.clear();
  assert.equal(scene.children.filter((child) => child.name.startsWith("fx:combat:")).length, 0);
  const snap = fx.snapshot();
  assert.equal(snap.live.total, 0);
  assert.equal(snap.pool.box, 0);
});
