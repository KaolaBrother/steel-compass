import { navCellCentre, navCellIndex } from "../arena/compile.mjs";
import { circleContact, queryCircle } from "../geom.mjs";
import { spinAt } from "../kinematics.mjs";
import { fieldDirection, fieldFor, findPath } from "../nav.mjs";
import { DRIVE, HULLS, NAV_COST, STALL, STEERING, TANK } from "../tuning.mjs";

const DEG = Math.PI / 180;
const FEELER_COS = Math.cos(STEERING.feelerAngle * DEG);
const FEELER_SIN = Math.sin(STEERING.feelerAngle * DEG);
const TURN_COS = Math.cos(STALL.reverseTurn * DEG);
const TURN_SIN = Math.sin(STALL.reverseTurn * DEG);
const BRAKE_COS = Math.cos(STEERING.brakeCone * DEG);
const FACE_COS = Math.cos(STEERING.faceCone * DEG);
const EPS = 1e-9;
const LETHAL = Math.min(NAV_COST.molten, NAV_COST.danger);

const contact = { nx: 0, ny: 0 };
const route = { x: 0, y: 0 };

export const ROUTE_NONE = -1;
export const ROUTE_ARRIVED = 0;
export const ROUTE_OK = 1;
const list = [];

export function createNavigator() {
  return {
    path: null,
    index: 0,
    goalX: 0,
    goalY: 0,
    plannedAt: -Infinity,
    avoid: [],
    held: [],
    avoidUntil: -Infinity,
    stall: createStall(),
    replans: 0,
    wants: false,
  };
}

export function createStall() {
  return { ax: 0, ay: 0, at: null, level: 0, rungAt: -Infinity, reverseUntil: -Infinity, reversing: false, count: 0 };
}

export function findPathAvoiding(planner, from, to, avoid, { breach = false, held = [] } = {}) {
  const cost = planner.nav.cost;
  const cells = [...avoid, ...held];
  const saved = cells.map((i) => cost[i]);
  for (const i of avoid) if (cost[i] < Infinity) cost[i] += STALL.penalty;
  for (const i of held) cost[i] = Infinity;
  try {
    return findPath(planner, from, to, { breach });
  } finally {
    for (let k = cells.length - 1; k >= 0; k -= 1) cost[cells[k]] = saved[k];
  }
}

export function heldCellsNear(planner, tank, tanks = []) {
  const reach = 2 * TANK.radius + STEERING.brakeGap + STALL.avoidRadius;
  const out = [];
  for (const other of tanks) {
    if (other === tank || other.strongpoint !== true) continue;
    const dx = other.x - tank.x;
    const dy = other.y - tank.y;
    if (dx * dx + dy * dy > reach * reach) continue;
    for (const k of cellsAround(planner.nav, other.x, other.y, 2 * TANK.radius)) out.push(k);
  }
  return out;
}

function cellsAround(nav, x, y, r) {
  const out = [];
  const c0 = Math.floor((x - r - nav.origin[0]) / nav.cell);
  const c1 = Math.floor((x + r - nav.origin[0]) / nav.cell);
  const r0 = Math.floor((y - r - nav.origin[1]) / nav.cell);
  const r1 = Math.floor((y + r - nav.origin[1]) / nav.cell);
  for (let row = r0; row <= r1; row += 1) {
    for (let col = c0; col <= c1; col += 1) {
      if (col < 0 || row < 0 || col >= nav.columns || row >= nav.rows) continue;
      const cx = nav.origin[0] + (col + 0.5) * nav.cell - x;
      const cy = nav.origin[1] + (row + 0.5) * nav.cell - y;
      if (cx * cx + cy * cy <= r * r) out.push(row * nav.columns + col);
    }
  }
  return out;
}

export function avoidCellsNear(planner, tank, tanks = []) {
  const nav = planner.nav;
  const cells = cellsAround(nav, tank.x, tank.y, STALL.avoidRadius);
  const ahead = navCellIndex(nav, tank.x + tank.fx * STEERING.waypointReach, tank.y + tank.fy * STEERING.waypointReach);
  if (ahead >= 0) cells.push(ahead);
  const reach = 2 * TANK.radius + STEERING.brakeGap + STALL.avoidRadius;
  for (const other of tanks) {
    if (other === tank || !(other.sp > 0)) continue;
    const dx = other.x - tank.x;
    const dy = other.y - tank.y;
    if (dx * dx + dy * dy > reach * reach) continue;
    for (const k of cellsAround(nav, other.x, other.y, TANK.radius + STALL.avoidRadius)) cells.push(k);
  }
  return [...new Set(cells)];
}

function followPath(navigator, tank, out) {
  const points = navigator.path.points;
  const reach2 = STEERING.waypointReach * STEERING.waypointReach;
  while (navigator.index < points.length - 1) {
    const [px, py] = points[navigator.index];
    const dx = px - tank.x;
    const dy = py - tank.y;
    if (dx * dx + dy * dy > reach2) break;
    navigator.index += 1;
  }
  const [px, py] = points[navigator.index];
  const dx = px - tank.x;
  const dy = py - tank.y;
  const l = Math.sqrt(dx * dx + dy * dy);
  if (l < EPS || (navigator.index === points.length - 1 && l <= STEERING.waypointReach)) return ROUTE_ARRIVED;
  out.x = dx / l;
  out.y = dy / l;
  return ROUTE_OK;
}

export function routeDirection(planner, navigator, tank, goal, time, step, out) {
  const [gx, gy] = goal.at;
  const ex = gx - tank.x;
  const ey = gy - tank.y;
  const radius = goal.radius ?? 0;
  if (ex * ex + ey * ey <= radius * radius) return ROUTE_ARRIVED;
  const avoiding = time < navigator.avoidUntil;
  if (goal.key && !avoiding) {
    navigator.path = null;
    const field = fieldFor(planner, goal.key, goal.at, step, { radius, breach: goal.breach ?? false });
    if (fieldDirection(planner, field, tank.x, tank.y, out)) return ROUTE_OK;
    const i = navCellIndex(planner.nav, tank.x, tank.y);
    return i >= 0 && field.dist[i] === 0 ? ROUTE_ARRIVED : ROUTE_NONE;
  }
  const shift = (gx - navigator.goalX) * (gx - navigator.goalX) + (gy - navigator.goalY) * (gy - navigator.goalY);
  const stale =
    navigator.path === null ||
    navigator.path.revision !== planner.revision ||
    time - navigator.plannedAt >= STEERING.replan - EPS ||
    shift > STEERING.goalShift * STEERING.goalShift;
  if (stale) {
    const avoid = avoiding ? navigator.avoid : [];
    const held = avoiding ? navigator.held : [];
    const extra = goal.avoid ?? [];
    navigator.path = findPathAvoiding(planner, [tank.x, tank.y], goal.at, extra.length > 0 ? [...avoid, ...extra] : avoid, {
      breach: goal.breach ?? false,
      held,
    });
    navigator.index = 1;
    navigator.goalX = gx;
    navigator.goalY = gy;
    navigator.plannedAt = time;
    navigator.replans += 1;
  }
  if (!navigator.path) return ROUTE_NONE;
  if (navigator.path.points.length < 2) return ROUTE_ARRIVED;
  if (navigator.index >= navigator.path.points.length) navigator.index = navigator.path.points.length - 1;
  return followPath(navigator, tank, out);
}

function feel(world, tank, dx, dy, acc) {
  const bit = 1 << tank.tier;
  const r = STEERING.feelerProbe;
  for (const share of [0.5, 1]) {
    const px = tank.x + dx * STEERING.feelerLength * share;
    const py = tank.y + dy * STEERING.feelerLength * share;
    queryCircle(world.hash, px, py, r, list);
    for (let k = 0; k < list.length; k += 1) {
      const i = list[k];
      if ((world.masks[i] & bit) === 0) continue;
      const depth = circleContact(contact, world.shapes[i], px, py, r);
      if (depth <= 0) continue;
      const w = (STEERING.feelerWeight * depth * (1.5 - share)) / r;
      acc.x += contact.nx * w;
      acc.y += contact.ny * w;
    }
  }
}

export function steer(world, tank, tanks, dir, out) {
  const acc = { x: 0, y: 0 };
  const R = STEERING.separation;
  for (const other of tanks) {
    if (other === tank || !(other.sp > 0)) continue;
    const dx = tank.x - other.x;
    const dy = tank.y - other.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= R * R) continue;
    const d = Math.sqrt(d2);
    if (d < EPS) {
      acc.x += tank.id < other.id ? -dir.y : dir.y;
      acc.y += tank.id < other.id ? dir.x : -dir.x;
      continue;
    }
    const w = STEERING.separationWeight * (1 - d / R);
    acc.x += (dx / d) * w;
    acc.y += (dy / d) * w;
  }
  feel(world, tank, dir.x, dir.y, acc);
  feel(world, tank, dir.x * FEELER_COS - dir.y * FEELER_SIN, dir.x * FEELER_SIN + dir.y * FEELER_COS, acc);
  feel(world, tank, dir.x * FEELER_COS + dir.y * FEELER_SIN, -dir.x * FEELER_SIN + dir.y * FEELER_COS, acc);
  const back = acc.x * dir.x + acc.y * dir.y;
  if (back < 0) {
    acc.x -= back * dir.x;
    acc.y -= back * dir.y;
  }
  const a = Math.sqrt(acc.x * acc.x + acc.y * acc.y);
  const k = a > STEERING.deflectMax ? STEERING.deflectMax / a : 1;
  const vx = dir.x + acc.x * k;
  const vy = dir.y + acc.y * k;
  const l = Math.sqrt(vx * vx + vy * vy);
  out.x = l < EPS ? dir.x : vx / l;
  out.y = l < EPS ? dir.y : vy / l;
  return brake(tank, tanks, out.x, out.y);
}

export function blockedAhead(tank, tanks) {
  for (const other of tanks) {
    if (other === tank || !(other.sp > 0)) continue;
    const dx = other.x - tank.x;
    const dy = other.y - tank.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < EPS || d >= 2 * TANK.radius + STEERING.brakeGap) continue;
    if ((dx * tank.fx + dy * tank.fy) / d >= BRAKE_COS) return true;
  }
  return false;
}

export function brake(tank, tanks, ux, uy) {
  let throttle = 1;
  const speed = Math.sqrt(tank.vx * tank.vx + tank.vy * tank.vy);
  const vx = speed > EPS ? tank.vx / speed : 0;
  const vy = speed > EPS ? tank.vy / speed : 0;
  for (const other of tanks) {
    if (other === tank || !(other.sp > 0)) continue;
    const dx = other.x - tank.x;
    const dy = other.y - tank.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < EPS || d >= 2 * TANK.radius + STEERING.brakeGap) continue;
    const cu = (dx * ux + dy * uy) / d;
    const cv = (dx * vx + dy * vy) / d;
    const c = cu > cv ? cu : cv;
    let room = 1;
    if (c >= BRAKE_COS) room = (d - 2 * TANK.radius) / STEERING.brakeGap;
    else if (c > 0) room = 1 - (c / BRAKE_COS) * (1 - (d - 2 * TANK.radius) / STEERING.brakeGap);
    if (room < throttle) throttle = room < 0 ? 0 : room;
  }
  if (throttle >= STEERING.brakeFloor) return throttle;
  return tank.fx * ux + tank.fy * uy < FACE_COS ? STEERING.brakeFloor : 0;
}

export function hazardEscape(planner, tank) {
  const nav = planner.nav;
  const start = navCellIndex(nav, tank.x, tank.y);
  if (start < 0 || nav.blocked[start] !== 0 || !(nav.cost[start] >= LETHAL && nav.cost[start] < Infinity)) return null;
  const seen = new Set([start]);
  const queue = [start];
  for (let head = 0; head < queue.length && head < STEERING.escapeCells; head += 1) {
    const i = queue[head];
    if (nav.blocked[i] === 0 && nav.cost[i] < LETHAL) {
      const [x, y] = navCellCentre(nav, i);
      return { at: [x, y], radius: nav.cell / 2 };
    }
    const c = i % nav.columns;
    const r = (i - c) / nav.columns;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const cc = c + dc;
      const rr = r + dr;
      if (cc < 0 || rr < 0 || cc >= nav.columns || rr >= nav.rows) continue;
      const j = rr * nav.columns + cc;
      if (seen.has(j) || nav.blocked[j] !== 0) continue;
      seen.add(j);
      queue.push(j);
    }
  }
  return null;
}

export function againstSpin(world, tank, dir, throttle = 1) {
  const s = spinAt(world, tank.x, tank.y);
  if (!s) return false;
  const speed = (HULLS[tank.hull]?.topSpeed ?? 0) * (tank.mods?.speed ?? 1) * (throttle > 0 ? throttle : 1);
  const cx = -s.rate * (tank.y - s.y);
  const cy = s.rate * (tank.x - s.x);
  const vx = dir.x * speed - cx;
  const vy = dir.y * speed - cy;
  const l = Math.sqrt(vx * vx + vy * vy);
  if (l < EPS) return false;
  dir.x = vx / l;
  dir.y = vy / l;
  return true;
}

export function toMove(x, y, throttle = 1) {
  const t = throttle > 1 ? 1 : throttle < 0 ? 0 : throttle;
  return { x: Math.round(x * DRIVE.axisMax * t), y: Math.round(y * DRIVE.axisMax * t) };
}

export function trackStall(stall, tank, wants, time, events) {
  if (!wants || stall.at === null) {
    stall.ax = tank.x;
    stall.ay = tank.y;
    stall.at = time;
    if (!wants) stall.level = 0;
    return 0;
  }
  if (time < stall.reverseUntil - EPS) return 2;
  if (stall.reversing) {
    stall.reversing = false;
    stall.ax = tank.x;
    stall.ay = tank.y;
    stall.at = time;
    return 0;
  }
  const dx = tank.x - stall.ax;
  const dy = tank.y - stall.ay;
  if (dx * dx + dy * dy >= STALL.progress * STALL.progress) {
    stall.ax = tank.x;
    stall.ay = tank.y;
    stall.at = time;
    if (time - stall.rungAt >= STALL.window - EPS) stall.level = 0;
    return 0;
  }
  if (time - stall.at < (stall.level === 1 ? STALL.escalate : STALL.window) - EPS) return 0;
  stall.level += 1;
  stall.count += 1;
  stall.rungAt = time;
  stall.ax = tank.x;
  stall.ay = tank.y;
  stall.at = time;
  events?.push({ type: "enemy-stalled", id: tank.id, x: tank.x, y: tank.y, level: stall.level });
  if (stall.level >= 2) {
    stall.reverseUntil = time + STALL.reverse;
    stall.reversing = true;
    return 2;
  }
  return 1;
}

export function reverseMove(stall, tank) {
  const s = stall.level % 2 === 0 ? TURN_SIN : -TURN_SIN;
  const bx = -tank.fx;
  const by = -tank.fy;
  return toMove(bx * TURN_COS - by * s, bx * s + by * TURN_COS);
}

export function navigate(planner, world, navigator, tank, tanks, goal, time, step, events) {
  const state = trackStall(navigator.stall, tank, navigator.wants, time, events);
  if (state === 2) return reverseMove(navigator.stall, tank);
  if (state === 1) {
    navigator.avoid = avoidCellsNear(planner, tank, tanks);
    navigator.held = heldCellsNear(planner, tank, tanks);
    navigator.avoidUntil = time + STALL.avoidTime;
    navigator.path = null;
    if (blockedAhead(tank, tanks)) {
      navigator.stall.reverseUntil = time + STALL.reverse;
      navigator.stall.reversing = true;
      return reverseMove(navigator.stall, tank);
    }
  }
  if (goal === null || goal === undefined) {
    navigator.wants = false;
    return null;
  }
  const result = routeDirection(planner, navigator, tank, goal, time, step, route);
  navigator.wants = result === ROUTE_OK;
  if (result !== ROUTE_OK) return null;
  const out = { x: 0, y: 0 };
  const room = steer(world, tank, tanks, route, out);
  const throttle = Math.min(room, goal.throttle ?? 1);
  againstSpin(world, tank, out, throttle);
  return toMove(out.x, out.y, throttle);
}

export function faceMove(tank, dx, dy) {
  const l = Math.sqrt(dx * dx + dy * dy);
  if (l < EPS) return null;
  const x = dx / l;
  const y = dy / l;
  if (tank.fx * x + tank.fy * y >= FACE_COS) return null;
  return toMove(x, y, STEERING.faceThrottle);
}
