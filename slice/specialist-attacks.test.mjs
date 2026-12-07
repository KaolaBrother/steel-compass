import test from "node:test";
import assert from "node:assert/strict";
import {
  ENEMY_VARIANTS,
  SPECIAL_ATTACKS,
  WAVE,
  createSlice,
  fireShot,
  freezeEnemy,
  launchHomingMissile,
  spawnEnemy,
  stepSlice,
} from "./game-slice.mjs";
import { STAGES, cellCenter } from "./stage-layouts.mjs";

const LEVEL1 = STAGES[0];
const EPS = 1e-6;
const FRAMES = [1 / 30, 1 / 60];

function cell(column, row) {
  return cellCenter(column, row);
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

function pinned(spec) {
  return { direction: "up", directionChangeTime: 99, thinkTime: 0, speed: 0, ...spec };
}

function aimAttacks(slice) {
  return slice.enemies.filter((enemy) => enemy.attack !== null && enemy.attack.stage === "aim").length;
}

function hostilePatterns(slice) {
  const missiles = slice.missiles.filter((missile) => (missile.source?.faction ?? null) === "enemy").length;
  return (slice.missileWarning === null ? 0 : 1) + missiles + aimAttacks(slice);
}

test("the specialist variants spawn by ID alongside the ordinary roster", () => {
  assert.equal(ENEMY_VARIANTS.mortar.health, 2);
  assert.equal(ENEMY_VARIANTS.rail.health, 2);
  assert.equal(ENEMY_VARIANTS.bulwark.health, 3);
  for (const variant of ["basic", "fast", "power", "armor", "boss"]) {
    assert.ok(ENEMY_VARIANTS[variant], `${variant} retained`);
  }
  assert.deepEqual(WAVE.variantNames, ["basic", "fast", "power", "armor"]);
  const slice = createSlice({ stage: LEVEL1, player: { x: 0, y: -12 }, rng: rngQueue([]) });
  for (const variant of ["mortar", "rail", "bulwark"]) {
    const enemy = spawnEnemy(slice, { variant, x: -4, y: 0 });
    assert.equal(enemy.variant, variant);
    assert.equal(enemy.attack, null);
  }
  assert.equal(slice.enemies.length, 3);
});

test("a mortar marks the player's tile, hits it once and recovers", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: LEVEL1,
      player: { x: -10, y: -12, invincible: 0 },
      enemies: [pinned({ variant: "mortar", x: 0, y: 0 })],
      rng: rngQueue([]),
    });
    const [enemy] = slice.enemies;
    const events = run(slice, 1.4 + dt * 2, dt);
    const started = events.find((event) => event.type === "special-windup-started");
    assert.ok(started, "expected the mark windup");
    assert.equal(started.enemy, enemy.id);
    assert.equal(started.kind, "mortar");
    assert.equal(started.duration, SPECIAL_ATTACKS.mortar.aim);
    assert.deepEqual(started.aim, { column: 1, row: 0, x: -10, y: -12 });
    const impact = events.find((event) => event.type === "mortar-impact");
    assert.ok(impact, "expected the tile impact");
    assert.equal(impact.hit, true);
    assert.equal(impact.damage, 1);
    assert.equal(impact.column, 1);
    assert.equal(impact.row, 0);
    assert.equal(slice.player.health, 2);
    assert.equal(enemy.attack.stage, "recover");
    assert.equal(enemy.x, 0, "the mortar holds position through the attack");
    assert.equal(enemy.y, 0);
    const later = run(slice, SPECIAL_ATTACKS.mortar.recover + dt * 2, dt);
    assert.equal(enemy.attack, null, "the attack clears after recovery");
    assert.equal(later.some((event) => event.type === "mortar-impact"), false);
  }
});

test("a marked tile never follows the player: sidestepping after the lock dodges", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: LEVEL1,
      player: { x: -10, y: -12, invincible: 0 },
      enemies: [pinned({ variant: "mortar", x: 0, y: 0 })],
      rng: rngQueue([]),
    });
    const events = [];
    let moved = false;
    const steps = Math.round(2.0 / dt);
    for (let i = 0; i < steps; i += 1) {
      events.push(...stepSlice(slice, {}, dt));
      if (!moved && slice.enemies[0].attack?.stage === "aim") {
        slice.player.x = -6;
        moved = true;
      }
    }
    const impact = events.find((event) => event.type === "mortar-impact");
    assert.ok(impact, "expected the lob to land on the locked tile");
    assert.deepEqual({ column: impact.column, row: impact.row }, { column: 1, row: 0 });
    assert.equal(impact.hit, false, "the sidestepped player dodges the fixed tile");
    assert.equal(impact.damage, 0);
    assert.equal(slice.player.health, 3);
  }
});

test("a mortar lob clears cover and never touches walls or the eagle", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: LEVEL1,
      player: { x: 0, y: 10, invincible: 0 },
      enemies: [pinned({ variant: "mortar", x: -10, y: -10 })],
      rng: rngQueue([]),
    });
    const eagle = slice.stage.walls.get("6,12");
    const events = run(slice, 2.0, dt);
    const started = events.find((event) => event.type === "special-windup-started");
    assert.deepEqual({ column: started.aim.column, row: started.aim.row }, { column: 6, row: 11 });
    const impact = events.find((event) => event.type === "mortar-impact");
    assert.ok(impact && impact.hit, "the arc lands over the brick ring");
    assert.equal(events.some((event) => event.type === "wall-hit" || event.type === "wall-destroyed"), false);
    assert.equal(eagle.alive, true, "the eagle is untouchable by the lob");
    assert.equal(slice.outcome, null);
  }
});

test("a rail locks a cardinal lane, fires one straight shell and obeys cover", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: LEVEL1,
      player: { x: 0, y: -12, invincible: 0 },
      enemies: [pinned({ variant: "rail", x: -12, y: -12 })],
      rng: rngQueue([]),
    });
    const [enemy] = slice.enemies;
    const events = run(slice, 3.0, dt);
    const started = events.find((event) => event.type === "special-windup-started");
    assert.ok(started, "expected the lane guide windup");
    assert.equal(started.kind, "rail");
    assert.deepEqual(started.direction, { x: 1, y: 0 });
    const fired = events.find((event) => event.type === "enemy-shot-fired");
    assert.ok(fired, "expected the lane shot at windup end");
    assert.equal(fired.enemy, enemy.id);
    assert.equal(fired.special, "rail");
    assert.deepEqual(fired.direction, { x: 1, y: 0 });
    assert.equal(fired.damage, 1);
    const hit = events.find((event) => event.type === "tank-hit" && event.target === "player");
    assert.ok(hit, "expected the straight shell to reach the player");
    assert.equal(hit.damage, 1);
    assert.ok(
      Math.abs(fired.at - started.at - SPECIAL_ATTACKS.rail.aim) <= dt + EPS,
      `lead ${fired.at - started.at} @${1 / dt}fps`,
    );
  }
});

test("solid cover eats the rail shell before it reaches the player", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: LEVEL1,
      player: { x: -10, y: -10, invincible: 0 },
      enemies: [pinned({ variant: "rail", x: -10, y: 2 })],
      rng: rngQueue([]),
    });
    const events = run(slice, 3.0, dt);
    const started = events.find((event) => event.type === "special-windup-started");
    assert.ok(started, "expected the rail to acquire the lane");
    assert.deepEqual(started.direction, { x: 0, y: -1 });
    const fired = events.find((event) => event.type === "enemy-shot-fired");
    assert.ok(fired);
    const wallHit = events.find((event) => event.type === "wall-hit" && event.column === 1 && event.row === 6);
    assert.ok(wallHit, "expected the brick to absorb the shell");
    assert.equal(events.some((event) => event.type === "tank-hit" && event.target === "player"), false);
    assert.equal(slice.player.health, 3);
  }
});

test("crossing the rail's line during the guide dodges the shot", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: LEVEL1,
      player: { x: 0, y: -12, invincible: 0 },
      enemies: [pinned({ variant: "rail", x: -12, y: -12 })],
      rng: rngQueue([]),
    });
    const events = [];
    let moved = false;
    const steps = Math.round(2.5 / dt);
    for (let i = 0; i < steps; i += 1) {
      events.push(...stepSlice(slice, {}, dt));
      if (!moved && slice.enemies[0].attack?.stage === "aim") {
        slice.player.y = -8;
        moved = true;
      }
    }
    assert.ok(events.some((event) => event.type === "enemy-shot-fired"));
    assert.equal(events.some((event) => event.type === "tank-hit" && event.target === "player"), false);
    assert.equal(slice.player.health, 3);
  }
});

test("a rail waits for a lane instead of firing blind", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: LEVEL1,
      player: { x: -3, y: -7, invincible: 0 },
      enemies: [pinned({ variant: "rail", x: 0, y: 0 })],
      rng: rngQueue([]),
    });
    const early = run(slice, 4.0, dt);
    assert.equal(early.some((event) => event.type === "special-windup-started"), false);
    assert.equal(early.some((event) => event.type === "enemy-shot-fired"), false);
    slice.player.x = 0;
    const later = run(slice, 2.0, dt);
    const started = later.find((event) => event.type === "special-windup-started");
    assert.ok(started, "expected the lane lock once the player enters the column");
    assert.deepEqual(started.direction, { x: 0, y: -1 });
  }
});

test("a bulwark locks facing, fires a normal straight shot and holds through recovery", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -10, invincible: 0 },
      enemies: [pinned({ variant: "bulwark", x: 0, y: 0 })],
      rng: rngQueue([]),
    });
    const [enemy] = slice.enemies;
    const events = run(slice, SPECIAL_ATTACKS.bulwark.aim + 1.0, dt);
    const started = events.find((event) => event.type === "special-windup-started");
    assert.ok(started, "expected the facing lock");
    assert.equal(started.kind, "bulwark");
    assert.deepEqual(started.direction, { x: 0, y: -1 });
    assert.deepEqual(enemy.direction, { x: 0, y: -1 });
    const fired = events.find((event) => event.type === "enemy-shot-fired" && event.special === "bulwark");
    assert.ok(fired, "expected the committed straight shot");
    const hit = events.find((event) => event.type === "tank-hit" && event.target === "player");
    assert.ok(hit, "expected the locked shot to land");
    assert.equal(enemy.attack.stage, "recover");
    assert.deepEqual(enemy.direction, { x: 0, y: -1 }, "the facing stays locked into recovery");
    run(slice, SPECIAL_ATTACKS.bulwark.recover + dt * 2, dt);
    assert.equal(enemy.attack, null);
  }
});

test("frontal ordinary rounds glance off the bulwark plate; sides, rear, heavy lead and blasts connect", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -10, invincible: 60 },
      enemies: [pinned({ variant: "bulwark", x: 0, y: 0, direction: "up" })],
      rng: rngQueue([]),
    });
    const [enemy] = slice.enemies;
    freezeEnemy(slice, enemy, 60);
    const fire = (options) => stepSlice(slice, { fireShot: { source: slice.player, faction: "player", speed: 15, ...options } }, dt);
    fire({ x: 0, y: -3, direction: "down", damage: 1 });
    let events = run(slice, 0.5, dt);
    const glanced = events.find((event) => event.type === "tank-hit");
    assert.ok(glanced, "expected the frontal contact");
    assert.equal(glanced.glanced, true);
    assert.equal(glanced.blocked, true);
    assert.equal(glanced.damage, 0);
    assert.equal(enemy.health, 3);
    fire({ x: 4, y: 0, direction: "left", damage: 1 });
    events = run(slice, 0.5, dt);
    const side = events.find((event) => event.type === "tank-hit");
    assert.ok(side && !side.glanced, "expected the flank hit");
    assert.equal(side.damage, 1);
    assert.equal(enemy.health, 2);
    fire({ x: 0, y: 3, direction: "up", damage: 1 });
    events = run(slice, 0.5, dt);
    const rear = events.find((event) => event.type === "tank-hit");
    assert.ok(rear && rear.damage === 1, "expected the rear hit");
    assert.equal(enemy.health, 1);
    enemy.health = 3;
    fire({ x: 0, y: -3, direction: "down", damage: 2 });
    events = run(slice, 0.5, dt);
    const heavy = events.find((event) => event.type === "tank-hit");
    assert.ok(heavy && heavy.damage === 2 && !heavy.glanced, "expected the heavy lead to pierce");
    assert.equal(enemy.health, 1);
    enemy.health = 3;
    const flagged = fireShot(slice, { x: 0, y: -3, direction: "down", damage: 1, speed: 15, source: slice.player, faction: "player" });
    flagged.enemyDamage = 2;
    events = run(slice, 0.5, dt);
    const pierced = events.find((event) => event.type === "tank-hit");
    assert.ok(pierced && pierced.damage === 2 && !pierced.glanced, "expected a flagged heavy round to pierce");
    assert.equal(enemy.health, 1);
    const missile = launchHomingMissile(slice, {
      position: { x: 0, y: -4, altitude: 0.5 },
      target: enemy,
      damage: 2,
      phase: "homing",
      heading: { x: 0, y: 1, altitude: 0 },
    });
    events = run(slice, 1.0, dt);
    const blast = events.find((event) => event.type === "missile-impact" && event.id === missile.id);
    assert.ok(blast, "expected the blast to reach the bulwark");
    assert.equal(blast.damage, 2);
    assert.equal(enemy.health, -1);
    assert.equal(enemy.alive, false);
  }
});

test("a bulwark keeps its locked facing when the player circles behind it", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -10, invincible: 0 },
      enemies: [pinned({ variant: "bulwark", x: 0, y: 0 })],
      rng: rngQueue([]),
    });
    const [enemy] = slice.enemies;
    const events = [];
    let circled = false;
    const steps = Math.round(3.0 / dt);
    for (let i = 0; i < steps; i += 1) {
      events.push(...stepSlice(slice, {}, dt));
      if (!circled && enemy.attack?.stage === "aim") {
        slice.player.x = 0;
        slice.player.y = 10;
        circled = true;
      }
    }
    const fired = events.find((event) => event.type === "enemy-shot-fired");
    assert.ok(fired, "expected the committed shot");
    assert.deepEqual(fired.direction, { x: 0, y: -1 }, "the shot follows the locked facing");
    assert.equal(events.some((event) => event.type === "tank-hit" && event.target === "player"), false);
    assert.deepEqual(enemy.direction, { x: 0, y: -1 });
  }
});

test("two specialists take the one hostile pattern in stable enemy order", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -12, invincible: 60 },
      enemies: [
        pinned({ variant: "mortar", x: -4, y: 0 }),
        pinned({ variant: "mortar", x: 4, y: 0 }),
      ],
      rng: rngQueue([]),
    });
    const [first, second] = slice.enemies;
    const events = [];
    const steps = Math.round(4 / dt);
    for (let i = 0; i < steps; i += 1) {
      events.push(...stepSlice(slice, {}, dt));
      assert.ok(aimAttacks(slice) <= 1, `two windups at once t=${slice.time}`);
    }
    const started = events.filter((event) => event.type === "special-windup-started");
    assert.equal(started.length, 2);
    assert.equal(started[0].enemy, first.id, "the earlier enemy decides first");
    assert.equal(started[1].enemy, second.id);
    assert.ok(started[1].at > started[0].at, "the deferring specialist starts after the first pattern resolves");
    assert.equal(events.filter((event) => event.type === "mortar-impact").length, 2);
  }
});

test("a deferred specialist captures live aim, not a stale queued mark", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: LEVEL1,
      player: { x: -10, y: -12, invincible: 60 },
      enemies: [
        pinned({ variant: "mortar", x: -4, y: 0 }),
        pinned({ variant: "mortar", x: 4, y: 0 }),
      ],
      rng: rngQueue([]),
    });
    const events = [];
    const steps = Math.round(4 / dt);
    for (let i = 0; i < steps; i += 1) {
      if (slice.time > 1.0 && slice.time < 2.0) slice.player.x = -6;
      events.push(...stepSlice(slice, {}, dt));
    }
    const started = events.filter((event) => event.type === "special-windup-started");
    assert.equal(started.length, 2);
    assert.deepEqual({ column: started[0].aim.column, row: started[0].aim.row }, { column: 1, row: 0 });
    assert.deepEqual({ column: started[1].aim.column, row: started[1].aim.row }, { column: 3, row: 0 });
  }
});

test("the boss lock-on and a specialist windup share the one hostile pattern", () => {
  for (const dt of FRAMES) {
    const bossFirst = createSlice({
      player: { x: 0, y: -20, invincible: 60 },
      enemies: [
        { variant: "boss", x: 0, y: 0, direction: "up", directionChangeTime: 99, fireCooldown: 99, shotCount: 2, speed: 0 },
        pinned({ variant: "mortar", x: 6, y: 0 }),
      ],
      rng: rngQueue([]),
    });
    const events = [];
    const steps = Math.round(10 / dt);
    for (let i = 0; i < steps; i += 1) {
      events.push(...stepSlice(bossFirst, {}, dt));
      assert.ok(hostilePatterns(bossFirst) <= 1, `overlapping hostile patterns t=${bossFirst.time}`);
    }
    assert.ok(events.some((event) => event.type === "missile-warning-started"));
    const mortarStart = events.find((event) => event.type === "special-windup-started");
    assert.ok(mortarStart, "the mortar joins after the boss pattern clears");

    const mortarFirst = createSlice({
      player: { x: 0, y: -20, invincible: 60 },
      enemies: [
        pinned({ variant: "mortar", x: 6, y: 0 }),
        { variant: "boss", x: 0, y: 0, direction: "up", directionChangeTime: 99, fireCooldown: 99, shotCount: 2, speed: 0 },
      ],
      rng: rngQueue([]),
    });
    const later = [];
    const laterSteps = Math.round(10 / dt);
    for (let i = 0; i < laterSteps; i += 1) {
      later.push(...stepSlice(mortarFirst, {}, dt));
      assert.ok(hostilePatterns(mortarFirst) <= 1, `overlap with mortar first t=${mortarFirst.time}`);
    }
    const firstWindup = later.find((event) => event.type === "special-windup-started");
    const warning = later.find((event) => event.type === "missile-warning-started");
    assert.ok(firstWindup, "expected the mortar windup");
    assert.ok(warning, "expected the boss warning after the mortar pattern");
    assert.ok(warning.at > firstWindup.at);
  }
});

test("a frozen specialist suspends its windup clock and resumes on thaw", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -12, invincible: 60 },
      enemies: [pinned({ variant: "mortar", x: 0, y: 0 })],
      rng: rngQueue([]),
    });
    const [enemy] = slice.enemies;
    const events = [];
    let froze = false;
    let frozenRemaining = null;
    const steps = Math.round(4 / dt);
    for (let i = 0; i < steps; i += 1) {
      if (!froze && enemy.attack?.stage === "aim" && enemy.attack.remaining < 1.0) {
        freezeEnemy(slice, enemy, 0.5);
        froze = true;
        frozenRemaining = enemy.attack.remaining;
      }
      events.push(...stepSlice(slice, {}, dt));
      if (froze && enemy.frozen && enemy.attack) {
        assert.ok(Math.abs(enemy.attack.remaining - frozenRemaining) < EPS, "the mark clock is stopped while frozen");
      }
    }
    const impact = events.find((event) => event.type === "mortar-impact");
    const started = events.find((event) => event.type === "special-windup-started");
    assert.ok(started && impact, `windup ${started?.at} impact ${impact?.at}`);
    const lead = impact.at - started.at;
    assert.ok(
      lead >= SPECIAL_ATTACKS.mortar.aim + 0.5 - dt - EPS && lead <= SPECIAL_ATTACKS.mortar.aim + 0.5 + 3 * dt + EPS,
      `frozen mark lead ${lead} @${1 / dt}fps`,
    );
  }
});

test("a dead owner releases its warning and the slot for the next specialist", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -12, invincible: 60 },
      enemies: [
        pinned({ variant: "mortar", x: -4, y: 0 }),
        pinned({ variant: "mortar", x: 4, y: 0 }),
      ],
      rng: rngQueue([]),
    });
    const [first, second] = slice.enemies;
    const events = [];
    let killed = false;
    const steps = Math.round(4.5 / dt);
    for (let i = 0; i < steps; i += 1) {
      if (!killed && first.attack?.stage === "aim") {
        first.alive = false;
        killed = true;
      }
      events.push(...stepSlice(slice, {}, dt));
      assert.ok(aimAttacks(slice) <= 1, `two windups at once t=${slice.time}`);
    }
    const cancelled = events.find((event) => event.type === "special-windup-cancelled");
    assert.ok(cancelled, "expected the death to clear the owned warning");
    assert.equal(cancelled.enemy, first.id);
    assert.equal(cancelled.cause, "enemy-destroyed");
    assert.equal(events.filter((event) => event.type === "mortar-impact").length, 1, "only the survivor lands a lob");
    const starts = events.filter((event) => event.type === "special-windup-started");
    assert.equal(starts.length, 2);
    assert.equal(starts[1].enemy, second.id, "the freed slot passes to the second specialist");
  }
});

test("losing the player mid-windup cancels the pattern", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -12, invincible: 0 },
      enemies: [pinned({ variant: "mortar", x: 0, y: 0 })],
      rng: rngQueue([]),
    });
    const [enemy] = slice.enemies;
    const events = [];
    let dropped = false;
    const steps = Math.round(3 / dt);
    for (let i = 0; i < steps; i += 1) {
      if (!dropped && enemy.attack?.stage === "aim") {
        slice.player.active = false;
        dropped = true;
      }
      events.push(...stepSlice(slice, {}, dt));
    }
    const cancelled = events.find((event) => event.type === "special-windup-cancelled");
    assert.ok(cancelled, "expected the windup to cancel without a live target");
    assert.equal(cancelled.cause, "player-inactive");
    assert.equal(events.some((event) => event.type === "mortar-impact"), false);
    assert.equal(enemy.attack, null);
  }
});

test("specialists need a live target to start a pattern", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -12, active: false },
      enemies: [pinned({ variant: "mortar", x: 0, y: 0 }), pinned({ variant: "rail", x: 0, y: -10 })],
      rng: rngQueue([]),
    });
    const events = run(slice, 4.0, dt);
    assert.equal(events.some((event) => event.type === "special-windup-started"), false);
    assert.equal(events.some((event) => event.type === "mortar-impact"), false);
  }
});

test("attack state is serializable plain data for the renderer", () => {
  const slice = createSlice({
    stage: LEVEL1,
    player: { x: -10, y: -12 },
    enemies: [pinned({ variant: "mortar", x: 0, y: 0 }), pinned({ variant: "rail", x: -12, y: -10 })],
    rng: rngQueue([]),
  });
  run(slice, 0.2, 1 / 60);
  const mortar = slice.enemies[0];
  assert.ok(mortar.attack, "expected the mortar windup to start");
  const copy = JSON.parse(JSON.stringify(mortar.attack));
  assert.equal(copy.kind, "mortar");
  assert.equal(copy.stage, "aim");
  assert.equal(copy.duration, SPECIAL_ATTACKS.mortar.aim);
  assert.ok(copy.remaining <= copy.duration && copy.remaining > 0);
  assert.deepEqual(copy.aim, { column: 1, row: 0, x: -10, y: -12 });
  assert.equal(copy.direction, null);
});

test("specialist behaviour is reproducible under the same seed", () => {
  for (const dt of FRAMES) {
    const script = () =>
      createSlice({
        stage: LEVEL1,
        player: { x: -10, y: -12, invincible: 0 },
        enemies: [
          pinned({ variant: "mortar", x: -4, y: 0 }),
          pinned({ variant: "rail", x: -12, y: -10 }),
          pinned({ variant: "bulwark", x: 4, y: 4 }),
        ],
        enemySeed: 613,
      });
    const runs = [script(), script()].map((slice) => run(slice, 8.0, dt));
    const [a, b] = runs;
    assert.deepEqual(a.map((event) => event.type), b.map((event) => event.type));
    assert.deepEqual(a, b);
  }
});
