import { createBallistics, splash, splashShare, tankHullDistance } from "./ballistics.mjs";
import { pointInShape } from "./geom.mjs";
import { createWorld } from "./kinematics.mjs";

export const BOMBER_CONFIG = Object.freeze({
  speed: 15.0,
  altitude: 8.0,
  bombSpawnOffsetY: -1.0,
  bombInterval: 0.2,
  entryOffset: 5.0,
  extensionDistance: 7.0,
  sides: Object.freeze(["left", "right", "top", "bottom"]),
});

export const BOMB_CONFIG = Object.freeze({
  fallTime: 2.0,
  targetHeight: 0.0,
  explosionRadius: 3.0,
  damage: 2,
  spinSpeed: 2.0,
  targetOffsetMin: -1.0,
  targetOffsetMax: 1.0,
  driftOffsetMin: 0.2,
  driftOffsetMax: 1.0,
  driftSpeedMin: 3.0,
  driftSpeedMax: 5.0,
  cleanupDuration: 1.0,
  explosionInitialRadius: 0.1,
  explosionExpandDuration: 0.3,
  explosionShrinkDuration: 0.2,
  explosionInitialEmission: 3.0,
  explosionPeakEmission: 5.0,
  explosionEmissionPeakDuration: 0.15,
  explosionInitialLightEnergy: 8.0,
  explosionLightRange: 5.0,
  explosionLightFadeDuration: 0.3,
});

export const GODOT_FALLBACK_BOUNDS = Object.freeze({
  minX: -20.0,
  maxX: 20.0,
  minZ: -20.0,
  maxZ: 20.0,
});

const EPSILON = 1e-9;
const customRngs = new WeakMap();
const seededRngStates = new WeakMap();

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}

function stepMulberry32(state) {
  let t = (state + 0x6d2b79f5) >>> 0;
  let next = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { state: next, value };
}

export function createSeededRng(seed) {
  const box = { state: seed >>> 0 };
  const rng = () => {
    const out = stepMulberry32(box.state);
    box.state = out.state;
    return out.value;
  };
  seededRngStates.set(rng, box);
  return rng;
}

export function getSeededRngState(rng) {
  const box = seededRngStates.get(rng);
  return box ? box.state : null;
}

export function getBomberPassRng(pass) {
  return customRngs.get(pass) ?? null;
}

export function bindBomberPassRng(pass, rng) {
  if (typeof rng === "function") {
    customRngs.set(pass, rng);
  } else {
    customRngs.delete(pass);
  }
}

function drawUnit(pass, overrideRng) {
  if (typeof overrideRng === "function") {
    return overrideRng();
  }
  const boundRng = customRngs.get(pass);
  if (boundRng) {
    return boundRng();
  }
  if (pass.rngState !== null) {
    const out = stepMulberry32(pass.rngState);
    pass.rngState = out.state;
    return out.value;
  }
  return Math.random();
}

function drawRange(pass, min, max, overrideRng) {
  return min + (max - min) * drawUnit(pass, overrideRng);
}

export function normalizeMapBounds(bounds) {
  if (!bounds || typeof bounds !== "object") {
    throw new Error("map bounds must be an object");
  }
  let minX;
  let maxX;
  let minZ;
  let maxZ;
  if ("minX" in bounds && "maxX" in bounds && "minZ" in bounds && "maxZ" in bounds) {
    minX = bounds.minX;
    maxX = bounds.maxX;
    minZ = bounds.minZ;
    maxZ = bounds.maxZ;
  } else if ("min_x" in bounds && "max_x" in bounds && "min_z" in bounds && "max_z" in bounds) {
    minX = bounds.min_x;
    maxX = bounds.max_x;
    minZ = bounds.min_z;
    maxZ = bounds.max_z;
  } else if ("x" in bounds && "y" in bounds && "w" in bounds && "h" in bounds) {
    minX = bounds.x;
    maxX = bounds.x + bounds.w;
    minZ = bounds.y;
    maxZ = bounds.y + bounds.h;
  } else {
    throw new Error("unsupported map bounds shape");
  }
  if (
    !Number.isFinite(minX) ||
    !Number.isFinite(maxX) ||
    !Number.isFinite(minZ) ||
    !Number.isFinite(maxZ) ||
    minX > maxX ||
    minZ > maxZ
  ) {
    throw new Error("invalid map bounds values");
  }
  return { minX, maxX, minZ, maxZ };
}

function approachPoint(point, what) {
  let x;
  let z;
  if (Array.isArray(point)) {
    x = point[0];
    z = point[1];
  } else if (point && typeof point === "object") {
    x = point.x;
    z = point.z ?? point.y;
  }
  if (!Number.isFinite(x) || !Number.isFinite(z)) throw new Error(`${what} needs a finite ground point`);
  return { x, z };
}

export function normalizeBomberApproach(approach) {
  let input = null;
  if (Array.isArray(approach)) input = approach;
  else if (Array.isArray(approach?.points)) input = approach.points;
  else if (approach?.from && approach?.to) input = [approach.from, approach.to];
  if (!input || input.length < 2) throw new Error("bomber approach needs at least two points");
  const points = input.map((point, index) => approachPoint(point, `approach point ${index}`));
  const cumulative = [0];
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i].x - points[i - 1].x;
    const dz = points[i].z - points[i - 1].z;
    const length = Math.hypot(dx, dz);
    if (length <= EPSILON) throw new Error(`approach points ${i - 1} and ${i} coincide`);
    cumulative.push(cumulative[i - 1] + length);
  }
  return { points, cumulative, total: cumulative[cumulative.length - 1] };
}

function normalizeDropZone(shape) {
  if (shape === null || shape === undefined) return null;
  if (!shape.polygon && !shape.circle && !shape.capsule) throw new Error("bomber drop zone must be a polygon, circle or capsule");
  return shape;
}

function normalizeDirection(direction) {
  const x = direction?.x ?? 0;
  const y = direction?.y ?? 0;
  const z = direction?.z ?? 0;
  const length = Math.hypot(x, y, z);
  if (!Number.isFinite(length) || length <= EPSILON) {
    throw new Error("flight direction must be a non-zero vector");
  }
  return { x: x / length, y: y / length, z: z / length };
}

export function selectEntryPose(mapBounds, options = {}) {
  const bounds = normalizeMapBounds(mapBounds);
  const altitude = options.altitude ?? BOMBER_CONFIG.altitude;
  const entryOffset = options.entryOffset ?? BOMBER_CONFIG.entryOffset;
  if (options.startPosition && options.direction) {
    const dir = normalizeDirection(options.direction);
    const pos = {
      x: options.startPosition.x,
      y: options.startPosition.y ?? altitude,
      z: options.startPosition.z,
    };
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) {
      throw new Error("invalid startPosition");
    }
    return {
      side: options.side ?? "custom",
      position: pos,
      direction: dir,
      yaw: Math.atan2(-dir.z || 0, dir.x),
    };
  }
  if (options.approach) {
    const path = normalizeBomberApproach(options.approach);
    const first = path.points[0];
    const second = path.points[1];
    const dx = second.x - first.x;
    const dz = second.z - first.z;
    const length = Math.hypot(dx, dz);
    const dir = { x: dx / length, y: 0, z: dz / length };
    return {
      side: options.side ?? "approach",
      position: { x: first.x, y: altitude, z: first.z },
      direction: dir,
      yaw: Math.atan2(-dir.z || 0, dir.x),
      path,
    };
  }
  const rng = typeof options.rng === "function" ? options.rng : Math.random;
  const side =
    options.side ??
    BOMBER_CONFIG.sides[Math.floor(rng() * BOMBER_CONFIG.sides.length) % BOMBER_CONFIG.sides.length];
  if (!BOMBER_CONFIG.sides.includes(side)) {
    throw new Error(`unknown bomber entry side: ${side}`);
  }
  const laneFraction = options.laneFraction ?? rng();
  if (!Number.isFinite(laneFraction) || laneFraction < 0 || laneFraction > 1) {
    throw new Error(`invalid laneFraction: ${laneFraction}`);
  }
  let position;
  let direction;
  if (side === "left") {
    position = {
      x: bounds.minX - entryOffset,
      y: altitude,
      z: bounds.minZ + (bounds.maxZ - bounds.minZ) * laneFraction,
    };
    direction = { x: 1, y: 0, z: 0 };
  } else if (side === "right") {
    position = {
      x: bounds.maxX + entryOffset,
      y: altitude,
      z: bounds.minZ + (bounds.maxZ - bounds.minZ) * laneFraction,
    };
    direction = { x: -1, y: 0, z: 0 };
  } else if (side === "top") {
    position = {
      x: bounds.minX + (bounds.maxX - bounds.minX) * laneFraction,
      y: altitude,
      z: bounds.minZ - entryOffset,
    };
    direction = { x: 0, y: 0, z: 1 };
  } else {
    position = {
      x: bounds.minX + (bounds.maxX - bounds.minX) * laneFraction,
      y: altitude,
      z: bounds.maxZ + entryOffset,
    };
    direction = { x: 0, y: 0, z: -1 };
  }
  return {
    side,
    position,
    direction,
    yaw: Math.atan2(-direction.z || 0, direction.x),
  };
}

export function isInMap(position, bounds) {
  return (
    position.x >= bounds.minX &&
    position.x <= bounds.maxX &&
    position.z >= bounds.minZ &&
    position.z <= bounds.maxZ
  );
}

export function isOutsideMapExtended(position, bounds, extensionDistance = BOMBER_CONFIG.extensionDistance) {
  return (
    position.x < bounds.minX - extensionDistance ||
    position.x > bounds.maxX + extensionDistance ||
    position.z < bounds.minZ - extensionDistance ||
    position.z > bounds.maxZ + extensionDistance
  );
}

export function explosionVisualState(age, maxRadius = BOMB_CONFIG.explosionRadius) {
  const t = Math.max(0, age);
  const r0 = BOMB_CONFIG.explosionInitialRadius;
  const expandEnd = BOMB_CONFIG.explosionExpandDuration;
  const shrinkEnd = expandEnd + BOMB_CONFIG.explosionShrinkDuration;
  let radius;
  if (t <= expandEnd) {
    radius = lerp(r0, maxRadius, t / expandEnd);
  } else if (t <= shrinkEnd) {
    radius = lerp(maxRadius, r0, (t - expandEnd) / BOMB_CONFIG.explosionShrinkDuration);
  } else {
    radius = r0;
  }

  const peakEnd = BOMB_CONFIG.explosionEmissionPeakDuration;
  let emissionEnergy;
  if (t <= peakEnd) {
    emissionEnergy = lerp(BOMB_CONFIG.explosionInitialEmission, BOMB_CONFIG.explosionPeakEmission, t / peakEnd);
  } else if (t <= expandEnd) {
    emissionEnergy = BOMB_CONFIG.explosionPeakEmission;
  } else if (t <= shrinkEnd) {
    emissionEnergy = lerp(BOMB_CONFIG.explosionPeakEmission, 0, (t - expandEnd) / BOMB_CONFIG.explosionShrinkDuration);
  } else {
    emissionEnergy = 0;
  }

  const lightFadeEnd = expandEnd + BOMB_CONFIG.explosionLightFadeDuration;
  let lightEnergy;
  if (t <= expandEnd) {
    lightEnergy = BOMB_CONFIG.explosionInitialLightEnergy;
  } else if (t <= lightFadeEnd) {
    lightEnergy = lerp(
      BOMB_CONFIG.explosionInitialLightEnergy,
      0,
      (t - expandEnd) / BOMB_CONFIG.explosionLightFadeDuration,
    );
  } else {
    lightEnergy = 0;
  }

  return {
    radius,
    emissionEnergy,
    lightEnergy,
    lightRange: BOMB_CONFIG.explosionLightRange,
  };
}

export function createBomberPass(options = {}) {
  const bounds = normalizeMapBounds(options.bounds ?? GODOT_FALLBACK_BOUNDS);
  let rngState = null;
  let initRng = options.rng;
  if (options.seed !== undefined && options.seed !== null) {
    rngState = options.seed >>> 0;
    initRng = () => {
      const out = stepMulberry32(rngState);
      rngState = out.state;
      return out.value;
    };
  }
  const pose = selectEntryPose(bounds, {
    side: options.side,
    laneFraction: options.laneFraction,
    startPosition: options.startPosition,
    direction: options.direction,
    approach: options.approach,
    altitude: options.altitude ?? BOMBER_CONFIG.altitude,
    entryOffset: options.entryOffset ?? BOMBER_CONFIG.entryOffset,
    rng: initRng,
  });
  const pass = {
    time: 0,
    bounds,
    dropZone: normalizeDropZone(options.dropZone),
    bomber: {
      active: true,
      side: pose.side,
      position: { ...pose.position },
      direction: { ...pose.direction },
      yaw: pose.yaw,
      speed: options.speed ?? BOMBER_CONFIG.speed,
      altitude: options.altitude ?? BOMBER_CONFIG.altitude,
      bombSpawnOffsetY: options.bombSpawnOffsetY ?? BOMBER_CONFIG.bombSpawnOffsetY,
      bombInterval: options.bombInterval ?? BOMBER_CONFIG.bombInterval,
      bombTimer: 0,
      bombingActive: false,
      extensionDistance: options.extensionDistance ?? BOMBER_CONFIG.extensionDistance,
      path: pose.path ?? null,
      pathDistance: 0,
      pathSegment: 0,
    },
    bombConfig: {
      fallTime: options.fallTime ?? BOMB_CONFIG.fallTime,
      targetHeight: options.targetHeight ?? BOMB_CONFIG.targetHeight,
      explosionRadius: options.explosionRadius ?? BOMB_CONFIG.explosionRadius,
      damage: options.damage ?? BOMB_CONFIG.damage,
      spinSpeed: options.spinSpeed ?? BOMB_CONFIG.spinSpeed,
      cleanupDuration: options.cleanupDuration ?? BOMB_CONFIG.cleanupDuration,
    },
    bombs: [],
    explosions: [],
    nextBombId: 1,
    nextExplosionId: 1,
    rngState,
    counters: {
      bombsDropped: 0,
      bombsExploded: 0,
      explosionsCleaned: 0,
      hits: 0,
      totalDamage: 0,
      targetsDestroyed: 0,
      peakFallingBombs: 0,
      peakActiveBombs: 0,
    },
  };
  if (typeof options.rng === "function" && rngState === null) {
    customRngs.set(pass, options.rng);
  }
  return pass;
}

function readTargetCoords(target) {
  if (target.position && typeof target.position === "object") {
    return {
      x: target.position.x,
      y: target.position.y ?? 0,
      z: target.position.z,
    };
  }
  return {
    x: target.x,
    y: target.y ?? 0,
    z: target.z,
  };
}

function isTargetAlive(target) {
  if (!target || typeof target !== "object") {
    return false;
  }
  if (target.alive === false || target.destroyed === true) {
    return false;
  }
  if (typeof target.health === "number" && target.health <= 0) {
    return false;
  }
  return true;
}

function createDroppedBomb(pass, spawnPosition, at, overrideRng) {
  const id = pass.nextBombId;
  pass.nextBombId += 1;
  const startPosition = { x: spawnPosition.x, y: 0, z: spawnPosition.z };
  const targetOffsetX = drawRange(pass, BOMB_CONFIG.targetOffsetMin, BOMB_CONFIG.targetOffsetMax, overrideRng);
  const targetOffsetZ = drawRange(pass, BOMB_CONFIG.targetOffsetMin, BOMB_CONFIG.targetOffsetMax, overrideRng);
  const driftOffsetX = drawRange(pass, BOMB_CONFIG.driftOffsetMin, BOMB_CONFIG.driftOffsetMax, overrideRng);
  const driftOffsetZ = drawRange(pass, BOMB_CONFIG.driftOffsetMin, BOMB_CONFIG.driftOffsetMax, overrideRng);
  const driftSpeedX = drawRange(pass, BOMB_CONFIG.driftSpeedMin, BOMB_CONFIG.driftSpeedMax, overrideRng);
  const driftSpeedZ = drawRange(pass, BOMB_CONFIG.driftSpeedMin, BOMB_CONFIG.driftSpeedMax, overrideRng);
  return {
    id,
    position: { x: spawnPosition.x, y: spawnPosition.y, z: spawnPosition.z },
    startPosition,
    targetPosition: {
      x: startPosition.x + targetOffsetX,
      y: 0,
      z: startPosition.z + targetOffsetZ,
    },
    startHeight: spawnPosition.y,
    targetHeight: pass.bombConfig.targetHeight,
    fallTime: pass.bombConfig.fallTime,
    timer: 0,
    driftOffset: { x: driftOffsetX, y: 0, z: driftOffsetZ },
    driftSpeed: { x: driftSpeedX, y: 0, z: driftSpeedZ },
    rotationZ: 0,
    spinSpeed: pass.bombConfig.spinSpeed,
    explosionRadius: pass.bombConfig.explosionRadius,
    damage: pass.bombConfig.damage,
    droppedAt: at,
  };
}

function applyExplosionDamage(pass, bomb, impactPosition, targets, at, events) {
  const hitTargetIds = [];
  if (!Array.isArray(targets)) {
    return hitTargetIds;
  }
  for (const target of targets) {
    if (!isTargetAlive(target)) {
      continue;
    }
    const coords = readTargetCoords(target);
    if (!Number.isFinite(coords.x) || !Number.isFinite(coords.y) || !Number.isFinite(coords.z)) {
      continue;
    }
    const distance = Math.hypot(
      coords.x - impactPosition.x,
      coords.y - impactPosition.y,
      coords.z - impactPosition.z,
    );
    if (distance > bomb.explosionRadius + EPSILON) {
      continue;
    }
    const targetId = target.id ?? null;
    const kind = target.kind ?? "unknown";
    if (target.invincible === true) {
      events.push({
        type: "target-damage-ignored",
        at,
        bombId: bomb.id,
        targetId,
        kind,
        reason: "invincible",
        distance,
      });
      continue;
    }
    const healthBefore = typeof target.health === "number" ? target.health : null;
    if (typeof target.takeDamage === "function") {
      target.takeDamage(bomb.damage, {
        bombId: bomb.id,
        impactPosition: { ...impactPosition },
        distance,
      });
    } else if (healthBefore !== null) {
      target.health = healthBefore - bomb.damage;
      if (target.health <= 0) {
        target.alive = false;
      }
    }
    const healthAfter = typeof target.health === "number" ? target.health : null;
    const destroyed = !isTargetAlive(target);
    hitTargetIds.push(targetId);
    pass.counters.hits += 1;
    pass.counters.totalDamage += bomb.damage;
    if (destroyed) {
      pass.counters.targetsDestroyed += 1;
    }
    events.push({
      type: "target-damaged",
      at,
      bombId: bomb.id,
      targetId,
      kind,
      damage: bomb.damage,
      distance,
      healthBefore,
      healthAfter,
      destroyed,
    });
  }
  return hitTargetIds;
}

function advanceBomberAlongPath(bomber, travel) {
  const path = bomber.path;
  bomber.pathDistance += travel;
  const last = path.points.length - 2;
  let segment = bomber.pathSegment ?? 0;
  while (segment < last && bomber.pathDistance >= path.cumulative[segment + 1] - EPSILON) segment += 1;
  bomber.pathSegment = segment;
  const a = path.points[segment];
  const b = path.points[segment + 1];
  const span = path.cumulative[segment + 1] - path.cumulative[segment];
  const dx = (b.x - a.x) / span;
  const dz = (b.z - a.z) / span;
  if (bomber.pathDistance >= path.total) {
    const over = bomber.pathDistance - path.total;
    bomber.position.x = b.x + dx * over;
    bomber.position.z = b.z + dz * over;
  } else {
    const along = bomber.pathDistance - path.cumulative[segment];
    bomber.position.x = a.x + dx * along;
    bomber.position.z = a.z + dz * along;
  }
  bomber.direction.x = dx;
  bomber.direction.y = 0;
  bomber.direction.z = dz;
  bomber.yaw = Math.atan2(-dz || 0, dx);
}

function bomberInDropZone(pass, position) {
  if (pass.dropZone) return pointInShape(pass.dropZone, position.x, position.z);
  return isInMap(position, pass.bounds);
}

export function stepBomberPass(pass, dt, targets = [], options = {}) {
  if (!Number.isFinite(dt) || dt <= 0) {
    throw new Error(`invalid elapsed time: ${dt}`);
  }
  const events = [];
  const at = pass.time + dt;
  const overrideRng = options.rng;

  const remainingBombs = [];
  for (const bomb of pass.bombs) {
    bomb.timer += dt;
    const progress = bomb.timer / bomb.fallTime;
    const currentHeight = lerp(bomb.startHeight, bomb.targetHeight, progress);
    const driftX = Math.sin(bomb.timer * bomb.driftSpeed.x) * bomb.driftOffset.x;
    const driftZ = Math.sin(bomb.timer * bomb.driftSpeed.z) * bomb.driftOffset.z;
    bomb.position.x = lerp(bomb.startPosition.x, bomb.targetPosition.x, progress) + driftX;
    bomb.position.y = currentHeight;
    bomb.position.z = lerp(bomb.startPosition.z, bomb.targetPosition.z, progress) + driftZ;
    bomb.rotationZ += bomb.spinSpeed * dt;

    if (bomb.timer >= bomb.fallTime - EPSILON) {
      const impactPosition = { x: bomb.position.x, y: pass.bombConfig.targetHeight, z: bomb.position.z };
      const hitTargetIds = typeof options.resolveExplosion === "function"
        ? options.resolveExplosion(pass, bomb, impactPosition, targets, at, events) ?? []
        : applyExplosionDamage(pass, bomb, impactPosition, targets, at, events);
      const explosionId = pass.nextExplosionId;
      pass.nextExplosionId += 1;
      const visual = explosionVisualState(0, bomb.explosionRadius);
      pass.explosions.push({
        id: explosionId,
        bombId: bomb.id,
        position: impactPosition,
        age: 0,
        duration: pass.bombConfig.cleanupDuration,
        maxRadius: bomb.explosionRadius,
        radius: visual.radius,
        emissionEnergy: visual.emissionEnergy,
        lightEnergy: visual.lightEnergy,
        lightRange: visual.lightRange,
        explodedAt: at,
        hitTargetIds,
      });
      pass.counters.bombsExploded += 1;
      events.push({
        type: "bomb-exploded",
        at,
        bombId: bomb.id,
        explosionId,
        position: { ...impactPosition },
        radius: bomb.explosionRadius,
        damage: bomb.damage,
        hitTargetIds,
      });
    } else {
      remainingBombs.push(bomb);
    }
  }
  pass.bombs = remainingBombs;

  const remainingExplosions = [];
  for (const explosion of pass.explosions) {
    if (explosion.explodedAt < at) {
      explosion.age += dt;
    }
    if (explosion.age >= explosion.duration - EPSILON) {
      pass.counters.explosionsCleaned += 1;
      events.push({
        type: "explosion-cleaned",
        at,
        explosionId: explosion.id,
        bombId: explosion.bombId,
        position: { ...explosion.position },
      });
    } else {
      const visual = explosionVisualState(explosion.age, explosion.maxRadius);
      explosion.radius = visual.radius;
      explosion.emissionEnergy = visual.emissionEnergy;
      explosion.lightEnergy = visual.lightEnergy;
      remainingExplosions.push(explosion);
    }
  }
  pass.explosions = remainingExplosions;

  const bomber = pass.bomber;
  if (bomber.active) {
    if (bomber.path) {
      advanceBomberAlongPath(bomber, bomber.speed * dt);
    } else {
      bomber.position.x += bomber.direction.x * bomber.speed * dt;
      bomber.position.y += bomber.direction.y * bomber.speed * dt;
      bomber.position.z += bomber.direction.z * bomber.speed * dt;
    }

    if (bomber.bombingActive) {
      bomber.bombTimer -= dt;
      if (bomber.bombTimer <= EPSILON) {
        const spawnPosition = {
          x: bomber.position.x,
          y: bomber.position.y + bomber.bombSpawnOffsetY,
          z: bomber.position.z,
        };
        const bomb = createDroppedBomb(pass, spawnPosition, at, overrideRng);
        pass.bombs.push(bomb);
        pass.counters.bombsDropped += 1;
        bomber.bombTimer = bomber.bombInterval;
        events.push({
          type: "bomb-dropped",
          at,
          bombId: bomb.id,
          position: { ...bomb.position },
          targetPosition: { ...bomb.targetPosition },
        });
      }
    }

    if (isOutsideMapExtended(bomber.position, pass.bounds, bomber.extensionDistance)) {
      bomber.active = false;
      bomber.bombingActive = false;
      events.push({
        type: "bomber-despawned",
        at,
        position: { ...bomber.position },
      });
    } else {
      const inside = bomberInDropZone(pass, bomber.position);
      if (inside && !bomber.bombingActive) {
        bomber.bombingActive = true;
        bomber.bombTimer = 0;
        events.push({
          type: "bomber-entered-map",
          at,
          position: { ...bomber.position },
        });
      } else if (!inside && bomber.bombingActive) {
        bomber.bombingActive = false;
        events.push({
          type: "bomber-exited-map",
          at,
          position: { ...bomber.position },
        });
      }
    }
  }

  pass.counters.peakFallingBombs = Math.max(pass.counters.peakFallingBombs, pass.bombs.length);
  pass.counters.peakActiveBombs = Math.max(
    pass.counters.peakActiveBombs,
    pass.bombs.length + pass.explosions.length,
  );
  pass.time = at;
  return events;
}

export function isBomberPassComplete(pass) {
  return !pass.bomber.active && pass.bombs.length === 0 && pass.explosions.length === 0;
}

export function clampLaneFraction(value) {
  return clamp(value, 0, 1);
}

function arenaOutlinePoints(arena) {
  const outline = Array.isArray(arena?.outline) ? arena.outline : arena?.outline?.polygon;
  if (!outline) throw new Error("arena bomber bounds need a polygon outline");
  return outline;
}

export function arenaBomberBounds(arena) {
  const outline = arenaOutlinePoints(arena);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of outline) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  return { minX, maxX, minZ, maxZ };
}

export function createArenaBomberPass(arena, options = {}) {
  return createBomberPass({
    ...options,
    bounds: options.bounds ?? arenaBomberBounds(arena),
    dropZone: options.dropZone ?? { polygon: arenaOutlinePoints(arena) },
  });
}

export function createArenaBomberContext(arena, world = createWorld(arena)) {
  return { arena, world, ballistics: createBallistics(arena, world) };
}

function arenaExplosionTargets(ctx, targets, x, y, blast, opts) {
  const ids = [];
  for (const target of targets) {
    if (!(target.sp > 0) || (opts.exclude !== null && target.id === opts.exclude) || (opts.spare !== null && target.faction === opts.spare)) continue;
    if (splashShare(ctx.ballistics, x, y, target.x, target.y, tankHullDistance(target, x, y), blast, opts.active) > 0) ids.push(target.id ?? null);
  }
  return ids;
}

function resolveArenaExplosion(ctx, pass, bomb, impactPosition, targets, at, events, opts) {
  const x = impactPosition.x;
  const y = impactPosition.z;
  const hitTargetIds = arenaExplosionTargets(ctx, targets, x, y, bomb.explosionRadius, opts);
  const destroyedBefore = new Set(targets.filter((target) => !(target.sp > 0)).map((target) => target.id));
  splash(ctx.ballistics, targets, x, y, bomb.explosionRadius, bomb.damage, events, {
    at,
    source: opts.source,
    owner: opts.owner,
    spare: opts.spare,
    exclude: opts.exclude,
    active: opts.active,
  });
  pass.counters.hits += hitTargetIds.length;
  pass.counters.totalDamage += bomb.damage * hitTargetIds.length;
  for (const target of targets) {
    if (!hitTargetIds.includes(target.id ?? null) || destroyedBefore.has(target.id) || target.sp > 0) continue;
    pass.counters.targetsDestroyed += 1;
  }
  return hitTargetIds;
}

export function stepArenaBomberPass(ctx, pass, dt, targets = [], opts = {}) {
  const options = {
    source: opts.source ?? null,
    owner: opts.owner ?? null,
    spare: opts.spare ?? null,
    exclude: opts.exclude ?? null,
    active: opts.active ?? null,
  };
  return stepBomberPass(pass, dt, targets, {
    rng: opts.rng,
    resolveExplosion: (livePass, bomb, impactPosition, liveTargets, at, events) => resolveArenaExplosion(ctx, livePass, bomb, impactPosition, liveTargets, at, events, options),
  });
}
