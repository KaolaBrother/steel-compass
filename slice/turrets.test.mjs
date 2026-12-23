import assert from "node:assert/strict";
import test from "node:test";

import { arena, gate, polygon, polyline, wall, water } from "./arena/spec.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { armTank, fireShell } from "./ballistics.mjs";
import { LANE_STAGE } from "./fixtures/lane-stage.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { createTank } from "./kinematics.mjs";
import { lineDistance } from "./launch-tower.mjs";
import { isUnlocked, normalizeLoadout } from "./loadout.mjs";
import { GUNS, LOADOUT, SIM, SUPPORT, TANK, UNITS, UNLOCKS, UPGRADES } from "./tuning.mjs";
import { turretCap, turretSpot, turretsOf } from "./turrets.mjs";
import { CARDS } from "./upgrades.mjs";

const T = SUPPORT.turret;
const KIT = { support: "turret" };
const FAR = [{ id: "later", gates: ["far"], trigger: { at: 999 }, units: [{ unit: "basic" }] }];

function yard({ solids = [], terrain = [], phases = null, id = "turret-yard" } = {}) {
  return Object.freeze({
    id,
    name: "turret yard",
    arena: arena({
      level: 1,
      name: "turret yard",
      biome: "courtyard",
      landmark: "an open yard",
      tacticalIdea: "one gun that stands still",
      size: { w: 60, h: 40 },
      outline: polygon([[-30, -20], [30, -20], [30, 20], [-30, 20]]),
      terrain,
      solids,
      props: [],
      cover: [],
      lamps: [],
      markers: { start: [-10, 0], beacon: [-24, 14], gates: [gate("far", [26, 16])], perches: [], supply: [] },
    }),
    level: 1,
    par: 100,
    phases: phases ?? [{ objective: { kind: "defend" }, cap: 3, beats: FAR }],
  });
}

const OPEN = yard();

function start(stage = OPEN, { seed = 3, charges = 3, ...options } = {}) {
  const s = createArenaSlice(stage, { seed, loadout: KIT, ...options });
  const { player } = s.state;
  player.invincible = Infinity;
  player.invincibleSource = null;
  s.state.pickups.supportCharges = charges;
  for (const drone of s.state.drones) drone.reload = Infinity;
  return s;
}

function face(tank, x, y) {
  tank.fx = x;
  tank.fy = y;
  tank.tx = x;
  tank.ty = y;
}

function run(s, seconds, action = {}) {
  const log = [];
  const n = Math.round(seconds / SIM.dt);
  for (let k = 0; k < n && s.state.outcome === null; k += 1) log.push(...stepArenaSlice(s, action));
  return log;
}

function call(s) {
  const log = stepArenaSlice(s, { support: true });
  log.push(...stepArenaSlice(s, {}));
  return log;
}

function place(s) {
  const placed = call(s).find((e) => e.type === "turret-placed");
  assert.ok(placed, "the turret stands");
  return turretsOf(s.state).find((t) => t.id === placed.turret);
}

function dummy(s, unit, x, y, { fx = 0, fy = 1, still = true } = {}) {
  const { ctx, state } = s;
  const tank = armTank(createTank(ctx.world, { id: state.nextId, faction: "enemy", hull: UNITS[unit].hull, x, y, fx, fy }), unit);
  state.nextId += 1;
  if (still) tank.reload = Infinity;
  state.enemies.push(tank);
  return tank;
}

const gapTo = (a, x, y) => Math.hypot(a.x - x, a.y - y);

test("the turret support comes with the companion who builds it, whatever the stars", () => {
  assert.deepEqual(UNLOCKS.support.turret, { by: "wrench" });
  assert.equal(isUnlocked("support", "turret", 75, UNLOCKS, ["sparrow"]), false);
  assert.equal(isUnlocked("support", "turret", 0, UNLOCKS, ["sparrow", "wrench"]), true);
  assert.equal(isUnlocked("support", "turret", 0, UNLOCKS, ["turret"]), true, "a player who already had it keeps it");
  assert.equal(normalizeLoadout({ support: "turret" }, { stars: 75, companions: [] }).support, LOADOUT.start.support);
  assert.equal(normalizeLoadout({ support: "turret" }).support, "turret");
});

test("a call puts one turret in front of the hull for one charge and keeps it on its spot", () => {
  const s = start();
  const { state } = s;
  const p = state.player;
  face(p, 1, 0);
  const log = call(s);
  const placed = log.find((e) => e.type === "turret-placed");
  assert.deepEqual([placed.standing, placed.cap, placed.sp, placed.level], [1, T.cap, UNITS.turret.sp, 0]);
  assert.equal(log.filter((e) => e.type === "ally-spawned" && e.unit === "turret").length, 1);
  assert.equal(state.pickups.supportCharges, 2);
  const [turret] = turretsOf(state);
  assert.ok(gapTo(turret, p.x + T.front, p.y) < 1e-6);
  assert.equal(state.troops.find((t) => t.id === turret.id).order.kind, "post");
  p.x = turret.x - 1.6;
  run(s, 1, { move: { x: 127, y: 0 } });
  assert.ok(gapTo(turret, turret.hx, turret.hy) < 1e-9, "a tank driving into it does not push it away");
  assert.ok(p.x > turret.x, "the player's own turret does not hold the player up");
});

test("a wall, water or a tank in the way shifts the turret to free ground beside it", () => {
  const walled = yard({ id: "turret-walled", solids: [wall({ material: "masonry", height: "full", path: polyline([[-6.6, -3], [-6.6, 3]]) })] });
  const wet = yard({ id: "turret-wet", terrain: [water({ shape: polygon([[-8, -2], [-4, -2], [-4, 2], [-8, 2]]), depth: "deep" })] });
  const crowded = start();
  dummy(crowded, "armor", -10 + T.front, 0);
  for (const s of [start(walled), start(wet), crowded]) {
    const p = s.state.player;
    face(p, 1, 0);
    const turret = place(s);
    const off = gapTo(turret, p.x + T.front, p.y);
    assert.ok(off > 0.5 && off <= T.rings * T.step + 1e-9, `${s.ctx.stage.id} ${off}`);
    for (const t of [p, ...s.state.enemies]) assert.ok(gapTo(turret, t.x, t.y) > 2 * TANK.radius, "clear of every tank");
    run(s, 0.5);
    assert.ok(gapTo(turret, turret.hx, turret.hy) < 1e-9);
  }
});

test("with no free ground nearby nothing is placed and the charge stays", () => {
  const s = start();
  const { nav } = s.ctx.planner;
  const was = Uint8Array.from(nav.blocked);
  nav.blocked.fill(1);
  assert.equal(turretSpot(s), null);
  const log = call(s);
  nav.blocked.set(was);
  assert.ok(log.some((e) => e.type === "turret-refused"));
  assert.equal(log.some((e) => e.type === "turret-placed"), false);
  assert.equal(s.state.pickups.supportCharges, 3);
  assert.equal(turretsOf(s.state).length, 0);
});

test("two turrets stand at once and a third call replaces the oldest", () => {
  const s = start();
  const { state } = s;
  face(state.player, 1, 0);
  const first = place(s);
  const second = place(s);
  assert.ok(gapTo(first, second.x, second.y) > 2 * TANK.radius + T.apart);
  const log = call(s);
  assert.deepEqual(log.filter((e) => e.type === "turret-removed").map((e) => e.turret), [first.id]);
  const left = turretsOf(state).map((t) => t.id);
  assert.equal(left.length, T.cap);
  assert.ok(left.includes(second.id) && !left.includes(first.id));
  assert.equal(state.troops.filter((t) => t.order.kind === "post").length, T.cap);
});

test("the turret aims and fires by itself, only at enemies it can see, and its kills are the player's", () => {
  const s = start(yard({ id: "turret-cover", solids: [wall({ material: "steel", height: "full", path: polyline([[2, -8], [2, 8]]) })] }));
  const { state } = s;
  face(state.player, 0, 1);
  const turret = place(s);
  dummy(s, "armor", 8, turret.y);
  assert.equal(run(s, 2).some((e) => e.type === "shot-fired" && e.owner === turret.id), false, "no shot into the wall");
  const mark = dummy(s, "basic", -18, -2);
  const log = run(s, 10);
  assert.ok(log.some((e) => e.type === "shot-fired" && e.owner === turret.id));
  assert.ok(log.some((e) => e.type === "tank-hit" && e.target === mark.id && e.damage === GUNS[turret.gun].damage), "a turret hits with its whole gun");
  assert.ok(log.some((e) => e.type === "tank-destroyed" && e.target === mark.id && e.owner === turret.id), "the turret destroys a tank alone");
  assert.ok(state.score > 0);
});

test("the player's shells pass a turret without harm, enemy shells destroy it", () => {
  const s = start();
  const { state } = s;
  face(state.player, 1, 0);
  const turret = place(s);
  fireShell(state.shells, state.player, [], { dx: 1, dy: 0, damage: 50 });
  run(s, 1);
  assert.equal(turret.sp, UNITS.turret.sp);
  const foe = dummy(s, "power", 10, 0, { fx: -1, fy: 0 });
  foe.invincible = Infinity;
  const log = [];
  for (let k = 0; k < 6 && turretsOf(state).length > 0; k += 1) {
    fireShell(state.shells, foe, [], { dx: -1, dy: 0 });
    log.push(...run(s, 1));
  }
  assert.equal(log.filter((e) => e.type === "ally-destroyed" && e.unit === "turret").length, 1);
  assert.deepEqual([turretsOf(state).length, state.troops.length], [0, 0]);
  assert.equal(state.alive, true);
});

test("an enemy shoots the turret that stands nearer to it than the player", () => {
  const s = start(yard({ id: "turret-decoy", phases: [{ objective: { kind: "defend" }, cap: 3, beats: [{ ...FAR[0], trigger: { at: 0 } }] }] }));
  const { state } = s;
  face(state.player, 1, 0);
  const turret = place(s);
  run(s, 1);
  const [foe] = state.enemies;
  foe.invincible = 60;
  foe.x = 0;
  foe.y = 1;
  const log = run(s, 8);
  const shots = log.filter((e) => e.type === "barrel-glint" && e.owner === foe.id).map((e) => e.target);
  assert.ok(shots.length > 0 && shots[0] === turret.id, shots.join());
  assert.ok(turret.sp < turret.spMax || !turretsOf(state).includes(turret), "the turret draws the fire");
});

test("the turret card appears only with the turret support, speeds the turrets up and allows a third at the top", () => {
  const kit = CARDS.findIndex((c) => c.id === "turret-kit");
  assert.ok(start().state.upgrades.deck.includes(kit));
  for (const support of ["missiles", "air", "fortify"]) assert.equal(start(OPEN, { loadout: { support } }).state.upgrades.deck.includes(kit), false, support);
  const K = UPGRADES.turretKit;
  const rate = [];
  for (let level = 0; level <= UPGRADES.levels["turret-kit"]; level += 1) {
    const s = start(OPEN, { build: Array(level).fill("turret-kit") });
    face(s.state.player, 1, 0);
    assert.equal(turretCap(s.state), level === 0 ? T.cap : K.cap[level - 1]);
    const turret = place(s);
    assert.equal(turret.spMax, UNITS.turret.sp + (level === 0 ? 0 : K.sp[level - 1]));
    assert.equal(turret.sp, turret.spMax);
    const mark = dummy(s, "armor", 4, 0);
    mark.sp = 1000;
    mark.invincible = 60;
    rate.push(run(s, 12).filter((e) => e.type === "shot-fired" && e.owner === turret.id).length);
  }
  for (let k = 1; k < rate.length; k += 1) assert.ok(rate[k] > rate[k - 1], rate.join());
  const s = start(OPEN, { build: Array(3).fill("turret-kit"), charges: 3 });
  for (let k = 0; k < 3; k += 1) place(s);
  assert.equal(turretsOf(s.state).length, 3);
});

test("a card picked during the stage refits the turrets that stand", () => {
  const s = start();
  const turret = place(s);
  turret.sp -= 5;
  s.state.upgrades.picked.push("turret-kit");
  run(s, 0.1);
  assert.equal(turret.spMax, UNITS.turret.sp + UPGRADES.turretKit.sp[0]);
  assert.equal(turret.sp, UNITS.turret.sp - 5 + UPGRADES.turretKit.sp[0]);
});

test("a turret stays when the phase changes", () => {
  const s = start(yard({
    id: "turret-phases",
    phases: [
      { objective: { kind: "hold", zones: [{ name: "here", at: [-10, 0], radius: 4, seconds: 1 }] }, cap: 3, beats: FAR },
      { objective: { kind: "defend" }, cap: 3, beats: FAR },
    ],
  }));
  const turret = place(s);
  const log = run(s, 18);
  assert.ok(log.some((e) => e.type === "phase-changed" && e.phase === 1));
  assert.equal(s.state.phase, 1);
  assert.deepEqual(turretsOf(s.state).map((t) => t.id), [turret.id]);
  dummy(s, "basic", turret.x + 5, turret.y);
  assert.ok(run(s, 2).some((e) => e.type === "shot-fired" && e.owner === turret.id));
});

test("a turret can stand in every kind of phase, off the convoy's road", () => {
  const kinds = new Set();
  for (const stage of [...ARENA_REGISTRY.map((entry) => entry.stage), LANE_STAGE]) {
    const s = start(stage);
    kinds.add(s.state.objective.kind);
    const turret = place(s);
    const near = dummy(s, "basic", turret.x, turret.y - 4);
    near.invincible = 60;
    if (s.state.convoy) assert.ok(lineDistance(s.state.objective.path, turret.x, turret.y) >= T.road, stage.id);
    run(s, 1);
    assert.ok(turretsOf(s.state).includes(turret), stage.id);
    assert.ok(gapTo(turret, turret.hx, turret.hy) < 1e-9, stage.id);
  }
  for (const kind of ["defend", "escort", "hold", "breach", "push"]) assert.ok(kinds.has(kind), kind);
});

test("a saved stage with turrets goes on exactly as the one that was not saved", () => {
  const make = () => {
    const s = start(OPEN, { seed: 9, build: ["turret-kit"] });
    face(s.state.player, 1, 0);
    dummy(s, "basic", 3, 2, { still: false });
    return s;
  };
  const whole = make();
  const part = make();
  for (const s of [whole, part]) {
    place(s);
    run(s, 1);
  }
  const back = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(part))), { stages: [OPEN] });
  assert.equal(arenaHash(back), arenaHash(part));
  for (const s of [whole, back]) {
    place(s);
    run(s, 4);
  }
  assert.equal(turretsOf(back.state).length, 2);
  assert.equal(arenaHash(back), arenaHash(whole));
});

test("a stage without a turret carries no troop fields", () => {
  const s = start();
  run(s, 1);
  assert.equal("allies" in s.state || "troops" in s.state, false);
});
