export const QUALITY_PRESETS = Object.freeze({
  full: Object.freeze({ name: "full", bloom: true, pulses: true, look: true, maxLamps: 4, resolutionScale: 1, antialias: "fxaa" }),
  lite: Object.freeze({ name: "lite", bloom: false, pulses: false, look: false, maxLamps: 2, resolutionScale: 0.85, antialias: "fxaa" }),
});

export const QUALITY_MONITOR = Object.freeze({ window: 120, p95LimitMs: 22 });

export function qualityFromSearch(search = "") {
  const value = new URLSearchParams(search).get("quality");
  return value === "lite" || value === "full" ? value : null;
}

function percentile95(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
}

export function createQuality({ search = "", window = QUALITY_MONITOR.window, p95LimitMs = QUALITY_MONITOR.p95LimitMs } = {}) {
  const forced = qualityFromSearch(search);
  let preset = QUALITY_PRESETS[forced ?? "full"];
  let dropped = false;
  let lastP95 = null;
  const samples = [];
  return {
    get preset() {
      return preset;
    },
    reset() {
      samples.length = 0;
    },
    update(frameMs) {
      if (forced || dropped || !(frameMs > 0)) return false;
      samples.push(frameMs);
      if (samples.length > window) samples.shift();
      if (samples.length < window) return false;
      lastP95 = percentile95(samples);
      if (lastP95 <= p95LimitMs) return false;
      dropped = true;
      preset = QUALITY_PRESETS.lite;
      samples.length = 0;
      return true;
    },
    snapshot() {
      return { preset: preset.name, forced, dropped, samples: samples.length, window, p95LimitMs, lastP95 };
    },
  };
}
