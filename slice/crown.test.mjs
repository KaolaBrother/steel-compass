import test from "node:test";
import assert from "node:assert/strict";

import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { compileArena } from "./arena/compile.mjs";
import { arenaView, createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { nextRegisteredStage, registeredStage } from "./arenas/registry.mjs";
import { HUB, STAGE_10_ENCOUNTER, STAGE_10_MEDALS } from "./arenas/stage-10.mjs";
import { evaluateMedals } from "./medals.mjs";
import { createNavigator, navigate } from "./ai/steering.mjs";
import { applyDamage, fireShell } from "./ballistics.mjs";
import { crownHits, gapHeading, turretInGap, turretPoint } from "./crown.mjs";
import { ARENA_SIM, DUEL_SIM, bossPhaseOf, formatDuelTable, runArenaStage, runArenaStageSweep, runDuelTable } from "./sim-harness.mjs";
import { ARMOUR, CROWN, DUEL, FIRE, GUNS, SIM, UNITS } from "./tuning.mjs";

const PHASE = bossPhaseOf(STAGE_10_ENCOUNTER);
const FLOOR = STAGE_10_ENCOUNTER.arena.boss.floor.circle;
const DT = SIM.dt;
const EPS = 1e-6;
const DEG = Math.PI / 180;
const DAMAGE = GUNS[UNITS.player.gun].damage;
const still = () => ({ move: { x: 0, y: 0 }, aim: null, assist: false, fire: false });

function duel(seed = 1) {
  const sim = createArenaSlice(STAGE_10_ENCOUNTER, { seed, phase: PHASE });
  return { sim, log: [...sim.events] };
}

function run(d, seconds, stop = () => false, script = still, before = () => {}) {
  const out = [];
  for (let k = 0; k < Math.round(seconds / DT) && d.sim.state.outcome === null; k += 1) {
    before(d.sim);
    const events = stepArenaSlice(d.sim, script(d.sim));
    d.log.push(...events);
    out.push(...events);
    if (stop(events)) return out;
  }
  return out;
}

const bossOf = (d) => d.sim.state.enemies.find((t) => t.id === d.sim.state.duel.boss);

function fighting(seed = 1) {
  const d = duel(seed);
  run(d, 20, () => d.sim.state.duel.stage === "fight");
  assert.equal(d.sim.state.duel.stage, "fight");
  return d;
}

function place(t, [x, y], [fx, fy]) {
  const l = Math.hypot(fx, fy);
  Object.assign(t, { x, y, fx: fx / l, fy: fy / l, tx: fx / l, ty: fy / l, vx: 0, vy: 0, drive: 0 });
}

function anchor(d, at = FLOOR.slice(0, 2), face = [-1, 0]) {
  const boss = bossOf(d);
  place(boss, at, face);
  boss.crown.goal = null;
  boss.crown.hold = Infinity;
  return boss;
}

function quiet(boss) {
  boss.crown.attack = null;
  boss.crown.pause = Infinity;
  boss.crown.mark = null;
}

function holdCollar(boss, deg) {
  return () => {
    boss.crown.collar = deg * DEG;
  };
}

function bearing(boss, deg) {
  const [gx, gy] = gapHeading(boss);
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return [gx * c - gy * s, gy * c + gx * s];
}

function shoot(d, from, dir, before = () => {}) {
  const fired = [];
  fireShell(d.sim.state.shells, d.sim.state.player, fired, { x: from[0], y: from[1], dx: dir[0], dy: dir[1], at: d.sim.state.time });
  const id = fired[0].shell;
  const out = run(d, 2, (events) => events.some((e) => (e.type === "armour-hit" && e.shell === id) || (e.type === "shot-expired" && e.shell === id)), still, before);
  return { hit: out.find((e) => e.type === "armour-hit" && e.shell === id) ?? null, out };
}

function only(log, type) {
  return log.filter((e) => e.type === type);
}

function breakCollar(d) {
  const boss = bossOf(d);
  for (const q of boss.crown.turrets) {
    q.sp = 0;
    q.lost = true;
  }
  boss.sp = boss.spFloor;
  run(d, 3, () => d.sim.state.duel.phase === 1 && d.sim.state.duel.stage === "fight");
  assert.equal(d.sim.state.duel.phase, 1);
  return bossOf(d);
}

function toCore(d) {
  const boss = breakCollar(d);
  boss.sp = boss.spFloor + 0.5;
  boss.weak.side = 1;
  const p = d.sim.state.player;
  place(p, [boss.x - boss.fy * 7, boss.y + boss.fx * 7], [boss.fy, -boss.fx]);
  shoot(d, [p.x, p.y], [boss.x - p.x, boss.y - p.y]);
  run(d, 3, () => d.sim.state.duel.phase === 2 && d.sim.state.duel.stage === "fight");
  assert.equal(d.sim.state.duel.phase, 2);
  return bossOf(d);
}

function startAttack(boss, kind) {
  const cycle = CROWN.phases.find((c) => c.includes(kind));
  boss.crown.cycle = cycle.indexOf(kind);
  boss.crown.attack = null;
  boss.crown.pause = 0;
}

test("the Crown is a fortress crawler three tanks wide with four corner turrets under a 240 degree collar", () => {
  const d = fighting();
  const boss = bossOf(d);
  assert.equal(boss.unit, "crown");
  assert.equal(boss.variant, "boss");
  assert.equal(boss.hull, "crawler");
  assert.equal(boss.armor, "fortress");
  assert.equal(UNITS.crown.sp, CROWN.sp.reduce((a, b) => a + b, 0));
  assert.equal(boss.sp, UNITS.crown.sp);
  assert.equal(boss.spFloor, CROWN.sp[1] + CROWN.sp[2]);
  assert.ok(CROWN.width >= 3 * 1.6 - EPS, "three tank hitboxes wide");
  assert.equal(boss.width, CROWN.width);
  assert.equal(boss.body, CROWN.body);
  assert.equal(boss.crown.turrets.length, 4);
  assert.equal(CROWN.collar.span, 240);
  assert.ok(Math.abs(Math.acos(boss.gap.cos) * 2 - 120 * DEG) < EPS, "the gap is 120 degrees");
  assert.deepEqual(CROWN.escorts.map((e) => e.length), [0, 0, 1]);
  assert.equal(only(d.log, "enemy-spawned")[0].unit, "crown");
});

test("the collar turns at 25 degrees a second against the hull", () => {
  const d = fighting();
  const boss = anchor(d);
  quiet(boss);
  const from = boss.crown.collar;
  run(d, 1);
  let turned = boss.crown.collar - from;
  if (turned < 0) turned += 2 * Math.PI;
  assert.ok(Math.abs(turned - CROWN.collar.turn * DEG) < 2 * CROWN.collar.turn * DEG * DT, `${turned / DEG} deg`);
});

test("a body three tanks wide keeps the player tank out of its hull", () => {
  const d = fighting();
  const boss = anchor(d);
  quiet(boss);
  const p = d.sim.state.player;
  place(p, [boss.x + 4, boss.y], [-1, 0]);
  run(d, 2, () => false, () => ({ move: { x: -127, y: 0 }, aim: null, assist: false, fire: false }));
  assert.ok(Math.hypot(p.x - boss.x, p.y - boss.y) >= CROWN.body + 0.9, `${Math.hypot(p.x - boss.x, p.y - boss.y)} m`);
});

test("in phase 1 a shell outside the gap does nothing and a shell through the gap damages the turret it reaches", () => {
  const d = fighting();
  const boss = anchor(d);
  quiet(boss);
  const hold = holdCollar(boss, 45);
  hold();
  const sp = boss.sp;
  const turrets = boss.crown.turrets.map((q) => q.sp);
  const [ox, oy] = bearing(boss, 180);
  const miss = shoot(d, [boss.x + ox * 8, boss.y + oy * 8], [-ox, -oy], hold);
  assert.equal(miss.hit.collar, true);
  assert.equal(miss.hit.damage, 0);
  assert.equal(boss.sp, sp);
  assert.deepEqual(boss.crown.turrets.map((q) => q.sp), turrets);
  const [gx, gy] = gapHeading(boss);
  const through = shoot(d, [boss.x + gx * 8, boss.y + gy * 8], [-gx, -gy], hold);
  assert.equal(through.hit.collar, false);
  assert.equal(through.hit.damage, DAMAGE);
  const struck = boss.crown.turrets.filter((q, i) => q.sp < turrets[i]);
  assert.equal(struck.length, 1);
  assert.ok(turretInGap(boss, struck[0].index), "the struck turret sits in the gap");
  assert.equal(boss.sp, sp - DAMAGE);
});

test("a turret outside the gap cannot be hit even through the gap: the bare hull there turns the shell", () => {
  const d = fighting();
  const boss = anchor(d);
  quiet(boss);
  const hold = holdCollar(boss, 0);
  hold();
  for (const q of boss.crown.turrets) if (turretInGap(boss, q.index)) q.lost = true;
  hold();
  run(d, DT, () => false, still, hold);
  const sp = boss.sp;
  assert.equal(boss.gap.multiplier, 0);
  const [gx, gy] = gapHeading(boss);
  const { hit } = shoot(d, [boss.x + gx * 8, boss.y + gy * 8], [-gx, -gy], hold);
  assert.equal(hit.collar, false);
  assert.equal(hit.damage, 0);
  assert.equal(hit.ricochet, true);
  assert.equal(boss.sp, sp);
});

function bankShot([x, y]) {
  const steel = compileArena(STAGE_10_ENCOUNTER.arena).solids.filter((q) => q.material === "steel").map((q) => q.shape.polygon);
  const reach = ([p]) => Math.hypot(p[0] - FLOOR[0], p[1] - FLOOR[1]);
  const [a, b] = steel.sort((p, q) => reach(p) - reach(q))[0];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [nx, ny] = [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
  const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const depth = (x - mx) * nx + (y - my) * ny;
  const [ix, iy] = [x - 2 * depth * nx - mx, y - 2 * depth * ny - my];
  const d = Math.hypot(ix, iy);
  const aim = [ix / d, iy / d];
  return { from: [mx - aim[0] * 8, my - aim[1] * 8], aim };
}

test("a shell banked off the steel bastion enters the gap from the side the player cannot reach and damages a turret", () => {
  const d = fighting();
  const at = [FLOOR[0], FLOOR[1] + 2];
  const { from, aim } = bankShot(at);
  place(d.sim.state.player, from, aim);
  const boss = anchor(d, at, [from[0] - at[0], from[1] - at[1]]);
  quiet(boss);
  const hold = holdCollar(boss, 78);
  hold();
  const [gx, gy] = gapHeading(boss);
  const bx = from[0] - boss.x;
  const by = from[1] - boss.y;
  assert.ok((bx * gx + by * gy) / Math.hypot(bx, by) < boss.gap.cos, "the player stands outside the gap");
  const sp = boss.sp;
  const { hit, out } = shoot(d, from, aim, hold);
  const bounce = out.find((e) => e.type === "shell-ricochet" && e.surface === "steel");
  assert.ok(bounce, "the shell glances off steel");
  assert.equal(hit.collar, false);
  assert.ok(hit.damage > 0);
  const tankHit = out.find((e) => e.type === "tank-hit" && e.target === boss.id);
  assert.equal(tankHit.bounced, true);
  assert.equal(boss.sp, sp - hit.damage);
  assert.ok(boss.crown.turrets.some((q) => q.sp < q.max));
});

test("a scripted run that circles with the gap shoots off all four turrets and drops the collar", () => {
  const d = fighting(2);
  const navigator = createNavigator();
  const rider = (sim) => {
    const { state, ctx } = sim;
    const p = state.player;
    const boss = bossOf(d);
    const [gx, gy] = gapHeading(boss);
    const goal = [boss.x + gx * 7, boss.y + gy * 7];
    const move = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies], { at: goal, radius: 1 }, state.time, state.step, null) ?? { x: 0, y: 0 };
    const dx = boss.x - p.x;
    const dy = boss.y - p.y;
    const dl = Math.hypot(dx, dy);
    const open = boss.gap !== undefined && boss.gap.multiplier > 0 && (-dx * gx - dy * gy) / dl >= boss.gap.cos + 0.1;
    const aligned = (p.tx * dx + p.ty * dy) / dl >= Math.cos(4 * DEG);
    return { move, aim: { x: Math.round((dx / dl) * 127), y: Math.round((dy / dl) * 127) }, assist: true, fire: open && aligned };
  };
  const before = (sim) => {
    sim.state.player.invincible = Infinity;
    bossOf(d).crown.mark = null;
  };
  run(d, 90, () => d.sim.state.duel.stage === "break", rider, before);
  assert.equal(only(d.log, "crown-turret-lost").length, 4);
  assert.equal(only(d.log, "duel-phase-broken").length, 1);
  run(d, 2, () => d.sim.state.duel.stage === "fight");
  const boss = bossOf(d);
  assert.equal(boss.gap, undefined, "the collar has dropped");
  assert.equal(boss.weak.side, CROWN.weak[1].side);
});

test("the last turret shot off breaks phase 1; phase 2 takes the sides and the stern but turns the front", () => {
  const d = fighting();
  const boss = breakCollar(d);
  quiet(boss);
  anchor(d);
  const p = d.sim.state.player;
  const sp = boss.sp;
  const front = shoot(d, [boss.x + boss.fx * 8, boss.y + boss.fy * 8], [-boss.fx, -boss.fy]);
  assert.equal(front.hit.zone, "front");
  assert.equal(front.hit.damage, 0);
  const side = shoot(d, [boss.x - boss.fy * 8, boss.y + boss.fx * 8], [boss.fy, -boss.fx]);
  assert.equal(side.hit.zone, "side");
  assert.equal(side.hit.damage, DAMAGE * CROWN.weak[1].side);
  const rear = shoot(d, [boss.x - boss.fx * 8, boss.y - boss.fy * 8], [boss.fx, boss.fy]);
  assert.equal(rear.hit.zone, "rear");
  assert.equal(rear.hit.damage, DAMAGE * CROWN.weak[1].rear);
  assert.equal(boss.sp, sp - side.hit.damage - rear.hit.damage);
  assert.equal(p.unit, "player");
});

test("a salvo glints at each live corner turret 0.3 s before that turret fires along its lock", () => {
  const d = fighting();
  const boss = anchor(d);
  boss.crown.turrets[2].lost = true;
  const p = d.sim.state.player;
  place(p, [boss.x - 8, boss.y], [1, 0]);
  startAttack(boss, "salvo");
  const out = run(d, 4, () => boss.crown.attack?.stage === "recover", () => {
    p.invincible = Infinity;
    return still();
  });
  const glints = out.filter((e) => e.type === "barrel-glint" && e.owner === boss.id);
  const shots = out.filter((e) => e.type === "shot-fired" && e.owner === boss.id);
  assert.deepEqual(glints.map((g) => g.turret).sort(), [0, 1, 3]);
  assert.equal(shots.length, 3);
  for (let k = 0; k < shots.length; k += 1) {
    assert.ok(Math.abs(shots[k].at - glints[k].at - FIRE.glint) < 1.5 * DT, `shot ${k}`);
    const [tx, ty] = turretPoint(boss, glints[k].turret);
    assert.ok(Math.hypot(shots[k].x - tx, shots[k].y - ty) < 0.05, `shot ${k} leaves its turret`);
  }
});

test("a sweep is warned for 1.5 s, turns a full circle at 60 degrees a second and burns a player in range once", () => {
  const d = fighting();
  const boss = breakCollar(d);
  anchor(d);
  const p = d.sim.state.player;
  place(p, [boss.x - 8, boss.y + 1], [1, 0]);
  startAttack(boss, "sweep");
  const spBefore = p.sp;
  const out = run(d, 12, (events) => events.some((e) => e.type === "crown-sweep-ended"));
  const warn = out.find((e) => e.type === "duel-commitment-started" && e.kind === "sweep");
  const started = out.find((e) => e.type === "crown-sweep-started");
  const ended = out.find((e) => e.type === "crown-sweep-ended");
  assert.equal(warn.duration, CROWN.sweep.warn);
  assert.equal(warn.range, CROWN.sweep.range);
  assert.ok(Math.abs(started.at - warn.at - CROWN.sweep.warn) < 2 * DT);
  assert.ok(Math.abs(ended.at - started.at - 360 / CROWN.sweep.turn) < 3 * DT, `${ended.at - started.at} s`);
  const hits = out.filter((e) => e.type === "crown-beam-hit" && e.target === p.id);
  assert.equal(hits.length, 1);
  assert.equal(spBefore - p.sp, Math.min(spBefore, CROWN.sweep.damage));
});

test("outrunning the sweep: a scripted run that drives out of the beam's range as the sweep warns is never burned", () => {
  const d = fighting();
  const boss = breakCollar(d);
  anchor(d);
  const p = d.sim.state.player;
  place(p, [boss.x - 6, boss.y], [-1, 0]);
  startAttack(boss, "sweep");
  const navigator = createNavigator();
  const runner = (sim) => {
    const { state, ctx } = sim;
    const goal = [boss.x - CROWN.sweep.range - 3, boss.y];
    const move = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies], { at: goal, radius: 1 }, state.time, state.step, null) ?? { x: 0, y: 0 };
    return { move, aim: null, assist: false, fire: false };
  };
  const out = run(d, 12, (events) => events.some((e) => e.type === "crown-sweep-ended"), runner);
  assert.ok(out.some((e) => e.type === "crown-sweep-ended"));
  assert.equal(out.filter((e) => e.type === "crown-beam-hit").length, 0);
  assert.ok(Math.hypot(p.x - boss.x, p.y - boss.y) > CROWN.sweep.range);
});

test("in phase 2 a wall section stops the beam once and is destroyed, so the next sweep finds the player behind it", () => {
  const d = fighting();
  const boss = breakCollar(d);
  const { ctx, state } = d.sim;
  const target = [4.6, -5.2];
  const chunk = ctx.compiled.chunks.filter((c) => state.world.chunks[c.id].state !== "cleared").sort((a, b) => Math.hypot((a.a[0] + a.b[0]) / 2 - target[0], (a.a[1] + a.b[1]) / 2 - target[1]) - Math.hypot((b.a[0] + b.b[0]) / 2 - target[0], (b.a[1] + b.b[1]) / 2 - target[1]))[0];
  const mx = (chunk.a[0] + chunk.b[0]) / 2;
  const my = (chunk.a[1] + chunk.b[1]) / 2;
  const nl = Math.hypot(mx - HUB[0], my - HUB[1]);
  const nx = (mx - HUB[0]) / nl;
  const ny = (my - HUB[1]) / nl;
  anchor(d, [mx + nx * 8, my + ny * 8], [-nx, -ny]);
  const p = d.sim.state.player;
  place(p, [mx - nx * 2.6, my - ny * 2.6], [nx, ny]);
  const sweep = () => {
    startAttack(boss, "sweep");
    return run(d, 12, (events) => events.some((e) => e.type === "crown-sweep-ended"));
  };
  const sp = p.sp;
  const first = sweep();
  assert.ok(first.some((e) => e.type === "crown-beam-blocked" && e.chunk === chunk.id), "the section stops the beam");
  assert.equal(evaluateMedals(first, state, STAGE_10_MEDALS).at(-1).earned, true, "and finds the stage's secret");
  assert.ok(first.some((e) => e.type === "chunk-cleared" && e.chunk === chunk.id && e.by === boss.id), "and the beam destroys it");
  assert.equal(first.filter((e) => e.type === "crown-beam-hit").length, 0);
  assert.equal(p.sp, sp);
  assert.equal(state.world.chunks[chunk.id].state, "cleared");
  const second = sweep();
  assert.equal(second.filter((e) => e.type === "crown-beam-hit" && e.target === p.id).length, 1, "the section stopped the beam only once");
});

test("a barrage marks the player's ground and lands 1.4 s later: standing still is hit, leaving the ring is not", () => {
  const d = fighting();
  const boss = anchor(d);
  const p = d.sim.state.player;
  place(p, [boss.x - 9, boss.y], [0, 1]);
  startAttack(boss, "barrage");
  const out = run(d, 2, (events) => events.some((e) => e.type === "crown-shelled"));
  const mark = out.find((e) => e.type === "crown-shelling-marked");
  const landed = out.find((e) => e.type === "crown-shelled");
  assert.ok(Math.hypot(mark.x - p.x, mark.y - p.y) < EPS);
  assert.equal(mark.radius, CROWN.barrage.blast);
  assert.ok(Math.abs(landed.at - mark.at - CROWN.barrage.warn) < 2 * DT);
  assert.ok(out.some((e) => e.type === "tank-hit" && e.target === p.id && e.cause === "splash" && e.damage > 0));
  run(d, 0.1, (events) => events.some((e) => e.type === "crown-shelling-marked"));
  const second = boss.crown.mark;
  assert.ok(second, "the second mark follows");
  const sp = p.sp;
  const navigator = createNavigator();
  const away = run(d, 2, (events) => events.some((e) => e.type === "crown-shelled"), (sim) => {
    const { state, ctx } = sim;
    const move = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies], { at: [second.x, second.y + 6], radius: 0.5 }, state.time, state.step, null) ?? { x: 0, y: 0 };
    return { move, aim: null, assist: false, fire: false };
  });
  assert.ok(away.some((e) => e.type === "crown-shelled"));
  assert.equal(away.filter((e) => e.type === "tank-hit" && e.target === p.id).length, 0);
  assert.equal(p.sp, sp);
});

test("phase 3 opens the core on the stern only, brings an escort and adds a volley of four homing missiles", () => {
  const d = fighting();
  const boss = toCore(d);
  anchor(d);
  quiet(boss);
  const sp = boss.sp;
  const side = shoot(d, [boss.x - boss.fy * 8, boss.y + boss.fx * 8], [boss.fy, -boss.fx]);
  assert.equal(side.hit.damage, 0);
  const front = shoot(d, [boss.x + boss.fx * 8, boss.y + boss.fy * 8], [-boss.fx, -boss.fy]);
  assert.equal(front.hit.damage, 0);
  const rear = shoot(d, [boss.x - boss.fx * 8, boss.y - boss.fy * 8], [boss.fx, boss.fy]);
  assert.equal(rear.hit.zone, "rear");
  assert.equal(rear.hit.damage, DAMAGE * CROWN.weak[2].rear);
  assert.equal(boss.sp, sp - rear.hit.damage);
  assert.equal(arenaView(d.sim).duel.core, true);
  const escorts = only(d.log, "enemy-spawned").filter((e) => e.escort === true);
  assert.deepEqual(escorts.map((e) => e.unit).sort(), CROWN.escorts[2].map((e) => e.unit).sort());
  const p = d.sim.state.player;
  place(p, [boss.x - 9, boss.y], [1, 0]);
  startAttack(boss, "volley");
  p.invincible = Infinity;
  const out = run(d, 3, (events) => events.filter((e) => e.type === "missile-launched").length > 0 && boss.crown.attack === null);
  const warn = out.find((e) => e.type === "duel-commitment-started" && e.kind === "volley");
  const launched = out.filter((e) => e.type === "missile-launched" && e.owner === boss.id);
  assert.equal(launched.length, CROWN.volley.count);
  assert.ok(Math.abs(launched[0].at - warn.at - CROWN.volley.warn) < 2 * DT);
  assert.ok(Math.abs(launched[3].at - launched[0].at - 3 * CROWN.volley.gap) < 2 * DT);
});

test("a scripted run that takes the stern in phase 3 brings the Crown down: the 1.5 s finale ends the campaign's last stage", () => {
  const d = fighting();
  const boss = toCore(d);
  boss.sp = DAMAGE * CROWN.weak[2].rear;
  anchor(d, FLOOR.slice(0, 2), [1, 0]);
  quiet(boss);
  for (const t of d.sim.state.enemies) if (t !== boss) place(t, [t.x, t.y + 30], [0, 1]);
  const p = d.sim.state.player;
  place(p, [boss.x - boss.fx * 7, boss.y - boss.fy * 7], [boss.fx, boss.fy]);
  p.invincible = Infinity;
  const { hit } = shoot(d, [p.x, p.y], [boss.fx, boss.fy]);
  assert.equal(hit.zone, "rear");
  run(d, 3);
  const finale = only(d.log, "duel-finale-started")[0];
  const down = only(d.log, "boss-destroyed")[0];
  const done = only(d.log, "level-complete")[0];
  assert.equal(finale.duration, DUEL.finale);
  assert.ok(Math.abs(down.at - finale.at - DUEL.finale) < 2 * DT);
  assert.equal(down.encounter, "crown");
  assert.ok(done && done.at >= down.at);
  assert.equal(d.sim.state.outcome, "level-complete");
  assert.equal(nextRegisteredStage(registeredStage(STAGE_10_ENCOUNTER.id).number), null, "stage 10's results are the campaign's last");
});

test("in phase 1 a beam or blast that lands outside the gap does nothing either; inside it reaches a turret", () => {
  const d = fighting();
  const boss = anchor(d);
  quiet(boss);
  holdCollar(boss, 0)();
  const { ctx, state } = d.sim;
  const sp = boss.sp;
  const turrets = boss.crown.turrets.map((q) => q.sp);
  const [ox, oy] = bearing(boss, 180);
  const outside = [];
  applyDamage(boss, 6, outside, { at: state.time, x: boss.x + ox * 2.4, y: boss.y + oy * 2.4, cause: "beam", zone: "side", shell: null, source: "player", owner: 0 });
  crownHits(ctx, state, state.duel, boss, outside, 0, state.time);
  assert.equal(boss.sp, sp);
  assert.deepEqual(boss.crown.turrets.map((q) => q.sp), turrets);
  const [gx, gy] = gapHeading(boss);
  const inside = [];
  applyDamage(boss, 6, inside, { at: state.time, x: boss.x + gx * 2.4, y: boss.y + gy * 2.4, cause: "splash", zone: null, shell: null, source: "player", owner: 0 });
  crownHits(ctx, state, state.duel, boss, inside, 0, state.time);
  assert.equal(boss.sp, sp - 6);
  assert.equal(ARMOUR.classes.fortress.front, 0);
});

test("50-seed duel table: the hunter wins at least 60 %, the idle bot and a bot that stays in the front arc never win, and the phase events keep their order", () => {
  const table = runDuelTable({ stage: STAGE_10_ENCOUNTER });
  const row = (bot) => table.rows.find((r) => r.bot === bot);
  assert.equal(table.seeds, DUEL_SIM.seeds);
  assert.ok(row("hunter").wins >= Math.ceil(0.6 * DUEL_SIM.seeds), formatDuelTable(table));
  assert.equal(row("hunter").broken, DUEL_SIM.seeds, "every hunter run breaks a phase");
  assert.equal(row("idle").wins, 0, formatDuelTable(table));
  assert.equal(row("front").wins, 0, formatDuelTable(table));
  for (const r of table.rows) assert.deepEqual(r.orderBroken, [], `${r.bot}: phase events out of order`);
});

test("the incoming warning, both phase cues and the 1.5 s finale come in order on every hunter seed that wins", () => {
  for (let seed = 1; seed <= 10; seed += 1) {
    const shooter = runArenaStage({ stage: STAGE_10_ENCOUNTER, bot: "hunter", seed, phase: PHASE, record: true });
    if (shooter.outcome !== "level-complete") continue;
    const r = createArenaSlice(STAGE_10_ENCOUNTER, { seed, phase: PHASE });
    const log = [...r.events];
    for (const action of shooter.actions) log.push(...stepArenaSlice(r, action));
    const types = log.filter((e) => ["boss-incoming", "duel-phase-broken", "boss-phase-changed", "duel-finale-started", "boss-destroyed"].includes(e.type)).map((e) => e.type);
    assert.deepEqual(types, ["boss-incoming", "duel-phase-broken", "boss-phase-changed", "duel-phase-broken", "boss-phase-changed", "duel-finale-started", "boss-destroyed"], `seed ${seed}`);
    const incoming = only(log, "boss-incoming")[0];
    assert.equal(incoming.duration, DUEL.incoming);
    const breaks = only(log, "duel-phase-broken");
    const changes = only(log, "boss-phase-changed");
    for (let k = 0; k < 2; k += 1) {
      assert.equal(breaks[k].duration, DUEL.phaseCue);
      assert.ok(Math.abs(changes[k].at - breaks[k].at - DUEL.phaseCue) <= 2 * DT, `seed ${seed} break ${k}`);
    }
    const finale = only(log, "duel-finale-started")[0];
    const down = only(log, "boss-destroyed")[0];
    assert.ok(Math.abs(down.at - finale.at - DUEL.finale) <= 2 * DT, `seed ${seed}`);
  }
});

test("200-seed stall sweep with the Crown on the field: nothing stalls, leaves the arena, overlaps or fires without a glint", () => {
  const table = runArenaStageSweep({ stage: STAGE_10_ENCOUNTER, phase: PHASE, seeds: 200, seedBase: 1 });
  for (const r of table.rows) {
    assert.deepEqual(r.stalledSeeds, [], `${r.bot}: stalled over ${ARENA_SIM.stallLimit} s`);
    assert.equal(r.outside, 0, r.bot);
    assert.deepEqual(r.overlapSeeds, [], r.bot);
    assert.equal(r.glintOver, 0, r.bot);
  }
  assert.ok(table.rows.some((r) => r.enemyShots > 0));
});

test("a duel snapshot hydrates and continues to the uninterrupted hash", () => {
  const rec = runArenaStage({ stage: STAGE_10_ENCOUNTER, bot: "hunter", seed: 2, phase: PHASE, record: true });
  assert.equal(rec.outcome, "level-complete");
  const n = rec.actions.length;
  for (const cut of [Math.round(n * 0.1), Math.round(n * 0.4), Math.round(n * 0.6), Math.round(n * 0.8), n - 5]) {
    const sim = createArenaSlice(STAGE_10_ENCOUNTER, { seed: 2, phase: PHASE });
    for (let k = 0; k < cut; k += 1) stepArenaSlice(sim, rec.actions[k]);
    const hydrated = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [STAGE_10_ENCOUNTER] });
    assert.equal(arenaHash(hydrated), arenaHash(sim), `cut ${cut}`);
    for (let k = cut; k < n; k += 1) stepArenaSlice(hydrated, rec.actions[k]);
    assert.equal(arenaHash(hydrated), rec.hash, `cut ${cut}`);
  }
});
