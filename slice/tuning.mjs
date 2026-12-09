export const SIM = Object.freeze({
  dt: 1 / 60,
});

export const TANK = Object.freeze({
  radius: 0.95,
});

export const DRIVE = Object.freeze({
  axisMax: 127,
  slowTurnBelow: 0.2,
  slowTurnBoost: 0.25,
  backStepAngle: 120,
});

export const HULLS = Object.freeze({
  vanguard: Object.freeze({
    turnRate: 230,
    turretRate: 400,
    topSpeed: 6.5,
    accel: 20,
    brake: 30,
    backStepGrace: 0.45,
    reverseShare: 0.65,
    mass: 1,
  }),
  heavy: Object.freeze({
    turnRate: 80,
    turretRate: 90,
    topSpeed: 3.25,
    accel: 10,
    brake: 15,
    backStepGrace: 0.45,
    reverseShare: 0.65,
    mass: 2,
  }),
});

export const GRIP = Object.freeze({
  road: 1.0,
  sand: 0.8,
  mud: 0.6,
  ice: 0.15,
  oil: 0.15,
});

export const SLOPE = Object.freeze({
  up: -0.25,
  down: 0.1,
});

export const TERRAIN = Object.freeze({
  tierHeight: 1.2,
  defaultSurface: "road",
});

export const COLLISION = Object.freeze({
  cell: 4,
  staticPasses: 4,
  pairPasses: 2,
  softShare: 0.5,
  softShear: 0.5,
  slop: 1e-9,
});

export const ARENA = Object.freeze({
  tiers: 3,
  chunkLength: 2,
  wallRadius: Object.freeze({ masonry: 0.3, steel: 0.25, rock: 0.5, timber: 0.2, sandbag: 0.35 }),
  boundaryRadius: 0.25,
  cliffRadius: 0.1,
  bankRadius: 0.2,
  navCell: 1,
  clearanceProbe: 2,
});

export const PROPS = Object.freeze({
  barrel: Object.freeze({ radius: 0.45, height: "low", blast: 3.5 }),
  ammoDump: Object.freeze({ size: Object.freeze([2, 1.4]), height: "low", blast: 5 }),
  topple: Object.freeze({ radius: 0.8, height: "full" }),
  barrier: Object.freeze({ radius: 0.3, height: "full" }),
  bridge: Object.freeze({ railRadius: 0.15, height: "low" }),
  emplacement: Object.freeze({ radius: 1.1, height: "full" }),
});

export const NAV_COST = Object.freeze({
  step: 1,
  surface: Object.freeze({ road: 0, sand: 0.25, mud: 0.6, ice: 0.5, oil: 0.5 }),
  ford: 0.5,
  breach: 2,
  hazard: 2,
  near: 0.5,
  nearDistance: 2,
});

export const ARENA_RULES = Object.freeze({
  objectiveRadius: 3,
  approachEnd: 6,
  breachBands: Object.freeze([
    Object.freeze({ levels: Object.freeze([1, 2]), min: 1, max: 1 }),
    Object.freeze({ levels: Object.freeze([3, 4, 5, 6]), min: 1, max: 2 }),
    Object.freeze({ levels: Object.freeze([7, 8, 9, 10]), min: 2, max: 3 }),
  ]),
  startExitRadius: 6,
  startExitCore: 2,
  mirrorLimit: 0.6,
  mirrorExemptLevels: Object.freeze([1]),
  bossLevels: Object.freeze([4, 7, 10]),
  duelFloor: 12,
  minPassage: 2.6,
  hiddenApproachEnd: 4,
  axisTolerance: 5,
  axisShareLimit: 0.5,
  diagonalSightline: 18,
  diagonalOffAxis: 20,
});

export const ARENA_BUDGET = Object.freeze({
  wallRuns: 36,
  chunks: 160,
  props: 24,
  concealment: 8,
  lamps: 8,
  navCells: 3000,
});
