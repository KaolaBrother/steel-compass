import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { INTERCEPT_STAGE, RESCUE_STAGE } from "../slice/fixtures/mission-stages.mjs";
import { createArenaSlice, stepArenaSlice } from "../slice/game-slice.mjs";
import { arenaCalloutFor, arenaHudModel } from "../slice/screens.mjs";
import { ARENA_VIEW, INTERCEPT, RESCUE, SIM, SPECIALISTS } from "../slice/tuning.mjs";
import { unitBars } from "./arena/bars.mjs";
import { ARENA_HUD_POOL } from "./arena/hud.mjs";
import { MISSION_FX, createMissionFx, roadGeometry, roadPoints } from "./arena/mission-fx.mjs";
import { createOrders } from "./arena/orders.mjs";
import { ARENA_SCREEN_LABELS, arenaIntroModel, arenaResultsModel, outcomeCause } from "./arena/screens.mjs";
import { ARENA_SESSION, capturePoses, captiveStates, hudInput } from "./arena/session.mjs";
import { SPECIALIST_FX, createSpecialistFx, rampShare } from "./arena/specialist-fx.mjs";
import { poolBudget, stageRoster, trucksAtOnce } from "./arena/tank-roster.mjs";
import { createTankPool, createTankView } from "./arena/tank-view.mjs";
import { ARENA_HINTS, createArenaTeaching } from "./arena/teaching.mjs";
import { cueForEvent } from "./audio.mjs";
import { feelForEvent } from "./feel.mjs";
import { shown } from "./fx-park.mjs";

const IDLE = { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false };
const SEAMS = { project: (x, y) => ({ x: 400 + x * 10, y: 400 + y * 10 }), protectedRect: { x: 0, y: 0, w: 800, h: 800 }, viewport: { w: 800, h: 800 } };
const ROAD = INTERCEPT_STAGE.phases[0].objective.path;

function start(stage, beats = [], options = {}) {
  const [phase] = stage.phases;
  const never = [{ id: "never", gates: ["north-west"], trigger: { at: 9999 }, units: phase.beats[0].units }];
  const sim = createArenaSlice({ ...stage, id: `${stage.id}-page`, phases: [{ ...phase, beats: beats.length > 0 ? beats : never }] }, { seed: 5, lives: 9, ...options });
  sim.state.player.invincible = Infinity;
  return sim;
}

function run(sim, seconds, each = null) {
  const events = [];
  for (let k = 0; k < Math.round(seconds / SIM.dt) && sim.state.outcome === null; k += 1) {
    each?.(sim);
    events.push(...stepArenaSlice(sim, IDLE));
  }
  return events;
}

const stand = (x, y) => ({ state }) => Object.assign(state.player, { x, y, vx: 0, vy: 0 });
const input = (sim) => hudInput(sim, { stageLabel: "x", level: 2 });
const labels = (sim, kind) => input(sim).markers.filter((m) => m.kind === kind).map((m) => m.label);
const live = (scene) => scene.children.filter((node) => shown(node)).map((node) => node.name);

test("a captive's marker says what is missing, and the bar carries his health and the progress", () => {
  const sim = start(RESCUE_STAGE);
  const { state } = sim;
  const [captive] = state.objective.captives;
  run(sim, 0.1);
  assert.deepEqual(labels(sim, "captive"), ["麻雀 · 再靠近些"]);
  const guard = { ...state.player, id: 900, faction: "enemy", unit: "basic", x: captive.at[0] + RESCUE.clear - 1, y: captive.at[1], sp: 4, spMax: 4 };
  state.enemies.push(guard);
  captive.contested = true;
  assert.deepEqual(labels(sim, "captive-held"), ["麻雀 · 守军还在"]);
  assert.equal(input(sim).objective.note, ARENA_SESSION.heldNote);
  const [mark] = input(sim).markers.filter((m) => m.kind === "captive-held");
  assert.equal(input(sim).entities.find((e) => e.kind === "objective").y, mark.y, "the edge arrow takes over as soon as the marker leaves the screen");
  state.enemies.length = 0;
  run(sim, RESCUE.seconds / 2, stand(captive.at[0], captive.at[1] + RESCUE.radius - 1));
  const [label] = labels(sim, "captive");
  assert.match(label, /^麻雀 · 正在救 [45]0%$/);
  const model = arenaHudModel(input(sim), SEAMS).objective;
  assert.equal(model.label, "救援");
  assert.ok(model.progress > 0.4 && model.progress < 0.6 && model.pips.length > 0);
  stand(0, 25)(sim);
  state.allies[0].sp = state.allies[0].spMax * 0.2;
  assert.deepEqual(labels(sim, "captive-held"), ["麻雀 · 快撑不住了"]);
  assert.equal(input(sim).entities.find((e) => e.kind === "objective").pulse, true);
  assert.equal(unitBars(state)[0].side, "own", "his health also hangs over him");
});

test("a freed captive is an ally with his name over him and no ring", () => {
  const scene = new Scene();
  const pulses = [];
  const fx = createMissionFx(scene, { height: () => 0.5, lights: { pulse: (light) => pulses.push(light) } });
  const sim = start(RESCUE_STAGE);
  fx.prepare(sim.stage);
  const nodes = scene.children.length;
  assert.deepEqual(live(scene), [], "everything waits parked");
  const { state } = sim;
  const [captive] = state.objective.captives;
  fx.frame({ state });
  assert.deepEqual(fx.snapshot().camps, ["open"]);
  const part = (role) => scene.children.find((node) => node.name === `fx:arena:captive:0:${role}`);
  assert.equal(part("ring").scale.x, captive.radius);
  const open = part("ring").material;
  captive.contested = true;
  fx.frame({ state });
  assert.deepEqual(fx.snapshot().camps, ["held"]);
  assert.notEqual(part("ring").material, open, "the ring turns while guards are near");
  captive.contested = false;
  const spot = stand(captive.at[0], captive.at[1] + 2.5);
  run(sim, RESCUE.seconds / 2, spot);
  fx.frame({ state });
  assert.ok(part("fill").scale.x > 1);
  const events = run(sim, RESCUE.seconds, spot);
  const freed = events.find((e) => e.type === "captive-freed");
  fx.frame({ state, events: [freed] });
  assert.deepEqual([fx.snapshot().camps, fx.snapshot().thanks, pulses.length], [[], true, 1]);
  assert.deepEqual(live(scene), ["fx:arena:rescue:wave", "fx:arena:rescue:beam"]);
  assert.deepEqual(labels(sim, "ally"), ["麻雀"]);
  assert.equal(captiveStates(state).length, 0);
  fx.frame({ state: { ...state, time: state.time + MISSION_FX.thanks.seconds + 0.1 } });
  assert.deepEqual(live(scene), []);
  assert.equal(scene.children.length, nodes, "nothing joined the scene after the stage began");
  fx.frame({ state, events: [freed] });
  fx.clear();
  assert.deepEqual(live(scene), []);
});

test("an intercept names the count, the trucks and the exit, and warns at the last stretch", () => {
  const sim = start(INTERCEPT_STAGE);
  const { state } = sim;
  assert.equal(input(sim).objective.note, "拦下 0/6 · 还能放 2 辆");
  run(sim, INTERCEPT.first + 0.5);
  const read = input(sim);
  assert.equal(read.enemies, state.enemies.filter((t) => t.unit !== "truck").length, "a truck is counted by the road, not among the enemies");
  assert.deepEqual(read.road, state.objective.path);
  const truck = state.enemies.find((t) => t.unit === "truck");
  const arrow = read.entities.find((e) => e.id === truck.id);
  assert.deepEqual([arrow.kind, arrow.pulse], ["objective", false]);
  assert.deepEqual(read.markers.map((m) => [m.kind, m.label]), [["objective", "卡车"], ["exit", "出口"]]);
  assert.equal(arenaHudModel(read, SEAMS).objective.label, "拦截");
  const [x, y] = ROAD[ROAD.length - 1];
  Object.assign(truck, { x: x - 6, y });
  assert.equal(input(sim).entities.find((e) => e.id === truck.id).pulse, true);
  state.objective.escaped = 2;
  assert.equal(input(sim).objective.note, "拦下 0/6 · 不能再放");
  assert.ok(trucksAtOnce(state.objective) + 1 <= ARENA_HUD_POOL.markers);
  assert.equal(input(start(RESCUE_STAGE)).road, undefined);
});

test("the road lies along the path with its arrows ahead, in one parked mesh", () => {
  const points = roadPoints(ROAD);
  assert.deepEqual([points[0].x, points[0].y], ROAD[0]);
  assert.ok(Math.hypot(points.at(-1).x - ROAD.at(-1)[0], points.at(-1).y - ROAD.at(-1)[1]) < 1e-9);
  for (let i = 1; i < points.length; i += 1) assert.ok(points[i].run > points[i - 1].run && points[i].run - points[i - 1].run < 1.6);
  const { array } = roadGeometry(ROAD, (x) => (x > 0 ? 2 : 0)).getAttribute("position");
  for (let i = 0; i < array.length; i += 3) if (array[i] > 1) assert.ok(array[i + 1] > 2, "the road follows the ground");
  const scene = new Scene();
  const fx = createMissionFx(scene);
  const sim = start(INTERCEPT_STAGE);
  fx.prepare(sim.stage);
  assert.equal(scene.children.length, 1);
  assert.deepEqual(live(scene), []);
  fx.frame({ state: sim.state });
  assert.deepEqual(live(scene), ["fx:arena:road:0"]);
  fx.frame({ state: { ...sim.state, objective: { kind: "defend" } } });
  assert.deepEqual(live(scene), []);
  assert.equal(scene.children.length, 1);
});

test("a command car shows its reach and marks the units it drives on, in two draws", () => {
  const scene = new Scene();
  const fx = createSpecialistFx(scene);
  fx.prepare(["basic", "command"]);
  const nodes = scene.children.length;
  assert.deepEqual(scene.children.map((n) => n.name).sort(), ["fx:arena:rally", "fx:arena:reach:0"]);
  const command = { id: 1, unit: "command", sp: 10, x: 0, y: 0 };
  const led = [2, 3].map((id) => ({ id, unit: "basic", sp: 4, x: id, y: 0, rallied: 1 }));
  const free = { id: 4, unit: "basic", sp: 4, x: 30, y: 0 };
  const poses = [command, ...led, free].map(({ id, x, y }) => ({ id, x, y, h: 0 }));
  fx.frame({ time: 1, enemies: [command, ...led, free], poses });
  assert.deepEqual([fx.snapshot().reaches, fx.snapshot().rallied], [1, 2]);
  const ring = scene.children.find((n) => n.name === "fx:arena:reach:0");
  const { array } = ring.geometry.getAttribute("position");
  assert.ok(Math.abs(Math.max(...array.filter((_, i) => i % 3 === 0)) - SPECIALISTS.command.reach) < 0.05);
  fx.frame({ time: 2, enemies: [free], poses });
  assert.deepEqual([fx.snapshot().reaches, fx.snapshot().rallied], [0, 0]);
  const crowd = Array.from({ length: 30 }, (_, id) => ({ id: id + 10, unit: "basic", sp: 4, x: id, y: 0, rallied: 1 }));
  fx.frame({ time: 3, enemies: crowd, poses: crowd.map(({ id, x, y }) => ({ id, x, y, h: 0 })) });
  assert.equal(fx.snapshot().rallied, SPECIALIST_FX.rally.cap);
  assert.equal(scene.children.length, nodes);
  fx.clear();
  assert.equal(fx.snapshot().rallied, 0);
});

test("a transport drops its ramp while it opens and keeps it down", () => {
  const { open } = SPECIALISTS.transport;
  assert.equal(rampShare({ unit: "transport" }, 5), 0);
  assert.ok(Math.abs(rampShare({ unloadAt: 5 + open / 2 }, 5) - 0.5) < 1e-9);
  assert.equal(rampShare({ unloadAt: 4, emptied: true }, 5), 1);
  const scene = new Scene();
  const pool = createTankPool({ scene, slim: true });
  const view = pool.acquire({ id: 7, kind: "transport" });
  const shut = view.ramp.rotation.x;
  view.lower(1);
  assert.ok(view.ramp.rotation.x - shut > 1.5, "the ramp swings to the ground");
  assert.equal(view.ramp.parent, view.slope);
  view.recoil();
  pool.release(7);
  assert.equal(pool.acquire({ id: 8, kind: "transport" }).ramp.rotation.x, shut, "a reused view starts shut");
  assert.equal(createTankView({ kind: "basic", id: 1 }).ramp, null);
  createTankView({ kind: "basic", id: 1 }).lower(1);
});

test("the pools hold every truck, guard, captive and rider at once", () => {
  const roster = stageRoster(INTERCEPT_STAGE);
  assert.equal(roster.truck, trucksAtOnce(INTERCEPT_STAGE.phases[0].objective));
  assert.ok(roster.truck >= 2 && roster.truck <= 6);
  assert.ok(stageRoster(RESCUE_STAGE)["ally-fast"] === 1 && roster.transport === 1);
  for (const stage of [RESCUE_STAGE, INTERCEPT_STAGE, ...ARENA_REGISTRY.map((entry) => entry.stage).filter((s) => s.phases.some((p) => p.objective.captives))]) {
    const budget = poolBudget(stage);
    assert.equal(budget.slim, true);
    assert.ok(budget.size > ARENA_VIEW.budget.tanks);
    assert.ok(budget.stock > Object.values(stageRoster(stage)).reduce((sum, n) => sum + n, 0));
  }
  const sim = start(INTERCEPT_STAGE);
  let most = 0;
  run(sim, 60, ({ state }) => {
    state.objective.limit = 99;
    most = Math.max(most, state.enemies.filter((t) => t.unit === "truck").length);
  });
  assert.ok(most >= 2 && most <= roster.truck, `${most} trucks for ${roster.truck} views`);
  assert.ok(capturePoses(start(RESCUE_STAGE)).some((p) => p.kind === "ally-fast"));
});

test("the new events speak, sound and rest where they should", () => {
  const say = (event) => {
    const call = arenaCalloutFor(event);
    return call && [call.tone, call.text];
  };
  assert.deepEqual(say({ type: "captive-freed", name: "麻雀" }), ["support", "麻雀：多谢！我跟你走"]);
  assert.deepEqual(say({ type: "captive-freed", name: null }), ["support", "队友：多谢！我跟你走"]);
  assert.deepEqual(say({ type: "truck-escaped", escaped: 1, limit: 2 }), ["danger", "跑掉一辆卡车 · 还能放 1 辆"]);
  assert.deepEqual(say({ type: "truck-escaped", escaped: 2, limit: 2 }), ["danger", "跑掉一辆卡车 · 不能再放了"]);
  assert.deepEqual(say({ type: "truck-escaped", escaped: 3, limit: 2 }), ["danger", "放跑的卡车太多了"]);
  assert.equal(say({ type: "command-destroyed" })[0], "player");
  assert.equal(say({ type: "transport-opening" })[0], "info");
  assert.equal(say({ type: "unit-rallied" }), null);
  assert.deepEqual(say({ type: "phase-changed", phase: 1, phases: 2, objective: "rescue" }), ["info", "阶段 1/2 · 救出队友"]);
  assert.deepEqual(say({ type: "phase-changed", phase: 2, phases: 2, objective: "defend" }), ["info", "阶段 2/2"]);
  assert.equal(cueForEvent({ type: "captive-freed" }), "rescue");
  for (const type of ["captive-freed", "command-destroyed", "truck-escaped", "transport-opening", "transport-emptied", "unit-rallied"]) {
    assert.equal(typeof cueForEvent({ type }), "string", type);
    assert.equal(feelForEvent({ type }).tier === "heavy", false, type);
  }
});

test("a tap on the captive says how to free him and spends no shell", () => {
  const sim = start(RESCUE_STAGE);
  const said = [];
  const orders = createOrders({ simulation: () => sim, project: (x, y) => ({ x: x * 20, y: y * 20 }), unproject: (x, y) => ({ x: x / 20, y: y / 20 }), onCaptive: (t) => said.push(t.name) });
  sim.state.bigGun.charges = 2;
  const [captive] = sim.state.allies;
  orders.tap(captive.x * 20, captive.y * 20, true);
  assert.deepEqual([said, orders.busy()], [["麻雀"], false]);
  orders.tap(captive.x * 20, captive.y * 20, false);
  assert.equal(orders.busy(), true, "a click still drives there");
  orders.reset();
  delete captive.captive;
  orders.tap(captive.x * 20, captive.y * 20, true);
  assert.equal(said.length, 2);
});

test("the captive, the road and the three vehicles are each explained once", () => {
  for (const [stage, id, at] of [[RESCUE_STAGE, "mission-rescue", RESCUE_STAGE.phases[0].objective.captives[0].at], [INTERCEPT_STAGE, "mission-road", ROAD[2]]]) {
    const sim = start(stage);
    const teaching = createArenaTeaching();
    const seen = [];
    const watch = (onScreen, seconds) => {
      for (let t = 0; t < seconds; t += 0.05) for (const hint of teaching.update(0.05, { state: sim.state, events: [], arena: sim.arena, onScreen }).show) seen.push(hint.id);
    };
    watch(() => false, 1);
    assert.equal(seen.includes(id), false);
    watch((x, y) => Math.hypot(x - at[0], y - at[1]) < 11, 30);
    assert.equal(seen.filter((entry) => entry === id).length, 1, id);
  }
  for (const id of ["mission-rescue", "mission-road", "unit-command", "unit-transport", "unit-truck"]) for (const device of ["touch", "fine"]) assert.doesNotMatch(ARENA_HINTS[id][device], /[A-Za-z]/);
});

test("the cards name the goals and trucks, and each result has its own cause", () => {
  const intro = arenaIntroModel(INTERCEPT_STAGE, { title: "x" });
  assert.equal(intro.goals[0].text, "拦住卡车队");
  assert.deepEqual(intro.roster.filter((u) => ["truck", "command", "transport"].includes(u.kind)).map((u) => [u.name, u.count]), [["指挥车", 1], ["运兵车", 1], ["卡车", 6]]);
  assert.equal(arenaIntroModel(RESCUE_STAGE, { title: "x" }).goals[0].text, "救出队友");
  const { causes } = ARENA_SCREEN_LABELS;
  const lost = start(RESCUE_STAGE);
  lost.state.allies[0].sp = 0.5;
  run(lost, RESCUE.brink + 1);
  assert.deepEqual([lost.state.outcome, causes[outcomeCause(lost.state)]], ["game-over", "没能及时救出队友"]);
  const through = { objective: { kind: "intercept" }, cause: "escaped" };
  assert.equal(causes[outcomeCause(through)], "放跑的卡车太多");
  assert.equal(causes[outcomeCause({ objective: { kind: "hunt" }, cause: "escaped" })], "目标逃脱");
  const won = start(RESCUE_STAGE);
  const [captive] = won.state.objective.captives;
  run(won, RESCUE.seconds + 1, stand(captive.at[0], captive.at[1] + 2.5));
  assert.equal(won.state.outcome, "level-complete");
  assert.equal(arenaResultsModel(won.state).won, "队友救回来了");
});
