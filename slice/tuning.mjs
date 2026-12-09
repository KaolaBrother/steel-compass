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
