import assert from "node:assert/strict";
import test from "node:test";
import { Box3, Scene, Vector3 } from "@vrpai/sdk";
import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import { planStage } from "./stage-plan.mjs";
import { stageTheme } from "./stage-themes.mjs";
import {
  CANOPY,
  CANOPY_SKINS,
  canopyColor,
  canopyGeometry,
  canopyMaterial,
  canopyMetrics,
  canopyMetricsBySkin,
  canopySkinForBiome,
  createCanopy,
} from "./tile-canopy.mjs";
import { createTankModel } from "./tank-models.mjs";

function installCanvasStub() {
  const previous = globalThis.document;
  const canvases = [];
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") throw new Error(`unexpected tag: ${tag}`);
      const canvas = { width: 0, height: 0, calls: [] };
      const context = {
        fillStyle: "",
        strokeStyle: "",
        lineWidth: 0,
        fillRect(x, y, width, height) {
          canvas.calls.push({ style: context.fillStyle, x, y, width, height });
        },
        clearRect(x, y, width, height) {
          canvas.calls.push({ style: null, x, y, width, height });
        },
        strokeRect() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        arc() {},
        fill() {},
        stroke() {},
      };
      canvas.getContext = () => context;
      canvases.push(canvas);
      return canvas;
    },
  };
  return () => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  };
}

function luma(hex) {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  return ((value >> 16) & 255) * 0.2126 + ((value >> 8) & 255) * 0.7152 + (value & 255) * 0.0722;
}

function coverage(canvas) {
  const mask = new Uint8Array(128 * 128);
  for (const call of canvas.calls) {
    const value = call.style === null ? 0 : 1;
    for (let y = Math.max(0, call.y); y < Math.min(128, call.y + call.height); y += 1) {
      for (let x = Math.max(0, call.x); x < Math.min(128, call.x + call.width); x += 1) {
        mask[y * 128 + x] = value;
      }
    }
  }
  return mask.reduce((total, value) => total + value, 0) / (128 * 128);
}

function makeHarness({ level = 6, reducedMotion = false, biome, palette, tiles } = {}) {
  const theme = biome ? { biome, palette: palette ?? stageTheme(level).palette } : stageTheme(level);
  const scene = new Scene();
  const view = createCanopy({ app: { scene }, theme, reducedMotion });
  const plan = planStage(STAGES[level - 1], GRID);
  const treeTiles = tiles ?? plan.tiles.filter((tile) => tile.kind === "trees");
  const effects = {
    add(object) {
      scene.add(object);
    },
    drop(object) {
      scene.remove(object);
    },
  };
  view.bind(treeTiles, effects);
  return { scene, view, tiles: treeTiles };
}

test("four skins stay inside the triangle budget and stand taller than a tank", () => {
  const metrics = canopyMetricsBySkin();
  assert.deepEqual(Object.keys(metrics), [...CANOPY_SKINS]);
  const tank = new Box3().setFromObject(createTankModel("player").root);
  const tankHeight = tank.getSize(new Vector3()).y;
  for (const skin of CANOPY_SKINS) {
    assert.ok(metrics[skin].triangles > 0, `${skin} has triangles`);
    assert.ok(metrics[skin].triangles <= CANOPY.maxTriangles, `${skin} ${metrics[skin].triangles} <= ${CANOPY.maxTriangles}`);
    assert.ok(metrics[skin].top > tankHeight, `${skin} top ${metrics[skin].top} above tank ${tankHeight}`);
  }
  assert.equal(canopySkinForBiome("courtyard"), "broadleaf");
  assert.equal(canopySkinForBiome("desert"), "palm");
  assert.equal(canopySkinForBiome("river"), "pine");
  assert.equal(canopySkinForBiome("citadel"), "net");
  assert.equal(canopySkinForBiome("siege"), "pine");
});

test("every skin has its own geometry with the uv2 layout and a top-lit albedo", () => {
  const restore = installCanvasStub();
  try {
    const geometries = new Set();
    for (const skin of CANOPY_SKINS) {
      const geometry = canopyGeometry(skin);
      geometries.add(geometry);
      const position = geometry.getAttribute("position");
      const uv2 = geometry.getAttribute("uv2");
      assert.ok(position && uv2, `${skin} has uv2`);
      assert.equal(uv2.itemSize, 2);
      assert.equal(uv2.count, position.count);
      assert.equal(geometry.getIndex().count / 3, canopyMetrics(skin).triangles);
    }
    assert.equal(geometries.size, CANOPY_SKINS.length);

    const tint = { r: 0.21, g: 0.47, b: 0.19 };
    const calls = [];
    for (const [index, skin] of CANOPY_SKINS.entries()) {
      assert.deepEqual(canopyColor(skin, tint), canopyColor(skin, tint));
      const material = canopyMaterial(skin, { r: 0.11 + index * 0.07, g: 0.47, b: 0.19 });
      const canvas = material.map.canvas;
      assert.ok(canvas.calls.length > 0, `${skin} paints an albedo`);
      calls.push({ skin, canvas, material });
    }

    const broadleaf = calls[0].canvas;
    const bands = broadleaf.calls.filter((call) => call.width === 128 && call.height === 4);
    assert.ok(bands.length >= 32);
    assert.ok(luma(bands[0].style) > luma(bands[bands.length - 1].style), "top band lighter than the underside");
    assert.ok(bands[0].y > bands[bands.length - 1].y, "the light band paints the v=1 edge");
    assert.ok(coverage(broadleaf) > 0.95);

    const net = calls[3];
    assert.equal(net.material.transparent, true);
    assert.equal(net.material.alphaTest, 0.5);
    assert.ok(net.material.side === 2);
    const netCoverage = coverage(net.canvas);
    assert.ok(netCoverage > 0.55 && netCoverage < 0.95, `the net albedo keeps alpha holes (${netCoverage.toFixed(2)})`);
  } finally {
    restore();
  }
});

test("stage 6 draws one canopy mesh per tree tile and shares geometry and material", () => {
  const restore = installCanvasStub();
  try {
    const { scene, view, tiles } = makeHarness({ level: 6 });
    assert.equal(tiles.length, 25);
    const canopies = scene.children.filter((object) => object.name.startsWith("trees:canopy:"));
    assert.equal(canopies.length, 25);
    assert.equal(scene.children.some((object) => object.name.startsWith("trees:trunk:")), false);
    assert.equal(scene.children.some((object) => object.name.startsWith("trees:crown:")), false);
    const geometry = new Set(canopies.map((mesh) => mesh.geometry));
    const material = new Set(canopies.map((mesh) => mesh.material));
    assert.equal(geometry.size, 1);
    assert.equal(material.size, 1);
    assert.equal(canopies[0].geometry, canopyGeometry(view.skin));
    assert.equal(view.snapshot().tiles, 25);
  } finally {
    restore();
  }
});

test("sway stays inside the amplitude, phases off the cell hash, and stops under reduced motion", () => {
  const restore = installCanvasStub();
  try {
    const still = makeHarness({ level: 6, reducedMotion: true });
    for (let step = 0; step < 4; step += 1) {
      assert.equal(still.view.update(0.5, null), false);
    }
    for (const mesh of still.scene.children) assert.equal(mesh.rotation.y, 0);

    const first = makeHarness({ level: 6 });
    const second = makeHarness({ level: 6 });
    assert.equal(first.view.update(1.3, null), true);
    assert.equal(second.view.update(1.3, null), true);
    const limit = (CANOPY.swayDegrees * Math.PI) / 180 + 1e-9;
    const swaying = first.scene.children.filter((object) => object.name.startsWith("trees:canopy:"));
    assert.ok(swaying.length > 2);
    const angles = [];
    for (const node of swaying) {
      angles.push(node.rotation.y);
      assert.ok(Math.abs(node.rotation.y) <= limit);
    }
    assert.ok(new Set(angles.map((angle) => angle.toFixed(6))).size > 1);
    for (const node of first.scene.children) {
      const twin = second.scene.children.find((object) => object.name === node.name);
      assert.equal(node.rotation.y, twin.rotation.y);
    }
    const settled = swaying[0].rotation.y;
    assert.equal(first.view.update(0, null), false);
    assert.equal(swaying[0].rotation.y, settled);
  } finally {
    restore();
  }
});

test("the locator ring sits over a live canopy at the player and hides otherwise", () => {
  const restore = installCanvasStub();
  try {
    const { scene, view, tiles } = makeHarness({ level: 6 });
    const tile = tiles[0];
    const ring = view.ring;
    assert.ok(ring);
    assert.equal(scene.children.includes(ring), false);
    assert.ok(ring.geometry.getAttribute("uv2"));

    assert.equal(view.update(0, { x: tile.x, y: tile.z }), true);
    assert.equal(scene.children.includes(ring), true);
    assert.equal(ring.position.x, tile.x);
    assert.equal(ring.position.z, tile.z);
    assert.ok(ring.position.y > view.top);
    assert.equal(view.snapshot().locator, true);

    assert.equal(view.update(0, { x: tile.x + 40, y: tile.z }), true);
    assert.equal(scene.children.includes(ring), false);
    assert.equal(view.snapshot().locator, false);

    view.destroy(`${tile.column},${tile.row}`);
    assert.equal(view.update(0, { x: tile.x, y: tile.z }), false);
    assert.equal(scene.children.includes(ring), false);
    assert.equal(view.snapshot().locator, false);
  } finally {
    restore();
  }
});

test("a destroyed canopy leaves a stump in its place and a rebuild restores it from the tile state", () => {
  const restore = installCanvasStub();
  try {
    const { scene, view, tiles } = makeHarness({ level: 6 });
    const tile = tiles[0];
    const key = `${tile.column},${tile.row}`;
    const mesh = scene.children.find((object) => object.name === `trees:canopy:${tile.column}:${tile.row}`);
    assert.equal(view.destroy(key), true);
    assert.equal(view.destroy(key), false);
    assert.equal(scene.children.includes(mesh), false);
    const stump = scene.children.find((object) => object.name === `trees:stump:${tile.column}:${tile.row}`);
    assert.ok(stump);
    assert.equal(stump.position.x, tile.x);
    assert.equal(stump.position.z, tile.z);
    assert.ok(stump.geometry.getIndex().count > 0);
    assert.equal(view.snapshot().destroyed, 1);

    assert.equal(view.restore(key), true);
    assert.equal(scene.children.includes(stump), false);
    assert.equal(scene.children.includes(mesh), true);
    assert.equal(view.snapshot().destroyed, 0);

    view.destroy(key);
    const rebuilt = makeHarness({ level: 6 });
    const dead = rebuilt.tiles[0];
    const deadKey = `${dead.column},${dead.row}`;
    rebuilt.view.destroy(deadKey);
    assert.ok(rebuilt.scene.children.find((object) => object.name === `trees:stump:${dead.column}:${dead.row}`));
    assert.equal(rebuilt.scene.children.find((object) => object.name === `trees:canopy:${dead.column}:${dead.row}`), undefined);
  } finally {
    restore();
  }
});

test("each biome selects the skin and palette named by the theme table", () => {
  const restore = installCanvasStub();
  try {
    const cases = [[2, "broadleaf"], [3, "palm"], [5, "pine"], [8, "net"], [9, "pine"]];
    for (const [level, skin] of cases) {
      const { scene, view } = makeHarness({ level });
      assert.equal(view.skin, skin);
      const canopies = scene.children.filter((object) => object.name.startsWith("trees:canopy:"));
      assert.ok(canopies.length > 0);
      assert.equal(canopies[0].material, canopyMaterial(skin, view.color));
      view.dispose();
      assert.equal(scene.children.length, 0);
    }
  } finally {
    restore();
  }
});
