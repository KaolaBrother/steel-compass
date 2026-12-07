import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { GRID, STAGES } from "../../slice/stage-layouts.mjs";
import { planStage } from "../stage-plan.mjs";
import { stageTheme } from "../stage-themes.mjs";
import {
  CITADEL,
  CITADEL_PALETTE,
  CITADEL_STAGE_THEMES,
  SEARCHLIGHT,
  STEAM_VENTS,
  createCitadelKit,
  searchlightAt,
  surroundMeshes,
} from "./citadel.mjs";

function installCanvasStub() {
  const previous = globalThis.document;
  const gradient = () => ({ addColorStop() {} });
  const context = new Proxy({}, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === "createLinearGradient" || key === "createRadialGradient") return gradient;
      if (key === "measureText") return () => ({ width: 0 });
      return () => {};
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    },
  });
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") throw new Error(`unexpected tag: ${tag}`);
      return { width: 0, height: 0, getContext: () => context };
    },
  };
  return () => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  };
}

function makeLightPool() {
  const aims = [];
  const parks = [];
  return {
    aims,
    parks,
    aimLamp(index, light) {
      aims.push({ index, ...light });
      return true;
    },
    parkLamp(index) {
      parks.push(index);
      return true;
    },
  };
}

function luma(color) {
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
}

function setup(level = 8, options = {}) {
  const restore = installCanvasStub();
  const app = { scene: new Scene() };
  const plan = planStage(STAGES[level - 1], GRID);
  const theme = stageTheme(level);
  const kit = createCitadelKit({ reducedMotion: options.reducedMotion ?? false });
  if (options.lightPool) kit.attachLightPool(options.lightPool);
  kit.select(theme);
  const objects = kit.buildShell({ plan, palette: theme.palette });
  for (const object of objects) app.scene.add(object);
  return { restore, app, plan, theme, kit, objects };
}

test("the kit theme keeps four lamps per stage and a sodium night with a searchlight", () => {
  assert.equal(CITADEL_STAGE_THEMES[7].lamps.length, CITADEL.lamps);
  assert.equal(CITADEL_STAGE_THEMES[8].lamps.length, CITADEL.lamps);
  const seven = CITADEL_STAGE_THEMES[7];
  assert.ok(seven.lamps.every((lamp) => lamp.color[0] > lamp.color[2] && lamp.intensity >= 20));
  assert.ok(seven.sun.intensity >= 0.8 && seven.sun.intensity <= 1.2);
  const eight = CITADEL_STAGE_THEMES[8];
  const searchlight = eight.lamps[3];
  assert.ok(searchlight.color[1] > 0.8 && searchlight.color[2] > 0.6);
  assert.ok(eight.sun.intensity < seven.sun.intensity);
  assert.ok(eight.clear[0] < seven.clear[0]);
  assert.ok(luma(CITADEL_PALETTE.steel) > luma(CITADEL_PALETTE.perimeter) + 0.15);
  assert.ok(luma(CITADEL_PALETTE.ground) >= 0.4 && luma(CITADEL_PALETTE.ground) <= 0.75);
});

test("the searchlight path is deterministic, bounded and periodic", () => {
  const first = searchlightAt(3.25);
  assert.deepEqual(searchlightAt(3.25), first);
  const period = SEARCHLIGHT.periodSeconds;
  const later = searchlightAt(3.25 + period);
  assert.ok(Math.abs(later.x - first.x) < 1e-9 && Math.abs(later.z - first.z) < 1e-9);
  for (let seconds = 0; seconds <= 240; seconds += 0.25) {
    const point = searchlightAt(seconds);
    assert.ok(Math.abs(point.x) <= 12);
    assert.ok(Math.abs(point.z) <= 12);
  }
  assert.notDeepEqual(searchlightAt(1), searchlightAt(2));
});

test("the kit builds ground, four perimeter walls and exactly three surround meshes", () => {
  const { restore, app, kit, objects } = setup(7);
  try {
    const floor = objects.find((object) => object.name === "citadel:ground");
    const skirt = objects.find((object) => object.name === "citadel:skirt");
    assert.ok(floor && skirt);
    assert.ok(floor.material.map);
    assert.ok(skirt.material.map);
    assert.notEqual(floor.material, skirt.material);
    assert.equal(objects.filter((object) => object.name.startsWith("citadel:perimeter:")).length, 4);
    const surround = objects.filter((object) => object.name.startsWith("surround:"));
    assert.equal(surround.length, 3);
    assert.deepEqual(surroundMeshes().map((entry) => entry.name), ["surround:metal", "surround:concrete", "surround:emissive"]);
    assert.equal(objects.some((object) => object.name.startsWith("citadel:steam:")), false);
    assert.equal(objects.some((object) => object.name === "citadel:searchlight:cone"), false);
    assert.equal(app.scene.children.length, objects.length);
    for (const object of objects) {
      assert.equal(object._type, "Mesh");
      assert.ok(object.geometry.getAttribute("uv2"));
    }
    assert.equal(kit.snapshot().surroundMeshes, 3);
  } finally {
    restore();
  }
});

test("stage eight pools four steam cards and one hidden searchlight cone", () => {
  const { restore, objects, kit } = setup(8);
  try {
    const steam = objects.filter((object) => object.name.startsWith("citadel:steam:"));
    assert.equal(steam.length, STEAM_VENTS.length);
    for (const card of steam) {
      assert.equal(card.material.transparent, true);
      assert.ok(card.geometry.getAttribute("uv2"));
    }
    const cone = objects.find((object) => object.name === "citadel:searchlight:cone");
    assert.ok(cone);
    assert.equal(cone.material.transparent, true);
    assert.ok(cone.geometry.getAttribute("uv2"));
    assert.equal(cone.visible, true);
    assert.equal(kit.snapshot().coneVisible, true);
  } finally {
    restore();
  }
});

test("the stage-eight searchlight moves the fourth lamp and stays off under reduced motion", () => {
  const pool = makeLightPool();
  const { restore, kit, objects } = setup(8, { lightPool: pool });
  try {
    const cone = objects.find((object) => object.name === "citadel:searchlight:cone");
    const before = { x: cone.position.x, z: cone.position.z };
    kit.update(0.016, 4.5);
    const after = { x: cone.position.x, z: cone.position.z };
    assert.notDeepEqual(after, before);
    assert.deepEqual(after, searchlightAt(4.5));
    assert.equal(pool.aims.length > 0, true);
    assert.equal(pool.aims.at(-1).index, CITADEL.searchlightLamp);
    assert.ok(pool.aims.at(-1).intensity > 0);
    kit.dispose();
    assert.equal(pool.parks.includes(CITADEL.searchlightLamp), true);
    assert.equal(cone.visible, false);
  } finally {
    restore();
  }
  const reducedPool = makeLightPool();
  const reduced = setup(8, { lightPool: reducedPool, reducedMotion: true });
  try {
    const cone = reduced.objects.find((object) => object.name === "citadel:searchlight:cone");
    assert.equal(reduced.kit.snapshot().reducedMotion, true);
    assert.equal(cone.visible, false);
    assert.equal(reducedPool.aims.length, 0);
    assert.equal(reducedPool.parks.includes(CITADEL.searchlightLamp), true);
    const steam = reduced.objects.filter((object) => object.name.startsWith("citadel:steam:"));
    const first = { y: steam[0].position.y, opacity: steam[0].material.opacity };
    assert.equal(reduced.kit.update(0.016, 4.5), false);
    assert.deepEqual({ y: steam[0].position.y, opacity: steam[0].material.opacity }, first);
  } finally {
    reduced.restore();
  }
});

test("stage seven keeps its four sodium lamps and never aims the searchlight", () => {
  const pool = makeLightPool();
  const { restore, kit } = setup(7, { lightPool: pool });
  try {
    kit.update(0.016, 5);
    assert.equal(pool.aims.length, 0);
    assert.equal(pool.parks.length, 0);
    assert.equal(kit.snapshot().lamps, 4);
    assert.equal(kit.snapshot().level, 7);
  } finally {
    restore();
  }
});
