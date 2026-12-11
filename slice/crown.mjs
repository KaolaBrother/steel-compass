import { toMove } from "./ai/steering.mjs";
import { applyDamage, armTank, fireShell, inGap, rayShape, rayTankHitbox, splash } from "./ballistics.mjs";
import { faceStick, unit } from "./duel.mjs";
import { queryCircle } from "./geom.mjs";
import { createTank } from "./kinematics.mjs";
import { launchHomingMissile } from "./missiles.mjs";
import { flattenChunks } from "./world-props.mjs";
import { CROWN, DRIVE, FIRE, SIM, paceOf } from "./tuning.mjs";

const EPS = 1e-9;
const DEG = Math.PI / 180;
const GAP_COS = Math.cos(((360 - CROWN.collar.span) / 2) * DEG);
const CORNERS = Object.freeze([[1, 1], [1, -1], [-1, -1], [-1, 1]]);
const BACK_COS = Math.cos(DRIVE.backStepAngle * DEG);
const NEEDS_SIGHT = Object.freeze({ salvo: true, volley: true, sweep: false, barrage: false });
const ray = { s: 0, nx: 0, ny: 0 };
const near = [];

export function createCrown(world, at, { id, heading }) {
  const t = armTank(createTank(world, { id, faction: "enemy", hull: "crawler", x: at[0], y: at[1], fx: heading[0], fy: heading[1] }), "crown");
  t.variant = "boss";
  t.boss = "crown";
  t.length = CROWN.length;
  t.width = CROWN.width;
  t.body = CROWN.body;
  t.weak = { ...CROWN.weak[0] };
  t.spFloor = floorOf(0);
  t.invincible = Infinity;
  t.marked = true;
  const each = CROWN.sp[0] / CROWN.turrets.count;
  t.crown = {
    attack: null,
    cycle: 0,
    pause: CROWN.pause[1],
    collar: 0,
    turrets: CORNERS.slice(0, CROWN.turrets.count).map((c, index) => ({ index, sp: each, max: each, lost: false })),
    goal: null,
    hold: 0,
    mark: null,
    marks: 0,
    sweeps: 0,
    lastHit: null,
  };
  setGap(t);
  return t;
}

function floorOf(phase) {
  let floor = 0;
  for (let k = phase + 1; k < CROWN.sp.length; k += 1) floor += CROWN.sp[k];
  return floor;
}

export function turretPoint(t, index) {
  const [sa, sb] = CORNERS[index];
  const a = (CROWN.length / 2) * CROWN.turrets.inset * sa;
  const b = (CROWN.width / 2) * CROWN.turrets.inset * sb;
  return [t.x + t.fx * a - t.fy * b, t.y + t.fy * a + t.fx * b];
}

export function gapHeading(t) {
  const c = Math.cos(t.crown.collar);
  const s = Math.sin(t.crown.collar);
  return [t.fx * c - t.fy * s, t.fy * c + t.fx * s];
}

export function turretInGap(t, index) {
  if (t.gap === undefined) return false;
  const [x, y] = turretPoint(t, index);
  return inGap(t, x, y);
}

function liveTurrets(t) {
  return t.crown.turrets.filter((q) => !q.lost);
}

function setGap(t) {
  const [x, y] = gapHeading(t);
  t.gap = { x, y, cos: GAP_COS, multiplier: 0 };
  t.gap.multiplier = liveTurrets(t).some((q) => turretInGap(t, q.index)) ? CROWN.collar.multiplier : 0;
}

function sees(view, t, p) {
  if (!p || !(p.sp > 0)) return false;
  return Math.hypot(p.x - t.x, p.y - t.y) <= CROWN.sight && view.visible(t, p);
}

function goalOf(duel, p) {
  const [fx, fy, fr] = duel.floor;
  const r = Math.min(CROWN.roam, fr);
  if (!p || !(p.sp > 0)) return [fx, fy];
  const u = unit(p.x - fx, p.y - fy);
  if (!u) return [fx, fy];
  const k = Math.min(r, u[2]);
  return [fx + u[0] * k, fy + u[1] * k];
}

export function crownAction(ctx, duel, t, view) {
  const p = view.player;
  duel.moving = false;
  duel.navigator.wants = false;
  if (duel.stage === "entrance") {
    const u = unit(duel.floor[0] - t.x, duel.floor[1] - t.y);
    if (!u) return null;
    duel.moving = true;
    duel.navigator.wants = true;
    return { move: toMove(u[0], u[1]), aim: { x: u[0], y: u[1] } };
  }
  if (duel.stage !== "fight" || t.frozen === true) return null;
  const alive = p && p.sp > 0;
  if (alive && sees(view, t, p)) duel.seen = [p.x, p.y];
  const aim = t.crown.attack?.kind === "sweep" ? null : alive ? { x: p.x - t.x, y: p.y - t.y } : null;
  const c = t.crown;
  if (c.goal === null) {
    c.hold = Math.max(0, c.hold - SIM.dt);
    if (c.hold <= EPS) {
      const g = goalOf(duel, p);
      if (Math.hypot(g[0] - t.x, g[1] - t.y) > CROWN.reach) c.goal = g;
      else c.hold = CROWN.hold;
    }
  }
  const u = c.goal ? unit(c.goal[0] - t.x, c.goal[1] - t.y) : null;
  if (u && u[2] > CROWN.reach / 2) {
    duel.moving = true;
    duel.navigator.wants = true;
    return { move: toMove(u[0], u[1], Math.min(1, u[2] / 2)), aim, hold: t.fx * u[0] + t.fy * u[1] < BACK_COS };
  }
  if (c.goal !== null) {
    c.goal = null;
    c.hold = CROWN.hold;
  }
  return { move: alive ? faceStick(t, p.x - t.x, p.y - t.y) : null, aim };
}

function nextKind(t, duel, seen) {
  const cycle = CROWN.phases[duel.phase];
  for (let k = 0; k < cycle.length; k += 1) {
    const kind = cycle[(t.crown.cycle + k) % cycle.length];
    if (!NEEDS_SIGHT[kind] || seen) {
      t.crown.cycle += k;
      return kind;
    }
  }
  return null;
}

function startAttack(ctx, duel, t, view, events, at) {
  const c = t.crown;
  const p = view.player;
  if (!p || !(p.sp > 0)) return;
  const seen = sees(view, t, p);
  const kind = nextKind(t, duel, seen);
  if (kind === null) return;
  if (kind === "salvo") {
    const shots = liveTurrets(t).map((q, k) => ({ turret: q.index, at: k * CROWN.salvo.gap, lock: null }));
    c.attack = { kind, stage: "aim", t: 0, aim: CROWN.salvo.aim, shots, glints: 0, fired: 0 };
    events.push({ type: "duel-commitment-started", at, enemy: t.id, kind, x: t.x, y: t.y, phase: duel.phase, duration: CROWN.salvo.aim, heading: { x: p.x - t.x, y: p.y - t.y }, turrets: shots.map((s) => s.turret) });
    return;
  }
  if (kind === "sweep") {
    const u = p && p.sp > 0 ? unit(p.x - t.x, p.y - t.y) : null;
    const start = Math.atan2(u ? u[1] : t.ty, u ? u[0] : t.tx);
    const turn = ctx.random() < 0.5 ? 1 : -1;
    const from = start - turn * (90 + 90 * ctx.random()) * DEG;
    const warn = CROWN.sweep.warn * paceOf(t, "glint");
    c.attack = { kind, stage: "warn", t: 0, aim: warn, from, angle: from, turn, swept: 0, hit: [], burning: [], walls: 0 };
    events.push({ type: "duel-commitment-started", at, enemy: t.id, kind, x: t.x, y: t.y, phase: duel.phase, duration: warn, heading: { x: Math.cos(from), y: Math.sin(from) }, turn, range: CROWN.sweep.range });
    return;
  }
  if (kind === "barrage") {
    const warn = CROWN.barrage.warn * paceOf(t, "glint");
    c.attack = { kind, stage: "mark", t: 0, aim: warn, placed: 0 };
    events.push({ type: "duel-commitment-started", at, enemy: t.id, kind, x: t.x, y: t.y, phase: duel.phase, duration: warn, heading: { x: t.tx, y: t.ty }, marks: CROWN.barrage.marks });
    placeMark(t, p, events, at);
    return;
  }
  const warn = CROWN.volley.warn * paceOf(t, "glint");
  c.attack = { kind, stage: "warn", t: 0, aim: warn, count: CROWN.volley.count, launched: 0 };
  events.push({ type: "duel-commitment-started", at, enemy: t.id, kind, x: t.x, y: t.y, phase: duel.phase, duration: warn, heading: { x: t.fx, y: t.fy }, count: CROWN.volley.count });
}

function endAttack(ctx, t) {
  const [lo, hi] = CROWN.pause;
  const c = t.crown;
  c.attack = null;
  c.cycle += 1;
  c.pause = lo + (hi - lo) * ctx.random();
}

function placeMark(t, p, events, at) {
  const c = t.crown;
  const a = c.attack;
  if (!p || !(p.sp > 0)) {
    c.mark = null;
    return;
  }
  c.marks += 1;
  a.placed += 1;
  c.mark = { x: p.x, y: p.y, until: at + a.aim, salvo: c.marks, radius: CROWN.barrage.blast };
  events.push({ type: "crown-shelling-marked", at, enemy: t.id, x: p.x, y: p.y, radius: CROWN.barrage.blast, until: c.mark.until, salvo: c.marks });
}

export function beamTrace(ctx, t, ux, uy, length = CROWN.sweep.range) {
  const world = ctx.world;
  queryCircle(world.hash, t.x + (ux * length) / 2, t.y + (uy * length) / 2, length / 2 + 0.05, near);
  let best = length;
  let solid = -1;
  for (const i of near) {
    const s = ctx.arena.solids[i];
    if (s.material === "water" || s.height !== "full" || !ctx.isActive(i)) continue;
    if (!rayShape(ray, world.shapes[i], t.x, t.y, ux, uy, best, 0) || ray.s >= best) continue;
    best = ray.s;
    solid = i;
  }
  const chunk = solid >= 0 ? ctx.arena.solids[solid].chunkOf ?? null : null;
  return { s: best, solid, chunk, x: t.x + ux * best, y: t.y + uy * best };
}

function sweepStep(ctx, state, t, tanks, events, at) {
  const a = t.crown.attack;
  const step = CROWN.sweep.turn * paceOf(t, "turret") * DEG * SIM.dt;
  a.angle += a.turn * step;
  a.swept += step;
  const ux = Math.cos(a.angle);
  const uy = Math.sin(a.angle);
  t.tx = ux;
  t.ty = uy;
  const end = beamTrace(ctx, t, ux, uy);
  const burning = end.chunk !== null ? [end.chunk] : [];
  const done = a.burning.filter((c) => !burning.includes(c));
  for (const c of burning) {
    if (a.burning.includes(c)) continue;
    a.walls += 1;
    events.push({ type: "crown-beam-blocked", at, enemy: t.id, chunk: c, solid: end.solid, x: end.x, y: end.y });
  }
  a.burning = burning;
  if (done.length > 0) flattenChunks(ctx.props, state.world, done, events, at, t.id);
  a.end = [end.x, end.y];
  for (const tank of tanks) {
    if (tank === t || tank.faction === t.faction || !(tank.sp > 0) || a.hit.includes(tank.id)) continue;
    if (!rayTankHitbox(ray, tank, t.x, t.y, ux, uy, end.s, 0)) continue;
    a.hit.push(tank.id);
    events.push({ type: "crown-beam-hit", at, enemy: t.id, target: tank.id, x: t.x + ux * ray.s, y: t.y + uy * ray.s });
    applyDamage(tank, CROWN.sweep.damage, events, { at, x: t.x + ux * ray.s, y: t.y + uy * ray.s, cause: "beam", zone: null, shell: null, source: "enemy", owner: t.id });
  }
}

function endSweep(ctx, state, t, events, at) {
  const a = t.crown.attack;
  if (a.burning.length > 0) flattenChunks(ctx.props, state.world, a.burning, events, at, t.id);
  a.burning = [];
  t.crown.sweeps += 1;
  events.push({ type: "crown-sweep-ended", at, enemy: t.id, x: t.x, y: t.y, walls: a.walls, hits: a.hit.length });
}

function launch(state, t, k, target, events, at) {
  const V = CROWN.volley;
  const S = CROWN.missile;
  const side = k % 2 === 0 ? 1 : -1;
  const x = t.x - t.fy * V.offset * side - t.fx * V.back;
  const y = t.y + t.fx * V.offset * side - t.fy * V.back;
  const u = target ? unit(target.x - x, target.y - y) : null;
  const [ux, uy] = u ?? [t.fx, t.fy];
  const missile = launchHomingMissile(state.missiles, {
    position: { x, y, altitude: V.height },
    phase: "homing",
    heading: { x: ux, y: uy, altitude: S.climb },
    target,
    source: t,
    speed: S.speed * paceOf(t, "speed"),
    damage: S.damage,
    lifetime: S.lifetime,
    guidance: { turnRate: S.turn * DEG, window: S.guidance },
  });
  events.push({ type: "missile-launched", at, id: missile.id, x, y, altitude: V.height, damage: missile.damage, target: target?.id ?? null, targetPresent: target !== null, source: "enemy", owner: t.id, launcher: side > 0 ? "left" : "right" });
}

function stepMark(ctx, state, t, tanks, events, at) {
  const c = t.crown;
  const m = c.mark;
  if (!m || at < m.until - EPS) return;
  c.mark = null;
  const hits = splash(ctx.ballistics, tanks, m.x, m.y, CROWN.barrage.blast, CROWN.barrage.damage, events, { at, source: "enemy", owner: t.id, exclude: t.id, active: ctx.isActive, spare: "enemy" });
  events.push({ type: "crown-shelled", at, enemy: t.id, x: m.x, y: m.y, radius: CROWN.barrage.blast, salvo: m.salvo, hits });
}

export function crownFire(ctx, state, duel, t, view, events) {
  const c = t.crown;
  const at = view.at;
  if (duel.phase === 0) {
    c.collar += CROWN.collar.turn * DEG * SIM.dt;
    if (c.collar > Math.PI) c.collar -= 2 * Math.PI;
    setGap(t);
  }
  if (t.frozen === true) return;
  if (c.attack === null) {
    c.pause = Math.max(0, c.pause - SIM.dt / paceOf(t, "reload"));
    if (c.pause <= EPS) startAttack(ctx, duel, t, view, events, at);
    return;
  }
  const a = c.attack;
  a.t += SIM.dt;
  const p = view.player;
  if (a.kind === "salvo") {
    if (a.stage === "recover") {
      if (a.t >= CROWN.salvo.recover * paceOf(t, "reload") - EPS) endAttack(ctx, t);
      return;
    }
    const lead = FIRE.glint * paceOf(t, "glint");
    while (a.glints < a.shots.length && a.t >= a.aim + a.shots[a.glints].at - lead - EPS) {
      const s = a.shots[a.glints];
      a.glints += 1;
      if (c.turrets[s.turret].lost) continue;
      const [x, y] = turretPoint(t, s.turret);
      const u = p && p.sp > 0 ? unit(p.x - x, p.y - y) : null;
      s.lock = u ? [u[0], u[1]] : [t.fx, t.fy];
      events.push({ type: "barrel-glint", at, owner: t.id, x, y, heading: { x: s.lock[0], y: s.lock[1] }, target: null, turret: s.turret, lead });
    }
    while (a.fired < a.shots.length && a.t >= a.aim + a.shots[a.fired].at - EPS) {
      const s = a.shots[a.fired];
      a.fired += 1;
      if (s.lock === null || c.turrets[s.turret].lost) continue;
      const [x, y] = turretPoint(t, s.turret);
      fireShell(state.shells, t, events, { at, x, y, dx: s.lock[0], dy: s.lock[1], damage: CROWN.salvo.damage, speed: CROWN.salvo.speed });
    }
    if (a.fired >= a.shots.length) {
      a.stage = "recover";
      a.t = 0;
    }
    return;
  }
  if (a.kind === "sweep") {
    if (a.stage === "warn") {
      t.tx = Math.cos(a.from);
      t.ty = Math.sin(a.from);
      if (a.t < a.aim - EPS) return;
      a.stage = "sweep";
      a.t = 0;
      events.push({ type: "crown-sweep-started", at, enemy: t.id, x: t.x, y: t.y, heading: { x: t.tx, y: t.ty }, turn: a.turn, range: CROWN.sweep.range, duration: 360 / (CROWN.sweep.turn * paceOf(t, "turret")) });
    }
    return;
  }
  if (a.kind === "barrage") {
    if (c.mark !== null) return;
    if (a.placed < CROWN.barrage.marks) {
      placeMark(t, p, events, at);
      if (c.mark !== null) return;
    }
    endAttack(ctx, t);
    return;
  }
  if (a.stage === "warn") {
    if (a.t < a.aim - EPS) return;
    a.stage = "launch";
    a.t = 0;
  }
  const target = p && p.sp > 0 ? p : null;
  while (a.launched < a.count && a.t >= a.launched * CROWN.volley.gap - EPS) {
    launch(state, t, a.launched, target, events, at);
    a.launched += 1;
  }
  if (a.launched >= a.count) endAttack(ctx, t);
}

export function crownImpact(ctx, state, duel, t, view, events) {
  if (duel.stage !== "fight") return;
  const at = view.at;
  const tanks = view.tanks.filter((x) => x.faction !== "enemy");
  stepMark(ctx, state, t, tanks, events, at);
  const a = t.crown.attack;
  if (!a || a.kind !== "sweep" || a.stage !== "sweep" || a.t <= 0) return;
  sweepStep(ctx, state, t, tanks, events, at);
  if (a.swept < 2 * Math.PI - EPS) return;
  endSweep(ctx, state, t, events, at);
  endAttack(ctx, t);
}

function nearestGapTurret(t, x, y) {
  let best = null;
  let d = Infinity;
  for (const q of liveTurrets(t)) {
    if (!turretInGap(t, q.index)) continue;
    const [qx, qy] = turretPoint(t, q.index);
    const e = Math.hypot(qx - x, qy - y);
    if (e < d) {
      d = e;
      best = q;
    }
  }
  return best;
}

export function crownHits(ctx, state, duel, t, events, from, at) {
  const c = t.crown;
  const end = events.length;
  for (let k = from; k < end; k += 1) {
    const e = events[k];
    if (e.type !== "tank-hit" || e.target !== t.id || !(e.damage > 0)) continue;
    c.lastHit = { owner: e.owner ?? null, by: e.by ?? null, cause: e.cause, x: e.x, y: e.y };
    if (duel.phase !== 0 || t.gap === undefined) continue;
    const q = Number.isFinite(e.x) && inGap(t, e.x, e.y) ? nearestGapTurret(t, e.x, e.y) : null;
    if (q === null) continue;
    q.sp = Math.max(0, q.sp - e.damage);
    if (q.sp > EPS) continue;
    q.sp = 0;
    q.lost = true;
    events.push({ type: "crown-turret-lost", at, enemy: t.id, turret: q.index, turrets: liveTurrets(t).length, x: e.x, y: e.y, cause: e.cause, bounced: e.bounced === true });
  }
  if (duel.phase === 0 && t.gap !== undefined) {
    t.sp = t.spFloor + liveTurrets(t).reduce((s, q) => s + q.sp, 0);
    setGap(t);
  }
}

export function interruptCrown(boss, events, at, cause) {
  const c = boss.crown;
  if (c.attack?.kind === "sweep" && c.attack.stage === "sweep") events.push({ type: "crown-sweep-ended", at, enemy: boss.id, x: boss.x, y: boss.y, walls: c.attack.walls, hits: c.attack.hit.length, cause });
  c.attack = null;
  c.mark = null;
  boss.mods = undefined;
  boss.drive = 0;
}

export function crownPhase(boss, duel) {
  const c = boss.crown;
  boss.spFloor = floorOf(duel.phase);
  boss.weak = { ...CROWN.weak[duel.phase] };
  if (duel.phase > 0) delete boss.gap;
  c.cycle = 0;
  c.pause = CROWN.pause[1];
}

export function crownBroken(boss, duel) {
  if (duel.phase === 0) return liveTurrets(boss).length === 0;
  return boss.sp <= boss.spFloor + EPS;
}

export function crownDown(boss) {
  return boss.sp <= EPS;
}

export function crownCause(boss) {
  return boss.crown.lastHit?.cause ?? "shell";
}

export function crownSummary(boss) {
  const c = boss?.crown ?? null;
  const a = c?.attack ?? null;
  return {
    attack: a
      ? {
          kind: a.kind,
          stage: a.stage,
          t: a.t,
          aim: a.aim,
          angle: a.angle ?? null,
          from: a.from ?? null,
          turn: a.turn ?? null,
          swept: a.swept ?? null,
          end: a.end ?? null,
          count: a.count ?? null,
          launched: a.launched ?? null,
        }
      : null,
    collar: boss?.gap !== undefined ? { x: boss.gap.x, y: boss.gap.y, open: boss.gap.multiplier > 0 } : null,
    turrets: c ? c.turrets.map((q) => ({ index: q.index, sp: q.sp, max: q.max, lost: q.lost, inGap: turretInGap(boss, q.index) })) : null,
    mark: c?.mark ? { ...c.mark } : null,
    core: boss ? boss.weak.rear > 1 : false,
    sunk: false,
  };
}
