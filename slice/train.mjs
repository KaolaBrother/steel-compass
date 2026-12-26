import { applyDamage, armTank } from "./ballistics.mjs";
import { createTroop } from "./ai/troops.mjs";
import { createTank } from "./kinematics.mjs";
import { enlist, freeSpot, musterTroop } from "./lanes.mjs";
import { SIM, TANK, TRAIN, paceOf } from "./tuning.mjs";

const EPS = 1e-9;
const railCache = new WeakMap();

export function measure(points, closed) {
  const line = closed ? [...points, points[0]] : points;
  const at = [0];
  for (let i = 1; i < line.length; i += 1) at.push(at[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  return { line, at, length: at[at.length - 1] };
}

export function along(track, s) {
  const d = Math.max(0, Math.min(track.length, s));
  let i = 1;
  while (i < track.at.length - 1 && track.at[i] < d) i += 1;
  const span = track.at[i] - track.at[i - 1];
  const k = span > EPS ? (d - track.at[i - 1]) / span : 0;
  const [ax, ay] = track.line[i - 1];
  const [bx, by] = track.line[i];
  return [ax + (bx - ax) * k, ay + (by - ay) * k];
}

export function measureRail(rail) {
  let out = railCache.get(rail);
  if (out) return out;
  const loop = measure(rail.loop, true);
  out = {
    entry: measure(rail.entry, false),
    loop,
    spurs: rail.spurs.map((spur) => {
      const k = rail.loop.findIndex(([x, y]) => Math.hypot(x - spur.path[0][0], y - spur.path[0][1]) < 1e-6);
      if (k < 0) throw new Error(`the spur ${spur.name} does not leave the loop at one of its points`);
      return { name: spur.name, lever: spur.lever, fork: loop.at[k], track: measure(spur.path, false) };
    }),
  };
  railCache.set(rail, out);
  return out;
}

function mainAt(rail, s) {
  if (s <= rail.entry.length) return along(rail.entry, s);
  return along(rail.loop, (s - rail.entry.length) % rail.loop.length);
}

export function trackAt(rail, route, s) {
  if (route !== null && s > route.at) return along(rail.spurs[route.spur].track, s - route.at);
  return mainAt(rail, s);
}

function pose(rail, route, s) {
  const [x, y] = trackAt(rail, route, s);
  const [ax, ay] = trackAt(rail, route, s + 0.8);
  const [bx, by] = trackAt(rail, route, Math.max(0, s - 0.8));
  const d = Math.hypot(ax - bx, ay - by);
  return d > EPS ? { x, y, fx: (ax - bx) / d, fy: (ay - by) / d } : { x, y, fx: 1, fy: 0 };
}

export function railOf(ctx) {
  return measureRail(ctx.stage.arena.boss.rail);
}

function crossed(rail, spur, from, to) {
  const base = rail.entry.length + spur.fork;
  const lap = Math.floor((to - base) / rail.loop.length);
  const at = base + lap * rail.loop.length;
  return lap >= 0 && from < at && to >= at ? at : null;
}

function shape(t) {
  t.length = TRAIN.length;
  t.width = TRAIN.width;
  t.body = TRAIN.body;
}

function put(t, p) {
  t.x = p.x;
  t.y = p.y;
  t.fx = p.fx;
  t.fy = p.fy;
}

export function createTrain(world, at, { id, heading }) {
  const l = Math.hypot(heading[0], heading[1]) || 1;
  const t = armTank(createTank(world, { id, faction: "enemy", hull: "train", x: at[0], y: at[1], fx: heading[0] / l, fy: heading[1] / l }), "train");
  t.variant = "boss";
  t.boss = "train";
  shape(t);
  t.weak = { ...TRAIN.weak };
  t.spFloor = TRAIN.thresholds[0] ?? 0;
  t.invincible = Infinity;
  t.marked = true;
  t.train = {
    s: 0,
    speed: 0,
    cars: TRAIN.cars.map((unit, k) => ({ unit, offset: (k + 1) * TRAIN.spacing, id: null, lost: false })),
    route: null,
    hold: 0,
    levers: null,
    rammed: [],
    drop: TRAIN.drop.first,
    lastHit: null,
  };
  return t;
}

function carsOut(state, t) {
  return t.train.cars.flatMap((car) => {
    const tank = car.id === null || car.lost ? null : state.enemies.find((e) => e.id === car.id);
    return tank ? [{ car, tank }] : [];
  });
}

export function carsLost(t) {
  return t.train.cars.filter((c) => c.lost).length;
}

function rolling(duel) {
  return duel.stage === "entrance" || duel.stage === "fight";
}

function stepLevers(rail, state, t, events, at) {
  const w = t.train;
  const p = state.alive ? state.player : null;
  w.levers.forEach((lever, k) => {
    const spur = rail.spurs[k];
    lever.lock = Math.max(0, lever.lock - SIM.dt);
    if (lever.lock > 0 || w.route !== null) return;
    const near = p !== null && Math.hypot(p.x - spur.lever[0], p.y - spur.lever[1]) <= TRAIN.lever.radius;
    if (!near) {
      lever.fill = 0;
      lever.armed = true;
      return;
    }
    if (lever.armed === false) return;
    lever.fill = Math.min(1, lever.fill + SIM.dt / TRAIN.lever.seconds);
    if (lever.fill < 1 - EPS) return;
    lever.fill = 0;
    lever.armed = false;
    lever.thrown = !lever.thrown;
    events.push({ type: "switch-thrown", at, spur: k, name: spur.name, thrown: lever.thrown, x: spur.lever[0], y: spur.lever[1] });
  });
}

function setOpen(t, open, cause, events, at) {
  t.weak = { ...(open ? TRAIN.open : TRAIN.weak) };
  events.push({ type: open ? "duel-weak-window-opened" : "duel-weak-window-closed", at, enemy: t.id, x: t.x, y: t.y, cause, ...(open ? { duration: TRAIN.stop } : {}) });
}

function topSpeed(duel, t) {
  return (TRAIN.speed + TRAIN.gain * carsLost(t)) * (duel.phase > 0 ? TRAIN.rush : 1) * paceOf(t, "speed");
}

function advance(rail, duel, t, events, at) {
  const w = t.train;
  const top = topSpeed(duel, t);
  if (w.route === null) {
    w.speed = Math.min(top, w.speed + TRAIN.accel * SIM.dt);
    const to = w.s + w.speed * SIM.dt;
    for (let k = 0; k < rail.spurs.length && w.route === null; k += 1) {
      if (!w.levers[k].thrown) continue;
      const fork = crossed(rail, rail.spurs[k], w.s, to);
      if (fork === null) continue;
      w.route = { spur: k, at: fork, stage: "in" };
      events.push({ type: "train-diverted", at, enemy: t.id, spur: k, name: rail.spurs[k].name, x: t.x, y: t.y });
    }
    w.s = to;
    return;
  }
  const { route } = w;
  if (route.stage === "in") {
    const left = route.at + rail.spurs[route.spur].track.length - TRAIN.length / 2 - w.s;
    w.speed = Math.max(0.4, Math.min(top, w.speed + TRAIN.accel * SIM.dt, Math.sqrt(2 * TRAIN.accel * Math.max(0, left))));
    w.s += Math.min(left, w.speed * SIM.dt);
    if (left - w.speed * SIM.dt > EPS) return;
    w.speed = 0;
    w.hold = TRAIN.stop;
    route.stage = "held";
    setOpen(t, true, "siding", events, at);
    return;
  }
  if (route.stage === "held") {
    w.hold = Math.max(0, w.hold - SIM.dt);
    if (w.hold > EPS) return;
    route.stage = "out";
    setOpen(t, false, "siding", events, at);
    return;
  }
  w.speed = -Math.min(TRAIN.back, -Math.min(0, w.speed) + TRAIN.accel * SIM.dt);
  w.s += w.speed * SIM.dt;
  if (w.s > route.at - 0.2) return;
  const lever = w.levers[route.spur];
  lever.thrown = false;
  lever.fill = 0;
  lever.lock = TRAIN.lever.lock;
  w.route = null;
  w.speed = 0;
  events.push({ type: "switch-thrown", at, spur: route.spur, name: rail.spurs[route.spur].name, thrown: false, x: rail.spurs[route.spur].lever[0], y: rail.spurs[route.spur].lever[1] });
}

function settle(rail, state, t) {
  const w = t.train;
  const sign = w.speed < 0 ? -1 : 1;
  const line = [{ tank: t, s: w.s }, ...carsOut(state, t).map(({ car, tank }) => ({ tank, s: w.s - car.offset }))];
  for (const { tank, s } of line) {
    put(tank, pose(rail, w.route, s));
    tank.vx = tank.fx * Math.abs(w.speed) * sign;
    tank.vy = tank.fy * Math.abs(w.speed) * sign;
  }
}

function muster(sim, rail, t, events) {
  const w = t.train;
  for (const car of w.cars) {
    if (car.id !== null || w.s - car.offset < 0) continue;
    const p = pose(rail, w.route, w.s - car.offset);
    const tank = musterTroop(sim, { unit: car.unit, side: "foe", at: [p.x, p.y], facing: [p.fx, p.fy], order: { kind: "post", silent: car.unit !== "gun-car" } }, events);
    shape(tank);
    tank.escort = true;
    tank.car = true;
    tank.carrier = TRAIN.loot[car.unit];
    if (t.tough !== undefined) tank.tough = t.tough;
    car.id = tank.id;
  }
}

function dropTroops(sim, duel, t, events, { tanksOf, spawn }) {
  const { ctx, state } = sim;
  const w = t.train;
  const D = TRAIN.drop;
  if (duel.stage !== "fight") return;
  const coach = carsOut(state, t).find(({ car }) => car.unit === "troop-car");
  if (!coach) return;
  w.drop = Math.max(0, w.drop - SIM.dt);
  if (w.drop > EPS) return;
  const crew = state.enemies.filter((e) => e.escort === true && e.car !== true && !e.relief).length;
  w.drop = D.every;
  if (crew + D.units.length > D.most) return;
  const { tank } = coach;
  events.push({ type: "train-unloaded", at: state.time, enemy: tank.id, x: tank.x, y: tank.y, count: D.units.length });
  D.units.forEach((unit, k) => {
    const side = k % 2 === 0 ? D.side : -D.side;
    const at = freeSpot(ctx, tanksOf(state), tank.x - tank.fy * side, tank.y + tank.fx * side);
    if (at !== null) spawn({ unit, role: k % 2 === 0 ? "assault" : "hunter", sp: D.sp, escort: true }, at);
  });
}

export function trainLive(sim, t, events, hooks) {
  const { ctx, state } = sim;
  const { duel } = state;
  const rail = railOf(ctx);
  const w = t.train;
  if (w.levers === null) w.levers = rail.spurs.map(() => ({ thrown: false, fill: 0, lock: 0, armed: true }));
  enlist(state);
  if (duel.phase > 0 && !state.troops.some((x) => x.id === t.id)) state.troops.push(createTroop(t, { kind: "post" }));
  if (!rolling(duel)) return;
  muster(sim, rail, t, events);
  dropTroops(sim, duel, t, events, hooks);
}

export function trainAction() {
  return null;
}

export function trainBeforeDrive(ctx, state, duel, t, events, at) {
  const rail = railOf(ctx);
  const w = t.train;
  duel.moving = false;
  duel.navigator.wants = false;
  stepLevers(rail, state, t, events, at);
  if (!rolling(duel)) w.speed = 0;
  else if (t.frozen !== true) advance(rail, duel, t, events, at);
  settle(rail, state, t);
}

export function trainAfterDrive(t, ctx, state) {
  settle(railOf(ctx), state, t);
}

export function trainImpact(ctx, state, duel, t, view, events) {
  const w = t.train;
  const at = view.at;
  const R = TRAIN.ram;
  w.rammed = w.rammed.filter((r) => r.until > at);
  if (!rolling(duel) || Math.abs(w.speed) < R.slow) return;
  const line = w.speed > 0 ? [t] : [carsOut(state, t).at(-1)?.tank ?? t];
  for (const nose of line) {
    const sign = w.speed > 0 ? 1 : -1;
    const ux = nose.fx * sign;
    const uy = nose.fy * sign;
    for (const o of view.tanks) {
      if (o === nose || o.car === true || o === t || !(o.sp > 0) || w.rammed.some((r) => r.id === o.id)) continue;
      const dx = o.x - nose.x;
      const dy = o.y - nose.y;
      const d = Math.hypot(dx, dy);
      if (d > TRAIN.body + (o.body ?? TANK.radius) + R.reach || dx * ux + dy * uy < d * 0.35) continue;
      const side = -dx * uy + dy * ux >= 0 ? 1 : -1;
      o.vx += -uy * side * R.shove + ux * w.speed * sign;
      o.vy += ux * side * R.shove + uy * w.speed * sign;
      w.rammed.push({ id: o.id, until: at + R.again });
      events.push({ type: "train-rammed", at, enemy: t.id, target: o.id, faction: o.faction, x: o.x, y: o.y });
      applyDamage(o, o.faction === "enemy" ? R.foe : R.damage, events, { at, x: o.x, y: o.y, cause: "ram", zone: null, shell: null, source: "enemy", owner: t.id });
    }
  }
}

export function trainHits(ctx, state, duel, t, events, from, at) {
  const w = t.train;
  const end = events.length;
  for (let k = from; k < end; k += 1) {
    const e = events[k];
    if (e.type === "tank-hit" && e.target === t.id && e.damage > 0) w.lastHit = { owner: e.owner ?? null, by: e.by ?? null, cause: e.cause, x: e.x, y: e.y };
    if (e.type !== "tank-destroyed") continue;
    const car = w.cars.find((c) => c.id === e.target && !c.lost);
    if (!car) continue;
    car.lost = true;
    events.push({ type: "car-destroyed", at, enemy: t.id, car: car.id, unit: car.unit, left: w.cars.filter((c) => !c.lost).length, x: e.x, y: e.y });
  }
}

export function interruptTrain(boss, events, at, cause) {
  const w = boss.train;
  if (w.route?.stage === "held") {
    w.hold = 0;
    w.route.stage = "out";
    setOpen(boss, false, cause, events, at);
  }
  w.speed = 0;
}

export function trainPhase(boss, duel) {
  boss.spFloor = TRAIN.thresholds[duel.phase] ?? 0;
}

export function trainBroken(boss) {
  return boss.sp <= boss.spFloor + EPS;
}

export function trainDown(boss) {
  return boss.sp <= EPS;
}

export function trainCause(boss) {
  return boss.train.lastHit?.cause ?? "shell";
}

export function trainSummary(boss) {
  const w = boss?.train ?? null;
  return {
    attack: null,
    speed: w ? w.speed : 0,
    held: w ? w.hold : 0,
    route: w?.route ? { spur: w.route.spur, stage: w.route.stage } : null,
    cars: w ? w.cars.map((c) => ({ unit: c.unit, id: c.id, lost: c.lost })) : [],
    levers: w?.levers ? w.levers.map((l) => ({ thrown: l.thrown, fill: l.fill, locked: l.lock > 0 })) : [],
  };
}
