import test from "node:test";
import assert from "node:assert/strict";
import {
  BONUS,
  BONUS_EFFECT,
  WALL_HALF_EXTENT,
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

test("effect constants carry the rebalanced pickup windows", () => {
  assert.equal(BONUS_EFFECT.invincibilityDuration, 6);
  assert.equal(BONUS_EFFECT.rapidFireDuration, 8);
  assert.equal(BONUS_EFFECT.rapidFireBurstDelay, 0.1);
  assert.equal(BONUS_EFFECT.freezeDuration, 4);
  assert.equal(BONUS_EFFECT.freezeBossDuration, 2);
  assert.equal(BONUS_EFFECT.heavyShellCount, 3);
  assert.equal(BONUS_EFFECT.heavyShellBonusDamage, 1);
});

test("a heavy shell shot carries its heavy marker and a plain shot does not", () => {
  for (const dt of FRAMES) {
    const heavy = createSlice({ player: { invincible: 0 }, rng: rngQueue([]) });
    applyBonusEffect(heavy, "heavy-shell");
    const heavyShot = run(heavy, dt, dt, { fire: true }).find((event) => event.type === "shot-fired");
    assert.ok(heavyShot, "expected heavy shot-fired");
    assert.equal(heavyShot.heavy, true);
    assert.equal(heavy.heavyShell, 2);
    const plain = createSlice({ player: { invincible: 0 }, rng: rngQueue([]) });
    const plainShot = run(plain, dt, dt, { fire: true }).find((event) => event.type === "shot-fired");
    assert.ok(plainShot, "expected plain shot-fired");
    assert.equal("heavy" in plainShot, false);
  }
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
    assert.equal(applied.duration, 6);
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

test("invincibility protects for 6 s then decays", () => {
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
    const tail = run(slice, 6.2, dt);
    assert.equal(slice.player.invincible, 0);
    const expired = tail.find((event) => event.type === "bonus-effect-expired");
    assert.ok(expired, "expected the registry entry to expire");
    assert.equal(expired.effect, "invincibility");
    assert.ok(expired.at >= 6 - EPS && expired.at <= 6 + 2 * dt + EPS, `expired at ${expired.at}`);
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

test("a second invincibility refreshes to a full 6 s across the original expiry", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ player: { x: 0, y: 0, invincible: 0 }, rng: rngQueue([]) });
    applyBonusEffect(slice, "invincibility");
    run(slice, 5, dt);
    assert.ok(slice.player.invincible <= 1 + EPS && slice.player.invincible > 0);
    applyBonusEffect(slice, "invincibility");
    assert.equal(slice.player.invincible, BONUS_EFFECT.invincibilityDuration);
    run(slice, 6.2, dt);
    assert.equal(slice.player.invincible, 0);
    const events = collectBonus(slice, "invincibility", dt);
    assert.ok(events.some((event) => event.type === "bonus-collected" && event.bonusType === "invincibility"));
    assert.equal(slice.player.invincible, BONUS_EFFECT.invincibilityDuration);
    assert.equal(slice.player.invincibleSource, "pickup");
  }
});

test("eagle-shield applies 8 s triple fire: one press fires three rounds on the 0.5 s cadence", () => {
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

test("a repeated eagle-shield refills the 8 s window and no earlier timer can cancel it", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ player: { x: 0, y: 0, invincible: 0 }, rng: rngQueue([]) });
    applyBonusEffect(slice, "eagle-shield");
    run(slice, 5, dt);
    applyBonusEffect(slice, "eagle-shield");
    assert.equal(slice.player.rapidFire, true);
    assert.equal(slice.activeBonuses.length, 1, "a repeat refills the same registry entry");
    assert.ok(slice.activeBonuses[0].timer > 8 - EPS - 2 * dt && slice.activeBonuses[0].timer <= 8 + EPS);
    const mid = run(slice, 3.6, dt);
    assert.equal(slice.player.rapidFire, true, "past the first collection's original expiry");
    assert.equal(
      mid.some((event) => event.type === "bonus-effect-expired" && event.effect === "rapid-fire"),
      false,
      "no earlier timer fires at the original expiry",
    );
    run(slice, 4.6, dt);
    assert.equal(slice.player.rapidFire, false, "the refreshed 8 s window ends it");
    assert.equal(slice.activeBonuses.length, 0);
    const events = collectBonus(slice, "eagle-shield", dt);
    assert.ok(events.some((event) => event.type === "bonus-collected" && event.bonusType === "eagle-shield"));
    assert.equal(slice.player.rapidFire, true, "a fresh collection re-arms after expiry");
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

test("freeze-enemies freezes every live enemy for 4 s, a boss for 2 s, and spares later spawns", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [
        { variant: "basic", x: -6, y: -6, direction: "right", directionChangeTime: 99 },
        { variant: "fast", x: 6, y: 6, direction: "left", directionChangeTime: 99 },
        { variant: "boss", x: 0, y: -10, direction: "down", directionChangeTime: 99 },
      ],
      player: { x: 0, y: 0, invincible: 60 },
      rng: rngQueue([]),
    });
    const [first, second, boss] = slice.enemies;
    const events = collectBonus(slice, "freeze-enemies", dt);
    const applied = events.find((event) => event.type === "bonus-effect-applied");
    assert.ok(applied, "expected bonus-effect-applied");
    assert.equal(applied.effect, "freeze-enemies");
    assert.equal(applied.duration, 4);
    assert.equal(applied.bossDuration, 2);
    assert.equal(first.frozen, true);
    assert.equal(second.frozen, true);
    assert.equal(boss.frozen, true);
    assert.ok(first.frozenTimer > 3 && first.frozenTimer <= 4 + EPS, `frozenTimer ${first.frozenTimer}`);
    assert.ok(boss.frozenTimer > 1 && boss.frozenTimer <= 2 + EPS, `boss frozenTimer ${boss.frozenTimer}`);
    assert.deepEqual(slice.activeBonuses[0].targets, [first.id, second.id, boss.id]);
    const [x0, y0] = [first.x, first.y];
    const during = run(slice, 1.5, dt);
    assert.equal(first.x, x0);
    assert.equal(first.y, y0);
    assert.equal(during.some((event) => event.type === "enemy-shot-fired"), false);
    const late = spawnEnemy(slice, { variant: "basic", x: 2, y: 2, direction: "right", directionChangeTime: 99 });
    run(slice, 0.7, dt);
    assert.equal(late.frozen, false);
    assert.ok(late.x > 2, "the late spawn keeps driving");
    assert.equal(boss.frozen, false, "the boss's two seconds are up while normals stay frozen");
    assert.equal(first.frozen, true);
    const tail = run(slice, 2.2, dt);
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
    run(slice, 2, dt);
    assert.ok(enemy.frozenTimer <= 2 + EPS, `frozenTimer ${enemy.frozenTimer}`);
    applyBonusEffect(slice, "freeze-enemies");
    assert.ok(enemy.frozenTimer > 3, `re-freeze refreshes to 4, got ${enemy.frozenTimer}`);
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

test("a destroyed player respawns with heavy shells and triple fire cleared while the stage ward holds", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      wave: { remaining: 0, spawns: [], playerSpawn: { x: 0, y: 0 } },
      player: { invincible: 0 },
      rng: rngQueue([]),
    });
    applyBonusEffect(slice, "eagle-shield");
    collectBonus(slice, "heavy-shell", dt);
    collectBonus(slice, "eagle-ward", dt);
    assert.equal(slice.player.rapidFire, true);
    assert.equal(slice.heavyShell, 3);
    assert.equal(slice.eagleWard, true);
    slice.player.health = 1;
    const hit = run(slice, 0.5, dt, {
      fireShot: { x: slice.player.x - 3, y: slice.player.y, direction: "right", faction: "enemy", damage: 1 },
    });
    assert.ok(hit.some((event) => event.type === "player-destroyed"), "expected player-destroyed");
    assert.equal(slice.lives, 29);
    assert.equal(slice.heavyShell, 0, "death clears Heavy Shell");
    assert.equal(slice.eagleWard, true, "death preserves the stage Ward");
    assert.equal(
      slice.activeBonuses.some((entry) => entry.type === "rapid-fire"),
      false,
      "death removes the triple-fire registry entry",
    );
    const respawn = run(slice, 2.2, dt);
    const respawned = respawn.find((event) => event.type === "player-respawned");
    assert.ok(respawned, "expected player-respawned");
    assert.equal(respawned.invincible, 1.0);
    assert.equal(slice.player.rapidFire, false);
    assert.equal(slice.eagleWard, true, "the ward survives the respawn too");
    const tail = run(slice, 8.5, dt);
    assert.equal(
      tail.some((event) => event.type === "bonus-effect-expired" && event.effect === "rapid-fire"),
      false,
      "no stale triple-fire expiry follows the death",
    );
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
    applyBonusEffect(run1, "heavy-shell");
    applyBonusEffect(run1, "eagle-ward");
    const next = createSlice({ stage: LEVEL2, wave: { score: run1.score, lives: run1.lives }, rng: rngQueue([]) });
    assert.equal(next.score, 1500);
    assert.equal(next.lives, 7);
    assert.equal(next.player.invincible, 1.0);
    assert.equal(next.player.rapidFire, false);
    assert.equal(next.activeBonuses.length, 0);
    assert.equal(next.pendingBursts.length, 0);
    assert.equal(next.heavyShell, 0, "stage advance clears the shell count");
    assert.equal(next.eagleWard, false, "stage advance clears the Ward");
    const nextEvents = run(next, 2, dt);
    assert.equal(nextEvents.some((event) => event.type === "bonus-effect-expired"), false);
    assert.equal(next.enemies.every((enemy) => !enemy.frozen), true);
    const fresh = createSlice({ stage: LEVEL1, wave: true, rng: rngQueue([]) });
    assert.equal(fresh.score, 0);
    assert.equal(fresh.lives, 30);
    assert.equal(fresh.player.rapidFire, false);
    assert.equal(fresh.activeBonuses.length, 0);
    assert.equal(fresh.heavyShell, 0);
    assert.equal(fresh.eagleWard, false);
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

    run(slice, 6.2, dt);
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

test("heavy-shell collection arms three heavy pulls and a repeat refills to three", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ player: { x: 0, y: 0, direction: "right", invincible: 0 }, rng: rngQueue([]) });
    const events = collectBonus(slice, "heavy-shell", dt);
    assert.ok(events.some((event) => event.type === "bonus-collected" && event.bonusType === "heavy-shell"));
    const applied = events.find((event) => event.type === "bonus-effect-applied");
    assert.ok(applied, "expected bonus-effect-applied");
    assert.equal(applied.effect, "heavy-shell");
    assert.equal(applied.count, 3);
    assert.equal(slice.heavyShell, 3);
    stepSlice(slice, { fire: true }, dt);
    assert.equal(slice.heavyShell, 2);
    applyBonusEffect(slice, "heavy-shell");
    assert.equal(slice.heavyShell, 3, "a repeat refills to three");
  }
});

test("heavy pulls debit once per burst, boost the lead round only, and blocked pulls never debit", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "armor", x: 8, y: 0, direction: "left", directionChangeTime: 99, speed: 0, thinkTime: 99, fireCooldown: 99, health: 40 }],
      player: { x: 0, y: 0, direction: "right", invincible: 0, health: 20 },
      rng: rngQueue([]),
    });
    const armor = slice.enemies[0];
    const all = [];
    applyBonusEffect(slice, "eagle-shield");
    applyBonusEffect(slice, "heavy-shell");
    all.push(...stepSlice(slice, { fire: true }, dt));
    assert.equal(slice.heavyShell, 2, "one debit for the whole burst");
    const lead = slice.shots[0];
    assert.equal(lead.enemyDamage, 2, "the lead round stores the +1 damage");
    all.push(...run(slice, 0.3, dt));
    const burstShots = slice.shots.filter((shot) => shot !== lead);
    assert.equal(burstShots.length, 2, "the burst adds two follow-up rounds");
    assert.equal(slice.heavyShell, 2, "burst rounds never debit");
    for (const shot of burstShots) assert.equal(shot.enemyDamage, undefined, "only the lead round is heavy");
    const blocked = stepSlice(slice, { fire: true }, dt);
    all.push(...blocked);
    assert.equal(blocked.some((event) => event.type === "shot-fired"), false, "the cooldown blocks the pull");
    assert.equal(slice.heavyShell, 2, "a blocked pull never debits");
    all.push(...run(slice, 0.6, dt));
    all.push(...stepSlice(slice, { fire: true }, dt));
    assert.equal(slice.heavyShell, 1);
    all.push(...run(slice, 0.6, dt));
    all.push(...stepSlice(slice, { fire: true }, dt));
    assert.equal(slice.heavyShell, 0);
    all.push(...run(slice, 0.6, dt));
    all.push(...stepSlice(slice, { fire: true }, dt));
    all.push(...run(slice, 0.8, dt));
    const hits = all.filter((event) => event.type === "tank-hit" && event.target === armor.id);
    assert.ok(hits.some((event) => event.damage === 2), "a heavy lead round dealt +1 to the enemy");
    assert.ok(hits.some((event) => event.damage === 1), "ordinary rounds still deal base damage");
  }
});

test("a fired round deals only its base damage to terrain", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ stage: LEVEL1, wave: { remaining: 0, spawns: [], playerSpawn: { x: 0, y: 0 } }, player: { invincible: 0 }, rng: rngQueue([]) });
    const brick = [...slice.stage.walls.values()].find((wall) => wall.element === "brick" && wall.alive);
    assert.ok(brick, "stage has a live brick");
    const fired = stepSlice(slice, {
      fireShot: { x: brick.x, y: brick.y - WALL_HALF_EXTENT - 0.05, direction: "down", faction: "player", damage: 1 },
    }, dt);
    const events = [...fired, ...run(slice, 0.2, dt)];
    const hit = events.find((event) => event.type === "wall-hit" && event.column === brick.column && event.row === brick.row);
    assert.ok(hit, "the round hit the brick");
    assert.equal(brick.health, 1, "a normal round does its base damage");
    assert.equal(brick.alive, true);
  }
});

test("a heavy pull's stored damage never penetrates terrain", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ stage: LEVEL1, wave: { remaining: 0, spawns: [], playerSpawn: { x: 0, y: 0 } }, player: { direction: "right", invincible: 0 }, rng: rngQueue([]) });
    const brick = [...slice.stage.walls.values()].find((wall) => wall.element === "brick" && wall.alive);
    assert.ok(brick, "stage has a live brick");
    applyBonusEffect(slice, "heavy-shell");
    const fired = stepSlice(slice, { fire: true }, dt);
    assert.equal(slice.heavyShell, 2);
    const lead = slice.shots[0];
    assert.equal(lead.enemyDamage, 2, "the lead round stores the +1 damage");
    lead.x = brick.x;
    lead.y = brick.y - WALL_HALF_EXTENT - 0.05;
    lead.dx = 0;
    lead.dy = 1;
    lead.direction = "down";
    const events = [...fired, ...run(slice, 0.2, dt)];
    const hit = events.find((event) => event.type === "wall-hit" && event.column === brick.column && event.row === brick.row);
    assert.ok(hit, "the heavy lead round hit the brick");
    assert.equal(hit.destroyed, false, "the heavy round cannot penetrate the wall");
    assert.equal(brick.health, 1, "terrain takes only base damage");
    assert.equal(brick.alive, true);
  }
});

test("eagle-ward collection raises a single non-stacking ward", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ stage: LEVEL1, wave: true, rng: rngQueue([]) });
    const events = collectBonus(slice, "eagle-ward", dt);
    const applied = events.find((event) => event.type === "bonus-effect-applied");
    assert.ok(applied);
    assert.equal(applied.effect, "eagle-ward");
    assert.equal(applied.active, true);
    assert.equal(applied.stacked, false);
    assert.equal(slice.eagleWard, true);
    const again = collectBonus(slice, "eagle-ward", dt);
    const reapplied = again.find((event) => event.type === "bonus-effect-applied");
    assert.equal(reapplied.stacked, true, "a second ward cannot stack");
    assert.equal(slice.eagleWard, true, "still a single pip");
  }
});

function breachEagleCasing(slice, dt) {
  const eagle = [...slice.stage.walls.values()].find((wall) => wall.element === "eagle");
  assert.ok(eagle, "stage has an eagle wall");
  for (let i = 0; i < 2; i += 1) {
    stepSlice(slice, {
      fireShot: { x: eagle.x, y: eagle.y - 3.0, direction: "down", faction: "enemy", damage: 1 },
    }, dt);
    run(slice, 0.3, dt);
  }
  const casing = slice.stage.walls.get(`${eagle.column},${eagle.row - 1}`);
  assert.equal(casing?.alive !== true, true, "the casing brick above the eagle is gone");
  return eagle;
}

test("the ward absorbs the first otherwise lethal eagle impact and the eagle falls to the second", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ stage: LEVEL1, wave: { remaining: 0, spawns: [], playerSpawn: { x: 0, y: 0 } }, player: { invincible: 0 }, rng: rngQueue([]) });
    const eagle = breachEagleCasing(slice, dt);
    applyBonusEffect(slice, "eagle-ward");
    const fired = stepSlice(slice, {
      fireShot: { x: eagle.x, y: eagle.y - 1.4, direction: "down", faction: "enemy", damage: 1 },
    }, dt);
    const first = [...fired, ...run(slice, 0.3, dt)];
    const absorbed = first.find((event) => event.type === "eagle-ward-absorbed");
    assert.ok(absorbed, "the ward absorbed the impact");
    assert.equal(absorbed.column, eagle.column);
    assert.equal(absorbed.row, eagle.row);
    assert.equal(eagle.alive, true);
    assert.equal(eagle.health, 1);
    assert.equal(slice.eagleWard, false, "the ward is consumed");
    assert.equal(slice.outcome, null);
    const fired2 = stepSlice(slice, {
      fireShot: { x: eagle.x, y: eagle.y - 1.4, direction: "down", faction: "enemy", damage: 1 },
    }, dt);
    const second = [...fired2, ...run(slice, 0.3, dt)];
    assert.equal(second.some((event) => event.type === "eagle-ward-absorbed"), false);
    assert.ok(second.some((event) => event.type === "wall-destroyed" && event.element === "eagle"));
    const over = second.find((event) => event.type === "game-over");
    assert.ok(over, "the second hit ends the run");
    assert.equal(over.cause, "eagle");
    assert.equal(eagle.alive, false);
    assert.equal(slice.lives, 30, "eagle loss never touches lives");
  }
});

test("two distinct simultaneous eagle impacts resolve independently under one ward", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({ stage: LEVEL1, wave: { remaining: 0, spawns: [], playerSpawn: { x: 0, y: 0 } }, player: { invincible: 0 }, rng: rngQueue([]) });
    const eagle = breachEagleCasing(slice, dt);
    applyBonusEffect(slice, "eagle-ward");
    const events = run(slice, 0.4, dt, {
      fireShot: [
        { x: eagle.x, y: eagle.y - 1.4, direction: "down", faction: "enemy", damage: 1 },
        { x: eagle.x, y: eagle.y - 1.4, direction: "down", faction: "enemy", damage: 1 },
      ],
    });
    assert.equal(events.filter((event) => event.type === "eagle-ward-absorbed").length, 1, "one impact is absorbed");
    assert.ok(events.some((event) => event.type === "wall-destroyed" && event.element === "eagle"), "the other resolves normally");
    const over = events.find((event) => event.type === "game-over");
    assert.ok(over);
    assert.equal(over.cause, "eagle");
    assert.equal(eagle.alive, false);
  }
});
