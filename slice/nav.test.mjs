import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { compileArena, navCellCentre, navCellIndex } from "./arena/compile.mjs";
import { arc, arena, block, box, circle, plateau, polygon, polyline, ramp, wall } from "./arena/spec.mjs";
import { PROVING_GROUND } from "./arenas/proving-ground.mjs";
import {
  buildField,
  createPlanner,
  fieldDirection,
  fieldFor,
  fieldNext,
  findPath,
  lineOfFire,
  lineOfSight,
  navPassable,
  pathStale,
  setSolidsActive,
} from "./nav.mjs";
import { NAV, TANK } from "./tuning.mjs";

const SUB = [-0.3, 0, 0.3];

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function proving() {
  return createPlanner(compileArena(PROVING_GROUND));
}

function landmarks(a) {
  const m = a.markers;
  return [
    m.start,
    ...m.gates.map((g) => g.at),
    ...m.perches,
    ...m.supply,
    ...m.objectives.map((o) => o.at),
    ...m.convoy,
    m.beacon,
  ];
}

function fieldsOf(planner) {
  const a = planner.arena;
  return [
    buildField(planner, a.markers.beacon, { radius: 3, breach: true }),
    buildField(planner, a.markers.beacon, { radius: 3 }),
    buildField(planner, a.markers.objectives[0].at),
    buildField(planner, a.markers.perches[0]),
    buildField(planner, a.markers.start, { breach: true }),
  ];
}

function samples(points, step = 0.05) {
  const out = [];
  for (let k = 1; k < points.length; k += 1) {
    const [ax, ay] = points[k - 1];
    const [bx, by] = points[k];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let s = 0; s <= n; s += 1) out.push([ax + ((bx - ax) * s) / n, ay + ((by - ay) * s) / n]);
  }
  return out;
}

function tierChangeOnRamp(nav, i, j) {
  return nav.tier[i] === nav.tier[j] || nav.ramp[i] > 0 || nav.ramp[j] > 0;
}

function proofArena(extra = {}) {
  return arena({
    level: 2,
    name: "nav proof",
    biome: "courtyard",
    landmark: "-",
    tacticalIdea: "-",
    size: { w: 60, h: 50 },
    outline: polygon([[-30, -25], [30, -25], [30, 25], [-30, 25]]),
    terrain: [
      plateau({ tier: 1, shape: polygon([[14, -6], [30, -6], [30, 12], [14, 12]]) }),
      ramp({ from: 0, to: 1, quad: [[8, 0], [8, 5], [14, 5], [14, 0]] }),
    ],
    solids: [
      wall({ material: "masonry", height: "full", path: arc(-8, 0, 9, 30, 300) }),
      wall({ material: "steel", height: "full", path: polyline([[-24, 14], [-6, 18], [4, 12]]) }),
      wall({ material: "sandbag", height: "low", path: polyline([[0, -12], [8, -16]]) }),
      block({ material: "rock", height: "full", shape: circle(20, -16, 3) }),
      block({ material: "steel", height: "full", shape: box(-20, -14, 6, 3, 25) }),
    ],
    markers: { start: [-24, -20] },
    ...extra,
  });
}

test("no field direction points into a blocked cell", () => {
  const planner = proving();
  const nav = planner.nav;
  const out = { x: 0, y: 0 };
  for (const field of fieldsOf(planner)) {
    let reached = 0;
    for (let i = 0; i < planner.n; i += 1) {
      if (!(field.dist[i] > 0 && field.dist[i] < Infinity)) continue;
      reached += 1;
      const j = fieldNext(planner, field, i);
      assert.ok(j >= 0, `cell ${i} has a next step`);
      assert.ok(navPassable(nav, j, field.breach), `cell ${i} steps into blocked ${j}`);
      if (!field.breach) assert.equal(nav.blocked[j], 0);
      assert.ok(field.dist[j] < field.dist[i]);
      const [cx, cy] = navCellCentre(nav, i);
      for (const ox of SUB) {
        for (const oy of SUB) {
          const x = cx + ox;
          const y = cy + oy;
          assert.ok(fieldDirection(planner, field, x, y, out), `a direction at ${x},${y}`);
          assert.ok(Math.abs(Math.hypot(out.x, out.y) - 1) < 1e-9);
          for (const t of [0.25, 0.5, 0.75, 1]) {
            const k = navCellIndex(nav, x + out.x * t * nav.cell, y + out.y * t * nav.cell);
            assert.ok(k >= 0 && navPassable(nav, k, field.breach), `the direction at ${x},${y} points into blocked cell ${k}`);
          }
        }
      }
    }
    assert.ok(reached > 900, `the field reaches ${reached} cells`);
  }
});

test("following the continuous field direction reaches the goal from every cell without entering a blocked cell", () => {
  const planner = proving();
  const nav = planner.nav;
  const out = { x: 0, y: 0 };
  for (const field of fieldsOf(planner).filter((f) => !f.breach)) {
    for (let i = 0; i < planner.n; i += 1) {
      if (!(field.dist[i] > 0 && field.dist[i] < Infinity)) continue;
      let [x, y] = navCellCentre(nav, i);
      let k = 0;
      for (; k < 1000; k += 1) {
        const c = navCellIndex(nav, x, y);
        assert.equal(nav.blocked[c], 0, `the walk from ${i} enters a blocked cell at ${x},${y}`);
        if (field.dist[c] === 0 || !fieldDirection(planner, field, x, y, out)) break;
        x += out.x * 0.25;
        y += out.y * 0.25;
      }
      assert.equal(field.dist[navCellIndex(nav, x, y)], 0, `the walk from ${i} ends at the goal`);
    }
  }
});

test("no route crosses a cell whose clearance is below the tank radius", () => {
  const planner = proving();
  const nav = planner.nav;
  const points = landmarks(planner.arena);
  let routes = 0;
  for (const from of points) {
    for (const to of points) {
      if (from === to) continue;
      for (const breach of [false, true]) {
        const path = findPath(planner, from, to, { breach });
        if (!path) continue;
        routes += 1;
        const open = (i) => nav.clearance[i] >= TANK.radius || (breach && nav.chunk[i] > 0);
        for (const i of path.cells) assert.ok(open(i), `route cell ${i} from ${from} to ${to}`);
        for (const [x, y] of samples(path.points)) {
          const i = navCellIndex(nav, x, y);
          assert.ok(open(i), `the pulled route from ${from} to ${to} crosses ${x.toFixed(2)},${y.toFixed(2)} with clearance ${nav.clearance[i].toFixed(2)}`);
        }
      }
    }
  }
  assert.ok(routes >= 2 * points.length * (points.length - 1) - 4 * points.length, `${routes} routes`);
  for (const field of fieldsOf(planner).filter((f) => !f.breach)) {
    for (let i = 0; i < planner.n; i += 1) {
      if (field.dist[i] < Infinity) assert.ok(nav.clearance[i] >= TANK.radius, `field cell ${i}`);
    }
  }
});

test("a route changes tier only through a ramp link", () => {
  const planner = proving();
  const nav = planner.nav;
  const points = landmarks(planner.arena);
  let climbs = 0;
  for (const from of points) {
    for (const to of points) {
      const path = findPath(planner, from, to);
      if (!path) continue;
      for (let k = 1; k < path.cells.length; k += 1) {
        assert.ok(tierChangeOnRamp(nav, path.cells[k - 1], path.cells[k]), `route ${from} → ${to} jumps a cliff`);
      }
      const cells = samples(path.points).map(([x, y]) => navCellIndex(nav, x, y));
      for (let k = 1; k < cells.length; k += 1) {
        assert.ok(tierChangeOnRamp(nav, cells[k - 1], cells[k]), `pulled route ${from} → ${to} jumps a cliff`);
      }
      if (nav.tier[path.cells[0]] !== nav.tier[path.cells[path.cells.length - 1]]) {
        climbs += 1;
        assert.ok(path.cells.some((i) => nav.ramp[i] > 0));
      }
    }
  }
  assert.ok(climbs > 0, "some routes climb to the terrace");
  for (const field of fieldsOf(planner)) {
    for (let i = 0; i < planner.n; i += 1) {
      const j = fieldNext(planner, field, i);
      if (j >= 0) assert.ok(tierChangeOnRamp(nav, i, j), `field step ${i} → ${j}`);
    }
  }
});

test("removing a masonry chunk changes the route after one rebuild", () => {
  const planner = proving();
  const nav = planner.nav;
  const inside = [2, -1];
  const outside = [2, -9];
  const run = planner.arena.chunks.filter((c) => c.run === 1);
  const gap = [run[3].solid, run[4].solid];
  const before = findPath(planner, inside, outside);
  const field0 = fieldFor(planner, "goal", outside, 0);
  const at = navCellIndex(nav, ...inside);
  assert.ok(!lineOfSight(planner, ...inside, 0, ...outside, 0));

  const revision = setSolidsActive(planner, gap, false);
  assert.equal(revision, 1);
  assert.ok(pathStale(planner, before, outside));
  assert.equal(fieldFor(planner, "goal", outside, NAV.fieldInterval - 1), field0, "a stale field waits for the rebuild budget");
  const field1 = fieldFor(planner, "goal", outside, NAV.fieldInterval);
  assert.notEqual(field1, field0);
  assert.equal(field1.revision, 1);
  assert.ok(field1.dist[at] < field0.dist[at] - 10, `${field0.dist[at]} → ${field1.dist[at]}`);

  const after = findPath(planner, inside, outside);
  assert.ok(after.cost < before.cost - 10, `${before.cost} → ${after.cost}`);
  assert.ok(after.cells.length < before.cells.length);
  assert.ok(!pathStale(planner, after, outside));
  assert.ok(lineOfSight(planner, ...inside, 0, ...outside, 0));

  setSolidsActive(planner, gap, true);
  assert.deepEqual(findPath(planner, inside, outside).cells, before.cells);
  for (const key of ["blocked", "chunk", "distance", "clearance", "cost"]) {
    assert.deepEqual(nav[key], planner.arena.nav[key], `restoring the chunks restores nav.${key}`);
  }
});

test("a field is rebuilt only for a new revision or goal cell, at most one per six steps", () => {
  const planner = proving();
  const a = planner.arena;
  const first = fieldFor(planner, "beacon", a.markers.beacon, 0, { radius: 3, breach: true });
  const lkp = fieldFor(planner, "player", a.markers.start, 0);
  assert.equal(planner.builds, 2, "a missing field is built at once");
  for (let step = 1; step < 30; step += 1) {
    assert.equal(fieldFor(planner, "beacon", a.markers.beacon, step, { radius: 3, breach: true }), first);
  }
  assert.equal(fieldFor(planner, "player", [a.markers.start[0] + 0.3, a.markers.start[1]], 30), lkp, "the same goal cell keeps its field");
  assert.equal(planner.builds, 2);
  const built = [];
  for (let step = 30; step < 90; step += 1) {
    const before = planner.builds;
    const goal = [a.markers.start[0] + (step % 5), a.markers.start[1] + 1];
    fieldFor(planner, "player", goal, step);
    if (step % 2 === 0) setSolidsActive(planner, [a.chunks[0].solid], step % 4 === 0);
    fieldFor(planner, "beacon", a.markers.beacon, step, { radius: 3, breach: true });
    if (planner.builds > before) built.push(step);
  }
  assert.ok(built.length >= 9);
  for (let k = 1; k < built.length; k += 1) assert.ok(built[k] - built[k - 1] >= NAV.fieldInterval, `builds at ${built}`);
  assert.equal(planner.builds, 2 + built.length);
});

test("a 3,000-cell field builds in under 2 ms in Node (median of 100)", () => {
  const compiled = compileArena(proofArena());
  assert.equal(compiled.budget.navCells, 3000);
  const planner = createPlanner(compiled);
  const goal = [26, 20];
  const field = buildField(planner, goal, { breach: true });
  let reached = 0;
  for (const d of field.dist) if (d < Infinity) reached += 1;
  assert.ok(reached > 2000, `${reached} cells reached`);
  const times = [];
  for (let k = 0; k < 100; k += 1) {
    const t0 = performance.now();
    buildField(planner, goal, { breach: true });
    times.push(performance.now() - t0);
  }
  const m = median(times);
  assert.ok(m < 2, `median field build ${m.toFixed(3)} ms`);
});

test("line of sight is symmetric on one tier", () => {
  const planner = proving();
  const nav = planner.nav;
  const free = [];
  for (let i = 0; i < planner.n; i += 1) if (nav.blocked[i] === 0) free.push(i);
  let state = 12345;
  const next = () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return state / 0x100000000;
  };
  let seen = 0;
  let pairs = 0;
  for (let k = 0; k < 4000; k += 1) {
    const i = free[Math.floor(next() * free.length)];
    const j = free[Math.floor(next() * free.length)];
    if (nav.tier[i] !== nav.tier[j]) continue;
    const [ax, ay] = navCellCentre(nav, i);
    const [bx, by] = navCellCentre(nav, j);
    const x0 = ax + next() - 0.5;
    const y0 = ay + next() - 0.5;
    const x1 = bx + next() - 0.5;
    const y1 = by + next() - 0.5;
    const t = nav.tier[i];
    const ab = lineOfSight(planner, x0, y0, t, x1, y1, t);
    assert.equal(lineOfSight(planner, x1, y1, t, x0, y0, t), ab, `sight ${x0},${y0} ↔ ${x1},${y1}`);
    assert.equal(lineOfFire(planner, x1, y1, t, x0, y0, t), lineOfFire(planner, x0, y0, t, x1, y1, t));
    pairs += 1;
    if (ab) seen += 1;
  }
  assert.ok(pairs > 2000 && seen > 200 && seen < pairs - 200, `${seen} of ${pairs} pairs see each other`);
});

test("sight follows the tier rule: cliffs, low cover, concealment and water", () => {
  const planner = proving();
  assert.ok(!lineOfSight(planner, -12, -3, 0, -12, 1, 0), "low cover blocks its own tier");
  assert.ok(lineOfSight(planner, -12, -3, 1, -12, 1, 0), "low cover does not block a higher end");
  assert.ok(!lineOfSight(planner, -21, 17, 0, -13, 17, 0), "a canopy blocks sight");
  assert.ok(lineOfFire(planner, -21, 17, 0, -13, 17, 0), "a canopy does not block fire");
  assert.ok(lineOfSight(planner, -15, 4, 0, -15, 13, 0), "deep water never blocks");
  assert.ok(!lineOfSight(planner, 14, -12, 0, 18, 14, 0), "the terrace cliffs block two ground ends");
  assert.ok(lineOfSight(planner, 14, -12, 0, 18, 2, 1), "a terrace cliff does not block an end on its upper tier");
  assert.ok(!lineOfSight(planner, 10, -8, 0, 10, 10, 0), "the side cliffs of a ramp block two ground ends");
  assert.ok(lineOfSight(planner, 10, -8, 0, 16, 2, 1), "a cliff does not block an end on its upper tier");
});

test("the same input gives the same field and the same path twice", () => {
  const a = createPlanner(compileArena(PROVING_GROUND));
  const b = createPlanner(compileArena(PROVING_GROUND));
  const fa = fieldsOf(a);
  const fb = fieldsOf(b);
  for (let k = 0; k < fa.length; k += 1) assert.deepStrictEqual(fa[k], fb[k]);
  const points = landmarks(a.arena);
  for (const from of points) {
    for (const to of points) {
      assert.deepStrictEqual(findPath(a, from, to, { breach: true }), findPath(b, from, to, { breach: true }));
      assert.deepStrictEqual(findPath(a, from, to), findPath(a, from, to));
    }
  }
  const open = createPlanner(compileArena(proofArena({ solids: [] })));
  const tie = findPath(open, [-10.5, -10.5], [-5.5, -5.5]);
  assert.deepStrictEqual(tie, findPath(open, [-10.5, -10.5], [-5.5, -5.5]));
  assert.deepEqual(tie.points, [[-10.5, -10.5], [-5.5, -5.5]]);
});

test("slice/nav.mjs imports nothing outside slice/", () => {
  const source = readFileSync(new URL("./nav.mjs", import.meta.url), "utf8");
  for (const [, spec] of source.matchAll(/from\s+"([^"]+)"/g)) assert.match(spec, /^\.\.?\/(?!.*web\/)/, spec);
  assert.doesNotMatch(source, /\b(document|window|navigator|Math\.(sin|cos|atan2|tan|hypot))\b/);
});
