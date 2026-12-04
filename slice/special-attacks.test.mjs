import test from "node:test";
import assert from "node:assert/strict";
import {
  BONUS,
  BONUS_PRESENTATION,
  BONUS_TYPES,
  BONUS_VISUALS,
  MISSILE_STRIKE,
  applyBonusEffect,
  callAirSupport,
  createSlice,
  spawnEnemy,
  startMissileStrike,
  stepSlice,
} from "./game-slice.mjs";
import { createBomberPass, isBomberPassComplete, normalizeMapBounds } from "./bomber-pass.mjs";
import { STAGES } from "./stage-layouts.mjs";

const LEVEL1 = STAGES[0];
const LEVEL2 = STAGES[1];
const EPS = 1e-6;
const FRAMES = [1 / 30, 1 / 60];

function rngQueue(values, fallback = 0.99) {
  let index = 0;
  return () => (index < values.length ? values[index++] : fallback);
}

function run(slice, seconds, dt, action = {}) {
  const events = [];
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) events.push(...stepSlice(slice, action, dt));
  return events;
}

function collectBonus(slice, type, dt) {
  slice.bonuses.push({
    id: `bonus-test-${type}`,
    x: slice.player.x,
    y: slice.player.y,
    type,
    lifetime: BONUS.lifetime,
    collected: false,
    age: 0,
    spin: 0,
    bob: 0,
    visible: true,
  });
  return stepSlice(slice, {}, dt);
}

function dropBonus(slice, type) {
  const bonus = {
    id: `bonus-test-${type}`,
    x: slice.player.x + 5,
    y: slice.player.y,
    type,
    lifetime: BONUS.lifetime,
    collected: false,
    age: 0,
    spin: 0,
    bob: 0,
    visible: true,
  };
  slice.bonuses.push(bonus);
  return bonus;
}

test("strike and presentation constants match the traced Godot values", () => {
  assert.equal(MISSILE_STRIKE.count, 10);
  assert.equal(MISSILE_STRIKE.interval, 2.0);
  assert.equal(MISSILE_STRIKE.altitude, 1.5);
  assert.equal(MISSILE_STRIKE.damage, 2);
  assert.equal(BONUS_PRESENTATION.boxSize, 1.0);
  assert.equal(BONUS_PRESENTATION.boxColor, 0xcccccc);
  assert.equal(BONUS_PRESENTATION.lightEnergy, 1.0);
  assert.equal(BONUS_PRESENTATION.lightRange, 3.0);
  assert.equal(BONUS_PRESENTATION.spinSpeed, 1.0);
  assert.equal(BONUS_PRESENTATION.bobHeight, 0.3);
  assert.equal(BONUS_PRESENTATION.bobSpeed, 2.0);
  assert.equal(BONUS_PRESENTATION.blinkBelow, 5.0);
});

test("every reachable bonus type has a generated visual recipe", () => {
  assert.deepEqual(Object.keys(BONUS_VISUALS).sort(), [...BONUS_TYPES].sort());
  for (const type of BONUS_TYPES) {
    const visual = BONUS_VISUALS[type];
    assert.equal(typeof visual.symbol, "string");
    assert.equal(typeof visual.color, "number");
  }
  assert.equal(BONUS_VISUALS["missile-strike"].symbol, "missile");
  assert.equal(BONUS_VISUALS["air-support"].symbol, "bomber");
});

test("a live bonus spins, bobs within the traced amplitude and blinks under five seconds", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ player: { x: 0, y: 0 }, rng: rngQueue([]) });
    const bonus = dropBonus(slice, "extra-life");
    const early = run(slice, 2, dt);
    assert.equal(early.some((event) => event.type === "bonus-collected"), false);
    assert.ok(bonus.spin >= 2 - EPS && bonus.spin <= 2 + dt + EPS, `spin ${bonus.spin}`);
    let bobMax = 0;
    const bobSteps = Math.round(10 / dt);
    for (let i = 0; i < bobSteps; i += 1) {
      stepSlice(slice, {}, dt);
      bobMax = Math.max(bobMax, Math.abs(bonus.bob));
    }
    assert.ok(bobMax <= BONUS_PRESENTATION.bobHeight + EPS, `bob ${bobMax}`);
    assert.equal(bonus.visible, true, "still solid above the blink threshold");
    while (bonus.lifetime > BONUS_PRESENTATION.blinkBelow) stepSlice(slice, {}, dt);
    const flips = [bonus.visible];
    for (let i = 0; i < Math.round(4 / dt) && slice.bonuses.includes(bonus); i += 1) {
      stepSlice(slice, {}, dt);
      flips.push(bonus.visible);
    }
    assert.ok(flips.includes(false), "the box blinks under 5 s of lifetime");
  }
});

test("collecting each reachable type once applies its effect and visual", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: LEVEL1,
      wave: { remaining: 0, spawns: [], playerSpawn: { x: 0, y: 0 } },
      rng: rngQueue([]),
    });
    slice.score = 400;
    for (const type of BONUS_TYPES) {
      const events = collectBonus(slice, type, dt);
      const collected = events.find((event) => event.type === "bonus-collected");
      const applied = events.find((event) => event.type === "bonus-effect-applied");
      assert.ok(collected && collected.bonusType === type, `collected ${type}`);
      assert.ok(applied && applied.bonusType === type, `applied ${type}`);
      assert.ok(BONUS_VISUALS[type], `visual recipe for ${type}`);
    }
    assert.equal(slice.counters.bonusesCollected, BONUS_TYPES.length);
    assert.ok(slice.player.invincible > 9 && slice.player.invincible <= 10, `invincible ${slice.player.invincible}`);
    assert.equal(slice.player.rapidFire, true);
    assert.ok(slice.missileStrike !== null);
    assert.equal(slice.bomberPasses.length, 1);
    assert.equal(slice.lives, 31);
    assert.equal(slice.score, 400, "collections grant no score by themselves");
  }
});

test("missile-strike fires ten missiles two seconds apart then completes", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [
        { variant: "basic", x: -4, y: -4, direction: "right", directionChangeTime: 99, speed: 0 },
        { variant: "fast", x: 6, y: 6, direction: "left", directionChangeTime: 99, speed: 0 },
      ],
      player: { x: 0, y: 0, invincible: 60 },
      rng: rngQueue([]),
    });
    const first = run(slice, dt, dt, { missileStrike: true });
    assert.ok(first.some((event) => event.type === "missile-strike-started"));
    const launches = first.filter((event) => event.type === "missile-launched" && event.strike === true);
    assert.equal(launches.length, 1, "the first missile fires immediately");
    assert.equal(launches[0].strikeLaunched, 1);
    assert.equal(launches[0].strikeMax, 10);
    assert.equal(launches[0].damage, 2);
    assert.equal(launches[0].altitude, 1.5);
    assert.ok(slice.enemies.some((enemy) => enemy.id === launches[0].target));
    const rest = run(slice, 21, dt);
    const all = rest.filter((event) => event.type === "missile-launched" && event.strike === true);
    assert.equal(all.length, 9, `nine more launches, got ${all.length}`);
    const gaps = [launches[0], ...all].map((event, index, list) =>
      index === 0 ? null : event.at - list[index - 1].at).slice(1);
    for (const gap of gaps) {
      assert.ok(gap >= 2 - 2 * dt - EPS && gap <= 2 + 2 * dt + EPS, `cadence ${gap} @${1 / dt}fps`);
    }
    assert.ok(rest.some((event) => event.type === "missile-strike-complete" && event.launched === 10));
    assert.equal(slice.missileStrike, null);
    assert.equal(slice.counters.missilesLaunched, 10);
    const tail = run(slice, 2.5, dt);
    assert.equal(tail.some((event) => event.type === "missile-launched" && event.strike === true), false);
  }
});

test("a second trigger while the strike runs is consumed without restarting", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "basic", x: -4, y: -4, direction: "right", directionChangeTime: 99, speed: 0 }],
      player: { x: 0, y: 0, invincible: 60 },
      rng: rngQueue([]),
    });
    startMissileStrike(slice);
    run(slice, 2.2, dt);
    assert.equal(slice.missileStrike.launched, 2);
    startMissileStrike(slice);
    assert.equal(slice.missileStrike.launched, 2, "the running sequence is not restarted");
    const again = run(slice, 2.2, dt);
    const relaunch = again.filter((event) => event.type === "missile-launched" && event.strike === true);
    assert.equal(relaunch.length, 1);
    assert.equal(relaunch[0].strikeLaunched, 3);
    assert.equal(slice.counters.missileStrikes, 1);
    const collect = collectBonus(slice, "missile-strike", dt);
    assert.ok(collect.some((event) => event.type === "bonus-effect-applied"));
    assert.equal(slice.missileStrike.launched, 3);
  }
});

test("the strike stalls with no live enemy and resumes on the next launch tick", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ player: { x: 0, y: 0, invincible: 60 }, rng: rngQueue([]) });
    startMissileStrike(slice);
    const quiet = run(slice, 4.5, dt);
    assert.equal(quiet.some((event) => event.type === "missile-launched"), false, "no targets, no launches");
    assert.ok(slice.missileStrike !== null, "the sequence stays active while stalled");
    spawnEnemy(slice, { variant: "basic", x: -4, y: -4, direction: "right", directionChangeTime: 99, speed: 0 });
    const resumed = run(slice, 2.5, dt);
    const launch = resumed.find((event) => event.type === "missile-launched" && event.strike === true);
    assert.ok(launch, "a fresh target resumes the stalled sequence");
    assert.equal(launch.strikeLaunched, 1);
  }
});

test("a strike missile whose target disappears flies on and lands", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "basic", x: -4, y: -4, direction: "right", directionChangeTime: 99, speed: 0 }],
      player: { x: 0, y: 0, invincible: 60 },
      rng: rngQueue([]),
    });
    startMissileStrike(slice);
    const missile = slice.missiles[0];
    assert.ok(missile, "the first strike missile is in flight");
    const target = missile.target;
    target.takeDamage(99);
    const events = run(slice, 9, dt);
    const lost = events.find((event) => event.type === "missile-target-lost" && event.id === missile.id);
    assert.ok(lost, "expected missile-target-lost");
    assert.equal(events.some((event) => event.type === "missile-impact" && event.id === missile.id), false);
    const ended = events.some(
      (event) => (event.type === "missile-ground-impact" || event.type === "missile-expired") && event.id === missile.id,
    );
    assert.ok(ended, "the lost missile still lands or expires");
    assert.ok(slice.missiles.every((entry) => entry.id !== missile.id));
  }
});

test("air-support spawns a bomber pass that drops bombs on the playfield", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ player: { x: 0, y: 0, invincible: 60 }, rng: rngQueue([]) });
    const events = run(slice, dt, dt, { airSupport: true });
    const called = events.find((event) => event.type === "air-support-called");
    assert.ok(called, "expected air-support-called");
    assert.equal(called.id, "air-support-1");
    assert.equal(slice.bomberPasses.length, 1);
    assert.equal(slice.counters.airSupportCalled, 1);
    const pass = slice.bomberPasses[0].pass;
    assert.deepEqual(pass.bounds, { minX: -20, maxX: 20, minZ: -20, maxZ: 20 });
    const flight = [...run(slice, 8, dt), ...run(slice, 12, dt)];
    assert.ok(flight.some((event) => event.type === "bomber-entered-map" && event.pass === called.id));
    assert.ok(flight.some((event) => event.type === "bomb-dropped" && event.pass === called.id));
    assert.ok(flight.some((event) => event.type === "air-support-complete" && event.id === called.id));
    assert.equal(slice.bomberPasses.length, 0);
    assert.ok(isBomberPassComplete(pass));
  }
});

test("air-support bombs damage enemies and the player alike, sparing the invincible", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      bounds: { x: -20, y: -20, w: 40, h: 40 },
      player: { x: 0, y: 0, health: 3, invincible: 0 },
      enemies: [
        { variant: "basic", x: -9, y: 0, direction: "right", directionChangeTime: 99, speed: 0, thinkTime: 99, fireCooldown: 99 },
        { variant: "basic", x: -6, y: 0, direction: "right", directionChangeTime: 99, speed: 0, thinkTime: 99, fireCooldown: 99 },
        { variant: "basic", x: -3, y: 0, direction: "right", directionChangeTime: 99, speed: 0, thinkTime: 99, fireCooldown: 99 },
        { variant: "basic", x: 3, y: 0, direction: "right", directionChangeTime: 99, speed: 0, thinkTime: 99, fireCooldown: 99 },
        { variant: "basic", x: 6, y: 0, direction: "right", directionChangeTime: 99, speed: 0, thinkTime: 99, fireCooldown: 99 },
        { variant: "basic", x: 9, y: 0, direction: "right", directionChangeTime: 99, speed: 0, thinkTime: 99, fireCooldown: 99 },
      ],
      rng: rngQueue([]),
    });
    const pass = createBomberPass({
      bounds: normalizeMapBounds(slice.bounds),
      side: "left",
      laneFraction: 0.5,
      seed: 7,
    });
    slice.bomberPasses.push({ id: "air-support-test", pass });
    const events = run(slice, 8, dt);
    const damaged = events.filter((event) => event.type === "target-damaged");
    const enemyHit = damaged.find((event) => event.kind === "enemy");
    const playerHit = damaged.find((event) => event.kind === "player" && event.targetId === "player");
    assert.ok(damaged.length > 0, "expected at least one blast hit");
    assert.ok(enemyHit, "expected a bomb blast to reach an enemy");
    assert.equal(enemyHit.damage, 2);
    assert.ok(playerHit, "expected friendly fire to reach the player");
    assert.equal(playerHit.damage, 2);
    assert.equal(slice.player.health, 1);
    assert.ok(
      events.some(
        (event) => event.type === "target-damage-ignored" && event.kind === "player" && event.reason === "invincible",
      ),
      "the 1.5 s window turns a later bomb into an ignored hit",
    );

    const shielded = createSlice({
      bounds: { x: -20, y: -20, w: 40, h: 40 },
      player: { x: 0, y: 0, health: 3, invincible: 60 },
      rng: rngQueue([]),
    });
    const shieldedPass = createBomberPass({
      bounds: normalizeMapBounds(shielded.bounds),
      side: "left",
      laneFraction: 0.5,
      seed: 7,
    });
    shielded.bomberPasses.push({ id: "air-support-shielded", pass: shieldedPass });
    const shieldedEvents = run(shielded, 8, dt);
    assert.equal(shieldedEvents.some((event) => event.type === "target-damaged" && event.kind === "player"), false);
    assert.equal(shielded.player.health, 3);
  }
});

test("a bomb that downs the wave player resolves the death books", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      bounds: { x: -20, y: -20, w: 40, h: 40 },
      wave: { remaining: 0, spawns: [], playerSpawn: { x: -8, y: 0 } },
      player: { x: 0, y: 0, health: 2, invincible: 0 },
      rng: rngQueue([]),
    });
    const pass = createBomberPass({
      bounds: normalizeMapBounds(slice.bounds),
      side: "left",
      laneFraction: 0.5,
      seed: 7,
    });
    slice.bomberPasses.push({ id: "air-support-test", pass });
    let guard = 0;
    const events = [];
    while (slice.player.active !== false && guard < 2000) {
      guard += 1;
      events.push(...stepSlice(slice, {}, dt));
    }
    assert.equal(slice.player.active, false, "the pass should down the exposed player");
    assert.ok(events.some((event) => event.type === "player-destroyed"), "expected player-destroyed");
    assert.equal(slice.lives, 29);
    const tail = run(slice, 2.5, dt);
    assert.ok(tail.some((event) => event.type === "player-respawned"));
  }
});

test("stage change and restart leave no strike or air-support state behind", () => {
  for (const dt of FRAMES) {
    const run1 = createSlice({
      stage: LEVEL1,
      wave: true,
      enemies: [{ variant: "basic", x: -6, y: -6, direction: "right", directionChangeTime: 99, speed: 0 }],
      player: { invincible: 60 },
      rng: rngQueue([]),
    });
    applyBonusEffect(run1, "missile-strike");
    applyBonusEffect(run1, "air-support");
    run(run1, 1, dt);
    assert.ok(run1.missiles.length >= 1 || run1.missileStrike !== null);
    assert.equal(run1.bomberPasses.length, 1);
    const next = createSlice({ stage: LEVEL2, wave: { score: run1.score, lives: run1.lives }, rng: rngQueue([]) });
    assert.equal(next.missileStrike, null);
    assert.equal(next.bomberPasses.length, 0);
    assert.equal(next.missiles.length, 0);
    const nextEvents = run(next, 6, dt);
    assert.equal(nextEvents.some((event) => event.type === "missile-launched"), false);
    assert.equal(nextEvents.some((event) => event.type === "bomb-dropped"), false);
    const fresh = createSlice({ stage: LEVEL1, wave: true, rng: rngQueue([]) });
    assert.equal(fresh.missileStrike, null);
    assert.equal(fresh.bomberPasses.length, 0);
    assert.equal(fresh.counters.missileStrikes, 0);
    assert.equal(fresh.counters.airSupportCalled, 0);
  }
});
