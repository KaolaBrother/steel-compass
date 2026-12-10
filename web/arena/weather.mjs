import { pointInShape } from "../../slice/geom.mjs";
import { ARENA_VIEW } from "../../slice/tuning.mjs";
import { shapeRing } from "./mesh-builder.mjs";

const EPS = 1e-6;

function segmentDistance(px, py, a, b) {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const l2 = ex * ex + ey * ey;
  const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - a[0]) * ex + (py - a[1]) * ey) / l2));
  return Math.hypot(a[0] + ex * t - px, a[1] + ey * t - py);
}

export function distanceOutside(shape, x, y) {
  if (pointInShape(shape, x, y)) return 0;
  if (shape.circle) return Math.hypot(x - shape.circle[0], y - shape.circle[1]) - shape.circle[2];
  const ring = shapeRing(shape);
  let best = Infinity;
  for (let i = 0; i < ring.length; i += 1) best = Math.min(best, segmentDistance(x, y, ring[i], ring[(i + 1) % ring.length]));
  return best;
}

export function fogWeight(banks, x, y, margin = ARENA_VIEW.weather.fog.margin) {
  let w = 0;
  for (const bank of banks) {
    const d = distanceOutside(bank.shape, x, y);
    w = Math.max(w, d <= 0 ? 1 : Math.max(0, 1 - d / margin));
  }
  return w;
}

export function createFogWeather(engine, { arena, base, tuning = ARENA_VIEW.weather.fog }) {
  const banks = arena.cover.filter((c) => c.kind === "fog");
  let from = { density: base.density, color: [...base.color] };
  let weight = 0;
  let distance = 0;
  let written = null;
  let writes = 0;

  function thick() {
    if (!(distance > 0)) return from.density;
    return Math.max(from.density, Math.sqrt(-Math.log(1 - tuning.haze)) / distance);
  }

  function target(w) {
    const k = w * tuning.mix;
    return {
      density: from.density + (thick() - from.density) * w,
      color: from.color.map((c, i) => c + (tuning.color[i] - c) * k),
    };
  }

  function write(force = false) {
    const next = target(weight);
    const same = written
      && Math.abs(written.density - next.density) < EPS
      && written.color.every((c, i) => Math.abs(c - next.color[i]) < EPS);
    if (same && !force) return false;
    if (typeof engine?.set_fog_density === "function") engine.set_fog_density(next.density);
    if (typeof engine?.set_fog_color === "function") engine.set_fog_color(next.color[0], next.color[1], next.color[2]);
    written = next;
    writes += 1;
    return true;
  }

  return {
    banks,
    update(x, y, dt, view = distance) {
      if (banks.length === 0) return false;
      distance = view;
      const want = fogWeight(banks, x, y, tuning.margin);
      const k = Math.min(1, tuning.rate * dt);
      weight += (want - weight) * k;
      if (Math.abs(want - weight) < 1e-4) weight = want;
      return write();
    },
    reset(next = base) {
      from = { density: next.density, color: [...next.color] };
      if (banks.length === 0) return false;
      return write(true);
    },
    snapshot() {
      return { banks: banks.length, weight, writes, density: written?.density ?? from.density, color: written?.color ?? from.color };
    },
  };
}
