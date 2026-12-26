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
    turretRate: 60,
    topSpeed: 3.25,
    accel: 10,
    brake: 15,
    backStepGrace: 0.45,
    reverseShare: 0.65,
    mass: 2,
  }),
  scout: Object.freeze({
    turnRate: 260,
    turretRate: 480,
    topSpeed: 8.5,
    accel: 26,
    brake: 36,
    backStepGrace: 0.45,
    reverseShare: 0.65,
    mass: 0.8,
  }),
  bastion: Object.freeze({
    turnRate: 170,
    turretRate: 300,
    topSpeed: 5,
    accel: 14,
    brake: 24,
    backStepGrace: 0.45,
    reverseShare: 0.65,
    mass: 1.6,
  }),
  fast: Object.freeze({
    turnRate: 190,
    turretRate: 200,
    topSpeed: 5.6,
    accel: 16,
    brake: 24,
    backStepGrace: 0.45,
    reverseShare: 0.65,
    mass: 0.8,
  }),
  light: Object.freeze({
    turnRate: 140,
    turretRate: 150,
    topSpeed: 4.4,
    accel: 13,
    brake: 20,
    backStepGrace: 0.45,
    reverseShare: 0.65,
    mass: 1,
  }),
  mount: Object.freeze({
    turnRate: 60,
    turretRate: 220,
    topSpeed: 1,
    accel: 8,
    brake: 20,
    backStepGrace: 0.45,
    reverseShare: 0.5,
    mass: 1000,
  }),
  casemate: Object.freeze({
    turnRate: 45,
    slowTurnBoost: 0,
    turretRate: 40,
    topSpeed: 2.6,
    accel: 8,
    brake: 20,
    backStepGrace: 0.45,
    reverseShare: 0.5,
    mass: 8,
  }),
  launcher: Object.freeze({
    turnRate: 70,
    turretRate: 70,
    topSpeed: 3.4,
    accel: 8,
    brake: 20,
    backStepGrace: 0.45,
    reverseShare: 0.6,
    mass: 8,
  }),
  crawler: Object.freeze({
    turnRate: 35,
    slowTurnBoost: 0,
    turretRate: 120,
    topSpeed: 1.8,
    accel: 4,
    brake: 12,
    backStepGrace: 0.45,
    reverseShare: 0.5,
    mass: 16,
  }),
  train: Object.freeze({
    turnRate: 90,
    turretRate: 90,
    topSpeed: 7,
    accel: 8,
    brake: 20,
    backStepGrace: 0.45,
    reverseShare: 0.5,
    mass: 40,
  }),
  hovercraft: Object.freeze({
    turnRate: 60,
    turretRate: 100,
    topSpeed: 5,
    accel: 8,
    brake: 20,
    backStepGrace: 0.45,
    reverseShare: 0.5,
    mass: 30,
  }),
  wasp: Object.freeze({
    turnRate: 360,
    turretRate: 360,
    topSpeed: 12,
    accel: 40,
    brake: 40,
    backStepGrace: 0.45,
    reverseShare: 1,
    mass: 0.001,
  }),
  copter: Object.freeze({
    turnRate: 150,
    turretRate: 150,
    topSpeed: 7,
    accel: 9,
    brake: 14,
    backStepGrace: 0.45,
    reverseShare: 1,
    mass: 0.001,
  }),
  medium: Object.freeze({
    turnRate: 110,
    turretRate: 120,
    topSpeed: 3.9,
    accel: 11,
    brake: 18,
    backStepGrace: 0.45,
    reverseShare: 0.65,
    mass: 1.3,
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
    structure: Object.freeze({ front: 1, side: 1, rear: 1 }),
  }),
});

export const GUNS = Object.freeze({
  cannon: Object.freeze({ damage: 4, speed: 22, reload: 0.6 }),
  light: Object.freeze({ damage: 2, speed: 10, reload: 1.6 }),
  rapid: Object.freeze({ damage: 2, speed: 12, reload: 1 }),
  power: Object.freeze({ damage: 4, speed: 12, reload: 1.5 }),
  heavy: Object.freeze({ damage: 2, speed: 10, reload: 2 }),
  sentry: Object.freeze({ damage: 2, speed: 22, reload: 0.8 }),
  chin: Object.freeze({ damage: 1.5, speed: 11, reload: 0.22 }),
  rotary: Object.freeze({ damage: 0.6, speed: 32, reload: 0.3 }),
  autocannon: Object.freeze({ damage: 1.5, speed: 24, reload: 0.25 }),
  howitzer: Object.freeze({ damage: 5, speed: 16, reload: 2.2, arc: true, blast: 2.5, apex: 4, minRange: 4, reach: 14 }),
  railgun: Object.freeze({ damage: 6, speed: 400, reload: 1.6, charge: 0.8, pierce: 1 }),
  rocket: Object.freeze({ damage: 6, speed: 12, reload: 0.8, splash: 2.5 }),
  grenade: Object.freeze({ damage: 6, speed: 14, reload: 0.8, arc: true, blast: 3, apex: 3, minRange: 3, maxRange: 12, reach: 9 }),
});

export const LOADOUT = Object.freeze({
  start: Object.freeze({ hull: "vanguard", gun: "cannon", support: "missiles", drone: "gun" }),
  hulls: Object.freeze({
    vanguard: Object.freeze({ sp: 8, armor: "medium", frontUp: 0 }),
    scout: Object.freeze({ sp: 6, armor: "medium", frontUp: 0 }),
    bastion: Object.freeze({ sp: 12, armor: "medium", frontUp: 1 }),
  }),
  guns: Object.freeze(["cannon", "autocannon", "howitzer", "railgun", "rocket", "grenade"]),
  supports: Object.freeze(["missiles", "air", "fortify", "turret"]),
  drones: Object.freeze(["gun", "laser", "micro"]),
});

export const UNLOCKS = Object.freeze({
  hull: Object.freeze({
    vanguard: Object.freeze({ stars: 0 }),
    scout: Object.freeze({ stars: 6 }),
    bastion: Object.freeze({ stars: 14 }),
  }),
  gun: Object.freeze({
    cannon: Object.freeze({ stars: 0 }),
    autocannon: Object.freeze({ stars: 4 }),
    howitzer: Object.freeze({ stars: 10 }),
    railgun: Object.freeze({ stars: 18 }),
    rocket: Object.freeze({ stars: 12 }),
    grenade: Object.freeze({ stars: 24 }),
  }),
  support: Object.freeze({
    missiles: Object.freeze({ stars: 0 }),
    air: Object.freeze({ stars: 0 }),
    fortify: Object.freeze({ stars: 0 }),
    turret: Object.freeze({ by: "wrench" }),
  }),
  drone: Object.freeze({
    gun: Object.freeze({ stars: 0 }),
    laser: Object.freeze({ stars: 9 }),
    micro: Object.freeze({ stars: 21 }),
  }),
  mutator: Object.freeze({
    mirror: Object.freeze({ medals: 2 }),
    elite: Object.freeze({ medals: 14 }),
    ironRain: Object.freeze({ medals: 9 }),
    blackout: Object.freeze({ medals: 18 }),
    rush: Object.freeze({ medals: 5 }),
  }),
});

export const SERVICE = Object.freeze({
  xp: Object.freeze([0, 150, 400, 800, 1350, 2050, 2900, 3900, 5000, 6200]),
  score: 100,
  lost: 0.5,
  perks: Object.freeze(["reload", "speed", "sp", "reload", "speed", "reload", "sp", "speed", "reload"]),
  step: Object.freeze({ sp: 1, reload: 0.02, speed: 0.02 }),
});

export const MUTATORS = Object.freeze({
  mirror: Object.freeze({ multiplier: 1.1 }),
  elite: Object.freeze({ multiplier: 1.3 }),
  ironRain: Object.freeze({ multiplier: 1.25, first: 22, interval: 15, warn: 2.6, reach: 12, blast: 2.6, damage: 3 }),
  blackout: Object.freeze({ multiplier: 1.15 }),
  rush: Object.freeze({ multiplier: 1.15, pace: 0.7 }),
});

export const UNITS = Object.freeze({
  player: Object.freeze({ armor: "medium", sp: 8, gun: "cannon", hull: "vanguard", roles: Object.freeze([]) }),
  basic: Object.freeze({ armor: "light", sp: 4, gun: "light", hull: "light", roles: Object.freeze(["assault", "hunter"]) }),
  fast: Object.freeze({ armor: "light", sp: 4, gun: "rapid", hull: "fast", roles: Object.freeze(["flanker"]) }),
  power: Object.freeze({ armor: "medium", sp: 8, gun: "power", hull: "medium", roles: Object.freeze(["hunter", "assault"]) }),
  mortar: Object.freeze({ armor: "medium", sp: 8, gun: "light", hull: "medium", roles: Object.freeze(["artillery"]) }),
  rail: Object.freeze({ armor: "medium", sp: 8, gun: "light", hull: "medium", roles: Object.freeze(["sniper"]) }),
  armor: Object.freeze({ armor: "heavy", sp: 12, gun: "heavy", hull: "heavy", roles: Object.freeze(["bulwark"]) }),
  bulwark: Object.freeze({ armor: "heavy", sp: 12, gun: "heavy", frontArc: 75, hull: "heavy", roles: Object.freeze(["bulwark"]) }),
  sapper: Object.freeze({ armor: "light", sp: 6, gun: "power", hull: "light", roles: Object.freeze(["sapper"]) }),
  aegis: Object.freeze({ armor: "medium", sp: 8, gun: "light", hull: "medium", roles: Object.freeze(["aegis"]) }),
  ram: Object.freeze({ armor: "light", sp: 4, gun: "light", hull: "fast", roles: Object.freeze(["ram"]) }),
  mender: Object.freeze({ armor: "light", sp: 6, gun: "light", hull: "light", roles: Object.freeze(["mender"]) }),
  hauler: Object.freeze({ armor: "medium", sp: 12, gun: "light", hull: "medium", roles: Object.freeze(["hauler"]) }),
  command: Object.freeze({ armor: "medium", sp: 10, gun: "light", hull: "medium", roles: Object.freeze(["commander"]) }),
  transport: Object.freeze({ armor: "heavy", sp: 16, gun: "light", hull: "heavy", roles: Object.freeze(["transport"]) }),
  "drone-truck": Object.freeze({ armor: "medium", sp: 10, gun: "light", hull: "medium", roles: Object.freeze(["launcher"]) }),
  copter: Object.freeze({ armor: "structure", sp: 14, gun: "chin", hull: "copter", flies: true, roles: Object.freeze([]) }),
  truck: Object.freeze({ armor: "medium", sp: 10, gun: "light", hull: "medium", roles: Object.freeze([]) }),
  turret: Object.freeze({ armor: "medium", sp: 12, gun: "sentry", hull: "mount", roles: Object.freeze([]) }),
  boss: Object.freeze({ armor: "fortress", sp: 16, gun: "power", hull: "heavy", roles: Object.freeze([]) }),
  warden: Object.freeze({ armor: "fortress", sp: 160, gun: "power", frontArc: 75, hull: "casemate", roles: Object.freeze([]) }),
  train: Object.freeze({ armor: "fortress", sp: 76, gun: "heavy", frontArc: 75, hull: "train", roles: Object.freeze([]) }),
  "gun-car": Object.freeze({ armor: "medium", sp: 16, gun: "light", hull: "train", roles: Object.freeze([]) }),
  "troop-car": Object.freeze({ armor: "medium", sp: 16, gun: "light", hull: "train", roles: Object.freeze([]) }),
  hive: Object.freeze({ armor: "fortress", sp: 210, gun: "power", frontArc: 60, hull: "hovercraft", roles: Object.freeze([]) }),
  wasp: Object.freeze({ armor: "structure", sp: 3, gun: "light", hull: "wasp", roles: Object.freeze([]) }),
  marshal: Object.freeze({ armor: "fortress", sp: 120, gun: "power", frontArc: 75, hull: "launcher", roles: Object.freeze([]) }),
  crown: Object.freeze({ armor: "fortress", sp: 84, gun: "power", frontArc: 75, hull: "crawler", roles: Object.freeze([]) }),
});

export const FIRE = Object.freeze({
  range: 30,
  engage: 20,
  leadCap: 1.2,
  lockBonus: 0.15,
  holdCone: 4,
  assistCone: 6,
  glint: 0.45,
  guess: Object.freeze({ lead: Object.freeze([0.35, 1.1]), spread: 0.16 }),
  sightDelay: Object.freeze([0.35, 0.6]),
});

export const BIG_GUN = Object.freeze({
  damage: 9,
  recharge: 3,
  max: 5,
  splash: 1.75,
  breaks: Object.freeze(["masonry", "sandbag", "timber"]),
});

export const DRONE = Object.freeze({
  count: 1,
  damage: 2,
  reload: 0.6,
  range: 16,
  speed: 22,
  orbit: 2.2,
  spin: 1.6,
  altitude: 1.5,
});

export const PERCEPTION = Object.freeze({
  memory: 3,
  search: 8,
});

export const STEERING = Object.freeze({
  separation: 3.2,
  separationWeight: 1.4,
  feelerLength: 2.4,
  feelerAngle: 35,
  feelerProbe: 0.55,
  feelerWeight: 1.6,
  deflectMax: 1.2,
  waypointReach: 0.6,
  replan: 1.5,
  goalShift: 2,
  faceCone: 4,
  faceThrottle: 0.25,
  brakeCone: 40,
  brakeGap: 0.8,
  brakeFloor: 0.1,
  yieldReach: 0.8,
  yieldCos: 0,
  yieldStep: 2.6,
  yieldAhead: 0.5,
  yieldTime: 2,
  escapeCells: 400,
});

export const STALL = Object.freeze({
  window: 1.5,
  escalate: 0.75,
  progress: 0.5,
  reverse: 0.6,
  reverseTurn: 45,
  avoidRadius: 1.5,
  avoidTime: 4,
  penalty: 8,
  settle: 3,
});

export const ROLES = Object.freeze({
  assault: Object.freeze({ arrive: 3, breach: 8 }),
  hunter: Object.freeze({ near: 7, far: 14, behindBulwark: 3, escort: 12, escortOffsets: Object.freeze([0, 2.6, -2.6, 5.2, -5.2]) }),
  flanker: Object.freeze({ paths: 2, distances: Object.freeze([7, 5.5, 4]), turns: Object.freeze([0, 20, 35]), clear: 3, ban: 2.5, banTime: 4 }),
  sniper: Object.freeze({ shots: 3, ring: 18, minMove: 6, candidates: 24, wait: 8 }),
  artillery: Object.freeze({ flee: 6, fleeTo: 10, minRange: 6, maxRange: 26, hide: 5, candidates: 16, interval: 4 }),
  bulwark: Object.freeze({ hold: 10, turn: 0.35 }),
  sapper: Object.freeze({ range: 16 }),
  runner: Object.freeze({ reach: 2 }),
  attend: Object.freeze({ gap: 3, arrive: 1.2 }),
  ghost: Object.freeze({ sense: 11, flee: 7.5, interval: 2.6, nestShots: 2, shift: 3, arrive: 1.5, travel: 8, linger: 0.8 }),
  twin: Object.freeze({ gap: 2.4, rejoin: 4, dock: 0.35, align: 25, lead: 0.5, meet: 9, slack: 0.7, together: 1.2, back: 30, apart: 2, turned: 75, cause: 2.5 }),
});

export const ACES = Object.freeze({
  units: Object.freeze(["basic", "fast", "power", "armor", "mortar", "rail", "bulwark", "sapper"]),
  active: 2,
  standardSp: 5,
  score: 2,
  drops: Object.freeze(["rapid-fire", "shield", "heavy-shell", "repair", "support-charge", "freeze"]),
  traits: Object.freeze({
    plated: Object.freeze({ sp: 1.5, armor: 1 }),
    frenzied: Object.freeze({ sp: 1.25, speed: 1.3, turret: 1.4, reload: 0.6 }),
    mending: Object.freeze({ sp: 1.5, wait: 2.5, rate: 0.9 }),
  }),
});
export const FIELD = Object.freeze({
  at: Object.freeze([Object.freeze([14, 26]), Object.freeze([44, 62])]),
  retry: 2,
  tries: 24,
  spill: 1.6,
  airdrop: Object.freeze({ reach: Object.freeze([5, 11]), fall: 3, drops: Object.freeze(["repair", "shield", "rapid-fire", "heavy-shell", "support-charge", "freeze"]) }),
  shelling: Object.freeze({ shells: 5, lead: 1.6, gap: 0.9, warn: 1.6, track: 0.6, reach: 3.5, blast: 2.6, damage: 2 }),
  bombers: Object.freeze({ foes: 2, crowd: 6 }),
  raid: Object.freeze({ count: Object.freeze([3, 4]), full: 11, start: Object.freeze([18, 32]), inside: 1 }),
  hauler: Object.freeze({ stay: 45, reach: 2.5, drops: Object.freeze(["repair", "shield", "rapid-fire", "heavy-shell", "support-charge", "extra-life"]) }),
});
export const SPECIALISTS = Object.freeze({
  aegis: Object.freeze({ reach: 6.5, first: 1.5, interval: 4 }),
  mender: Object.freeze({ reach: 5.5, interval: 1, sp: 1 }),
  ram: Object.freeze({ arm: 3.2, fuse: 0.8, blast: 3, damage: 4 }),
  command: Object.freeze({ reach: 9, speed: 1.2, reload: 0.8 }),
  "drone-truck": Object.freeze({ first: 2.5, reach: 26, warn: 1.2, gap: 0.3, every: 6, count: Object.freeze([3, 4]), full: 16 }),
  transport: Object.freeze({ reach: 13, open: 1.6, squad: Object.freeze(["basic", "basic", "basic"]), sp: 2, role: "hunter" }),
});

export const GHOST = Object.freeze({
  reveal: 5,
  trackStep: 1.4,
  trackFade: 14,
});

export const TOKENS = Object.freeze({
  cap: 2,
  lateCap: 3,
  lateLevel: 7,
  hold: 4,
  cooldown: 1.5,
  windup: 1.2,
});

export const DIFFICULTY = Object.freeze({
  default: "normal",
  levels: Object.freeze({
    easy: Object.freeze({ reload: 1, glint: 1, speed: 1, turret: 1, tokens: null, tokenCooldown: 1, lives: 0 }),
    normal: Object.freeze({ reload: 1, glint: 1, speed: 1, turret: 1, tokens: null, tokenCooldown: 1, lives: 0 }),
  }),
});

export function difficultyKey(value) {
  return typeof value === "string" && Object.hasOwn(DIFFICULTY.levels, value) ? value : DIFFICULTY.default;
}

export function difficultyPace(key) {
  return key === undefined || key === null || key === DIFFICULTY.default ? null : DIFFICULTY.levels[difficultyKey(key)];
}

export function paceOf(tank, key) {
  return tank?.pace?.[key] ?? 1;
}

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
  rapidFireReload: 0.5,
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
  clearStep: 0.25,
  clearReach: 4,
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
  barrel: Object.freeze({ radius: 0.45, height: "low", blast: 3.5, damage: 6, chain: 0.12 }),
  ammoDump: Object.freeze({
    size: Object.freeze([2, 1.4]),
    height: "low",
    blast: 5,
    damage: 8,
    hits: 2,
    cookOff: Object.freeze({ shells: 6, speed: 14, damage: 2, bounces: 2, spread: 0.25 }),
  }),
  topple: Object.freeze({
    radius: 0.8,
    height: "full",
    creak: 1,
    length: Object.freeze({ tower: 8, chimney: 6, crane: 9, tree: 6 }),
    lowRadius: 0.7,
    wallRadius: 0.5,
    deckWidth: 4.2,
  }),
  barrier: Object.freeze({ radius: 0.3, height: "full", switchRadius: 0.35, plate: 1.2, period: 8 }),
  bridge: Object.freeze({ railRadius: 0.15, height: "low", sp: 16, travel: 1.5, leafRadius: 0.3, charges: 6, fuse: 0.5, gap: 0.1, blast: 3.6, finale: 7, aftermath: 3.4 }),
  sluice: Object.freeze({ radius: 0.6, height: "full", gateRadius: 0.3, travel: 2, hold: 20, drop: 0.3, rise: 0.25 }),
  emplacement: Object.freeze({
    radius: 1.1,
    height: "full",
    sp: 12,
    gun: "power",
    range: 24,
    turnRate: 60,
    capture: 3,
    pad: 1.2,
    padOffset: 2.4,
    muzzle: 0.35,
    crewReload: 4,
  }),
  pipeline: Object.freeze({ radius: 0.3, height: "low", spread: 0.2, burn: 8, fire: 1.6 }),
  turntable: Object.freeze({
    radius: 4.5,
    lane: 2,
    step: 90,
    travel: 2.5,
    postRadius: 0.35,
    postHeight: "full",
    parapetRadius: 0.3,
    parapetHeight: "low",
    rimGap: 0.2,
  }),
  crucible: Object.freeze({
    radius: 1.2,
    height: "full",
    width: 3,
    period: 30,
    first: 15,
    warn: 3,
    pour: 6,
    cool: 4,
  }),
  tide: Object.freeze({ period: 40, first: 10, travel: 3, low: 17, drop: 0.3 }),
  freight: Object.freeze({
    half: 1.3,
    height: "full",
    segment: 2,
    speed: 7,
    length: 26,
    period: 28,
    first: 9,
    warn: 3,
    bite: 0.75,
    margin: 0.4,
    lead: 1.3,
    alert: 2.6,
    look: 6,
    stop: 2,
    spare: 0.6,
    pace: 5,
  }),
  collapse: Object.freeze({ warn: 3, reach: 2.6, inset: 3.6, rubble: 0.7, match: 0.5 }),
});

export const STORM = Object.freeze({
  period: 35,
  first: 12,
  sight: 8,
  width: 14,
  speed: 4.5,
});

export const MASONRY = Object.freeze({
  hits: Object.freeze({ whole: 1, cracked: 1, rubble: 1 }),
});

export const BURN = Object.freeze({
  radius: 1.6,
  time: 4,
  damage: 1,
  interval: 0.5,
  awning: Object.freeze({ beside: 0.5, time: 0.8 }),
});

export const NAV_COST = Object.freeze({
  step: 1,
  surface: Object.freeze({ road: 0, sand: 0.25, mud: 0.6, ice: 0.5, oil: 0.5 }),
  ford: 0.5,
  breach: 2,
  hazard: 2,
  molten: 60,
  danger: 60,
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
  duelFloor: 12,
  minPassage: 2.6,
  hiddenApproachEnd: 4,
  axisTolerance: 5,
  axisShareLimit: 0.5,
  diagonalSightline: 18,
  diagonalOffAxis: 20,
  frontArc: 200,
  gateDistance: 28,
  gateRoom: Object.freeze({ radius: 6, cells: 84 }),
  ground: Object.freeze({ cells: 3600, open: 0.72 }),
});

export const ARENA_BUDGET = Object.freeze({
  wallRuns: 36,
  chunks: 160,
  props: 24,
  concealment: 8,
  lamps: 8,
  navCells: 5800,
});

const VIEW_SCALE = 1.5;

export const ARENA_VIEW = Object.freeze({
  camera: Object.freeze({
    fov: 36,
    elevation: 58,
    viewScale: VIEW_SCALE,
    apronPadding: 48,
    groundWidth: Object.freeze({ landscape: 34 * VIEW_SCALE, portrait: 18.5 * VIEW_SCALE }),
    largeScreen: Object.freeze({ minShortSide: 600, groundWidth: Object.freeze({ landscape: 42 * VIEW_SCALE, portrait: 27 * VIEW_SCALE }) }),
    aimLead: 3,
    velocityLead: 0.35,
    spring: 6,
    dolly: Object.freeze({ near: 1, far: 1.15, time: 0.8 }),
    outlineMargin: 3,
    near: 4,
    far: 400,
  }),
  loop: Object.freeze({ maxSteps: 3 }),
  storm: Object.freeze({ veil: 0.56, color: Object.freeze([0.78, 0.6, 0.38]), edge: 6, step: 0.001 }),
  shadow: Object.freeze({ half: 17, near: 1, far: 160, mapSize: 1024, texel: 34 / 1024, large: Object.freeze({ half: 34, mapSize: 2048 }) }),
  shots: Object.freeze({
    blend: 0.3,
    abandon: 1.2,
    flyover: Object.freeze({ seconds: 2.6, dolly: 1.3 }),
    boss: Object.freeze({ seconds: 2.0, dolly: 1.18, arrive: 0.4, hold: 0.65 }),
    kill: Object.freeze({ seconds: 1.4, dolly: 0.82, arrive: 0.5, hold: 0.75 }),
    dof: Object.freeze({ enabled: true, focalLength: 16, aperture: 0.45 }),
  }),
  heights: Object.freeze({ full: 2, low: 0.9 }),
  weather: Object.freeze({
    fog: Object.freeze({ haze: 0.32, margin: 5, rate: 1.5, color: Object.freeze([0.62, 0.66, 0.7]), mix: 0.6 }),
    alarm: Object.freeze({ tint: 0.3, temperature: 0.45, rate: 1.4, mix: 0.8, linger: 1.2 }),
  }),
  budget: Object.freeze({ staticMeshes: 16, sceneMeshes: 220, tankMeshes: 4, tanks: 7, tankStock: 32, firesReady: 3, runMeshes: 3, masonryMeshes: 3, toyMeshes: 24, fixtureMeshes: 1 }),
  world: Object.freeze({
    rubble: Object.freeze({ height: 0.6, spread: 1.7 }),
    fall: 0.7,
    gateTravel: 0.4,
    drawbridgeAngle: 80,
    bridgeSag: 0.9,
    creakWobble: 0.05,
    creakRate: 9,
    fires: 16,
    firePulse: Object.freeze({ intensity: 14, range: 5, priority: 2 }),
    pourPulse: Object.freeze({ intensity: 30, range: 10, priority: 3, lift: 1.2, color: Object.freeze([1, 0.56, 0.2]) }),
    fireFlicker: 11,
  }),
});

export const UPGRADES = Object.freeze({
  offer: 3,
  supplyTake: 1.4,
  supplies: 3,
  steady: Object.freeze({ from: 14, supplies: 2 }),
  kills: Object.freeze([7, 18, 24]),
  familyPull: 0.5,
  familyCap: 4,
  levels: Object.freeze({ "ap-core": 2, "he-shells": 3, "double-tap": 2, "bank-shot": 3, "tuned-engine": 3, "fast-traverse": 3, "repair-drone": 3, "reactive-plate": 3, mines: 3, demolition: 2, "tower-watch": 3, "turret-kit": 3, "chain-blast": 3, ignite: 2, flank: 2, "last-stand": 2, salvage: 2, "shock-call": 2, "side-by-side": 3, morale: 3, "spare-rack": 2 }),
  apCore: Object.freeze({ frontShift: 1 }),
  heShells: Object.freeze({ splash: Object.freeze([2, 2.6, 3.2]) }),
  doubleTap: Object.freeze({ burst: Object.freeze([2, 3]), reload: Object.freeze([1.25, 1.75]), gap: 0.12 }),
  bankShot: Object.freeze({ bounces: 1, damage: Object.freeze([1.5, 1.75, 2]) }),
  tunedEngine: Object.freeze({ speed: Object.freeze([1.15, 1.23, 1.31]), reverse: 1 }),
  fastTraverse: Object.freeze({ turret: Object.freeze([1.5, 1.75, 2]), reload: Object.freeze([0.85, 0.81, 0.77]) }),
  repairDrone: Object.freeze({ wait: 4, rate: Object.freeze([6, 5, 4]), sp: 1 }),
  reactivePlate: Object.freeze({ charge: Object.freeze([10, 8.5, 7]) }),
  mines: Object.freeze({ charges: 3, arm: 0.5, trigger: 1.3, blast: 2.5, damage: 5 }),
  demolition: Object.freeze({ reach: 0.4 }),
  turretKit: Object.freeze({ reload: Object.freeze([0.85, 0.72, 0.6]), sp: Object.freeze([4, 8, 12]), cap: Object.freeze([2, 2, 3]) }),
  towerWatch: Object.freeze({ first: 4, damage: 1, wait: Object.freeze([16, 13, 10]), count: Object.freeze([3, 4, 5]) }),
  chainBlast: Object.freeze({ delay: 0.15, radius: Object.freeze([2.2, 2.6, 3]), damage: Object.freeze([1, 1.5, 2]) }),
  ignite: Object.freeze({ seconds: 3, interval: 0.5, damage: 0.25, slick: Object.freeze({ radius: 2.2, seconds: 3, most: 2 }) }),
  flank: Object.freeze({ damage: Object.freeze([1.4, 1.8]) }),
  lastStand: Object.freeze({ share: 1 / 3, reload: Object.freeze([0.85, 0.75]), speed: Object.freeze([1.12, 1.25]) }),
  salvage: Object.freeze({ every: Object.freeze([5, 4]), reach: 8, sp: 1 }),
  magnet: Object.freeze({ reach: 4, speed: 8 }),
  shockCall: Object.freeze({ reach: Object.freeze([8, 11]), seconds: Object.freeze([2, 3]), boss: 0.5 }),
  sideBySide: Object.freeze({ back: Object.freeze([8, 6, 4]), mark: Object.freeze([1.35, 1.45, 1.55]), mend: Object.freeze([0.8, 0.65, 0.5]), draw: Object.freeze([2, 4, 6]), guns: Object.freeze([0.85, 0.72, 0.6]) }),
  morale: Object.freeze({ reach: 10, reload: Object.freeze([0.85, 0.72, 0.6]) }),
  spareRack: Object.freeze({ shots: 1 }),
});

export const ARSENAL = Object.freeze({
  drone: Object.freeze({
    tiers: Object.freeze([
      Object.freeze({ stars: 0, count: 1, damage: 1, reload: 1, range: 0 }),
      Object.freeze({ stars: 5, count: 1, damage: 1.25, reload: 0.85, range: 3 }),
      Object.freeze({ stars: 16, count: 2, damage: 1.25, reload: 0.85, range: 3 }),
    ]),
    weapons: Object.freeze({
      gun: Object.freeze({ damage: 1, reload: 1 }),
      laser: Object.freeze({ damage: 0.6, reload: 0.6 }),
      micro: Object.freeze({ damage: 0.7, reload: 2.4, count: 3, spread: 0.5, speed: 16, turn: 6, lifetime: 4, blast: 0.6, loft: Object.freeze({ apex: 2.2, cruise: 2.5, slope: 0.8, near: 6, turn: 6 }) }),
    }),
  }),
  big: Object.freeze({
    tiers: Object.freeze([
      Object.freeze({ stars: 0, damage: 1, recharge: 0, max: 0 }),
      Object.freeze({ stars: 7, damage: 1.25, recharge: -0.5, max: 1 }),
      Object.freeze({ stars: 19, damage: 1.5, recharge: -1, max: 2 }),
    ]),
    minRecharge: 1,
  }),
});

export const MOMENTUM = Object.freeze({
  styleStep: 1,
  chargePerStep: 1,
  supportCost: 10,
  overdrive: Object.freeze({ seconds: 6, reload: 0.6 }),
});

export const OBJECTIVES = Object.freeze({
  beacon: Object.freeze({ sp: 20, pip: 2 }),
  warning: Object.freeze({ lead: 0.75, margin: 0.4 }),
  hunt: Object.freeze({ escapeReach: 2.5 }),
  escort: Object.freeze({ sp: 10, armor: "medium", hull: "medium", speed: 2.4, lookAhead: 2.8, blockGap: 0.45, waypointReach: 0.6 }),
  strongpoint: Object.freeze({ sp: 10, armor: "heavy", hull: "heavy" }),
  hold: Object.freeze({ radius: 3, seconds: 6 }),
  gunboat: Object.freeze({ salvos: 3, armor: "structure", hull: "heavy", length: 5.2, width: 2, speed: 1.8, hold: 6, mark: 0.5, warn: 2.5, blast: 3, damage: 4 }),
});

export const TROOPS = Object.freeze({
  look: 0.4,
  sight: 17,
  keep: 2,
  waypoint: 3,
  abreast: 1.7,
  queue: 0.6,
  stand: 9,
  guard: 5,
  notice: 0.5,
  snap: 0.1,
  reload: 1.5,
  friend: 0.5,
  follow: Object.freeze({ back: 3.5, side: 3, slack: 2, leash: 12 }),
});

export const COMPANIONS = Object.freeze({
  crew: Object.freeze({
    sparrow: Object.freeze({ name: "麻雀", icon: "aim", from: "south-gate", unit: "fast", sp: 16, speed: 1.3, reload: 1.15, angle: 120, keen: true, sight: 23 }),
    wrench: Object.freeze({ name: "扳手", icon: "wrench", from: "stage-03", unit: "power", sp: 16, speed: 1.55, reload: 3, angle: 145 }),
    anvil: Object.freeze({ name: "铁砧", icon: "anvil", from: "oasis", unit: "armor", sp: 32, speed: 1.6, reload: 1.3, angle: 100, draw: 9 }),
    swift: Object.freeze({ name: "雨燕", icon: "swift", from: "old-dam", unit: "copter", gun: "rotary", sp: 14, speed: 1.5, reload: 1, angle: 130, sight: 20, sky: 30, flak: 7.5, rings: Object.freeze([5.2, 6.2]), near: 4.2 }),
  }),
  damage: 0.7,
  back: 10,
  warn: 3,
  rest: 15,
  look: 0.2,
  stand: 1,
  gap: 0.35,
  road: 2.6,
  follow: Object.freeze({ near: 2.7, far: 7, rings: Object.freeze([3.8, 4.8, 6, 7.4]), turns: Object.freeze([0, 20, -20, 40, 60]), ahead: 0.2, cross: 0.55 }),
  settle: Object.freeze({ step: 0.9, rings: 9 }),
  mark: Object.freeze({
    seconds: 5,
    damage: 1.25,
    keep: 3,
    ace: 6,
    boss: 9,
    menace: Object.freeze({ command: 9, mender: 8, aegis: 8, transport: 7, "drone-truck": 8, copter: 7, mortar: 7, rail: 7, armor: 6, bulwark: 6, sapper: 4, ram: 4, power: 2, strongpoint: -8 }),
  }),
  mend: Object.freeze({ reach: 7, wait: 6, sp: 1, interval: Object.freeze({ player: 20, beacon: 9, ally: 4 }) }),
});

export const LANES = Object.freeze({
  first: 4,
  interval: 20,
  cap: 7,
  laneCap: 4,
  muster: 3.4,
  armor: "structure",
  gun: "light",
  hq: Object.freeze({ sp: 260, length: 4.2, width: 3.8, body: 1.9 }),
  barracks: Object.freeze({ sp: 150, length: 3.4, width: 3, body: 1.5 }),
  outpost: Object.freeze({ radius: 4, seconds: 5 }),
  bonus: "power",
  repair: Object.freeze({ radius: 6, rate: 0.7 }),
  grow: Object.freeze({ every: 60, most: 5, sp: 1 }),
});

export const ALLIED_WAVES = Object.freeze({
  first: 3,
  every: 22,
  cap: 6,
  reach: 4,
  stand: 13,
  abeam: -0.3,
});

export const RESCUE = Object.freeze({
  radius: 4,
  seconds: 4,
  clear: 9,
  lasts: 110,
  floor: 1,
  brink: 6,
  sp: 24,
});

export const INTERCEPT = Object.freeze({
  first: 6,
  gap: 9,
  limit: 1,
  speed: 0.55,
  reach: 2.5,
  sp: 10,
});

export const DUEL = Object.freeze({
  relief: Object.freeze({ every: 6, cap: 4, units: Object.freeze(["basic", "fast"]) }),
  wait: 12,
  incoming: 3,
  phaseCue: 1,
  finale: 1.5,
  entrance: 6,
  entranceReach: 0.5,
});

export const TRAIN = Object.freeze({
  length: 4.4,
  width: 2.5,
  body: 1.7,
  spacing: 4.9,
  cars: Object.freeze(["gun-car", "troop-car", "gun-car"]),
  loot: Object.freeze({ "gun-car": "repair", "troop-car": "shield" }),
  thresholds: Object.freeze([38]),
  phases: Object.freeze([Object.freeze(["patrol"]), Object.freeze(["patrol", "cannon"])]),
  escorts: Object.freeze([Object.freeze([]), Object.freeze([])]),
  weak: Object.freeze({ front: 0, side: 0.25, rear: 0.25 }),
  open: Object.freeze({ front: 1, side: 1.5, rear: 1.5 }),
  speed: 3.4,
  gain: 0.7,
  rush: 1.2,
  accel: 2.4,
  back: 2.6,
  stop: 8,
  lever: Object.freeze({ radius: 2.4, seconds: 1.2, lock: 10 }),
  ram: Object.freeze({ damage: 3, foe: 8, again: 1.5, shove: 6, reach: 0.5, slow: 1 }),
  drop: Object.freeze({ first: 14, every: 20, units: Object.freeze(["basic"]), most: 2, sp: 2, side: 3.2 }),
});

export const HIVE = Object.freeze({
  length: 5.4,
  width: 3.6,
  body: 2.1,
  thresholds: Object.freeze([140, 70]),
  phases: Object.freeze([Object.freeze(["shot", "swarm", "land"]), Object.freeze(["swarm", "land", "shot"]), Object.freeze(["swarm", "shot", "swarm", "land"])]),
  escorts: Object.freeze([Object.freeze([]), Object.freeze([Object.freeze({ unit: "basic", role: "assault" })]), Object.freeze([Object.freeze({ unit: "fast" }), Object.freeze({ unit: "basic", role: "hunter" })])]),
  afloat: Object.freeze({ front: 0, side: 0.25, rear: 0.25 }),
  ashore: Object.freeze({ front: 0, side: 0.25, rear: 1.25 }),
  open: Object.freeze({ front: 0.75, side: 1, rear: 1 }),
  sight: 28,
  swim: Object.freeze({ speed: 4.2, accel: 3, turn: 70, near: 3 }),
  crawl: Object.freeze({ speed: 3.2, accel: 2.8, turn: 140, rush: 1.15 }),
  pause: Object.freeze([0.4, 1.2]),
  shell: Object.freeze({ damage: 3, speed: 12 }),
  shot: Object.freeze({ aim: 1.2, gap: 0.45, count: Object.freeze([1, 2, 3]), recover: 1 }),
  hatch: Object.freeze({ warn: 1.6, gap: 0.3, open: 4.5, gain: 0.7, bonus: 2.5, most: 9, count: Object.freeze([4, 5, 6]) }),
  landing: Object.freeze({ warn: 1.4 }),
  ram: Object.freeze({ damage: 4, foe: 8, again: 1.5, shove: 6, reach: 0.4, slow: 0.8 }),
  wasp: Object.freeze({ size: 1.2, body: 0.6, rise: 0.7, lift: 5, speed: 7, orbit: 6.5, reach: 9.5, first: 1.8, every: 1, mark: 0.8, lead: 0.2, dive: 12, over: 1, strike: 0.45, damage: 1, foe: 6, life: 14 }),
});

export const FLIGHT = Object.freeze({
  gap: 1.8,
  wasp: Object.freeze({ ...HIVE.wasp, inbound: 9.5, first: 1.1, lead: 0, low: 3, damage: 2 }),
});

export const COPTER = Object.freeze({
  length: 3.4,
  width: 1.8,
  body: 1.3,
  climb: 4,
  air: Object.freeze({ cruise: 3.4, low: 2, over: 2.4 }),
  room: 5,
  orbit: 9,
  sweep: 0.7,
  flip: 2,
  first: Object.freeze([2.4, 3.4]),
  roam: Object.freeze([2.6, 4]),
  swap: 0.4,
  near: 4.5,
  far: 13,
  patience: 1.2,
  warn: 0.6,
  lead: Object.freeze([0.2, 1]),
  spread: 0.09,
  fan: Object.freeze([-0.13, 0.13, 0]),
  rest: 1.2,
});

export const WARDEN = Object.freeze({
  length: 2.8,
  width: 2,
  traverse: 10,
  weak: Object.freeze({ side: 0.5, rear: 0 }),
  grille: Object.freeze({ arc: 25, multiplier: 2 }),
  thresholds: Object.freeze([80]),
  phases: Object.freeze([Object.freeze(["shot"]), Object.freeze(["double", "charge"])]),
  escorts: Object.freeze([Object.freeze([]), Object.freeze([])]),
  range: 14,
  sight: 24,
  shell: Object.freeze({ damage: 4, speed: 13 }),
  shot: Object.freeze({ aim: 1.2, shots: Object.freeze([0]), recover: 1.8 }),
  double: Object.freeze({ aim: 1.2, shots: Object.freeze([0, 0.35]), recover: 2 }),
  pause: Object.freeze([0.3, 1.5]),
  track: Object.freeze({ hits: 3, stop: 4 }),
  charge: Object.freeze({ aim: 1.4, lock: 0.5, speed: 9, length: 14, overshoot: 2, reach: 0.4, stall: 0.3, stallSteps: 3, ram: 4, stun: 3, recover: 1.2, width: 1.9 }),
});

export const MARSHAL = Object.freeze({
  length: 3.2,
  width: 2.6,
  weak: Object.freeze({ side: 0.5, rear: 1 }),
  racks: Object.freeze({ sp: 60, open: 2, multiplier: 2, offset: 0.85, back: 0.4, height: 1.5 }),
  phases: Object.freeze([Object.freeze(["shot", "reposition", "volley"]), Object.freeze(["shot", "reposition", "volley", "reposition"])]),
  escorts: Object.freeze([Object.freeze([]), Object.freeze([Object.freeze({ unit: "fast" }), Object.freeze({ unit: "rail", role: "sniper" })])]),
  range: 16,
  sight: 26,
  shell: Object.freeze({ damage: 4, speed: 13 }),
  shot: Object.freeze({ aim: 1.2, shots: Object.freeze([0]), recover: 1.6 }),
  reposition: Object.freeze({ radius: 4.5, min: 3, arc: Object.freeze([30, 110]), time: 3.5, reach: 1, tries: 8, clearance: 1.3, room: 4 }),
  volley: Object.freeze({ warn: 1, perRack: 2, gap: 0.2 }),
  missile: Object.freeze({ speed: 7, damage: 1, lifetime: 4, guidance: 0.75, turn: 105, climb: 0.35 }),
  pause: Object.freeze([0.3, 1.2]),
});

export const CROWN = Object.freeze({
  length: 5.2,
  width: 4.8,
  body: 2.3,
  sp: Object.freeze([24, 32, 28]),
  weak: Object.freeze([Object.freeze({ front: 0, side: 0, rear: 0 }), Object.freeze({ side: 1, rear: 1 }), Object.freeze({ side: 0, rear: 2 })]),
  turrets: Object.freeze({ count: 4, inset: 0.8, height: 1.2 }),
  collar: Object.freeze({ span: 240, turn: 25, multiplier: 1 }),
  phases: Object.freeze([Object.freeze(["salvo", "barrage"]), Object.freeze(["sweep", "barrage"]), Object.freeze(["volley", "sweep", "barrage"])]),
  escorts: Object.freeze([Object.freeze([]), Object.freeze([]), Object.freeze([Object.freeze({ unit: "basic", role: "assault" })])]),
  sight: 30,
  roam: 3.5,
  reach: 1.5,
  hold: 2.5,
  salvo: Object.freeze({ aim: 1, gap: 0.4, recover: 1, damage: 2, speed: 12 }),
  sweep: Object.freeze({ warn: 1.5, turn: 60, range: 15, damage: 3, height: 1.6 }),
  barrage: Object.freeze({ marks: 2, warn: 1.4, blast: 2.5, damage: 3 }),
  volley: Object.freeze({ warn: 1, count: 4, gap: 0.25, offset: 1.4, back: 1.6, height: 1.6 }),
  missile: Object.freeze({ speed: 7, damage: 1, lifetime: 4, guidance: 0.75, turn: 105, climb: 0.35 }),
  pause: Object.freeze([0.4, 1.2]),
});

export const DIRECTOR = Object.freeze({
  aceAt: 0.4,
  roster: Object.freeze([15, 60]),
  caps: Object.freeze([3, 5, 6]),
  firstDelay: 1,
  interval: 2,
  squad: Object.freeze({ size: 3, room: 2, gap: 0.6 }),
  field: 6,
  intermission: 15,
  spawnSpread: 6,
  spawnGap: 5,
  spawnTries: 24,
  gateWarning: 0.8,
  paced: Object.freeze({ end: 0.85, slack: 1.6, ahead: 3 }),
});

export const VETERANS = Object.freeze({ cards: Object.freeze([6, 51]), tough: 0.15, base: 0.6, bite: 0.04, gun: 12 });

export const STAGE = Object.freeze({
  respawnDelay: 2,
  spawnInvincible: 1,
});

export const SUPPORT = Object.freeze({
  count: 10,
  lead: 0.35,
  interval: 0.25,
  damage: 0.5,
  share: 2.5,
  speed: 20,
  loft: Object.freeze({ climb: 9, apex: 4, cruise: 8, slope: 0.8, near: 10, turn: 3.5 }),
  tower: Object.freeze({
    foot: 1.5,
    gap: 0.3,
    clear: 3.6,
    road: 3,
    near: 4.5,
    far: 11,
    ideal: 6,
    height: 4.6,
    cost: Object.freeze({ range: 0.5, open: 3, road: 2, north: 1.2, south: 1.8 }),
  }),
  air: Object.freeze({ reach: 12, margin: 4, crowd: 5, lead: 0.8, speed: 26, fallTime: 1.1, bombInterval: 0.1, explosionRadius: 3.5, damage: 3 }),
  fortify: Object.freeze({ radius: 4, seconds: 12, mend: 2 }),
  turret: Object.freeze({ cap: 2, front: 3.4, step: 0.8, rings: 6, gap: 0.15, apart: 1, road: 2.6, draw: 0.8 }),
});
