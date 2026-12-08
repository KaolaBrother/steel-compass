import assert from "node:assert/strict";
import test from "node:test";
import { Mesh, Scene } from "@vrpai/sdk";
import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import { planStage } from "./stage-plan.mjs";
import { buildStageScene } from "./stage-scene.mjs";
import { stageTheme } from "./stage-themes.mjs";
import { createBiomeKits } from "./biomes/index.mjs";
import { SIEGE_KIT, createSiegeKit, siegeWallIntervals } from "./biomes/siege.mjs";

function installCanvasStub() {
  const previous = globalThis.document;
  const gradient = { addColorStop() {} };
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
    ellipse() {},
    fill() {},
    stroke() {},
    createRadialGradient() {
      return gradient;
    },
    createLinearGradient() {
      return gradient;
    },
  };
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") throw new Error(`unexpected tag: ${tag}`);
      return {
        width: 0,
        height: 0,
        getContext() {
          return context;
        },
      };
    },
  };
  return {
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

test("the siege shell is a ground, a skirt, two ramparts and a wire mesh with 512 textures", () => withCanvas(() => {
  const palette = stageTheme(9).palette;
  const kit = createSiegeKit();
  const meshes = kit.buildShell({ plan: planFor(9), palette });
  assert.equal(meshes.length, 5);
  assert.equal(meshes.every((mesh) => mesh instanceof Mesh), true);
  const ground = meshes.find((mesh) => mesh.name === "ground");
  assert.ok(ground);
  assert.equal(ground.receiveShadow, true);
  assert.equal(ground.castShadow, false);
  assert.ok(ground.geometry.getAttribute("uv2"));
  assert.equal(ground.material.map.canvas.width, SIEGE_KIT.textureSize);
  const skirt = meshes.find((mesh) => mesh.name === "ground:skirt");
  assert.ok(skirt);
  assert.equal(skirt.material.map.canvas.width, SIEGE_KIT.textureSize);
  const ramparts = meshes.filter((mesh) => mesh.name.startsWith("rampart:"));
  assert.equal(ramparts.length, 3);
  for (const mesh of ramparts) {
    assert.ok(mesh.geometry.getAttribute("uv2"));
  }
  const wire = meshes.find((mesh) => mesh.name === "rampart:wire");
  assert.ok(wire);
  assert.equal(wire.castShadow, false);
}));

test("breaches in the ruined wall never line up with a board lane", () => withCanvas(() => {
  const palette = stageTheme(10).palette;
  const kit = createSiegeKit();
  const plan = planFor(10);
  const meshes = kit.buildShell({ plan, palette });
  const walls = siegeWallIntervals(plan);
  const lanes = [];
  for (let line = -12; line <= 12; line += 2) lanes.push(line);
  let breachCount = 0;
  for (const wall of walls) {
    for (const interval of wall.intervals) {
      breachCount += 1;
      for (const lane of lanes) {
        assert.ok(
          lane < interval.from - 0.01 || lane > interval.to + 0.01,
          `breach ${interval.from.toFixed(2)}..${interval.to.toFixed(2)} on ${wall.axis} wall covers lane ${lane}`,
        );
      }
    }
  }
  assert.ok(breachCount >= 4, `expected several breaches, got ${breachCount}`);
  const rampart = meshes.find((mesh) => mesh.name === "rampart:horizontal");
  const positions = rampart.geometry.getAttribute("position");
  let low = 0;
  for (let index = 0; index < positions.count; index += 1) {
    const y = positions.getY(index);
    const z = positions.getZ(index);
    if (y > -0.15 && y < 0.3 && Math.abs(z) > 13.4) low += 1;
  }
  assert.ok(low > 0, "expected collapsed breach geometry");
}));

test("stage 9 builds the moonlit harbour surround within the mesh budget", () => withCanvas(() => {
  const app = { scene: new Scene() };
  const kit = createSiegeKit();
  const theme = stageTheme(9);
  kit.select(theme);
  const built = buildStageScene(STAGES[8], GRID, app, theme, null, kit);
  const names = built.objects.map((mesh) => mesh.name);
  const surround = names.filter((name) => name.startsWith("surround:"));
  assert.equal(kit.snapshot().surroundMeshes, 3);
  assert.ok(surround.length <= SIEGE_KIT.surroundMeshes + 3);
  assert.ok(names.includes("surround:water"));
  assert.ok(names.includes("surround:piers"));
  assert.ok(names.includes("surround:horizon"));
  assert.ok(names.includes("surround:beacons"));
  assert.equal(kit.snapshot().lamps, 4);
  assert.equal(kit.snapshot().beacons, 3);
  assert.equal(kit.snapshot().fires, 0);
  assert.equal(kit.snapshot().embers, 0);
  const water = built.objects.find((mesh) => mesh.name === "surround:water");
  assert.ok(water.geometry.getAttribute("uv2"));
  assert.ok(water.material.map);
  built.dispose();
  assert.equal(built.objects.length, 0);
}));

test("stage 10 builds the last siege surround with fires, embers, windows, flashes and alarm", () => withCanvas(() => {
  const app = { scene: new Scene() };
  const kit = createSiegeKit();
  const theme = stageTheme(10);
  kit.select(theme);
  const built = buildStageScene(STAGES[9], GRID, app, theme, null, kit);
  const names = built.objects.map((mesh) => mesh.name);
  const snapshot = kit.snapshot();
  assert.equal(snapshot.surroundMeshes, 2);
  assert.equal(snapshot.lamps, 4);
  assert.equal(snapshot.fires, 2);
  assert.equal(snapshot.embers, SIEGE_KIT.embers);
  assert.equal(snapshot.alarm, 1);
  for (const name of ["surround:buildings", "surround:works", "surround:windows:0", "surround:windows:1", "surround:windows:2", "surround:flashes", "surround:burning", "surround:flame:0", "surround:flame:1", "surround:alarm", "surround:alarm-post"]) {
    assert.ok(names.includes(name), `missing ${name}`);
  }
  const embers = built.objects.filter((mesh) => mesh.name.startsWith("surround:ember:"));
  assert.equal(embers.length, SIEGE_KIT.embers);
  for (const mesh of embers) {
    assert.equal(mesh.geometry, embers[0].geometry);
    assert.equal(mesh.material, embers[0].material);
    assert.equal(mesh.geometry.getAttribute("position").count, 4);
    assert.ok(mesh.geometry.getAttribute("uv2"));
  }
  const flames = built.objects.filter((mesh) => mesh.name.startsWith("surround:flame:"));
  assert.equal(flames.length, 2);
  assert.notEqual(flames[0].material, flames[1].material);
  for (const mesh of flames) {
    assert.ok(mesh.geometry.getAttribute("uv2"));
  }
  built.dispose();
}));

test("fire, window and alarm flicker stays within plus or minus 25 percent and reduced motion is steady", () => withCanvas(() => {
  const app = { scene: new Scene() };
  const kit = createSiegeKit();
  const theme = stageTheme(10);
  kit.select(theme);
  const built = buildStageScene(STAGES[9], GRID, app, theme, null, kit);
  const flames = built.objects.filter((mesh) => mesh.name.startsWith("surround:flame:"));
  const windows = built.objects.filter((mesh) => mesh.name.startsWith("surround:windows:"));
  const alarm = built.objects.find((mesh) => mesh.name === "surround:alarm");
  const read = () => ({
    flames: flames.map((mesh) => mesh.material.emissiveIntensity),
    windows: windows.map((mesh) => mesh.material.emissiveIntensity),
    alarm: alarm.material.emissiveIntensity,
  });
  const first = read();
  assert.equal(kit.update(0.5), true);
  const second = read();
  assert.notDeepEqual(second.flames, first.flames);
  assert.notDeepEqual(second.windows, first.windows);
  assert.notEqual(second.alarm, first.alarm);
  let dt = 0.016;
  for (let step = 0; step < 400; step += 1) {
    kit.update(dt);
    dt = 0.012 + (step % 7) * 0.003;
    const snap = read();
    for (const value of snap.flames) assert.ok(value >= 2.6 * 0.75 - 1e-6 && value <= 2.6 * 1.25 + 1e-6, `flame ${value}`);
    for (const value of snap.windows) assert.ok(value >= 1.5 * 0.75 - 1e-6 && value <= 1.5 * 1.25 + 1e-6, `window ${value}`);
    assert.ok(snap.alarm >= 1.8 * 0.72 - 1e-6 && snap.alarm <= 1.8 * 1.0 + 1e-6, `alarm ${snap.alarm}`);
  }
  built.dispose();

  const previousWindow = globalThis.window;
  globalThis.window = { matchMedia: () => ({ matches: true }) };
  try {
    const stillApp = { scene: new Scene() };
    const stillKit = createSiegeKit();
    assert.equal(stillKit.reducedMotion, true);
    const stillTheme = stageTheme(10);
    stillKit.select(stillTheme);
    const stillBuilt = buildStageScene(STAGES[9], GRID, stillApp, stillTheme, null, stillKit);
    assert.equal(stillKit.update(0.5), false);
    const before = stillKit.snapshot();
    stillKit.update(0.5);
    assert.deepEqual(stillKit.snapshot(), before);
    stillBuilt.dispose();
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
}));

test("embers rise deterministically from the fires and cards hide and show", () => withCanvas(() => {
  const app = { scene: new Scene() };
  const kit = createSiegeKit();
  const theme = stageTheme(10);
  kit.select(theme);
  const built = buildStageScene(STAGES[9], GRID, app, theme, null, kit);
  const embers = built.objects.filter((mesh) => mesh.name.startsWith("surround:ember:"));
  const geometry = embers[0].geometry;
  const vertices = Array.from(geometry.getAttribute("position").array);
  const before = embers.map((mesh) => [mesh.position.x, mesh.position.y, mesh.position.z, mesh.scale.x]);
  kit.update(0.5);
  const after = embers.map((mesh) => [mesh.position.x, mesh.position.y, mesh.position.z, mesh.scale.x]);
  assert.notDeepEqual(after, before);
  assert.deepEqual(Array.from(geometry.getAttribute("position").array), vertices);
  assert.equal(geometry._hasDirtyAttributes(), false);
  const maxY = Math.max(...after.map((entry) => entry[1]));
  assert.ok(maxY < 4);
  kit.setCardsVisible(false);
  const flames = built.objects.filter((mesh) => mesh.name.startsWith("surround:flame:"));
  const windows = built.objects.filter((mesh) => mesh.name.startsWith("surround:windows:"));
  const flashes = built.objects.find((mesh) => mesh.name === "surround:flashes");
  const alarm = built.objects.find((mesh) => mesh.name === "surround:alarm");
  for (const mesh of [...flames, ...windows, ...embers, flashes, alarm]) {
    assert.equal(mesh.visible, false);
  }
  kit.setCardsVisible(true);
  for (const mesh of [...flames, ...windows, ...embers, flashes, alarm]) {
    assert.equal(mesh.visible, true);
  }
  built.dispose();
}));

test("the registry binds the siege kit from the theme table for stages 9 and 10", () => withCanvas(() => {
  const kits = createBiomeKits();
  assert.equal(kits.bind(null), null);
  const kit9 = kits.bind(stageTheme(9));
  assert.ok(kit9);
  assert.equal(kit9.biome, "siege");
  assert.equal(kits.snapshot().level, 9);
  const kit10 = kits.bind(stageTheme(10));
  assert.equal(kit10, kit9);
  assert.equal(kits.snapshot().level, 10);
  assert.equal(kits.bind(stageTheme(5)), kits.bind(stageTheme(5)));
}));

test("the tuned siege themes carry the measured night recipe and lamp budgets", () => {
  const moonlit = stageTheme(9);
  assert.equal(moonlit.hour, "moonlight");
  assert.equal(moonlit.sun.azimuthDeg, 300);
  assert.equal(moonlit.sun.elevationDeg, 52);
  assert.equal(moonlit.sun.intensity, 0.9);
  assert.deepEqual(moonlit.sun.color, [0.5, 0.62, 1]);
  assert.deepEqual(moonlit.clear, [0.012, 0.016, 0.035]);
  assert.equal(moonlit.bloom.intensity, 0.6);
  assert.equal(moonlit.lamps.length, 4);
  assert.deepEqual(moonlit.lamps.map((entry) => [entry.x, entry.y, entry.z]), [
    [0, 2.4, 11.2],
    [-12, 2.5, -12],
    [0, 2.5, -12],
    [12, 2.5, -12],
  ]);
  const siege = stageTheme(10);
  assert.equal(siege.hour, "fires and alarms");
  assert.equal(siege.lamps.length, 4);
  assert.ok(siege.ambient[0] > siege.ambient[1]);
  assert.ok(siege.bloom.intensity >= moonlit.bloom.intensity);
  const reds = siege.lamps.filter((lamp) => lamp.color[1] < 0.4);
  assert.equal(reds.length, 1);
  const fires = siege.lamps.filter((lamp) => lamp.color[1] >= 0.45 && lamp.color[1] <= 0.68);
  assert.equal(fires.length, 2);
  assert.ok(siege.palette.brick.r < 0.5);
  assert.ok(siege.palette.water.b > siege.palette.water.g);
  assert.ok(siege.palette.water.g > siege.palette.water.r);
});
