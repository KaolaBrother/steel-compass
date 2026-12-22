import assert from "node:assert/strict";
import test from "node:test";
import { Quaternion, Scene, Vector3 } from "@vrpai/sdk";
import { EXPLOSIONS, createExplosions } from "./arena/explosions.mjs";
import { createTankView } from "./arena/tank-view.mjs";
import { WRECKS, createWrecks } from "./arena/wrecks.mjs";
import { shown } from "./fx-park.mjs";

const DT = 1 / 60;

function yard({ tier = "high", height = () => 0, open = () => true } = {}) {
  const scene = new Scene();
  const explosions = createExplosions(scene, { height, quality: { preset: { name: tier, pulses: false } } });
  const wrecks = createWrecks(scene, { explosions, height, open });
  const run = (seconds, each = () => {}) => {
    for (let k = 0; k < Math.round(seconds / DT); k += 1) {
      wrecks.step(DT);
      explosions.step(DT);
      each();
    }
  };
  return { scene, explosions, wrecks, run };
}

function pose(x = 0, y = 0) {
  return { x, y, h: 0, fx: 0, fy: 1, tx: 1, ty: 0, vx: 0, vy: 0 };
}

function live(scene) {
  return scene.children.filter((node) => shown(node) && node.visible);
}

function hullOf(scene) {
  return live(scene).find((node) => node.name.startsWith("arena:tank:"));
}

function turretOf(scene) {
  let turret = null;
  hullOf(scene).traverse((node) => {
    if (node.name.endsWith(":turret")) turret = node;
  });
  return {
    mesh: turret,
    get position() {
      return turret.getWorldPosition(new Vector3());
    },
    get quaternion() {
      const world = new Quaternion();
      for (let node = turret; node; node = node.parent) world.premultiply(node.quaternion);
      return world;
    },
  };
}

test("a wreck is the unit's own model, charred, where it stood", () => {
  const w = yard();
  const unit = createTankView({ kind: "armor", id: 9 });
  unit.pose(pose(4, -3));
  assert.equal(unit.lastPose.x, 4);
  assert.equal(w.wrecks.start(unit.kind, unit.lastPose), true);
  const hull = hullOf(w.scene);
  const turret = turretOf(w.scene);
  assert.deepEqual([hull.position.x, hull.position.z], [4, -3]);
  assert.equal(turret.mesh.geometry, unit.turret.geometry, "the flying turret is the tank's turret");
  assert.notEqual(turret.mesh.material, unit.turret.material);
  assert.equal(turret.mesh.material.color, WRECKS.char);
  assert.ok(new Vector3(0, 0, -1).applyQuaternion(turret.quaternion).x > 0.99, "it leaves on the bearing it was aiming");
});

test("the turret flies, turns over, lands beside the hull and the wreck burns, sinks and is put away", () => {
  const w = yard();
  w.wrecks.start("basic", pose());
  const turret = turretOf(w.scene);
  const hull = hullOf(w.scene);
  let top = 0;
  let upsideDown = false;
  w.run(2.4, () => {
    top = Math.max(top, turret.position.y);
    if (new Vector3(0, 1, 0).applyQuaternion(turret.quaternion).y < -0.9) upsideDown = true;
  });
  assert.ok(top > 2.5 && top < 5, `apex ${top.toFixed(2)}`);
  assert.ok(upsideDown);
  const reach = Math.hypot(turret.position.x, turret.position.z);
  assert.ok(reach > WRECKS.turret.drift[0] && reach < WRECKS.turret.drift[1] + 0.4, `landed ${reach.toFixed(2)} away`);
  assert.ok(turret.position.y < 0.4);
  const { started } = w.explosions.snapshot();
  assert.ok(started.flames > 10 && started.fumes > 4 && started.puffs > 10, JSON.stringify(started));
  w.run(WRECKS.burn.high - 2.4 + WRECKS.sink * 0.8);
  assert.ok(hull.position.y < -0.5, "the hull goes into the ground");
  w.run(3);
  assert.equal(live(w.scene).length, 0);
  assert.equal(w.wrecks.snapshot().sunk, 1);
});

test("a boxed-in unit's turret drops back on its own hull", () => {
  const w = yard({ open: () => false });
  w.wrecks.start("basic", pose());
  const turret = turretOf(w.scene);
  const y = turret.position.y;
  w.run(2.5);
  assert.ok(Math.hypot(turret.position.x, turret.position.z) < 0.01);
  assert.ok(Math.abs(turret.position.y - y) < 0.01);
});

test("ten wrecks in a row stay inside each tier's cap and the pools drain", () => {
  for (const tier of ["high", "medium", "low"]) {
    const w = yard({ tier });
    for (let index = 0; index < 10; index += 1) {
      w.wrecks.start(index % 2 ? "fast" : "bulwark", pose(index * 4, 0));
      w.run(0.3);
      const snap = w.wrecks.snapshot();
      assert.ok(snap.pooled <= WRECKS.cap[tier] && snap.active.length <= WRECKS.cap[tier]);
      for (const [kind, size] of Object.entries(w.explosions.snapshot().pooled)) assert.ok(size <= EXPLOSIONS.caps[tier][kind], `${tier} ${kind}`);
    }
    w.run(10);
    assert.equal(live(w.scene).length, 0, tier);
  }
});

test("a respawn on top of a wreck sends it down at once, and clear empties the yard", () => {
  const w = yard();
  w.wrecks.start("vanguard", pose());
  w.wrecks.start("basic", pose(12, 0));
  w.run(0.5);
  w.wrecks.yieldTo(1, 0);
  w.run(WRECKS.sink + 0.1);
  assert.equal(w.wrecks.snapshot().active.length, 1);
  w.wrecks.clear();
  w.explosions.clear();
  assert.equal(live(w.scene).length, 0);
  assert.equal(w.wrecks.start("basic", null), false);
});
