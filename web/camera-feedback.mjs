export const HEAVY_IMPACT_STRENGTH = Object.freeze({
  "boss-destroyed": 0.42,
  "eagle-destroyed": 0.42,
  "bomb-exploded": 0.34,
  "player-destroyed": 0.34,
  "missile-impact": 0.28,
  "missile-wall-impact": 0.22,
  "missile-ground-impact": 0.22,
  "heavy-tank-hit": 0.2,
});

export const CAMERA_FEEDBACK_EVENT_TYPES = Object.freeze([
  "wall-destroyed",
  "tank-hit",
  "boss-destroyed",
  "bomb-exploded",
  "player-destroyed",
  "missile-impact",
  "missile-wall-impact",
  "missile-ground-impact",
]);

const DEFAULT_CONFIG = Object.freeze({
  maxAmplitude: 0.45,
  decayRate: 11,
  maxDuration: 0.35,
  settleEpsilon: 0.002,
  freqX: 29,
  freqZ: 23,
  zRatio: 0.72,
});

export const PEAK_OFFSET = Object.freeze({
  x: DEFAULT_CONFIG.maxAmplitude,
  y: 0,
  z: DEFAULT_CONFIG.maxAmplitude * DEFAULT_CONFIG.zRatio,
});

function defaultReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return Boolean(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

export function impactStrengthForEvent(event) {
  if (!event || typeof event.type !== "string") return 0;
  if (event.type === "wall-destroyed") {
    return event.element === "eagle" ? HEAVY_IMPACT_STRENGTH["eagle-destroyed"] : 0;
  }
  if (event.type === "tank-hit") {
    return !event.blocked && Number(event.damage) >= 2 ? HEAVY_IMPACT_STRENGTH["heavy-tank-hit"] : 0;
  }
  return HEAVY_IMPACT_STRENGTH[event.type] ?? 0;
}

export function createCameraFeedback(options = {}) {
  const config = { ...DEFAULT_CONFIG, ...(options.config ?? {}) };
  const isReducedMotion = typeof options.isReducedMotion === "function"
    ? options.isReducedMotion
    : defaultReducedMotion;

  let amplitude = 0;
  let elapsed = 0;
  let phase = 0;
  let triggers = 0;
  let offsetX = 0;
  let offsetY = 0;
  let offsetZ = 0;

  function computeOffset() {
    if (amplitude <= 0) {
      offsetX = 0;
      offsetY = 0;
      offsetZ = 0;
      return;
    }
    const envelope = amplitude * Math.exp(-config.decayRate * elapsed);
    if (envelope < config.settleEpsilon || elapsed >= config.maxDuration) {
      amplitude = 0;
      elapsed = 0;
      offsetX = 0;
      offsetY = 0;
      offsetZ = 0;
      return;
    }
    offsetX = envelope * Math.cos(phase + config.freqX * elapsed);
    offsetY = 0;
    offsetZ = envelope * config.zRatio * Math.sin(phase * 1.3 + config.freqZ * elapsed);
  }

  function reset() {
    const wasActive = amplitude > 0 || offsetX !== 0 || offsetY !== 0 || offsetZ !== 0;
    amplitude = 0;
    elapsed = 0;
    offsetX = 0;
    offsetY = 0;
    offsetZ = 0;
    return wasActive;
  }

  function trigger(strength) {
    if (!Number.isFinite(strength) || strength <= 0) return false;
    if (isReducedMotion()) {
      return reset();
    }
    const remaining = amplitude > 0 ? amplitude * Math.exp(-config.decayRate * elapsed) : 0;
    amplitude = Math.min(config.maxAmplitude, Math.max(remaining, strength));
    elapsed = 0;
    triggers += 1;
    phase = (triggers * 1.61803398875) % (Math.PI * 2);
    computeOffset();
    return true;
  }

  function triggerEvents(events) {
    if (!Array.isArray(events) || events.length === 0) return false;
    let peak = 0;
    for (const event of events) {
      const strength = impactStrengthForEvent(event);
      if (strength > peak) peak = strength;
    }
    if (peak <= 0) return false;
    return trigger(peak);
  }

  function step(dt) {
    if (isReducedMotion()) {
      const cleared = reset();
      return { x: 0, y: 0, z: 0, changed: cleared, active: false };
    }
    if (amplitude <= 0) {
      return { x: 0, y: 0, z: 0, changed: false, active: false };
    }
    if (!Number.isFinite(dt) || dt <= 0) {
      return { x: offsetX, y: offsetY, z: offsetZ, changed: false, active: true };
    }
    const prevX = offsetX;
    const prevY = offsetY;
    const prevZ = offsetZ;
    elapsed += dt;
    computeOffset();
    const changed = offsetX !== prevX || offsetY !== prevY || offsetZ !== prevZ;
    return { x: offsetX, y: offsetY, z: offsetZ, changed, active: amplitude > 0 };
  }

  function offset() {
    return { x: offsetX, y: offsetY, z: offsetZ };
  }

  function applyToCamera(camera, baseView) {
    if (!camera || !baseView) return false;
    camera.fov = baseView.fov;
    camera.aspect = baseView.aspect;
    camera.near = baseView.near;
    camera.far = baseView.far;
    camera.position.set(
      baseView.position.x + offsetX,
      baseView.position.y + offsetY,
      baseView.position.z + offsetZ,
    );
    camera.lookAt(
      baseView.target.x + offsetX,
      baseView.target.y + offsetY,
      baseView.target.z + offsetZ,
    );
    return true;
  }

  function snapshot() {
    return {
      active: amplitude > 0,
      reducedMotion: Boolean(isReducedMotion()),
      amplitude,
      elapsed,
      triggers,
      offset: { x: offsetX, y: offsetY, z: offsetZ },
    };
  }

  return {
    trigger,
    triggerEvents,
    step,
    reset,
    offset,
    applyToCamera,
    snapshot,
  };
}
