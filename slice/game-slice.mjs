export const DIRECTIONS = Object.freeze({
  up: Object.freeze({ x: 0, y: -1 }),
  down: Object.freeze({ x: 0, y: 1 }),
  left: Object.freeze({ x: -1, y: 0 }),
  right: Object.freeze({ x: 1, y: 0 }),
});

export const DEFAULT_BOUNDS = Object.freeze({ x: -20, y: -20, w: 40, h: 40 });

export const HOMING_MISSILE = Object.freeze({
  speed: 12,
  damage: 2,
  lifetime: 8,
  initialHeight: 3,
  turnRate: 2,
  collisionRadius: 0.2,
  explosionLifetime: 1,
  targetWidth: 1.8,
  targetDepth: 1.8,
  targetHeight: 1.5,
});

export function createSlice(options = {}) {
  const player = options.player ?? {};
  const brick = options.brick ?? {};
  const bounds = options.bounds ?? DEFAULT_BOUNDS;
  const direction = player.direction ?? "right";
  if (!DIRECTIONS[direction]) {
    throw new Error(`unknown player direction: ${direction}`);
  }
  return {
    time: 0,
    player: { x: player.x ?? 0, y: player.y ?? 0, direction },
    brick: {
      x: brick.x ?? 4,
      y: brick.y ?? -1,
      w: brick.w ?? 2,
      h: brick.h ?? 2,
      removed: false,
    },
    shot: null,
    missiles: [],
    effects: [],
    bounds: { x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h },
    playerSpeed: options.playerSpeed ?? 5,
    shotSpeed: options.shotSpeed ?? 15,
    counters: { shotsFired: 0, bricksRemoved: 0, missilesLaunched: 0, missileHits: 0, missilesCleaned: 0 },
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
    phase: "launch",
    target,
    source: options.source ?? null,
    targetLost: false,
  };
  slice.missiles.push(missile);
  return missile;
}

export function stepSlice(slice, action = {}, dt) {
  if (!Number.isFinite(dt) || dt <= 0) {
    throw new Error(`invalid elapsed time: ${dt}`);
  }
  const events = [];
  const at = () => slice.time + dt;
  const direction = action.direction ?? null;
  if (direction !== null) {
    const vector = DIRECTIONS[direction];
    if (!vector) {
      throw new Error(`unknown direction: ${direction}`);
    }
    slice.player.direction = direction;
    slice.player.x += vector.x * slice.playerSpeed * dt;
    slice.player.y += vector.y * slice.playerSpeed * dt;
  }
  if (action.fire && !slice.shot) {
    const vector = DIRECTIONS[slice.player.direction];
    slice.shot = {
      x: slice.player.x,
      y: slice.player.y,
      dx: vector.x,
      dy: vector.y,
    };
    slice.counters.shotsFired += 1;
    events.push({ type: "shot-fired", at: at(), x: slice.shot.x, y: slice.shot.y, direction: slice.player.direction });
  }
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
  if (slice.shot) {
    const shot = slice.shot;
    const nx = shot.x + shot.dx * slice.shotSpeed * dt;
    const ny = shot.y + shot.dy * slice.shotSpeed * dt;
    const brick = slice.brick;
    const contact = brick.removed
      ? null
      : segmentContact(shot.x, shot.y, nx, ny, brick.x, brick.y, brick.w, brick.h);
    if (contact !== null) {
      const cx = shot.x + (nx - shot.x) * contact;
      const cy = shot.y + (ny - shot.y) * contact;
      slice.shot = null;
      brick.removed = true;
      slice.counters.bricksRemoved += 1;
      events.push({ type: "brick-hit", at: at(), x: cx, y: cy });
      events.push({ type: "brick-removed", at: at() });
    } else if (!insideBounds(nx, ny, slice.bounds)) {
      slice.shot = null;
      events.push({ type: "shot-expired", at: at(), x: nx, y: ny });
    } else {
      shot.x = nx;
      shot.y = ny;
    }
  }
  stepEffects(slice, dt, events, at);
  stepHomingMissiles(slice, dt, events, at);
  slice.time += dt;
  return events;
}

function stepHomingMissiles(slice, dt, events, at) {
  for (const missile of [...slice.missiles]) {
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
      if (present) {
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
    const contact = targetPresent(missile.target)
      ? segmentTargetContact(sx, sy, sa, nx, ny, na, missile.target, missile.collisionRadius)
      : null;
    if (contact !== null) {
      missile.x = sx + (nx - sx) * contact;
      missile.y = sy + (ny - sy) * contact;
      missile.altitude = sa + (na - sa) * contact;
      const targetHealth = damageTarget(missile.target, missile.damage);
      slice.counters.missileHits += 1;
      finishMissile(slice, missile, "target");
      events.push({
        type: "missile-impact",
        at: at(),
        id: missile.id,
        x: missile.x,
        y: missile.y,
        altitude: missile.altitude,
        damage: missile.damage,
        targetHealth,
      });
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
  return tmin;
}
