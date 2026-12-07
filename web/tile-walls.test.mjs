import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { createCampaign } from "../slice/campaign.mjs";
import { buildStageState } from "../slice/game-slice.mjs";
import { ACTIONS } from "../slice/screens.mjs";
import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import { buildStageScene } from "./stage-scene.mjs";
import { STAGE_THEMES } from "./stage-themes.mjs";
import { WALL_TRIANGLE_LIMIT, brickMaterial, steelMaterial, triangleCount, wallView } from "./tile-walls.mjs";

function installCanvasStub() {
  const previous = globalThis.document;
  const noop = () => {};
  const context = new Proxy({}, { get: (target, key) => (key in target ? target[key] : noop), set: (target, key, value) => { target[key] = value; return true; } });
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

function withScene(stageIndex, run) {
  const restore = installCanvasStub();
  try {
    const app = { scene: new Scene() };
    const built = buildStageScene(STAGES[stageIndex], GRID, app);
    try {
      run(built, app);
    } finally {
      built.dispose();
    }
  } finally {
    restore();
  }
}

function keysOf(stageIndex, kind) {
  const keys = [];
  STAGES[stageIndex].cells.forEach((cells, row) => cells.forEach((cell, column) => {
    if (cell === kind) keys.push(`${column},${row}`);
  }));
  return keys;
}

function meshCount(app) {
  return app.scene.children.filter((object) => object._type === "Mesh").length;
}

function uvsByFacing(geometry) {
  const normals = geometry.getAttribute("normal").array;
  const uvs = geometry.getAttribute("uv").array;
  const tops = [];
  const sides = [];
  for (let vertex = 0; vertex < uvs.length / 2; vertex += 1) {
    const uv = [uvs[vertex * 2], uvs[vertex * 2 + 1]];
    const ny = normals[vertex * 3 + 1];
    if (ny > 0.9) tops.push(uv);
    else if (Math.abs(ny) < 0.1) sides.push(uv);
  }
  return { tops, sides };
}

test("brick view follows health 2, 1 and 0 with one mesh per tile", () => {
  withScene(0, (built, app) => {
    const state = buildStageState(STAGES[0]).walls;
    const key = keysOf(0, "brick")[0];
    const count = meshCount(app);
    const intact = built.walls.view(key);
    assert.deepEqual([intact.kind, intact.variant, intact.damaged, intact.visible], ["brick", "intact", false, true]);
    assert.equal(built.updateWalls(state), false);

    state.get(key).health = 1;
    assert.equal(built.updateWalls(state), true);
    const damaged = built.walls.view(key);
    assert.equal(damaged.kind, "brick");
    assert.ok(damaged.variant === "bite" || damaged.variant === "notch");
    assert.equal(damaged.damaged, true);
    assert.equal(damaged.visible, true);
    assert.notEqual(damaged.mesh, intact.mesh);
    assert.notEqual(damaged.mesh.geometry, intact.mesh.geometry);
    assert.equal(damaged.mesh.material, intact.mesh.material);
    assert.equal(damaged.mesh.castShadow, true);
    assert.equal(built.cells.get(key).mesh, damaged.mesh);
    assert.equal(app.scene.children.includes(intact.mesh), false);
    assert.equal(app.scene.children.includes(damaged.mesh), true);
    assert.equal(built.objects.includes(damaged.mesh), true);
    assert.equal(built.objects.includes(intact.mesh), false);
    assert.equal(meshCount(app), count);
    assert.equal(built.updateWalls(state), false);

    state.get(key).health = 0;
    state.get(key).alive = false;
    assert.equal(built.updateWalls(state), true);
    assert.equal(built.walls.view(key).visible, false);
    assert.equal(meshCount(app), count);
  });
});

test("damaged bricks pick bite or notch by cell and share geometry per variant", () => {
  withScene(1, (built) => {
    const state = buildStageState(STAGES[1]).walls;
    const keys = keysOf(1, "brick");
    for (const key of keys) state.get(key).health = 1;
    built.updateWalls(state);
    const byVariant = new Map();
    for (const key of keys) {
      const view = built.walls.view(key);
      if (!byVariant.has(view.variant)) byVariant.set(view.variant, view.mesh.geometry);
      assert.equal(view.mesh.geometry, byVariant.get(view.variant));
      assert.ok(view.triangles <= WALL_TRIANGLE_LIMIT);
    }
    assert.deepEqual([...byVariant.keys()].sort(), ["bite", "notch"]);
    const [column, row] = keys[0].split(",").map(Number);
    assert.equal(wallView({ kind: "brick", alive: true, health: 1 }, column, row).variant, built.walls.view(keys[0]).variant);
  });
});

test("a steel tile shows a dent after a missile hit by swapping only its material", () => {
  withScene(2, (built) => {
    const state = buildStageState(STAGES[2]).walls;
    const key = keysOf(2, "steel")[0];
    const before = built.walls.view(key);
    const wholeMaterial = before.mesh.material;
    assert.deepEqual([before.kind, before.variant], ["steel", "whole"]);
    assert.equal(wholeMaterial, steelMaterial(STAGE_THEMES[3].palette.steel, false));
    state.get(key).missileHits = 1;
    assert.equal(built.updateWalls(state), true);
    const after = built.walls.view(key);
    assert.equal(after.variant, "dented");
    assert.equal(after.mesh, before.mesh);
    assert.equal(after.mesh.geometry, before.mesh.geometry);
    assert.notEqual(after.mesh.material, wholeMaterial);
    assert.equal(after.mesh.material, steelMaterial(STAGE_THEMES[3].palette.steel, true));
  });
});

test("a cell re-skins when its kind changes, including a destroyed brick that returns", () => {
  withScene(0, (built, app) => {
    const state = buildStageState(STAGES[0]).walls;
    const [standing, destroyed] = keysOf(0, "brick");
    const count = meshCount(app);
    state.get(destroyed).alive = false;
    state.get(destroyed).health = 0;
    built.removeCell(destroyed);
    built.updateWalls(state);
    assert.equal(built.cells.has(destroyed), false);

    for (const key of [standing, destroyed]) {
      Object.assign(state.get(key), { element: "steel", alive: true, health: 999, missileHits: 0 });
    }
    assert.equal(built.updateWalls(state), true);
    for (const key of [standing, destroyed]) {
      const view = built.walls.view(key);
      assert.deepEqual([view.kind, view.variant, view.visible], ["steel", "whole", true]);
      assert.equal(view.mesh.name, `steel:${key.replace(",", ":")}`);
      assert.equal(built.cells.get(key).mesh, view.mesh);
    }
    assert.equal(meshCount(app), count);

    for (const key of [standing, destroyed]) {
      Object.assign(state.get(key), { element: "brick", alive: true, health: 2, missileHits: 0 });
    }
    built.updateWalls(state);
    for (const key of [standing, destroyed]) {
      assert.deepEqual([built.walls.view(key).kind, built.walls.view(key).variant], ["brick", "intact"]);
    }
    assert.equal(meshCount(app), count);
  });
});

test("continue rebuilds damage states from the walls in a restored snapshot", () => {
  const campaign = createCampaign({ enemySeed: 1 });
  campaign.action({ type: ACTIONS.selectLevel, level: 1 });
  const [cracked, gone] = keysOf(0, "brick");
  const walls = campaign.slice.stage.walls;
  walls.get(cracked).health = 1;
  Object.assign(walls.get(gone), { health: 0, alive: false });
  const snapshot = campaign.capture();
  const restored = createCampaign({ enemySeed: 1 });
  restored.restore(snapshot);

  withScene(0, (built) => {
    const restoredWalls = restored.slice.stage.walls;
    for (const wall of restoredWalls.values()) {
      if (!wall.alive) built.removeCell(`${wall.column},${wall.row}`);
    }
    built.updateWalls(restoredWalls);
    assert.equal(built.walls.view(cracked).damaged, true);
    assert.equal(built.walls.view(cracked).visible, true);
    assert.equal(built.walls.view(gone).visible, false);
    assert.equal(built.cells.has(gone), false);

    built.reset();
    assert.equal(built.walls.view(cracked).variant, "intact");
    assert.equal(built.walls.view(gone).visible, true);
    assert.equal(built.cells.has(gone), true);
  });
});

test("brick tops sample the capstone region and sides the course region", () => {
  withScene(0, (built) => {
    const key = keysOf(0, "brick")[0];
    const { tops, sides } = uvsByFacing(built.walls.view(key).mesh.geometry);
    assert.ok(tops.length > 0 && sides.length > 0);
    for (const [u, v] of tops) assert.ok(u > 0.5 && v < 0.5, `top uv ${u},${v}`);
    for (const [u, v] of sides) assert.ok(u < 0.5 && v < 0.5, `side uv ${u},${v}`);
    const state = buildStageState(STAGES[0]).walls;
    state.get(key).health = 1;
    built.updateWalls(state);
    const damaged = uvsByFacing(built.walls.view(key).mesh.geometry);
    for (const [u, v] of damaged.tops) assert.ok(u > 0.5 && v > 0.5, `damaged top uv ${u},${v}`);
    for (const [u, v] of damaged.sides) assert.ok(u < 0.5 && v > 0.5, `damaged side uv ${u},${v}`);
  });
});

test("walls stay one shadow-casting mesh per tile within the triangle budget and share looks", () => {
  withScene(0, (built) => {
    const entries = [...built.cells.values()].filter((entry) => entry.tile.kind === "brick" || entry.tile.kind === "steel");
    assert.equal(entries.length, built.plan.counts.brick + built.plan.counts.steel);
    for (const entry of entries) {
      assert.equal(entry.mesh._type, "Mesh");
      assert.equal(entry.mesh.castShadow, true);
      assert.equal(entry.mesh.receiveShadow, true);
      assert.ok(triangleCount(entry.mesh.geometry) <= WALL_TRIANGLE_LIMIT);
      const same = entries.find((other) => other.tile.kind === entry.tile.kind);
      assert.equal(entry.mesh.geometry, same.mesh.geometry);
      assert.equal(entry.mesh.material, same.mesh.material);
    }
  });
});

test("each biome draws its own brick skin once and steel keeps one design per tint", () => {
  const restore = installCanvasStub();
  try {
    const looks = new Set();
    for (const level of [1, 3, 5, 7, 9]) {
      const theme = STAGE_THEMES[level];
      const material = brickMaterial(theme.biome, theme.palette);
      assert.equal(brickMaterial(theme.biome, theme.palette), material);
      looks.add(material);
      assert.notEqual(steelMaterial(theme.palette.steel, false), steelMaterial(theme.palette.steel, true));
      assert.equal(steelMaterial(theme.palette.steel, false).map, steelMaterial(theme.palette.steel, false).map);
    }
    assert.equal(looks.size, 5);
  } finally {
    restore();
  }
});
