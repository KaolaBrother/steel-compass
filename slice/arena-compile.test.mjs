import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

import { arenaRevision, compileArena, createNav, navCellCentre, rasterizeNav } from "./arena/compile.mjs";
import {
  arc,
  arena,
  barrel,
  canopy,
  circle,
  emplacement,
  plateau,
  polygon,
  polyline,
  ramp,
  wall,
} from "./arena/spec.mjs";
import { PROVING_GROUND } from "./arenas/proving-ground.mjs";
import { circleContact, pointInPolygon, pointInShape, prepareShape } from "./geom.mjs";
import { createTank, createWorld, heightAt, stepTanks } from "./kinematics.mjs";
import { ARENA, DRIVE, TANK, TERRAIN } from "./tuning.mjs";

const APPENDIX_KEYS = ["revision", "size", "outline", "solids", "chunks", "tiers", "ramps", "water", "surfaces", "props", "cover", "markers", "weather", "nav", "budget", "view"];

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function leaves(value, path = [], out = []) {
  if (Array.isArray(value)) value.forEach((v, i) => leaves(v, [...path, i], out));
  else if (value && typeof value === "object") for (const k of Object.keys(value)) leaves(value[k], [...path, k], out);
  else if (value !== null) out.push(path);
  return out;
}

function withLeaf(spec, path) {
  const copy = structuredClone(spec);
  let at = copy;
  for (const k of path.slice(0, -1)) at = at[k];
  const key = path[path.length - 1];
  const v = at[key];
  at[key] = typeof v === "number" ? v + 0.25 : typeof v === "string" ? `${v}·` : !v;
  return copy;
}

test("the compiled arena has the shape of the blueprint appendix", () => {
  const a = compileArena(PROVING_GROUND);
  assert.deepEqual(Object.keys(a), APPENDIX_KEYS);
  for (const s of a.solids) assert.deepEqual(Object.keys(s), ["id", "shape", "material", "height", "tierMask", "chunkOf"]);
  for (const key of ["origin", "cell", "columns", "rows", "blocked", "tier", "cost", "clearance"]) assert.ok(key in a.nav, key);
  for (const r of a.ramps) assert.deepEqual(Object.keys(r), ["id", "from", "to", "polygon", "origin", "axis", "length"]);
});

test("compiling one spec twice is deep-equal and takes under 50 ms in Node (median of 20)", () => {
  assert.deepStrictEqual(compileArena(PROVING_GROUND), compileArena(PROVING_GROUND));
  const times = [];
  for (let k = 0; k < 20; k += 1) {
    const t0 = performance.now();
    compileArena(PROVING_GROUND);
    times.push(performance.now() - t0);
  }
  assert.ok(median(times) < 50, `median compile ${median(times).toFixed(2)} ms`);
});

test("revision is equal for two compiles and differs after any authored value changes", () => {
  const revision = arenaRevision(PROVING_GROUND);
  assert.equal(compileArena(PROVING_GROUND).revision, revision);
  assert.equal(compileArena(PROVING_GROUND).revision, revision);
  const paths = leaves(PROVING_GROUND);
  assert.ok(paths.length > 200, `${paths.length} authored values`);
  for (const path of paths) assert.notEqual(arenaRevision(withLeaf(PROVING_GROUND, path)), revision, path.join("."));
});

test("heightAt is continuous across every ramp's from and to edges, and both side edges are cliffs", () => {
  const a = compileArena(PROVING_GROUND);
  const world = createWorld(a);
  const d = 1e-7;
  assert.ok(a.ramps.length >= 2);
  for (const r of a.ramps) {
    const [q0, q1, q2, q3] = r.polygon;
    const [ax, ay] = r.axis;
    for (const [p, s, tier] of [[q0, q1, r.from], [q3, q2, r.to]]) {
      const sign = tier === r.from ? 1 : -1;
      for (let k = 1; k < 10; k += 1) {
        const x = p[0] + ((s[0] - p[0]) * k) / 10;
        const y = p[1] + ((s[1] - p[1]) * k) / 10;
        const inside = heightAt(world, x + ax * d * sign, y + ay * d * sign);
        const outside = heightAt(world, x - ax * d * sign, y - ay * d * sign);
        assert.ok(Math.abs(inside - outside) <= 1e-6, `ramp ${r.id} edge of tier ${tier} at ${x},${y}: ${inside} vs ${outside}`);
        assert.ok(Math.abs(outside - tier * TERRAIN.tierHeight) <= 1e-6);
      }
    }
    for (const [p, s] of [[q1, q2], [q3, q0]]) {
      const side = a.solids.find((c) => c.material === "cliff" && c.shape.capsule[0] === p[0] && c.shape.capsule[1] === p[1] && c.shape.capsule[2] === s[0] && c.shape.capsule[3] === s[1]);
      assert.ok(side, `ramp ${r.id} side ${p}→${s} is a cliff`);
      assert.equal(side.tierMask, (1 << r.from) | (1 << r.to));
    }
  }
});

test("every nav cell whose centre lies inside a solid or closer to one than the tank radius is blocked", () => {
  const a = compileArena(PROVING_GROUND);
  const shapes = a.solids.map((s) => prepareShape(s.shape));
  const contact = { nx: 0, ny: 0 };
  const nav = a.nav;
  let checked = 0;
  for (let i = 0; i < nav.columns * nav.rows; i += 1) {
    const [x, y] = navCellCentre(nav, i);
    let hard = false;
    let masonry = false;
    a.solids.forEach((s, k) => {
      if ((s.tierMask & (1 << nav.tier[i])) === 0) return;
      if (-circleContact(contact, shapes[k], x, y, 0) >= TANK.radius) return;
      if (s.chunkOf === null) hard = true;
      else masonry = true;
    });
    const outside = !pointInPolygon(a.outline, x, y);
    const wet = a.water.some((w) => w.depth === "deep" && pointInShape(w.shape, x, y))
      && !a.props.some((p) => p.kind === "bridge" && pointInPolygon(p.deck, x, y));
    if (hard || masonry || outside || wet) {
      assert.equal(nav.blocked[i], 1, `cell ${i} at ${x},${y}`);
      checked += 1;
    } else assert.equal(nav.blocked[i], 0, `cell ${i} at ${x},${y} is open`);
    assert.equal(nav.chunk[i] > 0, masonry && !hard && !outside && !wet, `chunk mark of cell ${i}`);
  }
  assert.ok(checked > 500);
});

test("the budget report equals a hand count", () => {
  const small = arena({
    level: 2,
    name: "budget count",
    biome: "courtyard",
    landmark: "-",
    tacticalIdea: "-",
    size: { w: 10, h: 8 },
    outline: polygon([[-5, -4], [5, -4], [5, 4], [-5, 4]]),
    solids: [
      wall({ material: "masonry", height: "full", path: polyline([[-3, 0], [4, 0]]) }),
      wall({ material: "masonry", height: "full", path: arc(0, 0, 2, 0, 90) }),
      wall({ material: "steel", height: "full", path: polyline([[-4, -3], [-1, -3]]) }),
    ],
    props: [barrel(3, 2), emplacement({ at: [-3, 2], facing: [1, 0] })],
    cover: [canopy(circle(0, 2, 1)), canopy(circle(2, -2, 1))],
    lamps: [[0, 0], [1, 1], [2, 2]],
    markers: { start: [0, -2] },
  });
  assert.deepEqual(compileArena(small).budget, { wallRuns: 3, chunks: 6, props: 2, concealment: 2, lamps: 3, navCells: 80 });

  const a = compileArena(PROVING_GROUND);
  let inside = 0;
  for (let i = 0; i < a.nav.columns * a.nav.rows; i += 1) if (pointInPolygon(a.outline, ...navCellCentre(a.nav, i))) inside += 1;
  assert.deepEqual(a.budget, { wallRuns: 7, chunks: 12, props: 7, concealment: 2, lamps: 4, navCells: inside });
  assert.equal(inside, 1881);
});

test("the view descriptors list every solid, chunk, terrain region and water body exactly once", () => {
  const a = compileArena(PROVING_GROUND);
  const v = a.view;
  const chunkSolids = v.runs.flatMap((r) => r.chunks.map((c) => a.chunks[c].solid));
  const solids = [...v.solids.flatMap((g) => g.solids), ...chunkSolids].sort((x, y) => x - y);
  assert.deepEqual(solids, a.solids.map((s) => s.id));
  assert.deepEqual(v.runs.flatMap((r) => r.chunks).sort((x, y) => x - y), a.chunks.map((c) => c.id));
  for (const g of v.solids) for (const s of g.solids) assert.equal(a.solids[s].material, g.material);
  for (const r of v.runs) for (const c of r.chunks) assert.equal(a.chunks[c].run, r.run);
  assert.deepEqual(v.terrain.tiers, a.tiers.map((_, i) => i));
  assert.deepEqual(v.terrain.ramps, a.ramps.map((_, i) => i));
  assert.deepEqual(v.terrain.surfaces, a.surfaces.map((_, i) => i));
  assert.deepEqual(v.water, a.water.map((_, i) => i));
  assert.deepEqual(v.props, a.props.map((_, i) => i));
  assert.deepEqual(v.cover, a.cover.map((_, i) => i));
});

test("the exported rasteriser refreshes a rectangle to the same nav a full rebuild gives", () => {
  const a = compileArena(PROVING_GROUND);
  const world = createWorld(a);
  const removed = [a.chunks[a.chunks.length - 5], a.chunks[a.chunks.length - 4]];
  const gone = (s) => !removed.some((c) => c.solid === s);
  const full = rasterizeNav(world, createNav(a), { active: gone });
  const pad = ARENA.clearanceProbe + 1;
  const xs = removed.flatMap((c) => [c.a[0], c.b[0]]);
  const ys = removed.flatMap((c) => [c.a[1], c.b[1]]);
  const rect = [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
  const nav = structuredClone(a.nav);
  rasterizeNav(world, nav, { rect, active: gone });
  assert.deepStrictEqual(nav, full);
  let opened = 0;
  for (let i = 0; i < nav.blocked.length; i += 1) if (a.nav.blocked[i] && !nav.blocked[i]) opened += 1;
  assert.ok(opened > 0, "removing two adjacent chunks opens cells");
});

test("a terrace edge stops a tank from both sides", () => {
  const a = compileArena(PROVING_GROUND);
  const world = createWorld(a);
  const push = (tank, x) => {
    for (let s = 0; s < 240; s += 1) stepTanks(world, [tank], [{ move: { x: x * DRIVE.axisMax, y: 0 } }]);
  };
  const below = createTank(world, { id: 1, x: 10, y: -3, fx: 1, fy: 0 });
  push(below, 1);
  assert.equal(below.tier, 0);
  assert.ok(Math.abs(below.x - (12 - ARENA.cliffRadius - TANK.radius)) < 1e-6, `below stopped at ${below.x}`);
  const above = createTank(world, { id: 2, x: 15, y: -3, fx: -1, fy: 0 });
  push(above, -1);
  assert.equal(above.tier, 1);
  assert.ok(Math.abs(above.x - (12 + ARENA.cliffRadius + TANK.radius)) < 1e-6, `above stopped at ${above.x}`);
});

test("the compiler refuses ramps that do not meet their tiers", () => {
  const base = {
    level: 2,
    name: "bad ramp",
    size: { w: 20, h: 20 },
    outline: polygon([[-10, -10], [10, -10], [10, 10], [-10, 10]]),
    markers: { start: [-8, -8] },
  };
  const terrace = plateau({ tier: 1, shape: polygon([[2, -5], [8, -5], [8, 5], [2, 5]]) });
  assert.throws(() => compileArena(arena({ ...base, terrain: [terrace, ramp({ from: 0, to: 1, quad: [[-4, -1], [-4, 1], [1, 1], [1, -1]] })] })), /plateau edge/);
  assert.throws(() => compileArena(arena({ ...base, terrain: [terrace, ramp({ from: 0, to: 1, quad: [[-4, -1], [-4, 1], [1.5, 1], [2, -1]] })] })), /parallel/);
  assert.doesNotThrow(() => compileArena(arena({ ...base, terrain: [terrace, ramp({ from: 0, to: 1, quad: [[-4, -1], [-4, 1], [2, 1], [2, -1]] })] })));
  assert.throws(() => plateau({ tier: 1, shape: circle(0, 0, 3) }), /polygon/);
});

test("the arena modules import nothing outside slice/", () => {
  const files = [
    ...readdirSync(new URL("./arena/", import.meta.url)).map((f) => new URL(`./arena/${f}`, import.meta.url)),
    ...readdirSync(new URL("./arenas/", import.meta.url)).map((f) => new URL(`./arenas/${f}`, import.meta.url)),
  ];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    for (const [, spec] of source.matchAll(/from\s+"([^"]+)"/g)) {
      assert.match(spec, /^\.\.?\//, `${file.pathname} imports ${spec}`);
      assert.doesNotMatch(spec, /web\//, `${file.pathname} imports ${spec}`);
    }
    assert.doesNotMatch(source, /(?<![\w-])(document|window|navigator)(?![\w-])/, file.pathname);
  }
});
