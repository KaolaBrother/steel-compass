import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "./arena/compile.mjs";
import { arena, polygon } from "./arena/spec.mjs";
import { armTank, createBallistics, createShellState, stepShells } from "./ballistics.mjs";
import { createTank, createWorld } from "./kinematics.mjs";
import {
  absorbBeaconHit,
  applyPickupEffect,
  createPickupState,
  firePickupShell,
  spawnPickup,
  stepPickupEffects,
  stepPickups,
} from "./pickups.mjs";
import { STAKES } from "./stakes.mjs";
import { ARMOUR, GUNS, PICKUP, SIM, TANK } from "./tuning.mjs";

function fixture() {
  return compileArena(arena({
    level: 1,
    name: "pickup fixture",
    biome: "courtyard",
    landmark: "the supply mark",
    tacticalIdea: "measure pickups in open space",
    size: { w: 40, h: 40 },
    outline: polygon([[-20, -20], [20, -20], [20, 20], [-20, 20]]),
    terrain: [],
    solids: [],
    props: [],
    cover: [],
    lamps: [],
    markers: {
      start: [0, 0],
      gates: [],
      perches: [],
      supply: [],
      objectives: [],
      convoy: [],
    },
  }));
}

function setup() {
  const spec = fixture();
  const world = createWorld(spec);
  return { spec, world, ctx: createBallistics(spec, world) };
}

function tank(world, id, faction, unit, x, y, fx = 1, fy = 0) {
  return armTank(createTank(world, { id, faction, x, y, fx, fy }), unit);
}

function stepEffects(state, player, tanks, seconds) {
  const events = [];
  const steps = Math.ceil(seconds / SIM.dt);
  for (let i = 0; i < steps; i += 1) stepPickupEffects(state, player, tanks, events);
  return events;
}

function runShells(ctx, state, tanks) {
  const events = [];
  for (let i = 0; i < 600 && state.shells.length > 0; i += 1) stepShells(ctx, state, tanks, events);
  return events;
}

function only(events, type) {
  return events.filter((event) => event.type === type);
}

test("pickups collect by circle overlap and expire by lifetime", () => {
  const { world } = setup();
  const player = tank(world, "player", "player", "player", TANK.radius + PICKUP.radius, 0);
  const state = createPickupState();
  spawnPickup(state, "shield", 0, 0, []);
  const events = stepPickups(state, player, [], []);
  assert.equal(state.pickups.length, 0);
  assert.equal(state.counters.bonusesCollected, 1);
  assert.equal(events[0].type, "bonus-collected");
  assert.equal(events[0].bonusType, "shield");
  assert.equal(events[1].type, "bonus-effect-applied");
  assert.equal(events[1].effect, "shield");

  const far = createPickupState();
  const pickup = spawnPickup(far, "repair", 0, 0, [], { lifetime: SIM.dt * 2 });
  player.x = TANK.radius + PICKUP.radius + 0.01;
  player.sp = 1;
  stepPickups(far, player, [], []);
  assert.equal(far.pickups.length, 1);
  assert.equal(far.counters.bonusesCollected, 0);
  stepPickups(far, player, [], []);
  stepPickups(far, player, [], []);
  assert.equal(far.pickups.length, 0);
  assert.equal(far.counters.bonusesExpired, 1);
  assert.equal(pickup.collected, false);
});

test("shield and rapid fire are timed effects with expiry events", () => {
  const { world } = setup();
  const player = tank(world, "player", "player", "player", 0, 0);
  const state = createPickupState();
  applyPickupEffect(state, "shield", player, [], []);
  applyPickupEffect(state, "rapid-fire", player, [], []);
  assert.equal(player.invincible, PICKUP.shield);
  assert.equal(player.rapidFire, true);
  const early = stepEffects(state, player, [], PICKUP.shield + SIM.dt);
  assert.equal(player.invincible, 0);
  assert.equal(player.invincibleSource, null);
  assert.equal(player.rapidFire, true);
  assert.deepEqual(early.map((event) => event.effect), ["shield"]);
  const late = stepEffects(state, player, [], PICKUP.rapidFire - PICKUP.shield);
  assert.equal(player.rapidFire, false);
  assert.deepEqual(late.map((event) => event.effect), ["rapid-fire"]);
  assert.equal(state.activeBonuses.length, 0);
});

test("freeze immobilises regular enemies longer than a boss", () => {
  const { world } = setup();
  const player = tank(world, "player", "player", "player", 0, 0);
  const regular = tank(world, "regular", "enemy", "basic", 3, 0);
  const boss = tank(world, "boss", "enemy", "boss", 6, 0);
  const enemies = [regular, boss];
  const state = createPickupState();
  applyPickupEffect(state, "freeze", player, enemies, []);
  assert.equal(regular.frozen, true);
  assert.equal(boss.frozen, true);
  assert.equal(regular.frozenTimer, PICKUP.freeze);
  assert.equal(boss.frozenTimer, PICKUP.freezeBoss);
  stepEffects(state, player, enemies, PICKUP.freezeBoss + SIM.dt);
  assert.equal(boss.frozen, false);
  assert.equal(regular.frozen, true);
  const events = stepEffects(state, player, enemies, PICKUP.freeze - PICKUP.freezeBoss);
  assert.equal(regular.frozen, false);
  assert.equal(events.some((event) => event.type === "bonus-effect-expired" && event.effect === "freeze"), true);
});

test("extra life caps at the campaign maximum and repair restores three SP capped at maximum", () => {
  const { world } = setup();
  const player = tank(world, "player", "player", "player", 0, 0);
  const state = createPickupState({ lives: 8 });
  applyPickupEffect(state, "extra-life", player, [], []);
  assert.equal(state.lives, STAKES.maxLives);
  applyPickupEffect(state, "extra-life", player, [], []);
  assert.equal(state.lives, STAKES.maxLives);
  player.sp = 5;
  applyPickupEffect(state, "repair", player, [], []);
  assert.equal(player.sp, Math.min(player.spMax, 5 + PICKUP.repair));
  player.sp = 7;
  const events = applyPickupEffect(state, "repair", player, [], []);
  assert.equal(player.sp, player.spMax);
  assert.equal(events[0].amount, player.spMax - 7);
});

test("heavy shell makes exactly the next three shells ignore front armour", () => {
  const { world, ctx } = setup();
  const shooter = tank(world, "shooter", "player", "player", 4, 0, -1, 0);
  const target = tank(world, "heavy", "enemy", "armor", 0, 0, 1, 0);
  const pickups = createPickupState();
  applyPickupEffect(pickups, "heavy-shell", shooter, [], []);
  assert.equal(pickups.heavyShell, PICKUP.heavyShellCount);
  const shellState = createShellState();
  const multipliers = [];
  for (let shot = 0; shot < 4; shot += 1) {
    firePickupShell(pickups, shellState, shooter, []);
    const events = runShells(ctx, shellState, [shooter, target]);
    const hit = events.find((event) => event.type === "armour-hit" && event.target === target.id);
    multipliers.push(hit?.multiplier ?? null);
  }
  assert.deepEqual(multipliers, [
    ARMOUR.classes[target.armor].side,
    ARMOUR.classes[target.armor].side,
    ARMOUR.classes[target.armor].side,
    ARMOUR.classes[target.armor].front,
  ]);
  assert.equal(pickups.heavyShell, 0);
  assert.equal(target.sp, target.spMax - PICKUP.heavyShellCount * GUNS[shooter.gun].damage * ARMOUR.classes[target.armor].side);
});

test("beacon ward absorbs one hit through the objective seam", () => {
  const state = createPickupState();
  applyPickupEffect(state, "beacon-ward", null, [], []);
  assert.equal(state.beaconWard, true);
  const events = [];
  assert.equal(absorbBeaconHit(state, events, { x: 1, y: 2, source: "enemy" }), true);
  assert.equal(state.beaconWard, false);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "beacon-ward-absorbed");
  assert.equal(absorbBeaconHit(state, events), false);
  assert.equal(events.length, 1);
  applyPickupEffect(state, "beacon-ward", null, [], []);
  const applied = applyPickupEffect(state, "beacon-ward", null, [], []);
  assert.equal(applied[0].stacked, true);
});

test("v9 ability pickups canonicalise to one capped support charge pool", () => {
  const state = createPickupState();
  const pickup = spawnPickup(state, "missile-strike", 0, 0, []);
  assert.equal(pickup.type, "support-charge");
  const events = [];
  applyPickupEffect(state, "support-charge", null, [], events);
  applyPickupEffect(state, "air-support", null, [], events);
  applyPickupEffect(state, "support-charge", null, [], events);
  assert.equal(state.supportCharges, PICKUP.supportChargeMax);
  const applied = events.filter((event) => event.type === "bonus-effect-applied");
  assert.deepEqual(applied.map((event) => event.count), [1, 2, 2]);
  assert.deepEqual(applied.map((event) => event.full), [false, false, true]);
  assert.deepEqual(applied.map((event) => event.bonusType), ["support-charge", "support-charge", "support-charge"]);
});
