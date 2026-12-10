import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";

import { compileArena } from "../slice/arena/compile.mjs";
import { CITADEL_PROVING, CITADEL_PROVING_STAGE } from "../slice/arenas/citadel-proving.mjs";
import { STAGE_07_ENCOUNTER } from "../slice/arenas/stage-07.mjs";
import { RELAYS, STAGE_08_ENCOUNTER } from "../slice/arenas/stage-08.mjs";
import { arenaMarkers } from "../slice/arena-slice.mjs";
import { armTank, createShellState } from "../slice/ballistics.mjs";
import { createTank, heightAt, stepTanks } from "../slice/kinematics.mjs";
import { arenaHudModel } from "../slice/screens.mjs";
import { ARENA_VIEW, PROPS, SIM, UNITS } from "../slice/tuning.mjs";
import { createWorldProps, createWorldPropsState, stepWorldProps, turntableAngle } from "../slice/world-props.mjs";
import { createLightPool, LIGHT_POOL } from "./light-pool.mjs";
import { QUALITY_PRESETS } from "./quality.mjs";
import { CITADEL_LOOKS, FORECOURT_LOOK, FOUNDRY_LOOK } from "./arena/citadel.mjs";
import { demolitionTargets } from "./arena/demolition.mjs";
import { nearestLamps } from "./arena/lamps.mjs";
import { createMarkerViews, markerGeometry } from "./arena/markers.mjs";
import { capturePoses, createArenaSession, hudInput } from "./arena/session.mjs";
import { OBJECTIVE_VIEW_KINDS, createTankView, facingYaw } from "./arena/tank-view.mjs";
import { TOY_LOOK, createToyViews } from "./arena/toys.mjs";
import { buildWorldLayers, createWorldMeshes } from "./arena/world-mesh.mjs";
import { createWorldView } from "./arena/world-view.mjs";

const B = ARENA_VIEW.budget;
const T = PROPS.turntable;
const C = PROPS.crucible;
const arena = compileArena(CITADEL_PROVING);
const table = arena.props.find((p) => p.kind === "turntable");
const crucible = arena.props.find((p) => p.kind === "crucible");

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

function wrap(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

test("the forecourt and foundry looks dress the citadel proving arena inside the existing layers, adding vertices and no mesh", () => {
  const plain = buildWorldLayers(arena);
  const plainMeshes = createWorldMeshes(arena);
  for (const [look, L] of [["forecourt", FORECOURT_LOOK], ["foundry", FOUNDRY_LOOK]]) {
    assert.equal(CITADEL_LOOKS[look], L);
    const dressed = buildWorldLayers(arena, { look });
    assert.deepEqual([...dressed.keys()].sort(), [...plain.keys()].sort(), `${look} keeps the layer set`);
    for (const key of ["ground", "backdrop", "decor"]) assert.ok(dressed.get(key).vertexCount > plain.get(key).vertexCount, `${look} dresses ${key}`);
    const meshes = createWorldMeshes(arena, { look });
    assert.equal(meshes.length, plainMeshes.length, `${look} adds no mesh`);
    assert.ok(meshes.length <= B.staticMeshes, `${look}: ${meshes.length} static meshes`);
    for (const mesh of meshes) assertLayout(mesh.geometry, `${look} ${mesh.name}`);
    const g = dressed.get("ground").arrays().colors;
    assert.ok(Math.abs(g[0] - L.ground[0]) < 1e-6, `${look} ground colour`);
  }
  assert.notDeepEqual(FORECOURT_LOOK.ground, FOUNDRY_LOOK.ground);
});

test("over a full turn of the turntable the hull node's rotation follows the sim heading step by step, and turns as far as the disc", () => {
  const ctx = createWorldProps(arena);
  const state = createWorldPropsState(ctx, { seed: 1 });
  const [cx, cy] = table.at;
  const [ux, uy] = table.axis;
  const tank = armTank(createTank(ctx.world, { id: 1, faction: "enemy", hull: UNITS.basic.hull, x: cx + ux, y: cy + uy, fx: ux, fy: uy }), "basic");
  tank.tx = -uy;
  tank.ty = ux;
  const aim = [tank.tx, tank.ty];
  const view = createTankView({ kind: "basic", id: 1, height: (x, y) => heightAt(ctx.world, x, y) });
  const toys = createToyViews(arena);
  const disc = toys.toys.find((t) => t.prop.kind === "turntable");
  const pose = () => view.pose({ x: tank.x, y: tank.y, h: heightAt(ctx.world, tank.x, tank.y), fx: tank.fx, fy: tank.fy, tx: tank.tx, ty: tank.ty, vx: tank.vx, vy: tank.vy });
  toys.sync(state.props, 0);
  pose();
  const start = { hull: view.root.rotation.y, disc: disc.mesh.rotation.y, heading: Math.atan2(tank.fy, tank.fx) };
  let hullTurn = 0;
  let discTurn = 0;
  let headingTurn = 0;
  let last = { ...start };
  let settles = 0;
  const steps = Math.round((4 * (table.period + T.travel) + 1) / SIM.dt);
  for (let k = 0; k < steps && settles < 4; k += 1) {
    const events = [];
    stepTanks(ctx.world, [tank], [null]);
    stepWorldProps(ctx, state, [tank], createShellState(), events);
    settles += events.filter((e) => e.type === "prop-settled" && e.kind === "turntable").length;
    toys.sync(state.props, state.step * SIM.dt);
    pose();
    const now = { hull: view.root.rotation.y, disc: disc.mesh.rotation.y, heading: Math.atan2(tank.fy, tank.fx) };
    assert.ok(Math.abs(wrap(now.hull - facingYaw(tank.fx, tank.fy))) < 1e-9, `the hull node faces the sim heading at step ${k}`);
    assert.ok(Math.abs(wrap(now.disc + turntableAngle(table, state.props[table.id]))) < 1e-9, `the disc stands at the sim's angle at step ${k}`);
    hullTurn += wrap(now.hull - last.hull);
    discTurn += wrap(now.disc - last.disc);
    headingTurn += wrap(now.heading - last.heading);
    assert.ok(Math.abs(hullTurn - discTurn) < 1e-6, `the hull has turned as far as the disc at step ${k}`);
    assert.ok(Math.abs(hullTurn + headingTurn) < 1e-6, `the hull's turn mirrors the sim heading's at step ${k}`);
    last = now;
  }
  assert.equal(settles, 4, "four quarter turns ran");
  assert.ok(Math.abs(Math.abs(headingTurn) - 2 * Math.PI) < 1e-6, `the sim heading turned a full circle (${headingTurn})`);
  assert.ok(Math.abs(wrap(view.root.rotation.y - start.hull)) < 1e-6, "the hull is back where it started");
  assert.ok(Math.hypot(tank.x - (cx + ux), tank.y - (cy + uy)) < 1e-6, "the hull is back on its spot");
  assert.ok(Math.abs(tank.tx - aim[0]) < 1e-12 && Math.abs(tank.ty - aim[1]) < 1e-12, "the turret aim in the world never moved");
  assert.equal(state.props[table.id].index, 0);
  assert.ok(disc.writes > 4 * Math.round(T.travel / SIM.dt) - 4, "the disc is posed every step it turns");
});

test("the turntable toy carries its parapets and lane stripe, and its drive house stands in the fixture mesh", () => {
  const toys = createToyViews(arena);
  const disc = toys.toys.find((t) => t.prop.kind === "turntable");
  const colors = disc.mesh.geometry.getAttribute("color").array;
  assert.ok(hasColor(colors, TOY_LOOK.turntable.parapet) && hasColor(colors, TOY_LOOK.turntable.stripe));
  assert.ok(hasColor(toys.fixtures.geometry.getAttribute("color").array, TOY_LOOK.turntable.house));
  assert.ok(hasColor(toys.fixtures.geometry.getAttribute("color").array, TOY_LOOK.crucible.vessel));
  toys.sync([{ id: table.id, kind: "turntable", state: "turning", index: 1, left: Math.round(T.travel / SIM.dt) / 2 }], 0);
  assert.ok(Math.abs(disc.mesh.rotation.y + (1.5 * T.step * Math.PI) / 180) < 1e-9, "half way through the second quarter turn");
});

test("the crucible's metal is crust when cool, hot under its warning, molten and raised while it pours, and the pour lights a pulse slot", () => {
  const restore = withCanvas();
  try {
    const ctx = createWorldProps(arena);
    const state = createWorldPropsState(ctx, { seed: 1 });
    const engine = lightEngine();
    const lightPool = createLightPool(engine, QUALITY_PRESETS.full);
    const view = createWorldView({ scene: new Scene(), arena, lightPool, look: "foundry" });
    const toy = view.toys.toys.find((t) => t.prop.kind === "crucible");
    const rows = [];
    for (let k = 0; k < Math.round((crucible.first + C.pour + C.cool + 1) / SIM.dt); k += 1) {
      const events = [];
      stepWorldProps(ctx, state, [], createShellState(), events);
      view.frame({ dt: SIM.dt, time: state.step * SIM.dt, world: state, events });
      lightPool.update(SIM.dt);
      const pulses = lightPool.snapshot().pulses.filter(Boolean);
      rows.push({ state: state.props[crucible.id].state, material: toy.material, y: toy.mesh.position.y - toy.rest.base, glow: pulses.length });
    }
    const seen = rows.map((r) => r.state).filter((v, k, list) => k === 0 || list[k - 1] !== v);
    assert.deepEqual(seen, ["cool", "warning", "pouring", "cooling", "cool"]);
    const want = { cool: "crust", warning: "hot", pouring: "molten", cooling: "hot" };
    for (const r of rows) {
      assert.equal(r.material, want[r.state], `material while ${r.state}`);
      assert.ok(Math.abs(r.y - TOY_LOOK.crucible.level[r.state]) < 1e-9, `lift while ${r.state}`);
    }
    const pouring = rows.filter((r) => r.state === "pouring");
    assert.ok(pouring.length >= Math.round(C.pour / SIM.dt) - 1);
    assert.ok(pouring.slice(0, -1).every((r) => r.glow === 1), "the pour glows the whole time it pours");
    assert.equal(rows.filter((r) => r.state === "warning").every((r) => r.glow === 0), true, "no glow before the pour");
    assert.equal(view.snapshot().pours, 1);
    assert.ok(engine.lights.slice(LIGHT_POOL.lamps).some((l) => l.position && Math.abs(l.position[1] - (heightAt(ctx.world, ...crucible.path.polyline[1]) + ARENA_VIEW.world.pourPulse.lift)) < 1.5));
  } finally {
    restore();
  }
});

test("the HUD world clock counts down to the next pour and then through it", () => {
  const session = createArenaSession(CITADEL_PROVING_STAGE, { seed: 2 });
  const { sim } = session;
  const first = hudInput(sim, { stageLabel: "铸城", level: 8 });
  assert.equal(first.clock.kind, "pour");
  assert.equal(first.clock.label, "浇注将至");
  assert.ok(Math.abs(first.clock.seconds - crucible.first) < 1e-6, `${first.clock.seconds}`);
  assert.equal(first.clock.total, crucible.first);
  const model = arenaHudModel(first, { project: () => ({ x: -500, y: -500 }), protectedRect: { x: 24, y: 64, w: 1232, h: 632 }, viewport: { w: 1280, h: 720 } });
  assert.equal(model.band.clock.label, "浇注将至");
  assert.equal(model.band.clock.icon, "flame");
  const tick = () => stepWorldProps(sim.ctx.props, sim.state.world, [], createShellState(), []);
  while (sim.state.world.props[crucible.id].state !== "pouring") tick();
  const pouring = hudInput(sim, { stageLabel: "铸城", level: 8 });
  assert.equal(pouring.clock.label, "浇注");
  assert.ok(pouring.clock.seconds <= C.pour && pouring.clock.seconds > C.pour - 0.1);
  assert.equal(pouring.clock.total, C.pour);
  while (sim.state.world.props[crucible.id].state === "pouring") tick();
  const after = hudInput(sim, { stageLabel: "铸城", level: 8 });
  assert.equal(after.clock.label, "浇注将至");
  assert.equal(after.clock.total, crucible.period);
  assert.ok(Math.abs(after.clock.seconds - (crucible.period - C.pour)) < 0.1);
});

test("of the eight authored lamps, the four nearest the view are live", () => {
  assert.equal(arena.view.lamps.length, 8);
  for (const look of ["forecourt", "foundry"]) {
    const engine = lightEngine();
    const pool = createLightPool(engine, QUALITY_PRESETS.full);
    for (const focus of [[-20, 12], [12, 4], [0, -15]]) {
      pool.setLamps(nearestLamps(arena.view.lamps, focus[0], focus[1], CITADEL_LOOKS[look].lamp));
      const live = engine.lights.slice(0, LIGHT_POOL.lamps).filter((l) => l.enabled).map((l) => [l.position[0], l.position[2]]);
      const want = [...arena.view.lamps].sort((a, b) => Math.hypot(a[0] - focus[0], a[1] - focus[1]) - Math.hypot(b[0] - focus[0], b[1] - focus[1])).slice(0, 4);
      assert.equal(live.length, 4);
      assert.deepEqual(live, want, `${look}: the nearest four to ${focus}`);
    }
  }
});

test("the dressed citadel scene with seven tank views stays inside 220 meshes and 16 static meshes apart from transient effects", () => {
  const restore = withCanvas();
  try {
    for (const look of ["forecourt", "foundry"]) {
      const root = new Scene();
      const view = createWorldView({ scene: root, arena, look });
      for (let k = 0; k < B.tanks; k += 1) createTankView({ kind: k === 0 ? "vanguard" : "basic", id: k }).enterScene(root);
      let meshes = 0;
      root.traverse((node) => {
        if (node.isMesh && !node.name.startsWith("fx:")) meshes += 1;
      });
      const statics = view.meshes.filter((m) => m.name.startsWith("arena:") && !m.name.startsWith("arena:toy") && !m.name.startsWith("arena:masonry"));
      assert.ok(statics.length <= B.staticMeshes, `${look}: ${statics.length} static meshes`);
      assert.ok(meshes <= B.sceneMeshes, `${look}: ${meshes} meshes`);
    }
  } finally {
    restore();
  }
});

test("the demolition script aims at the turntable's post and leaves the crucible alone", () => {
  const targets = demolitionTargets(arena).filter((t) => t.kind === "prop");
  const turn = targets.find((t) => t.id === table.id);
  assert.ok(turn, "the turntable is a target");
  assert.deepEqual([turn.x, turn.y], table.post);
  assert.equal(turn.toggle, true);
  assert.ok(!targets.some((t) => t.id === crucible.id), "the crucible is no target");
});

test("stage 7's winch houses pose as citadel winch houses, armoured shutter in front, and leave the poses when breached", () => {
  assert.ok(OBJECTIVE_VIEW_KINDS.includes("winch"));
  const view = createTankView({ kind: "winch", id: 9 });
  assert.equal(view.faction, "enemy");
  assert.equal(view.meshes.length, B.tankMeshes);
  const hull = view.meshes[0].geometry;
  const pos = hull.getAttribute("position");
  const color = hull.getAttribute("color");
  let shutter = 0;
  for (let i = 0; i < pos.count; i += 1) {
    const steel = FORECOURT_LOOK.palette.steel.every((c, k) => Math.abs(color.array[i * 3 + k] - c) < 1e-6);
    if (steel && pos.array[i * 3 + 2] < -1) shutter += 1;
  }
  assert.ok(shutter > 0, "the steel shutter faces forward");
  const session = createArenaSession(STAGE_07_ENCOUNTER, { seed: 1 });
  const winches = () => capturePoses(session.sim).filter((p) => p.kind === "winch");
  assert.equal(winches().length, 2);
  session.sim.state.strongpoints[0].sp = 0;
  assert.equal(winches().length, 1);
});

test("stage 8's relays stand as foundry relay pylons that light while held and stay lit once taken", () => {
  const session = createArenaSession(STAGE_08_ENCOUNTER, { seed: 1 });
  const markers = createMarkerViews(session.sim.ctx.compiled);
  const relays = markers.entries.filter((e) => e.kind === "relay");
  assert.deepEqual(relays.map((e) => e.name), RELAYS.map((r) => `arena:marker:relay:${r.name}`));
  assert.ok(markerGeometry("relay").getAttribute("position").count > 80, "the relay is a procedural model");
  const cue = arenaMarkers(session.sim);
  assert.deepEqual(cue.zones.map((z) => z.state), ["active", "idle", "idle"]);
  markers.sync(cue, 0.25);
  assert.deepEqual(relays.map((e) => e.material), ["live", "marker", "marker"]);
  const objective = session.sim.state.objective;
  objective.index = 1;
  objective.contested = true;
  markers.sync(arenaMarkers(session.sim), 0.5);
  assert.deepEqual(relays.map((e) => e.material), ["held", "warning", "marker"]);
  session.sim.state.phase = 1;
  markers.sync(arenaMarkers(session.sim), 0.75);
  assert.deepEqual(relays.map((e) => e.material), ["held", "held", "held"]);
  assert.equal(createMarkerViews(compileArena(CITADEL_PROVING)).entries.some((e) => e.kind === "relay"), false);
});

test("the HUD marks both twin furnaces as the hunt's targets", () => {
  const hunt = { ...STAGE_08_ENCOUNTER, phases: [STAGE_08_ENCOUNTER.phases[1]] };
  const session = createArenaSession(hunt, { seed: 1 });
  const { sim } = session;
  while (sim.state.objective.targets.length < 2) session.step({ move: { x: 0, y: 0 } });
  const hud = hudInput(sim, { stageLabel: "铸造厂", level: 8 });
  const targets = hud.entities.filter((e) => e.kind === "objective");
  assert.equal(targets.length, 2);
  assert.equal(hud.markers.filter((m) => m.kind === "objective").length, 2);
});
