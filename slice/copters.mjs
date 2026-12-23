import { fireShell } from "./ballistics.mjs";
import { pointInPolygon } from "./geom.mjs";
import { heightAt, tierAt } from "./kinematics.mjs";
import { lineOfFire } from "./nav.mjs";
import { COPTER, GUNS, HULLS, SIM, difficultyPace } from "./tuning.mjs";

const EPS = 1e-9;
const { topSpeed, accel: ACCEL, brake: BRAKE, turnRate } = HULLS.copter;
const TURN = (turnRate * Math.PI) / 180;

function approach(v, goal, step) {
  return goal > v ? Math.min(goal, v + step) : Math.max(goal, v - step);
}

function turnNose(tank, dx, dy, rate) {
  const l = Math.hypot(dx, dy);
  if (l < EPS) return true;
  const have = Math.atan2(tank.fy, tank.fx);
  let off = Math.atan2(dy, dx) - have;
  if (off > Math.PI) off -= 2 * Math.PI;
  if (off < -Math.PI) off += 2 * Math.PI;
  const step = rate * SIM.dt;
  const to = have + Math.max(-step, Math.min(step, off));
  tank.fx = Math.cos(to);
  tank.fy = Math.sin(to);
  tank.tx = tank.fx;
  tank.ty = tank.fy;
  return Math.abs(off) <= step + EPS;
}

function drift(ctx, tank, air) {
  tank.x += tank.vx * SIM.dt;
  tank.y += tank.vy * SIM.dt;
  tank.tier = tierAt(ctx.world, tank.x, tank.y);
  tank.h = approach(tank.h, heightAt(ctx.world, tank.x, tank.y), COPTER.climb * SIM.dt);
  tank.air = approach(tank.air, air, COPTER.climb * SIM.dt);
}

export function hover(ctx, tank, face = null) {
  const v = Math.hypot(tank.vx, tank.vy);
  const k = v < EPS ? 0 : Math.max(0, v - BRAKE * SIM.dt) / v;
  tank.vx *= k;
  tank.vy *= k;
  drift(ctx, tank, COPTER.air.low);
  if (face) turnNose(tank, face.x - tank.x, face.y - tank.y, TURN);
}

export function takeOff(tank) {
  Object.assign(tank, { flies: true, air: COPTER.air.cruise, length: COPTER.length, width: COPTER.width, body: COPTER.body });
  return tank;
}

export function flyTo(ctx, tank, goal, { speed = topSpeed, air = COPTER.air.cruise, face = null, others = [] } = {}) {
  const dx = goal.x - tank.x;
  const dy = goal.y - tank.y;
  const d = Math.hypot(dx, dy);
  const top = Math.min(speed * (tank.pace?.speed ?? 1), Math.sqrt(2 * ACCEL * d));
  let vx = d < EPS ? 0 : (dx / d) * top;
  let vy = d < EPS ? 0 : (dy / d) * top;
  for (const o of others) {
    const gap = Math.hypot(tank.x - o.x, tank.y - o.y);
    if (o === tank || gap >= COPTER.room || gap < EPS) continue;
    const push = (1 - gap / COPTER.room) * speed;
    vx += ((tank.x - o.x) / gap) * push;
    vy += ((tank.y - o.y) / gap) * push;
  }
  const step = ACCEL * SIM.dt;
  tank.vx = approach(tank.vx, vx, step);
  tank.vy = approach(tank.vy, vy, step);
  drift(ctx, tank, air);
  if (face) turnNose(tank, face.x - tank.x, face.y - tank.y, TURN);
  else if (Math.hypot(tank.vx, tank.vy) > 1) turnNose(tank, tank.vx, tank.vy, TURN);
}

function between([low, high], random) {
  return low + (high - low) * random();
}

function clearShot(ctx, tank, p) {
  return ctx.visible(tank, p) && lineOfFire(ctx.planner, tank.x, tank.y, tierAt(ctx.world, tank.x, tank.y), p.x, p.y, p.tier);
}

function roam(sim, tank, c, p, others) {
  const { ctx } = sim;
  const { outline } = ctx.compiled;
  const angle = Math.atan2(tank.y - p.y, tank.x - p.x) + c.turn * COPTER.sweep;
  let x = p.x + Math.cos(angle) * COPTER.orbit;
  let y = p.y + Math.sin(angle) * COPTER.orbit;
  if (!pointInPolygon(outline, x, y)) {
    if (c.flip <= 0) {
      c.turn = -c.turn;
      c.flip = COPTER.flip;
    }
    for (let k = 0; k < 4 && !pointInPolygon(outline, x, y); k += 1) {
      x += (p.x - x) * 0.25;
      y += (p.y - y) * 0.25;
    }
  }
  c.flip = Math.max(0, c.flip - SIM.dt);
  flyTo(ctx, tank, { x, y }, { others });
}

function fire(sim, tank, c, events, at) {
  const { ctx, state } = sim;
  const p = state.player;
  if (c.aim === null) {
    const [low, high] = COPTER.lead;
    const share = low + (high - low) * ctx.random();
    const wait = Math.hypot(p.x - tank.x, p.y - tank.y) / GUNS.chin.speed;
    const x = p.x + p.vx * wait * share - tank.x;
    const y = p.y + p.vy * wait * share - tank.y;
    c.aim = Math.atan2(y, x) + COPTER.spread * (2 * ctx.random() - 1);
  }
  const angle = c.aim + COPTER.fan[c.shots];
  fireShell(state.shells, tank, events, { at, dx: Math.cos(angle), dy: Math.sin(angle), h: heightAt(ctx.world, tank.x, tank.y), from: tank.air });
  c.shots += 1;
}

export function flyCopters(sim, events, at) {
  const { ctx, state } = sim;
  const flock = state.enemies.filter((t) => t.copter !== undefined);
  if (flock.length === 0) return;
  const p = state.player;
  const pace = difficultyPace(state.difficulty);
  for (const tank of flock) {
    const c = tank.copter;
    if (tank.frozen === true) {
      tank.vx = 0;
      tank.vy = 0;
      continue;
    }
    c.t += SIM.dt;
    if (c.stage === "roam") {
      roam(sim, tank, c, p, flock);
      if (!state.alive || c.t < c.wait - EPS) continue;
      const d = Math.hypot(p.x - tank.x, p.y - tank.y);
      if (d < COPTER.near || d > COPTER.far || !clearShot(ctx, tank, p)) continue;
      Object.assign(c, { stage: "halt", t: 0, warned: false });
      continue;
    }
    hover(ctx, tank);
    if (c.stage === "halt") {
      const faced = turnNose(tank, p.x - tank.x, p.y - tank.y, TURN);
      if (!c.warned) {
        if (!faced && c.t < COPTER.patience) continue;
        const lead = COPTER.warn * (pace?.glint ?? 1);
        Object.assign(c, { warned: true, t: 0, until: lead });
        events.push({ type: "barrel-glint", at, owner: tank.id, x: tank.x, y: tank.y, heading: { x: tank.tx, y: tank.ty }, target: p.id, lead });
        continue;
      }
      if (c.t >= c.until - EPS) Object.assign(c, { stage: "burst", t: GUNS.chin.reload, shots: 0, aim: null });
    } else if (c.stage === "burst") {
      if (!state.alive) Object.assign(c, { stage: "rest", t: 0 });
      else if (c.t >= GUNS.chin.reload - EPS) {
        c.t = 0;
        fire(sim, tank, c, events, at);
        if (c.shots >= COPTER.fan.length) Object.assign(c, { stage: "rest", t: 0 });
      }
    } else if (c.t >= COPTER.rest * (pace?.reload ?? 1) - EPS) {
      Object.assign(c, { stage: "roam", t: 0, wait: between(COPTER.roam, ctx.random), turn: ctx.random() < COPTER.swap ? -c.turn : c.turn });
    }
  }
}

export function enterCopter(tank, random) {
  takeOff(tank).copter = { stage: "roam", t: 0, wait: between(COPTER.first, random), turn: random() < 0.5 ? -1 : 1, flip: 0, shots: 0, aim: null, warned: false, until: 0 };
  return tank;
}
