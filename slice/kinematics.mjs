import {
  circleContact,
  createSpatialHash,
  pointInPolygon,
  pointInShape,
  prepareShape,
  queryCircle,
  stepRotation,
  turnToward,
} from "./geom.mjs";
import { COLLISION, DRIVE, GRIP, HULLS, SIM, SLOPE, SPECIALISTS, TANK, TERRAIN } from "./tuning.mjs";

const DEG = Math.PI / 180;
const BACK_STEP_COS = Math.cos(DRIVE.backStepAngle * DEG);
const derivedHulls = new WeakMap();
const heading = { x: 0, y: 0 };
const contact = { nx: 0, ny: 0 };

function derive(hull) {
  let d = derivedHulls.get(hull);
  if (!d) {
    d = {
      turn: stepRotation(hull.turnRate * DEG * SIM.dt),
      turnSlow: stepRotation(hull.turnRate * (1 + (hull.slowTurnBoost ?? DRIVE.slowTurnBoost)) * DEG * SIM.dt),
      turret: stepRotation(hull.turretRate * DEG * SIM.dt),
      factored: new Map(),
      eased: new Map(),
    };
    derivedHulls.set(hull, d);
  }
  return d;
}

function hullOf(tank) {
  const hull = HULLS[tank.hull];
  if (!hull) throw new Error(`unknown hull ${tank.hull}`);
  return hull;
}

function prepareRamp(ramp, index) {
  const [ox, oy] = ramp.origin;
  const [ax, ay] = ramp.axis;
  const l = Math.sqrt(ax * ax + ay * ay);
  if (!(l > 0) || !(ramp.length > 0)) throw new Error(`ramp ${ramp.id ?? index} needs an axis and a length`);
  return {
    id: ramp.id ?? index,
    from: ramp.from,
    to: ramp.to,
    area: prepareShape({ polygon: ramp.polygon }),
    ox,
    oy,
    ax: ax / l,
    ay: ay / l,
    length: ramp.length,
  };
}

export function createWorld(arena) {
  const solids = arena.solids ?? [];
  const shapes = solids.map((solid, i) => {
    if (!Number.isInteger(solid.tierMask)) throw new Error(`solid ${solid.id ?? i} has no tierMask`);
    return prepareShape(solid.shape);
  });
  return {
    arena,
    shapes,
    masks: Int32Array.from(solids, (s) => s.tierMask),
    hash: createSpatialHash(shapes, COLLISION.cell),
    ramps: (arena.ramps ?? []).map(prepareRamp),
    tiers: arena.tiers ?? [],
    surfaces: (arena.surfaces ?? []).map((s) => ({ kind: s.kind, shape: s.shape, box: shapeReach(s.shape) })),
    currents: (arena.water ?? []).filter((w) => w.flow && (w.flow[0] !== 0 || w.flow[1] !== 0)),
    spins: [],
    candidates: [],
  };
}

function shapeReach(shape) {
  if (shape.circle) {
    const [x, y, r] = shape.circle;
    return [x - r, y - r, x + r, y + r];
  }
  if (shape.capsule) {
    const [x0, y0, x1, y1, r] = shape.capsule;
    return [Math.min(x0, x1) - r, Math.min(y0, y1) - r, Math.max(x0, x1) + r, Math.max(y0, y1) + r];
  }
  const xs = shape.polygon.map((p) => p[0]);
  const ys = shape.polygon.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function insideConvex(p, x, y) {
  for (let i = 0; i < p.n; i += 1) {
    if ((x - p.xs[i]) * p.nx[i] + (y - p.ys[i]) * p.ny[i] > 0) return false;
  }
  return true;
}

export function rampAt(world, x, y) {
  for (let i = 0; i < world.ramps.length; i += 1) {
    const r = world.ramps[i];
    if (insideConvex(r.area, x, y)) return r;
  }
  return null;
}

export function rampParam(ramp, x, y) {
  const s = ((x - ramp.ox) * ramp.ax + (y - ramp.oy) * ramp.ay) / ramp.length;
  return s < 0 ? 0 : s > 1 ? 1 : s;
}

function rampHeight(ramp, s) {
  return (ramp.from + (ramp.to - ramp.from) * s) * TERRAIN.tierHeight;
}

export function tierAt(world, x, y) {
  const ramp = rampAt(world, x, y);
  if (ramp) return rampParam(ramp, x, y) < 0.5 ? ramp.from : ramp.to;
  let tier = 0;
  for (const region of world.tiers) {
    if (region.tier > tier && pointInShape(region.shape, x, y)) tier = region.tier;
  }
  return tier;
}

export function heightAt(world, x, y) {
  const ramp = rampAt(world, x, y);
  if (ramp) return rampHeight(ramp, rampParam(ramp, x, y));
  return tierAt(world, x, y) * TERRAIN.tierHeight;
}

export function surfaceAt(world, x, y) {
  for (let i = world.surfaces.length - 1; i >= 0; i -= 1) {
    const s = world.surfaces[i];
    const b = s.box;
    if (x < b[0] || y < b[1] || x > b[2] || y > b[3]) continue;
    if (pointInShape(s.shape, x, y)) return s.kind;
  }
  return TERRAIN.defaultSurface;
}

export function currentAt(world, x, y) {
  for (let i = 0; i < world.currents.length; i += 1) {
    const w = world.currents[i];
    if (w.depth === "ford" && pointInShape(w.shape, x, y)) return w.flow;
  }
  return null;
}

export function spinAt(world, x, y) {
  const spins = world.spins;
  if (!spins) return null;
  for (let i = 0; i < spins.length; i += 1) {
    const s = spins[i];
    const dx = x - s.x;
    const dy = y - s.y;
    if (dx * dx + dy * dy <= s.r2) return s;
  }
  return null;
}

export function carryTank(world, tank) {
  const s = spinAt(world, tank.x, tank.y);
  if (!s) return false;
  const dx = tank.x - s.x;
  const dy = tank.y - s.y;
  tank.x = s.x + dx * s.cos - dy * s.sin;
  tank.y = s.y + dx * s.sin + dy * s.cos;
  const fx = tank.fx * s.cos - tank.fy * s.sin;
  const fy = tank.fx * s.sin + tank.fy * s.cos;
  const l = Math.sqrt(fx * fx + fy * fy);
  tank.fx = fx / l;
  tank.fy = fy / l;
  const vx = tank.vx * s.cos - tank.vy * s.sin;
  tank.vy = tank.vx * s.sin + tank.vy * s.cos;
  tank.vx = vx;
  return true;
}

export function createTank(world, spec) {
  const fx = spec.fx ?? 0;
  const fy = spec.fy ?? 1;
  const l = Math.sqrt(fx * fx + fy * fy);
  const tank = {
    id: spec.id,
    faction: spec.faction ?? "player",
    hull: spec.hull ?? "vanguard",
    x: spec.x,
    y: spec.y,
    tier: spec.tier ?? tierAt(world, spec.x, spec.y),
    h: 0,
    fx: fx / l,
    fy: fy / l,
    tx: fx / l,
    ty: fy / l,
    vx: 0,
    vy: 0,
    drive: 0,
    reverseTimer: 0,
  };
  hullOf(tank);
  updateTier(world, tank);
  return tank;
}

function slopeFactor(world, tank, sign) {
  const ramp = rampAt(world, tank.x, tank.y);
  if (!ramp || ramp.to === ramp.from) return 1;
  const up = ramp.to > ramp.from ? 1 : -1;
  const a = sign * up * (tank.fx * ramp.ax + tank.fy * ramp.ay);
  return a > 0 ? 1 + SLOPE.up * a : 1 - SLOPE.down * a;
}

function turretStep(d, hull, f) {
  let r = d.factored.get(f);
  if (!r) {
    r = stepRotation(hull.turretRate * f * DEG * SIM.dt);
    d.factored.set(f, r);
  }
  return r;
}

function easedTurn(d, hull, f) {
  let r = d.eased.get(f);
  if (!r) {
    r = stepRotation(hull.turnRate * f * DEG * SIM.dt);
    d.eased.set(f, r);
  }
  return r;
}

export function slewTurret(tank, ax, ay) {
  const l = Math.sqrt(ax * ax + ay * ay);
  if (l === 0) return true;
  const hull = hullOf(tank);
  const d = derive(hull);
  const f = (tank.mods?.turret ?? 1) * (tank.pace?.turret ?? 1);
  const rot = f === 1 ? d.turret : turretStep(d, hull, f);
  const done = turnToward(heading, tank.tx, tank.ty, ax / l, ay / l, rot.cos, rot.sin);
  tank.tx = heading.x;
  tank.ty = heading.y;
  return done;
}

export function driveTank(world, tank, action) {
  const hull = hullOf(tank);
  const d = derive(hull);
  const dt = SIM.dt;
  const mods = tank.mods;
  const top = hull.topSpeed * (mods?.speed ?? 1) * (tank.pace?.speed ?? 1) * (tank.rallied === undefined ? 1 : SPECIALISTS.command.speed);
  const mx = action?.move?.x ?? 0;
  const my = action?.move?.y ?? 0;
  const ml = Math.sqrt(mx * mx + my * my);
  const stick = ml > DRIVE.axisMax ? 1 : ml / DRIVE.axisMax;
  let target = 0;
  if (ml > 0) {
    const dx = mx / ml;
    const dy = my / ml;
    const behind = tank.fx * dx + tank.fy * dy < BACK_STEP_COS;
    const held = behind && action.hold === true;
    if (held || (behind && tank.reverseTimer < hull.backStepGrace - dt / 2)) {
      tank.reverseTimer = held ? 0 : tank.reverseTimer + dt;
      target = -top * (mods?.reverse ?? hull.reverseShare) * stick;
    } else {
      if (!behind) tank.reverseTimer = 0;
      const speed = Math.sqrt(tank.vx * tank.vx + tank.vy * tank.vy);
      const rot = action.turn !== undefined ? easedTurn(d, hull, action.turn) : speed < DRIVE.slowTurnBelow * top ? d.turnSlow : d.turn;
      turnToward(heading, tank.fx, tank.fy, dx, dy, rot.cos, rot.sin);
      tank.fx = heading.x;
      tank.fy = heading.y;
      const c = tank.fx * dx + tank.fy * dy;
      if (c > 0) target = top * stick * c * Math.sqrt(c);
    }
  } else {
    tank.reverseTimer = 0;
  }
  if (target !== 0 && mods?.slope !== true) target *= slopeFactor(world, tank, target > 0 ? 1 : -1);

  let u = tank.drive;
  if (u < target) u = Math.min(target, u + (u >= 0 ? hull.accel : hull.brake) * dt);
  else if (u > target) u = Math.max(target, u - (u <= 0 ? hull.accel : hull.brake) * dt);
  tank.drive = u;

  const grip = mods?.grip === true ? 1 : GRIP[surfaceAt(world, tank.x, tank.y)];
  const lateral = (tank.vx * -tank.fy + tank.vy * tank.fx) * (1 - grip);
  tank.vx = u * tank.fx - lateral * tank.fy;
  tank.vy = u * tank.fy + lateral * tank.fx;
  tank.x += tank.vx * dt;
  tank.y += tank.vy * dt;
  const flow = currentAt(world, tank.x, tank.y);
  if (flow) {
    tank.x += flow[0] * dt;
    tank.y += flow[1] * dt;
  }
  carryTank(world, tank);

  const aim = action?.aim;
  if (aim) slewTurret(tank, aim.x, aim.y);
}

function deepestContact(world, x, y, r, bit) {
  const list = world.candidates;
  queryCircle(world.hash, x, y, r, list);
  let best = -Infinity;
  let bnx = 0;
  let bny = 0;
  for (let k = 0; k < list.length; k += 1) {
    const i = list[k];
    if ((world.masks[i] & bit) === 0) continue;
    const depth = circleContact(contact, world.shapes[i], x, y, r);
    if (depth > best) {
      best = depth;
      bnx = contact.nx;
      bny = contact.ny;
    }
  }
  contact.nx = bnx;
  contact.ny = bny;
  return best;
}

export function staticPenetration(world, tank) {
  return Math.max(0, deepestContact(world, tank.x, tank.y, tank.body ?? TANK.radius, 1 << tank.tier));
}

const CLEAR_DIRS = Object.freeze([
  [1, 0],
  [Math.SQRT1_2, Math.SQRT1_2],
  [0, 1],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [-1, 0],
  [-Math.SQRT1_2, -Math.SQRT1_2],
  [0, -1],
  [Math.SQRT1_2, -Math.SQRT1_2],
]);

export function placeClear(world, tank) {
  const r = tank.body ?? TANK.radius;
  const bit = 1 << tank.tier;
  if (deepestContact(world, tank.x, tank.y, r, bit) <= COLLISION.slop) return false;
  const nx = contact.nx;
  const ny = contact.ny;
  const outline = world.arena.outline;
  const rings = Math.round(COLLISION.clearReach / COLLISION.clearStep);
  for (let ring = 1; ring <= rings; ring += 1) {
    const d = ring * COLLISION.clearStep;
    let bx = 0;
    let by = 0;
    let best = -Infinity;
    for (const [ux, uy] of CLEAR_DIRS) {
      const x = tank.x + ux * d;
      const y = tank.y + uy * d;
      if (outline && !pointInPolygon(outline, x, y)) continue;
      if (tierAt(world, x, y) !== tank.tier) continue;
      if (deepestContact(world, x, y, r, bit) > COLLISION.slop) continue;
      const dot = ux * nx + uy * ny;
      if (dot > best) {
        best = dot;
        bx = x;
        by = y;
      }
    }
    if (best > -Infinity) {
      tank.x = bx;
      tank.y = by;
      tank.vx = 0;
      tank.vy = 0;
      return true;
    }
  }
  return false;
}

export function resolveStatic(world, tank, safeX, safeY) {
  const r = tank.body ?? TANK.radius;
  const bit = 1 << tank.tier;
  for (let pass = 0; pass <= COLLISION.staticPasses; pass += 1) {
    const depth = deepestContact(world, tank.x, tank.y, r, bit);
    if (depth <= COLLISION.slop) return true;
    if (pass === COLLISION.staticPasses) break;
    const nx = contact.nx;
    const ny = contact.ny;
    tank.x += nx * depth;
    tank.y += ny * depth;
    const vn = tank.vx * nx + tank.vy * ny;
    if (vn < 0) {
      tank.vx -= vn * nx;
      tank.vy -= vn * ny;
    }
  }
  tank.x = safeX;
  tank.y = safeY;
  tank.vx = 0;
  tank.vy = 0;
  return false;
}

export function separateTanks(tanks, order) {
  for (let p = 0; p < order.length; p += 1) {
    const a = tanks[order[p]];
    for (let q = p + 1; q < order.length; q += 1) {
      const b = tanks[order[q]];
      const r2 = (a.body ?? TANK.radius) + (b.body ?? TANK.radius);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2 * r2) continue;
      const d = Math.sqrt(d2);
      const nx = d > 0 ? dx / d : 1;
      const ny = d > 0 ? dy / d : 0;
      const overlap = r2 - d;
      const ma = hullOf(a).mass;
      const mb = hullOf(b).mass;
      const gives = a.faction === b.faction && (a.yields === true) !== (b.yields === true);
      const shareA = gives ? (a.yields === true ? 1 : 0) : mb / (ma + mb);
      const shareB = gives ? 1 - shareA : ma / (ma + mb);
      if (a.faction === b.faction && (a.faction === "enemy" || a.fixed === true || b.fixed === true)) {
        const push = overlap * COLLISION.softShare;
        const shear = overlap * COLLISION.softShear;
        a.x -= (nx * push - ny * shear) * shareA;
        a.y -= (ny * push + nx * shear) * shareA;
        b.x += (nx * push - ny * shear) * shareB;
        b.y += (ny * push + nx * shear) * shareB;
        continue;
      }
      a.x -= nx * overlap * shareA;
      a.y -= ny * overlap * shareA;
      b.x += nx * overlap * shareB;
      b.y += ny * overlap * shareB;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        a.vx += nx * rel * shareA;
        a.vy += ny * rel * shareA;
        b.vx -= nx * rel * shareB;
        b.vy -= ny * rel * shareB;
      }
    }
  }
}

export function updateTier(world, tank) {
  const ramp = rampAt(world, tank.x, tank.y);
  if (ramp) {
    const s = rampParam(ramp, tank.x, tank.y);
    tank.tier = s < 0.5 ? ramp.from : ramp.to;
    tank.h = rampHeight(ramp, s);
  } else {
    tank.h = tank.tier * TERRAIN.tierHeight;
  }
}

export function tankOrder(tanks) {
  const order = tanks.map((_, i) => i);
  order.sort((i, j) => (tanks[i].id < tanks[j].id ? -1 : tanks[i].id > tanks[j].id ? 1 : 0));
  return order;
}

export function stepTanks(world, tanks, actions) {
  const order = tankOrder(tanks).filter((i) => tanks[i].flies !== true);
  const n = order.length;
  const safe = new Float64Array(2 * tanks.length);
  for (let k = 0; k < n; k += 1) {
    const i = order[k];
    safe[2 * i] = tanks[i].x;
    safe[2 * i + 1] = tanks[i].y;
    driveTank(world, tanks[i], actions?.[i]);
  }
  let wedged = 0;
  for (let pass = 0; pass < COLLISION.pairPasses; pass += 1) {
    separateTanks(tanks, order);
    for (let k = 0; k < n; k += 1) {
      const i = order[k];
      if (!resolveStatic(world, tanks[i], safe[2 * i], safe[2 * i + 1])) wedged += 1;
    }
  }
  for (const tank of tanks) updateTier(world, tank);
  return wedged;
}
