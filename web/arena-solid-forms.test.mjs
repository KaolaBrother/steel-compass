import test from "node:test";
import assert from "node:assert/strict";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { compileArena } from "../slice/arena/compile.mjs";
import { createBuilder, shapeRing } from "./arena/mesh-builder.mjs";
import { boulder, coped, crate, house, inward, leafyCrown, plated } from "./arena/solid-forms.mjs";
import { shapeDistance } from "./arena/world-detail.mjs";
import { breakableSolids, buildWorldLayers, createBreakableMeshes, createWorldMeshes } from "./arena/world-mesh.mjs";

const TONE = [0.6, 0.5, 0.4];
const SHAPES = Object.freeze({
  box: { polygon: [[-2, -1.2], [2, -1.2], [2, 1.2], [-2, 1.2]] },
  slant: { polygon: [[3, 4], [6, 5], [5.4, 8], [2.2, 7]] },
  five: { polygon: [[-3, 0], [-1, -2], [2, -1.5], [2.5, 1], [-0.5, 2.4]] },
  mesa: { polygon: [[-5, -4], [4, -5], [6, 1], [1, 5], [-5, 3]] },
  round: { circle: [4, -3, 1.6] },
  pill: { capsule: [-3, 2, 3, 2, 0.6] },
});
const FORMS = Object.freeze({
  crate: (g, shape) => crate(g, shapeRing(shape, 12), 0, 1.8, TONE),
  plated: (g, shape) => plated(g, shapeRing(shape, 12), 0, 1.8, TONE),
  coped: (g, shape) => coped(g, shapeRing(shape, 12), 0, 1.8, TONE),
  boulder: (g, shape) => boulder(g, shape, 0, 1.8, TONE, 7),
});

function extent(g) {
  const { positions, normals, colors } = g.arrays();
  assert.equal(positions.length, normals.length);
  assert.equal(positions.length, colors.length);
  assert.ok(positions.every(Number.isFinite) && normals.every(Number.isFinite) && colors.every((v) => Number.isFinite(v) && v >= 0));
  return positions;
}

test("built forms stay inside the collision outline and keep the block height", () => {
  for (const [form, draw] of Object.entries(FORMS)) {
    for (const [name, shape] of Object.entries(SHAPES)) {
      const g = createBuilder();
      draw(g, shape);
      const p = extent(g);
      const outline = { polygon: shapeRing(shape, 48) };
      let top = -Infinity;
      for (let i = 0; i < p.length; i += 3) {
        assert.ok(shapeDistance(outline, p[i], p[i + 2]) <= 0.02, `${form} on ${name} leaves its outline by ${shapeDistance(outline, p[i], p[i + 2])}`);
        top = Math.max(top, p[i + 1]);
      }
      assert.ok(top >= 1.79 && top <= 1.84, `${form} on ${name} reaches ${top}`);
    }
  }
});

test("a true inward offset moves every edge by the same distance", () => {
  const ring = inward(SHAPES.box.polygon, 0.3);
  assert.deepEqual(ring.map((p) => p.map((v) => +v.toFixed(6))), [[-1.7, -0.9], [1.7, -0.9], [1.7, 0.9], [-1.7, 0.9]]);
});

test("the same block is always drawn the same way and two rocks differ", () => {
  const draw = (salt) => { const g = createBuilder(); boulder(g, SHAPES.round, 0, 2, TONE, salt); return g.arrays().positions; };
  assert.deepEqual(draw(3), draw(3));
  assert.notDeepEqual(draw(3), draw(4));
});

test("a crown clears the tanks below and hugs its cover", () => {
  const cover = { circle: [0, 0, 3.4] };
  const g = createBuilder();
  leafyCrown(g, cover, 0, TONE, TONE, 5);
  const p = extent(g);
  let leaves = 0;
  for (let i = 0; i < p.length; i += 3) {
    const out = Math.hypot(p[i], p[i + 2]) - 3.4;
    assert.ok(out <= 0.6, `a leaf reaches ${out} past the cover`);
    assert.ok(p[i + 1] <= 4.2, `a leaf reaches ${p[i + 1]}`);
    if (out > -1 && p[i + 1] > 0.1) {
      leaves += 1;
      assert.ok(p[i + 1] >= 2, "nothing hangs at tank height near the rim");
    }
  }
  assert.ok(leaves > 0);
});

test("a house carries a pitched roof above its walls", () => {
  const g = createBuilder();
  house(g, [[0, 0], [6, 0], [6, 4], [0, 4]], 0, 3.5, TONE, TONE, 2);
  const p = extent(g);
  let top = 0;
  for (let i = 1; i < p.length; i += 3) top = Math.max(top, p[i]);
  assert.ok(top > 4.5 && top < 7);
});

test("every stage keeps its mesh count and stays within the triangle budget", () => {
  for (const entry of ARENA_REGISTRY) {
    const arena = compileArena(entry.stage.arena);
    const look = entry.stage.arena.look ?? entry.stage.arena.biome;
    const layers = [...buildWorldLayers(arena, { look })];
    const triangles = layers.reduce((sum, [, g]) => sum + g.triangleCount, 0);
    assert.equal(createWorldMeshes(arena, { look }).length, layers.length);
    const meshes = createBreakableMeshes(arena, { look });
    assert.equal(meshes.length, breakableSolids(arena).length, `stage ${entry.number} draws one mesh per breakable block`);
    const loose = meshes.reduce((sum, m) => sum + m.mesh.geometry.getIndex().count / 3, 0);
    assert.ok(triangles + loose <= 40000, `stage ${entry.number} uses ${triangles + loose} triangles`);
  }
});

test("a fog bank is a pale wash on the ground and never a leaf crown", () => {
  let banks = 0;
  for (const entry of ARENA_REGISTRY) {
    const arena = compileArena(entry.stage.arena);
    const fog = arena.cover.filter((c) => c.kind === "fog");
    if (fog.length === 0) continue;
    banks += fog.length;
    const decor = new Map(buildWorldLayers(arena, { look: entry.stage.arena.look ?? entry.stage.arena.biome })).get("decor").arrays().positions;
    const crowns = arena.cover.filter((c) => c.kind === "canopy" || c.kind === "awning");
    for (let i = 0; i < decor.length; i += 3) {
      if (decor[i + 1] < 2.2) continue;
      const [x, y] = [decor[i], decor[i + 2]];
      if (crowns.some((c) => shapeDistance(c.shape, x, y) < 1)) continue;
      if (arena.view.lamps.some(([lx, ly]) => Math.hypot(lx - x, ly - y) < 1)) continue;
      assert.ok(fog.every((c) => shapeDistance(c.shape, x, y) > 0), `stage ${entry.number} draws ${x},${y} over a fog bank`);
    }
  }
  assert.ok(banks > 0);
});
