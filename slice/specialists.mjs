import { splash } from "./ballistics.mjs";
import { SIM, SPECIALISTS, difficultyPace } from "./tuning.mjs";

const EPS = 1e-9;

function wardable(tank) {
  return tank.sp > 0 && tank.absorb !== true && tank.armor !== "fortress" && tank.hidden !== true;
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
  const ally = nearestAlly(state, tank, spec.reach, (t) => t.sp > 0 && t.sp < t.spMax && t.marked !== true && t.armor !== "fortress");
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

export function stepSpecialists(sim, targets, events, at) {
  const { state } = sim;
  dropWards(state, events, at);
  const pace = difficultyPace(state.difficulty);
  for (const tank of state.enemies) {
    if (!(tank.sp > 0) || tank.frozen === true) continue;
    if (tank.unit === "aegis") stepWard(state, tank, pace, events, at);
    else if (tank.unit === "mender") stepMend(state, tank, pace, events, at);
    else if (tank.unit === "ram") stepFuse(sim, tank, targets, pace, events, at);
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
