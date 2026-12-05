import test from "node:test";
import assert from "node:assert/strict";
import {
  BONUS,
  BONUS_EFFECT,
  applyBonusEffect,
  createSlice,
  spawnEnemy,
  stepSlice,
} from "./game-slice.mjs";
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
  });
  return stepSlice(slice, {}, dt);
}

test("effect constants match the traced Godot values", () => {
  assert.equal(BONUS_EFFECT.invincibilityDuration, 10);
  assert.equal(BONUS_EFFECT.rapidFireDuration, 60);
  assert.equal(BONUS_EFFECT.rapidFireBurstDelay, 0.1);
  assert.equal(BONUS_EFFECT.freezeDuration, 10);
});

test("collecting a box applies its effect on the same step", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ player: { x: 0, y: 0, invincible: 0 }, rng: rngQueue([]) });
    const events = collectBonus(slice, "invincibility", dt);
    const collected = events.find((event) => event.type === "bonus-collected");
    const applied = events.find((event) => event.type === "bonus-effect-applied");
    assert.ok(collected, "expected bonus-collected");
    assert.ok(applied, "expected bonus-effect-applied");
    assert.equal(collected.bonusType, "invincibility");
    assert.equal(applied.bonusType, "invincibility");
    assert.equal(applied.effect, "invincibility");
    assert.equal(applied.duration, 10);
    assert.ok(events.indexOf(applied) > events.indexOf(collected));
    assert.equal(slice.counters.bonusesCollected, 1);
    assert.equal(slice.player.invincible, BONUS_EFFECT.invincibilityDuration);
  }
});

test("missile-strike and air-support bank charges through the bonus dispatch", () => {
  for (const dt of FRAMES) {
    const strikeSlice = createSlice({ player: { x: 0, y: 0 }, rng: rngQueue([]) });
    const strikeEvents = collectBonus(strikeSlice, "missile-strike", dt);
    const strikeApplied = strikeEvents.find((event) => event.type === "bonus-effect-applied");
    assert.ok(strikeApplied, "expected bonus-effect-applied for missile-strike");
    assert.equal(strikeApplied.effect, "ability-charge");
    assert.equal(strikeApplied.ability, "missileStrike");
    assert.equal(strikeApplied.count, 1);
    assert.equal(strikeApplied.full, false);
    const strikeCollected = strikeEvents.find((event) => event.type === "bonus-collected");
    assert.equal(strikeCollected.ability, "missileStrike");
    assert.equal(strikeCollected.count, 1);
    assert.equal(strikeCollected.full, false);
    assert.equal(strikeEvents.some((event) => event.type === "missile-strike-started"), false);
    assert.equal(strikeSlice.missileStrike, null, "banking never starts the sequence");
    assert.equal(strikeSlice.abilityCharges.missileStrike, 1);
    assert.equal(strikeSlice.activeBonuses.length, 0);
    const airSlice = createSlice({ player: { x: 0, y: 0 }, rng: rngQueue([]) });
    const airEvents = collectBonus(airSlice, "air-support", dt);
    const airApplied = airEvents.find((event) => event.type === "bonus-effect-applied");
    assert.ok(airApplied, "expected bonus-effect-applied for air-support");
    assert.equal(airApplied.effect, "ability-charge");
    assert.equal(airApplied.ability, "airSupport");
    assert.equal(airEvents.some((event) => event.type === "air-support-called"), false);
    assert.equal(airSlice.bomberPasses.length, 0, "banking never starts the pass");
    assert.equal(airSlice.abilityCharges.airSupport, 1);
    assert.equal(airSlice.activeBonuses.length, 0);
  }
});

test("invincibility protects for 10 s then decays", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ player: { x: 0, y: 0, invincible: 0, health: 3 }, rng: rngQueue([]) });
    applyBonusEffect(slice, "invincibility");
    assert.equal(slice.player.invincible, BONUS_EFFECT.invincibilityDuration);
    assert.equal(slice.activeBonuses.length, 1);
    const blocked = run(slice, 0.5, dt, {
      fireShot: { x: -6, y: 0, direction: "right", faction: "enemy", damage: 1 },
    });
    const hit = blocked.find((event) => event.type === "tank-hit" && event.target === "player");
    assert.ok(hit, "expected an enemy shot to reach the player");
    assert.equal(hit.blocked, true);
    assert.equal(hit.damage, 0);
    assert.equal(slice.player.health, 3);
    const tail = run(slice, 10.2, dt);
    assert.equal(slice.player.invincible, 0);
    const expired = tail.find((event) => event.type === "bonus-effect-expired");
    assert.ok(expired, "expected the registry entry to expire");
    assert.equal(expired.effect, "invincibility");
    assert.ok(expired.at >= 10 - EPS && expired.at <= 10 + 2 * dt + EPS, `expired at ${expired.at}`);
    const hurt = run(slice, 0.5, dt, {
      fireShot: { x: -6, y: 0, direction: "right", faction: "enemy", damage: 1 },
    });
    const hit2 = hurt.find((event) => event.type === "tank-hit" && event.target === "player");
    assert.ok(hit2);
    assert.equal(hit2.blocked, false);
    assert.equal(hit2.damage, 1);
    assert.equal(slice.player.health, 2);
  }
});

test("a second invincibility resets the timer to a full 10 s", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ player: { x: 0, y: 0, invincible: 0 }, rng: rngQueue([]) });
    applyBonusEffect(slice, "invincibility");
    run(slice, 5, dt);
    assert.ok(slice.player.invincible <= 5 + EPS && slice.player.invincible > 0);
    applyBonusEffect(slice, "invincibility");
    assert.equal(slice.player.invincible, BONUS_EFFECT.invincibilityDuration);
    assert.equal(slice.activeBonuses.length, 2);
  }
});

test("eagle-shield applies 60 s rapid fire: one press fires three rounds on the 0.5 s cadence", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ player: { x: 0, y: 0, direction: "right", invincible: 0 }, rng: rngQueue([]) });
    applyBonusEffect(slice, "eagle-shield");
    assert.equal(slice.player.rapidFire, true);
    assert.equal(slice.player.savedFireCooldown, 0);
    const events = run(slice, 0.8, dt, { fire: true });
    const fired = events.filter((event) => event.type === "shot-fired" && event.source === "player");
    assert.equal(fired.length, 6, `expected two presses of three rounds, got ${fired.length}`);
    const [a, b, c] = fired;
    const gap = c.at - a.at;
    assert.ok(gap >= 0.2 - EPS && gap <= 0.2 + 2 * dt + EPS, `burst span ${gap} @${1 / dt}fps`);
    for (const shot of fired.slice(0, 3)) {
      assert.equal(shot.direction, "right");
      assert.equal(shot.source, "player");
    }
    assert.ok(b.at > a.at, "burst rounds are spaced");
  }
});

test("rapid-fire presses inside the cooldown stay lost and expiry restores the saved cooldown", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ player: { x: 0, y: 0, direction: "right", invincible: 0 }, rng: rngQueue([]) });
    stepSlice(slice, { fire: true }, dt);
    run(slice, 0.2, dt);
    const saved = slice.fireCooldown;
    assert.ok(saved > 0 && saved <= 0.5 + EPS, `saved cooldown ${saved}`);
    applyBonusEffect(slice, "eagle-shield");
    assert.equal(slice.player.savedFireCooldown, saved);
    const mid = run(slice, 0.9, dt, { fire: true });
    const midFired = mid.filter((event) => event.type === "shot-fired" && event.source === "player");
    assert.ok(midFired.length >= 3, "the press after the cooldown still bursts");
    let guard = 0;
    while (slice.player.rapidFire && guard < 4000) {
      guard += 1;
      stepSlice(slice, {}, dt);
    }
    assert.equal(slice.player.rapidFire, false);
    assert.ok(
      Math.abs(slice.fireCooldown - saved) < EPS,
      `expiry restores the saved cooldown ${saved}, got ${slice.fireCooldown}`,
    );
    run(slice, saved + dt, dt);
    const after = run(slice, 0.4, dt, { fire: true });
    const afterFired = after.filter((event) => event.type === "shot-fired" && event.source === "player");
    assert.equal(afterFired.length, 1, "a press after expiry fires a single round");
    assert.equal(slice.pendingBursts.length, 0);
  }
});

test("stacked rapid-fire collections end the effect at the first entry's expiry", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ player: { x: 0, y: 0, invincible: 0 }, rng: rngQueue([]) });
    applyBonusEffect(slice, "eagle-shield");
    run(slice, 30, dt);
    applyBonusEffect(slice, "eagle-shield");
    assert.equal(slice.activeBonuses.length, 2);
    const tail = run(slice, 30.2, dt);
    assert.equal(slice.player.rapidFire, false, "first entry expiry ends the effect");
    const expiries = tail.filter((event) => event.type === "bonus-effect-expired" && event.effect === "rapid-fire");
    assert.equal(expiries.length >= 1, true);
    const tail2 = run(slice, 30.2, dt);
    const second = tail2.find((event) => event.type === "bonus-effect-expired" && event.effect === "rapid-fire");
    assert.ok(second, "the second stacked entry still expires on its own clock");
    assert.equal(slice.player.rapidFire, false);
  }
});

test("a pending burst round is cancelled when the player dies or rapid fire ends", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ player: { x: 0, y: 0, direction: "right", invincible: 0 }, rng: rngQueue([]) });
    applyBonusEffect(slice, "eagle-shield");
    stepSlice(slice, { fire: true }, dt);
    assert.equal(slice.pendingBursts.length, 2);
    slice.player.active = false;
    const events = run(slice, 0.4, dt);
    assert.equal(events.some((event) => event.type === "shot-fired" && event.source === "player"), false);
    assert.equal(slice.pendingBursts.length, 0);
  }
});

test("freeze-enemies freezes every live enemy for 10 s and spares later spawns", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [
        { variant: "basic", x: -6, y: -6, direction: "right", directionChangeTime: 99 },
        { variant: "fast", x: 6, y: 6, direction: "left", directionChangeTime: 99 },
      ],
      player: { x: 0, y: 0, invincible: 60 },
      rng: rngQueue([]),
    });
    const [first, second] = slice.enemies;
    const events = collectBonus(slice, "freeze-enemies", dt);
    const applied = events.find((event) => event.type === "bonus-effect-applied");
    assert.ok(applied, "expected bonus-effect-applied");
    assert.equal(applied.effect, "freeze-enemies");
    assert.equal(applied.duration, 10);
    assert.equal(first.frozen, true);
    assert.equal(second.frozen, true);
    assert.ok(first.frozenTimer > 9 && first.frozenTimer <= 10 + EPS, `frozenTimer ${first.frozenTimer}`);
    assert.deepEqual(slice.activeBonuses[0].targets, [first.id, second.id]);
    const [x0, y0] = [first.x, first.y];
    const during = run(slice, 1.5, dt);
    assert.equal(first.x, x0);
    assert.equal(first.y, y0);
    assert.equal(during.some((event) => event.type === "enemy-shot-fired"), false);
    const late = spawnEnemy(slice, { variant: "basic", x: 2, y: 2, direction: "right", directionChangeTime: 99 });
    run(slice, 0.5, dt);
    assert.equal(late.frozen, false);
    assert.ok(late.x > 2, "the late spawn keeps driving");
    const tail = run(slice, 8.6, dt);
    const expired = tail.find((event) => event.type === "bonus-effect-expired" && event.effect === "freeze-enemies");
    assert.ok(expired, "expected the registry entry to expire");
    assert.equal(first.frozen, false);
    assert.equal(second.frozen, false);
    assert.ok(first.x > x0, "the enemy resumes after the timer");
  }
});

test("freeze re-applied to a frozen enemy restarts its own timer", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "basic", x: -6, y: -6, direction: "right", directionChangeTime: 99 }],
      player: { x: 0, y: 0, invincible: 60 },
      rng: rngQueue([]),
    });
    const [enemy] = slice.enemies;
    applyBonusEffect(slice, "freeze-enemies");
    run(slice, 6, dt);
    assert.ok(enemy.frozenTimer <= 4 + EPS, `frozenTimer ${enemy.frozenTimer}`);
    applyBonusEffect(slice, "freeze-enemies");
    assert.ok(enemy.frozenTimer > 9, `re-freeze refreshes to 10, got ${enemy.frozenTimer}`);
    assert.equal(slice.activeBonuses.length, 2);
  }
});

test("extra-life adds one wave life instantly with no timer entry", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ stage: LEVEL1, wave: true, rng: rngQueue([]) });
    assert.equal(slice.lives, 30);
    const events = collectBonus(slice, "extra-life", dt);
    const applied = events.find((event) => event.type === "bonus-effect-applied");
    assert.ok(applied);
    assert.equal(applied.bonusType, "extra-life");
    assert.equal(applied.lives, 31);
    assert.equal(slice.lives, 31);
    assert.equal(slice.activeBonuses.length, 0);
    assert.equal(slice.score, 0);
    const tail = run(slice, 1, dt);
    assert.equal(tail.some((event) => event.type === "bonus-effect-expired"), false);
  }
});

test("collecting the timed effects never touches score or lives", () => {
  for (const dt of FRAMES) {
    for (const type of ["invincibility", "eagle-shield", "freeze-enemies"]) {
      const slice = createSlice({ stage: LEVEL1, wave: true, rng: rngQueue([]) });
      slice.score = 700;
      collectBonus(slice, type, dt);
      assert.equal(slice.score, 700);
      assert.equal(slice.lives, 30);
    }
  }
});

test("a destroyed player respawns without rapid fire while its registry entry dies silently", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      wave: { remaining: 0, spawns: [], playerSpawn: { x: 0, y: 0 } },
      player: { invincible: 0 },
      rng: rngQueue([]),
    });
    applyBonusEffect(slice, "eagle-shield");
    assert.equal(slice.player.rapidFire, true);
    slice.player.health = 1;
    const hit = run(slice, 0.5, dt, {
      fireShot: { x: slice.player.x - 3, y: slice.player.y, direction: "right", faction: "enemy", damage: 1 },
    });
    assert.ok(hit.some((event) => event.type === "player-destroyed"), "expected player-destroyed");
    assert.equal(slice.lives, 29);
    const respawn = run(slice, 2.2, dt);
    const respawned = respawn.find((event) => event.type === "player-respawned");
    assert.ok(respawned, "expected player-respawned");
    assert.equal(respawned.invincible, 1.0);
    assert.equal(slice.player.rapidFire, false);
    const tail = run(slice, 58.5, dt);
    const expired = tail.find((event) => event.type === "bonus-effect-expired" && event.effect === "rapid-fire");
    assert.ok(expired, "the stale entry still expires on its own clock");
    assert.equal(slice.player.rapidFire, false);
    assert.equal(slice.fireCooldown, 0);
  }
});

test("stage change and restart leave no timed effect active", () => {
  for (const dt of FRAMES) {
    const run1 = createSlice({
      stage: LEVEL1,
      wave: true,
      enemies: [{ variant: "basic", x: -6, y: -6, direction: "right" }],
      rng: rngQueue([]),
    });
    applyBonusEffect(run1, "invincibility");
    applyBonusEffect(run1, "eagle-shield");
    applyBonusEffect(run1, "freeze-enemies");
    run1.score = 1500;
    run1.lives = 7;
    const next = createSlice({ stage: LEVEL2, wave: { score: run1.score, lives: run1.lives }, rng: rngQueue([]) });
    assert.equal(next.score, 1500);
    assert.equal(next.lives, 7);
    assert.equal(next.player.invincible, 1.0);
    assert.equal(next.player.rapidFire, false);
    assert.equal(next.activeBonuses.length, 0);
    assert.equal(next.pendingBursts.length, 0);
    const nextEvents = run(next, 2, dt);
    assert.equal(nextEvents.some((event) => event.type === "bonus-effect-expired"), false);
    assert.equal(next.enemies.every((enemy) => !enemy.frozen), true);
    const fresh = createSlice({ stage: LEVEL1, wave: true, rng: rngQueue([]) });
    assert.equal(fresh.score, 0);
    assert.equal(fresh.lives, 30);
    assert.equal(fresh.player.rapidFire, false);
    assert.equal(fresh.activeBonuses.length, 0);
  }
});

test("invincibleSource distinguishes spawn, hit grace and pickup immunity through expiry and respawn", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      wave: { remaining: 0, spawns: [], playerSpawn: { x: 0, y: 0 } },
      rng: rngQueue([]),
    });
    assert.equal(slice.player.invincible, 1.0);
    assert.equal(slice.player.invincibleSource, "spawn");

    run(slice, 1.1, dt);
    assert.equal(slice.player.invincible, 0);
    assert.equal(slice.player.invincibleSource, null);

    run(slice, 0.3, dt, {
      fireShot: { x: -2.5, y: 0, direction: "right", faction: "enemy", damage: 1 },
    });
    assert.equal(slice.player.health, 2);
    assert.ok(slice.player.invincible > 0);
    assert.equal(slice.player.invincibleSource, "hit");

    run(slice, 1.6, dt);
    assert.equal(slice.player.invincible, 0);
    assert.equal(slice.player.invincibleSource, null);

    collectBonus(slice, "invincibility", dt);
    assert.equal(slice.player.invincible, BONUS_EFFECT.invincibilityDuration);
    assert.equal(slice.player.invincibleSource, "pickup");

    run(slice, 10.2, dt);
    assert.equal(slice.player.invincible, 0);
    assert.equal(slice.player.invincibleSource, null);

    applyBonusEffect(slice, "eagle-shield");
    assert.equal(slice.player.rapidFire, true);
    slice.player.health = 1;
    run(slice, 0.3, dt, {
      fireShot: { x: -2.5, y: 0, direction: "right", faction: "enemy", damage: 1 },
    });
    assert.equal(slice.player.active, false);
    assert.equal(slice.player.invincible, 0);
    assert.equal(slice.player.invincibleSource, null);
    assert.equal(slice.player.rapidFire, false);

    run(slice, 2.2, dt);
    assert.equal(slice.player.active, true);
    assert.ok(slice.player.invincible > 0);
    assert.equal(slice.player.invincibleSource, "spawn");
  }
});
