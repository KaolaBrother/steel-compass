import assert from "node:assert/strict";
import test from "node:test";
import { MeshStandardMaterial, Object3D, Scene } from "@vrpai/sdk";
import { FX_BATCH, createFadeBatch, createFxBatch, linearRgb } from "./fx-batch.mjs";
import { uv2BoxGeometry } from "./fx-cards.mjs";

const look = (opacity = 1) => new MeshStandardMaterial({ color: 0xffffff, transparent: opacity < 1, opacity });
const at = (x, y, z, s = 1) => {
  const node = new Object3D();
  node.position.set(x, y, z);
  node.scale.set(s, s, s);
  return node;
};
const size = (matrix) => Math.hypot(matrix[0], matrix[1], matrix[2]);

test("a batch is one scene mesh for its whole life and draws what was added since the last flush", () => {
  const scene = new Scene();
  const batch = createFxBatch(scene, { name: "fx:t", geometry: uv2BoxGeometry(1, 1, 1), material: look(), cap: 3 });
  assert.equal(scene.children.length, 1);
  assert.equal(batch.add(at(1, 2, 3, 0.5), [0.2, 0.4, 0.6]), true);
  assert.equal(batch.add(at(4, 5, 6)), true);
  batch.flush();
  assert.deepEqual([batch.live, batch.mesh.visible], [2, true]);
  assert.deepEqual(batch.mesh.getMatrixAt(0), [0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 1, 2, 3, 1]);
  assert.deepEqual(batch.mesh.getColorAt(0), [0.2, 0.4, 0.6, 1]);
  batch.add(at(7, 8, 9));
  batch.flush();
  assert.equal(batch.live, 1);
  assert.ok(size(batch.mesh.getMatrixAt(1)) <= FX_BATCH.speck * 1.001, "the slot that emptied shrinks to a speck");
  batch.flush();
  assert.deepEqual([batch.live, batch.mesh.visible, scene.children.length], [0, false, 1]);
  for (let i = 0; i < 3; i += 1) assert.equal(batch.add(at(i, 0, 0)), true);
  assert.equal(batch.add(at(9, 0, 0)), false, "a full batch refuses");
});

test("a new batch reserves bounds over the whole arena so the engine never culls it", () => {
  const batch = createFxBatch(new Scene(), { name: "fx:t", geometry: uv2BoxGeometry(1, 1, 1), material: look(), cap: 8 });
  const spots = Array.from({ length: 8 }, (_, i) => batch.mesh.getMatrixAt(i));
  for (const axis of [12, 14]) {
    assert.equal(Math.min(...spots.map((m) => m[axis])), -FX_BATCH.span);
    assert.equal(Math.max(...spots.map((m) => m[axis])), FX_BATCH.span);
  }
  assert.ok(spots.every((m) => size(m) > 0));
});

test("a fade batch draws each piece in the nearest opacity step and spills downwards when a step is full", () => {
  const fade = createFadeBatch(new Scene(), { name: "fx:f", geometry: uv2BoxGeometry(1, 1, 1), levels: [0.1, 0.4, 0.8], material: look, cap: 2 });
  assert.deepEqual(fade.steps.map((step) => step.mesh.material.opacity), [0.1, 0.4, 0.8]);
  for (const opacity of [0.9, 0.7, 0.65, 0.3, 0.02]) assert.equal(fade.add(at(0, 0, 0), opacity), true);
  fade.flush();
  assert.deepEqual(fade.steps.map((step) => step.live), [1, 2, 2]);
  assert.equal(fade.live, 5);
});

test("batch tints are linear light", () => {
  assert.deepEqual(linearRgb(0xffffff), [1, 1, 1]);
  assert.ok(Math.abs(linearRgb(0x808080)[0] - 0.2159) < 1e-3);
  assert.deepEqual(linearRgb(0xff0000, 3), [3, 0, 0]);
});
