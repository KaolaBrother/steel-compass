import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";

import { ACE_TRAITS } from "../slice/aces.mjs";
import { FIELD_KINDS } from "../slice/field-events.mjs";
import { ACE_NAMES, arenaCalloutFor } from "../slice/screens.mjs";
import { FIELD } from "../slice/tuning.mjs";
import { FIELD_FX, aceMarkGeometry, airdropGeometry, createFieldFx } from "./arena/field-fx.mjs";
import { cueForEvent } from "./audio.mjs";
import { ICON_NAMES } from "./icons.mjs";

function meshesIn(scene) {
  const out = [];
  scene.traverse((node) => {
    if (node.isMesh && node.visible) out.push(node);
  });
  return out;
}

const pose = (id, x, y) => ({ id, x, y, h: 0 });

test("an ace carries one mesh in its trait's colour that follows it and leaves with it", () => {
  const scene = new Scene();
  const fx = createFieldFx(scene, { height: () => 0.5 });
  const ace = { id: 4, ace: "plated", sp: 3 };
  fx.frame({ time: 1, enemies: [ace, { id: 5, sp: 2 }], poses: [pose(4, 2, 3), pose(5, 0, 0)] });
  const [mark] = meshesIn(scene);
  assert.equal(meshesIn(scene).length, 1);
  assert.deepEqual([mark.position.x, mark.position.z], [2, 3]);
  assert.ok(mark.position.y > 0.5 && mark.castShadow === false);
  assert.equal(mark.material.emissive.getHex?.() ?? mark.material.emissive, FIELD_FX.ace.colors.plated);
  fx.frame({ time: 1.1, enemies: [ace], poses: [pose(4, 6, 1)] });
  assert.deepEqual([mark.position.x, mark.position.z], [6, 1]);
  fx.frame({ time: 1.2, enemies: [{ ...ace, hidden: true }], poses: [] });
  assert.equal(meshesIn(scene).length, 0, "a hidden ace shows no mark");
  fx.frame({ time: 1.3, enemies: [{ id: 9, ace: "mending", sp: 1 }], poses: [pose(9, 0, 0)] });
  assert.deepEqual(fx.snapshot().aces, ["mending"]);
  fx.clear();
  assert.equal(meshesIn(scene).length, 0);
});

test("the ace marks differ in shape and colour and the pool is bounded", () => {
  const shapes = ACE_TRAITS.map((trait) => Array.from(aceMarkGeometry(trait).getAttribute("position").array).join());
  assert.equal(new Set(shapes).size, ACE_TRAITS.length);
  assert.equal(new Set(Object.values(FIELD_FX.ace.colors)).size, ACE_TRAITS.length);
  const scene = new Scene();
  const fx = createFieldFx(scene);
  fx.frame({ time: 0, enemies: Array.from({ length: 6 }, (_, id) => ({ id, ace: ACE_TRAITS[id % 3], sp: 1, x: id, y: 0 })) });
  assert.equal(meshesIn(scene).length, FIELD_FX.ace.cap);
  assert.equal(fx.snapshot().pool, FIELD_FX.ace.cap);
});

test("prepared marks, crate and ring are hidden in the scene from the start and play adds no node", () => {
  const scene = new Scene();
  const fx = createFieldFx(scene);
  fx.prepare();
  const nodes = scene.children.length;
  assert.equal(meshesIn(scene).length, 0);
  fx.frame({ time: 1, enemies: [{ id: 1, ace: "plated", sp: 1, x: 0, y: 0 }, { id: 2, ace: "mending", sp: 1, x: 2, y: 0 }], field: { live: { kind: "airdrop", x: 3, y: -2, until: 5, gifts: [] } } });
  assert.equal(meshesIn(scene).length, 4);
  fx.frame({ time: 2, enemies: [{ id: 3, ace: "frenzied", sp: 1, x: 0, y: 0 }], field: { live: { kind: "shelling", mark: { x: 1, y: 2, until: 4, salvo: 1 } } } });
  assert.deepEqual(fx.snapshot().aces, ["frenzied"]);
  assert.equal(meshesIn(scene).length, 2);
  assert.equal(scene.children.length, nodes);
});

test("an airdrop falls onto its ring and is gone once it lands", () => {
  const scene = new Scene();
  const fx = createFieldFx(scene);
  assert.ok(airdropGeometry().getAttribute("position").count < 1200);
  const live = { kind: "airdrop", x: 3, y: -2, until: 5, gifts: [] };
  fx.frame({ time: 3, field: { live } });
  const crate = meshesIn(scene).find((m) => m.name === "fx:arena:airdrop");
  const high = crate.position.y;
  assert.equal(meshesIn(scene).length, 2);
  fx.frame({ time: 4.5, field: { live } });
  assert.ok(crate.position.y < high);
  assert.deepEqual([crate.position.x, crate.position.z], [3, -2]);
  fx.frame({ time: 5, field: { live: null } });
  assert.equal(meshesIn(scene).length, 0);
});

test("a shelling marks its blast circle only while a shell is on its way", () => {
  const scene = new Scene();
  const fx = createFieldFx(scene);
  fx.frame({ time: 1, field: { live: { kind: "shelling", mark: null } } });
  assert.equal(meshesIn(scene).length, 0);
  fx.frame({ time: 1.1, field: { live: { kind: "shelling", mark: { x: 1, y: 2, until: 2.7, salvo: 1 } } } });
  const [ring] = meshesIn(scene);
  assert.equal(ring.scale.x, FIELD.shelling.blast);
  fx.frame({ time: 2.8, field: { live: null } });
  assert.equal(meshesIn(scene).length, 0);
});

test("every field event and ace is announced with a known icon, and the new events have sounds", () => {
  const calls = [
    ...FIELD_KINDS.map((event) => ({ type: "field-event", event })),
    ...ACE_TRAITS.map((ace) => ({ type: "enemy-spawned", ace })),
    { type: "ace-destroyed" }, { type: "hauler-destroyed" }, { type: "hauler-escaped" },
  ].map(arenaCalloutFor);
  for (const call of calls) assert.ok(call !== null && ICON_NAMES.includes(call.icon) && call.text.length <= 14, JSON.stringify(call));
  assert.equal(new Set(calls.map((call) => call.text)).size, calls.length);
  assert.deepEqual(Object.keys(ACE_NAMES), ACE_TRAITS);
  assert.equal(arenaCalloutFor({ type: "enemy-spawned", ace: null }), null);
  for (const type of ["field-shell-mark", "field-shell", "hauler-destroyed", "hauler-escaped", "ace-destroyed"]) assert.ok(cueForEvent({ type }), type);
  for (const event of FIELD_KINDS) assert.ok(cueForEvent({ type: "field-event", event }), event);
});
