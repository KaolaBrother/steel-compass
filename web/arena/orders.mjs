import { findPath } from "../../slice/nav.mjs";
import { stormCuts } from "../../slice/weather.mjs";

function selectable(state, t) {
  const p = state.player;
  return t && t.sp > 0 && !t.hidden && (t.strongpoint || t === state.gunboat || !stormCuts(state.world.storm, p.x, p.y, t.x, t.y));
}

function tappedEnemy(state, project, x, y, tolerance) {
  let nearest = null;
  let best = Infinity;
  for (const t of [...state.enemies, ...state.strongpoints, state.gunboat]) {
    if (!selectable(state, t)) continue;
    const centre = project(t.x, t.y, t.h + 0.65);
    const edge = project(t.x + 1.25, t.y, t.h + 0.65);
    const d = Math.hypot(x - centre.x, y - centre.y);
    if (d < best && d <= Math.max(tolerance, Math.abs(edge.x - centre.x))) {
      nearest = t;
      best = d;
    }
  }
  return nearest;
}

export function createOrders({ simulation, project, unproject }) {
  let route = null;
  let target = null;

  function reset() {
    route = null;
    target = null;
  }

  function tap(x, y, touch) {
    const sim = simulation();
    if (!sim?.state.alive) return;
    const { state, ctx } = sim;
    target = tappedEnemy(state, project, x, y, touch ? 23 : 14);
    if (target) return;
    const point = unproject(x, y);
    const p = state.player;
    route = point && findPath(ctx.planner, [p.x, p.y], [point.x, point.y]);
    route?.points.shift();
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
    if (aiming || !selectable(state, target)) target = null;
    if (!target) return;
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    action.aimPoint = { x: target.x, y: target.y };
    action.aim = { x: Math.round(127 * dx / d), y: Math.round(127 * dy / d) };
    if (state.playerFc.reload === 0 && p.tx * dx + p.ty * dy >= 0.9998 * d) {
      action.fire = true;
      target = null;
    }
  }

  return { tap, apply, reset, busy: () => !!(route || target) };
}
