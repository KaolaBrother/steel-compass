import test from "node:test";
import assert from "node:assert/strict";
import {
  HOMING_MISSILE,
  createMissileTarget,
  createSlice,
  launchHomingMissile,
  stepSlice,
} from "./game-slice.mjs";
import { GRID } from "./stage-layouts.mjs";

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
  assert.equal(HOMING_MISSILE.explosionRadius, 1.6);
});

test("missile explosion effect records the configured blast radius", () => {
  const slice = createSlice();
  const target = createMissileTarget({ x: 18, y: 2, health: 1 });
  const missile = launchHomingMissile(slice, { target, explosionRadius: 2.4 });
  assert.equal(missile.explosionRadius, 2.4);
  let effect = null;
  for (let tick = 0; tick < 300 && !effect; tick += 1) {
    stepSlice(slice, {}, 1 / 60);
    effect = slice.effects.find((entry) => entry.type === "missile-explosion") ?? null;
  }
  assert.ok(effect, "expected a missile-explosion effect record");
  assert.equal(effect.radius, 2.4);
});

test("missile explosion effect defaults to the shared blast radius", () => {
  const slice = createSlice();
  const target = createMissileTarget({ x: 18, y: 2, health: 1 });
  launchHomingMissile(slice, { target });
  let effect = null;
  for (let tick = 0; tick < 300 && !effect; tick += 1) {
    stepSlice(slice, {}, 1 / 60);
    effect = slice.effects.find((entry) => entry.type === "missile-explosion") ?? null;
  }
  assert.ok(effect, "expected a missile-explosion effect record");
  assert.equal(effect.radius, HOMING_MISSILE.explosionRadius);
});

test("a missile impact identifies the enemy that received the hit", () => {
  const slice = createSlice({ enemies: [{ x: 0, y: 0, speed: 0 }] });
  const target = slice.enemies[0];
  launchHomingMissile(slice, { position: { x: 0, y: 0, altitude: 0.3 }, target });
  const events = stepSlice(slice, {}, 1 / 60);
  assert.equal(events.find((event) => event.type === "missile-impact")?.faction, "enemy");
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

function stageWith(entries) {
  const cells = Array.from({ length: GRID.rows }, () => Array(GRID.columns).fill("empty"));
  for (const [column, row, element] of entries) cells[row][column] = element;
  return { level: 99, table: "MISSILE_TEST_MAP", cells };
}

function straightMissile(slice, target, altitude, vertical) {
  const missile = launchHomingMissile(slice, {
    position: { x: 0, y: 4, altitude },
    target,
    turnRate: 0,
  });
  missile.phase = "homing";
  missile.dx = 0;
  missile.dy = -1;
  missile.dAltitude = vertical;
  const length = Math.hypot(missile.dx, missile.dy, missile.dAltitude);
  missile.dx /= length;
  missile.dy /= length;
  missile.dAltitude /= length;
  return missile;
}

function runFlight(slice, seconds, dt) {
  const events = [];
  for (let tick = 0; tick < Math.ceil(seconds / dt); tick += 1) {
    events.push(...stepSlice(slice, {}, dt));
  }
  return events;
}

function wall(slice, column, row) {
  return slice.stage.walls.get(`${column},${row}`);
}

test("a low homing missile contacts a brick before its target at 30 and 60 fps", () => {
  for (const fps of [30, 60]) {
    const dt = 1 / fps;
    const slice = createSlice({ stage: stageWith([[6, 6, "brick"], [7, 6, "brick"]]) });
    const target = createMissileTarget({ x: 0, y: -4, health: 3 });
    straightMissile(slice, target, 0.8, 0);
    const events = runFlight(slice, 2, dt);
    const brick = wall(slice, 6, 6);
    const neighbor = wall(slice, 7, 6);
    const wallHits = events.filter((event) => event.type === "wall-hit");
    const wallImpacts = events.filter((event) => event.type === "missile-wall-impact");
    assert.equal(wallHits.length, 1);
    assert.equal(wallImpacts.length, 1);
    assert.deepEqual([wallHits[0].column, wallHits[0].row], [6, 6]);
    assert.equal(wallHits[0].element, "brick");
    assert.equal(wallHits[0].destroyed, true);
    assert.equal(wallImpacts[0].id, "missile-1");
    assert.equal(events.some((event) => event.type === "missile-impact"), false);
    assert.equal(target.health, 3);
    assert.equal(brick.alive, false);
    assert.equal(neighbor.alive, true);
    assert.equal(neighbor.health, 2);
    assert.equal(slice.missiles.length, 0);
    assert.equal(slice.counters.missileHits, 0);
    assert.equal(slice.counters.wallsRemoved, 1);
    assert.equal(slice.counters.bricksRemoved, 1);
    const cleanup = events.find((event) => event.type === "missile-cleanup");
    assert.ok(cleanup, "expected the wall explosion cleanup");
    assert.equal(cleanup.cause, "wall");
  }
});

test("a higher homing flight clears the brick and reaches the target at 30 and 60 fps", () => {
  for (const fps of [30, 60]) {
    const dt = 1 / fps;
    const slice = createSlice({ stage: stageWith([[6, 6, "brick"]]) });
    const target = createMissileTarget({ x: 0, y: -4, health: 3 });
    straightMissile(slice, target, 1.2, -0.03);
    const events = runFlight(slice, 2, dt);
    const brick = wall(slice, 6, 6);
    const impacts = events.filter((event) => event.type === "missile-impact");
    assert.equal(impacts.length, 1);
    assert.equal(impacts[0].targetHealth, 1);
    assert.equal(target.health, 1);
    assert.equal(events.some((event) => event.type === "wall-hit"), false);
    assert.equal(events.some((event) => event.type === "missile-wall-impact"), false);
    assert.equal(brick.alive, true);
    assert.equal(brick.health, 2);
    assert.equal(slice.counters.missileHits, 1);
  }
});

test("steel survives the first missile contact and falls to the second without touching its neighbor", () => {
  for (const fps of [30, 60]) {
    const dt = 1 / fps;
    const slice = createSlice({ stage: stageWith([[6, 6, "steel"], [7, 6, "brick"]]) });
    const target = createMissileTarget({ x: 0, y: -4, health: 5 });
    straightMissile(slice, target, 0.8, 0);
    const first = runFlight(slice, 1.5, dt);
    const steel = wall(slice, 6, 6);
    const neighbor = wall(slice, 7, 6);
    const firstHit = first.find((event) => event.type === "wall-hit");
    assert.ok(firstHit, "expected the first steel contact");
    assert.equal(firstHit.element, "steel");
    assert.equal(firstHit.destroyed, false);
    assert.equal(firstHit.missileHits, 1);
    assert.equal(steel.alive, true);
    assert.equal(steel.health, 999);
    assert.equal(steel.missileHits, 1);
    assert.equal(target.health, 5);
    assert.equal(first.some((event) => event.type === "missile-impact"), false);

    straightMissile(slice, target, 0.8, 0);
    const second = runFlight(slice, 1.5, dt);
    const secondHit = second.find((event) => event.type === "wall-hit");
    assert.ok(secondHit, "expected the second steel contact");
    assert.equal(secondHit.element, "steel");
    assert.equal(secondHit.destroyed, true);
    assert.ok(second.some((event) => event.type === "wall-destroyed" && event.element === "steel"));
    assert.equal(steel.alive, false);
    assert.equal(neighbor.alive, true);
    assert.equal(neighbor.health, 2);
    assert.equal(target.health, 5);
    assert.equal(slice.counters.wallsRemoved, 1);
    assert.equal(slice.counters.bricksRemoved, 0);
    assert.equal(second.filter((event) => event.type === "missile-wall-impact").length, 1);
    assert.equal(second.some((event) => event.type === "missile-impact"), false);
  }
});


test("water collides only within its low collider while trees stay unreachable at 30 and 60 fps", () => {
  for (const fps of [30, 60]) {
    const dt = 1 / fps;
    const lowWater = createSlice({ stage: stageWith([[6, 6, "water"]]) });
    const lowTarget = createMissileTarget({ x: 0, y: -4, health: 3 });
    straightMissile(lowWater, lowTarget, 0.2, 0);
    const lowEvents = runFlight(lowWater, 1, dt);
    const lowHit = lowEvents.find((event) => event.type === "wall-hit");
    assert.ok(lowHit, "expected the low water contact");
    assert.equal(lowHit.element, "water");
    assert.equal(lowHit.destroyed, false);
    assert.equal(lowTarget.health, 3);
    assert.equal(wall(lowWater, 6, 6).alive, true);

    const highWater = createSlice({ stage: stageWith([[6, 6, "water"]]) });
    const highTarget = createMissileTarget({ x: 0, y: -4, health: 3 });
    straightMissile(highWater, highTarget, 0.6, 0);
    const highEvents = runFlight(highWater, 1, dt);
    assert.equal(highEvents.some((event) => event.type === "wall-hit" && event.element === "water"), false);
    assert.equal(highEvents.filter((event) => event.type === "missile-impact").length, 1);
    assert.equal(highTarget.health, 1);

    const treeSlice = createSlice({ stage: stageWith([[6, 6, "trees"]]) });
    const treeTarget = createMissileTarget({ x: 0, y: -4, health: 3 });
    straightMissile(treeSlice, treeTarget, 0.2, 0);
    const treeEvents = runFlight(treeSlice, 1, dt);
    assert.equal(treeEvents.some((event) => event.type === "wall-hit" && event.element === "trees"), false);
    assert.equal(treeEvents.filter((event) => event.type === "missile-impact").length, 1);
    assert.equal(treeTarget.health, 1);
    assert.equal(wall(treeSlice, 6, 6).alive, true);
    assert.equal(wall(treeSlice, 6, 6).health, 1);
  }
});

test("wall impacts carry the firing source and a low flight ends on the boundary steel", () => {
  for (const fps of [30, 60]) {
    const dt = 1 / fps;
    const slice = createSlice({
      stage: stageWith([[6, 6, "brick"]]),
      enemies: [{ variant: "boss", x: 2, y: 2, direction: "up", directionChangeTime: 99, speed: 0 }],
    });
    const target = createMissileTarget({ x: 0, y: -4, health: 3 });
    const missile = straightMissile(slice, target, 0.8, 0);
    const [boss] = slice.enemies;
    missile.source = boss;
    const events = runFlight(slice, 1, dt);
    const hit = events.find((event) => event.type === "wall-hit");
    const destroyed = events.find((event) => event.type === "wall-destroyed");
    assert.equal(hit.source, "enemy");
    assert.equal(hit.enemy, boss.id);
    assert.equal(destroyed.source, "enemy");
    assert.equal(destroyed.enemy, boss.id);

    const boundarySlice = createSlice({ stage: stageWith([]) });
    straightMissile(boundarySlice, null, 0.8, 0);
    const boundaryEvents = runFlight(boundarySlice, 2, dt);
    const boundaryHit = boundaryEvents.find((event) => event.type === "wall-hit");
    assert.ok(boundaryHit, "expected the boundary contact");
    assert.equal(boundaryHit.element, "boundary");
    assert.ok(Math.abs(boundaryHit.y + 13.3) < 1e-6, `boundary y ${boundaryHit.y}`);
    assert.equal(boundaryEvents.filter((event) => event.type === "missile-wall-impact").length, 1);
    assert.equal(boundaryEvents.some((event) => event.type === "missile-expired"), false);
  }
});

test("stage reload restores missile wall damage while ordinary brick shots keep their two-hit rule", () => {
  for (const fps of [30, 60]) {
    const dt = 1 / fps;
    const stage = stageWith([[6, 6, "brick"], [8, 6, "steel"]]);
    const slice = createSlice({ stage });
    const target = createMissileTarget({ x: 0, y: -4, health: 3 });
    straightMissile(slice, target, 0.8, 0);
    runFlight(slice, 1, dt);
    assert.equal(wall(slice, 6, 6).alive, false);

    const reloaded = createSlice({ stage, player: { x: 0, y: 4, direction: "up", invincible: 0 } });
    assert.equal(wall(reloaded, 6, 6).alive, true);
    assert.equal(wall(reloaded, 6, 6).health, 2);
    assert.equal(wall(reloaded, 6, 6).missileHits, 0);
    assert.equal(wall(reloaded, 8, 6).missileHits, 0);
    const shotEvents = [];
    for (let shot = 0; shot < 2; shot += 1) {
      while (reloaded.fireCooldown > 0) shotEvents.push(...stepSlice(reloaded, {}, dt));
      shotEvents.push(...stepSlice(reloaded, { fire: true }, dt));
      while (reloaded.shots.length > 0) shotEvents.push(...stepSlice(reloaded, {}, dt));
    }
    const brickHits = shotEvents.filter((event) => event.type === "wall-hit" && event.element === "brick");
    assert.equal(brickHits.length, 2);
    assert.equal(brickHits[0].destroyed, false);
    assert.equal(brickHits[1].destroyed, true);
    assert.equal(wall(reloaded, 6, 6).alive, false);
    assert.equal(wall(reloaded, 8, 6).health, 999);
  }
});

test("a lost-target missile still resolves terrain without a target impact", () => {
  for (const fps of [30, 60]) {
    const dt = 1 / fps;
    const slice = createSlice({ stage: stageWith([[6, 6, "brick"]]) });
    const target = createMissileTarget({ x: 0, y: -4, health: 3, active: false });
    straightMissile(slice, target, 0.8, 0);
    const events = runFlight(slice, 1.5, dt);
    assert.ok(events.some((event) => event.type === "missile-target-lost"));
    assert.equal(events.some((event) => event.type === "missile-impact"), false);
    assert.equal(events.filter((event) => event.type === "missile-wall-impact").length, 1);
    assert.equal(target.health, 3);
    assert.equal(wall(slice, 6, 6).alive, false);
  }
});
