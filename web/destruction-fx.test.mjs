import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { DESTRUCTION_FX_CAP, createDestructionFx, lethalClusters } from "./destruction-fx.mjs";
import { tankKindPalette } from "./tank-models.mjs";

function makeFx(options = {}) {
  const scene = new Scene();
  const wrecks = [];
  const pulses = [];
  const fx = createDestructionFx(scene, {
    groundTop: 0.4,
    lightPool: { pulse: (spec) => pulses.push(spec) ?? 4 },
    onWreck: (x, z, kind) => wrecks.push({ x, z, kind }),
    isReducedMotion: () => options.reduced === true,
    eagleHq: options.eagleHq ?? null,
    flashOverlay: options.overlay ?? null,
    shake: options.shake ?? (() => {}),
    ...options,
  });
  return { scene, fx, wrecks, pulses };
}

function step(fx, seconds, dt = 0.02) {
  for (let t = 0; t < seconds; t += dt) fx.update(dt);
}

function activeTotal(fx) {
  const active = fx.snapshot().active;
  return Object.values(active).reduce((sum, value) => sum + value, 0);
}

test("lethal notifications deduplicate a tank, player and boss into one event each", () => {
  const clusters = lethalClusters([
    { type: "tank-destroyed", x: 5, y: 5, target: "e7", faction: "enemy" },
    { type: "enemy-destroyed", enemy: "e7", x: 5.2, y: 5.1, variant: "fast" },
    { type: "tank-destroyed", x: 0, y: 0, target: "player" },
    { type: "player-destroyed", x: 0.1, y: 0 },
    { type: "enemy-destroyed", enemy: "b", x: -5, y: -5, variant: "boss" },
    { type: "boss-destroyed", enemy: "b", x: -5.1, y: -5, encounter: "guard" },
  ]);
  assert.equal(clusters.length, 3);
  assert.equal(clusters[0].event.type, "enemy-destroyed");
  assert.equal(clusters[0].event.variant, "fast");
  assert.equal(clusters[1].event.type, "player-destroyed");
  assert.equal(clusters[2].event.type, "boss-destroyed");
  assert.equal(clusters[2].event.encounter, "guard");
});

test("a tank kill runs flash, fireball, debris, turret, smoke and reports the wreck", () => {
  const { scene, fx, wrecks, pulses } = makeFx();
  assert.equal(scene.children.length, 0);
  assert.equal(fx.handleEvents([{ type: "enemy-destroyed", enemy: "e1", x: 2, y: 3, variant: "power" }]), true);
  assert.equal(scene.children.length, 1);
  let snap = fx.snapshot();
  assert.equal(snap.active.spheres, 1);
  assert.equal(pulses.length, 1);
  step(fx, 0.09);
  snap = fx.snapshot();
  assert.equal(snap.active.rings, 1);
  assert.equal(snap.active.debris, 8);
  assert.equal(snap.active.turrets, 1);
  assert.ok(snap.active.spheres >= 2);
  const colors = new Set(scene.children.filter((child) => child.name.includes(":debris:") && child.visible).map((child) => child.material.color));
  const palette = tankKindPalette("power");
  for (const color of colors) {
    assert.ok([palette.hull, palette.turret, palette.track, palette.accent].includes(color));
  }
  step(fx, 0.34);
  snap = fx.snapshot();
  assert.ok(snap.active.spheres >= 3);
  assert.ok(snap.active.embers > 0);
  step(fx, 1.25);
  assert.deepEqual(wrecks, [{ x: 2, z: 3, kind: "power" }]);
  step(fx, 1.5);
  assert.equal(activeTotal(fx), 0);
  assert.equal(scene.children.length, 0);
});

test("idle pool meshes stay out of the scene and the same meshes return for the next kill", () => {
  const { scene, fx } = makeFx();
  assert.equal(scene.children.length, 0);
  fx.handleEvents([{ type: "enemy-destroyed", enemy: "e1", x: 2, y: 3, variant: "basic" }]);
  step(fx, 0.2);
  const first = new Set(scene.children);
  const turret = scene.children.find((child) => child.name.startsWith("fx:destruction:turret:"));
  assert.ok(turret);
  assert.deepEqual(turret.children.map((child) => child.visible), [true, true]);
  assert.equal(scene.children.length, Object.values(fx.snapshot().active).reduce((sum, value) => sum + value, 0));
  step(fx, 3);
  assert.equal(scene.children.length, 0);
  assert.equal(turret.parent, null);
  assert.equal(turret.children.length, 2);
  fx.handleEvents([{ type: "enemy-destroyed", enemy: "e2", x: -2, y: 1, variant: "basic" }]);
  step(fx, 0.2);
  assert.ok(scene.children.length > 0);
  for (const child of scene.children) assert.ok(first.has(child));
  assert.ok(scene.children.includes(turret));
  fx.clear();
  assert.equal(scene.children.length, 0);
});

test("four kills inside one second stay inside every stated pool cap", () => {
  const { fx } = makeFx();
  for (let index = 0; index < 4; index += 1) {
    fx.handleEvents([{ type: "enemy-destroyed", enemy: `e${index}`, x: index * 2, y: 0, variant: "basic" }]);
    fx.update(0.05);
  }
  step(fx, 0.35);
  const snap = fx.snapshot();
  assert.ok(snap.pool.spheres <= DESTRUCTION_FX_CAP.spheres);
  assert.ok(snap.pool.debris <= DESTRUCTION_FX_CAP.debris);
  assert.ok(snap.active.debris <= DESTRUCTION_FX_CAP.debris);
  assert.ok(snap.active.turrets <= DESTRUCTION_FX_CAP.turrets);
  assert.ok(snap.active.rings <= DESTRUCTION_FX_CAP.rings);
  assert.equal(snap.sequences.length, 4);
});

test("reduced motion shortens a kill to flash and smoke", () => {
  const { fx } = makeFx({ reduced: true });
  fx.handleEvents([{ type: "enemy-destroyed", enemy: "e1", x: 0, y: 0, variant: "basic" }]);
  const snap = fx.snapshot();
  assert.equal(snap.active.debris, 0);
  assert.equal(snap.active.turrets, 0);
  assert.equal(snap.active.rings, 0);
  assert.ok(snap.active.spheres > 0);
  step(fx, 0.4);
  assert.equal(activeTotal(fx), 0);
});

test("boss death fires five secondaries before the large blast, overlay and shake", () => {
  const overlay = { style: { opacity: "0" } };
  const shakes = [];
  const { fx } = makeFx({ overlay, shake: (strength) => shakes.push(strength) });
  fx.handleEvents([{ type: "boss-destroyed", enemy: "b", x: 0, y: 0, encounter: "guard" }]);
  step(fx, 1.1);
  const before = fx.snapshot();
  assert.ok(before.spawned >= 5 * 3);
  assert.equal(overlay.style.opacity, "0");
  step(fx, 0.12);
  assert.ok(Number(overlay.style.opacity) > 0.09);
  assert.deepEqual(shakes, [0.42]);
  step(fx, 0.5);
  assert.equal(Number(overlay.style.opacity), 0);
});

test("the eagle sequence locks the headquarters, cracks it, destroys it and holds the panel", () => {
  const states = [];
  const eagleHq = { setState: (state, level) => states.push([state, level]) };
  const { fx } = makeFx({ eagleHq });
  fx.handleEvents([{ type: "wall-destroyed", element: "eagle", x: 0, y: 12, column: 6, row: 12 }]);
  assert.equal(fx.holdsGameOver(), true);
  assert.deepEqual(states, [["threatened", 1]]);
  step(fx, 0.42);
  assert.ok(fx.snapshot().active.cracks >= 3);
  assert.ok(fx.cameraCue().amount > 0.75);
  step(fx, 0.2);
  assert.deepEqual(states.at(-1), ["destroyed", 0]);
  step(fx, 1.0);
  assert.equal(fx.holdsGameOver(), false);
  assert.equal(fx.cameraCue(), null);
});

test("reduced motion holds the eagle panel for three hundred milliseconds", () => {
  const states = [];
  const { fx } = makeFx({ reduced: true, eagleHq: { setState: (state, level) => states.push([state, level]) } });
  fx.handleEvents([{ type: "wall-destroyed", element: "eagle", x: 0, y: 12 }]);
  assert.deepEqual(states, [["destroyed", 0]]);
  fx.update(0.28);
  assert.equal(fx.holdsGameOver(), true);
  fx.update(0.02);
  assert.equal(fx.holdsGameOver(), false);
});

test("player respawn creates a gold beam inside the beam pool", () => {
  const { fx } = makeFx();
  fx.handleEvents([{ type: "player-respawned", x: -4, y: 12 }]);
  const snap = fx.snapshot();
  assert.equal(snap.active.beams, 1);
  step(fx, 0.8);
  assert.equal(fx.snapshot().active.beams, 0);
});
