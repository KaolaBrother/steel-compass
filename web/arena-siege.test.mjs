import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";

import { collapseSlab, compileArena } from "../slice/arena/compile.mjs";
import { SIEGE_PROVING, SIEGE_PROVING_STAGE } from "../slice/arenas/siege-proving.mjs";
import { createShellState } from "../slice/ballistics.mjs";
import { arenaHudModel } from "../slice/screens.mjs";
import { ARENA_VIEW, PROPS, SIM } from "../slice/tuning.mjs";
import { createWorldProps, createWorldPropsState, stepWorldProps, tideLevel, tideWaters, waterLevels } from "../slice/world-props.mjs";
import { createLightPool, LIGHT_POOL } from "./light-pool.mjs";
import { QUALITY_PRESETS } from "./quality.mjs";
import { FOUNDRY_LOOK } from "./arena/citadel.mjs";
import { demolitionTargets } from "./arena/demolition.mjs";
import { nearestLamps } from "./arena/lamps.mjs";
import { createArenaSession, hudInput } from "./arena/session.mjs";
import { HARBOUR_LOOK, SIEGE_LOOK, SIEGE_LOOKS, alarmLevel, createAlarm } from "./arena/siege.mjs";
import { createTankView } from "./arena/tank-view.mjs";
import { TOY_LOOK, createToyViews } from "./arena/toys.mjs";
import { buildWorldLayers, createWorldMeshes, tideLayerKey } from "./arena/world-mesh.mjs";
import { createWorldView } from "./arena/world-view.mjs";

const B = ARENA_VIEW.budget;
const T = PROPS.tide;
const C = PROPS.collapse;
const A = ARENA_VIEW.weather.alarm;
const arena = compileArena(SIEGE_PROVING);
const tide = arena.props.find((p) => p.kind === "tide");
const walls = arena.props.filter((p) => p.kind === "collapse");
const first = walls.reduce((a, b) => (b.time < a.time ? b : a));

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

function lightEngine() {
  const lights = [];
  return {
    lights,
    get_max_dynamic_lights: () => 8,
    add_point_light() {
      lights.push({ enabled: false, position: null, intensity: 0 });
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
    set_dynamic_light_intensity(id, v) {
      lights[id].intensity = v;
      return true;
    },
    set_dynamic_light_range: () => true,
  };
}

function hasColor(colors, rgb) {
  for (let i = 0; i < colors.length; i += 3) {
    if (Math.abs(colors[i] - rgb[0]) < 1e-6 && Math.abs(colors[i + 1] - rgb[1]) < 1e-6 && Math.abs(colors[i + 2] - rgb[2]) < 1e-6) return true;
  }
  return false;
}

function assertLayout(geometry, name) {
  const pos = geometry.getAttribute("position");
  for (const key of ["normal", "uv", "uv2"]) {
    const attribute = geometry.getAttribute(key);
    assert.ok(attribute, `${name} carries ${key}`);
    assert.equal(attribute.count, pos.count, `${name} ${key} count`);
  }
}

function luma([r, g, b]) {
  return 255 * (0.2126 * r + 0.7152 * g + 0.0722 * b);
}

function run(ctx, state, until, each = () => {}) {
  while (state.step * SIM.dt < until - 1e-9) {
    const events = [];
    stepWorldProps(ctx, state, [], createShellState(), events);
    each(events);
  }
}

test("the harbour and siege looks dress the siege proving arena inside the existing layers, adding vertices and no mesh", () => {
  const plain = buildWorldLayers(arena);
  const plainMeshes = createWorldMeshes(arena);
  assert.ok(plain.has(tideLayerKey(tide.id)), "the tidal bodies sit on their own water layer");
  for (const [look, L] of [["harbour", HARBOUR_LOOK], ["siege", SIEGE_LOOK]]) {
    assert.equal(SIEGE_LOOKS[look], L);
    const dressed = buildWorldLayers(arena, { look });
    assert.deepEqual([...dressed.keys()].sort(), [...plain.keys()].sort(), `${look} keeps the layer set`);
    for (const key of ["ground", "backdrop", "decor"]) assert.ok(dressed.get(key).vertexCount > plain.get(key).vertexCount, `${look} dresses ${key}`);
    const meshes = createWorldMeshes(arena, { look });
    assert.equal(meshes.length, plainMeshes.length, `${look} adds no mesh`);
    assert.ok(meshes.length <= B.staticMeshes, `${look}: ${meshes.length} static meshes`);
    for (const mesh of meshes) assertLayout(mesh.geometry, `${look} ${mesh.name}`);
    const g = dressed.get("ground").arrays().colors;
    assert.ok(Math.abs(g[0] - L.ground[0]) < 1e-6, `${look} ground colour`);
    assert.ok(hasColor(g, L.palette.bed.bar) && hasColor(g, L.palette.bed.quay), `${look} paints the sandbar and the low quay beds`);
    assert.ok(hasColor(dressed.get(tideLayerKey(tide.id)).arrays().colors, L.palette.water.deep), `${look} tints its tide water`);
    assert.ok(Math.abs(luma(L.ground) - luma(FOUNDRY_LOOK.ground)) >= 12, `${look} ground stands 12 luma off the foundry's`);
  }
  assert.ok(Math.abs(luma(HARBOUR_LOOK.ground) - luma(SIEGE_LOOK.ground)) >= 12, "the two siege hours stand 12 luma apart");
  assert.ok(hasColor(buildWorldLayers(arena, { look: "harbour" }).get("decor").arrays().colors, HARBOUR_LOOK.band), "the lighthouse stands on the rock");
  assert.ok(hasColor(buildWorldLayers(arena, { look: "siege" }).get("decor").arrays().colors, SIEGE_LOOK.keepTop), "the beacon tower stands at the beacon");
});

test("through a full tide cycle the tide water plane, the gauge float and the sim's level move together step by step", () => {
  const restore = withCanvas();
  try {
    const ctx = createWorldProps(arena);
    const state = createWorldPropsState(ctx, { seed: 1 });
    const view = createWorldView({ scene: new Scene(), arena, look: "harbour" });
    const [td] = tideWaters(arena);
    const plane = view.tides[0];
    assert.ok(plane.mesh, "the tide plane is a world mesh");
    const gauge = view.toys.toys.find((t) => t.prop.kind === "tide");
    const L = TOY_LOOK.tide;
    const seen = [];
    let lowest = 0;
    for (let k = 0; k < Math.round((tide.first + tide.period + 1) / SIM.dt); k += 1) {
      const events = [];
      stepWorldProps(ctx, state, [], createShellState(), events);
      view.frame({ dt: SIM.dt, time: state.step * SIM.dt, world: state, events });
      const s = state.props[tide.id];
      const levels = waterLevels(arena, state);
      assert.ok(Math.abs(plane.mesh.position.y - levels[td.bars[0]]) < 1e-9, `the plane stands at the sim level at step ${k}`);
      assert.equal(levels[td.bars[0]], levels[td.quays[0]], "the bar and the quay share one level");
      assert.ok(Math.abs(levels[td.bars[0]] + T.drop * tideLevel(s)) < 1e-9);
      assert.ok(Math.abs(gauge.mesh.position.y - gauge.rest.base - (L.top - (L.top - L.bottom) * tideLevel(s))) < 1e-9, `the gauge float reads the level at step ${k}`);
      assert.equal(gauge.material, s.state === "flooding" ? "hot" : "toy", `the float warns only while the water closes at step ${k}`);
      lowest = Math.min(lowest, plane.mesh.position.y);
      if (seen.at(-1) !== s.state) seen.push(s.state);
    }
    assert.deepEqual(seen, ["high", "ebbing", "low", "flooding", "high", "ebbing"]);
    assert.ok(Math.abs(lowest + T.drop) < 1e-9, "the plane sinks by the full drop at low water");
    assert.equal(view.snapshot().tides[0].level, plane.level);
    view.reset();
    assert.equal(plane.mesh.position.y, 0);
    assert.equal(gauge.mesh.position.y - gauge.rest.base, L.top);
  } finally {
    restore();
  }
});

test("a collapsing section stands buried, glows and wobbles under its warning, then falls outward into low rubble over the slab", () => {
  const restore = withCanvas();
  try {
    const ctx = createWorldProps(arena);
    const state = createWorldPropsState(ctx, { seed: 1 });
    const view = createWorldView({ scene: new Scene(), arena, look: "siege" });
    const toy = view.toys.toys.find((t) => t.prop.id === first.id);
    const buried = toy.mesh.position.y - toy.rest.base;
    assert.ok(buried < -ARENA_VIEW.heights.full, "the section's toy waits under the ground while the wall stands");
    const rows = [];
    let time = 0;
    while (time < first.time + ARENA_VIEW.world.fall + 0.5) {
      const events = [];
      stepWorldProps(ctx, state, [], createShellState(), events);
      time = state.step * SIM.dt;
      view.frame({ dt: SIM.dt, time, world: state, events });
      const s = state.props[first.id];
      rows.push({ state: s.state, t: s.t, material: toy.material, y: toy.mesh.position.y - toy.rest.base, x: toy.mesh.position.x - toy.rest.x, z: toy.mesh.position.z - toy.rest.y, sy: toy.mesh.scale.y, tilt: 2 * Math.acos(Math.min(1, Math.abs(toy.mesh.quaternion.w))) });
    }
    const states = rows.map((r) => r.state).filter((v, k, list) => k === 0 || list[k - 1] !== v);
    assert.deepEqual(states, ["standing", "warning", "fallen"]);
    for (const r of rows.filter((q) => q.state === "standing")) assert.ok(r.y < -ARENA_VIEW.heights.full);
    const warn = rows.filter((r) => r.state === "warning");
    assert.ok(warn.length >= Math.round(C.warn / SIM.dt) - 1);
    const lean = C.warn - ARENA_VIEW.world.fall - SIM.dt;
    for (const r of warn.filter((q) => q.t < lean)) {
      assert.equal(r.material, "hot");
      assert.equal(r.y, 0);
      assert.equal(r.sy, 1);
      assert.ok(r.tilt <= ARENA_VIEW.world.creakWobble + 1e-9);
    }
    assert.ok(new Set(warn.map((r) => r.tilt.toFixed(4))).size > 3, "the section wobbles under its warning");
    const fall = rows.filter((r) => r.state === "fallen");
    assert.ok(warn.some((r) => r.t > lean && r.tilt > 0.2), "the section tips outward at the end of its warning");
    assert.ok(fall[0].tilt < 1e-9, "the section is down when the crush is judged");
    const end = fall.at(-1);
    const slab = collapseSlab(first);
    let sx = 0;
    let sy = 0;
    for (const [a, b] of slab) {
      sx += (a[0] + b[0]) / (2 * slab.length);
      sy += (a[1] + b[1]) / (2 * slab.length);
    }
    assert.equal(end.material, "charred");
    assert.ok(end.tilt < 1e-9, "the rubble lies flat");
    assert.ok(Math.abs(end.sy - ARENA_VIEW.heights.low / ARENA_VIEW.heights.full) < 1e-9, "the rubble stands at the low cover height");
    assert.ok(Math.hypot(toy.rest.x + end.x - sx, toy.rest.y + end.z - sy) < 1e-9, "the rubble lies over the slab collider");
    assert.equal(view.masonry.shown().cleared, first.chunks.length, "the masonry chunks of the section are cleared");
  } finally {
    restore();
  }
});

test("the alarm tint pulses only while a wall section warns or has just fallen, and settles back on the hour's grade", () => {
  const ctx = createWorldProps(arena);
  const state = createWorldPropsState(ctx, { seed: 1 });
  const writes = [];
  const engine = {
    set_tint: (v) => writes.push(["tint", v]),
    set_temperature: (v) => writes.push(["temperature", v]),
  };
  const base = { tint: 0, temperature: 0.05 };
  const alarm = createAlarm(engine, { arena, base });
  assert.equal(alarm.active, true);
  const samples = [];
  run(ctx, state, first.time + A.linger + 1, () => {
    const time = state.step * SIM.dt;
    alarm.update(state, time);
    samples.push({ time, state: state.props[first.id].state, level: alarmLevel(arena, state, time), ...alarm.snapshot() });
  });
  for (const r of samples.filter((q) => q.state === "standing")) assert.equal(r.level, 0, `no alarm before the warning at ${r.time}`);
  const loud = samples.filter((r) => r.state === "warning");
  assert.ok(loud.some((r) => r.temperature > base.temperature + 0.5 * A.mix * (A.temperature - base.temperature)), "the warning warms the grade toward the alarm");
  assert.ok(new Set(loud.map((r) => r.tint.toFixed(3))).size > 5, "the tint pulses");
  for (const r of loud) {
    assert.ok(r.tint >= base.tint - 1e-9 && r.tint <= base.tint + A.mix * (A.tint - base.tint) + 1e-9);
  }
  const last = samples.at(-1);
  assert.equal(last.level, 0);
  assert.ok(Math.abs(last.tint - base.tint) < 1e-9 && Math.abs(last.temperature - base.temperature) < 1e-9, "the grade is back on the hour's");
  assert.deepEqual(writes.slice(-2), [["tint", base.tint], ["temperature", base.temperature]]);
  const count = writes.length;
  run(ctx, state, state.step * SIM.dt + 2, () => alarm.update(state, state.step * SIM.dt));
  assert.equal(writes.length, count, "a quiet alarm writes nothing");
  const plain = createAlarm(engine, { arena: compileArena({ ...SIEGE_PROVING, props: SIEGE_PROVING.props.filter((p) => p.prop !== "collapse") }), base });
  assert.equal(plain.active, false);
  assert.equal(plain.update(state, 0), false);
});

test("the HUD world clock counts down the tide and gives way to a warning wall", () => {
  const session = createArenaSession(SIEGE_PROVING_STAGE, { seed: 2 });
  const { sim } = session;
  const hud = () => hudInput(sim, { stageLabel: "围港", level: 9 });
  const start = hud();
  assert.equal(start.clock.kind, "tide");
  assert.equal(start.clock.label, "退潮将至");
  assert.ok(Math.abs(start.clock.seconds - (tide.first + T.travel)) < 1e-6, `${start.clock.seconds}`);
  assert.equal(start.clock.total, tide.first + T.travel);
  const model = arenaHudModel(start, { project: () => ({ x: -500, y: -500 }), protectedRect: { x: 24, y: 64, w: 1232, h: 632 }, viewport: { w: 1280, h: 720 } });
  assert.equal(model.band.clock.icon, "clock");
  const tick = () => stepWorldProps(sim.ctx.props, sim.state.world, [], createShellState(), []);
  while (sim.state.world.props[tide.id].state !== "low") tick();
  const low = hud();
  assert.equal(low.clock.kind, "tide");
  assert.equal(low.clock.label, "涨潮将至");
  assert.ok(low.clock.seconds <= T.low + T.travel && low.clock.seconds > T.low + T.travel - 0.1);
  while (sim.state.world.props[first.id].state !== "warning") tick();
  const warn = hud();
  assert.equal(warn.clock.kind, "collapse");
  assert.equal(warn.clock.label, "城墙将塌");
  assert.ok(warn.clock.seconds <= C.warn && warn.clock.seconds > C.warn - 0.1);
  const face = arenaHudModel(warn, { project: () => ({ x: -500, y: -500 }), protectedRect: { x: 24, y: 64, w: 1232, h: 632 }, viewport: { w: 1280, h: 720 } });
  assert.equal(face.band.clock.icon, "warning");
  while (sim.state.world.props[first.id].state === "warning") tick();
  assert.equal(hud().clock.kind, "tide");
});

test("of the eight authored lamps, the four nearest the view are live", () => {
  assert.equal(arena.view.lamps.length, 8);
  for (const look of ["harbour", "siege"]) {
    const engine = lightEngine();
    const pool = createLightPool(engine, QUALITY_PRESETS.high);
    for (const focus of [[-20, 12], [20, -8], [0, -15], [-4, 6]]) {
      pool.setLamps(nearestLamps(arena.view.lamps, focus[0], focus[1], SIEGE_LOOKS[look].lamp));
      const live = engine.lights.slice(0, LIGHT_POOL.lamps).filter((l) => l.enabled).map((l) => [l.position[0], l.position[2]]);
      const want = [...arena.view.lamps].sort((a, b) => Math.hypot(a[0] - focus[0], a[1] - focus[1]) - Math.hypot(b[0] - focus[0], b[1] - focus[1])).slice(0, 4);
      assert.equal(live.length, 4);
      assert.deepEqual(live, want, `${look}: the nearest four to ${focus}`);
    }
  }
});

test("the dressed siege scene with seven tank views stays inside 220 meshes and 16 static meshes apart from transient effects", () => {
  const restore = withCanvas();
  try {
    for (const look of ["harbour", "siege"]) {
      const root = new Scene();
      const view = createWorldView({ scene: root, arena, look });
      for (let k = 0; k < B.tanks; k += 1) createTankView({ kind: k === 0 ? "vanguard" : "basic", id: k }).enterScene(root);
      let meshes = 0;
      root.traverse((node) => {
        if (node.isMesh && !node.name.startsWith("fx:")) meshes += 1;
      });
      const statics = view.meshes.filter((m) => m.name.startsWith("arena:") && !m.name.startsWith("arena:toy") && !m.name.startsWith("arena:masonry") && !m.name.startsWith("arena:breakable"));
      assert.ok(statics.length <= B.staticMeshes, `${look}: ${statics.length} static meshes`);
      assert.ok(meshes <= B.sceneMeshes, `${look}: ${meshes} meshes`);
      assert.ok(view.toys.toys.length <= B.toyMeshes);
    }
  } finally {
    restore();
  }
});

test("the gauge post stands in the fixture mesh and the demolition script leaves the tide and the falling walls alone", () => {
  const toys = createToyViews(arena);
  assert.ok(hasColor(toys.fixtures.geometry.getAttribute("color").array, TOY_LOOK.tide.mark));
  assert.ok(hasColor(toys.toys.find((t) => t.prop.kind === "collapse").mesh.geometry.getAttribute("color").array, TOY_LOOK.collapse.crack));
  const targets = demolitionTargets(arena).filter((t) => t.kind === "prop");
  assert.ok(!targets.some((t) => t.id === tide.id || walls.some((w) => w.id === t.id)));
  assert.ok(targets.length > 0);
});
