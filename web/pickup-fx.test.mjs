import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import {
  BONUS,
  BONUS_TYPES,
  BONUS_VISUALS,
  applyBonusEffect,
  createSlice,
  spawnEnemy,
  stepSlice,
} from "../slice/game-slice.mjs";
import { PICKUP_FX_CAPS, bonusColor, createPickupFx } from "./pickup-fx.mjs";
import { TANK_KINDS, createTankModel } from "./tank-models.mjs";

function collectMeshes(node, out = []) {
  if (node._type === "Mesh") out.push(node);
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

test("bonus rendering uses emissive materials with zero runtime PointLight entities", () => {
  const source = fs.readFileSync(new URL("./main.js", import.meta.url), "utf8");
  assert.equal(source.includes("PointLight"), false);
  const scene = new Scene();
  const fx = createPickupFx(scene);
  assert.equal(fx.snapshot().pointLights, 0);
});

test("pickup beacons cover all six types with UV2 cards, blink sync, expiry hide and bounded reuse", () => {
  const scene = new Scene();
  const fx = createPickupFx(scene, { groundTop: -0.55 });
  const slice = createSlice({ player: { x: 0, y: 0, invincible: 0 } });

  for (let i = 0; i < BONUS_TYPES.length; i += 1) {
    const type = BONUS_TYPES[i];
    slice.bonuses.push({
      id: `bonus-${i + 1}`,
      x: -10 + i * 4,
      y: -4,
      type,
      lifetime: BONUS.lifetime,
      age: 0.4,
      spin: 0.5,
      bob: 0.1,
      visible: true,
    });
  }

  assert.equal(fx.sync(slice, 1 / 60), true);
  const full = fx.snapshot();
  assert.equal(full.live.beacons, 6);
  assert.equal(full.allocated.beacons, 6);
  assert.equal(full.peak.beacons, 6);

  const meshes = collectMeshes(scene);
  assert.equal(meshes.length, 12);
  for (const mesh of meshes) assertUv2Safe(mesh);

  for (let i = 0; i < BONUS_TYPES.length; i += 1) {
    const pad = meshes.find((mesh) => mesh.name === `fx:pickup:beacon:pad:${i}`);
    assert.ok(pad);
    assert.equal(pad.visible, true);
    assert.equal(pad.material.color, bonusColor(BONUS_TYPES[i]));
    assert.equal(pad.material.emissive, BONUS_VISUALS[BONUS_TYPES[i]].color);
  }

  slice.bonuses[0].visible = false;
  fx.sync(slice, 1 / 60);
  const blinked = meshes.find((mesh) => mesh.name === "fx:pickup:beacon:pad:0");
  assert.equal(blinked.visible, false);

  slice.bonuses.length = 0;
  fx.sync(slice, 1 / 60);
  assert.equal(fx.snapshot().live.beacons, 0);
  for (const mesh of meshes) assert.equal(mesh.visible, false);

  slice.bonuses.push({
    id: "bonus-reused",
    x: 5,
    y: 5,
    type: "extra-life",
    lifetime: BONUS.lifetime,
    age: 0.1,
    spin: 0,
    bob: 0,
    visible: true,
  });
  fx.sync(slice, 1 / 60);
  assert.equal(fx.snapshot().allocated.beacons, 6);
  assert.equal(fx.snapshot().live.beacons, 1);
  assert.equal(collectMeshes(scene).length, 12);
});

test("collect burst pool triggers on bonus-collected only, caps slots, pauses at dt=0 and expires cleanly", () => {
  const scene = new Scene();
  const fx = createPickupFx(scene, { groundTop: -0.55 });
  const slice = createSlice({ player: { x: 0, y: 0, invincible: 0 } });

  assert.equal(
    fx.triggerEvents([{ type: "bonus-expired", id: "b1", x: 1, y: 2, bonusType: "invincibility" }]),
    false,
  );
  assert.equal(fx.snapshot().live.bursts, 0);

  for (let i = 0; i < BONUS_TYPES.length; i += 1) {
    fx.triggerEvents([{ type: "bonus-collected", id: `b-${i}`, x: i * 2, y: 0, bonusType: BONUS_TYPES[i] }]);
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

test("player protection aura distinguishes vulnerable, spawn immunity, hit grace and pickup immunity", () => {
  const scene = new Scene();
  const fx = createPickupFx(scene, { groundTop: -0.55 });
  const slice = createSlice({ player: { x: 2, y: 4 } });

  fx.sync(slice, 0);
  assert.equal(fx.snapshot().protectionMode, "spawn");
  const meshes = collectMeshes(scene);
  assert.equal(meshes.length, 5);
  for (const mesh of meshes) assertUv2Safe(mesh);
  const halo = meshes.find((mesh) => mesh.name === "fx:pickup:protection:halo");
  const arcs = meshes.filter((mesh) => mesh.name.startsWith("fx:pickup:protection:arc:"));
  assert.equal(halo.visible, true);
  assert.equal(halo.material.color, 0xc8f0ff);
  assert.equal(arcs.filter((mesh) => mesh.visible).length, 2);

  slice.player.invincible = 0;
  slice.player.invincibleSource = null;
  fx.sync(slice, 1 / 60);
  assert.equal(fx.snapshot().protectionMode, "none");
  assert.equal(halo.visible, false);
  assert.equal(arcs.filter((mesh) => mesh.visible).length, 0);

  slice.player.invincible = 1.5;
  slice.player.invincibleSource = "hit";
  fx.sync(slice, 0);
  assert.equal(fx.snapshot().protectionMode, "hit");
  assert.equal(arcs.filter((mesh) => mesh.visible).length, 0);

  applyBonusEffect(slice, "invincibility");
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
});

test("frost overlay tracks only frozen enemies, spares late spawns and clears on thaw or clear", () => {
  const scene = new Scene();
  const fx = createPickupFx(scene, { groundTop: -0.55 });
  const slice = createSlice({
    enemies: [
      { variant: "power", x: -4, y: -2, direction: "right", directionChangeTime: 99 },
      { variant: "boss", x: 4, y: -2, direction: "left", directionChangeTime: 99 },
    ],
    player: { x: 0, y: 0, invincible: 0 },
  });

  applyBonusEffect(slice, "freeze-enemies");
  const late = spawnEnemy(slice, { variant: "fast", x: 0, y: -8, direction: "down", directionChangeTime: 99 });
  fx.sync(slice, 1 / 60);

  const snap = fx.snapshot();
  assert.equal(snap.live.frost, 2);
  assert.deepEqual(snap.frozenEnemies.map((entry) => entry.id).sort(), ["enemy-1", "enemy-2"]);
  assert.equal(snap.frozenEnemies.some((entry) => entry.id === late.id), false);
  for (const mesh of collectMeshes(scene)) assertUv2Safe(mesh);

  for (let i = 0; i < 620; i += 1) {
    stepSlice(slice, {}, 1 / 60);
  }
  fx.sync(slice, 1 / 60);
  assert.equal(fx.snapshot().live.frost, 0);
  assert.equal(slice.enemies[0].frozen, false);
  assert.equal(slice.enemies[1].frozen, false);

  applyBonusEffect(slice, "freeze-enemies");
  fx.sync(slice, 1 / 60);
  assert.ok(fx.snapshot().live.frost > 0);
  fx.clear();
  assert.equal(fx.snapshot().live.totalSlots, 0);
  assert.equal(fx.snapshot().allocated.totalSlots, 0);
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
