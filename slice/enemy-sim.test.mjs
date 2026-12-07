import test from "node:test";
import assert from "node:assert/strict";
import {
  BOUNDARY_INNER_FACE,
  BOSS_AI,
  ENEMY_AI,
  ENEMY_VARIANTS,
  SPECIAL_ATTACKS,
  TANK_HALF_EXTENT,
  WALL_HALF_EXTENT,
  createSlice,
  freezeEnemy,
  spawnEnemy,
  stepSlice,
} from "./game-slice.mjs";
import { STAGES, cellCenter } from "./stage-layouts.mjs";
import { PICKUPS } from "./encounters.mjs";

const LEVEL1 = STAGES[0];
const EPS = 1e-6;
const FRAMES = [1 / 30, 1 / 60];
const ORDINARY_VARIANTS = Object.keys(ENEMY_VARIANTS).filter((variant) => !SPECIAL_ATTACKS[variant]);

function cell(column, row) {
  return cellCenter(column, row);
}

function wall(slice, column, row) {
  return slice.stage.walls.get(`${column},${row}`);
}

function rngQueue(values, fallback = 0.99) {
  let index = 0;
  return () => (index < values.length ? values[index++] : fallback);
}

function enemySlice(enemySpec, options = {}) {
  return createSlice({ stage: LEVEL1, enemies: [enemySpec], ...options });
}

function run(slice, seconds, dt, action = {}) {
  const events = [];
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) events.push(...stepSlice(slice, action, dt));
  return events;
}

test("variant constants match the Godot meta table", () => {
  assert.deepEqual(ENEMY_VARIANTS.basic, { speed: 3, health: 1, damage: 1, fireRate: 1.0 });
  assert.deepEqual(ENEMY_VARIANTS.fast, { speed: 7, health: 1, damage: 1, fireRate: 0.8 });
  assert.deepEqual(ENEMY_VARIANTS.power, { speed: 4, health: 2, damage: 2, fireRate: 1.2 });
  assert.deepEqual(ENEMY_VARIANTS.armor, { speed: 2.5, health: 3, damage: 1, fireRate: 1.5 });
});

test("an enemy drives at its variant speed along the forced direction", () => {
  for (const dt of FRAMES) {
    for (const variant of ORDINARY_VARIANTS) {
      const props = ENEMY_VARIANTS[variant];
      const start = cell(2, 0);
      const slice = enemySlice(
        { variant, intent: "roam", x: start.x, y: start.y, direction: "right", directionChangeTime: 3.0 },
        { player: { x: -8, y: 0 }, rng: rngQueue([]) },
      );
      const [enemy] = slice.enemies;
      run(slice, 1.0, dt);
      assert.ok(
        Math.abs(enemy.x - (start.x + props.speed * 1.0)) < EPS,
        `${variant} @${1 / dt}fps x ${enemy.x}`,
      );
      assert.equal(enemy.y, start.y);
      assert.deepEqual(enemy.direction, { x: 1, y: 0 });
    }
  }
});

test("an aimed think and a random direction pick both land on the first frame", () => {
  for (const dt of FRAMES) {
    const start = cell(2, 0);
    const slice = enemySlice(
      { variant: "basic", intent: "roam", x: start.x, y: start.y, direction: "right" },
      { player: { x: 0, y: -12 }, rng: rngQueue([0.5, 0.0]) },
    );
    const [enemy] = slice.enemies;
    const events = stepSlice(slice, {}, dt);
    assert.deepEqual(enemy.direction, { x: 0, y: -1 });
    const fired = events.find((event) => event.type === "enemy-shot-fired");
    assert.ok(fired, "expected the first think to fire");
    assert.equal(fired.damage, 1);
    assert.deepEqual(fired.direction, { x: 1, y: 0 });
  }
});

test("a wall contact stops the enemy 1.8 units out and turns it around", () => {
  for (const dt of FRAMES) {
    const start = cell(0, 1);
    const slice = enemySlice(
      { variant: "basic", x: start.x, y: start.y, direction: "right", directionChangeTime: 3.0 },
      { player: { x: -8, y: 0 }, rng: rngQueue([], 0.5) },
    );
    const [enemy] = slice.enemies;
    const brick = wall(slice, 2, 1);
    let maxX = -Infinity;
    const steps = Math.round(2.5 / dt);
    for (let i = 0; i < steps; i += 1) {
      stepSlice(slice, {}, dt);
      maxX = Math.max(maxX, enemy.x);
    }
    const reach = TANK_HALF_EXTENT + WALL_HALF_EXTENT;
    assert.ok(Math.abs(maxX - (brick.x - reach)) < EPS, `max x ${maxX} vs ${brick.x - reach}`);
    assert.ok(enemy.x < maxX - EPS, "expected the enemy to turn away from the wall");
    assert.deepEqual(enemy.direction, { x: -1, y: 0 });
  }
});

test("the boundary ring pins a moving enemy at the inner face", () => {
  for (const dt of FRAMES) {
    const start = cell(6, 0);
    const slice = enemySlice(
      { variant: "fast", intent: "roam", x: start.x, y: start.y, direction: "right", directionChangeTime: 3.0 },
      { player: { x: -8, y: 0 }, rng: rngQueue([]) },
    );
    const [enemy] = slice.enemies;
    run(slice, 2.0, dt);
    assert.ok(
      Math.abs(enemy.x - (BOUNDARY_INNER_FACE - TANK_HALF_EXTENT)) < EPS,
      `enemy x ${enemy.x}`,
    );
  }
});

test("aimed fire is think-bound with per-variant bullet damage", () => {
  for (const dt of FRAMES) {
    for (const variant of ORDINARY_VARIANTS) {
      const start = cell(0, 0);
      const slice = enemySlice(
        { variant, intent: "roam", x: start.x, y: start.y, direction: "right", directionChangeTime: 3.0 },
        { player: { x: 0, y: -12 }, rng: rngQueue([]) },
      );
      const events = run(slice, 4.0, dt);
      const fired = events.filter((event) => event.type === "enemy-shot-fired");
      assert.ok(fired.length >= 2, `${variant} fired ${fired.length} shots`);
      for (const shot of fired) {
        assert.equal(shot.damage, ENEMY_VARIANTS[variant].damage);
        assert.deepEqual(shot.direction, { x: 1, y: 0 });
      }
      const gaps = fired.slice(1).map((event, i) => event.at - fired[i].at);
      const thinkInterval = variant === "boss" ? BOSS_AI.thinkInterval : ENEMY_AI.thinkInterval;
      for (const gap of gaps) {
        assert.ok(
          gap >= thinkInterval - dt - EPS && gap <= thinkInterval + 2 * dt + EPS,
          `${variant} @${1 / dt}fps gap ${gap}`,
        );
      }
    }
  }
});

test("a think with a misaligned target steers toward it with probability 0.3", () => {
  for (const dt of FRAMES) {
    const start = cell(0, 0);
    const slice = enemySlice(
      { variant: "basic", intent: "roam", x: start.x, y: start.y, direction: "down", directionChangeTime: 3.0 },
      { player: { x: 0, y: -10 }, rng: rngQueue([0.5, 0.05]) },
    );
    const [enemy] = slice.enemies;
    stepSlice(slice, {}, dt);
    const distance = Math.hypot(0 - start.x, -10 - start.y);
    const expected = { x: (0 - start.x) / distance, y: (-10 - start.y) / distance };
    assert.ok(Math.abs(enemy.direction.x - expected.x) < EPS, `dir x ${enemy.direction.x}`);
    assert.ok(Math.abs(enemy.direction.y - expected.y) < EPS, `dir y ${enemy.direction.y}`);
    assert.equal(slice.shots.length, 0);
  }
});

test("with no reachable target the enemy never fires an aimed shot", () => {
  for (const dt of FRAMES) {
    const start = cell(0, 0);
    const slice = enemySlice(
      { variant: "basic", x: start.x, y: start.y, direction: "right", directionChangeTime: 3.0 },
      { player: { x: 0, y: -12 }, rng: rngQueue([]) },
    );
    slice.player.active = false;
    const [enemy] = slice.enemies;
    const events = run(slice, 4.0, dt);
    assert.equal(enemy.target, null);
    assert.equal(events.some((event) => event.type === "enemy-shot-fired"), false);
  }
});

test("enemy bullets damage walls by the variant damage value", () => {
  for (const dt of FRAMES) {
    const cases = [
      { variant: "basic", expected: [1, 0] },
      { variant: "power", expected: [0] },
    ];
    for (const { variant, expected } of cases) {
      const start = cell(0, 1);
      const slice = enemySlice(
        { variant, x: start.x, y: start.y, direction: "right", directionChangeTime: 3.0 },
        { player: { x: 4, y: -10 }, rng: rngQueue([]) },
      );
      const events = run(slice, 4.0, dt);
      const brick = wall(slice, 2, 1);
      const hits = events.filter(
        (event) => event.type === "wall-hit" && event.column === 2 && event.row === 1,
      );
      assert.equal(hits.length, expected.length, `${variant} hits ${hits.length}`);
      hits.forEach((hit, i) => {
        assert.equal(hit.health, expected[i]);
        assert.equal(hit.source, "enemy");
      });
      if (expected[expected.length - 1] === 0) {
        assert.equal(brick.alive, false);
        assert.ok(
          events.some(
            (event) => event.type === "wall-destroyed" && event.column === 2 && event.row === 1,
          ),
        );
      } else {
        assert.equal(brick.alive, true);
      }
    }
  }
});

test("enemy bullets hit the player with the variant damage value", () => {
  for (const dt of FRAMES) {
    for (const variant of ORDINARY_VARIANTS) {
      const props = ENEMY_VARIANTS[variant];
      const start = cell(0, 0);
      const slice = enemySlice(
        { variant, x: start.x, y: start.y, direction: "right", directionChangeTime: 3.0 },
        { player: { x: 0, y: -12, invincible: 0 }, rng: rngQueue([]) },
      );
      const events = run(slice, 1.0, dt);
      const hit = events.find((event) => event.type === "tank-hit" && event.target === "player");
      assert.ok(hit, `${variant} expected a player hit`);
      assert.equal(hit.damage, props.damage);
      assert.equal(hit.blocked, false);
      assert.equal(hit.faction, "player");
    }
  }
});

test("player shots apply per-hit health and destroy the enemy", () => {
  for (const dt of FRAMES) {
    const slice = enemySlice(
      { variant: "armor", x: -4, y: -6, direction: "up", directionChangeTime: 3.0 },
      { player: { x: -4, y: -12, direction: "down", invincible: 0 }, rng: rngQueue([]) },
    );
    const [enemy] = slice.enemies;
    freezeEnemy(slice, enemy, 60);
    const healthSeen = [];
    const all = [];
    let guard = 0;
    while (healthSeen.length < 3 && guard < 600) {
      guard += 1;
      const events = stepSlice(slice, { fire: slice.shots.length === 0 }, dt);
      all.push(...events);
      for (const event of events) {
        if (event.type === "tank-hit" && event.target === "enemy-1") healthSeen.push(event.health);
      }
    }
    assert.deepEqual(healthSeen, [2, 1, 0]);
    const destroyed = all.find((event) => event.type === "enemy-destroyed");
    assert.ok(destroyed, "expected enemy-destroyed");
    assert.equal(destroyed.enemy, "enemy-1");
    assert.equal(destroyed.variant, "armor");
    assert.equal(slice.enemies.length, 0);
    assert.equal(slice.counters.enemiesDestroyed, 1);
    const cleanup = run(slice, ENEMY_AI.explosionLifetime + 0.5, dt);
    const cleaned = cleanup.find((event) => event.type === "enemy-cleanup");
    assert.ok(cleaned, "expected the explosion cleanup event");
    assert.ok(
      Math.abs(cleaned.at - destroyed.at - ENEMY_AI.explosionLifetime) < 2 * dt + EPS,
      `cleanup gap ${cleaned.at - destroyed.at}`,
    );
  }
});

test("a frozen enemy holds position, think and cooldown until the timer ends", () => {
  for (const dt of FRAMES) {
    const start = cell(2, 0);
    const slice = enemySlice(
      { variant: "fast", intent: "roam", x: start.x, y: start.y, direction: "right", directionChangeTime: 3.0 },
      { player: { x: -8, y: 0 }, rng: rngQueue([]) },
    );
    const [enemy] = slice.enemies;
    run(slice, 0.2, dt);
    freezeEnemy(slice, enemy, 1.0);
    const frozenAt = { x: enemy.x, y: enemy.y, thinkTime: enemy.thinkTime, fireCooldown: enemy.fireCooldown };
    const stillSteps = Math.round(0.9 / dt);
    for (let i = 0; i < stillSteps; i += 1) stepSlice(slice, {}, dt);
    assert.equal(enemy.x, frozenAt.x);
    assert.equal(enemy.y, frozenAt.y);
    assert.equal(enemy.thinkTime, frozenAt.thinkTime);
    assert.equal(enemy.fireCooldown, frozenAt.fireCooldown);
    assert.equal(enemy.frozen, true);
    run(slice, 0.5, dt);
    assert.ok(enemy.x > frozenAt.x + EPS, "expected the enemy to resume moving");
  }
});

test("tanks block each other at two half-extents", () => {
  for (const dt of FRAMES) {
    const centre = cell(6, 0);
    const slice = createSlice({
      stage: LEVEL1,
      player: { x: 6, y: -12, direction: "left" },
      enemies: [
        { variant: "basic", intent: "roam", x: centre.x, y: centre.y, direction: "up", directionChangeTime: 3.0 },
        { variant: "fast", intent: "roam", x: cell(2, 0).x, y: cell(2, 0).y, direction: "right", directionChangeTime: 3.0 },
      ],
      rng: rngQueue([]),
    });
    const [blocker, runner] = slice.enemies;
    freezeEnemy(slice, blocker, 60);
    run(slice, 2.0, dt);
    const tankReach = TANK_HALF_EXTENT * 2;
    assert.ok(
      Math.abs(runner.x - (blocker.x - tankReach)) < EPS,
      `runner x ${runner.x} vs ${blocker.x - tankReach}`,
    );
    const playerSteps = Math.round(1.2 / dt);
    for (let i = 0; i < playerSteps; i += 1) stepSlice(slice, { direction: "left" }, dt);
    assert.ok(
      Math.abs(slice.player.x - (blocker.x + tankReach)) < EPS,
      `player x ${slice.player.x} vs ${blocker.x + tankReach}`,
    );
  }
});

test("enemy bullets pass through enemy tanks", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: LEVEL1,
      player: { x: 4, y: -10 },
      enemies: [
        { variant: "basic", x: -10, y: -10, direction: "up", directionChangeTime: 3.0 },
        { variant: "power", x: -12, y: -10, direction: "right", directionChangeTime: 3.0 },
      ],
      rng: rngQueue([]),
    });
    const [shield] = slice.enemies;
    freezeEnemy(slice, shield, 60);
    const events = run(slice, 1.5, dt);
    assert.equal(events.some((event) => event.type === "tank-hit"), false);
    assert.equal(shield.alive, true);
    assert.ok(
      events.some((event) => event.type === "wall-hit" && event.column === 2 && event.row === 1),
      "expected the shot to continue to the brick behind the shield",
    );
  }
});

test("a player shot and an enemy shot annihilate each other", () => {
  for (const dt of FRAMES) {
    const start = cell(0, 0);
    const slice = enemySlice(
      { variant: "basic", x: start.x, y: start.y, direction: "right", directionChangeTime: 3.0 },
      { player: { x: 0, y: -12, direction: "left" }, rng: rngQueue([]) },
    );
    const events = [];
    events.push(...stepSlice(slice, { fire: true }, dt));
    let guard = 0;
    while (slice.shots.length > 0 && guard < 300) {
      events.push(...stepSlice(slice, {}, dt));
      guard += 1;
    }
    const collided = events.find((event) => event.type === "shots-collided");
    assert.ok(collided, "expected the shots to annihilate");
    assert.equal(slice.shots.length, 0);
    assert.equal(events.some((event) => event.type === "tank-hit"), false);
  }
});

test("enemy behaviour is reproducible under the same seed", () => {
  for (const dt of FRAMES) {
    const script = () =>
      enemySlice(
        { variant: "power", x: cell(0, 0).x, y: cell(0, 0).y, direction: "right" },
        { player: { x: 0, y: -12 }, enemySeed: 4242 },
      );
    const runs = [script(), script()].map((slice) => run(slice, 3.0, dt));
    const [a, b] = runs;
    assert.deepEqual(
      a.map((event) => event.type),
      b.map((event) => event.type),
    );
  }
  const dt = 1 / 60;
  const runs = [7, 7].map((seed) =>
    enemySlice(
      { variant: "power", x: cell(0, 0).x, y: cell(0, 0).y, direction: "right" },
      { player: { x: 0, y: -12 }, enemySeed: seed },
    ),
  );
  runs.forEach((slice) => run(slice, 6.0, dt));
  const [a, b] = runs;
  assert.equal(a.enemies[0].x, b.enemies[0].x);
  assert.equal(a.enemies[0].y, b.enemies[0].y);
  assert.deepEqual(a.enemies[0].direction, b.enemies[0].direction);
});

test("spawnEnemy validates input and registers on the slice", () => {
  const slice = enemySlice({ variant: "fast", x: 0, y: -12, direction: "left" });
  assert.equal(slice.enemies.length, 1);
  const extra = spawnEnemy(slice, { variant: "armor", x: 2, y: -6 });
  assert.equal(extra.id, "enemy-2");
  assert.equal(extra.health, 3);
  assert.equal(slice.enemies.length, 2);
  assert.throws(() => spawnEnemy(slice, { variant: "royal" }), /unknown enemy variant/);
  assert.throws(() => spawnEnemy(slice, { variant: "basic", direction: "north" }), /cardinal name or non-zero vector/);
  assert.throws(() => spawnEnemy(slice, { variant: "basic", direction: { x: 0, y: 0 } }), /cardinal name or non-zero vector/);
  assert.throws(() => freezeEnemy(slice, "enemy-9", 1), /unknown enemy/);
});

test("spawnEnemy accepts every pickup id as a carrier reward and rejects unknown ones", () => {
  const slice = enemySlice({ variant: "basic", x: 0, y: -12 });
  for (const pickup of PICKUPS) {
    const enemy = spawnEnemy(slice, { variant: "basic", x: 2, y: -6, carrier: pickup });
    assert.equal(enemy.carrier, pickup);
  }
  assert.equal(slice.enemies[0].carrier, null, "a plain enemy carries no reward");
  assert.throws(() => spawnEnemy(slice, { variant: "basic", carrier: "rail-gun" }), /unknown carrier reward/);
  assert.throws(() => spawnEnemy(slice, { variant: "basic", carrier: "" }), /unknown carrier reward/);
});

test("a carrier enemy drops exactly its carried pickup on death", () => {
  for (const dt of FRAMES) {
    const slice = enemySlice(
      { variant: "fast", x: 6, y: -6, carrier: "eagle-ward", direction: "left", directionChangeTime: 99 },
      { player: { x: 0, y: 0, invincible: 60 }, rng: rngQueue([]) },
    );
    const [enemy] = slice.enemies;
    enemy.takeDamage(enemy.health);
    const events = run(slice, dt, dt);
    const spawned = events.find((event) => event.type === "bonus-spawned");
    assert.ok(spawned, "carrier death drops its reward");
    assert.equal(spawned.enemy, enemy.id);
    assert.equal(spawned.bonusType, "eagle-ward");
    assert.equal(slice.bonuses.length, 1);
    assert.equal(slice.bonuses[0].type, "eagle-ward");
    assert.equal(slice.bonuses[0].x, enemy.x);
    assert.equal(slice.bonuses[0].y, enemy.y);
    assert.equal(slice.counters.bonusesSpawned, 1);
  }
});

test("a plain enemy death drops nothing while a carrier boss drops its reward over the random table", () => {
  for (const dt of FRAMES) {
    const plain = enemySlice(
      { variant: "basic", x: 6, y: -6, direction: "left", directionChangeTime: 99 },
      { player: { x: 0, y: 0, invincible: 60 }, rng: rngQueue([]) },
    );
    plain.enemies[0].takeDamage(plain.enemies[0].health);
    const plainEvents = run(plain, dt, dt);
    assert.equal(plainEvents.some((event) => event.type === "bonus-spawned"), false);
    assert.equal(plain.bonuses.length, 0);
    assert.equal(plain.counters.bonusesSpawned, 0);

    const boss = enemySlice(
      { variant: "boss", x: 6, y: -6, carrier: "heavy-shell", direction: "left", directionChangeTime: 99 },
      { player: { x: 0, y: 0, invincible: 60 }, rng: rngQueue([]) },
    );
    boss.enemies[0].takeDamage(99);
    const bossEvents = run(boss, dt, dt);
    const drops = bossEvents.filter((event) => event.type === "bonus-spawned");
    assert.equal(drops.length, 1);
    assert.equal(drops[0].bonusType, "heavy-shell", "the carrier reward wins over the random boss table");
    assert.equal(boss.bonuses[0].type, "heavy-shell");
    assert.equal(boss.counters.bossesDestroyed, 1);
  }
});
