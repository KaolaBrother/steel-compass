export const BLAST = Object.freeze({
  flashGrow: 0.12,
  flashEmissive: 4.0,
  ringExpand: 0.18,
  ringInner: 0.74,
  ringOpacity: 0.85,
  ringFadeEnd: 0.85,
  scorchScale: 0.6,
  scorchOpacity: 0.7,
  debrisCount: 5,
  debrisSize: 0.13,
  debrisLift: 3.0,
  debrisSpeed: 2.6,
  debrisSpin: 5.0,
  gravity: 9.8,
});

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function easeOut(t) {
  return 1 - (1 - t) * (1 - t);
}

export function debrisOffsets(seed, count = BLAST.debrisCount) {
  const offsets = [];
  const base = ((seed % 97) / 97) * Math.PI * 2;
  for (let i = 0; i < count; i += 1) {
    const angle = base + i * 2.3999632;
    const speed = BLAST.debrisSpeed * (0.7 + ((seed + i * 31) % 11) / 20);
    const lift = BLAST.debrisLift * (0.8 + ((seed + i * 17) % 7) / 14);
    offsets.push({ cos: Math.cos(angle), sin: Math.sin(angle), speed, lift, spin: (i % 2 === 0 ? 1 : -1) * BLAST.debrisSpin });
  }
  return offsets;
}

export function blastChannels(age, duration, maxRadius, options = {}) {
  const life = Math.max(duration, 1e-6);
  const t = clamp01(age / life);
  const seed = Number.isFinite(options.seed) ? options.seed : 0;
  let flashScale;
  let flashOpacity;
  if (Number.isFinite(options.simRadius)) {
    flashScale = options.simRadius;
    flashOpacity = clamp01(1 - age / Math.min(life, 0.55));
  } else {
    const flashT = clamp01(age / BLAST.flashGrow);
    flashScale = maxRadius * (age <= BLAST.flashGrow ? easeOut(flashT) : Math.max(0.05, 1 - t));
    flashOpacity = clamp01(1 - t);
  }
  const ringT = clamp01(age / BLAST.ringExpand);
  return {
    flash: {
      scale: Math.max(0.01, flashScale),
      opacity: flashOpacity,
      emissiveIntensity: Math.max(0, BLAST.flashEmissive * (1 - t)),
    },
    ring: {
      radius: Math.max(0.01, maxRadius * easeOut(ringT)),
      opacity: Math.max(0, BLAST.ringOpacity * (1 - t / BLAST.ringFadeEnd)),
    },
    scorch: {
      scale: Math.max(0.01, maxRadius * BLAST.scorchScale * (0.5 + 0.5 * clamp01(age / 0.12))),
      opacity: Math.max(0, BLAST.scorchOpacity * (1 - t)),
    },
    debris: debrisOffsets(seed).map((off) => ({
      x: off.cos * off.speed * age,
      z: off.sin * off.speed * age,
      y: Math.max(0, off.lift * age - 0.5 * BLAST.gravity * age * age),
      spin: off.spin * age,
    })),
    debrisOpacity: Math.max(0, 1 - t),
  };
}
