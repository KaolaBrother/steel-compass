export const SYNTH_RATE = 44100;

const TAU = Math.PI * 2;
const SINE = Object.freeze([1, 1]);
const SOFT = Object.freeze([1, 1, 2, 0.2]);
const MALLET = Object.freeze([1, 1, 2, 0.36, 3, 0.12, 5, 0.05]);
const BRIGHT = Object.freeze([1, 1, 2, 0.6, 3, 0.4, 4, 0.2]);
const BRASS = Object.freeze([1, 1, 2, 0.62, 3, 0.4, 4, 0.25, 5, 0.14, 6, 0.07]);
const REED = Object.freeze([1, 1, 2, 0.5, 3, 0.33, 4, 0.24, 5, 0.18, 6, 0.12]);
const DIESEL = Object.freeze([0.5, 0.42, 1, 1, 1.5, 0.16, 2, 0.34, 3, 0.2, 4, 0.12, 6, 0.06]);

const tone = (p) => ({ kind: "tone", ...p });
const noise = (p) => ({ kind: "noise", ...p });
const modes = (p) => ({ kind: "modes", ...p });
const grit = (p) => ({ kind: "grit", ...p });

function blast(size) {
  const dur = 0.9 + size * 0.85;
  return {
    dur,
    drive: 2.4 + size * 0.5,
    parts: [
      noise({ type: "hp", f: 3200 - size * 600, dur: 0.03 + size * 0.02, a: 0.0004, gain: 0.9 }),
      noise({ type: "lp", f: 3400 - size * 500, to: 240 - size * 50, sweep: 0.22 + size * 0.16, dur: dur * 0.62, a: 0.001, gain: 1 }),
      tone({ from: 128 - size * 26, to: 34 - size * 7, glide: 0.3 + size * 0.2, dur: dur * 0.6, a: 0.002, gain: 1.1 }),
      noise({ type: "lp", f: 120 - size * 20, dur: dur * 0.95, a: 0.02, gain: 0.55 + size * 0.15 }),
      noise({ type: "bp", f: 700, q: 0.6, dur: dur * 0.5, a: 0.004, at: 0.01, gain: 0.5 }),
      grit({ at: 0.09, dur: dur * 0.72, count: Math.round(26 + size * 22), f: [800, 4400], ring: 0.018, bias: 1.5, gain: 0.34 }),
    ],
  };
}

function notes(list, partials, step, last, gain = 1) {
  return list.map((hz, index) => tone({
    from: hz,
    at: index * step,
    dur: index === list.length - 1 ? last : step * 3.2,
    a: 0.004,
    partials,
    gain,
  }));
}

function horn(hz, at, dur, gain = 1) {
  return tone({ from: hz, at, dur, a: 0.018, r: Math.min(0.12, dur * 0.4), partials: BRASS, vib: [5.2, 0.0025], gain });
}

const RECIPES = Object.freeze({
  "shot-crack": {
    dur: 0.24,
    drive: 1.6,
    parts: [
      noise({ type: "hp", f: 3600, dur: 0.018, a: 0.0003, gain: 1 }),
      noise({ type: "bp", f: 1650, q: 0.7, dur: 0.09, a: 0.0006, gain: 0.7 }),
      tone({ from: 190, to: 70, dur: 0.11, a: 0.001, gain: 0.55 }),
      modes({ at: 0.045, gain: 0.2, set: [430, 0.12, 0.5, 1140, 0.09, 0.35, 2310, 0.06, 0.25, 3650, 0.05, 0.15] }),
      noise({ type: "bp", f: 5200, q: 1.2, at: 0.03, dur: 0.14, a: 0.004, gain: 0.1 }),
    ],
  },
  "player-shot": {
    dur: 0.7,
    drive: 2.2,
    parts: [
      tone({ from: 150, to: 42, glide: 0.12, dur: 0.36, a: 0.001, gain: 1 }),
      noise({ type: "lp", f: 1500, to: 300, sweep: 0.12, dur: 0.3, a: 0.001, gain: 0.7 }),
      noise({ type: "lp", f: 600, dur: 0.66, a: 0.01, gain: 0.24 }),
    ],
  },
  "heavy-shot": {
    dur: 1.15,
    drive: 2.6,
    parts: [
      noise({ type: "hp", f: 2800, dur: 0.022, a: 0.0003, gain: 0.8 }),
      noise({ type: "bp", f: 900, q: 0.7, dur: 0.16, a: 0.0006, gain: 0.7 }),
      tone({ from: 124, to: 32, glide: 0.2, dur: 0.62, a: 0.001, gain: 1.1 }),
      noise({ type: "lp", f: 2200, to: 260, sweep: 0.2, dur: 0.5, a: 0.001, gain: 0.8 }),
      modes({ at: 0.07, gain: 0.16, set: [310, 0.16, 0.5, 820, 0.12, 0.4, 1730, 0.08, 0.25] }),
      noise({ type: "lp", f: 450, dur: 1.05, a: 0.02, gain: 0.3 }),
    ],
  },
  "enemy-shot": {
    dur: 0.52,
    drive: 1.8,
    parts: [
      tone({ from: 112, to: 38, glide: 0.1, dur: 0.32, a: 0.002, gain: 1 }),
      noise({ type: "lp", f: 520, dur: 0.26, a: 0.002, gain: 0.5 }),
      noise({ type: "lp", f: 300, dur: 0.5, a: 0.01, gain: 0.2 }),
    ],
  },
  "enemy-crack": {
    dur: 0.12,
    drive: 1.4,
    parts: [
      noise({ type: "bp", f: 2200, q: 0.9, dur: 0.05, a: 0.0005, gain: 1 }),
      noise({ type: "hp", f: 4000, dur: 0.008, a: 0.0003, gain: 0.6 }),
      tone({ from: 240, to: 110, dur: 0.06, a: 0.001, gain: 0.5 }),
    ],
  },
  "rail-crack": {
    dur: 0.95,
    drive: 2,
    parts: [
      tone({ from: 98, to: 40, glide: 0.25, dur: 0.55, a: 0.006, gain: 1 }),
      noise({ type: "lp", f: 700, to: 150, sweep: 0.3, dur: 0.45, a: 0.004, gain: 0.6 }),
      noise({ type: "lp", f: 180, dur: 0.9, a: 0.03, gain: 0.4 }),
    ],
  },
  "rail-zap": {
    dur: 0.42,
    drive: 1.4,
    parts: [
      noise({ type: "hp", f: 5000, dur: 0.03, a: 0.0002, gain: 1 }),
      tone({ from: 5200, to: 700, glide: 0.12, dur: 0.16, a: 0.0005, partials: [1, 1, 1.5, 0.4], gain: 0.55 }),
      tone({ from: 2600, to: 300, glide: 0.16, dur: 0.2, a: 0.0005, gain: 0.35 }),
      noise({ type: "bp", f: 3200, to: 900, q: 2, sweep: 0.2, dur: 0.26, a: 0.002, gain: 0.4 }),
      grit({ at: 0.02, dur: 0.3, count: 16, f: [2500, 7000], ring: 0.006, bias: 1.2, gain: 0.25 }),
    ],
  },
  "tank-clank": {
    dur: 0.36,
    drive: 1.5,
    parts: [
      modes({ gain: 1, set: [185, 0.16, 1, 560, 0.14, 0.7, 690, 0.1, 0.5, 1335, 0.09, 0.45, 2840, 0.06, 0.3] }),
      noise({ type: "bp", f: 1300, q: 0.8, dur: 0.05, a: 0.0004, gain: 0.8 }),
      noise({ type: "hp", f: 4000, dur: 0.006, a: 0.0002, gain: 0.5 }),
      tone({ from: 170, to: 90, dur: 0.09, a: 0.001, gain: 0.6 }),
    ],
  },
  "pierce-tear": {
    dur: 0.46,
    drive: 1.8,
    parts: [
      tone({ from: 140, to: 50, dur: 0.16, a: 0.001, gain: 1 }),
      noise({ type: "lp", f: 900, dur: 0.12, a: 0.0006, gain: 0.7 }),
      noise({ type: "bp", f: 2400, to: 600, q: 2.5, sweep: 0.24, at: 0.02, dur: 0.28, a: 0.01, gain: 0.55 }),
      grit({ at: 0.03, dur: 0.3, count: 14, f: [900, 3800], ring: 0.03, bias: 1.3, gain: 0.35 }),
    ],
  },
  "weak-hit": {
    dur: 0.42,
    drive: 1.5,
    parts: [
      noise({ type: "hp", f: 3000, dur: 0.03, a: 0.0003, gain: 0.9 }),
      noise({ type: "bp", f: 3400, q: 0.8, dur: 0.13, a: 0.0005, gain: 0.6 }),
      modes({ gain: 0.7, set: [640, 0.12, 0.5, 2250, 0.2, 0.5, 3740, 0.12, 0.35, 8500, 0.05, 0.2] }),
      tone({ from: 170, to: 120, dur: 0.1, a: 0.001, gain: 0.5 }),
    ],
  },
  "ricochet-ping": {
    dur: 0.62,
    parts: [
      modes({ gain: 1, glide: [0.8, 0.3], set: [950, 0.36, 1, 1460, 0.28, 0.6, 2070, 0.2, 0.45, 3400, 0.16, 0.4, 4390, 0.12, 0.3, 7880, 0.07, 0.2] }),
      noise({ type: "hp", f: 4500, dur: 0.012, a: 0.0002, gain: 0.7 }),
      tone({ from: 3400, to: 2300, dur: 0.3, a: 0.002, gain: 0.16 }),
    ],
  },
  "tank-destroy": blast(1),
  "boss-destroy": {
    ...blast(2.2),
    parts: [
      ...blast(2.2).parts,
      tone({ from: 62, to: 24, glide: 0.6, at: 0.32, dur: 1.5, a: 0.01, gain: 0.8 }),
      noise({ type: "lp", f: 1400, to: 180, sweep: 0.4, at: 0.3, dur: 1.1, a: 0.004, gain: 0.6 }),
      modes({ at: 0.12, gain: 0.14, set: [240, 0.9, 0.5, 610, 0.6, 0.35, 1180, 0.4, 0.2] }),
    ],
  },
  "mortar-blast": {
    ...blast(0.6),
    parts: [...blast(0.6).parts, grit({ at: 0.14, dur: 0.9, count: 30, f: [500, 2400], ring: 0.03, bias: 1.4, gain: 0.3 })],
  },
  "masonry-collapse": {
    dur: 1.25,
    drive: 1.7,
    parts: [
      noise({ type: "bp", f: 900, q: 0.6, dur: 0.5, a: 0.0006, gain: 1 }),
      noise({ type: "lp", f: 500, dur: 0.95, a: 0.004, gain: 0.7 }),
      grit({ at: 0, dur: 1.05, count: 70, f: [250, 1800], ring: 0.035, bias: 1.6, gain: 0.8 }),
      tone({ from: 82, to: 40, dur: 0.5, a: 0.002, gain: 0.45 }),
    ],
  },
  "brick-hit": {
    dur: 0.24,
    drive: 1.5,
    parts: [
      noise({ type: "lp", f: 760, dur: 0.16, a: 0.0006, gain: 1 }),
      noise({ type: "bp", f: 520, q: 0.8, dur: 0.1, a: 0.0006, gain: 0.6 }),
      tone({ from: 170, to: 80, dur: 0.08, a: 0.001, gain: 0.7 }),
      grit({ at: 0.015, dur: 0.2, count: 9, f: [300, 1300], ring: 0.03, bias: 1.3, gain: 0.4 }),
    ],
  },
  "reload-click": {
    dur: 0.2,
    parts: [
      noise({ type: "bp", f: 1900, q: 1.2, dur: 0.03, a: 0.0003, gain: 1 }),
      modes({ gain: 0.7, set: [780, 0.07, 0.6, 1995, 0.05, 0.5, 1058, 0.06, 0.4] }),
      tone({ from: 200, to: 140, at: 0.01, dur: 0.07, a: 0.001, gain: 0.5 }),
    ],
  },
  "stage-clear": {
    dur: 1.5,
    drive: 1.4,
    parts: [
      tone({ from: 215, to: 200, dur: 1.2, a: 0.002, partials: [1, 1, 2, 0.5, 3, 0.3], gain: 0.5 }),
      noise({ type: "lp", f: 700, dur: 0.5, a: 0.001, gain: 0.6 }),
      tone({ from: 60, to: 38, dur: 0.8, a: 0.002, gain: 0.7 }),
    ],
  },
  fanfare: {
    dur: 1.5,
    lp: 5200,
    parts: [
      horn(261.6, 0, 0.16, 0.8),
      horn(329.6, 0.12, 0.16, 0.8),
      horn(392, 0.24, 0.16, 0.85),
      horn(523.3, 0.36, 0.95, 1),
      horn(392, 0.36, 0.95, 0.55),
      horn(659.3, 0.36, 0.95, 0.45),
      horn(130.8, 0.36, 0.95, 0.6),
      noise({ type: "hp", f: 5200, at: 0.36, dur: 0.5, a: 0.01, gain: 0.07 }),
    ],
  },
  "engine-loop": {
    dur: 2,
    loop: 0.1,
    peak: 0.74,
    parts: [
      tone({ from: 86, dur: 2.1, a: 0.001, r: 0.001, partials: DIESEL, am: [43, 0.3], gain: 1 }),
      noise({ type: "lp", f: 170, dur: 2.1, a: 0.001, r: 0.001, gain: 0.5 }),
      noise({ type: "bp", f: 430, q: 1.1, dur: 2.1, a: 0.001, r: 0.001, am: [86, 0.8], gain: 0.2 }),
    ],
  },
  tread: {
    dur: 1.2,
    loop: 0.1,
    parts: [
      noise({ type: "bp", f: 700, q: 0.7, dur: 1.3, a: 0.001, r: 0.001, am: [11.667, 0.4], gain: 1 }),
      noise({ type: "bp", f: 2300, q: 3, dur: 1.3, a: 0.001, r: 0.001, am: [5.833, 0.6], gain: 0.18 }),
      noise({ type: "lp", f: 240, dur: 1.3, a: 0.001, r: 0.001, am: [11.667, 0.4], gain: 0.5 }),
    ],
  },
  rotor: {
    dur: 1.2,
    loop: 0.1,
    parts: [
      noise({ type: "lp", f: 190, dur: 1.3, a: 0.001, r: 0.001, am: [10.833, 0.95], gain: 1 }),
      noise({ type: "bp", f: 620, q: 0.8, dur: 1.3, a: 0.001, r: 0.001, am: [10.833, 0.9], gain: 0.55 }),
      noise({ type: "hp", f: 2600, dur: 1.3, a: 0.001, r: 0.001, am: [21.667, 0.5], gain: 0.06 }),
    ],
  },
  "mortar-thump": {
    dur: 0.32,
    drive: 1.8,
    parts: [
      tone({ from: 96, to: 40, dur: 0.24, a: 0.002, gain: 1 }),
      noise({ type: "lp", f: 380, dur: 0.16, a: 0.001, gain: 0.5 }),
      noise({ type: "bp", f: 1200, q: 1, dur: 0.03, a: 0.0005, gain: 0.3 }),
      modes({ gain: 0.3, set: [190, 0.12, 0.4, 520, 0.08, 0.25] }),
    ],
  },
  whistle: {
    dur: 1,
    loop: 0.08,
    parts: [
      tone({ from: 1650, dur: 1.08, a: 0.001, r: 0.001, partials: [1, 1, 2, 0.15], vib: [5, 0.004], gain: 1 }),
      noise({ type: "bp", f: 1650, q: 8, dur: 1.08, a: 0.001, r: 0.001, gain: 0.9 }),
    ],
  },
  "steam-whistle": {
    dur: 1.5,
    lp: 5200,
    parts: [
      tone({ from: 372, to: 392, glide: 0.12, dur: 0.42, a: 0.03, r: 0.08, partials: REED, vib: [6, 0.006], gain: 0.7 }),
      tone({ from: 470, to: 494, glide: 0.12, dur: 0.42, a: 0.03, r: 0.08, partials: REED, vib: [6, 0.006], gain: 0.6 }),
      tone({ from: 588, glide: 0.12, dur: 0.42, a: 0.04, r: 0.08, partials: SOFT, vib: [6, 0.006], gain: 0.5 }),
      tone({ from: 380, to: 392, glide: 0.14, at: 0.5, dur: 0.95, a: 0.03, r: 0.3, partials: REED, vib: [6, 0.007], gain: 0.8 }),
      tone({ from: 480, to: 494, glide: 0.14, at: 0.5, dur: 0.95, a: 0.03, r: 0.3, partials: REED, vib: [6, 0.007], gain: 0.7 }),
      tone({ from: 588, at: 0.5, dur: 0.95, a: 0.04, r: 0.3, partials: SOFT, vib: [6, 0.007], gain: 0.55 }),
      noise({ type: "bp", f: 2300, q: 1.2, dur: 0.42, a: 0.03, r: 0.08, gain: 0.3 }),
      noise({ type: "bp", f: 2300, q: 1.2, at: 0.5, dur: 0.95, a: 0.03, r: 0.3, gain: 0.32 }),
    ],
  },
  "brake-squeal": {
    dur: 0.95,
    lp: 7000,
    parts: [
      tone({ from: 2150, to: 1720, dur: 0.85, a: 0.06, r: 0.25, partials: SOFT, vib: [17, 0.012], gain: 0.7 }),
      tone({ from: 2890, to: 2360, dur: 0.7, a: 0.1, r: 0.25, vib: [23, 0.012], gain: 0.3 }),
      noise({ type: "bp", f: 2600, to: 1500, q: 2.2, sweep: 0.7, dur: 0.8, a: 0.05, r: 0.2, gain: 0.7 }),
      noise({ type: "lp", f: 260, dur: 0.8, a: 0.03, gain: 0.7 }),
    ],
  },
  "charge-whine": {
    dur: 1,
    loop: 0.08,
    lp: 9000,
    parts: [
      tone({ from: 500, dur: 1.08, a: 0.001, r: 0.001, partials: [1, 1, 2, 0.5, 3, 0.33, 4, 0.2, 5, 0.12], vib: [9, 0.003], gain: 1 }),
      tone({ from: 1003, dur: 1.08, a: 0.001, r: 0.001, gain: 0.3 }),
      noise({ type: "bp", f: 3000, q: 4, dur: 1.08, a: 0.001, r: 0.001, gain: 0.5 }),
    ],
  },
  "special-warning": {
    dur: 0.4,
    lp: 3200,
    parts: [
      tone({ from: 520, to: 940, dur: 0.3, a: 0.02, r: 0.04, partials: [1, 1, 2, 0.3, 3, 0.1], gain: 1 }),
      tone({ from: 1560, at: 0.3, dur: 0.08, a: 0.003, partials: SOFT, gain: 0.5 }),
      tone({ from: 130, dur: 0.2, a: 0.01, gain: 0.4 }),
    ],
  },
  launch: {
    dur: 0.62,
    parts: [
      noise({ type: "bp", f: 900, to: 2600, q: 1.2, sweep: 0.4, dur: 0.48, a: 0.03, gain: 1 }),
      noise({ type: "lp", f: 500, dur: 0.56, a: 0.02, gain: 0.7 }),
      tone({ from: 240, to: 760, dur: 0.32, a: 0.02, partials: SOFT, gain: 0.12 }),
      noise({ type: "hp", f: 3000, dur: 0.03, a: 0.0005, gain: 0.4 }),
    ],
  },
  warning: {
    dur: 0.28,
    lp: 2600,
    parts: [
      tone({ from: 587, dur: 0.09, a: 0.008, r: 0.03, partials: REED, gain: 1 }),
      tone({ from: 587, at: 0.13, dur: 0.09, a: 0.008, r: 0.03, partials: REED, gain: 1 }),
      tone({ from: 110, dur: 0.1, a: 0.004, gain: 0.35 }),
      tone({ from: 110, at: 0.13, dur: 0.1, a: 0.004, gain: 0.35 }),
    ],
  },
  siren: {
    dur: 1.5,
    loop: 0.06,
    lp: 2400,
    parts: [
      tone({ from: 770, dur: 1.56, a: 0.001, r: 0.001, partials: [1, 1, 2, 0.45, 3, 0.25, 4, 0.12], vib: [1 / 1.5, 0.21], gain: 1 }),
      tone({ from: 386, dur: 1.56, a: 0.001, r: 0.001, partials: SOFT, vib: [1 / 1.5, 0.21], gain: 0.5 }),
    ],
  },
  "steel-ping": {
    dur: 0.62,
    parts: [
      modes({ gain: 1, set: [1500, 0.5, 1, 4140, 0.32, 0.5, 8090, 0.12, 0.25, 2390, 0.2, 0.3] }),
      noise({ type: "hp", f: 4200, dur: 0.02, a: 0.0002, gain: 0.6 }),
      tone({ from: 220, to: 120, dur: 0.05, a: 0.001, gain: 0.35 }),
    ],
  },
  "shell-pop": {
    dur: 0.16,
    parts: [
      noise({ type: "hp", f: 1700, dur: 0.05, a: 0.0003, gain: 1 }),
      noise({ type: "bp", f: 900, q: 0.8, dur: 0.09, a: 0.0006, gain: 0.5 }),
      tone({ from: 320, to: 140, dur: 0.06, a: 0.001, gain: 0.5 }),
    ],
  },
  "pickup-defensive": {
    dur: 0.62,
    parts: [
      ...notes([523.3, 659.3, 784], MALLET, 0.07, 0.46),
      tone({ from: 130.8, dur: 0.22, a: 0.004, gain: 0.3 }),
      noise({ type: "hp", f: 6000, dur: 0.16, a: 0.02, gain: 0.05 }),
    ],
  },
  "pickup-offensive": {
    dur: 0.58,
    parts: [
      ...notes([392, 523.3, 659.3], BRIGHT, 0.07, 0.4),
      noise({ type: "hp", f: 3200, dur: 0.03, a: 0.0005, gain: 0.2 }),
      tone({ from: 98, dur: 0.16, a: 0.003, gain: 0.4 }),
    ],
  },
  "pickup-ability": {
    dur: 0.7,
    parts: [
      tone({ from: 520, to: 1420, dur: 0.26, a: 0.02, r: 0.05, partials: SOFT, gain: 0.8 }),
      tone({ from: 1046.5, at: 0.2, dur: 0.3, a: 0.004, partials: MALLET, gain: 0.8 }),
      tone({ from: 1318.5, at: 0.27, dur: 0.42, a: 0.004, partials: MALLET, gain: 0.7 }),
      tone({ from: 130.8, at: 0.2, dur: 0.24, a: 0.004, gain: 0.3 }),
    ],
  },
  "pickup-life": {
    dur: 0.8,
    parts: [
      ...notes([523.3, 659.3, 784, 1046.5], MALLET, 0.08, 0.55),
      tone({ from: 130.8, dur: 0.3, a: 0.004, gain: 0.3 }),
      tone({ from: 261.6, at: 0.24, dur: 0.5, a: 0.01, gain: 0.25 }),
    ],
  },
  "stage-start": {
    dur: 0.85,
    drive: 1.3,
    parts: [
      tone({ from: 98, to: 58, dur: 0.26, a: 0.001, gain: 1 }),
      noise({ type: "lp", f: 900, dur: 0.12, a: 0.0006, gain: 0.5 }),
      noise({ type: "bp", f: 2400, q: 0.7, dur: 0.05, a: 0.0004, gain: 0.3 }),
      noise({ type: "bp", f: 2400, q: 0.7, at: 0.12, dur: 0.05, a: 0.0004, gain: 0.36 }),
      tone({ from: 84, to: 54, at: 0.12, dur: 0.2, a: 0.001, gain: 0.7 }),
      horn(392, 0.24, 0.14, 0.5),
      horn(523.3, 0.36, 0.4, 0.55),
      horn(261.6, 0.36, 0.4, 0.3),
    ],
  },
  "game-over": {
    dur: 1.7,
    lp: 4200,
    parts: [
      horn(392, 0, 0.32, 0.8),
      horn(329.6, 0.3, 0.32, 0.8),
      horn(261.6, 0.6, 0.95, 0.9),
      horn(196, 0.6, 0.95, 0.5),
      tone({ from: 65.4, to: 44, at: 0.6, dur: 1.05, a: 0.01, gain: 0.9 }),
      noise({ type: "lp", f: 300, at: 0.6, dur: 0.9, a: 0.02, gain: 0.3 }),
    ],
  },
  "ui-confirm": {
    dur: 0.22,
    parts: [
      tone({ from: 150, to: 95, dur: 0.07, a: 0.001, gain: 1 }),
      noise({ type: "lp", f: 2400, dur: 0.012, a: 0.0004, gain: 0.5 }),
      tone({ from: 660, dur: 0.1, a: 0.004, partials: SOFT, gain: 0.22 }),
      tone({ from: 990, at: 0.05, dur: 0.14, a: 0.004, partials: SOFT, gain: 0.2 }),
    ],
  },
  spawn: {
    dur: 0.26,
    parts: [
      noise({ type: "bp", f: 1800, to: 700, q: 1.4, sweep: 0.18, dur: 0.2, a: 0.03, gain: 0.8 }),
      tone({ from: 420, to: 640, dur: 0.14, a: 0.03, partials: SOFT, gain: 0.4 }),
      tone({ from: 90, dur: 0.16, a: 0.004, gain: 0.5 }),
    ],
  },
  "spawn-block": {
    dur: 0.11,
    parts: [
      tone({ from: 200, to: 160, dur: 0.07, a: 0.002, partials: [1, 1, 2, 0.4], gain: 1 }),
      noise({ type: "lp", f: 800, dur: 0.04, a: 0.0006, gain: 0.4 }),
    ],
  },
  "ward-absorb": {
    dur: 0.42,
    parts: [
      tone({ from: 1900, to: 1500, dur: 0.32, a: 0.002, partials: [1, 1, 1.5, 0.4, 2.01, 0.3], gain: 1 }),
      noise({ type: "hp", f: 3600, dur: 0.05, a: 0.0004, gain: 0.4 }),
      tone({ from: 130, to: 80, dur: 0.12, a: 0.001, gain: 0.7 }),
      noise({ type: "bp", f: 2500, q: 6, dur: 0.3, a: 0.004, gain: 0.5 }),
    ],
  },
  "windup-cancel": {
    dur: 0.24,
    parts: [
      tone({ from: 700, to: 180, dur: 0.18, a: 0.003, partials: [1, 1, 2, 0.3], gain: 1 }),
      noise({ type: "lp", f: 1200, dur: 0.1, a: 0.001, gain: 0.4 }),
    ],
  },
  "bonus-spawn": {
    dur: 0.28,
    parts: [
      tone({ from: 880, to: 1760, dur: 0.18, a: 0.01, partials: SOFT, gain: 1 }),
      tone({ from: 1320, to: 2640, at: 0.04, dur: 0.16, a: 0.01, gain: 0.5 }),
      noise({ type: "hp", f: 7000, dur: 0.2, a: 0.05, gain: 0.06 }),
    ],
  },
  "bonus-fade": {
    dur: 0.17,
    parts: [tone({ from: 700, to: 420, dur: 0.14, a: 0.01, partials: SOFT, gain: 1 })],
  },
  "bonus-apply": {
    dur: 0.38,
    parts: [
      tone({ from: 330, to: 660, dur: 0.22, a: 0.02, partials: SOFT, gain: 1 }),
      tone({ from: 990, at: 0.12, dur: 0.24, a: 0.004, partials: MALLET, gain: 0.6 }),
      tone({ from: 82, dur: 0.2, a: 0.004, gain: 0.5 }),
    ],
  },
  "ability-complete": {
    dur: 0.34,
    parts: [
      tone({ from: 520, to: 340, dur: 0.16, a: 0.004, partials: SOFT, gain: 1 }),
      tone({ from: 340, to: 260, at: 0.1, dur: 0.22, a: 0.004, partials: SOFT, gain: 0.8 }),
    ],
  },
  "player-respawn": {
    dur: 0.36,
    parts: [
      tone({ from: 240, to: 720, dur: 0.26, a: 0.02, partials: [1, 1, 2, 0.4, 3, 0.15], gain: 1 }),
      noise({ type: "bp", f: 2400, q: 1.2, at: 0.05, dur: 0.14, a: 0.01, gain: 0.3 }),
      tone({ from: 80, dur: 0.26, a: 0.006, gain: 0.5 }),
    ],
  },
  "fortify-off": {
    dur: 0.13,
    parts: [
      tone({ from: 300, to: 210, dur: 0.09, a: 0.002, partials: [1, 1, 2, 0.4], gain: 1 }),
      noise({ type: "lp", f: 900, dur: 0.08, a: 0.0006, gain: 0.6 }),
    ],
  },
  threat: {
    dur: 0.36,
    lp: 1900,
    parts: [
      tone({ from: 220, dur: 0.15, a: 0.01, r: 0.04, partials: REED, gain: 1 }),
      tone({ from: 233, at: 0.16, dur: 0.15, a: 0.01, r: 0.04, partials: REED, gain: 1 }),
      tone({ from: 55, dur: 0.32, a: 0.01, gain: 0.5 }),
    ],
  },
  "bomb-drop": {
    dur: 0.52,
    parts: [
      tone({ from: 1500, to: 700, dur: 0.46, a: 0.02, r: 0.06, partials: [1, 1, 2, 0.12], vib: [6, 0.004], gain: 1 }),
      noise({ type: "bp", f: 1500, to: 700, q: 6, sweep: 0.46, dur: 0.46, a: 0.02, gain: 0.7 }),
      noise({ type: "hp", f: 3000, dur: 0.05, a: 0.0006, gain: 0.2 }),
    ],
  },
  flyby: {
    dur: 0.9,
    parts: [
      noise({ type: "bp", f: 900, to: 500, q: 0.9, sweep: 0.8, dur: 0.85, a: 0.3, r: 0.3, gain: 1 }),
      tone({ from: 110, to: 170, dur: 0.85, a: 0.25, r: 0.3, partials: BRASS, vib: [23, 0.01], gain: 0.4 }),
      noise({ type: "lp", f: 220, dur: 0.85, a: 0.25, r: 0.3, gain: 0.5 }),
    ],
  },
  "target-lock": {
    dur: 0.15,
    parts: [
      tone({ from: 1180, dur: 0.05, a: 0.002, partials: [1, 1, 2, 0.15], gain: 1 }),
      tone({ from: 1180, at: 0.07, dur: 0.06, a: 0.002, partials: [1, 1, 2, 0.15], gain: 1 }),
      noise({ type: "bp", f: 2600, q: 2, dur: 0.006, a: 0.0003, gain: 0.3 }),
    ],
  },
  "duel-open": {
    dur: 0.42,
    parts: [
      tone({ from: 880, to: 1320, dur: 0.16, a: 0.005, partials: MALLET, gain: 1 }),
      tone({ from: 1760, at: 0.1, dur: 0.3, a: 0.003, partials: MALLET, gain: 0.6 }),
      noise({ type: "hp", f: 5000, at: 0.1, dur: 0.2, a: 0.01, gain: 0.08 }),
    ],
  },
  "duel-close": {
    dur: 0.22,
    parts: [
      tone({ from: 520, to: 260, dur: 0.14, a: 0.003, partials: SOFT, gain: 1 }),
      noise({ type: "lp", f: 800, dur: 0.06, a: 0.0006, gain: 0.5 }),
      tone({ from: 90, dur: 0.12, a: 0.003, gain: 0.5 }),
    ],
  },
  "duel-break": {
    dur: 0.52,
    drive: 1.8,
    parts: [
      noise({ type: "hp", f: 2400, dur: 0.3, a: 0.0004, gain: 0.8 }),
      tone({ from: 900, to: 120, dur: 0.3, a: 0.001, partials: [1, 1, 2, 0.4], gain: 0.5 }),
      tone({ from: 140, to: 50, dur: 0.4, a: 0.001, gain: 1 }),
      grit({ at: 0.02, dur: 0.36, count: 20, f: [1200, 5000], ring: 0.03, bias: 1.3, gain: 0.4 }),
    ],
  },
  "duel-commit": {
    dur: 0.32,
    lp: 2600,
    parts: [
      tone({ from: 300, to: 520, dur: 0.26, a: 0.02, r: 0.04, partials: REED, gain: 1 }),
      tone({ from: 1300, at: 0.18, dur: 0.07, a: 0.003, partials: SOFT, gain: 0.5 }),
      tone({ from: 75, dur: 0.26, a: 0.01, gain: 0.5 }),
    ],
  },
  "duel-finale": {
    dur: 0.74,
    drive: 1.5,
    lp: 3600,
    parts: [
      tone({ from: 180, to: 90, dur: 0.55, a: 0.004, partials: REED, gain: 1 }),
      tone({ from: 720, to: 980, dur: 0.3, a: 0.02, partials: SOFT, gain: 0.4 }),
      noise({ type: "lp", f: 500, at: 0.3, dur: 0.24, a: 0.002, gain: 0.6 }),
      tone({ from: 55, to: 36, dur: 0.7, a: 0.004, gain: 0.8 }),
    ],
  },
  "duel-land": {
    dur: 0.44,
    drive: 2,
    parts: [
      tone({ from: 96, to: 36, dur: 0.34, a: 0.001, gain: 1 }),
      noise({ type: "lp", f: 600, dur: 0.2, a: 0.0006, gain: 0.7 }),
      grit({ at: 0.01, dur: 0.26, count: 10, f: [300, 1500], ring: 0.04, bias: 1.3, gain: 0.3 }),
      modes({ gain: 0.25, set: [210, 0.2, 0.5, 540, 0.14, 0.3] }),
    ],
  },
  "duel-phase": {
    dur: 0.72,
    lp: 5200,
    parts: [
      tone({ from: 300, to: 1500, dur: 0.42, a: 0.05, r: 0.03, partials: REED, gain: 0.8 }),
      tone({ from: 600, to: 3000, at: 0.1, dur: 0.32, a: 0.05, r: 0.03, gain: 0.3 }),
      noise({ type: "bp", f: 800, to: 4000, q: 2, sweep: 0.42, dur: 0.44, a: 0.2, r: 0.03, gain: 0.6 }),
      tone({ from: 88, to: 44, at: 0.4, dur: 0.3, a: 0.001, gain: 1 }),
      noise({ type: "lp", f: 700, at: 0.4, dur: 0.16, a: 0.0006, gain: 0.5 }),
    ],
  },
  servo: {
    dur: 1,
    loop: 0.08,
    lp: 6000,
    parts: [
      tone({ from: 340, dur: 1.08, a: 0.001, r: 0.001, partials: [1, 1, 2, 0.5, 3, 0.3, 5, 0.12], am: [31, 0.25], gain: 1 }),
      tone({ from: 1021, dur: 1.08, a: 0.001, r: 0.001, partials: SOFT, gain: 0.3 }),
      noise({ type: "bp", f: 2400, q: 1.2, dur: 1.08, a: 0.001, r: 0.001, am: [62, 0.5], gain: 0.5 }),
      tone({ from: 85, dur: 1.08, a: 0.001, r: 0.001, gain: 0.4 }),
    ],
  },
  "sting-crush": {
    dur: 0.42,
    drive: 1.6,
    parts: [
      tone({ from: 220, to: 60, dur: 0.32, a: 0.001, gain: 1 }),
      noise({ type: "lp", f: 700, dur: 0.1, a: 0.0006, gain: 0.6 }),
      tone({ from: 880, to: 990, at: 0.12, dur: 0.24, a: 0.004, partials: MALLET, gain: 0.3 }),
    ],
  },
  "sting-chain": {
    dur: 0.48,
    parts: [
      ...notes([659.3, 880, 1318.5], MALLET, 0.07, 0.3),
      noise({ type: "hp", f: 3600, at: 0.14, dur: 0.05, a: 0.0006, gain: 0.15 }),
      tone({ from: 110, dur: 0.2, a: 0.004, gain: 0.3 }),
    ],
  },
  "sting-ricochet": {
    dur: 0.32,
    parts: [
      tone({ from: 1560, to: 2080, dur: 0.13, a: 0.003, partials: SOFT, gain: 1 }),
      tone({ from: 2080, to: 1560, at: 0.1, dur: 0.18, a: 0.003, partials: SOFT, gain: 1 }),
      noise({ type: "hp", f: 4200, dur: 0.03, a: 0.0004, gain: 0.2 }),
    ],
  },
  "sting-kill": {
    dur: 0.5,
    parts: [
      ...notes([587.3, 784, 1174.7], MALLET, 0.08, 0.32),
      tone({ from: 98, dur: 0.2, a: 0.004, gain: 0.3 }),
    ],
  },
  "topple-creak": {
    dur: 0.72,
    lp: 1700,
    parts: [
      tone({ from: 110, to: 68, dur: 0.66, a: 0.1, r: 0.15, partials: REED, am: [27, 0.7], gain: 1 }),
      tone({ from: 165, to: 102, at: 0.06, dur: 0.56, a: 0.12, r: 0.15, partials: REED, am: [19, 0.6], gain: 0.6 }),
      noise({ type: "bp", f: 800, q: 1.6, dur: 0.56, a: 0.1, r: 0.15, am: [27, 0.6], gain: 0.6 }),
    ],
  },
  "tide-bell": {
    dur: 1.7,
    parts: [
      modes({ gain: 1, set: [620, 1.6, 1, 1488, 1.1, 0.45, 2604, 0.6, 0.25, 3900, 0.3, 0.12, 310, 1.2, 0.2] }),
      noise({ type: "lp", f: 1500, dur: 0.02, a: 0.0006, gain: 0.3 }),
    ],
  },
  "pour-hiss": {
    dur: 1.28,
    lp: 8500,
    parts: [
      noise({ type: "hp", f: 2400, dur: 1.2, a: 0.08, gain: 0.8 }),
      noise({ type: "bp", f: 5200, q: 0.8, dur: 1, a: 0.12, gain: 0.5 }),
      tone({ from: 300, to: 180, dur: 0.6, a: 0.1, gain: 0.2 }),
      noise({ type: "lp", f: 300, dur: 1, a: 0.1, gain: 0.9 }),
    ],
  },
  "freight-roll": {
    dur: 4.2,
    parts: [
      tone({ from: 233, dur: 0.9, a: 0.05, r: 0.2, partials: BRASS, gain: 0.34 }),
      tone({ from: 311, dur: 0.9, a: 0.05, r: 0.2, partials: BRASS, gain: 0.3 }),
      noise({ type: "lp", f: 190, at: 0.2, dur: 3.9, a: 0.6, r: 1.2, gain: 1 }),
      noise({ type: "bp", f: 1500, q: 2, at: 0.4, dur: 3.6, a: 0.5, r: 1.1, am: [3.6, 0.95], gain: 0.34 }),
      noise({ type: "bp", f: 620, q: 1.4, at: 0.52, dur: 3.5, a: 0.5, r: 1.1, am: [3.6, 0.95], gain: 0.4 }),
    ],
  },
  "fire-ignite": {
    dur: 0.68,
    parts: [
      noise({ type: "bp", f: 1300, to: 500, q: 0.7, sweep: 0.3, dur: 0.36, a: 0.01, gain: 1 }),
      noise({ type: "hp", f: 2200, at: 0.04, dur: 0.56, a: 0.02, gain: 0.5 }),
      grit({ at: 0.05, dur: 0.52, count: 25, f: [1500, 6000], ring: 0.008, bias: 1.1, gain: 0.5 }),
      tone({ from: 140, to: 70, dur: 0.3, a: 0.004, gain: 0.6 }),
    ],
  },
  sandstorm: {
    dur: 2.5,
    parts: [
      noise({ type: "bp", f: 1100, to: 700, q: 0.5, sweep: 2.2, dur: 2.45, a: 0.9, r: 0.9, gain: 1 }),
      noise({ type: "lp", f: 320, dur: 2.1, a: 0.7, r: 0.8, gain: 0.7 }),
      tone({ from: 60, to: 44, dur: 2.2, a: 0.8, r: 0.8, partials: [1, 1, 2, 0.4], gain: 0.25 }),
    ],
  },
  "supply-drop": {
    dur: 0.52,
    drive: 1.5,
    parts: [
      tone({ from: 110, to: 46, dur: 0.3, a: 0.002, gain: 1 }),
      noise({ type: "lp", f: 900, dur: 0.14, a: 0.0006, gain: 0.6 }),
      grit({ at: 0.02, dur: 0.2, count: 8, f: [400, 1600], ring: 0.03, bias: 1.2, gain: 0.3 }),
      tone({ from: 659.3, at: 0.16, dur: 0.2, a: 0.004, partials: MALLET, gain: 0.25 }),
      tone({ from: 880, at: 0.24, dur: 0.26, a: 0.004, partials: MALLET, gain: 0.25 }),
    ],
  },
  "upgrade-picked": {
    dur: 0.6,
    parts: [
      ...notes([440, 554.4, 659.3], MALLET, 0.07, 0.3),
      tone({ from: 880, to: 1760, at: 0.2, dur: 0.3, a: 0.02, partials: SOFT, gain: 0.5 }),
      noise({ type: "hp", f: 4000, at: 0.2, dur: 0.1, a: 0.004, gain: 0.1 }),
      tone({ from: 110, at: 0.2, dur: 0.32, a: 0.004, gain: 0.5 }),
    ],
  },
  overdrive: {
    dur: 0.92,
    drive: 1.6,
    lp: 6000,
    parts: [
      tone({ from: 220, to: 880, dur: 0.6, a: 0.06, r: 0.04, partials: REED, gain: 0.9 }),
      tone({ from: 440, to: 1760, dur: 0.55, a: 0.08, r: 0.04, partials: SOFT, gain: 0.3 }),
      noise({ type: "hp", f: 2800, at: 0.4, dur: 0.2, a: 0.01, gain: 0.4 }),
      tone({ from: 110, to: 55, at: 0.5, dur: 0.4, a: 0.002, gain: 1 }),
    ],
  },
  "overdrive-end": {
    dur: 0.54,
    lp: 4200,
    parts: [
      tone({ from: 660, to: 160, dur: 0.42, a: 0.004, partials: REED, gain: 1 }),
      tone({ from: 220, to: 90, at: 0.1, dur: 0.4, a: 0.004, gain: 0.8 }),
    ],
  },
  "mine-drop": {
    dur: 0.24,
    parts: [
      tone({ from: 180, to: 110, dur: 0.08, a: 0.001, gain: 1 }),
      noise({ type: "bp", f: 2600, q: 1, dur: 0.03, a: 0.0004, gain: 0.5 }),
      modes({ gain: 0.4, set: [420, 0.06, 0.4, 1320, 0.1, 0.3] }),
      tone({ from: 1320, at: 0.09, dur: 0.12, a: 0.004, partials: SOFT, gain: 0.2 }),
    ],
  },
});

const WAVE_SIZE = 2048;
const cache = new Map();
const impulses = new Map();
const waves = new Map();

function seedOf(name) {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i += 1) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0 || 1;
}

function generator(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2147483648 - 1;
  };
}

function shaper(count, rate, part) {
  const attack = Math.max(1, Math.floor((part.a ?? 0.002) * rate));
  if (part.r !== undefined) {
    const release = Math.max(1, Math.floor(part.r * rate));
    return (i) => (i < attack ? i / attack : i > count - release ? Math.max(0, (count - i) / release) : 1);
  }
  const decay = Math.exp(-6.9 / Math.max(1, count - attack));
  let value = 1;
  return (i) => {
    if (i < attack) return i / attack;
    const current = value;
    value *= decay;
    return current;
  };
}

function span(out, rate, part) {
  const start = Math.max(0, Math.floor((part.at ?? 0) * rate));
  const count = Math.max(0, Math.min(out.length - start, Math.floor(part.dur * rate)));
  return [start, count];
}

function waveOf(partials) {
  const known = waves.get(partials);
  if (known !== undefined) return known;
  let whole = true;
  for (let h = 0; h < partials.length; h += 2) if (!Number.isInteger(partials[h] * 2)) whole = false;
  let wave = null;
  if (whole) {
    let halves = false;
    for (let h = 0; h < partials.length; h += 2) if (!Number.isInteger(partials[h])) halves = true;
    const scale = halves ? 2 : 1;
    const table = new Float32Array(WAVE_SIZE + 1);
    for (let i = 0; i <= WAVE_SIZE; i += 1) {
      let value = 0;
      for (let h = 0; h < partials.length; h += 2) value += partials[h + 1] * Math.sin((TAU * i * partials[h] * scale) / WAVE_SIZE);
      table[i] = value;
    }
    wave = { table, scale };
  }
  waves.set(partials, wave);
  return wave;
}

function lfo(part, rate) {
  if (part === undefined) return null;
  const table = waveOf(SINE).table;
  const step = part[0] / rate;
  const depth = part[1];
  let phase = 0;
  return () => {
    const value = table[(phase * WAVE_SIZE) | 0] * depth;
    phase += step;
    if (phase >= 1) phase -= 1;
    return value;
  };
}

function addTone(out, rate, part) {
  const [start, count] = span(out, rate, part);
  const level = shaper(count, rate, part);
  const partials = part.partials ?? SINE;
  const wave = waveOf(partials);
  const glide = Math.max(1, Math.floor((part.glide ?? part.dur) * rate));
  const ratio = part.to === undefined ? 1 : (part.to / part.from) ** (1 / glide);
  const vib = lfo(part.vib, rate);
  const am = lfo(part.am, rate);
  const amDepth = part.am === undefined ? 0 : part.am[1];
  const gain = part.gain ?? 1;
  let frequency = part.from / rate;
  let phase = 0;
  for (let i = 0; i < count; i += 1) {
    let value = 0;
    if (wave !== null) {
      const spot = phase * WAVE_SIZE;
      const index = spot | 0;
      value = wave.table[index] + (wave.table[index + 1] - wave.table[index]) * (spot - index);
      phase += (frequency / wave.scale) * (vib === null ? 1 : 1 + vib());
      phase -= phase | 0;
    } else {
      for (let h = 0; h < partials.length; h += 2) value += partials[h + 1] * Math.sin(TAU * phase * partials[h]);
      phase += frequency * (vib === null ? 1 : 1 + vib());
    }
    if (am !== null) value *= 1 - 0.5 * amDepth - 0.5 * am();
    out[start + i] += value * level(i) * gain;
    if (i < glide) frequency *= ratio;
  }
}

function addNoise(out, rate, part, random) {
  const [start, count] = span(out, rate, part);
  const level = shaper(count, rate, part);
  const sweep = Math.max(1, Math.floor((part.sweep ?? part.dur) * rate));
  const ratio = part.to === undefined ? 1 : (part.to / part.f) ** (16 / sweep);
  const damping = 1 / (part.q ?? 0.707);
  const am = lfo(part.am, rate);
  const amDepth = part.am === undefined ? 0 : part.am[1];
  const gain = part.gain ?? 1;
  const type = part.type;
  let cutoff = part.f;
  let a1 = 0;
  let a2 = 0;
  let a3 = 0;
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < count; i += 1) {
    if (i % 16 === 0 && (i === 0 || (part.to !== undefined && i <= sweep))) {
      const g = Math.tan((Math.PI * Math.min(cutoff, rate * 0.45)) / rate);
      a1 = 1 / (1 + g * (g + damping));
      a2 = g * a1;
      a3 = g * a2;
      cutoff *= ratio;
    }
    const input = random();
    const v3 = input - s2;
    const v1 = a1 * s1 + a2 * v3;
    const v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1;
    s2 = 2 * v2 - s2;
    let value = type === "lp" ? v2 : type === "bp" ? v1 * damping : input - damping * v1 - v2;
    if (am !== null) value *= 1 - 0.5 * amDepth - 0.5 * am();
    out[start + i] += value * level(i) * gain;
  }
}

function addModes(out, rate, part) {
  const start = Math.max(0, Math.floor((part.at ?? 0) * rate));
  const gain = part.gain ?? 1;
  const set = part.set;
  for (let m = 0; m < set.length; m += 3) {
    const count = Math.min(out.length - start, Math.floor(set[m + 1] * rate));
    const decay = Math.exp(-6.9 / Math.max(1, count));
    const amp = set[m + 2] * gain;
    if (part.glide === undefined) {
      const omega = (TAU * set[m]) / rate;
      const c = 2 * decay * Math.cos(omega);
      const d = decay * decay;
      let y1 = 0;
      let y0 = decay * Math.sin(omega);
      for (let i = 0; i < count; i += 1) {
        out[start + i] += y0 * amp;
        const next = c * y0 - d * y1;
        y1 = y0;
        y0 = next;
      }
    } else {
      const steps = Math.max(1, Math.floor(part.glide[1] * rate));
      const ratio = part.glide[0] ** (1 / steps);
      let frequency = set[m];
      let phase = 0;
      let level = 1;
      for (let i = 0; i < count; i += 1) {
        phase += (TAU * frequency) / rate;
        out[start + i] += Math.sin(phase) * level * amp;
        level *= decay;
        if (i < steps) frequency *= ratio;
      }
    }
  }
}

function addGrit(out, rate, part, random) {
  const gain = part.gain ?? 1;
  const [lo, hi] = part.f;
  const ring = Math.max(8, Math.floor(part.ring * rate));
  for (let k = 0; k < part.count; k += 1) {
    const spot = (0.5 + 0.5 * random()) ** (part.bias ?? 1);
    const start = Math.floor(((part.at ?? 0) + part.dur * spot) * rate);
    const frequency = lo * (hi / lo) ** (0.5 + 0.5 * random());
    const amp = gain * (1 - spot) ** 1.2 * (0.675 + 0.325 * random());
    const length = Math.floor(ring * (1 + 0.25 * random()));
    const count = Math.min(out.length - start, length);
    const decay = Math.exp(-6.9 / Math.max(1, length));
    const omega = (TAU * frequency) / rate;
    const c = 2 * decay * Math.cos(omega);
    const d = decay * decay;
    let y1 = 0;
    let y0 = decay * Math.sin(omega);
    for (let i = 0; i < count; i += 1) {
      out[start + i] += y0 * amp;
      const next = c * y0 - d * y1;
      y1 = y0;
      y0 = next;
    }
  }
}

function onePole(out, rate, cutoff, high) {
  const k = 1 - Math.exp((-TAU * cutoff) / rate);
  let low = 0;
  let low2 = 0;
  for (let i = 0; i < out.length; i += 1) {
    low += k * (out[i] - low);
    low2 += k * (low - low2);
    out[i] = high ? out[i] - low2 : low2;
  }
}

function scaleToPeak(out, peak) {
  let max = 0;
  for (let i = 0; i < out.length; i += 1) {
    const value = Math.abs(out[i]);
    if (value > max) max = value;
  }
  if (max === 0) return;
  const k = peak / max;
  for (let i = 0; i < out.length; i += 1) out[i] *= k;
}

function wrapLoop(out, length, fade) {
  const loop = new Float32Array(length);
  for (let i = 0; i < length; i += 1) loop[i] = out[i + fade] ?? 0;
  for (let i = 0; i < fade; i += 1) {
    const w = (i + 1) / (fade + 1);
    const at = length - fade + i;
    loop[at] = (out[length + i] ?? 0) * (1 - w) + out[i] * w;
  }
  return loop;
}

function render(name, recipe) {
  const rate = SYNTH_RATE;
  const fade = recipe.loop === undefined ? 0 : Math.floor(recipe.loop * rate);
  const length = Math.floor(recipe.dur * rate);
  let out = new Float32Array(length + fade);
  const random = generator(seedOf(name));
  for (const part of recipe.parts) {
    if (part.kind === "tone") addTone(out, rate, part);
    else if (part.kind === "noise") addNoise(out, rate, part, random);
    else if (part.kind === "modes") addModes(out, rate, part);
    else addGrit(out, rate, part, random);
  }
  if (recipe.drive !== undefined) {
    scaleToPeak(out, 1);
    const norm = Math.tanh(recipe.drive);
    for (let i = 0; i < out.length; i += 1) out[i] = Math.tanh(out[i] * recipe.drive) / norm;
  }
  if (recipe.lp !== undefined) onePole(out, rate, recipe.lp, false);
  onePole(out, rate, recipe.hp ?? 24, true);
  if (fade > 0) {
    out = wrapLoop(out, length, fade);
  } else {
    const tail = Math.min(length, Math.floor(0.004 * rate));
    for (let i = 0; i < tail; i += 1) out[length - 1 - i] *= i / tail;
  }
  scaleToPeak(out, recipe.peak ?? 0.9);
  return out;
}

export function synthNames() {
  return Object.keys(RECIPES);
}

export function hasSynth(name) {
  return Object.hasOwn(RECIPES, name);
}

export function synthLoops(name) {
  return RECIPES[name]?.loop !== undefined;
}

export function renderSynth(name) {
  const cached = cache.get(name);
  if (cached !== undefined) return cached;
  const recipe = RECIPES[name];
  if (recipe === undefined) return null;
  const samples = render(name, recipe);
  cache.set(name, samples);
  return samples;
}

export const IMPULSE_SECONDS = 1.7;
const IMPULSE_PREDELAY = 0.012;
const IMPULSE_DECAY = 1.55;
const IMPULSE_TAP_GAIN = 0.2;
const IMPULSE_TAPS = Object.freeze([0.019, 0.7, 0.031, -0.55, 0.047, 0.5, 0.068, -0.4, 0.094, 0.34, 0.133, 0.3, 0.171, -0.2, 0.262, 0.16]);

export function renderImpulse(sampleRate) {
  const cached = impulses.get(sampleRate);
  if (cached !== undefined) return cached;
  const length = Math.floor(IMPULSE_SECONDS * sampleRate);
  const start = Math.floor(IMPULSE_PREDELAY * sampleRate);
  const channels = [new Float32Array(length), new Float32Array(length)];
  for (let c = 0; c < 2; c += 1) {
    const out = channels[c];
    const random = generator(c === 0 ? 0x51f15e : 0x9e3779b1);
    const decay = Math.exp(-6.9 / (IMPULSE_DECAY * sampleRate));
    const build = Math.floor(0.03 * sampleRate);
    let level = 1;
    let k = 1;
    let low = 0;
    let low2 = 0;
    let white = 0;
    for (let i = start; i < length; i += 1) {
      const step = i - start;
      if (step % 64 === 0) k = 1 - Math.exp((-TAU * (900 + 8200 * Math.exp((-step / sampleRate) * 4.2))) / sampleRate);
      low += k * (random() - low);
      low2 += k * (low - low2);
      const shape = level * (step < build ? step / build : 1);
      out[i] = low2 * shape;
      white += (shape * shape) / 3;
      level *= decay;
    }
    for (let tap = 0; tap < IMPULSE_TAPS.length; tap += 2) {
      const at = Math.floor((IMPULSE_TAPS[tap] * (c === 0 ? 1 : 1.13) + IMPULSE_PREDELAY) * sampleRate);
      const width = Math.max(2, Math.floor(0.0012 * sampleRate * (1 + tap)));
      for (let i = 0; i < width && at + i < length; i += 1) {
        out[at + i] += IMPULSE_TAPS[tap + 1] * IMPULSE_TAP_GAIN * random() * (1 - i / width);
      }
    }
    onePole(out, sampleRate, 140, true);
    const tail = Math.floor(0.05 * sampleRate);
    for (let i = 0; i < tail; i += 1) out[length - 1 - i] *= i / tail;
    const unit = 1 / Math.sqrt(white);
    for (let i = 0; i < length; i += 1) out[i] *= unit;
  }
  impulses.set(sampleRate, channels);
  return channels;
}

export function bakeLoop(samples, sampleRate, from, to, fade) {
  const start = Math.max(0, Math.round(from * sampleRate));
  let period = Math.round((to - from) * sampleRate);
  let cross = Math.max(1, Math.round(fade * sampleRate));
  if (start + period + cross > samples.length) {
    period = Math.max(2, samples.length - start - cross);
    if (period < cross * 2) {
      cross = Math.max(1, Math.floor(samples.length / 8));
      period = Math.max(2, samples.length - start - cross);
    }
  }
  const out = new Float32Array(period);
  const body = period - cross;
  for (let i = 0; i < body; i += 1) out[i] = samples[start + cross + i];
  for (let i = 0; i < cross; i += 1) {
    const w = (i + 1) / (cross + 1);
    out[body + i] = samples[start + period + i] * (1 - w) + samples[start + i] * w;
  }
  return out;
}
