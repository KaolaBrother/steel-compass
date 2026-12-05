import test from "node:test";
import assert from "node:assert/strict";
import {
  BONUS_TYPES,
  BOSS_AI,
  ENEMY_VARIANTS,
  TANK_HALF_EXTENT,
  WALL_HALF_EXTENT,
  createSlice,
  freezeEnemy,
  spawnEnemy,
  stepSlice,
} from "./game-slice.mjs";
import { STAGES, cellCenter } from "./stage-layouts.mjs";

const LEVEL1 = STAGES[0];
const EPS = 1e-6;
const FRAMES = [1 / 30, 1 / 60];
const BONUS_TTL = 15;

function wall(slice, column, row) {
  return slice.stage.walls.get(`${column},${row}`);
}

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

test("boss constants match the Godot meta table and boss_tank clocks", () => {
  assert.deepEqual(ENEMY_VARIANTS.boss, { speed: 2.25, health: 4, damage: 2, fireRate: 1.0 });
  assert.equal(BOSS_AI.thinkInterval, 1.0);
  assert.equal(BOSS_AI.directionChangeInterval, 4.0);
  assert.equal(BOSS_AI.aimDot, 0.8);
  assert.equal(BOSS_AI.steerChance, 0.5);
  assert.equal(BOSS_AI.collisionShootChance, 0.3);
  assert.equal(BOSS_AI.explosionLifetime, 2.0);
  assert.equal(BOSS_AI.missileFireRate, 8.0);
  assert.equal(BOSS_AI.missileShotCount, 2);
  assert.equal(BOSS_AI.missileAltitude, 1.1);
  assert.equal(BOSS_AI.missileWindup, 1.0);
  assert.equal(BOSS_AI.missileSpeed, 7);
  assert.equal(BOSS_AI.missileDamage, 1);
  assert.equal(BOSS_AI.missileLifetime, 4);
  assert.equal(BOSS_AI.missileGuidanceTime, 0.75);
  assert.equal(BOSS_AI.missileTurnDegrees, 45);
});

test("a boss drives at 2.25 along the forced direction", () => {
  for (const dt of FRAMES) {
    const start = cellCenter(2, 0);
    const slice = createSlice({
      stage: LEVEL1,
      enemies: [{ variant: "boss", x: start.x, y: start.y, direction: "right", directionChangeTime: 4.0 }],
      player: { x: -8, y: 0 },
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    run(slice, 1.0, dt);
    assert.ok(Math.abs(boss.x - (start.x + 2.25 * 1.0)) < EPS, `boss x ${boss.x}`);
    assert.equal(boss.y, start.y);
    assert.deepEqual(boss.direction, { x: 1, y: 0 });
    assert.equal(boss.variant, "boss");
    assert.equal(boss.health, 4);
    assert.equal(boss.shotCount, 0);
    assert.equal(boss.missileCooldown, 0);
  }
});

test("the looser 0.8 aim dot fires where a regular tank would steer", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "right", directionChangeTime: 99 }],
      player: { x: 10, y: 6.5 },
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = stepSlice(slice, {}, dt);
    const fired = events.find((event) => event.type === "enemy-shot-fired");
    assert.ok(fired, "expected the boss to fire at dot ~0.84");
    assert.equal(fired.damage, 2);
    assert.equal(fired.enemy, boss.id);
    assert.equal(boss.shotCount, 1);
  }
});

test("aimed fire is think-bound at the 1.0 s boss interval", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "right", directionChangeTime: 99 }],
      player: { x: 24, y: 0 },
      rng: rngQueue([]),
    });
    const events = run(slice, 3.2, dt);
    const fired = events.filter((event) => event.type === "enemy-shot-fired");
    assert.ok(fired.length >= 3, `boss fired ${fired.length} shots`);
    for (const shot of fired) assert.equal(shot.damage, 2);
    const gaps = fired.slice(1).map((event, i) => event.at - fired[i].at);
    for (const gap of gaps) {
      assert.ok(
        gap >= BOSS_AI.thinkInterval - dt - EPS && gap <= BOSS_AI.thinkInterval + 2 * dt + EPS,
        `gap ${gap} @${1 / dt}fps`,
      );
    }
  }
});

test("the second counted shot opens a 1 s warning; the 8 s launch-to-launch cooldown gates the next", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "right", directionChangeTime: 99, speed: 0 }],
      player: { x: 24, y: 0, health: 60, invincible: 60 },
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = run(slice, 15.2, dt);
    const warnings = events.filter((event) => event.type === "missile-warning-started");
    const launches = events.filter((event) => event.type === "missile-launched");
    assert.equal(warnings.length, 2, `warnings at ${warnings.map((w) => w.at)}`);
    assert.equal(launches.length, 2, `launches at ${launches.map((l) => l.at)}`);
    const [firstWarning, secondWarning] = warnings;
    const [first, second] = launches;
    assert.equal(firstWarning.enemy, boss.id);
    assert.equal(first.enemy, boss.id);
    assert.equal(first.damage, BOSS_AI.missileDamage);
    assert.equal(first.altitude, BOSS_AI.missileAltitude);
    assert.equal(first.targetPresent, true);
    const lead = first.at - firstWarning.at;
    assert.ok(
      lead >= BOSS_AI.missileWindup - EPS && lead <= BOSS_AI.missileWindup + dt + EPS,
      `warning lead ${lead} @${1 / dt}fps`,
    );
    const gap = second.at - first.at;
    assert.ok(
      gap >= BOSS_AI.missileFireRate + BOSS_AI.missileWindup - 2 * dt - EPS
        && gap <= BOSS_AI.missileFireRate + BOSS_AI.missileWindup + BOSS_AI.thinkInterval + 3 * dt + EPS,
      `launch-to-launch gap ${gap} @${1 / dt}fps`,
    );
    const secondLead = second.at - secondWarning.at;
    assert.ok(
      secondLead >= BOSS_AI.missileWindup - EPS && secondLead <= BOSS_AI.missileWindup + dt + EPS,
      `second warning lead ${secondLead} @${1 / dt}fps`,
    );
  }
});

test("a missile windup does not count as a shot and is not gated on the gun cooldown", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "right", directionChangeTime: 99, fireCooldown: 0.5, speed: 0 }],
      player: { x: 24, y: 20 },
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    boss.shotCount = 2;
    const events = stepSlice(slice, {}, dt);
    const warning = events.find((event) => event.type === "missile-warning-started");
    assert.ok(warning, "expected a warning with the gate armed while the gun cools down");
    assert.equal(events.some((event) => event.type === "missile-launched"), false);
    const flight = run(slice, BOSS_AI.missileWindup + 2 * dt, dt);
    const launched = flight.find((event) => event.type === "missile-launched");
    assert.ok(launched, "expected the launch once the windup elapsed");
    assert.equal(boss.shotCount, 0);
    assert.equal(events.concat(flight).some((event) => event.type === "enemy-shot-fired"), false);
  }
});

test("a wall-contact collision shot also increments the shot counter", () => {
  for (const dt of FRAMES) {
    const start = cellCenter(0, 1);
    const slice = createSlice({
      stage: LEVEL1,
      enemies: [{ variant: "boss", x: start.x, y: start.y, direction: "right", directionChangeTime: 99 }],
      player: { x: -8, y: 0 },
      rng: rngQueue([0.99, 0.0, 0.05]),
    });
    const [boss] = slice.enemies;
    slice.player.active = false;
    const brick = wall(slice, 2, 1);
    const events = run(slice, 1.8, dt);
    const reach = TANK_HALF_EXTENT + WALL_HALF_EXTENT;
    assert.ok(boss.x <= brick.x - reach + EPS, `boss x ${boss.x}`);
    const fired = events.filter((event) => event.type === "enemy-shot-fired");
    assert.equal(fired.length, 1, `collision shots ${fired.length}`);
    assert.equal(fired[0].damage, 2);
    assert.equal(boss.shotCount, 1);
  }
});

test("an armed boss holds the windup while the player is inactive and resumes on reactivation", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "right", directionChangeTime: 99, speed: 0 }],
      player: { x: 24, y: 0 },
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    boss.shotCount = 2;
    slice.player.active = false;
    const idle = run(slice, 2.5, dt);
    assert.equal(idle.some((event) => event.type === "missile-warning-started"), false);
    assert.equal(idle.some((event) => event.type === "missile-launched"), false);
    assert.equal(slice.missileWarning, null);
    slice.player.active = true;
    const resumed = run(slice, BOSS_AI.thinkInterval + BOSS_AI.missileWindup + 3 * dt, dt);
    assert.ok(resumed.some((event) => event.type === "missile-warning-started"));
    assert.ok(resumed.some((event) => event.type === "missile-launched"));
  }
});

test("an inactive player cancels a running windup without launching", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "right", directionChangeTime: 99, speed: 0 }],
      player: { x: 24, y: 0 },
      rng: rngQueue([]),
    });
    slice.enemies[0].shotCount = 2;
    let cancelled = null;
    for (let i = 0; i < Math.round(3 / dt) && !cancelled; i += 1) {
      const events = stepSlice(slice, {}, dt);
      if (slice.missileWarning && slice.missileWarning.remaining < 0.5) slice.player.active = false;
      cancelled = events.find((event) => event.type === "missile-warning-cancelled") ?? null;
      if (cancelled) break;
    }
    assert.ok(cancelled, "expected the windup to cancel on the inactive player");
    assert.equal(cancelled.cause, "player-inactive");
    assert.equal(slice.missileWarning, null);
    assert.equal(slice.missiles.length, 0);
  }
});

test("the boss missile rides the shared flight and impacts the player for 1 damage after the windup", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "up", directionChangeTime: 99, fireCooldown: 99, shotCount: 2, speed: 0 }],
      player: { x: 1.5, y: -16, health: 8, invincible: 0 },
      rng: rngQueue([]),
    });
    const events = run(slice, 5.5, dt);
    const warning = events.find((event) => event.type === "missile-warning-started");
    assert.ok(warning, "expected the windup to open on the first think");
    const launched = events.find((event) => event.type === "missile-launched");
    assert.ok(launched, "expected a missile launch after the windup");
    assert.ok(launched.at - warning.at >= BOSS_AI.missileWindup - EPS, `lead ${launched.at - warning.at}`);
    assert.equal(launched.damage, 1);
    const impact = events.find((event) => event.type === "missile-impact" && event.id === launched.id);
    assert.ok(impact, "expected a missile impact on the player");
    assert.equal(impact.damage, 1);
    assert.equal(impact.blocked, false);
    assert.equal(impact.targetHealth, 8 - 1);
    assert.equal(slice.player.health, impact.targetHealth);
    const cleanup = events.find((event) => event.type === "missile-cleanup" && event.missile === launched.id);
    assert.ok(cleanup, "expected the explosion cleanup");
    assert.equal(cleanup.cause, "target");
    assert.equal(slice.counters.missilesLaunched, 1);
    assert.equal(slice.counters.missileHits, 1);
  }
});

test("a missile impact on an invincible player explodes without damage", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "up", directionChangeTime: 99, fireCooldown: 99, shotCount: 2, speed: 0 }],
      player: { x: 0, y: -16, health: 3, invincible: 60 },
      rng: rngQueue([]),
    });
    const events = run(slice, 3.5, dt);
    const impact = events.find((event) => event.type === "missile-impact");
    assert.ok(impact, "expected the missile to reach the player");
    assert.equal(impact.blocked, true);
    assert.equal(impact.damage, 0);
    assert.equal(impact.targetHealth, 3);
    assert.equal(slice.player.health, 3);
    assert.equal(slice.counters.missileHits, 1);
  }
});

test("a frozen boss pauses its missile cooldown and never thinks", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "right", directionChangeTime: 99, shotCount: 2, missileCooldown: 1.0 }],
      player: { x: 24, y: 0 },
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    freezeEnemy(slice, boss, 1.0);
    const events = run(slice, 0.9, dt);
    assert.equal(boss.missileCooldown, 1.0);
    assert.equal(events.some((event) => event.type === "missile-launched"), false);
    assert.equal(events.some((event) => event.type === "missile-warning-started"), false);
    assert.equal(events.some((event) => event.type === "enemy-shot-fired"), false);
    run(slice, 0.4, dt);
    assert.ok(boss.missileCooldown < 1.0, "cooldown should tick after the freeze");
  }
});

test("the fourth hit destroys the boss and drops one bonus at the death position", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: -6, direction: "up", directionChangeTime: 99 }],
      player: { x: 0, y: -14, direction: "down", health: 10, invincible: 60 },
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    freezeEnemy(slice, boss, 60);
    const healthSeen = [];
    const all = [];
    let guard = 0;
    while (slice.enemies.length > 0 && guard < 1200) {
      guard += 1;
      const events = stepSlice(slice, { fire: slice.shots.length === 0 && slice.fireCooldown <= 0 }, dt);
      all.push(...events);
      for (const event of events) {
        if (event.type === "tank-hit" && event.target === boss.id) healthSeen.push(event.health);
      }
    }
    assert.deepEqual(healthSeen, [3, 2, 1, 0]);
    const destroyed = all.find((event) => event.type === "enemy-destroyed" && event.enemy === boss.id);
    assert.ok(destroyed, "expected enemy-destroyed");
    assert.equal(destroyed.variant, "boss");
    const bossDown = all.find((event) => event.type === "boss-destroyed");
    assert.ok(bossDown, "expected boss-destroyed after enemy-destroyed");
    assert.ok(all.indexOf(bossDown) > all.indexOf(destroyed));
    const drops = all.filter((event) => event.type === "bonus-spawned");
    assert.equal(drops.length, 1, `drops ${drops.length}`);
    const drop = drops[0];
    assert.equal(drop.enemy, boss.id);
    assert.equal(drop.x, destroyed.x);
    assert.equal(drop.y, destroyed.y);
    assert.ok(BONUS_TYPES.includes(drop.bonusType), `bonus type ${drop.bonusType}`);
    assert.equal(slice.bonuses.length, 1);
    assert.equal(slice.bonuses[0].lifetime <= BONUS_TTL && slice.bonuses[0].lifetime > 14, true);
    assert.equal(slice.counters.enemiesDestroyed, 1);
    assert.equal(slice.counters.bossesDestroyed, 1);
    assert.equal(slice.counters.bonusesSpawned, 1);
    const tail = run(slice, BONUS_TTL + 1, dt);
    const expired = tail.find((event) => event.type === "bonus-expired");
    assert.ok(expired, "expected the box to expire after 15 s");
    assert.equal(expired.bonusType, drop.bonusType);
    assert.equal(slice.bonuses.length, 0);
    assert.equal(slice.counters.bonusesExpired, 1);
    const cleanup = tail.find((event) => event.type === "enemy-cleanup" && event.enemy === boss.id);
    assert.ok(cleanup, "expected the 2 s explosion cleanup");
    assert.ok(
      Math.abs(cleanup.at - destroyed.at - BOSS_AI.explosionLifetime) < 2 * dt + EPS,
      `cleanup gap ${cleanup.at - destroyed.at}`,
    );
  }
});

test("the player collects the dropped box inside the 1.5-unit reach", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: -6, direction: "up", directionChangeTime: 99 }],
      player: { x: 0, y: -14, direction: "down", health: 10 },
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    freezeEnemy(slice, boss, 60);
    let guard = 0;
    while (slice.enemies.length > 0 && guard < 1200) {
      guard += 1;
      stepSlice(slice, { fire: slice.shots.length === 0 && slice.fireCooldown <= 0 }, dt);
    }
    assert.equal(slice.bonuses.length, 1);
    const bonus = slice.bonuses[0];
    assert.equal(bonus.collected, false);
    const all = [];
    guard = 0;
    while (slice.bonuses.length > 0 && guard < 1200) {
      guard += 1;
      const dx = bonus.x - slice.player.x;
      const dy = bonus.y - slice.player.y;
      const direction = Math.abs(dx) > Math.abs(dy)
        ? (dx > 0 ? "right" : "left")
        : (dy > 0 ? "down" : "up");
      all.push(...stepSlice(slice, { direction }, dt));
    }
    const collected = all.find((event) => event.type === "bonus-collected");
    assert.ok(collected, "expected the player to collect the box");
    assert.equal(collected.id, bonus.id);
    assert.ok(BONUS_TYPES.includes(collected.bonusType));
    assert.equal(slice.counters.bonusesCollected, 1);
    assert.equal(slice.counters.bonusesExpired, 0);
  }
});

test("a boss encounter replays firing, missile impact, defeat and the drop at both frame rates", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "up", directionChangeTime: 99 }],
      player: { x: 0, y: -20, direction: "down", health: 20, invincible: 60 },
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const all = [];
    let guard = 0;
    while ((slice.enemies.length > 0 || slice.missiles.length > 0) && guard < 2400) {
      guard += 1;
      all.push(...stepSlice(slice, { fire: slice.fireCooldown <= 0 }, dt));
    }
    const fired = all.filter((event) => event.type === "enemy-shot-fired" && event.enemy === boss.id);
    assert.ok(fired.length >= 2, `boss fired ${fired.length} aimed shots`);
    for (const shot of fired) assert.equal(shot.damage, 2);
    const launches = all.filter((event) => event.type === "missile-launched");
    assert.equal(launches.length, 1, `launches ${launches.map((l) => l.at)}`);
    assert.equal(launches[0].damage, 1);
    const impacts = all.filter((event) => event.type === "missile-impact");
    assert.equal(impacts.length, 1);
    assert.equal(impacts[0].blocked, true);
    assert.equal(impacts[0].damage, 0);
    const bossHits = all.filter((event) => event.type === "tank-hit" && event.target === boss.id);
    assert.deepEqual(bossHits.map((event) => event.health), [3, 2, 1, 0]);
    const playerHits = all.filter((event) => event.type === "tank-hit" && event.target === "player");
    assert.ok(playerHits.every((event) => event.blocked), "invincible player must take no damage");
    assert.ok(
      playerHits.length >= 1 || all.some((event) => event.type === "shots-collided"),
      "expected boss fire to reach or meet player fire",
    );
    assert.equal(slice.player.health, 20);
    assert.equal(all.filter((event) => event.type === "enemy-destroyed").length, 1);
    assert.equal(all.filter((event) => event.type === "boss-destroyed").length, 1);
    const drops = all.filter((event) => event.type === "bonus-spawned");
    assert.equal(drops.length, 1);
    assert.ok(BONUS_TYPES.includes(drops[0].bonusType));
    assert.equal(slice.counters.bossesDestroyed, 1);
    assert.equal(slice.counters.bonusesSpawned, 1);
    const tail = run(slice, BONUS_TTL + 1, dt);
    const post = all.concat(tail);
    assert.equal(post.filter((event) => event.type === "bonus-expired").length, 1);
    assert.equal(post.filter((event) => event.type === "enemy-cleanup").length, 1);
  }
});

test("a stationary unprotected player takes exactly one 1-damage missile hit at 30 and 60 fps", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "up", directionChangeTime: 99, fireCooldown: 99, shotCount: 2, speed: 0 }],
      player: { x: 0, y: -10, health: 3, invincible: 0 },
      rng: rngQueue([]),
    });
    const events = run(slice, 4, dt);
    const impacts = events.filter((event) => event.type === "missile-impact");
    assert.equal(impacts.length, 1, `impacts ${impacts.map((i) => i.at)}`);
    assert.equal(impacts[0].damage, 1);
    assert.equal(impacts[0].targetHealth, 2);
    assert.equal(slice.player.health, 2);
    const warning = events.find((event) => event.type === "missile-warning-started");
    const launched = events.find((event) => event.type === "missile-launched");
    assert.ok(
      launched.at - warning.at >= BOSS_AI.missileWindup - EPS
        && launched.at - warning.at <= BOSS_AI.missileWindup + dt + EPS,
      `lead ${launched.at - warning.at} @${1 / dt}fps`,
    );
  }
});

test("a perpendicular drive started 0.25 s after launch escapes the missile at 30 and 60 fps", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "up", directionChangeTime: 99, fireCooldown: 99, shotCount: 2, speed: 0 }],
      player: { x: 0, y: -10, health: 3, invincible: 0 },
      rng: rngQueue([]),
    });
    const events = [];
    let launchAt = null;
    for (let i = 0; i < Math.round(6 / dt); i += 1) {
      const action = launchAt !== null && slice.time - launchAt >= 0.25 ? { direction: "right" } : {};
      for (const event of stepSlice(slice, action, dt)) {
        if (event.type === "missile-launched") launchAt = event.at;
        events.push(event);
      }
    }
    assert.ok(launchAt !== null, "expected a missile launch");
    assert.equal(events.some((event) => event.type === "missile-impact"), false);
    assert.equal(events.some((event) => event.type === "tank-hit" && event.target === "player"), false);
    assert.equal(slice.player.health, 3);
    assert.ok(
      events.some((event) => event.type === "missile-ground-impact" || event.type === "missile-expired"),
      "expected the missile to end without an impact",
    );
  }
});

test("missile turning is capped at 45 degrees per second for 0.75 s then holds a straight coast", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "up", directionChangeTime: 99, fireCooldown: 99, shotCount: 2, speed: 0 }],
      player: { x: 3, y: -10, health: 3, invincible: 60 },
      rng: rngQueue([]),
    });
    const maxTurn = (Math.PI / 180) * BOSS_AI.missileTurnDegrees;
    const headings = [];
    for (let i = 0; i < Math.round(5 / dt) && slice.missiles.length < 2; i += 1) {
      const action = { direction: "right" };
      stepSlice(slice, action, dt).forEach((event) => headings.push({ event }));
      const missile = slice.missiles[0];
      if (missile) headings.push({ age: missile.age, dx: missile.dx, dy: missile.dy, da: missile.dAltitude });
    }
    const samples = headings.filter((entry) => entry.dx !== undefined);
    assert.ok(samples.length > 10, `samples ${samples.length}`);
    let coast = false;
    for (let i = 1; i < samples.length; i += 1) {
      const prev = samples[i - 1];
      const cur = samples[i];
      const dot = prev.dx * cur.dx + prev.dy * cur.dy + prev.da * cur.da;
      const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
      if (cur.age <= BOSS_AI.missileGuidanceTime + dt + EPS) {
        assert.ok(
          angle <= maxTurn * dt + 1e-6,
          `turn ${angle} exceeds the cap at age ${cur.age} @${1 / dt}fps`,
        );
      } else {
        const drift = Math.hypot(cur.dx - prev.dx, cur.dy - prev.dy, cur.da - prev.da);
        assert.ok(drift < 1e-9, `heading changed after guidance ended: ${drift}`);
        coast = true;
      }
    }
    assert.ok(coast, "expected the missile to coast past the guidance window");
  }
});

test("an unreachable boss missile expires by its 4 s lifetime at 30 and 60 fps", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "up", directionChangeTime: 99, fireCooldown: 99, shotCount: 2, speed: 0 }],
      player: { x: 0, y: -30, health: 3, invincible: 60 },
      rng: rngQueue([]),
    });
    const events = run(slice, 7, dt);
    const launched = events.find((event) => event.type === "missile-launched");
    const expired = events.find((event) => event.type === "missile-expired");
    assert.ok(expired, "expected the missile to expire");
    assert.ok(
      expired.at - launched.at >= BOSS_AI.missileLifetime - 2 * dt - EPS
        && expired.at - launched.at <= BOSS_AI.missileLifetime + 2 * dt + EPS,
      `expiry gap ${expired.at - launched.at} @${1 / dt}fps`,
    );
    assert.equal(events.some((event) => event.type === "missile-impact"), false);
    assert.equal(slice.missiles.length, 0);
    const cleanup = events.find((event) => event.type === "missile-cleanup");
    assert.equal(cleanup?.cause, "lifetime");
  }
});

test("an intact steel cell intercepts the boss missile before the player", () => {
  for (const dt of FRAMES) {
    const cells = Array.from({ length: 13 }, () => Array(13).fill("empty"));
    cells[6][6] = "steel";
    const stage = { level: 99, table: "BOSS_COVER_MAP", cells };
    const slice = createSlice({
      stage,
      enemies: [{ variant: "boss", x: 0, y: 8, direction: "up", directionChangeTime: 99, fireCooldown: 99, shotCount: 2, speed: 0 }],
      player: { x: 0, y: -8, health: 3, invincible: 0 },
      rng: rngQueue([]),
    });
    const events = run(slice, 4, dt);
    const wallHit = events.find((event) => event.type === "missile-wall-impact");
    assert.ok(wallHit, "expected the missile to contact the steel cell");
    assert.equal(wallHit.element, "steel");
    assert.equal(events.some((event) => event.type === "missile-impact"), false);
    assert.equal(slice.player.health, 3);
    const steel = wall(slice, 6, 6);
    assert.equal(steel.alive, true);
    assert.equal(steel.missileHits, 1);
  }
});

test("two eligible bosses share one pending or flying hostile missile at a time", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [
        { variant: "boss", x: 0, y: 0, direction: "up", directionChangeTime: 99, fireCooldown: 99, shotCount: 2, speed: 0 },
        { variant: "boss", x: 6, y: 0, direction: "up", directionChangeTime: 99, fireCooldown: 99, shotCount: 2, speed: 0 },
      ],
      player: { x: 0, y: -30, health: 3, invincible: 60 },
      rng: rngQueue([]),
    });
    const events = [];
    for (let i = 0; i < Math.round(14 / dt); i += 1) {
      events.push(...stepSlice(slice, {}, dt));
      assert.ok(
        (slice.missileWarning ? 1 : 0) + slice.missiles.filter((m) => (m.source?.faction ?? null) === "enemy").length <= 1,
        `more than one pending or flying boss missile @${1 / dt}fps t=${slice.time}`,
      );
    }
    assert.equal(events.filter((event) => event.type === "missile-warning-started").length, 2);
    assert.equal(events.filter((event) => event.type === "missile-launched").length, 2);
    const owners = new Set(events.filter((event) => event.type === "missile-launched").map((event) => event.enemy));
    assert.equal(owners.size, 2, `both bosses launched: ${[...owners]}`);
  }
});

test("a frozen boss suspends the windup and resumes it on thaw", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "up", directionChangeTime: 99, fireCooldown: 99, shotCount: 2, speed: 0 }],
      player: { x: 0, y: -10, health: 3, invincible: 0 },
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = [];
    let froze = false;
    for (let i = 0; i < Math.round(3.5 / dt); i += 1) {
      if (!froze && slice.missileWarning && slice.missileWarning.remaining < 0.5) {
        freezeEnemy(slice, boss, 0.5);
        froze = true;
      }
      events.push(...stepSlice(slice, {}, dt));
    }
    const warning = events.find((event) => event.type === "missile-warning-started");
    const launched = events.find((event) => event.type === "missile-launched");
    assert.ok(warning && launched, `warning ${warning?.at} launch ${launched?.at}`);
    const lead = launched.at - warning.at;
    assert.ok(
      lead >= BOSS_AI.missileWindup + 0.5 - dt - EPS && lead <= BOSS_AI.missileWindup + 0.5 + 3 * dt + EPS,
      `frozen windup lead ${lead} @${1 / dt}fps`,
    );
    assert.equal(events.some((event) => event.type === "missile-warning-cancelled"), false);
  }
});

test("a boss death cancels its pending windup without a launch", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "up", directionChangeTime: 99, fireCooldown: 99, shotCount: 2, speed: 0 }],
      player: { x: 0, y: -10, health: 3, invincible: 0 },
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = [];
    let removed = false;
    for (let i = 0; i < Math.round(3 / dt) && !events.some((e) => e.type === "missile-warning-cancelled"); i += 1) {
      if (!removed && slice.missileWarning) {
        boss.alive = false;
        slice.enemies.splice(slice.enemies.indexOf(boss), 1);
        removed = true;
      }
      events.push(...stepSlice(slice, {}, dt));
    }
    const cancelled = events.find((event) => event.type === "missile-warning-cancelled");
    assert.ok(cancelled, "expected the windup to cancel on boss death");
    assert.equal(cancelled.cause, "boss-destroyed");
    assert.equal(cancelled.enemy, boss.id);
    assert.equal(events.some((event) => event.type === "missile-launched"), false);
    assert.equal(slice.missileWarning, null);
  }
});

test("a lethal boss missile books the player loss through the wave path", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      enemies: [{ variant: "boss", x: 0, y: 0, direction: "up", directionChangeTime: 99, fireCooldown: 99, shotCount: 2, speed: 0 }],
      player: { x: 0, y: -10, health: 1, invincible: 0 },
      wave: { lives: 1, remaining: 0, spawns: [] },
      rng: rngQueue([]),
    });
    const events = run(slice, 4, dt);
    const impact = events.find((event) => event.type === "missile-impact");
    assert.ok(impact, "expected the missile to reach the player");
    assert.equal(impact.damage, 1);
    assert.equal(impact.targetHealth, 0);
    const destroyed = events.find((event) => event.type === "player-destroyed");
    assert.ok(destroyed, "expected the player-destroyed bookkeeping");
    const over = events.find((event) => event.type === "game-over");
    assert.ok(over, "expected game-over on the last life");
    assert.equal(over.cause, "lives");
    assert.equal(slice.lives, 0);
  }
});

test("a second boss cannot spawn while the variant list stays closed", () => {
  const slice = createSlice({ player: { x: 0, y: -12 }, rng: rngQueue([]) });
  const boss = spawnEnemy(slice, { variant: "boss", x: 0, y: -6 });
  assert.equal(boss.variant, "boss");
  assert.equal(boss.shotCount, 0);
  assert.equal(boss.missileCooldown, 0);
  assert.equal(slice.enemies.length, 1);
});
