import test from "node:test";
import assert from "node:assert/strict";

import { Group } from "@vrpai/sdk";
import { RING_LINE_ENCOUNTER, RING_RAIL } from "../slice/arenas/ring-line.mjs";
import { arenaCalloutFor, arenaHudModel } from "../slice/screens.mjs";
import { enemyScore } from "../slice/stakes.mjs";
import { measureRail, trackAt } from "../slice/train.mjs";
import { SIM, TRAIN } from "../slice/tuning.mjs";
import { createOfflineAudioContext } from "./audio-offline.mjs";
import { createAudio, cueForEvent } from "./audio.mjs";
import { shown } from "./fx-park.mjs";
import { iconPath } from "./icons.mjs";
import { ENEMY_LOOKS } from "./stage-flow.mjs";
import { createArenaSession, hudInput } from "./arena/session.mjs";
import { poolBudget, stageRoster } from "./arena/tank-roster.mjs";
import { BOSS_VIEW_KINDS, createTankPool, createTankView, tankKindFaction } from "./arena/tank-view.mjs";
import { ARENA_HINTS, createArenaTeaching } from "./arena/teaching.mjs";
import { TRAIN_LOOK, TRAIN_NOSE, TRAIN_VIEW_KINDS, beamGeometry, bladeGeometry, doorGeometry, flapGeometry, frameGeometry, glowGeometry, lightsGeometry, markGeometry, railGeometry, railTracks, rodGeometry, signalGeometry, worksGeometry } from "./arena/train-models.mjs";
import { TRAIN_FX, createTrainView, trackPose, trainViewState, warningMarks } from "./arena/train-view.mjs";

const IDLE = () => ({ move: { x: 0, y: 0 }, aim: null, assist: false, fire: false });
const RAIL = measureRail(RING_RAIL);

function duel() {
  const session = createArenaSession(RING_LINE_ENCOUNTER, { seed: 5, phase: 1 });
  session.sim.state.player.invincible = Infinity;
  session.sim.state.player.invincibleSource = null;
  return session;
}

const bossOf = (session) => session.sim.state.enemies.find((t) => t.train) ?? null;

function counted(scene) {
  const add = scene.add.bind(scene);
  scene.added = 0;
  scene.add = (...nodes) => {
    scene.added += nodes.length;
    return add(...nodes);
  };
  return scene;
}

function fakeExplosions(calls = {}) {
  const note = (kind) => (...at) => (calls[kind] ??= []).push(at);
  return { level: () => "high", blast: note("blast"), dust: note("dust"), puff: note("puff"), flame: note("flame"), fume: note("fume"), calls };
}

function mount(session, explosions = fakeExplosions()) {
  const scene = counted(new Group());
  const stage = RING_LINE_ENCOUNTER;
  const pool = createTankPool({ scene, look: "courtyard", ...poolBudget(stage) });
  const { command, ...roster } = stageRoster(stage);
  pool.prepare(roster);
  const view = createTrainView(scene, { arena: session.sim.ctx.arena, rail: RING_RAIL, pool, explosions });
  view.prepare();
  const frame = (events) => {
    const { state } = session.sim;
    const poses = session.poses();
    for (const e of events) if (e.type === "tank-destroyed") pool.release(e.target);
    for (const p of poses) if (pool.active.has(p.id) || pool.acquire({ kind: p.kind, id: p.id })) pool.active.get(p.id).pose(p);
    view.frame({ boss: bossOf(session), poses, events, objective: state.objective, zones: state.objective.zones ?? null, time: state.time, alpha: 1, dt: SIM.dt, viewOf: (id) => pool.active.get(id) ?? null });
  };
  const run = (seconds, until = () => false, stand = null) => {
    for (let k = 0; k < Math.round(seconds / SIM.dt); k += 1) {
      if (stand) Object.assign(session.sim.state.player, { x: stand[0], y: stand[1], vx: 0, vy: 0 });
      const events = session.step(IDLE());
      frame(events);
      if (until(events)) return true;
    }
    return false;
  };
  return { scene, pool, view, run, explosions };
}

const saw = (type, more = () => true) => (events) => events.some((e) => e.type === type && more(e));

function sizeOf(meshes) {
  const out = [Infinity, -Infinity, Infinity, -Infinity];
  for (const mesh of meshes) {
    const pos = mesh.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i += 1) {
      out[0] = Math.min(out[0], pos.array[i * 3]);
      out[1] = Math.max(out[1], pos.array[i * 3]);
      out[2] = Math.min(out[2], pos.array[i * 3 + 2]);
      out[3] = Math.max(out[3], pos.array[i * 3 + 2]);
    }
  }
  return { width: out[1] - out[0], length: out[3] - out[2] };
}

test("the engine and both cars are enemy views of the size the rules use, drawn in two meshes each", () => {
  for (const kind of TRAIN_VIEW_KINDS) {
    assert.ok(BOSS_VIEW_KINDS.includes(kind), kind);
    assert.equal(tankKindFaction(kind), "enemy");
    const view = createTankView({ kind, id: 1, slim: true });
    assert.equal(view.meshes.length, 2, kind);
    const { width, length } = sizeOf(view.meshes);
    assert.ok(Math.abs(width - TRAIN.width) < 0.3, `${kind} is ${width.toFixed(2)} m wide`);
    assert.ok(length > TRAIN.length * 0.9 && length < TRAIN.spacing + 1.2, `${kind} is ${length.toFixed(2)} m long`);
  }
});

test("only the train stage prepares the engine, its three cars and a seat for each of them", () => {
  const roster = stageRoster(RING_LINE_ENCOUNTER);
  assert.deepEqual([roster.train, roster["gun-car"], roster["troop-car"]], [1, 2, 1]);
  const plain = stageRoster({ phases: [{ beats: [], objective: { boss: "warden" } }] });
  assert.equal(TRAIN_VIEW_KINDS.some((kind) => kind in plain), false);
});

test("the laid track runs under every wheel of the ring, the tunnel line and both sidings", () => {
  const tracks = railTracks(RING_RAIL);
  assert.deepEqual(tracks.map(({ kind }) => kind), ["loop", "entry", "spur", "spur"]);
  for (let s = 0; s < RAIL.loop.length; s += 3.1) {
    const [x, y] = trackAt(RAIL, null, RAIL.entry.length + s + 1e-6);
    const p = tracks[0].at(s);
    assert.ok(Math.hypot(p.x - x, p.y - y) < 1e-3);
    assert.ok(Math.abs(Math.hypot(p.fx, p.fy) - 1) < 1e-9);
  }
  const ends = [tracks[2], tracks[3]].map((t) => t.at(t.length));
  ends.forEach((p, k) => assert.deepEqual([p.x, p.y], RING_RAIL.spurs[k].path.at(-1)));
  const lifted = railGeometry(RING_RAIL, () => 2).getAttribute("position");
  const flat = railGeometry(RING_RAIL).getAttribute("position");
  for (let i = 0; i < flat.count; i += 97) assert.ok(Math.abs(lifted.array[i * 3 + 1] - flat.array[i * 3 + 1] - 2) < 1e-5, "the track follows the ground");
  let top = 0;
  for (let i = 0; i < flat.count; i += 1) top = Math.max(top, flat.array[i * 3 + 1]);
  assert.ok(top <= 0.15, `the track stands ${top.toFixed(2)} m proud of the ground`);
});

test("the train's shapes carry what the materials read", () => {
  const shapes = [railGeometry(RING_RAIL), worksGeometry(RING_RAIL), bladeGeometry(), signalGeometry(), flapGeometry(), glowGeometry(), lightsGeometry(), beamGeometry(), rodGeometry(), doorGeometry(), frameGeometry(), markGeometry()];
  for (const geometry of shapes) for (const name of ["position", "normal", "color", "uv", "uv2"]) assert.ok(geometry.getAttribute(name), name);
});

test("the warning lights the rail ahead, follows a thrown switch into the siding and turns round when the train backs out", () => {
  const cars = TRAIN.cars.map((unit, k) => ({ unit, offset: (k + 1) * TRAIN.spacing, id: 10 + k, lost: false }));
  const fork = RAIL.entry.length + RAIL.spurs[1].fork;
  const levers = [{ thrown: false }, { thrown: false }];
  const w = { s: fork - 4, speed: TRAIN.speed, route: null, levers, cars };
  const main = warningMarks(RAIL, w);
  assert.ok(main.length >= 5 && main.length <= TRAIN_FX.warn.cap);
  main.forEach((m, k) => {
    const at = trackPose(RAIL, null, w.s + TRAIN_NOSE + (k + 0.5) * TRAIN_FX.warn.step);
    assert.ok(Math.hypot(m.x - at.x, m.y - at.y) < 1e-9);
  });
  levers[1].thrown = true;
  const side = warningMarks(RAIL, w);
  const last = side.at(-1);
  assert.ok(last.y > main.at(-1).y + 0.5, "the warning turns off with the switch");
  const route = { spur: 1, at: fork, stage: "in" };
  const stop = fork + RAIL.spurs[1].track.length;
  const near = warningMarks(RAIL, { ...w, s: stop - 5, route });
  assert.ok(near.length < side.length, "no warning beyond the buffer stop");
  assert.deepEqual(warningMarks(RAIL, { ...w, s: stop - 2.2, speed: 0, route: { ...route, stage: "held" } }), []);
  const backing = warningMarks(RAIL, { ...w, s: stop - 3, speed: -TRAIN.back, route: { ...route, stage: "out" } });
  assert.ok(backing.length > 0 && backing.every((m) => m.back));
  const tail = trackPose(RAIL, route, stop - 3 - 3 * TRAIN.spacing);
  assert.ok(backing.every((m) => m.x < tail.x), "the warning lies behind the last car");
});

test("the whole fight runs on nodes that were in the scene before it began", () => {
  const session = duel();
  const { scene, pool, view, run, explosions } = mount(session);
  run(SIM.dt);
  const before = scene.added;
  assert.equal(shown(view.kit), false);
  assert.deepEqual(view.snapshot().tones, ["locked", "locked"]);
  assert.ok(run(30, saw("duel-entrance-completed")));
  assert.equal(shown(view.kit), true);
  assert.deepEqual(view.snapshot().tones, ["main", "main"]);
  assert.ok(view.levers.every((l) => shown(l.ring)));
  const [kitAt, seat] = [view.kit.position, pool.active.get(bossOf(session).id).root.position];
  assert.deepEqual([kitAt.x, kitAt.z], [seat.x, seat.z]);
  assert.ok(explosions.calls.fume.length > 3, "the funnel smokes");
  const rod = view.meshes.find((m) => m.name === "arena:train:rods");
  const turn = rod.position.z;
  run(0.3);
  assert.notEqual(rod.position.z, turn);

  const yaw = view.levers[1].blade.rotation.y;
  assert.ok(run(6, saw("switch-thrown", (e) => e.spur === 1 && e.thrown), RING_RAIL.spurs[1].lever));
  run(0.6);
  assert.equal(view.snapshot().tones[1], "siding");
  assert.ok(Math.abs(view.levers[1].blade.rotation.y - yaw) > 0.05, "the blades swing over");
  assert.equal(view.levers[1].blade.rotation.y, view.levers[1].signal.rotation.y);

  assert.ok(run(60, saw("train-unloaded"), [2, 20]));
  run(0.3);
  assert.ok(view.doors.position.z > 0.3, "the side doors slide open");
  assert.ok(run(90, saw("duel-weak-window-opened"), [2, 24]));
  assert.ok(view.flaps.every((f) => Math.abs(f.rotation.z) < 0.2));
  run(1);
  assert.ok(view.flaps.every((f) => f.rotation.z < -1.4), "the armour over the boiler folds open");
  const glow = view.meshes.find((m) => m.name === "arena:train:boiler").material;
  assert.equal(glow.emissive, TRAIN_FX.boiler.open.emissive);
  assert.ok(glow.emissiveIntensity >= TRAIN_FX.boiler.open.glow[0]);
  assert.ok(explosions.calls.puff.length > 3, "steam blows off");
  assert.equal(view.snapshot().marks, 0);
  assert.equal(view.near(...RING_RAIL.spurs[1].path.at(-1)), null, "a standing train does not shake the ground");
  assert.ok(run(20, saw("duel-weak-window-closed")));
  assert.ok(run(8, () => bossOf(session).train.speed < -2));
  assert.ok(view.flaps.every((f) => f.rotation.z === 0));
  assert.equal(glow.emissive, TRAIN_FX.boiler.shut.emissive);
  assert.ok(view.snapshot().marks > 0);
  assert.ok(view.near(bossOf(session).x, bossOf(session).y).level > 0.9);

  const boss = bossOf(session);
  const car = session.sim.state.enemies.find((t) => t.id === boss.train.cars[0].id);
  pool.release(car.id);
  view.frame({ boss: { ...boss, train: { ...boss.train, cars: boss.train.cars.map((c, k) => ({ ...c, lost: k === 0 })) } }, poses: [], events: [{ type: "car-destroyed", car: car.id, unit: "gun-car", x: car.x, y: car.y }], time: session.sim.state.time, dt: SIM.dt, viewOf: (id) => pool.active.get(id) ?? null });
  assert.equal(view.snapshot().frames, 1, "a burnt frame rides where the car was");
  const [wreck] = view.snapshot().derailed;
  assert.equal(wreck.kind, "gun-car");
  assert.ok(Math.abs(Math.hypot(wreck.x - car.x, wreck.y - car.y) - TRAIN_FX.wreck.side) < 0.2, "the car lies beside the track");
  view.clear();
  assert.equal(view.snapshot().derailed.length, 0);
  assert.equal(shown(view.kit), false);
  assert.equal(scene.added, before, "nothing joined the scene during the fight");
});

test("a rammed tank flies up and aside and lands on its wheels where the rules have it", () => {
  const session = duel();
  const { view } = mount(session);
  const target = createTankView({ kind: "basic", id: 77 });
  const pose = { x: 3, y: 9.4, h: 0, fx: 0, fy: -1, tx: 0, ty: -1, vx: 0, vy: 0 };
  const engine = { id: 1, kind: "train", x: 0, y: 9, fx: 1, fy: 0 };
  const at = (time, events = []) => {
    target.pose(pose);
    view.frame({ events, poses: [engine], time, dt: SIM.dt, viewOf: (id) => (id === 77 ? target : null) });
    const { x, y, z } = target.root.position;
    return { x, y, z, roll: target.slope.rotation.z };
  };
  const ground = at(1);
  at(2, [{ type: "train-rammed", enemy: 1, target: 77, faction: "enemy", x: 3, y: 9.4 }]);
  const up = at(2.3);
  assert.ok(up.y > ground.y + 1 && Math.abs(up.roll) > 0.3);
  assert.ok(up.z > ground.z + 1 && Math.abs(up.x - ground.x) < 1e-9, "it leaves the rail on the side it stood on");
  assert.deepEqual(at(2.7), ground);
  assert.equal(view.snapshot().rams, 1);
});

test("the HUD names the train, counts its cars, says when the boiler is bare and points at the levers", () => {
  const session = duel();
  const read = () => hudInput(session.sim, { stageLabel: "环城铁路", level: 5 });
  assert.equal(read().rail.train.length, 0);
  assert.equal(read().objective.cars, undefined);
  const { run } = mount(session);
  assert.ok(run(30, saw("duel-entrance-completed")));
  let input = read();
  assert.equal(input.objective.label, "装甲列车");
  assert.deepEqual(input.objective.cars, TRAIN.cars.map((unit) => ({ unit, fill: 1 })));
  assert.equal(input.markers.filter((m) => m.label === "扳道岔").length, 2);
  assert.equal(input.rail.train.length, 1 + bossOf(session).train.cars.filter((c) => c.id !== null).length);
  assert.deepEqual(input.rail.spurs.map(({ thrown, ready }) => [thrown, ready]), [[false, true], [false, true]]);
  const [cx, cy] = [200, 200];
  const model = arenaHudModel(input, { project: (x, y) => ({ x: cx + x, y: cy + y }), protectedRect: { x: 100, y: 100, w: 200, h: 200 }, viewport: { w: 400, h: 400 } });
  assert.deepEqual(model.objective.cars, input.objective.cars);
  assert.ok(run(6, saw("switch-thrown"), RING_RAIL.spurs[1].lever));
  assert.equal(read().markers.some((m) => m.label === "扳道岔"), false, "one thrown switch is enough");
  assert.ok(run(120, saw("train-diverted"), [2, 24]));
  assert.equal(read().objective.note, "进站");
  assert.ok(run(20, saw("duel-weak-window-opened"), [2, 24]));
  assert.equal(read().objective.note, "锅炉暴露");
  assert.equal(trainViewState(bossOf(session)).bare, true);
  assert.ok(run(20, saw("duel-weak-window-closed"), [2, 24]));
  assert.equal(read().objective.note, "离站");
  input = read();
  assert.throws(() => arenaHudModel({ ...input, objective: { ...input.objective, cars: [{ fill: 1 }] } }, { project: (x, y) => ({ x, y }), protectedRect: { x: 0, y: 0, w: 1, h: 1 }, viewport: { w: 1, h: 1 } }), /cars/u);
});

test("the switch and the bare boiler are each explained once, in the words of the rules", () => {
  const session = duel();
  const { run } = mount(session);
  const teaching = createArenaTeaching();
  const levers = RING_RAIL.spurs.map((spur) => spur.lever);
  const seen = [];
  const watch = (seconds, onScreen) => {
    for (let t = 0; t < seconds; t += 0.05) for (const { id } of teaching.update(0.05, { state: session.sim.state, events: [], arena: session.sim.ctx.arena, onScreen, levers }).show) if (id.startsWith("train-")) seen.push(id);
  };
  watch(1, () => true);
  assert.deepEqual(seen, [], "no lever hint before the train is there");
  run(30, saw("duel-entrance-completed"));
  watch(1, () => false);
  assert.deepEqual(seen, []);
  watch(25, () => true);
  assert.deepEqual(seen, ["train-lever"]);
  run(6, saw("switch-thrown"), levers[1]);
  assert.ok(run(140, saw("duel-weak-window-opened"), [2, 24]));
  watch(25, () => true);
  assert.deepEqual(seen, ["train-lever", "train-boiler"]);
  for (const id of seen) for (const device of ["touch", "fine"]) assert.doesNotMatch(ARENA_HINTS[id][device], /[A-Za-z]/u);
});

test("every train event has its call, its cue, its score and its name on the results", () => {
  const say = (event) => arenaCalloutFor(event)?.text ?? null;
  assert.equal(say({ type: "switch-thrown", thrown: true, name: "货台岔线" }), "货台岔线已接通");
  assert.equal(say({ type: "switch-thrown", thrown: false, name: "货台岔线" }), "货台岔线已断开");
  assert.equal(say({ type: "train-diverted" }), "列车开进岔线");
  assert.equal(say({ type: "duel-weak-window-opened", cause: "siding" }), "锅炉暴露 · 集中开火");
  assert.equal(say({ type: "car-destroyed", unit: "troop-car" }), "击毁运兵车厢 · 列车加速");
  assert.equal(say({ type: "train-rammed", faction: "player" }), "被列车撞飞 · 离开铁轨");
  assert.equal(say({ type: "train-rammed", faction: "enemy" }), null);
  const cues = { "switch-thrown": "switch-throw", "train-diverted": "train-brake", "train-rammed": "train-ram", "train-unloaded": "gate", "car-destroyed": "steel-break" };
  for (const [type, cue] of Object.entries(cues)) assert.equal(cueForEvent({ type }), cue);
  assert.equal(cueForEvent({ type: "boss-incoming", encounter: "train" }), "train-whistle");
  assert.equal(cueForEvent({ type: "boss-incoming", encounter: "crown" }), "siren");
  assert.equal(cueForEvent({ type: "duel-weak-window-closed", cause: "siding" }), "train-whistle");
  assert.equal(cueForEvent({ type: "duel-weak-window-closed", cause: "racks" }), "duel-close");
  assert.ok(enemyScore("boss", "train") > enemyScore("boss", "warden"));
  for (const kind of TRAIN_VIEW_KINDS) {
    assert.ok(enemyScore(kind) > enemyScore("basic"), kind);
    assert.ok(iconPath(ENEMY_LOOKS[kind].icon), kind);
  }
});

test("the rumble is one loop that grows with nearness and falls silent", async () => {
  const render = async (level) => {
    const context = createOfflineAudioContext({ sampleRate: 44100, seconds: 1 });
    const audio = createAudio({ context, engine: false });
    audio.unlock();
    audio.setRumble(level, 0.5);
    audio.setRumble(level, 0.5);
    const samples = (await context.startRendering()).getChannelData(0);
    let sum = 0;
    for (let i = 22050; i < samples.length; i += 1) sum += samples[i] * samples[i];
    return Math.sqrt(sum / 22050);
  };
  const [none, far, near] = [await render(0), await render(0.3), await render(1)];
  assert.equal(none, 0);
  assert.ok(far > 0 && near > far * 2, `${far} vs ${near}`);
});
