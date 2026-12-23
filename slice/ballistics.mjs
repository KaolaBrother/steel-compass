import { SHAPE_CAPSULE, SHAPE_CIRCLE, queryCircle } from "./geom.mjs";
import { createWorld, heightAt } from "./kinematics.mjs";
import { ARENA, ARMOUR, BIG_GUN, COPTER, GUNS, SHELL, SIM, SPLASH, TANK, TERRAIN, UNITS } from "./tuning.mjs";

const DEG = Math.PI / 180;
const REAR_COS = Math.cos(ARMOUR.rearArc * DEG);
const RICOCHET_COS = Math.cos(SHELL.ricochetAngle * DEG);
const FRONT_COS = Object.freeze(
  Object.fromEntries(Object.entries(UNITS).map(([unit, u]) => [unit, Math.cos((u.frontArc ?? ARMOUR.frontArc) * DEG)])),
);
const ARMOUR_ORDER = Object.freeze(Object.keys(ARMOUR.classes));
const DEFAULT_FRONT_COS = Math.cos(ARMOUR.frontArc * DEG);
const HALF_LENGTH = TANK.hitbox.length / 2;
const HALF_WIDTH = TANK.hitbox.width / 2;
const STEP_UP = TERRAIN.tierHeight / 2;
const CLIFF_PROBE = 2 * (ARENA.cliffRadius + SHELL.radius) + 0.05;
const MAX_TIER = ARENA.tiers - 1;

const KIND_BOUNDARY = 0;
const KIND_CLIFF = 1;
const KIND_WATER = 2;
const KIND_LOW = 3;
const KIND_FULL = 4;

const HIT_NONE = 0;
const HIT_TANK = 1;
const HIT_SOLID = 2;

const ray = { s: 0, nx: 0, ny: 0 };
const edge = { s: 0, nx: 0, ny: 0 };
const best = { kind: HIT_NONE, s: 0, nx: 0, ny: 0, tank: null, solid: -1 };

function lowestBit(mask) {
  let t = 0;
  while (t < 31 && (mask & (1 << t)) === 0) t += 1;
  return t;
}

function solidKind(s) {
  if (s.material === "boundary") return KIND_BOUNDARY;
  if (s.material === "cliff") return KIND_CLIFF;
  if (s.material === "water" || s.height === "none") return KIND_WATER;
  if (s.height === "low") return KIND_LOW;
  return KIND_FULL;
}

export function createBallistics(arena, world = createWorld(arena)) {
  const solids = arena.solids ?? [];
  const n = solids.length;
  const kind = new Uint8Array(n);
  const base = new Int8Array(n);
  const prop = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i += 1) {
    base[i] = lowestBit(solids[i].tierMask);
    kind[i] = solidKind(solids[i]);
  }
  for (const p of arena.props ?? []) {
    for (const id of p.solids ?? []) prop[id] = p.id;
  }
  return { arena, world, solids, kind, base, prop, list: [] };
}

export function refreshSolid(ctx, i) {
  ctx.kind[i] = solidKind(ctx.solids[i]);
}

export function createShellState() {
  return { shells: [], nextShellId: 1 };
}

export function armTank(tank, unit) {
  const u = UNITS[unit];
  if (!u) throw new Error(`unknown unit ${unit}`);
  tank.unit = unit;
  tank.armor = u.armor;
  tank.gun = u.gun;
  tank.sp = u.sp;
  tank.spMax = u.sp;
  tank.invincible = tank.invincible ?? 0;
  return tank;
}

function tierOfHeight(h) {
  const t = Math.round(h / TERRAIN.tierHeight);
  return t < 0 ? 0 : t > MAX_TIER ? MAX_TIER : t;
}

export function fireShell(state, tank, events, opts = {}) {
  const gun = GUNS[opts.gun ?? tank.gun];
  if (!gun) throw new Error(`unknown gun ${opts.gun ?? tank.gun}`);
  const dx0 = opts.dx ?? tank.tx;
  const dy0 = opts.dy ?? tank.ty;
  const l = Math.sqrt(dx0 * dx0 + dy0 * dy0);
  const h = opts.h ?? tank.h;
  const shell = {
    id: state.nextShellId,
    owner: tank.id,
    faction: tank.faction,
    x: opts.x ?? tank.x,
    y: opts.y ?? tank.y,
    h,
    dx: dx0 / l,
    dy: dy0 / l,
    speed: opts.speed ?? gun.speed,
    damage: opts.damage ?? gun.damage,
    radius: SHELL.radius,
    originTier: opts.originTier ?? tank.tier,
    tier: tierOfHeight(h),
    bounces: SHELL.bounces + (tank.mods?.bounces ?? 0),
    pierced: -1,
    range: opts.range ?? SHELL.range,
    bounced: false,
    bounceDamage: tank.mods?.bounceDamage ?? 1,
    frontShift: tank.mods?.frontShift ?? 0,
    splash: Math.max(tank.mods?.splash ?? 0, opts.splash ?? 0),
    he: tank.mods?.he === true,
    pierceFront: opts.pierceFront === true,
    ...(opts.kind ? { kind: opts.kind } : {}),
    ...(opts.breach ? { breach: true } : {}),
    ...(opts.high ? { high: true } : {}),
    ...(opts.from ? { from: opts.from } : {}),
    ...(tank.mods?.ignite && opts.kind === "drone" ? { ignite: true } : {}),
    ...(tank.mods?.flank && opts.kind !== "drone" ? { flank: tank.mods.flank } : {}),
  };
  state.nextShellId += 1;
  state.shells.push(shell);
  events?.push({
    type: "shot-fired",
    at: opts.at ?? null,
    shell: shell.id,
    x: shell.x,
    y: shell.y,
    heading: { x: shell.dx, y: shell.dy },
    source: shell.faction,
    owner: shell.owner,
    ...(opts.kind ? { kind: opts.kind } : {}),
  });
  return shell;
}

function rayCircle(out, px, py, ux, uy, len, cx, cy, r) {
  const mx = px - cx;
  const my = py - cy;
  const b = mx * ux + my * uy;
  const c = mx * mx + my * my - r * r;
  if (c <= 0) {
    if (b >= 0) return false;
    const d = Math.sqrt(mx * mx + my * my);
    out.s = 0;
    out.nx = d > 0 ? mx / d : -ux;
    out.ny = d > 0 ? my / d : -uy;
    return true;
  }
  if (b >= 0) return false;
  const disc = b * b - c;
  if (disc < 0) return false;
  const s = -b - Math.sqrt(disc);
  if (s > len) return false;
  out.s = s < 0 ? 0 : s;
  out.nx = (mx + ux * out.s) / r;
  out.ny = (my + uy * out.s) / r;
  return true;
}

function raySegment(out, px, py, ux, uy, len, x0, y0, dx, dy, len2, r) {
  if (len2 === 0) return rayCircle(out, px, py, ux, uy, len, x0, y0, r);
  let t = ((px - x0) * dx + (py - y0) * dy) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const mx = px - (x0 + dx * t);
  const my = py - (y0 + dy * t);
  const m2 = mx * mx + my * my;
  if (m2 <= r * r) {
    if (mx * ux + my * uy >= 0) return false;
    const d = Math.sqrt(m2);
    out.s = 0;
    out.nx = d > 0 ? mx / d : -ux;
    out.ny = d > 0 ? my / d : -uy;
    return true;
  }
  let found = false;
  out.s = Infinity;
  const l = Math.sqrt(len2);
  const ex = dx / l;
  const ey = dy / l;
  const h0 = (px - x0) * -ey + (py - y0) * ex;
  const k = ux * -ey + uy * ex;
  if (k !== 0 && (h0 > r || h0 < -r)) {
    const side = h0 > 0 ? 1 : -1;
    const s = (side * r - h0) / k;
    if (s >= 0 && s <= len) {
      const q = (px + ux * s - x0) * ex + (py + uy * s - y0) * ey;
      if (q >= 0 && q <= l) {
        out.s = s;
        out.nx = -ey * side;
        out.ny = ex * side;
        found = true;
      }
    }
  }
  if (rayCircle(edge, px, py, ux, uy, len, x0, y0, r) && edge.s < out.s) {
    out.s = edge.s;
    out.nx = edge.nx;
    out.ny = edge.ny;
    found = true;
  }
  if (rayCircle(edge, px, py, ux, uy, len, x0 + dx, y0 + dy, r) && edge.s < out.s) {
    out.s = edge.s;
    out.nx = edge.nx;
    out.ny = edge.ny;
    found = true;
  }
  return found;
}

function rayPolygon(out, p, px, py, ux, uy, len, r) {
  let inside = true;
  let nearest = -Infinity;
  let nearestEdge = 0;
  let enter = 0;
  let leave = len;
  let enterEdge = -1;
  let crosses = true;
  for (let i = 0; i < p.n; i += 1) {
    const dist = (px - p.xs[i]) * p.nx[i] + (py - p.ys[i]) * p.ny[i];
    if (dist > 0) inside = false;
    if (dist > nearest) {
      nearest = dist;
      nearestEdge = i;
    }
    const den = ux * p.nx[i] + uy * p.ny[i];
    if (den === 0) {
      if (dist > 0) crosses = false;
      continue;
    }
    const t = -dist / den;
    if (den < 0) {
      if (t > enter) {
        enter = t;
        enterEdge = i;
      }
    } else if (t < leave) leave = t;
  }
  if (inside) {
    const nx = p.nx[nearestEdge];
    const ny = p.ny[nearestEdge];
    if (ux * nx + uy * ny >= 0) return false;
    out.s = 0;
    out.nx = nx;
    out.ny = ny;
    return true;
  }
  let found = false;
  out.s = Infinity;
  if (crosses && enterEdge >= 0 && enter <= leave) {
    out.s = enter;
    out.nx = p.nx[enterEdge];
    out.ny = p.ny[enterEdge];
    found = true;
  }
  if (r > 0) {
    for (let i = 0; i < p.n; i += 1) {
      const j = i + 1 === p.n ? 0 : i + 1;
      const ex = p.xs[j] - p.xs[i];
      const ey = p.ys[j] - p.ys[i];
      if (raySegment(edge, px, py, ux, uy, len, p.xs[i], p.ys[i], ex, ey, ex * ex + ey * ey, r) && edge.s < out.s) {
        out.s = edge.s;
        out.nx = edge.nx;
        out.ny = edge.ny;
        found = true;
      }
    }
  }
  return found;
}

export function rayShape(out, shape, px, py, ux, uy, len, r) {
  if (shape.kind === SHAPE_CIRCLE) return rayCircle(out, px, py, ux, uy, len, shape.x, shape.y, shape.r + r);
  if (shape.kind === SHAPE_CAPSULE) {
    return raySegment(out, px, py, ux, uy, len, shape.x0, shape.y0, shape.dx, shape.dy, shape.len2, shape.r + r);
  }
  return rayPolygon(out, shape, px, py, ux, uy, len, r);
}

function rayTank(out, tank, px, py, ux, uy, len, r) {
  const fx = tank.fx;
  const fy = tank.fy;
  const ox = px - tank.x;
  const oy = py - tank.y;
  const a = ox * fx + oy * fy;
  const b = -ox * fy + oy * fx;
  const ua = ux * fx + uy * fy;
  const ub = -ux * fy + uy * fx;
  const A = (tank.length === undefined ? HALF_LENGTH : tank.length / 2) + r;
  const B = (tank.width === undefined ? HALF_WIDTH : tank.width / 2) + r;
  if (a <= A && a >= -A && b <= B && b >= -B) {
    const alongA = A - (a < 0 ? -a : a) < B - (b < 0 ? -b : b);
    const sa = alongA ? (a < 0 ? -1 : 1) : 0;
    const sb = alongA ? 0 : b < 0 ? -1 : 1;
    if (sa * ua + sb * ub >= 0) return false;
    out.s = 0;
    out.nx = sa * fx - sb * fy;
    out.ny = sa * fy + sb * fx;
    return true;
  }
  let enter = -Infinity;
  let leave = Infinity;
  let fa = 0;
  let fb = 0;
  if (ua === 0) {
    if (a > A || a < -A) return false;
  } else {
    const t1 = (-A - a) / ua;
    const t2 = (A - a) / ua;
    const lo = t1 < t2 ? t1 : t2;
    const hi = t1 < t2 ? t2 : t1;
    if (lo > enter) {
      enter = lo;
      fa = ua > 0 ? -1 : 1;
      fb = 0;
    }
    if (hi < leave) leave = hi;
  }
  if (ub === 0) {
    if (b > B || b < -B) return false;
  } else {
    const t1 = (-B - b) / ub;
    const t2 = (B - b) / ub;
    const lo = t1 < t2 ? t1 : t2;
    const hi = t1 < t2 ? t2 : t1;
    if (lo > enter) {
      enter = lo;
      fa = 0;
      fb = ub > 0 ? -1 : 1;
    }
    if (hi < leave) leave = hi;
  }
  if (enter > leave || enter < 0 || enter > len) return false;
  out.s = enter;
  out.nx = fa * fx - fb * fy;
  out.ny = fa * fy + fb * fx;
  return true;
}

export function applyTankDamage(tank, damage, events, info) {
  return applyDamage(tank, damage, events, info);
}

export function rayTankHitbox(out, tank, px, py, ux, uy, len, clearance = 0) {
  return rayTank(out, tank, px, py, ux, uy, len, clearance);
}

export function armourZone(tank, ux, uy) {
  const along = ux * tank.fx + uy * tank.fy;
  if (-along >= (FRONT_COS[tank.unit] ?? DEFAULT_FRONT_COS)) return "front";
  if (along >= REAR_COS) return "rear";
  return "side";
}

function tankTargetable(shell, tank) {
  if (!(tank.sp > 0) || tank.id === shell.owner || tank.faction === shell.faction) return false;
  if (shell.high === true) return tank.flies === true;
  if (tank.air > COPTER.air.over) return false;
  return tank.flies === true || shell.h + STEP_UP > tank.h;
}

function trace(ctx, shell, px, py, ux, uy, len, tanks, active) {
  best.kind = HIT_NONE;
  best.s = Infinity;
  const r = shell.radius;
  for (let i = 0; i < tanks.length; i += 1) {
    const tank = tanks[i];
    if (!tankTargetable(shell, tank)) continue;
    if (rayTank(ray, tank, px, py, ux, uy, len, r) && ray.s < best.s) {
      best.kind = HIT_TANK;
      best.s = ray.s;
      best.nx = ray.nx;
      best.ny = ray.ny;
      best.tank = tank;
    }
  }
  if (shell.high === true) return best.kind;
  const world = ctx.world;
  const list = ctx.list;
  queryCircle(world.hash, px + ux * (len / 2), py + uy * (len / 2), len / 2 + r, list);
  for (let k = 0; k < list.length; k += 1) {
    const i = list[k];
    const kind = ctx.kind[i];
    if (kind === KIND_WATER || i === shell.pierced) continue;
    if (kind === KIND_LOW && shell.originTier > ctx.base[i]) continue;
    if (active && !active(i)) continue;
    if (!rayShape(ray, world.shapes[i], px, py, ux, uy, len, r) || ray.s >= best.s) continue;
    if (kind === KIND_CLIFF) {
      const cx = px + ux * ray.s + ux * CLIFF_PROBE;
      const cy = py + uy * ray.s + uy * CLIFF_PROBE;
      if (heightAt(world, cx, cy) <= shell.h + STEP_UP) continue;
    }
    best.kind = HIT_SOLID;
    best.s = ray.s;
    best.nx = ray.nx;
    best.ny = ray.ny;
    best.tank = null;
    best.solid = i;
  }
  return best.kind;
}

function settleHeight(ctx, shell) {
  const ground = heightAt(ctx.world, shell.x, shell.y);
  if (ground > shell.h) shell.h = ground;
  shell.tier = tierOfHeight(shell.h);
}

export function applyDamage(tank, damage, events, info) {
  if (tank.gunners && !tank.gunners.includes(info.owner)) {
    events.push({ type: "tank-hit", ...info, target: tank.id, faction: tank.faction, damage: 0, sp: tank.sp, blocked: true, immune: true });
    return false;
  }
  if (tank.invincible > 0) {
    events.push({ type: "tank-hit", ...info, target: tank.id, faction: tank.faction, damage: 0, sp: tank.sp, blocked: true });
    return false;
  }
  if (tank.absorb === true) {
    tank.absorb = false;
    events.push({ type: "tank-hit", ...info, target: tank.id, faction: tank.faction, damage: 0, sp: tank.sp, blocked: true, absorbed: true });
    return false;
  }
  const floored = tank.spFloor !== undefined;
  const met = tank.tough ? damage / tank.tough : damage;
  const worn = tank.spotted ? met * tank.spotted : met;
  const dealt = floored && tank.sp - tank.spFloor < worn ? Math.max(0, tank.sp - tank.spFloor) : worn;
  const sp = tank.sp - dealt;
  tank.sp = sp > 0 ? sp : 0;
  events.push({ type: "tank-hit", ...info, target: tank.id, faction: tank.faction, damage: dealt, sp: tank.sp, blocked: false });
  if (tank.sp > 0 || floored) return false;
  events.push({ type: "tank-destroyed", at: info.at, x: tank.x, y: tank.y, target: tank.id, faction: tank.faction, source: info.source, owner: info.owner, by: info.by });
  return true;
}

function ricochet(shell, nx, ny) {
  const d = shell.dx * nx + shell.dy * ny;
  const rx = shell.dx - 2 * d * nx;
  const ry = shell.dy - 2 * d * ny;
  const l = Math.sqrt(rx * rx + ry * ry);
  shell.dx = rx / l;
  shell.dy = ry / l;
  shell.speed *= SHELL.keep;
  shell.bounces -= 1;
  if (!shell.bounced) {
    shell.bounced = true;
    if (shell.bounceDamage > 1) shell.damage *= shell.bounceDamage;
  }
}

export function zoneMultiplier(tank, armor, zone) {
  const weak = tank.weak?.[zone];
  return weak === undefined ? ARMOUR.classes[armor][zone] : weak;
}

export function armourClassOf(tank, zone) {
  return zone === "front" && tank.frontArmor ? tank.frontArmor : tank.armor;
}

export function raisedArmour(armor, steps) {
  const i = ARMOUR_ORDER.indexOf(armor);
  return ARMOUR_ORDER[Math.max(0, Math.min(ARMOUR_ORDER.length - 1, i + steps))] ?? armor;
}

function armourKey(tank, zone, shell) {
  const armor = armourClassOf(tank, zone);
  if (zone !== "front" || !(shell.frontShift > 0)) return armor;
  const i = ARMOUR_ORDER.indexOf(armor);
  return ARMOUR_ORDER[Math.max(0, i - shell.frontShift)] ?? armor;
}

function collarHit(shell, tank, zone, events, at) {
  events.push({ type: "armour-hit", at, shell: shell.id, x: shell.x, y: shell.y, target: tank.id, zone, multiplier: 0, damage: 0, ricochet: false, collar: true, heading: { x: shell.dx, y: shell.dy }, source: shell.faction, owner: shell.owner });
  return false;
}

export function inGap(tank, x, y) {
  const g = tank.gap;
  const bx = x - tank.x;
  const by = y - tank.y;
  return bx * g.x + by * g.y >= g.cos * Math.sqrt(bx * bx + by * by);
}

export function grilleHit(tank, zone, ux, uy) {
  return zone === "rear" && tank.grille !== undefined && ux * tank.fx + uy * tank.fy >= tank.grille.cos;
}

export function weakPointMultiplier(tank, zone, ux, uy, x, y) {
  if (tank.gap !== undefined) return inGap(tank, x, y) ? tank.gap.multiplier : 0;
  if (grilleHit(tank, zone, ux, uy)) return tank.grille.multiplier;
  return zoneMultiplier(tank, armourClassOf(tank, zone), zone);
}

function hitTank(shell, tank, nx, ny, events, at) {
  const zone = armourZone(tank, shell.dx, shell.dy);
  if (tank.gap !== undefined) {
    if (!inGap(tank, shell.x, shell.y)) return collarHit(shell, tank, zone, events, at);
    const damage = shell.damage * tank.gap.multiplier;
    const bounce = damage === 0 && shell.bounces > 0;
    events.push({ type: "armour-hit", at, shell: shell.id, x: shell.x, y: shell.y, target: tank.id, zone, multiplier: tank.gap.multiplier, damage, ricochet: bounce, collar: false, heading: { x: shell.dx, y: shell.dy }, source: shell.faction, owner: shell.owner });
    if (bounce) {
      ricochet(shell, nx, ny);
      events.push({ type: "shell-ricochet", at, shell: shell.id, x: shell.x, y: shell.y, heading: { x: shell.dx, y: shell.dy }, speed: shell.speed, surface: "armour", target: tank.id, solid: null });
      return true;
    }
    if (damage > 0) applyDamage(tank, damage, events, { at, x: shell.x, y: shell.y, cause: "shell", zone, shell: shell.id, bounced: shell.bounced, originTier: shell.originTier, source: shell.faction, owner: shell.owner, ...(shell.ignite ? { ignite: true } : {}) });
    return false;
  }
  const effZone = zone === "side" && tank.mods?.sideAsFront ? "front" : zone;
  const damageZone = shell.pierceFront === true && effZone === "front" ? "side" : effZone;
  const grille = grilleHit(tank, damageZone, shell.dx, shell.dy);
  const multiplier = grille ? tank.grille.multiplier : zoneMultiplier(tank, armourKey(tank, damageZone, shell), damageZone);
  const flank = shell.flank !== undefined && zone !== "front";
  const damage = shell.damage * multiplier * (flank ? shell.flank : 1);
  const bounce = multiplier === 0 && shell.bounces > 0;
  events.push({
    type: "armour-hit",
    at,
    shell: shell.id,
    x: shell.x,
    y: shell.y,
    target: tank.id,
    zone,
    multiplier,
    damage,
    ricochet: bounce,
    heading: { x: shell.dx, y: shell.dy },
    source: shell.faction,
    owner: shell.owner,
    ...(tank.grille !== undefined ? { grille } : {}),
    ...(flank && damage > 0 ? { flank: true } : {}),
  });
  if (bounce) {
    ricochet(shell, nx, ny);
    events.push({ type: "shell-ricochet", at, shell: shell.id, x: shell.x, y: shell.y, heading: { x: shell.dx, y: shell.dy }, speed: shell.speed, surface: "armour", target: tank.id, solid: null });
    return true;
  }
  if (damage > 0) {
    applyDamage(tank, damage, events, { at, x: shell.x, y: shell.y, cause: "shell", zone, shell: shell.id, bounced: shell.bounced, originTier: shell.originTier, source: shell.faction, owner: shell.owner, ...(shell.ignite ? { ignite: true } : {}) });
  }
  return false;
}

function hitSolid(ctx, shell, i, nx, ny, events, at) {
  const solid = ctx.solids[i];
  const material = solid.material;
  if ((material === "steel" || material === "rock") && shell.bounces > 0 && -(shell.dx * nx + shell.dy * ny) < RICOCHET_COS) {
    ricochet(shell, nx, ny);
    events.push({ type: "shell-ricochet", at, shell: shell.id, x: shell.x, y: shell.y, heading: { x: shell.dx, y: shell.dy }, speed: shell.speed, surface: material, target: null, solid: i });
    return true;
  }
  const pierce = material === "timber" && shell.pierced < 0 && shell.breach !== true;
  if (pierce) shell.pierced = i;
  events.push({
    type: "wall-hit",
    at,
    shell: shell.id,
    x: shell.x,
    y: shell.y,
    solid: i,
    material,
    height: solid.height,
    chunk: solid.chunkOf,
    prop: ctx.prop[i] < 0 ? null : ctx.prop[i],
    pierced: pierce,
    he: shell.he === true,
    damage: shell.damage,
    heading: { x: shell.dx, y: shell.dy },
    source: shell.faction,
    owner: shell.owner,
    ...(shell.kind ? { kind: shell.kind } : {}),
    ...(shell.breach ? { breach: true } : {}),
  });
  return pierce;
}

export function breakableSolid(ctx, i) {
  return ctx.prop[i] < 0 && BIG_GUN.breaks.includes(ctx.solids[i].material);
}

function advance(ctx, shell, tanks, events, at, active) {
  let remaining = shell.speed * SIM.dt;
  for (let leg = 0; leg < SHELL.legs && remaining > 0; leg += 1) {
    const reach = remaining < shell.range ? remaining : shell.range;
    const kind = trace(ctx, shell, shell.x, shell.y, shell.dx, shell.dy, reach, tanks, active);
    const s = kind === HIT_NONE ? reach : best.s;
    shell.x += shell.dx * s;
    shell.y += shell.dy * s;
    shell.range -= s;
    remaining -= s;
    settleHeight(ctx, shell);
    if (kind === HIT_NONE) {
      if (shell.range <= 0) {
        events.push({ type: "shot-expired", at, shell: shell.id, x: shell.x, y: shell.y, cause: "range", source: shell.faction });
        if (shell.breach && shell.splash > 0) splash(ctx, tanks, shell.x, shell.y, shell.splash, shell.damage, events, { at, source: shell.faction, owner: shell.owner, spare: shell.faction, active });
        return false;
      }
      return true;
    }
    const keep = shell.speed;
    const live = kind === HIT_TANK
      ? hitTank(shell, best.tank, best.nx, best.ny, events, at)
      : hitSolid(ctx, shell, best.solid, best.nx, best.ny, events, at);
    if (!live) {
      if (shell.splash > 0) {
        splash(ctx, tanks, shell.x, shell.y, shell.splash, shell.damage, events, {
          at,
          source: shell.faction,
          owner: shell.owner,
          spare: shell.faction,
          exclude: best.tank?.id ?? null,
          ignore: kind !== HIT_TANK && shell.breach && breakableSolid(ctx, best.solid) ? best.solid : -1,
          active,
        });
      }
      return false;
    }
    remaining *= shell.speed / keep;
  }
  return true;
}

function firstContact(ctx, shell, tanks, active) {
  const len = shell.speed * SIM.dt;
  const reach = len < shell.range ? len : shell.range;
  return trace(ctx, shell, shell.x, shell.y, shell.dx, shell.dy, reach, tanks, active) === HIT_NONE ? 1 : best.s / len;
}

function meetTime(a, b) {
  const rx = a.x - b.x;
  const ry = a.y - b.y;
  const vx = (a.dx * a.speed - b.dx * b.speed) * SIM.dt;
  const vy = (a.dy * a.speed - b.dy * b.speed) * SIM.dt;
  const reach = a.radius + b.radius;
  const c = rx * rx + ry * ry - reach * reach;
  if (c <= 0) return 0;
  const v2 = vx * vx + vy * vy;
  if (v2 === 0) return Infinity;
  const bq = rx * vx + ry * vy;
  if (bq >= 0) return Infinity;
  const disc = bq * bq - v2 * c;
  if (disc < 0) return Infinity;
  const t = (-bq - Math.sqrt(disc)) / v2;
  return t <= 1 ? t : Infinity;
}

function cancelPairs(ctx, shells, tanks, events, at, active) {
  const n = shells.length;
  const first = new Float64Array(n);
  for (let i = 0; i < n; i += 1) first[i] = firstContact(ctx, shells[i], tanks, active);
  const pairs = [];
  for (let i = 0; i < n; i += 1) {
    const a = shells[i];
    for (let j = i + 1; j < n; j += 1) {
      const b = shells[j];
      if (a.faction === b.faction) continue;
      const dh = a.h - b.h;
      if (dh >= STEP_UP || dh <= -STEP_UP) continue;
      const t = meetTime(a, b);
      if (t <= first[i] && t <= first[j]) pairs.push([t, i, j]);
    }
  }
  pairs.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
  const gone = new Uint8Array(n);
  for (const [t, i, j] of pairs) {
    if (gone[i] || gone[j]) continue;
    gone[i] = 1;
    gone[j] = 1;
    const a = shells[i];
    const b = shells[j];
    const x = a.x + a.dx * a.speed * SIM.dt * t;
    const y = a.y + a.dy * a.speed * SIM.dt * t;
    events.push({ type: "shots-collided", at, x, y, shells: [a.id, b.id], sources: [a.faction, b.faction] });
  }
  return gone;
}

export function stepShells(ctx, state, tanks, events, { at = null, active = null } = {}) {
  const shells = state.shells;
  const gone = cancelPairs(ctx, shells, tanks, events, at, active);
  let kept = 0;
  for (let i = 0; i < shells.length; i += 1) {
    const shell = shells[i];
    if (gone[i]) continue;
    if (!advance(ctx, shell, tanks, events, at, active)) continue;
    shells[kept] = shell;
    kept += 1;
  }
  shells.length = kept;
  return kept;
}

export function tankHullDistance(tank, x, y) {
  return hullDistance(tank, x, y);
}

function hullDistance(tank, x, y) {
  const ox = x - tank.x;
  const oy = y - tank.y;
  let a = ox * tank.fx + oy * tank.fy;
  let b = -ox * tank.fy + oy * tank.fx;
  a = (a < 0 ? -a : a) - (tank.length === undefined ? HALF_LENGTH : tank.length / 2);
  b = (b < 0 ? -b : b) - (tank.width === undefined ? HALF_WIDTH : tank.width / 2);
  if (a < 0) a = 0;
  if (b < 0) b = 0;
  return Math.sqrt(a * a + b * b);
}

export function splashBlocked(ctx, ax, ay, bx, by, active = null, ignore = -1) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len === 0) return false;
  const ux = dx / len;
  const uy = dy / len;
  const world = ctx.world;
  const list = ctx.list;
  queryCircle(world.hash, (ax + bx) / 2, (ay + by) / 2, len / 2, list);
  for (let k = 0; k < list.length; k += 1) {
    const i = list[k];
    const kind = ctx.kind[i];
    if (kind === KIND_WATER || kind === KIND_LOW || i === ignore) continue;
    if (active && !active(i)) continue;
    if (rayShape(ray, world.shapes[i], ax, ay, ux, uy, len, 0)) return true;
  }
  return false;
}

export function splashShare(ctx, x, y, tx, ty, distance, blast, active = null, ignore = -1) {
  if (distance > blast) return 0;
  if (splashBlocked(ctx, x, y, tx, ty, active, ignore)) return 0;
  return distance <= blast * SPLASH.innerShare ? 1 : SPLASH.outer;
}

function plungingHit(tank, from, damage, events, info) {
  const dx = tank.x - from[0];
  const dy = tank.y - from[1];
  const d = Math.sqrt(dx * dx + dy * dy);
  const ux = d > 0 ? dx / d : tank.fx;
  const uy = d > 0 ? dy / d : tank.fy;
  const x = tank.x - ux * TANK.radius;
  const y = tank.y - uy * TANK.radius;
  const zone = armourZone(tank, ux, uy);
  const multiplier = weakPointMultiplier(tank, zone, ux, uy, x, y);
  const dealt = damage * multiplier;
  events.push({ type: "armour-hit", at: info.at, shell: null, x, y, target: tank.id, zone, multiplier, damage: dealt, ricochet: false, lob: true, heading: { x: ux, y: uy }, source: info.source, owner: info.owner });
  if (dealt > 0) applyDamage(tank, dealt, events, { ...info, x, y, cause: "splash", zone, shell: null });
}

export function splash(ctx, tanks, x, y, blast, damage, events, opts = {}) {
  const { at = null, source = null, owner = null, spare = null, exclude = null, by = null, active = null, from = null, ignore = -1 } = opts;
  let hits = 0;
  for (let i = 0; i < tanks.length; i += 1) {
    const tank = tanks[i];
    if (!(tank.sp > 0) || tank.id === exclude || (spare !== null && tank.faction === spare)) continue;
    const share = splashShare(ctx, x, y, tank.x, tank.y, hullDistance(tank, x, y), blast, active, ignore);
    if (share === 0) continue;
    hits += 1;
    if (from !== null && tank.weak !== undefined) {
      plungingHit(tank, from, damage * share, events, { at, source, owner, by });
      continue;
    }
    const dealt = damage * share * ARMOUR.classes[tank.armor].side;
    if (dealt > 0) applyDamage(tank, dealt, events, { at, x, y, cause: "splash", zone: null, shell: null, source, owner, by });
  }
  return hits;
}
