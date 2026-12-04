export const DIRECTIONS = Object.freeze({
  up: Object.freeze({ x: 0, y: -1 }),
  down: Object.freeze({ x: 0, y: 1 }),
  left: Object.freeze({ x: -1, y: 0 }),
  right: Object.freeze({ x: 1, y: 0 }),
});

export const DEFAULT_BOUNDS = Object.freeze({ x: -20, y: -20, w: 40, h: 40 });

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
    bounds: { x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h },
    playerSpeed: options.playerSpeed ?? 5,
    shotSpeed: options.shotSpeed ?? 15,
    counters: { shotsFired: 0, bricksRemoved: 0 },
  };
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
  slice.time += dt;
  return events;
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
