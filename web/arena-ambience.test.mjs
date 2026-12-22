import test from "node:test";
import assert from "node:assert/strict";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { compileArena } from "../slice/arena/compile.mjs";
import { AMBIENCE, MOTES, STAGE_AIR, createAmbience, mistPixels, rippleSites, shoreEdges, swell } from "./arena/ambience.mjs";
import { shapeDistance } from "./arena/world-detail.mjs";
import { LOOKS } from "./arena/world-mesh.mjs";

const STAGES = ARENA_REGISTRY.map((entry) => ({ id: entry.stage.id, number: entry.number, arena: compileArena(entry.stage.arena), look: entry.stage.arena.look ?? entry.stage.arena.biome }));
const tier = (name) => ({ preset: { name } });

function matrices(ambience) {
  return ambience.meshes.map((mesh) => Array.from({ length: mesh.count }, (_, i) => mesh.getMatrixAt(i)));
}

function size(m) {
  return Math.hypot(m[0], m[1], m[2]);
}

function run(ambience, seconds, levelOf) {
  for (let i = 0; i < seconds * 60; i += 1) ambience.step(1 / 60, levelOf);
}

test("every look names its air from known particles", () => {
  for (const look of Object.keys(LOOKS)) assert.ok(STAGE_AIR[look], look);
  for (const air of Object.values(STAGE_AIR)) for (const kind of air.motes) assert.ok(MOTES[kind], kind);
});

test("each stage adds at most four meshes and keeps its caps on every tier", () => {
  for (const { number, arena, look } of STAGES) {
    for (const name of ["high", "medium", "low"]) {
      const ambience = createAmbience(arena, { look, quality: tier(name) });
      assert.ok(ambience.meshes.length <= 4, `stage ${number}`);
      for (const mesh of ambience.meshes) assert.ok(mesh.name.startsWith("air:") && !mesh.castShadow);
      run(ambience, 0.5);
      const { shown } = ambience.snapshot();
      const cap = AMBIENCE.caps[name];
      assert.ok(shown.ripples <= cap.ripples && shown.motes <= cap.motes && shown.mist <= cap.mist, `stage ${number} ${name}: ${JSON.stringify(shown)}`);
    }
  }
});

test("the instances span the arena from the first frame and never leave for a far corner", () => {
  for (const { number, arena, look } of STAGES) {
    const ambience = createAmbience(arena, { look });
    const xs = arena.outline.map((p) => p[0]);
    const ys = arena.outline.map((p) => p[1]);
    const check = (when) => matrices(ambience).forEach((list) => list.forEach((m) => {
      assert.ok(m.every(Number.isFinite));
      assert.ok(m[13] > -3 && m[13] < 12, `stage ${number} ${when} height ${m[13]}`);
      assert.ok(m[12] > Math.min(...xs) - 16 && m[12] < Math.max(...xs) + 16 && m[14] > Math.min(...ys) - 16 && m[14] < Math.max(...ys) + 16, `stage ${number} ${when}`);
    }));
    for (const list of matrices(ambience)) {
      assert.equal(Math.min(...list.map((m) => m[12])), Math.min(...xs));
      assert.equal(Math.max(...list.map((m) => m[12])), Math.max(...xs));
      assert.equal(Math.max(...list.map((m) => m[14])), Math.max(...ys));
    }
    check("at birth");
    run(ambience, 3);
    check("in play");
  }
});

test("ripples start and end inside their own water and clear of blocks", () => {
  let count = 0;
  for (const { number, arena } of STAGES) {
    for (const ripple of rippleSites(arena, AMBIENCE.caps.high.ripples)) {
      count += 1;
      const water = arena.water[ripple.water];
      assert.ok(!water.ravine);
      for (const s of ripple.sites) {
        for (const t of [0, 1]) assert.ok(shapeDistance(water.shape, s.x + s.dx * t, s.y + s.dy * t) < 0, `stage ${number} ripple leaves its water`);
        assert.ok(arena.solids.every((solid) => shapeDistance(solid.shape, s.x, s.y) > 0));
      }
    }
  }
  assert.ok(count > 100);
});

test("a small basin keeps a few ripples instead of the whole allowance", () => {
  const { arena } = STAGES[0];
  const ripples = rippleSites(arena, AMBIENCE.caps.high.ripples);
  assert.ok(ripples.length > 0 && ripples.length <= 8, `${ripples.length} ripples in the fountain`);
});

test("foam follows open shore only, never the seam between two waters", () => {
  const seam = {
    water: [
      { id: 0, shape: { polygon: [[0, 0], [6, 0], [6, 4], [0, 4]] } },
      { id: 1, shape: { polygon: [[6, 0], [12, 0], [12, 4], [6, 4]] } },
    ],
  };
  const edges = shoreEdges(seam, seam.water[0]);
  assert.ok(edges.length > 0);
  assert.ok(edges.every((e) => e.x < 5.9), "the shared edge carries no foam");
  assert.ok(edges.some((e) => e.x < 0.1) && edges.some((e) => e.y > 3.9));
});

test("ripples move within a second and sink out of sight with their water", () => {
  const { arena, look } = STAGES.find((s) => s.id === "stage-09");
  const ambience = createAmbience(arena, { look });
  const ripples = ambience.meshes.find((m) => m.name === "air:ripples");
  const read = () => Array.from({ length: ripples.count }, (_, i) => [...ripples.getMatrixAt(i)]);
  run(ambience, 1);
  const before = read();
  run(ambience, 1);
  const moved = read().filter((m, i) => Math.hypot(m[12] - before[i][12], m[14] - before[i][14]) > 0.1).length;
  assert.ok(moved > ripples.count / 2, `${moved} of ${ripples.count} moved`);
  run(ambience, 0.2, () => -1);
  assert.equal(ambience.snapshot().shown.ripples, 0);
  assert.ok(read().every((m) => size(m) < 0.01));
  run(ambience, 0.2, () => 0);
  assert.ok(ambience.snapshot().shown.ripples > 0);
});

test("reduced motion freezes the water and clears the particles", () => {
  const { arena, look } = STAGES.find((s) => s.id === "stage-06");
  const ambience = createAmbience(arena, { look, isReducedMotion: () => true });
  run(ambience, 0.1);
  const first = JSON.stringify(matrices(ambience));
  assert.equal(ambience.snapshot().shown.motes, 0);
  assert.ok(ambience.snapshot().shown.ripples > 0);
  run(ambience, 1);
  assert.equal(JSON.stringify(matrices(ambience)), first);
});

test("the clock follows play time and a pause holds the picture", () => {
  const { arena, look } = STAGES[0];
  const ambience = createAmbience(arena, { look });
  run(ambience, 1);
  const { clock } = ambience.snapshot();
  assert.ok(Math.abs(clock - 1) < 1e-6);
  for (let i = 0; i < 30; i += 1) ambience.step(0);
  assert.equal(ambience.snapshot().clock, clock);
});

test("particles fade in and out and the mist card has a soft rim", () => {
  assert.equal(swell(0), 0);
  assert.equal(swell(1), 0);
  assert.equal(swell(0.5), 1);
  const pixels = mistPixels(32);
  const alpha = (x, y) => pixels[(y * 32 + x) * 4 + 3];
  assert.equal(alpha(0, 0), 0);
  assert.equal(alpha(31, 16) < 12, true);
  assert.ok(alpha(16, 16) > 180);
});
