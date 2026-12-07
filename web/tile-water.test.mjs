import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import { planStage } from "./stage-plan.mjs";
import { stageTheme } from "./stage-themes.mjs";
import {
  TILE_WATER,
  clusterOutline,
  clusterWaterCells,
  createTileWater,
  rippleField,
  waterAlbedoField,
} from "./tile-water.mjs";

function installCanvasStub() {
  const previous = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") throw new Error(`unexpected tag: ${tag}`);
      return {
        width: 0,
        height: 0,
        getContext() {
          return {
            fillStyle: "",
            strokeStyle: "",
            lineWidth: 0,
            createImageData(width, height) {
              return { width, height, data: new Uint8ClampedArray(width * height * 4) };
            },
            putImageData() {},
            fillRect() {},
            strokeRect() {},
            beginPath() {},
            moveTo() {},
            lineTo() {},
            arc() {},
            fill() {},
            stroke() {},
          };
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

function luma(field, index) {
  const o = index * 4;
  return 0.2126 * field.data[o] + 0.7152 * field.data[o + 1] + 0.0722 * field.data[o + 2];
}

function colorLuma(color) {
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
}

test("clusterWaterCells groups edge-adjacent water tiles only", () => {
  const lShape = [
    { column: 0, row: 0 },
    { column: 1, row: 0 },
    { column: 0, row: 1 },
  ];
  const clusters = clusterWaterCells(lShape);
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].length, 3);

  const apart = clusterWaterCells([...lShape, { column: 4, row: 4 }, { column: 5, row: 4 }]);
  assert.equal(apart.length, 2);
  assert.deepEqual(apart.map((cluster) => cluster.length).sort(), [2, 3]);
});

test("clusterOutline traces one loop for an L cluster and two loops for a ring", () => {
  const lCells = [
    { column: 0, row: 0 },
    { column: 1, row: 0 },
    { column: 0, row: 1 },
  ];
  const lLoops = clusterOutline(lCells);
  assert.equal(lLoops.length, 1);
  assert.equal(lLoops[0].length, 8);
  for (const vertex of lLoops[0]) {
    assert.equal(vertex.x * 2, Math.round(vertex.x * 2));
    assert.equal(vertex.z * 2, Math.round(vertex.z * 2));
  }

  const ringCells = [];
  for (let column = 0; column < 3; column += 1) {
    for (let row = 0; row < 3; row += 1) {
      if (column === 1 && row === 1) continue;
      ringCells.push({ column, row });
    }
  }
  const ringLoops = clusterOutline(ringCells);
  assert.equal(ringLoops.length, 2);
  assert.deepEqual(ringLoops.map((loop) => loop.length).sort((a, b) => a - b), [4, 12]);
});

test("waterAlbedoField darkens the middle and lightens the edge deterministically", () => {
  const size = 64;
  const cells = [];
  for (let column = -1; column <= 1; column += 1) {
    for (let row = -1; row <= 1; row += 1) {
      cells.push({ column, row });
    }
  }
  const palette = { water: { r: 0.25, g: 0.5, b: 0.75 } };
  const domain = { x0: -3.4, z0: -3.4, x1: 3.4, z1: 3.4, w: 6.8, h: 6.8 };
  const field = waterAlbedoField({ cells, originX: 0, originZ: 0, cellSize: 2, domain, palette, size });
  const again = waterAlbedoField({ cells, originX: 0, originZ: 0, cellSize: 2, domain, palette, size });
  assert.deepEqual([...field.data.slice(0, 64)], [...again.data.slice(0, 64)]);

  const center = (Math.floor(size / 2) * size + Math.floor(size / 2));
  const edge = (Math.floor(size / 2) * size + 59);
  const outside = (Math.floor(size / 2) * size + 2);
  assert.ok(luma(field, center) < luma(field, edge));
  assert.ok(luma(field, outside) > luma(field, center));
});

test("rippleField has soft rings that fade at the rim", () => {
  const field = rippleField(64);
  let maxAlpha = 0;
  let rimAlpha = 0;
  for (let j = 0; j < 64; j += 1) {
    for (let i = 0; i < 64; i += 1) {
      const alpha = field.data[(j * 64 + i) * 4 + 3];
      maxAlpha = Math.max(maxAlpha, alpha);
      if (i === 2 || j === 2 || i === 61 || j === 61) rimAlpha = Math.max(rimAlpha, alpha);
    }
  }
  assert.ok(maxAlpha > 100);
  assert.ok(rimAlpha < maxAlpha * 0.4);
});

test("water reads darker than ground in the day biomes and stays distinct at night", () => {
  for (const level of [1, 3, 5]) {
    const { palette } = stageTheme(level);
    assert.ok(colorLuma(palette.water) * 0.5 < colorLuma(palette.ground), `level ${level} water should be darker than ground`);
  }
  for (const level of [8, 9, 10]) {
    const { palette } = stageTheme(level);
    assert.ok(Math.abs(colorLuma(palette.water) - colorLuma(palette.ground)) > 0.15, `level ${level} water should stay distinct from ground`);
  }
});

test("bind renders one surface, one bank and pooled ripples per cluster and update animates them", () => {
  const restore = installCanvasStub();
  try {
    const app = makeApp();
    const plan = planStage(STAGES[3], GRID);
    const water = createTileWater(app.scene);
    water.bind(plan, stageTheme(plan.level));

    const expectedClusters = clusterWaterCells(plan.tiles.filter((tile) => tile.kind === "water")).length;
    const snap = water.snapshot();
    assert.equal(snap.clusters, expectedClusters);
    assert.equal(snap.surfaces, expectedClusters);
    assert.equal(snap.banks, expectedClusters);
    assert.ok(snap.ripples > 0);
    assert.ok(snap.ripples <= expectedClusters * TILE_WATER.rippleCardsMax);

    const surfaces = app.scene.children.filter((obj) => obj.name.startsWith("water:surface:"));
    const banks = app.scene.children.filter((obj) => obj.name.startsWith("water:bank:"));
    const ripples = app.scene.children.filter((obj) => obj.name.startsWith("water:ripple:"));
    assert.equal(surfaces.length, expectedClusters);
    assert.equal(banks.length, expectedClusters);
    assert.equal(ripples.length, snap.ripples);
    for (const mesh of [...surfaces, ...banks]) {
      assert.equal(mesh.geometry.getAttribute("uv2").itemSize, 2);
      assert.equal(mesh.geometry.getAttribute("position").getY(0) > -0.56, true);
    }
    for (const mesh of ripples) {
      assert.equal(mesh.geometry.getAttribute("uv2").itemSize, 2);
      assert.equal(mesh.material.transparent, true);
      assert.equal(mesh.material.depthWrite, false);
    }
    const perCluster = new Map();
    for (const mesh of ripples) {
      const clusterIndex = Number(mesh.name.split(":")[2]);
      perCluster.set(clusterIndex, (perCluster.get(clusterIndex) ?? 0) + 1);
    }
    assert.equal(perCluster.size, expectedClusters);
    for (const count of perCluster.values()) assert.ok(count <= TILE_WATER.rippleCardsMax);

    const first = ripples.map((mesh) => ({ x: mesh.position.x, z: mesh.position.z, opacity: mesh.material.opacity }));
    assert.equal(water.update(0.5), true);
    const second = ripples.map((mesh) => ({ x: mesh.position.x, z: mesh.position.z, opacity: mesh.material.opacity }));
    assert.notDeepEqual(first, second);

    water.clear();
    assert.equal(app.scene.children.length, 0);
    assert.equal(water.update(0.5), false);
    assert.equal(water.snapshot().clusters, 0);

    water.bind(plan, stageTheme(plan.level));
    assert.equal(water.snapshot().clusters, expectedClusters);
    water.bind(planStage(STAGES[0], GRID), stageTheme(1));
    const other = water.snapshot();
    assert.ok(other.clusters >= 1);
    assert.equal(other.surfaces, other.clusters);
    water.clear();
  } finally {
    restore();
  }
});
