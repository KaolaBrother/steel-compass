import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import { buildStageScene } from "./stage-scene.mjs";

function installCanvasStub() {
  const previous = globalThis.document;
  const noopContext = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    fillRect() {},
    strokeRect() {},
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

const SHELL = 6;

function makeApp() {
  return { scene: new Scene() };
}

test("stage scenery uses shared plain meshes with explicit uv2 on transparent water", () => {
  const restore = installCanvasStub();
  try {
    const app = makeApp();
    const built = buildStageScene(STAGES[0], GRID, app);

    assert.equal(built.objects.every((obj) => obj._type === "Mesh"), true);
    assert.equal(built.objects.some((obj) => obj._type === "InstancedMesh" || obj._type === "Group"), false);
    assert.equal(app.scene.children.length, built.objects.length);

    const bricks = [...built.cells.values()].filter((entry) => entry.tile.kind === "brick");
    const steels = [...built.cells.values()].filter((entry) => entry.tile.kind === "steel");
    const waters = [...built.cells.values()].filter((entry) => entry.tile.kind === "water");
    assert.equal(bricks.length, built.plan.counts.brick);
    assert.equal(steels.length, built.plan.counts.steel);
    assert.equal(waters.length, built.plan.counts.water);

    for (const group of [bricks, steels, waters]) {
      const first = group[0].mesh;
      for (const entry of group) {
        assert.equal(entry.mesh.geometry, first.geometry);
        assert.equal(entry.mesh.material, first.material);
      }
    }

    const waterGeometry = waters[0].mesh.geometry;
    const pos = waterGeometry.getAttribute("position");
    const uv2 = waterGeometry.getAttribute("uv2");
    assert.ok(pos && uv2);
    assert.equal(uv2.itemSize, 2);
    assert.equal(uv2.count, pos.count);
    const wire = waterGeometry._toJSON();
    assert.equal(wire.shape, "custom_mesh");
    assert.equal(wire.uvs2.length, pos.count * 2);

    const trunks = built.objects.filter((obj) => obj.name.startsWith("trees:trunk:"));
    const crowns = built.objects.filter((obj) => obj.name.startsWith("trees:crown:"));
    assert.equal(trunks.length, built.plan.counts.trees);
    assert.equal(crowns.length, built.plan.counts.trees);
    for (const mesh of trunks) {
      assert.equal(mesh.material, trunks[0].material);
      assert.ok(mesh.geometry.getAttribute("uv2"));
    }
    for (const mesh of crowns) {
      assert.equal(mesh.material, crowns[0].material);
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
    const eagleParts = [...built.cells.values()].filter((entry) => entry.tile.kind === "eagle").flatMap((entry) => entry.objects);
    assert.ok(eagleParts.length > 0);
    for (const mesh of eagleParts) assert.equal(mesh.castShadow, true);
    const skirt = built.objects.find((obj) => obj.name === "ground:skirt");
    assert.ok(skirt);
    assert.equal(skirt.castShadow, false);
    assert.ok(skirt.position.y < ground.position.y);
    for (const entry of waters) {
      assert.equal(entry.mesh.castShadow, false);
      assert.equal(entry.mesh.receiveShadow, false);
    }
    for (const mesh of trunks) assert.equal(mesh.castShadow, false);
    for (const mesh of crowns) assert.equal(mesh.castShadow, true);

    built.dispose();
  } finally {
    restore();
  }
});

test("water glints sweep each contiguous cluster and clear on dispose", () => {
  const restore = installCanvasStub();
  try {
    const app = makeApp();
    const built = buildStageScene(STAGES[0], GRID, app);
    const glints = built.objects.filter((obj) => obj.name.startsWith("water:glint:"));
    assert.equal(glints.length, 1);
    for (const mesh of glints) {
      assert.equal(mesh._type, "Mesh");
      assert.equal(mesh.material, glints[0].material);
      assert.equal(mesh.material.transparent, true);
      const pos = mesh.geometry.getAttribute("position");
      const uv2 = mesh.geometry.getAttribute("uv2");
      assert.ok(pos && uv2);
      assert.equal(uv2.itemSize, 2);
      assert.equal(uv2.count, pos.count);
      assert.equal(mesh.geometry._toJSON().uvs2.length, pos.count * 2);
    }
    const before = glints[0].position.x;
    assert.equal(built.update(1.5), true);
    assert.notEqual(glints[0].position.x, before);
    built.dispose();
    assert.equal(app.scene.children.filter((obj) => obj.name.startsWith("water:glint:")).length, 0);

    const wide = buildStageScene(STAGES[3], GRID, app);
    assert.equal(wide.objects.filter((obj) => obj.name.startsWith("water:glint:")).length, 4);
    wide.dispose();
    const noWater = buildStageScene({ level: 99, table: "TEST", cells: STAGES[0].cells.map((row) => row.map((cell) => (cell === "water" ? "empty" : cell))), base: null }, GRID, app);
    assert.equal(noWater.objects.filter((obj) => obj.name.startsWith("water:glint:")).length, 0);
    assert.equal(noWater.update(1.5), false);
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
    assert.ok(eagle && eagle.objects.length === 5);
    const eagleMeshes = [...eagle.objects];
    assert.equal(built.removeCell("6,12"), true);
    assert.equal(built.cells.has("6,12"), false);
    for (const part of eagleMeshes) {
      assert.equal(app.scene.children.includes(part), false);
    }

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
      assert.equal(next.cells.size, stage.cells.flat().filter((e) => e === "brick" || e === "steel" || e === "water" || e === "trees" || e === "eagle").length);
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
