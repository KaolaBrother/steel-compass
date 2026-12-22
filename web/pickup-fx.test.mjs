import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { PICKUP_TYPES } from "../slice/pickups.mjs";
import { PICKUP_FX_CAPS, bonusColor, createPickupFx } from "./pickup-fx.mjs";
import { TANK_KINDS, createTankModel } from "./tank-models.mjs";

function pickupView({ bonuses = [], player = null, enemies = [] } = {}) {
  return { time: 0, bonuses, player, enemies };
}

function collectMeshes(node, out = []) {
  if (node._type === "Mesh" && node.visible) out.push(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) collectMeshes(child, out);
  }
  return out;
}

function assertUv2Safe(mesh) {
  const pos = mesh.geometry.getAttribute("position");
  const normal = mesh.geometry.getAttribute("normal");
  const uv = mesh.geometry.getAttribute("uv");
  const uv2 = mesh.geometry.getAttribute("uv2");
  assert.ok(pos && normal && uv && uv2, `${mesh.name} missing attributes`);
  assert.equal(uv2.count, pos.count, `${mesh.name} uv2 count mismatch`);
  assert.equal(uv2.array.length, pos.count * 2, `${mesh.name} uv2 length mismatch`);
  const wire = mesh.geometry._toJSON();
  assert.equal(wire.shape, "custom_mesh", `${mesh.name} must use custom_mesh uv2 layout`);
  assert.equal(wire.uvs2.length, pos.count * 2, `${mesh.name} wire uvs2 mismatch`);
  assert.equal(mesh.castShadow, false, `${mesh.name} must not cast shadows`);
  assert.equal(mesh.receiveShadow, false, `${mesh.name} must not receive shadows`);
}

function assertFxMesh(mesh) {
  if (typeof mesh.geometry.getAttribute === "function") {
    assertUv2Safe(mesh);
  } else {
    assert.equal(mesh.geometry._toJSON().shape, "extrude", `${mesh.name} plate must be an extrude`);
    assert.equal(mesh.castShadow, false, `${mesh.name} must not cast shadows`);
    assert.equal(mesh.receiveShadow, false, `${mesh.name} must not receive shadows`);
  }
}

function installIconDom() {
  if (typeof globalThis.document !== "undefined") return () => {};
  const ctx = {
    clearRect() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    fillStyle: null,
    fill() {},
    getImageData(x, y, width, height) {
      return { data: new Uint8ClampedArray(width * height * 4) };
    },
  };
  globalThis.Path2D = class Path2D {
    constructor(path) {
      this.path = path;
    }
  };
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") return null;
      return { width: 0, height: 0, getContext: () => ctx };
    },
  };
  return () => {
    delete globalThis.document;
    delete globalThis.Path2D;
  };
}

test("bonus rendering uses emissive materials with zero runtime PointLight entities", () => {
  const source = fs.readFileSync(new URL("./pickup-fx.mjs", import.meta.url), "utf8");
  assert.equal(source.includes("PointLight"), false);
  assert.equal(source.includes('event.type === "bonus-collected"'), true);
  const scene = new Scene();
  const fx = createPickupFx(scene);
  assert.equal(fx.snapshot().pointLights, 0);
});

test("pickup beacons present category icon plates, rings, pillars, magnet, timer and bounded reuse", () => {
  const restore = installIconDom();
  try {
    const scene = new Scene();
    const fx = createPickupFx(scene, { groundTop: -0.55 });
    const slice = pickupView({ player: { x: 0, y: 0, invincible: 0 } });
    const types = [
      "shield",
      "beacon-ward",
      "extra-life",
      "rapid-fire",
      "rapid-fire",
      "freeze",
      "support-charge",
      "repair",
    ];
    const categoryFor = (type) => {
      if (type === "shield" || type === "beacon-ward" || type === "extra-life" || type === "repair") return "defence";
      if (type === "support-charge") return "ability";
      return "firepower";
    };
    const contourFor = { defence: 36, firepower: 6, ability: 4 };

    for (let i = 0; i < types.length; i += 1) {
      slice.bonuses.push({
        id: `bonus-${i + 1}`,
        x: -14 + i * 4,
        y: -4,
        type: types[i],
        lifetime: 15,
        age: 0.4,
        spin: 0.5,
        bob: 0.1,
        visible: true,
      });
    }

    assert.equal(fx.sync(slice, 1 / 60), true);
    const full = fx.snapshot();
    assert.equal(full.live.beacons, types.length);
    assert.equal(full.allocated.beacons, types.length);
    assert.equal(full.peak.beacons, types.length);
    assert.deepEqual(full.activeBeacons.map((entry) => entry.category), types.map(categoryFor));

    const meshes = collectMeshes(scene);
    assert.equal(meshes.length, types.length * 4);
    for (const mesh of meshes) assertFxMesh(mesh);

    for (let i = 0; i < types.length; i += 1) {
      const plate = meshes.find((mesh) => mesh.name === `fx:pickup:beacon:plate:${i}`);
      const icon = meshes.find((mesh) => mesh.name === `fx:pickup:beacon:icon:${i}`);
      const ring = meshes.find((mesh) => mesh.name === `fx:pickup:beacon:ring:${i}`);
      const spire = meshes.find((mesh) => mesh.name === `fx:pickup:beacon:spire:${i}`);
      assert.ok(plate);
      assert.ok(icon);
      assert.ok(ring);
      assert.ok(spire);
      assert.equal(plate.visible, true);
      assert.equal(icon.visible, true);
      assert.equal(ring.visible, true);
      assert.equal(spire.visible, true);
      assert.equal(plate.material.color, bonusColor(types[i]));
      assert.equal(plate.material.emissive, bonusColor(types[i]));
      assert.equal(plate.geometry._toJSON().contour.length, contourFor[categoryFor(types[i])]);
      assert.ok(icon.material.map);
      assert.ok(icon.material.alphaTest > 0);
    }

    slice.bonuses[0].visible = false;
    fx.sync(slice, 1 / 60);
    for (const suffix of ["plate:0", "icon:0", "ring:0", "spire:0"]) {
      assert.equal(meshes.find((mesh) => mesh.name === `fx:pickup:beacon:${suffix}`).visible, false);
    }

    slice.bonuses[1].lifetime = 2.5;
    slice.bonuses[1].visible = true;
    slice.player.x = slice.bonuses[1].x + 1;
    slice.player.y = slice.bonuses[1].y;
    fx.sync(slice, 1 / 60);
    const magnetEntry = fx.snapshot().activeBeacons.find((entry) => entry.id === "bonus-2");
    assert.equal(magnetEntry.timerScale, 0.5);
    assert.equal(magnetEntry.magnet.active, true);
    assert.ok(magnetEntry.magnet.offset > 0);
    assert.ok(magnetEntry.magnet.offset <= 0.5);

    slice.bonuses[2].age = 0.1;
    slice.bonuses[2].visible = true;
    fx.sync(slice, 1 / 60);
    const dropPlate = meshes.find((mesh) => mesh.name === "fx:pickup:beacon:plate:2");
    const dropY = dropPlate.parent.position.y;
    slice.bonuses[2].age = 0.5;
    fx.sync(slice, 1 / 60);
    assert.ok(dropY > dropPlate.parent.position.y);

    slice.bonuses.length = 0;
    fx.sync(slice, 1 / 60);
    assert.equal(fx.snapshot().live.beacons, 0);
    for (const mesh of meshes) assert.equal(mesh.visible, false);

    slice.bonuses.push({
      id: "bonus-reused",
      x: 5,
      y: 5,
      type: "support-charge",
      lifetime: 15,
      age: 0.2,
      spin: 0,
      bob: 0,
      visible: true,
    });
    fx.sync(slice, 1 / 60);
    const reused = fx.snapshot();
    assert.equal(reused.allocated.beacons, types.length);
    assert.equal(reused.live.beacons, 1);
    assert.equal(collectMeshes(scene).length, 4);
    const reusedPlate = collectMeshes(scene).find((mesh) => mesh.name.startsWith("fx:pickup:beacon:plate:"));
    assert.equal(reusedPlate.geometry._toJSON().contour.length, contourFor.ability);
    assert.equal(reusedPlate.visible, true);
  } finally {
    restore();
  }
});

test("collect burst pool triggers on bonus-collected only, caps slots, pauses at dt=0 and expires cleanly", () => {
  const scene = new Scene();
  const fx = createPickupFx(scene, { groundTop: -0.55 });
  const slice = pickupView({ player: { x: 0, y: 0, invincible: 0 } });

  assert.equal(
    fx.triggerEvents([{ type: "bonus-expired", id: "b1", x: 1, y: 2, bonusType: "shield" }]),
    false,
  );
  assert.equal(fx.snapshot().live.bursts, 0);

  for (let i = 0; i < PICKUP_TYPES.length; i += 1) {
    fx.triggerEvents([{ type: "bonus-collected", id: `b-${i}`, x: i * 2, y: 0, bonusType: PICKUP_TYPES[i] }]);
  }
  const capped = fx.snapshot();
  assert.equal(capped.allocated.bursts, PICKUP_FX_CAPS.bursts);
  assert.equal(capped.live.bursts, PICKUP_FX_CAPS.bursts);
  assert.equal(capped.peak.bursts, PICKUP_FX_CAPS.bursts);

  const meshes = collectMeshes(scene);
  for (const mesh of meshes) assertUv2Safe(mesh);

  const ageBeforePause = capped.activeBursts[0].age;
  fx.sync(slice, 0);
  assert.equal(fx.snapshot().activeBursts[0].age, ageBeforePause);

  fx.sync(slice, 0.25);
  assert.equal(fx.snapshot().live.bursts, PICKUP_FX_CAPS.bursts);
  assert.ok(fx.snapshot().activeBursts[0].age > ageBeforePause);

  fx.sync(slice, 0.4);
  assert.equal(fx.snapshot().live.bursts, 0);
  for (const mesh of meshes) assert.equal(mesh.visible, false);
});

test("carrier rings track only live pickup-carrying enemies", () => {
  const scene = new Scene();
  const fx = createPickupFx(scene, { groundTop: -0.55 });
  const slice = pickupView({
    enemies: [
      { id: "enemy-1", x: 1, y: 2, alive: true, direction: { x: 1, y: 0 }, carrier: "shield" },
      { id: "enemy-2", x: -2, y: 0, alive: true, direction: { x: -1, y: 0 } },
    ],
    player: { x: 0, y: 0, invincible: 0 },
  });

  fx.sync(slice, 1 / 60);
  const snap = fx.snapshot();
  assert.equal(snap.live.carriers, 1);
  assert.deepEqual(snap.carrierEnemies.map((entry) => entry.id), ["enemy-1"]);
  const mesh = collectMeshes(scene).find((entry) => entry.name === "fx:pickup:carrier:0");
  assert.ok(mesh);
  assert.equal(mesh.visible, true);
  assert.equal(mesh.material.color, bonusColor("shield"));
  assertUv2Safe(mesh);

  slice.enemies[0].carrier = null;
  fx.sync(slice, 1 / 60);
  assert.equal(fx.snapshot().live.carriers, 0);
  assert.equal(mesh.visible, false);

  fx.clear();
  assert.equal(collectMeshes(scene).length, 0);
});

test("player protection aura distinguishes vulnerable, spawn immunity, hit grace and pickup immunity", () => {
  const scene = new Scene();
  const fx = createPickupFx(scene, { groundTop: -0.55 });
  const slice = pickupView({ player: { x: 2, y: 4, invincible: 3, invincibleSource: "spawn" } });

  fx.sync(slice, 0);
  assert.equal(fx.snapshot().protectionMode, "spawn");
  assert.equal(collectMeshes(scene).length, 3, "an unused shield arc never enters the scene");
  slice.player.invincibleSource = "pickup";
  fx.sync(slice, 0);
  const meshes = collectMeshes(scene);
  assert.equal(meshes.length, 5);
  for (const mesh of meshes) assertUv2Safe(mesh);
  const halo = meshes.find((mesh) => mesh.name === "fx:pickup:protection:halo");
  const arcs = meshes.filter((mesh) => mesh.name.startsWith("fx:pickup:protection:arc:"));
  slice.player.invincibleSource = "spawn";
  fx.sync(slice, 0);
  assert.equal(collectMeshes(scene).length, 3);
  assert.equal(halo.visible, true);
  assert.equal(halo.material.color, 0xc8f0ff);
  assert.equal(arcs.filter((mesh) => mesh.visible).length, 2);

  slice.player.invincible = 0;
  slice.player.invincibleSource = null;
  fx.sync(slice, 1 / 60);
  assert.equal(fx.snapshot().protectionMode, "none");
  assert.equal(halo.visible, false);
  assert.equal(arcs.filter((mesh) => mesh.visible).length, 0);
  assert.equal(collectMeshes(scene).length, 0);

  slice.player.invincible = 1.5;
  slice.player.invincibleSource = "hit";
  fx.sync(slice, 0);
  assert.equal(fx.snapshot().protectionMode, "hit");
  assert.equal(arcs.filter((mesh) => mesh.visible).length, 0);

  slice.player.invincible = 6;
  slice.player.invincibleSource = "pickup";
  fx.sync(slice, 1 / 60);
  assert.equal(fx.snapshot().protectionMode, "pickup");
  assert.equal(halo.visible, true);
  assert.equal(halo.material.color, 0xffcc00);
  assert.equal(arcs.filter((mesh) => mesh.visible).length, 4);

  slice.player.active = false;
  fx.sync(slice, 1 / 60);
  assert.equal(fx.snapshot().protectionMode, "none");
  assert.equal(halo.visible, false);
  assert.equal(arcs.filter((mesh) => mesh.visible).length, 0);
  assert.equal(collectMeshes(scene).length, 0);
});

test("frost overlay tracks only frozen enemies, spares late spawns and clears on thaw or clear", () => {
  const scene = new Scene();
  const fx = createPickupFx(scene, { groundTop: -0.55 });
  const slice = pickupView({
    enemies: [
      { id: "enemy-1", x: -4, y: -2, alive: true, direction: { x: 1, y: 0 }, frozen: true },
      { id: "enemy-2", x: 4, y: -2, alive: true, direction: { x: -1, y: 0 }, frozen: true },
    ],
    player: { x: 0, y: 0, invincible: 0 },
  });

  const late = { id: "enemy-3", x: 0, y: -8, alive: true, direction: { x: 0, y: 1 }, frozen: false };
  slice.enemies.push(late);
  fx.sync(slice, 1 / 60);

  const snap = fx.snapshot();
  assert.equal(snap.live.frost, 2);
  assert.deepEqual(snap.frozenEnemies.map((entry) => entry.id).sort(), ["enemy-1", "enemy-2"]);
  assert.equal(snap.frozenEnemies.some((entry) => entry.id === late.id), false);
  for (const mesh of collectMeshes(scene)) assertUv2Safe(mesh);

  for (const enemy of slice.enemies) enemy.frozen = false;
  fx.sync(slice, 1 / 60);
  assert.equal(fx.snapshot().live.frost, 0);

  for (const enemy of slice.enemies) enemy.frozen = true;
  fx.sync(slice, 1 / 60);
  assert.ok(fx.snapshot().live.frost > 0);
  fx.clear();
  assert.equal(fx.snapshot().live.totalSlots, 0);
  assert.equal(fx.snapshot().allocated.totalSlots, 3, "the pool stays ready for the next stage");
  assert.equal(fx.snapshot().peak.totalSlots, 0);
  assert.equal(collectMeshes(scene).length, 0);
});

test("frozen enemy models preserve distinct variant tells, pause boss hue cycling and restore exact appearance on thaw", () => {
  const frozenColors = new Map();
  for (const kind of TANK_KINDS.filter((entry) => entry !== "player")) {
    const tank = createTankModel(kind);
    const [chassis, turret, track] = tank.materials;
    if (kind === "boss") {
      tank.update(0.25);
    }
    const before = {
      chassisColor: chassis.color,
      turretColor: turret.color,
      trackColor: track.color,
      emissive: chassis.emissive,
      emissiveIntensity: chassis.emissiveIntensity,
    };

    assert.equal(tank.setFrozen(true), true);
    assert.equal(tank.isFrozen(), true);
    assert.notEqual(chassis.color, before.chassisColor);
    frozenColors.set(kind, chassis.color);

    if (kind === "boss") {
      const frozenBossColor = chassis.color;
      tank.update(0.5);
      assert.equal(chassis.color, frozenBossColor, "frozen boss must pause hue cycling");
    }

    assert.equal(tank.setFrozen(false), true);
    assert.equal(tank.isFrozen(), false);
    assert.equal(chassis.color, before.chassisColor, `${kind} chassis color must restore on thaw`);
    assert.equal(turret.color, before.turretColor, `${kind} turret color must restore on thaw`);
    assert.equal(track.color, before.trackColor, `${kind} track color must restore on thaw`);
    assert.equal(chassis.emissive, before.emissive, `${kind} emissive must restore on thaw`);
    assert.equal(chassis.emissiveIntensity, before.emissiveIntensity, `${kind} emissiveIntensity must restore on thaw`);

    if (kind === "boss") {
      tank.update(0.5);
      assert.notEqual(chassis.color, before.chassisColor, "thawed boss must resume hue cycling");
    }
  }

  const uniqueFrozen = new Set(frozenColors.values());
  assert.equal(uniqueFrozen.size, frozenColors.size, "each enemy variant keeps a distinct color tell while frozen");
});
