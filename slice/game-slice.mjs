import { GRID, STAGES, TILE_RULES, cellCenter } from "./stage-layouts.mjs";
import { startFortify, stepFortify } from "./fortify.mjs";
import { BOSSES, ENCOUNTERS, PICKUPS } from "./encounters.mjs";
import {
  createBomberPass,
  createSeededRng,
  isBomberPassComplete,
  normalizeMapBounds,
  stepBomberPass,
} from "./bomber-pass.mjs";
import {
  STAKES,
  advanceChain,
  chainExpired,
  createTally,
  recordKill,
  createChain,
  enemyScore,
  gainLife,
  resetChain,
  settleStage,
} from "./stakes.mjs";
import {
  ENEMY_INTENTS,
  INTENT_BY_VARIANT,
  INTENT_MIX_RAID_CHANCE,
  FLOW_FIELD,
  createEnemyIntent,
  defaultRaidCap,
  enemyIdRank,
} from "./enemy-intent.mjs";

const enemyIntent = createEnemyIntent();

export const DIRECTIONS = Object.freeze({
  up: Object.freeze({ x: 0, y: -1 }),
  down: Object.freeze({ x: 0, y: 1 }),
  left: Object.freeze({ x: -1, y: 0 }),
  right: Object.freeze({ x: 1, y: 0 }),
});

export const DEFAULT_BOUNDS = Object.freeze({ x: -20, y: -20, w: 40, h: 40 });

export const TANK_HALF_EXTENT = 0.9;
export const WALL_HALF_EXTENT = GRID.cellSize * 0.45;
export const BOUNDARY_INNER_FACE = GRID.bounds.w / 2 + 0.5;
export const MUZZLE_OFFSET = 2.4;

export const PLAYER_TANK = Object.freeze({
  speed: 5,
  health: 3,
  damage: 1,
  fireRate: 0.5,
  spawnInvincible: 1.0,
  hitInvincible: 1.5,
});

export const SHOT = Object.freeze({
  speed: 15,
  damage: 1,
  lifetime: 5,
  halfAlong: 0.25,
  halfAcross: 0.1,
});

export const ENEMY_VARIANTS = Object.freeze({
  basic: Object.freeze({ speed: 3, health: 1, damage: 1, fireRate: 1.0 }),
  fast: Object.freeze({ speed: 7, health: 1, damage: 1, fireRate: 0.8 }),
  power: Object.freeze({ speed: 4, health: 2, damage: 2, fireRate: 1.2 }),
  armor: Object.freeze({ speed: 2.5, health: 3, damage: 1, fireRate: 1.5 }),
  boss: Object.freeze({ speed: 2.25, health: 4, damage: 2, fireRate: 1.0 }),
  mortar: Object.freeze({ speed: 2.5, health: 2, damage: 1, fireRate: 1.0 }),
  rail: Object.freeze({ speed: 3, health: 2, damage: 1, fireRate: 1.0 }),
  bulwark: Object.freeze({ speed: 2, health: 3, damage: 1, fireRate: 1.0 }),
});

export const SPECIAL_ATTACKS = Object.freeze({
  mortar: Object.freeze({ aim: 1.4, recover: 2.0, damage: 1 }),
  rail: Object.freeze({ aim: 1.2, recover: 2.0, damage: 1, laneHalf: TANK_HALF_EXTENT }),
  bulwark: Object.freeze({ aim: 1.2, recover: 1.5, damage: 1, glanceDot: -0.5 }),
});

export const ENEMY_AI = Object.freeze({
  thinkInterval: 1.5,
  directionChangeInterval: 3.0,
  aimDot: 0.9,
  steerChance: 0.3,
  collisionShootChance: 0.3,
  explosionLifetime: 2.0,
});

export const BOSS_AI = Object.freeze({
  thinkInterval: 1.0,
  directionChangeInterval: 4.0,
  aimDot: 0.8,
  steerChance: 0.5,
  collisionShootChance: 0.3,
  explosionLifetime: 2.0,
  missileFireRate: 8.0,
  missileShotCount: 2,
  missileAltitude: 1.1,
  missileWindup: 1.0,
  missileSpeed: 7,
  missileDamage: 1,
  missileLifetime: 4,
  missileGuidanceTime: 0.75,
  missileTurnDegrees: 45,
});

export const BOSS_DUEL = Object.freeze({
  phaseCue: 1.0,
  incoming: 3.0,
  entranceCells: 2,
  finale: 1.5,
  weakMultiplier: 2,
  weakDelay: 0.5,
});

export const DUEL_ATTACKS = Object.freeze({
  "guard-shot": Object.freeze({ aim: 1.2, shots: Object.freeze([0]), recover: 1.8, lane: true }),
  "guard-double": Object.freeze({ aim: 1.2, shots: Object.freeze([0, 0.35]), recover: 2.0, lane: true }),
  "marshal-shot": Object.freeze({ aim: 1.2, shots: Object.freeze([0]), recover: 2.0, lane: true }),
  rail: Object.freeze({ aim: 1.2, shots: Object.freeze([0]), recover: 2.0, lane: true }),
  mortar: Object.freeze({ aim: 1.4, recover: 2.0 }),
  missile: Object.freeze({ recover: 2.0 }),
  reposition: Object.freeze({ move: 1.0 }),
  recover: Object.freeze({ recover: 2.0 }),
});

export const BOSS_DUELS = Object.freeze({
  guard: Object.freeze({
    health: 64,
    thresholds: Object.freeze([32]),
    phases: Object.freeze([
      Object.freeze(["guard-shot"]),
      Object.freeze(["guard-double"]),
    ]),
    escorts: Object.freeze([Object.freeze([]), Object.freeze([])]),
  }),
  marshal: Object.freeze({
    health: 60,
    thresholds: Object.freeze([33]),
    phases: Object.freeze([
      Object.freeze(["marshal-shot", "reposition"]),
      Object.freeze(["marshal-shot", "reposition", "missile", "reposition"]),
    ]),
    escorts: Object.freeze([Object.freeze([]), Object.freeze(["basic"])]),
  }),
  crown: Object.freeze({
    health: 78,
    thresholds: Object.freeze([52, 26]),
    phases: Object.freeze([
      Object.freeze(["rail"]),
      Object.freeze(["rail", "mortar"]),
      Object.freeze(["rail", "mortar", "missile"]),
    ]),
    escorts: Object.freeze([Object.freeze([]), Object.freeze(["basic"]), Object.freeze(["basic"])]),
  }),
});

export const BONUS_TYPES = Object.freeze([
  "invincibility",
  "rapid-fire",
  "missile-strike",
  "freeze-enemies",
  "extra-life",
  "air-support",
]);

export const BONUS = Object.freeze({
  lifetime: 15,
  halfExtent: 0.6,
});

export const BONUS_EFFECT = Object.freeze({
  invincibilityDuration: 6,
  rapidFireDuration: 8,
  rapidFireBurstDelay: 0.1,
  freezeDuration: 4,
  freezeBossDuration: 2,
  heavyShellCount: 3,
  heavyShellBonusDamage: 1,
  fortifyDuration: 12,
});

export const BONUS_PRESENTATION = Object.freeze({
  boxSize: 1.0,
  boxColor: 0xcccccc,
  lightEnergy: 1.0,
  lightRange: 3.0,
  spinSpeed: 1.0,
  bobHeight: 0.3,
  bobSpeed: 2.0,
  blinkBelow: 5.0,
});

export const BONUS_VISUALS = Object.freeze({
  invincibility: Object.freeze({ symbol: "shield", color: 0xffcc00 }),
  "rapid-fire": Object.freeze({ symbol: "rapid-fire", color: 0x8080ff }),
  "missile-strike": Object.freeze({ symbol: "missile", color: 0xff0000 }),
  "freeze-enemies": Object.freeze({ symbol: "snowflake", color: 0x00ccff }),
  "extra-life": Object.freeze({ symbol: "heart", color: 0x00ff00 }),
  "air-support": Object.freeze({ symbol: "bomber", color: 0xff00ff }),
  "heavy-shell": Object.freeze({ symbol: "stacked-shells", color: 0xffaa33 }),
  "eagle-ward": Object.freeze({ symbol: "eagle-battlement", color: 0x66ffcc }),
});

export const MISSILE_STRIKE = Object.freeze({
  count: 10,
  interval: 2.0,
  altitude: 1.5,
  damage: 2,
});

export const ABILITY = Object.freeze({
  maxCharges: 2,
  bonuses: Object.freeze({
    "missile-strike": "missileStrike",
    "air-support": "airSupport",
  }),
});

export const WAVE = Object.freeze({
  total: 20,
  maxActive: 4,
  spawnInterval: 3.0,
  bossChance: 0.15,
  variantStops: Object.freeze([0.5, 0.75, 0.9]),
  variantNames: Object.freeze(["basic", "fast", "power", "armor"]),
  clearRadius: 2.0,
  respawnDelay: 2.0,
  completeDelay: 2.0,
});

const ENEMY_DIRECTIONS = Object.freeze([
  Object.freeze({ x: 0, y: -1 }),
  Object.freeze({ x: 0, y: 1 }),
  Object.freeze({ x: -1, y: 0 }),
  Object.freeze({ x: 1, y: 0 }),
]);
const ENEMY_DEFAULT_SEED = 0x2bc72424;

export const HOMING_MISSILE = Object.freeze({
  speed: 12,
  damage: 2,
  lifetime: 8,
  initialHeight: 3,
  turnRate: 2,
  collisionRadius: 0.2,
  explosionLifetime: 1,
  explosionRadius: 1.6,
  targetWidth: 1.8,
  targetDepth: 1.8,
  targetHeight: 1.5,
});

export function createSlice(options = {}) {
  const player = options.player ?? {};
  const brick = options.brick ?? {};
  const stage = resolveStage(options.stage);
  const bounds = options.bounds ?? (stage ? stageBounds() : DEFAULT_BOUNDS);
  const direction = player.direction ?? "right";
  if (!DIRECTIONS[direction]) {
    throw new Error(`unknown player direction: ${direction}`);
  }
  const invincible = player.invincible ?? PLAYER_TANK.spawnInvincible;
  const slice = {
    time: 0,
    player: {
      x: player.x ?? 0,
      y: player.y ?? 0,
      direction,
      health: player.health ?? PLAYER_TANK.health,
      damage: player.damage ?? PLAYER_TANK.damage,
      faction: player.faction ?? "player",
      width: player.width ?? TANK_HALF_EXTENT * 2,
      depth: player.depth ?? TANK_HALF_EXTENT * 2,
      active: player.active ?? true,
      invincible,
      invincibleSource: invincible > 0 ? (player.invincibleSource ?? "spawn") : null,
      rapidFire: player.rapidFire ?? false,
      savedFireCooldown: 0,
    },
    brick: {
      x: brick.x ?? 4,
      y: brick.y ?? -1,
      w: brick.w ?? 2,
      h: brick.h ?? 2,
      removed: false,
    },
    stage: stage ? buildStageState(stage) : null,
    outcome: null,
    shots: [],
    tanks: options.tanks ?? [],
    enemies: [],
    missiles: [],
    effects: [],
    bonuses: [],
    activeBonuses: [],
    pendingBursts: [],
    heavyShell: options.heavyShell ?? 0,
    eagleWard: options.eagleWard === true,
    fortify: null,
    missileStrike: null,
    missileWarning: null,
    bomberPasses: [],
    eagleThreatAt: null,
    abilityCharges: {
      missileStrike: options.abilityCharges?.missileStrike ?? 0,
      airSupport: options.abilityCharges?.airSupport ?? 0,
    },
    bounds: { x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h },
    playerSpeed: options.playerSpeed ?? PLAYER_TANK.speed,
    shotSpeed: options.shotSpeed ?? SHOT.speed,
    shotDamage: options.shotDamage ?? SHOT.damage,
    fireRate: options.fireRate ?? PLAYER_TANK.fireRate,
    fireCooldown: 0,
    counters: { shotsFired: 0, bricksRemoved: 0, wallsRemoved: 0, tanksDestroyed: 0, missilesLaunched: 0, missileHits: 0, missilesCleaned: 0, enemiesSpawned: 0, enemyShotsFired: 0, enemiesDestroyed: 0, bossesDestroyed: 0, bonusesSpawned: 0, bonusesCollected: 0, bonusesExpired: 0, missileStrikes: 0, airSupportCalled: 0 },
    enemyRng: typeof options.rng === "function" ? options.rng : createSeededRng(options.enemySeed ?? ENEMY_DEFAULT_SEED),
  };
  for (const spec of Array.isArray(options.enemies) ? options.enemies : []) {
    spawnEnemy(slice, spec);
  }
  attachWave(slice, options, stage);
  return slice;
}

function resolveWaveEncounter(spec) {
  if (spec === null || spec === undefined) return null;
  const level = typeof spec === "number" ? spec : spec.level;
  const encounter = ENCOUNTERS.find((entry) => entry.level === level);
  if (!encounter) throw new Error(`unknown wave encounter level: ${level}`);
  if (typeof spec === "object" && spec.revision !== undefined && spec.revision !== encounter.revision) {
    throw new Error(`wave encounter ${level} revision ${spec.revision} does not match authored ${encounter.revision}`);
  }
  return encounter;
}

function attachWave(slice, options, stage) {
  const spec = options.wave;
  if (spec === undefined || spec === null) return;
  const wave = spec === true ? {} : spec;
  const encounter = resolveWaveEncounter(wave.encounter);
  const markers = wave.spawns ?? (stage ? stage.spawns.enemy : []);
  const playerMarker = wave.playerSpawn ?? (stage && stage.spawns.player.length > 0 ? stage.spawns.player[0] : null);
  const remaining = wave.remaining ?? wave.total ?? (encounter ? encounter.roster.length : WAVE.total);
  if (encounter && remaining > encounter.roster.length) {
    throw new Error(`wave remaining ${remaining} exceeds the encounter roster of ${encounter.roster.length}`);
  }
  slice.score = wave.score ?? 0;
  slice.lives = wave.lives ?? STAKES.startLives;
  slice.entry = { score: slice.score, abilityCharges: { ...slice.abilityCharges } };
  slice.chain = createChain();
  slice.tally = createTally();
  slice.livesLost = 0;
  slice.clearTime = null;
  slice.wave = {
    remaining,
    active: 0,
    timer: wave.timer ?? 0,
    maxActive: wave.maxActive ?? encounter?.maxActive ?? WAVE.maxActive,
    interval: wave.interval ?? encounter?.spawnInterval ?? WAVE.spawnInterval,
    clearRadius: wave.clearRadius ?? WAVE.clearRadius,
    respawnDelay: wave.respawnDelay ?? WAVE.respawnDelay,
    completeDelay: wave.completeDelay ?? WAVE.completeDelay,
    spawns: markers.map((point) => ({ x: point.x, y: point.y, column: point.column ?? null, row: point.row ?? null })),
    playerSpawn: playerMarker ? { x: playerMarker.x, y: playerMarker.y } : null,
    respawnTimer: null,
    completeTimer: null,
    encounter,
    raidCap: wave.raidCap ?? encounter?.raidCap ?? defaultRaidCap(stage?.level),
  };
  if (playerMarker && options.player?.x === undefined && options.player?.y === undefined) {
    slice.player.x = playerMarker.x;
    slice.player.y = playerMarker.y;
    if (options.player?.direction === undefined) slice.player.direction = "up";
  }
}

function resolveStage(stage) {
  if (stage === null || stage === undefined) return null;
  if (Number.isInteger(stage)) {
    const found = STAGES.find((entry) => entry.level === stage);
    if (!found) throw new Error(`unknown stage level: ${stage}`);
    return found;
  }
  return stage;
}

function stageBounds() {
  return {
    x: -BOUNDARY_INNER_FACE,
    y: -BOUNDARY_INNER_FACE,
    w: BOUNDARY_INNER_FACE * 2,
    h: BOUNDARY_INNER_FACE * 2,
  };
}

export function buildStageState(stage) {
  if (!stage || !Array.isArray(stage.cells)) {
    throw new Error("a stage slice needs the shared stage cells");
  }
  const walls = new Map();
  for (let row = 0; row < stage.cells.length; row += 1) {
    const cells = stage.cells[row];
    for (let column = 0; column < cells.length; column += 1) {
      const element = cells[column];
      const rules = TILE_RULES[element];
      if (!rules) continue;
      const centre = cellCenter(column, row);
      walls.set(`${column},${row}`, {
        element,
        column,
        row,
        x: centre.x,
        y: centre.y,
        passable: rules.passable,
        shotPasses: rules.shotPasses,
        destructible: rules.destructible,
        health: rules.health,
        colliderHeight: rules.colliderHeight,
        colliderAltitude: rules.colliderAltitude,
        missileHits: 0,
        alive: true,
      });
    }
  }
  return {
    level: stage.level ?? null,
    table: stage.table ?? null,
    walls,
    ...(stage.bossGate ? { bossGate: { column: stage.bossGate.column, row: stage.bossGate.row } } : {}),
  };
}

export function createMissileTarget(options = {}) {
  const target = {
    x: options.x ?? 0,
    y: options.y ?? 0,
    altitude: options.altitude ?? 0,
    width: options.width ?? HOMING_MISSILE.targetWidth,
    depth: options.depth ?? HOMING_MISSILE.targetDepth,
    height: options.height ?? HOMING_MISSILE.targetHeight,
    health: options.health ?? 1,
    active: options.active ?? true,
    takeDamage: null,
  };
  target.takeDamage = (damage) => {
    if (target.active === false) return target.health;
    target.health -= damage;
    if (target.health <= 0) target.active = false;
    return target.health;
  };
  return target;
}

export function launchHomingMissile(slice, options = {}) {
  if (!slice || !Array.isArray(slice.missiles) || !Array.isArray(slice.effects) || !slice.counters) {
    throw new Error("launchHomingMissile requires a slice created by createSlice");
  }
  const target = options.target ?? null;
  if (target !== null && typeof target !== "object") {
    throw new Error("missile target must be an object or null");
  }
  const position = options.position ?? {};
  const next = (slice.counters.missilesLaunched ?? 0) + 1;
  slice.counters.missilesLaunched = next;
  const missile = {
    id: `missile-${next}`,
    x: position.x ?? 0,
    y: position.y ?? 0,
    altitude: position.altitude ?? 1.5,
    dx: 0,
    dy: 0,
    dAltitude: 1,
    speed: options.speed ?? HOMING_MISSILE.speed,
    damage: options.damage ?? HOMING_MISSILE.damage,
    lifetime: options.lifetime ?? HOMING_MISSILE.lifetime,
    initialHeight: options.initialHeight ?? HOMING_MISSILE.initialHeight,
    turnRate: options.turnRate ?? HOMING_MISSILE.turnRate,
    collisionRadius: options.collisionRadius ?? HOMING_MISSILE.collisionRadius,
    explosionRadius: options.explosionRadius ?? HOMING_MISSILE.explosionRadius,
    phase: options.phase ?? "launch",
    target,
    source: options.source ?? null,
    targetLost: false,
    age: 0,
    guidance: options.guidance
      ? {
          turnRate: options.guidance.turnRate ?? (Math.PI / 180) * 45,
          window: options.guidance.window ?? 0.75,
        }
      : null,
  };
  const heading = options.heading ?? null;
  if (heading) {
    const hx = heading.x ?? 0;
    const hy = heading.y ?? 0;
    const ha = heading.altitude ?? 0;
    const length = Math.hypot(hx, hy, ha);
    if (length > 0) {
      missile.dx = hx / length;
      missile.dy = hy / length;
      missile.dAltitude = ha / length;
    }
  }
  slice.missiles.push(missile);
  return missile;
}

export function attachEnemyTakeDamage(enemy) {
  enemy.takeDamage = (amount) => {
    if (!enemy.alive) return enemy.health;
    if (enemy.duel) return damageDuelBoss(enemy, amount);
    enemy.health -= amount;
    if (enemy.health <= 0) {
      enemy.alive = false;
      enemy.active = false;
    }
    return enemy.health;
  };
  return enemy;
}

export function spawnEnemy(slice, options = {}) {
  if (!slice || !Array.isArray(slice.enemies) || !Array.isArray(slice.effects) || !slice.counters) {
    throw new Error("spawnEnemy requires a slice created by createSlice");
  }
  const variant = options.variant ?? "basic";
  const props = ENEMY_VARIANTS[variant];
  if (!props) {
    throw new Error(`unknown enemy variant: ${variant}`);
  }
  const carrier = options.carrier ?? null;
  if (carrier !== null && !PICKUPS.includes(carrier)) {
    throw new Error(`unknown carrier reward: ${carrier}`);
  }
  const readyPick = randomEnemyDirection(slice);
  const direction = normalizeEnemyDirection(options.direction) ?? readyPick;
  const intent = resolveSpawnIntent(slice, variant, options.intent);
  slice.counters.enemiesSpawned += 1;
  const health = options.health ?? props.health;
  const enemy = {
    id: `enemy-${slice.counters.enemiesSpawned}`,
    variant,
    carrier,
    x: options.x ?? 0,
    y: options.y ?? 0,
    direction,
    speed: options.speed ?? props.speed,
    health,
    maxHealth: health,
    damage: options.damage ?? props.damage,
    fireRate: options.fireRate ?? props.fireRate,
    fireCooldown: options.fireCooldown ?? 0,
    thinkTime: options.thinkTime ?? 0,
    directionChangeTime: options.directionChangeTime ?? 0,
    frozen: false,
    frozenTimer: 0,
    target: null,
    attack: null,
    intent,
    alive: true,
    active: true,
    faction: "enemy",
    takeDamage: null,
  };
  if (variant === "boss") {
    enemy.shotCount = options.shotCount ?? 0;
    enemy.missileCooldown = options.missileCooldown ?? 0;
    if (options.encounter !== undefined && options.encounter !== null) {
      const duel = BOSS_DUELS[options.encounter];
      if (!duel) throw new Error(`unknown boss encounter: ${options.encounter}`);
      enemy.encounter = options.encounter;
      enemy.duel = { encounter: options.encounter, phase: 0, pendingPhase: null, cycle: 0 };
      if (options.health === undefined) {
        enemy.health = duel.health;
        enemy.maxHealth = duel.health;
      }
    }
  } else if (options.encounter !== undefined && options.encounter !== null) {
    throw new Error(`encounter is only valid on the boss variant: ${variant}`);
  }
  attachEnemyTakeDamage(enemy);
  slice.enemies.push(enemy);
  return enemy;
}

export function freezeEnemy(slice, enemy, duration) {
  if (!slice || !Array.isArray(slice.enemies)) {
    throw new Error("freezeEnemy requires a slice created by createSlice");
  }
  const found = slice.enemies.includes(enemy)
    ? enemy
    : slice.enemies.find((entry) => entry.id === enemy);
  if (!found) {
    throw new Error(`unknown enemy: ${enemy?.id ?? enemy}`);
  }
  found.frozen = true;
  found.frozenTimer = duration;
}

export function createTankTarget(options = {}) {
  const tank = {
    x: options.x ?? 0,
    y: options.y ?? 0,
    width: options.width ?? TANK_HALF_EXTENT * 2,
    depth: options.depth ?? TANK_HALF_EXTENT * 2,
    health: options.health ?? 1,
    faction: options.faction ?? "enemy",
    name: options.name ?? null,
    active: options.active ?? true,
    takeDamage: null,
  };
  tank.takeDamage = (damage) => {
    if (tank.active === false) return tank.health;
    tank.health -= damage;
    if (tank.health <= 0) tank.active = false;
    return tank.health;
  };
  return tank;
}

export function fireShot(slice, options = {}) {
  if (!slice || !Array.isArray(slice.shots) || !slice.counters) {
    throw new Error("fireShot requires a slice created by createSlice");
  }
  const source = options.source ?? null;
  const direction = options.direction ?? source?.direction ?? "right";
  const vector = directionVector(direction);
  if (!vector) {
    throw new Error(`unknown direction: ${direction}`);
  }
  const explicit = options.x !== undefined || options.y !== undefined;
  const baseX = options.x ?? source?.x ?? 0;
  const baseY = options.y ?? source?.y ?? 0;
  const muzzle = options.muzzle ?? (explicit ? 0 : MUZZLE_OFFSET);
  const next = (slice.counters.shotsFired ?? 0) + 1;
  slice.counters.shotsFired = next;
  const shot = {
    id: `shot-${next}`,
    x: baseX + vector.x * muzzle,
    y: baseY + vector.y * muzzle,
    dx: vector.x,
    dy: vector.y,
    direction,
    speed: options.speed ?? slice.shotSpeed ?? SHOT.speed,
    damage: options.damage ?? slice.shotDamage ?? SHOT.damage,
    lifetime: options.lifetime ?? SHOT.lifetime,
    source,
    faction: options.faction ?? source?.faction ?? null,
  };
  slice.shots.push(shot);
  return shot;
}

export function stepSlice(slice, action = {}, dt) {
  if (!Number.isFinite(dt) || dt <= 0) {
    throw new Error(`invalid elapsed time: ${dt}`);
  }
  const events = [];
  const at = () => slice.time + dt;
  if (slice.outcome !== null) {
    slice.time += dt;
    return events;
  }
  const player = slice.player;
  if (player.invincible > 0) player.invincible = Math.max(0, player.invincible - dt);
  if (player.invincible <= 0) player.invincibleSource = null;
  if (slice.fireCooldown > 0) slice.fireCooldown = Math.max(0, slice.fireCooldown - dt);
  const direction = action.direction ?? null;
  if (direction !== null && player.active !== false) {
    const vector = DIRECTIONS[direction];
    if (!vector) {
      throw new Error(`unknown direction: ${direction}`);
    }
    player.direction = direction;
    movePlayer(slice, vector, dt);
  }
  if (action.fire && player.active !== false && slice.fireCooldown <= 0) {
    slice.fireCooldown = slice.fireRate;
    const heavy = slice.heavyShell > 0;
    if (heavy) slice.heavyShell -= 1;
    const shot = fireShot(slice, {
      direction: player.direction,
      source: player,
      damage: player.damage,
    });
    if (heavy) shot.enemyDamage = player.damage + BONUS_EFFECT.heavyShellBonusDamage;
    events.push({ type: "shot-fired", at: at(), x: shot.x, y: shot.y, direction: shot.direction, source: shot.faction, ...(heavy ? { heavy: true } : {}) });
    if (player.rapidFire) {
      slice.pendingBursts.push(
        { due: at() + BONUS_EFFECT.rapidFireBurstDelay },
        { due: at() + BONUS_EFFECT.rapidFireBurstDelay * 2 },
      );
    }
  }
  const fireShots = action.fireShot === null || action.fireShot === undefined
    ? []
    : Array.isArray(action.fireShot) ? action.fireShot : [action.fireShot];
  for (const request of fireShots) {
    const shot = fireShot(slice, request);
    events.push({ type: "shot-fired", at: at(), x: shot.x, y: shot.y, direction: shot.direction, source: shot.faction });
  }
  stepPendingBursts(slice, events, at);
  if (action.launchMissile) {
    const missile = launchHomingMissile(slice, action.launchMissile);
    events.push({
      type: "missile-launched",
      at: at(),
      id: missile.id,
      x: missile.x,
      y: missile.y,
      altitude: missile.altitude,
      targetPresent: targetPresent(missile.target),
    });
  }
  if (action.missileStrike) requestAbility(slice, "missileStrike", events, at);
  if (action.airSupport) requestAbility(slice, "airSupport", events, at);
  if (slice.wave) stepChain(slice, events, at);
  if (slice.wave) stepWave(slice, dt, events, at);
  if (slice.outcome === null) stepMissileWarning(slice, dt, events, at);
  if (slice.outcome === null) stepEnemies(slice, dt, events, at);
  if (slice.outcome === null) stepShots(slice, dt, events, at);
  if (slice.outcome === null) reapEnemies(slice, events, at);
  if (slice.outcome === null) stepEffects(slice, dt, events, at);
  if (slice.outcome === null) stepHomingMissiles(slice, dt, events, at);
  if (slice.outcome === null) stepBonuses(slice, dt, events, at);
  if (slice.outcome === null) stepBonusEffects(slice, dt, events, at);
  if (slice.outcome === null) stepFortify(slice, dt, (wall) => wallOccupied(slice, wall), events, at);
  if (slice.outcome === null) stepMissileStrike(slice, dt, events, at);
  if (slice.outcome === null) stepAirSupport(slice, dt, events, at);
  if (slice.outcome === null) settleDuels(slice, events, at);
  slice.time += dt;
  return events;
}

function stepPendingBursts(slice, events, at) {
  const player = slice.player;
  for (const burst of [...slice.pendingBursts]) {
    if (burst.due > at()) continue;
    const index = slice.pendingBursts.indexOf(burst);
    if (index >= 0) slice.pendingBursts.splice(index, 1);
    if (!player.rapidFire || player.active === false) continue;
    const shot = fireShot(slice, {
      direction: player.direction,
      source: player,
      damage: player.damage,
    });
    events.push({ type: "shot-fired", at: at(), x: shot.x, y: shot.y, direction: shot.direction, source: shot.faction });
  }
}

export const CORRIDOR_ASSIST = Object.freeze({
  threshold: GRID.cellSize * 0.3,
  epsilon: 1e-9,
});

function movePlayer(slice, vector, dt) {
  const distance = slice.playerSpeed * dt;
  if (!slice.stage) {
    slice.player.x += vector.x * distance;
    slice.player.y += vector.y * distance;
    return;
  }
  if (vector.x !== 0) movePlayerAxis(slice, "x", Math.sign(vector.x), Math.abs(vector.x) * distance);
  if (vector.y !== 0) movePlayerAxis(slice, "y", Math.sign(vector.y), Math.abs(vector.y) * distance);
}

function movePlayerAxis(slice, axis, dir, distance) {
  const player = slice.player;
  const lateral = axis === "x" ? "y" : "x";
  const eps = CORRIDOR_ASSIST.epsilon;
  const clip = clampContact(slice, axis, player[lateral], player[axis], player[axis] + dir * distance);
  let budget = distance - Math.abs(clip.value - player[axis]);
  player[axis] = clip.value;
  if (clip.cause !== "wall") return;
  while (budget > eps) {
    const lane = corridorLane(slice, axis, dir, player[axis], player[lateral]);
    if (lane === null) break;
    const start = player[lateral];
    const toward = Math.sign(lane - start);
    if (toward === 0) break;
    const release = lipRelease(slice, axis, dir, player[axis], start, toward) ?? lane;
    const goal = toward > 0 ? Math.min(release, lane) : Math.max(release, lane);
    const candidate = start + toward * Math.min(budget, Math.abs(goal - start));
    const slid = clampMove(slice, lateral, player[axis], start, candidate);
    const applied = Math.abs(slid - start);
    if (applied <= eps) break;
    player[lateral] = slid;
    budget -= applied;
    const ahead = clampMove(slice, axis, player[lateral], player[axis], player[axis] + dir * budget);
    const gained = Math.abs(ahead - player[axis]);
    player[axis] = ahead;
    budget -= gained;
    if (gained <= eps) break;
  }
}

function corridorLane(slice, axis, dir, forward, lateral) {
  const across = axis === "x" ? "y" : "x";
  const eps = CORRIDOR_ASSIST.epsilon;
  let best = null;
  let tie = false;
  for (let k = 0; k < GRID.columns; k += 1) {
    const lane = (axis === "x" ? GRID.origin.y : GRID.origin.x) + k * GRID.cellSize;
    const gap = Math.abs(lane - lateral);
    if (gap <= eps || gap > CORRIDOR_ASSIST.threshold + eps) continue;
    const sweep = clampMove(slice, across, forward, lateral, lane);
    if (Math.abs(sweep - lane) > eps) continue;
    const ahead = clampMove(slice, axis, lane, forward, forward + dir * GRID.cellSize);
    if ((ahead - forward) * dir <= eps) continue;
    if (best !== null && Math.abs(gap - Math.abs(best - lateral)) <= eps) {
      tie = true;
      continue;
    }
    if (best === null || gap < Math.abs(best - lateral)) {
      best = lane;
      tie = false;
    }
  }
  return tie ? null : best;
}

function lipRelease(slice, axis, dir, forward, lateral, toward) {
  const reach = TANK_HALF_EXTENT + WALL_HALF_EXTENT;
  const eps = CORRIDOR_ASSIST.epsilon;
  let goal = null;
  for (const wall of slice.stage.walls.values()) {
    if (!wall.alive || wall.passable) continue;
    const wl = axis === "x" ? wall.y : wall.x;
    if (Math.abs(lateral - wl) >= reach) continue;
    const wf = axis === "x" ? wall.x : wall.y;
    const face = dir > 0 ? wf - reach : wf + reach;
    if (Math.abs(face - forward) > eps) continue;
    const point = wl + toward * (reach + eps);
    if (goal === null || (point - lateral) * toward > (goal - lateral) * toward) goal = point;
  }
  return goal;
}

function clampMove(slice, axis, fixed, current, candidate) {
  const bounds = clampBounds(slice, axis, fixed, current);
  const lo = Math.max(bounds.edges[0], bounds.walls[0], bounds.tanks[0]);
  const hi = Math.min(bounds.edges[1], bounds.walls[1], bounds.tanks[1]);
  return Math.min(hi, Math.max(lo, candidate));
}

function clampContact(slice, axis, fixed, current, candidate) {
  const bounds = clampBounds(slice, axis, fixed, current);
  const lo = Math.max(bounds.edges[0], bounds.walls[0], bounds.tanks[0]);
  const hi = Math.min(bounds.edges[1], bounds.walls[1], bounds.tanks[1]);
  const value = Math.min(hi, Math.max(lo, candidate));
  let cause = "free";
  if (value < candidate) {
    cause = bounds.walls[1] === hi ? "wall" : bounds.tanks[1] === hi ? "tank" : "bounds";
  } else if (value > candidate) {
    cause = bounds.walls[0] === lo ? "wall" : bounds.tanks[0] === lo ? "tank" : "bounds";
  }
  return { value, cause };
}

function clampBounds(slice, axis, fixed, current) {
  const reach = TANK_HALF_EXTENT + WALL_HALF_EXTENT;
  const edges = [TANK_HALF_EXTENT - BOUNDARY_INNER_FACE, BOUNDARY_INNER_FACE - TANK_HALF_EXTENT];
  const walls = [-Infinity, Infinity];
  for (const wall of slice.stage.walls.values()) {
    if (!wall.alive || wall.passable) continue;
    const wallFixed = axis === "x" ? wall.y : wall.x;
    if (Math.abs(fixed - wallFixed) >= reach - CORRIDOR_ASSIST.epsilon) continue;
    const wallAxis = axis === "x" ? wall.x : wall.y;
    if (current <= wallAxis) walls[1] = Math.min(walls[1], wallAxis - reach);
    else walls[0] = Math.max(walls[0], wallAxis + reach);
  }
  const tankReach = TANK_HALF_EXTENT * 2;
  const tanks = [-Infinity, Infinity];
  for (const blocker of tankBlockers(slice, slice.player)) {
    const blockerFixed = axis === "x" ? blocker.y : blocker.x;
    if (Math.abs(fixed - blockerFixed) >= tankReach - CORRIDOR_ASSIST.epsilon) continue;
    const blockerAxis = axis === "x" ? blocker.x : blocker.y;
    if (current <= blockerAxis) tanks[1] = Math.min(tanks[1], blockerAxis - tankReach);
    else tanks[0] = Math.max(tanks[0], blockerAxis + tankReach);
  }
  return { edges, walls, tanks };
}

function stepShots(slice, dt, events, at) {
  const moved = [];
  for (const shot of [...slice.shots]) {
    if (slice.outcome !== null) break;
    const nx = shot.x + shot.dx * shot.speed * dt;
    const ny = shot.y + shot.dy * shot.speed * dt;
    const contact = shotContact(slice, shot, nx, ny);
    shot.lifetime -= dt;
    if (contact === null) {
      if (!insideBounds(nx, ny, slice.bounds)) {
        removeShot(slice, shot);
        events.push({ type: "shot-expired", at: at(), x: nx, y: ny, cause: "bounds" });
        continue;
      }
      const x0 = shot.x;
      const y0 = shot.y;
      shot.x = nx;
      shot.y = ny;
      if (shot.lifetime <= 0) {
        removeShot(slice, shot);
        events.push({ type: "shot-expired", at: at(), x: nx, y: ny, cause: "lifetime" });
        continue;
      }
      moved.push({ shot, x0, y0, x1: nx, y1: ny });
      continue;
    }
    const cx = shot.x + (nx - shot.x) * contact.t;
    const cy = shot.y + (ny - shot.y) * contact.t;
    removeShot(slice, shot);
    if (contact.kind === "tank") {
      damageTank(slice, contact.tank, shot, cx, cy, events, at);
    } else if (contact.kind === "brick") {
      slice.brick.removed = true;
      slice.counters.bricksRemoved += 1;
      events.push({ type: "brick-hit", at: at(), x: cx, y: cy, ...shotAttribution(shot) });
      events.push({ type: "brick-removed", at: at() });
    } else {
      resolveWallHit(slice, contact.wall, cx, cy, shot, events, at);
    }
  }
  if (slice.outcome === null) stepShotPairs(slice, moved, events, at);
}


function shotAttribution(shot) {
  return {
    shot: shot.id,
    direction: { x: shot.dx, y: shot.dy },
    source: shot.faction ?? null,
    enemy: shot.enemy ?? null,
    ...(shot.enemyDamage !== undefined ? { heavy: true } : {}),
  };
}

function removeShot(slice, shot) {
  const index = slice.shots.indexOf(shot);
  if (index >= 0) slice.shots.splice(index, 1);
}

function shotContact(slice, shot, nx, ny) {
  let best = null;
  const consider = (t, kind, target) => {
    if (t !== null && (best === null || t < best.t || (t === best.t && kind === "tank"))) {
      best = { t, kind, [kind === "tank" ? "tank" : kind === "brick" ? "brick" : "wall"]: target };
    }
  };
  for (const tank of slice.tanks) {
    if (tankTargetable(shot, tank)) consider(tankContact(shot, tank, nx, ny), "tank", tank);
  }
  for (const enemy of slice.enemies) {
    if (tankTargetable(shot, enemy)) consider(tankContact(shot, enemy, nx, ny), "tank", enemy);
  }
  if (tankTargetable(shot, slice.player)) consider(tankContact(shot, slice.player, nx, ny), "tank", slice.player);
  if (slice.stage) {
    const size = WALL_HALF_EXTENT * 2;
    for (const wall of slice.stage.walls.values()) {
      if (!wall.alive || wall.shotPasses) continue;
      consider(segmentContact(shot.x, shot.y, nx, ny, wall.x - WALL_HALF_EXTENT, wall.y - WALL_HALF_EXTENT, size, size), "wall", wall);
    }
    consider(boundaryContact(shot.x, shot.y, nx, ny, BOUNDARY_INNER_FACE), "boundary", null);
  } else if (!slice.brick.removed) {
    consider(segmentContact(shot.x, shot.y, nx, ny, slice.brick.x, slice.brick.y, slice.brick.w, slice.brick.h), "brick", slice.brick);
  }
  return best;
}

function tankTargetable(shot, tank) {
  if (!tank || tank === shot.source || tank.active === false) return false;
  if (shot.faction === null || shot.faction === undefined) return true;
  return shot.faction !== (tank.faction ?? null);
}

function tankContact(shot, tank, nx, ny) {
  const hx = shot.dx !== 0 ? SHOT.halfAlong : SHOT.halfAcross;
  const hy = shot.dy !== 0 ? SHOT.halfAlong : SHOT.halfAcross;
  const hw = (tank.width ?? TANK_HALF_EXTENT * 2) / 2 + hx;
  const hd = (tank.depth ?? TANK_HALF_EXTENT * 2) / 2 + hy;
  return segmentContact(shot.x, shot.y, nx, ny, tank.x - hw, tank.y - hd, hw * 2, hd * 2);
}

function applyPlayerDamage(slice, damage, events, at) {
  const player = slice.player;
  if (!player || player.active === false) {
    return { blocked: false, applied: 0, health: player?.health ?? 0, destroyed: false };
  }
  if (player.invincible > 0) {
    return { blocked: true, applied: 0, health: player.health, destroyed: false };
  }
  if (typeof player.takeDamage === "function") {
    player.takeDamage(damage);
  } else {
    player.health -= damage;
  }
  breakChain(slice, events, at);
  const destroyed = player.health <= 0 || player.active === false;
  if (destroyed) {
    player.active = false;
    player.invincible = 0;
    player.invincibleSource = null;
    player.rapidFire = false;
    slice.heavyShell = 0;
    for (const entry of [...slice.activeBonuses]) {
      if (entry.type === "rapid-fire") {
        const index = slice.activeBonuses.indexOf(entry);
        if (index >= 0) slice.activeBonuses.splice(index, 1);
      }
    }
  } else {
    player.invincible = PLAYER_TANK.hitInvincible;
    player.invincibleSource = "hit";
  }
  return { blocked: false, applied: damage, health: player.health, destroyed };
}

function damageTank(slice, tank, shot, cx, cy, events, at) {
  const isPlayer = tank === slice.player;
  const target = isPlayer ? "player" : (tank.name ?? tank.id ?? "tank");
  let blocked = false;
  let appliedDamage = shot.damage;
  let health;
  let destroyed = false;
  let weak = false;
  if (isPlayer) {
    const result = applyPlayerDamage(slice, shot.damage, events, at);
    blocked = result.blocked;
    appliedDamage = result.applied;
    health = result.health;
    destroyed = result.destroyed;
  } else {
    const damage = shot.enemyDamage ?? shot.damage;
    if (tank.variant === "bulwark") {
      const facing = directionVector(tank.direction);
      const dot = facing === null ? 0 : shot.dx * facing.x + shot.dy * facing.y;
      if (dot < SPECIAL_ATTACKS.bulwark.glanceDot && damage <= 1) {
        events.push({
          type: "tank-hit",
          at: at(),
          x: cx,
          y: cy,
          target,
          faction: tank.faction ?? null,
          damage: 0,
          health: tank.health,
          blocked: true,
          destroyed: false,
          glanced: true,
          ...shotAttribution(shot),
        });
        return;
      }
    }
    const duelHit = duelHitFacts(tank);
    const before = tank.health;
    if (typeof tank.takeDamage === "function") {
      tank.takeDamage(damage);
    } else {
      tank.health -= damage;
      if (tank.health <= 0) tank.active = false;
    }
    health = tank.health;
    appliedDamage = duelHit === null ? damage : before - tank.health;
    blocked = duelHit?.shielded === true;
    weak = duelHit?.weak === true;
    destroyed = duelHit === null && (tank.health <= 0 || tank.active === false);
  }
  events.push({
    type: "tank-hit",
    at: at(),
    x: cx,
    y: cy,
    target,
    faction: tank.faction ?? null,
    damage: appliedDamage,
    health,
    blocked,
    destroyed,
    ...(weak ? { weak: true } : {}),
    ...shotAttribution(shot),
  });
  if (!destroyed) return;
  slice.counters.tanksDestroyed += 1;
  events.push({ type: "tank-destroyed", at: at(), x: cx, y: cy, target, faction: tank.faction ?? null });
  if (isPlayer) resolvePlayerDestroyed(slice, events, at);
}

function missileContact(slice, missile, x0, y0, z0, x1, y1, z1) {
  let best = null;
  const consider = (t, wall) => {
    if (t !== null && (best === null || t < best.t)) best = { t, kind: "wall", wall };
  };
  if (slice.stage) {
    const radius = missile.collisionRadius;
    for (const wall of slice.stage.walls.values()) {
      if (!wall.alive || wall.passable) continue;
      consider(segmentBoxContact(
        x0,
        y0,
        z0,
        x1,
        y1,
        z1,
        wall.x - WALL_HALF_EXTENT - radius,
        wall.x + WALL_HALF_EXTENT + radius,
        wall.y - WALL_HALF_EXTENT - radius,
        wall.y + WALL_HALF_EXTENT + radius,
        (wall.colliderAltitude ?? 0) - (wall.colliderHeight ?? 0) / 2 - radius,
        (wall.colliderAltitude ?? 0) + (wall.colliderHeight ?? 0) / 2 + radius,
      ), wall);
    }
    consider(missileBoundaryContact(x0, y0, z0, x1, y1, z1, radius), null);
  }
  if (targetPresent(missile.target)) {
    const t = segmentTargetContact(x0, y0, z0, x1, y1, z1, missile.target, missile.collisionRadius);
    if (t !== null && (best === null || t < best.t)) best = { t, kind: "target", wall: null };
  }
  return best;
}

function missileBoundaryContact(x0, y0, z0, x1, y1, z1, radius) {
  const face = BOUNDARY_INNER_FACE;
  const thickness = 2;
  const boxes = [
    [-face, face, -face - thickness, -face],
    [-face, face, face, face + thickness],
    [-face - thickness, -face, -face, face],
    [face, face + thickness, -face, face],
  ];
  let best = null;
  for (const [minX, maxX, minY, maxY] of boxes) {
    const t = segmentBoxContact(
      x0,
      y0,
      z0,
      x1,
      y1,
      z1,
      minX - radius,
      maxX + radius,
      minY - radius,
      maxY + radius,
      -radius,
      2 + radius,
    );
    if (t !== null && (best === null || t < best)) best = t;
  }
  return best;
}

function missileAttribution(missile) {
  const source = missile.source ?? null;
  return {
    source: source?.faction ?? null,
    enemy: source?.faction === "enemy" ? source.id ?? null : null,
  };
}

function resolveMissileWallHit(slice, wall, cx, cy, cz, missile, events, at) {
  const attribution = missileAttribution(missile);
  if (wall === null) {
    events.push({ type: "wall-hit", at: at(), element: "boundary", column: null, row: null, x: cx, y: cy, altitude: cz, health: null, missileHits: 0, damaged: false, destroyed: false, ...attribution });
    return;
  }
  let damaged = false;
  let destroyed = false;
  if (wall.element === "brick" || wall.element === "trees") {
    damaged = true;
    destroyed = true;
  } else if (wall.element === "steel") {
    damaged = true;
    if ((wall.missileHits ?? 0) >= 1) {
      destroyed = true;
    } else {
      wall.missileHits = 1;
    }
  }
  if (destroyed) wall.alive = false;
  events.push({
    type: "wall-hit",
    at: at(),
    element: wall.element,
    column: wall.column,
    row: wall.row,
    x: cx,
    y: cy,
    altitude: cz,
    health: wall.health,
    missileHits: wall.missileHits ?? 0,
    damaged,
    destroyed,
    ...attribution,
  });
  if (damaged) enemyIntent.noteWallThreat(slice, wall, events, at);
  if (!destroyed) return;
  slice.counters.wallsRemoved += 1;
  if (wall.element === "brick") slice.counters.bricksRemoved += 1;
  events.push({ type: "wall-destroyed", at: at(), element: wall.element, column: wall.column, row: wall.row, x: cx, y: cy, altitude: cz, ...attribution });
}

function resolveWallHit(slice, wall, cx, cy, shot, events, at) {
  if (wall === null) {
    events.push({ type: "wall-hit", at: at(), element: "boundary", column: null, row: null, x: cx, y: cy, damaged: false, destroyed: false, ...shotAttribution(shot) });
    return;
  }
  let destroyed = false;
  let warded = false;
  if (wall.destructible) {
    const damage = shot.damage;
    if (wall.health - damage <= 0 && wall.element === "eagle" && slice.eagleWard === true) {
      slice.eagleWard = false;
      warded = true;
    } else {
      wall.health -= damage;
      if (wall.health <= 0) {
        wall.alive = false;
        destroyed = true;
      }
    }
  }
  events.push({
    type: "wall-hit",
    at: at(),
    element: wall.element,
    column: wall.column,
    row: wall.row,
    x: cx,
    y: cy,
    health: wall.health,
    damaged: wall.destructible && !warded,
    destroyed,
    ...shotAttribution(shot),
  });
  if (wall.destructible && !warded) enemyIntent.noteWallThreat(slice, wall, events, at);
  if (warded) {
    events.push({
      type: "eagle-ward-absorbed",
      at: at(),
      column: wall.column,
      row: wall.row,
      x: cx,
      y: cy,
      source: shot.faction ?? null,
      enemy: shot.enemy ?? null,
    });
    return;
  }
  if (!destroyed) return;
  slice.counters.wallsRemoved += 1;
  if (wall.element === "brick") slice.counters.bricksRemoved += 1;
  events.push({ type: "wall-destroyed", at: at(), element: wall.element, column: wall.column, row: wall.row, x: cx, y: cy, source: shot.faction ?? null, enemy: shot.enemy ?? null });
  if (wall.element === "eagle") {
    enterGameOver(slice, "eagle", events, at);
  }
}

function stepEnemies(slice, dt, events, at) {
  reapEnemies(slice, events, at);
  for (const enemy of slice.enemies) {
    if (!enemy.alive) continue;
    if (enemy.duel?.finale !== undefined) {
      stepDuelFinale(enemy, dt);
      continue;
    }
    if (enemy.frozen) {
      enemy.frozenTimer -= dt;
      if (enemy.frozenTimer <= 0) enemy.frozen = false;
      continue;
    }
    if (enemy.duel) {
      stepDuelEnemy(slice, enemy, dt, events, at);
      continue;
    }
    if (enemy.attack !== null) {
      stepSpecialAttack(slice, enemy, dt, events, at);
      continue;
    }
    if (enemy.fireCooldown > 0) enemy.fireCooldown -= dt;
    const ai = aiFor(enemy);
    enemy.thinkTime -= dt;
    if (enemy.thinkTime <= 0) {
      thinkEnemy(slice, enemy, events, at);
      enemy.thinkTime = ai.thinkInterval;
    }
    if (enemy.attack !== null) continue;
    const intent = enemyIntent.effective(slice, enemy);
    enemy.thinkRefresh = ai.thinkInterval;
    enemyIntent.watchThreat(slice, enemy, intent, events, at);
    if (intent === "roam") {
      enemy.directionChangeTime -= dt;
      if (enemy.directionChangeTime <= 0) {
        enemy.direction = randomEnemyDirection(slice);
        enemy.directionChangeTime = ai.directionChangeInterval;
      }
      moveEnemy(slice, enemy, dt, events, at);
    } else {
      moveIntentEnemy(slice, enemy, dt, events, at, intent);
    }
    if (enemy.missileCooldown > 0) enemy.missileCooldown -= dt;
  }
}

function aiFor(enemy) {
  return enemy.variant === "boss" ? BOSS_AI : ENEMY_AI;
}

function resolveSpawnIntent(slice, variant, requested) {
  if (requested !== undefined && requested !== null) {
    if (!ENEMY_INTENTS.includes(requested)) {
      throw new Error(`unknown enemy intent: ${requested}`);
    }
    return requested;
  }
  const mode = INTENT_BY_VARIANT[variant] ?? "roam";
  if (mode === "mix") {
    return enemyRoll(slice) < INTENT_MIX_RAID_CHANCE ? "raid" : "roam";
  }
  return mode;
}

function reapEnemies(slice, events, at) {
  for (const enemy of [...slice.enemies]) {
    if (enemy.alive) continue;
    const index = slice.enemies.indexOf(enemy);
    if (index >= 0) slice.enemies.splice(index, 1);
    if (enemy.attack !== null && enemy.attack.stage === "aim") {
      events.push({
        type: "special-windup-cancelled",
        at: at(),
        enemy: enemy.id,
        kind: enemy.attack.kind,
        x: enemy.x,
        y: enemy.y,
        cause: "enemy-destroyed",
      });
    }
    slice.counters.enemiesDestroyed += 1;
    if (slice.wave) {
      if (enemy.fromWave && slice.wave.active > 0) {
        slice.wave.active -= 1;
        if (slice.wave.encounter && slice.wave.active === 0 && slice.wave.remaining > 0) {
          slice.wave.timer = Math.min(slice.wave.timer, 0.2);
        }
      }
      if (advanceChain(slice.chain, at())) pushChain(slice, events, at, "kill");
      const value = enemyScore(enemy.variant, enemy.encounter);
      slice.score += value * slice.chain.multiplier;
      recordKill(slice.tally, enemy.encounter ?? enemy.variant, value, slice.chain.multiplier);
    }
    slice.effects.push({
      id: `${enemy.id}-explosion`,
      type: "enemy-explosion",
      enemy: enemy.id,
      x: enemy.x,
      y: enemy.y,
      age: 0,
      lifetime: aiFor(enemy).explosionLifetime,
    });
    events.push({
      type: "enemy-destroyed",
      at: at(),
      enemy: enemy.id,
      variant: enemy.variant,
      x: enemy.x,
      y: enemy.y,
      ...(slice.wave ? waveRecord(slice) : {}),
    });
    if (enemy.variant === "boss") {
      slice.counters.bossesDestroyed += 1;
      events.push({
        type: "boss-destroyed",
        at: at(),
        enemy: enemy.id,
        x: enemy.x,
        y: enemy.y,
        encounter: enemy.encounter ?? null,
        ...(slice.wave ? waveRecord(slice) : {}),
      });
    }
    if (enemy.carrier !== null || (enemy.variant === "boss" && !slice.wave?.encounter)) {
      spawnBonusDrop(slice, enemy, events, at, enemy.carrier);
    }
    if (
      slice.wave && slice.outcome === null && slice.wave.completeTimer === null
      && slice.wave.remaining <= 0 && slice.wave.active <= 0
    ) {
      slice.wave.completeTimer = slice.wave.completeDelay;
      slice.clearTime = at();
    }
  }
}

function spawnBonusDrop(slice, enemy, events, at, reward = null) {
  const next = slice.counters.bonusesSpawned + 1;
  slice.counters.bonusesSpawned = next;
  const bonus = {
    id: `bonus-${next}`,
    x: enemy.x,
    y: enemy.y,
    type: reward ?? BONUS_TYPES[Math.floor(enemyRoll(slice) * BONUS_TYPES.length) % BONUS_TYPES.length],
    lifetime: BONUS.lifetime,
    collected: false,
    age: 0,
    spin: 0,
    bob: 0,
    visible: true,
  };
  slice.bonuses.push(bonus);
  events.push({
    type: "bonus-spawned",
    at: at(),
    id: bonus.id,
    enemy: enemy.id,
    x: bonus.x,
    y: bonus.y,
    bonusType: bonus.type,
  });
}

function stepBonuses(slice, dt, events, at) {
  for (const bonus of [...slice.bonuses]) {
    bonus.lifetime -= dt;
    bonus.age = (bonus.age ?? 0) + dt;
    bonus.spin = (bonus.spin ?? 0) + BONUS_PRESENTATION.spinSpeed * dt;
    bonus.bob = Math.sin(bonus.age * BONUS_PRESENTATION.bobSpeed) * BONUS_PRESENTATION.bobHeight;
    bonus.visible = bonus.lifetime >= BONUS_PRESENTATION.blinkBelow
      ? true
      : Math.sin(bonus.age * 10 * (BONUS_PRESENTATION.blinkBelow - bonus.lifetime)) > 0;
    if (bonus.lifetime <= 0) {
      removeBonus(slice, bonus);
      slice.counters.bonusesExpired += 1;
      events.push({ type: "bonus-expired", at: at(), id: bonus.id, x: bonus.x, y: bonus.y, bonusType: bonus.type });
      continue;
    }
    const player = slice.player;
    const reach = TANK_HALF_EXTENT + BONUS.halfExtent;
    if (player && player.active !== false
      && Math.abs(player.x - bonus.x) < reach
      && Math.abs(player.y - bonus.y) < reach) {
      bonus.collected = true;
      removeBonus(slice, bonus);
      slice.counters.bonusesCollected += 1;
      const collected = { type: "bonus-collected", at: at(), id: bonus.id, x: bonus.x, y: bonus.y, bonusType: bonus.type };
      events.push(collected);
      const mark = events.length;
      applyBonusEffect(slice, bonus.type, events, at);
      const applied = events.slice(mark).find((event) => event.type === "bonus-effect-applied");
      if (applied?.ability !== undefined) {
        collected.ability = applied.ability;
        collected.count = applied.count;
        collected.full = applied.full;
      }
    }
  }
}

export function applyBonusEffect(slice, type, events = [], at = () => slice.time) {
  if (!slice || !Array.isArray(slice.activeBonuses) || !slice.player) {
    throw new Error("applyBonusEffect requires a slice created by createSlice");
  }
  const player = slice.player;
  let applied = null;
  switch (type) {
    case "invincibility": {
      player.invincible = BONUS_EFFECT.invincibilityDuration;
      player.invincibleSource = "pickup";
      const entry = slice.activeBonuses.find((bonus) => bonus.type === "invincibility");
      if (entry) entry.timer = BONUS_EFFECT.invincibilityDuration;
      else slice.activeBonuses.push({ type, timer: BONUS_EFFECT.invincibilityDuration });
      applied = { bonusType: type, effect: type, duration: BONUS_EFFECT.invincibilityDuration };
      break;
    }
    case "rapid-fire": {
      if (!player.rapidFire) {
        player.savedFireCooldown = slice.fireCooldown;
        player.rapidFire = true;
      }
      const entry = slice.activeBonuses.find((bonus) => bonus.type === "rapid-fire");
      if (entry) entry.timer = BONUS_EFFECT.rapidFireDuration;
      else slice.activeBonuses.push({ type: "rapid-fire", timer: BONUS_EFFECT.rapidFireDuration });
      applied = { bonusType: type, effect: "rapid-fire", duration: BONUS_EFFECT.rapidFireDuration };
      break;
    }
    case "freeze-enemies": {
      const targets = [];
      for (const enemy of slice.enemies) {
        if (!enemy.alive) continue;
        const duration = enemy.variant === "boss" ? BONUS_EFFECT.freezeBossDuration : BONUS_EFFECT.freezeDuration;
        freezeEnemy(slice, enemy, duration);
        targets.push(enemy.id);
      }
      slice.activeBonuses.push({ type, timer: BONUS_EFFECT.freezeDuration, targets });
      applied = { bonusType: type, effect: type, duration: BONUS_EFFECT.freezeDuration, bossDuration: BONUS_EFFECT.freezeBossDuration };
      break;
    }
    case "extra-life":
      if (slice.wave) slice.lives = gainLife(slice.lives, STAKES.maxLives);
      applied = { bonusType: type, effect: type, lives: slice.lives ?? null };
      break;
    case "heavy-shell":
      slice.heavyShell = BONUS_EFFECT.heavyShellCount;
      applied = { bonusType: type, effect: type, count: slice.heavyShell };
      break;
    case "eagle-ward": {
      const already = slice.eagleWard === true;
      slice.eagleWard = true;
      applied = { bonusType: type, effect: type, active: true, stacked: already, duration: BONUS_EFFECT.fortifyDuration };
      break;
    }
    case "missile-strike":
    case "air-support": {
      const ability = ABILITY.bonuses[type];
      const full = slice.abilityCharges[ability] >= ABILITY.maxCharges;
      if (!full) slice.abilityCharges[ability] += 1;
      applied = { bonusType: type, effect: "ability-charge", ability, count: slice.abilityCharges[ability], full };
      break;
    }
    default:
      return events;
  }
  events.push({ type: "bonus-effect-applied", at: at(), ...applied });
  if (type === "eagle-ward") {
    startFortify(slice, BONUS_EFFECT.fortifyDuration, (wall) => wallOccupied(slice, wall), events, at);
  }
  return events;
}

function wallOccupied(slice, wall) {
  const tanks = [slice.player, ...slice.enemies.filter((enemy) => enemy.alive), ...slice.tanks];
  return tanks.some((tank) => tank && tank.active !== false
    && Math.abs(tank.x - wall.x) < WALL_HALF_EXTENT + (tank.width ?? TANK_HALF_EXTENT * 2) / 2
    && Math.abs(tank.y - wall.y) < WALL_HALF_EXTENT + (tank.depth ?? TANK_HALF_EXTENT * 2) / 2);
}

function stepBonusEffects(slice, dt, events, at) {
  for (const entry of [...slice.activeBonuses]) {
    entry.timer -= dt;
    if (entry.timer > 0) continue;
    const index = slice.activeBonuses.indexOf(entry);
    if (index >= 0) slice.activeBonuses.splice(index, 1);
    if (entry.type === "rapid-fire" && slice.player.rapidFire && slice.player.active !== false) {
      slice.fireCooldown = slice.player.savedFireCooldown;
      slice.player.rapidFire = false;
    }
    events.push({ type: "bonus-effect-expired", at: at(), effect: entry.type });
  }
}

function removeBonus(slice, bonus) {
  const index = slice.bonuses.indexOf(bonus);
  if (index >= 0) slice.bonuses.splice(index, 1);
}

export function startMissileStrike(slice, events = [], at = () => slice.time) {
  if (!slice || !Array.isArray(slice.missiles) || !slice.counters) {
    throw new Error("startMissileStrike requires a slice created by createSlice");
  }
  if (slice.missileStrike !== null) return events;
  slice.counters.missileStrikes += 1;
  slice.missileStrike = { timer: 0, launched: 0, max: MISSILE_STRIKE.count };
  events.push({ type: "missile-strike-started", at: at(), max: MISSILE_STRIKE.count });
  fireStrikeMissile(slice, events, at);
  return events;
}

function fireStrikeMissile(slice, events, at) {
  const strike = slice.missileStrike;
  if (strike === null) return;
  const player = slice.player;
  const targets = slice.enemies.filter((enemy) => enemy.alive);
  if (!player || player.active === false || targets.length === 0) return;
  const target = targets[Math.floor(enemyRoll(slice) * targets.length) % targets.length];
  const missile = launchHomingMissile(slice, {
    position: { x: player.x, y: player.y, altitude: MISSILE_STRIKE.altitude },
    target,
    damage: MISSILE_STRIKE.damage,
    source: player,
  });
  strike.launched += 1;
  events.push({
    type: "missile-launched",
    at: at(),
    id: missile.id,
    x: missile.x,
    y: missile.y,
    altitude: missile.altitude,
    damage: missile.damage,
    target: target.id,
    targetPresent: true,
    strike: true,
    strikeLaunched: strike.launched,
    strikeMax: strike.max,
  });
  if (strike.launched >= strike.max) {
    slice.missileStrike = null;
    events.push({ type: "missile-strike-complete", at: at(), launched: strike.launched });
  }
}

function stepMissileStrike(slice, dt, events, at) {
  const strike = slice.missileStrike;
  if (strike === null) return;
  strike.timer += dt;
  if (strike.timer >= MISSILE_STRIKE.interval) {
    strike.timer = 0;
    fireStrikeMissile(slice, events, at);
  }
}

export function callAirSupport(slice, events = [], at = () => slice.time) {
  if (!slice || !Array.isArray(slice.bomberPasses)) {
    throw new Error("callAirSupport requires a slice created by createSlice");
  }
  slice.counters.airSupportCalled += 1;
  const entry = {
    id: `air-support-${slice.counters.airSupportCalled}`,
    pass: createBomberPass({
      bounds: normalizeMapBounds(slice.bounds),
      rng: slice.enemyRng,
    }),
  };
  slice.bomberPasses.push(entry);
  events.push({
    type: "air-support-called",
    at: at(),
    id: entry.id,
    side: entry.pass.bomber.side,
    x: entry.pass.bomber.position.x,
    y: entry.pass.bomber.position.z,
    altitude: entry.pass.bomber.position.y,
  });
  return entry;
}

export function abilityStatus(slice, ability) {
  if (ability !== "missileStrike" && ability !== "airSupport") {
    throw new Error(`unknown ability: ${ability}`);
  }
  const count = slice?.abilityCharges?.[ability] ?? 0;
  if (!slice || slice.outcome !== null || slice.player.active === false) {
    return { ability, count, usable: false, reason: "no-player" };
  }
  if (count <= 0) {
    return { ability, count, usable: false, reason: "empty" };
  }
  if (ability === "missileStrike") {
    if (slice.missileStrike !== null) return { ability, count, usable: false, reason: "busy" };
    if (!slice.enemies.some((enemy) => enemy.alive)) return { ability, count, usable: false, reason: "no-target" };
  } else if (slice.bomberPasses.length > 0) {
    return { ability, count, usable: false, reason: "busy" };
  }
  return { ability, count, usable: true, reason: null };
}

export function abilityStatuses(slice) {
  return {
    missileStrike: abilityStatus(slice, "missileStrike"),
    airSupport: abilityStatus(slice, "airSupport"),
  };
}

function requestAbility(slice, ability, events, at) {
  const status = abilityStatus(slice, ability);
  if (!status.usable) {
    events.push({ type: "ability-request-denied", at: at(), ability, reason: status.reason, count: status.count });
    return;
  }
  slice.abilityCharges[ability] -= 1;
  if (ability === "missileStrike") startMissileStrike(slice, events, at);
  else callAirSupport(slice, events, at);
}

function bomberTargets(slice, events, at, onPlayerDestroyed) {
  const targets = [];
  const player = slice.player;
  if (player && player.active !== false) {
    targets.push({
      id: "player",
      kind: "player",
      get x() { return player.x; },
      get y() { return 0; },
      get z() { return player.y; },
      get alive() { return player.active !== false; },
      get health() { return player.health; },
      set health(value) { player.health = value; },
      get invincible() { return player.invincible > 0; },
      takeDamage: (damage) => {
        const result = applyPlayerDamage(slice, damage, events, at);
        if (result.destroyed && typeof onPlayerDestroyed === "function") onPlayerDestroyed();
        return result.health;
      },
    });
  }
  for (const enemy of slice.enemies) {
    if (!enemy.alive) continue;
    targets.push({
      id: enemy.id,
      kind: "enemy",
      get x() { return enemy.x; },
      get y() { return 0; },
      get z() { return enemy.y; },
      get alive() { return enemy.alive; },
      get health() { return enemy.health; },
      set health(value) { enemy.health = value; },
      get invincible() { return duelShielded(enemy); },
      takeDamage: (damage) => enemy.takeDamage(damage),
    });
  }
  return targets;
}

function stepAirSupport(slice, dt, events, at) {
  for (const entry of [...slice.bomberPasses]) {
    if (slice.outcome !== null) break;
    let playerDown = false;
    const stepEvents = stepBomberPass(entry.pass, dt, bomberTargets(slice, events, at, () => {
      playerDown = true;
    }));
    for (const event of stepEvents) {
      const { at: passAt, ...rest } = event;
      events.push({ ...rest, at: at(), pass: entry.id });
    }
    if (playerDown) {
      resolvePlayerDestroyed(slice, events, at);
    }
    if (slice.outcome !== null) break;
    if (isBomberPassComplete(entry.pass)) {
      const index = slice.bomberPasses.indexOf(entry);
      if (index >= 0) slice.bomberPasses.splice(index, 1);
      events.push({ type: "air-support-complete", at: at(), id: entry.id });
    }
  }
}

function thinkEnemy(slice, enemy, events, at) {
  const ai = aiFor(enemy);
  enemy.target = enemyTarget(slice);
  let toTarget = null;
  if (enemy.target && enemy.fireCooldown <= 0) {
    const dx = enemy.target.x - enemy.x;
    const dy = enemy.target.y - enemy.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 0) toTarget = { x: dx / distance, y: dy / distance };
  }
  const intent = enemyIntent.effective(slice, enemy);
  if (SPECIAL_ATTACKS[enemy.variant]) {
    if (enemy.target && !specialSlotBusy(slice, enemy) && startSpecialAttack(slice, enemy, events, at)) return;
    if (enemy.fireCooldown <= 0 && fireLaneShot(slice, enemy, events, at)) return;
    if (toTarget && intent === "roam" && enemyRoll(slice) < ai.steerChance) {
      enemy.direction = toTarget;
      enemy.directionChangeTime = ai.directionChangeInterval;
    }
    return;
  }
  if (enemy.variant === "boss") {
    if (toTarget) {
      const dot = enemy.direction.x * toTarget.x + enemy.direction.y * toTarget.y;
      if (dot > ai.aimDot) {
        fireEnemyShot(slice, enemy, events, at);
      } else if (enemyRoll(slice) < ai.steerChance) {
        enemy.direction = toTarget;
        enemy.directionChangeTime = ai.directionChangeInterval;
      }
    }
  } else if (enemy.fireCooldown <= 0 && fireLaneShot(slice, enemy, events, at)) {
  } else if (toTarget && intent === "roam" && enemyRoll(slice) < ai.steerChance) {
    enemy.direction = toTarget;
    enemy.directionChangeTime = ai.directionChangeInterval;
  }
  if (
    enemy.variant === "boss"
    && enemy.missileCooldown <= 0
    && enemy.shotCount >= BOSS_AI.missileShotCount
    && slice.player.active !== false
    && bossMissileSlotFree(slice)
  ) {
    startBossMissileWarning(slice, enemy, events, at);
  }
}

function enemyTarget(slice) {
  const player = slice.player;
  if (player && player.active !== false) return player;
  return null;
}

function moveEnemy(slice, enemy, dt, events, at, collisionShot = true) {
  const nx = enemy.x + enemy.direction.x * enemy.speed * dt;
  const ny = enemy.y + enemy.direction.y * enemy.speed * dt;
  const contact = sweepTank(slice, enemy, enemy.x, enemy.y, nx, ny);
  if (contact === null || contact.t >= 1) {
    enemy.x = nx;
    enemy.y = ny;
    return;
  }
  enemy.x += (nx - enemy.x) * contact.t;
  enemy.y += (ny - enemy.y) * contact.t;
  enemy.direction = randomEnemyDirection(slice);
  if (collisionShot && enemyRoll(slice) < aiFor(enemy).collisionShootChance && enemy.fireCooldown <= 0) {
    fireEnemyShot(slice, enemy, events, at);
  }
}

function moveIntentEnemy(slice, enemy, dt, events, at, intent) {
  const steer = enemyIntent.steer(slice, enemy, intent);
  if (steer !== null) enemy.lastSteer = { cell: enemy.intentCell, ...steer };
  if (steer !== null && steer.direction !== undefined) {
    enemy.direction = steer.direction;
    enemy.intentLane = steer.lane ?? null;
  }
  if (steer !== null && steer.blocked === true) {
    const axis = steer.direction.x !== 0 ? "y" : "x";
    if (enemy.intentLane !== undefined && enemy.intentLane !== null) {
      const gap = enemy.intentLane - enemy[axis];
      if (Math.abs(gap) > 1e-3) {
        const step = Math.sign(gap) * Math.min(Math.abs(gap), enemy.speed * dt);
        const tx = axis === "x" ? enemy.x + step : enemy.x;
        const ty = axis === "y" ? enemy.y + step : enemy.y;
        const laneContact = sweepTank(slice, enemy, enemy.x, enemy.y, tx, ty);
        if (laneContact === null || laneContact.t >= 1) {
          enemy.x = tx;
          enemy.y = ty;
        } else {
          enemy.intentCell = null;
        }
        return;
      }
    }
    if (enemy.fireCooldown <= 0) fireEnemyShot(slice, enemy, events, at);
    return;
  }
  if (enemy.fireCooldown <= 0 && enemyIntent.laneTarget(slice, enemy) !== null) {
    fireEnemyShot(slice, enemy, events, at);
  }
  const speedStep = enemy.speed * dt;
  let mx = enemy.direction.x * speedStep;
  let my = enemy.direction.y * speedStep;
  if (enemy.intentLane !== undefined && enemy.intentLane !== null) {
    const axis = enemy.direction.x !== 0 ? "y" : "x";
    const gap = enemy.intentLane - enemy[axis];
    if (Math.abs(gap) <= 1e-6) {
      enemy.intentLane = null;
    } else {
      const close = Math.sign(gap) * Math.min(Math.abs(gap), speedStep);
      if (axis === "y") my += close;
      else mx += close;
    }
  }
  let nx = enemy.x + mx;
  let ny = enemy.y + my;
  let contact = sweepTank(slice, enemy, enemy.x, enemy.y, nx, ny);
  if (contact !== null && contact.t < 1 && mx !== 0 && my !== 0) {
    const axes = enemy.direction.x !== 0
      ? [[mx, 0], [0, my]]
      : [[0, my], [mx, 0]];
    const options = axes.map(([ax, ay]) => ({
      cx: enemy.x + ax,
      cy: enemy.y + ay,
      contact: sweepTank(slice, enemy, enemy.x, enemy.y, enemy.x + ax, enemy.y + ay),
    }));
    const clear = options.find((option) => option.contact === null || option.contact.t >= 1);
    const chosen = clear ?? options.reduce((a, b) => (b.contact.t > a.contact.t ? b : a));
    nx = chosen.cx;
    ny = chosen.cy;
    contact = chosen.contact;
  }
  if (contact === null || contact.t >= 1) {
    enemy.x = nx;
    enemy.y = ny;
    return;
  }
  enemy.x += (nx - enemy.x) * contact.t;
  enemy.y += (ny - enemy.y) * contact.t;
  if (contact.kind === "tank") {
    const blocker = contact.target;
    const headOn = blocker !== slice.player
      && blocker.direction
      && enemy.direction.x * blocker.direction.x + enemy.direction.y * blocker.direction.y < -0.5;
    if (blocker === slice.player || !headOn || enemyIdRank(enemy) < enemyIdRank(blocker)) {
      enemy.direction = enemyIntent.yieldDirection(slice, enemy, intent);
      enemy.intentCell = null;
      enemy.intentLane = null;
    }
    return;
  }
  if (contact.kind === "wall") {
    const wall = contact.target;
    if (wall && wall.alive && wall.destructible) {
      const axis = enemy.direction.x !== 0 ? "y" : "x";
      const lane = enemy.intentLane ?? (axis === "x" ? wall.x : wall.y);
      const gap = lane - enemy[axis];
      if (Math.abs(gap) > 1e-3) {
        const step = Math.sign(gap) * Math.min(Math.abs(gap), enemy.speed * dt);
        const tx = axis === "x" ? enemy.x + step : enemy.x;
        const ty = axis === "y" ? enemy.y + step : enemy.y;
        const laneContact = sweepTank(slice, enemy, enemy.x, enemy.y, tx, ty);
        if (laneContact === null || laneContact.t >= 1) {
          enemy.x = tx;
          enemy.y = ty;
        } else {
          enemy.intentCell = null;
        }
        return;
      }
      if (enemy.fireCooldown <= 0) fireEnemyShot(slice, enemy, events, at);
    } else if (wall === null || (wall.alive && !wall.destructible)) {
      enemy.intentCell = null;
      enemy.intentLane = null;
    }
    return;
  }
  enemy.intentCell = null;
  enemy.intentLane = null;
}

function fireLaneShot(slice, enemy, events, at) {
  if (enemyIntent.laneTarget(slice, enemy) === null) return false;
  fireEnemyShot(slice, enemy, events, at);
  return true;
}

function sweepTank(slice, self, x0, y0, x1, y1) {
  let best = null;
  const consider = (t, kind, target) => {
    if (t !== null && (best === null || t < best.t)) best = { t, kind, target };
  };
  const wallReach = TANK_HALF_EXTENT + WALL_HALF_EXTENT;
  if (slice.stage) {
    for (const wall of slice.stage.walls.values()) {
      if (!wall.alive || wall.passable) continue;
      consider(rectContact(
        x0,
        y0,
        x1,
        y1,
        wall.x - wallReach,
        wall.y - wallReach,
        wallReach * 2,
        wallReach * 2,
      ), "wall", wall);
    }
  }
  const faces = innerTankFaces(slice);
  consider(exitRectContact(x0, y0, x1, y1, faces.minX, faces.minY, faces.maxX, faces.maxY), "bounds", null);
  const tankReach = TANK_HALF_EXTENT * 2;
  for (const blocker of tankBlockers(slice, self)) {
    consider(rectContact(
      x0,
      y0,
      x1,
      y1,
      blocker.x - tankReach,
      blocker.y - tankReach,
      tankReach * 2,
      tankReach * 2,
    ), "tank", blocker);
  }
  return best;
}

function rectContact(x0, y0, x1, y1, rx, ry, rw, rh) {
  if (x0 >= rx && x0 <= rx + rw && y0 >= ry && y0 <= ry + rh) {
    const exits = [
      [x0 - rx, -1, 0],
      [rx + rw - x0, 1, 0],
      [y0 - ry, 0, -1],
      [ry + rh - y0, 0, 1],
    ];
    let nearest = exits[0];
    for (const exit of exits) {
      if (exit[0] < nearest[0]) nearest = exit;
    }
    const deeper = (x1 - x0) * nearest[1] + (y1 - y0) * nearest[2] < 0;
    return deeper ? 0 : null;
  }
  return segmentContact(x0, y0, x1, y1, rx, ry, rw, rh);
}

function innerTankFaces(slice) {
  if (slice.stage) {
    const face = BOUNDARY_INNER_FACE - TANK_HALF_EXTENT;
    return { minX: -face, maxX: face, minY: -face, maxY: face };
  }
  return {
    minX: slice.bounds.x + TANK_HALF_EXTENT,
    maxX: slice.bounds.x + slice.bounds.w - TANK_HALF_EXTENT,
    minY: slice.bounds.y + TANK_HALF_EXTENT,
    maxY: slice.bounds.y + slice.bounds.h - TANK_HALF_EXTENT,
  };
}

function exitRectContact(x0, y0, x1, y1, minX, minY, maxX, maxY) {
  let best = null;
  for (const [p0, p1, lo, hi] of [[x0, x1, minX, maxX], [y0, y1, minY, maxY]]) {
    const d = p1 - p0;
    if (d === 0) continue;
    if ((p0 >= hi && d > 0) || (p0 <= lo && d < 0)) return 0;
    for (const side of [lo, hi]) {
      const t = (side - p0) / d;
      if (t > 0 && t <= 1 && (best === null || t < best)) best = t;
    }
  }
  return best;
}

function tankBlockers(slice, self) {
  const blockers = [];
  if (slice.player && slice.player !== self && slice.player.active !== false) {
    blockers.push(slice.player);
  }
  for (const enemy of slice.enemies) {
    if (enemy !== self && enemy.alive) blockers.push(enemy);
  }
  return blockers;
}

function fireEnemyShot(slice, enemy, events, at, special = null) {
  enemy.fireCooldown = enemy.fireRate;
  slice.counters.enemyShotsFired += 1;
  if (enemy.variant === "boss") enemy.shotCount += 1;
  const shot = fireShot(slice, {
    source: enemy,
    direction: enemy.direction,
    damage: enemy.damage,
    faction: "enemy",
  });
  shot.enemy = enemy.id;
  if (special !== null) shot.special = special;
  events.push({
    type: "enemy-shot-fired",
    at: at(),
    id: shot.id,
    enemy: enemy.id,
    x: shot.x,
    y: shot.y,
    direction: { x: shot.dx, y: shot.dy },
    damage: shot.damage,
    ...(special !== null ? { special } : {}),
  });
}

function specialSlotBusy(slice, self) {
  if (slice.missileWarning !== null) return true;
  for (const missile of slice.missiles) {
    if ((missile.source?.faction ?? null) === "enemy") return true;
  }
  for (const enemy of slice.enemies) {
    if (enemy !== self && enemy.alive && enemy.attack !== null && enemy.attack.stage === "aim") {
      return true;
    }
  }
  return false;
}

function startSpecialAttack(slice, enemy, events, at) {
  const spec = SPECIAL_ATTACKS[enemy.variant];
  const target = enemy.target;
  const dx = target.x - enemy.x;
  const dy = target.y - enemy.y;
  let aim = null;
  let direction = null;
  if (enemy.variant === "mortar") {
    aim = mortarAim(slice, target);
  } else if (enemy.variant === "rail") {
    direction = railLaneDirection(dx, dy, spec.laneHalf);
    if (direction === null) return false;
  } else {
    const length = Math.hypot(dx, dy);
    if (length <= 0) return false;
    direction = { x: dx / length, y: dy / length };
  }
  enemy.attack = {
    kind: enemy.variant,
    stage: "aim",
    remaining: spec.aim,
    duration: spec.aim,
    aim,
    direction,
  };
  if (direction !== null) enemy.direction = direction;
  events.push({
    type: "special-windup-started",
    at: at(),
    enemy: enemy.id,
    kind: enemy.variant,
    x: enemy.x,
    y: enemy.y,
    aim,
    direction,
    duration: spec.aim,
  });
  return true;
}

function mortarAim(slice, target) {
  if (!slice.stage) return { column: null, row: null, x: target.x, y: target.y };
  const column = Math.max(0, Math.min(GRID.columns - 1, Math.round((target.x - GRID.origin.x) / GRID.cellSize)));
  const row = Math.max(0, Math.min(GRID.rows - 1, Math.round((target.y - GRID.origin.y) / GRID.cellSize)));
  const centre = cellCenter(column, row);
  return { column, row, x: centre.x, y: centre.y };
}

function railLaneDirection(dx, dy, laneHalf) {
  const vertical = dy !== 0 && Math.abs(dx) <= laneHalf ? { perp: Math.abs(dx), direction: { x: 0, y: Math.sign(dy) } } : null;
  const horizontal = dx !== 0 && Math.abs(dy) <= laneHalf ? { perp: Math.abs(dy), direction: { x: Math.sign(dx), y: 0 } } : null;
  if (vertical !== null && (horizontal === null || vertical.perp <= horizontal.perp)) return vertical.direction;
  return horizontal === null ? null : horizontal.direction;
}

function stepSpecialAttack(slice, enemy, dt, events, at) {
  const attack = enemy.attack;
  if (attack.stage === "aim") {
    if (slice.player.active === false) {
      cancelSpecialAttack(slice, enemy, events, at, "player-inactive");
      return;
    }
    attack.remaining -= dt;
    if (attack.remaining > 0) return;
    resolveSpecialImpact(slice, enemy, attack, events, at);
    attack.stage = "recover";
    attack.remaining = SPECIAL_ATTACKS[attack.kind].recover;
    attack.duration = SPECIAL_ATTACKS[attack.kind].recover;
    return;
  }
  attack.remaining -= dt;
  if (attack.remaining <= 0) enemy.attack = null;
}

function cancelSpecialAttack(slice, enemy, events, at, cause) {
  const attack = enemy.attack;
  enemy.attack = null;
  events.push({
    type: "special-windup-cancelled",
    at: at(),
    enemy: enemy.id,
    kind: attack.kind,
    x: enemy.x,
    y: enemy.y,
    cause,
  });
}

function resolveSpecialImpact(slice, enemy, attack, events, at) {
  if (attack.kind !== "mortar") {
    enemy.direction = attack.direction;
    fireEnemyShot(slice, enemy, events, at, attack.kind);
    return;
  }
  const player = slice.player;
  const half = GRID.cellSize / 2;
  const inside = player.active !== false
    && Math.abs(player.x - attack.aim.x) <= half
    && Math.abs(player.y - attack.aim.y) <= half;
  let blocked = false;
  let applied = 0;
  let health = player.health;
  let destroyed = false;
  if (inside) {
    const result = applyPlayerDamage(slice, SPECIAL_ATTACKS.mortar.damage, events, at);
    blocked = result.blocked;
    applied = result.applied;
    health = result.health;
    destroyed = result.destroyed;
  }
  events.push({
    type: "mortar-impact",
    at: at(),
    enemy: enemy.id,
    column: attack.aim.column,
    row: attack.aim.row,
    x: attack.aim.x,
    y: attack.aim.y,
    hit: inside,
    damage: applied,
    blocked,
    targetHealth: health,
  });
  if (destroyed) resolvePlayerDestroyed(slice, events, at);
}

function bossMissileSlotFree(slice) {
  return !specialSlotBusy(slice, null);
}

function duelPhaseFor(enemy) {
  let phase = 0;
  for (const threshold of BOSS_DUELS[enemy.duel.encounter].thresholds) {
    if (enemy.health <= threshold) phase += 1;
  }
  return phase;
}

function duelShielded(enemy) {
  const duel = enemy.duel;
  if (!duel) return false;
  return duel.entrance !== undefined || duel.finale !== undefined || enemy.attack?.stage === "cue";
}

function duelHitFacts(tank) {
  if (!tank.duel) return null;
  const shielded = duelShielded(tank);
  return { shielded, weak: !shielded && tank.attack?.stage === "recover" };
}

function damageDuelBoss(enemy, amount) {
  if (duelShielded(enemy)) return enemy.health;
  const attack = enemy.attack;
  const weak = attack?.stage === "recover";
  enemy.health = Math.max(0, enemy.health - amount * (weak ? BOSS_DUEL.weakMultiplier : 1));
  if (weak && attack.delayed !== true) {
    attack.remaining += BOSS_DUEL.weakDelay;
    attack.duration += BOSS_DUEL.weakDelay;
    attack.delayed = true;
  }
  return enemy.health;
}

function openWeakWindow(enemy, events, at) {
  events.push({
    type: "duel-weak-window-opened",
    at: at(),
    enemy: enemy.id,
    x: enemy.x,
    y: enemy.y,
    duration: enemy.attack.remaining,
  });
}

function closeWeakWindow(enemy, events, at, cause) {
  if (enemy.attack?.stage !== "recover") return;
  events.push({ type: "duel-weak-window-closed", at: at(), enemy: enemy.id, x: enemy.x, y: enemy.y, cause });
}

function clearEnemyShells(slice) {
  const shells = slice.shots.filter((shot) => shot.faction === "enemy");
  for (const shot of shells) removeShot(slice, shot);
  return shells.length;
}

function interruptDuelCommitment(slice, enemy, events, at, cause) {
  closeWeakWindow(enemy, events, at, cause);
  if (enemy.attack?.stage === "aim") cancelSpecialAttack(slice, enemy, events, at, cause);
  if (slice.missileWarning?.enemy === enemy) cancelBossMissileWarning(slice, events, at, cause);
  enemy.attack = null;
}

function startDuelPhaseBreak(slice, enemy, phase, events, at) {
  interruptDuelCommitment(slice, enemy, events, at, "phase-break");
  const shellsCleared = clearEnemyShells(slice);
  enemy.duel.pendingPhase = phase;
  enemy.attack = {
    kind: "phase-cue",
    stage: "cue",
    remaining: BOSS_DUEL.phaseCue,
    duration: BOSS_DUEL.phaseCue,
    aim: null,
    direction: null,
    phase,
  };
  events.push({
    type: "duel-phase-broken",
    at: at(),
    enemy: enemy.id,
    encounter: enemy.duel.encounter,
    phase,
    x: enemy.x,
    y: enemy.y,
    duration: BOSS_DUEL.phaseCue,
    shellsCleared,
  });
  events.push({
    type: "duel-commitment-started",
    at: at(),
    enemy: enemy.id,
    kind: "phase-cue",
    x: enemy.x,
    y: enemy.y,
    phase,
    duration: BOSS_DUEL.phaseCue,
  });
}

function startDuelFinale(slice, enemy, events, at) {
  interruptDuelCommitment(slice, enemy, events, at, "finale");
  const shellsCleared = clearEnemyShells(slice);
  delete enemy.duel.escorts;
  enemy.duel.finale = BOSS_DUEL.finale;
  events.push({
    type: "duel-finale-started",
    at: at(),
    enemy: enemy.id,
    encounter: enemy.duel.encounter,
    x: enemy.x,
    y: enemy.y,
    duration: BOSS_DUEL.finale,
    shellsCleared,
  });
  for (const escort of slice.enemies.filter((entry) => entry.escort === true)) {
    escort.alive = false;
    escort.active = false;
    slice.enemies.splice(slice.enemies.indexOf(escort), 1);
    events.push({
      type: "duel-escort-removed",
      at: at(),
      enemy: escort.id,
      variant: escort.variant,
      x: escort.x,
      y: escort.y,
    });
  }
}

function stepDuelFinale(enemy, dt) {
  enemy.duel.finale = Math.max(0, enemy.duel.finale - dt);
  if (enemy.duel.finale > 0) return;
  enemy.alive = false;
  enemy.active = false;
}

function settleDuels(slice, events, at) {
  for (const enemy of [...slice.enemies]) {
    if (!enemy.alive || !enemy.duel || enemy.duel.finale !== undefined) continue;
    if (enemy.health <= 0) {
      startDuelFinale(slice, enemy, events, at);
      continue;
    }
    const phase = duelPhaseFor(enemy);
    if (phase > enemy.duel.phase && enemy.attack?.stage !== "cue") {
      startDuelPhaseBreak(slice, enemy, phase, events, at);
      continue;
    }
    admitDuelEscort(slice, enemy, events, at);
  }
}

function bossGatePoint(slice) {
  const cell = slice.stage?.bossGate;
  if (cell) return { ...cellCenter(cell.column, cell.row), column: cell.column, row: cell.row };
  const spawns = slice.wave?.spawns ?? [];
  if (spawns.length === 0) {
    const column = Math.floor(GRID.columns / 2);
    return { ...cellCenter(column, 0), column, row: 0 };
  }
  return [...spawns].sort((a, b) => a.y - b.y || Math.abs(a.x) - Math.abs(b.x))[0];
}

function gateClear(slice, point) {
  const reach = TANK_HALF_EXTENT * 2;
  return wavePointClear(slice, point, slice.wave?.clearRadius ?? WAVE.clearRadius)
    && tankBlockers(slice, null).every((tank) => Math.abs(tank.x - point.x) >= reach || Math.abs(tank.y - point.y) >= reach);
}

function admitDuelEscort(slice, boss, events, at) {
  const queue = boss.duel.escorts;
  if (queue === undefined) return;
  const point = bossGatePoint(slice);
  if (!gateClear(slice, point)) return;
  const escort = spawnEnemy(slice, { variant: queue[0], x: point.x, y: point.y, direction: "down", intent: "raid" });
  escort.escort = true;
  queue.shift();
  if (queue.length === 0) delete boss.duel.escorts;
  events.push({
    type: "enemy-spawned",
    at: at(),
    enemy: escort.id,
    variant: escort.variant,
    x: point.x,
    y: point.y,
    column: point.column,
    row: point.row,
    carrier: null,
    escort: true,
    boss: boss.id,
    ...(slice.wave ? waveRecord(slice) : {}),
  });
}

function duelEntrancePath(slice, point) {
  const depth = BOSS_DUEL.entranceCells;
  if (!slice.stage) return [{ x: point.x, y: point.y + depth * GRID.cellSize }];
  const column = point.column ?? Math.round((point.x - GRID.origin.x) / GRID.cellSize);
  const row = point.row ?? Math.round((point.y - GRID.origin.y) / GRID.cellSize);
  const open = (c, r) => {
    if (c < 0 || c >= GRID.columns || r < 0 || r >= GRID.rows) return false;
    const wall = slice.stage.walls.get(`${c},${r}`);
    return !wall || !wall.alive || wall.passable;
  };
  const seen = new Set([`${column},${row}`]);
  const frontier = [{ column, row, path: [] }];
  while (frontier.length > 0) {
    const cell = frontier.shift();
    if (cell.row >= row + depth) return cell.path;
    for (const [dc, dr] of [[0, 1], [-1, 0], [1, 0]]) {
      const c = cell.column + dc;
      const r = cell.row + dr;
      const key = `${c},${r}`;
      if (seen.has(key) || !open(c, r)) continue;
      seen.add(key);
      frontier.push({ column: c, row: r, path: [...cell.path, cellCenter(c, r)] });
    }
  }
  return [];
}

function finishDuelEntrance(enemy, events, at) {
  delete enemy.duel.entrance;
  events.push({ type: "duel-entrance-completed", at: at(), enemy: enemy.id, x: enemy.x, y: enemy.y });
}

function stepDuelEntrance(slice, enemy, dt, events, at) {
  const path = enemy.duel.entrance;
  let budget = enemy.speed * dt;
  while (path.length > 0 && budget > 0) {
    const target = path[0];
    const dx = target.x - enemy.x;
    const dy = target.y - enemy.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= CORRIDOR_ASSIST.epsilon) {
      path.shift();
      continue;
    }
    enemy.direction = { x: dx / distance, y: dy / distance };
    const travel = Math.min(budget, distance);
    const nx = travel === distance ? target.x : enemy.x + enemy.direction.x * travel;
    const ny = travel === distance ? target.y : enemy.y + enemy.direction.y * travel;
    const contact = sweepTank(slice, enemy, enemy.x, enemy.y, nx, ny);
    if (contact !== null && contact < 1) {
      enemy.x += (nx - enemy.x) * contact;
      enemy.y += (ny - enemy.y) * contact;
      finishDuelEntrance(enemy, events, at);
      return;
    }
    enemy.x = nx;
    enemy.y = ny;
    budget -= travel;
    if (travel === distance) path.shift();
  }
  if (path.length === 0) finishDuelEntrance(enemy, events, at);
}

function duelLaneDirection(enemy, player) {
  const dx = player.x - enemy.x;
  const dy = player.y - enemy.y;
  if (Math.abs(dx) >= Math.abs(dy)) return { x: dx >= 0 ? 1 : -1, y: 0 };
  return { x: 0, y: dy >= 0 ? 1 : -1 };
}

function duelMissileEligible(slice, enemy) {
  return enemy.missileCooldown <= 0
    && slice.player.active !== false
    && bossMissileSlotFree(slice);
}

function stepDuelEnemy(slice, enemy, dt, events, at) {
  if (enemy.fireCooldown > 0) enemy.fireCooldown -= dt;
  if (enemy.missileCooldown > 0) enemy.missileCooldown -= dt;
  const duel = enemy.duel;
  const spec = BOSS_DUELS[duel.encounter];
  if (duel.entrance !== undefined) {
    stepDuelEntrance(slice, enemy, dt, events, at);
    return;
  }
  const brokenPhase = duelPhaseFor(enemy);
  if (enemy.health > 0 && brokenPhase > duel.phase && enemy.attack?.stage !== "cue") {
    startDuelPhaseBreak(slice, enemy, brokenPhase, events, at);
    return;
  }
  if (enemy.attack !== null) {
    stepDuelAttack(slice, enemy, dt, events, at);
    return;
  }
  if (slice.player.active === false) return;
  const attacks = spec.phases[duel.phase];
  const turn = attacks[duel.cycle % attacks.length];
  if (turn === "missile") {
    if (!duelMissileEligible(slice, enemy)) {
      startDuelRecover(slice, enemy, events, at);
      return;
    }
    enemy.attack = {
      kind: "missile",
      stage: "missile",
      remaining: BOSS_AI.missileWindup,
      duration: BOSS_AI.missileWindup,
      aim: null,
      direction: null,
    };
    startBossMissileWarning(slice, enemy, events, at);
    events.push({
      type: "duel-commitment-started",
      at: at(),
      enemy: enemy.id,
      kind: "missile",
      x: enemy.x,
      y: enemy.y,
      duration: BOSS_AI.missileWindup,
    });
    return;
  }
  if (turn === "reposition") {
    enemy.attack = {
      kind: "reposition",
      stage: "move",
      remaining: DUEL_ATTACKS.reposition.move,
      duration: DUEL_ATTACKS.reposition.move,
      aim: null,
      direction: null,
    };
    enemy.direction = randomEnemyDirection(slice);
    duel.cycle += 1;
    events.push({
      type: "duel-commitment-started",
      at: at(),
      enemy: enemy.id,
      kind: "reposition",
      x: enemy.x,
      y: enemy.y,
      direction: { ...enemy.direction },
      duration: DUEL_ATTACKS.reposition.move,
    });
    return;
  }
  if (turn === "recover") {
    startDuelRecover(slice, enemy, events, at);
    duel.cycle += 1;
    return;
  }
  if (specialSlotBusy(slice, enemy)) return;
  startDuelWindup(slice, enemy, turn, events, at);
}

function startDuelRecover(slice, enemy, events, at) {
  enemy.attack = {
    kind: "recover",
    stage: "recover",
    remaining: DUEL_ATTACKS.recover.recover,
    duration: DUEL_ATTACKS.recover.recover,
    aim: null,
    direction: null,
  };
  events.push({
    type: "duel-commitment-started",
    at: at(),
    enemy: enemy.id,
    kind: "recover",
    x: enemy.x,
    y: enemy.y,
    duration: DUEL_ATTACKS.recover.recover,
  });
  openWeakWindow(enemy, events, at);
}

function startDuelWindup(slice, enemy, kind, events, at) {
  const spec = DUEL_ATTACKS[kind];
  const attack = {
    kind,
    stage: "aim",
    remaining: spec.aim,
    duration: spec.aim,
    aim: kind === "mortar" ? mortarAim(slice, slice.player) : null,
    direction: spec.lane === true ? duelLaneDirection(enemy, slice.player) : null,
    lane: spec.lane === true,
    shots: [...(spec.shots ?? [])],
  };
  enemy.attack = attack;
  if (attack.direction !== null) enemy.direction = attack.direction;
  enemy.duel.cycle += 1;
  events.push({
    type: "special-windup-started",
    at: at(),
    enemy: enemy.id,
    kind,
    x: enemy.x,
    y: enemy.y,
    aim: attack.aim,
    direction: attack.direction,
    duration: spec.aim,
  });
}

function stepDuelAttack(slice, enemy, dt, events, at) {
  const attack = enemy.attack;
  if (attack.stage === "aim") {
    if (slice.player.active === false) {
      cancelSpecialAttack(slice, enemy, events, at, "player-inactive");
      return;
    }
    attack.remaining -= dt;
    if (attack.remaining > 0) return;
    resolveSpecialImpact(slice, enemy, attack, events, at);
    attack.shots.shift();
    if (attack.shots.length > 0) {
      attack.stage = "volley";
      attack.remaining = attack.shots[0];
      attack.duration = attack.shots[0];
    } else {
      attack.stage = "recover";
      attack.remaining = DUEL_ATTACKS[attack.kind].recover;
      attack.duration = attack.remaining;
      openWeakWindow(enemy, events, at);
    }
    return;
  }
  if (attack.stage === "volley") {
    attack.remaining -= dt;
    if (attack.remaining > 0) return;
    attack.shots.shift();
    enemy.direction = attack.direction;
    fireEnemyShot(slice, enemy, events, at, attack.kind);
    if (attack.shots.length > 0) {
      attack.remaining = attack.shots[0];
      attack.duration = attack.shots[0];
    } else {
      attack.stage = "recover";
      attack.remaining = DUEL_ATTACKS[attack.kind].recover;
      attack.duration = attack.remaining;
      openWeakWindow(enemy, events, at);
    }
    return;
  }
  if (attack.stage === "missile") {
    if (slice.missileWarning !== null) return;
    const launched = events.some((event) => event.type === "missile-launched" && event.enemy === enemy.id);
    if (launched) {
      enemy.duel.cycle += 1;
      attack.stage = "recover";
      attack.remaining = DUEL_ATTACKS.missile.recover;
      attack.duration = attack.remaining;
      openWeakWindow(enemy, events, at);
      return;
    }
    enemy.attack = null;
    return;
  }
  if (attack.stage === "move") {
    attack.remaining -= dt;
    moveEnemy(slice, enemy, dt, events, at, false);
    if (attack.remaining <= 0) enemy.attack = null;
    return;
  }
  if (attack.stage === "cue") {
    attack.remaining -= dt;
    if (attack.remaining <= 0) {
      enemy.attack = null;
      const from = enemy.duel.phase;
      enemy.duel.phase = enemy.duel.pendingPhase;
      enemy.duel.pendingPhase = null;
      enemy.duel.cycle = 0;
      events.push({ type: "boss-phase-changed", at: at(), enemy: enemy.id, phase: enemy.duel.phase });
      const escorts = BOSS_DUELS[enemy.duel.encounter].escorts.slice(from + 1, enemy.duel.phase + 1).flat();
      if (escorts.length > 0) enemy.duel.escorts = [...(enemy.duel.escorts ?? []), ...escorts];
    }
    return;
  }
  attack.remaining -= dt;
  if (attack.remaining > 0) return;
  closeWeakWindow(enemy, events, at, "expired");
  enemy.attack = null;
}

function startBossMissileWarning(slice, enemy, events, at) {
  slice.missileWarning = { enemy, remaining: BOSS_AI.missileWindup, duration: BOSS_AI.missileWindup };
  events.push({
    type: "missile-warning-started",
    at: at(),
    enemy: enemy.id,
    x: enemy.x,
    y: enemy.y,
    duration: BOSS_AI.missileWindup,
  });
}

function cancelBossMissileWarning(slice, events, at, cause) {
  const warning = slice.missileWarning;
  if (warning === null) return;
  slice.missileWarning = null;
  events.push({
    type: "missile-warning-cancelled",
    at: at(),
    enemy: warning.enemy?.id ?? null,
    x: warning.enemy?.x ?? null,
    y: warning.enemy?.y ?? null,
    cause,
  });
}

function stepMissileWarning(slice, dt, events, at) {
  const warning = slice.missileWarning;
  if (warning === null) return;
  const boss = warning.enemy;
  if (!boss || !boss.alive || !slice.enemies.includes(boss)) {
    cancelBossMissileWarning(slice, events, at, "boss-destroyed");
    return;
  }
  if (boss.frozen) return;
  if (slice.player.active === false) {
    cancelBossMissileWarning(slice, events, at, "player-inactive");
    return;
  }
  warning.remaining -= dt;
  if (warning.remaining > 0) return;
  launchBossMissile(slice, boss, events, at);
}

function launchBossMissile(slice, enemy, events, at) {
  slice.missileWarning = null;
  enemy.missileCooldown = BOSS_AI.missileFireRate;
  enemy.shotCount = 0;
  const target = slice.player && slice.player.active !== false ? slice.player : null;
  const aim = target
    ? { x: target.x - enemy.x, y: target.y - enemy.y }
    : { x: enemy.direction.x * 10, y: enemy.direction.y * 10 };
  const missile = launchHomingMissile(slice, {
    position: { x: enemy.x, y: enemy.y, altitude: BOSS_AI.missileAltitude },
    target,
    damage: BOSS_AI.missileDamage,
    speed: BOSS_AI.missileSpeed,
    lifetime: BOSS_AI.missileLifetime,
    source: enemy,
    phase: "homing",
    heading: { x: aim.x, y: aim.y, altitude: -BOSS_AI.missileAltitude },
    guidance: {
      turnRate: (Math.PI / 180) * BOSS_AI.missileTurnDegrees,
      window: BOSS_AI.missileGuidanceTime,
    },
  });
  events.push({
    type: "missile-launched",
    at: at(),
    id: missile.id,
    enemy: enemy.id,
    x: missile.x,
    y: missile.y,
    altitude: missile.altitude,
    damage: missile.damage,
    targetPresent: targetPresent(missile.target),
  });
}

function nextWaveBoss(wave) {
  if (wave.encounter === null || wave.encounter === undefined || wave.remaining <= 0) return null;
  const entry = wave.encounter.roster[wave.encounter.roster.length - wave.remaining];
  const unit = typeof entry === "string" ? entry : entry?.unit;
  return BOSSES[unit]?.alone ? unit : null;
}

function stepBossArrival(slice, unit, dt, events, at) {
  const wave = slice.wave;
  const point = bossGatePoint(slice);
  if (wave.bossIncoming === undefined) {
    if (slice.enemies.some((enemy) => enemy.alive)) return;
    wave.bossIncoming = BOSS_DUEL.incoming;
    events.push({
      type: "boss-incoming",
      at: at(),
      encounter: unit,
      x: point.x,
      y: point.y,
      column: point.column,
      row: point.row,
      duration: BOSS_DUEL.incoming,
    });
    return;
  }
  wave.bossIncoming = Math.max(0, wave.bossIncoming - dt);
  if (wave.bossIncoming > 0 || !gateClear(slice, point)) return;
  delete wave.bossIncoming;
  const enemy = spawnEnemy(slice, { variant: "boss", encounter: unit, x: point.x, y: point.y, direction: "down" });
  enemy.fromWave = true;
  enemy.duel.entrance = duelEntrancePath(slice, point);
  wave.remaining -= 1;
  wave.active += 1;
  events.push({
    type: "enemy-spawned",
    at: at(),
    enemy: enemy.id,
    variant: enemy.variant,
    x: point.x,
    y: point.y,
    column: point.column,
    row: point.row,
    carrier: null,
    ...waveRecord(slice),
  });
}

function stepWave(slice, dt, events, at) {
  const wave = slice.wave;
  wave.timer -= dt;
  const boss = nextWaveBoss(wave);
  if (boss !== null) {
    stepBossArrival(slice, boss, dt, events, at);
  } else if (wave.timer <= 0 && wave.remaining > 0 && wave.active < wave.maxActive) {
    attemptWaveSpawn(slice, events, at);
    wave.timer = wave.interval;
  }
  if (wave.respawnTimer !== null) {
    wave.respawnTimer -= dt;
    if (wave.respawnTimer <= 0) {
      wave.respawnTimer = null;
      respawnWavePlayer(slice, events, at);
    }
  }
  if (wave.completeTimer !== null) {
    wave.completeTimer -= dt;
    if (wave.completeTimer <= 0) {
      wave.completeTimer = null;
      completeStage(slice, events, at);
    }
  }
}

function completeStage(slice, events, at) {
  const result = settleStage({
    time: slice.clearTime ?? at(),
    par: slice.wave.encounter?.par ?? null,
    livesLost: slice.livesLost,
    lives: slice.lives,
    stage: slice.stage,
  });
  slice.score += result.bonusScore;
  slice.lives = result.lives;
  slice.outcome = "level-complete";
  events.push({
    type: "level-complete",
    at: at(),
    ...waveRecord(slice),
    timeSeconds: result.timeSeconds,
    parSeconds: result.parSeconds,
    bonuses: result.bonuses,
    bonusScore: result.bonusScore,
    stars: result.stars,
  });
}

function pushChain(slice, events, at, cause) {
  events.push({ type: "chain-changed", at: at(), multiplier: slice.chain.multiplier, cause });
}

function stepChain(slice, events, at) {
  if (chainExpired(slice.chain, at()) && resetChain(slice.chain)) pushChain(slice, events, at, "timeout");
}

function breakChain(slice, events, at) {
  if (slice.chain && resetChain(slice.chain)) pushChain(slice, events, at, "hit");
}

function attemptWaveSpawn(slice, events, at) {
  const wave = slice.wave;
  const encounter = wave.encounter ?? null;
  let spec;
  let carrier = null;
  if (encounter !== null) {
    const index = encounter.roster.length - wave.remaining;
    if (index < 0 || index >= encounter.roster.length) return;
    const unit = encounter.roster[index];
    const entry = typeof unit === "string" ? { unit } : unit;
    spec = BOSSES[entry.unit] ? { variant: "boss", encounter: entry.unit } : { variant: entry.unit };
    if (entry.intent !== undefined) spec.intent = entry.intent;
    carrier = encounter.carriers.find((entry) => entry.ordinal === index + 1) ?? null;
  } else {
    spec = { variant: enemyRoll(slice) < WAVE.bossChance ? "boss" : waveVariant(enemyRoll(slice)) };
  }
  const order = [...wave.spawns];
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(enemyRoll(slice) * (i + 1)) % (i + 1);
    const swap = order[i];
    order[i] = order[j];
    order[j] = swap;
  }
  const point = order.find((candidate) => wavePointClear(slice, candidate, wave.clearRadius));
  if (!point) {
    events.push({ type: "enemy-spawn-blocked", at: at(), ...waveRecord(slice) });
    return;
  }
  const enemy = spawnEnemy(slice, { ...spec, carrier: carrier?.pickup ?? null, x: point.x, y: point.y });
  enemy.fromWave = true;
  wave.remaining -= 1;
  wave.active += 1;
  events.push({
    type: "enemy-spawned",
    at: at(),
    enemy: enemy.id,
    variant: enemy.variant,
    x: point.x,
    y: point.y,
    column: point.column,
    row: point.row,
    carrier: enemy.carrier,
    ...waveRecord(slice),
  });
}

function waveVariant(roll) {
  for (let i = 0; i < WAVE.variantStops.length; i += 1) {
    if (roll < WAVE.variantStops[i]) return WAVE.variantNames[i];
  }
  return WAVE.variantNames[WAVE.variantNames.length - 1];
}

function wavePointClear(slice, point, radius) {
  const tanks = [];
  if (slice.player && slice.player.active !== false) tanks.push(slice.player);
  for (const enemy of slice.enemies) {
    if (enemy.alive) tanks.push(enemy);
  }
  for (const tank of slice.tanks) {
    if (tank && tank.active !== false) tanks.push(tank);
  }
  return tanks.every((tank) => Math.hypot(tank.x - point.x, tank.y - point.y) >= radius);
}

function respawnWavePlayer(slice, events, at) {
  const point = slice.wave.playerSpawn;
  if (!point) return;
  const player = slice.player;
  player.x = point.x;
  player.y = point.y;
  player.direction = "up";
  player.health = PLAYER_TANK.health;
  player.damage = PLAYER_TANK.damage;
  player.active = true;
  player.invincible = PLAYER_TANK.spawnInvincible;
  player.invincibleSource = "spawn";
  player.rapidFire = false;
  player.savedFireCooldown = 0;
  slice.fireCooldown = 0;
  events.push({
    type: "player-respawned",
    at: at(),
    x: player.x,
    y: player.y,
    health: player.health,
    invincible: player.invincible,
    ...waveRecord(slice),
  });
}

function resolvePlayerDestroyed(slice, events, at) {
  if (!slice.wave || slice.outcome !== null) return;
  slice.lives -= 1;
  slice.livesLost += 1;
  events.push({ type: "player-destroyed", at: at(), x: slice.player.x, y: slice.player.y, ...waveRecord(slice) });
  if (slice.lives <= 0) {
    enterGameOver(slice, "lives", events, at);
    return;
  }
  slice.wave.respawnTimer = slice.wave.respawnDelay;
}

function enterGameOver(slice, cause, events, at) {
  if (slice.outcome !== null) return;
  slice.outcome = "game-over";
  if (slice.wave) {
    slice.wave.respawnTimer = null;
    slice.wave.completeTimer = null;
  }
  events.push({ type: "game-over", at: at(), cause, ...(slice.wave ? waveRecord(slice) : {}) });
}

function waveRecord(slice) {
  return { score: slice.score, lives: slice.lives, remaining: slice.wave.remaining, active: slice.wave.active };
}

function stepShotPairs(slice, moved, events, at) {
  for (let i = 0; i < moved.length; i += 1) {
    for (let j = i + 1; j < moved.length; j += 1) {
      const a = moved[i];
      const b = moved[j];
      if (a.shot.faction !== null && a.shot.faction !== undefined && a.shot.faction === b.shot.faction) continue;
      const hxa = a.shot.dx !== 0 ? SHOT.halfAlong : SHOT.halfAcross;
      const hya = a.shot.dy !== 0 ? SHOT.halfAlong : SHOT.halfAcross;
      const hxb = b.shot.dx !== 0 ? SHOT.halfAlong : SHOT.halfAcross;
      const hyb = b.shot.dy !== 0 ? SHOT.halfAlong : SHOT.halfAcross;
      const rx = a.x0 - b.x0;
      const ry = a.y0 - b.y0;
      const dx = (a.x1 - a.x0) - (b.x1 - b.x0);
      const dy = (a.y1 - a.y0) - (b.y1 - b.y0);
      const t = segmentContact(rx, ry, rx + dx, ry + dy, -(hxa + hxb), -(hya + hyb), (hxa + hxb) * 2, (hya + hyb) * 2);
      if (t === null) continue;
      const cx = a.x0 + (a.x1 - a.x0) * t;
      const cy = a.y0 + (a.y1 - a.y0) * t;
      const sources = [a.shot.faction ?? null, b.shot.faction ?? null];
      removeShot(slice, a.shot);
      removeShot(slice, b.shot);
      moved.splice(j, 1);
      moved.splice(i, 1);
      i -= 1;
      events.push({ type: "shots-collided", at: at(), x: cx, y: cy, sources });
      break;
    }
  }
}

function randomEnemyDirection(slice) {
  return ENEMY_DIRECTIONS[Math.floor(enemyRoll(slice) * ENEMY_DIRECTIONS.length) % ENEMY_DIRECTIONS.length];
}

function enemyRoll(slice) {
  return (slice.enemyRng ?? Math.random)();
}

function directionVector(direction) {
  if (typeof direction === "string") return DIRECTIONS[direction] ?? null;
  if (direction === null || typeof direction !== "object") return null;
  const x = direction.x ?? 0;
  const y = direction.y ?? 0;
  const length = Math.hypot(x, y);
  if (!Number.isFinite(length) || length <= 0) return null;
  return { x: x / length, y: y / length };
}

function normalizeEnemyDirection(direction) {
  if (direction === null || direction === undefined) return null;
  const vector = directionVector(direction);
  if (!vector) {
    throw new Error("enemy direction must be a cardinal name or non-zero vector");
  }
  return vector;
}

function boundaryContact(x0, y0, x1, y1, face) {
  let best = null;
  for (const [p0, p1] of [[x0, x1], [y0, y1]]) {
    const d = p1 - p0;
    if (d === 0) continue;
    for (const side of [face, -face]) {
      const t = (side - p0) / d;
      if (t > 0 && t <= 1 && (best === null || t < best)) best = t;
    }
  }
  return best;
}

function stepHomingMissiles(slice, dt, events, at) {
  for (const missile of [...slice.missiles]) {
    if (slice.outcome !== null) break;
    missile.lifetime -= dt;
    if (missile.lifetime <= 0) {
      finishMissile(slice, missile, "lifetime");
      events.push({
        type: "missile-expired",
        at: at(),
        id: missile.id,
        x: missile.x,
        y: missile.y,
        altitude: missile.altitude,
      });
      continue;
    }
    const sx = missile.x;
    const sy = missile.y;
    const sa = missile.altitude;
    let nx = sx;
    let ny = sy;
    let na = sa;
    if (missile.phase === "launch") {
      na = sa + missile.speed * dt;
      if (na >= missile.initialHeight) {
        missile.phase = "homing";
        events.push({ type: "missile-homing", at: at(), id: missile.id, x: sx, y: sy, altitude: na });
      }
    } else {
      const present = targetPresent(missile.target);
      if (!present && missile.target && !missile.targetLost) {
        missile.targetLost = true;
        events.push({ type: "missile-target-lost", at: at(), id: missile.id, x: sx, y: sy, altitude: sa });
      }
      if (missile.guidance !== null) {
        missile.age += dt;
        if (present && !missile.targetLost && missile.age <= missile.guidance.window) {
          steerMissileToward(missile, targetAim(missile.target), missile.guidance.turnRate * dt);
        }
      } else if (present) {
        missile.targetLost = false;
        const aim = targetAim(missile.target);
        const tx = aim.x - sx;
        const ty = aim.y - sy;
        const ta = aim.altitude - sa;
        const distance = Math.hypot(tx, ty, ta);
        if (distance > 0) {
          const blend = missile.turnRate * dt;
          missile.dx += ((tx / distance) - missile.dx) * blend;
          missile.dy += ((ty / distance) - missile.dy) * blend;
          missile.dAltitude += ((ta / distance) - missile.dAltitude) * blend;
          const length = Math.hypot(missile.dx, missile.dy, missile.dAltitude);
          if (length > 0) {
            missile.dx /= length;
            missile.dy /= length;
            missile.dAltitude /= length;
          }
        }
      }
      nx = sx + missile.dx * missile.speed * dt;
      ny = sy + missile.dy * missile.speed * dt;
      na = sa + missile.dAltitude * missile.speed * dt;
    }
    const contact = missileContact(slice, missile, sx, sy, sa, nx, ny, na);
    if (contact !== null) {
      missile.x = sx + (nx - sx) * contact.t;
      missile.y = sy + (ny - sy) * contact.t;
      missile.altitude = sa + (na - sa) * contact.t;
      if (contact.kind === "wall") {
        resolveMissileWallHit(slice, contact.wall, missile.x, missile.y, missile.altitude, missile, events, at);
        finishMissile(slice, missile, "wall");
        events.push({
          type: "missile-wall-impact",
          at: at(),
          id: missile.id,
          x: missile.x,
          y: missile.y,
          altitude: missile.altitude,
          element: contact.wall?.element ?? "boundary",
          column: contact.wall?.column ?? null,
          row: contact.wall?.row ?? null,
        });
        continue;
      }
      const isPlayer = missile.target === slice.player;
      let blocked = false;
      let appliedDamage = missile.damage;
      let targetHealth;
      let playerDestroyed = false;
      if (isPlayer) {
        const result = applyPlayerDamage(slice, missile.damage, events, at);
        blocked = result.blocked;
        appliedDamage = result.applied;
        targetHealth = result.health;
        playerDestroyed = result.destroyed;
      } else {
        const duelHit = duelHitFacts(missile.target);
        const before = missile.target.health;
        targetHealth = damageTarget(missile.target, missile.damage);
        if (duelHit !== null) {
          appliedDamage = before - targetHealth;
          blocked = duelHit.shielded;
        }
      }
      slice.counters.missileHits += 1;
      finishMissile(slice, missile, "target");
      events.push({
        type: "missile-impact",
        at: at(),
        faction: missile.target.faction ?? null,
        id: missile.id,
        x: missile.x,
        y: missile.y,
        altitude: missile.altitude,
        damage: appliedDamage,
        blocked,
        targetHealth,
      });
      if (playerDestroyed) {
        resolvePlayerDestroyed(slice, events, at);
      }
      continue;
    }
    missile.x = nx;
    missile.y = ny;
    missile.altitude = na;
    if (missile.altitude <= 0) {
      finishMissile(slice, missile, "ground");
      events.push({
        type: "missile-ground-impact",
        at: at(),
        id: missile.id,
        x: missile.x,
        y: missile.y,
        altitude: missile.altitude,
      });
    }
  }
}

function stepEffects(slice, dt, events, at) {
  for (const effect of [...slice.effects]) {
    effect.age += dt;
    if (effect.age < effect.lifetime) continue;
    const index = slice.effects.indexOf(effect);
    if (index >= 0) slice.effects.splice(index, 1);
    if (effect.type === "missile-explosion") {
      slice.counters.missilesCleaned += 1;
      events.push({
        type: "missile-cleanup",
        at: at(),
        id: effect.id,
        missile: effect.missile,
        x: effect.x,
        y: effect.y,
        altitude: effect.altitude,
        cause: effect.cause,
      });
    }
    if (effect.type === "enemy-explosion") {
      events.push({
        type: "enemy-cleanup",
        at: at(),
        id: effect.id,
        enemy: effect.enemy,
        x: effect.x,
        y: effect.y,
      });
    }
  }
}

function finishMissile(slice, missile, cause) {
  const index = slice.missiles.indexOf(missile);
  if (index >= 0) slice.missiles.splice(index, 1);
  slice.effects.push({
    id: `${missile.id}-explosion`,
    type: "missile-explosion",
    missile: missile.id,
    cause,
    x: missile.x,
    y: missile.y,
    altitude: missile.altitude,
    radius: missile.explosionRadius ?? HOMING_MISSILE.explosionRadius,
    age: 0,
    lifetime: HOMING_MISSILE.explosionLifetime,
  });
}

function targetPresent(target) {
  return target !== null
    && typeof target === "object"
    && target.active !== false
    && Number.isFinite(target.x)
    && Number.isFinite(target.y);
}

function targetAim(target) {
  return { x: target.x, y: target.y, altitude: target.altitude ?? 0 };
}

function steerMissileToward(missile, aim, maxTurn) {
  const tx = aim.x - missile.x;
  const ty = aim.y - missile.y;
  const ta = aim.altitude - missile.altitude;
  const distance = Math.hypot(tx, ty, ta);
  if (distance <= 0) return;
  const dx = tx / distance;
  const dy = ty / distance;
  const da = ta / distance;
  const dot = missile.dx * dx + missile.dy * dy + missile.dAltitude * da;
  const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
  if (angle <= 0 || maxTurn <= 0) return;
  const blend = Math.min(1, maxTurn / angle);
  const nx = missile.dx + (dx - missile.dx) * blend;
  const ny = missile.dy + (dy - missile.dy) * blend;
  const na = missile.dAltitude + (da - missile.dAltitude) * blend;
  const length = Math.hypot(nx, ny, na);
  if (length <= 0) return;
  missile.dx = nx / length;
  missile.dy = ny / length;
  missile.dAltitude = na / length;
}

function damageTarget(target, damage) {
  if (typeof target.takeDamage === "function") {
    target.takeDamage(damage);
  } else if (Number.isFinite(target.health)) {
    target.health -= damage;
    if (target.health <= 0) target.active = false;
  }
  return Number.isFinite(target.health) ? target.health : null;
}

function segmentTargetContact(x0, y0, a0, x1, y1, a1, target, radius) {
  const width = (target.width ?? HOMING_MISSILE.targetWidth) + radius * 2;
  const depth = (target.depth ?? HOMING_MISSILE.targetDepth) + radius * 2;
  const height = (target.height ?? HOMING_MISSILE.targetHeight) + radius * 2;
  const altitude = target.altitude ?? 0;
  return segmentBoxContact(
    x0,
    y0,
    a0,
    x1,
    y1,
    a1,
    target.x - width / 2,
    target.x + width / 2,
    target.y - depth / 2,
    target.y + depth / 2,
    altitude - height / 2,
    altitude + height / 2,
  );
}

function segmentBoxContact(x0, y0, z0, x1, y1, z1, minX, maxX, minY, maxY, minZ, maxZ) {
  let tmin = 0;
  let tmax = 1;
  const axes = [
    [x0, x1 - x0, minX, maxX],
    [y0, y1 - y0, minY, maxY],
    [z0, z1 - z0, minZ, maxZ],
  ];
  for (const [p, d, lo, hi] of axes) {
    if (d === 0) {
      if (p < lo || p > hi) return null;
      continue;
    }
    let t0 = (lo - p) / d;
    let t1 = (hi - p) / d;
    if (t0 > t1) [t0, t1] = [t1, t0];
    tmin = Math.max(tmin, t0);
    tmax = Math.min(tmax, t1);
    if (tmin > tmax) return null;
  }
  return tmin;
}

function insideBounds(x, y, bounds) {
  return x >= bounds.x && x <= bounds.x + bounds.w && y >= bounds.y && y <= bounds.y + bounds.h;
}

function segmentContact(x0, y0, x1, y1, rx, ry, rw, rh) {
  let tmin = 0;
  let tmax = 1;
  const axes = [
    [x0, x1 - x0, rx, rx + rw],
    [y0, y1 - y0, ry, ry + rh],
  ];
  for (const [p, d, lo, hi] of axes) {
    if (d === 0) {
      if (p < lo || p > hi) {
        return null;
      }
      continue;
    }
    let t0 = (lo - p) / d;
    let t1 = (hi - p) / d;
    if (t0 > t1) {
      [t0, t1] = [t1, t0];
    }
    tmin = Math.max(tmin, t0);
    tmax = Math.min(tmax, t1);
    if (tmin > tmax) {
      return null;
    }
  }
  return tmax <= 0 ? null : tmin;
}
