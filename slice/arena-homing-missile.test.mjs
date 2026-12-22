import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "./arena/compile.mjs";
import { arena, plateau, polygon, polyline, wall } from "./arena/spec.mjs";
import { armTank } from "./ballistics.mjs";
import { createTank } from "./kinematics.mjs";
import {
  HOMING_MISSILE,
  createArenaMissileContext,
  createMissileState,
  launchHomingMissile,
  stepArenaMissiles,
  stepMissileEffects,
} from "./missiles.mjs";
import { ARENA_VIEW, SIM, SUPPORT, TERRAIN } from "./tuning.mjs";

function fixture({ terrain = [], solids = [] } = {}) {
  return compileArena(arena({
    level: 1,
    name: "missile fixture",
    biome: "courtyard",
    landmark: "the flight line",
    tacticalIdea: "measure missiles in open space",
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
  const ctx = createArenaMissileContext(spec);
  return { ctx, state: createMissileState() };
}

function step(ctx, state, seconds, events = []) {
  const steps = Math.ceil(seconds / SIM.dt);
  for (let i = 0; i < steps; i += 1) stepArenaMissiles(ctx, state, SIM.dt, events);
  return events;
}

function stepUntil(ctx, state, type, limit = 800) {
  const events = [];
  for (let i = 0; i < limit; i += 1) {
    stepArenaMissiles(ctx, state, SIM.dt, events);
    if (events.some((event) => event.type === type)) return events;
  }
  return events;
}

function only(events, type) {
  return events.filter((event) => event.type === type);
}

test("a missile bursts on a full-height arena solid whatever its altitude", () => {
  const spec = fixture({
    solids: [wall({ material: "steel", height: "full", path: polyline([[5, -5], [5, 5]]) })],
  });
  const { ctx, state } = setup(spec);
  const missile = launchHomingMissile(state, {
    position: { x: 0, y: 0, altitude: HOMING_MISSILE.initialHeight * 2 },
    phase: "homing",
    heading: { x: 1, y: 0, altitude: 0 },
    target: null,
  });
  assert.equal(missile.altitude, HOMING_MISSILE.initialHeight * 2);
  const events = stepUntil(ctx, state, "missile-wall-impact");
  const impacts = only(events, "missile-wall-impact");
  assert.equal(impacts.length, 1);
  assert.equal(impacts[0].material, "steel");
  assert.equal(impacts[0].element, "steel");
  assert.equal(impacts[0].height, "full");
  assert.ok(impacts[0].x < 5);
  assert.ok(impacts[0].altitude > HOMING_MISSILE.initialHeight * 2 - 0.1);
  const walls = only(events, "wall-hit");
  assert.equal(walls.length, 1);
  assert.equal(walls[0].missile, missile.id);
  assert.equal(walls[0].material, "steel");
  assert.equal(walls[0].damage, HOMING_MISSILE.damage);
  assert.equal(state.missiles.length, 0);
  assert.equal(state.effects.length, 1);
  assert.equal(state.effects[0].type, "missile-explosion");
});

test("a missile crosses low cover and tier cliffs without contacting them", () => {
  const spec = fixture({
    terrain: [plateau({ tier: 1, shape: polygon([[6, -4], [9, -4], [9, 4], [6, 4]]) })],
    solids: [wall({ material: "sandbag", height: "low", path: polyline([[4, -5], [4, 5]]) })],
  });
  const { ctx, state } = setup(spec);
  launchHomingMissile(state, {
    position: { x: 0, y: 0, altitude: HOMING_MISSILE.initialHeight },
    phase: "homing",
    heading: { x: 1, y: 0, altitude: 0 },
    target: null,
    speed: HOMING_MISSILE.speed,
  });
  const events = step(ctx, state, 0.55);
  const missile = state.missiles[0];
  assert.ok(missile);
  assert.ok(missile.x > 6.5, `missile x ${missile.x} crosses the low wall and plateau edge`);
  assert.equal(only(events, "wall-hit").length, 0);
  assert.equal(only(events, "missile-wall-impact").length, 0);
  assert.equal(missile.altitude, HOMING_MISSILE.initialHeight);
  assert.equal(ctx.arena.solids.some((solid) => solid.material === "cliff"), true);
  assert.equal(TERRAIN.tierHeight > 0, true);
});

test("a homing missile hits an oriented arena tank, damages its SP and cleans its explosion", () => {
  const spec = fixture();
  const { ctx, state } = setup(spec);
  const angle = (37 * Math.PI) / 180;
  const target = armTank(createTank(ctx.world, {
    id: "target",
    faction: "player",
    x: 6,
    y: 0,
    fx: Math.cos(angle),
    fy: Math.sin(angle),
  }), "basic");
  const source = { id: "boss", faction: "enemy" };
  launchHomingMissile(state, {
    position: { x: 0, y: 0, altitude: 2.2 },
    phase: "homing",
    heading: { x: 1, y: 0, altitude: -0.1 },
    target,
    source,
    speed: HOMING_MISSILE.speed,
  });
  const events = stepUntil(ctx, state, "missile-impact");
  const impacts = only(events, "missile-impact");
  assert.equal(impacts.length, 1);
  assert.equal(impacts[0].damage, HOMING_MISSILE.damage);
  assert.equal(target.sp, target.spMax - HOMING_MISSILE.damage);
  const tankHits = only(events, "tank-hit");
  assert.equal(tankHits.length, 1);
  assert.equal(tankHits[0].cause, "missile");
  assert.equal(tankHits[0].target, target.id);
  assert.equal(state.missiles.length, 0);
  assert.equal(state.effects.length, 1);
  const cleanup = [];
  stepMissileEffects(state, HOMING_MISSILE.explosionLifetime + SIM.dt, cleanup);
  assert.equal(state.effects.length, 0);
  assert.equal(cleanup.length, 1);
  assert.equal(cleanup[0].type, "missile-cleanup");
  assert.equal(cleanup[0].cause, "target");
});

function strike(state, target, at = { x: -10, y: 0 }) {
  return launchHomingMissile(state, {
    position: { x: at.x, y: at.y, altitude: SUPPORT.tower.height },
    target,
    damage: SUPPORT.damage,
    source: { id: "player", faction: "player" },
    speed: SUPPORT.speed,
    initialHeight: SUPPORT.tower.height + SUPPORT.loft.apex,
    turnRate: SUPPORT.loft.turn,
    loft: SUPPORT.loft,
  });
}

function enemyAt(ctx, x, y) {
  return armTank(createTank(ctx.world, { id: "enemy", faction: "enemy", x, y, fx: 0, fy: 1 }), "basic");
}

test("a strike missile climbs nose-up, arcs over a full-height wall and dives onto its target", () => {
  const spec = fixture({ solids: [wall({ material: "steel", height: "full", path: polyline([[0, -6], [0, 6]]) })] });
  const { ctx, state } = setup(spec);
  const target = enemyAt(ctx, 8, 0);
  const missile = strike(state, target);
  const path = [];
  const events = [];
  for (let i = 0; i < 600 && state.missiles.length > 0; i += 1) {
    path.push({ x: missile.x, altitude: missile.altitude, dx: missile.dx, dAltitude: missile.dAltitude, phase: missile.phase });
    stepArenaMissiles(ctx, state, SIM.dt, events);
  }
  assert.ok(path.slice(0, 5).every((p) => p.dx === 0 && p.dAltitude === 1), "it leaves the tower pointing straight up");
  const crossing = path.find((p) => p.x >= 0);
  assert.ok(crossing.altitude > ARENA_VIEW.heights.full + 2, `it crosses the wall at ${crossing.altitude.toFixed(1)} m`);
  assert.ok(Math.max(...path.map((p) => p.altitude)) > SUPPORT.loft.apex);
  assert.ok(path.at(-1).dAltitude < -0.6, "it comes down onto the target nose-first");
  assert.equal(only(events, "missile-wall-impact").length, 0);
  assert.equal(only(events, "missile-impact").length, 1);
  assert.equal(target.sp, target.spMax - SUPPORT.damage);
});

test("a strike missile whose target dies dives into the ground at the last aim point", () => {
  const { ctx, state } = setup(fixture());
  const target = enemyAt(ctx, 6, 4);
  const missile = strike(state, target);
  const events = step(ctx, state, 0.6);
  target.sp = 0;
  for (let i = 0; i < 600 && state.missiles.length > 0; i += 1) stepArenaMissiles(ctx, state, SIM.dt, events);
  assert.equal(only(events, "missile-target-lost").length, 1);
  const [ground] = only(events, "missile-ground-impact");
  assert.ok(ground, "it lands rather than flying on");
  assert.ok(Math.hypot(ground.x - 6, ground.y - 4) < 1.5, `it lands at ${ground.x.toFixed(1)},${ground.y.toFixed(1)}`);
  assert.equal(missile.lastAim.x, 6);
});

test("a boss missile without a loft still bursts on the full-height wall it meets high up", () => {
  const spec = fixture({ solids: [wall({ material: "steel", height: "full", path: polyline([[0, -6], [0, 6]]) })] });
  const { ctx, state } = setup(spec);
  launchHomingMissile(state, { position: { x: -4, y: 0, altitude: 6 }, phase: "homing", heading: { x: 1, y: 0, altitude: 0 }, target: null });
  const events = stepUntil(ctx, state, "missile-wall-impact");
  assert.equal(only(events, "missile-wall-impact").length, 1);
});
