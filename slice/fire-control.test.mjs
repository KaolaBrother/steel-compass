import assert from "node:assert/strict";
import test from "node:test";

import { armTank, createBallistics, createShellState, fireShell, stepShells } from "./ballistics.mjs";
import {
  createFireControl,
  intercept,
  selectTarget,
  stepEnemyGun,
  stepFireControl,
  threatAhead,
} from "./fire-control.mjs";
import { createTank, createWorld } from "./kinematics.mjs";
import { ARMOUR, FIRE, GUNS, SIM, UNITS } from "./tuning.mjs";

const DEG = Math.PI / 180;
const OPEN = { solids: [], tiers: [], ramps: [], surfaces: [], props: [] };

function tank(world, id, faction, unit, x, y, fx = 0, fy = 1) {
  return armTank(createTank(world, { id, faction, hull: UNITS[unit].hull, x, y, fx, fy }), unit);
}

function angleBetween(ax, ay, bx, by) {
  const c = Math.max(-1, Math.min(1, ax * bx + ay * by));
  return Math.acos(c) / DEG;
}

function crossingShot(distance, speed, lead = true) {
  const world = createWorld(OPEN);
  const ctx = createBallistics(OPEN, world);
  const state = createShellState();
  const shooter = tank(world, 1, "player", "player", 0, 0);
  const target = tank(world, 2, "enemy", "basic", -8, distance, 1, 0);
  target.invincible = Infinity;
  target.vx = speed;
  target.vy = 0;
  const fc = createFireControl();
  const tanks = [shooter, target];
  const events = [];
  let fired = null;
  for (let step = 0; step < 6 / SIM.dt; step += 1) {
    target.x += target.vx * SIM.dt;
    const shot = stepFireControl(fc, shooter, { move: null, aim: null, fire: fired === null }, { tanks });
    if (shot && lead) fired = fireShell(state, shooter, events);
    if (shot && !lead) fired = fireShell(state, shooter, events, { dx: target.x, dy: target.y });
    stepShells(ctx, state, tanks, events);
    if (fired && state.shells.length === 0) break;
  }
  return { fired, hits: events.filter((e) => e.type === "armour-hit" && e.target === 2) };
}

test("the intercept solves the crossing quadratic and caps the lead", () => {
  const out = { x: 0, y: 0, t: 0, exact: false };
  assert.ok(intercept(out, 0, 0, 0, 12, 4, 0, 22));
  const t = out.t;
  const hx = 4 * t;
  const hy = 12;
  assert.ok(Math.abs(Math.hypot(hx, hy) - 22 * t) < 1e-9);
  assert.ok(Math.abs(out.x - hx / Math.hypot(hx, hy)) < 1e-12);
  assert.equal(out.exact, true);

  assert.ok(intercept(out, 0, 0, 0, 40, 6, 0, 14));
  assert.equal(out.t, FIRE.leadCap);
  assert.equal(out.exact, false);

  assert.ok(intercept(out, 0, 0, 0, 10, 0, 30, 14));
  assert.equal(out.exact, false);
  assert.equal(out.t, FIRE.leadCap);
});

test("a smart-aim shot hits a target crossing at constant speed at 6, 12 and 18 m", () => {
  for (const distance of [6, 12, 18]) {
    for (const speed of [3, 5.6, -4.4]) {
      const { fired, hits } = crossingShot(distance, speed);
      assert.ok(fired, `${distance} m at ${speed} m/s fires`);
      assert.equal(hits.length, 1, `${distance} m at ${speed} m/s hits`);
    }
    if (distance > 6) assert.equal(crossingShot(distance, 5.6, false).hits.length, 0, `${distance} m without lead misses`);
  }
});

test("auto-aim picks the nearest enemy unit and holds the lock until another is 15 % closer", () => {
  const world = createWorld(OPEN);
  const shooter = tank(world, 1, "player", "player", 0, 0);
  const near = tank(world, 2, "enemy", "basic", -3, 10);
  const far = tank(world, 3, "enemy", "basic", 8, 14);
  const fc = createFireControl();
  assert.equal(selectTarget(fc, shooter, [far, near]).id, near.id);
  const d = Math.hypot(near.x, near.y);
  for (const [share, switches] of [[0.9, false], [0.87, false], [0.86, true], [0.7, true]]) {
    fc.target = near.id;
    const l = Math.hypot(far.x, far.y);
    far.x *= (d * share) / l;
    far.y *= (d * share) / l;
    assert.equal(selectTarget(fc, shooter, [near, far]).id, switches ? far.id : near.id, `${share} of the locked distance`);
    far.x = 8;
    far.y = 14;
  }
});

test("a bunker is never locked while an enemy unit is in range, and is the fallback when none is", () => {
  const world = createWorld(OPEN);
  const shooter = tank(world, 1, "player", "player", 0, 0);
  const bunker = tank(world, 2, "enemy", "basic", 0, 4);
  bunker.strongpoint = true;
  const enemy = tank(world, 3, "enemy", "basic", 0, -20);
  const fc = createFireControl();
  stepFireControl(fc, shooter, { aim: null }, { tanks: [shooter, bunker, enemy] });
  assert.equal(fc.target, enemy.id, "the far tank wins over the near bunker");
  stepFireControl(fc, shooter, { aim: null }, { tanks: [shooter, bunker, enemy], visible: (a, b) => b !== enemy });
  assert.equal(fc.target, bunker.id, "an unseen tank leaves the bunker as the target");
  enemy.y = -(FIRE.range + 1);
  stepFireControl(fc, shooter, { aim: null }, { tanks: [shooter, bunker, enemy] });
  assert.equal(fc.target, bunker.id, "a tank out of range leaves the bunker as the target");
});

test("held fire waits until the barrel is within 4° of the solution", () => {
  const world = createWorld(OPEN);
  const shooter = tank(world, 1, "player", "player", 0, 0, 0, 1);
  shooter.tx = 0;
  shooter.ty = -1;
  const target = tank(world, 2, "enemy", "basic", 5, 12);
  const tanks = [shooter, target];
  const fc = createFireControl();
  let firedAt = -1;
  const offAtStep = [];
  for (let step = 0; step < 120 && firedAt < 0; step += 1) {
    const before = angleBetween(shooter.tx, shooter.ty, ...unit(target.x, target.y));
    if (stepFireControl(fc, shooter, { aim: null, fire: true }, { tanks })) firedAt = step;
    offAtStep.push([before, angleBetween(shooter.tx, shooter.ty, fc.sx, fc.sy)]);
  }
  assert.ok(firedAt > 0);
  assert.ok(offAtStep[firedAt][1] <= FIRE.holdCone + 1e-9);
  for (let s = 0; s < firedAt; s += 1) assert.ok(offAtStep[s][1] > FIRE.holdCone, `step ${s} waits`);
});

function unit(x, y) {
  const l = Math.hypot(x, y);
  return [x / l, y / l];
}

test("fire shoots along the barrel, never along the manual input", () => {
  const world = createWorld(OPEN);
  const state = createShellState();
  const shooter = tank(world, 1, "player", "player", 0, 0, 0, 1);
  const fc = createFireControl();
  const shot = stepFireControl(fc, shooter, { aim: { x: 127, y: 0 }, fire: true }, { tanks: [shooter] });
  assert.equal(shot, true);
  const shell = fireShell(state, shooter, null);
  assert.ok(shell.dx < 0.2 && shell.dy > 0.9, `shell ${shell.dx},${shell.dy} follows the barrel`);
  assert.ok(angleBetween(shell.dx, shell.dy, 1, 0) > 80);
  assert.equal(fc.reload, GUNS.cannon.reload);
  assert.equal(stepFireControl(fc, shooter, { aim: { x: 127, y: 0 }, fire: true }, { tanks: [shooter] }), false);
});

test("a fire request without a big-cannon charge does not shoot, and no request never shoots", () => {
  const world = createWorld(OPEN);
  const shooter = tank(world, 1, "player", "player", 0, 0, 0, 1);
  const target = tank(world, 2, "enemy", "basic", 0, 12);
  const fc = createFireControl();
  for (let step = 0; step < 60; step += 1) {
    assert.equal(stepFireControl(fc, shooter, { aim: null, fire: true }, { tanks: [shooter, target], big: false }), false);
    assert.equal(stepFireControl(fc, shooter, { aim: null }, { tanks: [shooter, target], big: true }), false);
  }
  assert.equal(fc.target, target.id);
  assert.equal(stepFireControl(fc, shooter, { aim: null, fire: true }, { tanks: [shooter, target], big: true }), true);
});

test("a manual aim snaps to an intercept within 6° only when assist is set", () => {
  const world = createWorld(OPEN);
  const target = tank(world, 2, "enemy", "basic", 0, 12);
  const sol = { x: 0, y: 0, t: 0, exact: false };
  for (const [offset, assist, snaps] of [[5, true, true], [5, false, false], [7, true, false], [-5.5, true, true]]) {
    const shooter = tank(world, 1, "player", "player", 0, 0, 0, 1);
    const fc = createFireControl();
    intercept(sol, 0, 0, target.x, target.y, 0, 0, GUNS.cannon.speed);
    const a = Math.atan2(sol.y, sol.x) + offset * DEG;
    const aim = { x: Math.round(Math.cos(a) * 127), y: Math.round(Math.sin(a) * 127) };
    for (let step = 0; step < 60; step += 1) stepFireControl(fc, shooter, { aim, assist }, { tanks: [shooter, target] });
    const toSolution = angleBetween(shooter.tx, shooter.ty, sol.x, sol.y);
    const [ax, ay] = unit(aim.x, aim.y);
    const toAim = angleBetween(shooter.tx, shooter.ty, ax, ay);
    if (snaps) assert.ok(toSolution < 1e-6, `${offset}° assist=${assist} snaps`);
    else assert.ok(toAim < 1e-6, `${offset}° assist=${assist} follows the aim`);
  }
});

test("a threat is ahead when the nearest visible enemy in range sits inside the hull's front arc", () => {
  const world = createWorld(OPEN);
  const me = tank(world, 1, "player", "player", 0, 0, 0, 1);
  const at = (deg, d, id = 2) => tank(world, id, "enemy", "basic", Math.sin(deg * DEG) * d, Math.cos(deg * DEG) * d);
  assert.equal(threatAhead(me, [me, at(0, 10)], null), true);
  assert.equal(threatAhead(me, [me, at(ARMOUR.frontArc - 1, 10)], null), true);
  assert.equal(threatAhead(me, [me, at(1 - ARMOUR.frontArc, 10)], null), true);
  assert.equal(threatAhead(me, [me, at(ARMOUR.frontArc + 1, 10)], null), false);
  assert.equal(threatAhead(me, [me, at(180, 10)], null), false);
  assert.equal(threatAhead(me, [me, at(0, FIRE.range - 0.5)], null), true);
  assert.equal(threatAhead(me, [me, at(0, FIRE.range + 0.5)], null), false);
  assert.equal(threatAhead(me, [me, at(0, 10)], () => false), false, "an enemy out of sight is no threat ahead");
  assert.equal(threatAhead(me, [me], null), false);
  assert.equal(threatAhead(me, [me, tank(world, 4, "player", "player", 0, 5)], null), false);
  assert.equal(threatAhead(me, [me, at(0, 12, 2), at(180, 6, 3)], null), false, "the nearest enemy is behind");
  assert.equal(threatAhead(me, [me, at(180, 12, 2), at(0, 6, 3)], null), true, "the nearest enemy is ahead");
});

test("an enemy gun glints for 0.3 s before every shot and waits for its sight delay", () => {
  const world = createWorld(OPEN);
  const enemy = tank(world, 2, "enemy", "basic", 0, 0, 0, 1);
  const player = tank(world, 1, "player", "player", 0, 12);
  const fc = createFireControl();
  const events = [];
  const shots = [];
  const glints = [];
  for (let step = 0; step < 600; step += 1) {
    const ready = step >= 30;
    const before = events.length;
    if (stepEnemyGun(fc, enemy, { target: player, fire: true, ready }, { events, at: step })) shots.push(step);
    for (const e of events.slice(before)) if (e.type === "barrel-glint") glints.push(step);
  }
  assert.ok(shots.length >= 2);
  assert.ok(glints[0] >= 30);
  const glintSteps = Math.round(FIRE.glint / SIM.dt);
  assert.equal(glints.length, shots.length + (glints.length > shots.length ? 1 : 0));
  shots.forEach((s, k) => assert.equal(s - glints[k], glintSteps, `shot ${k}`));
  for (let k = 1; k < shots.length; k += 1) {
    assert.ok((shots[k] - shots[k - 1]) * SIM.dt >= GUNS.light.reload + FIRE.glint - 1e-9);
  }

  const cancel = createFireControl();
  let fired = false;
  for (let step = 0; step < 60; step += 1) {
    if (stepEnemyGun(cancel, enemy, { target: player, fire: step < 5, ready: true }, { events: [] })) fired = true;
  }
  assert.equal(fired, false);
  assert.equal(cancel.glint, 0);
});
