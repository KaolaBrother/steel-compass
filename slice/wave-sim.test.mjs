import test from "node:test";
import assert from "node:assert/strict";
import { createSlice, createTankTarget, stepSlice, WAVE, PLAYER_TANK } from "./game-slice.mjs";
import { STAGES } from "./stage-layouts.mjs";

const LEVEL1 = STAGES[0];
const FRAME = 1 / 60;
const EPS = 1e-6;
const MARKERS = LEVEL1.spawns.enemy.map((p) => ({ x: p.x, y: p.y }));

function run(slice, seconds, action = {}) {
  const events = [];
  for (let t = 0; t < seconds - EPS; t += FRAME) {
    events.push(...stepSlice(slice, action, FRAME));
  }
  return events;
}

function eventsOfType(events, type) {
  return events.filter((event) => event.type === type);
}

test("spawn cadence: first spawn immediate, then every 3.0 s, capped at four active", () => {
  const slice = createSlice({ stage: LEVEL1, wave: true, enemySeed: 7 });
  const events = run(slice, 9.6);
  const spawns = eventsOfType(events, "enemy-spawned");
  assert.equal(spawns.length, 4);
  assert.ok(spawns[0].at < 0.05, `first spawn at ${spawns[0].at}`);
  for (let i = 1; i < spawns.length; i += 1) {
    const gap = spawns[i].at - spawns[i - 1].at;
    assert.ok(Math.abs(gap - WAVE.spawnInterval) < FRAME * 2, `spawn gap ${gap}`);
  }
  for (const spawn of spawns) {
    assert.ok(MARKERS.some((p) => p.x === spawn.x && p.y === spawn.y), `spawn point ${spawn.x},${spawn.y}`);
  }
  assert.equal(slice.wave.remaining, 16);
  assert.equal(slice.wave.active, 4);
  assert.equal(slice.enemies.length, 4);
  const more = run(slice, 4.0);
  assert.equal(eventsOfType(more, "enemy-spawned").length, 0);
  assert.equal(slice.wave.remaining, 16);
});

test("a saturated wave refills a freed slot on the next frame once the timer is past due", () => {
  const slice = createSlice({ stage: LEVEL1, wave: true, enemySeed: 7 });
  run(slice, 12.0);
  assert.equal(slice.wave.active, 4);
  slice.enemies[0].takeDamage(99);
  const events = run(slice, 0.15);
  assert.equal(slice.wave.active, 4);
  assert.equal(slice.wave.remaining, 15);
  assert.ok(eventsOfType(events, "enemy-spawned").length >= 1, "refill spawn did not land on the next frame");
});

test("a freed slot refills at the next 3.0 s boundary while the timer is still armed", () => {
  const slice = createSlice({ stage: LEVEL1, wave: true, enemySeed: 7 });
  run(slice, 9.2);
  assert.equal(slice.wave.active, 4);
  slice.enemies[0].takeDamage(99);
  run(slice, FRAME * 2);
  assert.equal(slice.wave.active, 3);
  const events = run(slice, 3.1);
  const spawn = eventsOfType(events, "enemy-spawned")[0];
  assert.ok(spawn, "no refill spawn");
  assert.ok(spawn.at >= 11.9 && spawn.at <= 12.4, `refill at ${spawn.at}`);
  assert.equal(slice.wave.active, 4);
});

test("blocked points report enemy-spawn-blocked on each 3.0 s retry and spawn once cleared", () => {
  const slice = createSlice({ stage: LEVEL1, wave: { total: 5 }, enemySeed: 3 });
  const blockers = MARKERS.map((p) => createTankTarget({ x: p.x, y: p.y }));
  slice.tanks.push(...blockers);
  const blocked = run(slice, 7.0);
  const blockedEvents = eventsOfType(blocked, "enemy-spawn-blocked");
  assert.equal(eventsOfType(blocked, "enemy-spawned").length, 0);
  assert.equal(slice.enemies.length, 0);
  assert.equal(slice.wave.remaining, 5);
  assert.ok(blockedEvents.length >= 3, `blocked attempts: ${blockedEvents.length}`);
  for (const event of blockedEvents) {
    assert.equal(event.remaining, 5);
    assert.equal(event.active, 0);
    assert.equal(event.score, 0);
    assert.equal(event.lives, 3);
  }
  for (let i = 1; i < blockedEvents.length; i += 1) {
    const gap = blockedEvents[i].at - blockedEvents[i - 1].at;
    assert.ok(Math.abs(gap - WAVE.spawnInterval) < FRAME * 2, `retry gap ${gap}`);
  }
  blockers.forEach((tank) => { tank.active = false; });
  const after = run(slice, WAVE.spawnInterval + 0.5);
  assert.equal(eventsOfType(after, "enemy-spawned").length, 1);
  assert.equal(slice.wave.remaining, 4);
  assert.equal(slice.wave.active, 1);
});

test("the variant draw protocol is deterministic for a seed", () => {
  const wave = { total: 8, maxActive: 8, raidCap: 0 };
  const a = createSlice({ stage: LEVEL1, wave, enemySeed: 11, player: { invincible: 1e9, x: -12, y: -6 } });
  const b = createSlice({ stage: LEVEL1, wave, enemySeed: 11, player: { invincible: 1e9, x: -12, y: -6 } });
  const seqA = eventsOfType(run(a, 30), "enemy-spawned").map((e) => `${e.variant}@${e.x},${e.y}`);
  const seqB = eventsOfType(run(b, 30), "enemy-spawned").map((e) => `${e.variant}@${e.x},${e.y}`);
  assert.deepEqual(seqA, seqB);
  assert.equal(seqA.length, 8);
  for (const entry of seqA) {
    assert.ok(/^(basic|fast|power|armor|boss)@/.test(entry), entry);
  }
});

test("a boss without an authored duel records its table score once", () => {
  const slice = createSlice({ stage: LEVEL1, wave: { total: 2, maxActive: 1 }, rng: () => 0.0 });
  run(slice, FRAME * 2);
  assert.equal(slice.enemies.length, 1);
  assert.equal(slice.enemies[0].variant, "boss");
  slice.enemies[0].takeDamage(99);
  const events = run(slice, FRAME * 2);
  const destroyed = eventsOfType(events, "enemy-destroyed")[0];
  assert.equal(destroyed.score, 400);
  assert.equal(destroyed.active, 0);
  assert.equal(destroyed.lives, 3);
  const boss = eventsOfType(events, "boss-destroyed")[0];
  assert.equal(boss.score, 400);
  assert.equal(slice.score, 400);
  assert.equal(slice.counters.bossesDestroyed, 1);
});

test("player destruction costs a life and respawns at the marker after 2.0 s", () => {
  const slice = createSlice({ stage: LEVEL1, wave: true, enemySeed: 5 });
  slice.player.invincible = 0;
  slice.player.health = 1;
  const events = run(slice, 0.3, {
    fireShot: { x: -12, y: 11.2, direction: "down", faction: "enemy", speed: 15, damage: 1 },
  });
  const destroyed = eventsOfType(events, "player-destroyed");
  assert.equal(destroyed.length, 1);
  assert.equal(destroyed[0].lives, 2);
  assert.equal(slice.lives, 2);
  assert.equal(slice.player.active, false);
  const waiting = run(slice, 1.6);
  assert.equal(eventsOfType(waiting, "player-respawned").length, 0);
  const after = run(slice, 0.6);
  const respawn = eventsOfType(after, "player-respawned");
  assert.equal(respawn.length, 1);
  assert.equal(respawn[0].x, -12);
  assert.equal(respawn[0].y, 12);
  assert.equal(respawn[0].lives, 2);
  assert.equal(respawn[0].invincible, PLAYER_TANK.spawnInvincible);
  assert.equal(slice.player.active, true);
  assert.equal(slice.player.health, PLAYER_TANK.health);
  assert.equal(slice.player.direction, "up");
  assert.ok(slice.player.invincible > 0 && slice.player.invincible <= PLAYER_TANK.spawnInvincible);
  assert.equal(slice.outcome, null);
});

test("the last life ends the wave in game-over with no respawn", () => {
  const slice = createSlice({ stage: LEVEL1, wave: { lives: 1 }, enemySeed: 5 });
  slice.player.invincible = 0;
  slice.player.health = 1;
  const events = run(slice, 0.3, {
    fireShot: { x: -12, y: 11.2, direction: "down", faction: "enemy", speed: 15, damage: 1 },
  });
  const destroyed = eventsOfType(events, "player-destroyed")[0];
  assert.equal(destroyed.lives, 0);
  const over = eventsOfType(events, "game-over")[0];
  assert.ok(over, "no game-over event");
  assert.equal(over.cause, "lives");
  assert.equal(over.score, 0);
  assert.equal(slice.outcome, "game-over");
  const after = run(slice, 3.0);
  assert.equal(eventsOfType(after, "player-respawned").length, 0);
  assert.equal(after.length, 0);
});

test("an eagle hit ends in game-over without touching lives", () => {
  const slice = createSlice({ stage: LEVEL1, wave: true, enemySeed: 5 });
  slice.score = 1400;
  slice.lives = 2;
  const events = run(slice, 0.4, {
    fireShot: { x: 0, y: 10.95, direction: "down", faction: "enemy", speed: 15, damage: 1 },
  });
  const over = eventsOfType(events, "game-over")[0];
  assert.ok(over, "no game-over event");
  assert.equal(over.cause, "eagle");
  assert.equal(over.lives, 2);
  assert.equal(over.score, 1400);
  assert.equal(slice.outcome, "game-over");
  assert.equal(slice.lives, 2);
});

test("the last kill arms level-complete 2.0 s later", () => {
  const slice = createSlice({ stage: LEVEL1, wave: { total: 1, maxActive: 1, spawns: [{ x: 0, y: -12 }] }, enemySeed: 2 });
  run(slice, FRAME * 2);
  assert.equal(slice.enemies.length, 1);
  slice.enemies[0].takeDamage(99);
  const kill = run(slice, FRAME * 2);
  const destroyed = eventsOfType(kill, "enemy-destroyed")[0];
  assert.equal(destroyed.remaining, 0);
  assert.equal(destroyed.active, 0);
  assert.equal(destroyed.score, 100);
  assert.equal(slice.outcome, null);
  const pending = run(slice, 1.8);
  assert.equal(eventsOfType(pending, "level-complete").length, 0);
  assert.equal(slice.outcome, null);
  const after = run(slice, 0.5);
  const complete = eventsOfType(after, "level-complete");
  assert.equal(complete.length, 1);
  assert.equal(complete[0].score, 1600);
  assert.equal(complete[0].lives, 4);
  assert.equal(complete[0].remaining, 0);
  assert.equal(complete[0].active, 0);
  assert.equal(slice.outcome, "level-complete");
  assert.equal(run(slice, 0.5).length, 0);
});

test("wave-spawned tanks run the shared enemy rules", () => {
  const slice = createSlice({ stage: LEVEL1, wave: { total: 1, maxActive: 1 }, enemySeed: 5 });
  run(slice, FRAME * 2);
  const enemy = slice.enemies[0];
  const start = { x: enemy.x, y: enemy.y };
  const events = run(slice, 4.0);
  const moved = Math.hypot(enemy.x - start.x, enemy.y - start.y) > 0;
  const fired = events.some((event) => event.type === "enemy-shot-fired");
  assert.ok(moved || fired, "wave-spawned enemy neither moved nor fired");
});
