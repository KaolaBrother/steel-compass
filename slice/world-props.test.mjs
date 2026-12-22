import assert from "node:assert/strict";
import test from "node:test";

import { compileArena, navCellIndex } from "./arena/compile.mjs";
import { ammoDump, arena, awning, barrel, barrier, bridge, canopy, circle, emplacement, plateau, polygon, polyline, tower, topple, wall, water } from "./arena/spec.mjs";
import { PROVING_GROUND } from "./arenas/proving-ground.mjs";
import { armTank, createShellState, fireShell, stepShells } from "./ballistics.mjs";
import { createTank, stepTanks } from "./kinematics.mjs";
import { findPath, lineOfFire, lineOfSight } from "./nav.mjs";
import { BURN, GUNS, MASONRY, PROPS, SIM, TANK, UNITS } from "./tuning.mjs";
import { createWorldProps, createWorldPropsState, stepWorldProps, syncWorldProps } from "./world-props.mjs";

const DT = SIM.dt;

function yard({ terrain = [], solids = [], props = [], cover = [] } = {}) {
  return arena({
    level: 1,
    name: "toy yard",
    biome: "courtyard",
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

const CANAL = water({ shape: polygon([[-31, -2], [31, -2], [31, 2], [-31, 2]]), depth: "deep" });

function setup(spec, seed = 1) {
  const compiled = compileArena(spec);
  const ctx = createWorldProps(compiled);
  const state = createWorldPropsState(ctx, { seed });
  return { compiled, ctx, state, shells: createShellState(), tanks: [], log: [], nav0: ctx.planner.revision };
}

function addTank(w, { id, faction = "enemy", unit = "basic", x, y, fx = 0, fy = 1 }) {
  const t = armTank(createTank(w.ctx.world, { id, faction, hull: UNITS[unit].hull, x, y, fx, fy }), unit);
  w.tanks.push(t);
  return t;
}

function shoot(w, shooter, tx, ty, opts = {}) {
  const events = [];
  return fireShell(w.shells, shooter, events, { dx: tx - shooter.x, dy: ty - shooter.y, ...opts });
}

function step(w, actions = null) {
  const events = [];
  const before = w.state.worldRevision;
  const navBefore = w.ctx.planner.revision;
  const at = w.state.step * DT;
  if (actions) stepTanks(w.ctx.world, w.tanks, actions);
  stepShells(w.ctx.ballistics, w.shells, w.tanks, events, { at, active: w.ctx.isActive });
  stepWorldProps(w.ctx, w.state, w.tanks, w.shells, events, { road: w.road ?? null });
  const bumps = events.filter((e) => e.revision !== undefined && e.revision !== null);
  assert.equal(w.state.worldRevision - before, bumps.length, "one worldRevision bump per world-mutation event");
  assert.equal(w.ctx.planner.revision - navBefore, bumps.length, "one nav refresh per collider transition");
  bumps.forEach((e, k) => assert.equal(e.revision, before + k + 1, `${e.type} carries the next revision`));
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

function propState(w, id) {
  return w.state.props[id].state;
}

function shooter(w, id, x, y, faction = "player") {
  return addTank(w, { id, faction, unit: "player", x, y, fx: 1, fy: 0 });
}

function chunkAt(compiled, x, y) {
  return compiled.chunks.find((c) => {
    const [ax, ay] = c.a;
    const [bx, by] = c.b;
    const t = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2);
    return t >= 0 && t <= 1 && Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y) < 0.01;
  });
}

test("a masonry chunk goes whole → cracked → rubble → cleared; rubble blocks tanks and same-tier shells and passes a shell of higher origin", () => {
  const w = setup(yard({
    terrain: [plateau({ tier: 1, shape: polygon([[14, -21], [29, -21], [29, 21], [14, 21]]) })],
    solids: [wall({ material: "masonry", height: "full", path: polyline([[0, -6], [0, 6]]) })],
  }));
  const chunk = chunkAt(w.compiled, 0, 1);
  const c = w.state.chunks[chunk.id];
  const high = shooter(w, 1, 18, 1);
  const low = shooter(w, 2, -8, 1, "enemy");
  high.tier = 1;
  high.h = 1.2;
  assert.deepEqual(MASONRY.hits, { whole: 1, cracked: 1, rubble: 1 });

  const s1 = shoot(w, high, 0, 1);
  const e1 = until(w, (ev) => ev.some((e) => e.shell === s1.id && e.type === "wall-hit"));
  assert.equal(e1.find((e) => e.type === "wall-hit").chunk, chunk.id, "a whole chunk stops a shell of higher origin");
  assert.equal(c.state, "cracked");
  const cracked = e1.find((e) => e.type === "chunk-cracked");
  assert.equal(cracked.chunk, chunk.id);
  assert.equal(cracked.revision, null, "cracking changes no collider");
  assert.equal(w.state.worldRevision, 0);

  shoot(w, low, 0, 1);
  const e2 = until(w, (ev) => ev.some((e) => e.type === "chunk-collapsed"));
  assert.equal(c.state, "rubble");
  assert.equal(e2.find((e) => e.type === "chunk-collapsed").revision, 1);
  assert.equal(w.ctx.arena.solids[chunk.solid].height, "low");
  assert.equal(w.compiled.solids[chunk.solid].height, "full", "the compiled arena is never written");

  const s3 = shoot(w, high, 0, 1);
  const passed = run(w, 1.2);
  assert.ok(!passed.some((e) => e.type === "wall-hit" && e.chunk === chunk.id), "rubble passes a shell of higher origin");
  assert.ok(passed.some((e) => e.shell === s3.id && e.type === "tank-hit" && e.target === low.id), "the high shell flies on to the tank behind the rubble");
  assert.equal(c.state, "rubble");

  const nav = w.ctx.planner.nav;
  assert.equal(nav.blocked[navCellIndex(nav, 0, 1)], 1, "rubble still blocks the nav cell");
  assert.ok(nav.chunk[navCellIndex(nav, 0, 1)] > 0, "rubble stays breachable masonry");
  const ram = addTank(w, { id: 3, faction: "enemy", unit: "player", x: -2.4, y: 1, fx: 1, fy: 0 });
  run(w, 1.5, w.tanks.map((t) => (t === ram ? { move: { x: 127, y: 0 }, aim: null } : null)));
  assert.ok(ram.x < -(0.3 + TANK.radius) + 0.01, `rubble blocks a tank (x = ${ram.x})`);
  const blocked = findPath(w.ctx.planner, [-3, 1], [3, 1]);

  const s4 = shoot(w, low, 0, 1);
  const e4 = until(w, (ev) => ev.some((e) => e.shell === s4.id && e.type === "wall-hit"));
  assert.equal(e4.find((e) => e.type === "wall-hit").chunk, chunk.id, "rubble stops a same-tier shell");
  assert.equal(c.state, "cleared");
  assert.equal(e4.find((e) => e.type === "chunk-cleared").revision, 2);
  assert.equal(w.ctx.isActive(chunk.solid), false);
  const twin = chunkAt(w.compiled, 0, -1);
  for (let k = 0; k < 3; k += 1) {
    shoot(w, low, 0, -1);
    until(w, (ev) => ev.some((e) => e.type === "wall-hit" && e.chunk === twin.id));
  }
  assert.equal(w.state.chunks[twin.id].state, "cleared");
  assert.equal(nav.blocked[navCellIndex(nav, 0, 0)], 0, "two cleared chunks open a tank-wide gap");
  const open = findPath(w.ctx.planner, [-3, 1], [3, 1]);
  assert.ok(open.cost < blocked.cost - 5, `${blocked.cost} → ${open.cost}`);
});

test("five chained fuel barrels finish in 0.48 s within one step and each leaves fire for 4 s", () => {
  const xs = [-20, -17.5, -15, -12.5, -10];
  const w = setup(yard({ props: xs.map((x) => barrel(x, 16)) }));
  assert.equal(PROPS.barrel.chain * 4, 0.48);
  const gun = shooter(w, 1, -28, 16);
  shoot(w, gun, -20, 16);
  const blasts = new Map();
  const fires = new Map();
  const events = run(w, 6);
  for (const e of events) {
    if (e.type === "prop-settled" && e.kind === "barrel") blasts.set(e.prop, e.at);
    if (e.type === "fire-started") fires.set(e.fire, e);
  }
  assert.equal(blasts.size, 5);
  for (let k = 1; k < 5; k += 1) assert.ok(blasts.get(k) > blasts.get(k - 1), "the chain runs along the row");
  const span = blasts.get(4) - blasts.get(0);
  assert.ok(span >= 0.48 - 1e-9 && span <= 0.48 + DT + 1e-9, `chain of five took ${span} s`);
  for (const id of xs.keys()) assert.equal(propState(w, id), "spent");
  assert.equal(fires.size, 5);
  for (const f of fires.values()) {
    assert.ok(Math.abs(f.until - f.at - BURN.time) <= DT + 1e-9, "fire lasts BURN.time");
    const end = events.find((e) => e.type === "fire-ended" && e.fire === f.fire);
    assert.ok(end && Math.abs(end.at - f.until) <= DT + 1e-9, "fire ends at its time");
  }
  assert.equal(w.state.fires.length, 0);
});

test("a barrel goes idle → fused → spent, its blast hurts tanks and its fire burns a tank standing in it", () => {
  const w = setup(yard({ props: [barrel(0, 0), barrel(2.5, 0)] }));
  const gun = shooter(w, 1, -12, 0);
  const boss = addTank(w, { id: 2, faction: "enemy", unit: "boss", x: 0, y: 1.6 });
  const basic = addTank(w, { id: 3, faction: "enemy", unit: "basic", x: 2.5, y: -1.5 });
  assert.equal(propState(w, 0), "idle");
  shoot(w, gun, 0, 0);
  until(w, (ev) => ev.some((e) => e.type === "prop-settled" && e.prop === 0));
  assert.equal(propState(w, 0), "spent");
  assert.equal(propState(w, 1), "fused", "the neighbour is fused");
  assert.equal(w.ctx.isActive(w.compiled.props[0].solids[0]), false);
  until(w, (ev) => ev.some((e) => e.type === "prop-settled" && e.prop === 1));
  assert.equal(propState(w, 1), "spent");
  assert.equal(basic.sp, 0, "the second blast destroys a light tank in its inner ring");
  run(w, 5);
  const burns = w.log.filter((e) => e.type === "tank-hit" && e.cause === "fire" && e.target === boss.id && e.owner === "fire:1");
  assert.equal(burns.length, BURN.time / BURN.interval);
  assert.equal(boss.sp, UNITS.boss.sp - burns.length * BURN.damage - w.log.filter((e) => e.type === "tank-hit" && e.target === boss.id && e.owner === "fire:2").length * BURN.damage);
});

function addFire(w, x, y) {
  const at = w.state.step * DT;
  const fire = { id: w.state.nextFire, x, y, radius: BURN.radius, until: at + BURN.time, tick: at };
  w.state.nextFire += 1;
  w.state.fires.push(fire);
  return fire;
}

test("fire on an awning burns it away, opens sight both ways and bumps the navigation and sight revisions", () => {
  const cloth = polygon([[-1.2, -1], [1.2, -1], [1.2, 1], [-1.2, 1]]);
  const w = setup(yard({ cover: [awning(cloth)] }));
  const navCells = [...w.ctx.planner.nav.blocked];
  assert.equal(lineOfSight(w.ctx.planner, -4, 0, 0, 4, 0, 0), false);
  assert.equal(lineOfSight(w.ctx.planner, 4, 0, 0, -4, 0, 0), false);
  assert.equal(lineOfFire(w.ctx.planner, -4, 0, 0, 4, 0, 0), true, "concealment is not hard cover");

  addFire(w, 0, 0);
  const first = step(w);
  assert.ok(first.some((e) => e.type === "cover-triggered" && e.cover === 0 && e.state === "burning"));
  assert.equal(w.state.cover[0].state, "burning");
  assert.equal(lineOfSight(w.ctx.planner, -4, 0, 0, 4, 0, 0), false, "the burning cloth still conceals");
  const nav0 = w.ctx.planner.revision;
  const world0 = w.state.worldRevision;
  const sight0 = w.state.sightRevision;

  const events = run(w, BURN.awning.time + 0.2);
  const settled = events.find((e) => e.type === "cover-settled" && e.cover === 0);
  assert.ok(settled, "the awning reaches its end state");
  assert.equal(settled.state, "burned");
  assert.equal(settled.revision, world0 + 1);
  assert.equal(settled.sightRevision, sight0 + 1);
  assert.equal(w.ctx.planner.revision, nav0 + 1, "the navigation revision changes");
  assert.equal(w.state.sightRevision, sight0 + 1, "the sight revision changes");
  assert.deepEqual([...w.ctx.planner.nav.blocked], navCells, "concealment never becomes a navigation collider");
  assert.equal(w.ctx.arena.cover[0].active, 0);
  assert.equal(w.compiled.cover[0].active, undefined, "the compiled arena is never written");
  assert.equal(lineOfSight(w.ctx.planner, -4, 0, 0, 4, 0, 0), true);
  assert.equal(lineOfSight(w.ctx.planner, 4, 0, 0, -4, 0, 0), true);
  assert.equal(lineOfFire(w.ctx.planner, -4, 0, 0, 4, 0, 0), true);

  const copy = JSON.parse(JSON.stringify(w.state));
  const fresh = createWorldProps(w.compiled);
  syncWorldProps(fresh, copy);
  assert.equal(fresh.arena.cover[0].active, 0);
  assert.equal(lineOfSight(fresh.planner, -4, 0, 0, 4, 0, 0), true, "a synced world keeps the awning burned away");
});

test("a barrel blast leaves the fire that ignites a market awning", () => {
  const cloth = polygon([[-1.2, -1], [1.2, -1], [1.2, 1], [-1.2, 1]]);
  const w = setup(yard({ props: [barrel(0, 0)], cover: [awning(cloth)] }));
  const gun = shooter(w, 1, -8, 0);
  shoot(w, gun, 0, 0);
  const events = run(w, BURN.time + BURN.awning.time + 1);
  assert.ok(events.some((e) => e.type === "prop-settled" && e.kind === "barrel" && e.state === "spent"));
  assert.ok(events.some((e) => e.type === "fire-started" && e.prop === 0));
  assert.ok(events.some((e) => e.type === "cover-triggered" && e.cover === 0));
  assert.ok(events.some((e) => e.type === "cover-settled" && e.cover === 0 && e.state === "burned"));
  assert.equal(lineOfSight(w.ctx.planner, -4, 0, 0, 4, 0, 0), true);
});

test("fire beside an awning catches inside the authored reach and a canopy does not burn", () => {
  const cloth = polygon([[-1.2, -1], [1.2, -1], [1.2, 1], [-1.2, 1]]);
  const probe = (offset) => {
    const w = setup(yard({ cover: [awning(cloth), canopy(circle(0, 1 + BURN.radius + offset, 0.4))] }));
    addFire(w, 0, 1 + BURN.radius + offset);
    const events = run(w, BURN.time + 0.2);
    return { caught: events.some((e) => e.type === "cover-triggered" && e.cover === 0), canopy: w.state.cover[1].state };
  };
  assert.deepEqual(probe(BURN.awning.beside / 2), { caught: true, canopy: "intact" });
  assert.deepEqual(probe(BURN.awning.beside + 0.2), { caught: false, canopy: "intact" });
});

test("an ammo dump goes intact → damaged → spent and cooks off six seeded shells that ricochet; the same seed repeats them", () => {
  const play = (seed) => {
    const w = setup(yard({ props: [ammoDump(0, 0)] }), seed);
    const gun = shooter(w, 1, -12, 0);
    shoot(w, gun, 0, 0);
    until(w, (ev) => ev.some((e) => e.type === "prop-triggered"));
    assert.equal(propState(w, 0), "damaged");
    assert.equal(w.state.worldRevision, 0, "a damaged dump changes no collider");
    shoot(w, gun, 0, 0);
    const blast = until(w, (ev) => ev.some((e) => e.type === "prop-settled"));
    assert.equal(propState(w, 0), "spent");
    const cook = blast.filter((e) => e.type === "shot-fired" && e.owner === "prop:0");
    assert.equal(cook.length, PROPS.ammoDump.cookOff.shells);
    for (const s of w.shells.shells.filter((s) => s.owner === "prop:0")) {
      assert.equal(s.bounces, PROPS.ammoDump.cookOff.bounces);
      assert.equal(s.faction, "neutral");
    }
    run(w, 3);
    return { headings: cook.map((e) => [e.heading.x, e.heading.y]), log: JSON.stringify(w.log), rng: w.state.rng };
  };
  const a = play(7);
  const b = play(7);
  const c = play(8);
  assert.deepEqual(a.headings, b.headings);
  assert.equal(a.log, b.log, "the whole event stream repeats under one seed");
  assert.notDeepEqual(a.headings, c.headings, "another seed cooks off elsewhere");
  assert.ok(JSON.parse(a.log).some((e) => e.type === "shell-ricochet" || e.type === "wall-hit"), "cook-off shells meet the yard");
});

test("a toppled tower crushes a tank in its footprint and afterwards collides and routes as its low-cover shape", () => {
  const w = setup(PROVING_GROUND);
  const id = w.compiled.props.findIndex((p) => p.kind === "topple");
  const p = w.compiled.props[id];
  const [fx, fy] = p.falls[0].map((v) => v / Math.hypot(...p.falls[0]));
  const victim = addTank(w, { id: 2, faction: "enemy", unit: "armor", x: p.at[0] + fx * 4, y: p.at[1] + fy * 4 });
  const gun = shooter(w, 1, 4, -20);
  const probe = [p.at[0] + fx * 4 + fy * 3, p.at[1] + fy * 4 - fx * 3];
  const other = [p.at[0] + fx * 4 - fy * 3, p.at[1] + fy * 4 + fx * 3];
  const before = findPath(w.ctx.planner, probe, other);
  shoot(w, gun, p.at[0], p.at[1]);
  const trig = until(w, (ev) => ev.some((e) => e.type === "prop-triggered" && e.prop === id));
  assert.equal(propState(w, id), "creaking");
  assert.equal(w.state.props[id].dir, 0, "it falls along the authored direction nearest the shot");
  const t0 = trig[0].at;
  const fell = until(w, (ev) => ev.some((e) => e.type === "prop-settled" && e.prop === id));
  const settledAt = fell.find((e) => e.type === "prop-settled").at;
  assert.ok(Math.abs(settledAt - t0 - PROPS.topple.creak) <= DT + 1e-9, "it creaks for 1 s");
  assert.equal(propState(w, id), "fallen");
  assert.equal(victim.sp, 0);
  assert.ok(fell.some((e) => e.type === "tank-hit" && e.cause === "crush" && e.target === victim.id));
  assert.ok(fell.some((e) => e.type === "tank-destroyed" && e.target === victim.id));
  assert.equal(w.ctx.isActive(p.solids[0]), false, "the standing base is gone");
  const fallen = w.ctx.topples[id].fallen[0].solids;
  assert.ok(fallen.every((s) => w.ctx.isActive(s)));
  assert.ok(fallen.every((s) => w.ctx.arena.solids[s].height === "low"));
  assert.ok(w.ctx.topples[id].fallen[1].solids.every((s) => !w.ctx.isActive(s)));

  const ram = addTank(w, { id: 3, faction: "player", unit: "player", x: probe[0], y: probe[1], fx: -fy, fy: fx });
  run(w, 2, w.tanks.map((t) => (t === ram ? { move: { x: -fy * 127, y: fx * 127 }, aim: null } : null)));
  const side = (ram.x - p.at[0]) * fy - (ram.y - p.at[1]) * fx;
  assert.ok(side >= PROPS.topple.lowRadius + TANK.radius - 0.01, `the fallen tower blocks a tank (${side})`);

  const after = findPath(w.ctx.planner, probe, other);
  assert.ok(after.cost > before.cost + 2, `the route goes round the fallen tower: ${before.cost} → ${after.cost}`);
  const nav = w.ctx.planner.nav;
  for (const cell of after.cells) {
    const cx = nav.origin[0] + ((cell % nav.columns) + 0.5) * nav.cell;
    const cy = nav.origin[1] + (Math.floor(cell / nav.columns) + 0.5) * nav.cell;
    const along = (cx - p.at[0]) * fx + (cy - p.at[1]) * fy;
    const off = Math.abs((cx - p.at[0]) * fy - (cy - p.at[1]) * fx);
    if (along > 0.5 && along < PROPS.topple.length.tower - 0.5) assert.ok(off >= PROPS.topple.lowRadius + TANK.radius - 0.75, `cell ${cell} cuts the tower`);
  }
});

test("a topple that becomes a wall stops a same-tier shell and one of higher origin", () => {
  const w = setup(yard({
    terrain: [plateau({ tier: 1, shape: polygon([[14, -21], [29, -21], [29, 21], [14, 21]]) })],
    props: [topple({ form: "chimney", at: [4, -8], falls: [[0, 1]], becomes: "wall" })],
  }));
  const gun = shooter(w, 1, -6, -8);
  shoot(w, gun, 4, -8);
  until(w, (ev) => ev.some((e) => e.type === "prop-settled"), 3);
  const fallen = w.ctx.topples[0].fallen[0].solids;
  assert.equal(w.ctx.arena.solids[fallen[0]].height, "full");
  const flat = shoot(w, gun, 4, -4);
  const stop = until(w, (ev) => ev.some((e) => e.shell === flat.id && e.type === "wall-hit"));
  assert.equal(stop.find((e) => e.type === "wall-hit").solid, fallen[0]);
  const high = shooter(w, 2, 18, -6);
  high.tier = 1;
  high.h = 1.2;
  const s = shoot(w, high, 0, -6);
  const hit = until(w, (ev) => ev.some((e) => e.shell === s.id && e.type === "wall-hit"));
  assert.equal(hit.find((e) => e.type === "wall-hit").solid, fallen[0]);
});

test("a destroyed bridge takes the tank standing on it and removes the route; a tower that becomes a bridge restores it", () => {
  const w = setup(yard({
    terrain: [CANAL],
    props: [bridge({ from: [0, -5], to: [0, 5], width: 4.4 }), tower({ at: [10, -4], falls: [[0, 1]], becomes: "bridge" })],
  }));
  const south = [0, -10];
  const north = [0, 10];
  assert.ok(findPath(w.ctx.planner, south, north), "the bridge carries the route");
  const rider = addTank(w, { id: 2, faction: "enemy", unit: "armor", x: 0, y: 0 });
  const gun = shooter(w, 1, -8, -4);
  assert.equal(propState(w, 0), "intact");
  const hits = PROPS.bridge.sp / GUNS.cannon.damage;
  for (let k = 0; k < hits - 1; k += 1) {
    shoot(w, gun, -2.2, -4);
    until(w, (ev) => ev.some((e) => e.type === "wall-hit"));
  }
  assert.equal(w.state.props[0].sp, GUNS.cannon.damage);
  assert.equal(propState(w, 0), "intact");
  shoot(w, gun, -2.2, -4);
  const down = until(w, (ev) => ev.some((e) => e.type === "prop-settled"));
  assert.equal(propState(w, 0), "destroyed");
  assert.equal(rider.sp, 0, "the bridge takes the tank on it");
  assert.ok(down.some((e) => e.type === "tank-hit" && e.cause === "fall" && e.target === rider.id));
  assert.equal(findPath(w.ctx.planner, south, north), null, "no route crosses the canal");
  const nav = w.ctx.planner.nav;
  assert.equal(nav.blocked[navCellIndex(nav, 0, 0)], 1, "the deck is deep water again");

  const swimmer = addTank(w, { id: 3, faction: "player", unit: "player", x: 0, y: -3.6, fx: 0, fy: 1 });
  run(w, 2, w.tanks.map((t) => (t === swimmer ? { move: { x: 0, y: 127 }, aim: null } : null)));
  assert.ok(swimmer.y < -2, `the restored bank stops a tank (y = ${swimmer.y})`);

  shoot(w, gun, 10, -4);
  until(w, (ev) => ev.some((e) => e.type === "prop-settled" && e.prop === 1), 3);
  assert.equal(propState(w, 1), "fallen");
  const route = findPath(w.ctx.planner, south, north);
  assert.ok(route, "the fallen tower bridges the canal");
  const crossing = route.points.filter(([, y]) => y > -2 && y < 2);
  assert.ok(crossing.every(([x]) => Math.abs(x - 10) < PROPS.topple.deckWidth / 2), "the route crosses on the fallen tower");
  assert.equal(nav.blocked[navCellIndex(nav, 10, 0)], 0);
});

test("a falling bridge takes a hardened tank, and a rider that cannot be hurt ends on the bank and drives on", () => {
  const w = setup(yard({ terrain: [CANAL], props: [bridge({ from: [0, -5], to: [0, 5], width: 4.4 })] }));
  const tough = addTank(w, { id: 2, faction: "enemy", unit: "armor", x: 0, y: 1.6 });
  tough.tough = 3;
  const rider = addTank(w, { id: 0, faction: "player", unit: "player", x: 0, y: -1.2, fx: 0, fy: -1 });
  rider.invincible = 9;
  const gun = shooter(w, 1, -8, -4);
  for (let k = 0; k < PROPS.bridge.sp / GUNS.cannon.damage; k += 1) {
    shoot(w, gun, -2.2, -4);
    until(w, (ev) => ev.some((e) => e.type === "wall-hit"));
  }
  assert.equal(propState(w, 0), "destroyed");
  assert.equal(tough.sp, 0);
  assert.ok(rider.sp > 0);
  assert.ok(rider.y < -5, `the rider stands on the near bank (y = ${rider.y})`);
  const y = rider.y;
  run(w, 1, w.tanks.map((t) => (t === rider ? { move: { x: 0, y: -127 }, aim: null } : null)));
  assert.ok(rider.y < y - 1, "and drives on");
});

test("a bridge on the escort's remaining road takes no damage; once the road has passed it, it can fall", () => {
  const w = setup(yard({ terrain: [CANAL], props: [bridge({ from: [0, -5], to: [0, 5], width: 4.4 })] }));
  w.road = { path: [[0, -12], [0, 8], [12, 8]], leg: 0 };
  const gun = shooter(w, 1, -8, -4);
  const hits = PROPS.bridge.sp / GUNS.cannon.damage;
  for (let k = 0; k < hits + 1; k += 1) {
    shoot(w, gun, -2.2, -4);
    until(w, (ev) => ev.some((e) => e.type === "wall-hit"));
  }
  assert.equal(propState(w, 0), "intact", "the convoy's bridge holds");
  assert.equal(w.state.props[0].sp, PROPS.bridge.sp);
  assert.ok(findPath(w.ctx.planner, [0, -10], [0, 10]), "the road still crosses the canal");
  w.road.leg = 1;
  for (let k = 0; k < hits; k += 1) {
    shoot(w, gun, -2.2, -4);
    until(w, (ev) => ev.some((e) => e.type === "wall-hit"));
  }
  assert.equal(propState(w, 0), "destroyed", "a bridge behind the convoy falls as before");
});

test("a drawbridge goes lowered → raising → raised → lowering → lowered and takes what stands on it when it rises", () => {
  const w = setup(yard({ terrain: [CANAL], props: [bridge({ from: [0, -5], to: [0, 5], width: 4.4, drawbridge: true })] }));
  const south = [0, -10];
  const north = [0, 10];
  const gun = shooter(w, 1, -8, -4);
  const rider = addTank(w, { id: 2, faction: "enemy", unit: "basic", x: 0, y: 0 });
  assert.equal(propState(w, 0), "lowered");
  const leaf = w.ctx.parts.findIndex((p) => p?.part === "leaf");
  assert.equal(w.ctx.isActive(leaf), false);
  shoot(w, gun, -2.2, -4);
  const start = until(w, (ev) => ev.some((e) => e.type === "prop-triggered"));
  assert.equal(propState(w, 0), "raising");
  assert.ok(findPath(w.ctx.planner, south, north), "a rising bridge still carries the route");
  const up = until(w, (ev) => ev.some((e) => e.type === "prop-settled"), 3);
  assert.ok(Math.abs(up[0].at - start[0].at - PROPS.bridge.travel) <= DT + 1e-9);
  assert.equal(propState(w, 0), "raised");
  assert.equal(rider.sp, 0);
  assert.equal(findPath(w.ctx.planner, south, north), null);
  assert.equal(w.ctx.isActive(leaf), true);

  const lever = shooter(w, 3, 0, -12);
  shoot(w, lever, 0, -5);
  until(w, (ev) => ev.some((e) => e.type === "prop-triggered"));
  assert.equal(propState(w, 0), "lowering");
  until(w, (ev) => ev.some((e) => e.type === "prop-settled"), 3);
  assert.equal(propState(w, 0), "lowered");
  assert.ok(findPath(w.ctx.planner, south, north));
  assert.equal(w.ctx.isActive(leaf), false);
});

test("a switch gate goes closed → open → closing → closed and waits for a tank in the doorway", () => {
  const w = setup(yard({ props: [barrier({ path: polyline([[-4, -4], [-4, 4]]), trigger: "switch", at: [-8, 6] })] }));
  const gun = shooter(w, 1, -16, 6);
  const body = w.compiled.props[0].solids;
  assert.equal(propState(w, 0), "closed");
  assert.equal(findPath(w.ctx.planner, [-8, 0], [0, 0]).cost > 12, true, "the closed gate sends the route round");
  shoot(w, gun, -8, 6);
  until(w, (ev) => ev.some((e) => e.type === "prop-settled"));
  assert.equal(propState(w, 0), "open");
  assert.ok(body.every((s) => !w.ctx.isActive(s)));
  assert.ok(findPath(w.ctx.planner, [-8, 0], [0, 0]).cost < 10);
  const door = addTank(w, { id: 2, faction: "player", unit: "player", x: -4, y: 0 });
  shoot(w, gun, -8, 6);
  until(w, (ev) => ev.some((e) => e.type === "prop-triggered"));
  assert.equal(propState(w, 0), "closing");
  run(w, 1);
  assert.equal(propState(w, 0), "closing", "a tank in the doorway holds the gate");
  door.x = -9;
  door.y = -8;
  until(w, (ev) => ev.some((e) => e.type === "prop-settled"));
  assert.equal(propState(w, 0), "closed");
  assert.ok(body.every((s) => w.ctx.isActive(s)));
});

test("a pressure plate holds its gate open while a tank stands on it, and a timer gate cycles on its period", () => {
  const w = setup(yard({
    props: [
      barrier({ path: polyline([[-4, -4], [-4, 4]]), trigger: "plate", at: [-10, 8] }),
      barrier({ path: polyline([[10, -4], [10, 4]]), trigger: "timer", period: 2, open: true }),
    ],
  }));
  assert.equal(propState(w, 0), "closed");
  assert.equal(propState(w, 1), "open");
  assert.ok(w.compiled.props[1].solids.every((s) => !w.ctx.isActive(s)), "an authored open gate starts without colliders");
  const t = addTank(w, { id: 1, faction: "enemy", unit: "basic", x: -10, y: 8 });
  step(w);
  assert.equal(propState(w, 0), "open");
  run(w, 1);
  assert.equal(propState(w, 0), "open");
  t.x = 0;
  t.y = 15;
  const shut = step(w);
  assert.deepEqual(shut.filter((e) => e.prop === 0).map((e) => `${e.type}:${e.state}`), ["prop-triggered:closing", "prop-settled:closed"], "a clear doorway closes at once");
  assert.equal(propState(w, 0), "closed");

  const flips = [];
  const w2 = setup(yard({ props: [barrier({ path: polyline([[10, -4], [10, 4]]), trigger: "timer", period: 2 })] }));
  for (const e of run(w2, 6.5)) if (e.type === "prop-settled") flips.push([e.state, Math.round(e.at * 100) / 100]);
  assert.deepEqual(flips, [["open", 2], ["closed", 4], ["open", 6]]);
});

test("an emplacement fires only inside its 120° arc, shrugs off front hits, is captured by holding its pad and is destroyed from the side", () => {
  const w = setup(yard({ props: [emplacement({ at: [0, 0], facing: [0, -1], capture: true })] }));
  const front = addTank(w, { id: 1, faction: "player", unit: "player", x: 0, y: -12, fx: 0, fy: 1 });
  const behind = addTank(w, { id: 2, faction: "player", unit: "player", x: 0, y: 12 });
  front.invincible = Infinity;
  const fired = run(w, 2).filter((e) => e.type === "shot-fired" && e.owner === "prop:0");
  assert.ok(fired.length >= 1);
  for (const e of fired) assert.ok(e.heading.y < -0.99, "it aims at the tank in its arc");
  const s = w.state.props[0];
  assert.equal(s.faction, "enemy");

  front.x = -12;
  front.y = -12;
  const shell = shoot(w, front, 0, 0);
  until(w, (ev) => ev.some((e) => e.shell === shell.id && e.type === "wall-hit"));
  assert.equal(s.sp, PROPS.emplacement.sp, "a front hit does nothing");

  behind.x = 0;
  behind.y = 3.5;
  front.x = 30;
  front.y = 30;
  front.sp = 0;
  const held = w.state.step * DT;
  const cap = until(w, (ev) => ev.some((e) => e.type === "prop-triggered" && e.captured), 4);
  const took = cap.find((e) => e.captured).at - held;
  assert.ok(Math.abs(took - PROPS.emplacement.capture) <= DT + 1e-9, `holding the pad took ${took} s`);
  assert.equal(s.faction, "player");
  assert.equal(s.state, "active");
  const foe = addTank(w, { id: 3, faction: "enemy", unit: "boss", x: 8, y: -10 });
  foe.invincible = Infinity;
  const shots = run(w, 3).filter((e) => e.type === "shot-fired" && e.owner === "prop:0");
  assert.ok(shots.length >= 1 && shots.every((e) => e.source === "player"), "the captured gun turns on the enemy");

  const flank = shooter(w, 4, 12, 0, "enemy");
  const need = PROPS.emplacement.sp / GUNS.cannon.damage;
  for (let k = 0; k < need; k += 1) {
    shoot(w, flank, 0, 0);
    until(w, (ev) => ev.some((e) => e.type === "wall-hit" && e.prop === 0));
  }
  assert.equal(s.state, "destroyed");
  assert.equal(w.ctx.arena.solids[w.compiled.props[0].solids[0]].height, "low", "the wreck is low cover");
  assert.equal(run(w, 2).filter((e) => e.type === "shot-fired" && e.owner === "prop:0").length, 0);
});

test("world-props state is plain data and a fresh context synced from it has the same colliders and nav", () => {
  const w = setup(yard({
    terrain: [CANAL],
    solids: [wall({ material: "masonry", height: "full", path: polyline([[-20, -12], [-20, -6]]) })],
    props: [bridge({ from: [0, -5], to: [0, 5], width: 4.4 }), tower({ at: [10, -4], falls: [[0, 1]], becomes: "bridge" }), barrel(-10, -10)],
  }));
  const gun = shooter(w, 1, 4, -6);
  shoot(w, gun, 10, -4);
  const low = shooter(w, 2, -26, -9);
  shoot(w, low, -20, -9);
  run(w, 0.3);
  shoot(w, low, -20, -9);
  run(w, 1.5);
  assert.equal(propState(w, 1), "fallen");
  const copy = JSON.parse(JSON.stringify(w.state));
  assert.deepEqual(copy, w.state);
  const ctx = createWorldProps(w.compiled);
  syncWorldProps(ctx, copy);
  assert.deepEqual([...ctx.planner.active], [...w.ctx.planner.active]);
  assert.deepEqual([...ctx.world.masks], [...w.ctx.world.masks]);
  assert.deepEqual(ctx.arena.solids.map((s) => s.height), w.ctx.arena.solids.map((s) => s.height));
  for (const key of ["blocked", "chunk", "distance", "clearance", "cost"]) {
    assert.deepEqual([...ctx.planner.nav[key]], [...w.ctx.planner.nav[key]], `nav.${key}`);
  }
});

test("the proving ground's toys all build, and an untouched yard keeps the compiled nav", () => {
  const w = setup(PROVING_GROUND);
  assert.deepEqual(w.state.props.map((p) => `${p.kind}:${p.state}`), [
    "barrel:idle", "barrel:idle", "ammo-dump:intact", "topple:standing", "barrier:closed", "bridge:intact", "emplacement:active",
  ]);
  const quiet = setup(yard({ props: [tower({ at: [0, 0], falls: [[1, 0]], becomes: "low-cover" }), barrel(8, 8)] }));
  for (const key of ["blocked", "chunk", "distance", "clearance", "cost"]) {
    assert.deepEqual([...quiet.ctx.planner.nav[key]], [...quiet.compiled.nav[key]], `nav.${key}`);
  }
  assert.equal(quiet.state.worldRevision, 0);
});
