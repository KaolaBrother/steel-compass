import test from "node:test";
import assert from "node:assert/strict";
import { Object3D, Scene } from "@vrpai/sdk";
import { ARENA_BUDGET, ARENA_VIEW, PROPS, SIM } from "../slice/tuning.mjs";
import { createBattleScars } from "./battle-scars.mjs";
import { createCombatFx } from "./combat-fx.mjs";
import { createDestructionFx } from "./destruction-fx.mjs";
import { createShellFx } from "./shell-fx.mjs";
import { createCoverViews } from "./arena/covers.mjs";
import { createExplosions } from "./arena/explosions.mjs";
import { createDemolition, demolitionTargets } from "./arena/demolition.mjs";
import { CHUNK_STATES, instanceShown } from "./arena/masonry.mjs";
import { createMarkerViews, markerGeometry } from "./arena/markers.mjs";
import { buildScene } from "./arena/scenes.mjs";
import { meshGroups } from "./arena/readout.mjs";
import { createPoseScript } from "./arena/script.mjs";
import { createTankView } from "./arena/tank-view.mjs";
import { createToyViews } from "./arena/toys.mjs";
import { WORLD_EVENTS, createWorldView, enrichWorldEvents } from "./arena/world-view.mjs";

const B = ARENA_VIEW.budget;
const UNITS_OF = Object.freeze({ vanguard: "player" });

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

function lightPoolStub() {
  const pulses = [];
  return { pulses, pulse(spec) { pulses.push(spec); return pulses.length; } };
}

function setup({ only = null, seed = 5, dummies = true, cycle = undefined } = {}) {
  const scene = buildScene("budget");
  const root = new Scene();
  const lightPool = lightPoolStub();
  const view = createWorldView({ scene: root, arena: scene.compiled, lightPool, isReducedMotion: () => false });
  const script = createPoseScript(scene.compiled, scene.tanks);
  const demo = createDemolition(scene.compiled, {
    seed,
    only,
    cycle,
    dummies: dummies ? scene.tanks.map((spec) => ({ id: spec.id, unit: UNITS_OF[spec.kind] ?? spec.kind, faction: spec.faction, x: 0, y: 0 })) : [],
  });
  const log = [];
  function step() {
    script.step(SIM.dt);
    demo.pose(script.capture());
    const result = demo.step();
    if (result.reset) view.reset();
    log.push(...result.events);
    view.frame({ dt: SIM.dt, time: result.time, world: demo.state, shells: demo.shells, events: result.events });
    return result;
  }
  function run(seconds, until = null) {
    const n = Math.round(seconds / SIM.dt);
    for (let k = 0; k < n; k += 1) {
      step();
      if (until && until()) return true;
    }
    return false;
  }
  return { scene, root, view, demo, lightPool, log, step, run };
}

function persistent(root) {
  return root.children.filter((node) => !node.name.startsWith("fx:") && !node.name.startsWith("scar:"));
}

function breaches(demo) {
  return demo.state.chunks.filter((c) => c.state === "rubble" || c.state === "cleared").length;
}

function shownState(view, id) {
  const out = [];
  view.masonry.meshes.forEach((mesh, k) => {
    if (instanceShown(mesh.getMatrixAt(id))) out.push(CHUNK_STATES[k]);
  });
  return out;
}

test("after N breaches the scene holds exactly the predicted mesh count and every chunk shows its sim state", () => {
  const restore = withCanvas();
  try {
    const w = setup({ only: "chunk", dummies: false, cycle: Infinity });
    const statics = w.view.meshes.length - B.masonryMeshes - w.view.toys.meshes.length - w.view.ambience.meshes.length;
    assert.ok(w.view.ambience.meshes.length <= 4);
    const predicted = statics + w.view.ambience.meshes.length + B.masonryMeshes + ARENA_BUDGET.props + (w.view.toys.fixtures ? 1 : 0);
    assert.ok(statics <= B.staticMeshes);
    assert.equal(w.view.toys.toys.length, ARENA_BUDGET.props);
    assert.ok(w.view.toys.meshes.length <= B.toyMeshes + B.fixtureMeshes);
    assert.equal(persistent(w.root).length, predicted);
    const marks = [1, 10, 40, 80];
    for (const n of marks) {
      assert.ok(w.run(120, () => breaches(w.demo) >= n), `${n} breaches reached`);
      assert.equal(persistent(w.root).length, predicted, `${n} breaches: persistent meshes`);
      for (const chunk of w.demo.state.chunks) {
        const shown = shownState(w.view, chunk.id);
        if (chunk.state === "cleared") assert.deepEqual(shown, [], `chunk ${chunk.id} cleared`);
        else assert.deepEqual(shown, [chunk.state], `chunk ${chunk.id} ${chunk.state}`);
      }
      const total = predicted + B.tanks * B.tankMeshes;
      assert.ok(total <= B.sceneMeshes, `${total} meshes with seven tanks`);
    }
  } finally {
    restore();
  }
});

test("no geometry attribute is written after its mesh enters the scene (the #123 defect)", () => {
  const restore = withCanvas();
  const add = Object3D.prototype.add;
  const seen = new Map();
  const record = (node) => {
    const geometry = node.geometry;
    if (geometry && !seen.has(geometry)) {
      const attributes = Object.entries(geometry.attributes ?? {}).map(([name, attribute]) => ({ name, attribute, copy: Array.from(attribute.array) }));
      const index = geometry.getIndex?.();
      seen.set(geometry, { node: node.name, attributes, index, indexCopy: index ? Array.from(index.array) : null, meshes: new Set([node]) });
    } else if (geometry) seen.get(geometry).meshes.add(node);
    for (const child of node.children ?? []) record(child);
  };
  Object3D.prototype.add = function patched(...nodes) {
    for (const node of nodes) record(node);
    return add.apply(this, nodes);
  };
  try {
    const w = setup();
    const geometryOf = new Map();
    for (const node of w.root.children) geometryOf.set(node, node.geometry);
    w.view.setWaterLevel(0.3);
    w.run(150);
    assert.ok(seen.size > 20, `${seen.size} geometries watched`);
    for (const [geometry, entry] of seen) {
      for (const { name, attribute, copy } of entry.attributes) {
        assert.equal(geometry.attributes[name], attribute, `${entry.node} ${name} attribute replaced`);
        assert.equal(attribute.needsUpdate, false, `${entry.node} ${name} flagged for upload`);
        assert.equal(attribute.array.length, copy.length, `${entry.node} ${name} resized`);
        for (let i = 0; i < copy.length; i += 1) {
          if (attribute.array[i] !== copy[i] && !(Number.isNaN(copy[i]) && Number.isNaN(attribute.array[i]))) {
            assert.fail(`${entry.node} ${name}[${i}] written after creation`);
          }
        }
      }
      if (entry.index) {
        assert.equal(geometry.getIndex(), entry.index);
        assert.deepEqual(Array.from(entry.index.array), entry.indexCopy);
      }
    }
    for (const [node, geometry] of geometryOf) assert.equal(node.geometry, geometry, `${node.name} kept its geometry`);
  } finally {
    Object3D.prototype.add = add;
    restore();
  }
});

test("a three-minute demolition draws every world event and keeps the effect pools inside their caps", () => {
  const restore = withCanvas();
  try {
    const w = setup({ seed: 2 });
    w.run(180);
    const snap = w.view.snapshot();
    for (const type of WORLD_EVENTS) assert.ok(snap.drawn[type] > 0, `${type} drawn (${snap.drawn[type]})`);
    for (const type of WORLD_EVENTS) assert.equal(snap.drawn[type], w.log.filter((e) => e.type === type).length);
    assert.ok(w.demo.snapshot().cycles >= 2, "the arena was rebuilt between cycles");
    assert.ok(snap.fires.peak <= ARENA_VIEW.world.fires);
    assert.ok(snap.fires.pool <= ARENA_VIEW.world.fires);
    assert.ok(w.lightPool.pulses.some((p) => p.priority === ARENA_VIEW.world.firePulse.priority), "fires pulse a light");
    assert.ok(snap.covers.states.some((c) => c.state === "burned"), "an awning reaches its end state");
    assert.ok(snap.covers.shown < snap.covers.covers, "the burned awning cloth is out of the scene");
    for (const [name, cap] of Object.entries(snap.shellFx.caps)) assert.ok(snap.shellFx.pools[name] <= cap, `shell ${name}`);
    for (const [name, size] of Object.entries(snap.destructionFx.pool)) assert.ok(size <= snap.destructionFx.cap[name], `destruction ${name}`);
    assert.ok(snap.combatFx.spawned > 0, "blocked armour hits drawn");
  } finally {
    restore();
  }
});

test("every toy reaches its after state through the real sim and its view changes by transform and material only", () => {
  const restore = withCanvas();
  try {
    const w = setup({ only: "prop", dummies: false, cycle: Infinity });
    const before = new Map(w.view.toys.toys.map((toy) => [toy.prop.id, {
      geometry: toy.mesh.geometry,
      position: [toy.mesh.position.x, toy.mesh.position.y, toy.mesh.position.z],
      scale: [toy.mesh.scale.x, toy.mesh.scale.y, toy.mesh.scale.z],
      quaternion: [toy.mesh.quaternion.x, toy.mesh.quaternion.y, toy.mesh.quaternion.z, toy.mesh.quaternion.w],
      material: toy.mesh.material,
    }]));
    const after = { barrel: "spent", "ammo-dump": "spent", topple: "fallen", emplacement: "destroyed", bridge: "destroyed" };
    const done = () => w.demo.state.props.every((s) => !(s.kind in after) || s.state === after[s.kind]);
    assert.ok(w.run(200, done), JSON.stringify(w.demo.state.props.map((s) => [s.kind, s.state])));
    w.run(ARENA_VIEW.world.fall + 0.2);
    for (const toy of w.view.toys.toys) {
      const s = w.demo.state.props[toy.prop.id];
      const was = before.get(toy.prop.id);
      assert.equal(toy.mesh.geometry, was.geometry, `${toy.mesh.name} kept its geometry`);
      if (!(s.kind in after)) continue;
      const moved = [toy.mesh.position.x, toy.mesh.position.y, toy.mesh.position.z].some((v, i) => Math.abs(v - was.position[i]) > 1e-6)
        || [toy.mesh.scale.x, toy.mesh.scale.y, toy.mesh.scale.z].some((v, i) => Math.abs(v - was.scale[i]) > 1e-6)
        || [toy.mesh.quaternion.x, toy.mesh.quaternion.y, toy.mesh.quaternion.z, toy.mesh.quaternion.w].some((v, i) => Math.abs(v - was.quaternion[i]) > 1e-6);
      assert.ok(moved || toy.mesh.material !== was.material, `${toy.mesh.name} ${s.state} looks different`);
    }
    for (const toy of w.view.toys.toys.filter((t) => t.prop.kind === "topple")) {
      const s = w.demo.state.props[toy.prop.id];
      const [fx, fy] = toy.prop.falls[s.dir];
      const l = Math.hypot(fx, fy);
      const q = toy.mesh.quaternion;
      const upX = 2 * (q.x * q.y - q.w * q.z);
      const upY = 1 - 2 * (q.x * q.x + q.z * q.z);
      const upZ = 2 * (q.y * q.z + q.w * q.x);
      assert.ok(Math.abs(upY) < 0.02, `${toy.mesh.name} lies flat`);
      assert.ok(upX * (fx / l) + upZ * (fy / l) > 0.98, `${toy.mesh.name} fell along its authored direction`);
    }
  } finally {
    restore();
  }
});

test("each toy kind poses its states: fuse glow, crates scorched, gate sinks, drawbridge rises, emplacement aims and is captured", () => {
  const scene = buildScene("budget");
  const toys = createToyViews(scene.compiled);
  const kind = (k) => toys.toys.find((toy) => toy.prop.kind === k);
  const pose = (toy, s) => toys.sync([{ id: toy.prop.id, kind: toy.prop.kind, t: 0, ...s }], 0.5);
  const barrel = kind("barrel");
  pose(barrel, { state: "fused" });
  assert.equal(barrel.material, "hot");
  pose(barrel, { state: "spent" });
  assert.equal(barrel.material, "charred");
  assert.ok(barrel.mesh.scale.y < 0.3);
  const dump = kind("ammo-dump");
  pose(dump, { state: "damaged" });
  assert.equal(dump.material, "scorched");
  const gate = kind("barrier");
  const restY = gate.mesh.position.y;
  pose(gate, { state: "closed" });
  pose(gate, { state: "open", t: ARENA_VIEW.world.gateTravel });
  assert.ok(Math.abs(restY - gate.mesh.position.y - 1.35) < 1e-6, "the gate sinks below the ground");
  pose(gate, { state: "closing", t: 0 });
  pose(gate, { state: "closed", t: ARENA_VIEW.world.gateTravel / 2 });
  assert.ok(gate.mesh.position.y < restY && gate.mesh.position.y > restY - 1.35, "the gate rises");
  const bridge = kind("bridge");
  pose(bridge, { state: "raised" });
  const q = bridge.mesh.quaternion;
  const spanY = 2 * (q.x * q.y + q.w * q.z);
  assert.ok(Math.abs(spanY - Math.sin((ARENA_VIEW.world.drawbridgeAngle * Math.PI) / 180)) < 1e-6, "the leaf stands at the drawbridge angle");
  const gun = kind("emplacement");
  pose(gun, { state: "active", faction: "enemy", ax: 0, ay: 1 });
  assert.ok(Math.abs(gun.mesh.rotation.y - -Math.PI / 2) < 1e-9);
  pose(gun, { state: "active", faction: "player", ax: 1, ay: 0 });
  assert.equal(gun.material, "ally");
  pose(gun, { state: "destroyed", ax: 1, ay: 0 });
  assert.equal(gun.material, "charred");
  assert.ok(gun.mesh.scale.y < 0.5);
  assert.ok(toys.fixtures, "switch posts, plates and capture pads share one fixture mesh");
});

test("the shared marker models show beacon SP and gate warning states", () => {
  const scene = buildScene("budget");
  const markers = createMarkerViews(scene.compiled);
  const byName = new Map(markers.entries.map((entry) => [entry.name, entry]));
  assert.ok(byName.has("arena:marker:start"));
  assert.ok(byName.has("arena:marker:beacon"));
  assert.ok(byName.has("arena:marker:gate:north"));
  assert.ok(byName.has("arena:marker:gate:south"));
  for (const kind of ["start", "beacon", "gate"]) {
    const geometry = markerGeometry(kind);
    assert.equal(geometry, markerGeometry(kind), `${kind} geometry is built once`);
    assert.ok(geometry.getAttribute("position").count > 80, `${kind} is a procedural model`);
    assert.ok(geometry.getAttribute("uv2"), `${kind} keeps the WK layout`);
  }

  const cue = { beacon: { sp: 12, spMax: 12 }, gates: [{ name: "north", state: "warning" }] };
  markers.sync(cue, 0.125);
  assert.equal(byName.get("arena:marker:beacon").material, "marker");
  assert.equal(byName.get("arena:marker:gate:north").material, "warning");
  assert.ok(byName.get("arena:marker:gate:north").mesh.scale.x > 1.02, "the warning gate pulses");
  assert.equal(byName.get("arena:marker:gate:south").material, "marker");
  cue.beacon.sp = 7;
  markers.sync(cue, 0.5);
  assert.equal(byName.get("arena:marker:beacon").material, "worn");
  cue.beacon.sp = 3;
  markers.sync(cue, 0.5);
  assert.equal(byName.get("arena:marker:beacon").material, "critical");
  cue.beacon.sp = 0;
  cue.gates[0].state = "idle";
  markers.sync(cue, 0.5);
  assert.equal(byName.get("arena:marker:beacon").material, "charred");
  assert.equal(byName.get("arena:marker:gate:north").mesh.scale.x, 1);
});

test("an awning cloth burns by transform and material, is put away at its end state and resets whole", () => {
  const restore = withCanvas();
  try {
    const scene = buildScene("budget");
    const root = new Scene();
    const covers = createCoverViews(root, scene.compiled);
    assert.equal(covers.entries.length, 2);
    for (const mesh of covers.meshes) root.add(mesh);
    const entry = covers.entries[0];
    const geometry = entry.mesh.geometry;
    covers.sync([{ id: entry.cover.id, state: "burning", t: 0.4 }], 0.5);
    assert.equal(entry.material, "burning");
    assert.ok(entry.mesh.scale.y < 1 && entry.mesh.scale.y > 0.2, `burning scale ${entry.mesh.scale.y}`);
    assert.equal(entry.mesh.parent, root);
    covers.sync([{ id: entry.cover.id, state: "burned", t: 1 }], 1);
    assert.equal(entry.material, "charred");
    assert.equal(entry.mesh.visible, false, "the burned cloth is put away");
    assert.equal(entry.mesh.geometry, geometry, "the cloth keeps its geometry");
    covers.reset();
    assert.deepEqual([entry.mesh.parent, entry.mesh.visible], [root, true]);
    assert.equal(entry.material, "awning");
    assert.deepEqual([entry.mesh.scale.x, entry.mesh.scale.y, entry.mesh.scale.z], [1, 1, 1]);
  } finally {
    restore();
  }
});

test("water moves as one mesh on its vertical axis", () => {
  const restore = withCanvas();
  try {
    const scene = buildScene("budget");
    const root = new Scene();
    const view = createWorldView({ scene: root, arena: scene.compiled });
    assert.equal(view.water.name, "arena:water");
    const geometry = view.water.geometry;
    assert.equal(view.setWaterLevel(-0.4), true);
    assert.equal(view.water.position.y, -0.4);
    assert.equal(view.setWaterLevel(-0.4), false);
    assert.equal(view.water.geometry, geometry);
    assert.deepEqual([view.water.position.x, view.water.position.z], [0, 0]);
  } finally {
    restore();
  }
});

test("fire patches are pooled cards that are put away when they burn out", () => {
  const restore = withCanvas();
  try {
    const w = setup({ only: "prop", dummies: false });
    assert.ok(w.run(120, () => w.log.some((e) => e.type === "fire-started")));
    const burning = () => w.root.children.filter((node) => node.name.startsWith("fx:arena:fire:") && node.visible).length;
    assert.ok(burning() > 0);
    w.run(30, () => w.demo.state.fires.length === 0);
    w.step();
    assert.equal(burning(), 0);
    assert.ok(w.view.fires.snapshot().pool <= ARENA_VIEW.world.fires);
  } finally {
    restore();
  }
});

test("the demolition script aims at every chunk and toy it can reach from a standable cell", () => {
  const scene = buildScene("budget");
  const targets = demolitionTargets(scene.compiled);
  const chunks = new Set(targets.filter((t) => t.kind === "chunk").map((t) => t.id));
  assert.equal(chunks.size, scene.compiled.chunks.length);
  const props = new Set(targets.filter((t) => t.kind === "prop").map((t) => t.id));
  for (const prop of scene.compiled.props) {
    if (prop.kind === "barrier" && prop.trigger !== "switch") continue;
    assert.ok(props.has(prop.id), `${prop.kind} ${prop.id} targeted`);
  }
});

test("enriched events carry the breaching shell's heading and the topple's fall line", () => {
  const scene = buildScene("budget");
  const arena = scene.compiled;
  const topple = arena.props.find((p) => p.kind === "topple");
  const out = enrichWorldEvents(arena, [
    { type: "wall-hit", chunk: 4, heading: { x: 0, y: 1 } },
    { type: "chunk-collapsed", chunk: 4, x: 1, y: 2 },
    { type: "prop-settled", prop: topple.id, kind: "topple", state: "fallen", dir: 0, revision: 3 },
  ]);
  assert.deepEqual(out[1].heading, { x: 0, y: 1 });
  assert.deepEqual([out[2].x, out[2].y], topple.at);
  assert.equal(out[2].length, PROPS.topple.length[topple.form]);
  assert.ok(Math.abs(Math.hypot(out[2].heading.x, out[2].heading.y) - 1) < 1e-12);
});

test("the v9 effect modules take arena heading vectors, materials, zones and chunk ids by addition", () => {
  const restore = withCanvas();
  try {
    const flashYaws = (heading) => {
      const scene = new Scene();
      const fx = createShellFx(scene, { groundTop: 0, shotAltitude: 0.55 });
      fx.update({ shots: [] }, [{ type: "shot-fired", x: 0, y: 0, heading, direction: "up", source: "player" }], 0);
      return fx.drawn().filter((node) => node.userData?.kind === "muzzle-flash").map((node) => node.rotation.y).sort((a, b) => a - b);
    };
    const yawsY = flashYaws({ x: 0, y: 1 });
    const yawsX = flashYaws({ x: 1, y: 0 });
    assert.equal(yawsY.length, 2);
    assert.ok(Math.abs(yawsY[0]) < 1e-9 && Math.abs(yawsY[1] - Math.PI / 2) < 1e-9, `heading +y flashes at ${yawsY}`);
    assert.ok(Math.abs(yawsX[0] - Math.PI / 2) < 1e-9 && Math.abs(yawsX[1] - Math.PI) < 1e-9, `heading +x flashes at ${yawsX}`);
    const root = new Scene();
    const shell = createShellFx(root, { groundTop: 0, shotAltitude: 0.55 });
    const kinds = () => shell.drawn().map((node) => node.userData?.kind);
    shell.update({ shots: [] }, [{ type: "wall-hit", x: 3, y: 0, material: "steel", heading: { x: 1, y: 0 }, source: "player" }], 0);
    assert.ok(kinds().includes("steel-spark"), "a steel wall-hit without an element sparks");
    shell.update({ shots: [] }, [{ type: "shell-ricochet", x: 3, y: 0, heading: { x: -1, y: 0 }, surface: "rock" }], 0);
    assert.ok(kinds().includes("ricochet-spark"));
    const before = kinds().filter((k) => k === "armour-spark").length;
    shell.update({ shots: [] }, [{ type: "armour-hit", x: 5, y: 0, zone: "rear", heading: { x: 1, y: 0 }, ricochet: false }], 0);
    assert.ok(kinds().filter((k) => k === "armour-spark").length >= before + 7, "a rear hit throws a bigger burst");
    const tankSparks = kinds().filter((k) => k === "tank-spark").length;
    shell.update({ shots: [] }, [{ type: "tank-hit", x: 5, y: 0, zone: "rear", cause: "shell", damage: 6 }], 0);
    assert.equal(kinds().filter((k) => k === "tank-spark").length, tankSparks, "an arena tank-hit is drawn by its armour-hit");
    shell.update({ shots: [{ id: 1, x: 0, y: 0, h: 1.2, dx: 0, dy: 1, faction: "player" }] }, [], 0);
    const body = shell.drawn().find((node) => node.name.startsWith("fx:shell:body:"));
    assert.ok(Math.abs(body.position.y - (0.55 + 1.2)) < 1e-9, "a shell on a plateau flies at its height");

    const combat = createCombatFx(root, { groundTop: 0 });
    assert.equal(combat.handleEvents([{ type: "armour-hit", x: 1, y: 1, multiplier: 0 }]), true);
    assert.equal(combat.handleEvents([{ type: "armour-hit", x: 1, y: 1, multiplier: 1 }]), false);

    const explosions = createExplosions(root);
    const destruction = createDestructionFx(root, { explosions, groundTop: 0, isReducedMotion: () => false });
    assert.equal(destruction.handleEvents([{ type: "chunk-collapsed", chunk: 3, x: 0, y: 0, heading: { x: 1, y: 0 } }]), true);
    destruction.update(0.05);
    explosions.step(0);
    const chips = root.children.find((node) => node.name === "fx:blast:chips");
    const debris = Array.from({ length: chips.count }, (_, i) => chips.getMatrixAt(i)).filter((m) => Math.hypot(m[0], m[1], m[2]) > 0.0005);
    assert.ok(debris.length >= 6);
    const mean = debris.reduce((sum, m) => sum + m[12], 0) / debris.length;
    assert.ok(mean > 0.05, `debris flies along the shell (${mean.toFixed(3)})`);
    assert.equal(destruction.handleEvents([{ type: "prop-triggered", prop: 2, kind: "ammo-dump", x: 4, y: 4, blast: 5 }]), true);

    const scars = createBattleScars(root, { groundTop: 0 });
    scars.update(0, [{ type: "chunk-collapsed", chunk: 7, x: 2, y: 2 }, { type: "chunk-cleared", chunk: 7, x: 2, y: 2 }], null);
    assert.equal(scars.snapshot().scorch, 1, "one scar per chunk");
    scars.update(0, [{ type: "prop-triggered", prop: 1, kind: "barrel", x: 6, y: 6, blast: 3.5 }], null);
    assert.equal(scars.snapshot().scorch, 2);
    assert.deepEqual(scars.snapshot().chunkScars, [7]);
  } finally {
    restore();
  }
});

test("the budget scene with tank views stays inside 220 meshes apart from transient effects", () => {
  const restore = withCanvas();
  try {
    const w = setup();
    const tanks = w.scene.tanks.map((spec) => createTankView({ kind: spec.kind, id: spec.id }));
    for (const tank of tanks) tank.enterScene(w.root);
    w.run(60);
    const groups = meshGroups(w.root);
    assert.equal(groups.other, 0);
    assert.equal(groups.tanks, B.tanks * B.tankMeshes);
    const parkedCovers = w.view.covers.entries.filter((entry) => !entry.mesh.visible).length;
    assert.equal(groups.world, w.view.meshes.length - parkedCovers);
    assert.ok(groups.world + groups.tanks <= B.sceneMeshes, `${groups.world + groups.tanks} meshes`);
    assert.ok(groups.world + groups.tanks + groups.scars <= B.sceneMeshes, `${groups.world + groups.tanks + groups.scars} meshes with scars`);
  } finally {
    restore();
  }
});
