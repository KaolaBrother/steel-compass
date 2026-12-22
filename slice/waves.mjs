import { createTroop, troopSpot } from "./ai/troops.mjs";
import { enlist, freeSpot, musterTroop } from "./lanes.mjs";
import { ALLIED_WAVES } from "./tuning.mjs";

const EPS = 1e-9;

export function wavesOf(stage, phase) {
  return stage.phases[phase]?.waves ?? null;
}

export function manStrongpoint(state, s, gun) {
  s.gun = gun;
  enlist(state);
  state.troops.push(createTroop(s, { kind: "post" }));
}

export function startWaves(sim) {
  const { stage, state } = sim;
  if (state.troops) state.troops = state.troops.filter((troop) => troop.order.kind !== "post" || state.strongpoints.some((s) => s.id === troop.id) || state.allies.some((t) => t.id === troop.id));
  const plan = wavesOf(stage, state.phase);
  if (plan === null) {
    delete state.waves;
    return;
  }
  enlist(state);
  state.waves = { sent: state.waves?.sent ?? 0, next: state.time + (plan.first ?? ALLIED_WAVES.first), open: null };
}

function openRoutes(state, plan) {
  return plan.routes.map((route) => !state.strongpoints.some((s) => s.name === route.gun && s.sp > 0));
}

function leadRoute(state, plan, open) {
  const free = open.includes(true);
  let best = 0;
  let bestD = Infinity;
  plan.routes.forEach((route, k) => {
    if (free && !open[k]) return;
    const [x, y] = route.path[0];
    const d = Math.hypot(state.player.x - x, state.player.y - y);
    if (d < bestD) {
      best = k;
      bestD = d;
    }
  });
  return best;
}

function routeOrder(plan, open, k) {
  const route = plan.routes[k];
  return open[k] ? { kind: "march", lane: null, route: k, path: route.path.map((p) => [...p]), stand: ALLIED_WAVES.stand, abeam: ALLIED_WAVES.abeam } : { kind: "march", lane: null, route: k, path: [[...route.wait]], reach: ALLIED_WAVES.reach };
}

function nearestLeg(path, tank) {
  let best = 0;
  for (let i = 1; i < path.length; i += 1) if (Math.hypot(path[i][0] - tank.x, path[i][1] - tank.y) < Math.hypot(path[best][0] - tank.x, path[best][1] - tank.y)) best = i;
  return best;
}

function redirect(state, plan, open) {
  const lead = leadRoute(state, plan, open);
  for (const troop of state.troops) {
    const { route } = troop.order;
    if (route === undefined) continue;
    const tank = state.allies.find((t) => t.id === troop.id);
    if (!tank) continue;
    troop.order = routeOrder(plan, open, open[route] || !open.includes(true) ? route : lead);
    troop.leg = nearestLeg(troop.order.path, tank);
  }
}

export function stepWaves(sim, events, tanksOf) {
  const { stage, ctx, state } = sim;
  const { waves } = state;
  if (!waves || state.objective.status !== "active") return;
  const plan = wavesOf(stage, state.phase);
  const open = openRoutes(state, plan);
  if (waves.open === null || open.some((o, k) => o !== waves.open[k])) {
    open.forEach((o, k) => {
      const { name, path } = plan.routes[k];
      if (o && waves.open !== null && !waves.open[k]) events.push({ type: "breach-opened", at: state.time, route: k, name, x: path[0][0], y: path[0][1] });
    });
    redirect(state, plan, open);
    waves.open = open;
  }
  if (state.time < waves.next - EPS) return;
  waves.next += plan.every ?? ALLIED_WAVES.every;
  const k = leadRoute(state, plan, open);
  const { from, wait } = plan.routes[k];
  const l = Math.hypot(wait[0] - from[0], wait[1] - from[1]) || 1;
  const facing = [(wait[0] - from[0]) / l, (wait[1] - from[1]) / l];
  const squad = plan.squads[waves.sent % plan.squads.length];
  let room = (plan.cap ?? ALLIED_WAVES.cap) - state.troops.filter((troop) => troop.order.route !== undefined).length;
  squad.forEach((unit, n) => {
    if (room <= 0) return;
    const at = freeSpot(ctx, tanksOf(state), ...troopSpot(from[0], from[1], facing[0], facing[1], n));
    if (at === null) return;
    musterTroop(sim, { unit, side: "own", at, facing, sp: plan.sp ?? null, order: routeOrder(plan, open, k) }, events);
    room -= 1;
  });
  waves.sent += 1;
  events.push({ type: "wave-marched", at: state.time, wave: waves.sent, rank: 0, route: k });
}

export function wavesProblems(plan, openAt) {
  const problems = [];
  if (!Array.isArray(plan.routes) || plan.routes.length === 0) return ["sends allied waves without a route"];
  if (!Array.isArray(plan.squads) || plan.squads.length === 0) problems.push("sends allied waves without a squad");
  for (const { name, from, wait, path } of plan.routes) {
    for (const at of [from, wait, ...(path ?? [])]) if (!Array.isArray(at) || !openAt(at)) problems.push(`puts a point of the route ${name} on blocked ground`);
  }
  return problems;
}

export function crewedStage(stage) {
  const most = {};
  for (const { waves } of stage.phases) {
    for (const squad of waves?.squads ?? []) for (const unit of squad) most[unit] = Math.max(most[unit] ?? 0, Math.min(waves.cap ?? ALLIED_WAVES.cap, 3 * squad.filter((u) => u === unit).length));
  }
  const crew = Object.entries(most).flatMap(([unit, count]) => Array.from({ length: count }, () => ({ unit })));
  return crew.length === 0 ? stage : { ...stage, allies: [...(stage.allies ?? []), ...crew] };
}

export function mirrorWaves(plan, mx) {
  return { ...plan, routes: plan.routes.map((route) => ({ ...route, from: mx(route.from), wait: mx(route.wait), path: route.path.map(mx) })) };
}
