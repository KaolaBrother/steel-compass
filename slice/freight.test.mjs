import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "./arena/compile.mjs";
import { arena, freight, polygon, polyline } from "./arena/spec.mjs";
import { createNavigator, hazardEscape, navigate } from "./ai/steering.mjs";
import { armTank, createShellState, fireShell, stepShells } from "./ballistics.mjs";
import { createTank, stepTanks } from "./kinematics.mjs";
import { lineOfFire, lineOfSight } from "./nav.mjs";
import { freightCovers, onTrack } from "./rails.mjs";
import { PROPS, SIM, TANK, UNITS } from "./tuning.mjs";
import { createWorldProps, createWorldPropsState, stepWorldProps, syncWorldProps } from "./world-props.mjs";

const DT = SIM.dt;
const F = PROPS.freight;
const TRACK = Object.freeze({ path: polyline([[-30, 0], [30, 0]]), first: 4, period: 20, speed: 8, length: 20 });

function yard(props) {
  return arena({
    level: 8,
    name: "rail yard",
    biome: "citadel",
    landmark: "test",
    tacticalIdea: "test",
    size: { w: 60, h: 44 },
    outline: polygon([[-30, -22], [30, -22], [30, 22], [-30, 22]]),
    solids: [],
    props,
    markers: { start: [-28, -20] },
  });
}

function setup(options = {}) {
  const compiled = compileArena(yard([freight({ ...TRACK, ...options })]));
  const ctx = createWorldProps(compiled);
  return { compiled, ctx, state: createWorldPropsState(ctx), shells: createShellState(), tanks: [], log: [] };
}

function addTank(w, id, x, y, fx = 0, fy = 1, faction = "enemy") {
  const t = armTank(createTank(w.ctx.world, { id, faction, hull: UNITS.basic.hull, x, y, fx, fy }), "basic");
  w.tanks.push(t);
  return t;
}

function step(w, actions = null) {
  const events = [];
  stepTanks(w.ctx.world, w.tanks, actions ?? w.tanks.map(() => null));
  stepShells(w.ctx.ballistics, w.shells, w.tanks, events, { at: w.state.step * DT, active: w.ctx.isActive });
  stepWorldProps(w.ctx, w.state, w.tanks, w.shells, events);
  w.log.push(...events);
  return events;
}

function run(w, seconds, actions = () => null) {
  for (let k = 0; k < Math.round(seconds / DT); k += 1) step(w, actions());
}

test("a goods train needs a straight track, a warning before the first one and a period longer than its passage", () => {
  assert.throws(() => freight({ path: polyline([[0, 0], [1, 0], [2, 1]]) }), /straight track/);
  assert.throws(() => freight({ path: polyline([[0, 0], [9, 0]]), speed: 0 }), /positive/);
  assert.throws(() => setup({ first: F.warn - 1 }), /before its warning/);
  assert.throws(() => setup({ period: 9 }), /shorter than one passage/);
  const { compiled } = setup();
  assert.equal(compiled.props[0].solids.length, 0, "an empty track blocks nothing");
  assert.ok(onTrack(compiled.props, 3, F.half - 0.1) && !onTrack(compiled.props, 3, F.half + 0.1));
});

test("the train warns, passes as a wall that stops shells, sight and hulls, and leaves the track free until the next one", () => {
  const w = setup();
  const nav = w.ctx.planner.revision;
  const sees = () => lineOfSight(w.ctx.planner, 0, -8, 0, 0, 8, 0) && lineOfFire(w.ctx.planner, 0, -8, 0, 0, 8, 0);
  const south = addTank(w, 1, 0, 8, 0, -1);
  run(w, 1.5);
  assert.equal(w.state.props[0].state, "warning");
  assert.ok(sees());
  run(w, 4 + 30 / TRACK.speed + 1 - 1.5);
  assert.equal(w.state.props[0].state, "passing");
  assert.ok(!sees(), "the wagons stand between the two sides");
  fireShell(w.shells, south, [], { dx: 0, dy: -1 });
  run(w, 1);
  const hit = w.log.find((e) => e.type === "wall-hit");
  assert.equal(hit?.prop, 0, "a shell stops on a wagon");
  assert.ok(hit.y > 0);
  run(w, 7);
  assert.equal(w.state.props[0].state, "clear");
  assert.equal(w.state.props[0].next, TRACK.first + TRACK.period);
  assert.ok(sees());
  assert.equal(w.ctx.planner.revision, nav, "routes are never planned round a train");
  assert.deepEqual(w.log.filter((e) => e.kind === "freight").map((e) => [e.type, e.state]), [["prop-triggered", "warning"], ["prop-triggered", "passing"], ["prop-settled", "clear"]]);
});

test("the engine crushes what stands on the track and only what stands on it", () => {
  const w = setup();
  const on = addTank(w, 1, 5, 0.4);
  const beside = addTank(w, 2, 5, F.half + TANK.radius + 0.3);
  run(w, 4 + 50 / TRACK.speed);
  assert.equal(on.sp, 0);
  assert.equal(beside.sp, beside.spMax);
  const hits = w.log.filter((e) => e.type === "tank-hit");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].cause, "crush");
  assert.equal(hits[0].owner, "prop:0");
  assert.ok(Math.abs(hits[0].at - (TRACK.first + 35 / TRACK.speed)) < 0.25, `${hits[0].at}`);
});

test("a driver leaves the track before the train and waits at the crossing until it has passed", () => {
  const w = setup();
  const idle = addTank(w, 1, 6, 0.3);
  const cross = addTank(w, 2, 0, 15, 0, -1);
  const drivers = new Map([[1, createNavigator()], [2, createNavigator()]]);
  let waited = 0;
  const events = [];
  const think = () => w.tanks.map((t) => {
    const time = w.state.step * DT;
    const goal = hazardEscape(w.ctx.planner, t) ?? (t === cross && time > 5 ? { at: [0, -15], radius: 1 } : null);
    const move = navigate(w.ctx.planner, w.ctx.world, drivers.get(t.id), t, w.tanks, goal, time, w.state.step, events);
    if (t === cross && goal && !move && t.y > 2) waited += DT;
    return { move: move ?? { x: 0, y: 0 } };
  });
  run(w, 5.5 + 24 / 6.5, think);
  assert.ok(cross.y > F.half + TANK.radius, `it stands before the rails at ${cross.y.toFixed(1)}`);
  run(w, 9, think);
  assert.ok(waited > 1, `it waited ${waited.toFixed(1)} s`);
  assert.ok(cross.y < -13, "it crossed after the train");
  assert.ok(idle.sp > 0 && cross.sp > 0);
  assert.ok(Math.abs(idle.y) > F.half + TANK.radius);
  assert.equal(events.length, 0, "a wait at the crossing is no stall");
});

test("the train is plain data: a context synced in the middle of a passage has the same wagons, and both runs go on alike", () => {
  const w = setup();
  run(w, 4 + 26 / TRACK.speed + DT * 7);
  const copy = JSON.parse(JSON.stringify(w.state));
  const ctx = createWorldProps(w.compiled);
  syncWorldProps(ctx, copy);
  assert.ok(ctx.rails[0].some((part) => ctx.planner.isActive(part.solid)));
  assert.deepEqual([...ctx.planner.active], [...w.ctx.planner.active]);
  assert.deepEqual([...ctx.world.masks], [...w.ctx.world.masks]);
  assert.deepEqual([...ctx.planner.nav.blocked], [...w.ctx.planner.nav.blocked]);
  assert.deepEqual(ctx.planner.rails, w.ctx.planner.rails);
  const other = { ...w, ctx, state: copy, tanks: [], log: [] };
  for (let k = 0; k < 900; k += 1) {
    step(w);
    step(other);
    const q = w.compiled.props[0];
    for (const part of ctx.rails[0]) assert.equal(ctx.planner.isActive(part.solid), freightCovers(q, copy.props[0], part.mid, copy.step * DT));
  }
  assert.deepEqual(copy, w.state);
});
