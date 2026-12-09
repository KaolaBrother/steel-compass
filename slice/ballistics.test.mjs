import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "./arena/compile.mjs";
import { PROVING_GROUND } from "./arenas/proving-ground.mjs";
import {
  armTank,
  armourZone,
  createBallistics,
  createShellState,
  fireShell,
  splash,
  splashBlocked,
  stepShells,
} from "./ballistics.mjs";
import { createSeededRng } from "./bomber-pass.mjs";
import { createTank, createWorld } from "./kinematics.mjs";
import { ARENA, ARMOUR, GUNS, SHELL, SIM, SPLASH, TANK, TERRAIN, UNITS } from "./tuning.mjs";

const DEG = Math.PI / 180;
const ALL_TIERS = (1 << ARENA.tiers) - 1;
const PROVING = compileArena(PROVING_GROUND);

function solid(shape, material, height = "full", tierMask = ALL_TIERS, chunkOf = null) {
  return { shape, material, height, tierMask, chunkOf };
}

function box(half) {
  const h = half;
  return [
    [[-h, -h], [h, -h]],
    [[h, -h], [h, h]],
    [[h, h], [-h, h]],
    [[-h, h], [-h, -h]],
  ].map(([a, b]) => solid({ capsule: [a[0], a[1], b[0], b[1], ARENA.boundaryRadius] }, "boundary"));
}

function handArena({ solids = [], tiers = [], ramps = [], props = [] } = {}) {
  const all = [...box(40), ...solids].map((s, id) => ({ id, ...s }));
  return { solids: all, tiers, ramps, surfaces: [], props };
}

function setup(arena) {
  const world = createWorld(arena);
  return { world, ctx: createBallistics(arena, world), state: createShellState() };
}

function tankAt(world, id, faction, unit, x, y, fx, fy) {
  return armTank(createTank(world, { id, faction, hull: unit === "armor" || unit === "bulwark" ? "heavy" : "vanguard", x, y, fx, fy }), unit);
}

function gunner(faction, gun, { tier = 0, h = tier * TERRAIN.tierHeight } = {}) {
  return { id: `gun-${faction}`, faction, gun, tier, h, x: 0, y: 0, tx: 1, ty: 0 };
}

function shoot(state, from, x, y, dx, dy, extra = {}) {
  return fireShell(state, from, null, { x, y, dx, dy, ...extra });
}

function run(ctx, state, tanks, steps = 600) {
  const events = [];
  for (let i = 0; i < steps && state.shells.length > 0; i += 1) stepShells(ctx, state, tanks, events);
  return events;
}

function only(events, type) {
  return events.filter((e) => e.type === type);
}

function rotate(fx, fy, degrees) {
  const c = Math.cos(degrees * DEG);
  const s = Math.sin(degrees * DEG);
  return [fx * c - fy * s, fx * s + fy * c];
}

function shootFromAngle(state, from, target, degrees, distance = 4) {
  const [ox, oy] = rotate(target.fx, target.fy, degrees);
  return shoot(state, from, target.x + ox * distance, target.y + oy * distance, -ox, -oy);
}

const WORLDS = [
  ["a hand-built world", () => handArena(), { x: 0, y: 0 }],
  ["the proving ground", () => PROVING, { x: 0, y: 2 }],
];

for (const [name, make, at] of WORLDS) {
  test(`facing class on both sides of each arc boundary on ${name}`, () => {
    const cases = [];
    for (const unit of ["basic", "bulwark"]) {
      const front = UNITS[unit].frontArc ?? ARMOUR.frontArc;
      const rear = 180 - ARMOUR.rearArc;
      for (const side of [1, -1]) {
        cases.push([unit, side * (front - 0.5), "front"], [unit, side * (front + 0.5), "side"]);
        cases.push([unit, side * (rear - 0.5), "side"], [unit, side * (rear + 0.5), "rear"]);
      }
    }
    for (const [unit, angle, zone] of cases) {
      const { world, ctx, state } = setup(make());
      const target = tankAt(world, "t", "enemy", unit, at.x, at.y, 0.6, 0.8);
      shootFromAngle(state, gunner("player", "cannon"), target, angle);
      const hits = only(run(ctx, state, [target]), "armour-hit");
      assert.equal(hits[0]?.zone, zone, `${unit} from ${angle}° should be ${zone}`);
      assert.equal(armourZone(target, -Math.cos(angle * DEG) * target.fx + Math.sin(angle * DEG) * target.fy, -Math.cos(angle * DEG) * target.fy - Math.sin(angle * DEG) * target.fx), zone);
    }
  });

  test(`the worked examples of §2.6 on ${name}`, () => {
    const hitsToKill = (unit, angle, gun, faction) => {
      const { world, ctx, state } = setup(make());
      const target = tankAt(world, "t", faction === "player" ? "enemy" : "player", unit, at.x, at.y, 1, 0);
      const taken = [];
      for (let shot = 1; shot <= 8; shot += 1) {
        const before = target.sp;
        shootFromAngle(state, gunner(faction, gun), target, angle);
        run(ctx, state, [target]);
        taken.push(before - target.sp);
        if (target.sp === 0) return { shots: shot, taken };
      }
      return { shots: Infinity, taken };
    };
    assert.equal(UNITS.basic.sp, 4);
    assert.equal(GUNS.cannon.damage, 4);
    assert.equal(hitsToKill("basic", 90, "cannon", "player").shots, 1);
    assert.equal(hitsToKill("basic", 180, "cannon", "player").shots, 1);
    assert.equal(hitsToKill("basic", 0, "cannon", "player").shots, 2);
    const heavyFront = hitsToKill("armor", 0, "cannon", "player");
    assert.equal(heavyFront.shots, Infinity);
    assert.deepEqual(new Set(heavyFront.taken), new Set([0]));
    assert.equal(hitsToKill("armor", 90, "cannon", "player").shots, 4);
    assert.equal(hitsToKill("armor", 180, "cannon", "player").shots, 2);
    assert.equal(hitsToKill("player", 0, "light", "enemy").taken[0], 1);
    assert.equal(hitsToKill("player", 90, "light", "enemy").taken[0], 2);
    assert.equal(hitsToKill("player", 180, "light", "enemy").taken[0], 4);
  });

  test(`a shell off a Heavy's front stays live and destroys a tank behind the shooter on ${name}`, () => {
    const y = name === "the proving ground" ? 1 : 0;
    const { world, ctx, state } = setup(make());
    const heavy = tankAt(world, "heavy", "enemy", "armor", -12, y, 1, 0);
    const player = tankAt(world, "player", "player", "player", -4, y, -1, 0);
    const behind = tankAt(world, "behind", "enemy", "basic", 3, y, 0, 1);
    const tanks = [heavy, player, behind];
    fireShell(state, player, null);
    const events = run(ctx, state, tanks);
    const hits = only(events, "armour-hit");
    assert.deepEqual(hits.map((h) => [h.target, h.zone, h.ricochet]), [["heavy", "front", true], ["behind", "side", false]]);
    const bounce = only(events, "shell-ricochet")[0];
    assert.equal(bounce.surface, "armour");
    assert.ok(bounce.heading.x > 0.999);
    assert.deepEqual(only(events, "tank-destroyed").map((e) => e.target), ["behind"]);
    assert.equal(heavy.sp, UNITS.armor.sp);
    assert.equal(player.sp, UNITS.player.sp);
    assert.equal(behind.sp, 0);
  });

  test(`two opposing shells cancel and same-side shells pass on ${name}`, () => {
    const y = name === "the proving ground" ? 1 : 0;
    const { ctx, state } = setup(make());
    shoot(state, gunner("player", "cannon"), -10, y, 1, 0);
    shoot(state, gunner("enemy", "light"), 0, y, -1, 0);
    const events = [];
    stepShells(ctx, state, [], events);
    for (let i = 0; i < 60 && only(events, "shots-collided").length === 0; i += 1) stepShells(ctx, state, [], events);
    const met = only(events, "shots-collided");
    assert.equal(met.length, 1);
    assert.deepEqual(met[0].sources, ["player", "enemy"]);
    assert.equal(state.shells.length, 0);
    const meetX = -10 + (10 * GUNS.cannon.speed) / (GUNS.cannon.speed + GUNS.light.speed);
    assert.ok(Math.abs(met[0].x - meetX) < (GUNS.cannon.speed + GUNS.light.speed) * SIM.dt);
    assert.deepEqual(events.filter((e) => e.type !== "shots-collided"), []);

    const crossing = setup(make());
    shoot(crossing.state, gunner("player", "cannon"), -3, y - 3, 1, 1);
    shoot(crossing.state, gunner("enemy", "cannon"), 3, y - 3, -1, 1);
    const crossed = run(crossing.ctx, crossing.state, [], 30);
    assert.equal(only(crossed, "shots-collided").length, 1);

    const friendly = setup(make());
    shoot(friendly.state, gunner("player", "cannon"), -10, y, 1, 0);
    shoot(friendly.state, gunner("player", "cannon"), 0, y, -1, 0);
    const passed = [];
    for (let i = 0; i < 30; i += 1) stepShells(friendly.ctx, friendly.state, [], passed);
    assert.equal(only(passed, "shots-collided").length, 0);
    assert.equal(friendly.state.shells.length, 2);
  });
}

function steelCase(make, wall, material) {
  const [a, b] = wall;
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const tx = (b[0] - a[0]) / l;
  const ty = (b[1] - a[1]) / l;
  return (angle, nx, ny) => {
    const { ctx, state } = setup(make());
    const [ox, oy] = [nx * Math.cos(angle * DEG) + tx * Math.sin(angle * DEG), ny * Math.cos(angle * DEG) + ty * Math.sin(angle * DEG)];
    const shell = shoot(state, gunner("player", "cannon"), mx + ox * 2.5, my + oy * 2.5, -ox, -oy);
    const events = run(ctx, state, [], 120);
    const first = events.find((e) => e.type === "wall-hit" || e.type === "shell-ricochet");
    return { first, shell, events, ox, oy };
  };
}

test("steel bounces a shell beyond 60° off the normal and bursts one inside it", () => {
  const walls = [
    ["a hand-built world", () => handArena({ solids: [solid({ capsule: [-4, 0, 4, 0, ARENA.wallRadius.steel] }, "steel")] }), [[-4, 0], [4, 0]], [0, -1]],
    ["the proving ground", () => PROVING, [[2, 17], [-2, 13]], [Math.SQRT1_2, -Math.SQRT1_2]],
  ];
  for (const [name, make, wall, [nx, ny]] of walls) {
    const fire = steelCase(make, wall, "steel");
    const inside = fire(SHELL.ricochetAngle - 0.5, nx, ny);
    assert.equal(inside.first.type, "wall-hit", name);
    assert.equal(inside.first.material, "steel", name);
    const beyond = fire(SHELL.ricochetAngle + 0.5, nx, ny);
    assert.equal(beyond.first.type, "shell-ricochet", name);
    assert.equal(beyond.first.surface, "steel", name);
    const d = -beyond.ox * nx + -beyond.oy * ny;
    assert.ok(Math.abs(beyond.first.heading.x - (-beyond.ox - 2 * d * nx)) < 1e-9, name);
    assert.ok(Math.abs(beyond.first.heading.y - (-beyond.oy - 2 * d * ny)) < 1e-9, name);
    assert.equal(beyond.shell.speed, GUNS.cannon.speed * SHELL.keep, name);
    assert.equal(beyond.shell.bounces, SHELL.bounces - 1, name);
    assert.equal(only(beyond.events, "shell-ricochet").length, 1, name);
  }
  const { ctx, state } = setup(handArena({ solids: [solid({ circle: [0, 0, 1.5] }, "rock")] }));
  const spent = shoot(state, gunner("player", "cannon"), -5, -1.55, 1, 0);
  spent.bounces = 0;
  const events = run(ctx, state, [], 60);
  assert.deepEqual(only(events, "shell-ricochet"), []);
  assert.equal(only(events, "wall-hit")[0].material, "rock");
});

test("low cover stops a same-tier shell and passes one of higher origin on the proving ground", () => {
  const fire = (originTier) => {
    const { ctx, state } = setup(PROVING);
    shoot(state, gunner("player", "cannon", { tier: originTier }), -14, -6, 0, 1);
    return only(run(ctx, state, []), "wall-hit");
  };
  const same = fire(0);
  assert.equal(same.length, 1);
  assert.equal(same[0].material, "sandbag");
  assert.ok(Math.abs(same[0].y - -2.5) < 0.6);
  const high = fire(1);
  assert.deepEqual(high.map((e) => e.material), ["boundary"]);
});

function terraceArena() {
  const cliff = (a, b) => solid({ capsule: [a[0], a[1], b[0], b[1], ARENA.cliffRadius] }, "cliff", "full", 0b11);
  return handArena({
    tiers: [{ tier: 1, shape: { polygon: [[10, -20], [30, -20], [30, 20], [10, 20]] } }],
    solids: [
      cliff([10, -20], [10, 20]),
      solid({ capsule: [0, -3, 0, 3, ARENA.wallRadius.sandbag] }, "sandbag", "low", 0b1),
    ],
  });
}

test("high ground shoots over low cover that stops a same-tier shell, and a cliff stops a shell from below", () => {
  const { world, ctx, state } = setup(terraceArena());
  const high = tankAt(world, "high", "player", "player", 14, 0, -1, 0);
  const low = tankAt(world, "low", "enemy", "basic", -4, 0, 0, 1);
  assert.equal(high.tier, 1);
  assert.equal(low.tier, 0);
  fireShell(state, high, null);
  const down = run(ctx, state, [high, low]);
  assert.deepEqual(only(down, "wall-hit"), []);
  assert.deepEqual(only(down, "armour-hit").map((e) => [e.target, e.zone]), [["low", "side"]]);
  assert.equal(low.sp, 0);

  const back = setup(terraceArena());
  const shooter = tankAt(back.world, "low", "enemy", "basic", -4, 0, 1, 0);
  const upper = tankAt(back.world, "high", "player", "player", 14, 0, -1, 0);
  fireShell(back.state, shooter, null);
  assert.deepEqual(only(run(back.ctx, back.state, [shooter, upper]), "wall-hit").map((e) => e.material), ["sandbag"]);

  const below = setup(terraceArena());
  const target = tankAt(below.world, "high", "player", "player", 14, 0, -1, 0);
  shoot(below.state, gunner("enemy", "light"), 4, 0, 1, 0);
  const face = only(run(below.ctx, below.state, [target]), "wall-hit");
  assert.deepEqual(face.map((e) => e.material), ["cliff"]);
  assert.ok(face[0].x < 10);
});

test("a cliff stops a shell from below and passes one going down on the proving ground", () => {
  const fire = (x, dx, tier) => {
    const { ctx, state } = setup(PROVING);
    shoot(state, gunner("player", "cannon", { tier }), x, 6.5, dx, 0);
    return only(run(ctx, state, []), "wall-hit");
  };
  const up = fire(8, 1, 0);
  assert.deepEqual(up.map((e) => e.material), ["cliff"]);
  assert.ok(up[0].x < 12 && up[0].x > 11.5);
  const down = fire(16, -1, 1);
  assert.ok(down.length >= 1);
  assert.ok(down.every((e) => e.material !== "cliff"));
  assert.ok(down[0].x < 11);
});

test("a shell follows a ramp up onto the plateau and bursts on a ramp's high side face", () => {
  const { ctx, state } = setup(PROVING);
  const climber = shoot(state, gunner("player", "cannon"), 3, 2, 1, 0);
  let topH = 0;
  const events = [];
  while (state.shells.length > 0) {
    stepShells(ctx, state, [], events);
    topH = Math.max(topH, climber.h);
  }
  assert.equal(topH, TERRAIN.tierHeight);
  assert.equal(climber.tier, 1);
  assert.deepEqual(only(events, "wall-hit").map((e) => e.material), ["boundary"]);

  const side = (x) => {
    const s = setup(PROVING);
    shoot(s.state, gunner("player", "cannon"), x, -3, 0, 1);
    return only(run(s.ctx, s.state, [], 40), "wall-hit").map((e) => e.material);
  };
  assert.deepEqual(side(11).slice(0, 1), ["cliff"]);
  assert.ok(!side(7).includes("cliff"));
});

test("a full-height wall stops splash and low cover does not", () => {
  const blast = 5;
  const damage = GUNS.cannon.damage;
  const { world, ctx } = setup(PROVING);
  const hidden = tankAt(world, "hidden", "enemy", "basic", 2, -7.6, 1, 0);
  const outer = tankAt(world, "outer", "enemy", "basic", 2, 1.8, 1, 0);
  const inner = tankAt(world, "inner", "enemy", "basic", 2, 0, 1, 0);
  const events = [];
  const reached = splash(ctx, [hidden, outer, inner], 2, -2.5, blast, damage, events);
  assert.equal(reached, 2);
  assert.ok(splashBlocked(ctx, 2, -2.5, hidden.x, hidden.y));
  assert.equal(hidden.sp, UNITS.basic.sp);
  assert.equal(outer.sp, UNITS.basic.sp - damage * SPLASH.outer);
  assert.equal(inner.sp, 0);
  assert.ok(events.every((e) => e.type !== "tank-hit" || e.cause === "splash"));

  const hand = setup(handArena({
    solids: [
      solid({ capsule: [-3, 2, 3, 2, ARENA.wallRadius.masonry] }, "masonry", "full", ALL_TIERS, 0),
      solid({ capsule: [-3, -2, 3, -2, ARENA.wallRadius.sandbag] }, "sandbag", "low", 0b1),
    ],
  }));
  const north = tankAt(hand.world, "north", "enemy", "armor", 0, 3.5, 1, 0);
  const south = tankAt(hand.world, "south", "enemy", "armor", 0, -3.5, 1, 0);
  const handEvents = [];
  splash(hand.ctx, [north, south], 0, 0, blast, damage, handEvents);
  assert.equal(north.sp, UNITS.armor.sp);
  assert.equal(south.sp, UNITS.armor.sp - damage * SPLASH.outer * ARMOUR.classes.heavy.side);
});

test("masonry reports its chunk, timber is pierced once and water never stops a shell", () => {
  const masonry = setup(PROVING);
  shoot(masonry.state, gunner("player", "cannon"), -2, -6, 0, -1);
  const chunkHit = only(run(masonry.ctx, masonry.state, []), "wall-hit");
  assert.equal(chunkHit.length, 1);
  assert.equal(chunkHit[0].material, "masonry");
  assert.equal(PROVING.solids[chunkHit[0].solid].chunkOf, chunkHit[0].chunk);
  assert.ok(Number.isInteger(chunkHit[0].chunk));

  const timber = setup(handArena({
    solids: [
      solid({ capsule: [2, -3, 2, 3, ARENA.wallRadius.timber] }, "timber"),
      solid({ capsule: [5, -3, 5, 3, ARENA.wallRadius.timber] }, "timber"),
    ],
  }));
  shoot(timber.state, gunner("player", "cannon"), 0, 0, 1, 0);
  const planks = only(run(timber.ctx, timber.state, []), "wall-hit");
  assert.deepEqual(planks.map((e) => [e.material, e.pierced]), [["timber", true], ["timber", false]]);
  assert.ok(planks[1].x < 5);

  const water = setup(PROVING);
  shoot(water.state, gunner("player", "cannon"), -14.5, 4, 0, 1);
  const wet = only(run(water.ctx, water.state, []), "wall-hit");
  assert.deepEqual(wet.map((e) => e.material), ["boundary"]);
  assert.ok(PROVING.solids.some((s) => s.material === "water"));
});

function tunnelRun(make, wall, count, seed, { spread = 80, depth = 5 } = {}) {
  const [a, b] = wall;
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const tx = (b[0] - a[0]) / l;
  const ty = (b[1] - a[1]) / l;
  const nx = ty;
  const ny = -tx;
  const rng = createSeededRng(seed);
  const reach = ARENA.wallRadius.steel + SHELL.radius;
  const side = (x, y) => (x - a[0]) * nx + (y - a[1]) * ny;
  const along = (x, y) => (x - a[0]) * tx + (y - a[1]) * ty;
  const arena = make();
  const { ctx } = setup(arena);
  let tunnels = 0;
  let stopped = 0;
  let bounced = 0;
  for (let batch = 0; batch < count / 100; batch += 1) {
    const state = createShellState();
    for (let k = 0; k < 100; k += 1) {
      const u = 0.1 + rng() * 0.8;
      const angle = (rng() * 2 - 1) * spread * DEG;
      const dist = (0.01 + rng() * depth) / Math.cos(angle);
      const hx = a[0] + tx * l * u + nx * reach;
      const hy = a[1] + ty * l * u + ny * reach;
      const dx = -nx * Math.cos(angle) + tx * Math.sin(angle);
      const dy = -ny * Math.cos(angle) + ty * Math.sin(angle);
      shoot(state, gunner("player", "cannon"), hx - dx * dist, hy - dy * dist, dx, dy, { speed: 30 });
    }
    const prev = new Map(state.shells.map((s) => [s.id, [s.x, s.y]]));
    const events = [];
    for (let step = 0; step < 130 && state.shells.length > 0; step += 1) {
      stepShells(ctx, state, [], events);
      for (const s of state.shells) {
        const [px, py] = prev.get(s.id);
        const s0 = side(px, py);
        const s1 = side(s.x, s.y);
        if (s0 > 0 && s1 <= 0) {
          const t = s0 / (s0 - s1);
          const q = along(px + (s.x - px) * t, py + (s.y - py) * t);
          if (q >= 0 && q <= l) tunnels += 1;
        }
        prev.set(s.id, [s.x, s.y]);
      }
    }
    for (const e of events) {
      if (e.type === "wall-hit" && e.material === "steel") {
        stopped += 1;
        const q = Math.max(0, Math.min(l, along(e.x, e.y)));
        if (Math.hypot(e.x - (a[0] + tx * q), e.y - (a[1] + ty * q)) < reach - 1e-9) tunnels += 1;
      }
      if (e.type === "shell-ricochet" && e.surface === "steel") bounced += 1;
    }
  }
  return { tunnels, stopped, bounced };
}

test("10,000 seeded shells at 30 m/s never tunnel a 0.5 m wall", () => {
  assert.equal(2 * ARENA.wallRadius.steel, 0.5);
  assert.equal(30 * SIM.dt, 0.5);
  const hand = tunnelRun(() => handArena({ solids: [solid({ capsule: [-6, 0, 6, 0, ARENA.wallRadius.steel] }, "steel")] }), [[6, 0], [-6, 0]], 10000, 144);
  assert.equal(hand.tunnels, 0);
  assert.equal(hand.stopped + hand.bounced, 10000);
  const proving = tunnelRun(() => PROVING, [[-2, 13], [2, 17]], 10000, 1441, { spread: 60, depth: 3 });
  assert.equal(proving.tunnels, 0);
  assert.equal(proving.stopped + proving.bounced, 10000);
});

test("a shell expires at its range and the arena outline stops it", () => {
  const { ctx, state } = setup(handArena());
  const shell = shoot(state, gunner("player", "cannon"), 0, 0, 1, 0);
  const events = run(ctx, state, []);
  assert.deepEqual(only(events, "wall-hit").map((e) => e.material), ["boundary"]);
  assert.ok(shell.x < 40);
  const open = { solids: [], tiers: [], ramps: [], surfaces: [], props: [] };
  const far = setup(open);
  shoot(far.state, gunner("player", "cannon"), 0, 0, 1, 0);
  const gone = run(far.ctx, far.state, []);
  assert.equal(only(gone, "shot-expired").length, 1);
  assert.ok(Math.abs(only(gone, "shot-expired")[0].x - SHELL.range) < 1e-9);
});

test("tank hitboxes are the tuning table's oriented boxes", () => {
  const { world, ctx, state } = setup(handArena());
  const target = tankAt(world, "t", "enemy", "basic", 0, 0, Math.SQRT1_2, Math.SQRT1_2);
  const half = TANK.hitbox.length / 2 + SHELL.radius;
  shoot(state, gunner("player", "cannon"), 6 * Math.SQRT1_2, 6 * Math.SQRT1_2, -Math.SQRT1_2, -Math.SQRT1_2);
  const hit = only(run(ctx, state, [target]), "armour-hit")[0];
  assert.ok(Math.abs(Math.hypot(hit.x, hit.y) - half) < 1e-9);
  const miss = setup(handArena());
  const t2 = tankAt(miss.world, "t", "enemy", "basic", 0, 0, 1, 0);
  shoot(miss.state, gunner("player", "cannon"), 6, TANK.hitbox.width / 2 + SHELL.radius + 0.01, -1, 0);
  assert.deepEqual(only(run(miss.ctx, miss.state, [t2]), "armour-hit"), []);
});
