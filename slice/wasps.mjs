import { applyDamage } from "./ballistics.mjs";
import { musterTroop } from "./lanes.mjs";
import { FLIGHT, SIM, TANK, paceOf } from "./tuning.mjs";

const EPS = 1e-9;

export function launchWasp(sim, W, { n, at, facing, stage = "rise", escort = false }, events) {
  const tank = musterTroop(sim, { unit: "wasp", side: "foe", at, facing, order: { kind: "post", silent: true } }, events);
  Object.assign(tank, { swarm: true, flies: true, length: W.size, width: W.size, body: W.body, ...(escort ? { escort: true } : {}) });
  return { id: tank.id, n, stage, age: 0, t: 0, x: at[0], y: at[1], fx: facing[0], fy: facing[1], vx: 0, vy: 0, aim: null, left: 0 };
}

export function flyWasp(w, tank, W, { player: p, home, count }) {
  if (!tank || tank.frozen === true) {
    w.vx = 0;
    w.vy = 0;
    return;
  }
  w.age += SIM.dt;
  w.t += SIM.dt;
  let vx = 0;
  let vy = 0;
  if (w.stage === "inbound") {
    const goal = p ?? home;
    const dx = goal.x - w.x;
    const dy = goal.y - w.y;
    const d = Math.hypot(dx, dy) || 1;
    w.fx = dx / d;
    w.fy = dy / d;
    vx = w.fx * W.inbound * paceOf(tank, "speed");
    vy = w.fy * W.inbound * paceOf(tank, "speed");
    if (d <= W.reach || w.t >= W.life - EPS) Object.assign(w, { stage: "seek", t: 0, age: 0 });
  } else if (w.stage === "rise") {
    const k = W.lift * Math.max(0.2, 1 - w.t / W.rise);
    vx = w.fx * k;
    vy = w.fy * k;
    if (w.t >= W.rise - EPS) Object.assign(w, { stage: "seek", t: 0 });
  } else if (w.stage === "seek") {
    const goal = p ?? home;
    const base = Math.atan2(home.y - goal.y, home.x - goal.x);
    const spread = (w.n - (count - 1) / 2) * 0.62;
    const dx = goal.x + Math.cos(base + spread) * W.orbit - w.x;
    const dy = goal.y + Math.sin(base + spread) * W.orbit - w.y;
    const d = Math.hypot(dx, dy);
    const v = Math.min(W.speed * paceOf(tank, "speed"), d / SIM.dt);
    if (d > EPS) {
      vx = (dx / d) * v;
      vy = (dy / d) * v;
    }
    if (p && w.age >= W.first + w.n * W.every && Math.hypot(p.x - w.x, p.y - w.y) <= W.reach) Object.assign(w, { stage: "mark", t: 0 });
  } else if (w.stage === "mark") {
    if (p === null) Object.assign(w, { stage: "seek", t: 0 });
    else {
      const ax = p.x + p.vx * W.lead - w.x;
      const ay = p.y + p.vy * W.lead - w.y;
      const l = Math.hypot(ax, ay) || 1;
      w.fx = ax / l;
      w.fy = ay / l;
      if (w.t >= W.mark * paceOf(tank, "glint") - EPS) Object.assign(w, { stage: "dive", t: 0, aim: [w.x + ax, w.y + ay], left: l + W.over });
    }
  } else {
    vx = w.fx * W.dive;
    vy = w.fy * W.dive;
    w.left -= W.dive * SIM.dt;
  }
  if (w.stage === "seek" && p) {
    const l = Math.hypot(p.x - w.x, p.y - w.y) || 1;
    w.fx = (p.x - w.x) / l;
    w.fy = (p.y - w.y) / l;
  }
  w.vx = vx;
  w.vy = vy;
  w.x += vx * SIM.dt;
  w.y += vy * SIM.dt;
}

function crash(w, events, at) {
  events.push({ type: "tank-destroyed", at, x: w.x, y: w.y, target: w.id, faction: "enemy", source: "crash", owner: null, by: null });
}

export function strikeWasps(list, W, { at, tanks }, events, { scatter = false, owner = null } = {}) {
  for (const w of list) {
    if (!tanks.some((o) => o.id === w.id && o.sp > 0)) continue;
    if (scatter || (w.age >= W.life && w.stage !== "inbound")) {
      crash(w, events, at);
      continue;
    }
    if (w.stage !== "dive" || w.left > (W.low ?? Infinity) + W.over) continue;
    const hit = tanks.find((o) => o.sp > 0 && o.flies !== true && Math.hypot(o.x - w.x, o.y - w.y) <= (o.body ?? TANK.radius) + W.strike);
    if (hit) {
      events.push({ type: "wasp-struck", at, enemy: w.id, target: hit.id, faction: hit.faction, x: w.x, y: w.y });
      applyDamage(hit, hit.faction === "enemy" ? W.foe : W.damage, events, { at, x: w.x, y: w.y, cause: "ram", zone: null, shell: null, source: "enemy", owner: owner ?? w.id });
    }
    if (hit || w.left <= EPS) crash(w, events, at);
  }
}

export function flightOf(state, id) {
  return state.flights?.find((f) => f.from === id) ?? null;
}

function openFlight(state, from, x, y, count, left) {
  const flight = { from, home: { x, y }, count, left, wasps: [] };
  state.flights = [...(state.flights ?? []), flight];
  return flight;
}

export function truckFlight(state, tank, count) {
  return openFlight(state, tank.id, tank.x, tank.y, count, count);
}

export function releaseWasp(sim, flight, events) {
  const n = flight.count - flight.left;
  const angle = Math.atan2(flight.home.y - sim.state.player.y, flight.home.x - sim.state.player.x) + (n + 0.5 - flight.count / 2) * 0.9;
  flight.left -= 1;
  flight.wasps.push(launchWasp(sim, FLIGHT.wasp, { n, at: [flight.home.x, flight.home.y], facing: [Math.cos(angle), Math.sin(angle)] }, events));
}

export function raidFlight(sim, x, y, count, events) {
  const { state } = sim;
  const { player: p } = state;
  const l = Math.hypot(p.x - x, p.y - y) || 1;
  const facing = [(p.x - x) / l, (p.y - y) / l];
  const flight = openFlight(state, null, x, y, count, 0);
  for (let n = 0; n < count; n += 1) {
    const off = (n - (count - 1) / 2) * FLIGHT.gap;
    const back = Math.abs(off) * 0.6;
    const at = [x - facing[1] * off - facing[0] * back, y + facing[0] * off - facing[1] * back];
    flight.wasps.push(launchWasp(sim, FLIGHT.wasp, { n, at, facing, stage: "inbound" }, events));
  }
  return flight;
}

export function flyFlights(state, events, at) {
  if (!state.flights) return;
  const p = state.alive ? state.player : null;
  const find = (id) => state.enemies.find((t) => t.id === id);
  for (const flight of state.flights) {
    const truck = flight.from === null ? null : find(flight.from);
    if (truck) Object.assign(flight.home, { x: truck.x, y: truck.y });
    flight.wasps = flight.wasps.filter((w) => find(w.id));
    for (const w of flight.wasps) {
      const tank = find(w.id);
      const { stage } = w;
      flyWasp(w, tank, FLIGHT.wasp, { player: p, home: flight.home, count: flight.count });
      if (w.stage === "mark" && stage !== "mark") events.push({ type: "wasp-marked", at, enemy: w.id, x: w.x, y: w.y });
      Object.assign(tank, { x: w.x, y: w.y, fx: w.fx, fy: w.fy, vx: w.vx, vy: w.vy });
    }
  }
  state.flights = state.flights.filter((f) => f.wasps.length > 0 || (f.left > 0 && find(f.from)));
}

export function strikeFlights(state, view, events) {
  for (const flight of state.flights ?? []) {
    const cut = flight.from !== null && !view.tanks.some((t) => t.id === flight.from && t.sp > 0);
    strikeWasps(flight.wasps, FLIGHT.wasp, view, events, { scatter: cut, owner: flight.from });
  }
}
