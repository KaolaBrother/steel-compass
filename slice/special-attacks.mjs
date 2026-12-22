import {
  applyTankDamage,
  armourClassOf,
  armourZone,
  createBallistics,
  inGap,
  rayShape,
  rayTankHitbox,
  splash,
  weakPointMultiplier,
} from "./ballistics.mjs";
import { queryCircle } from "./geom.mjs";
import { createWorld, heightAt } from "./kinematics.mjs";
import { ARMOUR, SIM, SPECIALS, TERRAIN } from "./tuning.mjs";

const STEP_UP = TERRAIN.tierHeight / 2;
const CLIFF_PROBE = 0.05;
const EPS = 1e-9;
const ray = { s: 0, nx: 0, ny: 0 };

export function createSpecialContext(arena, world = createWorld(arena)) {
  return createBallistics(arena, world);
}

function activeTank(tank) {
  return tank !== null && tank !== undefined && tank.active !== false && tank.alive !== false && (tank.sp === undefined || tank.sp > 0);
}

function piercesSolid(material) {
  return material === "masonry" || material === "timber";
}

export function specialSlotBusy(tanks, missiles = [], self = null) {
  if (missiles.some((missile) => (missile?.source?.faction ?? missile?.faction) === "enemy")) return true;
  return tanks.some((tank) => tank !== self && activeTank(tank) && tank.attack?.stage === "aim");
}

export function startSpecialAttack(tanks, attacker, kind, target, events = [], opts = {}) {
  const spec = SPECIALS[kind];
  if (!spec) throw new Error(`unknown special ${kind}`);
  if (!activeTank(attacker) || attacker.attack || !target || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return null;
  if (specialSlotBusy(tanks, opts.missiles ?? [], attacker)) return null;
  const dx = target.x - attacker.x;
  const dy = target.y - attacker.y;
  const distance = Math.sqrt(dx * dx + dy * dy);
  if (kind === "mortar" && distance + EPS < spec.minRange) return null;
  if (kind === "rail" && distance <= EPS) return null;
  const direction = distance > EPS ? { x: dx / distance, y: dy / distance } : { x: attacker.tx ?? 1, y: attacker.ty ?? 0 };
  attacker.specialShots = (attacker.specialShots ?? 0) + 1;
  const attack = {
    kind,
    stage: "aim",
    remaining: spec.aim,
    duration: spec.aim,
    aim: { x: target.x, y: target.y },
    direction: kind === "rail" ? direction : null,
    targetId: target.id ?? null,
    shot: attacker.specialShots,
  };
  attacker.attack = attack;
  if (kind === "rail") {
    if ("tx" in attacker) attacker.tx = direction.x;
    if ("ty" in attacker) attacker.ty = direction.y;
  }
  events.push({
    type: "special-windup-started",
    at: opts.at ?? null,
    enemy: attacker.id,
    kind,
    x: attacker.x,
    y: attacker.y,
    aim: { x: attack.aim.x, y: attack.aim.y },
    direction: attack.direction === null ? null : { x: attack.direction.x, y: attack.direction.y },
    duration: spec.aim,
  });
  return attack;
}

export function cancelSpecialAttack(attacker, events = [], at = null, cause = "cancelled") {
  const attack = attacker.attack;
  if (!attack || attack.stage !== "aim") return false;
  events.push({
    type: "special-windup-cancelled",
    at,
    enemy: attacker.id,
    kind: attack.kind,
    cause,
    x: attacker.x,
    y: attacker.y,
  });
  attacker.attack = null;
  return true;
}

function blockingTank(attack, tanks) {
  if (attack.targetId === null) return null;
  return tanks.find((tank) => tank.id === attack.targetId) ?? null;
}

function traceRailSolid(ctx, x, y, ux, uy, range, originTier, h, active, pierced, end) {
  const list = ctx.list;
  list.length = 0;
  queryCircle(ctx.world.hash, x + ux * (range / 2), y + uy * (range / 2), range / 2 + 0.05, list);
  let solid = -1;
  let nx = 0;
  let ny = 0;
  for (let k = 0; k < list.length; k += 1) {
    const i = list[k];
    const candidate = ctx.solids[i];
    if (candidate.material === "water" || candidate.height === "none") continue;
    if (active && !active(i)) continue;
    if (candidate.height === "low" && originTier > ctx.base[i]) continue;
    if (!rayShape(ray, ctx.world.shapes[i], x, y, ux, uy, range, 0)) continue;
    if (candidate.material === "cliff") {
      const cx = x + ux * (ray.s + CLIFF_PROBE);
      const cy = y + uy * (ray.s + CLIFF_PROBE);
      if (heightAt(ctx.world, cx, cy) <= h + STEP_UP) continue;
    }
    const contact = {
      solid: i,
      s: ray.s,
      x: x + ux * ray.s,
      y: y + uy * ray.s,
      nx: ray.nx,
      ny: ray.ny,
      material: candidate.material,
      height: candidate.height,
      chunk: candidate.chunkOf,
      prop: ctx.prop[i] < 0 ? null : ctx.prop[i],
    };
    if (piercesSolid(candidate.material)) {
      pierced.push(contact);
      continue;
    }
    if (ray.s < end.s) {
      end.s = ray.s;
      solid = i;
      nx = ray.nx;
      ny = ray.ny;
    }
  }
  return { solid, nx, ny };
}

export function traceRail(ctx, x, y, ux, uy, tanks, opts = {}) {
  const range = opts.range ?? SPECIALS.rail.range;
  const h = opts.h ?? 0;
  const originTier = opts.originTier ?? 0;
  const attackerId = opts.attacker ?? null;
  const faction = opts.faction ?? null;
  const active = opts.active ?? null;
  const pierce = opts.pierce ?? 0;
  const hits = [];
  for (let i = 0; i < tanks.length; i += 1) {
    const tank = tanks[i];
    if (!activeTank(tank) || tank.id === attackerId || (faction !== null && tank.faction === faction)) continue;
    if (h + STEP_UP <= (tank.h ?? 0)) continue;
    if (rayTankHitbox(ray, tank, x, y, ux, uy, range, 0)) hits.push({ tank, s: ray.s, nx: ray.nx, ny: ray.ny });
  }
  hits.sort((a, b) => a.s - b.s || a.tank.id - b.tank.id);
  if (hits.length > pierce + 1) hits.length = pierce + 1;
  const stop = hits.length > pierce ? hits[hits.length - 1] : null;
  const end = { s: stop === null ? range : stop.s };
  const pierced = [];
  const blocking = traceRailSolid(ctx, x, y, ux, uy, range, originTier, h, active, pierced, end);
  const struck = hits.filter((hit) => hit.s <= end.s);
  const last = struck.length > 0 && blocking.solid < 0 ? struck[struck.length - 1] : null;
  const through = pierced
    .filter((contact) => contact.s <= end.s + EPS)
    .sort((a, b) => a.s - b.s || a.solid - b.solid);
  return {
    x: x + ux * end.s,
    y: y + uy * end.s,
    s: end.s,
    range,
    tank: struck.length > 0 ? struck[0].tank : null,
    tanks: struck,
    tankNx: struck.length > 0 ? struck[0].nx : 0,
    tankNy: struck.length > 0 ? struck[0].ny : 0,
    solid: blocking.solid,
    nx: last === null ? blocking.nx : last.nx,
    ny: last === null ? blocking.ny : last.ny,
    pierced: through,
  };
}

function pushWallHit(events, contact, info, pierced) {
  events.push({
    type: "wall-hit",
    at: info.at,
    shell: info.shot,
    x: contact.x,
    y: contact.y,
    solid: contact.solid,
    material: contact.material,
    height: contact.height,
    chunk: contact.chunk,
    prop: contact.prop,
    pierced,
    damage: info.damage,
    heading: { x: info.ux, y: info.uy },
    source: info.source,
    owner: info.owner,
  });
}

export function fireRailBeam(ctx, attacker, direction, tanks, events = [], opts = {}) {
  const dx = direction?.x ?? direction?.dx;
  const dy = direction?.y ?? direction?.dy;
  const length = Math.sqrt(dx * dx + dy * dy);
  if (!(length > EPS)) throw new Error("rail direction must be non-zero");
  const ux = dx / length;
  const uy = dy / length;
  const at = opts.at ?? null;
  const h = opts.h ?? attacker.h ?? 0;
  const originTier = opts.originTier ?? attacker.tier ?? 0;
  const shot = opts.shot ?? null;
  const damage = opts.damage ?? SPECIALS.rail.damage;
  const trace = traceRail(ctx, attacker.x, attacker.y, ux, uy, tanks, {
    range: opts.range,
    h,
    originTier,
    attacker: attacker.id,
    faction: attacker.faction,
    active: opts.active ?? null,
    pierce: opts.pierce ?? 0,
  });
  events.push({
    type: attacker.faction === "enemy" ? "enemy-shot-fired" : "shot-fired",
    at,
    shell: shot,
    enemy: attacker.id,
    x: attacker.x,
    y: attacker.y,
    direction: { x: ux, y: uy },
    heading: { x: ux, y: uy },
    end: { x: trace.x, y: trace.y },
    damage,
    special: "rail",
    beam: true,
    source: attacker.faction,
    owner: attacker.id,
  });
  const info = { at, shot, ux, uy, damage, source: attacker.faction, owner: attacker.id };
  for (const contact of trace.pierced) pushWallHit(events, contact, info, true);
  for (const hit of trace.tanks) {
    const tank = hit.tank;
    const hx = attacker.x + ux * hit.s;
    const hy = attacker.y + uy * hit.s;
    const zone = armourZone(tank, ux, uy);
    const struck = opts.pierceFront === true && zone === "front" ? "side" : zone;
    const multiplier = ARMOUR.classes[armourClassOf(tank, struck)] ? weakPointMultiplier(tank, struck, ux, uy, hx, hy) : 1;
    const flank = opts.flank !== undefined && zone !== "front";
    const dealt = damage * multiplier * (flank ? opts.flank : 1);
    events.push({
      type: "armour-hit",
      at,
      shell: shot,
      x: hx,
      y: hy,
      target: tank.id,
      zone,
      multiplier,
      damage: dealt,
      ricochet: false,
      beam: true,
      ...(flank && dealt > 0 ? { flank: true } : {}),
      ...(tank.gap !== undefined ? { collar: !inGap(tank, hx, hy) } : {}),
      heading: { x: ux, y: uy },
      source: attacker.faction,
      owner: attacker.id,
    });
    if (dealt > 0) {
      applyTankDamage(tank, dealt, events, {
        at,
        x: hx,
        y: hy,
        cause: "beam",
        zone,
        shell: shot,
        source: attacker.faction,
        owner: attacker.id,
      });
    }
  }
  if (trace.solid >= 0) {
    const contact = {
      solid: trace.solid,
      x: trace.x,
      y: trace.y,
      material: ctx.solids[trace.solid].material,
      height: ctx.solids[trace.solid].height,
      chunk: ctx.solids[trace.solid].chunkOf,
      prop: ctx.prop[trace.solid] < 0 ? null : ctx.prop[trace.solid],
    };
    pushWallHit(events, contact, info, false);
  }
  return trace;
}

function resolveMortar(ctx, attacker, attack, tanks, events, at, active) {
  const spec = SPECIALS.mortar;
  const hits = splash(ctx, tanks, attack.aim.x, attack.aim.y, spec.blast, spec.damage, events, {
    at,
    source: attacker.faction,
    owner: attacker.id,
    exclude: attacker.id,
    active,
  });
  events.push({
    type: "mortar-impact",
    at,
    enemy: attacker.id,
    x: attack.aim.x,
    y: attack.aim.y,
    hits,
    blast: spec.blast,
    damage: spec.damage,
    source: attacker.faction,
  });
}

function resolveRail(ctx, attacker, attack, tanks, events, at, active) {
  fireRailBeam(ctx, attacker, attack.direction, tanks, events, {
    at,
    shot: attack.shot,
    h: attacker.h ?? 0,
    originTier: attacker.tier ?? 0,
    active,
  });
}

function resolveSpecialAttack(ctx, attacker, attack, tanks, events, at, active) {
  if (attack.kind === "mortar") resolveMortar(ctx, attacker, attack, tanks, events, at, active);
  else resolveRail(ctx, attacker, attack, tanks, events, at, active);
}

export function stepSpecialAttacks(ctx, tanks, events = [], opts = {}) {
  const at = typeof opts.at === "function" ? opts.at() : opts.at ?? null;
  const active = opts.active ?? null;
  const dt = opts.dt ?? SIM.dt;
  for (const attacker of tanks) {
    const attack = attacker?.attack;
    if (!attack) continue;
    if (!activeTank(attacker)) {
      cancelSpecialAttack(attacker, events, at, "enemy-destroyed");
      continue;
    }
    if (attack.stage === "aim") {
      const target = blockingTank(attack, tanks);
      if (target !== null && !activeTank(target)) {
        cancelSpecialAttack(attacker, events, at, "target-inactive");
        continue;
      }
      attack.remaining -= dt;
      if (attack.remaining <= EPS) {
        resolveSpecialAttack(ctx, attacker, attack, tanks, events, at, active);
        attack.stage = "recover";
        attack.remaining = SPECIALS[attack.kind].recover;
      }
      continue;
    }
    attack.remaining -= dt;
    if (attack.remaining <= EPS) attacker.attack = null;
  }
}
