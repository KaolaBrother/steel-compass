import { pointInPolygon, pointInShape } from "../geom.mjs";
import { createWorld } from "../kinematics.mjs";
import { lineCost as navLineCost, navLinked, sightSolids } from "../nav.mjs";
import { ARENA_BUDGET, ARENA_RULES, FIRE } from "../tuning.mjs";
import { compileArena, navCellCentre, navCellIndex } from "./compile.mjs";

export const ARENA_RULE_NAMES = Object.freeze([
  "reach",
  "two-approaches",
  "breach-cost",
  "fair-start",
  "asymmetry",
  "identity",
  "no-pocket",
  "width",
  "high-ground",
  "not-a-grid",
  "budget",
]);
export const STAGE_RULE_NAMES = Object.freeze([...ARENA_RULE_NAMES, "front", "gate-room", "open-ground"]);

export const ARENA_ALLOW = Object.freeze([]);

const DEG = Math.PI / 180;

function context(spec) {
  const compiled = compileArena(spec);
  const world = createWorld(compiled);
  const nav = compiled.nav;
  const n = nav.columns * nav.rows;
  const centres = new Float64Array(2 * n);
  for (let i = 0; i < n; i += 1) {
    const [x, y] = navCellCentre(nav, i);
    centres[2 * i] = x;
    centres[2 * i + 1] = y;
  }
  const solids = sightSolids(compiled, world);
  return { spec, compiled, nav, n, centres, solids, name: spec.name };
}

function centre(ctx, i) {
  return [ctx.centres[2 * i], ctx.centres[2 * i + 1]];
}

function lineCost(ctx, ax, ay, atier, bx, by, btier, sight, countChunks) {
  return navLineCost(ctx.solids, ctx.compiled.cover, ax, ay, atier, bx, by, btier, sight, countChunks, null);
}

function lineBlocked(ctx, ax, ay, atier, bx, by, btier, sight) {
  return lineCost(ctx, ax, ay, atier, bx, by, btier, sight, false) > 0;
}

function openNow(ctx, i) {
  return ctx.nav.blocked[i] === 0;
}

function openBreaching(ctx, i) {
  return ctx.nav.blocked[i] === 0 || ctx.nav.chunk[i] > 0;
}

function forNeighbours(ctx, i, visit) {
  const nav = ctx.nav;
  const { columns, rows } = nav;
  const c = i % columns;
  const r = (i - c) / columns;
  const step = (j) => {
    if (navLinked(nav, i, j)) visit(j);
  };
  if (c > 0) step(i - 1);
  if (c < columns - 1) step(i + 1);
  if (r > 0) step(i - columns);
  if (r < rows - 1) step(i + columns);
}

function search(ctx, sources, open) {
  const dist = new Int32Array(ctx.n).fill(-1);
  const prev = new Int32Array(ctx.n).fill(-1);
  const queue = [];
  for (const s of sources) {
    if (s < 0 || !open(ctx, s) || dist[s] >= 0) continue;
    dist[s] = 0;
    queue.push(s);
  }
  for (let head = 0; head < queue.length; head += 1) {
    const i = queue[head];
    forNeighbours(ctx, i, (j) => {
      if (dist[j] >= 0 || !open(ctx, j)) return;
      dist[j] = dist[i] + 1;
      prev[j] = i;
      queue.push(j);
    });
  }
  return { dist, prev };
}

function cellsWithin(ctx, [x, y], radius, open) {
  const out = [];
  for (let i = 0; i < ctx.n; i += 1) {
    const dx = ctx.centres[2 * i] - x;
    const dy = ctx.centres[2 * i + 1] - y;
    if (dx * dx + dy * dy <= radius * radius && open(ctx, i)) out.push(i);
  }
  return out;
}

function separateRoutes(ctx, sources, targets, open, fixed) {
  const gap = Math.ceil(ARENA_RULES.minPassage / ctx.nav.cell);
  for (const s of sources) {
    const first = search(ctx, [s], open);
    let end = -1;
    for (const t of targets) if (first.dist[t] >= 0 && (end < 0 || first.dist[t] < first.dist[end])) end = t;
    if (end < 0) continue;
    const banned = new Int32Array(ctx.n).fill(-1);
    const queue = [];
    for (const i of routeCells(first.prev, end)) {
      if (fixed(i)) continue;
      banned[i] = 0;
      queue.push(i);
    }
    for (let head = 0; head < queue.length; head += 1) {
      const i = queue[head];
      if (banned[i] >= gap) continue;
      forNeighbours(ctx, i, (j) => {
        if (banned[j] >= 0 || fixed(j) || !open(ctx, j)) return;
        banned[j] = banned[i] + 1;
        queue.push(j);
      });
    }
    const second = search(ctx, sources, (c, i) => open(c, i) && banned[i] < 0);
    if (targets.some((t) => second.dist[t] >= 0)) return 2;
  }
  return 1;
}

function objectivesOf(ctx) {
  const m = ctx.compiled.markers;
  const list = m.beacon ? [{ name: "beacon", at: m.beacon }] : [];
  return [...list, ...m.objectives];
}

function fail(ctx, rule, place, detail) {
  return { arena: ctx.name, rule, place: [place[0], place[1]], detail };
}

function middle(ctx) {
  const nav = ctx.nav;
  return [nav.origin[0] + (nav.columns * nav.cell) / 2, nav.origin[1] + (nav.rows * nav.cell) / 2];
}

function reachRule(ctx) {
  const failures = [];
  for (const g of ctx.compiled.markers.gates) {
    const cell = navCellIndex(ctx.nav, g.at[0], g.at[1]);
    if (cell < 0 || !openNow(ctx, cell)) {
      failures.push(fail(ctx, "reach", g.at, `gate ${g.name} stands in a blocked cell`));
      continue;
    }
    const { dist } = search(ctx, [cell], openBreaching);
    for (const o of objectivesOf(ctx)) {
      const targets = cellsWithin(ctx, o.at, ARENA_RULES.objectiveRadius, openBreaching);
      if (!targets.some((t) => dist[t] >= 0)) {
        failures.push(fail(ctx, "reach", g.at, `gate ${g.name} has no route to ${o.name}`));
      }
    }
  }
  return failures;
}

function twoApproachesRule(ctx, measures) {
  const failures = [];
  const gates = ctx.compiled.markers.gates;
  const gateCells = gates.map((g) => navCellIndex(ctx.nav, g.at[0], g.at[1])).filter((i) => i >= 0);
  const end = ARENA_RULES.approachEnd;
  measures.approaches = {};
  for (const o of objectivesOf(ctx)) {
    const fixed = (i) => {
      const [x, y] = centre(ctx, i);
      const near = (p) => (x - p[0]) ** 2 + (y - p[1]) ** 2 <= end * end;
      return near(o.at) || gates.some((g) => near(g.at));
    };
    const targets = cellsWithin(ctx, o.at, ARENA_RULES.objectiveRadius, openBreaching);
    const routes = separateRoutes(ctx, gateCells, targets, openBreaching, fixed);
    measures.approaches[o.name] = routes >= 2;
    if (routes < 2) {
      failures.push(fail(ctx, "two-approaches", o.at, `${o.name} has no two approaches ${ARENA_RULES.minPassage} m apart beyond ${end} m of their ends`));
    }
  }
  return failures;
}

export function breachBand(level) {
  return ARENA_RULES.breachBands.find((b) => b.levels.includes(level)) ?? null;
}

function breachRule(ctx, measures) {
  const beacon = ctx.compiled.markers.beacon;
  if (!beacon) return [];
  const band = breachBand(ctx.spec.level);
  if (!band) return [fail(ctx, "breach-cost", beacon, `level ${ctx.spec.level} has no breach band`)];
  const nav = ctx.nav;
  const bi = navCellIndex(nav, beacon[0], beacon[1]);
  const btier = bi >= 0 ? nav.tier[bi] : 0;
  const cost = new Int32Array(ctx.n).fill(-1);
  const deque = [];
  for (const g of ctx.compiled.markers.gates) {
    const i = navCellIndex(nav, g.at[0], g.at[1]);
    if (i >= 0 && openNow(ctx, i) && cost[i] !== 0) {
      cost[i] = 0;
      deque.push(i);
    }
  }
  const settled = new Uint8Array(ctx.n);
  while (deque.length > 0) {
    const i = deque.shift();
    if (settled[i]) continue;
    settled[i] = 1;
    forNeighbours(ctx, i, (j) => {
      if (!openBreaching(ctx, j)) return;
      const step = nav.chunk[j] > 0 && nav.chunk[j] !== nav.chunk[i] ? 1 : 0;
      const c = cost[i] + step;
      if (cost[j] >= 0 && cost[j] <= c) return;
      cost[j] = c;
      if (step === 0) deque.unshift(j);
      else deque.push(j);
    });
  }
  let best = Infinity;
  let place = beacon;
  for (let i = 0; i < ctx.n; i += 1) {
    if (cost[i] < 0 || cost[i] >= best) continue;
    const [x, y] = centre(ctx, i);
    const total = cost[i] + lineCost(ctx, x, y, nav.tier[i], beacon[0], beacon[1], btier, false, true);
    if (total < best) {
      best = total;
      place = [x, y];
    }
  }
  measures.breach = Number.isFinite(best) ? best : null;
  measures.band = { min: band.min, max: band.max };
  if (best >= band.min && best <= band.max) return [];
  const what = Number.isFinite(best) ? `costs ${best} masonry chunk${best === 1 ? "" : "s"}` : "cannot be had by breaching masonry";
  return [fail(ctx, "breach-cost", place, `the cheapest line of fire on the beacon ${what}; level ${ctx.spec.level} needs ${band.min}–${band.max}`)];
}

function fairStartRule(ctx, measures) {
  const failures = [];
  const nav = ctx.nav;
  const start = ctx.compiled.markers.start;
  const si = navCellIndex(nav, start[0], start[1]);
  if (si < 0 || !openNow(ctx, si)) return [fail(ctx, "fair-start", start, "the start stands in a blocked cell")];
  const stier = nav.tier[si];
  const core = cellsWithin(ctx, start, ARENA_RULES.startExitCore, openNow);
  const radius = ARENA_RULES.startExitRadius;
  const outside = [];
  for (let i = 0; i < ctx.n; i += 1) {
    const [x, y] = centre(ctx, i);
    if ((x - start[0]) ** 2 + (y - start[1]) ** 2 > radius * radius && openNow(ctx, i)) outside.push(i);
  }
  const coreCells = new Uint8Array(ctx.n);
  for (const i of core) coreCells[i] = 1;
  const routes = separateRoutes(ctx, [si], outside, openNow, (i) => coreCells[i] === 1);
  measures.startExits = routes;
  if (routes < 2) failures.push(fail(ctx, "fair-start", start, `the start has one exit: no two routes ${ARENA_RULES.minPassage} m apart leave ${radius} m around it`));
  const watchers = [
    ...ctx.compiled.markers.gates.map((g) => ({ name: `gate ${g.name}`, at: g.at })),
    ...ctx.compiled.markers.perches.map((p, k) => ({ name: `perch ${k}`, at: p })),
  ];
  for (const w of watchers) {
    if (Math.hypot(w.at[0] - start[0], w.at[1] - start[1]) > FIRE.range) continue;
    const wi = navCellIndex(nav, w.at[0], w.at[1]);
    const wtier = wi >= 0 ? nav.tier[wi] : 0;
    if (!lineBlocked(ctx, w.at[0], w.at[1], wtier, start[0], start[1], stier, true)) {
      failures.push(fail(ctx, "fair-start", w.at, `${w.name} sees the start`));
    }
  }
  return failures;
}

export function gateArc(from, gates) {
  const bearings = gates.map((g) => Math.atan2(g.at[1] - from[1], g.at[0] - from[0]) / DEG).sort((a, b) => a - b);
  let gap = 0;
  for (let i = 0; i < bearings.length; i += 1) {
    const next = i + 1 < bearings.length ? bearings[i + 1] : bearings[0] + 360;
    gap = Math.max(gap, next - bearings[i]);
  }
  return 360 - gap;
}

function frontRule(ctx, measures) {
  const failures = [];
  const m = ctx.compiled.markers;
  const held = [
    { name: "start", at: m.start },
    ...(m.beacon ? [{ name: "beacon", at: m.beacon }] : []),
    ...ctx.spec.markers.objectives.filter((o) => !o.facing),
  ];
  measures.front = {};
  for (const p of held) {
    const arc = gateArc(p.at, m.gates);
    measures.front[p.name] = arc;
    if (arc > ARENA_RULES.frontArc) failures.push(fail(ctx, "front", p.at, `the gates surround the ${p.name} over ${arc.toFixed(0)}°; the limit is ${ARENA_RULES.frontArc}°`));
  }
  for (const p of [{ name: "start", at: m.start }, ...(m.beacon ? [{ name: "beacon", at: m.beacon }] : [])]) {
    for (const g of m.gates) {
      const d = Math.hypot(g.at[0] - p.at[0], g.at[1] - p.at[1]);
      if (d < ARENA_RULES.gateDistance) failures.push(fail(ctx, "front", g.at, `gate ${g.name} is ${d.toFixed(1)} m from the ${p.name}; it needs ${ARENA_RULES.gateDistance} m`));
    }
  }
  return failures;
}

function gateRoomRule(ctx) {
  const { radius, cells } = ARENA_RULES.gateRoom;
  const failures = [];
  for (const g of ctx.compiled.markers.gates) {
    const room = cellsWithin(ctx, g.at, radius, openNow).length;
    if (room < cells) failures.push(fail(ctx, "gate-room", g.at, `gate ${g.name} opens on ${room} cells within ${radius} m; a squad needs ${cells}`));
  }
  return failures;
}

function openGroundRule(ctx, measures) {
  const outline = ctx.compiled.outline;
  const waters = ctx.spec.terrain.filter((t) => t.terrain === "water" || t.terrain === "ravine").map((t) => t.shape);
  let inside = 0;
  let land = 0;
  let open = 0;
  for (let i = 0; i < ctx.n; i += 1) {
    const [x, y] = centre(ctx, i);
    if (!pointInPolygon(outline, x, y)) continue;
    inside += 1;
    if (openNow(ctx, i)) {
      land += 1;
      open += 1;
    } else if (!waters.some((w) => pointInShape(w, x, y))) land += 1;
  }
  const share = land > 0 ? open / land : 0;
  measures.ground = { inside, land, open, share };
  const failures = [];
  if (inside < ARENA_RULES.ground.cells) failures.push(fail(ctx, "open-ground", middle(ctx), `the arena holds ${inside} cells; it needs ${ARENA_RULES.ground.cells}`));
  if (share < ARENA_RULES.ground.open) failures.push(fail(ctx, "open-ground", middle(ctx), `${(share * 100).toFixed(1)} % of the land can be driven on; it needs ${ARENA_RULES.ground.open * 100} %`));
  return failures;
}

export function mirrorShares(nav) {
  const { columns, rows, blocked } = nav;
  const pair = (mirror) => {
    let both = 0;
    let either = 0;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < columns; c += 1) {
        const a = blocked[r * columns + c];
        const b = blocked[mirror(r, c)];
        if (a && b) both += 1;
        if (a || b) either += 1;
      }
    }
    return either > 0 ? both / either : 0;
  };
  return { leftRight: pair((r, c) => r * columns + (columns - 1 - c)), topBottom: pair((r, c) => (rows - 1 - r) * columns + c) };
}

function asymmetryRule(ctx, measures) {
  const shares = mirrorShares(ctx.nav);
  measures.mirror = shares;
  if (ARENA_RULES.mirrorExemptLevels.includes(ctx.spec.level)) return [];
  const failures = [];
  for (const [axis, share] of [["left–right", shares.leftRight], ["top–bottom", shares.topBottom]]) {
    if (share > ARENA_RULES.mirrorLimit) {
      failures.push(fail(ctx, "asymmetry", middle(ctx), `${(share * 100).toFixed(1)} % of the blocked cells match their ${axis} mirror cell; the limit is ${ARENA_RULES.mirrorLimit * 100} %`));
    }
  }
  return failures;
}

function identityRule(ctx) {
  const failures = [];
  const spec = ctx.spec;
  for (const key of ["landmark", "tacticalIdea"]) {
    if (typeof spec[key] !== "string" || spec[key].trim() === "") failures.push(fail(ctx, "identity", middle(ctx), `no ${key} declared`));
  }
  if (!ARENA_RULES.bossLevels.includes(spec.level)) return failures;
  const boss = spec.boss;
  if (!boss) return [...failures, fail(ctx, "identity", middle(ctx), `boss stage ${spec.level} declares no boss gate and duel floor`)];
  if (!ctx.compiled.markers.gates.some((g) => g.name === boss.gate)) {
    failures.push(fail(ctx, "identity", middle(ctx), `boss gate ${boss.gate} is not a gate of the arena`));
  }
  const floor = boss.floor?.circle;
  if (!floor || 2 * floor[2] < ARENA_RULES.duelFloor) {
    failures.push(fail(ctx, "identity", floor ?? middle(ctx), `the duel floor is narrower than ${ARENA_RULES.duelFloor} m`));
    return failures;
  }
  for (let i = 0; i < ctx.n; i += 1) {
    const [x, y] = centre(ctx, i);
    if ((x - floor[0]) ** 2 + (y - floor[1]) ** 2 <= floor[2] * floor[2] && !openNow(ctx, i)) {
      failures.push(fail(ctx, "identity", [x, y], "the duel floor is not open here"));
      break;
    }
  }
  return failures;
}

function noPocketRule(ctx) {
  const start = ctx.compiled.markers.start;
  const { dist } = search(ctx, [navCellIndex(ctx.nav, start[0], start[1])], openNow);
  let first = -1;
  let count = 0;
  for (let i = 0; i < ctx.n; i += 1) {
    if (openNow(ctx, i) && dist[i] < 0) {
      if (first < 0) first = i;
      count += 1;
    }
  }
  if (count === 0) return [];
  return [fail(ctx, "no-pocket", centre(ctx, first), `${count} walkable cell${count === 1 ? "" : "s"} cannot reach the start`)];
}

function routeCells(prev, end) {
  const out = [];
  for (let i = end; i >= 0; i = prev[i]) out.push(i);
  return out;
}

function widthRule(ctx, measures) {
  const m = ctx.compiled.markers;
  const half = ARENA_RULES.minPassage / 2;
  const wide = (c, i) => openNow(c, i) && c.nav.clearance[i] >= half;
  const pairs = [];
  const points = [
    ...m.gates.map((g) => ({ name: `gate ${g.name}`, at: g.at })),
    ...m.perches.map((p, k) => ({ name: `perch ${k}`, at: p })),
    ...m.supply.map((p, k) => ({ name: `supply ${k}`, at: p })),
    ...m.objectives,
  ];
  for (const p of points) pairs.push([{ name: "start", at: m.start }, p]);
  for (const g of m.gates) for (const o of m.objectives) pairs.push([{ name: `gate ${g.name}`, at: g.at }, o]);
  const failures = [];
  let narrowest = Infinity;
  for (const [a, b] of pairs) {
    const ai = navCellIndex(ctx.nav, a.at[0], a.at[1]);
    const bi = navCellIndex(ctx.nav, b.at[0], b.at[1]);
    if (ai < 0 || bi < 0 || search(ctx, [ai], openNow).dist[bi] < 0) continue;
    const fromA = search(ctx, [ai], wide);
    if (fromA.dist[bi] >= 0) {
      for (const i of routeCells(fromA.prev, bi)) narrowest = Math.min(narrowest, ctx.nav.clearance[i]);
      continue;
    }
    const fromB = search(ctx, [bi], wide);
    let pinch = fromA.dist[ai] < 0 ? ai : bi;
    if (fromA.dist[ai] >= 0 && fromB.dist[bi] >= 0) {
      const sources = [];
      for (let i = 0; i < ctx.n; i += 1) if (fromA.dist[i] >= 0) sources.push(i);
      const bridge = search(ctx, sources, openNow);
      let end = -1;
      for (let i = 0; i < ctx.n; i += 1) {
        if (fromB.dist[i] >= 0 && bridge.dist[i] >= 0 && (end < 0 || bridge.dist[i] < bridge.dist[end])) end = i;
      }
      for (const i of routeCells(bridge.prev, end)) if (ctx.nav.clearance[i] < ctx.nav.clearance[pinch] || pinch === bi) pinch = i;
    }
    failures.push(fail(ctx, "width", centre(ctx, pinch), `the route from ${a.name} to ${b.name} narrows to ${(2 * ctx.nav.clearance[pinch]).toFixed(2)} m`));
  }
  measures.narrowestRoute = Number.isFinite(narrowest) ? 2 * narrowest : null;
  return failures;
}

function plateauRamps(ctx, p) {
  const shape = ctx.compiled.tiers[p].shape;
  const tier = ctx.compiled.tiers[p].tier;
  return ctx.compiled.ramps.filter((r) => {
    const up = r.to > r.from;
    if (Math.max(r.from, r.to) !== tier) return false;
    const [h0, h1] = up ? [r.polygon[2], r.polygon[3]] : [r.polygon[0], r.polygon[1]];
    const s = up ? 0.05 : -0.05;
    return pointInShape(shape, (h0[0] + h1[0]) / 2 + r.axis[0] * s, (h0[1] + h1[1]) / 2 + r.axis[1] * s);
  });
}

function highGroundRule(ctx, measures) {
  const failures = [];
  const nav = ctx.nav;
  measures.ramps = [];
  ctx.compiled.tiers.forEach((region, p) => {
    const ramps = plateauRamps(ctx, p);
    measures.ramps.push(ramps.length);
    const shape = region.shape;
    const pts = shape.polygon;
    const mid = pts.reduce((s, q) => [s[0] + q[0] / pts.length, s[1] + q[1] / pts.length], [0, 0]);
    if (ramps.length >= 2) return;
    if (ramps.length === 0) {
      failures.push(fail(ctx, "high-ground", mid, `the tier ${region.tier} region has no ramp`));
      return;
    }
    const r = ramps[0];
    const up = r.to > r.from;
    const [l0, l1] = up ? [r.polygon[0], r.polygon[1]] : [r.polygon[2], r.polygon[3]];
    const foot = [(l0[0] + l1[0]) / 2, (l0[1] + l1[1]) / 2];
    const viewers = [];
    for (let i = 0; i < ctx.n; i += 1) {
      const [x, y] = centre(ctx, i);
      const c = i % nav.columns;
      const row = (i - c) / nav.columns;
      if (c % 2 || row % 2) continue;
      if (openNow(ctx, i) && nav.tier[i] === region.tier && nav.ramp[i] === 0 && pointInShape(shape, x, y)) viewers.push(i);
    }
    const end = ARENA_RULES.hiddenApproachEnd;
    const seen = new Int8Array(ctx.n).fill(-1);
    const ends = [foot, ...ctx.compiled.markers.gates.map((g) => g.at)];
    const hidden = (c, i) => {
      if (!openNow(c, i)) return false;
      const [x, y] = centre(c, i);
      if (ends.some((e) => (x - e[0]) ** 2 + (y - e[1]) ** 2 <= end * end)) return true;
      if (seen[i] < 0) {
        seen[i] = 1;
        for (const v of viewers) {
          const [vx, vy] = centre(c, v);
          if (!lineBlocked(c, vx, vy, region.tier, x, y, nav.tier[i], true)) {
            seen[i] = 0;
            break;
          }
        }
      }
      return seen[i] === 1;
    };
    const gates = ctx.compiled.markers.gates.map((g) => navCellIndex(nav, g.at[0], g.at[1]));
    const { dist } = search(ctx, gates, hidden);
    const footCells = cellsWithin(ctx, foot, end, openNow).filter((i) => nav.tier[i] === Math.min(r.from, r.to));
    if (!footCells.some((i) => dist[i] >= 0)) {
      failures.push(fail(ctx, "high-ground", foot, `the tier ${region.tier} region has one ramp and every approach to its foot is seen from it`));
    }
  });
  return failures;
}

function wallSegments(spec) {
  const segs = [];
  for (const s of spec.solids) {
    if (s.solid !== "wall") continue;
    if (s.path.arc) {
      const [cx, cy, r, from, to] = s.path.arc;
      const steps = Math.max(1, Math.ceil(Math.abs(to - from)));
      for (let k = 0; k < steps; k += 1) {
        const a0 = (from + ((to - from) * k) / steps) * DEG;
        const a1 = (from + ((to - from) * (k + 1)) / steps) * DEG;
        segs.push([[cx + Math.cos(a0) * r, cy + Math.sin(a0) * r], [cx + Math.cos(a1) * r, cy + Math.sin(a1) * r]]);
      }
    } else {
      const pts = s.path.polyline;
      for (let k = 1; k < pts.length; k += 1) segs.push([pts[k - 1], pts[k]]);
    }
  }
  return segs;
}

function offAxis(dx, dy) {
  const a = (Math.atan2(Math.abs(dy), Math.abs(dx)) / DEG) % 90;
  return Math.min(a, 90 - a);
}

function notAGridRule(ctx, measures) {
  const failures = [];
  let total = 0;
  let axial = 0;
  let worst = null;
  for (const [a, b] of wallSegments(ctx.spec)) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy);
    total += l;
    if (offAxis(dx, dy) <= ARENA_RULES.axisTolerance) {
      axial += l;
      if (!worst || l > worst.l) worst = { l, at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
    }
  }
  const share = total > 0 ? axial / total : 0;
  measures.axisShare = share;
  if (share > ARENA_RULES.axisShareLimit) {
    failures.push(fail(ctx, "not-a-grid", worst.at, `${(share * 100).toFixed(1)} % of the wall length lies within ${ARENA_RULES.axisTolerance}° of an axis`));
  }
  if (!ctx.spec.solids.some((s) => s.solid === "wall" && s.path.arc)) {
    failures.push(fail(ctx, "not-a-grid", middle(ctx), "the arena has no curved wall run"));
  }
  const sight = diagonalSightline(ctx);
  measures.diagonalSightline = sight;
  if (!sight) failures.push(fail(ctx, "not-a-grid", middle(ctx), `no diagonal sightline of ${ARENA_RULES.diagonalSightline} m`));
  return failures;
}

function diagonalSightline(ctx) {
  const nav = ctx.nav;
  const length = ARENA_RULES.diagonalSightline;
  const dirs = [];
  for (let a = ARENA_RULES.diagonalOffAxis; a <= 90 - ARENA_RULES.diagonalOffAxis; a += 5) {
    dirs.push([Math.cos(a * DEG), Math.sin(a * DEG)], [-Math.cos(a * DEG), Math.sin(a * DEG)]);
  }
  for (let i = 0; i < ctx.n; i += 1) {
    if (!openNow(ctx, i)) continue;
    const [x, y] = centre(ctx, i);
    for (const [dx, dy] of dirs) {
      const ex = x + dx * length;
      const ey = y + dy * length;
      const j = navCellIndex(nav, ex, ey);
      if (j < 0 || !openNow(ctx, j)) continue;
      if (!lineBlocked(ctx, x, y, nav.tier[i], ex, ey, nav.tier[j], true)) return { from: [x, y], to: [ex, ey] };
    }
  }
  return null;
}

function budgetRule(ctx) {
  const failures = [];
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) {
    const value = ctx.compiled.budget[key];
    if (value > limit) failures.push(fail(ctx, "budget", middle(ctx), `${key} ${value} exceeds ${limit}`));
  }
  return failures;
}

const RULES = Object.freeze({
  reach: reachRule,
  "two-approaches": twoApproachesRule,
  "breach-cost": breachRule,
  "fair-start": fairStartRule,
  front: frontRule,
  "gate-room": gateRoomRule,
  "open-ground": openGroundRule,
  asymmetry: asymmetryRule,
  identity: identityRule,
  "no-pocket": noPocketRule,
  width: widthRule,
  "high-ground": highGroundRule,
  "not-a-grid": notAGridRule,
  budget: budgetRule,
});

export function evaluateArena(spec, { allow = ARENA_ALLOW, only = ARENA_RULE_NAMES } = {}) {
  const ctx = context(spec);
  const measures = {};
  const failures = [];
  for (const rule of only) {
    if (allow.some((a) => a.arena === spec.name && a.rule === rule)) continue;
    failures.push(...RULES[rule](ctx, measures));
  }
  return { arena: spec.name, level: spec.level, revision: ctx.compiled.revision, measures, failures };
}

export function arenaFailures(spec, options) {
  return evaluateArena(spec, options).failures;
}
