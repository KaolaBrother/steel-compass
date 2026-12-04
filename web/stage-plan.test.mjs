import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  SCENERY,
  colorHex,
  frameView,
  planStage,
  stageLevelFromSearch,
} from "./stage-plan.mjs";
import { GRID, STAGES, cellCenter } from "../slice/stage-layouts.mjs";

const mapSource = await readFile(new URL("../scripts/generators/map_generator.gd", import.meta.url), "utf8");
const wallSource = await readFile(new URL("../scripts/generators/wall_generator.gd", import.meta.url), "utf8");

function numbers(source, pattern, label) {
  const match = pattern.exec(source);
  assert.ok(match, `missing ${label} in the generator source`);
  return match.slice(1).map(Number);
}

const [columns, rows] = numbers(mapSource, /const MAP_SIZE = Vector2\((\d+), (\d+)\)/, "MAP_SIZE");
const [cellSize] = numbers(mapSource, /const CELL_SIZE = ([\d.]+)/, "CELL_SIZE");
const [groundWidthFactor] = numbers(mapSource, /MAP_SIZE\.x \* \(CELL_SIZE \+ ([\d.]+)\)/, "ground width factor");
const [groundY] = numbers(mapSource, /ground_mesh\.position\.y = (-?[\d.]+)/, "ground y");
const [boundaryHeight] = numbers(mapSource, /var wall_height = ([\d.]+)/, "boundary height");
const [boundaryThickness] = numbers(mapSource, /var wall_thickness = ([\d.]+)/, "boundary thickness");
const [boundaryOffsetFactor] = numbers(mapSource, /var wall_offset = CELL_SIZE \* ([\d.]+)/, "boundary offset");

const elementSizes = {};
for (const element of ["BRICK", "STEEL", "WATER", "TREES", "EAGLE"]) {
  const pattern = new RegExp(
    `WallType\\.${element}, Vector3\\(CELL_SIZE \\* ([\\d.]+), ([\\d.]+), CELL_SIZE \\* ([\\d.]+)\\)`,
  );
  const [footprintFactor, height, depthFactor] = numbers(mapSource, pattern, `${element} wall size`);
  elementSizes[element] = {
    footprint: cellSize * footprintFactor,
    height,
    depth: cellSize * depthFactor,
  };
}

const generatorColors = {};
for (const match of wallSource.matchAll(/WallType\.(BRICK|STEEL|WATER|TREES|EAGLE): Color\(([\d.]+), ([\d.]+), ([\d.]+)\)/g)) {
  generatorColors[match[1].toLowerCase()] = {
    r: Number(match[2]),
    g: Number(match[3]),
    b: Number(match[4]),
  };
}

const generatorRules = {};
for (const match of wallSource.matchAll(/WallType\.(BRICK|STEEL|WATER|TREES|EAGLE): \{([^}]*)\}/g)) {
  const body = match[2];
  generatorRules[match[1].toLowerCase()] = {
    passable: /"passable": (true|false)/.exec(body)?.[1] === "true",
    destructible: /"destructible": (true|false)/.exec(body)?.[1] === "true",
    health: Number(/"health": (\d+)/.exec(body)?.[1]),
  };
}

const [treeCount] = numbers(wallSource, /var tree_count = (\d+)/, "tree count");
const [insetA] = numbers(wallSource, /rng\.randf_range\(-size\.x\/2 \+ ([\d.]+), size\.x\/2 - ([\d.]+)\)/, "tree inset");
const [scaleMin, scaleMax] = numbers(wallSource, /tree\.scale = Vector3\(\s*rng\.randf_range\(([\d.]+), ([\d.]+)\),/, "tree scale");
const [trunkRadius] = numbers(wallSource, /trunk\.radius = ([\d.]+)/, "trunk radius");
const [trunkHeight] = numbers(wallSource, /trunk\.height = ([\d.]+)/, "trunk height");
const [crownRadius] = numbers(wallSource, /crown\.radius = ([\d.]+)/, "crown radius");
const [crownY] = numbers(wallSource, /crown\.position\.y = ([\d.]+)/, "crown y");
const [waterAlpha] = numbers(wallSource, /material\.albedo_color\.a = ([\d.]+)/, "water alpha");

test("the shared grid and ten stages drive every plan", () => {
  assert.equal(columns, GRID.columns);
  assert.equal(rows, GRID.rows);
  assert.equal(cellSize, GRID.cellSize);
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

test("scale constants match map_generator and wall_generator", () => {
  assert.equal(SCENERY.cellSize, cellSize);
  assert.equal(SCENERY.footprint, elementSizes.BRICK.footprint);
  assert.equal(SCENERY.footprint, elementSizes.TREES.footprint);
  assert.equal(SCENERY.heights.brick, elementSizes.BRICK.height);
  assert.equal(SCENERY.heights.steel, elementSizes.STEEL.height);
  assert.equal(SCENERY.heights.water, elementSizes.WATER.height);
  assert.equal(SCENERY.heights.trees, elementSizes.TREES.height);
  assert.equal(SCENERY.heights.eagle, elementSizes.EAGLE.height);
  assert.equal(SCENERY.ground.width, GRID.columns * (cellSize + groundWidthFactor));
  assert.equal(SCENERY.ground.depth, GRID.rows * (cellSize + groundWidthFactor));
  assert.equal(SCENERY.ground.y, groundY);
  assert.equal(SCENERY.boundary.span, GRID.columns * cellSize);
  assert.equal(SCENERY.boundary.length, GRID.columns * cellSize + boundaryOffsetFactor * cellSize * 2);
  assert.equal(SCENERY.boundary.height, boundaryHeight);
  assert.equal(SCENERY.boundary.thickness, boundaryThickness);
  assert.equal(SCENERY.boundary.offset, cellSize * boundaryOffsetFactor);
});

test("materials match the wall generator colors and transparency", () => {
  for (const element of ["brick", "steel", "water", "trees", "eagle"]) {
    assert.deepEqual(SCENERY.colors[element], generatorColors[element]);
  }
  assert.equal(SCENERY.waterOpacity, waterAlpha);
  assert.equal(SCENERY.steelMetallic, 0.8);
  assert.equal(SCENERY.steelRoughness, 0.2);
  assert.equal(SCENERY.waterMetallic, 0.1);
  assert.equal(SCENERY.waterRoughness, 0);
  assert.equal(colorHex(SCENERY.colors.brick), "#b34d33");
  assert.equal(colorHex(SCENERY.colors.water), "#3366cc");
});

test("trees keep the generator's scatter, scale and cover rules", () => {
  assert.equal(SCENERY.tree.count, treeCount);
  assert.equal(SCENERY.tree.inset, insetA);
  assert.equal(SCENERY.tree.scaleMin, scaleMin);
  assert.equal(SCENERY.tree.scaleMax, scaleMax);
  assert.equal(SCENERY.tree.trunkRadius, trunkRadius);
  assert.equal(SCENERY.tree.trunkHeight, trunkHeight);
  assert.equal(SCENERY.tree.crownRadius, crownRadius);
  assert.equal(SCENERY.tree.crownY, crownY);
  for (const stage of STAGES) {
    const plan = planStage(stage, GRID);
    for (const tile of plan.cover) {
      assert.equal(tile.kind, "trees");
      assert.equal(tile.trees.length, treeCount);
      for (const tree of tile.trees) {
        assert.ok(Math.abs(tree.x - tile.x) <= SCENERY.footprint / 2 - SCENERY.tree.inset);
        assert.ok(Math.abs(tree.z - tile.z) <= SCENERY.footprint / 2 - SCENERY.tree.inset);
        for (const factor of ["x", "y", "z"]) {
          assert.ok(tree.scale[factor] >= scaleMin && tree.scale[factor] <= scaleMax);
        }
        assert.ok(tree.crown.y > tree.trunk.y);
        assert.ok(tree.crown.y + tree.crown.radius * tree.scale.y <= 0.5 + scaleMax);
      }
      assert.ok(tile.concealment.canopyTop > tile.concealment.canopyBottom);
      assert.ok(tile.concealment.canopyTop <= 1.7);
      assert.equal(tile.concealment.passable, true);
      assert.equal(tile.concealment.trees, treeCount);
    }
  }
});

test("cover and obstacle rules match the wall generator properties", () => {
  for (const element of ["brick", "steel", "water", "trees", "eagle"]) {
    assert.deepEqual(SCENERY.rules[element], generatorRules[element]);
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
