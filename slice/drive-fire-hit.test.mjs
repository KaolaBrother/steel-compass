import test from "node:test";
import assert from "node:assert/strict";
import {
  MUZZLE_OFFSET,
  PLAYER_TANK,
  SHOT,
  createSlice,
  createTankTarget,
  fireShot,
  stepSlice,
} from "./game-slice.mjs";
import { STAGES, cellCenter } from "./stage-layouts.mjs";
import { replay } from "./replay.mjs";

const LEVEL1 = STAGES[0];
const EPS = 1e-6;
const FRAME = 1 / 60;

function run(script, fps, options = {}) {
  return replay(
    createSlice({ stage: LEVEL1, player: { x: -4, y: 12, direction: "right" }, ...options }),
    script,
    fps,
  );
}

const ENCOUNTER = [
  { for: 0.5, direction: "up" },
  { for: 0.5, direction: "right" },
  { for: 0.05, fire: true },
  { for: 0.55 },
  { for: 0.05, fire: true },
  { for: 0.2, fire: true },
  { for: 0.4 },
  { for: 0.05, fire: true },
  { for: 0.6, fireShot: { x: -3.8, y: 12, direction: "up", faction: "enemy" } },
  { for: 0.4, fireShot: { x: -3.8, y: 12, direction: "up", faction: "enemy" } },
  { for: 1.0 },
];

test("constants match the Godot player tank and bullet", () => {
  assert.equal(PLAYER_TANK.speed, 5);
  assert.equal(PLAYER_TANK.health, 3);
  assert.equal(PLAYER_TANK.damage, 1);
  assert.equal(PLAYER_TANK.fireRate, 0.5);
  assert.equal(PLAYER_TANK.spawnInvincible, 1.0);
  assert.equal(PLAYER_TANK.hitInvincible, 1.5);
  assert.equal(SHOT.speed, 15);
  assert.equal(SHOT.damage, 1);
  assert.equal(SHOT.lifetime, 5);
  assert.equal(MUZZLE_OFFSET, 2.4);
});

test("controlled drive/fire/hit encounter: same distance, cadence and damage at 30 and 60 fps", () => {
  const [a, b] = [30, 60].map((fps) => run(ENCOUNTER, fps));

  assert.ok(Math.abs(a.slice.player.x - -3.8) < EPS, `player x ${a.slice.player.x}`);
  assert.ok(Math.abs(a.slice.player.y - 9.5) < EPS, `player y ${a.slice.player.y}`);
  assert.ok(Math.abs(a.slice.player.x - b.slice.player.x) < EPS, `x ${a.slice.player.x} vs ${b.slice.player.x}`);
  assert.ok(Math.abs(a.slice.player.y - b.slice.player.y) < EPS, `y ${a.slice.player.y} vs ${b.slice.player.y}`);
  const distance = Math.hypot(a.slice.player.x - -4, a.slice.player.y - 12);
  assert.ok(Math.abs(distance - Math.hypot(0.2, 2.5)) < EPS, `distance ${distance}`);

  assert.equal(a.slice.counters.shotsFired, 5);
  assert.equal(b.slice.counters.shotsFired, 5);

  assert.deepEqual(
    a.events.map((event) => event.type),
    b.events.map((event) => event.type),
  );

  const wallHits = (run) => run.events.filter((event) => event.type === "wall-hit");
  const hitsA = wallHits(a);
  const hitsB = wallHits(b);
  assert.equal(hitsA.length, 3);
  for (let i = 0; i < hitsA.length; i += 1) {
    assert.ok(Math.abs(hitsA[i].x - hitsB[i].x) < EPS, `hit ${i} x ${hitsA[i].x} vs ${hitsB[i].x}`);
    assert.ok(Math.abs(hitsA[i].y - hitsB[i].y) < EPS, `hit ${i} y ${hitsA[i].y} vs ${hitsB[i].y}`);
  }
  assert.deepEqual(hitsA.map((hit) => [hit.column, hit.row, hit.health]), [[5, 11, 1], [5, 11, 0], [6, 11, 1]]);

  const brick = a.slice.stage.walls.get("5,11");
  assert.equal(brick.alive, false);
  assert.equal(a.slice.counters.bricksRemoved, 1);
  assert.equal(a.slice.counters.wallsRemoved, 1);

  const tankHits = (run) => run.events.filter((event) => event.type === "tank-hit");
  const playerHitsA = tankHits(a);
  const playerHitsB = tankHits(b);
  assert.equal(playerHitsA.length, 2);
  assert.equal(playerHitsB.length, 2);
  assert.deepEqual(
    playerHitsA.map((hit) => ({ target: hit.target, health: hit.health, blocked: hit.blocked })),
    [
      { target: "player", health: 2, blocked: false },
      { target: "player", health: 2, blocked: true },
    ],
  );
  assert.equal(a.slice.player.health, 2);
  assert.equal(b.slice.player.health, 2);
});

test("shot impact events carry shell identity, direction and faction attribution", () => {
  const result = run(ENCOUNTER, 60);
  const wallHit = result.events.find((event) => event.type === "wall-hit");
  assert.ok(wallHit, "expected a wall hit");
  assert.equal(typeof wallHit.shot, "string");
  assert.deepEqual(wallHit.direction, { x: 1, y: 0 });
  assert.equal(wallHit.source, "player");
  const tankHit = result.events.find((event) => event.type === "tank-hit" && event.target === "player");
  assert.ok(tankHit, "expected a player hit");
  assert.equal(typeof tankHit.shot, "string");
  assert.deepEqual(tankHit.direction, { x: 0, y: -1 });
  assert.equal(tankHit.source, "enemy");
});

test("the blocked move stops the tank 1.8 from the wall centre", () => {
  const result = run(ENCOUNTER, 60);
  const wallCentre = cellCenter(5, 11).x;
  assert.ok(Math.abs(wallCentre - result.slice.player.x - (0.9 + 0.9)) < EPS, `stop ${result.slice.player.x}`);
});

test("the fire cooldown ignores presses inside 0.5 s and fires after it", () => {
  const slice = createSlice({ stage: LEVEL1, player: { x: -4, y: 12, direction: "right" } });
  stepSlice(slice, { fire: true }, FRAME);
  stepSlice(slice, { fire: true }, 0.45);
  assert.equal(slice.counters.shotsFired, 1);
  stepSlice(slice, { fire: true }, 0.06);
  assert.equal(slice.counters.shotsFired, 2);
});

test("an enemy shot damages the player once, then the 1.5 s invincibility blocks", () => {
  const slice = createSlice({
    player: { x: 0, y: 0, direction: "right", invincible: 0 },
    brick: { x: 15, y: 15, w: 1, h: 1 },
  });
  fireShot(slice, { x: 4, y: 0, direction: "left", faction: "enemy" });
  let events = stepSlice(slice, {}, 0.2);
  events.push(...stepSlice(slice, {}, 0.2));
  const hit = events.find((event) => event.type === "tank-hit");
  assert.ok(hit, "expected a player hit");
  assert.equal(hit.target, "player");
  assert.equal(hit.health, 2);
  assert.equal(hit.damage, 1);
  assert.equal(slice.player.invincible > 0, true);

  fireShot(slice, { x: 4, y: 0, direction: "left", faction: "enemy" });
  let follow = [];
  for (let i = 0; i < 30; i += 1) follow.push(...stepSlice(slice, {}, FRAME));
  const blocked = follow.filter((event) => event.type === "tank-hit");
  assert.ok(blocked.every((event) => event.blocked), "expected only blocked hits while invincible");
  assert.equal(slice.player.health, 2);
});

test("three enemy hits destroy the player and stop drive and fire", () => {
  const slice = createSlice({
    player: { x: 0, y: 0, direction: "right", invincible: 0 },
    brick: { x: 15, y: 15, w: 1, h: 1 },
  });
  const fireEnemy = () => {
    fireShot(slice, { x: 4, y: 0, direction: "left", faction: "enemy" });
    for (let i = 0; i < 80 && slice.shots.length > 0; i += 1) stepSlice(slice, {}, FRAME);
  };
  fireEnemy();
  assert.equal(slice.player.health, 2);
  for (let i = 0; i < 100; i += 1) stepSlice(slice, {}, FRAME);
  fireEnemy();
  assert.equal(slice.player.health, 1);
  for (let i = 0; i < 100; i += 1) stepSlice(slice, {}, FRAME);
  fireEnemy();
  assert.equal(slice.player.health, 0);
  assert.equal(slice.player.active, false);
  assert.equal(slice.counters.tanksDestroyed, 1);

  const x = slice.player.x;
  stepSlice(slice, { direction: "left", fire: true }, FRAME);
  assert.equal(slice.player.x, x);
  assert.equal(slice.counters.shotsFired, 3);
});

test("a player shot damages and destroys an enemy tank target", () => {
  const tank = createTankTarget({ x: 5, y: 0, health: 1, faction: "enemy" });
  const slice = createSlice({
    player: { x: 0, y: 0, direction: "right", invincible: 0 },
    brick: { x: 15, y: 15, w: 1, h: 1 },
    tanks: [tank],
  });
  const events = stepSlice(slice, { fire: true }, FRAME);
  events.push(...stepSlice(slice, {}, 0.1));
  const hit = events.find((event) => event.type === "tank-hit");
  assert.ok(hit, "expected a tank hit");
  assert.equal(hit.destroyed, true);
  assert.equal(tank.active, false);
  assert.equal(slice.counters.tanksDestroyed, 1);
});

test("spawn invincibility blocks damage for the first second", () => {
  const slice = createSlice({
    player: { x: 0, y: 0, direction: "right" },
    brick: { x: 15, y: 15, w: 1, h: 1 },
  });
  fireShot(slice, { x: 4, y: 0, direction: "left", faction: "enemy" });
  const events = [];
  for (let i = 0; i < 30; i += 1) events.push(...stepSlice(slice, {}, FRAME));
  const hit = events.find((event) => event.type === "tank-hit");
  assert.ok(hit, "expected a hit inside the invincibility window");
  assert.equal(hit.blocked, true);
  assert.equal(slice.player.health, 3);
});

test("opposing shots annihilate each other mid-flight", () => {
  const slice = createSlice({
    player: { x: 0, y: 10, direction: "right" },
    brick: { x: 15, y: 15, w: 1, h: 1 },
  });
  fireShot(slice, { x: -4, y: 0, direction: "right", faction: "player" });
  fireShot(slice, { x: 4, y: 0, direction: "left", faction: "enemy" });
  const events = [];
  for (let i = 0; i < 40; i += 1) events.push(...stepSlice(slice, {}, FRAME));
  const collided = events.find((event) => event.type === "shots-collided");
  assert.ok(collided, "expected a bullet collision");
  assert.equal(slice.shots.length, 0);
  assert.deepEqual(collided.sources.sort(), ["enemy", "player"]);
});

test("a shot expires at the end of the Godot 5 s lifetime", () => {
  const slice = createSlice({
    player: { x: 0, y: 0, direction: "right" },
    brick: { x: 15, y: 15, w: 1, h: 1 },
  });
  fireShot(slice, { x: 0, y: 0, direction: "right", faction: "player", lifetime: 0.3 });
  const events = [];
  for (let i = 0; i < 40; i += 1) events.push(...stepSlice(slice, {}, FRAME));
  const expired = events.find((event) => event.type === "shot-expired");
  assert.ok(expired, "expected the shot to expire");
  assert.equal(expired.cause, "lifetime");
});

test("shots spawned at the muzzle hit a point-blank wall in the same step", () => {
  const spawn = cellCenter(4, 12);
  const slice = createSlice({ stage: LEVEL1, player: { x: spawn.x, y: spawn.y, direction: "right" } });
  const events = stepSlice(slice, { fire: true }, FRAME);
  const hit = events.find((event) => event.type === "wall-hit");
  assert.ok(hit, "expected an immediate wall hit");
  assert.equal(hit.element, "brick");
  assert.ok(Math.abs(hit.x - (spawn.x + MUZZLE_OFFSET)) < EPS, `hit x ${hit.x}`);
});
