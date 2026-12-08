import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import { stageTheme } from "./stage-themes.mjs";
import { buildStageScene } from "./stage-scene.mjs";
import { canalCrossings, createDesertKit } from "./biomes/desert.mjs";

function installCanvasStub() {
  const previous = globalThis.document;
  const noopContext = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    globalAlpha: 1,
    fillRect() {},
    strokeRect() {},
    clearRect() {},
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

function makeApp() {
  return { scene: new Scene() };
}

test("canal crossings finds deck-worthy gates on stage 4", () => {
  const crossings = canalCrossings(STAGES[3].cells);
  const decks = crossings.filter((c) => c.deck);
  assert.equal(decks.length, 1);
  const [deck] = decks;
  assert.deepEqual([deck.minC, deck.maxC, deck.minR, deck.maxR, deck.width], [5, 7, 4, 5, 3]);
  assert.equal(deck.centerX, 0);
  assert.equal(crossings.filter((c) => !c.deck).length, 1);
});

test("canal crossings is empty without a water barrier", () => {
  assert.deepEqual(canalCrossings(STAGES[2].cells), []);
  assert.deepEqual(canalCrossings([]), []);
});

test("canal crossings merges a bridge gap and skips a ford", () => {
  const cells = Array.from({ length: 13 }, () => Array(13).fill("empty"));
  for (let c = 0; c < 13; c += 1) {
    cells[5][c] = "water";
    cells[6][c] = "water";
  }
  for (const c of [5, 6, 7, 11]) {
    cells[5][c] = "empty";
    cells[6][c] = "empty";
  }
  const crossings = canalCrossings(cells);
  const decks = crossings.filter((c) => c.deck);
  assert.equal(decks.length, 1);
  assert.equal(decks[0].minC, 5);
  assert.equal(decks[0].maxC, 7);
  assert.equal(decks[0].width, 3);
  assert.equal(crossings.filter((c) => !c.deck).length, 1);
});

test("desert kit theme fine-tunes stage 3 and stage 4", () => {
  const kit = createDesertKit();
  const base3 = stageTheme(3);
  const noon = kit.theme(3, base3, STAGES[2]);
  assert.ok(noon.grade.exposure > base3.grade.exposure);
  assert.ok(noon.bloom.intensity > base3.bloom.intensity);
  assert.deepEqual(noon.lamps, []);
  assert.notEqual(noon.palette, base3.palette);
  assert.ok(noon.palette.ground.r < base3.palette.ground.r);
  assert.ok(noon.palette.groundAccent.g < base3.palette.groundAccent.g);
  assert.deepEqual(noon.palette.perimeter, base3.palette.perimeter);

  const base4 = stageTheme(4);
  const golden = kit.theme(4, base4, STAGES[3]);
  assert.equal(golden.lamps.length, 1);
  for (const lamp of golden.lamps) {
    assert.deepEqual(lamp.color, [1, 0.72, 0.4]);
    assert.ok(Math.abs(lamp.z + 3) < 0.001);
  }
  assert.deepEqual(golden.lamps.map((l) => l.x), [0]);
  assert.equal(kit.theme(5, base4, STAGES[3]), base4);
});

test("desert stage binds kit meshes within surround budget", () => {
  const restore = installCanvasStub();
  try {
    const app = makeApp();
    const theme = stageTheme(4);
    const kit = createDesertKit();
    const bound = kit.theme(4, theme, STAGES[3]);
    const built = buildStageScene(STAGES[3], GRID, app, bound);
    const names = built.objects.map((obj) => obj.name);
    const surround = names.filter((n) => n.startsWith("desert:"));
    assert.ok(surround.includes("desert:surround"));
    assert.ok(surround.includes("desert:perimeter"));
    assert.ok(surround.includes("desert:bridge"));
    assert.ok(surround.includes("desert:beacon"));
    const surroundCount = surround.filter((n) => n === "desert:surround" || n === "desert:canal" || n === "desert:beacon").length;
    assert.ok(surroundCount <= 3);
    const canal = built.objects.find((obj) => obj.name === "desert:canal").geometry.getAttribute("position");
    const reach = Array.from({ length: canal.count }, (_, i) => canal.getX(i));
    assert.ok(Math.min(...reach) < -14, "the canal does not leave the board to the west");
    assert.ok(Math.max(...reach) > 14, "the canal does not leave the board to the east");
    const bridge = built.objects.find((obj) => obj.name === "desert:bridge");
    assert.ok(bridge.geometry.getAttribute("position").count > 0);
    const ground = built.objects.find((obj) => obj.name === "ground");
    assert.ok(ground.material.map);
    const boundary = built.objects.find((obj) => obj.name === "boundary-north");
    assert.ok(boundary.material.map);
    built.dispose();
    assert.equal(app.scene.children.every((child) => !child.visible || child.name.startsWith("desert:")), true);
  } finally {
    restore();
  }
});

test("stage 3 desert binds no bridge and bleached shell", () => {
  const restore = installCanvasStub();
  try {
    const app = makeApp();
    const kit = createDesertKit();
    const bound = kit.theme(3, stageTheme(3), STAGES[2]);
    const built = buildStageScene(STAGES[2], GRID, app, bound);
    const names = built.objects.map((obj) => obj.name);
    assert.ok(!names.includes("desert:bridge"));
    assert.ok(names.includes("desert:surround"));
    assert.ok(names.includes("desert:perimeter"));
    assert.ok(names.includes("desert:beacon"));
    built.dispose();
  } finally {
    restore();
  }
});
