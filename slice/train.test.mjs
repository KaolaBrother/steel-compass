import assert from "node:assert/strict";
import test from "node:test";
import { fireShell } from "./ballistics.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { applyMutators } from "./mutators.mjs";
import { evaluateMedals } from "./medals.mjs";
import { STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { compileArena, navCellIndex } from "./arena/compile.mjs";
import { validateStage } from "./ai/director.mjs";
import { RING_LINE, RING_LINE_ENCOUNTER, RING_RAIL } from "./arenas/ring-line.mjs";
import { createStageBot } from "./sim-harness.mjs";
import { measureRail, trackAt } from "./train.mjs";
import { SIM, TRAIN } from "./tuning.mjs";

const IDLE = { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false };

function fight(options = {}, stage = RING_LINE_ENCOUNTER) {
  const sim = createArenaSlice(stage, { seed: 5, lives: 9, phase: 1, ...options });
  sim.state.player.invincible = Infinity;
  sim.state.player.invincibleSource = null;
  return sim;
}

function run(sim, seconds, until = null, act = null) {
  const events = [];
  for (let k = 0; k < Math.round(seconds / SIM.dt) && sim.state.outcome === null; k += 1) {
    const now = stepArenaSlice(sim, act ? act(sim) : IDLE);
    events.push(...now);
    if (until?.(now, sim)) break;
  }
  return events;
}

const train = (sim) => sim.state.enemies.find((t) => t.train);
const cars = (sim) => sim.state.enemies.filter((t) => t.car);
const has = (type, more = () => true) => (events) => events.some((e) => e.type === type && more(e));

function stand(sim, x, y) {
  Object.assign(sim.state.player, { x, y, vx: 0, vy: 0 });
}

test("the ring railway passes every map rule and its rails stay clear of walls", () => {
  assert.deepEqual(evaluateArena(RING_LINE, { only: STAGE_RULE_NAMES }).failures, []);
  assert.deepEqual(validateStage(RING_LINE_ENCOUNTER, compileArena(RING_LINE)).problems, []);
  const { nav } = compileArena(RING_LINE);
  const rail = measureRail(RING_RAIL);
  const points = [];
  for (let s = 4; s < rail.entry.length + rail.loop.length; s += 1) points.push(trackAt(rail, null, s));
  rail.spurs.forEach((spur, k) => {
    for (let d = 0; d <= spur.track.length; d += 1) points.push(trackAt(rail, { spur: k, at: 100 }, 100 + d));
  });
  for (const [x, y] of points) assert.equal(nav.blocked[navCellIndex(nav, x, y)], 0, `the rail is blocked at ${x.toFixed(1)}, ${y.toFixed(1)}`);
});

test("the train rolls out of the tunnel car by car and keeps to the rails", () => {
  const sim = fight();
  run(sim, 30, has("duel-entrance-completed"));
  run(sim, 4);
  assert.equal(cars(sim).length, 3);
  const rail = measureRail(RING_RAIL);
  for (let k = 0; k < 40; k += 1) {
    run(sim, 1);
    const t = train(sim);
    const [x, y] = trackAt(rail, t.train.route, t.train.s);
    assert.ok(Math.hypot(t.x - x, t.y - y) < 1e-6);
    for (const c of cars(sim)) assert.ok(Math.hypot(c.x - t.x, c.y - t.y) > TRAIN.spacing * 0.7);
  }
});

test("a thrown switch sends the train into the siding, where its boiler is bare until it backs out", () => {
  const sim = fight();
  run(sim, 30, has("duel-entrance-completed"));
  stand(sim, ...RING_RAIL.spurs[1].lever);
  assert.ok(has("switch-thrown", (e) => e.thrown && e.spur === 1)(run(sim, 3, has("switch-thrown"))));
  stand(sim, -2, 26);
  const t = train(sim);
  assert.equal(t.weak.side, TRAIN.weak.side);
  const log = run(sim, 60, has("duel-weak-window-opened"));
  assert.ok(has("train-diverted")(log));
  assert.equal(t.weak.side, TRAIN.open.side);
  const end = RING_RAIL.spurs[1].path.at(-1);
  assert.ok(Math.hypot(t.x - end[0], t.y - end[1]) < TRAIN.length);
  const closed = run(sim, TRAIN.stop + 1, has("duel-weak-window-closed"));
  assert.ok(has("duel-weak-window-closed")(closed));
  assert.equal(t.weak.side, TRAIN.weak.side);
  run(sim, 40, has("switch-thrown", (e) => !e.thrown));
  assert.equal(t.train.route, null);
  assert.equal(t.train.levers[1].thrown, false);
  assert.ok(t.train.levers[1].lock > 0);
});

test("every lost car makes the train faster and leaves a pickup", () => {
  const sim = fight();
  run(sim, 30, has("duel-entrance-completed"));
  run(sim, 6);
  const t = train(sim);
  const before = t.train.speed;
  const [car] = cars(sim);
  car.sp = 0.1;
  const log = [];
  fireShell(sim.state.shells, sim.state.player, [], { at: sim.state.time, x: car.x - car.fy * 3, y: car.y + car.fx * 3, dx: car.fy, dy: -car.fx, damage: 9 });
  log.push(...run(sim, 1, has("car-destroyed")));
  assert.ok(has("car-destroyed", (e) => e.left === 2)(log));
  log.push(...run(sim, 3));
  assert.ok(t.train.speed > before + TRAIN.gain * 0.9);
});

test("the engine rams what stands on the rails, friend or foe", () => {
  const sim = fight();
  run(sim, 30, has("duel-entrance-completed"));
  const { player } = sim.state;
  player.invincible = 0;
  player.sp = player.spMax;
  const t = train(sim);
  const rail = measureRail(RING_RAIL);
  stand(sim, ...trackAt(rail, null, t.train.s + 6));
  const log = run(sim, 4, has("train-rammed"));
  assert.ok(has("train-rammed", (e) => e.faction === "player")(log));
  assert.ok(player.sp <= player.spMax - TRAIN.ram.damage);
});

test("the fight survives a snapshot in the siding and runs mirrored", () => {
  const sim = fight();
  run(sim, 30, has("duel-entrance-completed"));
  stand(sim, ...RING_RAIL.spurs[1].lever);
  run(sim, 3, has("switch-thrown"));
  stand(sim, -2, 26);
  run(sim, 60, has("duel-weak-window-opened"));
  const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [RING_LINE_ENCOUNTER] });
  assert.equal(arenaHash(copy), arenaHash(sim));
  run(sim, 15);
  run(copy, 15);
  assert.equal(arenaHash(copy), arenaHash(sim));
  const mirrored = fight({}, applyMutators(RING_LINE_ENCOUNTER, ["mirror"]));
  run(mirrored, 30, has("duel-entrance-completed"));
  run(mirrored, 20);
  assert.equal(cars(mirrored).length, 3);
});

test("a run of the whole stage beats the train, and an idle one does not", () => {
  const play = (bot, seed) => {
    const sim = createArenaSlice(RING_LINE_ENCOUNTER, { seed, lives: 3 });
    const act = createStageBot(bot);
    const log = [...sim.events];
    while (sim.state.outcome === null && sim.state.time < 300) log.push(...stepArenaSlice(sim, act(sim)));
    return { state: sim.state, log };
  };
  const won = play("stage", 2);
  assert.equal(won.state.outcome, "level-complete");
  assert.equal(evaluateMedals(won.log, won.state, RING_LINE_ENCOUNTER.medals).find((m) => m.id === "siding").earned, true);
  assert.notEqual(play("idle", 2).state.outcome, "level-complete");
});
