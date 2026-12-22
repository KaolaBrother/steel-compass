import { crucibleSegments, navCellIndex } from "./arena/compile.mjs";
import { circleContact, pointInPolygon, pointInShape, queryCircle } from "./geom.mjs";
import { createWorld, heightAt, rampAt, tierAt } from "./kinematics.mjs";
import { createPlanner, findPath } from "./nav.mjs";
import { onTrack } from "./rails.mjs";
import { SUPPORT } from "./tuning.mjs";

const TURNS = 32;
const contact = { nx: 0, ny: 0 };
const towers = new WeakMap();

function segmentDistance([ax, ay], [bx, by], x, y) {
  const ex = bx - ax;
  const ey = by - ay;
  const l2 = ex * ex + ey * ey;
  let t = l2 === 0 ? 0 : ((x - ax) * ex + (y - ay) * ey) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(ax + ex * t - x, ay + ey * t - y);
}

export function lineDistance(points, x, y) {
  let best = Infinity;
  for (let k = 1; k < points.length; k += 1) best = Math.min(best, segmentDistance(points[k - 1], points[k], x, y));
  return best;
}

export function homeOf(stage, markers) {
  const push = stage.phases.find((p) => p.objective.kind === "push");
  if (push) return push.objective.own.hq.at;
  return markers.beacon && stage.phases.some((p) => p.objective.kind === "defend") ? markers.beacon : markers.start;
}

function roadsOf(stage, compiled, home) {
  const planner = createPlanner(compiled);
  const { markers } = compiled;
  const roads = markers.convoy.length > 1 ? [markers.convoy] : [];
  for (const { objective } of stage.phases) {
    if (objective.path) roads.push(objective.path);
    for (const lane of objective.lanes ?? []) roads.push(lane.path);
  }
  for (const at of [...markers.gates.map((g) => g.at), markers.start]) {
    const path = findPath(planner, at, home);
    if (path !== null && path.points.length > 1) roads.push(path.points);
  }
  return roads;
}

function marksOf(stage, markers) {
  const marks = [markers.start, ...markers.supply, ...markers.perches, ...markers.gates.map((g) => g.at), ...markers.objectives.map((o) => o.at)];
  if (markers.beacon) marks.push(markers.beacon);
  if (markers.secondBeacon) marks.push(markers.secondBeacon);
  for (const { objective } of stage.phases) {
    for (const zone of objective.zones ?? []) marks.push(zone.at);
    for (const side of [objective.own, objective.foe]) if (side) marks.push(side.hq.at, ...side.barracks.map((b) => b.at));
  }
  return marks;
}

function propBlocks(prop, x, y, reach) {
  for (const at of [prop.at, prop.post]) if (at && Math.hypot(at[0] - x, at[1] - y) < reach + (at === prop.at ? prop.radius ?? 0 : 0)) return true;
  const segments = prop.sections ? prop.sections.map((s) => (Array.isArray(s) ? s : [s.a, s.b])) : prop.kind === "crucible" ? crucibleSegments(prop) : [];
  return segments.some(([a, b]) => segmentDistance(a, b, x, y) < reach + (prop.width ?? 0) / 2);
}

function openness(nav, x, y) {
  let free = 0;
  let all = 0;
  for (let dx = -3; dx <= 3; dx += 1) {
    for (let dy = -3; dy <= 3; dy += 1) {
      const i = navCellIndex(nav, x + dx * nav.cell, y + dy * nav.cell);
      all += 1;
      if (i >= 0 && nav.blocked[i] === 0) free += 1;
    }
  }
  return free / all;
}

function findTower(stage, compiled) {
  const T = SUPPORT.tower;
  const world = createWorld(compiled);
  const home = homeOf(stage, compiled.markers);
  const roads = roadsOf(stage, compiled, home);
  const marks = marksOf(stage, compiled.markers);
  const near = [];
  const fits = (x, y) => {
    if (!pointInPolygon(compiled.outline, x, y) || rampAt(world, x, y)) return false;
    const tier = tierAt(world, x, y);
    queryCircle(world.hash, x, y, T.foot, near);
    if (near.some((s) => circleContact(contact, world.shapes[s], x, y, T.foot) > 0)) return false;
    for (let k = 0; k < 8; k += 1) {
      const px = x + Math.cos((k * Math.PI) / 4) * T.foot;
      const py = y + Math.sin((k * Math.PI) / 4) * T.foot;
      if (tierAt(world, px, py) !== tier || rampAt(world, px, py) || compiled.water.some((w) => pointInShape(w.shape, px, py)) || compiled.cover.some((c) => pointInShape(c.shape, px, py))) return false;
    }
    if (marks.some((at) => Math.hypot(at[0] - x, at[1] - y) < T.clear)) return false;
    return !onTrack(compiled.props, x, y, T.foot) && !compiled.props.some((p) => propBlocks(p, x, y, T.foot + T.gap));
  };
  let best = null;
  for (let r = T.near; r <= T.far; r += 0.5) {
    for (let k = 0; k < TURNS; k += 1) {
      const a = (k * 2 * Math.PI) / TURNS;
      const x = home[0] + Math.cos(a) * r;
      const y = home[1] + Math.sin(a) * r;
      if (!fits(x, y)) continue;
      const road = Math.min(T.road, ...roads.map((points) => lineDistance(points, x, y)));
      const cost = Math.abs(r - T.ideal) * T.cost.range + openness(compiled.nav, x, y) * T.cost.open + (T.road - road) * T.cost.road + Math.abs(Math.sin(a)) * (y > home[1] ? T.cost.south : T.cost.north);
      if (best === null || cost < best.cost - 1e-9) best = { x, y, cost };
    }
  }
  const { x, y } = best ?? { x: home[0], y: home[1] };
  return Object.freeze({ x, y, h: heightAt(world, x, y) });
}

export function towerOf(stage, compiled) {
  if (!towers.has(stage)) towers.set(stage, findTower(stage, compiled));
  return towers.get(stage);
}
