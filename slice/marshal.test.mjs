import test from "node:test";
import assert from "node:assert/strict";

import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { arenaView, createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { COLONNADE, GALLERIES, PILLAR_RADIUS, STAGE_07_ENCOUNTER, STAGE_07_MEDALS } from "./arenas/stage-07.mjs";
import { evaluateMedals } from "./medals.mjs";
import { navCellIndex } from "./arena/compile.mjs";
import { createNavigator, navigate } from "./ai/steering.mjs";
import { fireShell } from "./ballistics.mjs";
import { liveRacks, rackPoint } from "./marshal.mjs";
import { ARENA_SIM, DUEL_SIM, bossPhaseOf, formatDuelTable, runArenaStage, runArenaStageSweep, runDuelTable } from "./sim-harness.mjs";
import { DUEL, FIRE, GUNS, MARSHAL, SIM, UNITS } from "./tuning.mjs";

const PHASE = bossPhaseOf(STAGE_07_ENCOUNTER);
const FLOOR = STAGE_07_ENCOUNTER.arena.boss.floor.circle.slice(0, 2);
const DT = SIM.dt;
const EPS = 1e-6;
const DAMAGE = GUNS[UNITS.player.gun].damage;
const still = () => ({ move: { x: 0, y: 0 }, aim: null, assist: false, fire: false });

function duel(seed = 1) {
  const sim = createArenaSlice(STAGE_07_ENCOUNTER, { seed, phase: PHASE });
  return { sim, log: [...sim.events] };
}

function run(d, seconds, stop = () => false, script = still) {
  const out = [];
  for (let k = 0; k < Math.round(seconds / DT) && d.sim.state.outcome === null; k += 1) {
    const events = stepArenaSlice(d.sim, script(d.sim));
    d.log.push(...events);
    out.push(...events);
    if (stop(events)) return out;
  }
  return out;
}

function fighting(seed = 1) {
  const d = duel(seed);
  run(d, 20, () => d.sim.state.duel.stage === "fight");
  assert.equal(d.sim.state.duel.stage, "fight");
  return d;
}

const bossOf = (d) => d.sim.state.enemies.find((t) => t.id === d.sim.state.duel.boss);

function place(t, [x, y], [fx, fy]) {
  const l = Math.hypot(fx, fy);
  t.x = x;
  t.y = y;
  t.fx = fx / l;
  t.fy = fy / l;
  t.tx = t.fx;
  t.ty = t.fy;
  t.vx = 0;
  t.vy = 0;
  t.drive = 0;
}

function shoot(d, from, dir) {
  const fired = [];
  fireShell(d.sim.state.shells, d.sim.state.player, fired, { x: from[0], y: from[1], dx: dir[0], dy: dir[1], at: d.sim.state.time });
  const id = fired[0].shell;
  const out = run(d, 2, (events) => events.some((e) => e.type === "armour-hit" && e.shell === id));
  return out.find((e) => e.type === "armour-hit" && e.shell === id);
}

function parkPlayer(d, at, face = [0, 1]) {
  place(d.sim.state.player, at, face);
}

function only(log, type) {
  return log.filter((e) => e.type === type);
}

function volley(d) {
  const boss = bossOf(d);
  const racks = liveRacks(boss).map((r) => r.side);
  boss.marshal.pause = 0;
  boss.marshal.attack = { kind: "volley", stage: "warn", t: MARSHAL.volley.warn - DT, aim: MARSHAL.volley.warn, count: MARSHAL.volley.perRack * racks.length, launched: 0, racks };
  return boss;
}

function openStern(d) {
  const boss = bossOf(d);
  boss.marshal.attack = { kind: "volley", stage: "open", t: 0, aim: MARSHAL.volley.warn, count: 0, launched: 0, racks: ["left", "right"] };
  boss.weak.rear = MARSHAL.racks.multiplier;
  return boss;
}

function circler(d, radius = 4) {
  const navigator = createNavigator();
  return (sim) => {
    const { state, ctx } = sim;
    const p = state.player;
    const boss = bossOf(d);
    const dx = p.x - boss.x;
    const dy = p.y - boss.y;
    const r = Math.hypot(dx, dy) || 1;
    const ux = -dy / r;
    const uy = dx / r;
    const pull = (r - radius) / r;
    const goal = [p.x + ux * 3 - dx * pull, p.y + uy * 3 - dy * pull];
    const move = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies], { at: goal, radius: 0.5 }, state.time, state.step, null) ?? { x: 0, y: 0 };
    return { move, aim: null, assist: false, fire: false };
  };
}

test("the Marshal is a fortress launcher with two racks, its phase break at one rack's worth of SP", () => {
  const d = fighting();
  const boss = bossOf(d);
  assert.equal(boss.unit, "marshal");
  assert.equal(boss.variant, "boss");
  assert.equal(boss.hull, "launcher");
  assert.equal(boss.armor, "fortress");
  assert.equal(boss.sp, UNITS.marshal.sp);
  assert.equal(UNITS.marshal.sp, 2 * MARSHAL.racks.sp);
  assert.equal(boss.spFloor, MARSHAL.racks.sp);
  assert.deepEqual(liveRacks(boss).map((r) => r.side), ["left", "right"]);
  assert.deepEqual(MARSHAL.escorts.map((e) => e.length), [0, 2]);
  assert.equal(only(d.log, "boss-incoming")[0].duration, DUEL.incoming);
  const entered = only(d.log, "duel-entrance-completed")[0];
  assert.ok(Math.hypot(entered.x - FLOOR[0], entered.y - FLOOR[1]) <= STAGE_07_ENCOUNTER.arena.boss.floor.circle[2]);
  const view = arenaView(d.sim).duel;
  assert.equal(view.encounter, "marshal");
  assert.deepEqual(view.racks.map((r) => [r.side, r.sp, r.lost]), [["left", MARSHAL.racks.sp, false], ["right", MARSHAL.racks.sp, false]]);
});

test("the front turns every shell, the side takes half, the closed stern full and the open stern double", () => {
  const d = fighting();
  const boss = bossOf(d);
  boss.frozen = true;
  place(boss, FLOOR, [1, 0]);
  parkPlayer(d, [12, 18]);
  const front = shoot(d, [FLOOR[0] + 6, FLOOR[1]], [-1, 0]);
  assert.equal(front.zone, "front");
  assert.equal(front.damage, 0);
  assert.equal(boss.sp, UNITS.marshal.sp);
  const side = shoot(d, [FLOOR[0], FLOOR[1] - 5], [0, 1]);
  assert.equal(side.zone, "side");
  assert.equal(side.multiplier, MARSHAL.weak.side);
  const stern = shoot(d, [FLOOR[0] - 5, FLOOR[1]], [1, 0]);
  assert.equal(stern.zone, "rear");
  assert.equal(stern.multiplier, MARSHAL.weak.rear);
  boss.frozen = false;
  openStern(d);
  boss.frozen = true;
  const open = shoot(d, [FLOOR[0] - 5, FLOOR[1]], [1, 0]);
  assert.equal(open.zone, "rear");
  assert.equal(open.multiplier, MARSHAL.racks.multiplier);
  const sideOpen = shoot(d, [FLOOR[0], FLOOR[1] + 5], [0, -1]);
  assert.equal(sideOpen.multiplier, MARSHAL.weak.side, "the racks open toward the stern only");
  assert.equal(boss.sp, UNITS.marshal.sp - DAMAGE * (2 * MARSHAL.weak.side + MARSHAL.weak.rear + MARSHAL.racks.multiplier));
});

test("a volley is warned for 1 s, launches two missiles a rack 0.2 s apart, and then the racks stand open toward the stern for 2 s", () => {
  const d = fighting();
  const boss = bossOf(d);
  place(boss, FLOOR, [1, 0]);
  parkPlayer(d, [FLOOR[0] + 11, FLOOR[1] + 2]);
  boss.marshal.pause = 0;
  boss.marshal.cycle = MARSHAL.phases[0].indexOf("volley");
  const out = run(d, 6, (events) => events.some((e) => e.type === "duel-weak-window-closed"));
  const warned = out.find((e) => e.type === "duel-commitment-started");
  assert.equal(warned.kind, "volley");
  assert.equal(warned.duration, MARSHAL.volley.warn);
  assert.equal(warned.count, 2 * MARSHAL.volley.perRack);
  const launched = only(out, "missile-launched").filter((e) => e.owner === boss.id);
  assert.equal(launched.length, 2 * MARSHAL.volley.perRack);
  assert.deepEqual(launched.map((e) => e.rack), ["left", "right", "left", "right"]);
  assert.ok(Math.abs(launched[0].at - warned.at - MARSHAL.volley.warn) <= 2 * DT);
  for (let k = 1; k < launched.length; k += 1) assert.ok(Math.abs(launched[k].at - launched[k - 1].at - MARSHAL.volley.gap) <= 2 * DT);
  const opened = out.find((e) => e.type === "duel-weak-window-opened");
  const closed = out.find((e) => e.type === "duel-weak-window-closed");
  assert.equal(opened.cause, "racks");
  assert.equal(opened.duration, MARSHAL.racks.open);
  assert.ok(Math.abs(closed.at - opened.at - MARSHAL.racks.open) <= 2 * DT);
  assert.equal(boss.weak.rear, MARSHAL.weak.rear, "the stern closes again");
  const [x, y] = rackPoint(boss, "left");
  assert.ok(Math.hypot(launched[0].x - x, launched[0].y - y) < 0.2, "the missile leaves the rack");
});

test("a missile guides for 0.75 s and then flies straight", () => {
  const d = fighting();
  const boss = bossOf(d);
  place(boss, FLOOR, [1, 0]);
  parkPlayer(d, [FLOOR[0] + 14, FLOOR[1] - 4]);
  volley(d);
  const p = d.sim.state.player;
  const headings = new Map();
  run(d, 3, () => false, () => {
    for (const m of d.sim.state.missiles.missiles) {
      if (!headings.has(m.id)) headings.set(m.id, []);
      headings.get(m.id).push({ age: m.age, dx: m.dx, dy: m.dy });
    }
    return { move: { x: 0, y: 127 }, aim: null, assist: false, fire: false };
  });
  assert.ok(Math.abs(p.y - (FLOOR[1] - 4)) > 3, "the player drove off the launch line");
  const [first] = headings.values();
  const guided = first.filter((h) => h.age > 0 && h.age <= MARSHAL.missile.guidance - DT);
  const straight = first.filter((h) => h.age > MARSHAL.missile.guidance + DT);
  assert.ok(Math.abs(guided[guided.length - 1].dy - guided[0].dy) > 0.05, "the missile turns while it guides");
  assert.ok(straight.length > 10);
  for (const h of straight) assert.ok(Math.abs(h.dx - straight[0].dx) < EPS && Math.abs(h.dy - straight[0].dy) < EPS, "it flies straight once guidance ends");
});

test("a missile led into a colonnade pillar dies there and the player behind it is not hit", () => {
  const d = fighting();
  const boss = bossOf(d);
  const pillar = COLONNADE[3];
  const ux = (pillar[0] - FLOOR[0]) / Math.hypot(pillar[0] - FLOOR[0], pillar[1] - FLOOR[1]);
  const uy = (pillar[1] - FLOOR[1]) / Math.hypot(pillar[0] - FLOOR[0], pillar[1] - FLOOR[1]);
  place(boss, FLOOR, [ux, uy]);
  parkPlayer(d, [pillar[0] + ux * 1.8, pillar[1] + uy * 1.8], [-ux, -uy]);
  const p = d.sim.state.player;
  const sp = p.sp;
  volley(d);
  const out = run(d, 4, () => d.sim.state.missiles.missiles.length === 0 && only(d.log, "missile-launched").length === 4);
  const launched = only(out, "missile-launched").map((e) => e.id);
  const bursts = only(out, "missile-wall-impact").filter((e) => launched.includes(e.id));
  assert.equal(bursts.length, launched.length, "every missile of the volley bursts on a wall");
  assert.equal(evaluateMedals(out, d.sim.state, STAGE_07_MEDALS).at(-1).earned, true, "and finds the stage's secret");
  for (const b of bursts) {
    assert.equal(b.material, "steel");
    assert.ok(Math.hypot(b.x - pillar[0], b.y - pillar[1]) <= PILLAR_RADIUS + 0.5, "it bursts on the pillar");
  }
  assert.equal(out.filter((e) => e.type === "missile-impact" && launched.includes(e.id)).length, 0);
  assert.equal(p.sp, sp);
});

test("a missile led back into the Marshal damages it", () => {
  const d = fighting();
  const boss = bossOf(d);
  place(boss, FLOOR, [1, 0]);
  parkPlayer(d, [FLOOR[0], FLOOR[1] + 4], [1, 0]);
  d.sim.state.player.invincible = Infinity;
  const sp = boss.sp;
  volley(d);
  const out = run(d, 6, () => d.sim.state.missiles.missiles.length === 0 && only(d.log, "missile-launched").length === 4, circler(d));
  const back = out.filter((e) => e.type === "missile-impact" && e.struck === boss.id);
  assert.ok(back.length > 0, "a missile strikes its launcher");
  const hits = out.filter((e) => e.type === "tank-hit" && e.target === boss.id && e.cause === "missile");
  assert.ok(hits.length > 0 && hits.every((e) => e.damage > 0));
  assert.ok(boss.sp < sp, `the Marshal loses SP: ${boss.sp} of ${sp}`);
  assert.equal(only(out, "missile-launched")[0].owner, boss.id);
});

test("the hit that empties a rack shoots off the rack on its side, breaks the phase and halves the next volley", () => {
  const d = fighting();
  const boss = bossOf(d);
  boss.frozen = true;
  place(boss, FLOOR, [1, 0]);
  parkPlayer(d, [12, 18]);
  boss.sp = MARSHAL.racks.sp + DAMAGE * MARSHAL.weak.side;
  const out = [];
  out.push(shoot(d, [FLOOR[0], FLOOR[1] - 5], [0, 1]));
  out.push(...run(d, 0.5));
  const lost = only(d.log, "marshal-rack-lost");
  assert.equal(lost.length, 1);
  assert.equal(lost[0].rack, "right", "the rack on the side of the breaking hit");
  assert.equal(lost[0].racks, 1);
  assert.ok(d.log.some((e) => e.type === "duel-phase-broken"));
  assert.equal(boss.sp, MARSHAL.racks.sp);
  assert.deepEqual(arenaView(d.sim).duel.racks.map((r) => [r.side, r.lost]), [["left", false], ["right", true]]);
  run(d, DUEL.phaseCue + 0.2, () => d.sim.state.duel.phase === 1);
  assert.equal(d.sim.state.duel.phase, 1);
  assert.equal(boss.spFloor, 0);
  boss.frozen = false;
  place(boss, FLOOR, [1, 0]);
  parkPlayer(d, [FLOOR[0] + 11, FLOOR[1] + 2]);
  volley(d);
  const next = run(d, 3, (events) => events.some((e) => e.type === "duel-weak-window-opened"));
  const launched = only(next, "missile-launched").filter((e) => e.owner === boss.id);
  assert.equal(launched.length, MARSHAL.volley.perRack, "half the volley");
  assert.ok(launched.every((e) => e.rack === "left"));
});

test("the last rack shot off starts the 1.5 s finale", () => {
  const d = fighting();
  const boss = bossOf(d);
  boss.frozen = true;
  place(boss, FLOOR, [1, 0]);
  parkPlayer(d, [12, 18]);
  d.sim.state.duel.phase = 1;
  boss.spFloor = 0;
  boss.marshal.racks[1].lost = true;
  boss.sp = DAMAGE;
  shoot(d, [FLOOR[0] - 5, FLOOR[1]], [1, 0]);
  const out = run(d, DUEL.finale + 1, (events) => events.some((e) => e.type === "boss-destroyed"));
  const lost = only(d.log, "marshal-rack-lost");
  assert.deepEqual(lost.map((e) => [e.rack, e.racks]), [["left", 0]]);
  const finale = only(d.log, "duel-finale-started")[0];
  const down = out.find((e) => e.type === "boss-destroyed");
  assert.equal(finale.duration, DUEL.finale);
  assert.ok(Math.abs(down.at - finale.at - DUEL.finale) <= 2 * DT);
  assert.equal(down.encounter, "marshal");
});

test("an aimed shot glints 0.3 s before it fires along the locked line", () => {
  const d = fighting();
  const boss = bossOf(d);
  place(boss, FLOOR, [1, 0]);
  parkPlayer(d, [FLOOR[0] + 9, FLOOR[1] + 3]);
  boss.marshal.pause = 0;
  boss.marshal.cycle = MARSHAL.phases[0].indexOf("shot");
  const views = [];
  const out = run(d, 4, (events) => {
    views.push(arenaView(d.sim).duel.attack);
    return events.some((e) => e.type === "shot-fired" && e.owner === boss.id);
  });
  const started = out.find((e) => e.type === "duel-commitment-started");
  assert.equal(started.kind, "shot");
  assert.equal(started.duration, MARSHAL.shot.aim);
  const glint = out.find((e) => e.type === "barrel-glint" && e.owner === boss.id);
  const shot = out.find((e) => e.type === "shot-fired" && e.owner === boss.id);
  assert.ok(Math.abs(shot.at - started.at - MARSHAL.shot.aim) <= 2 * DT);
  assert.equal(Math.round((shot.at - glint.at) / DT), Math.round(FIRE.glint / DT));
  assert.ok(Math.abs(shot.heading.x - glint.heading.x) < EPS && Math.abs(shot.heading.y - glint.heading.y) < EPS, "it fires along the line locked at the glint");
  assert.ok(views.some((a) => a && a.kind === "shot" && a.locked), "the view carries the locked aim");
});

test("a reposition drives the Marshal to a new open spot a few metres away", () => {
  const d = fighting();
  const boss = bossOf(d);
  place(boss, FLOOR, [1, 0]);
  parkPlayer(d, [FLOOR[0] + 9, FLOOR[1] + 3]);
  boss.marshal.pause = 0;
  boss.marshal.cycle = MARSHAL.phases[0].indexOf("reposition");
  const out = run(d, MARSHAL.reposition.time + 1, () => boss.marshal.attack === null && only(d.log, "marshal-reposition").length > 0);
  const moved = only(out, "marshal-reposition")[0];
  assert.ok(moved);
  const to = [moved.to.x, moved.to.y];
  const away = Math.hypot(to[0] - moved.x, to[1] - moved.y);
  assert.ok(away >= MARSHAL.reposition.min - EPS && away <= MARSHAL.reposition.radius + EPS, `the spot is ${away.toFixed(2)} m away`);
  const nav = d.sim.ctx.compiled.nav;
  assert.equal(nav.blocked[navCellIndex(nav, to[0], to[1])], 0);
  assert.ok(Math.hypot(boss.x - moved.x, boss.y - moved.y) >= 1.5, "it drives");
  assert.ok(Math.hypot(boss.x - to[0], boss.y - to[1]) <= Math.hypot(moved.x - to[0], moved.y - to[1]), "toward the spot");
});

test("phase 2 brings a Scout escort and a gallery gunner", () => {
  const d = fighting();
  const boss = bossOf(d);
  boss.frozen = true;
  parkPlayer(d, [12, 18]);
  d.sim.state.player.invincible = Infinity;
  boss.sp = MARSHAL.racks.sp;
  boss.marshal.racks[0].lost = true;
  const perches = Object.values(GALLERIES).map((g) => g.perch);
  const perched = (t) => perches.some(([x, y]) => Math.hypot(t.x - x, t.y - y) <= 1.5);
  const out = run(d, 40, () => {
    const gunner = d.sim.state.enemies.find((t) => t.escort === true && t.unit === "rail");
    return gunner && perched(gunner);
  });
  const escorts = out.filter((e) => e.type === "enemy-spawned" && e.escort === true);
  assert.deepEqual(escorts.map((e) => e.unit).sort(), ["fast", "rail"]);
  const gunner = d.sim.state.enemies.find((t) => t.escort === true && t.unit === "rail");
  assert.ok(perched(gunner), "the gunner takes a gallery perch");
  assert.equal(gunner.tier, 1, "on the high ground");
  const brain = d.sim.state.brains.find((b) => b.id === gunner.id);
  assert.equal(brain.role, "sniper");
});

test("50-seed duel table: the hunter wins at least 60 %, the idle bot and a bot that stays in the front arc never win, and the phase events keep their order", () => {
  const table = runDuelTable({ stage: STAGE_07_ENCOUNTER });
  const row = (bot) => table.rows.find((r) => r.bot === bot);
  assert.equal(table.seeds, DUEL_SIM.seeds);
  assert.ok(row("hunter").wins >= Math.ceil(0.6 * DUEL_SIM.seeds), formatDuelTable(table));
  assert.equal(row("hunter").broken, DUEL_SIM.seeds, "every hunter run breaks the phase");
  assert.equal(row("idle").wins, 0, formatDuelTable(table));
  assert.equal(row("front").wins, 0, formatDuelTable(table));
  for (const r of table.rows) assert.deepEqual(r.orderBroken, [], `${r.bot}: phase events out of order`);
});

test("the phase cue lasts 1 s on every hunter seed and the finale 1.5 s on every hunter win", () => {
  let finales = 0;
  for (let seed = 1; seed <= 10; seed += 1) {
    const shooter = runArenaStage({ stage: STAGE_07_ENCOUNTER, bot: "hunter", seed, phase: PHASE, record: true });
    const r = createArenaSlice(STAGE_07_ENCOUNTER, { seed, phase: PHASE });
    const log = [...r.events];
    for (const action of shooter.actions) log.push(...stepArenaSlice(r, action));
    const broken = only(log, "duel-phase-broken")[0];
    const changed = only(log, "boss-phase-changed")[0];
    const finale = only(log, "duel-finale-started")[0];
    const down = only(log, "boss-destroyed")[0];
    assert.equal(broken.duration, DUEL.phaseCue);
    assert.ok(Math.abs(changed.at - broken.at - DUEL.phaseCue) <= 2 * DT, `seed ${seed}`);
    if (r.state.outcome !== "level-complete") continue;
    finales += 1;
    assert.equal(finale.duration, DUEL.finale);
    assert.ok(Math.abs(down.at - finale.at - DUEL.finale) <= 2 * DT, `seed ${seed}`);
  }
  assert.ok(finales >= 8, `${finales} hunter wins`);
});

test("200-seed stall sweep with the Marshal on the field: nothing stalls, leaves the arena or fires without a glint", () => {
  const table = runArenaStageSweep({ stage: STAGE_07_ENCOUNTER, phase: PHASE, seeds: 200, seedBase: 1 });
  for (const r of table.rows) {
    assert.deepEqual(r.stalledSeeds, [], `${r.bot}: stalled over ${ARENA_SIM.stallLimit} s`);
    assert.equal(r.outside, 0, r.bot);
    assert.deepEqual(r.overlapSeeds, [], r.bot);
    assert.equal(r.glintOver, 0, r.bot);
    assert.ok(r.enemyShots > 0, r.bot);
  }
});

test("a duel snapshot hydrates and continues to the uninterrupted hash", () => {
  const rec = runArenaStage({ stage: STAGE_07_ENCOUNTER, bot: "hunter", seed: 3, phase: PHASE, record: true });
  assert.equal(rec.outcome, "level-complete");
  const n = rec.actions.length;
  for (const cut of [Math.round(n * 0.1), Math.round(n * 0.4), Math.round(n * 0.6), Math.round(n * 0.8), n - 5]) {
    const sim = createArenaSlice(STAGE_07_ENCOUNTER, { seed: 3, phase: PHASE });
    for (let k = 0; k < cut; k += 1) stepArenaSlice(sim, rec.actions[k]);
    const hydrated = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [STAGE_07_ENCOUNTER] });
    assert.equal(arenaHash(hydrated), arenaHash(sim), `cut ${cut}`);
    for (let k = cut; k < n; k += 1) stepArenaSlice(hydrated, rec.actions[k]);
    assert.equal(arenaHash(hydrated), rec.hash, `cut ${cut}`);
  }
});
