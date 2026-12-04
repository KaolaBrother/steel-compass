import { GRID, STAGES, TILE_RULES, cellCenter } from "./stage-layouts.mjs";
import { createSeededRng } from "./bomber-pass.mjs";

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

export const ENEMY_VARIANTS = Object.freeze({
  basic: Object.freeze({ speed: 3, health: 1, damage: 1, fireRate: 1.0 }),
  fast: Object.freeze({ speed: 7, health: 1, damage: 1, fireRate: 0.8 }),
  power: Object.freeze({ speed: 4, health: 2, damage: 2, fireRate: 1.2 }),
  armor: Object.freeze({ speed: 2.5, health: 3, damage: 1, fireRate: 1.5 }),
});

export const ENEMY_AI = Object.freeze({
  thinkInterval: 1.5,
  directionChangeInterval: 3.0,
  aimDot: 0.9,
  steerChance: 0.3,
  collisionShootChance: 0.3,
  explosionLifetime: 2.0,
  bulletSpeed: 15,
  bulletLifetime: 5.0,
  bulletContact: 0.4,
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
  const slice = {
    time: 0,
    player: { x: player.x ?? 0, y: player.y ?? 0, direction },
    brick: {
      x: brick.x ?? 4,
      y: brick.y ?? -1,
      w: brick.w ?? 2,
      h: brick.h ?? 2,
      removed: false,
    },
    stage: stage ? buildStageState(stage) : null,
    outcome: null,
    shot: null,
    enemies: [],
    enemyShots: [],
    missiles: [],
    effects: [],
    bounds: { x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h },
    playerSpeed: options.playerSpeed ?? 5,
    shotSpeed: options.shotSpeed ?? 15,
    shotDamage: options.shotDamage ?? 1,
    counters: { shotsFired: 0, bricksRemoved: 0, wallsRemoved: 0, missilesLaunched: 0, missileHits: 0, missilesCleaned: 0, enemiesSpawned: 0, enemyShotsFired: 0, enemiesDestroyed: 0 },
    enemyRng: typeof options.rng === "function" ? options.rng : createSeededRng(options.enemySeed ?? ENEMY_DEFAULT_SEED),
  };
  for (const spec of Array.isArray(options.enemies) ? options.enemies : []) {
    spawnEnemy(slice, spec);
  }
  return slice;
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

function buildStageState(stage) {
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
        alive: true,
      });
    }
  }
  return { level: stage.level ?? null, table: stage.table ?? null, walls };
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

export function spawnEnemy(slice, options = {}) {
  if (!slice || !Array.isArray(slice.enemies) || !Array.isArray(slice.effects) || !slice.counters) {
    throw new Error("spawnEnemy requires a slice created by createSlice");
  }
  const variant = options.variant ?? "basic";
  const props = ENEMY_VARIANTS[variant];
  if (!props) {
    throw new Error(`unknown enemy variant: ${variant}`);
  }
  const readyPick = randomEnemyDirection(slice);
  const direction = normalizeEnemyDirection(options.direction) ?? readyPick;
  slice.counters.enemiesSpawned += 1;
  const health = options.health ?? props.health;
  const enemy = {
    id: `enemy-${slice.counters.enemiesSpawned}`,
    variant,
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
    alive: true,
    takeDamage: null,
  };
  enemy.takeDamage = (amount) => {
    if (!enemy.alive) return enemy.health;
    enemy.health -= amount;
    if (enemy.health <= 0) enemy.alive = false;
    return enemy.health;
  };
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
  const direction = action.direction ?? null;
  if (direction !== null) {
    const vector = DIRECTIONS[direction];
    if (!vector) {
      throw new Error(`unknown direction: ${direction}`);
    }
    slice.player.direction = direction;
    movePlayer(slice, vector, dt);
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
  stepEnemies(slice, dt, events, at);
  if (slice.shot) {
    if (slice.stage) {
      stepStageShot(slice, dt, events, at);
    } else {
      stepLoneShot(slice, dt, events, at);
    }
  }
  stepEnemyShots(slice, dt, events, at);
  reapEnemies(slice, events, at);
  stepEffects(slice, dt, events, at);
  stepHomingMissiles(slice, dt, events, at);
  slice.time += dt;
  return events;
}

function movePlayer(slice, vector, dt) {
  const distance = slice.playerSpeed * dt;
  if (!slice.stage) {
    slice.player.x += vector.x * distance;
    slice.player.y += vector.y * distance;
    return;
  }
  if (vector.x !== 0) {
    slice.player.x = clampMove(slice, "x", slice.player.x + vector.x * distance);
  }
  if (vector.y !== 0) {
    slice.player.y = clampMove(slice, "y", slice.player.y + vector.y * distance);
  }
}

function clampMove(slice, axis, candidate) {
  const reach = TANK_HALF_EXTENT + WALL_HALF_EXTENT;
  let lo = TANK_HALF_EXTENT - BOUNDARY_INNER_FACE;
  let hi = BOUNDARY_INNER_FACE - TANK_HALF_EXTENT;
  const fixed = axis === "x" ? slice.player.y : slice.player.x;
  const current = axis === "x" ? slice.player.x : slice.player.y;
  for (const wall of slice.stage.walls.values()) {
    if (!wall.alive || wall.passable) continue;
    const wallFixed = axis === "x" ? wall.y : wall.x;
    if (Math.abs(fixed - wallFixed) >= reach) continue;
    const wallAxis = axis === "x" ? wall.x : wall.y;
    if (current <= wallAxis) hi = Math.min(hi, wallAxis - reach);
    else lo = Math.max(lo, wallAxis + reach);
  }
  const tankReach = TANK_HALF_EXTENT * 2;
  for (const blocker of tankBlockers(slice, slice.player)) {
    const blockerFixed = axis === "x" ? blocker.y : blocker.x;
    if (Math.abs(fixed - blockerFixed) >= tankReach) continue;
    const blockerAxis = axis === "x" ? blocker.x : blocker.y;
    if (current <= blockerAxis) hi = Math.min(hi, blockerAxis - tankReach);
    else lo = Math.max(lo, blockerAxis + tankReach);
  }
  return Math.min(hi, Math.max(lo, candidate));
}

function stepLoneShot(slice, dt, events, at) {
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

function stepStageShot(slice, dt, events, at) {
  const shot = slice.shot;
  const nx = shot.x + shot.dx * slice.shotSpeed * dt;
  const ny = shot.y + shot.dy * slice.shotSpeed * dt;
  const size = WALL_HALF_EXTENT * 2;
  let contact = null;
  for (const wall of slice.stage.walls.values()) {
    if (!wall.alive || wall.shotPasses) continue;
    const t = segmentContact(shot.x, shot.y, nx, ny, wall.x - WALL_HALF_EXTENT, wall.y - WALL_HALF_EXTENT, size, size);
    if (t !== null && (contact === null || t < contact.t)) contact = { t, wall };
  }
  const boundary = boundaryContact(shot.x, shot.y, nx, ny, BOUNDARY_INNER_FACE);
  if (boundary !== null && (contact === null || boundary < contact.t)) {
    contact = { t: boundary, wall: null };
  }
  const tankSize = TANK_HALF_EXTENT * 2;
  for (const enemy of slice.enemies) {
    if (!enemy.alive) continue;
    const t = segmentContact(
      shot.x,
      shot.y,
      nx,
      ny,
      enemy.x - TANK_HALF_EXTENT,
      enemy.y - TANK_HALF_EXTENT,
      tankSize,
      tankSize,
    );
    if (t !== null && (contact === null || t < contact.t)) contact = { t, enemy };
  }
  if (contact === null) {
    if (!insideBounds(nx, ny, slice.bounds)) {
      slice.shot = null;
      events.push({ type: "shot-expired", at: at(), x: nx, y: ny });
      return;
    }
    shot.x = nx;
    shot.y = ny;
    return;
  }
  const cx = shot.x + (nx - shot.x) * contact.t;
  const cy = shot.y + (ny - shot.y) * contact.t;
  slice.shot = null;
  if (contact.enemy) {
    const enemy = contact.enemy;
    const health = enemy.takeDamage(slice.shotDamage);
    events.push({
      type: "enemy-hit",
      at: at(),
      enemy: enemy.id,
      variant: enemy.variant,
      x: cx,
      y: cy,
      health,
    });
    return;
  }
  const wall = contact.wall;
  if (wall === null) {
    events.push({ type: "wall-hit", at: at(), element: "boundary", column: null, row: null, x: cx, y: cy, damaged: false, destroyed: false });
    return;
  }
  let destroyed = false;
  if (wall.destructible) {
    wall.health -= slice.shotDamage;
    if (wall.health <= 0) {
      wall.alive = false;
      destroyed = true;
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
    damaged: wall.destructible,
    destroyed,
  });
  if (!destroyed) return;
  slice.counters.wallsRemoved += 1;
  if (wall.element === "brick") slice.counters.bricksRemoved += 1;
  events.push({ type: "wall-destroyed", at: at(), element: wall.element, column: wall.column, row: wall.row, x: cx, y: cy });
  if (wall.element === "eagle") {
    slice.outcome = "game-over";
    events.push({ type: "game-over", at: at(), cause: "eagle" });
  }
}

function stepEnemies(slice, dt, events, at) {
  reapEnemies(slice, events, at);
  for (const enemy of slice.enemies) {
    if (!enemy.alive) continue;
    if (enemy.frozen) {
      enemy.frozenTimer -= dt;
      if (enemy.frozenTimer <= 0) enemy.frozen = false;
      continue;
    }
    if (enemy.fireCooldown > 0) enemy.fireCooldown -= dt;
    enemy.thinkTime -= dt;
    if (enemy.thinkTime <= 0) {
      thinkEnemy(slice, enemy, events, at);
      enemy.thinkTime = ENEMY_AI.thinkInterval;
    }
    enemy.directionChangeTime -= dt;
    if (enemy.directionChangeTime <= 0) {
      enemy.direction = randomEnemyDirection(slice);
      enemy.directionChangeTime = ENEMY_AI.directionChangeInterval;
    }
    moveEnemy(slice, enemy, dt, events, at);
  }
}

function reapEnemies(slice, events, at) {
  for (const enemy of [...slice.enemies]) {
    if (enemy.alive) continue;
    const index = slice.enemies.indexOf(enemy);
    if (index >= 0) slice.enemies.splice(index, 1);
    slice.counters.enemiesDestroyed += 1;
    slice.effects.push({
      id: `${enemy.id}-explosion`,
      type: "enemy-explosion",
      enemy: enemy.id,
      x: enemy.x,
      y: enemy.y,
      age: 0,
      lifetime: ENEMY_AI.explosionLifetime,
    });
    events.push({
      type: "enemy-destroyed",
      at: at(),
      enemy: enemy.id,
      variant: enemy.variant,
      x: enemy.x,
      y: enemy.y,
    });
  }
}

function thinkEnemy(slice, enemy, events, at) {
  enemy.target = enemyTarget(slice);
  if (!enemy.target || enemy.fireCooldown > 0) return;
  const dx = enemy.target.x - enemy.x;
  const dy = enemy.target.y - enemy.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= 0) return;
  const toTarget = { x: dx / distance, y: dy / distance };
  const dot = enemy.direction.x * toTarget.x + enemy.direction.y * toTarget.y;
  if (dot > ENEMY_AI.aimDot) {
    fireEnemyShot(slice, enemy, events, at);
    return;
  }
  if (enemyRoll(slice) < ENEMY_AI.steerChance) {
    enemy.direction = toTarget;
    enemy.directionChangeTime = ENEMY_AI.directionChangeInterval;
  }
}

function enemyTarget(slice) {
  const player = slice.player;
  if (player && player.active !== false) return player;
  return null;
}

function moveEnemy(slice, enemy, dt, events, at) {
  const nx = enemy.x + enemy.direction.x * enemy.speed * dt;
  const ny = enemy.y + enemy.direction.y * enemy.speed * dt;
  const contact = sweepTank(slice, enemy, enemy.x, enemy.y, nx, ny);
  if (contact === null || contact >= 1) {
    enemy.x = nx;
    enemy.y = ny;
    return;
  }
  enemy.x += (nx - enemy.x) * contact;
  enemy.y += (ny - enemy.y) * contact;
  enemy.direction = randomEnemyDirection(slice);
  if (enemyRoll(slice) < ENEMY_AI.collisionShootChance && enemy.fireCooldown <= 0) {
    fireEnemyShot(slice, enemy, events, at);
  }
}

function sweepTank(slice, self, x0, y0, x1, y1) {
  let best = null;
  const wallReach = TANK_HALF_EXTENT + WALL_HALF_EXTENT;
  if (slice.stage) {
    for (const wall of slice.stage.walls.values()) {
      if (!wall.alive || wall.passable) continue;
      const t = segmentContact(
        x0,
        y0,
        x1,
        y1,
        wall.x - wallReach,
        wall.y - wallReach,
        wallReach * 2,
        wallReach * 2,
      );
      if (t !== null && (best === null || t < best)) best = t;
    }
  }
  const faces = innerTankFaces(slice);
  const exit = exitRectContact(x0, y0, x1, y1, faces.minX, faces.minY, faces.maxX, faces.maxY);
  if (exit !== null && (best === null || exit < best)) best = exit;
  const tankReach = TANK_HALF_EXTENT * 2;
  for (const blocker of tankBlockers(slice, self)) {
    const t = segmentContact(
      x0,
      y0,
      x1,
      y1,
      blocker.x - tankReach,
      blocker.y - tankReach,
      tankReach * 2,
      tankReach * 2,
    );
    if (t !== null && (best === null || t < best)) best = t;
  }
  return best;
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

function fireEnemyShot(slice, enemy, events, at) {
  enemy.fireCooldown = enemy.fireRate;
  slice.counters.enemyShotsFired += 1;
  const shot = {
    id: `eshot-${slice.counters.enemyShotsFired}`,
    enemy: enemy.id,
    x: enemy.x,
    y: enemy.y,
    dx: enemy.direction.x,
    dy: enemy.direction.y,
    damage: enemy.damage,
    age: 0,
  };
  slice.enemyShots.push(shot);
  events.push({
    type: "enemy-shot-fired",
    at: at(),
    id: shot.id,
    enemy: enemy.id,
    x: shot.x,
    y: shot.y,
    direction: { x: shot.dx, y: shot.dy },
    damage: shot.damage,
  });
}

function stepEnemyShots(slice, dt, events, at) {
  const size = WALL_HALF_EXTENT * 2;
  const tankSize = TANK_HALF_EXTENT * 2;
  for (const shot of [...slice.enemyShots]) {
    shot.age += dt;
    const nx = shot.x + shot.dx * ENEMY_AI.bulletSpeed * dt;
    const ny = shot.y + shot.dy * ENEMY_AI.bulletSpeed * dt;
    let contact = null;
    if (slice.stage) {
      for (const wall of slice.stage.walls.values()) {
        if (!wall.alive || wall.shotPasses) continue;
        const t = segmentContact(shot.x, shot.y, nx, ny, wall.x - WALL_HALF_EXTENT, wall.y - WALL_HALF_EXTENT, size, size);
        if (t !== null && (contact === null || t < contact.t)) contact = { t, kind: "wall", wall };
      }
      const boundary = boundaryContact(shot.x, shot.y, nx, ny, BOUNDARY_INNER_FACE);
      if (boundary !== null && (contact === null || boundary < contact.t)) {
        contact = { t: boundary, kind: "boundary" };
      }
    }
    const player = slice.player;
    if (player && player.active !== false) {
      const t = segmentContact(
        shot.x,
        shot.y,
        nx,
        ny,
        player.x - TANK_HALF_EXTENT,
        player.y - TANK_HALF_EXTENT,
        tankSize,
        tankSize,
      );
      if (t !== null && (contact === null || t < contact.t)) contact = { t, kind: "player" };
    }
    if (contact === null) {
      if (!insideBounds(nx, ny, slice.bounds) || shot.age >= ENEMY_AI.bulletLifetime) {
        removeEnemyShot(slice, shot);
        events.push({ type: "enemy-shot-expired", at: at(), id: shot.id, x: nx, y: ny });
        continue;
      }
      shot.x = nx;
      shot.y = ny;
      if (slice.shot && Math.abs(shot.x - slice.shot.x) <= ENEMY_AI.bulletContact && Math.abs(shot.y - slice.shot.y) <= ENEMY_AI.bulletContact) {
        const px = (shot.x + slice.shot.x) / 2;
        const py = (shot.y + slice.shot.y) / 2;
        const id = shot.id;
        const enemy = shot.enemy;
        slice.shot = null;
        removeEnemyShot(slice, shot);
        events.push({ type: "shot-collided", at: at(), x: px, y: py, id, enemy });
      }
      continue;
    }
    const cx = shot.x + (nx - shot.x) * contact.t;
    const cy = shot.y + (ny - shot.y) * contact.t;
    removeEnemyShot(slice, shot);
    if (contact.kind === "player") {
      const health = damageTarget(player, shot.damage);
      events.push({ type: "player-hit", at: at(), x: cx, y: cy, damage: shot.damage, enemy: shot.enemy, health });
      continue;
    }
    if (contact.kind === "boundary") {
      events.push({ type: "wall-hit", at: at(), element: "boundary", column: null, row: null, x: cx, y: cy, damaged: false, destroyed: false, source: "enemy", enemy: shot.enemy });
      continue;
    }
    const wall = contact.wall;
    let destroyed = false;
    if (wall.destructible) {
      wall.health -= shot.damage;
      if (wall.health <= 0) {
        wall.alive = false;
        destroyed = true;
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
      damaged: wall.destructible,
      destroyed,
      source: "enemy",
      enemy: shot.enemy,
    });
    if (!destroyed) continue;
    slice.counters.wallsRemoved += 1;
    if (wall.element === "brick") slice.counters.bricksRemoved += 1;
    events.push({ type: "wall-destroyed", at: at(), element: wall.element, column: wall.column, row: wall.row, x: cx, y: cy, source: "enemy", enemy: shot.enemy });
    if (wall.element === "eagle") {
      slice.outcome = "game-over";
      events.push({ type: "game-over", at: at(), cause: "eagle" });
    }
  }
}

function removeEnemyShot(slice, shot) {
  const index = slice.enemyShots.indexOf(shot);
  if (index >= 0) slice.enemyShots.splice(index, 1);
}

function randomEnemyDirection(slice) {
  return ENEMY_DIRECTIONS[Math.floor(enemyRoll(slice) * ENEMY_DIRECTIONS.length) % ENEMY_DIRECTIONS.length];
}

function enemyRoll(slice) {
  return (slice.enemyRng ?? Math.random)();
}

function normalizeEnemyDirection(direction) {
  if (direction === null || direction === undefined) return null;
  if (typeof direction === "string") {
    const vector = DIRECTIONS[direction];
    if (!vector) {
      throw new Error(`unknown enemy direction: ${direction}`);
    }
    return { x: vector.x, y: vector.y };
  }
  const x = direction.x ?? 0;
  const y = direction.y ?? 0;
  const length = Math.hypot(x, y);
  if (!Number.isFinite(length) || length <= 0) {
    throw new Error("enemy direction must be a non-zero vector");
  }
  return { x: x / length, y: y / length };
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
  return tmax <= 0 ? null : tmin;
}
