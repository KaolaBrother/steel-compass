import assert from "node:assert/strict";
import test from "node:test";
import { Group, Mesh, MeshStandardMaterial, Scene } from "@vrpai/sdk";
import { uv2BoxGeometry } from "./fx-cards.mjs";
import { enter, leave } from "./fx-park.mjs";

const box = () => new Mesh(uv2BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0xffffff }));

test("enter adds a detached node once and leave takes it back out", () => {
  const scene = new Scene();
  const mesh = box();
  assert.equal(leave(mesh), false);
  assert.equal(enter(scene, mesh), true);
  assert.equal(enter(scene, mesh), false);
  assert.deepEqual(scene.children, [mesh]);
  assert.equal(leave(mesh), true);
  assert.equal(mesh.parent, null);
  assert.deepEqual(scene.children, []);
});

test("leave removes a group's children before the group and keeps them attached to it", () => {
  const scene = new Scene();
  const group = new Group();
  const base = box();
  const barrel = box();
  group.add(base, barrel);
  enter(scene, group);
  const removed = [];
  const remove = group.remove.bind(group);
  group.remove = (...nodes) => { removed.push(...nodes.map((node) => (node === base ? "base" : "barrel"))); return remove(...nodes); };
  const sceneRemove = scene.remove.bind(scene);
  scene.remove = (...nodes) => { removed.push(...nodes.map(() => "group")); return sceneRemove(...nodes); };
  assert.equal(leave(group), true);
  assert.deepEqual(removed, ["base", "barrel", "group"]);
  assert.equal(group.parent, null);
  assert.deepEqual(group.children, [base, barrel]);
  assert.equal(base.parent, group);
  assert.equal(enter(scene, group), true);
  assert.deepEqual(scene.children, [group]);
  assert.deepEqual(group.children, [base, barrel]);
});
