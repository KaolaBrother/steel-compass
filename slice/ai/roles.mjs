import { navCellCentre, navCellIndex } from "../arena/compile.mjs";
import { createFireControl, stepEnemyGun } from "../fire-control.mjs";
import { pointInShape } from "../geom.mjs";
import { tierAt } from "../kinematics.mjs";
import { concealedAt, fieldNext, findPath, lineCost, lineOfFire, lineOfSight } from "../nav.mjs";
import { ARMOUR, FIRE, PERCEPTION, PROPS, ROLES, SPECIALISTS, STALL, STEERING, SUPPORT, TANK, TOKENS, UNITS, difficultyPace } from "../tuning.mjs";
import { createPerception, perceive, sightReady } from "./perception.mjs";
import { braceTurn, createNavigator, faceMove, hazardEscape, navigate, toMove } from "./steering.mjs";

export const ROLE_NAMES = Object.freeze(["assault", "hunter", "flanker", "sniper", "artillery", "bulwark", "sapper", "runner", "ghost", "twin", "aegis", "ram", "mender", "hauler", "commander", "transport", "launcher"]);

const DEG = Math.PI / 180;
const REAR_COS = Math.cos(ARMOUR.rearArc * DEG);
const EPS = 1e-9;

function ring(n) {
  const out = [];
  for (let k = 0; k < n; k += 1) out.push([Math.cos((2 * Math.PI * k) / n), Math.sin((2 * Math.PI * k) / n)]);
  return Object.freeze(out);
}

const SNIPER_RING = ring(ROLES.sniper.candidates);
const FLANK_TURNS = Object.freeze(
  ROLES.flanker.turns.flatMap((a) => (a === 0 ? [a] : [a, -a])).map((a) => Object.freeze([Math.cos(a * DEG), Math.sin(a * DEG)])),
);
const HIDE_RING = ring(ROLES.artillery.candidates);

export function rolesOf(unit) {
  const u = UNITS[unit];
  if (!u) throw new Error(`unknown unit ${unit}`);
  return u.roles;
}

export function roleOf(unit, pick = 0) {
  const roles = rolesOf(unit);
  if (roles.length === 0) throw new Error(`unit ${unit} has no role`);
  return roles[pick % roles.length];
}

export function tokenCap(level, difficulty = null) {
  const cap = level >= TOKENS.lateLevel ? TOKENS.lateCap : TOKENS.cap;
  const limit = difficultyPace(difficulty)?.tokens ?? null;
  return limit === null ? cap : Math.min(cap, limit);
}

export function createSquad(arena, planner, { level = 1, objective = null, intel = null, target = null, difficulty = null } = {}) {
  const squad = {
    target,
    arena,
    planner,
    world: planner.world,
    level,
    cap: tokenCap(level),
    tokens: new Map(),
    cooldown: new Map(),
    special: null,
    flankers: new Set(),
    objective: objective ?? arena.markers.beacon ?? arena.markers.objectives[0]?.at ?? arena.markers.start,
    known: intel ? { x: intel.x, y: intel.y, fx: intel.fx, fy: intel.fy, at: 0 } : null,
    hunting: false,
  };
  if (difficultyPace(difficulty)) {
    squad.difficulty = difficulty;
    squad.cap = tokenCap(level, difficulty);
  }
  return squad;
}

export function createBrain(tank, role, rng) {
  if (!ROLE_NAMES.includes(role)) throw new Error(`unknown role ${role}`);
  return {
    id: tank.id,
    role,
    rng,
    perception: createPerception(),
    navigator: createNavigator(),
    fc: createFireControl(),
    order: { target: null, point: null, face: null, fire: false, ready: false },
    special: null,
    shots: 0,
    spot: null,
    spotAt: null,
    roam: false,
    yieldAt: null,
    yieldUntil: -Infinity,
    settleUntil: -Infinity,
    flankAt: null,
    flankBan: null,
    flankBanUntil: -Infinity,
    engaged: false,
    goal: null,
  };
}

export function holdsToken(squad, id) {
  return squad.tokens.has(id);
}

export function requestToken(squad, id, time) {
  const until = squad.tokens.get(id);
  if (until !== undefined) {
    if (time < until - EPS) return true;
    releaseToken(squad, id, time);
    return false;
  }
  if ((squad.cooldown.get(id) ?? -Infinity) > time + EPS) return false;
  if (squad.tokens.size >= squad.cap) return false;
  squad.tokens.set(id, time + TOKENS.hold);
  return true;
}

export function releaseToken(squad, id, time) {
  if (!squad.tokens.delete(id)) return;
  squad.cooldown.set(id, time + TOKENS.cooldown * (difficultyPace(squad.difficulty)?.tokenCooldown ?? 1));
}

export function requestSpecial(squad, id, time) {
  if (squad.special && time < squad.special.until - EPS) return squad.special.id === id ? "held" : null;
  squad.special = { id, until: time + TOKENS.windup };
  return "started";
}

export function specialBusy(squad, time) {
  return squad.special !== null && time < squad.special.until - EPS;
}

function dist(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

export function inRearArc(victim, x, y) {
  const dx = x - victim.x;
  const dy = y - victim.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < EPS) return false;
  return -(dx * victim.fx + dy * victim.fy) / d >= REAR_COS;
}

function passableNear(planner, x, y, reach = 3) {
  const nav = planner.nav;
  const i = navCellIndex(nav, x, y);
  if (i >= 0 && nav.blocked[i] === 0) return [x, y];
  let best = null;
  let bestD = Infinity;
  const c0 = Math.floor((x - reach - nav.origin[0]) / nav.cell);
  const r0 = Math.floor((y - reach - nav.origin[1]) / nav.cell);
  const span = Math.ceil((2 * reach) / nav.cell);
  for (let r = r0; r <= r0 + span; r += 1) {
    for (let c = c0; c <= c0 + span; c += 1) {
      if (c < 0 || r < 0 || c >= nav.columns || r >= nav.rows) continue;
      const k = r * nav.columns + c;
      if (nav.blocked[k] !== 0) continue;
      const [cx, cy] = navCellCentre(nav, k);
      const d = (cx - x) * (cx - x) + (cy - y) * (cy - y);
      if (d < bestD) {
        bestD = d;
        best = [cx, cy];
      }
    }
  }
  return best;
}

function standable(planner, x, y) {
  const i = navCellIndex(planner.nav, x, y);
  return i >= 0 && planner.nav.blocked[i] === 0 && planner.nav.lane[i] === 0;
}

function onLane(planner, tank) {
  const i = navCellIndex(planner.nav, tank.x, tank.y);
  return i >= 0 && planner.nav.lane[i] !== 0;
}

function inReach(brain, d) {
  return d <= (brain.role === "sniper" ? FIRE.range : FIRE.engage);
}

function engage(squad, brain, tank, player, time) {
  const p = brain.perception;
  const order = brain.order;
  order.point = null;
  order.face = null;
  const near = p.sees && inReach(brain, dist(tank.x, tank.y, player.x, player.y));
  const decoy = squad.others ? decoyMark(squad, brain, tank, p.sees ? player : null) ?? (p.sees && !near ? otherMark(squad, brain, tank, squad.others) : null) : null;
  if (p.sees && decoy === null) {
    if (!near) releaseToken(squad, brain.id, time);
    const token = near && requestToken(squad, brain.id, time);
    order.target = player;
    order.fire = token;
    order.ready = token && sightReady(p, time);
    return;
  }
  releaseToken(squad, brain.id, time);
  const other = decoy ?? (squad.others ? otherMark(squad, brain, tank, squad.others) : null);
  order.target = other;
  order.fire = other !== null;
  order.ready = other !== null;
  if (other === null && p.known) order.point = [p.lastX, p.lastY];
}

function decoyMark(squad, brain, tank, player) {
  const reach = player === null ? 0 : dist(tank.x, tank.y, player.x, player.y) * SUPPORT.turret.draw;
  return otherMark(squad, brain, tank, squad.others.filter((t) => {
    const d = dist(tank.x, tank.y, t.x, t.y);
    return (t.fixed === true && d < reach) || (t.draw !== undefined && d <= t.draw);
  }));
}

function otherMark(squad, brain, tank, others) {
  let best = null;
  let bestD = Infinity;
  for (const t of others) {
    if (!(t.sp > 0) || t.invincible === Infinity) continue;
    const d = dist(tank.x, tank.y, t.x, t.y);
    if (d >= bestD || !inReach(brain, d) || !lineOfFire(squad.planner, tank.x, tank.y, tank.tier, t.x, t.y, t.tier)) continue;
    best = t;
    bestD = d;
  }
  return best;
}

function knownPoint(squad) {
  return squad.known ? [squad.known.x, squad.known.y] : squad.objective;
}

function huntGoal(squad, radius) {
  return { at: knownPoint(squad), key: "player", radius };
}

function contactLost(squad, time) {
  return squad.known !== null && time - squad.known.at > PERCEPTION.search + EPS;
}

function towardPlayer(tank, player) {
  return [player.x - tank.x, player.y - tank.y];
}

function breachChunk(squad, tank) {
  const planner = squad.planner;
  const field = planner.fields.get("objective");
  if (!field) return null;
  const nav = planner.nav;
  const i = navCellIndex(nav, tank.x, tank.y);
  if (i < 0) return null;
  let k = i;
  for (let n = 0; n < 3; n += 1) {
    const next = fieldNext(planner, field, k);
    if (next < 0) return null;
    if (nav.blocked[next] !== 0 && nav.chunk[next] > 0) {
      const chunk = squad.arena.chunks[nav.chunk[next] - 1];
      if (!planner.isActive(chunk.solid)) return null;
      return [(chunk.a[0] + chunk.b[0]) / 2, (chunk.a[1] + chunk.b[1]) / 2];
    }
    k = next;
  }
  return null;
}

function beaconAim(squad, brain, tank) {
  const b = squad.target;
  if (!b || !(b.sp > 0)) return null;
  const d = dist(tank.x, tank.y, b.x, b.y);
  if (!inReach(brain, d)) return null;
  if (lineOfFire(squad.planner, tank.x, tank.y, tank.tier, b.x, b.y, b.tier)) return { target: b, point: null };
  if (d > ROLES.assault.breach) return null;
  const chunk = chunkBetween(squad, tank, b);
  return chunk ? { target: null, point: chunk.point } : null;
}

function assault(squad, brain, tank, player, time, ctx) {
  if (contactLost(squad, time)) brain.roam = squad.target === null;
  else if (brain.perception.sees && inReach(brain, dist(tank.x, tank.y, player.x, player.y))) brain.roam = false;
  if (squad.hunting || brain.roam) {
    hunter(squad, brain, tank, player, time, ctx);
    return;
  }
  engage(squad, brain, tank, player, time);
  brain.goal = { at: squad.objective, key: "objective", radius: ROLES.assault.arrive, breach: true };
  const aim = brain.order.fire ? null : beaconAim(squad, brain, tank);
  if (aim) {
    const order = brain.order;
    order.target = aim.target;
    order.point = aim.point;
    order.fire = true;
    order.ready = true;
    if (breachChunk(squad, tank)) brain.goal = null;
    return;
  }
  const wall = breachChunk(squad, tank);
  if (!wall) return;
  brain.goal = null;
  brain.face = [wall[0] - tank.x, wall[1] - tank.y];
  if (!brain.perception.sees) {
    brain.order.point = wall;
    brain.order.fire = true;
    brain.order.ready = true;
  }
}

function escortPoint(squad, brains, tanks, tank, player) {
  let guard = null;
  let bestD = ROLES.hunter.escort;
  for (const b of brains) {
    if (b.role !== "bulwark" || !b.engaged) continue;
    const bt = tanks.find((t) => t.id === b.id);
    if (!bt || !(bt.sp > 0)) continue;
    const d = dist(tank.x, tank.y, bt.x, bt.y);
    if (d >= bestD) continue;
    guard = bt;
    bestD = d;
  }
  if (!guard) return null;
  const td = dist(guard.x, guard.y, player.x, player.y);
  if (td < EPS) return null;
  const ux = (guard.x - player.x) / td;
  const uy = (guard.y - player.y) / td;
  const clear = 2 * TANK.radius + STEERING.brakeGap;
  for (const off of ROLES.hunter.escortOffsets) {
    const x = guard.x + ux * ROLES.hunter.behindBulwark - uy * off;
    const y = guard.y + uy * ROLES.hunter.behindBulwark + ux * off;
    if (!standable(squad.planner, x, y)) continue;
    if (tanks.some((t) => t !== tank && t.sp > 0 && dist(t.x, t.y, x, y) < clear)) continue;
    return [x, y];
  }
  return null;
}

function hunter(squad, brain, tank, player, time, ctx) {
  engage(squad, brain, tank, player, time);
  const p = brain.perception;
  const escort = escortPoint(squad, ctx.brains, ctx.tanks, tank, player);
  if (escort) {
    brain.goal = { at: escort, radius: 1.5 };
    if (p.sees) brain.face = towardPlayer(tank, player);
    return;
  }
  if (p.sees && dist(tank.x, tank.y, player.x, player.y) <= ROLES.hunter.far) {
    brain.goal = null;
    brain.face = towardPlayer(tank, player);
    return;
  }
  brain.goal = huntGoal(squad, contactLost(squad, time) ? 0 : ROLES.hunter.near);
}

function bulwark(squad, brain, tank, player, time) {
  engage(squad, brain, tank, player, time);
  const p = brain.perception;
  brain.engaged = p.sees;
  if (p.sees) brain.face = towardPlayer(tank, player);
  if (p.sees && dist(tank.x, tank.y, player.x, player.y) <= ROLES.bulwark.hold && !onLane(squad.planner, tank)) {
    brain.goal = null;
    return;
  }
  brain.goal = huntGoal(squad, ROLES.bulwark.hold);
}

function flankPoint(squad, brain, tanks, time) {
  const k = squad.known;
  if (!k) return null;
  const ban = time < brain.flankBanUntil - EPS ? brain.flankBan : null;
  const planner = squad.planner;
  const world = squad.world;
  const kt = tierAt(world, k.x, k.y);
  const clear = 2 * TANK.radius + STEERING.brakeGap;
  for (const reach of ROLES.flanker.distances) {
    for (const [c, sn] of FLANK_TURNS) {
      const bx = -(k.fx * c - k.fy * sn);
      const by = -(k.fx * sn + k.fy * c);
      const x = k.x + bx * reach;
      const y = k.y + by * reach;
      if (!standable(planner, x, y)) continue;
      if (ban && dist(ban[0], ban[1], x, y) < ROLES.flanker.ban) continue;
      if (tanks.some((t) => t.id !== brain.id && t.sp > 0 && dist(t.x, t.y, x, y) < clear)) continue;
      if (!lineOfSight(planner, x, y, tierAt(world, x, y), k.x, k.y, kt)) continue;
      return [x, y];
    }
  }
  return null;
}

function avoidAround(planner, x, y, r) {
  const nav = planner.nav;
  const out = [];
  const c0 = Math.floor((x - r - nav.origin[0]) / nav.cell);
  const r0 = Math.floor((y - r - nav.origin[1]) / nav.cell);
  const span = Math.ceil((2 * r) / nav.cell);
  for (let row = r0; row <= r0 + span; row += 1) {
    for (let c = c0; c <= c0 + span; c += 1) {
      if (c < 0 || row < 0 || c >= nav.columns || row >= nav.rows) continue;
      const k = row * nav.columns + c;
      const [cx, cy] = navCellCentre(nav, k);
      if ((cx - x) * (cx - x) + (cy - y) * (cy - y) <= r * r) out.push(k);
    }
  }
  return out;
}

function flanker(squad, brain, tank, player, time, ctx) {
  engage(squad, brain, tank, player, time);
  const p = brain.perception;
  const behind = p.sees && inRearArc(player, tank.x, tank.y) && dist(tank.x, tank.y, player.x, player.y) <= ROLES.hunter.far;
  if (behind) {
    squad.flankers.delete(brain.id);
    brain.goal = null;
    brain.face = towardPlayer(tank, player);
    return;
  }
  if (brain.navigator.stall.level >= 1 && brain.flankAt) {
    brain.flankBan = brain.flankAt;
    brain.flankBanUntil = time + ROLES.flanker.banTime;
  }
  const point = flankPoint(squad, brain, ctx.tanks, time);
  brain.flankAt = point;
  const slot = squad.flankers.has(brain.id) || squad.flankers.size < ROLES.flanker.paths;
  if (!point || !slot) {
    squad.flankers.delete(brain.id);
    hunter(squad, brain, tank, player, time, ctx);
    return;
  }
  squad.flankers.add(brain.id);
  const k = squad.known;
  brain.goal = { at: point, radius: 1, avoid: avoidAround(squad.planner, k.x, k.y, ROLES.flanker.clear) };
}

function claimed(brains, brain, x, y) {
  const clear = 2 * TANK.radius + STEERING.brakeGap;
  return brains.some((b) => b !== brain && b.spot && dist(b.spot[0], b.spot[1], x, y) < clear);
}

function vantage(squad, brain, tank, from, radius, minMove, wantSight, brains = []) {
  const planner = squad.planner;
  const world = squad.world;
  const offset = Math.floor(brain.rng() * SNIPER_RING.length);
  const ringPts = wantSight ? SNIPER_RING : HIDE_RING;
  for (let n = 0; n < ringPts.length; n += 1) {
    const [ux, uy] = ringPts[(n + offset) % ringPts.length];
    const x = from[0] + ux * radius;
    const y = from[1] + uy * radius;
    if (!standable(planner, x, y)) continue;
    if (dist(x, y, tank.x, tank.y) < minMove || claimed(brains, brain, x, y)) continue;
    const ft = tierAt(world, from[0], from[1]);
    const seen = lineOfSight(planner, x, y, tierAt(world, x, y), from[0], from[1], ft);
    if (seen === wantSight) return [x, y];
  }
  return null;
}

function sniper(squad, brain, tank, player, time, ctx) {
  engage(squad, brain, tank, player, time);
  const R = ROLES.sniper;
  const waiting = brain.spot !== null && !brain.perception.known && dist(tank.x, tank.y, brain.spot[0], brain.spot[1]) <= 1;
  if (!waiting) brain.spotAt = null;
  else if (brain.spotAt === null) brain.spotAt = time;
  if (brain.shots >= R.shots || (waiting && time - brain.spotAt >= R.wait - EPS)) {
    brain.spot = vantage(squad, brain, tank, knownPoint(squad), R.ring, R.minMove, true, ctx.brains) ?? brain.spot;
    brain.spotAt = null;
    brain.shots = 0;
  }
  if (!brain.spot) {
    const perch = squad.arena.markers.perches
      .map((p) => passableNear(squad.planner, p[0], p[1]))
      .find((p) => p && !claimed(ctx.brains, brain, p[0], p[1]));
    brain.spot = perch ?? vantage(squad, brain, tank, knownPoint(squad), R.ring, 0, true, ctx.brains);
  }
  if (brain.perception.sees) brain.face = towardPlayer(tank, player);
  brain.goal = brain.spot ? { at: brain.spot, radius: 1 } : huntGoal(squad, ROLES.hunter.far);
}

function hides(squad, spot, k) {
  if (!spot) return false;
  const A = ROLES.artillery;
  const d = dist(spot[0], spot[1], k.x, k.y);
  if (d < A.minRange || d > A.maxRange) return false;
  const world = squad.world;
  return !lineOfSight(squad.planner, spot[0], spot[1], tierAt(world, spot[0], spot[1]), k.x, k.y, tierAt(world, k.x, k.y));
}

function lurk(squad, brain, tank, player, time, ctx) {
  const A = ROLES.artillery;
  const p = brain.perception;
  const order = brain.order;
  order.target = null;
  order.point = null;
  order.fire = false;
  order.ready = false;
  releaseToken(squad, brain.id, time);
  brain.special = null;
  const k = squad.known;
  const d = k ? dist(tank.x, tank.y, k.x, k.y) : Infinity;
  if (k) order.point = [k.x, k.y];
  if (p.sees && d < A.flee) {
    const away = A.fleeTo / Math.max(d, EPS);
    brain.goal = { at: passableNear(squad.planner, tank.x + (tank.x - k.x) * away, tank.y + (tank.y - k.y) * away, A.fleeTo) ?? squad.objective, radius: 1 };
    return false;
  }
  if (p.sees && !hides(squad, brain.spot, k)) {
    brain.spot = vantage(squad, brain, tank, [k.x, k.y], d < A.hide ? A.hide : Math.min(d, A.maxRange), 0, false, ctx.brains) ?? brain.spot;
  }
  const fresh = k && time - k.at <= PERCEPTION.memory + EPS;
  brain.goal = brain.spot && dist(tank.x, tank.y, brain.spot[0], brain.spot[1]) > 1 ? { at: brain.spot, radius: 1 } : null;
  if (!brain.goal && !p.sees && k && (!fresh || d > A.maxRange)) {
    brain.spot = null;
    brain.goal = huntGoal(squad, fresh ? A.maxRange - A.hide : A.minRange);
  }
  if (!brain.goal && k) brain.face = [k.x - tank.x, k.y - tank.y];
  if (!k) brain.goal = { at: squad.objective, key: "objective", radius: ROLES.assault.arrive };
  return fresh && d >= A.minRange && d <= A.maxRange;
}

function artillery(squad, brain, tank, player, time, ctx) {
  if (!lurk(squad, brain, tank, player, time, ctx) || brain.fc.reload !== 0) return;
  if (requestSpecial(squad, brain.id, time) !== "started") return;
  brain.special = { kind: "barrage", at: [squad.known.x, squad.known.y] };
  brain.fc.reload = ROLES.artillery.interval * (difficultyPace(squad.difficulty)?.reload ?? 1);
}

function launcher(squad, brain, tank, player, time, ctx) {
  lurk(squad, brain, tank, player, time, ctx);
  if (tank.readyAt !== undefined) brain.goal = null;
}

function segmentNearCapsule(ax, ay, bx, by, cap) {
  const [x0, y0, x1, y1, r] = cap;
  const steps = 8;
  let best = Infinity;
  for (let s = 0; s <= steps; s += 1) {
    const t = s / steps;
    const px = x0 + (x1 - x0) * t;
    const py = y0 + (y1 - y0) * t;
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let u = l2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / l2;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const ex = ax + dx * u - px;
    const ey = ay + dy * u - py;
    const d = Math.sqrt(ex * ex + ey * ey);
    if (d < best) best = d;
  }
  return best <= r;
}

export function sapperTarget(squad, tank, player) {
  const planner = squad.planner;
  const arena = squad.arena;
  let best = null;
  let bestD = Infinity;
  for (const prop of arena.props) {
    if (prop.kind !== "barrel") continue;
    if (!prop.solids.every((s) => planner.isActive(s))) continue;
    const [bx, by] = prop.at;
    const toPlayer = dist(bx, by, player.x, player.y);
    if (toPlayer > PROPS.barrel.blast) continue;
    if (dist(tank.x, tank.y, bx, by) > ROLES.sapper.range) continue;
    const own = new Set(prop.solids);
    const clear = lineCost(planner.sight, arena.cover, tank.x, tank.y, tank.tier, bx, by, tierAt(squad.world, bx, by), false, false, (k) => planner.isActive(k) && !own.has(k)) === 0;
    if (!clear || toPlayer >= bestD) continue;
    best = { kind: "barrel", id: prop.id, point: [bx, by] };
    bestD = toPlayer;
  }
  if (best) return best;
  if (dist(tank.x, tank.y, player.x, player.y) > ROLES.sapper.range) return null;
  return chunkBetween(squad, tank, player, bestD);
}

function chunkBetween(squad, tank, target, within = Infinity) {
  const planner = squad.planner;
  const arena = squad.arena;
  const cost = lineCost(planner.sight, arena.cover, tank.x, tank.y, tank.tier, target.x, target.y, target.tier, false, true, planner.isActive);
  if (!(cost > 0 && cost < Infinity)) return null;
  let best = null;
  let bestD = within;
  for (const chunk of arena.chunks) {
    if (!planner.isActive(chunk.solid)) continue;
    const shape = arena.solids[chunk.solid].shape.capsule;
    if (!segmentNearCapsule(tank.x, tank.y, target.x, target.y, shape)) continue;
    const cx = (chunk.a[0] + chunk.b[0]) / 2;
    const cy = (chunk.a[1] + chunk.b[1]) / 2;
    const d = dist(tank.x, tank.y, cx, cy);
    if (d < bestD) {
      best = { kind: "chunk", id: chunk.id, point: [cx, cy] };
      bestD = d;
    }
  }
  return best;
}

function sapper(squad, brain, tank, player, time) {
  engage(squad, brain, tank, player, time);
  const target = sapperTarget(squad, tank, player);
  brain.toy = target;
  if (target) {
    const order = brain.order;
    order.target = null;
    order.point = target.point;
    order.fire = true;
    order.ready = true;
    brain.goal = null;
    return;
  }
  brain.goal = huntGoal(squad, ROLES.hunter.near);
}

function settle(squad, brain, tank, player, time) {
  const goal = brain.goal;
  if (!goal || goal.key !== "player" || !brain.perception.sees || onLane(squad.planner, tank)) {
    brain.settleUntil = -Infinity;
    return;
  }
  if (time >= brain.settleUntil - EPS && brain.navigator.stall.level < 1) return;
  if (time >= brain.settleUntil - EPS) brain.settleUntil = time + STALL.settle;
  brain.goal = null;
  brain.face = towardPlayer(tank, player);
}

function occupied(tanks, tank, x, y) {
  for (const t of tanks) {
    if (t === tank) continue;
    const dx = t.x - x;
    const dy = t.y - y;
    if (dx * dx + dy * dy < 4 * TANK.radius * TANK.radius) return true;
  }
  return false;
}

function yieldTo(squad, brain, tank, ot, time, tanks) {
  const dx = tank.x - ot.x;
  const dy = tank.y - ot.y;
  const side = dx * -ot.fy + dy * ot.fx >= 0 ? 1 : -1;
  const options = [side, -side].map((s) => [
    tank.x - ot.fy * s * STEERING.yieldStep + ot.fx * STEERING.yieldAhead,
    tank.y + ot.fx * s * STEERING.yieldStep + ot.fy * STEERING.yieldAhead,
  ]);
  options.push([tank.x - tank.fx * STEERING.yieldStep, tank.y - tank.fy * STEERING.yieldStep]);
  for (const [x, y] of options) {
    if (!standable(squad.planner, x, y) || occupied(tanks, tank, x, y)) continue;
    brain.yieldAt = [x, y];
    brain.yieldUntil = time + STEERING.yieldTime;
    brain.goal = { at: brain.yieldAt, radius: STEERING.waypointReach / 2 };
    return true;
  }
  return false;
}

function makeWay(squad, brain, tank, ctx, time) {
  if (time < brain.yieldUntil - EPS) {
    brain.goal = { at: brain.yieldAt, radius: STEERING.waypointReach / 2 };
    return;
  }
  const reach = 2 * TANK.radius + STEERING.brakeGap + STEERING.yieldReach;
  let blocker = null;
  let nearest = reach;
  for (const t of ctx.tanks) {
    if (t === tank || !(t.sp > 0)) continue;
    const dx = t.x - tank.x;
    const dy = t.y - tank.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d >= nearest || d < EPS || (dx * tank.fx + dy * tank.fy) / d <= 0) continue;
    blocker = t;
    nearest = d;
  }
  const holding = brain.goal === null || !brain.navigator.wants;
  if (!holding && blocker && (blocker.convoy === true || blocker.strongpoint === true)) {
    yieldTo(squad, brain, tank, { x: blocker.x, y: blocker.y, fx: tank.fx, fy: tank.fy }, time, ctx.tanks);
    return;
  }
  if (!holding && brain.navigator.stall.level < 1) return;
  for (const other of ctx.brains) {
    if (other === brain || other.navigator.stall.level < 1 || !other.navigator.wants) continue;
    if (!holding && other.id > brain.id) continue;
    const ot = ctx.tanks.find((t) => t.id === other.id);
    if (!ot || !(ot.sp > 0)) continue;
    const dx = tank.x - ot.x;
    const dy = tank.y - ot.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > reach || d < EPS || (dx * ot.fx + dy * ot.fy) / d < STEERING.yieldCos) continue;
    if (!holding && -(dx * tank.fx + dy * tank.fy) / d < STEERING.yieldCos) continue;
    if (yieldTo(squad, brain, tank, ot, time, ctx.tanks)) return;
  }
  if (holding) return;
  if (blocker) yieldTo(squad, brain, tank, { x: blocker.x, y: blocker.y, fx: tank.fx, fy: tank.fy }, time, ctx.tanks);
}

function offLanePoint(planner, x, y) {
  const nav = planner.nav;
  const i0 = navCellIndex(nav, x, y);
  if (i0 < 0) return null;
  const reach = Math.ceil(4 / nav.cell);
  let best = null;
  let bestD = Infinity;
  for (let dc = -reach; dc <= reach; dc += 1) {
    for (let dr = -reach; dr <= reach; dr += 1) {
      const i = i0 + dc + dr * nav.columns;
      if (i < 0 || i >= nav.blocked.length || nav.blocked[i] !== 0 || nav.lane[i] !== 0) continue;
      const [px, py] = navCellCentre(nav, i);
      const d = (px - x) * (px - x) + (py - y) * (py - y);
      if (d < bestD) {
        bestD = d;
        best = [px, py];
      }
    }
  }
  return best;
}

function clearLane(squad, brain, tank, time) {
  if (time < brain.settleUntil - EPS || time < brain.yieldUntil - EPS) return;
  if (brain.navigator.wants || !onLane(squad.planner, tank)) return;
  const goal = brain.goal;
  if (goal !== null && dist(tank.x, tank.y, goal.at[0], goal.at[1]) > goal.radius + EPS) return;
  const spot = offLanePoint(squad.planner, tank.x, tank.y);
  if (spot) brain.goal = { at: spot, radius: STEERING.waypointReach / 2 };
}

function runner(squad, brain, tank, player, time) {
  engage(squad, brain, tank, player, time);
  brain.goal = brain.exit ? { at: brain.exit, radius: ROLES.runner.reach } : null;
}

function hauler(squad, brain) {
  brain.goal = brain.exit ? { at: brain.exit, radius: ROLES.runner.reach } : null;
}

const TWIN_BACK_COS = Math.cos(ROLES.twin.back * DEG);
const TWIN_ALIGN_COS = Math.cos(ROLES.twin.align * DEG);
const TWIN_TURNED_COS = Math.cos(ROLES.twin.turned * DEG);

export function twinMate(brains, tanks, brain) {
  for (const b of brains) {
    if (b === brain || b.role !== "twin") continue;
    const t = tanks.find((x) => x.id === b.id);
    if (t && t.sp > 0) return t;
  }
  return null;
}

export function twinStern(leader) {
  const g = ROLES.twin.gap;
  return [leader.x - leader.fx * g, leader.y - leader.fy * g];
}

export function twinsApart(leader, follower) {
  const [sx, sy] = twinStern(leader);
  if (dist(follower.x, follower.y, sx, sy) > ROLES.twin.apart) return true;
  return -(follower.fx * leader.fx + follower.fy * leader.fy) < TWIN_TURNED_COS;
}

export function twinsTogether(leader, follower) {
  const [sx, sy] = twinStern(leader);
  if (dist(follower.x, follower.y, sx, sy) > ROLES.twin.together) return false;
  return -(follower.fx * leader.fx + follower.fy * leader.fy) >= TWIN_BACK_COS;
}

function twin(squad, brain, tank, player, time, ctx) {
  const T = ROLES.twin;
  brain.dock = null;
  const mate = twinMate(ctx.brains, ctx.tanks, brain);
  bulwark(squad, brain, tank, player, time);
  if (!mate) return;
  if (tank.id < mate.id) {
    if (twinsTogether(tank, mate)) {
      const [sx, sy] = twinStern(tank);
      if (dist(mate.x, mate.y, sx, sy) > T.slack) brain.goal = null;
      brain.face = null;
    } else if (dist(mate.x, mate.y, tank.x, tank.y) <= T.meet) {
      brain.goal = null;
      brain.face = [tank.x - mate.x, tank.y - mate.y];
    }
    if (brain.goal) brain.goal = { ...brain.goal, throttle: T.lead };
    return;
  }
  const [sx, sy] = twinStern(mate);
  const spot = passableNear(squad.planner, sx, sy) ?? [sx, sy];
  const ex = spot[0] - tank.x;
  const ey = spot[1] - tank.y;
  const across = Math.abs(-ex * mate.fy + ey * mate.fx);
  if (dist(tank.x, tank.y, spot[0], spot[1]) > T.rejoin || across > T.together * 0.75) {
    brain.goal = { at: spot, radius: T.dock };
    return;
  }
  brain.goal = null;
  brain.face = null;
  brain.dock = { at: spot, face: [-mate.fx, -mate.fy] };
}

function dockMove(tank, dock) {
  const [hx, hy] = dock.face;
  if (tank.fx * hx + tank.fy * hy < TWIN_ALIGN_COS) return { move: faceMove(tank, hx, hy) ?? { x: 0, y: 0 }, hold: false };
  const ex = dock.at[0] - tank.x;
  const ey = dock.at[1] - tank.y;
  const along = ex * tank.fx + ey * tank.fy;
  if (Math.abs(along) <= ROLES.twin.dock) return { move: faceMove(tank, hx, hy) ?? { x: 0, y: 0 }, hold: false };
  const s = along > 0 ? 1 : -1;
  const throttle = Math.min(1, Math.abs(along) / ROLES.twin.gap);
  return { move: toMove(tank.fx * s, tank.fy * s, throttle), hold: s < 0 };
}

function coverCentre(cover) {
  const shape = cover.shape;
  if (shape.circle) return [shape.circle[0], shape.circle[1]];
  const pts = shape.polygon ?? shape.capsule ?? [];
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p[0];
    cy += p[1];
  }
  const n = pts.length || 1;
  return [cx / n, cy / n];
}

function coverNest(squad, cover, rng, tank, minDist) {
  const shape = cover.shape;
  const [cx, cy] = coverCentre(cover);
  const r = shape.circle ? shape.circle[2] : 2.5;
  for (let k = 0; k < 12; k += 1) {
    const x = cx + (rng() * 2 - 1) * r * 0.6;
    const y = cy + (rng() * 2 - 1) * r * 0.6;
    if (dist(x, y, tank.x, tank.y) < minDist) continue;
    if (!pointInShape(shape, x, y)) continue;
    if (!standable(squad.planner, x, y)) continue;
    return findPath(squad.planner, [tank.x, tank.y], [x, y]) === null ? null : [x, y];
  }
  return null;
}

function ghostNest(squad, brain, tank, player, fleeing) {
  const covers = squad.arena.cover;
  if (covers.length === 0) return null;
  const current = concealedAt(squad.arena, tank.x, tank.y);
  if (fleeing && player) {
    let best = null;
    let bestD = -Infinity;
    for (const c of covers) {
      if (c === current) continue;
      const p = coverNest(squad, c, brain.rng, tank, 0);
      if (!p) continue;
      const d = dist(p[0], p[1], player.x, player.y);
      if (d > bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best) return best;
  }
  if (current) {
    const p = coverNest(squad, current, brain.rng, tank, ROLES.ghost.shift);
    if (p) return p;
  }
  let best = null;
  let bestD = Infinity;
  for (const c of covers) {
    if (c === current && covers.length > 1) continue;
    const p = coverNest(squad, c, brain.rng, tank, 0);
    if (!p) continue;
    const d = dist(p[0], p[1], tank.x, tank.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function ghost(squad, brain, tank, player, time) {
  const order = brain.order;
  order.target = null;
  order.point = null;
  order.face = null;
  order.fire = false;
  order.ready = false;
  releaseToken(squad, brain.id, time);
  brain.special = null;
  if (tank.attack) brain.wasAttack = true;
  else if (brain.wasAttack) {
    brain.wasAttack = false;
    brain.shotsSince = (brain.shotsSince ?? 0) + 1;
    brain.holdUntil = time + ROLES.ghost.interval;
  }
  const p = player && player.sp > 0 ? player : null;
  const concealed = concealedAt(squad.arena, tank.x, tank.y) !== null;
  if (concealed) brain.uncoveredSince = null;
  else if (brain.uncoveredSince === null || brain.uncoveredSince === undefined) brain.uncoveredSince = time;
  const exposed = !concealed && time - brain.uncoveredSince >= ROLES.ghost.linger;
  const tooClose = p !== null && dist(tank.x, tank.y, p.x, p.y) <= ROLES.ghost.flee;
  const wantsShift = (brain.shotsSince ?? 0) >= ROLES.ghost.nestShots;
  if (brain.goal?.key === "nest") {
    const g = brain.goal;
    const arrived = dist(tank.x, tank.y, g.at[0], g.at[1]) <= g.radius + EPS;
    const hot = p !== null && dist(p.x, p.y, g.at[0], g.at[1]) <= ROLES.ghost.flee;
    const settled = concealed && !tooClose && !wantsShift;
    if (!arrived && !hot && !settled && time < brain.goalUntil) return;
    brain.goal = null;
    if (arrived) {
      brain.shotsSince = 0;
      return;
    }
  }
  if (exposed || tooClose || wantsShift) {
    brain.goal = null;
    let nest = null;
    if (concealed && !tooClose) nest = coverNest(squad, concealedAt(squad.arena, tank.x, tank.y), brain.rng, tank, ROLES.ghost.shift);
    if (!nest) nest = ghostNest(squad, brain, tank, p, tooClose);
    if (nest) {
      brain.goal = { at: nest, key: "nest", radius: ROLES.ghost.arrive };
      brain.goalUntil = time + ROLES.ghost.travel;
    }
    return;
  }
  brain.goal = null;
  if (!p || time < (brain.holdUntil ?? -Infinity) || tank.attack) return;
  const k = squad.known;
  const fresh = k !== null && time - k.at <= PERCEPTION.memory + EPS;
  if (!fresh && dist(tank.x, tank.y, p.x, p.y) > ROLES.ghost.sense) return;
  order.target = p;
  order.fire = true;
  order.ready = true;
}

const ATTENDANTS = Object.freeze(["aegis", "mender", "ram", "commander"]);

function holdFire(squad, brain, time) {
  const order = brain.order;
  order.target = null;
  order.point = null;
  order.face = null;
  order.fire = false;
  order.ready = false;
  releaseToken(squad, brain.id, time);
}

function attended(brain, tank, ctx) {
  let best = null;
  let bestD = Infinity;
  for (const b of ctx.brains) {
    if (b === brain || ATTENDANTS.includes(b.role)) continue;
    const t = ctx.tanks.find((x) => x.id === b.id);
    if (!t || !(t.sp > 0) || t.hidden === true) continue;
    const hurt = brain.role === "mender" && t.marked !== true && t.sp < t.spMax;
    const d = dist(tank.x, tank.y, t.x, t.y) - (hurt ? 1000 : 0);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

function attend(squad, brain, tank, player, time, ctx) {
  const ally = attended(brain, tank, ctx);
  if (ally === null) {
    hunter(squad, brain, tank, player, time, ctx);
    return;
  }
  holdFire(squad, brain, time);
  const A = ROLES.attend;
  const [kx, ky] = knownPoint(squad);
  const d = dist(ally.x, ally.y, kx, ky);
  const ux = d > EPS ? (ally.x - kx) / d : -ally.fx;
  const uy = d > EPS ? (ally.y - ky) / d : -ally.fy;
  const at = passableNear(squad.planner, ally.x + ux * A.gap, ally.y + uy * A.gap) ?? [ally.x, ally.y];
  brain.goal = dist(tank.x, tank.y, at[0], at[1]) > A.arrive ? { at, radius: A.arrive } : null;
  brain.face = [kx - tank.x, ky - tank.y];
}

function ram(squad, brain, tank, player, time) {
  holdFire(squad, brain, time);
  brain.goal = huntGoal(squad, 0);
}

function transport(squad, brain, tank, player, time) {
  holdFire(squad, brain, time);
  brain.goal = tank.unloadAt !== undefined ? null : squad.target ? { at: squad.objective, key: "objective", radius: 0 } : huntGoal(squad, 0);
}

const ROLE_STEPS = Object.freeze({ assault, hunter, flanker, sniper, artillery, bulwark, sapper, runner, ghost, twin, aegis: attend, ram, mender: attend, hauler, commander: attend, transport, launcher });

export function thinkSquad(squad, brains, tanks, player, time, step, events) {
  const actions = new Map();
  for (const brain of brains) {
    const tank = tanks.find((t) => t.id === brain.id);
    if (!tank || !(tank.sp > 0)) continue;
    if (perceive(brain.perception, squad.planner, tank, player, time, brain.rng)) {
      squad.known = { x: player.x, y: player.y, fx: player.fx, fy: player.fy, at: time };
    }
  }
  if (contactLost(squad, time) && player && player.sp > 0) {
    const k = squad.known;
    k.x = player.x;
    k.y = player.y;
    k.fx = player.fx;
    k.fy = player.fy;
  }
  if (squad.special && time >= squad.special.until - EPS) squad.special = null;
  const ctx = { brains, tanks };
  for (const brain of brains) {
    const tank = tanks.find((t) => t.id === brain.id);
    if (!tank || !(tank.sp > 0)) {
      releaseToken(squad, brain.id, time);
      squad.flankers.delete(brain.id);
      continue;
    }
    brain.face = null;
    brain.special = null;
    ROLE_STEPS[brain.role](squad, brain, tank, player, time, ctx);
    settle(squad, brain, tank, player, time);
    makeWay(squad, brain, tank, ctx, time);
    clearLane(squad, brain, tank, time);
    const escape = hazardEscape(squad.planner, tank);
    if (escape) {
      brain.goal = escape;
      brain.dock = null;
    }
    let move = navigate(squad.planner, squad.world, brain.navigator, tank, tanks, brain.goal, time, step, events);
    const facing = !move && brain.face !== null;
    if (facing) move = faceMove(tank, brain.face[0], brain.face[1]);
    if (brain.dock && !move) {
      const docked = dockMove(tank, brain.dock);
      actions.set(brain.id, { move: docked.move, hold: docked.hold, aim: null, fire: brain.order.fire, special: brain.special });
      continue;
    }
    const brace = facing && (brain.role !== "twin" || twinMate(brains, tanks, brain) === null) ? braceTurn(tank) : null;
    actions.set(brain.id, { move: move ?? { x: 0, y: 0 }, aim: null, fire: brain.order.fire, special: brain.special, ...brace });
  }
  return actions;
}

export function fireSquad(squad, brains, tanks, player, time, events) {
  const shooters = [];
  const pace = difficultyPace(squad.difficulty);
  for (const brain of brains) {
    const tank = tanks.find((t) => t.id === brain.id);
    if (!tank || !(tank.sp > 0)) continue;
    if (stepEnemyGun(brain.fc, tank, brain.order, { events, at: time, pace })) {
      shooters.push(tank);
      if (tank.rallied !== undefined) brain.fc.reload *= SPECIALISTS.command.reload;
      if (brain.order.target === player) brain.shots += 1;
    }
  }
  return shooters;
}
