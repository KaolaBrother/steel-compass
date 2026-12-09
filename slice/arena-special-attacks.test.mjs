import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "./arena/compile.mjs";
import { arena, block, box, plateau, polygon, polyline, wall } from "./arena/spec.mjs";
import { armTank } from "./ballistics.mjs";
import { createTank, createWorld } from "./kinematics.mjs";
import {
  createSpecialContext,
  specialSlotBusy,
  startSpecialAttack,
  stepSpecialAttacks,
} from "./special-attacks.mjs";
import { ARMOUR, SIM, SPECIALS, TANK, TERRAIN } from "./tuning.mjs";

function fixture({ terrain = [], solids = [] } = {}) {
  return compileArena(arena({
    level: 1,
    name: "special fixture",
    biome: "courtyard",
    landmark: "the measurement line",
    tacticalIdea: "measure specials in open space",
    size: { w: 40, h: 40 },
    outline: polygon([[-20, -20], [20, -20], [20, 20], [-20, 20]]),
    terrain,
    solids,
    props: [],
    cover: [],
    lamps: [],
    markers: {
      start: [-12, 0],
      gates: [],
      perches: [],
      supply: [],
      objectives: [],
      convoy: [],
    },
  }));
}

function setup(spec) {
  const world = createWorld(spec);
  return { world, ctx: createSpecialContext(spec, world) };
}

function arenaTank(world, id, faction, unit, x, y, fx = 1, fy = 0) {
  return armTank(createTank(world, { id, faction, hull: unit === "armor" || unit === "bulwark" ? "heavy" : "vanguard", x, y, fx, fy }), unit);
}

function advance(ctx, tanks, seconds) {
  const events = [];
  const steps = Math.ceil(seconds / SIM.dt);
  for (let i = 0; i < steps; i += 1) stepSpecialAttacks(ctx, tanks, events);
  return events;
}

function advanceToImpact(ctx, tanks) {
  const events = [];
  for (let i = 0; i < 600; i += 1) {
    stepSpecialAttacks(ctx, tanks, events);
    if (events.some((event) => event.type === "mortar-impact" || event.type === "enemy-shot-fired")) return events;
  }
  return events;
}

function only(events, type) {
  return events.filter((event) => event.type === type);
}

function approx(actual, expected, epsilon = 1e-9, message = "value") {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${message}: expected ${expected}, got ${actual}`);
}

test("a mortar lands on its exact aimed point over full walls, low cover and a tier", () => {
  const spec = fixture({
    terrain: [plateau({ tier: 1, shape: polygon([[2, -4], [8, -4], [8, 4], [2, 4]]) })],
    solids: [
      wall({ material: "steel", height: "full", path: polyline([[-5, -5], [-5, 5]]) }),
      wall({ material: "sandbag", height: "low", path: polyline([[-2, -5], [-2, 5]]) }),
    ],
  });
  const { world, ctx } = setup(spec);
  const attacker = arenaTank(world, "mortar", "enemy", "mortar", -10, 0);
  const target = arenaTank(world, "player", "player", "basic", 4, 0);
  assert.equal(target.h, TERRAIN.tierHeight);
  const windup = [];
  const attack = startSpecialAttack([attacker, target], attacker, "mortar", target, windup);
  assert.ok(attack);
  assert.equal(attack.aim.x, target.x);
  assert.equal(attack.aim.y, target.y);
  assert.equal(windup[0].type, "special-windup-started");
  assert.equal(windup[0].kind, "mortar");
  assert.equal(windup[0].duration, SPECIALS.mortar.aim);
  const events = advanceToImpact(ctx, [attacker, target]);
  const impacts = only(events, "mortar-impact");
  assert.equal(impacts.length, 1);
  assert.equal(impacts[0].x, target.x);
  assert.equal(impacts[0].y, target.y);
  assert.equal(impacts[0].hits, 1);
  assert.equal(target.sp, target.spMax - SPECIALS.mortar.damage);
  assert.equal(events.some((event) => event.type === "wall-hit"), false);
  assert.equal(attacker.attack.stage, "recover");
  advance(ctx, [attacker, target], SPECIALS.mortar.recover + SIM.dt);
  assert.equal(attacker.attack, null);
});

test("a mortar refuses a point inside its minimum range", () => {
  const spec = fixture();
  const { world, ctx } = setup(spec);
  const attacker = arenaTank(world, "mortar", "enemy", "mortar", -10, 0);
  const target = arenaTank(world, "player", "player", "basic", -7, 0);
  const events = [];
  assert.equal(startSpecialAttack([attacker, target], attacker, "mortar", target, events), null);
  assert.equal(attacker.attack ?? null, null);
  assert.equal(events.length, 0);
  advance(ctx, [attacker, target], SPECIALS.mortar.aim + SIM.dt);
  assert.equal(events.length, 0);
});

test("a 37 degree rail beam telegraphs, pierces masonry and hits exactly the 37 degree hitbox ray", () => {
  const spec = fixture({
    solids: [wall({ material: "masonry", height: "full", path: polyline([[5, -5], [5, 5]]) })],
  });
  const { world, ctx } = setup(spec);
  const angle = (37 * Math.PI) / 180;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const distance = 9;
  const attacker = arenaTank(world, "rail", "enemy", "rail", 0, 0);
  const target = arenaTank(world, "player", "player", "basic", ux * distance, uy * distance);
  const windup = [];
  assert.ok(startSpecialAttack([attacker, target], attacker, "rail", target, windup));
  assert.equal(windup[0].type, "special-windup-started");
  assert.equal(windup[0].kind, "rail");
  approx(windup[0].direction.x, ux, 1e-12, "windup direction x");
  approx(windup[0].direction.y, uy, 1e-12, "windup direction y");
  const events = advanceToImpact(ctx, [attacker, target]);
  const fired = only(events, "enemy-shot-fired");
  assert.equal(fired.length, 1);
  assert.equal(fired[0].special, "rail");
  assert.equal(fired[0].beam, true);
  approx(fired[0].direction.x, ux, 1e-12, "beam direction x");
  approx(fired[0].direction.y, uy, 1e-12, "beam direction y");
  const walls = only(events, "wall-hit");
  assert.equal(walls.length, 1);
  assert.equal(walls[0].material, "masonry");
  assert.equal(walls[0].pierced, true);
  assert.equal(walls[0].damage, SPECIALS.rail.damage);
  const entryS = distance - (TANK.hitbox.width / 2) / Math.sin(angle);
  const expectedX = ux * entryS;
  const expectedY = uy * entryS;
  const hits = only(events, "armour-hit");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].target, target.id);
  approx(hits[0].x, expectedX, 1e-9, "hit x");
  approx(hits[0].y, expectedY, 1e-9, "hit y");
  assert.equal(target.sp, target.spMax - SPECIALS.rail.damage * ARMOUR.classes[target.armor].rear);
  assert.ok(events.indexOf(walls[0]) < events.indexOf(hits[0]));
});

test("a full-height steel solid stops the beam after masonry it pierced", () => {
  const angle = (37 * Math.PI) / 180;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const spec = fixture({
    solids: [
      wall({ material: "masonry", height: "full", path: polyline([[5, -5], [5, 5]]) }),
      block({ material: "steel", height: "full", shape: box(ux * 8, uy * 8, 0.8, 0.8) }),
    ],
  });
  const { world, ctx } = setup(spec);
  const attacker = arenaTank(world, "rail", "enemy", "rail", 0, 0);
  const target = arenaTank(world, "player", "player", "basic", ux * 12, uy * 12);
  assert.ok(startSpecialAttack([attacker, target], attacker, "rail", target, []));
  const events = advanceToImpact(ctx, [attacker, target]);
  const walls = only(events, "wall-hit");
  assert.equal(walls.length, 2);
  assert.equal(walls[0].material, "masonry");
  assert.equal(walls[0].pierced, true);
  assert.equal(walls[1].material, "steel");
  assert.equal(walls[1].pierced, false);
  assert.equal(only(events, "armour-hit").length, 0);
  assert.equal(target.sp, target.spMax);
});

test("low cover stops a same-tier rail beam and a higher origin fires over it", () => {
  const spec = fixture({
    solids: [wall({ material: "sandbag", height: "low", path: polyline([[5, -5], [5, 5]]) })],
  });
  const low = setup(spec);
  const lowAttacker = arenaTank(low.world, "rail-low", "enemy", "rail", 0, 0);
  const lowTarget = arenaTank(low.world, "target-low", "player", "basic", 8, 0);
  assert.ok(startSpecialAttack([lowAttacker, lowTarget], lowAttacker, "rail", lowTarget, []));
  const lowEvents = advanceToImpact(low.ctx, [lowAttacker, lowTarget]);
  assert.equal(only(lowEvents, "wall-hit")[0]?.material, "sandbag");
  assert.equal(only(lowEvents, "armour-hit").length, 0);
  assert.equal(lowTarget.sp, lowTarget.spMax);

  const high = setup(spec);
  const highAttacker = arenaTank(high.world, "rail-high", "enemy", "rail", 0, 0);
  highAttacker.tier = 1;
  highAttacker.h = TERRAIN.tierHeight;
  const highTarget = arenaTank(high.world, "target-high", "player", "basic", 8, 0);
  assert.ok(startSpecialAttack([highAttacker, highTarget], highAttacker, "rail", highTarget, []));
  const highEvents = advanceToImpact(high.ctx, [highAttacker, highTarget]);
  assert.equal(only(highEvents, "wall-hit").length, 0);
  assert.equal(only(highEvents, "armour-hit").length, 1);
  assert.equal(highTarget.sp, highTarget.spMax - SPECIALS.rail.damage * ARMOUR.classes[highTarget.armor].rear);
});

test("one aiming special occupies the shared slot until recovery ends", () => {
  const spec = fixture();
  const { world, ctx } = setup(spec);
  const first = arenaTank(world, "rail", "enemy", "rail", 0, 0);
  const second = arenaTank(world, "mortar", "enemy", "mortar", -4, 4);
  const target = arenaTank(world, "player", "player", "basic", 8, 0);
  const tanks = [first, second, target];
  assert.ok(startSpecialAttack(tanks, first, "rail", target, []));
  assert.equal(startSpecialAttack(tanks, second, "mortar", target, []), null);
  assert.equal(specialSlotBusy(tanks, [], second), true);
  assert.equal(specialSlotBusy(tanks, [{ faction: "enemy" }], first), true);
  for (let i = 0; i < 600 && first.attack; i += 1) stepSpecialAttacks(ctx, tanks, []);
  assert.equal(first.attack, null);
  assert.equal(specialSlotBusy(tanks, [], second), false);
  assert.ok(startSpecialAttack(tanks, second, "mortar", target, []));
});
