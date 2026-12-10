import { ARENA_VIEW } from "../../slice/tuning.mjs";
import { stormDepth } from "../../slice/weather.mjs";

const VIEW = ARENA_VIEW.storm;

export function stormDensity(distance) {
  return Math.sqrt(-Math.log(1 - VIEW.veil)) / distance;
}

export function stormFog(band, x, y, base, distance) {
  const depth = stormDepth(band, x, y);
  const k = depth === -Infinity ? 0 : Math.min(1, Math.max(0, (depth + VIEW.edge) / VIEW.edge));
  const color = base.color.map((c, i) => c + (VIEW.color[i] - c) * k);
  return { k, density: base.density + (stormDensity(distance) - base.density) * k, color };
}

export function createStormView(engine, base) {
  let last = null;
  let writes = 0;
  let peak = 0;
  return {
    frame(band, x, y, distance) {
      const fog = stormFog(band, x, y, base, distance);
      if (fog.k > peak) peak = fog.k;
      const delta = last === null ? Infinity : Math.abs(fog.density - last.density);
      const settled = delta > 0 && (fog.k === 0 || fog.k === 1);
      if (delta < VIEW.step && !settled) return fog;
      engine.set_fog_density(fog.density);
      engine.set_fog_color(fog.color[0], fog.color[1], fog.color[2]);
      writes += 1;
      last = fog;
      return fog;
    },
    invalidate() {
      last = null;
    },
    snapshot() {
      return { k: last?.k ?? 0, density: last?.density ?? base.density, writes, peak };
    },
  };
}
