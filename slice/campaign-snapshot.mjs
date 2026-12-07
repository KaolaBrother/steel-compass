import {
  BOMBER_CONFIG,
  bindBomberPassRng,
  createSeededRng,
  getBomberPassRng,
  getSeededRngState,
} from "./bomber-pass.mjs";
import { PICKUPS } from "./encounters.mjs";
import {
  ABILITY,
  BONUS_TYPES,
  BONUS_VISUALS,
  BOSS_DUELS,
  DIRECTIONS,
  DUEL_ATTACKS,
  ENEMY_VARIANTS,
  SPECIAL_ATTACKS,
  attachEnemyTakeDamage,
  buildStageState,
  createSlice,
  createTankTarget,
} from "./game-slice.mjs";
import { SCREENS } from "./screens.mjs";
import { STAKES, createChain, createTally } from "./stakes.mjs";
import { ENCOUNTERS } from "./encounters.mjs";
import { GRID, STAGES, TILE_RULES } from "./stage-layouts.mjs";
import { setWallKind } from "./fortify.mjs";
import { ENEMY_INTENTS, INTENT_FALLBACK, defaultRaidCap, huntGoalCurrent } from "./enemy-intent.mjs";

export const SNAPSHOT_VERSION = 1;

export const SNAPSHOT_V1_DEFAULTS = Object.freeze({
  duelMaxHealth: Object.freeze({ guard: 6, marshal: 9, crown: 12 }),
  abilityCharges: Object.freeze({ missileStrike: 0, airSupport: 0 }),
  heavyShell: 0,
  eagleWard: false,
  fortify: null,
  chain: Object.freeze({ multiplier: 1, lastKillAt: null }),
  tally: Object.freeze({ kills: Object.freeze({}), chainBonus: 0, bestChain: 1 }),
  livesLost: 0,
  clearTime: null,
  stageScore: 0,
  stars: 0,
});

const UINT32_MAX = 0xffffffff;
const CELL_KEY_PATTERN = /^(0|[1-9]\d*),(0|[1-9]\d*)$/;
const VALID_CHECKPOINT_SCREENS = new Set([
  SCREENS.playing,
  SCREENS.paused,
  SCREENS.levelComplete,
]);
const VALID_INVINCIBLE_SOURCES = new Set(["spawn", "hit", "pickup"]);
const VALID_MISSILE_PHASES = new Set(["launch", "homing"]);
const VALID_ATTACK_STAGES = new Set(["aim", "recover"]);
const VALID_DUEL_ATTACK_STAGES = new Set(["aim", "volley", "recover", "missile", "move", "cue"]);
const DUEL_ATTACK_KINDS = new Set([...Object.keys(DUEL_ATTACKS), "phase-cue"]);
const VALID_MISSILE_CAUSES = new Set(["target", "wall", "ground", "lifetime"]);
const VALID_BONUS_TYPES = new Set([...BONUS_TYPES, ...Object.keys(BONUS_VISUALS)]);
const VALID_CARRIERS = new Set(PICKUPS);
const RENAMED_PICKUPS = Object.freeze({ "eagle-shield": "rapid-fire" });
const VALID_BOMBER_SIDES = new Set([...BOMBER_CONFIG.sides, "custom"]);
const VALID_SHOT_FACTIONS = new Set(["player", "enemy"]);
const COUNTER_KEYS = Object.freeze([
  "shotsFired",
  "bricksRemoved",
  "wallsRemoved",
  "tanksDestroyed",
  "missilesLaunched",
  "missileHits",
  "missilesCleaned",
  "enemiesSpawned",
  "enemyShotsFired",
  "enemiesDestroyed",
  "bossesDestroyed",
  "bonusesSpawned",
  "bonusesCollected",
  "bonusesExpired",
  "missileStrikes",
  "airSupportCalled",
]);
const BOMBER_COUNTER_INT_KEYS = Object.freeze([
  "bombsDropped",
  "bombsExploded",
  "explosionsCleaned",
  "hits",
  "targetsDestroyed",
  "peakFallingBombs",
  "peakActiveBombs",
]);

export class SnapshotError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SnapshotError";
    this.code = code;
  }
}

function fail(code, message) {
  throw new SnapshotError(code, message);
}

function cleanNumber(value) {
  return value === 0 ? 0 : value;
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonNegativeNumber(value) {
  return isFiniteNumber(value) && value >= 0;
}

function isPositiveNumber(value) {
  return isFiniteNumber(value) && value > 0;
}

function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0;
}

function isPositiveInteger(value) {
  return Number.isInteger(value) && value >= 1;
}

function isUint32(value) {
  return Number.isInteger(value) && value >= 0 && value <= UINT32_MAX;
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.length > 0;
}

function assertPlainObject(value, path, code = "invalid-shape") {
  if (!isPlainObject(value)) fail(code, `${path} must be a plain object`);
}

function assertBoolean(value, path, code = "invalid-shape") {
  if (typeof value !== "boolean") fail(code, `${path} must be a boolean`);
  return value;
}

function assertFinite(value, path, code = "invalid-number") {
  if (!isFiniteNumber(value)) fail(code, `${path} must be a finite number`);
  return cleanNumber(value);
}

function assertNonNegative(value, path, code = "invalid-number") {
  if (!isNonNegativeNumber(value)) fail(code, `${path} must be a non-negative finite number`);
  return cleanNumber(value);
}

function assertPositive(value, path, code = "invalid-number") {
  if (!isPositiveNumber(value)) fail(code, `${path} must be a positive finite number`);
  return cleanNumber(value);
}

function assertNonNegativeInt(value, path, code = "invalid-number") {
  if (!isNonNegativeInteger(value)) fail(code, `${path} must be a non-negative integer`);
  return value;
}

function assertPositiveInt(value, path, code = "invalid-number") {
  if (!isPositiveInteger(value)) fail(code, `${path} must be a positive integer`);
  return value;
}

function assertNonEmptyString(value, path, code = "invalid-shape") {
  if (!isNonEmptyString(value)) fail(code, `${path} must be a non-empty string`);
  return value;
}

function cloneVec3(vec) {
  return {
    x: cleanNumber(vec.x),
    y: cleanNumber(vec.y),
    z: cleanNumber(vec.z),
  };
}

function validateVec3(value, path) {
  assertPlainObject(value, path);
  return {
    x: assertFinite(value.x, `${path}.x`),
    y: assertFinite(value.y, `${path}.y`),
    z: assertFinite(value.z, `${path}.z`),
  };
}

function unwrapCampaign(input) {
  if (!input || typeof input !== "object") {
    fail("invalid-checkpoint", "campaign must be an object");
  }
  if (input.campaign && typeof input.campaign === "object") {
    return input.campaign;
  }
  return input;
}

function findStage(level, stages = STAGES) {
  if (!Number.isInteger(level)) return null;
  return stages.find((entry) => entry.level === level) ?? null;
}

function contentHash(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function stageContentRevision(stage) {
  const encounter = ENCOUNTERS.find((entry) => entry.level === stage.level) ?? null;
  return contentHash(JSON.stringify({
    cells: stage.cells,
    encounter: encounter === null
      ? null
      : {
          revision: encounter.revision,
          maxActive: encounter.maxActive,
          spawnInterval: encounter.spawnInterval,
          roster: encounter.roster,
          carriers: encounter.carriers,
        },
  }));
}

function captureEntitySource(slice, entity, allowLostEnemy) {
  if (entity === null || entity === undefined) return null;
  if (entity === slice.player) return { kind: "player" };
  if (slice.enemies.includes(entity)) {
    return { kind: "enemy", id: entity.id };
  }
  const tankIndex = slice.tanks.indexOf(entity);
  if (tankIndex >= 0) {
    return { kind: "tank", index: tankIndex };
  }
  if (entity.alive === false || entity.active === false) {
    if (allowLostEnemy && entity.faction === "enemy" && isNonEmptyString(entity.id)) {
      return { kind: "lost-enemy", id: entity.id, faction: "enemy" };
    }
    return null;
  }
  fail("unsupported-reference", "entity source is not owned by the live campaign slice");
}

function captureMissileTarget(slice, target) {
  if (target === null || target === undefined) return null;
  if (target === slice.player) return { kind: "player" };
  if (slice.enemies.includes(target)) {
    return { kind: "enemy", id: target.id };
  }
  const tankIndex = slice.tanks.indexOf(target);
  if (tankIndex >= 0) {
    return { kind: "tank", index: tankIndex };
  }
  if (target.active === false || target.alive === false) {
    return { kind: "lost", id: isNonEmptyString(target.id) ? target.id : null };
  }
  fail("unsupported-reference", "missile target is not owned by the live campaign slice");
}

function captureWallChanges(stage) {
  const changes = {};
  for (const [key, wall] of stage.walls.entries()) {
    const rules = TILE_RULES[wall.element];
    if (!rules) continue;
    const missileHits = wall.missileHits ?? 0;
    if (wall.alive !== true || wall.health !== rules.health || missileHits !== 0) {
      changes[key] = {
        alive: wall.alive,
        health: cleanNumber(wall.health),
        missileHits,
      };
    }
  }
  return changes;
}

function captureFortify(slice) {
  const fortify = slice.fortify;
  if (!fortify) return null;
  return {
    timer: cleanNumber(fortify.timer),
    cells: [...fortify.cells],
    steel: fortify.cells.filter((key) => slice.stage.walls.get(key).element === "steel"),
  };
}

function captureBomberPassEntry(slice, entry) {
  const pass = entry.pass;
  const boundRng = getBomberPassRng(pass);
  let rng;
  if (boundRng === slice.enemyRng) {
    rng = { mode: "shared-slice" };
  } else if (boundRng !== null) {
    const seededState = getSeededRngState(boundRng);
    if (seededState === null) {
      fail("unsupported-rng", `cannot capture bomber pass ${entry.id} with opaque custom RNG`);
    }
    rng = { mode: "seeded", state: seededState };
  } else if (isUint32(pass.rngState)) {
    rng = { mode: "pass-seeded", state: pass.rngState };
  } else {
    fail("unsupported-rng", `cannot capture bomber pass ${entry.id} without deterministic RNG`);
  }

  return {
    id: entry.id,
    rng,
    pass: {
      time: cleanNumber(pass.time),
      bounds: {
        minX: cleanNumber(pass.bounds.minX),
        maxX: cleanNumber(pass.bounds.maxX),
        minZ: cleanNumber(pass.bounds.minZ),
        maxZ: cleanNumber(pass.bounds.maxZ),
      },
      bomber: {
        active: pass.bomber.active,
        side: pass.bomber.side,
        position: cloneVec3(pass.bomber.position),
        direction: cloneVec3(pass.bomber.direction),
        yaw: cleanNumber(pass.bomber.yaw),
        speed: cleanNumber(pass.bomber.speed),
        altitude: cleanNumber(pass.bomber.altitude),
        bombSpawnOffsetY: cleanNumber(pass.bomber.bombSpawnOffsetY),
        bombInterval: cleanNumber(pass.bomber.bombInterval),
        bombTimer: cleanNumber(pass.bomber.bombTimer),
        bombingActive: pass.bomber.bombingActive,
        extensionDistance: cleanNumber(pass.bomber.extensionDistance),
      },
      bombConfig: {
        fallTime: cleanNumber(pass.bombConfig.fallTime),
        targetHeight: cleanNumber(pass.bombConfig.targetHeight),
        explosionRadius: cleanNumber(pass.bombConfig.explosionRadius),
        damage: cleanNumber(pass.bombConfig.damage),
        spinSpeed: cleanNumber(pass.bombConfig.spinSpeed),
        cleanupDuration: cleanNumber(pass.bombConfig.cleanupDuration),
      },
      bombs: pass.bombs.map((bomb) => ({
        id: bomb.id,
        position: cloneVec3(bomb.position),
        startPosition: cloneVec3(bomb.startPosition),
        targetPosition: cloneVec3(bomb.targetPosition),
        startHeight: cleanNumber(bomb.startHeight),
        targetHeight: cleanNumber(bomb.targetHeight),
        fallTime: cleanNumber(bomb.fallTime),
        timer: cleanNumber(bomb.timer),
        driftOffset: cloneVec3(bomb.driftOffset),
        driftSpeed: cloneVec3(bomb.driftSpeed),
        rotationZ: cleanNumber(bomb.rotationZ),
        spinSpeed: cleanNumber(bomb.spinSpeed),
        explosionRadius: cleanNumber(bomb.explosionRadius),
        damage: cleanNumber(bomb.damage),
        droppedAt: cleanNumber(bomb.droppedAt),
      })),
      explosions: pass.explosions.map((explosion) => ({
        id: explosion.id,
        bombId: explosion.bombId,
        position: cloneVec3(explosion.position),
        age: cleanNumber(explosion.age),
        duration: cleanNumber(explosion.duration),
        maxRadius: cleanNumber(explosion.maxRadius),
        radius: cleanNumber(explosion.radius),
        emissionEnergy: cleanNumber(explosion.emissionEnergy),
        lightEnergy: cleanNumber(explosion.lightEnergy),
        lightRange: cleanNumber(explosion.lightRange),
        explodedAt: cleanNumber(explosion.explodedAt),
        hitTargetIds: explosion.hitTargetIds.map((id) => id ?? null),
      })),
      nextBombId: pass.nextBombId,
      nextExplosionId: pass.nextExplosionId,
      counters: {
        bombsDropped: pass.counters.bombsDropped,
        bombsExploded: pass.counters.bombsExploded,
        explosionsCleaned: pass.counters.explosionsCleaned,
        hits: pass.counters.hits,
        totalDamage: cleanNumber(pass.counters.totalDamage),
        targetsDestroyed: pass.counters.targetsDestroyed,
        peakFallingBombs: pass.counters.peakFallingBombs,
        peakActiveBombs: pass.counters.peakActiveBombs,
      },
    },
  };
}

export function captureCampaignSnapshot(input) {
  const raw = unwrapCampaign(input);
  const state = raw.state;
  const slice = raw.slice;
  if (!state || typeof state !== "object") {
    fail("invalid-checkpoint", "campaign state is missing");
  }
  if (!VALID_CHECKPOINT_SCREENS.has(state.screen)) {
    fail("invalid-checkpoint", `screen ${state.screen} is not a saveable checkpoint`);
  }
  if (state.screen === SCREENS.levelComplete && raw.level >= STAGES.length) {
    fail("invalid-checkpoint", "final stage level-complete is not a saveable checkpoint");
  }
  if (!slice || typeof slice !== "object" || !slice.stage || !slice.wave) {
    fail("invalid-checkpoint", "campaign has no live stage slice to capture");
  }
  if (state.screen === SCREENS.levelComplete && slice.outcome !== "level-complete") {
    fail("invalid-checkpoint", "level-complete screen requires level-complete outcome");
  }
  if (state.screen !== SCREENS.levelComplete && slice.outcome !== null) {
    fail("invalid-checkpoint", `cannot capture screen ${state.screen} with outcome ${slice.outcome}`);
  }
  if (slice.stage.level !== raw.level || state.level !== raw.level) {
    fail("invalid-checkpoint", "campaign and slice stage levels do not match");
  }
  const rngState = getSeededRngState(slice.enemyRng);
  if (rngState === null) {
    fail("unsupported-rng", "cannot capture campaign with opaque custom RNG");
  }

  const counters = {};
  for (const key of COUNTER_KEYS) {
    counters[key] = slice.counters[key];
  }

  let missileWarning = null;
  if (slice.missileWarning !== null) {
    const warning = slice.missileWarning;
    let enemyRef;
    if (slice.enemies.includes(warning.enemy)) {
      enemyRef = { kind: "enemy", id: warning.enemy.id };
    } else if (warning.enemy && warning.enemy.alive === false && isNonEmptyString(warning.enemy.id)) {
      enemyRef = {
        kind: "lost-enemy",
        id: warning.enemy.id,
        x: cleanNumber(warning.enemy.x),
        y: cleanNumber(warning.enemy.y),
      };
    } else {
      fail("unsupported-reference", "missileWarning enemy is not a valid campaign reference");
    }
    missileWarning = {
      enemy: enemyRef,
      remaining: cleanNumber(warning.remaining),
      duration: cleanNumber(warning.duration),
    };
  }

  const authoredStage = findStage(slice.stage.level);

  return {
    version: SNAPSHOT_VERSION,
    screen: state.screen,
    level: raw.level,
    maxEnemies: raw.maxEnemies,
    stats: {
      score: cleanNumber(state.stats.score),
      tanksDestroyed: state.stats.tanksDestroyed,
      timeSeconds: cleanNumber(state.stats.timeSeconds),
      stageScore: cleanNumber(state.stats.stageScore),
      stars: state.stats.stars,
      bonuses: { ...state.stats.bonuses },
    },
    bonusBanner: raw.bonusBanner === null
      ? null
      : {
          text: raw.bonusBanner.text,
          timer: cleanNumber(raw.bonusBanner.timer),
        },
    slice: {
      time: cleanNumber(slice.time),
      outcome: slice.outcome,
      eagleThreatAt: slice.eagleThreatAt === null || slice.eagleThreatAt === undefined
        ? null
        : cleanNumber(slice.eagleThreatAt),
      ...(huntGoalCurrent(slice)
        ? { huntGoal: { column: slice.huntGoal.column, row: slice.huntGoal.row, builtAt: cleanNumber(slice.huntGoal.builtAt) } }
        : {}),
      score: cleanNumber(slice.score),
      lives: slice.lives,
      entry: {
        score: cleanNumber(slice.entry.score),
        abilityCharges: { ...slice.entry.abilityCharges },
      },
      chain: {
        multiplier: slice.chain.multiplier,
        lastKillAt: slice.chain.lastKillAt,
      },
      tally: {
        kills: { ...slice.tally.kills },
        chainBonus: slice.tally.chainBonus,
        bestChain: slice.tally.bestChain,
      },
      livesLost: slice.livesLost,
      clearTime: slice.clearTime,
      playerSpeed: cleanNumber(slice.playerSpeed),
      shotSpeed: cleanNumber(slice.shotSpeed),
      shotDamage: cleanNumber(slice.shotDamage),
      fireRate: cleanNumber(slice.fireRate),
      fireCooldown: cleanNumber(slice.fireCooldown),
      bounds: {
        x: cleanNumber(slice.bounds.x),
        y: cleanNumber(slice.bounds.y),
        w: cleanNumber(slice.bounds.w),
        h: cleanNumber(slice.bounds.h),
      },
      rng: {
        type: "mulberry32",
        state: rngState,
      },
      stage: {
        level: slice.stage.level,
        table: slice.stage.table,
        revision: authoredStage === null ? undefined : stageContentRevision(authoredStage),
        wallChanges: captureWallChanges(slice.stage),
      },
      player: {
        x: cleanNumber(slice.player.x),
        y: cleanNumber(slice.player.y),
        direction: slice.player.direction,
        health: cleanNumber(slice.player.health),
        damage: cleanNumber(slice.player.damage),
        faction: slice.player.faction,
        width: cleanNumber(slice.player.width),
        depth: cleanNumber(slice.player.depth),
        active: slice.player.active,
        invincible: cleanNumber(slice.player.invincible),
        invincibleSource: slice.player.invincibleSource,
        rapidFire: slice.player.rapidFire,
        savedFireCooldown: cleanNumber(slice.player.savedFireCooldown),
      },
      wave: {
        remaining: slice.wave.remaining,
        active: slice.wave.active,
        timer: cleanNumber(slice.wave.timer),
        maxActive: slice.wave.maxActive,
        interval: cleanNumber(slice.wave.interval),
        clearRadius: cleanNumber(slice.wave.clearRadius),
        respawnDelay: cleanNumber(slice.wave.respawnDelay),
        completeDelay: cleanNumber(slice.wave.completeDelay),
        spawns: slice.wave.spawns.map((point) => ({
          x: cleanNumber(point.x),
          y: cleanNumber(point.y),
          column: point.column ?? null,
          row: point.row ?? null,
        })),
        playerSpawn: slice.wave.playerSpawn === null
          ? null
          : {
              x: cleanNumber(slice.wave.playerSpawn.x),
              y: cleanNumber(slice.wave.playerSpawn.y),
            },
        respawnTimer: slice.wave.respawnTimer === null ? null : cleanNumber(slice.wave.respawnTimer),
        completeTimer: slice.wave.completeTimer === null ? null : cleanNumber(slice.wave.completeTimer),
        raidCap: slice.wave.raidCap ?? defaultRaidCap(slice.stage.level),
        encounter: slice.wave.encounter == null
          ? null
          : { level: slice.wave.encounter.level, revision: slice.wave.encounter.revision },
        ...(slice.wave.bossIncoming === undefined
          ? {}
          : { bossIncoming: cleanNumber(slice.wave.bossIncoming) }),
      },
      abilityCharges: {
        missileStrike: slice.abilityCharges.missileStrike,
        airSupport: slice.abilityCharges.airSupport,
      },
      heavyShell: slice.heavyShell ?? 0,
      eagleWard: slice.eagleWard === true,
      fortify: captureFortify(slice),
      tanks: slice.tanks.map((tank) => ({
        x: cleanNumber(tank.x),
        y: cleanNumber(tank.y),
        width: cleanNumber(tank.width),
        depth: cleanNumber(tank.depth),
        health: cleanNumber(tank.health),
        faction: tank.faction ?? "enemy",
        name: tank.name ?? null,
        active: tank.active !== false,
      })),
      enemies: slice.enemies.map((enemy) => {
        if (enemy.target !== null && enemy.target !== slice.player) {
          fail("unsupported-reference", `enemy ${enemy.id} target is not owned by the live campaign slice`);
        }
        const captured = {
          id: enemy.id,
          variant: enemy.variant,
          x: cleanNumber(enemy.x),
          y: cleanNumber(enemy.y),
          direction: {
            x: cleanNumber(enemy.direction.x),
            y: cleanNumber(enemy.direction.y),
          },
          speed: cleanNumber(enemy.speed),
          health: cleanNumber(enemy.health),
          maxHealth: cleanNumber(enemy.maxHealth),
          damage: cleanNumber(enemy.damage),
          fireRate: cleanNumber(enemy.fireRate),
          fireCooldown: cleanNumber(enemy.fireCooldown),
          thinkTime: cleanNumber(enemy.thinkTime),
          directionChangeTime: cleanNumber(enemy.directionChangeTime),
          frozen: enemy.frozen,
          frozenTimer: cleanNumber(enemy.frozenTimer),
          target: enemy.target === slice.player ? "player" : null,
          intent: enemy.intent ?? "roam",
          intentCell: enemy.intentCell ?? null,
          intentLane: enemy.intentLane ?? null,
          avoidCells: [...(enemy.avoidCells ?? [])].map(([cellKey, until]) => ({
            cell: cellKey,
            until: cleanNumber(until),
          })),
          alive: enemy.alive,
          active: enemy.active,
          faction: enemy.faction,
          fromWave: Boolean(enemy.fromWave),
          carrier: enemy.carrier ?? null,
        };
        if (enemy.variant === "boss") {
          captured.shotCount = enemy.shotCount;
          captured.missileCooldown = cleanNumber(enemy.missileCooldown);
          if (enemy.encounter !== undefined) {
            captured.encounter = enemy.encounter;
            captured.duel = {
              phase: enemy.duel.phase,
              pendingPhase: enemy.duel.pendingPhase,
              cycle: enemy.duel.cycle,
              ...(enemy.duel.entrance === undefined
                ? {}
                : { entrance: enemy.duel.entrance.map((point) => ({ x: cleanNumber(point.x), y: cleanNumber(point.y) })) }),
              ...(enemy.duel.finale === undefined ? {} : { finale: cleanNumber(enemy.duel.finale) }),
              ...(enemy.duel.escorts === undefined ? {} : { escorts: [...enemy.duel.escorts] }),
            };
          }
        }
        if (enemy.escort === true) captured.escort = true;
        if (enemy.attack !== null && enemy.attack !== undefined) {
          captured.attack = {
            kind: enemy.attack.kind,
            stage: enemy.attack.stage,
            remaining: cleanNumber(enemy.attack.remaining),
            duration: cleanNumber(enemy.attack.duration),
            aim: enemy.attack.aim === null
              ? null
              : {
                  column: enemy.attack.aim.column,
                  row: enemy.attack.aim.row,
                  x: cleanNumber(enemy.attack.aim.x),
                  y: cleanNumber(enemy.attack.aim.y),
                },
            direction: enemy.attack.direction === null
              ? null
              : {
                  x: cleanNumber(enemy.attack.direction.x),
                  y: cleanNumber(enemy.attack.direction.y),
                },
          };
          if (enemy.attack.shots !== undefined) {
            captured.attack.shots = enemy.attack.shots.map((shot) => cleanNumber(shot));
          }
          if (enemy.attack.lane !== undefined) captured.attack.lane = enemy.attack.lane;
          if (enemy.attack.phase !== undefined) captured.attack.phase = enemy.attack.phase;
          if (enemy.attack.delayed !== undefined) captured.attack.delayed = enemy.attack.delayed;
        }
        return captured;
      }),
      shots: slice.shots.map((shot) => {
        const captured = {
          id: shot.id,
          x: cleanNumber(shot.x),
          y: cleanNumber(shot.y),
          dx: cleanNumber(shot.dx),
          dy: cleanNumber(shot.dy),
          direction: typeof shot.direction === "string"
            ? shot.direction
            : { x: cleanNumber(shot.direction.x), y: cleanNumber(shot.direction.y) },
          speed: cleanNumber(shot.speed),
          damage: cleanNumber(shot.damage),
          lifetime: cleanNumber(shot.lifetime),
          source: captureEntitySource(slice, shot.source, false),
          faction: shot.faction ?? null,
          enemy: shot.enemy ?? null,
        };
        if (shot.enemyDamage !== undefined) {
          captured.enemyDamage = cleanNumber(shot.enemyDamage);
        }
        if (shot.special !== undefined && shot.special !== null) {
          captured.special = shot.special;
        }
        return captured;
      }),
      missiles: slice.missiles.map((missile) => ({
        id: missile.id,
        x: cleanNumber(missile.x),
        y: cleanNumber(missile.y),
        altitude: cleanNumber(missile.altitude),
        dx: cleanNumber(missile.dx),
        dy: cleanNumber(missile.dy),
        dAltitude: cleanNumber(missile.dAltitude),
        speed: cleanNumber(missile.speed),
        damage: cleanNumber(missile.damage),
        lifetime: cleanNumber(missile.lifetime),
        initialHeight: cleanNumber(missile.initialHeight),
        turnRate: cleanNumber(missile.turnRate),
        collisionRadius: cleanNumber(missile.collisionRadius),
        explosionRadius: cleanNumber(missile.explosionRadius),
        phase: missile.phase,
        target: captureMissileTarget(slice, missile.target),
        source: captureEntitySource(slice, missile.source, true),
        targetLost: missile.targetLost,
        age: cleanNumber(missile.age),
        guidance: missile.guidance === null
          ? null
          : {
              turnRate: cleanNumber(missile.guidance.turnRate),
              window: cleanNumber(missile.guidance.window),
            },
      })),
      effects: slice.effects.map((effect) => {
        if (effect.type === "enemy-explosion") {
          return {
            id: effect.id,
            type: effect.type,
            enemy: effect.enemy,
            x: cleanNumber(effect.x),
            y: cleanNumber(effect.y),
            age: cleanNumber(effect.age),
            lifetime: cleanNumber(effect.lifetime),
          };
        }
        return {
          id: effect.id,
          type: effect.type,
          missile: effect.missile,
          cause: effect.cause,
          x: cleanNumber(effect.x),
          y: cleanNumber(effect.y),
          altitude: cleanNumber(effect.altitude),
          radius: cleanNumber(effect.radius),
          age: cleanNumber(effect.age),
          lifetime: cleanNumber(effect.lifetime),
        };
      }),
      bonuses: slice.bonuses.map((bonus) => ({
        id: bonus.id,
        x: cleanNumber(bonus.x),
        y: cleanNumber(bonus.y),
        type: bonus.type,
        lifetime: cleanNumber(bonus.lifetime),
        collected: Boolean(bonus.collected),
        age: cleanNumber(bonus.age ?? 0),
        spin: cleanNumber(bonus.spin ?? 0),
        bob: cleanNumber(bonus.bob ?? 0),
        visible: bonus.visible !== false,
      })),
      activeBonuses: slice.activeBonuses.map((entry) => {
        if (entry.type === "freeze-enemies") {
          return {
            type: entry.type,
            timer: cleanNumber(entry.timer),
            targets: [...entry.targets],
          };
        }
        return {
          type: entry.type,
          timer: cleanNumber(entry.timer),
        };
      }),
      pendingBursts: slice.pendingBursts.map((burst) => ({
        due: cleanNumber(burst.due),
      })),
      missileStrike: slice.missileStrike === null
        ? null
        : {
            timer: cleanNumber(slice.missileStrike.timer),
            launched: slice.missileStrike.launched,
            max: slice.missileStrike.max,
          },
      missileWarning,
      bomberPasses: slice.bomberPasses.map((entry) => captureBomberPassEntry(slice, entry)),
      counters,
    },
  };
}

function restoreHuntGoal(raw) {
  assertPlainObject(raw, "slice.huntGoal");
  const column = assertNonNegativeInt(raw.column, "slice.huntGoal.column");
  const row = assertNonNegativeInt(raw.row, "slice.huntGoal.row");
  if (column >= GRID.columns || row >= GRID.rows) {
    fail("invalid-stage", `slice.huntGoal is off the board: ${column},${row}`);
  }
  return { column, row, builtAt: assertNonNegative(raw.builtAt, "slice.huntGoal.builtAt") };
}

function restoreStage(stageData, expectedLevel, authored, fortify) {
  assertPlainObject(stageData, "slice.stage");
  if (stageData.level !== expectedLevel) {
    fail("invalid-stage", "slice.stage.level does not match snapshot.level");
  }
  if (typeof stageData.table !== "string") {
    fail("invalid-stage", "slice.stage.table must be a string");
  }
  if (stageData.table !== authored.table) {
    return { stale: "table" };
  }
  if (stageData.revision !== undefined) {
    const revision = assertNonNegativeInt(stageData.revision, "slice.stage.revision");
    if (revision !== stageContentRevision(authored)) {
      return { stale: "revision" };
    }
  }
  assertPlainObject(stageData.wallChanges, "slice.stage.wallChanges");

  const rebuilt = buildStageState(authored);
  if (fortify !== null) {
    if (fortify.cells.some((key) => rebuilt.walls.get(key)?.element !== "brick")) {
      return { stale: "wall-key" };
    }
    for (const key of fortify.steel) setWallKind(rebuilt.walls.get(key), "steel");
  }
  for (const key of Object.keys(stageData.wallChanges)) {
    if (!CELL_KEY_PATTERN.test(key)) {
      fail("invalid-wall-key", `malformed wall cell key: ${key}`);
    }
    const wall = rebuilt.walls.get(key);
    if (!wall) {
      return { stale: "wall-key" };
    }
    const change = stageData.wallChanges[key];
    assertPlainObject(change, `slice.stage.wallChanges[${key}]`);
    const alive = assertBoolean(change.alive, `slice.stage.wallChanges[${key}].alive`);
    const health = assertFinite(change.health, `slice.stage.wallChanges[${key}].health`);
    const missileHits = assertNonNegativeInt(change.missileHits, `slice.stage.wallChanges[${key}].missileHits`);
    const rules = TILE_RULES[wall.element];
    if (
      (wall.element === "eagle" && !alive)
      || (wall.element === "water" && (!alive || missileHits !== 0))
      || (!rules.destructible && health !== rules.health)
      || (alive && (health <= 0 || health > rules.health))
      || (!alive && health > rules.health)
      || (wall.element === "steel" && missileHits > 1)
      || (wall.element !== "steel" && missileHits !== 0)
    ) {
      return { stale: "wall-state" };
    }
    wall.alive = alive;
    wall.health = health;
    wall.missileHits = missileHits;
  }
  return { stage: rebuilt };
}

function restoreFortify(raw) {
  if (raw === undefined || raw === null) return SNAPSHOT_V1_DEFAULTS.fortify;
  assertPlainObject(raw, "slice.fortify");
  const keys = (value, path) => {
    if (!Array.isArray(value)) fail("invalid-shape", `${path} must be an array`);
    return value.map((key, index) => assertNonEmptyString(key, `${path}[${index}]`));
  };
  const cells = keys(raw.cells, "slice.fortify.cells");
  const steel = keys(raw.steel, "slice.fortify.steel");
  if (steel.some((key) => !cells.includes(key))) {
    fail("invalid-shape", "slice.fortify.steel must be a subset of slice.fortify.cells");
  }
  return { timer: assertNonNegative(raw.timer, "slice.fortify.timer"), cells, steel };
}

function restoreAbilityCharges(raw) {
  if (raw === undefined) {
    return { ...SNAPSHOT_V1_DEFAULTS.abilityCharges };
  }
  assertPlainObject(raw, "slice.abilityCharges");
  const result = {};
  for (const key of ["missileStrike", "airSupport"]) {
    const count = raw[key];
    if (!Number.isInteger(count) || count < 0 || count > ABILITY.maxCharges) {
      fail("invalid-ability-charges", `slice.abilityCharges.${key} must be an integer in 0..${ABILITY.maxCharges}`);
    }
    result[key] = count;
  }
  return result;
}

function restorePlayer(raw) {
  assertPlainObject(raw, "slice.player");
  if (typeof raw.direction !== "string" || !DIRECTIONS[raw.direction]) {
    fail("invalid-player", `unknown player direction: ${raw.direction}`);
  }
  if (raw.faction !== "player") {
    fail("invalid-player", "slice.player.faction must be player");
  }
  const active = assertBoolean(raw.active, "slice.player.active");
  const health = assertFinite(raw.health, "slice.player.health");
  const invincible = assertNonNegative(raw.invincible, "slice.player.invincible");
  const invincibleSource = raw.invincibleSource;
  if (invincibleSource !== null && !VALID_INVINCIBLE_SOURCES.has(invincibleSource)) {
    fail("invalid-player", `invalid player invincibleSource: ${invincibleSource}`);
  }
  if (invincible > 0 && invincibleSource === null) {
    fail("invalid-player", "player with positive invincible timer must have invincibleSource");
  }
  if (invincible === 0 && invincibleSource !== null) {
    fail("invalid-player", "player with zero invincible timer must have null invincibleSource");
  }
  const rapidFire = assertBoolean(raw.rapidFire, "slice.player.rapidFire");
  if (active && health <= 0) {
    fail("invalid-player", "active player must have positive health");
  }
  if (!active && (invincible > 0 || invincibleSource !== null || rapidFire)) {
    fail("invalid-player", "inactive player cannot hold invincibility or rapidFire");
  }
  return {
    x: assertFinite(raw.x, "slice.player.x"),
    y: assertFinite(raw.y, "slice.player.y"),
    direction: raw.direction,
    health,
    damage: assertPositive(raw.damage, "slice.player.damage"),
    faction: "player",
    width: assertPositive(raw.width, "slice.player.width"),
    depth: assertPositive(raw.depth, "slice.player.depth"),
    active,
    invincible,
    invincibleSource,
    rapidFire,
    savedFireCooldown: assertNonNegative(raw.savedFireCooldown, "slice.player.savedFireCooldown"),
  };
}

function restoreWave(raw, screen, player, expectedLevel) {
  assertPlainObject(raw, "slice.wave");
  if (!Array.isArray(raw.spawns)) {
    fail("invalid-shape", "slice.wave.spawns must be an array");
  }
  const spawns = raw.spawns.map((point, index) => {
    const path = `slice.wave.spawns[${index}]`;
    assertPlainObject(point, path);
    const column = point.column === null ? null : assertNonNegativeInt(point.column, `${path}.column`);
    const row = point.row === null ? null : assertNonNegativeInt(point.row, `${path}.row`);
    return {
      x: assertFinite(point.x, `${path}.x`),
      y: assertFinite(point.y, `${path}.y`),
      column,
      row,
    };
  });
  let playerSpawn = null;
  if (raw.playerSpawn !== null) {
    assertPlainObject(raw.playerSpawn, "slice.wave.playerSpawn");
    playerSpawn = {
      x: assertFinite(raw.playerSpawn.x, "slice.wave.playerSpawn.x"),
      y: assertFinite(raw.playerSpawn.y, "slice.wave.playerSpawn.y"),
    };
  }
  const respawnTimer = raw.respawnTimer === null
    ? null
    : assertPositive(raw.respawnTimer, "slice.wave.respawnTimer");
  const completeTimer = raw.completeTimer === null
    ? null
    : assertPositive(raw.completeTimer, "slice.wave.completeTimer");

  if (player.active && respawnTimer !== null) {
    fail("invalid-wave", "active player cannot have a pending respawnTimer");
  }
  if (!player.active && respawnTimer === null) {
    fail("invalid-wave", "inactive player in a live checkpoint must have respawnTimer");
  }
  if (!player.active && playerSpawn === null) {
    fail("invalid-wave", "inactive player requires a playerSpawn");
  }
  if (screen === SCREENS.levelComplete && completeTimer !== null) {
    fail("invalid-wave", "level-complete checkpoint cannot have a pending completeTimer");
  }

  let encounter = null;
  let stale = null;
  if (raw.encounter !== null && raw.encounter !== undefined) {
    assertPlainObject(raw.encounter, "slice.wave.encounter");
    const encounterLevel = assertPositiveInt(raw.encounter.level, "slice.wave.encounter.level");
    const revision = assertPositiveInt(raw.encounter.revision, "slice.wave.encounter.revision");
    encounter = ENCOUNTERS.find((entry) => entry.level === encounterLevel) ?? null;
    if (encounterLevel !== expectedLevel) {
      fail("invalid-wave", `slice.wave.encounter level ${encounterLevel} does not belong to stage ${expectedLevel}`);
    }
    if (encounter === null || encounter.revision !== revision) {
      stale = "encounter";
    }
  }
  const remaining = assertNonNegativeInt(raw.remaining, "slice.wave.remaining");
  if (encounter !== null && remaining > encounter.roster.length) {
    stale = "roster";
  }
  if (stale !== null) {
    return { stale };
  }

  return {
    wave: {
      remaining,
      active: assertNonNegativeInt(raw.active, "slice.wave.active"),
      timer: assertFinite(raw.timer, "slice.wave.timer"),
      maxActive: assertPositiveInt(raw.maxActive, "slice.wave.maxActive"),
      interval: assertPositive(raw.interval, "slice.wave.interval"),
      clearRadius: assertNonNegative(raw.clearRadius, "slice.wave.clearRadius"),
      respawnDelay: assertPositive(raw.respawnDelay, "slice.wave.respawnDelay"),
      completeDelay: assertPositive(raw.completeDelay, "slice.wave.completeDelay"),
      spawns,
      playerSpawn,
      respawnTimer,
      completeTimer,
      raidCap: raw.raidCap === undefined
        ? defaultRaidCap(expectedLevel)
        : assertNonNegativeInt(raw.raidCap, "slice.wave.raidCap"),
      encounter,
      ...(raw.bossIncoming === undefined
        ? {}
        : { bossIncoming: assertNonNegative(raw.bossIncoming, "slice.wave.bossIncoming") }),
    },
  };
}

function restoreTanks(raw) {
  if (!Array.isArray(raw)) {
    fail("invalid-shape", "slice.tanks must be an array");
  }
  return raw.map((entry, index) => {
    const path = `slice.tanks[${index}]`;
    assertPlainObject(entry, path);
    const faction = assertNonEmptyString(entry.faction, `${path}.faction`);
    if (entry.name !== null && typeof entry.name !== "string") {
      fail("invalid-shape", `${path}.name must be a string or null`);
    }
    return createTankTarget({
      x: assertFinite(entry.x, `${path}.x`),
      y: assertFinite(entry.y, `${path}.y`),
      width: assertPositive(entry.width, `${path}.width`),
      depth: assertPositive(entry.depth, `${path}.depth`),
      health: assertFinite(entry.health, `${path}.health`),
      faction,
      name: entry.name,
      active: assertBoolean(entry.active, `${path}.active`),
    });
  });
}

function currentDuelHealth(entry, health, maxHealth) {
  const spec = entry.variant === "boss" ? BOSS_DUELS[entry.encounter] : undefined;
  if (spec === undefined || maxHealth !== SNAPSHOT_V1_DEFAULTS.duelMaxHealth[entry.encounter]) {
    return { health, maxHealth };
  }
  return { health: Math.round((health * spec.health) / maxHealth), maxHealth: spec.health };
}

function restoreEnemies(raw, player) {
  if (!Array.isArray(raw)) {
    fail("invalid-shape", "slice.enemies must be an array");
  }
  const enemies = [];
  const enemyById = new Map();
  let waveCount = 0;

  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    const path = `slice.enemies[${i}]`;
    assertPlainObject(entry, path);
    const id = assertNonEmptyString(entry.id, `${path}.id`);
    if (enemyById.has(id)) {
      fail("duplicate-id", `duplicate enemy id: ${id}`);
    }
    if (typeof entry.variant !== "string" || !ENEMY_VARIANTS[entry.variant]) {
      fail("invalid-enemy", `unknown enemy variant: ${entry.variant}`);
    }
    assertPlainObject(entry.direction, `${path}.direction`);
    const dirX = assertFinite(entry.direction.x, `${path}.direction.x`);
    const dirY = assertFinite(entry.direction.y, `${path}.direction.y`);
    if (Math.hypot(dirX, dirY) <= 0) {
      fail("invalid-enemy", `${path}.direction must be a non-zero vector`);
    }
    const alive = assertBoolean(entry.alive, `${path}.alive`);
    const active = assertBoolean(entry.active, `${path}.active`);
    if (alive !== active) {
      fail("invalid-enemy", `${path}.alive and active must match`);
    }
    const savedHealth = assertFinite(entry.health, `${path}.health`);
    const savedMaxHealth = assertPositive(entry.maxHealth, `${path}.maxHealth`);
    const { health, maxHealth } = currentDuelHealth(entry, savedHealth, savedMaxHealth);
    if (alive && health <= 0 && entry.duel?.finale === undefined) {
      fail("invalid-enemy", `${path} is alive with non-positive health`);
    }
    if (health > maxHealth) {
      fail("invalid-enemy", `${path}.health cannot exceed maxHealth`);
    }
    if (!alive && health > 0) {
      fail("invalid-enemy", `${path} is dead with positive health`);
    }
    const frozen = assertBoolean(entry.frozen, `${path}.frozen`);
    const frozenTimer = assertFinite(entry.frozenTimer, `${path}.frozenTimer`);
    if (frozen && frozenTimer <= 0) {
      fail("invalid-enemy", `${path} is frozen with non-positive frozenTimer`);
    }
    if (entry.target !== null && entry.target !== "player") {
      fail("invalid-reference", `${path}.target must be null or "player"`);
    }
    if (entry.faction !== "enemy") {
      fail("invalid-enemy", `${path}.faction must be enemy`);
    }
    const fromWave = assertBoolean(entry.fromWave, `${path}.fromWave`);
    if (fromWave) waveCount += 1;
    const carrier = RENAMED_PICKUPS[entry.carrier] ?? entry.carrier ?? null;
    if (carrier !== null && !VALID_CARRIERS.has(carrier)) {
      fail("invalid-enemy", `${path}.carrier is not a known pickup: ${carrier}`);
    }
    let intent = INTENT_FALLBACK[entry.variant] ?? "roam";
    if (entry.intent !== undefined) {
      if (typeof entry.intent !== "string" || !ENEMY_INTENTS.includes(entry.intent)) {
        fail("invalid-enemy", `${path}.intent is not a known intent: ${entry.intent}`);
      }
      intent = entry.intent;
    }
    let intentCell = null;
    if (entry.intentCell !== undefined && entry.intentCell !== null) {
      if (typeof entry.intentCell !== "string" || !CELL_KEY_PATTERN.test(entry.intentCell)) {
        fail("invalid-enemy", `${path}.intentCell is not a grid cell: ${entry.intentCell}`);
      }
      const [ic, ir] = entry.intentCell.split(",").map(Number);
      if (ic >= GRID.columns || ir >= GRID.rows) {
        fail("invalid-enemy", `${path}.intentCell is off the board: ${entry.intentCell}`);
      }
      intentCell = entry.intentCell;
    }
    let intentLane = null;
    if (entry.intentLane !== undefined && entry.intentLane !== null) {
      intentLane = assertFinite(entry.intentLane, `${path}.intentLane`);
    }
    const avoidCells = new Map();
    if (entry.avoidCells !== undefined) {
      if (!Array.isArray(entry.avoidCells)) {
        fail("invalid-enemy", `${path}.avoidCells must be an array`);
      }
      for (const [avoidIndex, avoid] of entry.avoidCells.entries()) {
        assertPlainObject(avoid, `${path}.avoidCells[${avoidIndex}]`);
        if (typeof avoid.cell !== "string" || !CELL_KEY_PATTERN.test(avoid.cell)) {
          fail("invalid-enemy", `${path}.avoidCells[${avoidIndex}].cell is not a grid cell: ${avoid.cell}`);
        }
        const [ac, ar] = avoid.cell.split(",").map(Number);
        if (ac >= GRID.columns || ar >= GRID.rows) {
          fail("invalid-enemy", `${path}.avoidCells[${avoidIndex}].cell is off the board: ${avoid.cell}`);
        }
        avoidCells.set(avoid.cell, assertFinite(avoid.until, `${path}.avoidCells[${avoidIndex}].until`));
      }
    }

    const enemy = {
      id,
      variant: entry.variant,
      x: assertFinite(entry.x, `${path}.x`),
      y: assertFinite(entry.y, `${path}.y`),
      direction: { x: dirX, y: dirY },
      speed: assertPositive(entry.speed, `${path}.speed`),
      health,
      maxHealth,
      damage: assertPositive(entry.damage, `${path}.damage`),
      fireRate: assertPositive(entry.fireRate, `${path}.fireRate`),
      fireCooldown: assertFinite(entry.fireCooldown, `${path}.fireCooldown`),
      thinkTime: assertNonNegative(entry.thinkTime, `${path}.thinkTime`),
      directionChangeTime: assertNonNegative(entry.directionChangeTime, `${path}.directionChangeTime`),
      frozen,
      frozenTimer,
      target: entry.target === "player" ? player : null,
      intent,
      intentCell,
      intentLane,
      avoidCells,
      alive,
      active,
      faction: "enemy",
      carrier,
      takeDamage: null,
      attack: null,
    };
    if (fromWave) enemy.fromWave = true;
    if (entry.variant === "boss") {
      enemy.shotCount = assertNonNegativeInt(entry.shotCount, `${path}.shotCount`);
      enemy.missileCooldown = assertFinite(entry.missileCooldown, `${path}.missileCooldown`);
      if (entry.encounter !== undefined && entry.encounter !== null) {
        if (typeof entry.encounter !== "string" || !BOSS_DUELS[entry.encounter]) {
          fail("invalid-enemy", `${path}.encounter is not an authored duel: ${entry.encounter}`);
        }
        assertPlainObject(entry.duel, `${path}.duel`);
        const spec = BOSS_DUELS[entry.encounter];
        const phase = assertNonNegativeInt(entry.duel.phase, `${path}.duel.phase`);
        if (phase >= spec.phases.length) {
          fail("invalid-enemy", `${path}.duel.phase is out of range for ${entry.encounter}`);
        }
        let pendingPhase = null;
        if (entry.duel.pendingPhase !== null && entry.duel.pendingPhase !== undefined) {
          pendingPhase = assertNonNegativeInt(entry.duel.pendingPhase, `${path}.duel.pendingPhase`);
          if (pendingPhase <= phase || pendingPhase >= spec.phases.length) {
            fail("invalid-enemy", `${path}.duel.pendingPhase is invalid: ${pendingPhase}`);
          }
        }
        enemy.encounter = entry.encounter;
        enemy.duel = {
          encounter: entry.encounter,
          phase,
          pendingPhase,
          cycle: assertNonNegativeInt(entry.duel.cycle, `${path}.duel.cycle`),
          ...restoreDuelStaging(entry.duel, `${path}.duel`),
        };
      } else if (entry.duel !== undefined && entry.duel !== null) {
        fail("invalid-enemy", `${path}.duel without an encounter`);
      }
    } else if (entry.shotCount !== undefined || entry.missileCooldown !== undefined) {
      fail("invalid-enemy", `${path} non-boss enemy cannot carry boss missile fields`);
    } else if (entry.encounter !== undefined || entry.duel !== undefined) {
      fail("invalid-enemy", `${path} non-boss enemy cannot carry duel fields`);
    }
    if (entry.escort !== undefined && assertBoolean(entry.escort, `${path}.escort`)) enemy.escort = true;
    enemy.attack = restoreSpecialAttack(entry, path);
    attachEnemyTakeDamage(enemy);
    enemies.push(enemy);
    enemyById.set(id, enemy);
  }

  return { enemies, enemyById, waveCount };
}

function restoreDuelStaging(raw, path) {
  const staging = {};
  if (raw.entrance !== undefined) {
    if (!Array.isArray(raw.entrance)) fail("invalid-shape", `${path}.entrance must be an array`);
    staging.entrance = raw.entrance.map((point, index) => {
      assertPlainObject(point, `${path}.entrance[${index}]`);
      return {
        x: assertFinite(point.x, `${path}.entrance[${index}].x`),
        y: assertFinite(point.y, `${path}.entrance[${index}].y`),
      };
    });
  }
  if (raw.finale !== undefined) staging.finale = assertNonNegative(raw.finale, `${path}.finale`);
  if (raw.escorts !== undefined) {
    if (!Array.isArray(raw.escorts) || raw.escorts.length === 0 || !raw.escorts.every((unit) => ENEMY_VARIANTS[unit])) {
      fail("invalid-enemy", `${path}.escorts must list enemy variants`);
    }
    staging.escorts = [...raw.escorts];
  }
  return staging;
}

function restoreSpecialAttack(entry, path) {
  if (entry.attack === undefined || entry.attack === null) return null;
  const duel = entry.variant === "boss" && BOSS_DUELS[entry.encounter] !== undefined;
  if (!duel && !SPECIAL_ATTACKS[entry.variant]) {
    fail("invalid-enemy", `${path}.attack on a non-specialist variant`);
  }
  const attackPath = `${path}.attack`;
  assertPlainObject(entry.attack, attackPath);
  const attack = entry.attack;
  if (duel) {
    if (!DUEL_ATTACK_KINDS.has(attack.kind)) {
      fail("invalid-enemy", `${attackPath}.kind is not a duel attack: ${attack.kind}`);
    }
    if (!VALID_DUEL_ATTACK_STAGES.has(attack.stage)) {
      fail("invalid-enemy", `${attackPath}.stage is invalid: ${attack.stage}`);
    }
  } else {
    if (attack.kind !== entry.variant) {
      fail("invalid-enemy", `${attackPath}.kind must match the variant`);
    }
    if (!VALID_ATTACK_STAGES.has(attack.stage)) {
      fail("invalid-enemy", `${attackPath}.stage is invalid: ${attack.stage}`);
    }
  }
  let aim = null;
  if (attack.aim !== null && attack.aim !== undefined) {
    assertPlainObject(attack.aim, `${attackPath}.aim`);
    aim = {
      column: assertNonNegativeInt(attack.aim.column, `${attackPath}.aim.column`),
      row: assertNonNegativeInt(attack.aim.row, `${attackPath}.aim.row`),
      x: assertFinite(attack.aim.x, `${attackPath}.aim.x`),
      y: assertFinite(attack.aim.y, `${attackPath}.aim.y`),
    };
  }
  let direction = null;
  if (attack.direction !== null && attack.direction !== undefined) {
    assertPlainObject(attack.direction, `${attackPath}.direction`);
    const dx = assertFinite(attack.direction.x, `${attackPath}.direction.x`);
    const dy = assertFinite(attack.direction.y, `${attackPath}.direction.y`);
    if (Math.hypot(dx, dy) <= 0) {
      fail("invalid-enemy", `${attackPath}.direction must be a non-zero vector`);
    }
    direction = { x: dx, y: dy };
  }
  const restored = {
    kind: attack.kind,
    stage: attack.stage,
    remaining: assertNonNegative(attack.remaining, `${attackPath}.remaining`),
    duration: assertPositive(attack.duration, `${attackPath}.duration`),
    aim,
    direction,
  };
  if (duel) {
    if (attack.shots !== undefined) {
      if (!Array.isArray(attack.shots)) {
        fail("invalid-shape", `${attackPath}.shots must be an array`);
      }
      restored.shots = attack.shots.map((shot, index) => assertNonNegative(shot, `${attackPath}.shots[${index}]`));
    }
    if (attack.lane !== undefined) restored.lane = assertBoolean(attack.lane, `${attackPath}.lane`);
    if (attack.phase !== undefined && attack.phase !== null) {
      restored.phase = assertNonNegativeInt(attack.phase, `${attackPath}.phase`);
    }
    if (attack.delayed !== undefined) restored.delayed = assertBoolean(attack.delayed, `${attackPath}.delayed`);
  }
  return restored;
}

function resolveEntityRef(ref, path, { player, enemyById, tanks, allowLostEnemy, allowLostTarget }) {
  if (ref === null) return null;
  assertPlainObject(ref, path, "invalid-reference");
  if (ref.kind === "player") return player;
  if (ref.kind === "enemy") {
    const id = assertNonEmptyString(ref.id, `${path}.id`, "invalid-reference");
    const found = enemyById.get(id);
    if (!found) {
      fail("invalid-reference", `${path} references missing enemy ${id}`);
    }
    return found;
  }
  if (ref.kind === "tank") {
    const index = assertNonNegativeInt(ref.index, `${path}.index`, "invalid-reference");
    if (index >= tanks.length) {
      fail("invalid-reference", `${path} references out-of-range tank ${index}`);
    }
    return tanks[index];
  }
  if (allowLostEnemy && ref.kind === "lost-enemy") {
    const id = assertNonEmptyString(ref.id, `${path}.id`, "invalid-reference");
    if (enemyById.has(id)) {
      fail("invalid-reference", `${path} lost-enemy ${id} conflicts with live enemy`);
    }
    if (ref.faction !== "enemy") {
      fail("invalid-reference", `${path}.faction must be enemy`);
    }
    return { id, faction: "enemy", alive: false, active: false };
  }
  if (allowLostTarget && ref.kind === "lost") {
    if (ref.id !== null && !isNonEmptyString(ref.id)) {
      fail("invalid-reference", `${path}.id must be a non-empty string or null`);
    }
    if (ref.id !== null && enemyById.has(ref.id) && enemyById.get(ref.id).alive) {
      fail("invalid-reference", `${path} lost target ${ref.id} conflicts with live enemy`);
    }
    return { id: ref.id, active: false, alive: false, x: 0, y: 0 };
  }
  fail("invalid-reference", `${path} has unknown reference kind ${ref.kind}`);
}

function restoreShots(raw, refs) {
  if (!Array.isArray(raw)) {
    fail("invalid-shape", "slice.shots must be an array");
  }
  const seen = new Set();
  return raw.map((entry, index) => {
    const path = `slice.shots[${index}]`;
    assertPlainObject(entry, path);
    const id = assertNonEmptyString(entry.id, `${path}.id`);
    if (seen.has(id)) fail("duplicate-id", `duplicate shot id: ${id}`);
    seen.add(id);

    const dx = assertFinite(entry.dx, `${path}.dx`);
    const dy = assertFinite(entry.dy, `${path}.dy`);
    if (Math.hypot(dx, dy) <= 0) {
      fail("invalid-shot", `${path} heading must be non-zero`);
    }
    let direction;
    if (typeof entry.direction === "string") {
      if (!DIRECTIONS[entry.direction]) {
        fail("invalid-shot", `${path}.direction is unknown: ${entry.direction}`);
      }
      direction = entry.direction;
    } else if (isPlainObject(entry.direction)) {
      const vx = assertFinite(entry.direction.x, `${path}.direction.x`);
      const vy = assertFinite(entry.direction.y, `${path}.direction.y`);
      if (Math.hypot(vx, vy) <= 0) {
        fail("invalid-shot", `${path}.direction vector must be non-zero`);
      }
      direction = { x: vx, y: vy };
    } else {
      fail("invalid-shot", `${path}.direction must be a cardinal string or vector`);
    }

    if (entry.faction !== null && !VALID_SHOT_FACTIONS.has(entry.faction)) {
      fail("invalid-shot", `${path}.faction is invalid: ${entry.faction}`);
    }
    if (entry.enemy !== null && entry.enemy !== undefined && !isNonEmptyString(entry.enemy)) {
      fail("invalid-shot", `${path}.enemy must be a non-empty string or null`);
    }

    const shot = {
      id,
      x: assertFinite(entry.x, `${path}.x`),
      y: assertFinite(entry.y, `${path}.y`),
      dx,
      dy,
      direction,
      speed: assertPositive(entry.speed, `${path}.speed`),
      damage: assertPositive(entry.damage, `${path}.damage`),
      lifetime: assertPositive(entry.lifetime, `${path}.lifetime`),
      source: resolveEntityRef(entry.source, `${path}.source`, {
        ...refs,
        allowLostEnemy: false,
        allowLostTarget: false,
      }),
      faction: entry.faction,
    };
    if (entry.enemy !== null && entry.enemy !== undefined) {
      shot.enemy = entry.enemy;
    }
    if (entry.enemyDamage !== undefined) {
      shot.enemyDamage = assertPositive(entry.enemyDamage, `${path}.enemyDamage`);
    }
    if (entry.special !== undefined && entry.special !== null) {
      if (typeof entry.special !== "string" || (!SPECIAL_ATTACKS[entry.special] && !DUEL_ATTACK_KINDS.has(entry.special))) {
        fail("invalid-shot", `${path}.special is unknown: ${entry.special}`);
      }
      shot.special = entry.special;
    }
    return shot;
  });
}

function restoreMissiles(raw, refs) {
  if (!Array.isArray(raw)) {
    fail("invalid-shape", "slice.missiles must be an array");
  }
  const seen = new Set();
  return raw.map((entry, index) => {
    const path = `slice.missiles[${index}]`;
    assertPlainObject(entry, path);
    const id = assertNonEmptyString(entry.id, `${path}.id`);
    if (seen.has(id)) fail("duplicate-id", `duplicate missile id: ${id}`);
    seen.add(id);

    const dx = assertFinite(entry.dx, `${path}.dx`);
    const dy = assertFinite(entry.dy, `${path}.dy`);
    const dAltitude = assertFinite(entry.dAltitude, `${path}.dAltitude`);
    if (Math.hypot(dx, dy, dAltitude) <= 0) {
      fail("invalid-missile", `${path} direction vector must be non-zero`);
    }
    if (!VALID_MISSILE_PHASES.has(entry.phase)) {
      fail("invalid-missile", `${path}.phase is invalid: ${entry.phase}`);
    }
    let guidance = null;
    if (entry.guidance !== null) {
      assertPlainObject(entry.guidance, `${path}.guidance`);
      guidance = {
        turnRate: assertNonNegative(entry.guidance.turnRate, `${path}.guidance.turnRate`),
        window: assertNonNegative(entry.guidance.window, `${path}.guidance.window`),
      };
    }

    return {
      id,
      x: assertFinite(entry.x, `${path}.x`),
      y: assertFinite(entry.y, `${path}.y`),
      altitude: assertFinite(entry.altitude, `${path}.altitude`),
      dx,
      dy,
      dAltitude,
      speed: assertPositive(entry.speed, `${path}.speed`),
      damage: assertPositive(entry.damage, `${path}.damage`),
      lifetime: assertPositive(entry.lifetime, `${path}.lifetime`),
      initialHeight: assertFinite(entry.initialHeight, `${path}.initialHeight`),
      turnRate: assertNonNegative(entry.turnRate, `${path}.turnRate`),
      collisionRadius: assertNonNegative(entry.collisionRadius, `${path}.collisionRadius`),
      explosionRadius: assertNonNegative(entry.explosionRadius, `${path}.explosionRadius`),
      phase: entry.phase,
      target: resolveEntityRef(entry.target, `${path}.target`, {
        ...refs,
        allowLostEnemy: false,
        allowLostTarget: true,
      }),
      source: resolveEntityRef(entry.source, `${path}.source`, {
        ...refs,
        allowLostEnemy: true,
        allowLostTarget: false,
      }),
      targetLost: assertBoolean(entry.targetLost, `${path}.targetLost`),
      age: assertNonNegative(entry.age, `${path}.age`),
      guidance,
    };
  });
}

function restoreEffects(raw) {
  if (!Array.isArray(raw)) {
    fail("invalid-shape", "slice.effects must be an array");
  }
  const seen = new Set();
  return raw.map((entry, index) => {
    const path = `slice.effects[${index}]`;
    assertPlainObject(entry, path);
    const id = assertNonEmptyString(entry.id, `${path}.id`);
    if (seen.has(id)) fail("duplicate-id", `duplicate effect id: ${id}`);
    seen.add(id);

    const age = assertNonNegative(entry.age, `${path}.age`);
    const lifetime = assertPositive(entry.lifetime, `${path}.lifetime`);
    if (age >= lifetime) {
      fail("invalid-effect", `${path}.age must be below lifetime`);
    }
    if (entry.type === "enemy-explosion") {
      return {
        id,
        type: "enemy-explosion",
        enemy: assertNonEmptyString(entry.enemy, `${path}.enemy`),
        x: assertFinite(entry.x, `${path}.x`),
        y: assertFinite(entry.y, `${path}.y`),
        age,
        lifetime,
      };
    }
    if (entry.type === "missile-explosion") {
      if (!VALID_MISSILE_CAUSES.has(entry.cause)) {
        fail("invalid-effect", `${path}.cause is invalid: ${entry.cause}`);
      }
      return {
        id,
        type: "missile-explosion",
        missile: assertNonEmptyString(entry.missile, `${path}.missile`),
        cause: entry.cause,
        x: assertFinite(entry.x, `${path}.x`),
        y: assertFinite(entry.y, `${path}.y`),
        altitude: assertFinite(entry.altitude, `${path}.altitude`),
        radius: assertNonNegative(entry.radius, `${path}.radius`),
        age,
        lifetime,
      };
    }
    fail("invalid-effect", `${path}.type is unknown: ${entry.type}`);
  });
}

function restoreBonuses(raw) {
  if (!Array.isArray(raw)) {
    fail("invalid-shape", "slice.bonuses must be an array");
  }
  const seen = new Set();
  return raw.map((entry, index) => {
    const path = `slice.bonuses[${index}]`;
    assertPlainObject(entry, path);
    const id = assertNonEmptyString(entry.id, `${path}.id`);
    if (seen.has(id)) fail("duplicate-id", `duplicate bonus id: ${id}`);
    seen.add(id);
    const type = RENAMED_PICKUPS[entry.type] ?? entry.type;
    if (!VALID_BONUS_TYPES.has(type)) {
      fail("invalid-bonus", `${path}.type is unknown: ${entry.type}`);
    }
    const collected = assertBoolean(entry.collected, `${path}.collected`);
    if (collected) {
      fail("invalid-bonus", `${path} in slice.bonuses cannot already be collected`);
    }
    return {
      id,
      x: assertFinite(entry.x, `${path}.x`),
      y: assertFinite(entry.y, `${path}.y`),
      type,
      lifetime: assertPositive(entry.lifetime, `${path}.lifetime`),
      collected: false,
      age: assertNonNegative(entry.age, `${path}.age`),
      spin: assertFinite(entry.spin, `${path}.spin`),
      bob: assertFinite(entry.bob, `${path}.bob`),
      visible: assertBoolean(entry.visible, `${path}.visible`),
    };
  });
}

function restoreActiveBonuses(raw) {
  if (!Array.isArray(raw)) {
    fail("invalid-shape", "slice.activeBonuses must be an array");
  }
  return raw.map((entry, index) => {
    const path = `slice.activeBonuses[${index}]`;
    assertPlainObject(entry, path);
    const timer = assertPositive(entry.timer, `${path}.timer`);
    if (entry.type === "invincibility" || entry.type === "rapid-fire") {
      return { type: entry.type, timer };
    }
    if (entry.type === "freeze-enemies") {
      if (!Array.isArray(entry.targets)) {
        fail("invalid-shape", `${path}.targets must be an array`);
      }
      const targets = entry.targets.map((targetId, targetIndex) =>
        assertNonEmptyString(targetId, `${path}.targets[${targetIndex}]`),
      );
      return { type: "freeze-enemies", timer, targets };
    }
    fail("invalid-bonus", `${path}.type is unknown: ${entry.type}`);
  });
}

function restorePendingBursts(raw) {
  if (!Array.isArray(raw)) {
    fail("invalid-shape", "slice.pendingBursts must be an array");
  }
  return raw.map((entry, index) => {
    const path = `slice.pendingBursts[${index}]`;
    assertPlainObject(entry, path);
    return { due: assertFinite(entry.due, `${path}.due`) };
  });
}

function restoreMissileStrike(raw) {
  if (raw === null) return null;
  assertPlainObject(raw, "slice.missileStrike");
  const timer = assertNonNegative(raw.timer, "slice.missileStrike.timer");
  const launched = assertNonNegativeInt(raw.launched, "slice.missileStrike.launched");
  const max = assertPositiveInt(raw.max, "slice.missileStrike.max");
  if (launched >= max) {
    fail("invalid-missile-strike", "slice.missileStrike.launched must be less than max");
  }
  return { timer, launched, max };
}

function restoreMissileWarning(raw, enemyById) {
  if (raw === null) return null;
  assertPlainObject(raw, "slice.missileWarning");
  const remaining = assertPositive(raw.remaining, "slice.missileWarning.remaining");
  const duration = assertPositive(raw.duration, "slice.missileWarning.duration");
  const enemyRef = raw.enemy;
  assertPlainObject(enemyRef, "slice.missileWarning.enemy", "invalid-reference");
  let enemy;
  if (enemyRef.kind === "enemy") {
    const id = assertNonEmptyString(enemyRef.id, "slice.missileWarning.enemy.id", "invalid-reference");
    const found = enemyById.get(id);
    if (!found) {
      fail("invalid-reference", `missileWarning references missing enemy ${id}`);
    }
    if (found.variant !== "boss") {
      fail("invalid-reference", `missileWarning enemy ${id} is not a boss`);
    }
    enemy = found;
  } else if (enemyRef.kind === "lost-enemy") {
    const id = assertNonEmptyString(enemyRef.id, "slice.missileWarning.enemy.id", "invalid-reference");
    if (enemyById.has(id)) {
      fail("invalid-reference", `missileWarning lost-enemy ${id} conflicts with live enemy`);
    }
    enemy = {
      id,
      x: assertFinite(enemyRef.x, "slice.missileWarning.enemy.x"),
      y: assertFinite(enemyRef.y, "slice.missileWarning.enemy.y"),
      variant: "boss",
      alive: false,
      active: false,
    };
  } else {
    fail("invalid-reference", `missileWarning enemy has invalid kind ${enemyRef.kind}`);
  }
  return { enemy, remaining, duration };
}

function restoreBomberPasses(raw, sliceEnemyRng) {
  if (!Array.isArray(raw)) {
    fail("invalid-shape", "slice.bomberPasses must be an array");
  }
  const seenPassIds = new Set();
  return raw.map((entry, index) => {
    const path = `slice.bomberPasses[${index}]`;
    assertPlainObject(entry, path);
    const id = assertNonEmptyString(entry.id, `${path}.id`);
    if (seenPassIds.has(id)) fail("duplicate-id", `duplicate bomber pass id: ${id}`);
    seenPassIds.add(id);

    assertPlainObject(entry.rng, `${path}.rng`);
    let passRngState = null;
    let boundRng = null;
    if (entry.rng.mode === "shared-slice") {
      boundRng = sliceEnemyRng;
    } else if (entry.rng.mode === "seeded") {
      if (!isUint32(entry.rng.state)) {
        fail("invalid-rng", `${path}.rng.state must be a uint32`);
      }
      boundRng = createSeededRng(entry.rng.state);
    } else if (entry.rng.mode === "pass-seeded") {
      if (!isUint32(entry.rng.state)) {
        fail("invalid-rng", `${path}.rng.state must be a uint32`);
      }
      passRngState = entry.rng.state;
    } else {
      fail("invalid-rng", `${path}.rng.mode is invalid: ${entry.rng.mode}`);
    }

    const p = entry.pass;
    const pPath = `${path}.pass`;
    assertPlainObject(p, pPath);
    const time = assertNonNegative(p.time, `${pPath}.time`);

    assertPlainObject(p.bounds, `${pPath}.bounds`);
    const bounds = {
      minX: assertFinite(p.bounds.minX, `${pPath}.bounds.minX`),
      maxX: assertFinite(p.bounds.maxX, `${pPath}.bounds.maxX`),
      minZ: assertFinite(p.bounds.minZ, `${pPath}.bounds.minZ`),
      maxZ: assertFinite(p.bounds.maxZ, `${pPath}.bounds.maxZ`),
    };
    if (bounds.minX > bounds.maxX || bounds.minZ > bounds.maxZ) {
      fail("invalid-bomber-pass", `${pPath}.bounds min exceeds max`);
    }

    assertPlainObject(p.bomber, `${pPath}.bomber`);
    if (!VALID_BOMBER_SIDES.has(p.bomber.side)) {
      fail("invalid-bomber-pass", `${pPath}.bomber.side is invalid: ${p.bomber.side}`);
    }
    const direction = validateVec3(p.bomber.direction, `${pPath}.bomber.direction`);
    if (Math.hypot(direction.x, direction.y, direction.z) <= 0) {
      fail("invalid-bomber-pass", `${pPath}.bomber.direction must be non-zero`);
    }
    const bomber = {
      active: assertBoolean(p.bomber.active, `${pPath}.bomber.active`),
      side: p.bomber.side,
      position: validateVec3(p.bomber.position, `${pPath}.bomber.position`),
      direction,
      yaw: assertFinite(p.bomber.yaw, `${pPath}.bomber.yaw`),
      speed: assertPositive(p.bomber.speed, `${pPath}.bomber.speed`),
      altitude: assertFinite(p.bomber.altitude, `${pPath}.bomber.altitude`),
      bombSpawnOffsetY: assertFinite(p.bomber.bombSpawnOffsetY, `${pPath}.bomber.bombSpawnOffsetY`),
      bombInterval: assertPositive(p.bomber.bombInterval, `${pPath}.bomber.bombInterval`),
      bombTimer: assertNonNegative(p.bomber.bombTimer, `${pPath}.bomber.bombTimer`),
      bombingActive: assertBoolean(p.bomber.bombingActive, `${pPath}.bomber.bombingActive`),
      extensionDistance: assertNonNegative(p.bomber.extensionDistance, `${pPath}.bomber.extensionDistance`),
    };

    assertPlainObject(p.bombConfig, `${pPath}.bombConfig`);
    const bombConfig = {
      fallTime: assertPositive(p.bombConfig.fallTime, `${pPath}.bombConfig.fallTime`),
      targetHeight: assertFinite(p.bombConfig.targetHeight, `${pPath}.bombConfig.targetHeight`),
      explosionRadius: assertPositive(p.bombConfig.explosionRadius, `${pPath}.bombConfig.explosionRadius`),
      damage: assertPositive(p.bombConfig.damage, `${pPath}.bombConfig.damage`),
      spinSpeed: assertFinite(p.bombConfig.spinSpeed, `${pPath}.bombConfig.spinSpeed`),
      cleanupDuration: assertPositive(p.bombConfig.cleanupDuration, `${pPath}.bombConfig.cleanupDuration`),
    };

    const nextBombId = assertPositiveInt(p.nextBombId, `${pPath}.nextBombId`);
    const nextExplosionId = assertPositiveInt(p.nextExplosionId, `${pPath}.nextExplosionId`);

    if (!Array.isArray(p.bombs)) {
      fail("invalid-shape", `${pPath}.bombs must be an array`);
    }
    const seenBombIds = new Set();
    const bombs = p.bombs.map((bomb, bIndex) => {
      const bPath = `${pPath}.bombs[${bIndex}]`;
      assertPlainObject(bomb, bPath);
      const bombId = assertPositiveInt(bomb.id, `${bPath}.id`);
      if (seenBombIds.has(bombId)) fail("duplicate-id", `duplicate bomb id ${bombId}`);
      if (bombId >= nextBombId) fail("invalid-bomber-pass", `${bPath}.id must be below nextBombId`);
      seenBombIds.add(bombId);
      const fallTime = assertPositive(bomb.fallTime, `${bPath}.fallTime`);
      const timer = assertNonNegative(bomb.timer, `${bPath}.timer`);
      if (timer >= fallTime) {
        fail("invalid-bomber-pass", `${bPath}.timer must be below fallTime`);
      }
      return {
        id: bombId,
        position: validateVec3(bomb.position, `${bPath}.position`),
        startPosition: validateVec3(bomb.startPosition, `${bPath}.startPosition`),
        targetPosition: validateVec3(bomb.targetPosition, `${bPath}.targetPosition`),
        startHeight: assertFinite(bomb.startHeight, `${bPath}.startHeight`),
        targetHeight: assertFinite(bomb.targetHeight, `${bPath}.targetHeight`),
        fallTime,
        timer,
        driftOffset: validateVec3(bomb.driftOffset, `${bPath}.driftOffset`),
        driftSpeed: validateVec3(bomb.driftSpeed, `${bPath}.driftSpeed`),
        rotationZ: assertFinite(bomb.rotationZ, `${bPath}.rotationZ`),
        spinSpeed: assertFinite(bomb.spinSpeed, `${bPath}.spinSpeed`),
        explosionRadius: assertPositive(bomb.explosionRadius, `${bPath}.explosionRadius`),
        damage: assertPositive(bomb.damage, `${bPath}.damage`),
        droppedAt: assertNonNegative(bomb.droppedAt, `${bPath}.droppedAt`),
      };
    });

    if (!Array.isArray(p.explosions)) {
      fail("invalid-shape", `${pPath}.explosions must be an array`);
    }
    const seenExplosionIds = new Set();
    const explosions = p.explosions.map((explosion, eIndex) => {
      const ePath = `${pPath}.explosions[${eIndex}]`;
      assertPlainObject(explosion, ePath);
      const explosionId = assertPositiveInt(explosion.id, `${ePath}.id`);
      if (seenExplosionIds.has(explosionId)) fail("duplicate-id", `duplicate explosion id ${explosionId}`);
      if (explosionId >= nextExplosionId) {
        fail("invalid-bomber-pass", `${ePath}.id must be below nextExplosionId`);
      }
      seenExplosionIds.add(explosionId);
      const bombId = assertPositiveInt(explosion.bombId, `${ePath}.bombId`);
      if (bombId >= nextBombId) {
        fail("invalid-bomber-pass", `${ePath}.bombId must be below nextBombId`);
      }
      if (!Array.isArray(explosion.hitTargetIds)) {
        fail("invalid-shape", `${ePath}.hitTargetIds must be an array`);
      }
      const hitTargetIds = explosion.hitTargetIds.map((targetId, tIndex) => {
        if (targetId !== null && !isNonEmptyString(targetId)) {
          fail("invalid-shape", `${ePath}.hitTargetIds[${tIndex}] must be a non-empty string or null`);
        }
        return targetId;
      });
      const age = assertNonNegative(explosion.age, `${ePath}.age`);
      const duration = assertPositive(explosion.duration, `${ePath}.duration`);
      if (age >= duration) {
        fail("invalid-bomber-pass", `${ePath}.age must be below duration`);
      }
      return {
        id: explosionId,
        bombId,
        position: validateVec3(explosion.position, `${ePath}.position`),
        age,
        duration,
        maxRadius: assertPositive(explosion.maxRadius, `${ePath}.maxRadius`),
        radius: assertNonNegative(explosion.radius, `${ePath}.radius`),
        emissionEnergy: assertNonNegative(explosion.emissionEnergy, `${ePath}.emissionEnergy`),
        lightEnergy: assertNonNegative(explosion.lightEnergy, `${ePath}.lightEnergy`),
        lightRange: assertNonNegative(explosion.lightRange, `${ePath}.lightRange`),
        explodedAt: assertNonNegative(explosion.explodedAt, `${ePath}.explodedAt`),
        hitTargetIds,
      };
    });

    assertPlainObject(p.counters, `${pPath}.counters`);
    const counters = {
      totalDamage: assertNonNegative(p.counters.totalDamage, `${pPath}.counters.totalDamage`),
    };
    for (const key of BOMBER_COUNTER_INT_KEYS) {
      counters[key] = assertNonNegativeInt(p.counters[key], `${pPath}.counters.${key}`);
    }

    const pass = {
      time,
      bounds,
      bomber,
      bombConfig,
      bombs,
      explosions,
      nextBombId,
      nextExplosionId,
      rngState: passRngState,
      counters,
    };
    if (boundRng !== null) {
      bindBomberPassRng(pass, boundRng);
    }
    return { id, pass };
  });
}

function restoreCounters(raw) {
  assertPlainObject(raw, "slice.counters");
  const counters = {};
  for (const key of COUNTER_KEYS) {
    counters[key] = assertNonNegativeInt(raw[key], `slice.counters.${key}`);
  }
  return counters;
}

function restoreStageStats(raw) {
  const bonuses = raw.bonuses === undefined ? {} : raw.bonuses;
  assertPlainObject(bonuses, "snapshot.stats.bonuses");
  const flag = (key) => (bonuses[key] === undefined
    ? false
    : assertBoolean(bonuses[key], `snapshot.stats.bonuses.${key}`));
  return {
    stageScore: raw.stageScore === undefined
      ? SNAPSHOT_V1_DEFAULTS.stageScore
      : assertNonNegativeInt(raw.stageScore, "snapshot.stats.stageScore"),
    stars: raw.stars === undefined
      ? SNAPSHOT_V1_DEFAULTS.stars
      : assertNonNegativeInt(raw.stars, "snapshot.stats.stars"),
    bonuses: { noDeath: flag("noDeath"), underPar: flag("underPar"), fortress: flag("fortress") },
  };
}

function restoreChain(raw) {
  if (raw === undefined) return createChain();
  assertPlainObject(raw, "slice.chain");
  return {
    multiplier: Math.min(assertPositiveInt(raw.multiplier, "slice.chain.multiplier"), STAKES.chainMax),
    lastKillAt: raw.lastKillAt === null ? null : assertNonNegative(raw.lastKillAt, "slice.chain.lastKillAt"),
  };
}

function restoreTally(raw) {
  if (raw === undefined) return createTally();
  assertPlainObject(raw, "slice.tally");
  assertPlainObject(raw.kills, "slice.tally.kills");
  const kills = {};
  for (const [kind, count] of Object.entries(raw.kills)) {
    if (!Object.hasOwn(STAKES.score, kind)) fail("invalid-shape", `slice.tally.kills has an unknown kind: ${kind}`);
    kills[kind] = assertPositiveInt(count, `slice.tally.kills.${kind}`);
  }
  return {
    kills,
    chainBonus: assertNonNegativeInt(raw.chainBonus, "slice.tally.chainBonus"),
    bestChain: Math.min(assertPositiveInt(raw.bestChain, "slice.tally.bestChain"), STAKES.chainMax),
  };
}

function restoreEntry(raw, score, abilityCharges) {
  if (raw === undefined) return { score, abilityCharges: { ...abilityCharges } };
  assertPlainObject(raw, "slice.entry");
  return {
    score: assertNonNegativeInt(raw.score, "slice.entry.score"),
    abilityCharges: restoreAbilityCharges(raw.abilityCharges),
  };
}

function stageStartHydration({ level, stats, score, lives, rngState, stage }) {
  const slice = createSlice({
    stage,
    wave: { score, lives, encounter: level },
    enemySeed: rngState,
  });
  return {
    screen: SCREENS.playing,
    level,
    maxEnemies: slice.wave.remaining,
    bonusBanner: null,
    stats,
    slice,
    stageStart: true,
  };
}

export function hydrateCampaignSnapshot(snapshot, options = {}) {
  assertPlainObject(snapshot, "snapshot");
  const stages = options.stages ?? STAGES;
  if (snapshot.version !== SNAPSHOT_VERSION) {
    fail("unsupported-version", `unsupported snapshot version: ${snapshot.version}`);
  }
  if (!VALID_CHECKPOINT_SCREENS.has(snapshot.screen)) {
    fail("invalid-checkpoint", `unsupported checkpoint screen: ${snapshot.screen}`);
  }
  const level = assertPositiveInt(snapshot.level, "snapshot.level", "invalid-stage");
  if (level > stages.length) {
    fail("invalid-stage", `unknown stage level: ${level}`);
  }
  if (snapshot.screen === SCREENS.levelComplete && level >= stages.length) {
    fail("invalid-checkpoint", "final stage level-complete checkpoint is not supported");
  }
  const maxEnemies = assertNonNegativeInt(snapshot.maxEnemies, "snapshot.maxEnemies");

  assertPlainObject(snapshot.stats, "snapshot.stats");
  const stats = {
    score: assertNonNegativeInt(snapshot.stats.score, "snapshot.stats.score"),
    tanksDestroyed: assertNonNegativeInt(snapshot.stats.tanksDestroyed, "snapshot.stats.tanksDestroyed"),
    timeSeconds: assertNonNegative(snapshot.stats.timeSeconds, "snapshot.stats.timeSeconds"),
    ...restoreStageStats(snapshot.stats),
  };

  let bonusBanner = null;
  if (snapshot.bonusBanner !== null) {
    if (snapshot.screen === SCREENS.levelComplete) {
      fail("invalid-checkpoint", "level-complete checkpoint cannot carry bonusBanner");
    }
    assertPlainObject(snapshot.bonusBanner, "snapshot.bonusBanner");
    bonusBanner = {
      text: assertNonEmptyString(snapshot.bonusBanner.text, "snapshot.bonusBanner.text"),
      timer: assertPositive(snapshot.bonusBanner.timer, "snapshot.bonusBanner.timer"),
    };
  }

  const s = snapshot.slice;
  assertPlainObject(s, "slice");
  const expectedOutcome = snapshot.screen === SCREENS.levelComplete ? "level-complete" : null;
  if (s.outcome !== expectedOutcome) {
    fail("invalid-checkpoint", `slice.outcome ${s.outcome} does not match screen ${snapshot.screen}`);
  }

  const time = assertNonNegative(s.time, "slice.time");
  const score = assertNonNegativeInt(s.score, "slice.score");
  const lives = Math.min(assertPositiveInt(s.lives, "slice.lives"), STAKES.maxLives);
  const playerSpeed = assertPositive(s.playerSpeed, "slice.playerSpeed");
  const shotSpeed = assertPositive(s.shotSpeed, "slice.shotSpeed");
  const shotDamage = assertPositive(s.shotDamage, "slice.shotDamage");
  const fireRate = assertPositive(s.fireRate, "slice.fireRate");
  const fireCooldown = assertNonNegative(s.fireCooldown, "slice.fireCooldown");

  assertPlainObject(s.bounds, "slice.bounds");
  const bounds = {
    x: assertFinite(s.bounds.x, "slice.bounds.x"),
    y: assertFinite(s.bounds.y, "slice.bounds.y"),
    w: assertPositive(s.bounds.w, "slice.bounds.w"),
    h: assertPositive(s.bounds.h, "slice.bounds.h"),
  };

  assertPlainObject(s.rng, "slice.rng", "invalid-rng");
  if (s.rng.type !== "mulberry32" || !isUint32(s.rng.state)) {
    fail("invalid-rng", "slice.rng must be mulberry32 with a uint32 state");
  }
  const enemyRng = createSeededRng(s.rng.state);
  const authored = findStage(level, stages);
  if (authored === null) {
    fail("invalid-stage", `unknown stage level: ${level}`);
  }

  const fortify = restoreFortify(s.fortify);
  const stageResult = restoreStage(s.stage, level, authored, fortify);
  if (stageResult.stale !== undefined) {
    return stageStartHydration({ level, stats, score, lives, rngState: s.rng.state, stage: authored });
  }
  const stage = stageResult.stage;
  const abilityCharges = restoreAbilityCharges(s.abilityCharges);
  const heavyShell = s.heavyShell === undefined
    ? SNAPSHOT_V1_DEFAULTS.heavyShell
    : assertNonNegativeInt(s.heavyShell, "slice.heavyShell");
  const eagleWard = s.eagleWard === undefined
    ? SNAPSHOT_V1_DEFAULTS.eagleWard
    : assertBoolean(s.eagleWard, "slice.eagleWard");
  const eagleThreatAt = s.eagleThreatAt === undefined || s.eagleThreatAt === null
    ? null
    : assertNonNegative(s.eagleThreatAt, "slice.eagleThreatAt");
  const huntGoal = s.huntGoal === undefined ? null : restoreHuntGoal(s.huntGoal);
  const player = restorePlayer(s.player);
  const waveResult = restoreWave(s.wave, snapshot.screen, player, level);
  if (waveResult.stale !== undefined) {
    return stageStartHydration({ level, stats, score, lives, rngState: s.rng.state, stage: authored });
  }
  const wave = waveResult.wave;
  const tanks = restoreTanks(s.tanks);
  const { enemies, enemyById, waveCount } = restoreEnemies(s.enemies, player);
  if (wave.active !== waveCount) {
    fail("invalid-wave", `slice.wave.active (${wave.active}) does not match wave enemy count (${waveCount})`);
  }

  const refs = { player, enemyById, tanks };
  const shots = restoreShots(s.shots, refs);
  const missiles = restoreMissiles(s.missiles, refs);
  const effects = restoreEffects(s.effects);
  const bonuses = restoreBonuses(s.bonuses);
  const activeBonuses = restoreActiveBonuses(s.activeBonuses);
  const pendingBursts = restorePendingBursts(s.pendingBursts);
  const missileStrike = restoreMissileStrike(s.missileStrike);
  const missileWarning = restoreMissileWarning(s.missileWarning, enemyById);
  const bomberPasses = restoreBomberPasses(s.bomberPasses, enemyRng);
  const counters = restoreCounters(s.counters);

  const slice = {
    time,
    player,
    brick: { x: 4, y: -1, w: 2, h: 2, removed: false },
    stage,
    outcome: expectedOutcome,
    shots,
    tanks,
    enemies,
    missiles,
    effects,
    bonuses,
    activeBonuses,
    pendingBursts,
    heavyShell,
    eagleWard,
    fortify: fortify === null ? null : { timer: fortify.timer, cells: fortify.cells },
    eagleThreatAt,
    ...(huntGoal === null
      ? {}
      : { huntGoal: { ...huntGoal, wallsRemoved: counters.wallsRemoved, wallRevision: stage.wallRevision ?? 0 } }),
    missileStrike,
    missileWarning,
    bomberPasses,
    abilityCharges,
    bounds,
    playerSpeed,
    shotSpeed,
    shotDamage,
    fireRate,
    fireCooldown,
    counters,
    enemyRng,
    score,
    lives,
    wave,
    entry: restoreEntry(s.entry, score, abilityCharges),
    chain: restoreChain(s.chain),
    tally: restoreTally(s.tally),
    livesLost: s.livesLost === undefined
      ? SNAPSHOT_V1_DEFAULTS.livesLost
      : assertNonNegativeInt(s.livesLost, "slice.livesLost"),
    clearTime: s.clearTime === undefined || s.clearTime === null
      ? SNAPSHOT_V1_DEFAULTS.clearTime
      : assertNonNegative(s.clearTime, "slice.clearTime"),
  };

  return {
    screen: snapshot.screen,
    level,
    maxEnemies,
    bonusBanner,
    stats,
    slice,
    stageStart: false,
  };
}
