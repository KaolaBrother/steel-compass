export const QUALITY_PRESETS = Object.freeze({
  high: Object.freeze({ name: "high", bloom: true, pulses: true, look: true, dof: true, maxLamps: 4, resolutionScale: 1, antialias: "fxaa", maxPixelRatio: 2, maxRenderPixels: 2073600, maxHandheldPixels: 1200000, shadowMapSize: 2048 }),
  medium: Object.freeze({ name: "medium", bloom: false, pulses: false, look: true, dof: false, maxLamps: 2, resolutionScale: 1, antialias: "fxaa", maxPixelRatio: 1.5, maxRenderPixels: 1000000, maxHandheldPixels: 850000, shadowMapSize: 1024 }),
  low: Object.freeze({ name: "low", bloom: false, pulses: false, look: false, dof: false, maxLamps: 2, resolutionScale: 1, antialias: "none", maxPixelRatio: 1.25, maxRenderPixels: 600000, maxHandheldPixels: 600000, shadowMapSize: 512 }),
});

export const QUALITY_SETTINGS = Object.freeze(["auto", "high", "medium", "low"]);

export const QUALITY_TIERS = Object.freeze(Object.keys(QUALITY_PRESETS));

export const QUALITY_PIXEL_STEPS = Object.freeze([1, 0.7, 0.5]);

export const QUALITY_MONITOR = Object.freeze({ window: 120, slowMs: 22, slowShare: 0.2, gain: 0.1, trim: 0.1 });

export const QUALITY_DEVICE = Object.freeze({ tabletShortSide: 600, smallPadShortSide: 810 });

const QUERY_NAMES = Object.freeze({ high: "high", medium: "medium", med: "medium", low: "low", full: "high", lite: "low" });

export function qualityFromSearch(search = "") {
  const value = new URLSearchParams(search).get("quality");
  return value !== null && Object.hasOwn(QUERY_NAMES, value) ? QUERY_NAMES[value] : null;
}

export function qualitySetting(value) {
  return QUALITY_SETTINGS.includes(value) ? value : QUALITY_SETTINGS[0];
}

export function deviceTier({ userAgent = "", touchPoints = 0, shortSide = 0, coarse = false } = {}) {
  if (!(touchPoints > 0) || !(shortSide >= QUALITY_DEVICE.tabletShortSide)) return "high";
  if (/Android|HarmonyOS|OpenHarmony/i.test(userAgent)) return "low";
  if (/iPad|Macintosh/.test(userAgent)) return shortSide <= QUALITY_DEVICE.smallPadShortSide ? "medium" : "high";
  return coarse === true ? "low" : "high";
}

export function handheldDevice({ touchPoints = 0, shortSide = 0, coarse = false } = {}) {
  return coarse === true && touchPoints > 0 && shortSide > 0 && shortSide <= QUALITY_DEVICE.smallPadShortSide;
}

export const QUALITY_COARSE_QUERY = "(pointer: coarse) and (hover: none)";

function coarsePointer(scope) {
  try {
    return typeof scope.matchMedia === "function" && scope.matchMedia(QUALITY_COARSE_QUERY)?.matches === true;
  } catch {
    return false;
  }
}

export function readDevice(scope = globalThis) {
  const screen = scope.screen ?? null;
  return {
    userAgent: String(scope.navigator?.userAgent ?? ""),
    touchPoints: Number(scope.navigator?.maxTouchPoints ?? 0) || 0,
    shortSide: Math.min(Number(screen?.width ?? 0) || 0, Number(screen?.height ?? 0) || 0),
    coarse: coarsePointer(scope),
  };
}

function qualityState(value) {
  return value !== null && typeof value === "object" && Object.hasOwn(QUALITY_PRESETS, value.tier) && Number.isInteger(value.step) && value.step >= 0 && value.step < (value.tier === "low" ? QUALITY_PIXEL_STEPS.length : 1);
}

export function rememberedQuality(value) {
  if (!qualityState(value)) return null;
  const trail = (Array.isArray(value.trail) ? value.trail : [])
    .filter((entry) => qualityState(entry) && Number.isFinite(entry.pace) && entry.pace > 0)
    .slice(0, QUALITY_TIERS.length - 1 + QUALITY_PIXEL_STEPS.length)
    .map(({ tier, step, pace }) => ({ tier, step, pace }));
  return { tier: value.tier, step: value.step, settled: value.settled === true, trail };
}

export function renderSize({ cssWidth, cssHeight, devicePixelRatio = 1 }, preset = QUALITY_PRESETS.high, pixelScale = 1, handheld = false) {
  const width = Math.max(1, cssWidth);
  const height = Math.max(1, cssHeight);
  let ratio = Math.min(devicePixelRatio > 0 ? devicePixelRatio : 1, preset.maxPixelRatio);
  const budget = (handheld ? preset.maxHandheldPixels : preset.maxRenderPixels) * pixelScale;
  const area = width * height * ratio * ratio;
  if (area > budget) ratio *= Math.sqrt(budget / area);
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)), ratio };
}

export function createQuality({ search = "", setting = "auto", device = null, memory = null, window = QUALITY_MONITOR.window, slowMs = QUALITY_MONITOR.slowMs, slowShare = QUALITY_MONITOR.slowShare, gain = QUALITY_MONITOR.gain, trim = QUALITY_MONITOR.trim } = {}) {
  const forced = qualityFromSearch(search);
  const prior = deviceTier(device ?? {});
  const handheld = handheldDevice(device ?? {});
  const last = QUALITY_PIXEL_STEPS.length - 1;
  let choice = qualitySetting(setting);
  let tier = "high";
  let step = 0;
  let settled = false;
  let trail = [];
  let drops = 0;
  let safe = false;
  let slow = 0;
  const samples = [];

  function clear() {
    samples.length = 0;
    slow = 0;
  }

  function pace() {
    const fastest = [...samples].sort((a, b) => a - b).slice(0, Math.max(1, Math.ceil(samples.length * (1 - trim))));
    return fastest.reduce((sum, ms) => sum + ms, 0) / fastest.length;
  }

  function resolve() {
    const kept = !forced && choice === "auto" ? memory?.read() ?? null : null;
    tier = forced ?? (choice === "auto" ? kept?.tier ?? prior : choice);
    step = kept?.step ?? 0;
    settled = kept?.settled ?? false;
    trail = kept?.trail ?? [];
    if (safe) floor();
    clear();
  }

  function floor() {
    if (tier !== "low") {
      tier = "low";
      step = 0;
    }
    trail = trail.filter((entry) => entry.tier === "low");
  }

  function keep() {
    memory?.write({ tier, step, settled, trail });
  }

  resolve();

  return {
    get preset() {
      return QUALITY_PRESETS[tier];
    },
    get pixelScale() {
      return QUALITY_PIXEL_STEPS[step];
    },
    get setting() {
      return choice;
    },
    handheld,
    reset: clear,
    fallback() {
      const before = `${tier}:${step}`;
      safe = true;
      floor();
      clear();
      return before !== `${tier}:${step}`;
    },
    choose(next) {
      const before = `${tier}:${step}`;
      choice = qualitySetting(next);
      resolve();
      return before !== `${tier}:${step}`;
    },
    update(frameMs) {
      if (forced || choice !== "auto" || settled || !(frameMs > 0)) return false;
      samples.push(frameMs);
      if (frameMs > slowMs) slow += 1;
      if (samples.length > window && samples.shift() > slowMs) slow -= 1;
      if (samples.length < window) return false;
      if (slow <= window * slowShare) {
        if (trail.length > 0) {
          trail = [];
          keep();
        }
        return false;
      }
      const before = `${tier}:${step}`;
      trail = [...trail, { tier, step, pace: pace() }];
      if (tier === "low" && step >= last) {
        const best = Math.min(...trail.map((entry) => entry.pace));
        ({ tier, step } = trail.find((entry) => entry.pace <= best * (1 + gain)));
        settled = true;
      } else if (tier !== "low") {
        tier = QUALITY_TIERS[QUALITY_TIERS.indexOf(tier) + 1];
        drops += 1;
      } else {
        step += 1;
        drops += 1;
      }
      clear();
      keep();
      return before !== `${tier}:${step}`;
    },
    snapshot() {
      return { preset: tier, step, pixelScale: QUALITY_PIXEL_STEPS[step], setting: choice, forced, prior, handheld, dropped: drops > 0, drops, settled, fallback: safe, samples: samples.length, slow, window, slowMs, slowShare };
    },
  };
}
