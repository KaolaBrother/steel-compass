import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "./arena/compile.mjs";
import { arena, polygon, polyline, wall } from "./arena/spec.mjs";
import { armTank } from "./ballistics.mjs";
import {
  BOMB_CONFIG,
  createArenaBomberContext,
  createArenaBomberPass,
  createBomberPass,
  stepArenaBomberPass,
  stepBomberPass,
} from "./bomber-pass.mjs";
import { createTank } from "./kinematics.mjs";

function fixture({ solids = [], outline = [[-20, -20], [20, -20], [20, 20], [-20, 20]] } = {}) {
  return compileArena(arena({
    level: 1,
    name: "bomber fixture",
    biome: "courtyard",
    landmark: "the bombing line",
    tacticalIdea: "measure air support in open space",
    size: { w: 40, h: 40 },
    outline: polygon(outline),
    terrain: [],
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

function tank(world, id, x, y, unit = "basic") {
  return armTank(createTank(world, { id, faction: "enemy", x, y, fx: 1, fy: 0 }), unit);
}

function approx(actual, expected, epsilon = 1e-9, message = "value") {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${message}: expected ${expected}, got ${actual}`);
}

test("a bomber follows every segment of an authored bent approach at non-cardinal angles", () => {
  const first = (37 * Math.PI) / 180;
  const second = (-20 * Math.PI) / 180;
  const a = [0, 0];
  const b = [Math.cos(first) * 10, Math.sin(first) * 10];
  const c = [b[0] + Math.cos(second) * 10, b[1] + Math.sin(second) * 10];
  const pass = createBomberPass({
    bounds: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 },
    approach: [a, b, c],
    speed: 10,
    seed: 7,
  });
  assert.equal(pass.bomber.side, "approach");
  assert.equal(pass.bomber.path.total > 19.9, true);
  stepBomberPass(pass, 1);
  approx(pass.bomber.position.x, b[0], 1e-9, "first vertex x");
  approx(pass.bomber.position.z, b[1], 1e-9, "first vertex z");
  approx(pass.bomber.direction.x, Math.cos(second), 1e-9, "turned direction x");
  approx(pass.bomber.direction.z, Math.sin(second), 1e-9, "turned direction z");
  stepBomberPass(pass, 0.5);
  approx(pass.bomber.position.x, b[0] + Math.cos(second) * 5, 1e-9, "second segment x");
  approx(pass.bomber.position.z, b[1] + Math.sin(second) * 5, 1e-9, "second segment z");
  stepBomberPass(pass, 0.5);
  approx(pass.bomber.position.x, c[0], 1e-9, "authored end x");
  approx(pass.bomber.position.z, c[1], 1e-9, "authored end z");
  stepBomberPass(pass, 0.5);
  approx(pass.bomber.position.x, c[0] + Math.cos(second) * 5, 1e-9, "egress x");
  approx(pass.bomber.position.z, c[1] + Math.sin(second) * 5, 1e-9, "egress z");
});

test("an arena pass starts bombing inside the polygon outline rather than its bounding box", () => {
  const spec = fixture({ outline: [[0, -10], [10, 0], [0, 10], [-10, 0]] });
  const pass = createArenaBomberPass(spec, {
    approach: [[-10, -10], [10, 10]],
    speed: 10,
    seed: 3,
    bombInterval: 0.05,
  });
  let entered = null;
  let dropped = null;
  const ctx = createArenaBomberContext(spec);
  for (let i = 0; i < 120 && (entered === null || dropped === null); i += 1) {
    const events = stepArenaBomberPass(ctx, pass, 1 / 60, []);
    entered = entered ?? events.find((event) => event.type === "bomber-entered-map") ?? null;
    dropped = dropped ?? events.find((event) => event.type === "bomb-dropped") ?? null;
  }
  assert.ok(entered);
  assert.ok(dropped);
  assert.ok(entered.position.x > -5, `entered x ${entered.position.x} is inside the diamond half`);
  assert.ok(entered.position.z > -5, `entered z ${entered.position.z} is inside the diamond half`);
  assert.ok(pass.counters.bombsDropped > 0);
});

test("a bomb blast uses arena splash: near hulls are hit and full-height solids block the rest", () => {
  const spec = fixture({
    solids: [wall({ material: "steel", height: "full", path: polyline([[4, -5], [4, 5]]) })],
  });
  const ctx = createArenaBomberContext(spec);
  const pass = createArenaBomberPass(spec, {
    approach: [[-15, 0], [15, 0]],
    seed: 11,
  });
  const near = tank(ctx.world, "near", 2, 0);
  const behind = tank(ctx.world, "behind", 6, 0);
  pass.bombs.push({
    id: 1,
    position: { x: 2, y: 8, z: 0 },
    startPosition: { x: 2, y: 0, z: 0 },
    targetPosition: { x: 2, y: 0, z: 0 },
    startHeight: 8,
    targetHeight: 0,
    fallTime: 0.1,
    timer: 0,
    driftOffset: { x: 0, y: 0, z: 0 },
    driftSpeed: { x: 1, y: 0, z: 1 },
    rotationZ: 0,
    spinSpeed: 0,
    explosionRadius: BOMB_CONFIG.explosionRadius,
    damage: BOMB_CONFIG.damage,
    droppedAt: 0,
  });
  pass.nextBombId = 2;
  const events = stepArenaBomberPass(ctx, pass, 0.1, [near, behind], { source: "player" });
  const exploded = events.find((event) => event.type === "bomb-exploded");
  assert.ok(exploded);
  assert.deepEqual(exploded.hitTargetIds, ["near"]);
  assert.equal(near.sp, near.spMax - BOMB_CONFIG.damage);
  assert.equal(behind.sp, behind.spMax);
  assert.equal(events.filter((event) => event.type === "tank-hit").length, 1);
  assert.equal(pass.counters.hits, 1);
});
