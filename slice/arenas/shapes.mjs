import { polygon, ramp } from "../arena/spec.mjs";

const DEG = Math.PI / 180;

export const round = (v) => Math.round(v * 100) / 100;

export function along(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export function polar([cx, cy], radius, degrees) {
  return [round(cx + Math.cos(degrees * DEG) * radius), round(cy + Math.sin(degrees * DEG) * radius)];
}

export function rampOn(a, b, t0, t1, length) {
  const p = along(a, b, t0);
  const q = along(a, b, t1);
  const ex = q[0] - p[0];
  const ey = q[1] - p[1];
  const l = Math.hypot(ex, ey);
  const ox = (ey / l) * length;
  const oy = (-ex / l) * length;
  return ramp({ from: 0, to: 1, quad: [[p[0] + ox, p[1] + oy], [q[0] + ox, q[1] + oy], q, p] });
}

export function band(centre, inner, outer, from, to, step = 5) {
  const pts = [];
  for (let a = from; a <= to + 1e-9; a += step) pts.push(polar(centre, typeof outer === "function" ? outer(a) : outer, a));
  for (let a = to; a >= from - 1e-9; a -= step) pts.push(polar(centre, typeof inner === "function" ? inner(a) : inner, a));
  return polygon(pts);
}

export function lane(a, b, width) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  const ox = (-dy / l) * (width / 2);
  const oy = (dx / l) * (width / 2);
  return polygon([
    [round(a[0] + ox), round(a[1] + oy)],
    [round(b[0] + ox), round(b[1] + oy)],
    [round(b[0] - ox), round(b[1] - oy)],
    [round(a[0] - ox), round(a[1] - oy)],
  ]);
}

export function road(path, width) {
  return path.slice(1).map((to, k) => {
    const from = path[k];
    const over = width / 8 / Math.hypot(to[0] - from[0], to[1] - from[1]);
    return lane(along(from, to, k === 0 ? 0 : -over), along(from, to, k === path.length - 2 ? 1 : 1 + over), width);
  });
}
