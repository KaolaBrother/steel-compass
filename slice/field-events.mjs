import { navCellIndex } from "./arena/compile.mjs";
import { splash } from "./ballistics.mjs";
import { callAir, crowdOf } from "./loadout.mjs";
import { findPath } from "./nav.mjs";
import { spawnPickup } from "./pickups.mjs";
import { DIRECTOR, FIELD } from "./tuning.mjs";
import { flightOf, raidFlight } from "./wasps.mjs";

const EPS = 1e-9;

export const FIELD_KINDS = Object.freeze(["airdrop", "shelling", "bombers", "hauler", "raid"]);

function draw(field) {
  let t = (field.rng + 0x6d2b79f5) >>> 0;
  field.rng = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function take(field, list) {
  return list.splice(Math.floor(draw(field) * list.length), 1)[0];
}

export function createField(kinds, seed) {
  if (!Array.isArray(kinds) || kinds.length === 0) return null;
  const field = { rng: seed >>> 0, plan: [], live: null };
  const left = [...kinds];
  for (const [from, to] of FIELD.at) {
    if (left.length === 0) break;
    const kind = take(field, left);
    field.plan.push({ kind, at: from + draw(field) * (to - from) });
  }
  return field;
}

function openSpot(sim) {
  const { ctx, state } = sim;
  const nav = ctx.planner.nav;
  const p = state.player;
  const [near, far] = FIELD.airdrop.reach;
  for (let tries = 0; tries < FIELD.tries; tries += 1) {
    const angle = draw(state.field) * Math.PI * 2;
    const reach = near + draw(state.field) * (far - near);
    const x = p.x + Math.cos(angle) * reach;
    const y = p.y + Math.sin(angle) * reach;
    const i = navCellIndex(nav, x, y);
    if (i < 0 || nav.blocked[i] !== 0) continue;
    const path = findPath(ctx.planner, [p.x, p.y], [x, y]);
    if (path !== null) return [x, y];
  }
  return null;
}

function edgeSpot(sim) {
  const { ctx, state } = sim;
  const { origin, cell, columns, rows } = ctx.planner.nav;
  const { start, inside } = FIELD.raid;
  const p = state.player;
  const base = draw(state.field) * Math.PI * 2;
  const room = (from, step, low, high) => (step > EPS ? (high - from) / step : step < -EPS ? (low - from) / step : Infinity);
  let best = null;
  for (let k = 0; k < 8; k += 1) {
    const x = Math.cos(base + (k * Math.PI) / 4);
    const y = Math.sin(base + (k * Math.PI) / 4);
    const reach = Math.min(start[1], room(p.x, x, origin[0] + inside, origin[0] + columns * cell - inside), room(p.y, y, origin[1] + inside, origin[1] + rows * cell - inside));
    if (best === null || reach > best.reach) best = { x: p.x + x * reach, y: p.y + y * reach, reach };
    if (reach >= start[0]) break;
  }
  return best;
}

function crowd(state) {
  const foes = state.enemies.filter((t) => t.sp > 0 && t.hidden !== true);
  return foes.length >= FIELD.bombers.foes ? crowdOf(foes, FIELD.bombers.crowd) : null;
}

const START = Object.freeze({
  airdrop(sim, at) {
    const spot = openSpot(sim);
    if (spot === null) return null;
    const { field } = sim.state;
    const drops = [...FIELD.airdrop.drops];
    return { x: spot[0], y: spot[1], until: at + FIELD.airdrop.fall, gifts: [take(field, drops), take(field, drops)] };
  },
  shelling(sim, at) {
    return { left: FIELD.shelling.shells, next: at + FIELD.shelling.lead, mark: null };
  },
  bombers(sim, at, events) {
    const { state } = sim;
    const target = state.air === null ? crowd(state) : null;
    if (target === null) return null;
    callAir(sim, target, events);
    return { x: target.x, y: target.y };
  },
  raid(sim, at, events) {
    const { x, y } = edgeSpot(sim);
    raidFlight(sim, x, y, FIELD.raid.count[sim.stage.level >= FIELD.raid.full ? 1 : 0], events);
    return { x, y };
  },
  hauler(sim, at, events, hooks) {
    const { ctx, state } = sim;
    if (state.enemies.length >= DIRECTOR.field) return null;
    const gates = [...ctx.compiled.markers.gates];
    const entry = take(state.field, gates);
    let exit = null;
    let far = 0;
    for (const gate of gates) {
      const d = Math.hypot(gate.at[0] - entry.at[0], gate.at[1] - entry.at[1]);
      if (d > far && findPath(ctx.planner, entry.at, gate.at) !== null) {
        far = d;
        exit = gate;
      }
    }
    if (exit === null) return null;
    const tank = hooks.haul(entry.name, exit.at);
    if (tank === null) return null;
    tank.loot = [take(state.field, [...FIELD.hauler.drops]), take(state.field, [...FIELD.hauler.drops])];
    return { enemy: tank.id, until: at + FIELD.hauler.stay, exit: [...exit.at], x: tank.x, y: tank.y };
  },
});

function offset(k, count, gap) {
  return (k - (count - 1) / 2) * gap;
}

export function spillGifts(state, gifts, x, y, events, opts) {
  gifts.forEach((type, k) => spawnPickup(state.pickups, type, x + offset(k, gifts.length, FIELD.spill), y, events, opts));
}

const STEP = Object.freeze({
  airdrop(sim, live, at, events) {
    if (at < live.until - EPS) return false;
    spillGifts(sim.state, live.gifts, live.x, live.y, events, { at });
    return true;
  },
  shelling(sim, live, at, events) {
    const { ctx, state } = sim;
    const spec = FIELD.shelling;
    if (live.mark !== null) {
      if (at < live.mark.until - EPS) return false;
      const { x, y } = live.mark;
      live.mark = null;
      live.next = at + spec.gap;
      const hits = splash(ctx.ballistics, state.alive ? [state.player, ...state.enemies] : state.enemies, x, y, spec.blast, spec.damage, events, { at, source: "field", active: ctx.isActive });
      events.push({ type: "field-shell", at, x, y, radius: spec.blast, hits });
      return live.left === 0;
    }
    if (live.left === 0 || state.duel !== null) return true;
    if (!state.alive || state.intermission !== null || at < live.next - EPS) return false;
    const p = state.player;
    const angle = draw(state.field) * Math.PI * 2;
    const reach = draw(state.field) * spec.reach;
    live.left -= 1;
    live.mark = { x: p.x + p.vx * spec.track + Math.cos(angle) * reach, y: p.y + p.vy * spec.track + Math.sin(angle) * reach, until: at + spec.warn, radius: spec.blast, salvo: spec.shells - live.left };
    events.push({ type: "field-shell-mark", at, x: live.mark.x, y: live.mark.y, until: live.mark.until, radius: spec.blast });
    return false;
  },
  bombers(sim) {
    return sim.state.air === null;
  },
  raid(sim) {
    return flightOf(sim.state, null) === null;
  },
  hauler(sim, live, at, events, hooks) {
    const tank = sim.state.enemies.find((t) => t.id === live.enemy);
    if (!tank) return true;
    if (at < live.until - EPS && Math.hypot(tank.x - live.exit[0], tank.y - live.exit[1]) > FIELD.hauler.reach) return false;
    hooks.withdraw(tank);
    events.push({ type: "hauler-escaped", at, enemy: tank.id, x: tank.x, y: tank.y });
    return true;
  },
});

export function stepField(sim, events, at, hooks) {
  const { state } = sim;
  const { field } = state;
  if (!field) return;
  if (field.live !== null) {
    if (STEP[field.live.kind](sim, field.live, at, events, hooks)) field.live = null;
    return;
  }
  const next = field.plan[0];
  if (!next || at < next.at - EPS || !state.alive || state.intermission !== null || state.duel !== null || state.gunboat !== null) return;
  const live = START[next.kind](sim, at, events, hooks);
  if (live === null) {
    next.at = at + FIELD.retry;
    return;
  }
  field.plan.shift();
  field.live = { kind: next.kind, ...live };
  events.push({ type: "field-event", at, event: next.kind, x: live.x ?? state.player.x, y: live.y ?? state.player.y, until: live.until ?? null });
}
