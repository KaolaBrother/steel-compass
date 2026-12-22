import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";

import { compileArena } from "../slice/arena/compile.mjs";
import { DESERT_PROVING, DESERT_PROVING_STAGE } from "../slice/arenas/desert-proving.mjs";
import { OASIS } from "../slice/arenas/oasis.mjs";
import { SALT_LAKE } from "../slice/arenas/salt-lake.mjs";
import { STAGE_01_ENCOUNTER } from "../slice/arenas/stage-01.mjs";
import { ARCH_POST, TWIN_GORGE } from "../slice/arenas/twin-gorge.mjs";
import { armTank, createShellState, fireShell, stepShells } from "../slice/ballistics.mjs";
import { pointInShape } from "../slice/geom.mjs";
import { createTank } from "../slice/kinematics.mjs";
import { arenaHudModel } from "../slice/screens.mjs";
import { ARENA_VIEW, PROPS, SIM, STORM, UNITS } from "../slice/tuning.mjs";
import { stormBand } from "../slice/weather.mjs";
import { createWorldProps, createWorldPropsState, stepWorldProps } from "../slice/world-props.mjs";
import { DESERT_LOOK, DESERT_LOOKS } from "./arena/desert.mjs";
import { createArenaSession, hudInput } from "./arena/session.mjs";
import { STAGE_AIR } from "./arena/ambience.mjs";
import { createToyViews } from "./arena/toys.mjs";
import { createStormView, stormDensity, stormFog } from "./arena/weather-view.mjs";
import { groundDetail } from "./arena/world-detail.mjs";
import { buildWorldLayers, createWorldMeshes } from "./arena/world-mesh.mjs";
import { createWorldView } from "./arena/world-view.mjs";

const VIEWPORT = { w: 1280, h: 720 };
const RECT = { x: 24, y: 64, w: 1232, h: 632 };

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

function offscreen() {
  return { project: () => ({ x: -500, y: -500 }), protectedRect: RECT, viewport: VIEWPORT };
}

test("the desert look dresses the proving yard inside the existing world layers", () => {
  const arena = compileArena(DESERT_PROVING);
  const plain = buildWorldLayers(arena);
  const dressed = buildWorldLayers(arena, { look: "desert" });
  assert.deepEqual([...dressed.keys()].sort(), [...plain.keys()].sort());
  for (const key of ["ground", "decor", "backdrop", "steel"]) assert.ok(dressed.get(key).vertexCount > plain.get(key).vertexCount, key);
  assert.equal(createWorldMeshes(arena, { look: "desert" }).length, createWorldMeshes(arena).length);
  const g = dressed.get("ground").arrays().colors;
  assert.ok(Math.abs(g[0] - DESERT_LOOK.ground[0]) < 1e-6, "the wadi floor takes the look's ground colour");
  const cliffs = dressed.get("cliffs").arrays().colors;
  assert.ok(Math.abs(cliffs[0] - DESERT_LOOK.palette.cliff[0]) < 1e-6, "terrace faces are dune sand");
  const stage1 = compileArena(STAGE_01_ENCOUNTER.arena);
  assert.equal(createWorldMeshes(stage1, { look: "desert" }).length, createWorldMeshes(stage1).length, "the look adds vertices, never meshes");
});

test("the salt, oasis and gorge looks dress their stages without a mesh more than the desert look", () => {
  for (const spec of [SALT_LAKE, OASIS, TWIN_GORGE]) {
    const arena = compileArena(spec);
    const look = DESERT_LOOKS[spec.look];
    assert.ok(look, spec.look);
    assert.equal(groundDetail(spec.look), "sand");
    assert.ok(STAGE_AIR[spec.look]);
    assert.equal(createWorldMeshes(arena, { look: spec.look }).length, createWorldMeshes(arena, { look: "desert" }).length);
    const { colors } = buildWorldLayers(arena, { look: spec.look }).get("ground").arrays();
    assert.ok(Math.abs(colors[0] - look.ground[0]) < 1e-6, `${spec.look} ground`);
  }
  const { salt, ...others } = DESERT_LOOKS;
  const pale = Math.min(...salt.ground);
  assert.ok(Math.max(...salt.ground) - pale < 0.08, "the lake has no hue of its own");
  assert.ok(Object.values(others).every((look) => Math.min(...look.ground) < pale), "the lake is the palest ground of the desert");
});

test("both feet of the rock arch stand on rock, and its outpost lies between them", () => {
  const arena = compileArena(TWIN_GORGE);
  const { from, to, rise } = DESERT_LOOKS.gorge.arch;
  const rocks = arena.view.solids.filter((s) => s.material === "rock").flatMap((s) => s.solids.map((id) => arena.solids[id].shape));
  for (const [x, y] of [from, to]) assert.ok(rocks.some((shape) => pointInShape(shape, x, y)), `foot at ${x}, ${y}`);
  assert.ok(ARCH_POST[0] > from[0] && ARCH_POST[0] < to[0]);
  assert.ok(rise > 3, "a tank drives under it");
});

test("only the oasis grows palms where other stages keep their trees", () => {
  const arena = compileArena(OASIS);
  const tree = (look) => createToyViews(arena, { look }).toys.find((t) => t.prop.form === "tree").mesh.geometry.getAttribute("position").count;
  assert.notEqual(tree("oasis"), tree("desert"));
  assert.equal(tree("desert"), tree(null));
});

test("the pump rig is an open derrick on the salt lake and a crane everywhere else", () => {
  const arena = compileArena(SALT_LAKE);
  const rig = (look) => createToyViews(arena, { look }).toys.find((t) => t.prop.form === "crane").mesh.geometry.getAttribute("position").count;
  assert.notEqual(rig("salt"), rig("desert"));
  assert.equal(rig("desert"), rig(null));
});

test("the dressed desert yard stays inside the static and toy mesh budgets", () => {
  const restore = withCanvas();
  try {
    const arena = compileArena(DESERT_PROVING);
    const root = new Scene();
    const view = createWorldView({ scene: root, arena, look: "desert" });
    const statics = view.meshes.filter((m) => m.name.startsWith("arena:") && !m.name.startsWith("arena:toy") && !m.name.startsWith("arena:masonry"));
    assert.ok(statics.length <= ARENA_VIEW.budget.staticMeshes, `${statics.length} static meshes`);
    assert.equal(view.toys.toys.length, arena.props.length, "one mesh per toy, the pipeline included");
    assert.ok(view.meshes.length < ARENA_VIEW.budget.sceneMeshes);
    const pipe = view.toys.toys.find((t) => t.prop.kind === "pipeline");
    assert.ok(pipe.mesh.geometry.getAttribute("uv2"), "the pipeline carries the pinned attribute layout");
  } finally {
    restore();
  }
});

test("a shot pipeline glows while it burns, chars when spent, keeps its geometry, and every lit section shows a fire card", () => {
  const restore = withCanvas();
  try {
    const arena = compileArena(DESERT_PROVING);
    const ctx = createWorldProps(arena);
    const state = createWorldPropsState(ctx, { seed: 1 });
    const root = new Scene();
    const view = createWorldView({ scene: root, arena, look: "desert" });
    const pipe = arena.props.find((p) => p.kind === "pipeline");
    const toy = view.toys.toys.find((t) => t.prop.id === pipe.id);
    const geometry = toy.mesh.geometry;
    const section = pipe.sections[5];
    const mid = [(section.a[0] + section.b[0]) / 2, (section.a[1] + section.b[1]) / 2];
    const shells = createShellState();
    const gunner = armTank(createTank(ctx.world, { id: 0, faction: "player", hull: UNITS.player.hull, x: mid[0], y: mid[1] - 5, fx: 0, fy: 1 }), "player");
    fireShell(shells, gunner, [], { dx: 0, dy: 1 });
    let peak = 0;
    for (let k = 0; k < Math.round((PROPS.pipeline.burn + 12) / SIM.dt); k += 1) {
      const events = [];
      stepShells(ctx.ballistics, shells, [], events, { at: state.step * SIM.dt, active: ctx.isActive });
      stepWorldProps(ctx, state, [], shells, events);
      view.frame({ dt: SIM.dt, time: state.step * SIM.dt, world: state, shells: shells.shells, events });
      const s = state.props[pipe.id];
      if (s.state === "burning") assert.equal(toy.material, "hot");
      peak = Math.max(peak, view.fires.snapshot().live);
      if (s.state === "spent") break;
    }
    assert.equal(state.props[pipe.id].state, "spent");
    assert.equal(toy.material, "charred");
    assert.equal(toy.mesh.geometry, geometry);
    assert.equal(peak, pipe.sections.length, "every section burns at once at the peak");
    assert.equal(view.fires.snapshot().dropped, 0);
    assert.ok(pipe.sections.length <= ARENA_VIEW.world.fires);
    assert.equal(root.children.filter((n) => n.name.startsWith("fx:arena:fire:") && n.visible).length, 0, "fire cards are put away");
  } finally {
    restore();
  }
});

test("the storm fog thickens toward a front and writes the engine only when it changes", () => {
  const base = { density: 0, color: [0.1, 0.1, 0.1] };
  const storm = compileArena(DESERT_PROVING).weather.storm;
  const band = stormBand(storm, STORM.first + 4);
  const far = stormFog(band, band.hi * storm.heading[0] + 40, band.hi * storm.heading[1] + 40, base, 26);
  assert.equal(far.k, 0);
  assert.equal(far.density, base.density);
  const s = (band.lo + band.hi) / 2;
  const inside = stormFog(band, s * band.ux, s * band.uy, base, 26);
  assert.equal(inside.k, 1);
  assert.ok(Math.abs(1 - Math.exp(-((inside.density * 26) ** 2)) - ARENA_VIEW.storm.veil) < 1e-9, "the veil at the focus distance is the tuned one");
  assert.ok(stormDensity(58) < stormDensity(26), "a farther camera gets a thinner fog");
  assert.deepEqual(inside.color, [...ARENA_VIEW.storm.color]);
  const edge = band.hi + ARENA_VIEW.storm.edge / 2;
  const half = stormFog(band, edge * band.ux, edge * band.uy, base, 26);
  assert.ok(half.k > 0.4 && half.k < 0.6);
  assert.equal(stormFog(null, 0, 0, base, 26).k, 0);

  const calls = [];
  const engine = { set_fog_density: (d) => calls.push(["density", d]), set_fog_color: (...c) => calls.push(["color", c]) };
  const view = createStormView(engine, base);
  view.frame(null, 0, 0, 26);
  view.frame(null, 0, 0, 26);
  assert.equal(view.snapshot().writes, 1);
  view.frame(band, s * band.ux, s * band.uy, 26);
  assert.equal(view.snapshot().writes, 2);
  assert.deepEqual(calls.at(-2), ["density", stormDensity(26)]);
  view.invalidate();
  view.frame(band, s * band.ux, s * band.uy, 26);
  assert.equal(view.snapshot().writes, 3);
  const near = band.hi + ARENA_VIEW.storm.edge * 0.99;
  view.frame(band, near * band.ux, near * band.uy, 26);
  const writes = view.snapshot().writes;
  const nudge = band.hi + ARENA_VIEW.storm.edge * 0.995;
  view.frame(band, nudge * band.ux, nudge * band.uy, 26);
  assert.equal(view.snapshot().writes, writes, "a change under the step is skipped");
  view.frame(band, (band.hi + 40) * band.ux, (band.hi + 40) * band.uy, 26);
  assert.equal(view.snapshot().writes, writes + 1, "leaving the front restores the base exactly");
  assert.deepEqual(calls.at(-2), ["density", base.density]);
});

test("the HUD shows the time to the next front, and off-screen arrows obey the storm", () => {
  const session = createArenaSession(DESERT_PROVING_STAGE, { seed: 2 });
  const { sim } = session;
  const first = hudInput(sim, { stageLabel: "沙丘", level: 3 });
  assert.equal(first.clock.kind, "storm");
  assert.equal(first.clock.label, "沙暴将至");
  assert.ok(Math.abs(first.clock.seconds - STORM.first) < 1e-9);
  const model = arenaHudModel(first, offscreen());
  assert.equal(model.band.clock.label, "沙暴将至");
  assert.equal(model.band.clock.icon, "cloud");

  while (!sim.state.world.storm) session.step(null);
  const band = sim.state.world.storm;
  const passing = hudInput(sim, { stageLabel: "沙丘", level: 3 });
  assert.equal(passing.clock.label, "沙暴");

  const p = sim.state.player;
  const s = (band.lo + band.hi) / 2;
  const across = [-band.uy, band.ux];
  p.x = s * band.ux;
  p.y = s * band.uy;
  const enemy = { ...p, id: 99, faction: "enemy", unit: "basic", x: p.x + across[0] * (STORM.sight + 3), y: p.y + across[1] * (STORM.sight + 3) };
  sim.state.enemies.push(enemy);
  const hidden = hudInput(sim, { stageLabel: "沙丘", level: 3 });
  assert.ok(!hidden.entities.some((e) => e.x === enemy.x && e.y === enemy.y), "no arrow to an enemy hidden by the front");
  enemy.x = p.x + across[0] * (STORM.sight - 1);
  enemy.y = p.y + across[1] * (STORM.sight - 1);
  const near = hudInput(sim, { stageLabel: "沙丘", level: 3 });
  assert.ok(near.entities.some((e) => e.x === enemy.x && e.y === enemy.y && e.kind === "threat"), "an enemy inside the storm sight keeps its arrow");
  sim.state.world.storm = null;
  enemy.x = p.x + across[0] * (STORM.sight + 3);
  enemy.y = p.y + across[1] * (STORM.sight + 3);
  const calm = hudInput(sim, { stageLabel: "沙丘", level: 3 });
  assert.ok(calm.entities.some((e) => e.x === enemy.x && e.y === enemy.y), "outside a front nothing changes");
  sim.state.world.storm = band;
  sim.state.enemies.pop();
});

test("a stage without weather keeps an empty clock", () => {
  const session = createArenaSession(STAGE_01_ENCOUNTER, { seed: 2 });
  const input = hudInput(session.sim, { stageLabel: "第一关", level: 1 });
  assert.equal(input.clock, null);
});

test("the desert toy view poses the pipeline by material only", () => {
  const arena = compileArena(DESERT_PROVING);
  const toys = createToyViews(arena);
  const pipe = toys.toys.find((t) => t.prop.kind === "pipeline");
  const pose = (state) => toys.sync([{ id: pipe.prop.id, kind: "pipeline", t: 0, state, sections: [] }], 0);
  const at = [pipe.mesh.position.x, pipe.mesh.position.y, pipe.mesh.position.z];
  pose("burning");
  assert.equal(pipe.material, "hot");
  pose("spent");
  assert.equal(pipe.material, "charred");
  assert.deepEqual([pipe.mesh.position.x, pipe.mesh.position.y, pipe.mesh.position.z], at);
});
