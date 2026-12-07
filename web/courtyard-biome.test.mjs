import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import { stageTheme } from "./stage-themes.mjs";
import { buildStageScene } from "./stage-scene.mjs";
import { biomeKit } from "./biomes/index.mjs";
import { createCourtyardKit } from "./biomes/courtyard.mjs";

function installCanvasStub() {
  const previous = globalThis.document;
  const noopContext = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    globalAlpha: 1,
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    fill() {},
    stroke() {},
  };
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") throw new Error(`unexpected tag: ${tag}`);
      return {
        width: 0,
        height: 0,
        getContext() {
          return noopContext;
        },
      };
    },
  };
  return () => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  };
}

function makeApp() {
  return { scene: new Scene() };
}

test("courtyard kit resolves through the biome registry", () => {
  const kit = biomeKit("courtyard");
  assert.equal(kit.biome, "courtyard");
  assert.equal(typeof kit.groundMaterial, "function");
  assert.equal(typeof kit.skirtMaterial, "function");
  assert.equal(typeof kit.perimeterMaterial, "function");
  assert.equal(typeof kit.bind, "function");
  assert.equal(biomeKit("unknown"), null);
});

test("courtyard stages bind trim and surround within the mesh budget", () => {
  const restore = installCanvasStub();
  try {
    for (const level of [1, 2]) {
      const app = makeApp();
      const theme = stageTheme(level);
      const built = buildStageScene(STAGES[level - 1], GRID, app, theme);
      const names = built.objects.map((obj) => obj.name);
      const kitMeshes = names.filter((n) => n.startsWith("courtyard:"));
      assert.deepEqual(kitMeshes.sort(), ["courtyard:surround", "courtyard:trim"]);
      const surround = built.objects.filter((obj) => obj.name.startsWith("courtyard:"));
      assert.ok(surround.length <= 3);
      const ground = built.objects.find((obj) => obj.name === "ground");
      assert.ok(ground.material.map);
      const skirt = built.objects.find((obj) => obj.name === "ground:skirt");
      assert.ok(skirt.material.map);
      const boundary = built.objects.find((obj) => obj.name === "boundary-north");
      assert.ok(boundary.material.map);
      assert.equal(theme.lamps.length, 0);
      built.dispose();
    }
  } finally {
    restore();
  }
});

test("courtyard stage 2 surround carries the market extras stage 1 lacks", () => {
  const restore = installCanvasStub();
  try {
    const counts = {};
    for (const level of [1, 2]) {
      const app = makeApp();
      const built = buildStageScene(STAGES[level - 1], GRID, app, stageTheme(level));
      const surround = built.objects.find((obj) => obj.name === "courtyard:surround");
      counts[level] = surround.geometry.getAttribute("position").count;
      built.dispose();
    }
    assert.ok(counts[2] > counts[1]);
  } finally {
    restore();
  }
});

test("courtyard materials and geometries are created once and shared", () => {
  const restore = installCanvasStub();
  try {
    const kit = createCourtyardKit();
    const palette = stageTheme(1).palette;
    assert.equal(kit.groundMaterial(palette), kit.groundMaterial(palette));
    assert.equal(kit.skirtMaterial(palette), kit.skirtMaterial(palette));
    assert.equal(kit.perimeterMaterial(palette), kit.perimeterMaterial(palette));
  } finally {
    restore();
  }
});
