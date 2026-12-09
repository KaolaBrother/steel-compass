import { FEEL_TIERS, feelForEvent, prefersReducedMotion } from "./feel.mjs";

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
  "wall-hit",
  "enemy-destroyed",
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

export function impactStrengthForEvent(event) {
  const { tier, key } = feelForEvent(event);
  if (tier === "none") return 0;
  return Math.max(FEEL_TIERS[tier].shake, HEAVY_IMPACT_STRENGTH[key] ?? 0);
}

export function createCameraFeedback(options = {}) {
  const config = { ...DEFAULT_CONFIG, ...(options.config ?? {}) };
  const isReducedMotion = typeof options.isReducedMotion === "function"
    ? options.isReducedMotion
    : prefersReducedMotion;

  let amplitude = 0;
  let elapsed = 0;
  let phase = 0;
  let triggers = 0;
  let shakeX = 0;
  let shakeZ = 0;
  let offsetX = 0;
  let offsetY = 0;
  let offsetZ = 0;

  function compose() {
    const limitX = config.maxAmplitude;
    const limitZ = config.maxAmplitude * config.zRatio;
    offsetX = Math.max(-limitX, Math.min(limitX, shakeX));
    offsetY = 0;
    offsetZ = Math.max(-limitZ, Math.min(limitZ, shakeZ));
  }

  function computeShake() {
    if (amplitude <= 0) {
      shakeX = 0;
      shakeZ = 0;
      return;
    }
    const envelope = amplitude * Math.exp(-config.decayRate * elapsed);
    if (envelope < config.settleEpsilon || elapsed >= config.maxDuration) {
      amplitude = 0;
      elapsed = 0;
      shakeX = 0;
      shakeZ = 0;
      return;
    }
    shakeX = envelope * Math.cos(phase + config.freqX * elapsed);
    shakeZ = envelope * config.zRatio * Math.sin(phase * 1.3 + config.freqZ * elapsed);
  }

  function isActive() {
    return amplitude > 0;
  }

  function reset() {
    const wasActive = isActive() || offsetX !== 0 || offsetY !== 0 || offsetZ !== 0;
    amplitude = 0;
    elapsed = 0;
    shakeX = 0;
    shakeZ = 0;
    compose();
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
    computeShake();
    compose();
    return true;
  }

  function triggerEvents(events) {
    if (!Array.isArray(events) || events.length === 0) return false;
    let peak = 0;
    for (const event of events) {
      const strength = impactStrengthForEvent(event);
      if (strength > peak) peak = strength;
    }
    return peak > 0 && trigger(peak);
  }

  function step(dt) {
    if (isReducedMotion()) {
      const cleared = reset();
      return { x: 0, y: 0, z: 0, changed: cleared, active: false };
    }
    if (!isActive()) {
      return { x: 0, y: 0, z: 0, changed: false, active: false };
    }
    if (!Number.isFinite(dt) || dt <= 0) {
      return { x: offsetX, y: offsetY, z: offsetZ, changed: false, active: true };
    }
    const prevX = offsetX;
    const prevY = offsetY;
    const prevZ = offsetZ;
    if (amplitude > 0) {
      elapsed += dt;
      computeShake();
    }
    compose();
    const changed = offsetX !== prevX || offsetY !== prevY || offsetZ !== prevZ;
    return { x: offsetX, y: offsetY, z: offsetZ, changed, active: isActive() };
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
      active: isActive(),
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
