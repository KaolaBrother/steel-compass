import { navCellIndex } from "../arena/compile.mjs";
import { aloft, createFireControl, shootsUp, stepEnemyGun } from "../fire-control.mjs";
import { COMPANIONS, GUNS, SIM, TANK, TROOPS, difficultyPace } from "../tuning.mjs";
import { lineOfFire } from "../nav.mjs";
import { canSee } from "./perception.mjs";
import { braceTurn, createNavigator, faceMove, hazardEscape, navigate } from "./steering.mjs";

export const TROOP_ORDERS = Object.freeze(["march", "follow", "guard", "post"]);

const EPS = 1e-9;
const LOOK = Math.round(TROOPS.look / SIM.dt);

export function createTroop(tank, order) {
  if (!TROOP_ORDERS.includes(order.kind)) throw new Error(`unknown troop order ${order.kind}`);
  return {
    id: tank.id,
    order: { ...order },
    leg: 0,
    target: null,
    seenAt: -Infinity,
    navigator: createNavigator(),
    fc: createFireControl(),
    aim: { target: null, point: null, face: null, fire: false, ready: false },
  };
}

function far(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function hostile(tank, t) {
  return t.sp > 0 && t.faction !== tank.faction && t.hidden !== true && t.invincible !== Infinity && (shootsUp(tank) || !aloft(t));
}

export function menaceOf(tank) {
  const { menace, ace, boss } = COMPANIONS.mark;
  return (tank.boss ? boss : menace[tank.unit] ?? 0) + (tank.ace === undefined ? 0 : ace);
}

function sightOf(order) {
  return order.sight ?? TROOPS.sight;
}

function shotAt(planner, tank, t) {
  if (!(tank.air > 0 || t.air > 0) || (t.air > 0 && shootsUp(tank))) return true;
  return lineOfFire(planner, tank.x, tank.y, tank.tier, t.x, t.y, t.tier);
}

function pull(order, t, d, held) {
  if (d > sightOf(order)) return 0;
  if (order.sky !== undefined && t.flies === true) return order.sky;
  const drawn = t.draw !== undefined && d <= t.draw ? d : 0;
  return order.keen === true ? drawn + menaceOf(t) + (held ? COMPANIONS.mark.keep : 0) : drawn;
}

function pickTarget(planner, tank, tanks, { order, target: held }) {
  let best = null;
  let bestD = sightOf(order) + EPS;
  for (const t of tanks) {
    if (!hostile(tank, t)) continue;
    const away = far(tank, t);
    const d = away - (t.id === held ? TROOPS.keep : 0) - pull(order, t, away, t.id === held);
    if (d >= bestD || !canSee(planner, tank, t) || !shotAt(planner, tank, t)) continue;
    best = t;
    bestD = d;
  }
  return best;
}

function watch(planner, troop, tank, tanks, time, step) {
  const held = troop.target === null ? null : tanks.find((t) => t.id === troop.target && hostile(tank, t)) ?? null;
  if (held !== null && (step + tank.id) % LOOK !== 0) return held;
  if (held === null && troop.target === null && (step + tank.id) % LOOK !== 0) return null;
  const next = pickTarget(planner, tank, tanks, troop);
  if (next === null) troop.target = null;
  else if (next.id !== troop.target) {
    troop.target = next.id;
    troop.seenAt = time;
  }
  return next;
}

function crowd(tank, tanks, [x, y], reach) {
  let n = 0;
  for (const t of tanks) if (t !== tank && t.sp > 0 && t.faction === tank.faction && t.strongpoint !== true && Math.hypot(t.x - x, t.y - y) <= reach) n += 1;
  return n * TANK.radius;
}

function abreast(planner, troop, k) {
  const { path } = troop.order;
  const [x, y] = path[k];
  const from = path[k - 1] ?? [2 * x - path[Math.min(k + 1, path.length - 1)][0], 2 * y - path[Math.min(k + 1, path.length - 1)][1]];
  const dx = x - from[0];
  const dy = y - from[1];
  const d = Math.hypot(dx, dy);
  if (d < EPS) return path[k];
  const side = (troop.id % 2 === 0 ? TROOPS.abreast : -TROOPS.abreast) / d;
  const at = [x - dy * side, y + dx * side];
  const i = navCellIndex(planner.nav, at[0], at[1]);
  return i < 0 || planner.nav.blocked[i] !== 0 ? path[k] : at;
}

function marchGoal(planner, troop, tank, tanks, front) {
  const { path } = troop.order;
  const stop = front === null || troop.order.lane === null ? { leg: path.length - 1, radius: troop.order.reach ?? TROOPS.stand } : front(troop);
  if (troop.leg > stop.leg) troop.leg = stop.leg;
  while (troop.leg < stop.leg && Math.hypot(tank.x - path[troop.leg][0], tank.y - path[troop.leg][1]) <= TROOPS.waypoint) troop.leg += 1;
  const at = troop.order.silent === true ? path[troop.leg] : abreast(planner, troop, troop.leg);
  if (troop.leg !== stop.leg) return { at, radius: TROOPS.waypoint * 0.5 };
  if (troop.order.silent === true) return { at, radius: stop.radius };
  const radius = stop.radius + crowd(tank, tanks, at, stop.radius + TANK.radius * 2);
  return Math.hypot(tank.x - at[0], tank.y - at[1]) <= radius ? null : { at, radius };
}

function queued(tank, tanks, abeam = 0.5) {
  return tanks.some((t) => {
    if (t === tank || !(t.sp > 0) || t.faction !== tank.faction || t.troop !== true) return false;
    const dx = t.x - tank.x;
    const dy = t.y - tank.y;
    const d = Math.hypot(dx, dy);
    if (d < EPS || d > TANK.radius * 2 + TROOPS.queue) return false;
    if (t.fx * tank.fx + t.fy * tank.fy < abeam || Math.hypot(t.vx, t.vy) > 0.3) return false;
    return (dx * tank.fx + dy * tank.fy) / d >= 0.8;
  });
}

function followGoal(troop, tank, leader) {
  if (leader === null) return null;
  const side = troop.order.side ?? 1;
  const x = leader.x - leader.fx * TROOPS.follow.back - leader.fy * TROOPS.follow.side * side;
  const y = leader.y - leader.fy * TROOPS.follow.back + leader.fx * TROOPS.follow.side * side;
  if (Math.hypot(tank.x - x, tank.y - y) <= TROOPS.follow.slack) return null;
  return { at: [x, y], radius: TROOPS.follow.slack * 0.5 };
}

function guardGoal(troop, tank) {
  const { at, radius = TROOPS.guard } = troop.order;
  return Math.hypot(tank.x - at[0], tank.y - at[1]) <= radius ? null : { at, radius: radius * 0.6 };
}

function goalOf(planner, troop, tank, tanks, target, leader, front) {
  const { kind } = troop.order;
  if (kind === "follow") {
    if (leader !== null && far(tank, leader) > TROOPS.follow.leash) return followGoal(troop, tank, leader);
    if (target !== null) return far(tank, target) > TROOPS.stand ? { at: [target.x, target.y], radius: TROOPS.stand * 0.8 } : null;
    return followGoal(troop, tank, leader);
  }
  if (kind === "guard") return guardGoal(troop, tank);
  if (kind === "post") return null;
  if (target !== null && troop.order.silent !== true && far(tank, target) <= (troop.order.stand ?? TROOPS.stand)) return null;
  if (troop.order.silent !== true && queued(tank, tanks, troop.order.abeam)) return null;
  return marchGoal(planner, troop, tank, tanks, front);
}

export function thinkTroops(ctx, troops, own, tanks, { time, step, leader = null, front = null, events }) {
  const actions = new Map();
  const ground = tanks.some((t) => t.flies === true) ? tanks.filter((t) => t.flies !== true) : tanks;
  for (const troop of troops) {
    const tank = own.find((t) => t.id === troop.id);
    if (!tank || !(tank.sp > 0) || tank.frozen === true) continue;
    const target = watch(ctx.planner, troop, tank, tanks, time, step);
    const { aim } = troop;
    aim.target = target;
    aim.fire = target !== null && troop.order.silent !== true;
    aim.ready = target !== null && (snaps(troop) || time - troop.seenAt >= TROOPS.notice - EPS);
    if (troop.order.kind === "post" || tank.flies === true) continue;
    const goal = hazardEscape(ctx.planner, tank) ?? goalOf(ctx.planner, troop, tank, ground, target, leader, front);
    let move = navigate(ctx.planner, ctx.world, troop.navigator, tank, ground, goal, time, step, events);
    const facing = !move && target !== null;
    if (facing) move = faceMove(tank, target.x - tank.x, target.y - tank.y);
    actions.set(tank.id, { move: move ?? { x: 0, y: 0 }, aim: null, fire: aim.fire, special: null, ...(facing ? braceTurn(tank) : null) });
  }
  return actions;
}

function snaps({ order, aim }) {
  return order.sky !== undefined && aim.target?.flies === true;
}

function cheer(tank, morale) {
  return morale !== null && tank.faction === "player" && Math.hypot(tank.x - morale.x, tank.y - morale.y) <= morale.reach ? morale.reload : 1;
}

export function fireTroops(troops, own, { time, events, difficulty = null, morale = null }) {
  const shooters = [];
  const pace = difficultyPace(difficulty);
  for (const troop of troops) {
    const tank = own.find((t) => t.id === troop.id);
    if (!tank || !(tank.sp > 0) || tank.frozen === true) continue;
    const drag = (tank.faction === "enemy" && pace ? pace.reload * TROOPS.reload : TROOPS.reload) * cheer(tank, morale);
    if (stepEnemyGun(troop.fc, tank, troop.aim, { events, at: time, pace: { reload: drag, glint: snaps(troop) ? TROOPS.snap : tank.faction === "enemy" && pace ? pace.glint : 1 } })) shooters.push(tank);
  }
  return shooters;
}

export function troopDamage(tank) {
  const { damage } = GUNS[tank.gun];
  if (tank.faction === "enemy" || tank.fixed === true) return damage;
  return damage * (tank.companion === undefined ? TROOPS.friend : COMPANIONS.damage);
}

export function troopSpot(x, y, fx, fy, k) {
  const row = Math.floor(k / 2);
  const side = (k % 2 === 0 ? 1 : -1) * (TANK.radius * 1.9);
  const back = row * TANK.radius * 3.2;
  return [x - fy * side - fx * back, y + fx * side - fy * back];
}
