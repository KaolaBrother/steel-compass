import { createNavigator, navigate, toMove } from "./ai/steering.mjs";
import { applyDamage, armTank, fireShell, rayShape } from "./ballistics.mjs";
import { circleContact, queryCircle } from "./geom.mjs";
import { createTank } from "./kinematics.mjs";
import { flattenChunks } from "./world-props.mjs";
import { ARENA, CROWN, DUEL, FIRE, HIVE, HULLS, MARSHAL, SIM, TANK, TRAIN, WARDEN, paceOf } from "./tuning.mjs";

export const DUEL_SPECS = Object.freeze({ warden: WARDEN, marshal: MARSHAL, crown: CROWN, train: TRAIN, hive: HIVE });
export const DUEL_ENCOUNTERS = Object.freeze(Object.keys(DUEL_SPECS));

const EPS = 1e-9;
const DEG = Math.PI / 180;
const TRAVERSE_COS = Math.cos(WARDEN.traverse * DEG);
const TRAVERSE_SIN = Math.sin(WARDEN.traverse * DEG);
const FACE_COS = Math.cos(2 * DEG);
const LINE_SLACK = 0.01;
const ray = { s: 0, nx: 0, ny: 0 };
const touch = { x: 0, y: 0, nx: 0, ny: 0 };
const near = [];

export function createDuel(arenaSpec, compiled, encounter) {
  if (!DUEL_ENCOUNTERS.includes(encounter)) throw new Error(`unknown duel ${encounter}`);
  const boss = arenaSpec.boss;
  if (!boss) throw new Error("a duel needs the arena's boss gate and duel floor");
  const gate = compiled.markers.gates.find((g) => g.name === boss.gate);
  if (!gate) throw new Error(`unknown boss gate ${boss.gate}`);
  const [fx, fy, fr] = boss.floor.circle;
  return {
    encounter,
    stage: "waiting",
    t: 0,
    boss: null,
    phase: 0,
    phases: DUEL_SPECS[encounter].phases.length,
    gate: [...(boss.lake?.entry ?? gate.at)],
    floor: [fx, fy, fr],
    escorts: [],
    navigator: createNavigator(),
    seen: null,
    moving: false,
  };
}

export function createWarden(world, at, { id, heading }) {
  const t = armTank(createTank(world, { id, faction: "enemy", hull: "casemate", x: at[0], y: at[1], fx: heading[0], fy: heading[1] }), "warden");
  t.variant = "boss";
  t.boss = "warden";
  t.length = WARDEN.length;
  t.width = WARDEN.width;
  t.weak = { ...WARDEN.weak };
  t.grille = { cos: Math.cos(WARDEN.grille.arc * DEG), multiplier: WARDEN.grille.multiplier };
  t.spFloor = WARDEN.thresholds[0] ?? 0;
  t.invincible = Infinity;
  t.marked = true;
  t.warden = { attack: null, cycle: 0, pause: WARDEN.pause[1], tracks: { left: 0, right: 0 }, stopped: 0, stunned: 0, stun: null, sunk: false, lastHit: null };
  return t;
}

export function wardenShielded(duel) {
  return duel.stage === "incoming" || duel.stage === "entrance" || duel.stage === "break" || duel.stage === "finale";
}

export function unit(dx, dy) {
  const l = Math.sqrt(dx * dx + dy * dy);
  return l < EPS ? null : [dx / l, dy / l, l];
}

export function faceStick(t, dx, dy) {
  const u = unit(dx, dy);
  if (!u) return null;
  const c = t.fx * u[0] + t.fy * u[1];
  if (c >= FACE_COS) return null;
  if (c > 0) return toMove(u[0], u[1], 0.02);
  const side = t.fx * u[1] - t.fy * u[0] < 0 ? -1 : 1;
  return toMove(-t.fy * side, t.fx * side, 0.02);
}

function clampGun(t) {
  const c = t.tx * t.fx + t.ty * t.fy;
  if (c >= TRAVERSE_COS) return;
  const side = t.fx * t.ty - t.fy * t.tx < 0 ? -1 : 1;
  t.tx = t.fx * TRAVERSE_COS - t.fy * TRAVERSE_SIN * side;
  t.ty = t.fy * TRAVERSE_COS + t.fx * TRAVERSE_SIN * side;
}

function attackSpec(kind) {
  return kind === "charge" ? WARDEN.charge : WARDEN[kind];
}

function sees(view, t, p) {
  if (!p || !(p.sp > 0)) return false;
  const d = Math.hypot(p.x - t.x, p.y - t.y);
  return d <= WARDEN.sight && view.visible(t, p);
}

function nextKind(duel, t, view) {
  const cycle = WARDEN.phases[duel.phase];
  const kind = cycle[t.warden.cycle % cycle.length];
  if (kind !== "charge") return kind;
  const p = view.player;
  const d = Math.hypot(p.x - t.x, p.y - t.y);
  return d <= WARDEN.charge.length ? "charge" : cycle.find((k) => k !== "charge") ?? "shot";
}

export function chargeLine(ctx, t, length) {
  const world = ctx.world;
  const r = TANK.radius;
  const bit = 1 << t.tier;
  let best = length + LINE_SLACK;
  let solid = null;
  queryCircle(world.hash, t.x + (t.fx * length) / 2, t.y + (t.fy * length) / 2, length / 2 + r, near);
  for (const i of near) {
    if ((world.masks[i] & bit) === 0 || !ctx.isActive(i)) continue;
    if (ctx.arena.solids[i].chunkOf !== null && ctx.arena.solids[i].chunkOf !== undefined) continue;
    if (!rayShape(ray, world.shapes[i], t.x, t.y, t.fx, t.fy, best, r) || ray.s >= best) continue;
    if (ray.nx * t.fx + ray.ny * t.fy < 0) {
      best = Math.max(0, ray.s);
      solid = i;
    }
  }
  const reach = Math.min(best, length);
  return { x0: t.x, y0: t.y, x1: t.x + t.fx * reach, y1: t.y + t.fy * reach, length: reach, solid };
}

function startAttack(duel, t, view, events, at) {
  const kind = nextKind(duel, t, view);
  const spec = attackSpec(kind);
  const aim = kind === "charge" ? spec.aim + spec.lock * (paceOf(t, "glint") - 1) : spec.aim;
  t.warden.attack = { kind, stage: "aim", t: 0, aim, shots: kind === "charge" ? [] : [...spec.shots], fired: 0, glints: 0, lock: null, line: null, run: null };
  events.push({ type: "duel-commitment-started", at, enemy: t.id, kind, x: t.x, y: t.y, phase: duel.phase, duration: aim, heading: { x: t.tx, y: t.ty } });
}

function endAttack(ctx, t) {
  const [lo, hi] = WARDEN.pause;
  t.warden.attack = null;
  t.warden.cycle += 1;
  t.warden.pause = lo + (hi - lo) * ctx.random();
  t.mods = undefined;
}

export function wardenAction(ctx, duel, t, view, events) {
  const action = think(ctx, duel, t, view, events);
  if (!duel.moving) duel.navigator.wants = false;
  return action;
}

function think(ctx, duel, t, view, events) {
  const w = t.warden;
  const at = view.at;
  const p = view.player;
  duel.moving = false;
  if (duel.stage === "entrance") {
    const [fx, fy, fr] = duel.floor;
    const move = navigate(ctx.planner, ctx.world, duel.navigator, t, view.tanks, { at: [fx, fy], radius: fr * DUEL.entranceReach }, at, view.step, null);
    duel.moving = move !== null;
    return move ? { move, aim: { x: t.fx * 127, y: t.fy * 127 } } : null;
  }
  if (duel.stage !== "fight") return null;
  if (t.frozen === true || w.stunned > 0) return null;
  const a = w.attack;
  const seen = sees(view, t, p);
  if (seen) duel.seen = [p.x, p.y];
  if (a && a.stage === "run") {
    const [ux, uy] = a.run.dir;
    return { move: { x: Math.round(ux * 127), y: Math.round(uy * 127) }, aim: { x: ux, y: uy } };
  }
  if (a === null) {
    w.pause = Math.max(0, w.pause - SIM.dt / paceOf(t, "reload"));
    if (seen && w.pause <= EPS) startAttack(duel, t, view, events, at);
  }
  const atk = w.attack;
  if (w.stopped > 0) return atk && atk.lock === null && seen ? { move: null, aim: { x: p.x - t.x, y: p.y - t.y } } : null;
  if (atk) {
    if (atk.lock !== null || atk.stage !== "aim") return atk.lock ? { move: null, aim: { x: atk.lock[0], y: atk.lock[1] } } : null;
    if (!p || !(p.sp > 0)) return null;
    return { move: faceStick(t, p.x - t.x, p.y - t.y), aim: { x: p.x - t.x, y: p.y - t.y } };
  }
  if (seen && Math.hypot(p.x - t.x, p.y - t.y) <= WARDEN.range) return { move: faceStick(t, p.x - t.x, p.y - t.y), aim: { x: p.x - t.x, y: p.y - t.y } };
  const goal = seen ? { at: [p.x, p.y], radius: WARDEN.range * 0.6 } : duel.seen ? { at: duel.seen, radius: 2 } : p && p.sp > 0 ? { at: [p.x, p.y], radius: WARDEN.range * 0.6 } : null;
  if (!seen && duel.seen && Math.hypot(t.x - duel.seen[0], t.y - duel.seen[1]) <= 2.5) duel.seen = null;
  const move = navigate(ctx.planner, ctx.world, duel.navigator, t, view.tanks, goal, at, view.step, null);
  duel.moving = move !== null;
  return move ? { move, aim: { x: t.fx, y: t.fy } } : seen ? { move: faceStick(t, p.x - t.x, p.y - t.y), aim: { x: p.x - t.x, y: p.y - t.y } } : null;
}

function nearChunks(ctx, state, t, reach) {
  const out = [];
  const hx = t.x + t.fx * TANK.radius * 0.5;
  const hy = t.y + t.fy * TANK.radius * 0.5;
  const r = TANK.radius + ARENA.wallRadius.masonry + reach;
  for (const chunk of ctx.compiled.chunks) {
    if (state.world.chunks[chunk.id].state === "cleared") continue;
    const [ax, ay] = chunk.a;
    const [bx, by] = chunk.b;
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const k = l2 > 0 ? Math.max(0, Math.min(1, ((hx - ax) * dx + (hy - ay) * dy) / l2)) : 0;
    const ex = ax + dx * k - hx;
    const ey = ay + dy * k - hy;
    if (ex * ex + ey * ey <= r * r) out.push(chunk.id);
  }
  return out;
}

export function wardenBeforeDrive(ctx, state, duel, t, events, at) {
  const a = t.warden.attack;
  if (!a || a.stage !== "run") return;
  const ids = nearChunks(ctx, state, t, WARDEN.charge.reach + WARDEN.charge.speed * SIM.dt);
  if (ids.length > 0) flattenChunks(ctx.props, state.world, ids, events, at, t.id);
}

function blockingSolid(ctx, t, ux, uy) {
  const world = ctx.world;
  const r = TANK.radius + 0.15;
  const bit = 1 << t.tier;
  queryCircle(world.hash, t.x, t.y, r, near);
  let best = null;
  let depth = 0;
  for (const i of near) {
    if ((world.masks[i] & bit) === 0 || !ctx.isActive(i)) continue;
    const d = circleContact(touch, world.shapes[i], t.x, t.y, r);
    if (d <= 0 || touch.nx * ux + touch.ny * uy > -0.3) continue;
    if (d > depth) {
      depth = d;
      best = i;
    }
  }
  return best;
}

function abutmentOf(ctx, state, solid) {
  for (const q of ctx.compiled.props) {
    if (q.kind === "bridge" && state.world.props[q.id].state !== "destroyed" && q.solids.includes(solid)) return q.id;
  }
  return null;
}

function endCause(ctx, state, solid) {
  if (abutmentOf(ctx, state, solid) !== null) return "abutment";
  return ctx.arena.solids[solid].material === "steel" ? "pylon" : "blocked";
}

function openWindow(t, cause, duration, events, at) {
  events.push({ type: "duel-weak-window-opened", at, enemy: t.id, x: t.x, y: t.y, duration, cause });
}

function stun(t, cause, events, at) {
  t.warden.stunned = WARDEN.charge.stun;
  t.warden.stun = cause;
  openWindow(t, cause, WARDEN.charge.stun, events, at);
}

function endCharge(ctx, state, t, cause, events, at) {
  const a = t.warden.attack;
  const stunned = cause === "pylon" || cause === "abutment";
  events.push({ type: "warden-charge-ended", at, enemy: t.id, x: t.x, y: t.y, cause, stunned, travelled: a.run.travelled });
  t.mods = undefined;
  t.drive = 0;
  if (stunned) {
    endAttack(ctx, t);
    stun(t, cause, events, at);
    return;
  }
  a.stage = "recover";
  a.t = 0;
  a.recover = WARDEN.charge.recover;
}

export function wardenAfterDrive(t) {
  clampGun(t);
}

export function wardenCharge(ctx, state, t, view, events) {
  const at = view.at;
  const a = t.warden.attack;
  if (!a || a.stage !== "run") return;
  const run = a.run;
  const [ux, uy] = run.dir;
  const moved = (t.x - run.x) * ux + (t.y - run.y) * uy;
  run.x = t.x;
  run.y = t.y;
  run.travelled += moved;
  const p = view.player;
  if (p && p.sp > 0 && Math.hypot(p.x - t.x, p.y - t.y) < 2 * TANK.radius + 0.25 && (p.x - t.x) * ux + (p.y - t.y) * uy > 0) {
    applyDamage(p, WARDEN.charge.ram, events, { at, x: p.x, y: p.y, cause: "ram", zone: null, shell: null, source: "enemy", owner: t.id });
    endCharge(ctx, state, t, "ram", events, at);
    return;
  }
  if (run.travelled >= run.length - EPS) {
    endCharge(ctx, state, t, a.line.solid === null || !ctx.isActive(a.line.solid) ? "spent" : endCause(ctx, state, a.line.solid), events, at);
    return;
  }
  run.slow = moved < WARDEN.charge.speed * paceOf(t, "speed") * SIM.dt * WARDEN.charge.stall ? run.slow + 1 : 0;
  run.left -= SIM.dt;
  if (run.slow < WARDEN.charge.stallSteps && run.left > 0) return;
  const solid = blockingSolid(ctx, t, ux, uy);
  endCharge(ctx, state, t, solid === null ? "blocked" : endCause(ctx, state, solid), events, at);
}

function glint(t, events, at, lead) {
  events.push({ type: "barrel-glint", at, owner: t.id, x: t.x, y: t.y, heading: { x: t.tx, y: t.ty }, target: null, lead });
}

export function wardenFire(ctx, state, duel, t, view, events) {
  const w = t.warden;
  const at = view.at;
  if (w.stunned > 0) {
    w.stunned = Math.max(0, w.stunned - SIM.dt);
    if (w.stunned <= EPS) {
      w.stunned = 0;
      events.push({ type: "duel-weak-window-closed", at, enemy: t.id, x: t.x, y: t.y, cause: w.stun });
      w.stun = null;
    }
  }
  if (w.stopped > 0) {
    w.stopped = Math.max(0, w.stopped - SIM.dt);
    if (w.stopped <= EPS) {
      w.stopped = 0;
      events.push({ type: "duel-weak-window-closed", at, enemy: t.id, x: t.x, y: t.y, cause: "track" });
    }
  }
  const a = w.attack;
  if (!a || t.frozen === true) return;
  a.t += SIM.dt;
  if (a.stage === "recover") {
    if (a.t >= (a.recover ?? attackSpec(a.kind).recover) * paceOf(t, "reload") - EPS) endAttack(ctx, t);
    return;
  }
  if (a.stage === "run") return;
  if (a.kind === "charge") {
    const spec = WARDEN.charge;
    const p = view.player;
    const reach = p && p.sp > 0 ? Math.min(spec.length, Math.hypot(p.x - t.x, p.y - t.y) + spec.overshoot) : spec.length;
    if (a.lock === null) a.line = chargeLine(ctx, t, reach);
    if (a.lock === null && a.t >= a.aim - spec.lock * paceOf(t, "glint") - EPS) a.lock = [t.fx, t.fy];
    if (a.t < a.aim - EPS) return;
    const speed = spec.speed * paceOf(t, "speed");
    a.line = chargeLine(ctx, t, a.line.length);
    a.stage = "run";
    a.t = 0;
    a.run = { dir: [t.fx, t.fy], x: t.x, y: t.y, length: a.line.length, travelled: 0, slow: 0, left: a.line.length / speed + 0.5 };
    t.mods = { speed: spec.speed / HULLS.casemate.topSpeed };
    t.drive = speed;
    events.push({ type: "warden-charge", at, enemy: t.id, x: t.x, y: t.y, to: { x: a.line.x1, y: a.line.y1 }, heading: { x: t.fx, y: t.fy } });
    return;
  }
  const lead = FIRE.glint * paceOf(t, "glint");
  while (a.glints < a.shots.length && a.t >= a.aim + a.shots[a.glints] - lead - EPS) {
    if (a.lock === null) a.lock = [t.tx, t.ty];
    glint(t, events, at, lead);
    a.glints += 1;
  }
  while (a.fired < a.shots.length && a.t >= a.aim + a.shots[a.fired] - EPS) {
    fireShell(state.shells, t, events, { at, dx: a.lock[0], dy: a.lock[1], damage: WARDEN.shell.damage, speed: WARDEN.shell.speed });
    a.fired += 1;
  }
  if (a.fired >= a.shots.length) {
    a.stage = "recover";
    a.t = 0;
  }
}

function trackSide(t, x, y) {
  return (x - t.x) * -t.fy + (y - t.y) * t.fx >= 0 ? "left" : "right";
}

export function wardenHits(ctx, state, duel, t, events, from, at) {
  const w = t.warden;
  const end = events.length;
  for (let k = from; k < end; k += 1) {
    const e = events[k];
    if (e.type === "tank-hit" && e.target === t.id) {
      if (e.cause === "fall") w.sunk = true;
      if (e.damage > 0) w.lastHit = { owner: e.owner ?? null, by: e.by ?? null, cause: e.cause };
      continue;
    }
    if (e.type !== "armour-hit" || e.target !== t.id || e.zone !== "side" || !(e.damage > 0) || wardenShielded(duel)) continue;
    const side = trackSide(t, e.x, e.y);
    w.tracks[side] += 1;
    events.push({ type: "warden-track-hit", at, enemy: t.id, track: side, hits: w.tracks[side], of: WARDEN.track.hits, x: e.x, y: e.y });
    if (w.tracks[side] < WARDEN.track.hits) continue;
    w.tracks[side] = 0;
    if (w.stopped <= 0) openWindow(t, "track", WARDEN.track.stop, events, at);
    w.stopped = WARDEN.track.stop;
    if (w.attack && w.attack.stage === "run") endCharge(ctx, state, t, "track", events, at);
  }
}

export function interruptWarden(boss, events, at, cause) {
  const w = boss.warden;
  if (w.attack?.stage === "run") events.push({ type: "warden-charge-ended", at, enemy: boss.id, x: boss.x, y: boss.y, cause, stunned: false, travelled: w.attack.run.travelled });
  if (w.stunned > 0 || w.stopped > 0) events.push({ type: "duel-weak-window-closed", at, enemy: boss.id, x: boss.x, y: boss.y, cause });
  w.attack = null;
  w.stunned = 0;
  w.stun = null;
  w.stopped = 0;
  w.tracks.left = 0;
  w.tracks.right = 0;
  boss.mods = undefined;
  boss.drive = 0;
}

export function wardenPhase(boss, duel) {
  boss.spFloor = WARDEN.thresholds[duel.phase] ?? 0;
  boss.warden.cycle = 0;
  boss.warden.pause = WARDEN.pause[1];
}

export function wardenBroken(boss) {
  return boss.sp <= boss.spFloor + EPS || boss.warden.sunk;
}

export function wardenDown(boss) {
  return boss.sp <= EPS || boss.warden.sunk;
}

export function wardenCause(boss) {
  return boss.warden.sunk ? "fall" : boss.warden.lastHit?.cause ?? "shell";
}

export function wardenSummary(boss) {
  const w = boss?.warden ?? null;
  const a = w?.attack ?? null;
  return {
    attack: a ? { kind: a.kind, stage: a.stage, t: a.t, aim: a.aim, locked: a.lock !== null, line: a.line } : null,
    stunned: w ? w.stunned : 0,
    stopped: w ? w.stopped : 0,
    tracks: w ? { ...w.tracks } : null,
    sunk: w ? w.sunk : false,
  };
}
