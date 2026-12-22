import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { EXPLOSIONS, createExplosions, unitBulk } from "./arena/explosions.mjs";
import { ALLY_DEBRIS, FORT_DEBRIS } from "./arena/sides.mjs";
import { KILL, createDestructionFx, lethalClusters } from "./destruction-fx.mjs";
import { linearRgb } from "./fx-batch.mjs";
import { shown } from "./fx-park.mjs";
import { tankKindPalette } from "./tank-models.mjs";

function makeFx({ reduced = false, tier = "high", height = () => 0.4 } = {}) {
  const scene = new Scene();
  const pulses = [];
  const quality = { preset: { name: tier, pulses: tier === "high" } };
  const explosions = createExplosions(scene, { height, quality, lightPool: { pulse: (spec) => pulses.push(spec) ?? 4 } });
  const fx = createDestructionFx(scene, { explosions, groundTop: 0.4, isReducedMotion: () => reduced });
  return { scene, fx, explosions, pulses };
}

function step({ fx, explosions }, seconds, dt = 0.02) {
  for (let t = 0; t < seconds; t += dt) {
    fx.update(dt);
    explosions.step(dt);
  }
}

function kill(index, variant = "basic", x = index * 3) {
  return { type: "tank-destroyed", target: `e${index}`, faction: "enemy", x, y: 0, variant };
}

function live(scene) {
  return scene.children.filter((child) => shown(child) && child.visible);
}

function named(scene, kind) {
  return live(scene).filter((child) => child.name.startsWith(`fx:blast:${kind}:`));
}

test("lethal notifications deduplicate a tank, player and boss into one event each", () => {
  const clusters = lethalClusters([
    { type: "tank-destroyed", x: 5, y: 5, target: "e7", faction: "enemy", variant: "fast" },
    { type: "tank-destroyed", x: 0, y: 0, target: 0, faction: "player" },
    { type: "player-destroyed", x: 0.1, y: 0 },
    { type: "tank-destroyed", x: -5, y: -5, target: "b", faction: "enemy", variant: "crown" },
    { type: "boss-destroyed", enemy: "b", x: -5.1, y: -5, encounter: "crown" },
  ]);
  assert.equal(clusters.length, 3);
  assert.equal(clusters[0].event.variant, "fast");
  assert.equal(clusters[1].event.type, "player-destroyed");
  assert.equal(clusters[2].event.type, "boss-destroyed");
  assert.equal(clusters[2].event.encounter, "crown");
});

test("a tank kill is the shared volumetric blast in the unit's own paint", () => {
  const w = makeFx();
  const nodes = w.scene.children.length;
  assert.equal(live(w.scene).length, 0);
  assert.equal(w.fx.handleEvents([kill(1, "power", 2)]), true);
  assert.deepEqual(["flash", "fireball", "dust"].map((kind) => named(w.scene, kind).length), [1, 1, 1]);
  assert.equal(w.explosions.snapshot().active.debris, KILL.debris.high);
  assert.equal(w.pulses.length, 1);
  const first = named(w.scene, "fireball")[0];
  assert.ok(first.position.y > 0.4 + KILL.lift, "the blast stands on the ground under the unit");
  step(w, 0.5);
  assert.equal(w.explosions.snapshot().started.blasts, 1);
  assert.equal(named(w.scene, "smoke").length, 1);
  const paint = tankKindPalette("power");
  const chips = live(w.scene).find((mesh) => mesh.name === "fx:blast:chips");
  const settled = Array.from({ length: KILL.debris.high }, (_, i) => chips.getColorAt(i));
  const painted = (hex) => settled.some((color) => color && linearRgb(hex).every((c, i) => Math.abs(c - color[i]) < 1e-3));
  assert.ok(painted(paint.hull) && painted(paint.turret), "cooled debris carries the unit's paint");
  step(w, 3);
  assert.equal(w.fx.snapshot().sequences, 0);
  assert.equal(live(w.scene).length, 0);
  assert.equal(w.scene.children.length, nodes, "a kill adds and removes no scene node");
});

test("the blast grows with the unit", () => {
  const span = (variant) => {
    const w = makeFx();
    w.fx.handleEvents([kill(1, variant, 0)]);
    return named(w.scene, "fireball")[0].scale.x;
  };
  assert.ok(span("fast") < span("basic") && span("basic") < span("armor") && span("armor") < span("crown"));
  assert.equal(unitBulk("nobody"), 1);
});

test("ten kills in a row stay inside every tier's pools and all of them are put away", () => {
  for (const tier of ["high", "medium", "low"]) {
    const w = makeFx({ tier });
    for (let index = 0; index < 10; index += 1) {
      w.fx.handleEvents([kill(index)]);
      step(w, 0.1);
      const { pooled } = w.explosions.snapshot();
      for (const [kind, size] of Object.entries(pooled)) assert.ok(size <= EXPLOSIONS.caps[tier][kind], `${tier} ${kind} ${size}`);
    }
    const pooled = w.explosions.snapshot().pooled;
    step(w, 4);
    assert.equal(live(w.scene).length, 0, `${tier} pools drained`);
    w.fx.handleEvents([kill(11)]);
    step(w, 0.1);
    assert.deepEqual(w.explosions.snapshot().pooled, pooled, `${tier} reuses its meshes`);
    w.fx.clear();
    w.explosions.clear();
    assert.equal(live(w.scene).length, 0);
  }
});

test("reduced motion shortens a kill to a soft flash and smoke with no debris or light", () => {
  const w = makeFx({ reduced: true });
  w.fx.handleEvents([kill(1)]);
  assert.equal(w.explosions.snapshot().active.debris ?? 0, 0);
  assert.equal(named(w.scene, "fireball").length + named(w.scene, "dust").length, 0);
  assert.equal(named(w.scene, "flash").length, 1);
  assert.equal(named(w.scene, "smoke").length, 1);
  assert.equal(w.pulses.length, 0);
  step(w, 0.4);
  assert.equal(live(w.scene).length, 0);
});

test("a boss finale rolls secondaries over the standing hull and the death is the large blast", () => {
  const w = makeFx();
  w.fx.handleEvents([{ type: "duel-finale-started", enemy: "b", x: 0, y: 0, encounter: "crown", duration: 1.5 }]);
  step(w, 1.5);
  assert.equal(w.explosions.snapshot().started.blasts, KILL.finale.steps.length);
  const small = Math.max(...named(w.scene, "fireball").map((mesh) => mesh.scale.x));
  w.fx.handleEvents([{ ...kill(1, "crown", 0), target: "b" }, { type: "boss-destroyed", enemy: "b", x: 0, y: 0, encounter: "crown" }]);
  assert.equal(w.explosions.snapshot().started.blasts, KILL.finale.steps.length + 1, "the two notifications are one blast");
  step(w, 0.3);
  assert.ok(Math.max(...named(w.scene, "fireball").map((mesh) => mesh.scale.x)) > small);
});

test("a barrel and an ammo dump use the shared blast with the dust dome on their damage radius", () => {
  const w = makeFx();
  w.fx.handleEvents([{ type: "prop-triggered", kind: "barrel", prop: 1, x: 0, y: 0, blast: 3.5 }]);
  step(w, 0.3);
  assert.ok(Math.abs(named(w.scene, "dust")[0].scale.x - 3.5) < 0.05);
  const barrel = named(w.scene, "fireball")[0].scale.x;
  w.fx.handleEvents([{ type: "prop-triggered", kind: "ammo-dump", prop: 2, x: 9, y: 0, blast: 5 }]);
  step(w, 0.3);
  assert.ok(named(w.scene, "fireball").find((mesh) => mesh.position.x === 9).scale.x > barrel);
});

test("player respawn creates a gold beam inside the beam pool", () => {
  const w = makeFx();
  w.fx.handleEvents([{ type: "player-respawned", x: -4, y: 12 }]);
  assert.equal(w.fx.snapshot().active.beams, 1);
  step(w, 0.8);
  assert.equal(w.fx.snapshot().active.beams, 0);
});

test("an ally dies as its own unit in the friends' colours, and a fallen structure keeps burning after its first blast", () => {
  const w = makeFx();
  const paints = [];
  const blast = w.explosions.blast;
  w.explosions.blast = (x, z, y, radius, spec) => {
    paints.push({ paint: spec.paint, radius });
    return blast(x, z, y, radius, spec);
  };
  w.fx.handleEvents([{ type: "tank-destroyed", target: 9, faction: "player", friend: true, x: 0, y: 0, variant: "ally-power" }]);
  assert.equal(paints.length, 1);
  assert.equal(paints[0].paint[0], ALLY_DEBRIS.hull);
  assert.equal(paints[0].radius, KILL.radius * unitBulk("power"));
  w.fx.handleEvents([{ type: "tank-destroyed", target: 10, faction: "enemy", x: 30, y: 0, variant: "barracks", fort: { side: "foe", form: "barracks", name: "b" } }]);
  step(w, 1.5);
  assert.equal(paints.length, 2 + KILL.finale.steps.length);
  assert.ok(paints.slice(1).every(({ paint }) => paint.at(-1) === FORT_DEBRIS.foe.accent));
});
