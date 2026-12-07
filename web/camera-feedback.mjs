import { DIRECTIONS } from "../slice/game-slice.mjs";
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

export const SHOT_KICK = Object.freeze({ distance: 0.08, duration: 0.06 });

export const CAMERA_FEEDBACK_EVENT_TYPES = Object.freeze([
  "shot-fired",
  "brick-hit",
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

function shotKickDirection(event) {
  if (!event || event.type !== "shot-fired" || event.source !== "player") return null;
  return DIRECTIONS[event.direction] ?? null;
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
  let kickX = 0;
  let kickZ = 0;
  let kickLeft = 0;
  let kicks = 0;
  let offsetX = 0;
  let offsetY = 0;
  let offsetZ = 0;

  function compose() {
    const fraction = kickLeft > 0 ? kickLeft / SHOT_KICK.duration : 0;
    const limitX = config.maxAmplitude;
    const limitZ = config.maxAmplitude * config.zRatio;
    offsetX = Math.max(-limitX, Math.min(limitX, shakeX + kickX * fraction));
    offsetY = 0;
    offsetZ = Math.max(-limitZ, Math.min(limitZ, shakeZ + kickZ * fraction));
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
    return amplitude > 0 || kickLeft > 0;
  }

  function reset() {
    const wasActive = isActive() || offsetX !== 0 || offsetY !== 0 || offsetZ !== 0;
    amplitude = 0;
    elapsed = 0;
    shakeX = 0;
    shakeZ = 0;
    kickLeft = 0;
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

  function kick(dx, dz) {
    if (!Number.isFinite(dx) || !Number.isFinite(dz) || isReducedMotion()) return false;
    const length = Math.hypot(dx, dz);
    if (length === 0) return false;
    kickX = (dx / length) * SHOT_KICK.distance;
    kickZ = (dz / length) * SHOT_KICK.distance;
    kickLeft = SHOT_KICK.duration;
    kicks += 1;
    compose();
    return true;
  }

  function triggerEvents(events) {
    if (!Array.isArray(events) || events.length === 0) return false;
    let peak = 0;
    let kicked = false;
    for (const event of events) {
      const strength = impactStrengthForEvent(event);
      if (strength > peak) peak = strength;
      const direction = shotKickDirection(event);
      if (direction && kick(direction.x, direction.y)) kicked = true;
    }
    const shook = peak > 0 && trigger(peak);
    return shook || kicked;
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
    if (kickLeft > 0) kickLeft = Math.max(0, kickLeft - dt);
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
      kicking: kickLeft > 0,
      kicks,
      reducedMotion: Boolean(isReducedMotion()),
      amplitude,
      elapsed,
      triggers,
      offset: { x: offsetX, y: offsetY, z: offsetZ },
    };
  }

  return {
    trigger,
    kick,
    triggerEvents,
    step,
    reset,
    offset,
    applyToCamera,
    snapshot,
  };
}
