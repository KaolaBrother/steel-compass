import test from "node:test";
import assert from "node:assert/strict";
import { Group } from "@vrpai/sdk";
import { ARENA_VIEW } from "../slice/tuning.mjs";
import { blendPose } from "./arena/loop.mjs";
import { countMeshes } from "./arena/readout.mjs";
import {
  ENEMY_VIEW_KINDS,
  PLAYER_VIEW_KINDS,
  TANK_VIEW_KINDS,
  createTankPool,
  createTankView,
  facingYaw,
  tankKindFaction,
} from "./arena/tank-view.mjs";

const B = ARENA_VIEW.budget;
const POSE = { x: 0, y: 0, h: 0, fx: 1, fy: 0, tx: 1, ty: 0, vx: 0, vy: 0 };

function assertLayout(geometry, name) {
  const pos = geometry.getAttribute("position");
  for (const key of ["normal", "uv", "uv2", "color"]) {
    const attribute = geometry.getAttribute(key);
    assert.ok(attribute, `${name} carries ${key}`);
    assert.equal(attribute.count, pos.count, `${name} ${key} count`);
  }
  const index = geometry.getIndex();
  assert.ok(index && index.count > 0 && index.count % 3 === 0, `${name} is indexed triangles`);
  for (const i of index.array) assert.ok(i < pos.count);
}

test("every roster unit and player hull is a kind of exactly four meshes", () => {
  assert.equal(TANK_VIEW_KINDS.length, ENEMY_VIEW_KINDS.length + PLAYER_VIEW_KINDS.length);
  assert.equal(ENEMY_VIEW_KINDS.length, 8);
  assert.deepEqual([...PLAYER_VIEW_KINDS].sort(), ["bastion", "scout", "vanguard"]);
  for (const kind of TANK_VIEW_KINDS) {
    const view = createTankView({ kind, id: 1 });
    assert.equal(view.meshes.length, B.tankMeshes, kind);
    assert.equal(view.faction, tankKindFaction(kind));
    for (const mesh of view.meshes) {
      assertLayout(mesh.geometry, mesh.name);
      assert.ok(mesh.castShadow && mesh.receiveShadow, `${mesh.name} shadows decided at creation`);
      assert.equal(mesh.parent, view.slope);
      assert.equal(view.slope.parent, view.root);
    }
  }
  const basic = createTankView({ kind: "basic", id: 3 });
  const rail = createTankView({ kind: "rail", id: 4 });
  assert.notEqual(basic.meshes[0].geometry, rail.meshes[0].geometry);
  assert.equal(
    createTankView({ kind: "basic", id: 5 }).meshes[0].geometry,
    basic.meshes[0].geometry,
    "kind geometries are shared across views",
  );
});

test("objective units build like roster kinds", () => {
  for (const [kind, faction] of [["convoy", "player"], ["strongpoint", "enemy"]]) {
    const view = createTankView({ kind, id: 1 });
    assert.equal(view.meshes.length, B.tankMeshes, kind);
    assert.equal(view.faction, faction);
    for (const mesh of view.meshes) assertLayout(mesh.geometry, mesh.name);
  }
});

test("a hull and its turret follow the blended sim pose", () => {
  const view = createTankView({ kind: "vanguard", id: 0 });
  const a = { x: -2, y: 4, h: 0.5, fx: 1, fy: 0, tx: 1, ty: 0, vx: 4, vy: 0 };
  const b = { x: 2, y: 4, h: 0.7, fx: 0, fy: 1, tx: 0, ty: -1, vx: 4, vy: 0 };
  const blended = blendPose(a, b, 0.5);
  view.pose(blended);
  assert.deepEqual([view.root.position.x, view.root.position.y, view.root.position.z], [0, 0.6, 4]);
  const hullYaw = facingYaw(blended.fx, blended.fy);
  assert.ok(Math.abs(view.root.rotation.y - hullYaw) < 1e-12);
  const expectedTurret = facingYaw(blended.tx, blended.ty) - hullYaw;
  assert.ok(Math.abs(view.turret.rotation.y - expectedTurret) < 1e-12);
  assert.ok(Math.abs(view.turret.rotation.y - Math.PI / 2) < 1e-6);
});

test("the slope group pitches and rolls with heightAt at the track contact points", () => {
  let queried = 0;
  const ramp = (x, y) => {
    queried += 1;
    return 0.4 * x;
  };
  const view = createTankView({ kind: "basic", id: 1, height: ramp });
  view.pose({ ...POSE, fx: 1, fy: 0 });
  assert.ok(queried >= 4);
  assert.ok(view.slope.rotation.x > 0.1, `pitch up-slope ${view.slope.rotation.x}`);
  assert.ok(Math.abs(view.slope.rotation.z) < 1e-9);
  view.pose({ ...POSE, fx: 0, fy: 1 });
  assert.ok(Math.abs(view.slope.rotation.x) < 1e-9);
  assert.ok(view.slope.rotation.z < -0.1, `rolls when the right side sits higher ${view.slope.rotation.z}`);
});

test("recoil slides the turret back along its aim and decays", () => {
  const view = createTankView({ kind: "power", id: 2 });
  view.pose(POSE);
  const homeZ = view.turret.position.z;
  view.recoil();
  view.update(0.09);
  view.pose(POSE);
  assert.ok(view.turret.position.z > homeZ + 0.2, `mid-recoil ${view.turret.position.z - homeZ}`);
  view.update(0.2);
  view.pose(POSE);
  assert.ok(Math.abs(view.turret.position.z - homeZ) < 1e-9);
});

test("a velocity drop kicks the suspension and the kick fades", () => {
  const view = createTankView({ kind: "basic", id: 3 });
  view.pose({ ...POSE, vx: 5, vy: 0 });
  view.pose({ ...POSE, vx: 0, vy: 0 });
  assert.ok(Math.abs(view.slope.rotation.x) + Math.abs(view.slope.rotation.z) > 0.01, "drop kicked the slope");
  view.update(0.5);
  view.pose({ ...POSE, vx: 0, vy: 0 });
  assert.ok(Math.abs(view.slope.rotation.x) + Math.abs(view.slope.rotation.z) < 0.02);
});

test("the pool caps views, parks idle members out of the scene and re-skins them", () => {
  const scene = new Group();
  const pool = createTankPool({ scene, size: B.tanks });
  const kinds = ["basic", "fast", "power", "armor", "mortar", "rail", "bulwark"];
  for (let i = 0; i < kinds.length; i += 1) assert.ok(pool.acquire({ kind: kinds[i], id: i }), `acquire ${kinds[i]}`);
  assert.equal(pool.size, B.tanks);
  assert.equal(scene.children.length, B.tanks);
  assert.equal(pool.acquire({ kind: "sapper", id: 99 }), null, "an eighth simultaneous view is refused");
  assert.ok(pool.release(2));
  const parked = pool.idle[0];
  assert.equal(parked.root.parent, null, "parked view leaves the scene");
  assert.equal(scene.children.length, B.tanks - 1);
  const meshesBefore = countMeshes(scene).meshes;
  const power = pool.acquire({ kind: "sapper", id: 77 });
  assert.equal(power, parked, "the idle view is reused");
  assert.equal(power.kind, "sapper");
  assert.equal(power.id, 77);
  assert.equal(scene.children.length, B.tanks);
  assert.equal(countMeshes(scene).meshes - meshesBefore, B.tankMeshes);
  assert.ok(pool.release(parked.id));
  assert.equal(scene.children.length, B.tanks - 1);
});

test("a parked view adds nothing the mesh counter sees", () => {
  const scene = new Group();
  const pool = createTankPool({ scene });
  const view = pool.acquire({ kind: "basic", id: 1 });
  const withTank = countMeshes(scene).meshes;
  assert.equal(withTank, B.tankMeshes);
  pool.release(1);
  assert.equal(countMeshes(scene).meshes, 0);
  pool.reinstate(view);
  view.enterScene(scene);
  assert.equal(countMeshes(scene).meshes, withTank);
});
