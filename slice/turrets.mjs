import { navCellIndex } from "./arena/compile.mjs";
import { rampAt, spinAt, tierAt } from "./kinematics.mjs";
import { dismissTroop, musterTroop } from "./lanes.mjs";
import { lineDistance, towerOf } from "./launch-tower.mjs";
import { lineOfFire } from "./nav.mjs";
import { onTrack } from "./rails.mjs";
import { SUPPORT, TANK, UNITS, UPGRADES } from "./tuning.mjs";
import { cardLevel } from "./upgrades.mjs";
import { onActiveDeck } from "./world-props.mjs";

const FAN = Object.freeze([3, -3, 2, -2, 4, -4, 1, -1, 5, -5, 0, 6].map((k) => Object.freeze([Math.cos((k * Math.PI) / 6), Math.sin((k * Math.PI) / 6)])));

export function turretsOf(state) {
  return (state.allies ?? []).filter((t) => t.fixed === true);
}

function kitLevel(state) {
  return cardLevel(state.upgrades.picked, "turret-kit");
}

export function turretCap(state) {
  return UPGRADES.turretKit.cap[kitLevel(state) - 1] ?? SUPPORT.turret.cap;
}

function reachOf(tank) {
  return Math.max(tank.body ?? TANK.radius, (tank.length ?? 0) / 2, (tank.width ?? 0) / 2);
}

function crowding(state) {
  const tanks = [state.player, ...state.enemies, ...state.strongpoints, ...(state.allies ?? [])];
  for (const t of [state.convoy, state.gunboat, state.beacon, state.secondBeacon]) if (t) tanks.push(t);
  return tanks.filter((t) => t.sp > 0);
}

export function turretSpot(sim) {
  const { ctx, state } = sim;
  const { planner, world } = ctx;
  const { front, step, rings, gap, apart, road } = SUPPORT.turret;
  const { nav } = planner;
  const p = state.player;
  const tanks = crowding(state);
  const tower = towerOf(ctx.stage, ctx.compiled);
  const convoy = state.convoy ? state.objective.path : null;
  const fits = (x, y) => {
    const i = navCellIndex(nav, x, y);
    if (i < 0 || nav.blocked[i] !== 0 || nav.lane[i] !== 0) return false;
    if (rampAt(world, x, y) || spinAt(world, x, y) || onActiveDeck(ctx.props, x, y) || onTrack(ctx.compiled.props, x, y, TANK.radius)) return false;
    if (tanks.some((t) => Math.hypot(t.x - x, t.y - y) < reachOf(t) + TANK.radius + (t.fixed === true ? apart : gap))) return false;
    if (Math.hypot(tower.x - x, tower.y - y) < SUPPORT.tower.foot + TANK.radius) return false;
    if (convoy && lineDistance(convoy, x, y) < road) return false;
    return lineOfFire(planner, p.x, p.y, p.tier, x, y, tierAt(world, x, y));
  };
  const x0 = p.x + p.fx * front;
  const y0 = p.y + p.fy * front;
  if (fits(x0, y0)) return [x0, y0];
  for (let ring = 1; ring <= rings; ring += 1) {
    for (const [c, s] of FAN) {
      const x = x0 + (p.fx * c - p.fy * s) * ring * step;
      const y = y0 + (p.fy * c + p.fx * s) * ring * step;
      if (fits(x, y)) return [x, y];
    }
  }
  return null;
}

function outfit(turret, level) {
  const kit = UPGRADES.turretKit;
  const spMax = UNITS.turret.sp + (kit.sp[level - 1] ?? 0);
  turret.sp += spMax - turret.spMax;
  turret.spMax = spMax;
  turret.kit = level;
  turret.mods = { reload: kit.reload[level - 1] ?? 1 };
}

export function placeTurret(sim, events) {
  const { state } = sim;
  const at = turretSpot(sim);
  if (at === null) {
    events.push({ type: "turret-refused", at: state.time, x: state.player.x, y: state.player.y });
    return false;
  }
  const p = state.player;
  const standing = turretsOf(state);
  while (standing.length >= turretCap(state)) {
    const old = standing.shift();
    dismissTroop(state, old, state.allies);
    events.push({ type: "turret-removed", at: state.time, turret: old.id, x: old.x, y: old.y });
  }
  const turret = musterTroop(sim, { unit: "turret", side: "own", at, facing: [p.tx, p.ty], order: { kind: "post" } }, events);
  Object.assign(turret, { fixed: true, hx: turret.x, hy: turret.y });
  outfit(turret, kitLevel(state));
  events.push({ type: "turret-placed", at: state.time, turret: turret.id, x: turret.x, y: turret.y, sp: turret.sp, level: turret.kit, standing: standing.length + 1, cap: turretCap(state) });
  return true;
}

export function pinTurrets(state) {
  for (const t of turretsOf(state)) {
    t.x = t.hx;
    t.y = t.hy;
    t.vx = 0;
    t.vy = 0;
  }
}

export function refitTurrets(state) {
  const level = kitLevel(state);
  for (const t of turretsOf(state)) if (t.sp > 0 && t.kit !== level) outfit(t, level);
}
