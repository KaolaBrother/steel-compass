import test from "node:test";
import assert from "node:assert/strict";
import { Scene } from "@vrpai/sdk";
import { compileArena, navCellIndex } from "../slice/arena/compile.mjs";
import { RIVER_PROVING } from "../slice/arenas/river-proving.mjs";
import { armTank, createShellState, fireShell, stepShells } from "../slice/ballistics.mjs";
import { createTank } from "../slice/kinematics.mjs";
import { ARENA_VIEW, PROPS, SIM, UNITS } from "../slice/tuning.mjs";
import { createWorldProps, createWorldPropsState, sluiceWaters, stepWorldProps, waterLevels } from "../slice/world-props.mjs";
import { createLightPool, LIGHT_POOL } from "./light-pool.mjs";
import { QUALITY_PRESETS } from "./quality.mjs";
import { demolitionTargets } from "./arena/demolition.mjs";
import { nearestLamps } from "./arena/lamps.mjs";
import { FOREST_LOOK, FORT_LOOK } from "./arena/river.mjs";
import { createTankView } from "./arena/tank-view.mjs";
import { TOY_LOOK, createToyViews } from "./arena/toys.mjs";
import { createFogWeather, fogWeight } from "./arena/weather.mjs";
import { buildWorldLayers, createWorldMeshes, sluiceLayerKey } from "./arena/world-mesh.mjs";
import { createWorldView } from "./arena/world-view.mjs";

const B = ARENA_VIEW.budget;
const arena = compileArena(RIVER_PROVING);
const sl = sluiceWaters(arena)[0];

function withCanvas() {
  const previous = globalThis.document;
  const context = new Proxy({}, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === "createRadialGradient" || key === "createLinearGradient") return () => ({ addColorStop() {} });
      return () => {};
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    },
  });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) };
  return () => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  };
}

function assertLayout(geometry, name) {
  const pos = geometry.getAttribute("position");
  for (const key of ["normal", "uv", "uv2"]) {
    const attribute = geometry.getAttribute(key);
    assert.ok(attribute, `${name} carries ${key}`);
    assert.equal(attribute.count, pos.count, `${name} ${key} count`);
  }
  const index = geometry.getIndex();
  assert.ok(index && index.count > 0 && index.count % 3 === 0, `${name} is indexed triangles`);
}

function hasColor(colors, rgb) {
  for (let i = 0; i < colors.length; i += 3) {
    if (Math.abs(colors[i] - rgb[0]) < 1e-6 && Math.abs(colors[i + 1] - rgb[1]) < 1e-6 && Math.abs(colors[i + 2] - rgb[2]) < 1e-6) return true;
  }
  return false;
}

test("the fort and forest looks dress the river proving arena inside the existing layers, adding vertices and no mesh", () => {
  const plain = buildWorldLayers(arena);
  const plainMeshes = createWorldMeshes(arena);
  for (const [look, L, keys] of [["fort", FORT_LOOK, ["ground", "backdrop", "decor"]], ["forest", FOREST_LOOK, ["ground", "backdrop", "rock", "decor"]]]) {
    const dressed = buildWorldLayers(arena, { look });
    assert.deepEqual([...dressed.keys()].sort(), [...plain.keys()].sort(), `${look} keeps the layer set`);
    for (const key of keys) assert.ok(dressed.get(key).vertexCount > plain.get(key).vertexCount, `${look} dresses ${key}`);
    const meshes = createWorldMeshes(arena, { look });
    assert.equal(meshes.length, plainMeshes.length, `${look} adds no mesh`);
    assert.ok(meshes.length <= B.staticMeshes, `${look}: ${meshes.length} static meshes`);
    assert.equal(new Set(meshes.map((m) => m.material)).size, meshes.length, "one material per static mesh");
    for (const mesh of meshes) assertLayout(mesh.geometry, `${look} ${mesh.name}`);
    const g = dressed.get("ground").arrays().colors;
    assert.ok(Math.abs(g[0] - L.ground[0]) < 1e-6, `${look} ground colour`);
  }
  assert.ok(hasColor(buildWorldLayers(arena, { look: "fort" }).get("decor").arrays().colors, FORT_LOOK.kerb), "the fort walls its water in stone");
  assert.ok(hasColor(buildWorldLayers(arena, { look: "forest" }).get("backdrop").arrays().colors, FOREST_LOOK.needles[0]), "the forest stands pines round the outline");
});

test("each sluice body draws on its own water mesh; the rest of the water and the ravine keep to the shared layers", () => {
  const layers = buildWorldLayers(arena);
  const drain = layers.get(sluiceLayerKey(sl.prop, "drain"));
  const flood = layers.get(sluiceLayerKey(sl.prop, "flood"));
  assert.ok(drain.vertexCount > 0 && flood.vertexCount > 0);
  const ravine = arena.water.find((w) => w.ravine);
  assert.ok(ravine, "the proving arena has a ravine");
  const water = layers.get("water").arrays().positions;
  for (let i = 0; i < water.length; i += 3) {
    const x = water[i];
    const z = water[i + 2];
    assert.ok(!(x > 12.01 && x < 15.99 && z > 7.01), "no water surface over the ravine");
    assert.ok(!(x < -9.01 || x > 9.01), "no sluice body on the shared water mesh");
  }
  const names = createWorldMeshes(arena).map((m) => m.name);
  assert.ok(names.includes(`arena:${sluiceLayerKey(sl.prop, "drain")}`) && names.includes(`arena:${sluiceLayerKey(sl.prop, "flood")}`));
});

test("the sluice's water meshes and gate follow the sim at the same steps, down and back up, and the flooded ford turns deep at the flip", () => {
  const restore = withCanvas();
  try {
    const ctx = createWorldProps(arena);
    const state = createWorldPropsState(ctx, { seed: 3 });
    const root = new Scene();
    const view = createWorldView({ scene: root, arena, look: "fort" });
    const [vs] = view.sluices;
    const gate = view.toys.toys.find((toy) => toy.prop.kind === "sluice");
    const wet = view.sluices[0].flood.material;
    const shells = createShellState();
    const gun = armTank(createTank(ctx.world, { id: 1, faction: "player", hull: UNITS.player.hull, x: -17, y: -5, fx: 1, fy: 0 }), "player");
    fireShell(shells, gun, [], { dx: 1, dy: 0 });
    const nav = ctx.planner.nav;
    const bed = navCellIndex(nav, -20, 0);
    const ford = navCellIndex(nav, 20, 0);
    const rows = [];
    for (let k = 0; k < Math.round((PROPS.sluice.hold + 2 * PROPS.sluice.travel + 3) / SIM.dt); k += 1) {
      const events = [];
      stepShells(ctx.ballistics, shells, [gun], events, { at: state.step * SIM.dt, active: ctx.isActive });
      stepWorldProps(ctx, state, [], shells, events);
      view.frame({ dt: SIM.dt, time: state.step * SIM.dt, world: state, shells: [], events });
      const levels = waterLevels(arena, state);
      assert.equal(vs.drain.position.y, levels[sl.drains[0]], `the drained mesh sits at the sim's level at step ${k}`);
      assert.equal(vs.flood.position.y, levels[sl.floods[0]], `the flooded mesh sits at the sim's level at step ${k}`);
      rows.push({ state: state.props[sl.prop].state, bed: nav.blocked[bed], ford: nav.blocked[ford], deep: vs.flood.material !== wet, gate: gate.mesh.position.y, level: levels[sl.drains[0]] });
    }
    const seen = rows.map((r) => r.state).filter((v, k, list) => k === 0 || list[k - 1] !== v);
    assert.deepEqual(seen, ["idle", "draining", "drained", "filling", "idle"], "the clock runs out and the water returns");
    for (const r of rows) {
      const drained = r.state === "drained" || r.state === "filling";
      assert.equal(r.bed, drained ? 0 : 1, `bed passability matches ${r.state}`);
      assert.equal(r.ford, drained ? 1 : 0, `ford passability matches ${r.state}`);
      assert.equal(r.deep, drained, `the ford's material matches ${r.state}`);
    }
    const low = Math.min(...rows.map((r) => r.gate));
    const high = Math.max(...rows.map((r) => r.gate));
    assert.ok(high - low > TOY_LOOK.sluice.height, "the gate leaf rises out of the bed and sinks back");
    assert.equal(rows.at(-1).gate, low, "the gate is down again once the water is back");
    assert.ok(Math.min(...rows.map((r) => r.level)) === -PROPS.sluice.drop);
    assert.equal(view.snapshot().sluices[0].flooded, false);
  } finally {
    restore();
  }
});

test("a marked tree is a trunk with a crown and a painted band, and falls like every topple", () => {
  const toys = createToyViews(arena);
  const trees = toys.toys.filter((toy) => toy.prop.kind === "topple" && toy.prop.form === "tree");
  assert.equal(trees.length, 3);
  const colors = trees[0].mesh.geometry.getAttribute("color").array;
  assert.ok(hasColor(colors, TOY_LOOK.tree.mark), "the tree carries its mark");
  assert.ok(hasColor(colors, TOY_LOOK.tree.crown[0]), "the tree has a crown");
  assert.ok(!hasColor(colors, TOY_LOOK.topple.roof), "the tree is not a tower");
  const tree = trees[0];
  toys.sync([{ id: tree.prop.id, kind: "topple", state: "fallen", dir: 0, t: ARENA_VIEW.world.fall + 1 }], 1);
  const q = tree.mesh.quaternion;
  assert.ok(Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)) < 0.02, "it lies flat");
  assert.ok(toys.fixtures, "the sluice wheel stands in the fixture mesh");
  assert.ok(hasColor(toys.fixtures.geometry.getAttribute("color").array, TOY_LOOK.sluice.hub), "the wheel's hub is painted");
});

test("the demolition script aims at the sluice wheel and the marked trees", () => {
  const targets = demolitionTargets(arena).filter((t) => t.kind === "prop").map((t) => arena.props[t.id].kind);
  assert.ok(targets.includes("sluice"));
  assert.equal(targets.filter((k) => k === "topple").length, 3);
});

function fogEngine() {
  const writes = [];
  return {
    writes,
    set_fog_density(d) {
      writes.push({ density: d });
    },
    set_fog_color(r, g, b) {
      writes.at(-1).color = [r, g, b];
    },
  };
}

test("a fog bank thickens the fog by engine-global writes as the view enters it, and nothing is written while the view holds still", () => {
  const engine = fogEngine();
  const base = { density: 0.012, color: [0.16, 0.12, 0.17] };
  const F = ARENA_VIEW.weather.fog;
  const weather = createFogWeather(engine, { arena, base });
  assert.equal(weather.banks.length, 1);
  weather.reset(base);
  assert.deepEqual(engine.writes[0], { density: base.density, color: base.color });
  const far = [-20, -15];
  for (let k = 0; k < 60; k += 1) weather.update(far[0], far[1], SIM.dt);
  assert.equal(engine.writes.length, 1, "no write while the view stays clear of the bank");
  const inside = [19, -12];
  assert.equal(fogWeight(weather.banks, ...inside), 1);
  assert.equal(fogWeight(weather.banks, ...far), 0);
  const view = 40;
  let last = base.density;
  for (let k = 0; k < Math.round(8 / SIM.dt); k += 1) {
    weather.update(inside[0], inside[1], SIM.dt, view);
    const d = weather.snapshot().density;
    assert.ok(d >= last - 1e-12, "the fog only thickens on the way in");
    last = d;
  }
  assert.ok(Math.abs((1 - Math.exp(-((last * view) ** 2))) - F.haze) < 1e-6, `inside the bank the fog at the view's focus is ${F.haze} of the fog colour`);
  const count = engine.writes.length;
  for (let k = 0; k < 30; k += 1) weather.update(inside[0], inside[1], SIM.dt);
  assert.equal(engine.writes.length, count, "a settled fog writes nothing");
  for (let k = 0; k < Math.round(8 / SIM.dt); k += 1) weather.update(far[0], far[1], SIM.dt);
  assert.ok(Math.abs(weather.snapshot().density - base.density) < 1e-9, "leaving the bank returns the theme's fog");
  const none = createFogWeather(fogEngine(), { arena: { cover: [] }, base });
  assert.equal(none.update(0, 0, SIM.dt), false, "an arena without fog banks never writes the fog");
});

function lightEngine() {
  const lights = [];
  return {
    lights,
    get_max_dynamic_lights: () => 8,
    add_point_light() {
      lights.push({ enabled: false, position: null });
      return lights.length - 1;
    },
    set_dynamic_light_enabled(id, on) {
      lights[id].enabled = Boolean(on);
    },
    set_dynamic_light_position(id, x, y, z) {
      lights[id].position = [x, y, z];
      return true;
    },
    set_dynamic_light_color: () => true,
    set_dynamic_light_intensity: () => true,
    set_dynamic_light_range: () => true,
  };
}

test("of the eight authored lamps, the four nearest the view are live", () => {
  assert.equal(arena.view.lamps.length, 8);
  const engine = lightEngine();
  const pool = createLightPool(engine, QUALITY_PRESETS.high);
  for (const focus of [[-18, -12], [10, 14], [0, 0]]) {
    pool.setLamps(nearestLamps(arena.view.lamps, focus[0], focus[1], FORT_LOOK.lamp));
    const live = engine.lights.slice(0, LIGHT_POOL.lamps).filter((l) => l.enabled).map((l) => [l.position[0], l.position[2]]);
    const want = [...arena.view.lamps].sort((a, b) => Math.hypot(a[0] - focus[0], a[1] - focus[1]) - Math.hypot(b[0] - focus[0], b[1] - focus[1])).slice(0, 4);
    assert.equal(live.length, 4);
    assert.deepEqual(live, want, `the nearest four to ${focus}`);
  }
});

test("the dressed river scene with seven tank views stays inside 220 meshes and 16 static meshes apart from transient effects", () => {
  const restore = withCanvas();
  try {
    const root = new Scene();
    const view = createWorldView({ scene: root, arena, look: "forest" });
    for (let k = 0; k < B.tanks; k += 1) createTankView({ kind: k === 0 ? "vanguard" : "basic", id: k }).enterScene(root);
    let meshes = 0;
    root.traverse((node) => {
      if (node.isMesh && !node.name.startsWith("fx:")) meshes += 1;
    });
    const statics = view.meshes.filter((m) => m.name.startsWith("arena:") && !m.name.startsWith("arena:toy") && !m.name.startsWith("arena:masonry"));
    assert.ok(statics.length <= B.staticMeshes, `${statics.length} static meshes`);
    assert.ok(meshes <= B.sceneMeshes, `${meshes} meshes`);
  } finally {
    restore();
  }
});
