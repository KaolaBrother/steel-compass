import assert from "node:assert/strict";
import test from "node:test";

import { arena, barrel, gate, polygon, polyline, wall } from "./arena/spec.mjs";
import { ARSENAL_LINES, arsenalLevel, arsenalLevels, bigWeapon, droneWeapon, normalizeLevels } from "./arsenal.mjs";
import { armTank } from "./ballistics.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { createTank } from "./kinematics.mjs";
import { LOADOUT_CHOICES, normalizeLoadout } from "./loadout.mjs";
import { ARSENAL, BIG_GUN, DRONE, GUNS, LOADOUT, SIM, UNITS, UNLOCKS } from "./tuning.mjs";

const DT = SIM.dt;
const steps = (seconds) => Math.round(seconds / DT);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

function yard({ solids = [], props = [] } = {}) {
  return arena({
    level: 1,
    name: "arsenal yard",
    biome: "courtyard",
    landmark: "an open yard",
    tacticalIdea: "measure the drone weapons and the big-cannon variants",
    size: { w: 60, h: 40 },
    outline: polygon([[-30, -20], [30, -20], [30, 20], [-30, 20]]),
    terrain: [],
    solids,
    props,
    cover: [],
    lamps: [],
    markers: { start: [-10, 0], beacon: [-24, 14], gates: [gate("far", [26, 16])], perches: [], supply: [] },
  });
}

function stageOf(spec, id) {
  return Object.freeze({
    id,
    name: "arsenal yard",
    arena: spec,
    level: 1,
    par: 100,
    phases: [{ objective: { kind: "defend" }, cap: 3, beats: [{ id: "later", gates: ["far"], trigger: { at: 999 }, units: [{ unit: "basic" }] }] }],
  });
}

const OPEN = stageOf(yard(), "arsenal-open");

function sim(stage, { loadout = null, levels = null, seed = 5 } = {}) {
  const s = createArenaSlice(stage, { seed, loadout, levels });
  s.state.player.invincible = Infinity;
  s.state.player.invincibleSource = null;
  return s;
}

function dummy(s, unit, x, y, { sp = 100 } = {}) {
  const { ctx, state } = s;
  const tank = armTank(createTank(ctx.world, { id: state.nextId, faction: "enemy", hull: UNITS[unit].hull, x, y, fx: 0, fy: 1 }), unit);
  tank.sp = sp;
  state.nextId += 1;
  state.enemies.push(tank);
  return tank;
}

function run(s, action, n) {
  const log = [];
  for (let k = 0; k < n && s.state.outcome === null; k += 1) {
    for (const e of stepArenaSlice(s, typeof action === "function" ? action(k) : action)) log.push({ step: k, ...e });
  }
  return log;
}

function grounded(s) {
  for (const drone of s.state.drones) drone.reload = Infinity;
  return s;
}

function facing(s, x, y) {
  s.state.player.tx = x;
  s.state.player.ty = y;
  return s;
}

const BIG = { fire: true, aim: { x: 127, y: 0 } };

test("each line has one upgrade path of three tiers bought with stars only", () => {
  for (const line of ARSENAL_LINES) {
    const tiers = ARSENAL[line].tiers;
    assert.equal(tiers.length, 3);
    assert.equal(tiers[0].stars, 0);
    for (let i = 1; i < tiers.length; i += 1) assert.ok(tiers[i].stars > tiers[i - 1].stars && tiers[i].stars <= 30);
  }
  assert.deepEqual(arsenalLevel("drone", 0), { level: 1, max: 3, next: 5 });
  assert.deepEqual(arsenalLevel("drone", 5), { level: 2, max: 3, next: 16 });
  assert.deepEqual(arsenalLevel("drone", 30), { level: 3, max: 3, next: null });
  assert.deepEqual(arsenalLevel("big", 6), { level: 1, max: 3, next: 7 });
  assert.deepEqual(arsenalLevel("big", 19), { level: 3, max: 3, next: null });
  assert.deepEqual(arsenalLevel("big", undefined), { level: 1, max: 3, next: 7 });
  assert.deepEqual(arsenalLevels(17), { drone: 3, big: 2 });
  assert.deepEqual(normalizeLevels(null), { drone: 1, big: 1 });
  assert.deepEqual(normalizeLevels({ drone: 9, big: 0 }), { drone: 3, big: 1 });
  assert.deepEqual(normalizeLevels({ drone: "2", big: 2.5 }), { drone: 1, big: 1 });
});

test("level one is exactly #191's drone and big cannon", () => {
  assert.deepEqual(droneWeapon(), { variant: "gun", count: DRONE.count, damage: DRONE.damage, reload: DRONE.reload, range: DRONE.range, speed: DRONE.speed });
  assert.deepEqual(bigWeapon(), { damage: BIG_GUN.damage, recharge: BIG_GUN.recharge, max: BIG_GUN.max });
});

test("drone upgrades make it stronger, then add a second drone; every weapon gains with the level", () => {
  const l2 = droneWeapon("gun", 2);
  close(l2.damage, DRONE.damage * 1.25);
  close(l2.reload, DRONE.reload * 0.85);
  assert.equal(l2.range, DRONE.range + 3);
  assert.equal(l2.count, 1);
  assert.equal(droneWeapon("gun", 3).count, 2);
  for (const v of LOADOUT.drones) {
    const a = droneWeapon(v, 1);
    const b = droneWeapon(v, 2);
    assert.ok(b.damage > a.damage && b.reload < a.reload && b.range > a.range, v);
  }
  const laser = droneWeapon("laser", 1);
  close(laser.damage / laser.reload, DRONE.damage / DRONE.reload);
  const micro = droneWeapon("micro", 1);
  assert.equal(micro.volley, 3);
  assert.ok((micro.damage * micro.volley) / micro.reload < DRONE.damage / DRONE.reload, "the homing volley trades damage rate for reach");
  assert.throws(() => droneWeapon("rocket", 1));
});

test("big-cannon upgrades raise damage, recharge faster and store more, never under the minimum recharge", () => {
  const l3 = bigWeapon(3);
  close(l3.damage, BIG_GUN.damage * 1.5);
  assert.equal(l3.recharge, BIG_GUN.recharge - 1);
  assert.equal(l3.max, BIG_GUN.max + 2);
  const fast = { ...ARSENAL, big: { ...ARSENAL.big, tiers: [{ stars: 0, damage: 1, recharge: -9, max: 0 }] } };
  assert.equal(bigWeapon(1, fast).recharge, ARSENAL.big.minRecharge);
});

test("the new choices sit in the existing loadout slots with star prices inside the campaign", () => {
  assert.deepEqual(LOADOUT_CHOICES.drone.map((c) => c.id), LOADOUT.drones);
  assert.deepEqual(LOADOUT_CHOICES.gun.map((c) => c.id), LOADOUT.guns);
  assert.ok(LOADOUT.guns.includes("rocket") && LOADOUT.guns.includes("grenade"));
  assert.equal(UNLOCKS.drone.gun.stars, 0);
  for (const [slot, id] of [["drone", "laser"], ["drone", "micro"], ["gun", "rocket"], ["gun", "grenade"]]) assert.ok(UNLOCKS[slot][id].stars > 0 && UNLOCKS[slot][id].stars <= 30);
  assert.equal(normalizeLoadout({ hull: "vanguard", gun: "cannon", support: "missiles" }).drone, "gun", "an old record reads the drone gun");
});

test("a level-one run with the default drone stores no new state, so hashes stay what they were", () => {
  const a = createArenaSlice(OPEN, { seed: 3 });
  const b = createArenaSlice(OPEN, { seed: 3, loadout: { drone: "gun" }, levels: { drone: 1, big: 1 } });
  assert.equal("levels" in a.state, false);
  assert.deepEqual(Object.keys(a.state.loadout), ["hull", "gun", "support"]);
  assert.equal(arenaHash(a), arenaHash(b));
  const up = createArenaSlice(OPEN, { seed: 3, loadout: { drone: "laser" }, levels: { drone: 3, big: 2 } });
  assert.deepEqual(up.state.levels, { drone: 3, big: 2 });
  assert.equal(up.state.loadout.drone, "laser");
  assert.equal(up.state.drones.length, 2);
  assert.equal(up.state.bigGun.charges, BIG_GUN.max + 1);
});

test("a level-three big cannon hits harder, holds seven charges and regains one every two seconds", () => {
  const s = facing(grounded(sim(OPEN, { levels: { drone: 1, big: 3 } })), 1, 0);
  const max = BIG_GUN.max + 2;
  assert.equal(s.state.bigGun.charges, max);
  const fired = [];
  const log = run(s, (k) => {
    if (k === 1) fired.push(...s.state.shells.shells.filter((sh) => sh.kind === "big").map((sh) => sh.damage));
    return k < steps(max * GUNS.cannon.reload) ? BIG : {};
  }, steps(max * GUNS.cannon.reload));
  close(fired[0], BIG_GUN.damage * 1.5);
  assert.equal(log.filter((e) => e.type === "shot-fired" && e.kind === "big").length, max);
  s.state.bigGun.charges = 0;
  s.state.bigGun.timer = 0;
  let waited = 0;
  while (s.state.bigGun.charges === 0) {
    run(s, {}, 1);
    waited += DT;
  }
  assert.ok(Math.abs(waited - (BIG_GUN.recharge - 1)) < 1.5 * DT, `recharge ${waited}`);
});

test("level-three drones are two, both firing at the nearest tank", () => {
  const s = sim(OPEN, { levels: { drone: 3, big: 1 } });
  const p = s.state.player;
  dummy(s, "basic", p.x + 10, p.y);
  const shots = run(s, {}, steps(2)).filter((e) => e.type === "shot-fired" && e.kind === "drone");
  const one = sim(OPEN);
  dummy(one, "basic", one.state.player.x + 10, one.state.player.y);
  const single = run(one, {}, steps(2)).filter((e) => e.type === "shot-fired" && e.kind === "drone");
  assert.ok(shots.length >= 2 * single.length - 1, `${shots.length} vs ${single.length}`);
});

test("the laser drone hits its tank at once with no shell, and holds fire through a wall", () => {
  const s = sim(OPEN, { loadout: { drone: "laser" } });
  const p = s.state.player;
  const t = dummy(s, "armor", p.x + 12, p.y);
  const log = run(s, {}, steps(2));
  const beams = log.filter((e) => e.type === "shot-fired" && e.kind === "drone");
  assert.ok(beams.length >= 4, `beams ${beams.length}`);
  assert.ok(beams.every((e) => e.beam === true && e.laser === true && e.end && e.target === t.id));
  assert.equal(s.state.shells.shells.filter((sh) => sh.kind === "drone").length, 0);
  const hits = log.filter((e) => e.type === "tank-hit" && e.cause === "laser");
  assert.equal(hits.length, beams.length, "every beam lands the step it fires");
  for (const h of hits) close(h.damage, droneWeapon("laser").damage);
  for (let k = 1; k < beams.length; k += 1) assert.ok(Math.abs((beams[k].step - beams[k - 1].step) * DT - droneWeapon("laser").reload) < 1.5 * DT);

  const walled = sim(stageOf(yard({ solids: [wall({ material: "masonry", height: "full", path: polyline([[-6, -3], [-6, 3]]) })] }), "laser-wall"), { loadout: { drone: "laser" } });
  dummy(walled, "basic", -2, 0);
  assert.equal(run(walled, {}, steps(2)).filter((e) => e.type === "shot-fired" && e.kind === "drone").length, 0);
});

test("a laser kill is reaped like a shell kill: the tank leaves the field and the kill scores", () => {
  const s = sim(OPEN, { loadout: { drone: "laser" } });
  const p = s.state.player;
  const t = dummy(s, "basic", p.x + 10, p.y);
  t.sp = droneWeapon("laser").damage / 2;
  const log = run(s, {}, steps(1));
  const down = log.filter((e) => e.type === "tank-destroyed" && e.target === t.id);
  assert.equal(down.length, 1);
  assert.equal(s.state.enemies.some((e) => e.id === t.id), false, "the dead tank is removed");
  assert.ok(s.state.score > 0, "the kill scores");
});

test("micro-missiles fly three at a time over low cover onto the tank behind it and never set off a barrel", () => {
  const stage = stageOf(yard({ solids: [wall({ material: "masonry", height: "low", path: polyline([[-6, -3], [-6, 3]]) })], props: [barrel(-6, 5)] }), "micro-wall");
  const gun = sim(stage);
  dummy(gun, "basic", -2, 0);
  assert.equal(run(gun, {}, steps(2)).filter((e) => e.type === "shot-fired" && e.kind === "drone").length, 0, "the drone gun holds fire behind the low wall");
  const s = sim(stage, { loadout: { drone: "micro" } });
  const t = dummy(s, "basic", -2, 0);
  const log = run(s, {}, steps(4));
  const launched = log.filter((e) => e.type === "missile-launched" && e.kind === "drone");
  assert.ok(launched.length >= 3 && launched.length % 3 === 0, `launched ${launched.length}`);
  assert.equal(new Set(launched.filter((e) => e.step === launched[0].step).map((e) => e.id)).size, 3, "a volley is three missiles");
  const hits = log.filter((e) => e.type === "tank-hit" && e.target === t.id && e.cause === "missile");
  assert.ok(hits.length >= 3, `hits ${hits.length}`);
  for (const h of hits) close(h.damage, droneWeapon("micro").damage);
  assert.equal(s.state.world.props[0].state, "idle");
  assert.ok(!log.some((e) => e.type === "prop-triggered" || e.type === "chunk-cracked" || e.type === "chunk-cleared"));
  assert.ok(log.filter((e) => e.type === "wall-hit" && e.missile).every((e) => e.kind === "drone"));
});

test("the rocket flies slower than the cannon's shell and splashes 2.5 m where it lands", () => {
  const s = facing(grounded(sim(OPEN, { loadout: { gun: "rocket" } })), 1, 0);
  const p = s.state.player;
  const a = dummy(s, "basic", p.x + 8, p.y);
  const b = dummy(s, "basic", p.x + 8, p.y + 2.9);
  const log = run(s, (k) => {
    if (k === 1) {
      const shell = s.state.shells.shells.find((sh) => sh.kind === "rocket");
      assert.ok(shell, "a rocket is in flight");
      assert.equal(shell.speed, GUNS.rocket.speed);
      assert.ok(GUNS.rocket.speed < GUNS.cannon.speed);
      assert.equal(shell.splash, GUNS.rocket.splash);
    }
    return k === 0 ? BIG : {};
  }, steps(1.5));
  assert.equal(log.filter((e) => e.type === "shot-fired" && e.kind === "rocket").length, 1);
  assert.equal(s.state.bigGun.charges, BIG_GUN.max - 1);
  assert.ok(log.some((e) => e.type === "tank-hit" && e.target === a.id && e.cause === "shell"));
  assert.ok(log.some((e) => e.type === "tank-hit" && e.target === b.id && e.cause === "splash"), "the neighbour takes the splash");
  const cannon = facing(grounded(sim(OPEN)), 1, 0);
  dummy(cannon, "basic", cannon.state.player.x + 8, cannon.state.player.y);
  const nb = dummy(cannon, "basic", cannon.state.player.x + 8, cannon.state.player.y + 2.9);
  assert.ok(!run(cannon, (k) => (k === 0 ? BIG : {}), steps(1.5)).some((e) => e.type === "tank-hit" && e.target === nb.id), "the cannon's 1.75 m splash misses it");
});

test("the grenade lobs over a wall to the tapped point within 12 m and bursts 3 m wide", () => {
  const stage = stageOf(yard({ solids: [wall({ material: "steel", height: "full", path: polyline([[-6, -3], [-6, 3]]) })] }), "grenade-wall");
  const s = facing(grounded(sim(stage, { loadout: { gun: "grenade" } })), 1, 0);
  const a = dummy(s, "basic", -3, 0);
  const b = dummy(s, "basic", -3, 2.6);
  const log = run(s, (k) => (k === 0 ? { ...BIG, aimPoint: { x: -3, y: 0 } } : {}), steps(2));
  const shot = log.find((e) => e.type === "shot-fired" && e.lob === true);
  assert.equal(shot.kind, "grenade");
  const land = log.find((e) => e.type === "mortar-impact");
  assert.equal(land.gun, "grenade");
  assert.equal(land.blast, GUNS.grenade.blast);
  assert.ok(Math.hypot(land.x + 3, land.y) < 1e-6);
  assert.ok(log.some((e) => e.type === "tank-hit" && e.target === a.id) && log.some((e) => e.type === "tank-hit" && e.target === b.id));
  const far = facing(grounded(sim(OPEN, { loadout: { gun: "grenade" } })), 1, 0);
  const fp = far.state.player;
  const throwFar = run(far, (k) => (k === 0 ? { ...BIG, aimPoint: { x: fp.x + 25, y: fp.y } } : {}), steps(3)).find((e) => e.type === "mortar-impact");
  close(Math.hypot(throwFar.x - fp.x, throwFar.y - fp.y), GUNS.grenade.maxRange);
});

test("an upgraded weapon run saves mid-flight, hydrates and replays to the same hash; a stage restart keeps the levels", () => {
  const make = () => {
    const s = sim(OPEN, { loadout: { gun: "rocket", drone: "micro" }, levels: { drone: 3, big: 2 }, seed: 9 });
    facing(s, 1, 0);
    dummy(s, "basic", s.state.player.x + 7, s.state.player.y + 1);
    return s;
  };
  const actions = Array.from({ length: steps(3) }, (_, k) => (k === 2 ? BIG : {}));
  const whole = make();
  for (const a of actions) stepArenaSlice(whole, a);
  const cut = steps(1);
  const part = make();
  for (const a of actions.slice(0, cut)) stepArenaSlice(part, a);
  const snap = JSON.parse(JSON.stringify(captureArenaSnapshot(part)));
  assert.deepEqual(snap.levels, { drone: 3, big: 2 });
  const back = hydrateArenaSnapshot(snap, { stages: [OPEN] });
  for (const a of actions.slice(cut)) stepArenaSlice(back, a);
  assert.equal(arenaHash(back), arenaHash(whole));
  const restart = hydrateArenaSnapshot({ ...snap, revision: "stale" }, { stages: [OPEN] });
  assert.equal(restart.stageStart, true);
  assert.deepEqual(restart.state.levels, { drone: 3, big: 2 });
  assert.equal(restart.state.loadout.drone, "micro");
});
