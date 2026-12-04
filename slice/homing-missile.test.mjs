import test from "node:test";
import assert from "node:assert/strict";
import {
  HOMING_MISSILE,
  createMissileTarget,
  createSlice,
  stepSlice,
} from "./game-slice.mjs";

const TIME_TOLERANCE = 1e-9;

function launchAction(target) {
  return {
    launchMissile: {
      position: { x: 0, y: 0, altitude: 1.5 },
      target,
    },
  };
}

function movingTargetHit(fps) {
  const dt = 1 / fps;
  const slice = createSlice();
  const target = createMissileTarget({ x: 18, y: 2, health: 3 });
  const events = [];
  for (let tick = 0; tick < Math.ceil(4 * fps); tick += 1) {
    target.y += 2 * dt;
    events.push(...stepSlice(slice, tick === 0 ? launchAction(target) : {}, dt));
  }
  return { slice, target, events };
}

function lostTargetReplay(fps, lostAt, duration) {
  const dt = 1 / fps;
  const slice = createSlice();
  const target = createMissileTarget({ x: 18, y: 2, health: 3 });
  const events = [];
  let time = 0;
  for (let tick = 0; tick < Math.ceil(duration * fps); tick += 1) {
    events.push(...stepSlice(slice, tick === 0 ? launchAction(target) : {}, dt));
    time += dt;
    if (time >= lostAt) target.active = false;
  }
  return { slice, target, events };
}

test("homing missile constants match the Godot projectile", () => {
  assert.equal(HOMING_MISSILE.speed, 12);
  assert.equal(HOMING_MISSILE.damage, 2);
  assert.equal(HOMING_MISSILE.lifetime, 8);
  assert.equal(HOMING_MISSILE.initialHeight, 3);
  assert.equal(HOMING_MISSILE.turnRate, 2);
  assert.equal(HOMING_MISSILE.collisionRadius, 0.2);
  assert.equal(HOMING_MISSILE.explosionLifetime, 1);
});

test("homing missile replay hits a moving target, applies two damage and cleans up at 30 and 60 fps", () => {
  const runs = [30, 60].map(movingTargetHit);
  for (const { slice, target, events } of runs) {
    const types = events.map((event) => event.type);
    assert.ok(types.includes("missile-launched"));
    assert.ok(types.includes("missile-homing"));
    const impact = events.find((event) => event.type === "missile-impact");
    assert.ok(impact, "expected a target impact");
    assert.equal(impact.damage, 2);
    assert.equal(impact.targetHealth, 1);
    assert.equal(target.health, 1);
    assert.ok(target.y > 6, `target should have moved during flight, got y=${target.y}`);
    assert.ok(impact.at < 3, `impact should happen during the replay, got ${impact.at}`);
    assert.equal(slice.missiles.length, 0);
    assert.equal(slice.counters.missileHits, 1);
    const cleanup = events.find((event) => event.type === "missile-cleanup");
    assert.ok(cleanup, "expected explosion cleanup");
    assert.equal(cleanup.cause, "target");
    assert.ok(cleanup.at - impact.at >= 1 - TIME_TOLERANCE, `cleanup at ${cleanup.at}, impact at ${impact.at}`);
    assert.equal(slice.effects.length, 0);
    assert.equal(slice.counters.missilesCleaned, 1);
  }
  const impacts = runs.map(({ events }) => events.find((event) => event.type === "missile-impact"));
  assert.equal(impacts[0].damage, impacts[1].damage);
  assert.equal(impacts[0].targetHealth, impacts[1].targetHealth);
});

test("homing missile replay continues without damage when the target disappears and cleans the ground impact", () => {
  for (const fps of [30, 60]) {
    const { slice, target, events } = lostTargetReplay(fps, 1.5, 4);
    const types = events.map((event) => event.type);
    assert.ok(types.includes("missile-target-lost"));
    assert.ok(types.includes("missile-ground-impact"));
    assert.equal(events.some((event) => event.type === "missile-impact"), false);
    assert.equal(target.health, 3);
    assert.equal(slice.missiles.length, 0);
    assert.equal(slice.counters.missileHits, 0);
    const ground = events.find((event) => event.type === "missile-ground-impact");
    const cleanup = events.find((event) => event.type === "missile-cleanup");
    assert.ok(ground, "expected a ground impact after the target disappeared");
    assert.ok(cleanup, "expected explosion cleanup");
    assert.equal(cleanup.cause, "ground");
    assert.ok(cleanup.at - ground.at >= 1 - TIME_TOLERANCE, `cleanup at ${cleanup.at}, ground impact at ${ground.at}`);
    assert.equal(slice.effects.length, 0);
    assert.equal(slice.counters.missilesCleaned, 1);
  }
});

test("homing missile lifetime expiry removes the flight object and then the explosion after one second", () => {
  for (const fps of [30, 60]) {
    const { slice, target, events } = lostTargetReplay(fps, 1, 9.2);
    assert.equal(events.some((event) => event.type === "missile-impact"), false);
    assert.equal(target.health, 3);
    const expired = events.find((event) => event.type === "missile-expired");
    assert.ok(expired, "expected lifetime expiry");
    assert.ok(expired.at >= 8, `expiry before lifetime: ${expired.at}`);
    const cleanup = events.find((event) => event.type === "missile-cleanup");
    assert.ok(cleanup, "expected explosion cleanup");
    assert.equal(cleanup.cause, "lifetime");
    assert.ok(cleanup.at - expired.at >= 1 - TIME_TOLERANCE, `cleanup at ${cleanup.at}, expiry at ${expired.at}`);
    assert.equal(slice.missiles.length, 0);
    assert.equal(slice.effects.length, 0);
    assert.equal(slice.counters.missilesCleaned, 1);
  }
});
