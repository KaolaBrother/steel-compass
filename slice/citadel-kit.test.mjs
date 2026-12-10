import assert from "node:assert/strict";
import test from "node:test";

import { compileArena, inChannel, navCellCentre, navCellIndex, turntableParapets } from "./arena/compile.mjs";
import { arena, block, crucible, polygon, polyline, turntable } from "./arena/spec.mjs";
import { createNavigator, navigate } from "./ai/steering.mjs";
import { armTank, createShellState, fireShell, stepShells } from "./ballistics.mjs";
import { createTank, spinAt, stepTanks } from "./kinematics.mjs";
import { findPath, lineOfFire, lineOfSight } from "./nav.mjs";
import { NAV_COST, PROPS, SIM, UNITS } from "./tuning.mjs";
import { crucibleClock, crucibleMolten, createWorldProps, createWorldPropsState, stepWorldProps, syncWorldProps, turntableAngle } from "./world-props.mjs";

const DT = SIM.dt;
const T = PROPS.turntable;
const C = PROPS.crucible;
const TURN_STEPS = Math.round(T.travel / DT);

function yard({ solids = [], props = [] } = {}) {
  return arena({
    level: 8,
    name: "citadel yard",
    biome: "citadel",
    landmark: "test",
    tacticalIdea: "test",
    size: { w: 60, h: 44 },
    outline: polygon([[-30, -22], [30, -22], [30, 22], [-30, 22]]),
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
  const n = Math.round(seconds / DT);
  for (let k = 0; k < n; k += 1) out.push(...step(w, typeof actions === "function" ? actions() : actions));
  return out;
}

function until(w, predicate, seconds = 5) {
  const n = Math.round(seconds / DT);
  for (let k = 0; k < n; k += 1) {
    const events = step(w);
    if (predicate(events)) return events;
  }
  throw new Error("condition not reached");
}

function shoot(w, from, tx, ty) {
  return fireShell(w.shells, from, [], { dx: tx - from.x, dy: ty - from.y });
}

function pathLength(path) {
  let l = 0;
  for (let k = 1; k < path.points.length; k += 1) l += Math.hypot(path.points[k][0] - path.points[k - 1][0], path.points[k][1] - path.points[k - 1][1]);
  return l;
}

function quadrants(r = 5, reach = 14, gap = 2.6) {
  const c = r * Math.SQRT1_2 + 0.1;
  const q = (sx, sy) => block({ material: "steel", height: "full", shape: polygon([[sx * gap, sy * (2 * c - gap)], [sx * (2 * c - gap), sy * gap], [sx * reach, sy * gap], [sx * reach, sy * reach], [sx * gap, sy * reach]]) });
  return [q(1, 1), q(-1, 1), q(-1, -1), q(1, -1)];
}

function crossingYard(options = {}) {
  return yard({ solids: quadrants(), props: [turntable({ at: [0, 0], post: [-16, -4], ...options })] });
}

function heading(t) {
  return Math.atan2(t.fy, t.fx);
}

function wrap(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

test("the spec and the compiler build a turntable with a post and the parapets of its first orientation, and a crucible with its vessel", () => {
  const compiled = compileArena(yard({ props: [turntable({ at: [0, 0], post: [-6, 0], axis: [2, 0] }), crucible({ at: [10, 10], path: polyline([[10, 8], [10, -8]]) })] }));
  const [tt, cr] = compiled.props;
  assert.equal(tt.kind, "turntable");
  assert.deepEqual({ radius: tt.radius, axis: tt.axis, spin: tt.spin, period: tt.period }, { radius: T.radius, axis: [1, 0], spin: 1, period: null });
  assert.equal(tt.solids.length, 3, "a post and two parapets");
  assert.deepEqual(compiled.solids[tt.solids[0]].shape, { circle: [-6, 0, T.postRadius] });
  assert.equal(compiled.solids[tt.solids[0]].height, T.postHeight);
  for (const id of tt.solids.slice(1)) assert.equal(compiled.solids[id].height, T.parapetHeight);
  const [a, b] = turntableParapets(tt, 0);
  assert.ok(Math.abs(a[0][1] - T.lane) < 1e-9 && Math.abs(b[0][1] + T.lane) < 1e-9, "the parapets run along the axis at the lane's half width");
  assert.ok(Math.hypot(a[1][0], a[1][1]) < tt.radius, "the parapets end inside the rim");
  const [c] = turntableParapets(tt, 1);
  assert.ok(Math.abs(c[0][0] + T.lane) < 1e-9 && Math.abs(c[1][0] + T.lane) < 1e-9, "a quarter turn lays them across the other axis");
  assert.equal(cr.kind, "crucible");
  assert.deepEqual({ width: cr.width, period: cr.period, first: cr.first }, { width: C.width, period: C.period, first: C.first });
  assert.deepEqual(compiled.solids[cr.solids[0]].shape, { circle: [10, 10, C.radius] });
  assert.equal(inChannel(cr, 10 + C.width / 2 - 0.01, 0), true);
  assert.equal(inChannel(cr, 10 + C.width / 2 + 0.01, 0), false);
  assert.throws(() => compileArena(yard({ props: [turntable({ at: [0, 0], post: [3, 0] })] })), /post stands on the disc/);
  assert.throws(() => compileArena(yard({ props: [turntable({ at: [0, 0], post: [-6, 0], radius: 2 })] })), /no room for its lane/);
  assert.throws(() => compileArena(yard({ props: [crucible({ at: [0, 0], path: polyline([[0, 2], [0, 9]]), period: 10 })] })), /shorter than one pour/);
  assert.throws(() => turntable({ at: [0, 0], post: [6, 0], spin: 2 }), /spin is 1 or -1/);
  assert.throws(() => crucible({ at: [0, 0], path: { polygon: [[0, 0], [1, 0], [1, 1]] } }), /polyline/);
});

test("a shot at the post turns the turntable a quarter turn: every hull on it turns with it, the player's and the enemy's, and each turret keeps its aim", () => {
  const w = setup(crossingYard());
  const player = addTank(w, { id: 1, faction: "player", unit: "player", x: -2.5, y: 0.5, fx: 1, fy: 0 });
  const heavy = addTank(w, { id: 2, faction: "enemy", unit: "armor", x: 2.6, y: -0.4, fx: 0.6, fy: 0.8 });
  const outside = addTank(w, { id: 3, faction: "enemy", unit: "basic", x: 10, y: 0, fx: 0, fy: 1 });
  player.tx = 0;
  player.ty = -1;
  heavy.tx = -1;
  heavy.ty = 0;
  const gun = addTank(w, { id: 4, faction: "player", unit: "player", x: -24, y: -4, fx: 1, fy: 0 });
  const start = w.tanks.map((t) => ({ x: t.x, y: t.y, h: heading(t), tx: t.tx, ty: t.ty }));
  shoot(w, gun, -16, -4);
  const hit = until(w, (ev) => ev.some((e) => e.type === "prop-triggered" && e.kind === "turntable"));
  const trig = hit.find((e) => e.type === "prop-triggered");
  assert.deepEqual({ state: trig.state, index: trig.index, spin: trig.spin, x: trig.x, y: trig.y }, { state: "turning", index: 0, spin: 1, x: 0, y: 0 });
  assert.ok(Number.isInteger(trig.revision), "the parapets lift as the turn starts and the nav refreshes");

  const angles = [];
  let settledEvent = null;
  for (let k = 0; k < TURN_STEPS + 1 && !settledEvent; k += 1) {
    const events = step(w);
    angles.push(turntableAngle(w.ctx.arena.props[0], w.state.props[0]));
    settledEvent = events.find((e) => e.type === "prop-settled" && e.kind === "turntable") ?? null;
  }
  assert.ok(settledEvent, "the turn settles");
  assert.equal(angles.length, TURN_STEPS, `the quarter turn takes ${T.travel} s`);
  assert.ok(angles.every((a, k) => k === 0 || a > angles[k - 1] || k === angles.length - 1), "the disc turns every step");
  assert.ok(Math.abs(angles.at(-1) - Math.PI / 2) < 1e-12);
  assert.deepEqual({ state: settledEvent.state, index: settledEvent.index }, { state: "idle", index: 1 });

  for (const [t, s] of [[player, start[0]], [heavy, start[1]]]) {
    const ex = -s.y;
    const ey = s.x;
    assert.ok(Math.hypot(t.x - ex, t.y - ey) < 1e-9, `the hull rides a quarter circle round the hub (${t.x.toFixed(3)}, ${t.y.toFixed(3)})`);
    assert.ok(Math.abs(wrap(heading(t) - s.h - Math.PI / 2)) < 1e-9, "the hull turns a quarter turn");
    assert.deepEqual([t.tx, t.ty], [s.tx, s.ty], "the turret keeps its own aim");
  }
  assert.deepEqual([outside.x, outside.y, outside.fx, outside.fy], [10, 0, 0, 1], "a tank off the disc is not moved");
  assert.equal(w.ctx.world.spins.length, 0, "a settled turntable carries nothing");
});

test("four quarter turns bring a hull back to its start in the sim, and the nav revision and lines of sight follow the parapets", () => {
  const w = setup(crossingYard({ period: 4 }));
  const rider = addTank(w, { id: 1, faction: "player", unit: "player", x: 1.5, y: 0.3, fx: 0.8, fy: -0.6 });
  const start = { x: rider.x, y: rider.y, h: heading(rider) };
  const planner = w.ctx.planner;
  const westEast = () => findPath(planner, [-12, 0], [12, 0]);
  const southNorth = () => findPath(planner, [0, -12], [0, 12]);
  const sights = () => ({
    ew: lineOfSight(planner, -8, 0, 0, 8, 0, 0),
    ns: lineOfSight(planner, 0, -8, 0, 0, 8, 0),
    fireNs: lineOfFire(planner, 0, -8, 0, 0, 8, 0),
  });
  const straight = (path, axis) => path.cells.map((i) => navCellCentre(planner.nav, i)).every((p) => Math.abs(p[axis]) < 3);
  const facing = [];
  for (let quarter = 0; quarter < 4; quarter += 1) {
    const index = w.state.props[0].index;
    const ew = westEast();
    const ns = southNorth();
    const s = sights();
    if (index % 2 === 0) {
      assert.ok(straight(ew, 1) && pathLength(ew) < 25, "the lane runs east–west: the route goes straight across the disc");
      assert.ok(!straight(ns, 0) && pathLength(ns) > 40, `the parapets close the north–south crossing (${pathLength(ns).toFixed(1)} m)`);
      assert.deepEqual(s, { ew: true, ns: false, fireNs: false }, "the low parapets cut sight and fire across the lane");
    } else {
      assert.ok(straight(ns, 0) && pathLength(ns) < 25, "a quarter turn opens the north–south lane");
      assert.ok(!straight(ew, 1) && pathLength(ew) > 40, `and closes the east–west crossing (${pathLength(ew).toFixed(1)} m)`);
      assert.deepEqual(s, { ew: false, ns: true, fireNs: true });
    }
    const revision = w.state.worldRevision;
    const events = until(w, (ev) => ev.some((e) => e.type === "prop-settled" && e.kind === "turntable"), T.travel + 5);
    assert.equal(w.state.worldRevision, revision + 2, "a turn lifts the parapets and lays them again: two revisions");
    assert.ok(w.log.some((e) => e.type === "prop-triggered" && e.kind === "turntable" && e.revision === revision + 1));
    assert.ok(events.some((e) => e.type === "prop-settled" && e.revision === revision + 2));
    facing.push(heading(rider));
  }
  assert.equal(w.state.props[0].index, 0);
  assert.ok(Math.hypot(rider.x - start.x, rider.y - start.y) < 1e-9, "the hull is back where it started");
  assert.ok(Math.abs(wrap(heading(rider) - start.h)) < 1e-9, "and faces the way it started");
  facing.forEach((h, k) => assert.ok(Math.abs(wrap(h - start.h - (k + 1) * Math.PI / 2)) < 1e-9, `quarter ${k + 1} turns the hull by ${(k + 1) * 90}°`));
});

test("a timed turntable waits its period between turns and ignores shots while it turns", () => {
  const w = setup(crossingYard({ period: 3, spin: -1 }));
  const turns = [];
  for (let k = 0; k < Math.round(12 / DT); k += 1) {
    for (const e of step(w)) if (e.type === "prop-triggered" && e.kind === "turntable") turns.push(Math.round(e.at / DT));
  }
  const gap = Math.round((3 + T.travel) / DT);
  assert.equal(turns[0], Math.round(3 / DT), "the first turn starts after one period");
  assert.deepEqual(turns.slice(1).map((s, k) => s - turns[k]), turns.slice(1).map(() => gap), "then one turn every period plus the turn");
  assert.equal(w.state.props[0].index !== 0, true);
  assert.equal(w.log.find((e) => e.type === "prop-settled").index, 3, "spin −1 turns the other way");

  const v = setup(crossingYard());
  const gun = addTank(v, { id: 4, faction: "player", unit: "player", x: -24, y: -4, fx: 1, fy: 0 });
  shoot(v, gun, -16, -4);
  until(v, () => v.state.props[0].state === "turning");
  shoot(v, gun, -16, -4);
  run(v, 1);
  const triggers = v.log.filter((e) => e.type === "prop-triggered" && e.kind === "turntable");
  assert.equal(triggers.length, 1, "a second shot while it turns does nothing");
});

test("an enemy's steering accounts for the turning disc: it holds its line across while a hull driven blind is swept off it", () => {
  const cross = (steered) => {
    const w = setup(crossingYard());
    const gun = addTank(w, { id: 9, faction: "player", unit: "player", x: -24, y: -4, fx: 1, fy: 0 });
    const t = addTank(w, { id: 1, faction: "enemy", unit: "basic", x: -4.4, y: 0, fx: 1, fy: 0 });
    shoot(w, gun, -16, -4);
    until(w, () => w.state.props[0].state === "turning");
    gun.x = -26;
    const navigator = createNavigator();
    const goal = { at: [12, 0], radius: 0.8 };
    let drift = 0;
    let carried = 0;
    for (let k = 0; k < Math.round(4 / DT); k += 1) {
      if (spinAt(w.ctx.world, t.x, t.y)) carried += 1;
      const move = steered ? navigate(w.ctx.planner, w.ctx.world, navigator, t, w.tanks, goal, w.state.step * DT, w.state.step, null) : { x: 127, y: 0 };
      step(w, w.tanks.map((x) => (x === t ? (move ? { move, aim: null } : null) : null)));
      if (Math.abs(t.x) < T.radius) drift = Math.max(drift, Math.abs(t.y));
    }
    return { drift, carried, x: t.x, y: t.y };
  };
  const steered = cross(true);
  const blind = cross(false);
  assert.ok(steered.carried > 10 && blind.carried > 10, "both hulls ride the turning disc");
  assert.ok(steered.drift < 1, `the steered enemy stays in the lane (drift ${steered.drift.toFixed(2)} m)`);
  assert.ok(blind.drift > 2 * steered.drift + 0.5, `a hull driven straight is swept aside (drift ${blind.drift.toFixed(2)} m)`);
  assert.ok(steered.x > T.radius && Math.abs(steered.y) < 2, `the steered enemy reaches the far corridor (${steered.x.toFixed(1)}, ${steered.y.toFixed(1)})`);
});

function channelYard(options = {}) {
  return yard({ props: [crucible({ at: [-22, 0], path: polyline([[-20, 0], [20, 0]]), ...options })] });
}

test("the crucible pours on its clock: it warns, is lethal for 6 s, then cools, and the nav revision and routes follow it", () => {
  const w = setup(channelYard({ first: 6, period: 20 }));
  const q = w.ctx.arena.props[0];
  const planner = w.ctx.planner;
  const route = () => findPath(planner, [0, -9], [0, 9]);
  const crossesAt = (path) => {
    const xs = path.cells.map((i) => navCellCentre(planner.nav, i)).filter(([, y]) => Math.abs(y) < 1).map(([x]) => x);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const sight = () => lineOfSight(planner, 0, -8, 0, 0, 8, 0);
  const cost = () => planner.nav.cost[navCellIndex(planner.nav, 0.5, 0.5)];
  assert.equal(w.state.props[0].state, "cool");
  assert.ok(Math.abs(crossesAt(route())) < 3, "a cool channel is crossed straight");
  assert.ok(cost() < NAV_COST.molten);
  assert.deepEqual(crucibleClock(q, w.state.props[0], 0), { pouring: false, seconds: 6, total: 6 });

  const warned = until(w, (ev) => ev.some((e) => e.type === "prop-triggered" && e.state === "warning"), 6);
  assert.equal(Math.round(warned[0].at / DT), Math.round((6 - C.warn) / DT), `the warning comes ${C.warn} s before the pour`);
  assert.ok(Number.isInteger(warned.find((e) => e.state === "warning").revision));
  assert.ok(cost() >= NAV_COST.molten, "the channel's cells cost the molten term");
  assert.ok(Math.abs(crossesAt(route()) ?? 99) > 20, `while it is lethal the route goes round the channel's end (${crossesAt(route())})`);
  assert.equal(sight(), true, "molten metal does not cut sight");

  const stand = addTank(w, { id: 1, faction: "enemy", unit: "armor", x: 5, y: C.width / 2 - 0.05 });
  const beside = addTank(w, { id: 2, faction: "enemy", unit: "basic", x: -5, y: C.width / 2 + 0.05 });
  run(w, C.warn - DT);
  assert.equal(stand.sp > 0, true, "nothing burns during the warning");
  const poured = step(w);
  assert.ok(poured.some((e) => e.type === "prop-triggered" && e.state === "pouring" && e.revision === undefined));
  assert.equal(Math.round(poured[0].at / DT), Math.round(6 / DT), "the pour starts on its clock");
  assert.equal(stand.sp, 0, "a hull in the channel when the metal arrives is killed");
  assert.ok(poured.some((e) => e.type === "tank-hit" && e.cause === "pour" && e.target === stand.id && e.owner === "prop:0"));
  assert.ok(beside.sp > 0, "a hull just outside it is not");
  w.tanks.splice(w.tanks.indexOf(stand), 1);
  assert.equal(crucibleClock(q, w.state.props[0], 6 + DT).pouring, true);

  const late = addTank(w, { id: 3, faction: "enemy", unit: "basic", x: 12, y: 0 });
  run(w, C.pour - 2 * DT);
  assert.equal(late.sp, 0, "a hull that drives in late in the pour dies too");
  w.tanks.splice(w.tanks.indexOf(late), 1);
  const last = addTank(w, { id: 4, faction: "enemy", unit: "basic", x: -12, y: 0 });
  const end = step(w);
  assert.equal(last.sp, 0, "the last step of the 6 s still kills");
  w.tanks.splice(w.tanks.indexOf(last), 1);
  const after = addTank(w, { id: 5, faction: "enemy", unit: "basic", x: -12, y: 0 });
  const cooled = step(w);
  const settled = cooled.find((e) => e.type === "prop-settled" && e.kind === "crucible");
  assert.ok(settled && settled.state === "cooling" && Number.isInteger(settled.revision), "the pour ends after 6 s and the channel reopens");
  assert.equal(Math.round(settled.at / DT), Math.round((6 + C.pour) / DT));
  assert.ok(end.every((e) => e.type !== "prop-settled"));
  assert.ok(after.sp > 0, "the cooling channel kills nothing");
  assert.ok(Math.abs(crossesAt(route())) < 3, "and the route crosses it again");
  assert.ok(cost() < NAV_COST.molten);
  run(w, C.cool);
  assert.equal(w.state.props[0].state, "cool");
  assert.equal(w.state.props[0].next, 26, "the next pour comes one period later");
  const clock = crucibleClock(q, w.state.props[0], w.state.step * DT);
  assert.equal(clock.total, 20);
  assert.ok(Math.abs(clock.seconds - (26 - w.state.step * DT)) < 1e-9);
  assert.equal(w.log.filter((e) => e.type === "tank-hit" && e.cause === "pour").length, 3, "it killed what stood in it during its 6 s and nothing else");
});

test("an enemy routed across the channel waits out the pour by going round, and crosses straight when it is cool", () => {
  const drive = (first) => {
    const w = setup(channelYard({ first, period: 40 }));
    const t = addTank(w, { id: 1, faction: "enemy", unit: "basic", x: 0, y: -9, fx: 0, fy: 1 });
    const navigator = createNavigator();
    const goal = { at: [0, 9], radius: 1 };
    let minX = 0;
    let maxX = 0;
    for (let k = 0; k < Math.round(14 / DT) && t.sp > 0; k += 1) {
      const move = navigate(w.ctx.planner, w.ctx.world, navigator, t, w.tanks, goal, w.state.step * DT, w.state.step, null);
      step(w, [move ? { move, aim: null } : null]);
      if (Math.abs(t.y) < 1.5) {
        minX = Math.min(minX, t.x);
        maxX = Math.max(maxX, t.x);
      }
    }
    return { sp: t.sp, y: t.y, wide: Math.max(-minX, maxX) };
  };
  const cool = drive(30);
  assert.ok(cool.sp > 0 && cool.y > 7 && cool.wide < 2, `a cool channel is crossed straight (${cool.wide.toFixed(1)} m off the line)`);
  const hot = drive(C.warn);
  assert.ok(hot.sp > 0, "an enemy routed while the channel is lethal is not caught in it");
  assert.ok(hot.wide > 19, `it crosses beyond the channel's end (${hot.wide.toFixed(1)} m off the line)`);
});

test("turntable and crucible state is plain data: a context synced mid-turn and mid-pour has the same colliders, nav and carry", () => {
  const w = setup(yard({ solids: quadrants(), props: [turntable({ at: [0, 0], post: [-16, -4], period: 1 }), crucible({ at: [-22, 17], path: polyline([[-20, 17], [20, 17]]), first: 4, period: 20 })] }));
  run(w, 1 + DT * 10);
  assert.equal(w.state.props[0].state, "turning");
  assert.equal(w.ctx.world.spins.length, 1);
  run(w, 3);
  assert.equal(crucibleMolten(w.state.props[1]), true);
  const copy = JSON.parse(JSON.stringify(w.state));
  const ctx = createWorldProps(w.compiled);
  syncWorldProps(ctx, copy);
  assert.deepEqual([...ctx.planner.active], [...w.ctx.planner.active]);
  assert.deepEqual([...ctx.planner.nav.blocked], [...w.ctx.planner.nav.blocked]);
  assert.deepEqual([...ctx.planner.nav.cost], [...w.ctx.planner.nav.cost]);
  assert.deepEqual(ctx.world.spins, w.ctx.world.spins);
});
