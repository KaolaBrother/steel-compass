import assert from "node:assert/strict";
import test from "node:test";

import { arena, barrel, block, box, gate, polygon, polyline, wall } from "./arena/spec.mjs";
import { armTank, fireShell } from "./ballistics.mjs";
import { dronePose } from "./drone.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { createTank } from "./kinematics.mjs";
import { createStrongpoint } from "./objectives.mjs";
import { BIG_GUN, DRONE, GUNS, SIM, UNITS } from "./tuning.mjs";

const DT = SIM.dt;
const steps = (seconds) => Math.round(seconds / DT);

function yard({ solids = [], props = [] } = {}) {
  return arena({
    level: 1,
    name: "drone yard",
    biome: "courtyard",
    landmark: "an open yard",
    tacticalIdea: "measure the drone and the big cannon",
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
    name: "drone yard",
    arena: spec,
    level: 1,
    par: 100,
    phases: [{ objective: { kind: "defend" }, cap: 3, beats: [{ id: "later", gates: ["far"], trigger: { at: 999 }, units: [{ unit: "basic" }] }] }],
  });
}

function sim(stage) {
  const s = createArenaSlice(stage, { seed: 5 });
  s.state.player.invincible = Infinity;
  s.state.player.invincibleSource = null;
  return s;
}

function dummy(s, unit, x, y, fx = 0, fy = 1) {
  const { ctx, state } = s;
  const tank = armTank(createTank(ctx.world, { id: state.nextId, faction: "enemy", hull: UNITS[unit].hull, x, y, fx, fy }), unit);
  tank.invincible = Infinity;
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

const OPEN = stageOf(yard(), "drone-open");

test("one drone by default, orbiting the tank at its tuned radius", () => {
  const s = sim(OPEN);
  const p = s.state.player;
  assert.equal(DRONE.count, 1);
  assert.equal(s.state.drones.length, DRONE.count);
  for (const t of [0, 0.5, 1.7]) {
    const pose = dronePose(s.state.drones[0], p, t);
    assert.ok(Math.abs(Math.hypot(pose.x - p.x, pose.y - p.y) - DRONE.orbit) < 1e-9);
  }
  assert.notDeepEqual(dronePose(s.state.drones[0], p, 0), dronePose(s.state.drones[0], p, 1));
});

test("the drone shoots the nearest enemy tank on its own, at half a shell's damage and its own cadence, never a closer bunker", () => {
  const s = sim(OPEN);
  const p = s.state.player;
  const tank = dummy(s, "basic", p.x + 10, p.y, 0, 1);
  const bunker = createStrongpoint(s.ctx.world, { at: [p.x - 4, p.y], facing: [1, 0], armor: "structure", sp: 50, name: "near", form: null }, { id: s.state.nextId });
  s.state.nextId += 1;
  s.state.strongpoints.push(bunker);
  const log = run(s, {}, steps(3));
  const shots = log.filter((e) => e.type === "shot-fired" && e.kind === "drone");
  assert.ok(shots.length >= 4, `drone shots ${shots.length}`);
  for (let k = 1; k < shots.length; k += 1) assert.ok(Math.abs((shots[k].step - shots[k - 1].step) * DT - DRONE.reload) < 1.5 * DT);
  assert.equal(DRONE.damage, GUNS.cannon.damage / 2);
  const hits = log.filter((e) => e.type === "armour-hit" && e.owner === p.id);
  assert.ok(hits.length > 0 && hits.every((e) => e.target === tank.id), "every hit lands on the tank");
  assert.ok(hits.every((e) => Math.abs(e.damage - DRONE.damage * e.multiplier) < 1e-9));
  assert.equal(bunker.sp, 50);
  assert.equal(log.filter((e) => e.type === "shot-fired" && e.kind === "big").length, 0, "the turret never fires by itself");
});

test("the drone holds fire beyond its range and falls back to a bunker only when no tank is in range", () => {
  const s = sim(OPEN);
  const p = s.state.player;
  dummy(s, "basic", p.x + DRONE.range + 2, p.y, 0, 1);
  assert.equal(run(s, {}, steps(2)).filter((e) => e.type === "shot-fired" && e.kind === "drone").length, 0);
  const bunker = createStrongpoint(s.ctx.world, { at: [p.x - 6, p.y], facing: [1, 0], armor: "structure", sp: 50, name: "near", form: null }, { id: s.state.nextId });
  s.state.nextId += 1;
  s.state.strongpoints.push(bunker);
  run(s, {}, steps(2));
  assert.ok(bunker.sp < 50, "the bunker is the fallback target");
});

test("the drone never fires into cover from its orbit: it takes the nearest enemy it can hit, or holds fire", () => {
  const post = wall({ material: "masonry", height: "full", path: polyline([[-8, 1.2], [-8, 3.5]]) });
  const s = sim(stageOf(yard({ solids: [post] }), "drone-post"));
  const p = s.state.player;
  const target = dummy(s, "basic", 0, 0, 0, 1);
  const log = run(s, {}, steps(4));
  const shots = log.filter((e) => e.type === "shot-fired" && e.kind === "drone");
  assert.ok(shots.length >= 4, `drone shots ${shots.length}`);
  assert.ok(!log.some((e) => e.type === "wall-hit" && e.kind === "drone"), "no drone shell meets the post");
  assert.ok(log.filter((e) => e.type === "armour-hit" && e.owner === p.id).every((e) => e.target === target.id));

  const hidden = sim(stageOf(yard({ solids: [wall({ material: "masonry", height: "full", path: polyline([[-6, -3], [-6, 3]]) })] }), "drone-hidden"));
  const hp = hidden.state.player;
  dummy(hidden, "basic", -2, 0, 0, 1);
  assert.equal(run(hidden, {}, steps(2)).filter((e) => e.type === "shot-fired" && e.kind === "drone").length, 0, "a tank behind the wall draws no fire");
  const open = dummy(hidden, "basic", hp.x, hp.y + 9, 1, 0);
  const hits = run(hidden, {}, steps(2)).filter((e) => e.type === "armour-hit" && e.owner === hp.id);
  assert.ok(hits.length > 0 && hits.every((e) => e.target === open.id), "the farther tank in the open is the target");
});

test("a drone shell stops on a fuel barrel and a wall without setting either off; a big shot does", () => {
  const stage = stageOf(yard({ props: [barrel(-6, 0)] }), "drone-barrel");
  const s = grounded(sim(stage));
  const p = s.state.player;
  const drone = fireShell(s.state.shells, p, [], { dx: 1, dy: 0, speed: DRONE.speed, damage: DRONE.damage, kind: "drone" });
  const quiet = run(s, {}, steps(1));
  assert.ok(quiet.some((e) => e.type === "wall-hit" && e.shell === drone.id && e.kind === "drone"), "the drone shell reaches the barrel");
  assert.equal(s.state.world.props[0].state, "idle");
  assert.ok(!quiet.some((e) => e.type === "prop-triggered" || e.type === "prop-settled"));
  p.tx = 1;
  p.ty = 0;
  const blast = run(s, (k) => (k === 0 ? { fire: true, aim: { x: 127, y: 0 } } : {}), steps(2));
  assert.ok(blast.some((e) => e.type === "prop-settled" && e.kind === "barrel"), "the big shot blows the barrel");

  const walled = grounded(sim(stageOf(yard({ solids: [wall({ material: "masonry", height: "full", path: polyline([[-6, -4], [-6, 4]]) })] }), "drone-wall")));
  const wp = walled.state.player;
  for (let k = 0; k < 6; k += 1) fireShell(walled.state.shells, wp, [], { dx: 1, dy: 0, speed: DRONE.speed, damage: DRONE.damage, kind: "drone" });
  const chip = run(walled, {}, steps(1));
  assert.ok(chip.some((e) => e.type === "wall-hit" && e.kind === "drone"));
  assert.ok(!chip.some((e) => e.type.startsWith("chunk-")), "the wall keeps every chunk whole");
});

test("the big cannon holds five charges, spends one per shot at big damage, and regains one per recharge", () => {
  const s = grounded(sim(OPEN));
  assert.equal(s.state.bigGun.charges, BIG_GUN.max);
  assert.equal(BIG_GUN.max, 5);
  assert.ok(BIG_GUN.damage >= Math.max(...["cannon", "autocannon", "howitzer", "railgun"].map((g) => GUNS[g].damage)));
  const fired = [];
  const log = run(s, (k) => {
    if (k === 1) fired.push(...s.state.shells.shells.filter((sh) => sh.kind === "big").map((sh) => sh.damage));
    return { fire: true, aim: { x: 127, y: 0 } };
  }, steps(6));
  assert.deepEqual(fired, [BIG_GUN.damage]);
  const shots = log.filter((e) => e.type === "shot-fired" && e.kind === "big").map((e) => e.step * DT);
  assert.equal(shots.length, BIG_GUN.max + 1, `big shots at ${shots.map((t) => t.toFixed(2))}`);
  assert.ok(Math.abs(shots.at(-1) - shots[0] - BIG_GUN.recharge) < 1.5 * DT, "the sixth waits for the first recharge");
  run(s, {}, steps(BIG_GUN.recharge * BIG_GUN.max + 1));
  assert.equal(s.state.bigGun.charges, BIG_GUN.max);
  s.state.bigGun.charges = 0;
  assert.equal(run(s, { fire: true, aim: { x: 127, y: 0 } }, steps(1)).filter((e) => e.type === "shot-fired" && e.owner === s.state.player.id).length, 0, "no charge, no shot");
});

const BIG = { fire: true, aim: { x: 127, y: 0 } };

function bigShot(solids) {
  const s = grounded(sim(stageOf(yard({ solids }), `big-${solids[0].material}`)));
  s.state.player.tx = 1;
  s.state.player.ty = 0;
  return s;
}

test("one big shot breaks any destructible obstacle and never steel or rock", () => {
  const line = polyline([[-6, -1.5], [-6, 1.5]]);
  const cases = [
    [wall({ material: "masonry", height: "full", path: line }), "chunk-cleared"],
    [wall({ material: "sandbag", height: "low", path: line }), "solid-broken"],
    [wall({ material: "timber", height: "full", path: line }), "solid-broken"],
    [block({ material: "masonry", height: "full", shape: box(-5.5, 0, 1.2, 2.4) }), "solid-broken"],
    [block({ material: "timber", height: "full", shape: box(-5.5, 0, 1.2, 2.4) }), "solid-broken"],
    [wall({ material: "steel", height: "full", path: line }), null],
    [wall({ material: "rock", height: "full", path: line }), null],
  ];
  for (const [solid, broke] of cases) {
    const s = bigShot([solid]);
    const log = run(s, (k) => (k === 0 ? BIG : {}), steps(1));
    const hit = log.find((e) => e.type === "wall-hit" && e.kind === "big");
    assert.ok(hit, `${solid.material}: the big shot reaches it`);
    assert.equal(hit.breach, true);
    const breaks = log.filter((e) => e.type === "chunk-cleared" || e.type === "solid-broken" || e.type === "chunk-cracked" || e.type === "chunk-collapsed");
    if (broke === null) {
      assert.deepEqual(breaks, [], `${solid.material} stands`);
      continue;
    }
    assert.deepEqual(breaks.map((e) => e.type), [broke], `${solid.material} breaks in one shot`);
    if (broke === "solid-broken") assert.equal(breaks[0].material, solid.material);
    const again = run(s, (k) => (k === 0 ? BIG : {}), steps(1));
    assert.ok(!again.some((e) => e.type === "wall-hit" && e.solid === hit.solid), `${solid.material}: the next shot passes where it stood`);
  }
});

function behind(s, x, y) {
  const t = dummy(s, "basic", x, y, -1, 0);
  t.invincible = 0;
  t.sp = 100;
  return t;
}

test("the big shell splashes its tuned radius: an enemy just behind the cover it breaks is hurt, one behind steel is not", () => {
  assert.ok(BIG_GUN.splash >= 1.5 && BIG_GUN.splash <= 2);
  for (const [material, hurt] of [["masonry", true], ["timber", true], ["steel", false]]) {
    const s = bigShot([wall({ material, height: "full", path: polyline([[-6, -3], [-6, 3]]) })]);
    const t = behind(s, -4.2, 1.4);
    const log = run(s, (k) => (k === 0 ? BIG : {}), steps(1));
    const splashed = log.filter((e) => e.type === "tank-hit" && e.target === t.id && e.cause === "splash");
    assert.equal(splashed.length > 0, hurt, `${material}: ${JSON.stringify(splashed)}`);
  }
  const far = bigShot([wall({ material: "masonry", height: "full", path: polyline([[-6, -3], [-6, 3]]) })]);
  const t = behind(far, -1, 2.5);
  const log = run(far, (k) => (k === 0 ? BIG : {}), steps(1));
  assert.ok(!log.some((e) => e.type === "tank-hit" && e.target === t.id), "beyond the splash radius nothing lands");
});

test("a big shot at open ground bursts at the tapped point and splashes there", () => {
  const s = grounded(sim(OPEN));
  const p = s.state.player;
  p.tx = 1;
  p.ty = 0;
  const point = { x: p.x + 8, y: p.y };
  const t = behind(s, point.x + 0.6, point.y + 1.9);
  const log = run(s, (k) => (k === 0 ? { ...BIG, aimPoint: point } : {}), steps(1));
  const burst = log.find((e) => e.type === "shot-expired" && e.cause === "range");
  assert.ok(burst, "the shell stops at the tapped point");
  assert.ok(Math.hypot(burst.x - point.x, burst.y - point.y) < 0.5, JSON.stringify(burst));
  assert.ok(log.some((e) => e.type === "tank-hit" && e.target === t.id && e.cause === "splash"));
  const drone = fireShell(s.state.shells, p, [], { dx: 1, dy: 0, speed: DRONE.speed, damage: DRONE.damage, kind: "drone" });
  assert.equal(drone.splash, 0);
  assert.equal(drone.breach, undefined);
});
