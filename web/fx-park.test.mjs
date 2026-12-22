import assert from "node:assert/strict";
import test from "node:test";
import { Group, Mesh, MeshStandardMaterial, Scene } from "@vrpai/sdk";
import { uv2BoxGeometry } from "./fx-cards.mjs";
import { enter, leave, settleJoined, shown, stow } from "./fx-park.mjs";

const box = () => new Mesh(uv2BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0xffffff }));

test("a node joins the scene once and is hidden in place afterwards", () => {
  const scene = new Scene();
  const mesh = box();
  assert.equal(leave(mesh), false);
  assert.equal(shown(mesh), false);
  assert.equal(enter(scene, mesh), true);
  assert.equal(enter(scene, mesh), false);
  assert.equal(shown(mesh), true);
  assert.equal(leave(mesh), true);
  assert.equal(leave(mesh), false);
  assert.deepEqual([shown(mesh), mesh.visible], [false, false]);
  assert.deepEqual(scene.children, [mesh], "no scene node is removed during play");
  assert.equal(enter(scene, mesh), true);
  assert.deepEqual([shown(mesh), mesh.visible], [true, true]);
  assert.deepEqual(scene.children, [mesh]);
});

test("a stowed node is in the scene from the start and hidden until it is needed", () => {
  const scene = new Scene();
  const mesh = box();
  assert.equal(stow(scene, mesh), true);
  assert.equal(stow(scene, mesh), false);
  assert.deepEqual([scene.children.length, shown(mesh), mesh.visible], [1, false, false]);
  assert.equal(enter(scene, mesh), true);
  assert.equal(shown(mesh), true);
});

test("hiding a group hides its meshes without an op on the group, and a member hidden on its own stays hidden", () => {
  const scene = new Scene();
  const group = new Group();
  const base = box();
  const barrel = box();
  group.add(base, barrel);
  enter(scene, group);
  leave(barrel);
  leave(group);
  assert.deepEqual([base.visible, barrel.visible, group.visible], [false, false, true]);
  enter(scene, group);
  assert.deepEqual([shown(base), base.visible], [true, true]);
  assert.deepEqual([shown(barrel), barrel.visible], [false, false]);
  leave(group);
  assert.equal(enter(group, barrel), true);
  assert.deepEqual([shown(barrel), barrel.visible], [false, false], "its group is still away");
  enter(scene, group);
  assert.equal(barrel.visible, true);
});

test("a node created hidden is hidden once more after its first commit, because the engine draws every new node", () => {
  settleJoined();
  const scene = new Scene();
  const spare = new Group();
  spare.add(box(), box());
  const live = box();
  stow(scene, spare);
  enter(scene, live);
  const nodes = [...spare.children, live];
  for (const node of nodes) node._mutationTracker.clear();
  const settle = settleJoined();
  const late = box();
  stow(scene, late);
  late._mutationTracker.clear();
  settle();
  assert.deepEqual(nodes.map((node) => node._mutationTracker.has()), [true, true, false]);
  assert.equal(late._mutationTracker.has(), false, "a node that joined after the commit began waits for the next one");
  settleJoined()();
  assert.equal(late._mutationTracker.has(), true);
});
