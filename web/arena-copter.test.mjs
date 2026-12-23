import assert from "node:assert/strict";
import test from "node:test";

import { ARENA_REGISTRY, registeredStage } from "../slice/arenas/registry.mjs";
import { arenaCalloutFor } from "../slice/screens.mjs";
import { COPTER } from "../slice/tuning.mjs";
import { createOfflineAudioContext } from "./audio-offline.mjs";
import { createAudio } from "./audio.mjs";
import { unitBulk } from "./arena/explosions.mjs";
import { createOrders } from "./arena/orders.mjs";
import { capturePoses, createArenaSession } from "./arena/session.mjs";
import { stageRoster } from "./arena/tank-roster.mjs";
import { createTankView } from "./arena/tank-view.mjs";
import { createArenaTeaching } from "./arena/teaching.mjs";
import { ENEMY_LOOKS } from "./stage-flow.mjs";

const still = { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false };
const airborne = (session) => session.sim.state.enemies.find((t) => t.unit === "copter");

function flown() {
  const { stage } = registeredStage("stage-06");
  const beats = [{ id: "air", gates: ["north"], trigger: { at: 0 }, units: [{ unit: "copter" }] }];
  const session = createArenaSession({ ...stage, events: undefined, phases: [{ ...stage.phases[0], beats }] }, { seed: 1 });
  const log = [];
  for (let k = 0; k < 600 && !airborne(session); k += 1) log.push(...session.step(still));
  session.sim.state.drones = [];
  return { session, log, copter: airborne(session) };
}

test("the pose carries the flying height, and the rotor turns while the hull leans into the flight", () => {
  const { session, copter } = flown();
  const pose = capturePoses(session.sim).find((p) => p.id === copter.id);
  assert.equal(pose.air, COPTER.air.cruise);
  assert.equal(pose.h, copter.h + copter.air);
  const view = createTankView({ kind: "copter", id: copter.id });
  view.pose({ ...pose, fx: 0, fy: 1, tx: 0, ty: 1, vx: 0, vy: 5 });
  const turned = view.turret.rotation.y;
  view.update(0.05);
  view.pose({ ...pose, fx: 0, fy: 1, tx: 0, ty: 1, vx: 0, vy: 5 });
  assert.notEqual(view.turret.rotation.y, turned);
  assert.ok(view.slope.rotation.x < 0);
  view.pose({ ...pose, h: 0, air: 0, vx: 0, vy: 0 });
  assert.equal(Math.abs(view.slope.rotation.x), 0);
  assert.equal(view.slope.position.y, 0);
});

test("a tap on a high helicopter keeps the target and holds the shot until it is low", () => {
  const { session, copter } = flown();
  const { state } = session.sim;
  const project = (x, y, h) => ({ x: x * 20, y: y * 20 - h * 10 });
  const orders = createOrders({ simulation: () => session.sim, project, unproject: (x, y) => ({ x: x / 20, y: y / 20 }) });
  const at = project(copter.x, copter.y, copter.h + copter.air + 0.65);
  orders.tap(at.x, at.y, true);
  const order = () => {
    const action = { ...still };
    const d = Math.hypot(copter.x - state.player.x, copter.y - state.player.y);
    Object.assign(state.player, { tx: (copter.x - state.player.x) / d, ty: (copter.y - state.player.y) / d });
    state.playerFc.reload = 0;
    orders.apply(action, false, false);
    return action;
  };
  assert.equal(order().fire, false);
  assert.equal(orders.busy(), true);
  copter.air = COPTER.air.low;
  assert.equal(order().fire, true);
  assert.equal(orders.busy(), false);
});

test("the page names, draws and announces the helicopter", () => {
  const { session, log, copter } = flown();
  assert.equal(ENEMY_LOOKS.copter.icon, "enemy-copter");
  assert.ok(unitBulk("copter") > unitBulk("basic"));
  assert.equal(arenaCalloutFor(log.find((e) => e.type === "enemy-spawned" && e.enemy === copter.id)).icon, "enemy-copter");
  const teaching = createArenaTeaching({ seen: [] });
  const shown = teaching.update(1 / 60, { state: session.sim.state, events: [{ type: "enemy-spawned", enemy: copter.id, unit: "copter" }] }).show;
  assert.ok(shown.some((h) => h.id === "unit-copter"));
});

test("the rotor is one loop, louder when it is near and silent without a helicopter", async () => {
  const render = async (level) => {
    const context = createOfflineAudioContext({ sampleRate: 44100, seconds: 1 });
    const audio = createAudio({ context, engine: false });
    audio.unlock();
    audio.setRotor(level);
    const samples = (await context.startRendering()).getChannelData(0);
    let sum = 0;
    for (let i = 22050; i < samples.length; i += 1) sum += samples[i] * samples[i];
    return Math.sqrt(sum / 22050);
  };
  const [none, far, near] = [await render(0), await render(0.3), await render(1)];
  assert.equal(none, 0);
  assert.ok(far > 0 && near > far * 2, `${far} vs ${near}`);
});

test("every stage with a helicopter keeps one in stock", () => {
  const stages = ARENA_REGISTRY.filter(({ stage }) => stage.phases.some((p) => p.beats?.some((b) => b.units.some((u) => u.unit === "copter"))));
  assert.equal(stages.length, 14);
  for (const { stage } of stages) assert.ok(stageRoster(stage).copter >= 1, stage.id);
});
