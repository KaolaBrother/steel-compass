import { navCellIndex } from "../../slice/arena/compile.mjs";
import { armTank, createShellState, fireShell, stepShells } from "../../slice/ballistics.mjs";
import { circleContact, pointInPolygon, queryCircle } from "../../slice/geom.mjs";
import { createTank, createWorld, heightAt, tierAt } from "../../slice/kinematics.mjs";
import { BIG_GUN, PROPS, SHELL, SIM, UNITS } from "../../slice/tuning.mjs";
import { createWorldProps, createWorldPropsState, stepWorldProps } from "../../slice/world-props.mjs";

export const DEMOLITION = Object.freeze({
  period: 0.3,
  cycle: 75,
  standoff: 5.5,
  directions: 16,
  retarget: 1.2,
  toggle: 7,
  tankEvery: 4,
  focus: 4,
  glance: 0.93,
  probe: 0.25,
  reach: 1.4,
  margin: 0.15,
  arcMargin: 0.15,
  dummySp: 1000,
});

function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function standable(compiled, x, y) {
  if (!pointInPolygon(compiled.outline, x, y)) return false;
  const i = navCellIndex(compiled.nav, x, y);
  return i >= 0 && compiled.nav.blocked[i] === 0;
}

const touch = { nx: 0, ny: 0 };
const near = [];

function lineClear(world, own, ax, ay, bx, by) {
  const len = Math.hypot(bx - ax, by - ay);
  const n = Math.ceil(len / DEMOLITION.probe);
  for (let k = 0; k <= n; k += 1) {
    const x = ax + ((bx - ax) * k) / n;
    const y = ay + ((by - ay) * k) / n;
    queryCircle(world.hash, x, y, SHELL.radius, near);
    for (const i of near) {
      const solid = world.arena.solids[i];
      if (own.has(i) || solid.material === "water" || solid.chunkOf !== null) continue;
      if (circleContact(touch, world.shapes[i], x, y, SHELL.radius) > 0) return false;
    }
  }
  return true;
}

function firingPoint(compiled, world, x, y, { preferred = null, own = new Set(), allowed = () => true, reach = 0 } = {}) {
  const tries = [];
  if (preferred) tries.push(preferred, [-preferred[0], -preferred[1]]);
  for (let k = 0; k < DEMOLITION.directions; k += 1) {
    const a = (2 * Math.PI * k) / DEMOLITION.directions;
    tries.push([Math.cos(a), Math.sin(a)]);
  }
  let fallback = null;
  for (const [dx, dy] of tries) {
    if (!allowed(dx, dy)) continue;
    for (const standoff of [DEMOLITION.standoff, DEMOLITION.standoff * 0.7, DEMOLITION.standoff * 1.4]) {
      const px = x + dx * standoff;
      const py = y + dy * standoff;
      if (!standable(compiled, px, py)) continue;
      fallback ??= [px, py];
      if (lineClear(world, own, px, py, x + dx * reach, y + dy * reach)) return [px, py];
    }
  }
  return fallback;
}

function unit(x, y) {
  const l = Math.sqrt(x * x + y * y) || 1;
  return [x / l, y / l];
}

export function demolitionTargets(compiled) {
  const out = [];
  const world = createWorld(compiled);
  for (const chunk of compiled.chunks) {
    const x = (chunk.a[0] + chunk.b[0]) / 2;
    const y = (chunk.a[1] + chunk.b[1]) / 2;
    const [nx, ny] = unit(-(chunk.b[1] - chunk.a[1]), chunk.b[0] - chunk.a[0]);
    const from = firingPoint(compiled, world, x, y, { preferred: [nx, ny], own: new Set([chunk.solid]) });
    if (from) out.push({ kind: "chunk", id: chunk.id, x, y, from });
  }
  for (const prop of compiled.props) {
    let at = prop.at;
    let preferred = null;
    let toggle = false;
    let allowed = () => true;
    let hub = null;
    if (prop.kind === "crucible" || prop.kind === "tide" || prop.kind === "collapse" || prop.kind === "freight") continue;
    if (prop.kind === "turntable") {
      at = prop.post;
      toggle = true;
      hub = PROPS.turntable.postRadius;
    } else if (prop.kind === "barrier") {
      if (prop.trigger !== "switch" || !prop.at) continue;
      toggle = true;
    } else if (prop.kind === "bridge") {
      const [d0, , , d3] = prop.deck;
      at = [(d0[0] + d3[0]) / 2, (d0[1] + d3[1]) / 2];
      preferred = unit(-(prop.to[1] - prop.from[1]), prop.to[0] - prop.from[0]);
      toggle = prop.drawbridge;
    } else if (prop.kind === "sluice") {
      toggle = true;
    } else if (prop.kind === "emplacement") {
      const [fx, fy] = unit(prop.facing[0], prop.facing[1]);
      const cos = Math.cos(((prop.arc ?? 120) / 2) * (Math.PI / 180));
      preferred = [-fx, -fy];
      allowed = (dx, dy) => dx * fx + dy * fy < cos - DEMOLITION.arcMargin;
    } else if (prop.kind === "pipeline") {
      const section = prop.sections.find((s) => !s.buried);
      at = [(section.a[0] + section.b[0]) / 2, (section.a[1] + section.b[1]) / 2];
      preferred = unit(-(section.b[1] - section.a[1]), section.b[0] - section.a[0]);
    }
    const reach = hub ?? Math.max(...prop.solids.map((id) => world.shapes[id]).map((shape) => Math.hypot(shape.maxX - shape.minX, shape.maxY - shape.minY) / 2));
    const from = firingPoint(compiled, world, at[0], at[1], { preferred, own: new Set(prop.solids), allowed, reach: Math.min(reach, DEMOLITION.reach) + DEMOLITION.margin });
    if (from) out.push({ kind: "prop", id: prop.id, x: at[0], y: at[1], from, toggle });
  }
  const parts = new Set(compiled.props.flatMap((p) => p.solids));
  for (const solid of compiled.solids) {
    if (solid.chunkOf !== null || parts.has(solid.id) || !BIG_GUN.breaks.includes(solid.material)) continue;
    const shape = world.shapes[solid.id];
    const x = (shape.minX + shape.maxX) / 2;
    const y = (shape.minY + shape.maxY) / 2;
    const reach = Math.hypot(shape.maxX - shape.minX, shape.maxY - shape.minY) / 2;
    const from = firingPoint(compiled, world, x, y, { own: new Set([solid.id]), reach: Math.min(reach, DEMOLITION.reach) + DEMOLITION.margin });
    if (from) out.push({ kind: "breakable", id: solid.id, x, y, from });
  }
  for (const solid of compiled.solids) {
    if ((solid.material !== "rock" && solid.material !== "steel") || !solid.shape.circle) continue;
    const [cx, cy, r] = solid.shape.circle;
    const from = firingPoint(compiled, world, cx, cy, { own: new Set([solid.id]), reach: r + DEMOLITION.margin });
    if (!from) continue;
    const [dx, dy] = unit(cx - from[0], cy - from[1]);
    const off = r * DEMOLITION.glance;
    out.push({ kind: "glance", id: solid.id, x: cx - dy * off, y: cy + dx * off, from: [from[0] - dy * off, from[1] + dx * off], toggle: true });
  }
  return out;
}

function alive(state, target) {
  if (target.kind === "glance") return true;
  if (target.kind === "chunk") return state.chunks[target.id].state !== "cleared";
  if (target.kind === "breakable") return !state.broken.includes(target.id);
  const s = state.props[target.id];
  if (s.kind === "barrel") return s.state === "idle";
  if (s.kind === "ammo-dump") return s.state !== "spent";
  if (s.kind === "topple") return s.state === "standing";
  if (s.kind === "emplacement") return s.state === "active";
  if (s.kind === "sluice") return s.state === "idle";
  if (s.kind === "turntable") return s.state === "idle";
  if (s.kind === "pipeline") return s.state === "intact";
  if (s.kind === "bridge") return target.toggle ? s.state === "lowered" || s.state === "raised" : s.state === "intact";
  return true;
}

export function createDemolition(compiled, { seed = 1, period = DEMOLITION.period, cycle = DEMOLITION.cycle, dummies = [], only = null } = {}) {
  const ctx = createWorldProps(compiled);
  const rand = random(seed);
  const targets = demolitionTargets(compiled).filter((target) => !only || target.kind === only);
  for (let i = targets.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [targets[i], targets[j]] = [targets[j], targets[i]];
  }
  const tanks = dummies.map((spec, k) => armTank(createTank(ctx.world, { id: spec.id ?? k, faction: spec.faction ?? "enemy", hull: UNITS[spec.unit].hull, x: spec.x, y: spec.y, fx: 1, fy: 0 }), spec.unit));
  for (const tank of tanks) tank.sp = DEMOLITION.dummySp;
  let state = createWorldPropsState(ctx, { seed });
  let shells = createShellState();
  let cursor = 0;
  const active = [];
  let nextShot = 1;
  let shots = 0;
  let cycles = 0;
  let cycleStart = 0;
  let steps = 0;
  const cooling = new Map();

  function refill() {
    for (let k = active.length - 1; k >= 0; k -= 1) if (!alive(state, active[k])) active.splice(k, 1);
    for (let n = 0; n < targets.length && active.length < DEMOLITION.focus; n += 1) {
      const target = targets[cursor];
      cursor = (cursor + 1) % targets.length;
      if (alive(state, target) && !active.includes(target)) active.push(target);
    }
  }

  function pickTarget(time) {
    refill();
    for (const target of active) {
      if ((cooling.get(target) ?? -Infinity) > time) continue;
      if (target.toggle) active.splice(active.indexOf(target), 1);
      return target;
    }
    return null;
  }

  function shoot(fromX, fromY, toX, toY, events, time, breach = false) {
    const shooter = { id: "battery", faction: "player", gun: "cannon", x: fromX, y: fromY, tx: 1, ty: 0, h: heightAt(ctx.world, fromX, fromY), tier: tierAt(ctx.world, fromX, fromY) };
    fireShell(shells, shooter, events, { at: time, dx: toX - fromX, dy: toY - fromY, ...(breach ? { breach: true } : {}) });
    shots += 1;
  }

  function fire(events, time) {
    if (tanks.length > 0 && !only && shots % DEMOLITION.tankEvery === DEMOLITION.tankEvery - 1) {
      const zone = Math.floor(shots / DEMOLITION.tankEvery) % 3;
      const heavy = tanks.filter((t) => t.armor === "heavy" || t.armor === "fortress");
      const pool = zone === 0 && heavy.length > 0 ? heavy : tanks;
      const tank = pool[Math.floor(rand() * pool.length)];
      const a = Math.atan2(tank.fy, tank.fx) + zone * (Math.PI / 2) + (rand() - 0.5) * 0.5;
      const fx = tank.x + Math.cos(a) * DEMOLITION.standoff;
      const fy = tank.y + Math.sin(a) * DEMOLITION.standoff;
      if (standable(compiled, fx, fy)) {
        shoot(fx, fy, tank.x, tank.y, events, time);
        return true;
      }
    }
    const target = pickTarget(time);
    if (!target) return false;
    cooling.set(target, time + (target.toggle ? DEMOLITION.toggle : DEMOLITION.retarget));
    shoot(target.from[0], target.from[1], target.x, target.y, events, time, target.kind === "breakable");
    return true;
  }

  function reset(time) {
    state = createWorldPropsState(ctx, { seed: seed + cycles + 1 });
    shells = createShellState();
    cooling.clear();
    active.length = 0;
    cycles += 1;
    cycleStart = time;
  }

  return {
    ctx,
    targets,
    tanks,
    get state() {
      return state;
    },
    get shells() {
      return shells.shells;
    },
    get time() {
      return steps * SIM.dt;
    },
    pose(poses) {
      for (let k = 0; k < tanks.length && k < poses.length; k += 1) {
        const p = poses[k];
        const t = tanks[k];
        t.x = p.x;
        t.y = p.y;
        t.h = p.h;
        t.fx = p.fx;
        t.fy = p.fy;
        t.tier = tierAt(ctx.world, p.x, p.y);
      }
    },
    step() {
      const time = steps * SIM.dt;
      const events = [];
      let didReset = false;
      if (time - cycleStart >= cycle) {
        reset(time);
        didReset = true;
      }
      if (time >= nextShot) {
        nextShot = time + period;
        fire(events, time);
      }
      stepShells(ctx.ballistics, shells, tanks, events, { at: time, active: ctx.isActive });
      stepWorldProps(ctx, state, tanks, shells, events);
      for (const tank of tanks) tank.sp = DEMOLITION.dummySp;
      steps += 1;
      return { events, reset: didReset, time };
    },
    snapshot() {
      const chunks = { whole: 0, cracked: 0, rubble: 0, cleared: 0 };
      for (const c of state.chunks) chunks[c.state] += 1;
      return { time: steps * SIM.dt, shots, cycles, targets: targets.length, shells: shells.shells.length, fires: state.fires.length, worldRevision: state.worldRevision, chunks };
    },
  };
}
