import { ARENA_VIEW } from "../../slice/tuning.mjs";
import { stormDepth } from "../../slice/weather.mjs";

const VIEW = ARENA_VIEW.storm;

export function stormFog(band, x, y, base) {
  const depth = stormDepth(band, x, y);
  const k = depth === -Infinity ? 0 : Math.min(1, Math.max(0, (depth + VIEW.edge) / VIEW.edge));
  const color = base.color.map((c, i) => c + (VIEW.color[i] - c) * k);
  return { k, density: base.density + (VIEW.density - base.density) * k, color };
}

export function createStormView(engine, base) {
  let last = null;
  let writes = 0;
  let peak = 0;
  return {
    frame(band, x, y) {
      const fog = stormFog(band, x, y, base);
      if (fog.k > peak) peak = fog.k;
      if (last !== null && Math.abs(fog.density - last.density) < VIEW.step) return fog;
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
