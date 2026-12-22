import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Scene, Vector3 } from "@vrpai/sdk";

import { ORDNANCE_DIR, sourceDigest } from "./models/bake.mjs";
import { ORDNANCE_KINDS, ORDNANCE_MODELS_URL, clearOrdnanceModels, installOrdnanceModels, loadOrdnanceModels, ordnanceDigest, ordnanceShape } from "./arena/ordnance-models.mjs";
import { EXPLOSIONS, clusterGeometries, createExplosions } from "./arena/explosions.mjs";
import { ORDNANCE_VIEW, createOrdnanceView } from "./arena/ordnance-view.mjs";

const SHIPPED = new URL("./models/ordnance.glb", import.meta.url);
const HIGH = { preset: { name: "high", pulses: true } };
const LOW = { preset: { name: "low", pulses: false } };

function ordnanceOn(scene, options) {
  const explosions = createExplosions(scene, options);
  const view = createOrdnanceView(scene, { explosions, height: options.height });
  return {
    snapshot: view.snapshot,
    frame(input) {
      view.frame(input);
      explosions.step(input.dt ?? 0);
    },
    clear() {
      view.clear();
      explosions.clear();
    },
  };
}

function meshesIn(scene) {
  const out = [];
  scene.traverse((node) => {
    if (node.isMesh && node.visible) out.push(node);
  });
  return out;
}

function named(scene, prefix) {
  return meshesIn(scene).filter((m) => m.name.startsWith(prefix));
}

function pieces(scene, ...batches) {
  return named(scene, "fx:blast:").filter((mesh) => batches.some((name) => mesh.name.startsWith(`fx:blast:${name}`))).flatMap((mesh) => Array.from({ length: mesh.count }, (_, i) => mesh.getMatrixAt(i)))
    .map((m) => ({ size: Math.hypot(m[4], m[5], m[6]), x: m[12], y: m[13], z: m[14] }))
    .filter((piece) => piece.size > 0.0005);
}

function nose(mesh, forward) {
  return new Vector3(forward.x, forward.y, forward.z).applyQuaternion(mesh.quaternion);
}

function flown(scene, name) {
  return named(scene, `fx:ordnance:${name}`).flatMap((mesh) => Array.from({ length: mesh.count }, (_, i) => mesh.getMatrixAt(i)))
    .map((m) => ({ size: Math.hypot(m[4], m[5], m[6]), x: m[12], y: m[13], z: m[14], m }))
    .filter((piece) => piece.size > 0.0005);
}

function bow({ m }, f) {
  const n = new Vector3(m[0] * f.x + m[4] * f.y + m[8] * f.z, m[1] * f.x + m[5] * f.y + m[9] * f.z, m[2] * f.x + m[6] * f.y + m[10] * f.z);
  return n.normalize();
}

function install() {
  return installOrdnanceModels(new Uint8Array(readFileSync(SHIPPED)));
}

test("the shipped ordnance models are baked from the checked-in Forma sources", () => {
  assert.equal(ORDNANCE_MODELS_URL, "./models/ordnance.glb");
  assert.equal(install(), ORDNANCE_KINDS.length);
  assert.equal(ordnanceDigest(), sourceDigest(ORDNANCE_DIR), "run web/models/bake.mjs --set ordnance after editing a source");
  assert.ok(readFileSync(SHIPPED).byteLength <= 200000);
  for (const kind of ORDNANCE_KINDS) assert.doesNotMatch(readFileSync(new URL(`./models/src/ordnance/${kind}.forma`, import.meta.url), "utf8"), /^\s*#|https?:/m, `${kind} carries no comment or URL`);
  for (const kind of ORDNANCE_KINDS) {
    const shape = ordnanceShape(kind);
    assert.equal(shape.baked, true, kind);
    for (const name of ["position", "normal", "uv", "uv2", "color"]) assert.ok(shape.geometry.getAttribute(name), `${kind} ${name}`);
    assert.ok(shape.geometry.getIndex().count >= 600 * 3, `${kind} is an assembled model, not a primitive`);
  }
  clearOrdnanceModels();
});

test("without the file every kind draws a procedural build, and a failed fetch keeps it", async () => {
  clearOrdnanceModels();
  for (const kind of ORDNANCE_KINDS) assert.equal(ordnanceShape(kind).baked, false);
  assert.equal(await loadOrdnanceModels({ fetch: async () => ({ ok: false }) }), 0);
  assert.equal(await loadOrdnanceModels({ fetch: async () => { throw new Error("offline"); } }), 0);
  assert.equal(ordnanceShape("missile").baked, false);
});

test("a missile flies as a model nose-first along its velocity, with a flame and a smoke trail behind it", () => {
  install();
  const scene = new Scene();
  const view = ordnanceOn(scene, { quality: HIGH });
  const missile = { id: "missile-1", x: 0, y: 0, altitude: 1.5, dx: 0, dy: 0, dAltitude: 1 };
  view.frame({ dt: 1 / 60, missiles: [missile], events: [] });
  const shape = ordnanceShape("missile");
  assert.ok(named(scene, "fx:ordnance:missile")[0].castShadow);
  let n = bow(flown(scene, "missile")[0], shape.forward);
  assert.ok(n.y > 0.999, "it leaves the tower nose-up");
  for (let k = 1; k <= 30; k += 1) {
    const dir = { x: 0.6, y: 0.2, a: -0.77 };
    Object.assign(missile, { x: k * 0.2 * dir.x, y: k * 0.2 * dir.y, altitude: 6 + k * 0.2 * dir.a, dx: dir.x, dy: dir.y, dAltitude: dir.a });
    view.frame({ dt: 1 / 60, missiles: [missile], events: [] });
  }
  const [body] = flown(scene, "missile");
  n = bow(body, shape.forward);
  const l = Math.hypot(0.6, 0.2, -0.77);
  assert.ok(Math.abs(n.x - 0.6 / l) < 1e-3 && Math.abs(n.z - 0.2 / l) < 1e-3 && Math.abs(n.y + 0.77 / l) < 1e-3, "it dives nose-first");
  const [flame] = flown(scene, "flame");
  assert.ok(flame.y > body.y, "the flame sits behind a diving missile");
  const puffs = pieces(scene, "fire", "haze");
  assert.ok(puffs.length >= 8, `${puffs.length} trail puffs`);
  assert.ok(puffs.every((p) => p.size > 0.05), "the trail is round puffs, not cards");
  view.frame({ dt: 1 / 60, missiles: [], events: [] });
  assert.equal(flown(scene, "missile").length + flown(scene, "flame").length, 0);
  for (let k = 0; k < 90; k += 1) view.frame({ dt: 1 / 60, missiles: [], events: [] });
  assert.equal(meshesIn(scene).length, 0, "the trail thins out and is put away");
  clearOrdnanceModels();
});

test("a whole salvo in the air stays one draw for the bodies and one for the flames", () => {
  const scene = new Scene();
  const view = ordnanceOn(scene, { quality: HIGH });
  const missiles = Array.from({ length: 10 }, (_, i) => ({ id: `missile-${i}`, x: i, y: 0, altitude: 5, dx: 1, dy: 0, dAltitude: 0 }));
  view.frame({ dt: 1 / 60, missiles, events: [] });
  assert.equal(named(scene, "fx:ordnance:").length, 2);
  assert.equal(flown(scene, "missile").length, missiles.length);
});

test("an impact is a volumetric blast: flash, lumpy fireball, rising smoke, a dust dome and flying debris", () => {
  const scene = new Scene();
  const pulses = [];
  const view = ordnanceOn(scene, { quality: HIGH, height: () => 1, lightPool: { pulse: (p) => pulses.push(p) } });
  view.frame({ dt: 0, events: [{ type: "missile-impact", x: 4, y: 2, altitude: 1.6 }] });
  const at = (kind) => named(scene, `fx:blast:${kind}:`);
  assert.deepEqual(["flash", "fireball", "dust"].map((k) => at(k).length), [1, 1, 1]);
  assert.equal(view.snapshot().active.debris, EXPLOSIONS.blast.debris.count.high);
  assert.equal(at("smoke").length, 0, "the smoke follows the fireball");
  assert.equal(pulses.length, 1);
  assert.ok(clusterGeometries().every((g) => g.getIndex().count > 6 * 3 * 100), "the fireball is a cluster of lobes");
  const debris = () => pieces(scene, "fire", "chips");
  view.frame({ dt: 1 / 600, events: [] });
  assert.equal(debris().length, EXPLOSIONS.blast.debris.count.high);
  const y0 = Math.max(...debris().map((d) => d.y));
  for (let k = 0; k < 12; k += 1) view.frame({ dt: 1 / 60, events: [] });
  assert.equal(at("smoke").length, 1);
  assert.ok(Math.max(...debris().map((d) => d.y)) > y0 + 0.2, "debris is thrown up");
  const [dust] = at("dust");
  assert.ok(dust.scale.y > 0.1 && dust.scale.x > dust.scale.y, "the shock is a low dome, not a flat ring");
  const [fireball] = at("fireball");
  assert.ok(fireball.scale.y > 0.5 && fireball.position.y > 1.6);
  for (let k = 0; k < 140; k += 1) {
    view.frame({ dt: 1 / 60, events: [] });
    assert.ok(debris().every((d) => d.y >= 1), "debris settles on the ground");
  }
  for (let k = 0; k < 60; k += 1) view.frame({ dt: 1 / 60, events: [] });
  assert.equal(meshesIn(scene).length, 0);
  assert.equal(view.snapshot().started.blasts, 1);
});

test("bombs fall nose-first, the bomber flies its heading, and a bomb blast is larger than a missile's", () => {
  install();
  const scene = new Scene();
  const view = ordnanceOn(scene, { quality: HIGH });
  const bomber = { active: true, position: { x: -10, y: 8, z: 0 }, direction: { x: 1, y: 0, z: 0 } };
  const bomb = { id: 4, position: { x: 0, y: 7, z: 0 } };
  view.frame({ dt: 1 / 60, air: { bomber, bombs: [bomb] }, events: [] });
  bomb.position = { x: 0.05, y: 6.8, z: 0 };
  view.frame({ dt: 1 / 60, air: { bomber, bombs: [bomb] }, events: [] });
  const [plane] = named(scene, "fx:ordnance:bomber");
  const [falling] = named(scene, "fx:ordnance:bomb:");
  assert.ok(nose(plane, ordnanceShape("bomber").forward).x > 0.999);
  assert.ok(nose(falling, ordnanceShape("bomb").forward).y < -0.95);
  view.frame({ dt: 1 / 60, air: { bomber: { ...bomber, active: false }, bombs: [] }, events: [{ type: "bomb-exploded", position: { x: 0, y: 0, z: 0 }, radius: 3 }] });
  assert.equal(named(scene, "fx:ordnance:bomb:").length + named(scene, "fx:ordnance:bomber").length, 0);
  const big = named(scene, "fx:blast:fireball:")[0].scale.x;
  view.frame({ dt: 0, events: [{ type: "missile-ground-impact", x: 9, y: 9, altitude: 0 }] });
  const small = named(scene, "fx:blast:fireball:").find((m) => m.position.x === 9).scale.x;
  assert.ok(big > small * 1.5);
  clearOrdnanceModels();
});

test("a shell from off the map lands with a blast of its own size", () => {
  const view = ordnanceOn(new Scene(), { quality: HIGH });
  for (const type of ["field-shell", "iron-rain-shell", "gunboat-shelled", "crown-shelled"]) {
    const before = view.snapshot().started.blasts;
    view.frame({ dt: 1 / 60, events: [{ type, x: 1, y: 2, radius: 2.6 }] });
    assert.equal(view.snapshot().started.blasts, before + 1, type);
  }
});

test("a launch kicks up backblast smoke at the launcher", () => {
  const scene = new Scene();
  const view = ordnanceOn(scene, { quality: HIGH });
  view.frame({ dt: 1 / 60, events: [{ type: "missile-launched", x: 3, y: 3, altitude: 1.5 }] });
  assert.equal(view.snapshot().active.puff, ORDNANCE_VIEW.launch.puffs.high);
  view.frame({ dt: 1 / 60, events: [{ type: "missile-launched", x: 3, y: 3, altitude: 4.6, tower: true }] });
  assert.equal(view.snapshot().active.puff, ORDNANCE_VIEW.launch.puffs.high, "the tower draws its own exhaust");
});

test("the low tier keeps every layer but caps the pools and draws fewer debris", () => {
  const scene = new Scene();
  const view = ordnanceOn(scene, { quality: LOW });
  const events = Array.from({ length: 12 }, (_, i) => ({ type: "bomb-exploded", position: { x: i * 2, y: 0, z: 0 }, radius: 3 }));
  view.frame({ dt: 0, events });
  for (let k = 0; k < 12; k += 1) view.frame({ dt: 1 / 60, events: [] });
  const shot = view.snapshot();
  assert.equal(shot.tier, "low");
  for (const [kind, cap] of Object.entries(EXPLOSIONS.caps.low)) assert.ok((shot.pooled[kind] ?? 0) <= cap, `${kind} ${shot.pooled[kind]} <= ${cap}`);
  for (const kind of ["flash", "fireball", "smoke", "dust", "debris"]) assert.ok(shot.active[kind] > 0, kind);
  view.clear();
  assert.equal(meshesIn(scene).length, 0);
});
