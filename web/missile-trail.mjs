export const MISSILE_TRAIL = Object.freeze({
  cap: 12,
  spacing: 0.28,
  tail: 0.55,
  headSize: 0.5,
  tailSize: 0.14,
  headOpacity: 0.85,
  tailOpacity: 0.06,
  headEmissive: 3.2,
  tailEmissive: 0.5,
});

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function createTrailSampler(options = {}) {
  const cap = options.cap ?? MISSILE_TRAIL.cap;
  const spacing = options.spacing ?? MISSILE_TRAIL.spacing;
  const anchors = [];
  let lastAnchor = null;
  return {
    push(point) {
      if (lastAnchor === null || distance(point, lastAnchor) >= spacing) {
        lastAnchor = { x: point.x, y: point.y, z: point.z };
        anchors.unshift(lastAnchor);
        if (anchors.length > cap) anchors.length = cap;
        return true;
      }
      return false;
    },
    points() {
      return anchors;
    },
  };
}

export function trailChannels(rank, cap = MISSILE_TRAIL.cap) {
  const t = Math.min(1, rank / Math.max(1, cap - 1));
  return {
    size: MISSILE_TRAIL.headSize + (MISSILE_TRAIL.tailSize - MISSILE_TRAIL.headSize) * t,
    opacity: MISSILE_TRAIL.headOpacity + (MISSILE_TRAIL.tailOpacity - MISSILE_TRAIL.headOpacity) * t,
    emissiveIntensity: MISSILE_TRAIL.headEmissive + (MISSILE_TRAIL.tailEmissive - MISSILE_TRAIL.headEmissive) * t,
  };
}
