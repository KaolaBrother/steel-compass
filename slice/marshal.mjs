import { navCellIndex } from "./arena/compile.mjs";
import { navigate } from "./ai/steering.mjs";
import { armTank, fireShell } from "./ballistics.mjs";
import { faceStick, unit } from "./duel.mjs";
import { createTank } from "./kinematics.mjs";
import { launchHomingMissile } from "./missiles.mjs";
import { DUEL, FIRE, MARSHAL, SIM, paceOf } from "./tuning.mjs";

const EPS = 1e-9;
const DEG = Math.PI / 180;
const SIDES = Object.freeze(["left", "right"]);
const ARC = Object.freeze(Array.from({ length: 9 }, (_, k) => {
  const a = (MARSHAL.reposition.arc[0] + ((MARSHAL.reposition.arc[1] - MARSHAL.reposition.arc[0]) * k) / 8) * DEG;
  return Object.freeze([Math.cos(a), Math.sin(a)]);
}));

export function createMarshal(world, at, { id, heading }) {
  const t = armTank(createTank(world, { id, faction: "enemy", hull: "launcher", x: at[0], y: at[1], fx: heading[0], fy: heading[1] }), "marshal");
  t.variant = "boss";
  t.boss = "marshal";
  t.length = MARSHAL.length;
  t.width = MARSHAL.width;
  t.weak = { ...MARSHAL.weak };
  t.spFloor = floorOf(0);
  t.invincible = Infinity;
  t.marked = true;
  t.marshal = { attack: null, cycle: 0, pause: MARSHAL.pause[1], racks: SIDES.map((side) => ({ side, lost: false })), sunk: false, lastHit: null };
  return t;
}

function floorOf(phase) {
  return MARSHAL.racks.sp * Math.max(0, SIDES.length - 1 - phase);
}

export function liveRacks(t) {
  return t.marshal.racks.filter((r) => !r.lost);
}

export function rackPoint(t, side) {
  const s = side === "left" ? 1 : -1;
  const o = MARSHAL.racks.offset * s;
  const b = MARSHAL.racks.back;
  return [t.x - t.fy * o - t.fx * b, t.y + t.fx * o - t.fy * b, (t.h ?? 0) + MARSHAL.racks.height];
}

function sideOf(t, x, y) {
  return (x - t.x) * -t.fy + (y - t.y) * t.fx >= 0 ? "left" : "right";
}

function rackFor(t, x, y) {
  const live = liveRacks(t);
  if (live.length === 0) return null;
  const side = sideOf(t, x, y);
  return live.find((r) => r.side === side) ?? live[0];
}

export function rackSp(t, side) {
  const rack = t.marshal.racks.find((r) => r.side === side);
  if (!rack || rack.lost) return 0;
  const live = liveRacks(t);
  return live.length > 1 && live[live.length - 1] === rack ? MARSHAL.racks.sp : Math.max(0, t.sp - t.spFloor);
}

function sees(view, t, p) {
  if (!p || !(p.sp > 0)) return false;
  const d = Math.hypot(p.x - t.x, p.y - t.y);
  return d <= MARSHAL.sight && view.visible(t, p);
}

function spotOf(ctx, t, tanks) {
  const R = MARSHAL.reposition;
  const nav = ctx.planner.nav;
  for (let k = 0; k < R.tries; k += 1) {
    const side = ctx.random() < 0.5 ? -1 : 1;
    const [c, sn] = ARC[Math.min(ARC.length - 1, Math.floor(ctx.random() * ARC.length))];
    const r = R.min + (R.radius - R.min) * ctx.random();
    const x = t.x + (t.fx * c - t.fy * sn * side) * r;
    const y = t.y + (t.fy * c + t.fx * sn * side) * r;
    const i = navCellIndex(nav, x, y);
    if (i < 0 || nav.blocked[i] !== 0 || nav.clearance[i] < R.clearance) continue;
    if (tanks.some((o) => o !== t && o.sp > 0 && Math.hypot(o.x - x, o.y - y) < R.room)) continue;
    return [x, y];
  }
  return null;
}

function startAttack(ctx, duel, t, tanks, events, at) {
  const m = t.marshal;
  const cycle = MARSHAL.phases[duel.phase];
  const kind = cycle[m.cycle % cycle.length];
  if (kind === "reposition") {
    const to = spotOf(ctx, t, tanks);
    if (to === null) {
      m.cycle += 1;
      return;
    }
    m.attack = { kind, stage: "move", t: 0, to };
    events.push({ type: "marshal-reposition", at, enemy: t.id, x: t.x, y: t.y, to: { x: to[0], y: to[1] }, phase: duel.phase });
    return;
  }
  if (kind === "volley") {
    const racks = liveRacks(t).map((r) => r.side);
    const count = MARSHAL.volley.perRack * racks.length;
    const warn = MARSHAL.volley.warn * paceOf(t, "glint");
    m.attack = { kind, stage: "warn", t: 0, aim: warn, count, launched: 0, racks };
    events.push({ type: "duel-commitment-started", at, enemy: t.id, kind, x: t.x, y: t.y, phase: duel.phase, duration: warn, heading: { x: t.fx, y: t.fy }, count, racks });
    return;
  }
  const spec = MARSHAL[kind];
  m.attack = { kind, stage: "aim", t: 0, aim: spec.aim, shots: [...spec.shots], fired: 0, glints: 0, lock: null };
  events.push({ type: "duel-commitment-started", at, enemy: t.id, kind, x: t.x, y: t.y, phase: duel.phase, duration: spec.aim, heading: { x: t.tx, y: t.ty } });
}

function endAttack(ctx, t) {
  const [lo, hi] = MARSHAL.pause;
  const m = t.marshal;
  m.attack = null;
  m.cycle += 1;
  m.pause = lo + (hi - lo) * ctx.random();
}

export function marshalAction(ctx, duel, t, view, events) {
  const action = think(ctx, duel, t, view, events);
  if (!duel.moving) duel.navigator.wants = false;
  return action;
}

function think(ctx, duel, t, view, events) {
  const m = t.marshal;
  const at = view.at;
  const p = view.player;
  duel.moving = false;
  if (duel.stage === "entrance") {
    const [fx, fy, fr] = duel.floor;
    const move = navigate(ctx.planner, ctx.world, duel.navigator, t, view.tanks, { at: [fx, fy], radius: fr * DUEL.entranceReach }, at, view.step, null);
    duel.moving = move !== null;
    return move ? { move, aim: { x: t.fx * 127, y: t.fy * 127 } } : null;
  }
  if (duel.stage !== "fight" || t.frozen === true) return null;
  const seen = sees(view, t, p);
  if (seen) duel.seen = [p.x, p.y];
  if (m.attack === null) {
    m.pause = Math.max(0, m.pause - SIM.dt / paceOf(t, "reload"));
    if (seen && m.pause <= EPS) startAttack(ctx, duel, t, view.tanks, events, at);
  }
  const a = m.attack;
  const alive = p && p.sp > 0;
  const aim = alive ? { x: p.x - t.x, y: p.y - t.y } : { x: t.tx, y: t.ty };
  if (a) {
    if (a.kind === "reposition") {
      const move = navigate(ctx.planner, ctx.world, duel.navigator, t, view.tanks, { at: a.to, radius: MARSHAL.reposition.reach }, at, view.step, null);
      duel.moving = move !== null;
      return { move, aim };
    }
    if (a.kind === "volley") return { move: null, aim };
    if (a.lock !== null) return { move: null, aim: { x: a.lock[0], y: a.lock[1] } };
    return alive ? { move: faceStick(t, aim.x, aim.y), aim } : null;
  }
  if (seen && Math.hypot(p.x - t.x, p.y - t.y) <= MARSHAL.range) return { move: faceStick(t, aim.x, aim.y), aim };
  const goal = seen ? { at: [p.x, p.y], radius: MARSHAL.range * 0.6 } : duel.seen ? { at: duel.seen, radius: 2 } : alive ? { at: [p.x, p.y], radius: MARSHAL.range * 0.6 } : null;
  if (!seen && duel.seen && Math.hypot(t.x - duel.seen[0], t.y - duel.seen[1]) <= 2.5) duel.seen = null;
  const move = navigate(ctx.planner, ctx.world, duel.navigator, t, view.tanks, goal, at, view.step, null);
  duel.moving = move !== null;
  return move ? { move, aim } : seen ? { move: faceStick(t, aim.x, aim.y), aim } : null;
}

function launch(state, t, side, target, events, at) {
  const S = MARSHAL.missile;
  const [x, y, altitude] = rackPoint(t, side);
  const u = target ? unit(target.x - x, target.y - y) : null;
  const [ux, uy] = u ?? [t.tx, t.ty];
  const missile = launchHomingMissile(state.missiles, {
    position: { x, y, altitude },
    phase: "homing",
    heading: { x: ux, y: uy, altitude: S.climb },
    target,
    source: t,
    speed: S.speed * paceOf(t, "speed"),
    damage: S.damage,
    lifetime: S.lifetime,
    guidance: { turnRate: S.turn * DEG, window: S.guidance },
  });
  missile.bodies = [t];
  events.push({ type: "missile-launched", at, id: missile.id, x, y, altitude, damage: missile.damage, target: target?.id ?? null, targetPresent: target !== null, source: "enemy", owner: t.id, rack: side });
}

function setOpen(t, open, events, at) {
  t.weak.rear = open ? MARSHAL.racks.multiplier : MARSHAL.weak.rear;
  const type = open ? "duel-weak-window-opened" : "duel-weak-window-closed";
  events.push({ type, at, enemy: t.id, x: t.x, y: t.y, cause: "racks", ...(open ? { duration: MARSHAL.racks.open, racks: liveRacks(t).map((r) => r.side) } : {}) });
}

export function marshalFire(ctx, state, duel, t, view, events) {
  const m = t.marshal;
  const at = view.at;
  const a = m.attack;
  if (!a || t.frozen === true) return;
  a.t += SIM.dt;
  if (a.kind === "reposition") {
    if (a.t >= MARSHAL.reposition.time - EPS || Math.hypot(t.x - a.to[0], t.y - a.to[1]) <= MARSHAL.reposition.reach + EPS) endAttack(ctx, t);
    return;
  }
  if (a.kind === "volley") {
    if (a.stage === "warn") {
      if (a.t < a.aim - EPS) return;
      a.stage = "launch";
      a.t = 0;
    }
    if (a.stage === "launch") {
      const target = view.player && view.player.sp > 0 ? view.player : null;
      while (a.launched < a.count && a.t >= a.launched * MARSHAL.volley.gap - EPS) {
        const live = liveRacks(t);
        if (live.length === 0) break;
        launch(state, t, live[a.launched % live.length].side, target, events, at);
        a.launched += 1;
      }
      if (a.launched < a.count) return;
      a.stage = "open";
      a.t = 0;
      setOpen(t, true, events, at);
      return;
    }
    if (a.stage === "open" && a.t >= MARSHAL.racks.open - EPS) {
      setOpen(t, false, events, at);
      endAttack(ctx, t);
    }
    return;
  }
  const spec = MARSHAL[a.kind];
  if (a.stage === "recover") {
    if (a.t >= spec.recover * paceOf(t, "reload") - EPS) endAttack(ctx, t);
    return;
  }
  const lead = FIRE.glint * paceOf(t, "glint");
  while (a.glints < a.shots.length && a.t >= a.aim + a.shots[a.glints] - lead - EPS) {
    if (a.lock === null) a.lock = [t.tx, t.ty];
    events.push({ type: "barrel-glint", at, owner: t.id, x: t.x, y: t.y, heading: { x: t.tx, y: t.ty }, target: null, lead });
    a.glints += 1;
  }
  while (a.fired < a.shots.length && a.t >= a.aim + a.shots[a.fired] - EPS) {
    fireShell(state.shells, t, events, { at, dx: a.lock[0], dy: a.lock[1], damage: MARSHAL.shell.damage, speed: MARSHAL.shell.speed });
    a.fired += 1;
  }
  if (a.fired >= a.shots.length) {
    a.stage = "recover";
    a.t = 0;
  }
}

export function marshalHits(ctx, state, duel, t, events, from, at) {
  const m = t.marshal;
  const end = events.length;
  for (let k = from; k < end; k += 1) {
    const e = events[k];
    if (e.type !== "tank-hit" || e.target !== t.id) continue;
    if (e.cause === "fall") m.sunk = true;
    if (!(e.damage > 0)) continue;
    m.lastHit = { owner: e.owner ?? null, by: e.by ?? null, cause: e.cause, x: e.x, y: e.y };
    if (t.sp > t.spFloor + EPS) continue;
    const rack = rackFor(t, e.x, e.y);
    if (!rack) continue;
    rack.lost = true;
    events.push({ type: "marshal-rack-lost", at, enemy: t.id, rack: rack.side, racks: liveRacks(t).length, x: e.x, y: e.y, cause: e.cause });
  }
}

export function interruptMarshal(boss, events, at, cause) {
  const a = boss.marshal.attack;
  if (a?.kind === "volley" && a.stage === "open") events.push({ type: "duel-weak-window-closed", at, enemy: boss.id, x: boss.x, y: boss.y, cause });
  boss.weak.rear = MARSHAL.weak.rear;
  boss.marshal.attack = null;
  boss.mods = undefined;
  boss.drive = 0;
}

export function marshalPhase(boss, duel) {
  boss.spFloor = floorOf(duel.phase);
  boss.marshal.cycle = 0;
  boss.marshal.pause = MARSHAL.pause[1];
}

export function marshalBroken(boss, duel) {
  return boss.marshal.sunk || boss.marshal.racks.filter((r) => r.lost).length > duel.phase;
}

export function marshalDown(boss) {
  return boss.marshal.sunk || liveRacks(boss).length === 0;
}

export function marshalCause(boss) {
  return boss.marshal.sunk ? "fall" : boss.marshal.lastHit?.cause ?? "shell";
}

export function marshalSummary(boss) {
  const m = boss?.marshal ?? null;
  const a = m?.attack ?? null;
  return {
    attack: a
      ? {
          kind: a.kind,
          stage: a.stage,
          t: a.t,
          aim: a.aim ?? null,
          locked: a.lock !== undefined && a.lock !== null,
          to: a.to ?? null,
          count: a.count ?? null,
          launched: a.launched ?? null,
        }
      : null,
    racks: m ? m.racks.map((r) => ({ side: r.side, sp: rackSp(boss, r.side), max: MARSHAL.racks.sp, lost: r.lost })) : null,
    open: a?.kind === "volley" && a.stage === "open" ? Math.max(0, MARSHAL.racks.open - a.t) : 0,
    sunk: m ? m.sunk : false,
  };
}
