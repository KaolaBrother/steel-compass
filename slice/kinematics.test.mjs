import assert from "node:assert/strict";
import test from "node:test";

import { createSeededRng } from "./bomber-pass.mjs";
import {
  SHAPE_POLYGON,
  circleContact,
  createSpatialHash,
  prepareShape,
  queryCircle,
  stepRotation,
  turnToward,
} from "./geom.mjs";
import {
  createTank,
  createWorld,
  rampAt,
  separateTanks,
  staticPenetration,
  stepTanks,
  surfaceAt,
  tankOrder,
} from "./kinematics.mjs";
import { COLLISION, DRIVE, GRIP, HULLS, SIM, SLOPE, TANK, TERRAIN } from "./tuning.mjs";

const DEG = Math.PI / 180;
const ALL_TIERS = 0b111;
const VANGUARD = HULLS.vanguard;

function solid(id, shape, tierMask = ALL_TIERS) {
  return { id, shape, material: "masonry", height: "full", tierMask, chunkOf: null };
}

function stick(x, y, length = 1) {
  const l = Math.sqrt(x * x + y * y);
  return { x: Math.round((x / l) * DRIVE.axisMax * length), y: Math.round((y / l) * DRIVE.axisMax * length) };
}

function boundary(half, r = 0.25) {
  const h = half + r;
  return [
    solid("edge-s", { capsule: [-h, -h, h, -h, r] }),
    solid("edge-e", { capsule: [h, -h, h, h, r] }),
    solid("edge-n", { capsule: [h, h, -h, h, r] }),
    solid("edge-w", { capsule: [-h, h, -h, -h, r] }),
  ];
}

function run(world, tanks, actionFor, steps, each) {
  let wedged = 0;
  for (let s = 0; s < steps; s += 1) {
    wedged += stepTanks(world, tanks, tanks.map((t, i) => actionFor(t, i, s)));
    each?.(s);
  }
  return wedged;
}

function stateHash(tanks) {
  const cell = new Float64Array(1);
  const bytes = new Uint8Array(cell.buffer);
  let h = 0x811c9dc5;
  for (const t of tanks) {
    for (const key of ["x", "y", "tier", "h", "fx", "fy", "tx", "ty", "vx", "vy", "drive", "reverseTimer"]) {
      cell[0] = t[key];
      for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0;
    }
  }
  return h.toString(16).padStart(8, "0");
}

function randomPolygon(rng, cx, cy) {
  const n = 3 + Math.floor(rng() * 6);
  const radius = 0.8 + rng() * 1.6;
  const spin = rng() * Math.PI * 2;
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const a = spin + (i / n) * Math.PI * 2;
    points.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius]);
  }
  return { polygon: points };
}

function clutterArena(seed) {
  const rng = createSeededRng(seed);
  const solids = boundary(18);
  for (let i = 0; i < 26; i += 1) {
    const x = -15 + rng() * 30;
    const y = -15 + rng() * 30;
    const kind = i % 3;
    if (kind === 0) solids.push(solid(`c${i}`, { circle: [x, y, 0.5 + rng() * 1.5] }));
    else if (kind === 1) {
      const a = rng() * Math.PI;
      const l = 1 + rng() * 3;
      solids.push(solid(`k${i}`, { capsule: [x - Math.cos(a) * l, y - Math.sin(a) * l, x + Math.cos(a) * l, y + Math.sin(a) * l, 0.2 + rng() * 0.3] }));
    } else solids.push(solid(`p${i}`, randomPolygon(rng, x, y)));
  }
  return { solids, tiers: [], ramps: [], surfaces: [] };
}

function spawnClear(world, rng, tanks, spec) {
  for (;;) {
    const tank = createTank(world, { ...spec, x: -16 + rng() * 32, y: -16 + rng() * 32, fx: rng() - 0.5, fy: rng() - 0.5 });
    const clearOfTanks = tanks.every((o) => (o.x - tank.x) ** 2 + (o.y - tank.y) ** 2 > (2 * TANK.radius) ** 2);
    if (clearOfTanks && staticPenetration(world, tank) === 0) return tank;
  }
}

function clutterRun(seed, steps, check) {
  const world = createWorld(clutterArena(seed));
  const rng = createSeededRng(seed ^ 0x5eed);
  const tanks = [];
  const specs = [
    { id: 1, faction: "player", hull: "vanguard" },
    { id: 2, faction: "enemy", hull: "vanguard" },
    { id: 3, faction: "enemy", hull: "heavy" },
    { id: 4, faction: "enemy", hull: "vanguard" },
    { id: 5, faction: "enemy", hull: "heavy" },
  ];
  for (const spec of specs) tanks.push(spawnClear(world, rng, tanks, spec));
  const held = tanks.map(() => ({ action: null, until: 0 }));
  const axis = () => Math.round((rng() * 2 - 1) * DRIVE.axisMax);
  const wedged = run(world, tanks, (t, i, s) => {
    if (s >= held[i].until) {
      held[i].until = s + 20 + Math.floor(rng() * 40);
      held[i].action = rng() < 0.1 ? {} : { move: { x: axis(), y: axis() }, aim: { x: axis(), y: axis() } };
    }
    return held[i].action;
  }, steps, check && ((s) => check(world, tanks, s)));
  return { world, tanks, wedged };
}

test("geom turns a unit vector by a capped step and snaps when inside the cap", () => {
  const rot = stepRotation(10 * DEG);
  const out = { x: 0, y: 0 };
  assert.equal(turnToward(out, 1, 0, 0, 1, rot.cos, rot.sin), false);
  assert.ok(Math.abs(Math.atan2(out.y, out.x) - 10 * DEG) < 1e-12);
  assert.equal(turnToward(out, 1, 0, 0, -1, rot.cos, rot.sin), false);
  assert.ok(Math.abs(Math.atan2(out.y, out.x) + 10 * DEG) < 1e-12);
  assert.equal(turnToward(out, 1, 0, Math.cos(5 * DEG), Math.sin(5 * DEG), rot.cos, rot.sin), true);
  assert.ok(Math.abs(Math.atan2(out.y, out.x) - 5 * DEG) < 1e-15);
  assert.equal(turnToward(out, 1, 0, -1, 0, rot.cos, rot.sin), false);
  assert.ok(Math.abs(out.x * out.x + out.y * out.y - 1) < 1e-15);
});

test("geom contacts give depth and the push normal for circles, capsules and convex polygons", () => {
  const c = { nx: 0, ny: 0 };
  assert.ok(Math.abs(circleContact(c, prepareShape({ circle: [0, 0, 1] }), 1.5, 0, 1) - 0.5) < 1e-12);
  assert.deepEqual([c.nx, c.ny], [1, 0]);
  assert.ok(Math.abs(circleContact(c, prepareShape({ capsule: [-2, 0, 2, 0, 0.5] }), 1, 1, 1) - 0.5) < 1e-12);
  assert.deepEqual([c.nx, c.ny], [0, 1]);
  assert.ok(Math.abs(circleContact(c, prepareShape({ capsule: [-2, 0, 2, 0, 0.5] }), 3, 0, 1) - 0.5) < 1e-12);
  assert.deepEqual([c.nx, c.ny], [1, 0]);
  const box = prepareShape({ polygon: [[-1, -1], [-1, 1], [1, 1], [1, -1]] });
  assert.equal(box.kind, SHAPE_POLYGON);
  assert.ok(Math.abs(circleContact(c, box, 0, 1.5, 1) - 0.5) < 1e-12);
  assert.ok(Math.abs(c.nx) < 1e-12 && Math.abs(c.ny - 1) < 1e-12);
  assert.ok(Math.abs(circleContact(c, box, 0.2, 0.8, 0.5) - 0.7) < 1e-12);
  assert.ok(Math.abs(c.ny - 1) < 1e-12);
  const corner = circleContact(c, box, 1 + 0.3, 1 + 0.4, 1);
  assert.ok(Math.abs(corner - 0.5) < 1e-12);
  assert.ok(Math.abs(c.nx - 0.6) < 1e-12 && Math.abs(c.ny - 0.8) < 1e-12);
  assert.throws(() => prepareShape({ polygon: [[0, 0], [2, 0], [1, 0.2], [1, 2]] }), /convex/);
  assert.throws(() => prepareShape({ polygon: Array.from({ length: 9 }, (_, i) => [Math.cos(i), Math.sin(i)]) }), /vertices/);
});

test("geom spatial hash returns each nearby shape once, in index order", () => {
  const shapes = [
    prepareShape({ capsule: [-10, 0, 10, 0, 0.5] }),
    prepareShape({ circle: [30, 30, 1] }),
    prepareShape({ circle: [1, 1, 1] }),
  ];
  const hash = createSpatialHash(shapes, COLLISION.cell);
  const out = [];
  queryCircle(hash, 0.5, 0.5, 1, out);
  assert.deepEqual(out, [0, 2]);
  queryCircle(hash, 30, 30, 0.5, out);
  assert.deepEqual(out, [1]);
});

test("10,000 seeded steps against mixed circles, capsules and polygons leave no penetration above 1e-6 m", () => {
  let worst = 0;
  const { tanks, wedged } = clutterRun(139, 10000, (world, ts) => {
    for (const t of ts) worst = Math.max(worst, staticPenetration(world, t));
  });
  assert.ok(worst <= 1e-6, `worst penetration ${worst}`);
  const travelled = tanks.filter((t) => Math.abs(t.x) + Math.abs(t.y) > 0);
  assert.equal(travelled.length, tanks.length);
  console.log(`clutter: worst penetration ${worst.toExponential(2)} m over 10000 steps × ${tanks.length} tanks, ${wedged} wedged tank-steps`);
});

test("a tank driven at 30° into a straight wall keeps at least 90 % of its tangential speed", () => {
  const chunks = [];
  for (let x = -30; x < 30; x += 2) chunks.push(solid(`w${x}`, { capsule: [x, 0, x + 2, 0, 0.25] }));
  const box = [solid("block", { polygon: [[-30, -2], [30, -2], [30, 0], [-30, 0]] })];
  for (const [name, solids] of [["capsule chunks", chunks], ["polygon", box]]) {
    const world = createWorld({ solids });
    const tank = createTank(world, { id: 1, x: -24, y: 6, fx: Math.cos(30 * DEG), fy: -Math.sin(30 * DEG) });
    const action = { move: stick(Math.cos(30 * DEG), -Math.sin(30 * DEG)) };
    let contactSteps = 0;
    let slowest = Infinity;
    let reference = 0;
    run(world, [tank], () => action, 240, () => {
      const touching = tank.y <= (name === "polygon" ? 0 : 0.25) + TANK.radius + 1e-9;
      if (!touching) {
        reference = VANGUARD.topSpeed * tank.fx;
        return;
      }
      contactSteps += 1;
      if (contactSteps > 1) slowest = Math.min(slowest, tank.vx);
    });
    assert.ok(contactSteps > 120, `${name}: slid for ${contactSteps} steps`);
    assert.ok(reference > 0.85 * VANGUARD.topSpeed, `${name}: reached ${reference} along the wall before contact`);
    const share = slowest / reference;
    assert.ok(share >= 0.9, `${name}: kept ${share} of the tangential speed`);
    console.log(`wall 30° (${name}): tangential ${reference.toFixed(3)} m/s before, slowest ${slowest.toFixed(3)} m/s while sliding (${(share * 100).toFixed(1)} %)`);
  }
});

function stepsUntil(world, tank, action, done, limit = 600) {
  for (let s = 1; s <= limit; s += 1) {
    stepTanks(world, [tank], [action]);
    if (done(tank)) return s;
  }
  return Infinity;
}

test("a 180° turn and a run from rest to top speed take the table's time within one step", () => {
  const world = createWorld({ solids: [] });
  const slowStick = Math.floor(DRIVE.axisMax * DRIVE.slowTurnBelow * 0.75) / DRIVE.axisMax;
  assert.ok(slowStick * VANGUARD.reverseShare < DRIVE.slowTurnBelow && slowStick < DRIVE.slowTurnBelow);
  const slow = createTank(world, { id: 1, x: 0, y: 0, fx: 1, fy: 0 });
  const turnSteps = stepsUntil(world, slow, { move: stick(-1, 0, slowStick) }, (t) => t.fx === -1 && t.fy === 0);
  const turnTable = VANGUARD.backStepGrace + 180 / (VANGUARD.turnRate * (1 + DRIVE.slowTurnBoost));
  assert.ok(Math.abs(turnSteps * SIM.dt - turnTable) <= SIM.dt, `180° turn: ${turnSteps * SIM.dt} s, table ${turnTable} s`);

  const fast = createTank(world, { id: 1, x: 0, y: 0, fx: 1, fy: 0 });
  stepsUntil(world, fast, { move: stick(1, 0) }, (t) => t.drive === VANGUARD.topSpeed);
  const aim = stick(Math.cos(60 * DEG), Math.sin(60 * DEG));
  const angle = Math.acos(aim.x / Math.hypot(aim.x, aim.y)) / DEG;
  let slowestDuringTurn = Infinity;
  const fastTurn = stepsUntil(world, fast, { move: aim }, (t) => {
    slowestDuringTurn = Math.min(slowestDuringTurn, Math.hypot(t.vx, t.vy));
    const l = Math.sqrt(aim.x * aim.x + aim.y * aim.y);
    return t.fx === aim.x / l && t.fy === aim.y / l;
  });
  assert.ok(slowestDuringTurn >= DRIVE.slowTurnBelow * VANGUARD.topSpeed);
  const fastTable = angle / VANGUARD.turnRate;
  assert.ok(Math.abs(fastTurn * SIM.dt - fastTable) <= SIM.dt, `${angle.toFixed(2)}° turn at speed: ${fastTurn * SIM.dt} s, table ${fastTable} s`);

  for (const hullName of ["vanguard", "heavy"]) {
    const hull = HULLS[hullName];
    const rest = createTank(world, { id: 1, hull: hullName, x: 0, y: 0, fx: 1, fy: 0 });
    const runSteps = stepsUntil(world, rest, { move: stick(1, 0) }, (t) => t.vx === hull.topSpeed);
    const runTable = hull.topSpeed / hull.accel;
    assert.ok(Math.abs(runSteps * SIM.dt - runTable) <= SIM.dt, `${hullName} rest to top: ${runSteps * SIM.dt} s, table ${runTable} s`);
    console.log(`${hullName}: rest to ${hull.topSpeed} m/s in ${(runSteps * SIM.dt).toFixed(4)} s (table ${runTable.toFixed(4)} s)`);
  }
  console.log(`180° turn from rest: ${(turnSteps * SIM.dt).toFixed(4)} s (table ${turnTable.toFixed(4)} s); ${angle.toFixed(2)}° at speed: ${(fastTurn * SIM.dt).toFixed(4)} s (table ${fastTable.toFixed(4)} s)`);
});

test("the same seed and action stream give the same state hash twice", () => {
  const a = stateHash(clutterRun(2026, 3000).tanks);
  const b = stateHash(clutterRun(2026, 3000).tanks);
  const c = stateHash(clutterRun(2027, 3000).tanks);
  assert.equal(a, b);
  assert.notEqual(a, c);
  console.log(`state hash after 3000 steps, seed 2026: ${a} twice; seed 2027: ${c}`);
});

test("six tanks in a 6 m pen end 500 steps with every pair separated", () => {
  const driven = 400;
  const world = createWorld({ solids: boundary(3) });
  const rng = createSeededRng(6);
  const heap = [
    { id: 1, faction: "player", hull: "vanguard" },
    { id: 2, faction: "enemy", hull: "vanguard" },
    { id: 3, faction: "enemy", hull: "heavy" },
    { id: 4, faction: "enemy", hull: "vanguard" },
    { id: 5, faction: "enemy", hull: "vanguard" },
    { id: 6, faction: "enemy", hull: "heavy" },
  ].map((spec) => createTank(world, { ...spec, x: rng() - 0.5, y: rng() - 0.5, fx: rng() - 0.5, fy: rng() - 0.5 }));
  const axis = () => Math.round((rng() * 2 - 1) * DRIVE.axisMax);
  const held = heap.map(() => ({ action: null, until: 0 }));
  const closestPair = () => {
    let closest = Infinity;
    for (let i = 0; i < heap.length; i += 1) {
      for (let j = i + 1; j < heap.length; j += 1) {
        closest = Math.min(closest, Math.hypot(heap[i].x - heap[j].x, heap[i].y - heap[j].y));
      }
    }
    return closest;
  };
  let worstWall = 0;
  let deepestShove = 0;
  run(world, heap, (t, i, s) => {
    if (s >= driven) return {};
    if (s >= held[i].until) {
      held[i].until = s + 15 + Math.floor(rng() * 30);
      held[i].action = { move: { x: axis(), y: axis() } };
    }
    return held[i].action;
  }, 500, (s) => {
    for (const t of heap) worstWall = Math.max(worstWall, staticPenetration(world, t));
    if (s >= 60 && s < driven) deepestShove = Math.max(deepestShove, 2 * TANK.radius - closestPair());
  });
  const closest = closestPair();
  assert.ok(worstWall <= 1e-6, `pen wall penetration ${worstWall}`);
  assert.ok(closest >= 2 * TANK.radius - 1e-6, `closest pair ${closest} m, needs ${2 * TANK.radius} m`);
  console.log(`pen: heap of 6 driven ${driven} steps then idle; closest pair ${closest.toFixed(6)} m at step 500 (contact ${2 * TANK.radius} m), deepest overlap while shoving ${deepestShove.toFixed(3)} m, worst wall penetration ${worstWall.toExponential(2)} m`);
});

test("a stick held 180° off the heading reverses without turning for the grace time and then turns", () => {
  for (const hullName of ["vanguard", "heavy"]) {
    const hull = HULLS[hullName];
    const world = createWorld({ solids: [] });
    const tank = createTank(world, { id: 1, hull: hullName, x: 0, y: 0, fx: 1, fy: 0 });
    let firstTurn = null;
    for (let s = 1; s <= 120 && firstTurn === null; s += 1) {
      stepTanks(world, [tank], [{ move: stick(-1, 0) }]);
      if (tank.fx !== 1 || tank.fy !== 0) firstTurn = s;
      else assert.ok(tank.vx < 0, `${hullName} step ${s}: reversing`);
    }
    assert.ok(Math.abs((firstTurn - 1) * SIM.dt - hull.backStepGrace) <= SIM.dt, `${hullName}: turned after ${(firstTurn - 1) * SIM.dt} s`);
    assert.ok(tank.x < 0);
    const finish = stepsUntil(world, tank, { move: stick(-1, 0) }, (t) => t.fx === -1 && t.vx < 0 && t.drive > 0);
    assert.ok(Number.isFinite(finish));
    console.log(`${hullName}: reversed ${((firstTurn - 1) * SIM.dt).toFixed(4)} s without turning (grace ${hull.backStepGrace} s)`);
  }
});

test("a held back-step reverses without turning for as long as it is held; released, the grace runs and the hull turns", () => {
  const world = createWorld({ solids: [] });
  const tank = createTank(world, { id: 1, hull: "vanguard", x: 0, y: 0, fx: 1, fy: 0 });
  const seconds = 3;
  for (let s = 1; s <= Math.round(seconds / SIM.dt); s += 1) {
    stepTanks(world, [tank], [{ move: stick(-1, 0), hold: true }]);
    assert.ok(tank.fx === 1 && tank.fy === 0 && tank.vx < 0, `step ${s}: reversing with the heading kept`);
    assert.equal(tank.reverseTimer, 0);
  }
  const reverse = VANGUARD.topSpeed * VANGUARD.reverseShare;
  assert.ok(Math.abs(tank.drive + reverse) < 1e-9, `drive ${tank.drive}`);
  const backed = -tank.x;
  assert.ok(backed > reverse * (seconds - reverse / VANGUARD.accel), `backed ${backed} m`);
  let firstTurn = null;
  for (let s = 1; s <= 120 && firstTurn === null; s += 1) {
    stepTanks(world, [tank], [{ move: stick(-1, 0) }]);
    if (tank.fx !== 1 || tank.fy !== 0) firstTurn = s;
  }
  assert.ok(Math.abs((firstTurn - 1) * SIM.dt - VANGUARD.backStepGrace) <= SIM.dt, `turned ${(firstTurn - 1) * SIM.dt} s after the release`);
  const steered = createTank(world, { id: 2, hull: "vanguard", x: 0, y: 40, fx: 1, fy: 0 });
  stepTanks(world, [steered], [{ move: stick(0, 1), hold: true }]);
  assert.ok(steered.fy > 0, "a hold changes nothing while the stick is not behind the hull");
  console.log(`vanguard: held back-step kept the heading for ${seconds} s and backed ${backed.toFixed(2)} m at ${reverse.toFixed(3)} m/s; released, it turned after ${((firstTurn - 1) * SIM.dt).toFixed(4)} s`);
});

function terraceWorld() {
  const cliff = 0b011;
  return createWorld({
    solids: [
      solid("cliff-w-s", { capsule: [4, -10, 4, -2, 0.1] }, cliff),
      solid("cliff-w-n", { capsule: [4, 2, 4, 10, 0.1] }, cliff),
      solid("cliff-n", { capsule: [4, 10, 20, 10, 0.1] }, cliff),
      solid("cliff-e", { capsule: [20, 10, 20, -10, 0.1] }, cliff),
      solid("cliff-s", { capsule: [20, -10, 4, -10, 0.1] }, cliff),
      solid("ramp-s", { capsule: [-2, -2, 4, -2, 0.1] }, cliff),
      solid("ramp-n", { capsule: [-2, 2, 4, 2, 0.1] }, cliff),
      solid("parapet", { capsule: [-8, -6, -8, 6, 0.3] }, 0b010),
    ],
    tiers: [{ tier: 1, shape: { polygon: [[4, -10], [20, -10], [20, 10], [4, 10]] } }],
    ramps: [{ id: "stair", from: 0, to: 1, polygon: [[-2, -2], [4, -2], [4, 2], [-2, 2]], origin: [-2, 0], axis: [1, 0], length: 6 }],
    surfaces: [
      { kind: "ice", shape: { polygon: [[-40, 20], [-20, 20], [-20, 40], [-40, 40]] } },
    ],
  });
}

test("on a two-tier world a tank changes tier only on the ramp and is stopped by the cliff from both sides", () => {
  const world = terraceWorld();
  const tank = createTank(world, { id: 1, x: -12, y: 0, fx: 1, fy: 0 });
  assert.equal(tank.tier, 0);
  const changes = [];
  const step = (action) => {
    const before = tank.tier;
    stepTanks(world, [tank], [action]);
    if (tank.tier !== before) {
      assert.ok(rampAt(world, tank.x, tank.y), `tier ${before}→${tank.tier} off the ramp at ${tank.x},${tank.y}`);
      changes.push(tank.tier);
    }
  };
  const goTo = (x, y) => {
    for (let s = 0; s < 600 && Math.hypot(x - tank.x, y - tank.y) > 0.3; s += 1) step({ move: stick(x - tank.x, y - tank.y) });
    assert.ok(Math.hypot(x - tank.x, y - tank.y) <= 0.3, `reached ${x},${y}`);
    for (let s = 0; s < 30; s += 1) step({});
  };
  const push = (x, y) => {
    for (let s = 0; s < 180; s += 1) step({ move: stick(x, y) });
  };
  goTo(10, 0);
  assert.equal(tank.tier, 1);
  assert.equal(tank.h, TERRAIN.tierHeight);
  goTo(10, -6);
  push(-1, 0);
  assert.equal(tank.tier, 1, "cliff from above");
  assert.ok(Math.abs(tank.x - (4 + 0.1 + TANK.radius)) < 1e-6, `stopped above the cliff at x=${tank.x}`);
  goTo(10, 0);
  goTo(-12, 0);
  assert.equal(tank.tier, 0);
  assert.equal(tank.h, 0);
  goTo(-4, -6);
  push(1, 0);
  assert.equal(tank.tier, 0, "cliff from below");
  assert.ok(Math.abs(tank.x - (4 - 0.1 - TANK.radius)) < 1e-6, `stopped below the cliff at x=${tank.x}`);
  assert.deepEqual(changes, [1, 0]);
});

test("a solid blocks only the tiers in its tierMask", () => {
  const world = terraceWorld();
  const tank = createTank(world, { id: 1, x: -12, y: 0, fx: 1, fy: 0 });
  for (let s = 0; s < 90; s += 1) stepTanks(world, [tank], [{ move: stick(1, 0) }]);
  assert.equal(tank.tier, 0);
  assert.ok(tank.x > -8 + 0.3 + TANK.radius, `crossed the tier-1 parapet line, x=${tank.x}`);
  const above = createTank(world, { id: 2, x: -12, y: 0, tier: 1, fx: 1, fy: 0 });
  for (let s = 0; s < 90; s += 1) stepTanks(world, [above], [{ move: stick(1, 0) }]);
  assert.ok(Math.abs(above.x - (-8 - 0.3 - TANK.radius)) < 1e-6, `a tier-1 tank stops at the parapet, x=${above.x}`);
});

test("ramps slow the climb and speed the descent by the slope factors", () => {
  const world = terraceWorld();
  const tank = createTank(world, { id: 1, x: -12, y: 0, fx: 1, fy: 0 });
  let climbing = 0;
  stepsUntil(world, tank, { move: stick(1, 0) }, (t) => {
    if (rampAt(world, t.x, t.y) && t.x > 1) climbing = t.vx;
    return t.x > 10;
  });
  const descending = [];
  stepsUntil(world, tank, { move: stick(-1, 0) }, (t) => {
    if (rampAt(world, t.x, t.y) && t.x < 1 && t.fx === -1) descending.push(-t.vx);
    return t.x < -6;
  });
  assert.ok(Math.abs(climbing - VANGUARD.topSpeed * (1 + SLOPE.up)) < 1e-9, `climbing ${climbing}`);
  assert.ok(Math.abs(Math.max(...descending) - VANGUARD.topSpeed * (1 + SLOPE.down)) < 1e-9, `descending ${Math.max(...descending)}`);
});

test("grip bleeds lateral velocity by the surface's share each step", () => {
  const world = terraceWorld();
  assert.equal(surfaceAt(world, -30, 30), "ice");
  assert.equal(surfaceAt(world, 0, -30), TERRAIN.defaultSurface);
  for (const [kind, x, y] of [["ice", -30, 24], [TERRAIN.defaultSurface, -30, -30]]) {
    const tank = createTank(world, { id: 1, x, y, fx: 1, fy: 0 });
    stepsUntil(world, tank, { move: stick(1, 0) }, (t) => t.drive === VANGUARD.topSpeed);
    stepTanks(world, [tank], [{ move: stick(0, 1) }]);
    const lateral = tank.vx * -tank.fy + tank.vy * tank.fx;
    const before = VANGUARD.topSpeed * -tank.fy;
    assert.ok(Math.abs(lateral - before * (1 - GRIP[kind])) < 1e-9, `${kind}: lateral ${lateral}`);
  }
});

test("the turret slews toward the aim at its own rate and holds its world heading while the hull turns", () => {
  const world = createWorld({ solids: [] });
  for (const hullName of ["vanguard", "heavy"]) {
    const hull = HULLS[hullName];
    const tank = createTank(world, { id: 1, hull: hullName, x: 0, y: 0, fx: 1, fy: 0 });
    const steps = stepsUntil(world, tank, { aim: { x: 0, y: DRIVE.axisMax } }, (t) => t.tx === 0 && t.ty === 1);
    assert.ok(Math.abs(steps * SIM.dt - 90 / hull.turretRate) <= SIM.dt, `${hullName}: ${steps * SIM.dt} s`);
    assert.deepEqual([tank.fx, tank.fy], [1, 0]);
    stepsUntil(world, tank, { move: stick(-1, 1) }, (t) => t.fx < 0);
    assert.deepEqual([tank.tx, tank.ty], [0, 1]);
  }
});

test("tank pairs separate by mass share and remove their closing speed", () => {
  const world = createWorld({ solids: [] });
  const light = createTank(world, { id: 1, hull: "vanguard", x: 0, y: 0 });
  const heavy = createTank(world, { id: 2, hull: "heavy", x: 1.5, y: 0 });
  light.vx = 3;
  const tanks = [heavy, light];
  separateTanks(tanks, tankOrder(tanks));
  const overlap = 2 * TANK.radius - 1.5;
  const lightShare = HULLS.heavy.mass / (HULLS.heavy.mass + VANGUARD.mass);
  assert.ok(Math.abs(-light.x - overlap * lightShare) < 1e-12);
  assert.ok(Math.abs(heavy.x - 1.5 - overlap * (1 - lightShare)) < 1e-12);
  assert.ok(Math.abs(light.vx - heavy.vx) < 1e-12);
});

test("two enemies driving head-on slide past each other instead of locking", () => {
  const world = createWorld({ solids: [] });
  const a = createTank(world, { id: 1, faction: "enemy", x: -6, y: 0, fx: 1, fy: 0 });
  const b = createTank(world, { id: 2, faction: "enemy", x: 6, y: 0, fx: -1, fy: 0 });
  run(world, [a, b], (t) => ({ move: stick(t.id === 1 ? 1 : -1, 0) }), 240);
  assert.ok(a.x > 6 && b.x < -6, `a at ${a.x}, b at ${b.x}`);
  const p = createTank(world, { id: 1, faction: "player", x: -6, y: 0, fx: 1, fy: 0 });
  const e = createTank(world, { id: 2, faction: "enemy", x: 6, y: 0, fx: -1, fy: 0 });
  run(world, [p, e], (t) => ({ move: stick(t.id === 1 ? 1 : -1, 0) }), 240);
  assert.ok(e.x - p.x >= 2 * TANK.radius - 1e-9, "player and enemy stay hard");
});
