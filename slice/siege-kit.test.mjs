import assert from "node:assert/strict";
import test from "node:test";

import { compileArena, inFall, navCellCentre, navCellIndex } from "./arena/compile.mjs";
import { arena, bridge, collapse, polygon, polyline, tide, wall, water } from "./arena/spec.mjs";
import { createNavigator, hazardEscape, navigate } from "./ai/steering.mjs";
import { armTank, createShellState, stepShells } from "./ballistics.mjs";
import { createTank, stepTanks } from "./kinematics.mjs";
import { findPath, lineOfSight } from "./nav.mjs";
import { ARENA, NAV_COST, PROPS, SIM, TANK, UNITS } from "./tuning.mjs";
import { collapseClock, createWorldProps, createWorldPropsState, stepWorldProps, syncWorldProps, tideClock, tideLevel, waterLevels } from "./world-props.mjs";

const DT = SIM.dt;
const T = PROPS.tide;
const C = PROPS.collapse;
const steps = (seconds) => Math.round(seconds / DT);

function yard({ terrain = [], solids = [], props = [] } = {}) {
  return arena({
    level: 9,
    name: "siege yard",
    biome: "siege",
    landmark: "test",
    tacticalIdea: "test",
    size: { w: 60, h: 44 },
    outline: polygon([[-30, -22], [30, -22], [30, 22], [-30, 22]]),
    terrain,
    solids,
    props,
    markers: { start: [-28, -20] },
  });
}

function setup(spec, seed = 1) {
  const compiled = compileArena(spec);
  const ctx = createWorldProps(compiled);
  const state = createWorldPropsState(ctx, { seed });
  return { compiled, ctx, state, shells: createShellState(), tanks: [], log: [] };
}

function addTank(w, { id, faction = "enemy", unit = "basic", x, y, fx = 0, fy = 1 }) {
  const t = armTank(createTank(w.ctx.world, { id, faction, hull: UNITS[unit].hull, x, y, fx, fy }), unit);
  w.tanks.push(t);
  return t;
}

function step(w, actions = null) {
  const events = [];
  const before = w.state.worldRevision;
  const navBefore = w.ctx.planner.revision;
  const at = w.state.step * DT;
  stepTanks(w.ctx.world, w.tanks, actions ?? w.tanks.map(() => null));
  stepShells(w.ctx.ballistics, w.shells, w.tanks, events, { at, active: w.ctx.isActive });
  stepWorldProps(w.ctx, w.state, w.tanks, w.shells, events);
  const bumps = events.filter((e) => e.revision !== undefined && e.revision !== null);
  assert.equal(w.state.worldRevision - before, bumps.length, "one worldRevision bump per collider or nav transition");
  assert.equal(w.ctx.planner.revision - navBefore, bumps.length, "one nav refresh per transition");
  w.log.push(...events);
  return events;
}

function run(w, seconds, actions = null) {
  const out = [];
  for (let k = 0; k < steps(seconds); k += 1) out.push(...step(w, typeof actions === "function" ? actions() : actions));
  return out;
}

function until(w, predicate, seconds = 5) {
  for (let k = 0; k < steps(seconds); k += 1) {
    const events = step(w);
    if (predicate(events)) return events;
  }
  throw new Error("condition not reached");
}

function blocked(w, x, y) {
  const nav = w.ctx.planner.nav;
  return nav.blocked[navCellIndex(nav, x, y)];
}

function cost(w, x, y) {
  const nav = w.ctx.planner.nav;
  return nav.cost[navCellIndex(nav, x, y)];
}

function crossingX(w, path) {
  const inside = path.cells.map((i) => navCellCentre(w.ctx.planner.nav, i)).filter(([, y]) => y > -2 && y < 2);
  return inside.length === 0 ? null : inside.reduce((s, [x]) => s + x, 0) / inside.length;
}

function pathLength(path) {
  let l = 0;
  for (let k = 1; k < path.points.length; k += 1) l += Math.hypot(path.points[k][0] - path.points[k - 1][0], path.points[k][1] - path.points[k - 1][1]);
  return l;
}

const WEST = polygon([[-31, -2], [-6, -2], [-6, 2], [-31, 2]]);
const BAR = polygon([[-6, -2], [6, -2], [6, 2], [-6, 2]]);
const EAST = polygon([[6, -2], [31, -2], [31, 2], [6, 2]]);
const QUAY = polygon([[-26, 8], [-14, 8], [-14, 14], [-26, 14]]);

function harbour(options = {}) {
  return yard({
    terrain: [
      water({ shape: WEST, depth: "deep", name: "west" }),
      water({ shape: BAR, depth: "deep", name: "bar" }),
      water({ shape: EAST, depth: "deep", name: "east" }),
      water({ shape: QUAY, depth: "deep", name: "quay" }),
    ],
    props: [tide({ at: [0, -6], bars: ["bar"], quays: ["quay"], ...options }), bridge({ from: [20, -4.5], to: [20, 4.5], width: 4.4 })],
  });
}

test("the spec and the compiler build a tide over named deep water, and a collapsing section over the masonry chunks on its path", () => {
  const compiled = compileArena(harbour());
  const td = compiled.props[0];
  assert.equal(td.kind, "tide");
  assert.deepEqual({ bars: td.bars, quays: td.quays, period: td.period, first: td.first, solids: td.solids }, { bars: ["bar"], quays: ["quay"], period: T.period, first: T.first, solids: [] });
  assert.throws(() => compileArena(yard({ terrain: [water({ shape: BAR, depth: "deep", name: "bar" })], props: [tide({ at: [0, 0], bars: ["sand"] })] })), /no water body is named sand/);
  assert.throws(() => compileArena(yard({ terrain: [water({ shape: BAR, depth: "ford", name: "bar" })], props: [tide({ at: [0, 0], bars: ["bar"] })] })), /deep at high tide/);
  assert.throws(() => compileArena(harbour({ period: 20 })), /shorter than one ebb and flood/);
  assert.throws(() => tide({ at: [0, 0], bars: [] }), /at least one sandbar/);

  const w = compileArena(ringYard());
  const section = w.props[0];
  assert.equal(section.kind, "collapse");
  assert.deepEqual(section.chunks.map((id) => w.chunks[id].a[0]).sort((a, b) => a - b), [-6, -4, -2, 0, 2, 4], "the six chunks on the path, none beside it");
  assert.equal(section.length, 12);
  assert.deepEqual(section.at, [0, 0]);
  assert.equal(section.warn, C.warn);
  const a = section.slab[0][0];
  const b = section.slab.at(-1)[1];
  const off = ARENA.wallRadius.masonry + C.reach / 2;
  assert.ok(Math.abs(a[0] - (-6 + C.inset)) < 1e-9 && Math.abs(b[0] - (6 - C.inset)) < 1e-9, "the fallen slab is inset from both ends of the gap");
  assert.ok(section.slab.flat().every(([, y]) => Math.abs(y - off) < 1e-9), "and lies on its fall side");
  assert.equal(inFall(section, 0, 1, 0), true);
  assert.equal(inFall(section, 0, -1, 0), false, "nothing on the other side is under it");
  assert.equal(inFall(section, 0, ARENA.wallRadius.masonry + C.reach + TANK.radius - 0.01, TANK.radius), true);
  assert.equal(inFall(section, 0, ARENA.wallRadius.masonry + C.reach + TANK.radius + 0.01, TANK.radius), false);
  const flipped = compileArena(ringYard({ path: polyline([[6, 0], [-6, 0]]), side: -1 })).props[0];
  assert.ok(flipped.slab.flat().every(([, y]) => Math.abs(y - off) < 1e-9), "a path drawn the other way falls to the same side with side −1");
  assert.throws(() => compileArena(ringYard({ path: polyline([[-6, 6], [6, 6]]) })), /no masonry chunk lies on its path/);
  assert.throws(() => compileArena(ringYard({ time: 1 })), /falls before its warning/);
  assert.throws(() => collapse({ path: polyline([[0, 0], [1, 0]]), side: 0, time: 5 }), /side 1 or -1/);
});

test("the tide changes passability, the nav revision and the water plane on one clock, through a full cycle", () => {
  const w = setup(harbour());
  const q = w.ctx.arena.props[0];
  const bar = [0, 0];
  const quay = [-20, 11];
  const level = () => waterLevels(w.ctx.arena, w.state);
  const south = [0, -12];
  const north = [0, 12];
  const trace = [];
  for (let k = 0; k < steps(T.first + T.period + 1); k += 1) {
    const events = step(w);
    const s = w.state.props[0];
    trace.push({ k: w.state.step, state: s.state, bar: blocked(w, ...bar), quay: blocked(w, ...quay), danger: cost(w, -20, 9) >= NAV_COST.danger && cost(w, -20, 9) < Infinity, revision: w.state.worldRevision, level: level()[1], quayLevel: level()[3], west: level()[0], cross: crossingX(w, findPath(w.ctx.planner, south, north)), sight: lineOfSight(w.ctx.planner, -3, -8, 0, 3, 8, 0), events });
  }
  const at = (state) => trace.findIndex((r) => r.state === state);
  const ebb = at("ebbing");
  const low = at("low");
  const flood = at("flooding");
  const high = trace.findIndex((r, k) => k > flood && r.state === "high");
  const next = trace.findIndex((r, k) => k > high && r.state === "ebbing");
  assert.equal(trace[ebb].k, steps(T.first) + 1, `the first ebb starts at ${T.first} s`);
  assert.equal(low - ebb, steps(T.travel), `the ebb takes ${T.travel} s`);
  assert.equal(flood - low, steps(T.low), `low water lasts ${T.low} s`);
  assert.equal(high - flood, steps(T.travel), `the flood takes ${T.travel} s`);
  assert.equal(next - ebb, steps(T.period), `the clock repeats every ${T.period} s`);

  assert.ok(trace.every((r) => r.sight), "water never cuts sight: the tide leaves the lines of sight alone");
  const r0 = trace[0].revision;
  const closed = (r) => r.bar === 1 && r.quay === 1;
  const open = (r) => r.bar === 0 && r.quay === 0;
  assert.ok(trace.slice(0, low).every((r) => closed(r) && r.revision === r0 && r.cross > 15), "at high water and through the ebb the bar and the quay are deep and the route crosses on the bridge");
  assert.ok(trace.slice(0, ebb).every((r) => r.level === 0), "the water stands at high");
  const ebbing = trace.slice(ebb, low);
  assert.ok(ebbing.every((r, k) => k === 0 || r.level < ebbing[k - 1].level), "the water falls every step of the ebb");
  assert.ok(ebbing.at(-1).level > -T.drop);
  assert.deepEqual({ open: open(trace[low]), revision: trace[low].revision, level: trace[low].level, quay: trace[low].quayLevel }, { open: true, revision: r0 + 1, level: -T.drop, quay: -T.drop }, "passability, revision and water plane reach low water in the same step");
  assert.ok(trace[low].events.some((e) => e.type === "prop-settled" && e.kind === "tide" && e.state === "low" && e.revision === r0 + 1));
  assert.ok(Math.abs(trace[low].cross) < 6, `at low water the route crosses the sandbar (${trace[low].cross.toFixed(1)})`);
  assert.equal(trace[0].west, 0);
  assert.equal(trace[low].west, 0, "a body that is not tidal keeps its level");
  assert.ok(trace.slice(low, flood).every((r) => open(r) && r.revision === r0 + 1 && r.level === -T.drop && !r.danger && Math.abs(r.cross) < 6), "low water holds still");

  const rising = trace.slice(flood, high);
  assert.ok(rising.every((r) => open(r) && r.revision === r0 + 2 && r.danger), "the flood warns: the ground is still open but costs the danger term, one revision");
  assert.ok(trace[flood].events.some((e) => e.type === "prop-triggered" && e.state === "flooding" && e.revision === r0 + 2));
  assert.ok(rising.every((r) => r.cross > 15), "while the water rises the route goes back to the bridge");
  assert.ok(rising.every((r, k) => k === 0 || r.level > rising[k - 1].level), "the water rises every step of the flood");
  assert.deepEqual({ closed: closed(trace[high]), revision: trace[high].revision, level: trace[high].level, danger: trace[high].danger }, { closed: true, revision: r0 + 3, level: 0, danger: false }, "and closes the ground at high water in one step");
  assert.ok(trace[high].events.some((e) => e.type === "prop-settled" && e.state === "high" && e.revision === r0 + 3));
  assert.equal(w.ctx.arena.water[1].depth, "deep");
  assert.equal(w.state.props[0].next, T.first + T.period);
  assert.ok(trace.slice(high, next).every((r) => closed(r) && r.revision === r0 + 3));

  const clock = (time) => tideClock(q, w.state.props[0], time);
  const v = setup(harbour());
  assert.deepEqual(tideClock(v.ctx.arena.props[0], v.state.props[0], 0), { open: false, state: "high", seconds: T.first + T.travel, total: T.first + T.travel });
  run(v, T.first + T.travel + 1);
  assert.deepEqual(tideClock(v.ctx.arena.props[0], v.state.props[0], T.first + T.travel + 1), { open: true, state: "low", seconds: T.low - 1 + T.travel, total: T.low + T.travel });
  const t = w.state.step * DT;
  assert.equal(clock(t).open, false);
  assert.ok(Math.abs(clock(t).seconds - (T.first + T.period + T.travel - t)) < 1e-9);
  assert.equal(clock(t).total, T.period - T.low - T.travel);
  assert.equal(w.state.props[0].state, "ebbing");
  assert.ok(Math.abs(tideLevel(w.state.props[0]) - w.state.props[0].t / T.travel) < 1e-9);
});

test("a tank left on the sandbar as the tide comes in drowns when the water closes over it; a shielded one is held there until its shield ends", () => {
  const w = setup(harbour());
  run(w, T.first + T.travel + 1);
  assert.equal(w.state.props[0].state, "low");
  const parked = addTank(w, { id: 1, faction: "player", unit: "player", x: -2, y: 0 });
  const shielded = addTank(w, { id: 2, faction: "player", unit: "player", x: 2.5, y: 0.2 });
  const ashore = addTank(w, { id: 3, faction: "enemy", unit: "basic", x: 0, y: -4.5 });
  shielded.invincible = 2;
  until(w, () => w.state.props[0].state === "flooding", T.low);
  run(w, T.travel - 2 * DT);
  assert.ok(parked.sp > 0, "the flood is a warning: nothing drowns while the water rises");
  const closed = until(w, (ev) => ev.some((e) => e.type === "prop-settled" && e.state === "high"), 1);
  assert.equal(parked.sp, 0, "the tank on the bar drowns as the water closes");
  assert.ok(closed.some((e) => e.type === "tank-hit" && e.cause === "drown" && e.target === parked.id && e.owner === "prop:0"));
  assert.ok(closed.some((e) => e.type === "tank-hit" && e.cause === "drown" && e.target === shielded.id && e.blocked === true));
  assert.ok(shielded.sp > 0 && ashore.sp > 0, "the shield holds and the tank ashore is untouched");
  const x0 = shielded.x;
  const y0 = shielded.y;
  const away = () => w.tanks.map((t) => (t === shielded ? { move: { x: 0, y: -127 }, aim: null } : null));
  run(w, 1, away);
  assert.ok(Math.abs(shielded.y) < 2 - TANK.radius + 0.05 && Math.hypot(shielded.x - x0, shielded.y - y0) < 2, `the shielded tank cannot drive off the drowned bar (${shielded.x.toFixed(2)}, ${shielded.y.toFixed(2)})`);
  shielded.invincible = 0;
  const end = step(w, away());
  assert.equal(shielded.sp, 0, "and drowns the step its shield ends");
  assert.ok(end.some((e) => e.type === "tank-destroyed" && e.target === shielded.id));
});

test("the enemy's routes follow the tide: it crosses the bar at low water, goes round by the bridge at high water, and leaves the bar when the flood begins", () => {
  const drive = (wait, seconds = 16, from = [0, -10]) => {
    const w = setup(harbour());
    run(w, wait);
    const t = addTank(w, { id: 1, faction: "enemy", unit: "basic", x: from[0], y: from[1], fx: 0, fy: 1 });
    const navigator = createNavigator();
    const goal = { at: [0, 10], radius: 1 };
    let minAbsX = Infinity;
    let maxX = -Infinity;
    for (let k = 0; k < steps(seconds) && t.sp > 0; k += 1) {
      const escape = hazardEscape(w.ctx.planner, t);
      const move = navigate(w.ctx.planner, w.ctx.world, navigator, t, w.tanks, escape ?? goal, w.state.step * DT, w.state.step, null);
      step(w, [move ? { move, aim: null } : null]);
      if (Math.abs(t.y) < 1.5) {
        minAbsX = Math.min(minAbsX, Math.abs(t.x));
        maxX = Math.max(maxX, t.x);
      }
    }
    return { sp: t.sp, x: t.x, y: t.y, minAbsX, maxX, state: w.state.props[0].state };
  };
  const low = drive(T.first + T.travel + 0.5, 10);
  assert.ok(low.sp > 0 && low.y > 8 && low.minAbsX < 3, `at low water it crosses on the sandbar (${low.minAbsX.toFixed(1)} m off the line)`);
  const high = drive(0, 16);
  assert.ok(high.sp > 0 && high.y > 8 && high.maxX > 15, `at high water it crosses on the bridge (x up to ${high.maxX.toFixed(1)})`);

  const w = setup(harbour());
  run(w, T.first + T.travel + T.low - 0.5);
  const t = addTank(w, { id: 1, faction: "enemy", unit: "basic", x: -3, y: 0.3, fx: 0, fy: 1 });
  const navigator = createNavigator();
  const goal = { at: [-3, 10], radius: 1 };
  for (let k = 0; k < steps(T.travel + 1.5) && t.sp > 0; k += 1) {
    const escape = hazardEscape(w.ctx.planner, t);
    const move = navigate(w.ctx.planner, w.ctx.world, navigator, t, w.tanks, escape ?? goal, w.state.step * DT, w.state.step, null);
    step(w, [move ? { move, aim: null } : null]);
  }
  assert.equal(w.state.props[0].state, "high");
  assert.ok(t.sp > 0 && Math.abs(t.y) > 2, `an enemy standing on the bar when the flood begins gets off it in time (${t.x.toFixed(1)}, ${t.y.toFixed(1)})`);
});

function ringYard({ path = polyline([[-6, 0], [6, 0]]), side = 1, time = 6 } = {}) {
  return yard({
    solids: [wall({ material: "masonry", height: "full", path: polyline([[-20, 0], [20, 0]]) })],
    props: [collapse({ path, side, time })],
  });
}

test("a collapsing section warns, then falls on its clock: it crushes what stands under it, opens the wall and leaves its rubble as low cover", () => {
  const w = setup(ringYard());
  const q = w.ctx.arena.props[0];
  const planner = w.ctx.planner;
  const route = () => findPath(planner, [0, -8], [0, 8]);
  const breachSight = () => lineOfSight(planner, -4.6, -6, 0, -4.6, 8, 0);
  const laneSight = () => lineOfSight(planner, -12, 1.6, 0, 12, 1.6, 0);
  const band = () => cost(w, 0, 2.5);
  assert.equal(w.state.props[0].state, "standing");
  assert.ok(pathLength(route()) > 40, `the wall stands: the route goes round its end (${pathLength(route()).toFixed(1)} m)`);
  assert.equal(breachSight(), false, "the full wall cuts sight");
  assert.equal(laneSight(), true, "the lane along its foot is open");
  assert.ok(band() < NAV_COST.danger);
  assert.deepEqual(collapseClock(q ? w.ctx.arena : null, w.state, 0), { prop: 0, warning: false, seconds: 6, total: 6 });

  const warned = until(w, (ev) => ev.some((e) => e.type === "prop-triggered" && e.kind === "collapse"), 6);
  const trig = warned.find((e) => e.type === "prop-triggered");
  assert.equal(Math.round(trig.at / DT), steps(6 - C.warn), `the warning comes ${C.warn} s before the fall`);
  assert.deepEqual({ state: trig.state, until: trig.until, x: trig.x, y: trig.y }, { state: "warning", until: 6, x: 0, y: 0 });
  assert.ok(Number.isInteger(trig.revision));
  assert.ok(band() >= NAV_COST.danger && band() < Infinity, "the ground it will fall on costs the danger term");
  assert.ok(pathLength(route()) > 40);
  assert.equal(collapseClock(w.ctx.arena, w.state, trig.at).warning, true);

  const under = addTank(w, { id: 1, faction: "enemy", unit: "armor", x: 0, y: 1.5 });
  const edge = addTank(w, { id: 2, faction: "enemy", unit: "basic", x: 5, y: 3 });
  const behind = addTank(w, { id: 3, faction: "player", unit: "player", x: 0, y: -1.4 });
  const clear = addTank(w, { id: 4, faction: "enemy", unit: "basic", x: -12, y: 4.2 });
  const shielded = addTank(w, { id: 5, faction: "player", unit: "player", x: 1, y: 2.2 });
  shielded.invincible = Infinity;
  run(w, C.warn - DT);
  assert.ok(under.sp > 0, "nothing is hurt during the warning");
  const fell = step(w);
  const settled = fell.find((e) => e.type === "prop-settled" && e.kind === "collapse");
  assert.ok(settled, "it falls on its clock");
  assert.equal(Math.round(settled.at / DT), steps(6));
  assert.deepEqual({ state: settled.state, chunks: settled.chunks.length }, { state: "fallen", chunks: 6 });
  assert.equal(settled.revision, trig.revision + 1, "one revision for the fall");
  assert.equal(fell.filter((e) => e.type === "chunk-cleared" && e.prop === 0 && e.revision === null).length, 6);
  assert.equal(under.sp, 0, "the hull under it is crushed");
  assert.ok(fell.some((e) => e.type === "tank-hit" && e.cause === "crush" && e.target === under.id && e.owner === "prop:0"));
  assert.ok(behind.sp > 0 && clear.sp > 0, "the side it does not fall to, and the ground beyond its reach, are untouched");
  assert.equal(edge.sp, 0, "the reach runs the whole length of the section, slab or not");
  assert.ok(shielded.sp > 0, "a shielded hull is not crushed");
  w.tanks = w.tanks.filter((t) => t.sp > 0);
  for (const id of q.chunks) assert.equal(w.state.chunks[id].state, "cleared");
  for (const id of q.solids) {
    assert.equal(w.ctx.isActive(id), true);
    assert.equal(w.ctx.arena.solids[id].height, "low", "its rubble is low cover");
  }

  run(w, 0.5);
  const slab = w.ctx.world.shapes[q.solids[0]];
  const gap = Math.abs(shielded.y - C.reach / 2 - ARENA.wallRadius.masonry);
  assert.ok(gap >= C.rubble + TANK.radius - 0.02, `the shielded hull is pushed clear of the rubble, not jammed in it (${shielded.x.toFixed(2)}, ${shielded.y.toFixed(2)})`);
  assert.ok(slab);

  const after = route();
  assert.ok(pathLength(after) < 26, `the fallen section opens the wall: the route crosses the gap (${pathLength(after).toFixed(1)} m)`);
  const xs = after.cells.map((i) => navCellCentre(planner.nav, i)).filter(([, y]) => Math.abs(y) <= 0.5).map(([x]) => Math.abs(x));
  assert.ok(xs.length > 0 && xs.every((x) => x > 6 - C.inset - 0.5 && x < 6), "round an end of the rubble");
  assert.equal(breachSight(), true, "sight runs through the gap");
  assert.equal(laneSight(), false, "and the rubble cuts the lane along the wall's foot");
  assert.ok(band() < NAV_COST.danger || band() === Infinity, "the danger term is lifted");
  assert.equal(collapseClock(w.ctx.arena, w.state, 7), null, "no section is left to fall");
});

test("an enemy driving along the wall's foot goes straight past a standing section and swings wide of one that is about to fall", () => {
  const pass = (time, wait) => {
    const w = setup(ringYard({ time }));
    run(w, wait);
    const t = addTank(w, { id: 1, faction: "enemy", unit: "basic", x: -12, y: 2.6, fx: 1, fy: 0 });
    const navigator = createNavigator();
    const goal = { at: [12, 2.6], radius: 1 };
    let wide = 0;
    let under = 0;
    for (let k = 0; k < steps(8) && t.sp > 0; k += 1) {
      const away = hazardEscape(w.ctx.planner, t);
      const move = navigate(w.ctx.planner, w.ctx.world, navigator, t, w.tanks, away ?? goal, w.state.step * DT, w.state.step, null);
      step(w, [move ? { move, aim: null } : null]);
      if (Math.abs(t.x) < 5) wide = Math.max(wide, t.y);
      if (w.state.props[0].state === "warning" && inFall(w.ctx.arena.props[0], t.x, t.y, TANK.radius)) under += 1;
    }
    return { sp: t.sp, x: t.x, wide, under };
  };
  const calm = pass(60, 0);
  assert.ok(calm.sp > 0 && calm.x > 10 && calm.wide < 3.4, `past a standing section it keeps to the wall (y up to ${calm.wide.toFixed(1)})`);
  const wary = pass(6, 6 - C.warn + DT);
  assert.ok(wary.sp > 0 && wary.x > 10, `past a warning section it survives and gets through (${wary.x.toFixed(1)})`);
  assert.ok(wary.wide > ARENA.wallRadius.masonry + C.reach + TANK.radius, `it swings out of the fall's reach (y up to ${wary.wide.toFixed(1)})`);
  assert.equal(wary.under, 0, "and never stands where the wall will land while it warns");
});

test("tide and collapse state is plain data: a context synced mid-flood and mid-warning has the same colliders, depths and nav", () => {
  const spec = yard({
    terrain: [water({ shape: WEST, depth: "deep", name: "west" }), water({ shape: BAR, depth: "deep", name: "bar" }), water({ shape: EAST, depth: "deep", name: "east" })],
    solids: [wall({ material: "masonry", height: "full", path: polyline([[-20, 12], [20, 12]]) })],
    props: [tide({ at: [0, -6], bars: ["bar"], first: 1 }), collapse({ path: polyline([[-6, 12], [6, 12]]), time: 1 + 2 * T.travel + T.low })],
  });
  const w = setup(spec);
  run(w, 1 + T.travel + T.low + 0.5);
  assert.equal(w.state.props[0].state, "flooding");
  assert.equal(w.state.props[1].state, "warning");
  const copy = JSON.parse(JSON.stringify(w.state));
  const ctx = createWorldProps(w.compiled);
  syncWorldProps(ctx, copy);
  assert.deepEqual([...ctx.planner.active], [...w.ctx.planner.active]);
  assert.deepEqual(ctx.arena.water.map((x) => [x.depth, x.rising]), w.ctx.arena.water.map((x) => [x.depth, x.rising]));
  assert.deepEqual([...ctx.planner.nav.blocked], [...w.ctx.planner.nav.blocked]);
  assert.deepEqual([...ctx.planner.nav.cost], [...w.ctx.planner.nav.cost]);
  assert.deepEqual(waterLevels(ctx.arena, copy), waterLevels(w.ctx.arena, w.state));
});
