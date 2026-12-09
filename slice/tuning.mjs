export const SIM = Object.freeze({
  dt: 1 / 60,
});

export const TANK = Object.freeze({
  radius: 0.95,
  hitbox: Object.freeze({ length: 2.2, width: 1.6 }),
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

export const SHELL = Object.freeze({
  radius: 0.12,
  bounces: 1,
  keep: 0.85,
  ricochetAngle: 60,
  range: 60,
  legs: 4,
});

export const ARMOUR = Object.freeze({
  frontArc: 55,
  rearArc: 45,
  classes: Object.freeze({
    light: Object.freeze({ front: 0.5, side: 1, rear: 1.5 }),
    medium: Object.freeze({ front: 0.5, side: 1, rear: 2 }),
    heavy: Object.freeze({ front: 0, side: 0.75, rear: 2 }),
    fortress: Object.freeze({ front: 0, side: 0, rear: 0 }),
  }),
});

export const GUNS = Object.freeze({
  cannon: Object.freeze({ damage: 4, speed: 22 }),
  light: Object.freeze({ damage: 2, speed: 14 }),
  rapid: Object.freeze({ damage: 2, speed: 18 }),
  power: Object.freeze({ damage: 4, speed: 18 }),
  heavy: Object.freeze({ damage: 2, speed: 16 }),
});

export const UNITS = Object.freeze({
  player: Object.freeze({ armor: "medium", sp: 8, gun: "cannon" }),
  basic: Object.freeze({ armor: "light", sp: 4, gun: "light" }),
  fast: Object.freeze({ armor: "light", sp: 4, gun: "rapid" }),
  power: Object.freeze({ armor: "medium", sp: 8, gun: "power" }),
  mortar: Object.freeze({ armor: "medium", sp: 8, gun: "light" }),
  rail: Object.freeze({ armor: "medium", sp: 8, gun: "light" }),
  armor: Object.freeze({ armor: "heavy", sp: 12, gun: "heavy" }),
  bulwark: Object.freeze({ armor: "heavy", sp: 12, gun: "heavy", frontArc: 75 }),
  boss: Object.freeze({ armor: "fortress", sp: 16, gun: "power" }),
});

export const SPLASH = Object.freeze({
  innerShare: 0.5,
  outer: 0.5,
});

export const SPECIALS = Object.freeze({
  mortar: Object.freeze({ aim: 1.4, recover: 2, damage: 2, blast: 2.5, minRange: 6 }),
  rail: Object.freeze({ aim: 1.2, recover: 2, damage: 2, range: SHELL.range }),
});

export const PICKUP = Object.freeze({
  lifetime: 15,
  radius: 0.6,
  shield: 6,
  rapidFire: 8,
  freeze: 4,
  freezeBoss: 2,
  heavyShellCount: 3,
  repair: 3,
  supportChargeMax: 2,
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

export const NAV = Object.freeze({
  fieldInterval: 6,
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

export const ARENA_VIEW = Object.freeze({
  camera: Object.freeze({
    fov: 36,
    elevation: 58,
    groundWidth: Object.freeze({ landscape: 30, portrait: 17 }),
    aimLead: 3,
    velocityLead: 0.35,
    spring: 6,
    dolly: Object.freeze({ near: 1, far: 1.15, time: 0.8 }),
    outlineMargin: 3,
    near: 0.1,
    far: 400,
  }),
  loop: Object.freeze({ maxSteps: 3 }),
  shadow: Object.freeze({ half: 17, near: 1, far: 60, mapSize: 1024 }),
  heights: Object.freeze({ full: 2, low: 0.9 }),
  budget: Object.freeze({ staticMeshes: 16, sceneMeshes: 220, tankMeshes: 4, tanks: 7, runMeshes: 3 }),
});
