import assert from "node:assert/strict";
import test from "node:test";

import { arc, arena, gate, polygon, wall } from "./arena/spec.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { createFireControl, stepFireControl } from "./fire-control.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { createStageBot } from "./sim-harness.mjs";
import { FIELD, FLIGHT, SIM, SPECIALISTS, TANK } from "./tuning.mjs";

const STILL = Object.freeze({ move: { x: 0, y: 0 } });
const RIGHT = Object.freeze({ move: { x: 127, y: 0 } });
const OPEN = arena({
  level: 2,
  name: "空地",
  biome: "courtyard",
  landmark: "nothing",
  tacticalIdea: "open ground",
  size: { w: 80, h: 80 },
  outline: polygon([[-39, -39], [39, -39], [39, 39], [-39, 39]]),
  terrain: [],
  solids: [wall({ material: "masonry", height: "full", path: arc(-30, -30, 1.2, 0, 360) })],
  props: [],
  cover: [],
  lamps: [[0, 0]],
  markers: { start: [0, 0], beacon: [-30, -30], gates: [gate("north", [0, 36])], perches: [], supply: [[-2, 4]], objectives: [] },
});
const only = (log, type) => log.filter((e) => e.type === type);
const flying = (sim) => (sim.state.flights ?? []).flatMap((f) => f.wasps);
const spawnedWasps = (log) => only(log, "enemy-spawned").filter((e) => e.unit === "wasp");

function yard({ events = undefined, units = [], seed = 3, level = 7, drones = false, ground = PROVING_STAGE.arena } = {}) {
  const beats = [{ id: "later", gates: ["north"], trigger: { at: 500 }, units: [{ unit: "basic" }] }];
  if (units.length > 0) beats.unshift({ id: "first", gates: ["north"], trigger: { at: 0 }, units });
  const sim = createArenaSlice({ ...PROVING_STAGE, arena: ground, id: "wasps", level, aces: 0, events, phases: [{ objective: { kind: "defend" }, cap: 9, beats }] }, { seed });
  if (!drones) sim.state.drones = [];
  sim.state.beacon.invincible = Infinity;
  return sim;
}

function run(sim, until, { act = () => STILL, each = () => {}, seconds = 60 } = {}) {
  const log = [];
  for (let k = 0; k < seconds / SIM.dt && !until(sim, log); k += 1) {
    each(sim);
    log.push(...stepArenaSlice(sim, act(sim)));
  }
  return log;
}

function raid(options = {}) {
  const sim = yard({ events: ["raid"], ...options });
  sim.state.field.plan[0].at = 1;
  const log = run(sim, () => flying(sim).length > 0);
  return { sim, log };
}

function truck(options = {}) {
  const sim = yard({ units: [{ unit: "drone-truck" }], ...options });
  run(sim, () => sim.state.enemies.length > 0);
  const car = sim.state.enemies[0];
  Object.assign(sim.state.player, { x: -6, y: -14, vx: 0, vy: 0 });
  Object.assign(car, { x: 6, y: 6, vx: 0, vy: 0 });
  return { sim, car };
}

test("a raid comes from the edge, three drones up to stage 10 and four later, and ends when the last is gone", () => {
  for (const [level, count] of [[7, 3], [FIELD.raid.full, 4]]) {
    const { sim, log } = raid({ level });
    const began = only(log, "field-event")[0];
    assert.equal(began.event, "raid");
    assert.equal(spawnedWasps(log).length, count);
    const p = sim.state.player;
    assert.ok(Math.hypot(began.x - p.x, began.y - p.y) >= 12);
    assert.ok(flying(sim).every((w) => w.stage === "inbound"));
    const rest = run(sim, () => sim.state.field.live === null, { each: (s) => { s.state.player.sp = s.state.player.spMax; } });
    assert.equal(sim.state.field.live, null);
    assert.equal(flying(sim).length, 0);
    assert.equal(sim.state.enemies.some((t) => t.swarm), false);
    assert.equal(only(rest, "wasp-marked").length, count);
  }
});

test("the drones dive one after another; a player who stands still is hit and one who turns aside when a drone goes red is not", () => {
  const heal = (s) => { s.state.player.sp = s.state.player.spMax; };
  const still = raid();
  const hits = run(still.sim, () => flying(still.sim).length === 0, { each: heal });
  const marks = only(hits, "wasp-marked");
  assert.ok(marks[1].at - marks[0].at >= FLIGHT.wasp.every * 0.5 && marks[2].at > marks[1].at);
  assert.ok(only(hits, "wasp-struck").filter((e) => e.faction === "player").length >= 2);
  assert.ok(only(hits, "tank-hit").some((e) => e.target === still.sim.state.player.id && e.damage === FLIGHT.wasp.damage));
  for (const seed of [1, 2, 3, 4]) {
    const { sim } = raid({ seed, ground: OPEN });
    const picks = new Map();
    const act = ({ state: { player: p } }) => {
      const w = flying(sim).find((o) => (o.stage === "mark" && o.t >= 0.45) || o.stage === "dive");
      if (!w) return STILL;
      if (!picks.has(w.id)) picks.set(w.id, p.fy * w.fx - p.fx * w.fy < 0 ? -127 : 127);
      return { move: { x: -w.fy * picks.get(w.id), y: w.fx * picks.get(w.id) } };
    };
    const log = run(sim, () => flying(sim).length === 0, { each: heal, act });
    assert.equal(only(log, "wasp-marked").length, 3);
    assert.equal(only(log, "wasp-struck").length, 0);
  }
});

test("the truck gives a signal, lets three drones go, waits for the last of them and then loads again", () => {
  const { sim, car } = truck();
  const log = run(sim, (s, l) => only(l, "drones-launched").length >= 2, { each: (s) => { s.state.player.sp = s.state.player.spMax; } });
  const T = SPECIALISTS["drone-truck"];
  const ready = only(log, "drones-readied");
  const out = only(log, "drones-launched");
  assert.ok(Math.abs(out[0].at - ready[0].at - T.warn) <= 2 * SIM.dt);
  assert.equal(out[0].count, T.count[0]);
  assert.equal(spawnedWasps(log).filter((e) => e.at < out[1].at).length, T.count[0]);
  const gone = only(log, "tank-destroyed").filter((e) => e.source === "crash").map((e) => e.at);
  assert.ok(ready[1].at - Math.max(...gone.filter((at) => at < ready[1].at)) >= T.every - 0.1);
  assert.equal(only(log, "shot-fired").some((e) => e.owner === car.id), false);
  assert.equal(truck({ level: T.full }).sim.stage.level, T.full);
});

test("a truck that is destroyed takes its drones out of the air", () => {
  const { sim, car } = truck();
  run(sim, () => flying(sim).length === SPECIALISTS["drone-truck"].count[0]);
  car.sp = 0;
  sim.state.enemies.splice(sim.state.enemies.indexOf(car), 1);
  const log = run(sim, () => flying(sim).length === 0, { seconds: 1 });
  assert.equal(only(log, "tank-destroyed").filter((e) => e.source === "crash").length, SPECIALISTS["drone-truck"].count[0]);
  assert.equal(only(log, "wasp-struck").length, 0);
});

test("the escort drones shoot flyers first, and the automatic lock of the big gun leaves them alone", () => {
  const { sim } = raid({ drones: true });
  const { state } = sim;
  run(sim, () => flying(sim).some((w) => w.stage === "seek"));
  const w = flying(sim)[0];
  const tank = state.enemies.find((t) => t.id === w.id);
  const foe = { ...tank, id: 99, unit: "basic", swarm: undefined, flies: undefined, x: state.player.x + 3, y: state.player.y };
  const fc = createFireControl();
  stepFireControl(fc, state.player, null, { tanks: [state.player, tank, foe] });
  assert.equal(fc.target, 99);
  stepFireControl(fc, state.player, null, { tanks: [state.player, tank] });
  assert.equal(fc.target, null);
  const aimed = () => state.drones.some((d) => flying(sim).some((o) => o.id === d.target));
  run(sim, aimed, { seconds: 2 });
  assert.ok(aimed());
  const log = run(sim, () => flying(sim).length === 0, { act: () => RIGHT });
  assert.ok(only(log, "tank-destroyed").some((e) => e.owner === state.player.id));
});

test("drones do not push tanks, hold a zone or keep a stage open", () => {
  const { sim } = raid();
  const { state } = sim;
  run(sim, () => flying(sim).some((w) => w.stage === "seek"));
  const [w] = flying(sim);
  Object.assign(w, { x: state.player.x + TANK.radius / 2, y: state.player.y });
  const { x, y } = state.player;
  stepArenaSlice(sim, STILL);
  assert.deepEqual([state.player.x, state.player.y], [x, y]);
  state.director.queue.length = 0;
  state.director.beats?.forEach((b) => { b.done = true; });
  const last = createArenaSlice({ ...PROVING_STAGE, id: "wasps", aces: 0, events: ["raid"], phases: [{ objective: { kind: "defend" }, cap: 4, beats: [{ id: "only", gates: ["north"], trigger: { at: 0 }, units: [{ unit: "basic" }] }] }] }, { seed: 3 });
  last.state.field.plan[0].at = 1;
  last.state.drones = [];
  run(last, () => flying(last).length > 0);
  for (const t of last.state.enemies) if (!t.swarm) t.sp = 0;
  last.state.enemies = last.state.enemies.filter((t) => t.swarm);
  stepArenaSlice(last, STILL);
  assert.ok(flying(last).length > 0);
  assert.equal(last.state.outcome, "level-complete");
});

test("a fight with a raid and a truck is deterministic and survives a save with drones in the air", () => {
  const start = () => yard({ events: ["raid", "airdrop"], units: [{ unit: "drone-truck" }, { unit: "basic" }], drones: true });
  const a = start();
  const b = start();
  const botA = createStageBot("stage");
  const botB = createStageBot("stage");
  let copy = null;
  let botC = null;
  for (let k = 0; k < 60 * 40; k += 1) {
    stepArenaSlice(a, botA(a));
    stepArenaSlice(b, botB(b));
    if (copy === null && flying(a).length >= 2) {
      copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(a))), { stages: [a.stage] });
      botC = 60;
    }
    if (botC > 0) {
      stepArenaSlice(copy, STILL);
      botC -= 1;
    }
  }
  assert.equal(arenaHash(a), arenaHash(b));
  assert.ok(copy !== null && copy.state.flights !== undefined);
});
