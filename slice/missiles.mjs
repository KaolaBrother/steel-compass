import { applyTankDamage, rayShape } from "./ballistics.mjs";
import { queryCircle } from "./geom.mjs";
import { createWorld, heightAt } from "./kinematics.mjs";
import { ARENA_VIEW, TANK } from "./tuning.mjs";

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
    ...(options.loft ? { loft: options.loft, lastAim: null } : {}),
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

function targetOnlyContact(missile, x0, y0, z0, x1, y1, z1) {
  if (!targetPresent(missile.target)) return null;
  const t = segmentTargetContact(x0, y0, z0, x1, y1, z1, missile.target, missile.collisionRadius);
  return t === null ? null : { t, kind: "target", wall: null };
}

function defaultTargetHit(missile) {
  return {
    appliedDamage: missile.damage,
    blocked: false,
    targetHealth: damageTarget(missile.target, missile.damage),
    playerDestroyed: false,
  };
}

export function stepHomingMissiles(slice, dt, events, at, adapter = {}) {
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
      if (missile.loft && (adapter.targetPresent ? adapter.targetPresent(missile.target) : targetPresent(missile.target))) {
        const aim = adapter.targetAim ? adapter.targetAim(missile.target) : targetAim(missile.target);
        missile.lastAim = { x: aim.x, y: aim.y, altitude: aim.altitude };
      }
      na = sa + (missile.loft?.climb ?? missile.speed) * dt;
      if (na >= missile.initialHeight) {
        missile.phase = "homing";
        events.push({ type: "missile-homing", at: at(), id: missile.id, x: sx, y: sy, altitude: na });
      }
    } else {
      const present = adapter.targetPresent ? adapter.targetPresent(missile.target) : targetPresent(missile.target);
      if (!present && missile.target && !missile.targetLost) {
        missile.targetLost = true;
        events.push({ type: "missile-target-lost", at: at(), id: missile.id, x: sx, y: sy, altitude: sa });
      }
      if (missile.guidance !== null) {
        missile.age += dt;
        if (present && !missile.targetLost && missile.age <= missile.guidance.window) {
          steerMissileToward(missile, adapter.targetAim ? adapter.targetAim(missile.target) : targetAim(missile.target), missile.guidance.turnRate * dt);
        }
      } else if (missile.loft) {
        if (present) {
          missile.targetLost = false;
          const aim = adapter.targetAim ? adapter.targetAim(missile.target) : targetAim(missile.target);
          missile.lastAim = { x: aim.x, y: aim.y, altitude: aim.altitude };
        }
        if (missile.lastAim) steerLofted(missile, present ? missile.lastAim : { x: missile.lastAim.x, y: missile.lastAim.y, altitude: -missile.loft.cruise }, sx, sy, sa, dt);
      } else if (present) {
        missile.targetLost = false;
        const aim = adapter.targetAim ? adapter.targetAim(missile.target) : targetAim(missile.target);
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
    const contact = adapter.contact
      ? adapter.contact(slice, missile, sx, sy, sa, nx, ny, na)
      : targetOnlyContact(missile, sx, sy, sa, nx, ny, na);
    if (contact !== null) {
      missile.x = sx + (nx - sx) * contact.t;
      missile.y = sy + (ny - sy) * contact.t;
      missile.altitude = sa + (na - sa) * contact.t;
      if (contact.kind === "wall") {
        adapter.resolveWallHit?.(slice, contact.wall, missile.x, missile.y, missile.altitude, missile, events, at);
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
          ...contact.info,
        });
        continue;
      }
      const hit = adapter.hitTarget
        ? adapter.hitTarget(slice, missile, events, at, contact)
        : defaultTargetHit(missile);
      const appliedDamage = hit.appliedDamage ?? missile.damage;
      const blocked = hit.blocked ?? false;
      const targetHealth = hit.targetHealth ?? null;
      slice.counters.missileHits += 1;
      finishMissile(slice, missile, "target");
      events.push({
        type: "missile-impact",
        at: at(),
        faction: (contact.body ?? missile.target).faction ?? null,
        id: missile.id,
        x: missile.x,
        y: missile.y,
        altitude: missile.altitude,
        damage: appliedDamage,
        blocked,
        targetHealth,
        ...(contact.body ? { struck: contact.body.id ?? null } : {}),
      });
      if (hit.playerDestroyed === true) adapter.playerDestroyed?.(slice, events, at);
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

export function steerLofted(missile, aim, sx, sy, sa, dt) {
  const tx = aim.x - sx;
  const ty = aim.y - sy;
  const ground = Math.hypot(tx, ty);
  const ta = aim.altitude + Math.min(missile.loft.cruise, ground * missile.loft.slope) - sa;
  const distance = Math.hypot(tx, ty, ta);
  if (!(distance > 0)) return;
  const reach = Math.max(1, missile.loft.near / Math.max(1e-6, Math.hypot(tx, ty, aim.altitude - sa)));
  const blend = Math.min(1, missile.turnRate * dt * reach);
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

export function finishMissile(slice, missile, cause) {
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

export function targetPresent(target) {
  return target !== null
    && typeof target === "object"
    && target.active !== false
    && Number.isFinite(target.x)
    && Number.isFinite(target.y);
}

export function targetAim(target) {
  return { x: target.x, y: target.y, altitude: target.altitude ?? 0 };
}

export function steerMissileToward(missile, aim, maxTurn) {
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

export function damageTarget(target, damage) {
  if (typeof target.takeDamage === "function") {
    target.takeDamage(damage);
  } else if (Number.isFinite(target.health)) {
    target.health -= damage;
    if (target.health <= 0) target.active = false;
  }
  return Number.isFinite(target.health) ? target.health : null;
}

export function segmentTargetContact(x0, y0, a0, x1, y1, a1, target, radius) {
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

export function segmentBoxContact(x0, y0, z0, x1, y1, z1, minX, maxX, minY, maxY, minZ, maxZ) {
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

export function missileAttribution(missile) {
  const source = missile.source ?? null;
  return {
    source: source?.faction ?? null,
    enemy: source?.faction === "enemy" ? source.id ?? null : null,
  };
}

export function createMissileState() {
  return {
    missiles: [],
    effects: [],
    outcome: null,
    counters: { missilesLaunched: 0, missileHits: 0, missilesCleaned: 0 },
  };
}

export function createArenaMissileContext(arena, world = createWorld(arena)) {
  const prop = new Array(arena.solids.length).fill(-1);
  for (const item of arena.props) {
    for (const solid of item.solids) prop[solid] = item.id;
  }
  return { arena, world, list: [], prop };
}

export function arenaTargetPresent(target) {
  return target !== null
    && typeof target === "object"
    && target.active !== false
    && (target.sp === undefined || target.sp > 0)
    && Number.isFinite(target.x)
    && Number.isFinite(target.y);
}

export function arenaTargetAim(target) {
  const height = target.height ?? HOMING_MISSILE.targetHeight;
  return {
    x: target.x,
    y: target.y,
    altitude: target.altitude ?? ((target.h ?? 0) + height / 2),
  };
}

export function segmentArenaTargetContact(x0, y0, a0, x1, y1, a1, target, radius) {
  if (!Number.isFinite(target.fx) || !Number.isFinite(target.fy)) {
    return segmentTargetContact(x0, y0, a0, x1, y1, a1, target, radius);
  }
  const fx = target.fx;
  const fy = target.fy;
  const sx = x0 - target.x;
  const sy = y0 - target.y;
  const ex = x1 - target.x;
  const ey = y1 - target.y;
  const x0l = sx * fx + sy * fy;
  const y0l = -sx * fy + sy * fx;
  const x1l = ex * fx + ey * fy;
  const y1l = -ex * fy + ey * fx;
  const length = (target.length ?? TANK.hitbox.length) + radius * 2;
  const width = (target.width ?? TANK.hitbox.width) + radius * 2;
  const height = (target.height ?? HOMING_MISSILE.targetHeight) + radius * 2;
  const altitude = arenaTargetAim(target).altitude;
  return segmentBoxContact(
    x0l,
    y0l,
    a0,
    x1l,
    y1l,
    a1,
    -length / 2,
    length / 2,
    -width / 2,
    width / 2,
    altitude - height / 2,
    altitude + height / 2,
  );
}

function arenaMissileContact(ctx, missile, x0, y0, z0, x1, y1, z1, active) {
  let best = null;
  if (arenaTargetPresent(missile.target)) {
    const t = segmentArenaTargetContact(x0, y0, z0, x1, y1, z1, missile.target, missile.collisionRadius);
    if (t !== null) best = { t, kind: "target", wall: null, info: null };
  }
  if (missile.bodies) {
    for (const body of missile.bodies) {
      if (body === missile.target || !arenaTargetPresent(body)) continue;
      const t = segmentArenaTargetContact(x0, y0, z0, x1, y1, z1, body, missile.collisionRadius);
      if (body === missile.source && missile.clear !== true) {
        if (t === null) missile.clear = true;
        continue;
      }
      if (t !== null && (best === null || t < best.t)) best = { t, kind: "target", wall: null, info: null, body };
    }
  }
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len <= 0) return best;
  const ux = dx / len;
  const uy = dy / len;
  const radius = missile.collisionRadius;
  const list = ctx.list;
  list.length = 0;
  queryCircle(ctx.world.hash, x0 + ux * (len / 2), y0 + uy * (len / 2), len / 2 + radius + 0.05, list);
  const hit = { s: 0, nx: 0, ny: 0 };
  for (let k = 0; k < list.length; k += 1) {
    const i = list[k];
    const solid = ctx.arena.solids[i];
    if (solid.height !== "full" || solid.material === "cliff" || solid.material === "water") continue;
    if (active && !active(i)) continue;
    if (!rayShape(hit, ctx.world.shapes[i], x0, y0, ux, uy, len, radius)) continue;
    const t = hit.s / len;
    if (missile.loft && z0 + (z1 - z0) * t > heightAt(ctx.world, x0 + ux * hit.s, y0 + uy * hit.s) + ARENA_VIEW.heights[solid.height]) continue;
    if (best === null || t < best.t) {
      best = {
        t,
        kind: "wall",
        wall: {
          solid: i,
          material: solid.material,
          height: solid.height,
          chunk: solid.chunkOf,
          prop: ctx.prop[i] < 0 ? null : ctx.prop[i],
        },
        info: {
          solid: i,
          material: solid.material,
          element: solid.material,
          height: solid.height,
          chunk: solid.chunkOf,
        },
      };
    }
  }
  return best;
}

function resolveArenaMissileWallHit(slice, wall, x, y, z, missile, events, at) {
  const attribution = missileAttribution(missile);
  events.push({
    type: "wall-hit",
    at: at(),
    shell: null,
    missile: missile.id,
    x,
    y,
    altitude: z,
    solid: wall.solid,
    material: wall.material,
    height: wall.height,
    chunk: wall.chunk,
    prop: wall.prop,
    pierced: false,
    damage: missile.damage,
    heading: { x: missile.dx, y: missile.dy },
    source: attribution.source,
    enemy: attribution.enemy,
    owner: missile.source?.id ?? null,
    ...(missile.kind ? { kind: missile.kind } : {}),
  });
}

function hitArenaMissileTarget(slice, missile, events, at, contact = null) {
  const target = contact?.body ?? missile.target;
  if (!Number.isFinite(target?.sp)) {
    return {
      appliedDamage: missile.damage,
      blocked: false,
      targetHealth: damageTarget(target, missile.damage),
      playerDestroyed: false,
    };
  }
  const blocked = (target.invincible ?? 0) > 0;
  const before = target.sp;
  applyTankDamage(target, missile.damage, events, {
    at: at(),
    x: missile.x,
    y: missile.y,
    cause: "missile",
    zone: null,
    shell: null,
    source: missile.source?.faction ?? null,
    owner: missile.source?.id ?? null,
    ...(missile.ignite ? { ignite: true } : {}),
  });
  return {
    appliedDamage: blocked ? 0 : before - target.sp,
    blocked,
    targetHealth: target.sp,
    playerDestroyed: false,
  };
}

export function stepArenaMissiles(ctx, state, dt, events = [], opts = {}) {
  const atValue = opts.at ?? null;
  const at = typeof atValue === "function" ? atValue : () => atValue;
  stepHomingMissiles(state, dt, events, at, {
    contact: (slice, missile, x0, y0, z0, x1, y1, z1) => arenaMissileContact(ctx, missile, x0, y0, z0, x1, y1, z1, opts.active ?? null),
    resolveWallHit: resolveArenaMissileWallHit,
    hitTarget: hitArenaMissileTarget,
    targetPresent: arenaTargetPresent,
    targetAim: arenaTargetAim,
  });
}

export function stepMissileEffects(state, dt, events = [], opts = {}) {
  const atValue = opts.at ?? null;
  const at = typeof atValue === "function" ? atValue : () => atValue;
  for (const effect of [...state.effects]) {
    effect.age += dt;
    if (effect.age < effect.lifetime) continue;
    const index = state.effects.indexOf(effect);
    if (index >= 0) state.effects.splice(index, 1);
    if (effect.type !== "missile-explosion") continue;
    state.counters.missilesCleaned += 1;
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
