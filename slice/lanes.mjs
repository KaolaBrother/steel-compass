import { armTank } from "./ballistics.mjs";
import { createTroop, troopSpot } from "./ai/troops.mjs";
import { navCellIndex } from "./arena/compile.mjs";
import { createTank } from "./kinematics.mjs";
import { createStrongpoint } from "./objectives.mjs";
import { LANES, SIM, TANK, TROOPS, UNITS, difficultyPace } from "./tuning.mjs";

const EPS = 1e-9;
export const SIDES = Object.freeze(["own", "foe"]);
const FACTION = Object.freeze({ own: "player", foe: "enemy" });
const OTHER = Object.freeze({ own: "foe", foe: "own" });

function normal(at, to) {
  const dx = to[0] - at[0];
  const dy = to[1] - at[1];
  const d = Math.hypot(dx, dy);
  return d > EPS ? [dx / d, dy / d] : [0, -1];
}

function raiseBases(world, objective, take) {
  const built = [];
  const raise = (side, form, point, toward) => {
    const size = LANES[form];
    const s = createStrongpoint(world, { name: point.name, at: point.at, facing: point.facing ?? normal(point.at, toward), armor: LANES.armor, sp: point.sp ?? size.sp, form }, { id: take(), faction: FACTION[side] });
    s.base = side;
    s.length = size.length;
    s.width = size.width;
    s.body = size.body;
    s.gun = LANES.gun;
    built.push(s);
    return s;
  };
  const lanes = { hq: {}, barracks: {}, outposts: objective.lanes.map(({ held }) => ({ owner: held ?? null, fill: held ? (held === "own" ? 1 : -1) : 0, contested: false })), wave: 0, next: LANES.first, clock: 0 };
  for (const side of SIDES) {
    const plan = objective[side];
    const other = objective[OTHER[side]];
    const hq = raise(side, "hq", plan.hq, other.hq.at);
    lanes.hq[side] = hq.id;
    lanes.barracks[side] = plan.barracks.map((b, k) => raise(side, "barracks", b, objective.lanes[k].path[side === "own" ? 1 : objective.lanes[k].path.length - 2]).id);
  }
  for (const s of built) s.invincible = Infinity;
  return { lanes, built };
}

export function startLanes(sim, harden) {
  const { ctx, state } = sim;
  const { objective } = state;
  const { lanes, built } = raiseBases(ctx.world, objective, () => {
    const id = state.nextId;
    state.nextId += 1;
    return id;
  });
  const total = (side) => built.filter((s) => s.base === side).reduce((sum, s) => sum + s.spMax, 0);
  for (const s of built) if (s.base === "foe") harden(s);
  objective.spMax = total("foe");
  objective.sp = objective.spMax;
  objective.homeMax = total("own");
  objective.home = objective.homeMax;
  state.lanes = lanes;
  state.strongpoints = built;
  enlist(state);
  for (const s of built) state.troops.push(createTroop(s, { kind: "post" }));
  aimSquad(state);
}

export function enlist(state) {
  if (state.troops) return;
  state.allies = [];
  state.troops = [];
  state.squad.others = state.allies;
}

function aimSquad(state) {
  const { squad } = state;
  let weakest = null;
  for (const s of state.strongpoints) {
    if (s.base !== "own" || !(s.sp > 0) || s.invincible === Infinity) continue;
    if (weakest === null || s.sp < weakest.sp) weakest = s;
  }
  if (weakest === null || squad.target === weakest) return;
  squad.target = weakest;
  squad.objective = [weakest.x, weakest.y];
}

function marchPath(objective, side, k) {
  const { path } = objective.lanes[k];
  const line = side === "own" ? path.slice(1) : path.slice(0, -1).reverse();
  const other = objective[OTHER[side]];
  return [...line, other.barracks[k].at, other.hq.at].map((p) => [p[0], p[1]]);
}

function outpostLeg(path, [x, y]) {
  let best = 0;
  for (let i = 1; i < path.length; i += 1) if (Math.hypot(path[i][0] - x, path[i][1] - y) < Math.hypot(path[best][0] - x, path[best][1] - y)) best = i;
  return best;
}

export function laneFront(state) {
  const { lanes, objective } = state;
  if (!lanes) return null;
  return ({ order }) => {
    const last = order.path.length - 1;
    if (lanes.outposts[order.lane].owner !== order.side) return { leg: order.post, radius: LANES.outpost.radius * 0.8 };
    const camp = lanes.barracks[OTHER[order.side]][order.lane];
    return { leg: state.strongpoints.find((s) => s.id === camp)?.sp > 0 ? last - 1 : last, radius: TROOPS.stand };
  };
}

export function freeSpot(ctx, tanks, x, y) {
  const { nav } = ctx.planner;
  for (let ring = 0; ring <= 3; ring += 1) {
    for (let a = 0; a < (ring === 0 ? 1 : 8); a += 1) {
      const px = x + Math.cos((a * Math.PI) / 4) * ring * TANK.radius * 1.4;
      const py = y + Math.sin((a * Math.PI) / 4) * ring * TANK.radius * 1.4;
      const i = navCellIndex(nav, px, py);
      if (i < 0 || nav.blocked[i] !== 0) continue;
      if (tanks.some((t) => (t.x - px) * (t.x - px) + (t.y - py) * (t.y - py) < 4 * TANK.radius * TANK.radius)) continue;
      return [px, py];
    }
  }
  return null;
}

export function dismissTroop(state, tank, list) {
  list.splice(list.indexOf(tank), 1);
  const k = state.troops.findIndex((x) => x.id === tank.id);
  if (k >= 0) state.troops.splice(k, 1);
}

export function musterTroop(sim, { unit, side, at, facing, order, sp = null, lane = null, speed = null }, events) {
  const { ctx, state } = sim;
  enlist(state);
  const id = state.nextId;
  state.nextId += 1;
  const faction = FACTION[side];
  const tank = armTank(createTank(ctx.world, { id, faction, hull: UNITS[unit].hull, x: at[0], y: at[1], fx: facing[0], fy: facing[1] }), unit);
  tank.troop = true;
  if (sp !== null) {
    tank.sp = sp;
    tank.spMax = sp;
  }
  if (side === "foe") {
    const pace = difficultyPace(state.difficulty);
    if (pace) tank.pace = { speed: pace.speed, turret: pace.turret };
  }
  if (speed !== null) tank.pace = { turret: 1, ...tank.pace, speed };
  (side === "foe" ? state.enemies : state.allies).push(tank);
  state.troops.push(createTroop(tank, order));
  events.push({ type: side === "foe" ? "enemy-spawned" : "ally-spawned", at: state.time, [side === "foe" ? "enemy" : "ally"]: id, unit, variant: unit, role: "troop", x: tank.x, y: tank.y, heading: { x: tank.fx, y: tank.fy }, carrier: null, ace: null, marked: false, escort: false, lane, phase: state.phase });
  return tank;
}

function marching(state, side, lane) {
  const own = side === "foe" ? state.enemies : state.allies;
  let all = 0;
  let here = 0;
  for (const troop of state.troops) {
    if (troop.order.kind !== "march") continue;
    if (!own.some((t) => t.id === troop.id)) continue;
    all += 1;
    if (troop.order.lane === lane) here += 1;
  }
  return { all, here };
}

function sendWave(sim, events, tanksOf) {
  const { ctx, state } = sim;
  const { objective, lanes } = state;
  const rank = Math.min(LANES.grow.most, Math.floor(lanes.clock / LANES.grow.every));
  const squad = objective.squads[Math.min(rank, objective.squads.length - 1)];
  for (let k = 0; k < objective.lanes.length; k += 1) {
    for (const side of SIDES) {
      const camp = state.strongpoints.find((s) => s.id === lanes.barracks[side][k]);
      if (!camp || !(camp.sp > 0)) continue;
      const units = lanes.outposts[k].owner === side ? [...squad, LANES.bonus] : squad;
      const path = marchPath(objective, side, k);
      const post = outpostLeg(path, objective.lanes[k].outpost);
      const [fx, fy] = normal([camp.x, camp.y], path[0]);
      units.forEach((unit, n) => {
        const count = marching(state, side, k);
        if (count.all >= LANES.cap || count.here >= LANES.laneCap) return;
        const [wx, wy] = troopSpot(camp.x + fx * LANES.muster, camp.y + fy * LANES.muster, fx, fy, n);
        const at = freeSpot(ctx, tanksOf(state), wx, wy);
        if (at === null) return;
        const sp = UNITS[unit].sp + rank * LANES.grow.sp;
        musterTroop(sim, { unit, side, at, facing: [fx, fy], sp, lane: k, order: { kind: "march", side, lane: k, path, post } }, events);
      });
    }
  }
  lanes.wave += 1;
  events.push({ type: "wave-marched", at: state.time, wave: lanes.wave, rank });
}

function stepOutposts(state, tanks, events) {
  const { objective, lanes } = state;
  lanes.outposts.forEach((post, k) => {
    const { outpost, name } = objective.lanes[k];
    let own = 0;
    let foe = 0;
    for (const t of tanks) {
      if (!(t.sp > 0) || t.strongpoint === true || t.fixed === true || t.flies === true) continue;
      if ((t.x - outpost[0]) ** 2 + (t.y - outpost[1]) ** 2 > LANES.outpost.radius ** 2) continue;
      if (t.faction === "player") own += 1;
      else if (t.faction === "enemy") foe += 1;
    }
    post.contested = own > 0 && foe > 0;
    if (own === foe || (own > 0 && foe > 0)) return;
    const push = own > 0 ? 1 : -1;
    const was = post.owner;
    post.fill = Math.max(-1, Math.min(1, post.fill + (push * SIM.dt) / LANES.outpost.seconds));
    if (post.owner === "own" && post.fill <= EPS) post.owner = null;
    if (post.owner === "foe" && post.fill >= -EPS) post.owner = null;
    if (post.fill >= 1 - EPS) post.owner = "own";
    if (post.fill <= -1 + EPS) post.owner = "foe";
    if (post.owner !== was) events.push({ type: "outpost-changed", at: state.time, lane: k, name, owner: post.owner, from: was, x: outpost[0], y: outpost[1] });
  });
}

function openBases(state, events) {
  const { lanes } = state;
  const alive = (id) => state.strongpoints.find((s) => s.id === id)?.sp > 0;
  const turn = (s, open) => {
    if (open === (s.invincible !== Infinity)) return;
    s.invincible = open ? 0 : Infinity;
    events.push({ type: "base-shield", at: state.time, base: s.id, side: s.base, form: s.form, name: s.name, open, x: s.x, y: s.y });
  };
  for (const s of state.strongpoints) {
    if (!(s.sp > 0)) {
      if (s.fallen !== true) events.push({ type: "base-destroyed", at: state.time, base: s.id, side: s.base, form: s.form, name: s.name, x: s.x, y: s.y });
      s.fallen = true;
      continue;
    }
    if (s.form === "hq") turn(s, lanes.barracks[s.base].some((id) => !alive(id)));
    else turn(s, lanes.outposts[lanes.barracks[s.base].indexOf(s.id)].owner === OTHER[s.base]);
  }
}

export function repairSpots(state, side) {
  const { lanes, objective } = state;
  const spots = state.strongpoints.filter((s) => s.base === side && s.sp > 0).map((s) => [s.x, s.y]);
  lanes.outposts.forEach((post, k) => {
    if (post.owner === side && !post.contested) spots.push(objective.lanes[k].outpost);
  });
  return spots;
}

function repairSides(state) {
  const { radius, rate } = LANES.repair;
  for (const side of SIDES) {
    const spots = repairSpots(state, side);
    const tanks = side === "foe" ? state.enemies : state.alive ? [state.player, ...state.allies] : state.allies;
    for (const t of tanks) {
      if (!(t.sp > 0) || t.sp >= t.spMax || t.armor === "fortress") continue;
      if (spots.some(([x, y]) => (t.x - x) * (t.x - x) + (t.y - y) * (t.y - y) <= radius * radius)) t.sp = Math.min(t.spMax, t.sp + rate * SIM.dt);
    }
  }
}

export function stepLanes(sim, events, tanksOf) {
  const { state } = sim;
  if (state.objective.kind !== "push" || state.objective.status !== "active") return;
  const { lanes } = state;
  openBases(state, events);
  aimSquad(state);
  stepOutposts(state, tanksOf(state), events);
  repairSides(state);
  lanes.clock += SIM.dt;
  if (lanes.clock < lanes.next - EPS) return;
  sendWave(sim, events, tanksOf);
  lanes.next += state.objective.interval;
}

export function disbandLanes(state, start) {
  delete state.lanes;
  state.troops = state.troops.filter((troop) => troop.order.kind !== "post" || state.allies.some((t) => t.id === troop.id));
  for (const troop of state.troops) {
    if (troop.order.kind !== "march") continue;
    const ally = state.allies.some((t) => t.id === troop.id);
    troop.order = ally ? { kind: "follow", side: troop.id % 2 === 0 ? 1 : -1 } : { kind: "march", lane: null, path: [[start[0], start[1]]] };
    troop.leg = 0;
  }
}
