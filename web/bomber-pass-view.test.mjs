import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { BLAST } from "./blast-fx.mjs";
import { createBomberPassView, createExplosionVisual, syncExplosionVisual } from "./bomber-pass-view.mjs";

function countType(node, type) {
  let count = node._type === type ? 1 : 0;
  for (const child of node.children ?? []) count += countType(child, type);
  return count;
}

function livePass(overrides = {}) {
  return {
    bomber: { active: true, position: { x: 1, y: 8, z: 2 }, yaw: 0.4 },
    bombs: [],
    explosions: [],
    ...overrides,
  };
}

test("ground cue tracks the bomber on the ground plane and leaves with it", () => {
  const scene = new Scene();
  const view = createBomberPassView(scene, { groundY: -0.55 });
  view.sync(livePass());
  let counts = view.counts();
  assert.equal(counts.bomber, 1);
  assert.equal(counts.groundCue, 1);
  const cue = scene.children.find((child) => child.name === "bomber:ground-cue");
  assert.ok(cue);
  assert.equal(cue.position.x, 1);
  assert.equal(cue.position.z, 2);
  assert.equal(cue.position.y, -0.55 + 0.03);

  view.sync(livePass({ bomber: { active: true, position: { x: 4, y: 8, z: -3 }, yaw: 0.4 } }));
  assert.equal(cue.position.x, 4);
  assert.equal(cue.position.z, -3);

  view.sync({ bomber: { active: false }, bombs: [], explosions: [] });
  counts = view.counts();
  assert.equal(counts.bomber, 0);
  assert.equal(counts.groundCue, 0);
});

test("explosion visual carries flash, ground ring, scorch and debris with no lights or emitters", () => {
  const visual = createExplosionVisual({ position: { x: 0, y: 0, z: 0 }, radius: 0.1 }, { groundY: -0.55 });
  assert.equal(countType(visual.root, "PointLight"), 0);
  assert.equal(visual.debris.length, BLAST.debrisCount);

  syncExplosionVisual(visual, {
    id: 3,
    position: { x: 0, y: 0, z: 0 },
    age: BLAST.ringExpand + 0.05,
    duration: 1,
    maxRadius: 3,
    radius: 1.4,
    emissionEnergy: 4,
  });
  assert.equal(visual.ring.scale.x, 3);
  assert.equal(visual.flash.scale.x, 1.4);
  assert.ok(visual.ringMaterial.opacity > 0);
  assert.ok(visual.scorchMaterial.opacity > 0);

  syncExplosionVisual(visual, {
    id: 3,
    position: { x: 0, y: 0, z: 0 },
    age: 1,
    duration: 1,
    maxRadius: 3,
    radius: 0.1,
    emissionEnergy: 0,
  });
  assert.equal(visual.ringMaterial.opacity, 0);
  assert.equal(visual.scorchMaterial.opacity, 0);
  assert.equal(visual.debrisMaterial.opacity, 0);
});

test("pass view counts expose parts and zero lights, and cleanup removes every node", () => {
  const scene = new Scene();
  const view = createBomberPassView(scene, { groundY: -0.55 });
  const pass = livePass({
    explosions: [
      { id: 1, position: { x: 0, y: 0, z: 0 }, age: 0.1, duration: 1, maxRadius: 3, radius: 1, emissionEnergy: 4 },
      { id: 2, position: { x: 2, y: 0, z: 1 }, age: 0.4, duration: 1, maxRadius: 3, radius: 2, emissionEnergy: 2 },
    ],
  });
  view.sync(pass);
  const counts = view.counts();
  assert.equal(counts.explosions, 2);
  assert.equal(counts.blastParts, 2 * (3 + BLAST.debrisCount));
  assert.equal(counts.lights, 0);
  assert.equal(countType(scene, "PointLight"), 0);

  view.dispose();
  assert.equal(scene.children.length, 0);
});
