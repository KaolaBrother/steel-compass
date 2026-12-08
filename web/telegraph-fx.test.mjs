import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { createCampaign } from "../slice/campaign.mjs";
import {
  ACTIONS,
  SCREENS,
  screenView,
} from "../slice/screens.mjs";
import {
  BOSS_DUELS,
  createSlice,
  freezeEnemy,
  spawnEnemy,
  stepSlice,
} from "../slice/game-slice.mjs";
import { SCENERY } from "./stage-plan.mjs";
import {
  TANK_SPECIALIST_KINDS,
  TANK_STAGE_BOSS_KINDS,
  createTankModel,
  tankModelKindForEnemy,
} from "./tank-models.mjs";
import {
  TELEGRAPH_CANOPY_CLEAR_Y,
  TELEGRAPH_RAIL_MAX_WIDTH,
  createTelegraphFx,
  railLaneLength,
} from "./telegraph-fx.mjs";

const DT = 1 / 60;
const GROUND_TOP = SCENERY.ground.y + SCENERY.ground.thickness / 2;
const MAX_TREE_CANOPY_TOP = 0.5 + (SCENERY.tree.crownY + SCENERY.tree.crownRadius) * SCENERY.tree.scaleMax;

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

function stepFor(slice, seconds, input = {}) {
  const steps = Math.round(seconds / DT);
  const events = [];
  for (let i = 0; i < steps; i += 1) {
    events.push(...stepSlice(slice, input, DT));
  }
  return events;
}

function quietStageSlice(stage = 1, player = { x: 0, y: 8, invincible: 0 }) {
  const slice = createSlice({ stage, player, enemySeed: 7 });
  if (slice.wave) {
    slice.wave.spawns = [];
    slice.wave.timer = 999;
  }
  return slice;
}

test("model selection maps all six specialist and boss IDs into normal play", () => {
  const six = [...TANK_SPECIALIST_KINDS, ...TANK_STAGE_BOSS_KINDS];
  assert.deepEqual(six, ["mortar", "rail", "bulwark", "guard", "marshal", "crown"]);

  for (const kind of TANK_SPECIALIST_KINDS) {
    assert.equal(tankModelKindForEnemy({ variant: kind }), kind);
    const model = createTankModel(tankModelKindForEnemy({ variant: kind }));
    assert.equal(model.kind, kind);
    model.dispose();
  }
  for (const encounter of TANK_STAGE_BOSS_KINDS) {
    const enemy = { variant: "boss", encounter };
    assert.equal(tankModelKindForEnemy(enemy), encounter);
    const model = createTankModel(tankModelKindForEnemy(enemy));
    assert.equal(model.kind, encounter);
    model.dispose();
  }
  assert.equal(tankModelKindForEnemy({ variant: "boss" }), "boss");
  assert.equal(tankModelKindForEnemy({ variant: "armor" }), "armor");

  const mainSource = fs.readFileSync(new URL("./main.js", import.meta.url), "utf8");
  assert.equal(mainSource.includes("tankModelKindForEnemy(enemy)"), true);
  assert.equal(mainSource.includes("PointLight"), false);
});

test("mortar ring anchors on captured tile, stays stable after player movement, clears trees and holds when frozen", () => {
  const scene = new Scene();
  const fx = createTelegraphFx(scene, { groundTop: GROUND_TOP });
  const slice = quietStageSlice(3, { x: 2, y: 6, invincible: 0 });
  const mortar = spawnEnemy(slice, { variant: "mortar", x: -8, y: -8, direction: "down" });

  stepFor(slice, 0.05);
  assert.equal(mortar.attack?.kind, "mortar");
  assert.equal(mortar.attack?.stage, "aim");
  const lockedX = mortar.attack.aim.x;
  const lockedY = mortar.attack.aim.y;

  assert.equal(fx.sync(slice), true);
  const initial = fx.snapshot();
  assert.equal(initial.mode, "mortar");
  assert.deepEqual(initial.position, { x: lockedX, y: lockedY });
  assert.ok(TELEGRAPH_CANOPY_CLEAR_Y > MAX_TREE_CANOPY_TOP);

  const meshes = collectMeshes(scene);
  assert.equal(meshes.length, 4);
  for (const mesh of meshes) assertUv2Safe(mesh);

  const outer = meshes.find((mesh) => mesh.name === "fx:telegraph:mortarOuter");
  const inner = meshes.find((mesh) => mesh.name === "fx:telegraph:mortarInner");
  const canopy = meshes.find((mesh) => mesh.name === "fx:telegraph:mortarCanopy");
  assert.equal(outer.position.x, lockedX);
  assert.equal(outer.position.z, lockedY);
  assert.ok(canopy.position.y > MAX_TREE_CANOPY_TOP);
  assert.ok(outer.scale.x * 0.85 > SCENERY.cellSize / 2);

  slice.player.x = -10;
  slice.player.y = 10;
  stepFor(slice, 0.35);
  fx.sync(slice);
  const moved = fx.snapshot();
  assert.deepEqual(moved.position, { x: lockedX, y: lockedY });
  assert.equal(outer.position.x, lockedX);
  assert.equal(outer.position.z, lockedY);
  assert.ok(moved.progress > initial.progress);
  const radiusBeforeFreeze = inner.scale.x;

  freezeEnemy(slice, mortar.id, 4);
  stepFor(slice, 0.4);
  fx.sync(slice);
  const frozenSnap = fx.snapshot();
  assert.equal(frozenSnap.frozen, true);
  assert.equal(frozenSnap.progress, moved.progress);
  assert.equal(inner.scale.x, radiusBeforeFreeze);

  mortar.alive = false;
  stepSlice(slice, {}, DT);
  fx.sync(slice);
  assert.equal(fx.snapshot().mode, "none");
  assert.equal(fx.snapshot().visibleMeshes, 0);
});

test("rail guide stays narrower than bullets with direction tip, and Guard shows two pips in double-shot phase", () => {
  const scene = new Scene();
  const fx = createTelegraphFx(scene, { groundTop: GROUND_TOP });
  const slice = quietStageSlice(4, { x: 0, y: 8, invincible: 0 });
  const guard = spawnEnemy(slice, {
    variant: "boss",
    encounter: "guard",
    x: 0,
    y: -8,
    direction: "down",
  });

  stepFor(slice, 0.05);
  assert.equal(guard.attack?.kind, "guard-shot");
  fx.sync(slice);
  const phase1 = fx.snapshot();
  assert.equal(phase1.mode, "rail");
  assert.equal(phase1.attackKind, "guard-shot");
  assert.equal(phase1.doubleShotPips, 0);
  assert.deepEqual(phase1.direction, { x: 0, y: 1 });
  assert.equal(phase1.laneLength, railLaneLength(guard, { x: 0, y: 1 }));

  const meshes = collectMeshes(scene);
  for (const mesh of meshes) assertUv2Safe(mesh);
  const groundBeam = meshes.find((mesh) => mesh.name === "fx:telegraph:railGround");
  const canopyBeam = meshes.find((mesh) => mesh.name === "fx:telegraph:railCanopy");
  const tipLeft = meshes.find((mesh) => mesh.name === "fx:telegraph:railTipLeft");
  const tipRight = meshes.find((mesh) => mesh.name === "fx:telegraph:railTipRight");
  assert.ok(groundBeam.scale.x <= TELEGRAPH_RAIL_MAX_WIDTH);
  assert.ok(groundBeam.scale.x < 0.35);
  assert.ok(canopyBeam.position.y > MAX_TREE_CANOPY_TOP);
  assert.equal(tipLeft.visible, true);
  assert.equal(tipRight.visible, true);
  assert.ok(tipLeft.position.z > guard.y);

  guard.health = BOSS_DUELS.guard.thresholds[0];
  guard.attack = null;
  stepFor(slice, 0.05);
  assert.equal(guard.attack?.kind, "phase-cue");
  fx.sync(slice);
  assert.equal(fx.snapshot().mode, "none");
  assert.equal(fx.snapshot().visibleMeshes, 0);

  stepFor(slice, 1.05);
  assert.equal(guard.duel.phase, 1);
  assert.equal(guard.attack?.kind, "guard-double");
  assert.equal(guard.attack?.stage, "aim");
  fx.sync(slice);
  const doubleAim = fx.snapshot();
  assert.equal(doubleAim.mode, "rail");
  assert.equal(doubleAim.doubleShotPips, 2);

  const pipLeft = collectMeshes(scene).find((mesh) => mesh.name === "fx:telegraph:guardPipLeft");
  const pipRight = collectMeshes(scene).find((mesh) => mesh.name === "fx:telegraph:guardPipRight");
  assert.equal(pipLeft.visible, true);
  assert.equal(pipRight.visible, true);
  assertUv2Safe(pipLeft);
  assertUv2Safe(pipRight);

  stepFor(slice, 1.22);
  assert.equal(guard.attack?.stage, "volley");
  fx.sync(slice);
  assert.equal(fx.snapshot().doubleShotPips, 1);
  assert.equal(pipLeft.visible, false);
  assert.equal(pipRight.visible, true);

  stepFor(slice, 0.4);
  assert.equal(guard.attack?.stage, "recover");
  fx.sync(slice);
  assert.equal(fx.snapshot().mode, "none");
  assert.equal(fx.snapshot().visibleMeshes, 0);
});

test("bulwark shows locked plate aiming cue and cancels cleanly when player becomes inactive", () => {
  const scene = new Scene();
  const fx = createTelegraphFx(scene, { groundTop: GROUND_TOP });
  const slice = quietStageSlice(7, { x: 4, y: 6, invincible: 0 });
  const bulwark = spawnEnemy(slice, { variant: "bulwark", x: -2, y: 0, direction: "right" });

  stepFor(slice, 0.05);
  assert.equal(bulwark.attack?.kind, "bulwark");
  assert.equal(bulwark.attack?.stage, "aim");
  const lockedDir = { ...bulwark.attack.direction };

  fx.sync(slice);
  const snap = fx.snapshot();
  assert.equal(snap.mode, "bulwark");
  assert.deepEqual(snap.direction, lockedDir);
  assert.equal(snap.visibleMeshes, 5);
  for (const mesh of collectMeshes(scene)) assertUv2Safe(mesh);

  const clampLeft = collectMeshes(scene).find((mesh) => mesh.name === "fx:telegraph:bulwarkClampLeft");
  const plate = collectMeshes(scene).find((mesh) => mesh.name === "fx:telegraph:bulwarkPlate");
  const initialDist = Math.hypot(clampLeft.position.x - plate.position.x, clampLeft.position.z - plate.position.z);

  slice.player.x = -10;
  slice.player.y = -10;
  stepFor(slice, 0.5);
  fx.sync(slice);
  assert.deepEqual(fx.snapshot().direction, lockedDir);
  const laterDist = Math.hypot(clampLeft.position.x - plate.position.x, clampLeft.position.z - plate.position.z);
  assert.ok(laterDist < initialDist);

  slice.player.active = false;
  stepSlice(slice, {}, DT);
  assert.equal(bulwark.attack, null);
  fx.sync(slice);
  assert.equal(fx.snapshot().mode, "none");
  assert.equal(fx.snapshot().visibleMeshes, 0);
});

test("Marshal reuses #56 missile warning and Crown shows only its current pattern", () => {
  const scene = new Scene();
  const fx = createTelegraphFx(scene, { groundTop: GROUND_TOP });
  const marshalSlice = quietStageSlice(7, { x: 0, y: 8, invincible: 0 });
  const marshal = spawnEnemy(marshalSlice, {
    variant: "boss",
    encounter: "marshal",
    x: 0,
    y: -8,
    direction: "down",
  });
  marshal.duel.phase = 1;
  marshal.duel.cycle = 2;
  marshal.missileCooldown = 0;

  stepSlice(marshalSlice, {}, DT);
  assert.ok(marshalSlice.missileWarning !== null);
  assert.equal(marshal.attack?.stage, "missile");
  fx.sync(marshalSlice);
  const marshalSnap = fx.snapshot();
  assert.equal(marshalSnap.mode, "missile");
  assert.equal(marshalSnap.missileWarning, true);
  assert.equal(marshalSnap.visibleMeshes, 3);
  for (const mesh of collectMeshes(scene)) assertUv2Safe(mesh);

  const crownSlice = quietStageSlice(10, { x: 0, y: 8, invincible: 0 });
  const crown = spawnEnemy(crownSlice, {
    variant: "boss",
    encounter: "crown",
    x: 0,
    y: -8,
    direction: "down",
  });
  crown.duel.phase = 2;
  crown.duel.cycle = 0;
  crown.missileCooldown = 0;

  stepSlice(crownSlice, {}, DT);
  assert.equal(crown.attack?.kind, "rail");
  fx.sync(crownSlice);
  assert.equal(fx.snapshot().mode, "rail");
  assert.equal(fx.snapshot().missileWarning, false);

  crown.attack = null;
  stepSlice(crownSlice, {}, DT);
  assert.equal(crown.attack?.kind, "mortar");
  fx.sync(crownSlice);
  assert.equal(fx.snapshot().mode, "mortar");
  assert.equal(fx.snapshot().missileWarning, false);
  assert.equal(fx.snapshot().visibleMeshes, 4);

  crown.attack = null;
  stepSlice(crownSlice, {}, DT);
  assert.equal(crown.attack?.kind, "missile");
  assert.ok(crownSlice.missileWarning !== null);
  fx.sync(crownSlice);
  assert.equal(fx.snapshot().mode, "missile");
  assert.equal(fx.snapshot().missileWarning, true);
  assert.equal(fx.snapshot().visibleMeshes, 3);
});

test("restore rebinds telegraph and boss HUD from slice state, defeat disposes, and repeated scene changes keep counts flat", () => {
  const scene = new Scene();
  const fx = createTelegraphFx(scene, { groundTop: GROUND_TOP });
  const campaign = createCampaign({ enemySeed: 7 });
  campaign.action({ type: ACTIONS.selectLevel, level: 10 });
  campaign.slice.wave.spawns = [];
  campaign.slice.wave.timer = 999;

  const crown = spawnEnemy(campaign.slice, {
    variant: "boss",
    encounter: "crown",
    x: 0,
    y: -8,
    direction: "down",
  });
  crown.duel.phase = 1;
  crown.duel.cycle = 1;
  campaign.step({}, DT);
  assert.equal(crown.attack?.kind, "mortar");

  const saved = campaign.capture();
  const restored = createCampaign({ enemySeed: 7 });
  restored.restore(saved);
  fx.sync(restored.slice);
  assert.equal(fx.snapshot().mode, "mortar");
  assert.equal(fx.snapshot().encounter, "crown");
  assert.equal(restored.state.boss.name, "Citadel Crown");
  assert.deepEqual(screenView(restored.state).hud.boss.segments.map((segment) => segment.fill), [1, 1, 1]);

  restored.slice.outcome = "loss";
  fx.sync(restored.slice);
  assert.equal(fx.snapshot().mode, "none");
  assert.equal(fx.snapshot().visibleMeshes, 0);

  fx.dispose();
  assert.equal(collectMeshes(scene).length, 0);
  assert.equal(fx.snapshot().allocatedMeshes, 0);

  let baselineMeshes = null;
  let baselineMaterials = null;
  for (let cycle = 0; cycle < 5; cycle += 1) {
    const runSlice = quietStageSlice(4, { x: 0, y: 8, invincible: 0 });
    const guard = spawnEnemy(runSlice, { variant: "boss", encounter: "guard", x: 0, y: -8, direction: "down" });
    guard.duel.phase = 1;
    stepSlice(runSlice, {}, DT);
    fx.sync(runSlice);

    const mortarSlice = quietStageSlice(3, { x: 2, y: 6, invincible: 0 });
    spawnEnemy(mortarSlice, { variant: "mortar", x: -6, y: -6, direction: "down" });
    stepSlice(mortarSlice, {}, DT);
    fx.sync(mortarSlice);

    const bulwarkSlice = quietStageSlice(7, { x: 4, y: 6, invincible: 0 });
    spawnEnemy(bulwarkSlice, { variant: "bulwark", x: -2, y: 0, direction: "right" });
    stepSlice(bulwarkSlice, {}, DT);
    fx.sync(bulwarkSlice);

    const marshalSlice = quietStageSlice(7, { x: 0, y: 8, invincible: 0 });
    const marshal = spawnEnemy(marshalSlice, { variant: "boss", encounter: "marshal", x: 0, y: -8, direction: "down" });
    marshal.duel.phase = 1;
    marshal.duel.cycle = 2;
    stepSlice(marshalSlice, {}, DT);
    fx.sync(marshalSlice);

    const meshCount = collectMeshes(scene).length;
    const matCount = fx.snapshot().materials;
    if (baselineMeshes === null) {
      baselineMeshes = meshCount;
      baselineMaterials = matCount;
    } else {
      assert.equal(meshCount, baselineMeshes, `mesh count grew on cycle ${cycle}`);
      assert.equal(matCount, baselineMaterials, `material count grew on cycle ${cycle}`);
    }

    fx.dispose();
    assert.equal(collectMeshes(scene).length, 0);
  }
});
