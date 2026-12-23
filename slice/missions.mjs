import { musterTroop } from "./lanes.mjs";
import { settle } from "./objectives.mjs";
import { INTERCEPT, RESCUE, SIM, TANK } from "./tuning.mjs";

const EPS = 1e-9;

function near(a, [x, y], reach) {
  const dx = a.x - x;
  const dy = a.y - y;
  return dx * dx + dy * dy <= reach * reach;
}

function troopOf(state, id) {
  return state.troops.find((t) => t.id === id) ?? null;
}

export function startRescue(sim, events, spawn) {
  const { state } = sim;
  for (const captive of state.objective.captives) {
    const tank = musterTroop(sim, { side: "own", unit: captive.unit, at: captive.at, facing: captive.facing, sp: captive.sp, order: { kind: "post" } }, events);
    tank.captive = true;
    tank.invincible = Infinity;
    if (captive.name !== null) tank.name = captive.name;
    captive.id = tank.id;
    for (const guard of captive.guards) spawn({ unit: guard.unit, role: guard.role, sp: guard.sp }, guard.at);
  }
  state.squad.objective = [...state.objective.captives[0].at];
  state.squad.target = null;
}

export function stepRescue(sim, events) {
  const { state } = sim;
  const { objective } = state;
  const at = state.time;
  if (objective.status !== "active") return;
  const p = state.alive ? state.player : null;
  let filled = 0;
  for (const captive of objective.captives) {
    if (captive.freed) {
      filled += 1;
      continue;
    }
    const tank = state.allies.find((t) => t.id === captive.id);
    if (!tank || !(tank.sp > 0)) {
      settle(objective, "lost", "captive", events, at);
      return;
    }
    tank.sp = Math.max(RESCUE.floor, tank.sp - (tank.spMax * SIM.dt) / captive.lasts);
    if (tank.sp <= RESCUE.floor + EPS) {
      captive.brink += SIM.dt;
      if (captive.brink >= RESCUE.brink - EPS) {
        tank.sp = 0;
        events.push({ type: "tank-destroyed", at, x: tank.x, y: tank.y, target: tank.id, faction: tank.faction, source: "captivity", owner: null, by: null });
        settle(objective, "lost", "captive", events, at);
        return;
      }
    } else captive.brink = 0;
    captive.contested = state.enemies.some((t) => t.sp > 0 && t.flies !== true && near(t, captive.at, RESCUE.clear));
    if (p !== null && near(p, captive.at, captive.radius) && !captive.contested) captive.fill = Math.min(captive.seconds, captive.fill + SIM.dt);
    if (captive.fill < captive.seconds - EPS) {
      filled += captive.fill / captive.seconds;
      continue;
    }
    captive.freed = true;
    filled += 1;
    delete tank.captive;
    tank.invincible = 0;
    tank.sp = tank.spMax;
    const troop = troopOf(state, tank.id);
    troop.order = { ...captive.order };
    troop.leg = 0;
    events.push({ type: "captive-freed", at, ally: tank.id, name: captive.name, unit: captive.unit, x: tank.x, y: tank.y });
  }
  const left = objective.captives.filter((c) => !c.freed);
  objective.progress = filled / objective.captives.length;
  objective.markers = left.map((c) => c.at);
  if (left.length === 0) settle(objective, "won", "freed", events, at);
  else if (state.squad.objective[0] !== left[0].at[0] || state.squad.objective[1] !== left[0].at[1]) state.squad.objective = [...left[0].at];
}

export function startIntercept(sim) {
  const { state } = sim;
  const { objective } = state;
  objective.next = state.time + objective.first;
  state.squad.objective = [...(objective.guard ?? objective.path[Math.floor(objective.path.length / 2)])];
  state.squad.target = null;
}

function sendTruck(sim, tanksOf, events) {
  const { state } = sim;
  const { objective } = state;
  const [from, to] = objective.path;
  if (tanksOf(state).some((t) => t.sp > 0 && near(t, from, 2 * TANK.radius))) return;
  const l = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const tank = musterTroop(sim, { side: "foe", unit: "truck", at: from, facing: [(to[0] - from[0]) / l, (to[1] - from[1]) / l], sp: objective.truckSp, order: { kind: "march", side: "foe", lane: null, path: objective.path.slice(1), reach: INTERCEPT.reach, silent: true } }, events);
  tank.pace = { ...(tank.pace ?? { turret: 1 }), speed: objective.speed };
  objective.trucks.push(tank.id);
  objective.sent += 1;
  objective.next = state.time + objective.gap;
}

export function stepIntercept(sim, events, { tanksOf, withdraw }) {
  const { state } = sim;
  const { objective } = state;
  const at = state.time;
  if (objective.status !== "active") return;
  if (objective.sent < objective.count && at >= objective.next - EPS) sendTruck(sim, tanksOf, events);
  const exit = objective.path[objective.path.length - 1];
  const live = [];
  for (const id of objective.trucks) {
    const tank = state.enemies.find((t) => t.id === id && t.sp > 0);
    if (!tank) continue;
    if (!near(tank, exit, INTERCEPT.reach + EPS)) {
      live.push(tank);
      continue;
    }
    objective.escaped += 1;
    withdraw(tank);
    events.push({ type: "truck-escaped", at, enemy: id, x: tank.x, y: tank.y, escaped: objective.escaped, limit: objective.limit });
  }
  objective.trucks = live.map((t) => t.id);
  objective.down = objective.sent - objective.escaped - live.length;
  const progress = (objective.down + objective.escaped) / objective.count;
  if (progress !== objective.progress) {
    objective.progress = progress;
    events.push({ type: "objective-progress", at, kind: "intercept", status: "active", progress, cause: "truck", down: objective.down, escaped: objective.escaped, total: objective.count });
  }
  objective.markers = [...live.map((t) => [t.x, t.y]), exit];
  if (objective.escaped > objective.limit) settle(objective, "lost", "escaped", events, at);
  else if (objective.down + objective.escaped >= objective.count) settle(objective, "won", "stopped", events, at);
}
