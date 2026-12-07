import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import { flatCardGeometry, flatRingGeometry, uv2BoxGeometry, uv2SphereGeometry } from "./fx-cards.mjs";
import { buildStageScene } from "./stage-scene.mjs";

function installCanvasStub() {
  const previous = globalThis.document;
  const noopContext = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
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

test("flatCardGeometry carries the WKWebView-safe position/normal/uv/uv2/index layout", () => {
  const card = flatCardGeometry(1.4, 2.2);
  const pos = card.getAttribute("position");
  const normal = card.getAttribute("normal");
  const uv = card.getAttribute("uv");
  const uv2 = card.getAttribute("uv2");
  assert.ok(pos && normal && uv && uv2);
  assert.equal(pos.count, 4);
  assert.equal(pos.itemSize, 3);
  assert.equal(normal.itemSize, 3);
  for (let vertex = 0; vertex < 4; vertex += 1) {
    assert.equal(normal.getX(vertex), 0);
    assert.equal(normal.getY(vertex), 1);
    assert.equal(normal.getZ(vertex), 0);
  }
  assert.equal(uv.itemSize, 2);
  assert.equal(uv.count, pos.count);
  assert.equal(uv2.itemSize, 2);
  assert.equal(uv2.count, pos.count);
  assert.equal(uv2.array.length, pos.count * 2);
  assert.equal(card.getIndex().count, 6);

  const hx = Math.fround(1.4 / 2);
  const hz = Math.fround(2.2 / 2);
  const expected = [
    [-hx, 0, -hz],
    [-hx, 0, hz],
    [hx, 0, hz],
    [hx, 0, -hz],
  ];
  for (let vertex = 0; vertex < 4; vertex += 1) {
    assert.equal(pos.getX(vertex), expected[vertex][0]);
    assert.equal(pos.getY(vertex), expected[vertex][1]);
    assert.equal(pos.getZ(vertex), expected[vertex][2]);
  }

  const wire = card._toJSON();
  assert.equal(wire.shape, "custom_mesh");
  assert.equal(wire.positions.length, pos.count * 3);
  assert.equal(wire.normals.length, pos.count * 3);
  assert.equal(wire.uvs.length, pos.count * 2);
  assert.equal(wire.uvs2.length, pos.count * 2);
  assert.equal(wire.indices.length, 6);

  assert.equal(flatCardGeometry(1.4, 2.2), card);
  assert.notEqual(flatCardGeometry(1.4, 2.4), card);
});

test("flatRingGeometry carries the WKWebView-safe annulus layout in both windings", () => {
  const ring = flatRingGeometry(1, 0.74, 12);
  const pos = ring.getAttribute("position");
  const normal = ring.getAttribute("normal");
  const uv = ring.getAttribute("uv");
  const uv2 = ring.getAttribute("uv2");
  assert.ok(pos && normal && uv && uv2);
  assert.equal(pos.count, 24);
  for (let vertex = 0; vertex < pos.count; vertex += 1) {
    assert.equal(normal.getY(vertex), 1);
    const radius = Math.hypot(pos.getX(vertex), pos.getZ(vertex));
    assert.ok(Math.abs(radius - 1) < 1e-6 || Math.abs(radius - 0.74) < 1e-6);
  }
  assert.equal(uv.count, pos.count);
  assert.equal(uv2.count, pos.count);
  assert.equal(uv2.array.length, pos.count * 2);
  assert.equal(ring.getIndex().count, 144);

  const wire = ring._toJSON();
  assert.equal(wire.shape, "custom_mesh");
  assert.equal(wire.uvs2.length, pos.count * 2);
  assert.equal(wire.indices.length, 144);

  assert.equal(flatRingGeometry(1, 0.74, 12), ring);
  assert.notEqual(flatRingGeometry(1, 0.74, 24), ring);
});

test("uv2BoxGeometry stays the shared cached custom_mesh layout", () => {
  const box = uv2BoxGeometry(1.8, 0.5, 1.8);
  const pos = box.getAttribute("position");
  const uv2 = box.getAttribute("uv2");
  assert.ok(pos && uv2);
  assert.equal(pos.count, 24);
  assert.equal(uv2.itemSize, 2);
  assert.equal(uv2.count, pos.count);
  const wire = box._toJSON();
  assert.equal(wire.shape, "custom_mesh");
  assert.equal(wire.uvs2.length, pos.count * 2);
  assert.equal(uv2BoxGeometry(1.8, 0.5, 1.8), box);
});

test("uv2SphereGeometry carries the WKWebView-safe sphere layout and shares instances", () => {
  const sphere = uv2SphereGeometry(1, 16, 12);
  const pos = sphere.getAttribute("position");
  const normal = sphere.getAttribute("normal");
  const uv = sphere.getAttribute("uv");
  const uv2 = sphere.getAttribute("uv2");
  assert.ok(pos && normal && uv && uv2);
  assert.equal(pos.count, 17 * 13);
  assert.equal(normal.count, pos.count);
  assert.equal(uv.count, pos.count);
  assert.equal(uv2.count, pos.count);
  assert.equal(uv2.array.length, pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    const r = Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i));
    assert.ok(Math.abs(r - 1) < 1e-5);
  }
  const wire = sphere._toJSON();
  assert.equal(wire.shape, "custom_mesh");
  assert.equal(wire.uvs2.length, pos.count * 2);
  assert.ok(wire.indices.length > 0);
  assert.equal(uv2SphereGeometry(1, 16, 12), sphere);
  assert.notEqual(uv2SphereGeometry(1, 12, 8), sphere);
});

test("stage water renders on the shared uv2 implementation and the flat card stays distinct", () => {
  const restore = installCanvasStub();
  try {
    const app = { scene: new Scene() };
    const built = buildStageScene(STAGES[0], GRID, app);
    const waterTile = built.plan.tiles.find((tile) => tile.kind === "water");
    assert.ok(waterTile);
    const part = waterTile.parts[0];
    const shared = uv2BoxGeometry(part.width, part.height, part.depth);
    const waterEntries = [...built.cells.values()].filter((entry) => entry.tile.kind === "water");
    assert.ok(waterEntries.length > 0);
    for (const entry of waterEntries) {
      assert.equal(entry.mesh.geometry, shared);
    }
    assert.notEqual(flatCardGeometry(part.width, part.depth), shared);
    built.dispose();
  } finally {
    restore();
  }
});
