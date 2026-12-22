import test from "node:test";
import assert from "node:assert/strict";
import { compileArena } from "../slice/arena/compile.mjs";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { createWorld } from "../slice/kinematics.mjs";
import { DETAIL_KINDS, DETAIL_SIZE, detailMean, detailPixels } from "./arena/detail-patterns.mjs";
import { createBuilder } from "./arena/mesh-builder.mjs";
import { WORLD_DETAIL, footShade, groundDetail, groundShade, layerDetail, mottleShade, refineGround, shapeDistance, skirtShade, solidField, worldUv } from "./arena/world-detail.mjs";
import { createWorldMeshes } from "./arena/world-mesh.mjs";

const SQUARE = [[-8, -8], [8, -8], [8, 8], [-8, 8]];
const WORLD_TRIANGLES = { total: 90000, perSquareMetre: 19 };
const POST = { solids: [{ id: 0, shape: { circle: [0, 0, 1] }, material: "steel", chunkOf: null }] };

function squareGround() {
  const g = createBuilder();
  g.fill(SQUARE, () => 0, [0.5, 0.5, 0.5]);
  return g.arrays();
}

function area(mesh) {
  let sum = 0;
  for (let i = 0; i < mesh.index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [mesh.position[mesh.index[i + k] * 3], mesh.position[mesh.index[i + k] * 3 + 2]]);
    sum += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  }
  return sum;
}

function ringArea(ring) {
  return Math.abs(ring.reduce((sum, [x, y], i) => {
    const [u, v] = ring[(i + 1) % ring.length];
    return sum + x * v - u * y;
  }, 0)) / 2;
}

function openEdges(mesh) {
  const seen = new Map();
  for (let i = 0; i < mesh.index.length; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      const a = mesh.index[i + k];
      const b = mesh.index[i + ((k + 1) % 3)];
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  }
  const open = [];
  for (const [key, count] of seen) {
    assert.ok(count <= 2, `edge ${key} is shared by ${count} triangles`);
    if (count === 1) open.push(key.split(":").map(Number));
  }
  return open;
}

test("every detail pattern is an opaque, repeatable 128 pixel tile with a known mean", () => {
  for (const kind of DETAIL_KINDS) {
    const pixels = detailPixels(kind);
    assert.equal(pixels.length, DETAIL_SIZE * DETAIL_SIZE * 4, kind);
    assert.equal(detailPixels(kind), pixels, `${kind} is cached`);
    for (let i = 3; i < pixels.length; i += 4) assert.equal(pixels[i], 255);
    const mean = detailMean(kind);
    assert.ok(mean > 0.7 && mean < 0.98, `${kind} mean ${mean}`);
    let seam = 0;
    let inner = 0;
    for (let y = 0; y < DETAIL_SIZE; y += 1) {
      const row = y * DETAIL_SIZE * 4;
      seam += Math.abs(pixels[row] - pixels[row + (DETAIL_SIZE - 1) * 4]);
      inner += Math.abs(pixels[row + 60 * 4] - pixels[row + 61 * 4]);
    }
    assert.ok(seam <= inner * 4 + DETAIL_SIZE * 12, `${kind} wraps without a seam (${seam} against ${inner})`);
  }
});

test("every look and every textured layer names a pattern that exists", () => {
  for (const entry of ARENA_REGISTRY) {
    const look = entry.stage.arena.look ?? entry.stage.arena.biome;
    assert.ok(DETAIL_KINDS.includes(groundDetail(look)), `stage ${entry.number} ground`);
  }
  for (const kind of [...Object.values(WORLD_DETAIL.ground), ...Object.values(WORLD_DETAIL.layers)]) {
    assert.ok(DETAIL_KINDS.includes(kind), kind);
    assert.ok(WORLD_DETAIL.metres[kind] > 0, `${kind} has a tile size`);
  }
  assert.equal(layerDetail("water", "courtyard"), null);
  assert.equal(layerDetail("water-tide-0", "harbour"), null);
  assert.equal(layerDetail("apron", "desert"), layerDetail("ground", "desert"));
});

test("the distance field is signed, exact near a solid and capped away from one", () => {
  const field = solidField(POST);
  assert.ok(Math.abs(field(2, 0) - 1) < 1e-9);
  assert.ok(Math.abs(field(0.5, 0) + 0.5) < 1e-9);
  assert.equal(field(40, 40), WORLD_DETAIL.reach + WORLD_DETAIL.coarse);
  assert.ok(Math.abs(shapeDistance({ capsule: [0, 0, 4, 0, 0.5] }, 2, 2) - 1.5) < 1e-9);
  assert.ok(shapeDistance({ polygon: SQUARE }, 0, 0) < 0);
  assert.ok(Math.abs(shapeDistance({ polygon: SQUARE }, 10, 0) - 2) < 1e-9);
  const cliffs = solidField({ solids: [{ id: 0, shape: { circle: [0, 0, 1] }, material: "cliff", chunkOf: null }] });
  assert.equal(cliffs(1.2, 0), WORLD_DETAIL.reach + WORLD_DETAIL.coarse);
});

test("the contact skirt darkens ground beside a solid and leaves open ground to the mottle alone", () => {
  const field = solidField(POST);
  assert.equal(skirtShade(field, 0, 0), WORLD_DETAIL.skirt);
  assert.ok(skirtShade(field, 1.2, 0) > skirtShade(field, 1.8, 0));
  assert.equal(skirtShade(field, 1 + WORLD_DETAIL.reach, 0), 0);
  const open = groundShade(field, 6.3, 5.1);
  assert.ok(Math.abs(open - (1 + mottleShade(6.3, 5.1))) < 1e-12);
  assert.ok(Math.abs(mottleShade(6.3, 5.1)) <= WORLD_DETAIL.mottle);
  const along = [0, 0.25, 0.5, 0.75, 1].map((t) => mottleShade(4 + 2 * t, 6));
  for (let i = 1; i + 1 < along.length; i += 1) assert.ok(Math.abs(along[i] - (along[0] + (along[4] - along[0]) * (i / 4))) < 1e-12, "the mottle is linear along a coarse cell edge");
});

test("refining the ground keeps its area, closes every seam and spends triangles only near solids", () => {
  const field = solidField(POST);
  const fine = refineGround(squareGround(), { field });
  assert.ok(Math.abs(area(fine) - 256) < 1e-6, `area ${area(fine)}`);
  for (const [a, b] of openEdges(fine)) {
    for (const v of [a, b]) {
      const x = fine.position[v * 3];
      const z = fine.position[v * 3 + 2];
      assert.ok(Math.abs(Math.abs(x) - 8) < 1e-6 || Math.abs(Math.abs(z) - 8) < 1e-6, `open edge vertex ${x},${z} lies on the outline`);
    }
  }
  const open = refineGround(squareGround(), { field: () => Infinity });
  assert.ok(Math.abs(area(open) - 256) < 1e-6);
  assert.ok(open.index.length / 3 <= 2 * (16 / WORLD_DETAIL.coarse) ** 2 + 64, `open ground uses ${open.index.length / 3} triangles`);
  assert.ok(fine.index.length > open.index.length * 2);
  let near = 1;
  let far = 0;
  for (let i = 0; i < fine.position.length; i += 3) {
    const d = Math.hypot(fine.position[i], fine.position[i + 2]);
    if (d > 1.02 && d < 1.3) near = Math.min(near, fine.color[i]);
    if (d > 6) far = Math.max(far, fine.color[i]);
  }
  assert.ok(near < 0.5 * (1 - WORLD_DETAIL.skirt * 0.5), `ground at the post reads ${near}`);
  assert.ok(far > 0.5 * (1 - WORLD_DETAIL.mottle), `open ground reads ${far}`);
});

test("wall feet darken towards the ground and wall tops and roofs keep their colour", () => {
  const g = createBuilder();
  g.prism(SQUARE, 0, 3, [0.6, 0.6, 0.6], [0.8, 0.8, 0.8]);
  const arrays = g.arrays();
  footShade(arrays, createWorld({ solids: [], tiers: [], ramps: [], surfaces: [] }));
  for (let i = 0; i < arrays.positions.length; i += 3) {
    const y = arrays.positions[i + 1];
    const up = Math.abs(arrays.normals[i + 1]) > 0.5;
    if (up) assert.equal(arrays.colors[i], 0.8);
    else if (y === 0) assert.ok(Math.abs(arrays.colors[i] - 0.6 * (1 - WORLD_DETAIL.foot)) < 1e-9);
    else assert.equal(arrays.colors[i], 0.6);
  }
});

test("world UVs lay floors out in plan and walls out along their run and height", () => {
  const uv = worldUv(new Float32Array([4, 0, 8, 2, 1.5, 6, 2, 1.5, 6]), new Float32Array([0, 1, 0, 1, 0, 0, 0, 0, 1]), 2);
  assert.deepEqual(Array.from(uv), [2, 4, 3, 0.75, -1, 0.75]);
});

test("every stage world carries the engine attribute layout, a detail map and a bounded ground", () => {
  for (const entry of ARENA_REGISTRY) {
    const arena = compileArena(entry.stage.arena);
    const look = entry.stage.arena.look ?? entry.stage.arena.biome;
    const meshes = createWorldMeshes(arena, { look });
    const names = meshes.map((mesh) => mesh.name);
    assert.ok(names.includes("arena:ground") && names.includes("arena:apron"), `stage ${entry.number} has ground and apron`);
    let triangles = 0;
    for (const mesh of meshes) {
      const position = mesh.geometry.getAttribute("position");
      for (const key of ["normal", "uv", "uv2", "color"]) assert.equal(mesh.geometry.getAttribute(key).count, position.count, `${mesh.name} ${key}`);
      const index = mesh.geometry.getIndex();
      assert.ok(index.count > 0 && index.count % 3 === 0);
      triangles += index.count / 3;
      const water = mesh.name.startsWith("arena:water");
      assert.equal(Boolean(mesh.material.map), !water, `${mesh.name} map`);
      if (mesh.name === "arena:ground" || mesh.name === "arena:apron") assert.equal(mesh.castShadow, false);
    }
    assert.ok(triangles <= WORLD_TRIANGLES.total, `stage ${entry.number} world uses ${triangles} triangles`);
    const density = triangles / ringArea(arena.outline);
    assert.ok(density <= WORLD_TRIANGLES.perSquareMetre, `stage ${entry.number} world uses ${density.toFixed(1)} triangles a square metre`);
  }
});
