import assert from "node:assert/strict";
import test from "node:test";

import { compileArena, navCellCentre, navCellIndex } from "./arena/compile.mjs";
import { arena, block, box, canopy, circle, fogBank, polygon, polyline, ravine, sluice, tree, water } from "./arena/spec.mjs";
import { canSee } from "./ai/perception.mjs";
import { armTank, createShellState, fireShell, stepShells } from "./ballistics.mjs";
import { createTank, stepTanks } from "./kinematics.mjs";
import { findPath, lineOfFire, lineOfSight } from "./nav.mjs";
import { PROPS, SIM, UNITS } from "./tuning.mjs";
import { createWorldProps, createWorldPropsState, stepWorldProps, syncWorldProps, waterLevels } from "./world-props.mjs";

const DT = SIM.dt;
const T = PROPS.sluice;

function yard({ terrain = [], solids = [], props = [], cover = [] } = {}) {
  return arena({
    level: 5,
    name: "river yard",
    biome: "river",
    landmark: "test",
    tacticalIdea: "test",
    size: { w: 60, h: 44 },
    outline: polygon([[-30, -22], [30, -22], [30, 22], [-30, 22]]),
    terrain,
    solids,
    props,
    cover,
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
  if (actions) stepTanks(w.ctx.world, w.tanks, actions);
  stepShells(w.ctx.ballistics, w.shells, w.tanks, events, { at, active: w.ctx.isActive });
  stepWorldProps(w.ctx, w.state, w.tanks, w.shells, events);
  const bumps = events.filter((e) => e.revision !== undefined && e.revision !== null);
  assert.equal(w.state.worldRevision - before, bumps.length, "one worldRevision bump per collider transition");
  assert.equal(w.ctx.planner.revision - navBefore, bumps.length, "one nav refresh per collider transition");
  w.log.push(...events);
  return events;
}

function run(w, seconds, actions = null) {
  const out = [];
  const n = Math.round(seconds / DT);
  for (let k = 0; k < n; k += 1) out.push(...step(w, actions));
  return out;
}

function until(w, predicate, seconds = 5, actions = null) {
  const n = Math.round(seconds / DT);
  for (let k = 0; k < n; k += 1) {
    const events = step(w, actions);
    if (predicate(events)) return events;
  }
  throw new Error("condition not reached");
}

function shoot(w, from, tx, ty) {
  return fireShell(w.shells, from, [], { dx: tx - from.x, dy: ty - from.y });
}

function blocked(w, x, y) {
  const nav = w.ctx.planner.nav;
  return nav.blocked[navCellIndex(nav, x, y)];
}

function crossingX(path, nav) {
  const inside = path.cells.map((i) => navCellCentre(nav, i)).filter(([, y]) => y > -2 && y < 2);
  return inside.length === 0 ? null : inside.reduce((s, [x]) => s + x, 0) / inside.length;
}

const CHANNEL = polygon([[-31, -2], [-6, -2], [-6, 2], [-31, 2]]);
const MIDDLE = polygon([[-6, -2], [6, -2], [6, 2], [-6, 2]]);
const FORD = polygon([[6, -2], [31, -2], [31, 2], [6, 2]]);
const GATE = polyline([[-18, -2.1], [-18, 2.1]]);

function sluiceYard() {
  return yard({
    terrain: [
      water({ shape: CHANNEL, depth: "deep", name: "channel" }),
      water({ shape: MIDDLE, depth: "deep" }),
      water({ shape: FORD, depth: "ford", name: "ford" }),
    ],
    props: [sluice({ at: [-8, -5], drains: ["channel"], floods: ["ford"], gate: GATE })],
  });
}

test("the spec names water and ravines, and the compiler refuses a sluice that names no water body", () => {
  const compiled = compileArena(yard({
    terrain: [water({ shape: CHANNEL, depth: "deep", name: "channel" }), ravine({ shape: FORD, name: "gully" })],
  }));
  assert.equal(compiled.water[0].name, "channel");
  assert.deepEqual(
    { depth: compiled.water[1].depth, ravine: compiled.water[1].ravine, name: compiled.water[1].name, flow: compiled.water[1].flow },
    { depth: "deep", ravine: true, name: "gully", flow: [0, 0] },
  );
  assert.equal(compiled.nav.blocked[navCellIndex(compiled.nav, 20, 0)], 1, "a ravine stops tanks like deep water");
  assert.throws(() => compileArena(yard({ terrain: [water({ shape: CHANNEL, depth: "deep" })], props: [sluice({ at: [-8, -5], drains: ["moat"], gate: GATE })] })), /no water body is named moat/);
  assert.throws(() => compileArena(yard({
    terrain: [water({ shape: CHANNEL, depth: "deep", name: "a" }), water({ shape: FORD, depth: "ford", name: "a" })],
  })), /two water bodies are named a/);
  assert.throws(() => sluice({ at: [0, 0], drains: [], gate: GATE }), /at least one/);
  assert.equal("look" in yard(), false, "an arena without a look carries no look key, so its revision is unchanged");
  assert.equal(arena({ ...yard(), look: "fort" }).look, "fort");
});

test("a shot sluice wheel drains its channel for 20 s: passability, nav revision, sight, gate and water level change on one clock and return together", () => {
  const w = setup(sluiceYard());
  const south = [-20, -10];
  const north = [-20, 10];
  const wet = [-20, 0];
  const ford = [20, 0];
  const across = [[-24, -6], [-12, 6]];
  const sight = () => lineOfSight(w.ctx.planner, across[0][0], across[0][1], 0, across[1][0], across[1][1], 0);
  const level = () => waterLevels(w.ctx.arena, w.state);
  const idle = () => {
    assert.equal(blocked(w, ...wet), 1, "the channel is deep");
    assert.equal(blocked(w, ...ford), 0, "the ford is open");
    assert.equal(w.ctx.arena.water[0].depth, "deep");
    assert.equal(w.ctx.arena.water[2].depth, "ford");
    assert.ok(crossingX(findPath(w.ctx.planner, south, north), w.ctx.planner.nav) > 6, "the route crosses at the ford");
    assert.equal(sight(), true, "nothing stands across the channel");
  };
  idle();
  assert.deepEqual(level(), [0, 0, 0]);

  const gun = addTank(w, { id: 1, faction: "player", unit: "player", x: -14, y: -5, fx: 1, fy: 0 });
  shoot(w, gun, -8, -5);
  const hit = until(w, (ev) => ev.some((e) => e.type === "prop-triggered"));
  assert.ok(hit.some((e) => e.type === "prop-triggered" && e.kind === "sluice" && e.state === "draining"));
  gun.x = -26;
  gun.y = -12;
  const swimmer = addTank(w, { id: 2, faction: "enemy", unit: "basic", x: 20, y: 0 });

  const revision0 = w.state.worldRevision;
  const trace = [];
  for (;;) {
    const events = step(w);
    trace.push({ state: w.state.props[0].state, wet: blocked(w, ...wet), ford: blocked(w, ...ford), revision: w.state.worldRevision, level: level()[0], flood: level()[2], sight: sight(), events });
    if (w.state.props[0].state === "drained") break;
  }
  const flip = trace.at(-1);
  const before = trace.slice(0, -1);
  assert.equal(before.length, Math.round(T.travel / DT) - 1, `the drain takes ${T.travel} s`);
  assert.ok(before.every((r) => r.wet === 1 && r.ford === 0 && r.revision === revision0 && r.sight), "nothing but the water moves while it drains");
  assert.ok(before.every((r, k) => k === 0 || (r.level < before[k - 1].level && r.flood > before[k - 1].flood)), "the channel falls and the ford rises every step");
  assert.ok(before.at(-1).level > -T.drop && before.at(-1).flood < T.rise);
  assert.deepEqual(
    { wet: flip.wet, ford: flip.ford, revision: flip.revision, level: flip.level, flood: flip.flood, sight: flip.sight },
    { wet: 0, ford: 1, revision: revision0 + 1, level: -T.drop, flood: T.rise, sight: false },
    "passability, revision, level and sight flip in one step",
  );
  assert.ok(flip.events.some((e) => e.type === "prop-settled" && e.kind === "sluice" && e.state === "drained" && e.revision === revision0 + 1));
  assert.equal(w.ctx.arena.water[0].depth, "dry");
  assert.equal(w.ctx.arena.water[2].depth, "deep");
  assert.equal(swimmer.sp, 0, "a tank in the ford when it floods drowns");
  assert.ok(flip.events.some((e) => e.type === "tank-hit" && e.cause === "drown" && e.target === swimmer.id));
  w.tanks.splice(w.tanks.indexOf(swimmer), 1);
  const drainedRoute = findPath(w.ctx.planner, south, north);
  assert.ok(drainedRoute && crossingX(drainedRoute, w.ctx.planner.nav) < -6, "the route crosses the drained channel");
  assert.equal(blocked(w, -5, 0), 1, "the deep middle reach keeps its bank against the drained bed");

  shoot(w, gun, -8, -5);
  run(w, 1);
  assert.equal(w.state.props[0].state, "drained", "a second shot does not shorten the clock");

  const walker = addTank(w, { id: 3, faction: "player", unit: "player", x: -24, y: -8, fx: 0, fy: 1 });
  let drainedFor = 1;
  const actions = () => w.tanks.map((t) => (t === walker ? { move: { x: 0, y: 127 }, aim: null } : null));
  for (let k = 0; k < Math.round(4 / DT); k += 1) step(w, actions());
  drainedFor += 4;
  assert.ok(walker.y > 2.5, `a tank drives across the drained bed (y = ${walker.y.toFixed(2)})`);
  walker.x = -26;
  walker.y = 0;
  walker.vx = 0;
  walker.vy = 0;
  walker.drive = 0;

  const left = [];
  for (;;) {
    const events = step(w);
    left.push({ state: w.state.props[0].state, wet: blocked(w, ...wet), level: level()[0], revision: w.state.worldRevision, events });
    if (w.state.props[0].state === "idle") break;
  }
  const filling = left.findIndex((r) => r.state === "filling");
  assert.equal(filling + 1, Math.round((T.hold - drainedFor) / DT), `the channel stays drained for ${T.hold} s`);
  assert.ok(left[filling].events.some((e) => e.type === "prop-triggered" && e.state === "filling"));
  assert.ok(left.slice(0, -1).every((r) => r.wet === 0 && r.revision === revision0 + 1), "the bed stays passable while the water comes back");
  const rising = left.slice(filling, -1);
  assert.equal(rising.length, Math.round(T.travel / DT), `the water takes ${T.travel} s to come back`);
  assert.ok(rising.every((r, k) => k === 0 || r.level > rising[k - 1].level), "the channel rises every step");
  const back = left.at(-1);
  assert.deepEqual({ wet: back.wet, level: back.level, revision: back.revision }, { wet: 1, level: 0, revision: revision0 + 2 });
  assert.ok(back.events.some((e) => e.type === "prop-settled" && e.state === "idle" && e.revision === revision0 + 2));
  assert.equal(walker.sp, 0, "a tank left in the bed when the water returns drowns");
  assert.ok(back.events.some((e) => e.type === "tank-hit" && e.cause === "drown" && e.target === walker.id));
  w.tanks.splice(w.tanks.indexOf(walker), 1);
  idle();
  assert.deepEqual(level(), [0, 0, 0]);

  shoot(w, gun, -8, -5);
  until(w, (ev) => ev.some((e) => e.type === "prop-triggered" && e.state === "draining"));
  assert.equal(w.state.props[0].state, "draining", "the wheel can be shot again once the water is back");
});

test("sluice state is plain data: a fresh context synced from a drained state has the same colliders, depths and nav", () => {
  const w = setup(sluiceYard());
  const gun = addTank(w, { id: 1, faction: "player", unit: "player", x: -14, y: -5, fx: 1, fy: 0 });
  shoot(w, gun, -8, -5);
  until(w, () => w.state.props[0].state === "drained", 4);
  const copy = JSON.parse(JSON.stringify(w.state));
  const ctx = createWorldProps(w.compiled);
  syncWorldProps(ctx, copy);
  assert.deepEqual([...ctx.planner.active], [...w.ctx.planner.active]);
  assert.deepEqual(ctx.arena.water.map((x) => x.depth), w.ctx.arena.water.map((x) => x.depth));
  assert.deepEqual([...ctx.planner.nav.blocked], [...w.ctx.planner.nav.blocked]);
  assert.deepEqual(waterLevels(ctx.arena, copy), waterLevels(w.ctx.arena, w.state));
});

function currentYard(flow) {
  return yard({ terrain: [water({ shape: polygon([[-31, -3], [31, -3], [31, 3], [-31, 3]]), depth: "ford", flow })] });
}

test("a tank standing in a ford with a flow drifts downstream, the player and the enemy alike; out of the water it stays put", () => {
  const w = setup(currentYard([0.8, 0]));
  const player = addTank(w, { id: 1, faction: "player", unit: "player", x: 0, y: 0 });
  const enemy = addTank(w, { id: 2, faction: "enemy", unit: "armor", x: -10, y: 1 });
  const dry = addTank(w, { id: 3, faction: "enemy", unit: "basic", x: 0, y: 10 });
  run(w, 2, w.tanks.map(() => null));
  assert.ok(Math.abs(player.x - 1.6) < 1e-9, `the player drifts 0.8 m/s (x = ${player.x})`);
  assert.ok(Math.abs(enemy.x - -8.4) < 1e-9, `a heavy enemy drifts the same (x = ${enemy.x})`);
  assert.equal(player.y, 0);
  assert.deepEqual([dry.x, dry.y], [0, 10], "a tank on dry ground does not move");
});

test("a tank driving across a ford with a flow lands downstream of its aim", () => {
  const cross = (flow) => {
    const w = setup(currentYard(flow));
    const t = addTank(w, { id: 1, faction: "player", unit: "player", x: 0, y: -6, fx: 0, fy: 1 });
    let inWater = 0;
    for (let k = 0; k < Math.round(3 / DT) && t.y < 6; k += 1) {
      if (t.y > -3 && t.y < 3) inWater += 1;
      step(w, [{ move: { x: 0, y: 127 }, aim: null }]);
    }
    return { x: t.x, y: t.y, inWater: inWater * DT, fx: t.fx };
  };
  const still = cross([0, 0]);
  const pushed = cross([1.2, 0]);
  assert.ok(Math.abs(still.x) < 1e-9, "without a flow the tank keeps its line");
  assert.ok(pushed.y >= 6 && pushed.fx === still.fx, "the hull keeps its heading");
  assert.ok(pushed.x > 0.9 * 1.2 * pushed.inWater && pushed.x < 1.1 * 1.2 * (pushed.inWater + DT), `it lands ${pushed.x.toFixed(2)} m downstream after ${pushed.inWater.toFixed(2)} s in the water`);
});

test("a drained ford carries nothing, and a ravine has no current", () => {
  const w = setup(yard({
    terrain: [water({ shape: polygon([[-31, -3], [0, -3], [0, 3], [-31, 3]]), depth: "ford", flow: [1, 0], name: "race" }), ravine({ shape: polygon([[10, -3], [31, -3], [31, 3], [10, 3]]) })],
    props: [sluice({ at: [-4, -8], drains: ["race"], gate: polyline([[-2, -3.1], [-2, 3.1]]) })],
  }));
  const gun = addTank(w, { id: 1, faction: "player", unit: "player", x: -10, y: -8, fx: 1, fy: 0 });
  shoot(w, gun, -4, -8);
  until(w, () => w.state.props[0].state === "drained", 4);
  assert.equal(w.ctx.arena.water[0].depth, "dry");
  assert.equal(blocked(w, -10, 0), 0, "a drained ford stays passable");
  const t = addTank(w, { id: 2, faction: "enemy", unit: "basic", x: -10, y: 0 });
  run(w, 1, w.tanks.map(() => null));
  assert.equal(t.x, -10, "no current in a drained bed");
});

test("canopy and fog conceal in both directions, block neither tanks nor shells and leave the world revision alone", () => {
  const w = setup(yard({
    cover: [canopy(circle(-12, 0, 3)), fogBank(polygon([[8, -4], [16, -4], [16, 4], [8, 4]]))],
  }));
  const planner = w.ctx.planner;
  const under = addTank(w, { id: 1, faction: "enemy", unit: "basic", x: -12, y: 0 });
  const inFog = addTank(w, { id: 2, faction: "enemy", unit: "basic", x: 12, y: 0 });
  const open = addTank(w, { id: 3, faction: "player", unit: "player", x: -2, y: 12 });
  const far = addTank(w, { id: 4, faction: "player", unit: "player", x: 0, y: -14 });
  for (const hidden of [under, inFog]) {
    assert.equal(canSee(planner, open, hidden), false, "the open tank cannot see into the cover");
    assert.equal(canSee(planner, hidden, open), false, "the hidden tank cannot see out");
    assert.equal(lineOfFire(planner, open.x, open.y, 0, hidden.x, hidden.y, 0), true, "cover does not stop a shell's line");
  }
  assert.equal(canSee(planner, open, far), true, "outside the cover both see");
  assert.equal(canSee(planner, under, inFog), false, "two hidden tanks do not see each other across open ground");
  assert.ok(findPath(planner, [-20, 0], [20, 0]).cells.map((i) => navCellCentre(planner.nav, i)).some(([x, y]) => x > 9 && x < 15 && Math.abs(y) < 3), "a route runs through the fog");
  const gun = addTank(w, { id: 5, faction: "player", unit: "player", x: 4, y: 0, fx: 1, fy: 0 });
  shoot(w, gun, inFog.x, inFog.y);
  const hit = until(w, (ev) => ev.some((e) => e.type === "tank-hit"), 2);
  assert.ok(hit.some((e) => e.type === "tank-hit" && e.target === inFog.id), "a shell flies into the fog and hits");
  assert.equal(w.state.worldRevision, 0);
});

test("a marked tree shot at its base falls across a ravine; a tank then crosses on it, and shells fly over the gap", () => {
  const w = setup(yard({
    terrain: [ravine({ shape: polygon([[-31, -2], [31, -2], [31, 2], [-31, 2]]) })],
    props: [tree({ at: [6, -3.4], falls: [[0, 1], [1, 0]], becomes: "bridge" })],
  }));
  const south = [6, -10];
  const north = [6, 10];
  assert.equal(findPath(w.ctx.planner, south, north), null, "nothing crosses the ravine");
  const gun = addTank(w, { id: 1, faction: "player", unit: "player", x: 6, y: -12, fx: 0, fy: 1 });
  const target = addTank(w, { id: 2, faction: "enemy", unit: "basic", x: -10, y: 8 });
  shoot(w, gun, -10, 8);
  const over = until(w, (ev) => ev.some((e) => e.type === "tank-hit"), 3);
  assert.ok(over.some((e) => e.type === "tank-hit" && e.target === target.id), "a shell flies over the ravine");
  w.tanks.splice(w.tanks.indexOf(target), 1);
  shoot(w, gun, 6, -3.4);
  until(w, (ev) => ev.some((e) => e.type === "prop-settled" && e.kind === "topple"), 3);
  assert.equal(w.state.props[0].state, "fallen");
  assert.equal(w.state.props[0].dir, 0, "it falls along the authored direction nearest the shot");
  const route = findPath(w.ctx.planner, south, north);
  assert.ok(route, "the fallen tree bridges the ravine");
  assert.ok(route.points.filter(([, y]) => y > -2 && y < 2).every(([x]) => Math.abs(x - 6) < PROPS.topple.deckWidth / 2));
  gun.x = 6;
  gun.y = -8;
  run(w, 3, [{ move: { x: 0, y: 127 }, aim: null }]);
  assert.ok(gun.y > 3 && gun.sp > 0, `the tank crosses on the trunk (y = ${gun.y.toFixed(2)})`);
});

test("a marked tree felled across a trail blocks it and its sightline; the enemy then routes around", () => {
  const w = setup(yard({
    solids: [
      block({ material: "rock", height: "full", shape: box(0, 8, 24, 12) }),
      block({ material: "rock", height: "full", shape: box(0, -8, 24, 12) }),
    ],
    props: [tree({ at: [0, 1.4], falls: [[0, -1]], becomes: "wall" })],
  }));
  const west = [-20, 0];
  const east = [20, 0];
  const before = findPath(w.ctx.planner, west, east);
  assert.ok(before.points.every(([, y]) => Math.abs(y) < 3), "the trail is the short way");
  assert.equal(lineOfSight(w.ctx.planner, -10, -1, 0, 10, -1, 0), true, "the trail is open beside it");
  const gun = addTank(w, { id: 1, faction: "player", unit: "player", x: 0, y: 6, fx: 0, fy: -1 });
  gun.y = 1.4 + 0.95 + 0.8 + 0.05;
  shoot(w, gun, 0, 1.4);
  until(w, (ev) => ev.some((e) => e.type === "prop-settled" && e.kind === "topple"), 3);
  w.tanks.length = 0;
  assert.equal(lineOfSight(w.ctx.planner, -10, -1, 0, 10, -1, 0), false, "the fallen trunk closes the trail's sightline");
  const after = findPath(w.ctx.planner, west, east);
  assert.ok(after, "the enemy still has a route");
  assert.ok(after.points.some(([, y]) => Math.abs(y) > 14), "it goes round the rocks");
  const scout = addTank(w, { id: 2, faction: "enemy", unit: "fast", x: -8, y: 0, fx: 1, fy: 0 });
  run(w, 3, [{ move: { x: 127, y: 0 }, aim: null }]);
  assert.ok(scout.x < -0.5, `a tank driving down the trail is stopped by the trunk (x = ${scout.x.toFixed(2)})`);
});
