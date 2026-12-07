import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import { buildStageScene } from "./stage-scene.mjs";
import { createCitadelKit } from "./biomes/citadel.mjs";
import { stageTheme } from "./stage-themes.mjs";

function installCanvasStub() {
  const previous = globalThis.document;
  const gradient = () => ({ addColorStop() {} });
  const noopContext = new Proxy({}, {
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

const SHELL = 6;

function makeApp() {
  return { scene: new Scene() };
}

test("stage scenery uses shared plain meshes with explicit uv2", () => {
  const restore = installCanvasStub();
  try {
    const app = makeApp();
    const built = buildStageScene(STAGES[0], GRID, app);

    assert.equal(built.objects.every((obj) => obj._type === "Mesh"), true);
    assert.equal(built.objects.some((obj) => obj._type === "InstancedMesh" || obj._type === "Group"), false);
    assert.equal(app.scene.children.length, built.objects.length);

    const bricks = [...built.cells.values()].filter((entry) => entry.tile.kind === "brick");
    const steels = [...built.cells.values()].filter((entry) => entry.tile.kind === "steel");
    assert.equal(bricks.length, built.plan.counts.brick);
    assert.equal(steels.length, built.plan.counts.steel);
    assert.equal([...built.cells.values()].some((entry) => entry.tile.kind === "water"), false);
    assert.equal(built.objects.some((obj) => obj.name.startsWith("water:")), false);

    for (const group of [bricks, steels]) {
      const first = group[0].mesh;
      for (const entry of group) {
        assert.equal(entry.mesh.geometry, first.geometry);
        assert.equal(entry.mesh.material, first.material);
      }
    }

    const canopies = built.objects.filter((obj) => obj.name.startsWith("trees:canopy:"));
    assert.equal(canopies.length, built.plan.counts.trees);
    assert.equal(built.objects.some((obj) => obj.name.startsWith("trees:trunk:") || obj.name.startsWith("trees:crown:")), false);
    for (const mesh of canopies) {
      assert.equal(mesh.geometry, canopies[0].geometry);
      assert.equal(mesh.material, canopies[0].material);
      assert.ok(mesh.geometry.getAttribute("uv2"));
    }

    const boundaryH = built.objects.filter((obj) => obj.name === "boundary-north" || obj.name === "boundary-south");
    const boundaryV = built.objects.filter((obj) => obj.name === "boundary-west" || obj.name === "boundary-east");
    assert.equal(boundaryH.length, 2);
    assert.equal(boundaryV.length, 2);
    assert.equal(boundaryH[0].geometry, boundaryH[1].geometry);
    assert.equal(boundaryV[0].geometry, boundaryV[1].geometry);
    assert.equal(boundaryH[0].material, boundaryV[0].material);
    assert.notEqual(boundaryH[0].material, steels[0].mesh.material);
    for (const mesh of [...boundaryH, ...boundaryV]) assert.equal(mesh.castShadow, true);

    const enemySpawns = built.objects.filter((obj) => obj.name.startsWith("spawn:enemy_spawn:"));
    assert.equal(enemySpawns.length, built.plan.counts.enemy_spawn);
    for (const mesh of enemySpawns) {
      assert.equal(mesh.geometry, enemySpawns[0].geometry);
      assert.equal(mesh.material, enemySpawns[0].material);
      assert.equal(mesh.castShadow, false);
    }

    const ground = built.objects.find((obj) => obj.name === "ground");
    assert.ok(ground);
    assert.equal(ground.castShadow, false);
    assert.equal(ground.receiveShadow, true);
    for (const entry of [...bricks, ...steels]) {
      assert.equal(entry.mesh.castShadow, true);
      assert.equal(entry.mesh.receiveShadow, true);
    }
    const eagleCells = [...built.cells.values()].filter((entry) => entry.tile.kind === "eagle");
    assert.equal(eagleCells.length, 1);
    assert.equal(eagleCells[0].objects.length, 0);
    const skirt = built.objects.find((obj) => obj.name === "ground:skirt");
    assert.ok(skirt);
    assert.equal(skirt.castShadow, false);
    assert.ok(skirt.position.y < ground.position.y);
    for (const mesh of canopies) {
      assert.equal(mesh.castShadow, true);
      assert.equal(mesh.receiveShadow, false);
    }

    built.dispose();
  } finally {
    restore();
  }
});

test("stage scene emits no per-tile water meshes and its update stays idle", () => {
  const restore = installCanvasStub();
  try {
    const app = makeApp();
    for (const stage of [STAGES[0], STAGES[3]]) {
      const built = buildStageScene(stage, GRID, app);
      assert.equal(built.objects.some((obj) => obj.name.startsWith("water:")), false);
      assert.equal([...built.cells.values()].some((entry) => entry.tile.kind === "water"), false);
      assert.equal(built.update(0), false);
      built.dispose();
    }
    const noWater = buildStageScene({ level: 99, table: "TEST", cells: STAGES[0].cells.map((row) => row.map((cell) => (cell === "water" ? "empty" : cell))), base: null }, GRID, app);
    assert.equal(noWater.objects.some((obj) => obj.name.startsWith("water:")), false);
    assert.equal(noWater.update(0), false);
    noWater.dispose();
  } finally {
    restore();
  }
});

test("removeCell hides only the destroyed brick and leaves its neighbors intact", () => {
  const restore = installCanvasStub();
  try {
    const app = makeApp();
    const built = buildStageScene(STAGES[0], GRID, app);

    const target = built.cells.get("5,11");
    const neighborRight = built.cells.get("6,11");
    const neighborBelow = built.cells.get("5,12");
    assert.ok(target && neighborRight && neighborBelow);
    assert.equal(target.mesh.visible, true);

    assert.equal(built.removeCell("5,11"), true);
    assert.equal(target.mesh.visible, false);
    assert.equal(built.cells.has("5,11"), false);
    assert.equal(built.removeCell("5,11"), false);

    assert.equal(built.cells.has("6,11"), true);
    assert.equal(neighborRight.mesh.visible, true);
    assert.equal(built.cells.has("5,12"), true);
    assert.equal(neighborBelow.mesh.visible, true);

    const eagle = built.cells.get("6,12");
    assert.ok(eagle && eagle.tile.kind === "eagle" && eagle.objects.length === 0);
    assert.equal(built.removeCell("6,12"), true);
    assert.equal(built.cells.has("6,12"), false);

    built.dispose();
  } finally {
    restore();
  }
});

test("dispose hides shell meshes, removes stage meshes, and supports stage change and retry across all stages", () => {
  const restore = installCanvasStub();
  try {
    const app = makeApp();
    const first = buildStageScene(STAGES[0], GRID, app);
    first.removeCell("5,11");
    first.dispose();

    assert.equal(first.objects.length, 0);
    assert.equal(first.cells.size, 0);
    assert.equal(app.scene.children.length, SHELL);
    assert.equal(app.scene.children.every((obj) => obj._type === "Mesh" && obj.visible === false), true);

    for (const stage of STAGES) {
      const next = buildStageScene(stage, GRID, app);
      const shellMeshes = app.scene.children.slice(0, SHELL);
      assert.equal(shellMeshes.every((obj) => obj.visible === true), true);
      assert.equal(next.cells.size, stage.cells.flat().filter((e) => e === "brick" || e === "steel" || e === "trees" || e === "eagle").length);
      next.dispose();
      assert.equal(app.scene.children.length, SHELL);
      assert.equal(app.scene.children.every((obj) => obj.visible === false), true);
    }

    const retried = buildStageScene(STAGES[0], GRID, app);
    assert.equal(retried.cells.has("5,11"), true);
    assert.equal(retried.cells.get("5,11").mesh.visible, true);
    retried.removeCell("5,11");
    retried.removeCell("6,12");
    assert.equal(retried.cells.has("5,11"), false);
    assert.equal(retried.cells.has("6,12"), false);
    retried.reset();
    assert.equal(retried.cells.has("5,11"), true);
    assert.equal(retried.cells.get("5,11").mesh.visible, true);
    assert.equal(retried.cells.has("6,12"), true);
    assert.equal(retried.cells.get("6,12").objects.every((part) => app.scene.children.includes(part)), true);
    assert.equal(app.scene.children.slice(0, SHELL).every((obj) => obj.visible === true), true);
    retried.dispose();
  } finally {
    restore();
  }
});

test("each stage reads its palette from the theme table and swaps the shell between biomes", () => {
  const restore = installCanvasStub();
  try {
    const app = makeApp();
    const groundOf = () => app.scene.children.find((obj) => obj.name === "ground");
    const first = buildStageScene(STAGES[0], GRID, app);
    const courtyardGround = groundOf();
    const courtyardBrick = [...first.cells.values()].find((entry) => entry.tile.kind === "brick").mesh.material;
    first.dispose();

    const second = buildStageScene(STAGES[1], GRID, app);
    assert.equal(groundOf(), courtyardGround);
    second.dispose();

    const third = buildStageScene(STAGES[2], GRID, app);
    const desertGround = groundOf();
    assert.notEqual(desertGround, courtyardGround);
    assert.notEqual(desertGround.material, courtyardGround.material);
    assert.equal(app.scene.children.includes(courtyardGround), false);
    const desertBrick = [...third.cells.values()].find((entry) => entry.tile.kind === "brick").mesh.material;
    assert.notEqual(desertBrick, courtyardBrick);
    third.dispose();
    assert.equal(app.scene.children.length, SHELL);

    const again = buildStageScene(STAGES[0], GRID, app);
    assert.equal(groundOf().material, courtyardGround.material);
    again.dispose();
    assert.equal(app.scene.children.length, SHELL);
  } finally {
    restore();
  }
});


test("the citadel kit owns the shell and parks its searchlight on dispose", () => {
  const restore = installCanvasStub();
  try {
    const app = makeApp();
    const parked = [];
    const kit = createCitadelKit({ lightPool: { aimLamp() { return true; }, parkLamp(index) { parked.push(index); } } });
    const built = buildStageScene(STAGES[7], GRID, app, stageTheme(8), null, kit);
    assert.equal(built.objects.some((object) => object.name === "citadel:ground"), true);
    assert.equal(built.objects.filter((object) => object.name.startsWith("citadel:perimeter:")).length, 4);
    assert.equal(built.objects.filter((object) => object.name.startsWith("surround:")).length, 3);
    assert.equal(built.objects.filter((object) => object.name.startsWith("citadel:steam:")).length, 4);
    assert.equal(kit.snapshot().level, 8);
    built.update(0.016, null);
    built.dispose();
    assert.equal(parked.at(-1), 3);
    const generic = buildStageScene(STAGES[0], GRID, app);
    assert.equal(generic.objects.some((object) => object.name.startsWith("citadel:")), false);
  } finally {
    restore();
  }
});
