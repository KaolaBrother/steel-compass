import test from "node:test";
import assert from "node:assert/strict";
import { compileArena } from "../slice/arena/compile.mjs";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { createWorld, heightAt } from "../slice/kinematics.mjs";
import { ARENA_BUDGET, ARENA_VIEW, BIG_GUN } from "../slice/tuning.mjs";
import { CHUNK_STATES, MASONRY_LOOK, chunkBoxes, chunkGeometry, chunkMatrix, chunkMetres, createInstancedMasonry, instanceShown, runMeshes } from "./arena/masonry.mjs";
import { fitFollowView } from "./arena/camera.mjs";
import { detailMean } from "./arena/detail-patterns.mjs";
import { triangulate } from "./arena/mesh-builder.mjs";
import { BUDGET_ARENA, buildScene } from "./arena/scenes.mjs";
import { createRoute } from "./arena/script.mjs";
import { shadowTexel, snapShadowTarget, sunBasis } from "./arena/shadow-follow.mjs";
import { createTankView } from "./arena/tank-view.mjs";
import { createToyViews } from "./arena/toys.mjs";
import { breakableSolids, buildWorldLayers, createBreakableMeshes, createWorldMeshes } from "./arena/world-mesh.mjs";
import { BATTLE_SCARS, SCAR_LAYERS, scorchHeight } from "./battle-scars.mjs";

const B = ARENA_VIEW.budget;

function assertLayout(geometry, name) {
  const pos = geometry.getAttribute("position");
  for (const key of ["normal", "uv", "uv2"]) {
    const attribute = geometry.getAttribute(key);
    assert.ok(attribute, `${name} carries ${key}`);
    assert.equal(attribute.count, pos.count, `${name} ${key} count`);
  }
  assert.equal(geometry.getAttribute("uv2").itemSize, 2);
  const index = geometry.getIndex();
  assert.ok(index && index.count > 0 && index.count % 3 === 0, `${name} is indexed triangles`);
  for (const i of index.array) assert.ok(i < pos.count);
}

function sceneMeshes(name) {
  const scene = buildScene(name);
  const world = createWorldMeshes(scene.compiled);
  const runs = runMeshes(scene.compiled, scene.states);
  const props = createToyViews(scene.compiled).toys.map((toy) => toy.mesh);
  const tanks = scene.tanks.map((spec) => createTankView({ kind: spec.kind, id: spec.id }));
  return { scene, world, runs, props, tanks };
}

test("the static world merges into at most 16 meshes, one per material, with the WKWebView-safe layout", () => {
  for (const name of ["proving-ground", "budget"]) {
    const { world } = sceneMeshes(name);
    assert.ok(world.length <= B.staticMeshes, `${name}: ${world.length} static meshes`);
    assert.equal(new Set(world.map((m) => m.material)).size, world.length);
    assert.equal(new Set(world.map((m) => m.name)).size, world.length);
    for (const mesh of world) assertLayout(mesh.geometry, mesh.name);
    for (const key of ["ground", "backdrop", "cliffs", "water", "steel", "rock", "decor"]) {
      assert.ok(world.some((m) => m.name === `arena:${key}`), `${name} draws ${key}`);
    }
  }
});

test("every compiled campaign solid has a render layer and each standalone breakable has one mesh", () => {
  for (const { number, stage } of ARENA_REGISTRY) {
    const arena = compileArena(stage.arena);
    const options = { look: stage.arena.look ?? stage.arena.biome };
    const layers = buildWorldLayers(arena, options);
    const walls = createInstancedMasonry(arena, []);
    const props = new Set(createToyViews(arena).toys.flatMap(({ prop }) => prop.solids));
    const pieces = createBreakableMeshes(arena, options);
    const meshes = new Map(pieces.map(({ solid, mesh }) => [solid, mesh]));
    assert.equal(meshes.size, pieces.length);
    for (const { id, material, chunkOf } of arena.solids) {
      const label = `stage ${number} ${material} solid ${id}`;
      if (chunkOf !== null) {
        assert.equal(material, "masonry", label);
        assert.ok(walls.meshes.some((mesh) => instanceShown(mesh.getMatrixAt(chunkOf))), label);
      } else if (material === "prop") {
        assert.ok(props.has(id), label);
      } else if (BIG_GUN.breaks.includes(material)) {
        const mesh = meshes.get(id);
        assert.equal(mesh?.name, `arena:breakable:${id}`, label);
        assertLayout(mesh.geometry, label);
        assert.ok(!layers.has(material), label);
        if (material === "masonry") assert.equal(mesh.material, walls.meshes[0].material, label);
      } else {
        const dry = material === "water" && arena.water.every((w) => w.ravine === true);
        const key = dry ? "ground" : ({ boundary: "backdrop", cliff: "cliffs" }[material] ?? material);
        assert.ok(layers.has(key) || (key === "water" && [...layers.keys()].some((name) => name.startsWith("water-"))), label);
      }
    }
  }
});

test("each breakable sandbag or timber solid is its own mesh and no static layer draws it", () => {
  const { scene, world } = sceneMeshes("proving-ground");
  const ids = breakableSolids(scene.compiled);
  const materials = new Set(ids.map((id) => scene.compiled.solids[id].material));
  assert.deepEqual([...materials].sort(), ["sandbag", "timber"]);
  const pieces = createBreakableMeshes(scene.compiled);
  assert.deepEqual(pieces.map((p) => p.solid), ids);
  for (const p of pieces) {
    assert.equal(p.mesh.name, `arena:breakable:${p.solid}`);
    assertLayout(p.mesh.geometry, p.mesh.name);
  }
  assert.ok(!world.some((m) => m.name === "arena:timber" || m.name === "arena:sandbag"), "the merged layers hold no breakable");
});

test("every solid, chunk, terrain region and water body of the view descriptors is meshed once", () => {
  const { scene, runs, props } = sceneMeshes("proving-ground");
  const view = scene.compiled.view;
  const chunks = view.runs.flatMap((run) => run.chunks);
  assert.equal(new Set(chunks).size, scene.compiled.chunks.length);
  assert.equal(runs.length, view.runs.length);
  assert.equal(props.length, view.props.length);
  const ids = view.solids.flatMap((group) => group.solids);
  assert.equal(new Set(ids).size, ids.length);
});

test("the budget arena sits at the budget rule's limits and its scene stays within 220 meshes", () => {
  const { scene, world, runs, props, tanks } = sceneMeshes("budget");
  const budget = scene.compiled.budget;
  assert.equal(budget.wallRuns, ARENA_BUDGET.wallRuns);
  assert.equal(budget.chunks, ARENA_BUDGET.chunks);
  assert.equal(budget.props, ARENA_BUDGET.props);
  assert.equal(budget.lamps, ARENA_BUDGET.lamps);
  assert.ok(budget.navCells <= ARENA_BUDGET.navCells);
  assert.equal(scene.spec, BUDGET_ARENA);
  assert.equal(runs.length, budget.wallRuns * B.runMeshes, "every run shows whole, cracked and rubble");
  assert.equal(tanks.length, B.tanks);
  for (const tank of tanks) assert.equal(tank.meshes.length, B.tankMeshes);
  const total = world.length + runs.length + props.length + tanks.length * B.tankMeshes;
  assert.ok(total <= B.sceneMeshes, `${total} meshes`);
});

test("instanced masonry keeps one matrix per chunk in exactly one of three meshes", () => {
  const { scene } = sceneMeshes("budget");
  const masonry = createInstancedMasonry(scene.compiled, scene.states);
  assert.equal(masonry.meshes.length, CHUNK_STATES.length);
  assert.equal(masonry.count, ARENA_BUDGET.chunks);
  for (const mesh of masonry.meshes) assert.equal(mesh.count, ARENA_BUDGET.chunks);
  for (const box of masonry.boxes) for (const mesh of masonry.meshes) {
    const m = mesh.getMatrixAt(box.id);
    assert.ok(Math.hypot(m[12] - box.x, m[14] - box.y) < 1e-6 && m[13] >= box.base - 1e-6, "a hidden chunk stays at its wall so the engine keeps the mesh in view");
  }
  for (let id = 0; id < masonry.count; id += 1) {
    const shown = masonry.meshes.filter((mesh) => instanceShown(mesh.getMatrixAt(id)));
    assert.equal(shown.length, 1);
    assert.equal(masonry.meshes.indexOf(shown[0]), CHUNK_STATES.indexOf(scene.states[id]));
  }
  assert.equal(masonry.nudge([0, 1, 2, 3], 0.5), 4);
  const box = chunkBoxes(scene.compiled)[5];
  const m = chunkMatrix(box, "whole");
  assert.ok(Math.abs(Math.hypot(m[0], m[1], m[2]) - box.length) < 1e-9);
  assert.ok(Math.abs(Math.hypot(m[8], m[9], m[10]) - box.width) < 1e-9);
});

test("the tank view is four meshes whose turret turns on its own", () => {
  const tank = createTankView({ kind: "basic", id: 9 });
  assert.equal(tank.meshes.length, B.tankMeshes);
  for (const mesh of tank.meshes) assertLayout(mesh.geometry, mesh.name);
  tank.pose({ x: 3, y: -2, h: 1.2, fx: 0, fy: 1, tx: 1, ty: 0, vx: 0, vy: 0 });
  assert.deepEqual([tank.root.position.x, tank.root.position.y, tank.root.position.z], [3, 1.2, -2]);
  assert.ok(Math.abs(Math.abs(tank.root.rotation.y) - Math.PI) < 1e-12);
  const turret = tank.meshes[3];
  assert.ok(Math.abs(turret.rotation.y - Math.PI / 2) < 1e-12);
});

test("the scripted routes stay on cells where a tank centre can stand", () => {
  for (const name of ["proving-ground", "budget"]) {
    const scene = buildScene(name);
    const nav = scene.compiled.nav;
    for (const tank of scene.tanks) {
      const route = createRoute(tank.route);
      for (let d = 0; d < route.total; d += 0.25) {
        const p = route.at(d);
        const i = Math.floor((p.y - nav.origin[1]) / nav.cell) * nav.columns + Math.floor((p.x - nav.origin[0]) / nav.cell);
        assert.equal(nav.blocked[i], 0, `${name} tank ${tank.id} at ${p.x.toFixed(2)}, ${p.y.toFixed(2)}`);
      }
    }
  }
});

test("ear clipping covers a concave outline with n - 2 triangles", () => {
  const ring = [[0, 0], [4, 0], [4, 4], [2, 1], [0, 4]];
  const tris = triangulate(ring);
  assert.equal(tris.length, ring.length - 2);
  const area = tris.reduce((s, [a, b, c]) => s + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2, 0);
  assert.ok(Math.abs(area - 10) < 1e-9);
});

test("the shadow target snaps to whole texels in light space and holds still under sub-texel motion", () => {
  const basis = sunBasis(20, 58);
  const texel = shadowTexel();
  assert.equal(texel, (2 * ARENA_VIEW.shadow.half) / ARENA_VIEW.shadow.mapSize);
  const dot = (p, v) => p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
  assert.ok(Math.abs(dot(basis.r, basis.u)) < 1e-12 && Math.abs(dot(basis.r, basis.d)) < 1e-12 && Math.abs(dot(basis.u, basis.d)) < 1e-12);
  for (const point of [[3.21, 0, -7.7], [-15.02, 0, 12.4], [0.004, 0, 0.003]]) {
    const snapped = snapShadowTarget(point, basis, texel);
    for (const axis of [basis.r, basis.u]) {
      const k = dot(snapped, axis) / texel;
      assert.ok(Math.abs(k - Math.round(k)) < 1e-6);
    }
    assert.ok(Math.abs(dot(snapped, basis.d) - dot(point, basis.d)) < 1e-9, "depth along the light is unchanged");
    assert.ok(Math.hypot(snapped[0] - point[0], snapped[1] - point[1], snapped[2] - point[2]) <= texel);
  }
  const anchor = snapShadowTarget([1, 0, 1], basis, texel);
  for (const [dr, du] of [[0.3, 0], [-0.4, 0.2], [0.1, -0.45], [0.49, 0.49]]) {
    const moved = anchor.map((v, i) => v + (basis.r[i] * dr + basis.u[i] * du) * texel);
    const again = snapShadowTarget(moved, basis, texel);
    assert.ok(Math.hypot(again[0] - anchor[0], again[1] - anchor[1], again[2] - anchor[2]) < 1e-9);
  }
});

test("masonry chunks carry brick texture coordinates in metres and a shaded foot under a lit cap", () => {
  const gain = 1 / detailMean(MASONRY_LOOK.detail);
  for (const state of CHUNK_STATES) {
    const geometry = chunkGeometry(state);
    assertLayout(geometry, `masonry ${state}`);
    const [length, height, width] = chunkMetres(state);
    const position = geometry.getAttribute("position").array;
    const normal = geometry.getAttribute("normal").array;
    const uv = geometry.getAttribute("uv").array;
    const color = geometry.getAttribute("color").array;
    let cap = 0;
    let foot = Infinity;
    for (let i = 0; i < position.length / 3; i += 1) {
      const up = (position[i * 3 + 1] + 0.5) * height;
      const shade = color[i * 3] / gain;
      assert.ok(Math.abs(uv[i * 2]) <= Math.max(length, width) / MASONRY_LOOK.tile + 1e-6, `${state} u stays inside the chunk`);
      if (normal[i * 3 + 1] >= 0.6) cap = Math.max(cap, shade);
      else if (normal[i * 3 + 1] > -0.6) {
        assert.ok(Math.abs(uv[i * 2 + 1] - up / MASONRY_LOOK.tile) < 1e-6, `${state} course height follows the wall height`);
        if (up < 1e-6) foot = Math.min(foot, shade);
      }
    }
    assert.ok(Math.abs(cap - MASONRY_LOOK.cap) < 1e-6);
    assert.ok(Math.abs(foot - MASONRY_LOOK.foot) < 1e-6);
  }
  assert.equal(chunkMetres("whole")[0] / MASONRY_LOOK.tile, 1, "a chunk spans a whole tile so the bond continues across neighbours");
  const masonry = createInstancedMasonry(sceneMeshes("budget").scene.compiled, []);
  for (const mesh of masonry.meshes) {
    assert.equal(mesh.material.vertexColors, true);
    assert.ok(mesh.material.map, `${mesh.name} has the brick map`);
  }
});

test("battle marks lie above every painted ground layer and below the effects that cover them", () => {
  const at = Object.fromEntries(SCAR_LAYERS.map((layer) => [layer.name, layer.y]));
  assert.ok(at.tracks + (BATTLE_SCARS.trackCap - 1) * BATTLE_SCARS.scorchStep < at.scorch);
  assert.ok(scorchHeight(BATTLE_SCARS.scorchCap - 1) < at.wreckStain && at.wreckStain < at.telegraphs);
  for (const { number, stage } of ARENA_REGISTRY) {
    const arena = compileArena(stage.arena);
    const world = createWorld(arena);
    const { positions, normals } = buildWorldLayers(arena, { look: stage.arena.look ?? stage.arena.biome }).get("ground").arrays();
    let highest = 0;
    for (let i = 0; i < positions.length; i += 9) {
      if (normals[i + 1] < 0.999) continue;
      const x = (positions[i] + positions[i + 3] + positions[i + 6]) / 3;
      const z = (positions[i + 2] + positions[i + 5] + positions[i + 8]) / 3;
      const base = heightAt(world, x, z);
      if ([0, 3, 6].some((k) => heightAt(world, positions[i + k], positions[i + k + 2]) !== base)) continue;
      highest = Math.max(highest, positions[i + 1] - base);
    }
    assert.ok(highest > 0 && highest < at.tracks, `stage ${number} paints the ground at ${highest}`);
  }
});

test("the depth range separates the battle marks from the ground on every screen", () => {
  const C = ARENA_VIEW.camera;
  const lowest = SCAR_LAYERS.find((layer) => layer.name === "tracks").y;
  for (const [w, h] of [[440, 956], [956, 440], [744, 1133], [1133, 744], [1440, 900]]) {
    const fit = fitFollowView({ aspect: w / h, shortSide: Math.min(w, h) });
    const elevation = (C.elevation * Math.PI) / 180;
    const half = Math.atan(fit.tanY);
    const farthest = ((fit.eye.y * C.dolly.far) / Math.sin(elevation - half)) * Math.cos(half);
    const step = (farthest * farthest * 2 ** -24) / C.near;
    assert.ok(step * 5 < lowest - 0.026, `${w}x${h} resolves ${step} m`);
    assert.ok(fit.eye.y * ARENA_VIEW.shots.kill.dolly - 12 > C.near, `${w}x${h} keeps the arena behind the near plane`);
  }
});
