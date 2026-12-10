import assert from "node:assert/strict";
import test from "node:test";

import { compileArena, navCellIndex } from "./arena/compile.mjs";
import { evaluateArena } from "./arena/rules.mjs";
import { arena, emplacement, pipeline, polygon, polyline, sandstorm } from "./arena/spec.mjs";
import { DESERT_PROVING, DESERT_PROVING_STAGE } from "./arenas/desert-proving.mjs";
import { createArenaSlice, stepArenaSlice } from "./arena-slice.mjs";
import { canSee, createPerception, perceive } from "./ai/perception.mjs";
import { armTank, createShellState, fireShell, stepShells } from "./ballistics.mjs";
import { candidatesFor, createFireControl, stepFireControl } from "./fire-control.mjs";
import { createTank } from "./kinematics.mjs";
import { findPath } from "./nav.mjs";
import { recordArenaRun, replayArena } from "./replay.mjs";
import { BURN, PROPS, SIM, STORM, UNITS } from "./tuning.mjs";
import { inStorm, nextFront, stormBand, stormCrossing, stormCuts } from "./weather.mjs";
import { createWorldProps, createWorldPropsState, stepWorldProps, syncWorldProps } from "./world-props.mjs";

const DT = SIM.dt;

function yard({ props = [], weather = null } = {}) {
  return arena({
    level: 3,
    name: "desert test yard",
    biome: "desert",
    landmark: "test",
    tacticalIdea: "test",
    size: { w: 60, h: 44 },
    outline: polygon([[-30, -22], [30, -22], [30, 22], [-30, 22]]),
    props,
    ...(weather ? { weather } : {}),
    markers: { start: [-28, -20] },
  });
}

function setup(spec, seed = 1) {
  const compiled = compileArena(spec);
  const ctx = createWorldProps(compiled);
  const state = createWorldPropsState(ctx, { seed });
  return { compiled, ctx, state, shells: createShellState(), tanks: [], log: [] };
}

function addTank(w, { id, faction = "enemy", unit = "basic", x, y, fx = 1, fy = 0 }) {
  const t = armTank(createTank(w.ctx.world, { id, faction, hull: UNITS[unit].hull, x, y, fx, fy }), unit);
  w.tanks.push(t);
  return t;
}

function step(w) {
  const events = [];
  const at = w.state.step * DT;
  stepShells(w.ctx.ballistics, w.shells, w.tanks, events, { at, active: w.ctx.isActive });
  stepWorldProps(w.ctx, w.state, w.tanks, w.shells, events);
  w.log.push(...events.map((e) => ({ step: w.state.step - 1, ...e })));
  return events;
}

function runUntil(w, predicate, seconds) {
  const n = Math.round(seconds / DT);
  for (let k = 0; k < n; k += 1) {
    const events = step(w);
    if (predicate(events, w)) return events;
  }
  throw new Error("condition not reached");
}

function run(w, seconds) {
  const n = Math.round(seconds / DT);
  for (let k = 0; k < n; k += 1) step(w);
}

const STORMY = yard({ weather: sandstorm({ heading: [1, 0] }) });

function stormAt(w, x) {
  return runUntil(w, () => w.state.storm !== null && w.state.storm.lo <= x - 1 && w.state.storm.hi >= x + 1, STORM.first + STORM.period);
}

test("the desert proving yard passes every arena rule and carries the kit", () => {
  const result = evaluateArena(DESERT_PROVING);
  assert.deepEqual(result.failures, []);
  const compiled = compileArena(DESERT_PROVING);
  assert.ok(compiled.budget.lamps <= 8 && compiled.budget.lamps >= 4, "authored lamps");
  assert.ok(compiled.weather.storm, "the yard has sandstorm fronts");
  assert.equal(compiled.props.filter((p) => p.kind === "pipeline").length, 1);
  assert.equal(DESERT_PROVING_STAGE.arena, DESERT_PROVING);
});

test("a sandstorm front enters on the world clock, crosses the arena and repeats every period", () => {
  const compiled = compileArena(STORMY);
  const storm = compiled.weather.storm;
  assert.deepEqual(storm.heading, [1, 0]);
  assert.equal(storm.from, -30);
  assert.equal(storm.to, 30);
  assert.equal(stormBand(storm, STORM.first - DT), null);
  const enter = stormBand(storm, STORM.first);
  assert.equal(enter.front, 0);
  assert.ok(Math.abs(enter.hi - storm.from) < 1e-9, "the front's leading edge touches the arena when it starts");
  assert.ok(Math.abs(enter.hi - enter.lo - STORM.width) < 1e-9);
  const crossing = stormCrossing(storm);
  assert.ok(crossing < STORM.period, "one front at a time");
  const late = stormBand(storm, STORM.first + crossing - 0.05);
  assert.ok(late && late.lo < storm.to);
  assert.equal(stormBand(storm, STORM.first + crossing + 0.05), null);
  const second = stormBand(storm, STORM.first + STORM.period);
  assert.equal(second.front, 1);
  assert.ok(Math.abs(second.s - enter.s) < 1e-9);
  assert.equal(nextFront(storm, 0), STORM.first);
  assert.ok(Math.abs(nextFront(storm, STORM.first + 5) - (STORM.period - 5)) < 1e-9);

  const w = setup(STORMY);
  assert.equal(w.state.storm, null);
  const seen = [];
  for (let k = 0; k < Math.round((STORM.first + STORM.period + 1) / DT); k += 1) {
    step(w);
    const band = w.state.storm;
    assert.deepEqual(band, stormBand(storm, w.state.step * DT));
    assert.equal(w.ctx.planner.storm, band);
    if (band && !seen.includes(band.front)) seen.push(band.front);
  }
  assert.deepEqual(seen, [0, 1]);
});

test("inside a front neither side sees or auto-aims beyond the storm sight, from both sides; outside it nothing changes", () => {
  const w = setup(STORMY);
  const gap = STORM.sight + 4;
  const player = addTank(w, { id: 0, faction: "player", unit: "player", x: 0, y: -gap / 2, fx: 0, fy: 1 });
  const enemy = addTank(w, { id: 1, x: 0, y: gap / 2, fx: 0, fy: -1 });
  const planner = w.ctx.planner;
  const visible = (a, b) => canSee(planner, a, b);

  assert.equal(w.state.storm, null);
  assert.equal(canSee(planner, player, enemy), true);
  assert.equal(canSee(planner, enemy, player), true);
  assert.deepEqual(candidatesFor(player, w.tanks, visible), [enemy]);
  assert.deepEqual(candidatesFor(enemy, w.tanks, visible), [player]);

  stormAt(w, 0);
  assert.ok(inStorm(w.state.storm, player.x, player.y) && inStorm(w.state.storm, enemy.x, enemy.y));
  assert.equal(canSee(planner, player, enemy), false, "the player cannot see the enemy through the storm");
  assert.equal(canSee(planner, enemy, player), false, "the enemy cannot see the player through the storm");
  assert.deepEqual(candidatesFor(player, w.tanks, visible), [], "smart aim has no target beyond the storm sight");
  assert.deepEqual(candidatesFor(enemy, w.tanks, visible), []);
  const p = createPerception();
  assert.equal(perceive(p, planner, enemy, player, w.state.step * DT, () => 0.5), false, "enemy perception obeys the storm");
  const fc = createFireControl();
  stepFireControl(fc, player, { fire: false, aim: null, assist: false, move: { x: 0, y: 0 } }, { tanks: w.tanks, visible });
  assert.equal(fc.target ?? null, null, "the player's lock finds nothing");

  enemy.y = player.y + STORM.sight - 0.5;
  assert.equal(canSee(planner, player, enemy), true, "within the storm sight both still see");
  assert.equal(canSee(planner, enemy, player), true);
  assert.deepEqual(candidatesFor(player, w.tanks, visible), [enemy]);

  enemy.y = gap / 2;
  enemy.x = w.state.storm.hi + STORM.sight;
  player.x = w.state.storm.hi - 2;
  enemy.y = player.y;
  assert.ok(!inStorm(w.state.storm, enemy.x, enemy.y));
  assert.equal(canSee(planner, player, enemy), false, "a sight line that leaves the front is cut too");
  assert.equal(canSee(planner, enemy, player), false);

  player.x = w.state.storm.hi + 2;
  enemy.x = player.x + gap;
  assert.equal(canSee(planner, player, enemy), true, "outside the front nothing changes");
  assert.equal(canSee(planner, enemy, player), true);

  runUntil(w, () => w.state.storm === null, STORM.period);
  player.x = 0;
  enemy.x = 0;
  enemy.y = gap / 2;
  player.y = -gap / 2;
  assert.equal(canSee(planner, player, enemy), true, "after the front has passed sight is back");
  assert.equal(stormCuts(null, 0, 0, 100, 0), false);
});

test("an emplacement inside a front holds fire at a tank beyond the storm sight and fires once it is clear", () => {
  const w = setup(yard({ weather: sandstorm({ heading: [1, 0] }), props: [emplacement({ at: [0, -6], facing: [0, 1] })] }));
  const target = addTank(w, { id: 1, faction: "player", unit: "player", x: 0, y: 6, fx: 0, fy: -1 });
  target.invincible = Infinity;
  stormAt(w, 0);
  const shots = [];
  for (let k = 0; k < Math.round(1.5 / DT) && inStorm(w.state.storm, 0, 0); k += 1) shots.push(...step(w).filter((e) => e.type === "shot-fired"));
  assert.equal(shots.length, 0, "no shot while the front covers the line");
  const after = runUntil(w, (events) => events.some((e) => e.type === "shot-fired"), STORM.period);
  assert.ok(after.length > 0);
  assert.ok(!w.state.storm || !stormCuts(w.state.storm, 0, -6, 0, 6), "it fired only once the front had cleared the line");
});

const PIPE = pipeline({ path: polyline([[-12, 0], [0, 0], [12, 0]]), buried: [[10, 14]] });

test("a pipeline compiles into sections; buried sections carry no collider and the rest are low pipe", () => {
  const compiled = compileArena(yard({ props: [PIPE] }));
  const p = compiled.props[0];
  assert.equal(p.kind, "pipeline");
  assert.equal(p.sections.length, 12);
  const buried = p.sections.map((s, k) => (s.buried ? k : -1)).filter((k) => k >= 0);
  assert.deepEqual(buried, [5, 6]);
  assert.equal(p.solids.length, 10);
  for (const s of p.sections) {
    if (s.buried) assert.equal(s.solid, null);
    else {
      const solid = compiled.solids[s.solid];
      assert.equal(solid.material, "prop");
      assert.equal(solid.height, PROPS.pipeline.height);
      assert.deepEqual(solid.shape.capsule, [...s.a, ...s.b, PROPS.pipeline.radius]);
    }
  }
  const crossing = navCellIndex(compiled.nav, 0.5, 0.5);
  assert.equal(compiled.nav.blocked[crossing], 0, "the buried crossing is open");
  assert.equal(compiled.nav.blocked[navCellIndex(compiled.nav, -6.5, 0.5)], 1, "the pipe itself blocks tanks");
});

test("a shot pipeline burns along its length section by section, blocks its crossing, burns tanks beside it, then burns out", () => {
  const w = setup(yard({ props: [PIPE] }));
  const gunner = addTank(w, { id: 0, faction: "player", unit: "player", x: -9, y: -6, fx: 0, fy: 1 });
  const beside = addTank(w, { id: 1, x: 6, y: 1.6, fx: 1, fy: 0 });
  const pipe = w.compiled.props[0];
  const crossing = navCellIndex(w.ctx.planner.nav, 0.5, 0.5);
  const north = [0.5, -8.5];
  const south = [0.5, 8.5];
  const open = findPath(w.ctx.planner, north, south);
  assert.ok(open && open.cells.includes(crossing), "before the fire the short route uses the crossing");
  const rev0 = w.state.worldRevision;
  const nav0 = w.ctx.planner.revision;

  fireShell(w.shells, gunner, [], { dx: 0, dy: 1 });
  const lit = runUntil(w, (events) => events.some((e) => e.type === "prop-triggered" && e.kind === "pipeline"), 1);
  const trigger = lit.find((e) => e.type === "prop-triggered");
  assert.equal(trigger.state, "burning");
  assert.equal(trigger.section, 1);
  const s = w.state.props[0];
  assert.equal(s.state, "burning");
  assert.equal(s.sections[1].state, "burning");

  runUntil(w, () => s.sections.every((c) => c.state !== "intact"), 5);
  const starts = w.log.filter((e) => e.type === "fire-started");
  assert.equal(starts.length, pipe.sections.length);
  const order = starts.map((e) => e.section);
  assert.deepEqual(order.slice(0, 3).sort(), [0, 1, 2]);
  assert.deepEqual(order.slice(3), [3, 4, 5, 6, 7, 8, 9, 10, 11]);
  for (const e of starts) {
    const hops = Math.abs(e.section - 1);
    assert.ok(Math.abs(e.at - (starts[0].at + hops * PROPS.pipeline.spread)) <= DT + 1e-9, `section ${e.section} lit after ${hops} hops`);
    assert.equal(e.prop, 0);
    assert.equal(e.until, e.at + PROPS.pipeline.burn);
  }
  starts.forEach((e, k) => assert.equal(e.revision, rev0 + k + 1, "each lit section carries the next world revision"));
  assert.equal(w.state.worldRevision, rev0 + pipe.sections.length);
  assert.equal(w.ctx.planner.revision, nav0 + pipe.sections.length, "each lit section refreshes the navigation grid");

  assert.equal(w.ctx.planner.nav.blocked[crossing], 1, "the burning crossing is blocked");
  const around = findPath(w.ctx.planner, north, south);
  assert.ok(around, "the route goes round the pipeline's ends");
  assert.ok(!around.cells.includes(crossing));
  assert.ok(around.cost > open.cost + 10);

  const burns = w.log.filter((e) => e.type === "tank-hit" && e.cause === "fire" && e.target === beside.id);
  assert.ok(burns.length >= 2, "a tank beside the pipe is burnt as by a fire patch");
  assert.ok(Math.abs(burns[1].at - burns[0].at - BURN.interval) <= DT + 1e-9);

  const ends = [];
  runUntil(w, (events) => {
    ends.push(...events.filter((e) => e.type === "fire-ended"));
    return s.state === "spent";
  }, PROPS.pipeline.burn + 1);
  assert.equal(ends.length, pipe.sections.length);
  for (const e of ends) assert.equal(Number.isInteger(e.revision), true);
  const settle = w.log.find((e) => e.type === "prop-settled" && e.prop === 0);
  assert.equal(settle.state, "spent");
  assert.ok(s.sections.every((c) => c.state === "burnt" && c.fire === null && c.due === null));
  assert.deepEqual(w.state.fires, []);
  assert.equal(w.ctx.planner.nav.blocked[crossing], 0, "the crossing reopens when the fire is out");
  for (const key of ["blocked", "cost"]) assert.deepEqual([...w.ctx.planner.nav[key]], [...w.compiled.nav[key]], `nav.${key} is back to the compiled grid`);
  const again = findPath(w.ctx.planner, north, south);
  assert.ok(again.cells.includes(crossing));

  const hits = w.state.worldRevision;
  fireShell(w.shells, gunner, [], { dx: 0, dy: 1 });
  run(w, 1);
  assert.equal(w.state.worldRevision, hits, "a burnt-out pipeline does not light again");
});

test("a pipeline mid-burn is plain data and a fresh context synced from it has the same flames and nav", () => {
  const w = setup(yard({ props: [PIPE] }));
  const gunner = addTank(w, { id: 0, faction: "player", unit: "player", x: 3, y: -6, fx: 0, fy: 1 });
  fireShell(w.shells, gunner, [], { dx: 0, dy: 1 });
  runUntil(w, () => w.state.props[0].sections.filter((c) => c.state === "burning").length >= 5, 3);
  const copy = JSON.parse(JSON.stringify(w.state));
  assert.deepEqual(copy, w.state);
  const ctx = createWorldProps(w.compiled);
  syncWorldProps(ctx, copy);
  assert.deepEqual(ctx.arena.props[0].flames, w.ctx.arena.props[0].flames);
  for (const key of ["blocked", "distance", "clearance", "cost"]) {
    assert.deepEqual([...ctx.planner.nav[key]], [...w.ctx.planner.nav[key]], `nav.${key}`);
  }
});

test("the desert stage replays to the same hash through a sandstorm front", () => {
  const stage = DESERT_PROVING_STAGE;
  const sim = createArenaSlice(stage, { seed: 5 });
  sim.state.player.invincible = Infinity;
  sim.state.player.invincibleSource = null;
  const actions = [];
  let fronts = 0;
  for (let k = 0; k < Math.round((STORM.first + 10) / DT); k += 1) {
    const action = { move: { x: 0, y: k < 60 ? -127 : 0 }, fire: k % 20 === 0, assist: true };
    actions.push(action);
    stepArenaSlice(sim, action);
    if (sim.state.world.storm) fronts = Math.max(fronts, sim.state.world.storm.front + 1);
    if (sim.state.outcome !== null) break;
  }
  assert.equal(fronts, 1, "a front has entered");
  const record = recordArenaRun(stage, { seed: 5 }, actions);
  const replayed = replayArena(JSON.parse(JSON.stringify(record)), { stages: [stage] });
  assert.equal(replayed.matches, true);
});

test("arenas without weather or pipelines keep their revision and their world state shape", () => {
  const compiled = compileArena(yard());
  assert.deepEqual(compiled.weather, { storm: null });
  const ctx = createWorldProps(compiled);
  const state = createWorldPropsState(ctx, { seed: 1 });
  assert.equal("storm" in state, false);
  assert.equal(ctx.planner.storm, null);
  const tank = { x: 0, y: 0, tier: 0, sp: 1 };
  assert.equal(canSee(ctx.planner, tank, { x: 20, y: 0, tier: 0, sp: 1 }), true);
});

test("an arena may bring its first sandstorm front forward; the period stays the shared one", () => {
  assert.throws(() => sandstorm({ heading: [1, 0], first: -1 }), /first front/);
  const early = compileArena(yard({ weather: sandstorm({ heading: [1, 0], first: 3 }) })).weather.storm;
  assert.equal(early.first, 3);
  assert.equal(compileArena(STORMY).weather.storm.first, undefined);
  assert.equal(stormBand(early, 3 - DT), null);
  assert.equal(stormBand(early, 3).front, 0);
  assert.equal(stormBand(early, 3 + STORM.period).front, 1);
  assert.equal(nextFront(early, 0), 3);
  assert.ok(Math.abs(nextFront(early, 5) - (STORM.period - 2)) < 1e-9);
});
