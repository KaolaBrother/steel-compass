import test from "node:test";
import assert from "node:assert/strict";
import { Group } from "@vrpai/sdk";
import { ARENA_VIEW, FIRE } from "../slice/tuning.mjs";
import { STAGE_02_ENCOUNTER } from "../slice/arenas/stage-02.mjs";
import { STAGE_03_ENCOUNTER } from "../slice/arenas/stage-03.mjs";
import { COURTYARD_LOOK } from "./arena/courtyard.mjs";
import { DESERT_LOOK } from "./arena/desert.mjs";
import { blendPose } from "./arena/loop.mjs";
import { PAINTS, paintById } from "./arena/paints.mjs";
import { countMeshes } from "./arena/readout.mjs";
import { capturePoses, createArenaSession } from "./arena/session.mjs";
import {
  ENEMY_VIEW_KINDS,
  OBJECTIVE_VIEW_KINDS,
  PLAYER_VIEW_KINDS,
  TANK_VIEW_KINDS,
  createTankPool,
  createTankView,
  facingYaw,
  tankKindFaction,
} from "./arena/tank-view.mjs";
import { ALLY_PAINT, allyKind } from "./arena/sides.mjs";
import { shown } from "./fx-park.mjs";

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
  assert.equal(ENEMY_VIEW_KINDS.length, 12);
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

test("the pool caps views, hides idle members in place and re-skins them", () => {
  const scene = new Group();
  const pool = createTankPool({ scene, size: B.tanks, stock: B.tanks });
  const shownTanks = () => scene.children.filter(shown).length;
  const kinds = ["basic", "fast", "power", "armor", "mortar", "rail", "bulwark"];
  for (let i = 0; i < kinds.length; i += 1) assert.ok(pool.acquire({ kind: kinds[i], id: i }), `acquire ${kinds[i]}`);
  assert.equal(pool.size, B.tanks);
  assert.equal(shownTanks(), B.tanks);
  assert.equal(pool.acquire({ kind: "sapper", id: 99 }), null, "an eighth simultaneous view is refused");
  assert.ok(pool.release(2));
  const parked = pool.idle[0];
  assert.equal(parked.root.parent, scene, "a parked view stays in the scene, hidden");
  assert.equal(shownTanks(), B.tanks - 1);
  const meshesBefore = countMeshes(scene).meshes;
  const power = pool.acquire({ kind: "sapper", id: 77 });
  assert.equal(power, parked, "the idle view is reused");
  assert.equal(power.kind, "sapper");
  assert.equal(power.id, 77);
  assert.equal(shownTanks(), B.tanks);
  assert.equal(countMeshes(scene).meshes - meshesBefore, B.tankMeshes);
  assert.ok(pool.release(parked.id));
  assert.equal(shownTanks(), B.tanks - 1);
  assert.equal(scene.children.length, B.tanks);
});

test("a prepared pool serves spawns and wrecks from hidden spares and never adds or removes a node", () => {
  const scene = new Group();
  const pool = createTankPool({ scene, size: 2, stock: 5 });
  pool.prepare({ basic: 2, fast: 1 });
  const nodes = [...scene.children];
  assert.equal(nodes.length, 3);
  assert.equal(scene.children.filter(shown).length, 0);
  assert.equal(new Set(nodes.map((node) => node.name)).size, 3, "every spare has its own node name");
  const tank = pool.acquire({ kind: "basic", id: 7 });
  assert.ok(pool.acquire({ kind: "fast", id: 8 }));
  assert.equal(pool.acquire({ kind: "basic", id: 9 }), null, "wreck stock does not raise the live cap");
  pool.release(7);
  const wreck = pool.borrow("basic", "wreck:0");
  assert.ok(wreck && shown(wreck.root));
  const again = pool.acquire({ kind: "basic", id: 10 });
  assert.notEqual(again, wreck, "a borrowed view is not handed out twice");
  wreck.dress({ name: "char" });
  pool.giveBack(wreck);
  assert.equal(shown(wreck.root), false);
  assert.ok(wreck.meshes.every((mesh) => mesh.material === tank.meshes[0].material), "a returned view gets its paint back");
  assert.deepEqual(scene.children, nodes);
  pool.prepare({ basic: 9 });
  assert.equal(pool.size, 5, "the stock is bounded");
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

test("a bunker is a four-mesh desert strongpoint with its gun slit in front and its door at the rear", () => {
  assert.ok(OBJECTIVE_VIEW_KINDS.includes("strongpoint"));
  const view = createTankView({ kind: "strongpoint", id: 9 });
  assert.equal(view.meshes.length, B.tankMeshes);
  assert.equal(view.faction, "enemy");
  for (const mesh of view.meshes) assertLayout(mesh.geometry, mesh.name);
  const hull = view.meshes[0].geometry;
  const pos = hull.getAttribute("position");
  const color = hull.getAttribute("color");
  const near = (i, rgb) => rgb.every((c, k) => Math.abs(color.array[i * 3 + k] - c) < 1e-6);
  let slit = 0;
  let door = 0;
  for (let i = 0; i < pos.count; i += 1) {
    const z = pos.array[i * 3 + 2];
    if (near(i, DESERT_LOOK.slit) && z < -0.8) slit += 1;
    if (near(i, [0x7a / 255, 0x3b / 255, 0x1c / 255]) && z > 1) door += 1;
  }
  assert.ok(slit > 0, "the firing slit faces forward");
  assert.ok(door > 0, "the rear door sits on the back face");
});

test("the convoy is a four-mesh courtyard supply wagon with a canvas load, wood trim, lamps and wheels", () => {
  assert.ok(OBJECTIVE_VIEW_KINDS.includes("convoy"));
  const view = createTankView({ kind: "convoy", id: 8, look: "courtyard" });
  assert.equal(view.meshes.length, B.tankMeshes);
  assert.equal(view.faction, "player");
  assert.ok(!TANK_VIEW_KINDS.includes("convoy"));
  for (const mesh of view.meshes) assertLayout(mesh.geometry, mesh.name);
  const hasColor = (mesh, rgb) => {
    const color = mesh.geometry.getAttribute("color");
    for (let i = 0; i < color.count; i += 1) {
      if (rgb.every((c, k) => Math.abs(color.array[i * 3 + k] - c) < 1e-6)) return true;
    }
    return false;
  };
  assert.ok(hasColor(view.meshes[3], COURTYARD_LOOK.plaster[2]), "canvas cargo cover");
  assert.ok(hasColor(view.meshes[3], COURTYARD_LOOK.roof[0]), "courtyard red cargo roof");
  assert.ok(hasColor(view.meshes[0], [1, 0.72, 0.32]), "convoy lamps");
  assert.ok(hasColor(view.meshes[1], [0.07, 0.07, 0.08]), "dark wheels");
  assert.notEqual(createTankView({ kind: "convoy", id: 10 }).meshes[0].geometry, view.meshes[0].geometry, "the harbour and courtyard convoy geometries are distinct");
  const scene = new Group();
  const pool = createTankPool({ scene, look: "courtyard" });
  pool.acquire({ kind: "basic", id: 11 });
  pool.release(11);
  const pooled = pool.acquire({ kind: "convoy", id: 12 });
  assert.ok(hasColor(pooled.meshes[3], COURTYARD_LOOK.plaster[2]), "the pool passes the stage look through a reskin");
});

test("stage 2 poses its convoy as an objective view, distinct from the player's hull", () => {
  const session = createArenaSession(STAGE_02_ENCOUNTER, { seed: 1 });
  const poses = capturePoses(session.sim);
  const convoy = poses.filter((p) => p.kind === "convoy");
  assert.equal(convoy.length, 1);
  assert.equal(convoy[0].faction, "player");
  assert.notEqual(convoy[0].id, 0);
  assert.ok(PLAYER_VIEW_KINDS.includes(poses.find((p) => p.id === 0).kind));
  assert.doesNotThrow(() => createTankView({ kind: convoy[0].kind, id: convoy[0].id }));
});

test("stage 3 poses its three bunkers, and a destroyed bunker leaves the poses", () => {
  const session = createArenaSession(STAGE_03_ENCOUNTER, { seed: 1 });
  const bunkers = () => capturePoses(session.sim).filter((p) => p.kind === "strongpoint");
  assert.equal(bunkers().length, 3);
  for (const pose of bunkers()) assert.doesNotThrow(() => createTankView({ kind: pose.kind, id: pose.id }));
  session.sim.state.strongpoints[0].sp = 0;
  assert.equal(bunkers().length, 2);
});

test("posing a stage while the player is down leaves the enemy list as it was", () => {
  const session = createArenaSession(STAGE_03_ENCOUNTER, { seed: 1 });
  const { state } = session.sim;
  state.alive = false;
  const before = state.enemies.length;
  for (let k = 0; k < 5; k += 1) capturePoses(session.sim);
  assert.equal(state.enemies.length, before);
  assert.equal(capturePoses(session.sim).filter((p) => p.kind === "strongpoint").length, 3);
});

test("an allied unit is the roster model in the friends' own colours, and a re-skin changes side and paint", () => {
  const colours = (view) => Array.from(view.meshes[0].geometry.getAttribute("color").array);
  for (const unit of ["basic", "power"]) {
    const foe = createTankView({ kind: unit, id: 1 });
    const ally = createTankView({ kind: allyKind(unit), id: 2 });
    assert.equal(ally.faction, "player");
    assert.equal(ally.meshes.length, B.tankMeshes);
    assert.equal(ally.meshes[0].geometry.getAttribute("position").count, foe.meshes[0].geometry.getAttribute("position").count, `${unit} keeps its shape`);
    assert.notDeepEqual(colours(ally), colours(foe));
    assert.equal(ally.meshes[0].material.emissiveIntensity, ALLY_PAINT.glow.intensity);
    assert.notEqual(ally.meshes[0].material, foe.meshes[0].material);
    foe.reskin(allyKind(unit), 3);
    assert.equal(foe.faction, "player");
    assert.equal(foe.meshes[0].material, ally.meshes[0].material);
    assert.deepEqual(colours(foe), colours(ally));
  }
  assert.equal(tankKindFaction("ally-nothing"), null);
  assert.throws(() => createTankView({ kind: "ally-nothing", id: 4 }), /unknown tank view kind/);
});

test("a slim view draws a tank in two meshes with the vertices of the four", () => {
  const vertices = (view) => view.meshes.reduce((sum, mesh) => sum + mesh.geometry.getAttribute("position").count, 0);
  const full = createTankView({ kind: "basic", id: 1 });
  const slim = createTankView({ kind: "basic", id: 2, slim: true });
  assert.equal(slim.meshes.length, 2);
  assert.equal(vertices(slim), vertices(full));
  for (const mesh of slim.meshes) assertLayout(mesh.geometry, mesh.name);
  const wide = (mesh) => Math.max(...Array.from(mesh.geometry.getAttribute("position").array).filter((_, i) => i % 3 === 0));
  assert.ok(wide(slim.meshes[0]) >= full.meshes[2].position.x, "the tracks sit at the hull's sides");
  slim.pose({ ...POSE, x: 3, y: 4 });
  assert.equal(slim.root.position.x, 3);
  const pool = createTankPool({ scene: new Group(), size: 3, stock: 3, slim: true });
  assert.equal(pool.acquire({ kind: "basic", id: 5 }).meshes.length, 2);
});

test("a barrel glint mounts on the turret muzzle for FIRE.glint seconds then hides", () => {
  for (const kind of TANK_VIEW_KINDS) {
    const view = createTankView({ kind, id: 1 });
    assert.equal(view.glintMesh, null);
    view.glint();
    const mesh = view.glintMesh;
    assert.ok(mesh, `${kind} arms a glint`);
    assert.equal(mesh.parent, view.turret, `${kind} glint rides the turret`);
    assert.equal(view.meshes.length, B.tankMeshes);
    assert.ok(Number.isFinite(mesh.position.x) && Number.isFinite(mesh.position.y) && Number.isFinite(mesh.position.z));
    view.update(FIRE.glint / 2);
    assert.equal(view.glintMesh, mesh, `${kind} glint survives half its window`);
    view.update(FIRE.glint);
    assert.equal(view.glintMesh, null, `${kind} glint expires`);
    assert.equal(mesh.visible, false, `${kind} glint hides`);
    assert.equal(view.meshes.length, B.tankMeshes);
  }
  const view = createTankView({ kind: "basic", id: 2 });
  view.glint();
  view.reskin("fast", 3);
  assert.equal(view.glintMesh, null, "reskin drops a live glint");
});

test("a paint recolours only a player hull, at once, and never the shape", () => {
  const colors = (view) => [...view.meshes[0].geometry.getAttribute("color").array];
  const plain = createTankView({ kind: "scout", id: 0 });
  const gold = createTankView({ kind: "scout", id: 0, paint: PAINTS[0] });
  assert.deepEqual(colors(gold), colors(plain), "the default paint is today's tank");
  const view = createTankView({ kind: "scout", id: 0, paint: PAINTS[0] });
  view.pose(POSE);
  view.repaint(paintById("mint"));
  assert.notDeepEqual(colors(view), colors(plain));
  assert.deepEqual([...view.meshes[0].geometry.getAttribute("position").array], [...plain.meshes[0].geometry.getAttribute("position").array]);
  assert.equal(view.meshes.length, B.tankMeshes);
  assert.equal(view.slope.children.length, B.tankMeshes, "the old meshes left");
  assert.deepEqual(colors(createTankView({ kind: "scout", id: 0 })), colors(plain), "the shared default geometry is untouched");
  assert.deepEqual(colors(createTankView({ kind: "basic", id: 2, paint: paintById("mint") })), colors(createTankView({ kind: "basic", id: 2 })));
});
