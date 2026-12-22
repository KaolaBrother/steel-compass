import { navCellIndex } from "./arena/compile.mjs";
import { ARENA, HULLS, PROPS, SIM, TANK } from "./tuning.mjs";

const T = PROPS.freight;
const REACH = T.half + TANK.radius + T.margin;
const CRUSH = T.half + TANK.radius * T.bite;
const CAP = T.segment / 2 + T.half;

export function railParts(line) {
  const count = Math.max(1, Math.round(line.span / T.segment));
  const step = line.span / count;
  const at = (s) => [line.ax + line.ux * s, line.ay + line.uy * s];
  return Array.from({ length: count }, (_, k) => ({ mid: (k + 0.5) * step, a: at(k * step), b: at((k + 1) * step) }));
}

export function freightNose(q, s, time) {
  return (time - s.next) * q.speed;
}

export function freightCovers(q, s, mid, time) {
  const nose = freightNose(q, s, time);
  return mid <= nose - CAP && mid >= nose - q.length + CAP;
}

export function freightDone(q, s, time) {
  return freightNose(q, s, time) - q.length >= q.line.span;
}

export function freightCrushes(q, s, tank, time) {
  const { line } = q;
  const nose = Math.min(freightNose(q, s, time), line.span);
  if (nose <= 0 || nose >= line.span) return false;
  const x = tank.x - line.ax;
  const y = tank.y - line.ay;
  const along = x * line.ux + y * line.uy;
  const lat = y * line.ux - x * line.uy;
  return along <= nose + TANK.radius * T.bite && along >= nose - 2 * CAP && lat < CRUSH && lat > -CRUSH;
}

export function liveRails(props, state, time) {
  const out = [];
  for (const q of props) {
    if (q.kind !== "freight") continue;
    const s = state.props[q.id];
    const nose = freightNose(q, s, time);
    if (nose < -T.look * q.speed) continue;
    out.push({ line: q.line, speed: q.speed, nose, tail: nose - q.length });
  }
  return out;
}

export function onTrack(props, x, y, pad = 0) {
  return props.some((q) => {
    if (q.kind !== "freight") return false;
    const { line } = q;
    const dx = x - line.ax;
    const dy = y - line.ay;
    const along = dx * line.ux + dy * line.uy;
    return along >= 0 && along <= line.span && Math.abs(dy * line.ux - dx * line.uy) < T.half + pad;
  });
}

function place(rail, x, y) {
  const { line } = rail;
  const dx = x - line.ax;
  const dy = y - line.ay;
  return { along: dx * line.ux + dy * line.uy, lat: dy * line.ux - dx * line.uy };
}

function free(nav, x, y) {
  const i = navCellIndex(nav, x, y);
  return i >= 0 && nav.blocked[i] === 0;
}

export function railEscape(planner, tank, lead = T.lead) {
  if (!planner.rails) return null;
  for (const rail of planner.rails) {
    const { along, lat } = place(rail, tank.x, tank.y);
    if (lat >= REACH || lat <= -REACH || along < rail.tail - TANK.radius || along > rail.line.span + TANK.radius) continue;
    if ((along - rail.nose) / rail.speed > lead) continue;
    const { ux, uy } = rail.line;
    const drift = -tank.fx * uy + tank.fy * ux;
    const near = lat > T.half / 2 || (lat > -T.half / 2 && drift >= 0) ? 1 : -1;
    for (const side of [near, -near]) {
      for (const shift of [0, 2, -2, 4, -4]) {
        const to = side * (REACH + ARENA.navCell);
        const x = tank.x - uy * (to - lat) + ux * shift;
        const y = tank.y + ux * (to - lat) + uy * shift;
        if (free(planner.nav, x, y)) return { at: [x, y], radius: ARENA.navCell / 2 };
      }
    }
  }
  return null;
}

export function railHold(planner, tank, dir) {
  if (!planner.rails) return false;
  const pace = (HULLS[tank.hull]?.topSpeed ?? T.pace) * (tank.mods?.speed ?? 1);
  for (const rail of planner.rails) {
    const { along, lat } = place(rail, tank.x, tank.y);
    const gap = Math.abs(lat) - REACH;
    if (gap < 0) continue;
    const { ux, uy } = rail.line;
    const toward = (dir.y * ux - dir.x * uy) * (lat > 0 ? -1 : 1);
    if (toward <= 0 || gap > T.stop * toward) continue;
    const at = along + ((dir.x * ux + dir.y * uy) * gap) / toward;
    if (at < rail.tail - TANK.radius || at > rail.line.span + TANK.radius) continue;
    const across = (gap + 2 * REACH) / (toward * pace);
    if ((at - rail.nose) / rail.speed <= across + T.spare) return true;
  }
  return false;
}
