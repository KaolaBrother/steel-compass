import assert from "node:assert/strict";
import test from "node:test";
import { Mesh, Scene } from "@vrpai/sdk";
import { GRID, STAGES, cellCenter } from "../slice/stage-layouts.mjs";
import { planStage } from "./stage-plan.mjs";
import { buildStageScene } from "./stage-scene.mjs";
import { stageTheme } from "./stage-themes.mjs";
import { createBiomeKits } from "./biomes/index.mjs";
import { RIVER_KIT, createRiverKit } from "./biomes/river.mjs";

function installCanvasStub() {
  const previous = globalThis.document;
  const canvases = [];
  const context = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    globalAlpha: 1,
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    fill() {},
    stroke() {},
  };
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") throw new Error(`unexpected tag: ${tag}`);
      const canvas = {
        width: 0,
        height: 0,
        getContext() {
          return context;
        },
      };
      canvases.push(canvas);
      return canvas;
    },
  };
  return {
    canvases,
    restore() {
      if (previous === undefined) delete globalThis.document;
      else globalThis.document = previous;
    },
  };
}

function withCanvas(fn) {
  const stub = installCanvasStub();
  try {
    return fn(stub);
  } finally {
    stub.restore();
  }
}

function planFor(level) {
  return planStage(STAGES[level - 1], GRID);
}

test("the river shell is a ground, a skirt and two rampart meshes with 512 textures", () => withCanvas((stub) => {
  const palette = stageTheme(5).palette;
  const kit = createRiverKit();
  const meshes = kit.buildShell({ plan: planFor(5), palette });
  assert.equal(meshes.length, 4);
  assert.equal(meshes.every((mesh) => mesh instanceof Mesh), true);
  const ground = meshes.find((mesh) => mesh.name === "ground");
  assert.ok(ground);
  assert.equal(ground.receiveShadow, true);
  assert.equal(ground.castShadow, false);
  assert.ok(ground.geometry.getAttribute("uv2"));
  assert.equal(ground.material.map.canvas.width, RIVER_KIT.textureSize);
  assert.equal(ground.material.map.canvas.height, RIVER_KIT.textureSize);
  const skirt = meshes.find((mesh) => mesh.name === "ground:skirt");
  assert.ok(skirt);
  assert.equal(skirt.material.map.canvas.width, RIVER_KIT.textureSize);
  const ramparts = meshes.filter((mesh) => mesh.name.startsWith("rampart:"));
  assert.equal(ramparts.length, 2);
  for (const mesh of ramparts) {
    assert.equal(mesh.castShadow, true);
    assert.equal(mesh.receiveShadow, true);
    assert.ok(mesh.geometry.getAttribute("uv2"));
  }
  assert.equal(stub.canvases.every((canvas) => canvas.width === RIVER_KIT.textureSize || canvas.width === 256 || canvas.width === 64 || canvas.width === 32), true);
}));

test("the static surround stays at three meshes and adds torches and pooled fireflies", () => withCanvas(() => {
  const app = { scene: new Scene() };
  const kit = createRiverKit();
  const theme = stageTheme(6);
  kit.select(theme);
  const built = buildStageScene(STAGES[5], GRID, app, theme, null, kit);
  const names = built.objects.map((mesh) => mesh.name);
  const staticSurround = names.filter((name) => name === "surround:stone" || name === "surround:river" || name === "surround:pines");
  assert.equal(staticSurround.length, 3);
  assert.ok(names.includes("surround:torches"));
  assert.ok(names.includes("surround:firefly:0"));
  const snapshot = kit.snapshot();
  assert.equal(snapshot.surroundMeshes, 3);
  assert.equal(snapshot.torches, RIVER_KIT.torches);
  assert.equal(snapshot.fireflies, RIVER_KIT.fireflies);
  assert.equal(snapshot.lampCount, 4);
  const torch = built.objects.find((mesh) => mesh.name === "surround:torches");
  assert.equal(torch.geometry.getAttribute("position").count, RIVER_KIT.torches * 4);
  assert.ok(torch.geometry.getAttribute("uv2"));
  const fireflies = built.objects.filter((mesh) => mesh.name.startsWith("surround:firefly:"));
  assert.equal(fireflies.length, RIVER_KIT.fireflies);
  for (const mesh of fireflies) {
    assert.equal(mesh.geometry, fireflies[0].geometry);
    assert.equal(mesh.material, fireflies[0].material);
    assert.equal(mesh.geometry.getAttribute("position").count, 4);
    assert.ok(mesh.geometry.getAttribute("uv2"));
  }
  built.dispose();
  assert.equal(built.objects.length, 0);
  assert.equal(app.scene.children.length, 4);
}));

test("stage 5 has no fireflies and cannot exceed four lamps", () => withCanvas(() => {
  const app = { scene: new Scene() };
  const kit = createRiverKit();
  const theme = stageTheme(5);
  assert.ok(theme.lamps.length <= 4);
  assert.equal(theme.lamps.length, 2);
  assert.ok(theme.sun.elevationDeg >= 8 && theme.sun.elevationDeg <= 18);
  const built = buildStageScene(STAGES[4], GRID, app, theme, null, kit);
  assert.equal(built.objects.some((mesh) => mesh.name.startsWith("surround:firefly")), false);
  assert.equal(kit.snapshot().fireflies, 0);
  built.dispose();
}));

test("fireflies drift, the river flows and reduced motion leaves both still", () => withCanvas(() => {
  const app = { scene: new Scene() };
  const kit = createRiverKit();
  const theme = stageTheme(6);
  kit.select(theme);
  const built = buildStageScene(STAGES[5], GRID, app, theme, null, kit);
  const fireflies = built.objects.filter((mesh) => mesh.name.startsWith("surround:firefly:"));
  const geometry = fireflies[0].geometry;
  const vertices = Array.from(geometry.getAttribute("position").array);
  const before = fireflies.map((mesh) => [mesh.position.x, mesh.position.y, mesh.position.z]);
  const river = built.objects.find((mesh) => mesh.name === "surround:river");
  const offset = river.material.map.offset.x;
  assert.equal(kit.update(0.5), true);
  const after = fireflies.map((mesh) => [mesh.position.x, mesh.position.y, mesh.position.z]);
  assert.notDeepEqual(after, before);
  assert.deepEqual(Array.from(geometry.getAttribute("position").array), vertices);
  assert.equal(geometry._hasDirtyAttributes(), false);
  assert.notEqual(river.material.map.offset.x, offset);
  built.dispose();

  const previousWindow = globalThis.window;
  globalThis.window = { matchMedia: () => ({ matches: true }) };
  try {
    const stillApp = { scene: new Scene() };
    const stillKit = createRiverKit();
    assert.equal(stillKit.reducedMotion, true);
    const stillTheme = stageTheme(6);
    stillKit.select(stillTheme);
    const stillBuilt = buildStageScene(STAGES[5], GRID, stillApp, stillTheme, null, stillKit);
    assert.equal(stillKit.update(0.5), false);
    stillBuilt.dispose();
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
}));

test("hiding the kit's alpha cards hides exactly the torch and firefly meshes", () => withCanvas(() => {
  const app = { scene: new Scene() };
  const kit = createRiverKit();
  const theme = stageTheme(6);
  kit.select(theme);
  const built = buildStageScene(STAGES[5], GRID, app, theme, null, kit);
  const torch = built.objects.find((mesh) => mesh.name === "surround:torches");
  const fireflies = built.objects.filter((mesh) => mesh.name.startsWith("surround:firefly:"));
  assert.equal(fireflies.length, RIVER_KIT.fireflies);
  kit.setCardsVisible(false);
  assert.equal(torch.visible, false);
  assert.equal(fireflies.every((mesh) => mesh.visible === false), true);
  kit.setCardsVisible(true);
  assert.equal(torch.visible, true);
  assert.equal(fireflies.every((mesh) => mesh.visible === true), true);
  built.dispose();
}));

test("the registry binds the river kit from the theme table and leaves other biomes alone", () => withCanvas(() => {
  const kits = createBiomeKits();
  assert.equal(kits.bind({ biome: "unknown" }), null);
  const kit = kits.bind(stageTheme(5));
  assert.ok(kit);
  assert.equal(kit.biome, "river");
  assert.equal(kits.snapshot().level, 5);
  assert.equal(kits.bind(stageTheme(6)), kit);
  assert.equal(kits.snapshot().level, 6);
  assert.equal(kits.bind(null), null);
  assert.equal(kits.snapshot(), null);
}));

test("the tuned river themes carry the dusk and blue-hour numbers", () => {
  const dusk = stageTheme(5);
  assert.equal(dusk.hour, "dusk");
  assert.ok(dusk.sun.elevationDeg >= 8 && dusk.sun.elevationDeg <= 18);
  assert.ok(dusk.sun.color[0] > dusk.sun.color[1] && dusk.sun.color[0] > dusk.sun.color[2]);
  assert.ok(dusk.fog.density > 0);
  assert.deepEqual(dusk.lamps.map((entry) => [entry.x, entry.z]), [[-4, 9.5], [4, 9.5]]);
  const night = stageTheme(6);
  assert.equal(night.hour, "blue hour");
  assert.ok(night.sun.intensity < 1);
  assert.ok(night.ambient[2] > night.ambient[0]);
  assert.equal(night.lamps.length, 4);
  assert.deepEqual(
    night.lamps.map((entry) => [entry.x, entry.z]),
    STAGES[5].clearings.map(([column, row]) => [cellCenter(column, row).x, cellCenter(column, row).y]),
  );
  assert.deepEqual(night.lamps.map((entry) => [entry.x, entry.z]), [[-4, -6], [4, 0], [-6, 4], [4, 6]]);
  assert.ok(night.palette.water.b > night.palette.water.g);
  assert.ok(night.palette.water.g > night.palette.water.r);
});
