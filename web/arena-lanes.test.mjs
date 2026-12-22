import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { LANE_STAGE } from "../slice/fixtures/lane-stage.mjs";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { compiledArena, createArenaSlice, stepArenaSlice } from "../slice/game-slice.mjs";
import { arenaHudModel } from "../slice/screens.mjs";
import { LANES, SIM } from "../slice/tuning.mjs";
import { BARS, baseBars, createBars, unitBars } from "./arena/bars.mjs";
import { BASE_LOOK, baseSites, createBaseViews } from "./arena/bases.mjs";
import { OUTPOST_LOOK, createMarkerViews } from "./arena/markers.mjs";
import { createOrders } from "./arena/orders.mjs";
import { arenaIntroModel, arenaResultsModel } from "./arena/screens.mjs";
import { capturePoses, createArenaSession, hudInput, laneField } from "./arena/session.mjs";
import { createSideTags } from "./arena/sides.mjs";
import { tankKindFaction } from "./arena/tank-view.mjs";
import { ARENA_HINTS, createArenaTeaching } from "./arena/teaching.mjs";
import { shown } from "./fx-park.mjs";

const IDLE = { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false };
const PUSH = LANE_STAGE.phases[0].objective;

function start() {
  const sim = createArenaSlice(LANE_STAGE, { seed: 3, lives: 9 });
  sim.state.player.invincible = Infinity;
  return sim;
}

function run(sim, seconds) {
  const events = [];
  for (let k = 0; k < Math.round(seconds / SIM.dt); k += 1) events.push(...stepArenaSlice(sim, IDLE));
  return events;
}

const base = (sim, side, form, k = 0) => sim.state.strongpoints.filter((s) => s.base === side && s.form === form)[k];

const open = (target) => {
  target.invincible = 0;
  return target;
};

test("the tags name friends, their shots and the two sides' structures, and leave a stage without allies alone", () => {
  const sim = start();
  run(sim, LANES.first + 0.2);
  const { state } = sim;
  const ally = state.allies[0];
  const enemy = state.enemies[0];
  const own = base(sim, "own", "barracks");
  const foe = base(sim, "foe", "hq");
  const { tag, clear } = createSideTags();
  const tagged = tag(state, [
    { type: "tank-hit", target: ally.id, owner: enemy.id },
    { type: "shot-fired", owner: ally.id, shell: 1 },
    { type: "shot-fired", owner: state.player.id, shell: 2 },
    { type: "shell-ricochet", target: enemy.id, shell: 1 },
    { type: "shell-ricochet", target: enemy.id, shell: 2 },
    { type: "tank-hit", target: state.player.id, owner: enemy.id },
    { type: "tank-destroyed", target: own.id },
    { type: "tank-destroyed", target: foe.id },
  ]);
  assert.deepEqual(tagged.map((e) => [e.friend ?? false, e.helper ?? false, e.fort?.form ?? null]), [
    [true, false, null],
    [false, true, null],
    [false, false, null],
    [false, true, null],
    [false, false, null],
    [false, false, null],
    [true, false, "barracks"],
    [false, false, "hq"],
  ]);
  state.allies.length = 0;
  assert.equal(tag(state, [{ type: "tank-destroyed", target: ally.id }])[0].friend, true, "an ally that is already gone is still a friend");
  clear();
  assert.equal(tag(state, [{ type: "tank-destroyed", target: ally.id }])[0].friend, undefined);
  const plain = createArenaSlice(ARENA_REGISTRY[0].stage, { seed: 1 });
  const events = [{ type: "tank-hit", target: 0 }];
  assert.equal(createSideTags().tag(plain.state, events), events);
});

test("poses carry the allies as their own kinds and leave the structures to their own views", () => {
  const sim = start();
  run(sim, LANES.first + 0.2);
  const poses = capturePoses(sim);
  const allies = poses.filter((p) => p.kind.startsWith("ally-"));
  assert.equal(allies.length, sim.state.allies.length);
  assert.ok(allies.every((p) => p.faction === "player" && tankKindFaction(p.kind) === "player"));
  assert.equal(poses.filter((p) => p.id === sim.state.player.id).length, 1);
  for (const s of sim.state.strongpoints) assert.equal(poses.some((p) => p.id === s.id), false);
});

test("a push fills the HUD with the tug, the wave clock and side cues", () => {
  const session = createArenaSession(LANE_STAGE, { seed: 3 });
  const { sim } = session;
  const { state } = sim;
  run(sim, LANES.first + 0.2);
  const read = () => hudInput(sim, { stageLabel: "x", level: 3 });
  let input = read();
  assert.equal(input.enemies, null);
  assert.equal(input.clock.kind, "wave");
  assert.ok(input.clock.seconds > 0 && input.clock.seconds <= input.clock.total);
  assert.deepEqual(input.objective.tug, { own: 1, foe: 1, posts: state.lanes.outposts.map(({ owner, fill, contested }) => ({ owner, fill, contested })) });
  assert.equal(input.entities.filter((e) => e.kind === "neutral").length, 2);
  assert.equal(input.entities.filter((e) => e.kind === "foe").length, 0, "a shielded base is no goal yet");
  assert.equal(input.entities.filter((e) => e.kind === "threat").length, state.enemies.filter((t) => t.troop !== true).length, "marching troops get no arrow each");
  assert.equal(input.field.allies.length, state.allies.length);
  assert.deepEqual(input.field.bases.map((b) => [b.side, b.form, b.shield]).sort(), [
    ["foe", "barracks", true], ["foe", "barracks", true], ["foe", "hq", true],
    ["own", "barracks", true], ["own", "barracks", true], ["own", "hq", true],
  ]);

  open(base(sim, "foe", "barracks", 1));
  const mine = open(base(sim, "own", "barracks", 0));
  state.lanes.outposts[0].owner = "own";
  input = read();
  assert.equal(input.entities.filter((e) => e.kind === "foe").length, 1);
  assert.ok(input.markers.some((m) => m.kind === "foe" && m.label === "敌东兵营"));
  assert.equal(input.entities.filter((e) => e.kind === "own").length, 0, "an open but quiet base asks for nothing");
  assert.equal(input.entities.filter((e) => e.kind === "neutral").length, 1, "a held outpost needs no arrow");
  Object.assign(state.enemies[0], { x: mine.x + 4, y: mine.y - 4 });
  input = read();
  assert.ok(input.entities.some((e) => e.kind === "own" && e.pulse === true && e.x === mine.x));
  const model = arenaHudModel(input, { project: (x, y) => ({ x: x * 5 + 200, y: y * 5 + 200 }), protectedRect: { x: 100, y: 100, w: 200, h: 200 }, viewport: { w: 400, h: 400 } });
  assert.equal(model.objective.label, "推线");
  assert.equal(model.objective.tug.posts.length, 2);
  assert.equal(laneField(createArenaSlice(ARENA_REGISTRY[0].stage, { seed: 1 })), null);
});

test("each side's structures are made once and parked, wear a dome while shielded and leave a ruin", () => {
  const sim = start();
  const scene = new Scene();
  const fumes = [];
  const views = createBaseViews(scene, { stage: LANE_STAGE, explosions: { fume: (...at) => fumes.push(at), flame: () => {} } });
  assert.equal(views.sites.length, 6);
  const nodes = [...scene.children];
  assert.equal(nodes.length, 24);
  assert.equal(nodes.filter(shown).length, 0);
  const frame = (dt = 0.05, events = []) => views.frame({ dt, bases: sim.state.strongpoints, events });
  const look = (side, form, index = 0) => views.snapshot().find((s) => s.side === side && s.form === form && s.index === index);
  frame();
  assert.deepEqual(look("foe", "barracks"), { side: "foe", form: "barracks", index: 0, state: "up", body: true, turret: true, ruin: false, dome: true });
  const target = open(base(sim, "foe", "barracks", 0));
  for (let t = 0; t <= BASE_LOOK.dome.drop; t += 0.05) frame();
  assert.equal(look("foe", "barracks").dome, false);
  assert.equal(look("foe", "barracks", 1).dome, true);
  assert.equal(fumes.length, 0);
  target.sp = target.spMax * 0.3;
  frame();
  assert.ok(fumes.length > 0, "a badly hurt structure smokes");
  target.sp = 0;
  frame();
  assert.deepEqual(look("foe", "barracks"), { side: "foe", form: "barracks", index: 0, state: "ruin", body: true, turret: false, ruin: true, dome: false });
  for (let t = 0; t <= BASE_LOOK.fall.seconds; t += 0.05) frame();
  assert.equal(look("foe", "barracks").body, false);
  assert.equal(look("foe", "barracks").ruin, true);
  assert.deepEqual([...scene.children], nodes, "nothing enters or leaves the scene in the fight");
  views.clear();
  assert.ok(views.snapshot().every((s) => s.state === "away" && !s.body && !s.ruin && !s.dome));
  views.frame({ dt: 0.05, bases: createArenaSlice(LANE_STAGE, { seed: 1 }).state.strongpoints });
  assert.equal(look("foe", "barracks").state, "up");
  for (const { stage } of ARENA_REGISTRY) if (!stage.phases.some(({ objective }) => objective.kind === "push")) assert.deepEqual(baseSites(stage), []);
});

test("bars show both sides' troops and the standing structures, with a lock on a shielded one", () => {
  const sim = start();
  run(sim, LANES.first + 0.2);
  const { state } = sim;
  const troops = unitBars(state);
  assert.equal(troops.length, state.allies.length + state.enemies.filter((t) => !t.boss && t.hidden !== true).length);
  assert.ok(troops.some((b) => b.side === "own") && troops.some((b) => b.side === "foe"));
  state.allies[0].sp = state.allies[0].spMax / 2;
  assert.equal(unitBars(state)[0].share, 0.5);
  const forts = baseBars(state);
  assert.equal(forts.length, 6);
  assert.ok(forts.every((b) => b.shield === true));

  const scene = new Scene();
  const bars = createBars(scene, { bases: 6 });
  assert.equal(scene.children.length, 2, "one draw for the units and one for the structures");
  const poses = capturePoses(sim);
  bars.frame({ state, poses });
  const full = bars.snapshot();
  assert.equal(full.units, troops.length);
  open(base(sim, "foe", "hq"));
  bars.frame({ state, poses });
  assert.equal(full.bases - bars.snapshot().bases, 5, "an opened structure drops its lock");
  base(sim, "foe", "hq").sp = 0;
  assert.equal(baseBars(state).length, 5);
  bars.frame({ state, poses, footprint: { minX: -999, maxX: -998, minZ: -999, maxZ: -998 } });
  assert.equal(bars.snapshot().units, 0, "bars off the screen are not sent");
  assert.ok(BARS.units.cap >= 2 * LANES.cap);
  assert.deepEqual(unitBars(createArenaSlice(ARENA_REGISTRY[0].stage, { seed: 1 }).state), []);
});

test("an outpost's ring wears its owner, its disc and flag follow the capture, and the ring blinks while contested", () => {
  const arena = compiledArena(LANE_STAGE.arena);
  const views = createMarkerViews(arena, { outposts: PUSH.lanes.map(({ name, outpost }) => ({ name, at: outpost })) });
  const part = (role) => views.meshes.find((mesh) => mesh.name === `arena:outpost:西路:${role}`);
  const sync = (patch, time = 0) => views.sync({ outposts: [{ live: true, owner: null, fill: 0, contested: false, ...patch }, { live: true, owner: null, fill: 0, contested: false }] }, time);
  sync({});
  const neutral = part("ring").material;
  assert.equal(part("flag").position.y, part("mast").position.y - 0.02 + OUTPOST_LOOK.low);
  sync({ fill: 0.5 });
  const half = part("fill").scale.x;
  assert.ok(half > 1 && half < LANES.outpost.radius / 2 + 0.01);
  assert.equal(part("ring").material, neutral, "a half-taken outpost is still nobody's");
  sync({ fill: 1, owner: "own" });
  const own = part("ring").material;
  assert.notEqual(own, neutral);
  assert.ok(part("fill").scale.x > half);
  assert.ok(part("flag").position.y > OUTPOST_LOOK.high - 0.1);
  sync({ fill: 1, owner: "own", contested: true }, 0.1);
  assert.equal(part("ring").material, neutral);
  sync({ fill: 1, owner: "own", contested: true }, 0.9);
  assert.equal(part("ring").material, own);
  sync({ fill: -1, owner: "foe" });
  assert.notEqual(part("ring").material, own);
  assert.equal(views.snapshot().outposts[0].owner, "foe");
  sync({ live: false });
  assert.equal(shown(part("ring")), false);
  assert.equal(createMarkerViews(arena).snapshot().outposts, undefined);
});

test("a tap on an own structure routes like ground, and one on a shielded structure says why it is no target", () => {
  const sim = start();
  const said = [];
  const orders = createOrders({ simulation: () => sim, project: (x, y) => ({ x: x * 20, y: y * 20 }), unproject: (x, y) => ({ x: x / 20, y: y / 20 }), onShielded: (s) => said.push(s.name) });
  const tap = (s, touch) => orders.tap(s.x * 20, s.y * 20, touch);
  sim.state.bigGun.charges = 2;
  const foe = base(sim, "foe", "barracks", 0);
  for (const touch of [false, true]) {
    tap(foe, touch);
    assert.equal(orders.busy(), false, "no route, target or shot for a shielded structure");
  }
  assert.deepEqual(said, ["敌西兵营", "敌西兵营"]);
  open(foe);
  tap(foe, false);
  assert.equal(orders.busy(), true);
  orders.reset();
  tap(base(sim, "own", "barracks", 0), false);
  const action = { move: { x: 0, y: 0 }, aim: null, fire: false };
  orders.apply(action);
  assert.equal(action.fire, false);
  assert.equal(said.length, 2);
});

test("the first outpost and the first shielded base on screen are each explained once", () => {
  const sim = start();
  const teaching = createArenaTeaching();
  const { state } = sim;
  const [x, y] = PUSH.lanes[0].outpost;
  const near = (px, py) => Math.hypot(px - x, py - y) < 1;
  const seen = [];
  const watch = (onScreen, seconds) => {
    for (let t = 0; t < seconds; t += 0.05) for (const { id } of teaching.update(0.05, { state, events: [], arena: sim.arena, onScreen }).show) if (!seen.includes(id)) seen.push(id);
  };
  watch(() => false, 1);
  assert.equal(seen.some((id) => id.startsWith("lane-")), false);
  watch(near, 30);
  assert.ok(seen.includes("lane-outpost"));
  assert.equal(seen.includes("lane-shield"), false);
  const foe = base(sim, "foe", "barracks", 0);
  watch((px, py) => Math.hypot(px - foe.x, py - foe.y) < 1, 30);
  assert.ok(seen.includes("lane-shield"));
  for (const id of ["lane-outpost", "lane-shield"]) for (const device of ["touch", "fine"]) assert.doesNotMatch(ARENA_HINTS[id][device], /[A-Za-z]/);
});

test("the cards of a push name the goal, the endless troops and which headquarters fell", () => {
  const intro = arenaIntroModel(LANE_STAGE, { title: "x" });
  assert.equal(intro.goals[0].text, "推线 · 摧毁敌方指挥部");
  assert.ok(intro.roster.some((unit) => unit.count === Infinity));
  const sim = start();
  for (const s of sim.state.strongpoints.filter((s) => s.base === "foe")) open(s).sp = 0;
  run(sim, 0.2);
  assert.equal(sim.state.outcome, "level-complete");
  assert.equal(arenaResultsModel(sim.state).won, "敌方指挥部被摧毁");
  const plain = { ...sim.state, cause: null };
  assert.equal("won" in arenaResultsModel(plain), false);
});
