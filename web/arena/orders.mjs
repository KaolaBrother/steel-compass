import { aloft } from "../../slice/fire-control.mjs";
import { findPath } from "../../slice/nav.mjs";
import { stormCuts } from "../../slice/weather.mjs";
import { isBase } from "./sides.mjs";

function selectable(state, t) {
  const p = state.player;
  return t && t.sp > 0 && !t.hidden && t.faction !== "player" && (t.strongpoint || t === state.gunboat || !stormCuts(state.world.storm, p.x, p.y, t.x, t.y));
}

function tappedEnemy(state, project, x, y) {
  let nearest = null;
  let best = Infinity;
  for (const t of [...state.enemies, ...state.strongpoints, state.gunboat]) {
    if (!selectable(state, t)) continue;
    const up = t.h + (t.air ?? 0) + 0.65;
    const centre = project(t.x, t.y, up);
    const edge = project(t.x + 1.25, t.y, up);
    const d = Math.hypot(x - centre.x, y - centre.y);
    if (d < best && d <= Math.max(14, Math.abs(edge.x - centre.x))) {
      nearest = t;
      best = d;
    }
  }
  return nearest;
}

const shielded = (t) => isBase(t) && t.invincible === Infinity;

function tappedCaptive(state, project, x, y) {
  return (state.allies ?? []).find((t) => {
    if (t.captive !== true || !(t.sp > 0)) return false;
    const centre = project(t.x, t.y, t.h + 0.65);
    const edge = project(t.x + 1.25, t.y, t.h + 0.65);
    return Math.hypot(x - centre.x, y - centre.y) <= Math.max(14, Math.abs(edge.x - centre.x));
  }) ?? null;
}

const charged = (state) => state.bigGun.charges >= 1;

function autoTarget(state) {
  const id = state.playerFc.target;
  if (id === null) return null;
  return [...state.enemies, ...state.strongpoints, state.gunboat].find((t) => t?.id === id) ?? null;
}

export function createOrders({ simulation, project, unproject, onEmpty = () => {}, onShielded = () => {}, onCaptive = () => {} }) {
  let route = null;
  let target = null;
  const taps = [];

  function reset() {
    route = null;
    target = null;
    taps.length = 0;
  }

  function tap(x, y, touch) {
    const sim = simulation();
    if (!sim?.state.alive) return;
    const { state, ctx } = sim;
    const aimed = tappedEnemy(state, project, x, y);
    if (aimed && shielded(aimed)) return onShielded(aimed);
    const captive = aimed ? null : tappedCaptive(state, project, x, y);
    if (captive) onCaptive(captive);
    if (touch && !(aimed?.air > 0)) {
      if (captive) return;
      const point = unproject(x, y);
      if (!point) return;
      if (!charged(state)) return onEmpty();
      route = null;
      target = null;
      taps.push(point);
      return;
    }
    taps.length = 0;
    target = aimed;
    if (target && !charged(state)) {
      target = null;
      return onEmpty();
    }
    if (target) return;
    const point = unproject(x, y);
    const p = state.player;
    route = point && findPath(ctx.planner, [p.x, p.y], [point.x, point.y]);
    route?.points.shift();
  }

  function fire() {
    const sim = simulation();
    if (!sim?.state.alive) return;
    const { state } = sim;
    if (!charged(state)) return onEmpty();
    const auto = autoTarget(state);
    if (auto && taps.length === 0) {
      target = auto;
      return;
    }
    const p = state.player;
    taps.push({ x: p.x + p.tx * 10, y: p.y + p.ty * 10 });
  }

  function apply(action, steering, aiming) {
    const sim = simulation();
    if (!sim?.state.alive) return reset();
    const { state, ctx } = sim;
    const p = state.player;
    if (steering) route = null;
    if (route && route.revision !== ctx.planner.revision) {
      route = findPath(ctx.planner, [p.x, p.y], route.points.at(-1));
      route?.points.shift();
    }
    while (route?.points.length) {
      const [x, y] = route.points[0];
      const dx = x - p.x;
      const dy = y - p.y;
      const d = Math.hypot(dx, dy);
      if (d > (route.points.length > 1 ? 0.6 : 0.25)) {
        const speed = 127 / Math.max(d, 1.8);
        action.move = { x: Math.round(dx * speed), y: Math.round(dy * speed) };
        break;
      }
      route.points.shift();
    }
    if (!route?.points.length) route = null;
    if (aiming) taps.length = 0;
    if (aiming || !selectable(state, target)) target = null;
    const point = taps[0] ?? target;
    if (!point) return;
    if (!charged(state)) {
      taps.length = 0;
      target = null;
      return onEmpty();
    }
    const dx = point.x - p.x;
    const dy = point.y - p.y;
    const d = Math.hypot(dx, dy);
    action.aimPoint = { x: point.x, y: point.y };
    if (d > 0) action.aim = { x: Math.round(127 * dx / d), y: Math.round(127 * dy / d) };
    if (state.playerFc.reload === 0 && !aloft(point) && p.tx * dx + p.ty * dy >= 0.9998 * d) {
      action.fire = true;
      taps.shift();
      target = null;
    }
  }

  return { tap, fire, apply, reset, busy: () => !!(route || target || taps.length) };
}
