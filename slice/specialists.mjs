import { splash } from "./ballistics.mjs";
import { freeSpot } from "./lanes.mjs";
import { SIM, SPECIALISTS, difficultyPace } from "./tuning.mjs";
import { flightOf, releaseWasp, truckFlight } from "./wasps.mjs";

const EPS = 1e-9;

function wardable(tank) {
  return tank.sp > 0 && tank.absorb !== true && tank.armor !== "fortress" && tank.hidden !== true && tank.flies !== true;
}

function near(a, b, reach) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy <= reach * reach;
}

function nearestAlly(state, tank, reach, fits) {
  let best = null;
  let bestD = reach * reach;
  for (const ally of state.enemies) {
    if (ally === tank || !fits(ally)) continue;
    const d = (ally.x - tank.x) * (ally.x - tank.x) + (ally.y - tank.y) * (ally.y - tank.y);
    if (d > bestD) continue;
    best = ally;
    bestD = d;
  }
  return best;
}

function dropWards(state, events, at) {
  for (const tank of state.enemies) {
    if (tank.warder === undefined) continue;
    if (tank.absorb !== true) {
      delete tank.warder;
      continue;
    }
    if (state.enemies.some((t) => t.id === tank.warder && t.sp > 0)) continue;
    tank.absorb = false;
    delete tank.warder;
    if (tank.sp > 0) events.push({ type: "ward-dropped", at, enemy: tank.id, x: tank.x, y: tank.y });
  }
}

function stepWard(state, tank, pace, events, at) {
  const spec = SPECIALISTS.aegis;
  tank.wardAt ??= at + spec.first;
  if (at < tank.wardAt - EPS) return;
  const ally = nearestAlly(state, tank, spec.reach, (t) => t.unit !== "aegis" && t.unit !== "ram" && wardable(t));
  if (ally === null) return;
  ally.absorb = true;
  ally.warder = tank.id;
  tank.wardAt = at + spec.interval * (pace?.reload ?? 1);
  events.push({ type: "ward-raised", at, enemy: ally.id, by: tank.id, x: ally.x, y: ally.y });
}

function stepMend(state, tank, pace, events, at) {
  const spec = SPECIALISTS.mender;
  tank.mendAt ??= at + spec.interval;
  if (at < tank.mendAt - EPS) return;
  const ally = nearestAlly(state, tank, spec.reach, (t) => t.sp > 0 && t.sp < t.spMax && t.marked !== true && t.armor !== "fortress" && t.flies !== true);
  if (ally === null) return;
  const before = ally.sp;
  ally.sp = Math.min(ally.spMax, ally.sp + spec.sp);
  tank.mendAt = at + spec.interval * (pace?.reload ?? 1);
  events.push({ type: "unit-mended", at, enemy: ally.id, by: tank.id, amount: ally.sp - before, sp: ally.sp, x: ally.x, y: ally.y });
}

function stepFuse(sim, tank, targets, pace, events, at) {
  const spec = SPECIALISTS.ram;
  if (tank.fuse === undefined) {
    const mark = targets.find((t) => t.faction !== tank.faction && t.sp > 0 && near(tank, t, spec.arm) && sim.ctx.visible(tank, t));
    if (!mark) return;
    tank.fuse = spec.fuse * (pace?.glint ?? 1);
    events.push({ type: "ram-armed", at, enemy: tank.id, x: tank.x, y: tank.y, duration: tank.fuse, blast: spec.blast });
    return;
  }
  tank.fuse -= SIM.dt;
  if (tank.fuse > EPS) return;
  tank.sp = 0;
  events.push({ type: "tank-destroyed", at, x: tank.x, y: tank.y, target: tank.id, faction: tank.faction, source: tank.faction, owner: tank.id, by: null });
}

function rally(state, events, at) {
  const { reach } = SPECIALISTS.command;
  const leaders = state.enemies.filter((t) => t.unit === "command" && t.sp > 0 && t.frozen !== true);
  if (leaders.length === 0 && !state.enemies.some((t) => t.rallied !== undefined)) return;
  for (const tank of state.enemies) {
    if (tank.unit === "command" || tank.armor === "fortress" || tank.flies === true) continue;
    const leader = tank.sp > 0 ? leaders.find((l) => near(l, tank, reach)) : undefined;
    if (leader === undefined) {
      delete tank.rallied;
      continue;
    }
    if (tank.rallied === undefined) events.push({ type: "unit-rallied", at, enemy: tank.id, by: leader.id, x: tank.x, y: tank.y });
    tank.rallied = leader.id;
  }
}

function stepUnload(sim, tank, targets, spawn, events, at) {
  const spec = SPECIALISTS.transport;
  if (tank.emptied === true) return;
  if (tank.unloadAt === undefined) {
    if (!targets.some((t) => t.faction !== tank.faction && t.sp > 0 && t.captive !== true && near(tank, t, spec.reach) && sim.ctx.visible(tank, t))) return;
    tank.unloadAt = at + spec.open;
    events.push({ type: "transport-opening", at, enemy: tank.id, x: tank.x, y: tank.y, duration: spec.open });
    return;
  }
  if (at < tank.unloadAt - EPS) return;
  tank.emptied = true;
  let out = 0;
  spec.squad.forEach((unit, k) => {
    const side = k - (spec.squad.length - 1) / 2;
    const spot = freeSpot(sim.ctx, [...targets], tank.x - tank.fx * 2.8 - tank.fy * side * 2.4, tank.y - tank.fy * 2.8 + tank.fx * side * 2.4);
    if (spot === null) return;
    targets.push(spawn({ unit, role: spec.role, sp: spec.sp }, spot));
    out += 1;
  });
  events.push({ type: "transport-emptied", at, enemy: tank.id, x: tank.x, y: tank.y, units: out });
  const brain = sim.state.brains.find((b) => b.id === tank.id);
  if (brain) brain.role = "bulwark";
}

function stepLaunch(sim, tank, pace, events, at) {
  const spec = SPECIALISTS["drone-truck"];
  const { state } = sim;
  const flight = flightOf(state, tank.id);
  if (flight !== null) {
    if (flight.left > 0 && at >= tank.launchAt - EPS) {
      releaseWasp(sim, flight, events);
      tank.launchAt = at + spec.gap;
    }
    if (flight.left === 0) tank.launchAt = at + spec.every * (pace?.reload ?? 1);
    return;
  }
  tank.launchAt ??= at + spec.first;
  if (tank.readyAt === undefined) {
    if (at < tank.launchAt - EPS || !state.alive || !near(tank, state.player, spec.reach)) return;
    const duration = spec.warn * (pace?.glint ?? 1);
    tank.readyAt = at + duration;
    events.push({ type: "drones-readied", at, enemy: tank.id, x: tank.x, y: tank.y, duration });
    return;
  }
  if (at < tank.readyAt - EPS) return;
  delete tank.readyAt;
  tank.launchAt = at;
  const count = spec.count[sim.stage.level >= spec.full ? 1 : 0];
  truckFlight(state, tank, count);
  events.push({ type: "drones-launched", at, enemy: tank.id, x: tank.x, y: tank.y, count });
}

export function stepSpecialists(sim, targets, events, at, { spawn = null } = {}) {
  const { state } = sim;
  dropWards(state, events, at);
  rally(state, events, at);
  const pace = difficultyPace(state.difficulty);
  for (const tank of [...state.enemies]) {
    if (!(tank.sp > 0) || tank.frozen === true) continue;
    if (tank.unit === "aegis") stepWard(state, tank, pace, events, at);
    else if (tank.unit === "mender") stepMend(state, tank, pace, events, at);
    else if (tank.unit === "ram") stepFuse(sim, tank, targets, pace, events, at);
    else if (tank.unit === "drone-truck") stepLaunch(sim, tank, pace, events, at);
    else if (tank.unit === "transport" && spawn !== null) stepUnload(sim, tank, targets, spawn, events, at);
  }
}

export function burstRams(sim, targets, events, at, from) {
  const { ctx, state } = sim;
  const spec = SPECIALISTS.ram;
  for (let k = from; k < events.length; k += 1) {
    const e = events[k];
    if (e.type !== "tank-destroyed") continue;
    const tank = state.enemies.find((t) => t.id === e.target);
    if (!tank || tank.unit !== "ram" || tank.burst === true) continue;
    tank.burst = true;
    const player = state.player.id;
    const owner = e.owner === player || e.by === player ? player : tank.id;
    events.push({ type: "ram-blast", at, enemy: tank.id, owner, x: tank.x, y: tank.y, blast: spec.blast, damage: spec.damage });
    splash(ctx.ballistics, targets, tank.x, tank.y, spec.blast, spec.damage, events, { at, source: "ram", owner, exclude: tank.id, active: ctx.isActive });
  }
}
