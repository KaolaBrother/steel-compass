import test from "node:test";
import assert from "node:assert/strict";

import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { arenaView, createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { CANAL_BRIDGE, CANAL_CRANE, CANAL_PYLONS, STAGE_04_ENCOUNTER, STAGE_04_MEDALS } from "./arenas/stage-04.mjs";
import { evaluateMedals } from "./medals.mjs";
import { fireShell } from "./ballistics.mjs";
import { chargeLine } from "./duel.mjs";
import { ARENA_SIM, DUEL_SIM, bossPhaseOf, formatDuelTable, runArenaStage, runArenaStageSweep, runDuelTable } from "./sim-harness.mjs";
import { DUEL, FIRE, GUNS, PROPS, SIM, UNITS, WARDEN } from "./tuning.mjs";

const PHASE = bossPhaseOf(STAGE_04_ENCOUNTER);
const FLOOR = STAGE_04_ENCOUNTER.arena.boss.floor.circle.slice(0, 2);
const DT = SIM.dt;
const EPS = 1e-6;
const DAMAGE = GUNS[UNITS.player.gun].damage;
const still = () => ({ move: { x: 0, y: 0 }, aim: null, assist: false, fire: false });

function duel(seed = 1) {
  const sim = createArenaSlice(STAGE_04_ENCOUNTER, { seed, phase: PHASE });
  return { sim, log: [...sim.events] };
}

function run(d, seconds, stop = () => false) {
  const out = [];
  for (let k = 0; k < Math.round(seconds / DT) && d.sim.state.outcome === null; k += 1) {
    const events = stepArenaSlice(d.sim, still(d.sim));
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

function parkPlayer(d, at) {
  place(d.sim.state.player, at, [0, 1]);
}

function charge(d, at, dir) {
  const boss = bossOf(d);
  place(boss, at, dir);
  boss.warden.pause = 0;
  boss.warden.attack = { kind: "charge", stage: "aim", t: WARDEN.charge.aim - DT, aim: WARDEN.charge.aim, shots: [], fired: 0, glints: 0, lock: [boss.fx, boss.fy], line: chargeLine(d.sim.ctx, boss, WARDEN.charge.length), run: null };
  return boss;
}

function only(log, type) {
  return log.filter((e) => e.type === type);
}

test("the Warden is a fortress casemate with a fixed bow gun, a side multiplier and a stern grille", () => {
  const d = fighting();
  const boss = bossOf(d);
  assert.equal(boss.unit, "warden");
  assert.equal(boss.variant, "boss");
  assert.equal(boss.hull, "casemate");
  assert.equal(boss.armor, "fortress");
  assert.equal(boss.sp, UNITS.warden.sp);
  assert.equal(boss.spFloor, WARDEN.thresholds[0]);
  assert.deepEqual(WARDEN.escorts.map((e) => e.length), [0, 0], "the v9 guard brings no escorts");
  assert.equal(only(d.log, "boss-incoming")[0].duration, DUEL.incoming);
  const spawned = only(d.log, "enemy-spawned").find((e) => e.unit === "warden");
  assert.ok(Math.abs(spawned.at - only(d.log, "boss-incoming")[0].at - DUEL.incoming) <= 2 * DT);
  const entered = only(d.log, "duel-entrance-completed")[0];
  assert.ok(Math.hypot(entered.x - FLOOR[0], entered.y - FLOOR[1]) <= STAGE_04_ENCOUNTER.arena.boss.floor.circle[2]);
});

test("the dozer blade turns every front hit, the side takes half and only the grille arc of the stern doubles", () => {
  const d = fighting();
  const boss = bossOf(d);
  boss.frozen = true;
  place(boss, FLOOR, [1, 0]);
  parkPlayer(d, [-15, 14]);
  const front = shoot(d, [FLOOR[0] + 6, FLOOR[1]], [-1, 0]);
  assert.equal(front.zone, "front");
  assert.equal(front.damage, 0);
  assert.equal(front.ricochet, true);
  assert.equal(boss.sp, UNITS.warden.sp);
  const side = shoot(d, [FLOOR[0], FLOOR[1] - 5], [0, 1]);
  assert.equal(side.zone, "side");
  assert.equal(side.multiplier, WARDEN.weak.side);
  assert.equal(boss.sp, UNITS.warden.sp - DAMAGE * WARDEN.weak.side);
  const off = (WARDEN.grille.arc + 10) * (Math.PI / 180);
  const stern = shoot(d, [FLOOR[0] - 6 * Math.cos(off), FLOOR[1] - 6 * Math.sin(off)], [Math.cos(off), Math.sin(off)]);
  assert.equal(stern.zone, "rear");
  assert.equal(stern.grille, false);
  assert.equal(stern.damage, 0);
  const grille = shoot(d, [FLOOR[0] - 6, FLOOR[1]], [1, 0]);
  assert.equal(grille.zone, "rear");
  assert.equal(grille.grille, true);
  assert.equal(grille.multiplier, WARDEN.grille.multiplier);
  assert.equal(boss.sp, UNITS.warden.sp - DAMAGE * WARDEN.weak.side - DAMAGE * WARDEN.grille.multiplier);
});

test("three side hits on one track stop the Warden for 4 s", () => {
  const d = fighting();
  const boss = bossOf(d);
  boss.frozen = true;
  place(boss, FLOOR, [1, 0]);
  parkPlayer(d, [-15, 14]);
  for (let k = 0; k < WARDEN.track.hits; k += 1) shoot(d, [FLOOR[0], FLOOR[1] - 5], [0, 1]);
  const hits = only(d.log, "warden-track-hit");
  assert.deepEqual(hits.map((e) => [e.track, e.hits, e.of]), [["right", 1, 3], ["right", 2, 3], ["right", 3, 3]]);
  const opened = only(d.log, "duel-weak-window-opened").find((e) => e.cause === "track");
  assert.equal(opened.duration, WARDEN.track.stop);
  boss.frozen = false;
  parkPlayer(d, [FLOOR[0] + 8, FLOOR[1] + 3]);
  const [x, y] = [boss.x, boss.y];
  const out = run(d, WARDEN.track.stop + 1, (events) => events.some((e) => e.type === "duel-weak-window-closed"));
  const closed = out.find((e) => e.type === "duel-weak-window-closed");
  assert.equal(closed.cause, "track");
  assert.ok(Math.abs(closed.at - opened.at - WARDEN.track.stop) <= 2 * DT);
  assert.ok(Math.hypot(boss.x - x, boss.y - y) < 0.05, "a stopped Warden turns its gun but does not drive");
});

test("an aimed shot glints 0.3 s before it fires along the locked line, and phase 2 doubles it 0.35 s apart", () => {
  const d = fighting();
  const boss = bossOf(d);
  place(boss, FLOOR, [1, 0]);
  parkPlayer(d, [FLOOR[0] + 8, FLOOR[1]]);
  boss.warden.pause = 0;
  const out = run(d, 4, (events) => events.some((e) => e.type === "shot-fired" && e.owner === boss.id));
  const started = out.find((e) => e.type === "duel-commitment-started");
  assert.equal(started.kind, "shot");
  assert.equal(started.duration, WARDEN.shot.aim);
  const glint = out.find((e) => e.type === "barrel-glint" && e.owner === boss.id);
  const shot = out.find((e) => e.type === "shot-fired" && e.owner === boss.id);
  assert.ok(Math.abs(shot.at - started.at - WARDEN.shot.aim) <= 2 * DT);
  assert.equal(Math.round((shot.at - glint.at) / DT), Math.round(FIRE.glint / DT));
  assert.ok(shot.heading.x > Math.cos(WARDEN.traverse * (Math.PI / 180)) - EPS, "the shot leaves along the bow");
  assert.equal(d.sim.state.shells.shells.find((s) => s.id === shot.shell)?.damage ?? WARDEN.shell.damage, WARDEN.shell.damage);
  run(d, 4, () => boss.warden.attack === null);
  d.sim.state.duel.phase = 1;
  boss.spFloor = 0;
  boss.warden.cycle = 0;
  boss.warden.pause = 0;
  place(boss, FLOOR, [1, 0]);
  parkPlayer(d, [FLOOR[0] + 8, FLOOR[1]]);
  const view = [];
  const twice = run(d, 4, (events) => {
    view.push(arenaView(d.sim).duel?.attack);
    return only(d.log, "shot-fired").filter((e) => e.owner === boss.id).length >= 3;
  });
  assert.equal(twice.find((e) => e.type === "duel-commitment-started").kind, "double");
  const shots = only(twice, "shot-fired").filter((e) => e.owner === boss.id);
  const glints = only(twice, "barrel-glint").filter((e) => e.owner === boss.id);
  assert.equal(shots.length, 2);
  assert.equal(glints.length, 2);
  assert.ok(Math.abs(shots[1].at - shots[0].at - WARDEN.double.shots[1]) <= 2 * DT);
  for (let k = 0; k < 2; k += 1) assert.equal(Math.round((shots[k].at - glints[k].at) / DT), Math.round(FIRE.glint / DT));
  assert.ok(view.some((a) => a && a.kind === "double" && a.locked), "the view carries the locked aim");
});

test("a charge flattens the masonry on its line", () => {
  const d = fighting();
  d.sim.state.duel.phase = 1;
  parkPlayer(d, [-1, 16]);
  const boss = charge(d, [-10, 11], [1, 0]);
  const before = d.sim.ctx.compiled.chunks.filter((c) => d.sim.state.world.chunks[c.id].state === "cleared").length;
  const out = run(d, 3, (events) => events.some((e) => e.type === "warden-charge-ended"));
  assert.ok(out.some((e) => e.type === "warden-charge"));
  const flattened = out.filter((e) => e.type === "chunk-cleared" && e.by === boss.id);
  assert.ok(flattened.length > 0, "the blade clears masonry");
  const after = d.sim.ctx.compiled.chunks.filter((c) => d.sim.state.world.chunks[c.id].state === "cleared").length;
  assert.equal(after - before, flattened.length);
  assert.ok(boss.x > -5, `the Warden drives through the wall line: x ${boss.x.toFixed(2)}`);
});

test("a charge that reaches the player rams for 4 and ends", () => {
  const d = fighting();
  d.sim.state.duel.phase = 1;
  const p = d.sim.state.player;
  parkPlayer(d, [FLOOR[0] + 5, FLOOR[1]]);
  p.sp = WARDEN.charge.ram;
  charge(d, FLOOR, [1, 0]);
  const out = run(d, 2, (events) => events.some((e) => e.type === "warden-charge-ended"));
  assert.equal(out.find((e) => e.type === "warden-charge-ended").cause, "ram");
  const ram = out.find((e) => e.type === "tank-hit" && e.target === p.id);
  assert.equal(ram.cause, "ram");
  assert.equal(ram.damage, WARDEN.charge.ram);
  assert.ok(out.some((e) => e.type === "player-destroyed"), "a ram that empties the player's SP destroys the player");
});

test("a charge that ends against a steel pylon stuns the Warden for 3 s", () => {
  const d = fighting();
  d.sim.state.duel.phase = 1;
  parkPlayer(d, [19, -6]);
  const [px, py] = CANAL_PYLONS[0];
  const boss = charge(d, [px, py - 6.5], [0, 1]);
  const out = run(d, 3, (events) => events.some((e) => e.type === "warden-charge-ended"));
  const ended = out.find((e) => e.type === "warden-charge-ended");
  assert.equal(ended.cause, "pylon");
  assert.equal(ended.stunned, true);
  assert.equal(evaluateMedals(out, d.sim.state, STAGE_04_MEDALS).at(-1).earned, true, "and finds the stage's secret");
  const opened = out.find((e) => e.type === "duel-weak-window-opened");
  assert.equal(opened.cause, "pylon");
  assert.equal(opened.duration, WARDEN.charge.stun);
  const [x, y] = [boss.x, boss.y];
  const rest = run(d, WARDEN.charge.stun + 1, (events) => events.some((e) => e.type === "duel-weak-window-closed"));
  const closed = rest.find((e) => e.type === "duel-weak-window-closed");
  assert.equal(closed.cause, "pylon");
  assert.ok(Math.abs(closed.at - opened.at - WARDEN.charge.stun) <= 2 * DT);
  assert.ok(Math.hypot(boss.x - x, boss.y - y) < 0.05, "a stunned Warden does not move");
});

test("a charge that ends in the bridge abutment stuns the Warden for 3 s", () => {
  const d = fighting();
  d.sim.state.duel.phase = 1;
  parkPlayer(d, [14, -8]);
  const head = d.sim.ctx.compiled.props.find((q) => q.kind === "bridge").deck[1];
  charge(d, [6.5, -7.5], [head[0] - 6.5, head[1] + 7.5]);
  const out = run(d, 3, (events) => events.some((e) => e.type === "warden-charge-ended"));
  const ended = out.find((e) => e.type === "warden-charge-ended");
  assert.equal(ended.cause, "abutment");
  assert.equal(ended.stunned, true);
  assert.equal(out.find((e) => e.type === "duel-weak-window-opened").duration, WARDEN.charge.stun);
});

function spanDrop(d) {
  const boss = bossOf(d);
  boss.frozen = true;
  const mid = [(CANAL_BRIDGE.from[0] + CANAL_BRIDGE.to[0]) / 2, (CANAL_BRIDGE.from[1] + CANAL_BRIDGE.to[1]) / 2];
  place(boss, mid, [CANAL_BRIDGE.to[0] - CANAL_BRIDGE.from[0], CANAL_BRIDGE.to[1] - CANAL_BRIDGE.from[1]]);
  parkPlayer(d, [-15, 14]);
  const rail = d.sim.ctx.compiled.props.find((q) => q.kind === "bridge").deck;
  const edge = [(rail[1][0] + rail[2][0]) / 2, (rail[1][1] + rail[2][1]) / 2];
  const out = [CANAL_CRANE.across[1], -CANAL_CRANE.across[0]];
  const from = [edge[0] + out[0] * 3, edge[1] + out[1] * 3];
  for (let k = 0; k < Math.ceil(PROPS.bridge.sp / DAMAGE) && d.sim.state.world.props[0].state !== "destroyed"; k += 1) {
    fireShell(d.sim.state.shells, d.sim.state.player, [], { x: from[0], y: from[1], dx: edge[0] - from[0], dy: edge[1] - from[1], at: d.sim.state.time });
    run(d, 0.5);
  }
  return boss;
}

test("the span shot out under the Warden drops it into the canal and ends the duel", () => {
  const d = fighting();
  const boss = spanDrop(d);
  run(d, 6);
  assert.ok(d.log.some((e) => e.type === "prop-settled" && e.kind === "bridge" && e.state === "destroyed"));
  assert.ok(d.log.some((e) => e.type === "tank-hit" && e.target === boss.id && e.cause === "fall"));
  assert.equal(boss.warden.sunk, true);
  const order = d.log.filter((e) => ["duel-phase-broken", "boss-phase-changed", "duel-finale-started", "boss-destroyed", "level-complete"].includes(e.type)).map((e) => e.type);
  assert.deepEqual(order, ["duel-phase-broken", "boss-phase-changed", "duel-finale-started", "boss-destroyed", "level-complete"]);
  assert.equal(only(d.log, "boss-destroyed")[0].cause, "fall");
});

test("the crane dropped on the Warden breaks the phase, and in the last phase starts the finale", () => {
  for (const phase of [0, 1]) {
    const d = fighting();
    const boss = bossOf(d);
    boss.frozen = true;
    if (phase === 1) {
      d.sim.state.duel.phase = 1;
      boss.spFloor = 0;
    }
    const c = CANAL_CRANE.at;
    const lane = PROPS.topple.length.crane * 0.6;
    place(boss, [c[0] + CANAL_CRANE.inland[0] * lane, c[1] + CANAL_CRANE.inland[1] * lane], [1, 0]);
    parkPlayer(d, [-15, 14]);
    const from = [c[0] + CANAL_CRANE.across[0] * 6, c[1] + CANAL_CRANE.across[1] * 6];
    fireShell(d.sim.state.shells, d.sim.state.player, [], { x: from[0], y: from[1], dx: c[0] - from[0], dy: c[1] - from[1], at: d.sim.state.time });
    const out = run(d, PROPS.topple.creak + 4, (events) => events.some((e) => e.type === (phase === 0 ? "duel-phase-broken" : "duel-finale-started")));
    assert.ok(out.some((e) => e.type === "tank-hit" && e.target === boss.id && e.cause === "crush"), `phase ${phase}: the crane crushes it`);
    if (phase === 0) {
      assert.equal(boss.sp, WARDEN.thresholds[0], "the crush stops at the phase threshold");
      assert.ok(out.some((e) => e.type === "duel-phase-broken"));
    } else {
      assert.ok(out.some((e) => e.type === "duel-finale-started"));
    }
  }
});

test("50-seed duel table: the hunter wins at least 60 %, the idle bot and a bot that stays in the front arc never win, and the phase events keep their order", () => {
  const table = runDuelTable({ stage: STAGE_04_ENCOUNTER });
  const row = (bot) => table.rows.find((r) => r.bot === bot);
  assert.equal(table.seeds, DUEL_SIM.seeds);
  assert.ok(row("hunter").wins >= Math.ceil(0.6 * DUEL_SIM.seeds), formatDuelTable(table));
  assert.equal(row("hunter").broken, DUEL_SIM.seeds, "every hunter run breaks the phase");
  assert.equal(row("idle").wins, 0, formatDuelTable(table));
  assert.equal(row("front").wins, 0, formatDuelTable(table));
  for (const r of table.rows) assert.deepEqual(r.orderBroken, [], `${r.bot}: phase events out of order`);
});

test("the phase cue lasts 1 s and the finale 1.5 s on every hunter seed", () => {
  for (let seed = 1; seed <= 10; seed += 1) {
    const shooter = runArenaStage({ stage: STAGE_04_ENCOUNTER, bot: "hunter", seed, phase: PHASE, record: true });
    const r = createArenaSlice(STAGE_04_ENCOUNTER, { seed, phase: PHASE });
    const log = [...r.events];
    for (const action of shooter.actions) log.push(...stepArenaSlice(r, action));
    const broken = only(log, "duel-phase-broken")[0];
    const changed = only(log, "boss-phase-changed")[0];
    const finale = only(log, "duel-finale-started")[0];
    const down = only(log, "boss-destroyed")[0];
    assert.equal(broken.duration, DUEL.phaseCue);
    assert.ok(Math.abs(changed.at - broken.at - DUEL.phaseCue) <= 2 * DT, `seed ${seed}`);
    assert.equal(finale.duration, DUEL.finale);
    assert.ok(Math.abs(down.at - finale.at - DUEL.finale) <= 2 * DT, `seed ${seed}`);
  }
});

test("200-seed stall sweep with the Warden on the field: nothing stalls, leaves the arena or fires without a glint", () => {
  const table = runArenaStageSweep({ stage: STAGE_04_ENCOUNTER, phase: PHASE, seeds: 200, seedBase: 1 });
  for (const r of table.rows) {
    assert.deepEqual(r.stalledSeeds, [], `${r.bot}: stalled over ${ARENA_SIM.stallLimit} s`);
    assert.equal(r.outside, 0, r.bot);
    assert.deepEqual(r.overlapSeeds, [], r.bot);
    assert.equal(r.glintOver, 0, r.bot);
    assert.ok(r.enemyShots > 0, r.bot);
  }
});

test("a duel snapshot hydrates and continues to the uninterrupted hash", () => {
  const rec = runArenaStage({ stage: STAGE_04_ENCOUNTER, bot: "hunter", seed: 3, phase: PHASE, record: true });
  assert.equal(rec.outcome, "level-complete");
  const n = rec.actions.length;
  for (const cut of [Math.round(n * 0.1), Math.round(n * 0.4), Math.round(n * 0.6), Math.round(n * 0.8), n - 5]) {
    const sim = createArenaSlice(STAGE_04_ENCOUNTER, { seed: 3, phase: PHASE });
    for (let k = 0; k < cut; k += 1) stepArenaSlice(sim, rec.actions[k]);
    const hydrated = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [STAGE_04_ENCOUNTER] });
    assert.equal(arenaHash(hydrated), arenaHash(sim), `cut ${cut}`);
    for (let k = cut; k < n; k += 1) stepArenaSlice(hydrated, rec.actions[k]);
    assert.equal(arenaHash(hydrated), rec.hash, `cut ${cut}`);
  }
});
