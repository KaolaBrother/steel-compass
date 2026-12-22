export const BIOMES = Object.freeze(["courtyard", "desert", "river", "citadel", "siege"]);

export const MAX_STAGE_LAMPS = 4;

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

const rgb = (r, g, b) => ({ r, g, b });

const SODIUM = Object.freeze([1, 0.56, 0.22]);
const SEARCHLIGHT_COLOR = Object.freeze([1, 0.9, 0.72]);
const MAST = Object.freeze({ x: 0, z: -16.5 });
const SEARCHLIGHT_HEIGHT = 6.2;

const CITADEL_PALETTE = {
  ground: rgb(0.46, 0.46, 0.49),
  groundAccent: rgb(0.36, 0.36, 0.39),
  brick: rgb(0.58, 0.53, 0.47),
  mortar: rgb(0.24, 0.24, 0.25),
  steel: rgb(0.58, 0.62, 0.72),
  water: rgb(0.09, 0.15, 0.24),
  canopy: rgb(0.2, 0.3, 0.2),
  perimeter: rgb(0.36, 0.38, 0.42),
};

const PALETTES = {
  courtyard: {
    ground: rgb(0.6, 0.53, 0.42),
    groundAccent: rgb(0.48, 0.42, 0.33),
    brick: rgb(0.72, 0.32, 0.2),
    mortar: rgb(0.42, 0.33, 0.27),
    steel: rgb(0.55, 0.57, 0.66),
    water: rgb(0.2, 0.42, 0.78),
    canopy: rgb(0.24, 0.52, 0.22),
    perimeter: rgb(0.48, 0.47, 0.52),
  },
  desert: {
    ground: rgb(0.8, 0.66, 0.43),
    groundAccent: rgb(0.68, 0.53, 0.33),
    brick: rgb(0.78, 0.45, 0.26),
    mortar: rgb(0.56, 0.42, 0.3),
    steel: rgb(0.6, 0.58, 0.55),
    water: rgb(0.14, 0.5, 0.62),
    canopy: rgb(0.42, 0.52, 0.2),
    perimeter: rgb(0.62, 0.5, 0.36),
  },
  river: {
    ground: rgb(0.46, 0.44, 0.35),
    groundAccent: rgb(0.3, 0.33, 0.23),
    brick: rgb(0.55, 0.49, 0.44),
    mortar: rgb(0.29, 0.29, 0.26),
    steel: rgb(0.34, 0.38, 0.43),
    water: rgb(0.08, 0.3, 0.33),
    canopy: rgb(0.16, 0.4, 0.22),
    perimeter: rgb(0.47, 0.47, 0.43),
  },
  citadel: CITADEL_PALETTE,
  siege: {
    ground: rgb(0.43, 0.42, 0.46),
    groundAccent: rgb(0.26, 0.25, 0.29),
    brick: rgb(0.4, 0.25, 0.21),
    mortar: rgb(0.19, 0.17, 0.18),
    steel: rgb(0.32, 0.34, 0.41),
    water: rgb(0.04, 0.08, 0.14),
    canopy: rgb(0.1, 0.25, 0.16),
    perimeter: rgb(0.24, 0.23, 0.3),
  },
};

const NEUTRAL_GRADE = { exposure: 1, contrast: 1, saturation: 1, temperature: 0, tint: 0 };
const NO_FOG = { density: 0, color: [0, 0, 0] };

const lamp = (x, y, z, color, intensity, range) => ({ x, y, z, color, intensity, range });

function theme(level, biome, entry) {
  return {
    level,
    biome,
    hour: entry.hour,
    sun: entry.sun,
    ambient: entry.ambient,
    hemisphere: entry.hemisphere,
    clear: entry.clear,
    fog: entry.fog ?? NO_FOG,
    bloom: entry.bloom,
    grade: { ...NEUTRAL_GRADE, ...(entry.grade ?? {}) },
    vignette: entry.vignette,
    lamps: entry.lamps ?? [],
    lampGain: entry.lampGain ?? 1,
    look: entry.look ?? {},
    palette: PALETTES[biome],
  };
}

const LEVELS = [
  theme(1, "courtyard", {
    hour: "morning",
    lampGain: 0.25,
    sun: { azimuthDeg: 35, elevationDeg: 48, intensity: 2.6, color: [1, 0.95, 0.84] },
    ambient: [0.24, 0.26, 0.32],
    hemisphere: { sky: [0.5, 0.64, 0.9], ground: [0.3, 0.24, 0.16], intensity: 1.4 },
    clear: [0.3, 0.26, 0.19],
    bloom: { intensity: 0.25, threshold: 1.1, radius: 0.5 },
    grade: { exposure: 0.78, contrast: 1.12, saturation: 1.22 },
    vignette: { strength: 0.22, radius: 0.8 },
  }),
  theme(2, "courtyard", {
    hour: "late morning",
    lampGain: 0.25,
    sun: { azimuthDeg: 20, elevationDeg: 58, intensity: 2.7, color: [1, 0.97, 0.9] },
    ambient: [0.24, 0.26, 0.31],
    hemisphere: { sky: [0.54, 0.68, 0.92], ground: [0.3, 0.26, 0.18], intensity: 1.4 },
    clear: [0.31, 0.27, 0.2],
    bloom: { intensity: 0.22, threshold: 1.15, radius: 0.5 },
    grade: { exposure: 0.78, contrast: 1.12, saturation: 1.2 },
    vignette: { strength: 0.2, radius: 0.8 },
  }),
  theme(3, "desert", {
    hour: "hard noon",
    lampGain: 0.2,
    sun: { azimuthDeg: 10, elevationDeg: 72, intensity: 2.9, color: [1, 0.97, 0.9] },
    ambient: [0.26, 0.24, 0.2],
    hemisphere: { sky: [0.62, 0.7, 0.86], ground: [0.44, 0.35, 0.22], intensity: 1.2 },
    clear: [0.46, 0.37, 0.24],
    bloom: { intensity: 0.2, threshold: 1.2, radius: 0.5 },
    grade: { exposure: 0.74, contrast: 1.16, saturation: 1.12, temperature: 0.06 },
    vignette: { strength: 0.2, radius: 0.82 },
  }),
  theme(4, "desert", {
    hour: "golden hour",
    lampGain: 0.55,
    sun: { azimuthDeg: 65, elevationDeg: 20, intensity: 3.3, color: [1, 0.6, 0.3] },
    ambient: [0.17, 0.13, 0.17],
    hemisphere: { sky: [0.56, 0.46, 0.66], ground: [0.34, 0.18, 0.1], intensity: 1.15 },
    clear: [0.32, 0.17, 0.1],
    bloom: { intensity: 0.35, threshold: 1, radius: 0.6 },
    grade: { exposure: 0.9, contrast: 1.1, saturation: 1.08, temperature: 0.1 },
    vignette: { strength: 0.3, radius: 0.75 },
  }),
  theme(5, "river", {
    hour: "dusk",
    sun: { azimuthDeg: 100, elevationDeg: 17, intensity: 4.6, color: [1, 0.5, 0.4] },
    ambient: [0.14, 0.12, 0.19],
    hemisphere: { sky: [0.45, 0.42, 0.68], ground: [0.21, 0.17, 0.14], intensity: 0.9 },
    clear: [0.16, 0.12, 0.17],
    fog: { density: 0.012, color: [0.16, 0.12, 0.17] },
    bloom: { intensity: 0.42, threshold: 0.9, radius: 0.6 },
    grade: { exposure: 1, contrast: 1.06, saturation: 1.1, temperature: 0.02, tint: -0.06 },
    vignette: { strength: 0.34, radius: 0.72 },
    lamps: [
      lamp(-4, 2.2, 9.5, [1, 0.62, 0.28], 20, 7.5),
      lamp(4, 2.2, 9.5, [1, 0.62, 0.28], 20, 7.5),
    ],
  }),
  theme(6, "river", {
    hour: "blue hour",
    sun: { azimuthDeg: 210, elevationDeg: 64, intensity: 0.8, color: [0.55, 0.66, 1] },
    ambient: [0.1, 0.15, 0.19],
    hemisphere: { sky: [0.16, 0.4, 0.55], ground: [0.07, 0.09, 0.1], intensity: 1.3 },
    clear: [0.06, 0.11, 0.16],
    fog: { density: 0.012, color: [0.06, 0.11, 0.16] },
    bloom: { intensity: 0.55, threshold: 0.85, radius: 0.65 },
    grade: { exposure: 1.25, contrast: 1.02, temperature: -0.14, tint: -0.06 },
    vignette: { strength: 0.38, radius: 0.7 },
    lamps: [
      lamp(-4, 2.2, -6, [1, 0.68, 0.32], 46, 9.5),
      lamp(4, 2.2, 0, [1, 0.68, 0.32], 46, 9.5),
      lamp(-6, 2.2, 4, [1, 0.68, 0.32], 46, 9.5),
      lamp(4, 2.2, 6, [1, 0.68, 0.32], 46, 9.5),
    ],
  }),
  theme(7, "citadel", {
    hour: "overcast evening",
    sun: { azimuthDeg: 248, elevationDeg: 34, intensity: 0.85, color: [0.88, 0.88, 0.92] },
    lampGain: 0.6,
    ambient: [0.4, 0.41, 0.46],
    hemisphere: { sky: [0.62, 0.67, 0.76], ground: [0.25, 0.25, 0.26], intensity: 1.15 },
    clear: [0.18, 0.19, 0.22],
    fog: { density: 0.006, color: [0.18, 0.19, 0.22] },
    bloom: { intensity: 0.4, threshold: 1, radius: 0.5 },
    grade: { contrast: 1.14, saturation: 0.92, temperature: -0.01, exposure: 1.05 },
    vignette: { strength: 0.32, radius: 0.76 },
    lamps: [
      lamp(-9.5, 3, 9.5, SODIUM, 34, 11),
      lamp(9.5, 3, 9.5, SODIUM, 34, 11),
      lamp(-9.5, 3, -9.5, SODIUM, 34, 11),
      lamp(9.5, 3, -9.5, SODIUM, 34, 11),
    ],
  }),
  theme(8, "citadel", {
    hour: "night",
    sun: { azimuthDeg: 286, elevationDeg: 40, intensity: 0.95, color: [0.58, 0.68, 1] },
    ambient: [0.38, 0.4, 0.49],
    hemisphere: { sky: [0.34, 0.38, 0.52], ground: [0.17, 0.14, 0.13], intensity: 1.35 },
    clear: [0.035, 0.04, 0.055],
    fog: { density: 0.0025, color: [0.06, 0.065, 0.08] },
    bloom: { intensity: 0.6, threshold: 0.92, radius: 0.65 },
    grade: { exposure: 1.5, contrast: 1.08, saturation: 0.86, temperature: 0.02 },
    vignette: { strength: 0.34, radius: 0.74 },
    lamps: [
      lamp(-9, 3, 7, SODIUM, 42, 12),
      lamp(9, 3, 7, SODIUM, 42, 12),
      lamp(0, 3, -9, SODIUM, 38, 12),
      lamp(MAST.x, SEARCHLIGHT_HEIGHT, MAST.z, SEARCHLIGHT_COLOR, 22, 10),
    ],
  }),
  theme(9, "siege", {
    hour: "moonlight",
    sun: { azimuthDeg: 300, elevationDeg: 52, intensity: 0.9, color: [0.5, 0.62, 1] },
    ambient: [0.03, 0.04, 0.07],
    hemisphere: { sky: [0.12, 0.18, 0.36], ground: [0.05, 0.05, 0.07], intensity: 0.8 },
    clear: [0.012, 0.016, 0.035],
    bloom: { intensity: 0.6, threshold: 0.9, radius: 0.7 },
    grade: { exposure: 1.05, temperature: -0.1 },
    vignette: { strength: 0.4, radius: 0.7 },
    lamps: [
      lamp(0, 2.4, 11.2, [1, 0.72, 0.34], 30, 10),
      lamp(-12, 2.5, -12, [1, 0.22, 0.12], 28, 8),
      lamp(0, 2.5, -12, [1, 0.22, 0.12], 28, 8),
      lamp(12, 2.5, -12, [1, 0.22, 0.12], 28, 8),
    ],
  }),
  theme(10, "siege", {
    hour: "fires and alarms",
    sun: { azimuthDeg: 320, elevationDeg: 50, intensity: 1.25, color: [0.6, 0.64, 1] },
    ambient: [0.15, 0.11, 0.12],
    hemisphere: { sky: [0.36, 0.27, 0.36], ground: [0.18, 0.1, 0.07], intensity: 1.35 },
    clear: [0.05, 0.02, 0.02],
    bloom: { intensity: 0.65, threshold: 0.88, radius: 0.7 },
    grade: { exposure: 1.35, contrast: 1.06, temperature: 0.05 },
    vignette: { strength: 0.34, radius: 0.74 },
    lamps: [
      lamp(0, 2.4, 11.2, [1, 0.72, 0.34], 30, 10),
      lamp(-8, 2.2, 2, [1, 0.6, 0.25], 22, 8),
      lamp(8, 2.2, 2, [1, 0.6, 0.25], 22, 8),
      lamp(0, 2.5, -12, [1, 0.22, 0.12], 28, 8),
    ],
  }),
];

const MENU = theme(0, "courtyard", {
  hour: "morning",
  sun: { azimuthDeg: 35, elevationDeg: 48, intensity: 3.4, color: [1, 0.95, 0.84] },
  ambient: [0.1, 0.11, 0.14],
  hemisphere: { sky: [0.5, 0.64, 0.9], ground: [0.3, 0.24, 0.16], intensity: 0.6 },
  clear: [0.11, 0.1, 0.09],
  bloom: { intensity: 0.25, threshold: 1.1, radius: 0.5 },
  grade: { contrast: 1.04, saturation: 1.12 },
  vignette: { strength: 0.22, radius: 0.8 },
});

export const STAGE_THEMES = deepFreeze({
  ...Object.fromEntries(LEVELS.map((entry) => [entry.level, entry])),
  menu: MENU,
});

export function stageTheme(level) {
  return STAGE_THEMES[level] ?? STAGE_THEMES.menu;
}
