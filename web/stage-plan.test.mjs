import assert from "node:assert/strict";
import test from "node:test";
import {
  SCENERY,
  colorHex,
  frameView,
  planStage,
  stageLevelFromSearch,
} from "./stage-plan.mjs";
import { GRID, STAGES, cellCenter } from "../slice/stage-layouts.mjs";

const REFERENCE = {
  columns: 13,
  rows: 13,
  cellSize: 2,
  groundWidthFactor: 0.3,
  groundY: -0.6,
  boundaryHeight: 2,
  boundaryThickness: 2,
  boundaryOffsetFactor: 0.25,
  elementSizes: {
    brick: { footprint: 1.8, height: 1.5, depth: 1.8 },
    steel: { footprint: 1.8, height: 1.5, depth: 1.8 },
    water: { footprint: 1.8, height: 0.5, depth: 1.8 },
    trees: { footprint: 1.8, height: 2, depth: 1.8 },
    eagle: { footprint: 1.8, height: 2, depth: 1.8 },
  },
  colors: {
    brick: { r: 0.7, g: 0.3, b: 0.2 },
    steel: { r: 0.5, g: 0.5, b: 0.6 },
    water: { r: 0.2, g: 0.4, b: 0.8 },
    trees: { r: 0.2, g: 0.5, b: 0.2 },
    eagle: { r: 0.8, g: 0.7, b: 0.2 },
  },
  rules: {
    brick: { passable: false, destructible: true, health: 2 },
    steel: { passable: false, destructible: false, health: 999 },
    water: { passable: false, destructible: false, health: 999 },
    trees: { passable: true, destructible: true, health: 1 },
    eagle: { passable: false, destructible: true, health: 1 },
  },
  tree: {
    count: 5,
    inset: 0.3,
    scaleMin: 0.7,
    scaleMax: 1.35,
    trunkRadius: 0.1,
    trunkHeight: 0.5,
    crownRadius: 0.4,
    crownY: 0.55,
  },
  waterAlpha: 0.7,
};

test("the shared grid and ten stages drive every plan", () => {
  assert.equal(REFERENCE.columns, GRID.columns);
  assert.equal(REFERENCE.rows, GRID.rows);
  assert.equal(REFERENCE.cellSize, GRID.cellSize);
  assert.equal(STAGES.length, 10);
  for (const stage of STAGES) {
    const plan = planStage(stage, GRID);
    assert.equal(plan.level, stage.level);
    assert.equal(plan.table, stage.table);
    assert.equal(plan.columns, GRID.columns);
    assert.equal(plan.rows, GRID.rows);
    assert.deepEqual(plan.bounds, { x: GRID.bounds.x, y: GRID.bounds.y, w: GRID.bounds.w, h: GRID.bounds.h });
    assert.deepEqual(plan.origin, GRID.origin);
    assert.equal(plan.tiles.length + plan.counts.empty + plan.spawns.length, GRID.columns * GRID.rows);
    const expectedTiles = ["brick", "steel", "water", "trees", "eagle"].reduce(
      (total, element) => total + plan.counts[element],
      0,
    );
    assert.equal(plan.tiles.length, expectedTiles);
    assert.equal(plan.spawns.length, plan.counts.player_spawn + plan.counts.enemy_spawn);
    assert.equal(plan.obstacles.length + plan.cover.length, plan.tiles.length);
  }
});

test("every side scenery matches its map cell and footprint", () => {
  for (const stage of STAGES) {
    const plan = planStage(stage, GRID);
    for (const tile of plan.tiles) {
      const center = cellCenter(tile.column, tile.row);
      assert.equal(tile.x, center.x);
      assert.equal(tile.z, center.y);
      assert.equal(tile.size.width, SCENERY.footprint);
      assert.equal(tile.size.depth, SCENERY.footprint);
      assert.equal(tile.size.height, SCENERY.heights[tile.kind]);
      assert.ok(tile.parts.length >= 1);
    }
  }
});

test("scale constants match the reference map and wall dimensions", () => {
  assert.equal(SCENERY.cellSize, REFERENCE.cellSize);
  assert.equal(SCENERY.footprint, REFERENCE.elementSizes.brick.footprint);
  assert.equal(SCENERY.footprint, REFERENCE.elementSizes.trees.footprint);
  assert.equal(SCENERY.heights.brick, REFERENCE.elementSizes.brick.height);
  assert.equal(SCENERY.heights.steel, REFERENCE.elementSizes.steel.height);
  assert.equal(SCENERY.heights.water, REFERENCE.elementSizes.water.height);
  assert.equal(SCENERY.heights.trees, REFERENCE.elementSizes.trees.height);
  assert.equal(SCENERY.heights.eagle, REFERENCE.elementSizes.eagle.height);
  assert.equal(SCENERY.ground.width, GRID.columns * (REFERENCE.cellSize + REFERENCE.groundWidthFactor));
  assert.equal(SCENERY.ground.depth, GRID.rows * (REFERENCE.cellSize + REFERENCE.groundWidthFactor));
  assert.equal(SCENERY.ground.y, REFERENCE.groundY);
  assert.equal(SCENERY.boundary.span, GRID.columns * REFERENCE.cellSize);
  assert.equal(SCENERY.boundary.length, GRID.columns * REFERENCE.cellSize + REFERENCE.boundaryOffsetFactor * REFERENCE.cellSize * 2);
  assert.equal(SCENERY.boundary.height, REFERENCE.boundaryHeight);
  assert.equal(SCENERY.boundary.thickness, REFERENCE.boundaryThickness);
  assert.equal(SCENERY.boundary.offset, REFERENCE.cellSize * REFERENCE.boundaryOffsetFactor);
});

test("materials match the reference colors and transparency", () => {
  for (const element of ["brick", "steel", "water", "trees", "eagle"]) {
    assert.deepEqual(SCENERY.colors[element], REFERENCE.colors[element]);
  }
  assert.equal(SCENERY.waterOpacity, REFERENCE.waterAlpha);
  assert.equal(SCENERY.steelMetallic, 0.8);
  assert.equal(SCENERY.steelRoughness, 0.2);
  assert.equal(SCENERY.waterMetallic, 0.1);
  assert.equal(SCENERY.waterRoughness, 0.35);
  assert.equal(colorHex(SCENERY.colors.brick), "#b34d33");
  assert.equal(colorHex(SCENERY.colors.water), "#3366cc");
});

test("trees keep the reference scatter, scale and cover rules", () => {
  assert.equal(SCENERY.tree.count, REFERENCE.tree.count);
  assert.equal(SCENERY.tree.inset, REFERENCE.tree.inset);
  assert.equal(SCENERY.tree.scaleMin, REFERENCE.tree.scaleMin);
  assert.equal(SCENERY.tree.scaleMax, REFERENCE.tree.scaleMax);
  assert.equal(SCENERY.tree.trunkRadius, REFERENCE.tree.trunkRadius);
  assert.equal(SCENERY.tree.trunkHeight, REFERENCE.tree.trunkHeight);
  assert.equal(SCENERY.tree.crownRadius, REFERENCE.tree.crownRadius);
  assert.equal(SCENERY.tree.crownY, REFERENCE.tree.crownY);
  for (const stage of STAGES) {
    const plan = planStage(stage, GRID);
    for (const tile of plan.cover) {
      assert.equal(tile.kind, "trees");
      assert.equal(tile.trees.length, REFERENCE.tree.count);
      for (const tree of tile.trees) {
        assert.ok(Math.abs(tree.x - tile.x) <= SCENERY.footprint / 2 - SCENERY.tree.inset);
        assert.ok(Math.abs(tree.z - tile.z) <= SCENERY.footprint / 2 - SCENERY.tree.inset);
        for (const factor of ["x", "y", "z"]) {
          assert.ok(tree.scale[factor] >= REFERENCE.tree.scaleMin && tree.scale[factor] <= REFERENCE.tree.scaleMax);
        }
        assert.ok(tree.crown.y > tree.trunk.y);
        assert.ok(tree.crown.y + tree.crown.radius * tree.scale.y <= 0.5 + REFERENCE.tree.scaleMax);
      }
      assert.ok(tile.concealment.canopyTop > tile.concealment.canopyBottom);
      assert.ok(tile.concealment.canopyTop <= 1.8);
      assert.equal(tile.concealment.passable, true);
      assert.equal(tile.concealment.trees, REFERENCE.tree.count);
    }
  }
});

test("cover and obstacle rules match the reference wall properties", () => {
  for (const element of ["brick", "steel", "water", "trees", "eagle"]) {
    assert.deepEqual(SCENERY.rules[element], REFERENCE.rules[element]);
  }
  assert.equal(SCENERY.rules.trees.passable, true);
  assert.equal(SCENERY.rules.brick.passable, false);
  assert.deepEqual(
    [...new Set(planStage(STAGES[5], GRID).cover.map((tile) => tile.kind))],
    ["trees"],
  );
});

test("spawn markers are markers, never obstacles", () => {
  for (const stage of STAGES) {
    const plan = planStage(stage, GRID);
    const spawnKeys = new Set(plan.spawns.map((spawn) => `${spawn.column},${spawn.row}`));
    for (const tile of plan.tiles) {
      assert.ok(!spawnKeys.has(`${tile.column},${tile.row}`), `spawn cell also holds ${tile.kind}`);
    }
    for (const spawn of plan.spawns) {
      const center = cellCenter(spawn.column, spawn.row);
      assert.equal(spawn.x, center.x);
      assert.equal(spawn.z, center.y);
      assert.ok(spawn.marker.height > 0);
      assert.equal(spawn.marker.emissive, true);
      assert.ok(spawn.kind === "player_spawn" || spawn.kind === "enemy_spawn");
    }
    const enemyRows = plan.spawns.filter((spawn) => spawn.kind === "enemy_spawn");
    assert.equal(enemyRows.length, plan.counts.enemy_spawn);
    assert.ok(plan.spawns.every((spawn) => spawn.row === 0 || spawn.row === GRID.rows - 1));
  }
});

test("the camera fits the playable bounds at every viewport", () => {
  const aspects = [1200 / 849, 440 / 956, 1280 / 800, 2, 0.5, 1];
  for (const stage of STAGES) {
    const plan = planStage(stage, GRID);
    for (const aspect of aspects) {
      const view = frameView(plan, aspect);
      assert.ok(view.distance > 0);
      assert.ok(view.coverage <= 0.98 + 1e-9, `stage ${stage.level} aspect ${aspect} coverage ${view.coverage}`);
      assert.ok(view.coverage >= 0.9, `stage ${stage.level} aspect ${aspect} too loose`);
      assert.equal(view.frame.x, plan.bounds.x - SCENERY.frame.margin);
      assert.equal(view.frame.y, plan.bounds.y - SCENERY.frame.margin);
      assert.equal(view.frame.w, plan.bounds.w + SCENERY.frame.margin * 2);
      assert.equal(view.frame.h, plan.bounds.h + SCENERY.frame.margin * 2);
      for (const point of view.projected) {
        assert.ok(Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1);
        assert.ok(point.depth > view.near);
      }
      for (const [x, z] of [
        [plan.bounds.x, plan.bounds.y],
        [plan.bounds.x + plan.bounds.w, plan.bounds.y],
        [plan.bounds.x, plan.bounds.y + plan.bounds.h],
        [plan.bounds.x + plan.bounds.w, plan.bounds.y + plan.bounds.h],
      ]) {
        const rel = { x: x - view.position.x, y: -view.position.y, z: z - view.position.z };
        const forward = {
          x: -view.position.x / view.distance,
          y: -view.position.y / view.distance,
          z: -view.position.z / view.distance,
        };
        const right = { x: 1, y: 0, z: 0 };
        const up = {
          x: right.y * forward.z - right.z * forward.y,
          y: right.z * forward.x - right.x * forward.z,
          z: right.x * forward.y - right.y * forward.x,
        };
        const depth = rel.x * forward.x + rel.y * forward.y + rel.z * forward.z;
        const ndcX = (rel.x * right.x + rel.y * right.y + rel.z * right.z) / (depth * view.tanX);
        const ndcY = (rel.x * up.x + rel.y * up.y + rel.z * up.z) / (depth * view.tanY);
        assert.ok(Math.abs(ndcX) <= 1 && Math.abs(ndcY) <= 1);
      }
    }
  }
});

test("the stage query selects a level and falls back to one", () => {
  assert.equal(stageLevelFromSearch(""), 1);
  assert.equal(stageLevelFromSearch("?stage=7"), 7);
  assert.equal(stageLevelFromSearch("?level=10"), 10);
  assert.equal(stageLevelFromSearch("?stage=0"), 1);
  assert.equal(stageLevelFromSearch("?stage=11"), 1);
  assert.equal(stageLevelFromSearch("?stage=abc"), 1);
});
