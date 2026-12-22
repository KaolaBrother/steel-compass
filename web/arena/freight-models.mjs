import { heightAt } from "../../slice/kinematics.mjs";
import { ARENA_VIEW, PROPS } from "../../slice/tuning.mjs";
import { createBuilder } from "./mesh-builder.mjs";

const WIDTH = 2 * PROPS.freight.half - 0.2;

export const FREIGHT_LOOK = Object.freeze({
  bed: Object.freeze([0.17, 0.165, 0.16]),
  sleeper: Object.freeze([0.27, 0.2, 0.14]),
  rail: Object.freeze([0.56, 0.57, 0.6]),
  dead: Object.freeze([0.36, 0.27, 0.2]),
  bedWidth: 3.2,
  gauge: 1.5,
  pitch: 1.6,
  engine: Object.freeze([0.74, 0.36, 0.1]),
  cab: Object.freeze([0.62, 0.29, 0.09]),
  frame: Object.freeze([0.14, 0.14, 0.16]),
  glass: Object.freeze([0.2, 0.28, 0.34]),
  lamp: Object.freeze([1, 0.95, 0.72]),
  stripe: Object.freeze([0.95, 0.78, 0.16]),
  coal: Object.freeze([0.1, 0.1, 0.11]),
  roof: Object.freeze([0.42, 0.43, 0.46]),
  boxes: Object.freeze([Object.freeze([0.55, 0.17, 0.13]), Object.freeze([0.16, 0.38, 0.4]), Object.freeze([0.7, 0.55, 0.22]), Object.freeze([0.3, 0.36, 0.44])]),
  signal: Object.freeze({ body: Object.freeze([0.5, 0.42, 0.34]), post: Object.freeze([0.16, 0.16, 0.18]), every: 12, offset: 2.15, size: 0.42, height: 0.34 }),
  portal: Object.freeze({ body: Object.freeze([0.34, 0.33, 0.34]), top: Object.freeze([0.46, 0.45, 0.46]), dark: Object.freeze([0.05, 0.05, 0.06]), depth: 2.4, wide: 4.6, high: 3.3, leg: 0.7 }),
  parked: -40,
  engineLength: 8.4,
  gap: 0.7,
  wagon: 8,
});

const L = FREIGHT_LOOK;

function laneRing(line, s0, s1, half, offset = 0) {
  const { ax, ay, ux, uy } = line;
  const at = (s, o) => [ax + ux * s - uy * o, ay + uy * s + ux * o];
  return [at(s0, offset - half), at(s1, offset - half), at(s1, offset + half), at(s0, offset + half)];
}

function trackBed(g, line, base, s0, s1, live) {
  g.prism(laneRing(line, s0, s1, L.bedWidth / 2), base - 0.02, base + 0.018, L.bed);
  const count = Math.max(1, Math.round((s1 - s0) / L.pitch));
  const step = (s1 - s0) / count;
  for (let k = 0; k < count; k += 1) {
    const s = s0 + (k + 0.5) * step;
    g.prism(laneRing(line, s - 0.17, s + 0.17, 1.2), base + 0.018, base + 0.06, L.sleeper);
  }
  for (const side of [-1, 1]) g.prism(laneRing(line, s0, s1, 0.07, (side * L.gauge) / 2), base + 0.02, base + 0.13, live ? L.rail : L.dead);
}

function portal(g, line, s, base) {
  const P = L.portal;
  for (const side of [-1, 1]) g.prism(laneRing(line, s - P.depth / 2, s + P.depth / 2, P.leg / 2, side * ((P.wide - P.leg) / 2)), base, base + P.high, P.body, P.top);
  g.prism(laneRing(line, s - P.depth / 2, s + P.depth / 2, P.wide / 2 - P.leg), base + P.high - 0.55, base + P.high, P.body, P.top);
  g.prism(laneRing(line, s - P.depth / 2 - 0.02, s + P.depth / 2 + 0.02, P.wide / 2 - P.leg - 0.02), base + P.high - 0.75, base + P.high - 0.55, L.stripe);
}

export function layRails(g, arena, world, railLine) {
  const beyond = ARENA_VIEW.camera.apronPadding - 2;
  for (const prop of arena.props) {
    if (prop.kind !== "freight") continue;
    const base = heightAt(world, ...prop.path.polyline[0]);
    trackBed(g, prop.line, base, -beyond, prop.line.span + beyond, true);
    for (const s of [0, prop.line.span]) portal(g, prop.line, s, base);
    for (const siding of prop.sidings) {
      const line = railLine(siding);
      trackBed(g, line, base, 0.6, line.span - 0.6, false);
    }
  }
}

function engine(g) {
  const n = L.engineLength;
  g.box(-n / 2, 0.35, 0, n, 0.5, WIDTH, 0, L.frame);
  g.box(-0.12, 0.3, 0, 0.3, 0.75, WIDTH + 0.06, 0, L.stripe);
  g.box(-2.9, 0.85, 0, 4.7, 1.15, WIDTH * 0.72, 0, L.engine);
  g.box(-2.9, 2, 0, 4.3, 0.18, WIDTH * 0.5, 0, L.roof);
  g.box(-1.7, 2.18, 0, 0.5, 0.35, 0.5, 0, L.frame);
  g.box(-6.5, 0.85, 0, 2.5, 1.65, WIDTH * 0.96, 0, L.cab);
  g.box(-6.5, 1.7, 0, 2.54, 0.5, WIDTH * 0.98, 0, L.glass);
  g.box(-6.5, 2.5, 0, 2.8, 0.16, WIDTH, 0, L.roof);
  for (const side of [-1, 1]) g.box(-0.5, 1.35, side * 0.5, 0.18, 0.34, 0.34, 0, L.lamp);
  g.box(-5.2, 2.5, 0, 0.16, 0.3, 0.8, 0, L.lamp);
}

function wagon(g, from, length, k) {
  const mid = from - length / 2;
  const color = L.boxes[k % L.boxes.length];
  g.box(mid, 0.35, 0, length, 0.4, WIDTH * 0.94, 0, L.frame);
  g.box(from + L.gap / 2, 0.45, 0, L.gap + 0.2, 0.2, 0.3, 0, L.frame);
  if (k % 3 === 1) {
    g.box(mid, 0.75, 0, length - 0.3, 1.1, WIDTH, 0, color);
    g.box(mid, 1.85, 0, length - 0.9, 0.22, WIDTH * 0.7, 0, L.coal);
    g.box(mid, 2.07, 0, length * 0.5, 0.2, WIDTH * 0.42, 0, L.coal);
    return;
  }
  const half = (length - 0.5) / 2;
  for (const [side, tint] of [[-1, color], [1, L.boxes[(k + 1) % L.boxes.length]]]) {
    const at = mid + (side * (length - half - 0.1)) / 2;
    g.box(at, 0.75, 0, half, 1.6, WIDTH, 0, tint);
    for (const rib of [-0.3, 0, 0.3]) g.box(at + half * rib, 0.78, 0, 0.12, 1.6, WIDTH + 0.05, 0, tint.map((c) => c * 0.72));
  }
}

export function freightBody(prop) {
  const g = createBuilder();
  engine(g);
  const rest = prop.length - L.engineLength;
  const count = Math.max(0, Math.round(rest / L.wagon));
  const each = count === 0 ? 0 : rest / count;
  for (let k = 0; k < count; k += 1) wagon(g, -L.engineLength - k * each - L.gap, each - L.gap, k + prop.id);
  return g;
}

export function signalBody(prop, world) {
  const S = L.signal;
  const { line } = prop;
  const g = createBuilder();
  const base = heightAt(world, line.ax, line.ay);
  const count = Math.floor(line.span / S.every);
  for (let k = 0; k < count; k += 1) {
    const s = ((k + 0.5) * line.span) / count;
    for (const side of [-1, 1]) g.prism(laneRing(line, s - S.size / 2, s + S.size / 2, S.size / 2, side * S.offset), base, base + S.height, S.body);
  }
  return g;
}
