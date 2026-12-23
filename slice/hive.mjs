import { applyDamage, armTank, fireShell } from "./ballistics.mjs";
import { pointInShape } from "./geom.mjs";
import { createTank } from "./kinematics.mjs";
import { enlist } from "./lanes.mjs";
import { along, measure } from "./train.mjs";
import { FIRE, HIVE, SIM, TANK, paceOf } from "./tuning.mjs";
import { flyWasp, launchWasp, strikeWasps } from "./wasps.mjs";

const EPS = 1e-9;
const DEG = Math.PI / 180;
const STILL = Object.freeze({ x: 0, y: 0 });
const lakeCache = new WeakMap();

export function lakeOf(ctx) {
  const { lake } = ctx.stage.arena.boss;
  let out = lakeCache.get(lake);
  if (!out) {
    out = { entry: lake.entry, stations: lake.stations, landings: lake.landings.map((l) => ({ name: l.name, track: measure(l.path, false) })) };
    lakeCache.set(lake, out);
  }
  return out;
}

export function createHive(world, at, { id, heading }) {
  const l = Math.hypot(heading[0], heading[1]) || 1;
  const t = armTank(createTank(world, { id, faction: "enemy", hull: "hovercraft", x: at[0], y: at[1], fx: heading[0] / l, fy: heading[1] / l }), "hive");
  t.variant = "boss";
  t.boss = "hive";
  t.length = HIVE.length;
  t.width = HIVE.width;
  t.body = HIVE.body;
  t.weak = { ...HIVE.afloat };
  t.spFloor = HIVE.thresholds[0] ?? 0;
  t.invincible = Infinity;
  t.marked = true;
  t.hive = {
    x: at[0],
    y: at[1],
    fx: heading[0] / l,
    fy: heading[1] / l,
    speed: 0,
    station: 0,
    ashore: false,
    open: false,
    attack: null,
    cycle: 0,
    pause: HIVE.pause[1],
    landing: null,
    swarm: [],
    wave: { count: 0, down: 0, at: 0 },
    scatter: false,
    rammed: [],
    lastHit: null,
  };
  return t;
}

function rolling(duel) {
  return duel.stage === "entrance" || duel.stage === "fight";
}

function turnToward(h, ux, uy, step) {
  const c = h.fx * ux + h.fy * uy;
  const s = h.fx * uy - h.fy * ux;
  const a = Math.atan2(s, c);
  const k = Math.max(-step, Math.min(step, a));
  const cos = Math.cos(k);
  const sin = Math.sin(k);
  const fx = h.fx * cos - h.fy * sin;
  const fy = h.fx * sin + h.fy * cos;
  const l = Math.hypot(fx, fy) || 1;
  h.fx = fx / l;
  h.fy = fy / l;
}

function afloat(ctx, x, y) {
  return ctx.arena.water.some((w) => w.depth === "deep" && pointInShape(w.shape, x, y));
}

function wearPlates(t) {
  const h = t.hive;
  t.weak = { ...(h.open ? HIVE.open : h.ashore ? HIVE.ashore : HIVE.afloat) };
}

function setOpen(t, open, duration, cause, events, at) {
  t.hive.open = open;
  wearPlates(t);
  events.push({ type: open ? "duel-weak-window-opened" : "duel-weak-window-closed", at, enemy: t.id, x: t.x, y: t.y, cause, ...(open ? { duration } : {}) });
}

function touchShore(ctx, t, events, at, name) {
  const h = t.hive;
  const ashore = !afloat(ctx, h.x, h.y);
  if (ashore === h.ashore) return;
  h.ashore = ashore;
  wearPlates(t);
  const spot = { at, enemy: t.id, name, x: h.x, y: h.y };
  events.push(ashore ? { type: "hive-landed", ...spot } : { type: "hive-afloat", ...spot });
}

function glide(t, [gx, gy], face) {
  const h = t.hive;
  const S = HIVE.swim;
  const dx = gx - h.x;
  const dy = gy - h.y;
  const d = Math.hypot(dx, dy);
  h.speed = Math.min(S.speed * paceOf(t, "speed"), h.speed + S.accel * SIM.dt, Math.sqrt(2 * S.accel * d));
  const move = Math.min(d, h.speed * SIM.dt);
  if (d > EPS) {
    h.x += (dx / d) * move;
    h.y += (dy / d) * move;
  }
  const look = d > S.near ? [dx, dy] : face;
  const l = look ? Math.hypot(look[0], look[1]) : 0;
  if (l > EPS) turnToward(h, look[0] / l, look[1] / l, S.turn * DEG * SIM.dt);
  if (d - move <= EPS) h.speed = 0;
  return d - move <= 0.05;
}

function crawl(t, duel, track, a) {
  const h = t.hive;
  const C = HIVE.crawl;
  h.speed = Math.min(C.speed * (duel.phase === duel.phases - 1 ? C.rush : 1) * paceOf(t, "speed"), h.speed + C.accel * SIM.dt);
  a.s = Math.min(track.length, a.s + h.speed * SIM.dt);
  [h.x, h.y] = along(track, a.s);
  const [ax, ay] = along(track, a.s + 1.2);
  const [bx, by] = along(track, a.s - 0.6);
  const l = Math.hypot(ax - bx, ay - by);
  if (l > EPS) turnToward(h, (ax - bx) / l, (ay - by) / l, C.turn * DEG * SIM.dt);
  return a.s >= track.length - EPS;
}

function place(t, state) {
  const h = t.hive;
  Object.assign(t, { x: h.x, y: h.y, fx: h.fx, fy: h.fy, vx: h.fx * h.speed, vy: h.fy * h.speed });
  for (const w of h.swarm) {
    const tank = state.enemies.find((e) => e.id === w.id);
    if (tank) Object.assign(tank, { x: w.x, y: w.y, fx: w.fx, fy: w.fy, vx: w.vx, vy: w.vy });
  }
}

function nextStation(ctx, t, p) {
  const { stations } = lakeOf(ctx);
  const h = t.hive;
  const near = p ?? h;
  const order = stations.map((s, k) => ({ k, d: Math.hypot(s[0] - near.x, s[1] - near.y) })).filter((s) => s.k !== h.station);
  order.sort((a, b) => a.d - b.d || a.k - b.k);
  h.station = order[Math.floor(ctx.random() * Math.min(3, order.length))].k;
}

function endAttack(ctx, t, p) {
  const h = t.hive;
  const [lo, hi] = HIVE.pause;
  h.attack = null;
  h.cycle += 1;
  h.pause = lo + (hi - lo) * ctx.random();
  nextStation(ctx, t, p);
}

function pickLanding(ctx, t, p) {
  const { landings } = lakeOf(ctx);
  const h = t.hive;
  const near = p ?? h;
  let best = -1;
  let from = Infinity;
  landings.forEach(({ track }, k) => {
    if (k === h.landing) return;
    const [x, y] = along(track, track.length / 2);
    const d = Math.hypot(x - near.x, y - near.y);
    if (d >= from) return;
    from = d;
    best = k;
  });
  return best;
}

function sees(view, t, p) {
  return p !== null && p.sp > 0 && Math.hypot(p.x - t.x, p.y - t.y) <= HIVE.sight && view.visible(t, p);
}

function startAttack(ctx, duel, t, view, events) {
  const h = t.hive;
  const { at, player: p } = view;
  const cycle = HIVE.phases[duel.phase];
  const kind = cycle[h.cycle % cycle.length];
  if (kind === "land") {
    h.landing = pickLanding(ctx, t, p);
    const { name, track } = lakeOf(ctx).landings[h.landing];
    const [x, y] = along(track, track.length / 2);
    h.attack = { kind, stage: "approach", t: 0, landing: h.landing, s: 0 };
    events.push({ type: "hive-landing", at, enemy: t.id, landing: h.landing, name, x, y });
    return;
  }
  if (kind === "swarm") {
    if (h.swarm.length > 0) return;
    const count = HIVE.hatch.count[duel.phase];
    const aim = HIVE.hatch.warn * paceOf(t, "glint");
    h.attack = { kind, stage: "warn", t: 0, aim, count, launched: 0, left: 0 };
    events.push({ type: "duel-commitment-started", at, enemy: t.id, kind, x: t.x, y: t.y, phase: duel.phase, duration: aim, heading: { x: t.fx, y: t.fy }, count });
    return;
  }
  if (!sees(view, t, p)) {
    h.cycle += 1;
    return;
  }
  const S = HIVE.shot;
  h.attack = { kind, stage: "aim", t: 0, aim: S.aim, shots: Array.from({ length: S.count[duel.phase] }, (_, k) => k * S.gap), fired: 0, glints: 0, lock: null };
  events.push({ type: "duel-commitment-started", at, enemy: t.id, kind, x: t.x, y: t.y, phase: duel.phase, duration: S.aim, heading: { x: t.tx, y: t.ty } });
}

export function hiveLive(sim, t, events) {
  const { state } = sim;
  const h = t.hive;
  enlist(state);
  const a = h.attack;
  if (state.duel.stage !== "fight" || t.frozen === true || a?.kind !== "swarm" || a.stage !== "launch" || a.launched >= a.count) return;
  if (a.t < a.launched * HIVE.hatch.gap - EPS) return;
  const n = a.launched;
  const angle = Math.atan2(h.fy, h.fx) + Math.PI / 2 + (n * 2 * Math.PI) / a.count;
  const facing = [Math.cos(angle), Math.sin(angle)];
  h.swarm.push(launchWasp(sim, HIVE.wasp, { n, at: [h.x, h.y], facing, escort: true }, events));
  a.launched += 1;
  if (a.launched < a.count) return;
  a.stage = "open";
  a.left = HIVE.hatch.open;
}

export function hiveAction(ctx, duel, t, view) {
  duel.moving = false;
  duel.navigator.wants = false;
  const p = view.player;
  const { lock = null } = t.hive.attack ?? {};
  if (duel.stage !== "fight" || t.frozen === true) return null;
  if (lock) return { move: STILL, aim: { x: lock[0], y: lock[1] } };
  return { move: STILL, aim: p ? { x: p.x - t.x, y: p.y - t.y } : { x: t.hive.fx, y: t.hive.fy } };
}

function sail(ctx, state, duel, t, events, at) {
  const h = t.hive;
  const lake = lakeOf(ctx);
  const p = state.alive ? state.player : null;
  const face = p ? [p.x - h.x, p.y - h.y] : null;
  if (duel.stage === "entrance") {
    glide(t, duel.floor, face);
    return;
  }
  const a = h.attack;
  if (a?.kind !== "land") {
    glide(t, lake.stations[h.station], face);
    return;
  }
  const { name, track } = lake.landings[a.landing];
  if (a.stage === "approach") {
    const [ax, ay] = along(track, 2);
    if (glide(t, along(track, 0), [ax - h.x, ay - h.y])) Object.assign(a, { stage: "warn", t: 0 });
  } else if (a.stage === "warn") {
    const [ax, ay] = along(track, 2);
    glide(t, along(track, 0), [ax - h.x, ay - h.y]);
    if (a.t >= HIVE.landing.warn * paceOf(t, "glint") - EPS) Object.assign(a, { stage: "ashore", t: 0 });
  } else {
    const done = crawl(t, duel, track, a);
    touchShore(ctx, t, events, at, name);
    if (done) endAttack(ctx, t, p);
  }
}

export function hiveBeforeDrive(ctx, state, duel, t, events, at) {
  const h = t.hive;
  if (rolling(duel) && t.frozen !== true) sail(ctx, state, duel, t, events, at);
  else h.speed = 0;
  const p = state.alive ? state.player : null;
  for (const w of h.swarm) flyWasp(w, state.enemies.find((e) => e.id === w.id), HIVE.wasp, { player: p, home: h, count: h.wave.count });
  place(t, state);
}

export function hiveAfterDrive(t, ctx, state) {
  place(t, state);
}

function stepShot(state, t, events, at) {
  const a = t.hive.attack;
  if (a.stage === "recover") return a.t >= HIVE.shot.recover * paceOf(t, "reload") - EPS;
  const lead = FIRE.glint * paceOf(t, "glint");
  while (a.glints < a.shots.length && a.t >= a.aim + a.shots[a.glints] - lead - EPS) {
    a.lock = [t.tx, t.ty];
    events.push({ type: "barrel-glint", at, owner: t.id, x: t.x, y: t.y, heading: { x: t.tx, y: t.ty }, target: null, lead });
    a.glints += 1;
  }
  while (a.fired < a.shots.length && a.t >= a.aim + a.shots[a.fired] - EPS) {
    fireShell(state.shells, t, events, { at, dx: a.lock[0], dy: a.lock[1], damage: HIVE.shell.damage, speed: HIVE.shell.speed });
    a.fired += 1;
    if (a.fired < a.shots.length && a.glints === a.fired) a.lock = null;
  }
  if (a.fired >= a.shots.length) Object.assign(a, { stage: "recover", t: 0 });
  return false;
}

function stepHatch(t, events, at) {
  const h = t.hive;
  const a = h.attack;
  if (a.stage === "warn") {
    if (a.t < a.aim - EPS) return false;
    Object.assign(a, { stage: "launch", t: 0 });
    h.wave = { count: a.count, down: 0, at };
    setOpen(t, true, HIVE.hatch.open + a.count * HIVE.hatch.gap, "hatch", events, at);
    return false;
  }
  if (a.stage !== "open") return false;
  a.left -= SIM.dt;
  if (a.left > EPS) return false;
  setOpen(t, false, 0, "hatch", events, at);
  return true;
}

export function hiveFire(ctx, state, duel, t, view, events) {
  const h = t.hive;
  const { at, player: p } = view;
  if (t.frozen === true) return;
  if (h.attack === null) {
    h.pause = Math.max(0, h.pause - SIM.dt / paceOf(t, "reload"));
    if (h.pause <= EPS) startAttack(ctx, duel, t, view, events);
    return;
  }
  const a = h.attack;
  a.t += SIM.dt;
  if (a.kind === "shot" ? stepShot(state, t, events, at) : a.kind === "swarm" ? stepHatch(t, events, at) : false) endAttack(ctx, t, p);
}

function crush(t, view, events) {
  const h = t.hive;
  const { at } = view;
  const R = HIVE.ram;
  h.rammed = h.rammed.filter((r) => r.until > at);
  if (!h.ashore || h.speed < R.slow) return;
  for (const o of view.tanks) {
    if (o === t || o.swarm === true || !(o.sp > 0) || h.rammed.some((r) => r.id === o.id)) continue;
    const dx = o.x - h.x;
    const dy = o.y - h.y;
    const d = Math.hypot(dx, dy);
    if (d > HIVE.body + (o.body ?? TANK.radius) + R.reach || dx * h.fx + dy * h.fy < d * 0.35) continue;
    const side = -dx * h.fy + dy * h.fx >= 0 ? 1 : -1;
    o.vx += -h.fy * side * R.shove + h.fx * h.speed;
    o.vy += h.fx * side * R.shove + h.fy * h.speed;
    h.rammed.push({ id: o.id, until: at + R.again });
    events.push({ type: "hive-rammed", at, enemy: t.id, target: o.id, faction: o.faction, x: o.x, y: o.y });
    applyDamage(o, o.faction === "enemy" ? R.foe : R.damage, events, { at, x: o.x, y: o.y, cause: "ram", zone: null, shell: null, source: "enemy", owner: t.id });
  }
}

export function hiveImpact(ctx, state, duel, t, view, events) {
  strikeWasps(t.hive.swarm, HIVE.wasp, view, events, { scatter: t.hive.scatter, owner: t.id });
  t.hive.scatter = false;
  if (duel.stage === "fight") crush(t, view, events);
}

export function hiveHits(ctx, state, duel, t, events, from, at) {
  const h = t.hive;
  const H = HIVE.hatch;
  const end = events.length;
  for (let k = from; k < end; k += 1) {
    const e = events[k];
    if (e.type === "tank-hit" && e.target === t.id && e.damage > 0) h.lastHit = { owner: e.owner ?? null, by: e.by ?? null, cause: e.cause };
    if (e.type !== "tank-destroyed") continue;
    const n = h.swarm.findIndex((w) => w.id === e.target);
    if (n < 0) continue;
    h.swarm.splice(n, 1);
    if (e.source === "crash") continue;
    h.wave.down += 1;
    const cleared = h.wave.down === h.wave.count;
    if (cleared) events.push({ type: "swarm-cleared", at, enemy: t.id, count: h.wave.count, seconds: at - h.wave.at, x: e.x, y: e.y });
    const a = h.attack;
    if (a?.kind === "swarm" && a.stage === "open") a.left = Math.min(H.most, a.left + H.gain + (cleared ? H.bonus : 0));
  }
}

export function interruptHive(boss, events, at, cause) {
  const h = boss.hive;
  if (h.open) setOpen(boss, false, 0, cause, events, at);
  if (h.ashore) events.push({ type: "hive-beached", at, enemy: boss.id, cause, x: h.x, y: h.y });
  if (!(h.attack?.kind === "land" && h.attack.stage === "ashore")) h.attack = null;
  h.scatter = h.swarm.length > 0;
  h.speed = 0;
}

export function hivePhase(boss, duel) {
  boss.spFloor = HIVE.thresholds[duel.phase] ?? 0;
  boss.hive.cycle = boss.hive.attack === null ? 0 : -1;
  boss.hive.pause = HIVE.pause[1];
}

export function hiveBroken(boss) {
  return boss.sp <= boss.spFloor + EPS;
}

export function hiveDown(boss) {
  return boss.sp <= EPS;
}

export function hiveCause(boss) {
  return boss.hive.lastHit?.cause ?? "shell";
}

export function hiveSummary(boss) {
  const h = boss?.hive ?? null;
  const a = h?.attack ?? null;
  return {
    attack: a ? { kind: a.kind, stage: a.stage, t: a.t, aim: a.aim ?? 0, locked: (a.lock ?? null) !== null } : null,
    ashore: h ? h.ashore : false,
    open: h ? h.open : false,
    held: a?.kind === "swarm" && a.stage === "open" ? a.left : 0,
    landing: a?.kind === "land" ? a.landing : null,
    speed: h ? h.speed : 0,
    swarm: h ? h.swarm.map((w) => ({ id: w.id, stage: w.stage, t: w.t })) : [],
  };
}
