import { STORM } from "./tuning.mjs";

const EPS = 1e-9;

function firstFront(storm) {
  return storm.first ?? STORM.first;
}

export function stormBand(storm, time) {
  if (!storm || time < firstFront(storm) - EPS) return null;
  const front = Math.floor((time - firstFront(storm) + EPS) / STORM.period);
  const s = storm.from - STORM.width / 2 + STORM.speed * (time - firstFront(storm) - front * STORM.period);
  if (s - STORM.width / 2 > storm.to) return null;
  return { front, s, lo: s - STORM.width / 2, hi: s + STORM.width / 2, ux: storm.heading[0], uy: storm.heading[1] };
}

export function stormCrossing(storm) {
  return (storm.to - storm.from + STORM.width) / STORM.speed;
}

export function nextFront(storm, time) {
  if (!storm) return null;
  if (time < firstFront(storm)) return firstFront(storm) - time;
  const front = Math.floor((time - firstFront(storm) + EPS) / STORM.period);
  return firstFront(storm) + (front + 1) * STORM.period - time;
}

export function stormClock(storm, band, time) {
  if (!storm) return null;
  if (band) return { passing: true, seconds: Math.max(0, (storm.to - band.lo) / STORM.speed), total: stormCrossing(storm) };
  return { passing: false, seconds: nextFront(storm, time), total: time < firstFront(storm) ? firstFront(storm) : STORM.period };
}

export function inStorm(band, x, y) {
  if (!band) return false;
  const s = x * band.ux + y * band.uy;
  return s >= band.lo && s <= band.hi;
}

export function stormDepth(band, x, y) {
  if (!band) return -Infinity;
  const s = x * band.ux + y * band.uy;
  return Math.min(s - band.lo, band.hi - s);
}

export function stormCuts(band, ax, ay, bx, by) {
  if (!band) return false;
  const dx = bx - ax;
  const dy = by - ay;
  if (dx * dx + dy * dy <= STORM.sight * STORM.sight) return false;
  const pa = ax * band.ux + ay * band.uy;
  const pb = bx * band.ux + by * band.uy;
  return Math.max(pa, pb) >= band.lo && Math.min(pa, pb) <= band.hi;
}

export function smokeCuts(clouds, ax, ay, bx, by) {
  if (!clouds || clouds.length === 0) return false;
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  for (const c of clouds) {
    let t = l2 > 0 ? ((c.x - ax) * dx + (c.y - ay) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + dx * t - c.x;
    const ey = ay + dy * t - c.y;
    if (ex * ex + ey * ey <= c.radius * c.radius) return true;
  }
  return false;
}
