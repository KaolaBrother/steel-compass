import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { GHOST } from "../slice/tuning.mjs";
import { createSlice, stepSlice } from "../slice/game-slice.mjs";
import { createDefenderBot } from "../slice/sim-harness.mjs";
import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import {
  BATTLE_SCARS,
  SCAR_LAYERS,
  createBattleScars,
  rubbleParts,
  rubbleVariant,
  scarGeometry,
  scorchHeight,
  scorchTexture,
  wreckParts,
} from "./battle-scars.mjs";
import { SCENERY } from "./stage-plan.mjs";
import { buildStageScene } from "./stage-scene.mjs";
import { stageTheme } from "./stage-themes.mjs";

const GROUND_TOP = SCENERY.ground.y + SCENERY.ground.thickness / 2;

function installCanvasStub(onContext) {
  const previous = globalThis.document;
  const gradient = { addColorStop() {} };
  const context = new Proxy({}, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === "createRadialGradient" || key === "createLinearGradient") return () => gradient;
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
      return {
        width: 0,
        height: 0,
        getContext(type, options) {
          onContext?.(type, options);
          return context;
        },
      };
    },
  };
  return () => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  };
}

function withCanvas(run, onContext) {
  const restore = installCanvasStub(onContext);
  try {
    return run();
  } finally {
    restore();
  }
}

test("scorch canvases select a readback context before the renderer requests pixels", () => {
  let first;
  withCanvas(() => {
    const texture = scorchTexture(0);
    assert.deepEqual([texture.width, texture.height], [64, 64]);
    assert.deepEqual(first, { type: "2d", options: { willReadFrequently: true } });
  }, (type, options) => { first ??= { type, options }; });
});

function countMeshes(node) {
  let count = node._type === "Mesh" ? 1 : 0;
  for (const child of node.children ?? []) count += countMeshes(child);
  return count;
}

function stageFixture(level = 2) {
  const app = { scene: new Scene() };
  const stage = STAGES[level - 1];
  const theme = stageTheme(level);
  const stageScene = buildStageScene(stage, GRID, app, theme);
  return { app, stage, theme, stageScene };
}

function wallsFrom(stageScene, dead = () => false) {
  const walls = new Map();
  for (const [key, cell] of stageScene.walls.cells) {
    walls.set(key, { element: cell.tile.kind, alive: !dead(key, cell), health: 1, missileHits: 0 });
  }
  return walls;
}

function brickKeys(stageScene) {
  return [...stageScene.walls.cells].filter(([, cell]) => cell.tile.kind === "brick").map(([key]) => key);
}

function maxY(geometry) {
  const positions = geometry.getAttribute("position").array;
  let top = -Infinity;
  for (let index = 1; index < positions.length; index += 3) top = Math.max(top, positions[index]);
  return top;
}

function sceneMesh(scene, name) {
  return scene.children.find((child) => child.name === name);
}

test("the layer table keeps ground, scars, spawn pads, telegraphs and pickup rings in order", () => {
  const order = SCAR_LAYERS.map((layer) => layer.name);
  assert.deepEqual(order, ["ground", "tracks", "scorch", "rubbleDust", "wreckStain", "spawnPads", "telegraphs", "pickupRings"]);
  for (let index = 1; index < SCAR_LAYERS.length; index += 1) {
    assert.ok(SCAR_LAYERS[index].y >= SCAR_LAYERS[index - 1].y, `${order[index]} sits above ${order[index - 1]}`);
  }
  const spawnPads = SCAR_LAYERS.find((layer) => layer.name === "spawnPads").y;
  assert.ok(scorchHeight(BATTLE_SCARS.scorchCap - 1) < SCAR_LAYERS.find((layer) => layer.name === "rubbleDust").y);
  assert.ok(SCAR_LAYERS.find((layer) => layer.name === "wreckStain").y < spawnPads);
  assert.equal(spawnPads, SCENERY.spawnMarker.lift + SCENERY.spawnMarker.height / 2);
  assert.ok(scorchHeight(1) - scorchHeight(0) > 0);
});

test("rubble piles merge five to seven chunks under the height cap and wrecks two or three under theirs", () => {
  for (let variant = 0; variant < 3; variant += 1) {
    const rubble = rubbleParts(variant);
    const chunks = rubble.filter((part) => part.kind === "box").length;
    assert.ok(chunks >= 5 && chunks <= 7, `rubble variant ${variant} has ${chunks} chunks`);
    assert.equal(rubble.filter((part) => part.kind === "stain").length, 1);
    assert.equal(wreckParts(variant).filter((part) => part.kind === "stain").length, 1);
    const wreck = wreckParts(variant);
    const wreckChunks = wreck.filter((part) => part.kind === "box").length;
    assert.ok(wreckChunks >= 2 && wreckChunks <= 3, `wreck variant ${variant} has ${wreckChunks} chunks`);
    const rubbleGeometry = scarGeometry(rubble);
    const wreckGeometry = scarGeometry(wreck);
    assert.ok(maxY(rubbleGeometry) <= BATTLE_SCARS.rubbleMaxHeight + 1e-6);
    assert.ok(maxY(wreckGeometry) <= BATTLE_SCARS.wreckMaxHeight + 1e-6);
    for (const geometry of [rubbleGeometry, wreckGeometry]) {
      const positions = geometry.getAttribute("position");
      assert.equal(geometry.getAttribute("uv2").count, positions.count);
      assert.equal(geometry._toJSON().shape, "custom_mesh");
    }
  }
  for (const parts of [rubbleParts(1), wreckParts(1)]) {
    const stain = scarGeometry(parts.filter((part) => part.kind === "stain"));
    const positions = stain.getAttribute("position").array;
    const index = stain.getIndex().array;
    for (let triangle = 0; triangle < index.length; triangle += 3) {
      const [a, b, c] = [index[triangle], index[triangle + 1], index[triangle + 2]].map((vertex) => positions.slice(vertex * 3, vertex * 3 + 3));
      const ux = b[0] - a[0], uz = b[2] - a[2], vx = c[0] - a[0], vz = c[2] - a[2];
      assert.ok(uz * vx - ux * vz > 0, "stain triangles face up");
    }
  }
  const variants = new Set();
  for (let column = 0; column < GRID.columns; column += 1) {
    for (let row = 0; row < GRID.rows; row += 1) variants.add(rubbleVariant(column, row));
  }
  assert.deepEqual([...variants].sort(), [0, 1, 2]);
});

test("a destroyed brick swaps its wall mesh for one rubble mesh and a revived wall swaps back", () => {
  withCanvas(() => {
    const { app, theme, stageScene } = stageFixture(2);
    const scars = createBattleScars(app.scene, { groundTop: GROUND_TOP });
    const bricks = brickKeys(stageScene);
    assert.ok(bricks.length > 10);
    scars.bind(stageScene, { stage: { walls: wallsFrom(stageScene) } }, theme);
    const start = countMeshes(app.scene);
    const dead = new Set(bricks);
    const walls = wallsFrom(stageScene, (key) => dead.has(key));
    for (const key of bricks) stageScene.removeCell(key);
    assert.equal(scars.update(1 / 60, [], { stage: { walls } }), true);
    assert.equal(countMeshes(app.scene), start);
    assert.equal(scars.snapshot().rubble.length, bricks.length);
    const [column, row] = bricks[0].split(",").map(Number);
    const pile = sceneMesh(app.scene, `scar:rubble:${column}:${row}`);
    assert.ok(pile, "rubble mesh in scene");
    assert.equal(pile.position.y, GROUND_TOP);
    assert.equal(stageScene.walls.cells.get(bricks[0]).entry.mesh.parent, null);
    walls.get(bricks[0]).alive = true;
    stageScene.updateWalls(walls);
    scars.update(1 / 60, [], { stage: { walls } });
    assert.equal(stageScene.walls.cells.get(bricks[0]).entry.mesh.parent, app.scene);
    assert.equal(sceneMesh(app.scene, `scar:rubble:${column}:${row}`), undefined);
    assert.equal(countMeshes(app.scene), start);
  });
});

test("scorch and wreck pools cap the mesh count at stage start plus both pools", () => {
  withCanvas(() => {
    const { app, theme, stageScene } = stageFixture(2);
    const scars = createBattleScars(app.scene, { groundTop: GROUND_TOP });
    scars.bind(stageScene, { stage: { walls: wallsFrom(stageScene) } }, theme);
    const start = countMeshes(app.scene);
    const bricks = new Set(brickKeys(stageScene));
    const walls = wallsFrom(stageScene, (key) => bricks.has(key));
    for (let index = 0; index < 120; index += 1) {
      const x = (index % 11) * 2 - 10;
      const y = Math.floor(index / 11) * 2 - 10;
      scars.update(1 / 60, [
        { type: "enemy-destroyed", x, y, variant: index % 9 === 0 ? "boss" : "basic" },
        { type: "missile-impact", x: x + 1, y },
        { type: "mortar-impact", x, y: y + 1 },
        { type: "bomb-exploded", position: { x: -x, y: 0, z: -y } },
        { type: "player-destroyed", x: -x, y },
      ], { stage: { walls } });
      assert.ok(countMeshes(app.scene) <= start + BATTLE_SCARS.scorchCap + BATTLE_SCARS.wreckCap);
    }
    const snapshot = scars.snapshot();
    assert.equal(snapshot.scorchPool, BATTLE_SCARS.scorchCap);
    assert.equal(snapshot.wreckPool, BATTLE_SCARS.wreckCap);
    assert.equal(snapshot.wreck, BATTLE_SCARS.wreckCap);
    assert.ok(snapshot.scorch <= BATTLE_SCARS.scorchCap);
    assert.equal(countMeshes(app.scene), start + BATTLE_SCARS.scorchCap + BATTLE_SCARS.wreckCap);
  });
});

test("scorch sizes follow the cause and the oldest card fades out once the pool is full", () => {
  withCanvas(() => {
    const scene = new Scene();
    const scars = createBattleScars(scene, { groundTop: GROUND_TOP });
    scars.update(1 / 60, [
      { type: "enemy-destroyed", x: 0, y: 0, variant: "basic" },
      { type: "enemy-destroyed", x: 4, y: 0, variant: "boss" },
      { type: "missile-ground-impact", x: 8, y: 0 },
      { type: "shot-fired", x: 9, y: 9 },
    ], null);
    const sizes = scars.snapshot().scorches.map((card) => card.size).sort((a, b) => a - b);
    assert.deepEqual(sizes, [BATTLE_SCARS.size.tank, BATTLE_SCARS.size.blast, BATTLE_SCARS.size.boss]);
    assert.deepEqual(scars.snapshot().wrecks.map((wreck) => wreck.scale).sort(), [1, BATTLE_SCARS.bossWreckScale]);
    const blasts = [];
    for (let index = 0; index < BATTLE_SCARS.scorchCap - 3; index += 1) blasts.push({ type: "mortar-impact", x: index, y: 3 });
    scars.update(0, blasts, null);
    assert.equal(scars.snapshot().scorchFading, 1);
    const oldest = sceneMesh(scene, "scar:scorch:0");
    assert.equal(oldest.visible, true);
    const opacities = [];
    for (let frame = 0; frame < 60; frame += 1) {
      scars.update(1 / 60, [], null);
      opacities.push(oldest.material.opacity);
    }
    assert.equal(oldest.visible, false);
    assert.ok(opacities.every((value) => value > 0));
    assert.equal(scars.snapshot().scorch, BATTLE_SCARS.scorchCap - 1);
    scars.update(0, [{ type: "mortar-impact", x: 20, y: 20 }], null);
    assert.equal(oldest.visible, true);
    assert.equal(oldest.material.opacity, BATTLE_SCARS.scorchOpacity);
    const heights = new Set(scene.children.filter((child) => child.name.startsWith("scar:scorch:")).map((child) => child.position.y));
    assert.equal(heights.size, BATTLE_SCARS.scorchCap);
  });
});

test("a scripted 60 s stage-2 fight leaves one rubble pile per destroyed brick and a scorch per kill, and Continue rebuilds the rubble", () => {
  withCanvas(() => {
    const { app, stage, theme, stageScene } = stageFixture(2);
    const scars = createBattleScars(app.scene, { groundTop: GROUND_TOP });
    const slice = createSlice({ stage, wave: { encounter: 2 }, enemySeed: 2 * 7919, player: { invincible: 1e9 } });
    scars.bind(stageScene, slice, theme);
    const start = countMeshes(app.scene);
    const bot = createDefenderBot(stage);
    const dt = 1 / 30;
    let kills = 0;
    for (let step = 0; step < 60 / dt && slice.outcome === null; step += 1) {
      const events = stepSlice(slice, bot(slice), dt);
      for (const event of events) {
        if (event.type === "wall-destroyed") stageScene.removeCell(`${event.column},${event.row}`);
        if (event.type === "enemy-destroyed") kills += 1;
      }
      stageScene.updateWalls(slice.stage.walls);
      scars.update(dt, events, slice);
      assert.ok(countMeshes(app.scene) <= start + BATTLE_SCARS.scorchCap + BATTLE_SCARS.wreckCap);
    }
    const destroyedBricks = [...slice.stage.walls.entries()]
      .filter(([key, wall]) => wall.element === "brick" && !wall.alive && stageScene.walls.cells.has(key))
      .map(([key]) => key)
      .sort();
    assert.ok(destroyedBricks.length > 0, "the fight destroys bricks");
    assert.ok(kills > 0, "the fight kills tanks");
    const before = scars.snapshot();
    assert.deepEqual(before.rubble.map((entry) => `${entry.column},${entry.row}`).sort(), destroyedBricks);
    assert.ok(before.scorch >= Math.min(kills, BATTLE_SCARS.scorchCap - 1));
    assert.equal(before.wreck, Math.min(kills, BATTLE_SCARS.wreckCap));

    const resumed = stageFixture(2);
    const resumedScars = createBattleScars(resumed.app.scene, { groundTop: GROUND_TOP });
    for (const key of destroyedBricks) resumed.stageScene.removeCell(key);
    resumed.stageScene.updateWalls(slice.stage.walls);
    resumedScars.bind(resumed.stageScene, slice, resumed.theme);
    const after = resumedScars.snapshot();
    assert.deepEqual(
      after.rubble.map((entry) => `${entry.column},${entry.row}:${entry.variant}`).sort(),
      before.rubble.map((entry) => `${entry.column},${entry.row}:${entry.variant}`).sort(),
    );
    assert.equal(after.scorch, 0);
    assert.equal(after.wreck, 0);
  });
});

test("a ghost-track lays a fading tread print and the pool caps at trackCap", () => {
  withCanvas(() => {
    const scene = new Scene();
    const scars = createBattleScars(scene, { groundTop: GROUND_TOP });
    scars.update(0, [{ type: "ghost-track", enemy: 9, x: 3, y: -4, fx: 0.6, fy: 0.8 }], null);
    const mesh = sceneMesh(scene, "scar:track:0");
    assert.ok(mesh, "tread print in scene");
    assert.equal(scars.snapshot().tracks.length, 1);
    assert.equal(mesh.material.opacity, BATTLE_SCARS.trackOpacity);
    const want = Math.atan2(-0.6, -0.8);
    assert.ok(Math.abs(mesh.rotation.y - want) < 1e-9);
    for (let index = 0; index < BATTLE_SCARS.trackCap + 8; index += 1) {
      scars.update(0, [{ type: "ghost-track", enemy: 9, x: index, y: 9, fx: 1, fy: 0 }], null);
    }
    assert.equal(scars.snapshot().trackPool, BATTLE_SCARS.trackCap);
    const before = scene.children.filter((child) => child.name.startsWith("scar:track:") && child.visible).length;
    assert.equal(before, BATTLE_SCARS.trackCap);
    for (let frame = 0; frame < (GHOST.trackFade + 1) * 60; frame += 1) scars.update(1 / 60, [], null);
    assert.equal(scars.snapshot().tracks.length, 0);
    assert.equal(scene.children.filter((child) => child.name.startsWith("scar:track:") && child.visible).length, 0);
    scars.clear();
    assert.equal(scars.snapshot().trackPool, BATTLE_SCARS.trackCap);
  });
});

test("rebinding the same stage clears scorch and wreckage, and a new stage drops the old rubble", () => {
  withCanvas(() => {
    const { app, theme, stageScene } = stageFixture(2);
    const scars = createBattleScars(app.scene, { groundTop: GROUND_TOP });
    const bricks = new Set(brickKeys(stageScene));
    const walls = wallsFrom(stageScene, (key) => bricks.has(key));
    scars.bind(stageScene, { stage: { walls } }, theme);
    scars.update(1 / 60, [{ type: "enemy-destroyed", x: 0, y: 0, variant: "basic" }], { stage: { walls } });
    assert.equal(scars.snapshot().scorch, 1);
    scars.clear();
    stageScene.reset();
    scars.bind(stageScene, { stage: { walls: wallsFrom(stageScene) } }, theme);
    assert.equal(scars.snapshot().scorch, 0);
    assert.equal(scars.snapshot().wreck, 0);
    assert.equal(scars.snapshot().rubble.length, 0);
    for (const cell of stageScene.walls.cells.values()) assert.equal(cell.entry.mesh.parent, app.scene);

    scars.bind(stageScene, { stage: { walls } }, theme);
    assert.equal(scars.snapshot().rubble.length, bricks.size);
    scars.clear();
    stageScene.dispose();
    const next = buildStageScene(STAGES[2], GRID, app, stageTheme(3));
    scars.bind(next, { stage: { walls: wallsFrom(next) } }, stageTheme(3));
    assert.equal(app.scene.children.filter((child) => child.name.startsWith("scar:rubble:")).length, 0);
  });
});
