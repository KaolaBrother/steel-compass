import assert from "node:assert/strict";
import test from "node:test";

import { ARENA_REGISTRY, registeredStage } from "./arenas/registry.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { fireShell } from "./ballistics.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { FIELD_KINDS, createField } from "./field-events.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { createStageBot } from "./sim-harness.mjs";
import { STAKES } from "./stakes.mjs";
import { DIRECTOR, FIELD, PICKUP, SIM } from "./tuning.mjs";

const IDLE = Object.freeze({ move: { x: 0, y: 0 } });
const only = (log, type) => log.filter((e) => e.type === type);

function yard(events, { units = [], seed = 3 } = {}) {
  const beats = [{ id: "later", gates: ["north"], trigger: { at: 500 }, units: [{ unit: "basic" }] }];
  if (units.length > 0) beats.unshift({ id: "first", gates: ["north", "west", "east"], trigger: { at: 0 }, units });
  const sim = createArenaSlice({ ...PROVING_STAGE, id: "field-events", aces: 0, events, phases: [{ objective: { kind: "defend" }, cap: 9, beats }] }, { seed });
  sim.state.drones = [];
  return sim;
}

function run(sim, until, each = () => {}) {
  const log = [];
  for (let k = 0; k < 12000 && !until(sim, log); k += 1) {
    each(sim);
    log.push(...stepArenaSlice(sim, IDLE));
  }
  return log;
}

const safe = (sim) => {
  sim.state.player.invincible = 9;
  sim.state.beacon.sp = sim.state.beacon.spMax;
};
const began = (sim, log) => log.some((e) => e.type === "field-event");
const over = (sim, log) => began(sim, log) && sim.state.field.live === null;

test("a stage draws two different events at seeded times; the same seed repeats them and other seeds differ", () => {
  const plan = (seed) => createField(FIELD_KINDS, seed).plan;
  assert.deepEqual(plan(7), plan(7));
  const plans = Array.from({ length: 40 }, (_, seed) => plan(seed));
  assert.ok(new Set(plans.map((p) => p.map((e) => e.kind).join())).size >= 8);
  for (const p of plans) {
    assert.equal(p.length, FIELD.at.length);
    assert.notEqual(p[0].kind, p[1].kind);
    p.forEach((e, k) => assert.ok(e.at >= FIELD.at[k][0] && e.at <= FIELD.at[k][1]));
  }
  assert.equal(createField(undefined, 1), null);
  assert.equal("field" in createArenaSlice({ ...PROVING_STAGE, events: undefined }, { seed: 1 }).state, false);
});

test("every campaign stage has events, and a run with them repeats step by step and survives a save in the middle of one", () => {
  for (const { number, stage } of ARENA_REGISTRY) {
    assert.ok(stage.events.length >= 3 && stage.events.every((kind) => FIELD_KINDS.includes(kind)), `stage ${number}`);
    assert.ok(stage.aces > 0 && stage.aces < 0.2, `stage ${number}`);
  }
  const { stage } = registeredStage("stage-02");
  const play = (sim, steps, bot) => {
    const log = [];
    for (let k = 0; k < steps && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, bot(sim)));
    return log;
  };
  const a = createArenaSlice(stage, { seed: 12 });
  const b = createArenaSlice(stage, { seed: 12 });
  const botA = createStageBot("stage");
  const botB = createStageBot("stage");
  while (a.state.field.live === null && a.state.outcome === null) {
    play(a, 1, botA);
    play(b, 1, botB);
  }
  assert.notEqual(a.state.field.live, null);
  assert.equal(arenaHash(a), arenaHash(b));
  const c = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(a))));
  const idle = () => IDLE;
  assert.deepEqual(play(a, 900, idle), play(c, 900, idle));
  assert.equal(arenaHash(a), arenaHash(c));
});

test("an airdrop names its spot, lands after its fall and leaves two different pickups within reach", () => {
  const sim = yard(["airdrop"]);
  const log = run(sim, over, safe);
  const [call] = only(log, "field-event");
  assert.equal(call.event, "airdrop");
  assert.ok(Math.abs(call.until - call.at - FIELD.airdrop.fall) < 1e-9);
  const gap = Math.hypot(call.x - sim.state.player.x, call.y - sim.state.player.y);
  assert.ok(gap >= FIELD.airdrop.reach[0] - 1e-6 && gap <= FIELD.airdrop.reach[1] + 1e-6);
  const gifts = only(log, "bonus-spawned");
  assert.equal(gifts.length, 2);
  assert.equal(new Set(gifts.map((e) => e.bonusType ?? e.kind ?? e.pickup)).size, 2);
  assert.equal(sim.state.pickups.pickups.length, 2);
  for (const pickup of sim.state.pickups.pickups) assert.ok(Math.hypot(pickup.x - call.x, pickup.y - call.y) < PICKUP.radius + FIELD.spill + 1);
});

test("shelling warns before every shell, chases the player, and its shells hurt either side", () => {
  const sim = yard(["shelling"], { units: [{ unit: "basic" }] });
  const log = run(sim, over, (s) => {
    s.state.player.invincible = 0;
    s.state.player.sp = s.state.player.spMax;
    s.state.beacon.sp = s.state.beacon.spMax;
    const foe = s.state.enemies[0];
    if (foe) Object.assign(foe, { frozen: true, sp: foe.spMax, x: s.state.player.x + 1.2, y: s.state.player.y, vx: 0, vy: 0 });
  });
  const marks = only(log, "field-shell-mark");
  const shells = only(log, "field-shell");
  assert.equal(marks.length, FIELD.shelling.shells);
  assert.equal(shells.length, marks.length);
  shells.forEach((shell, k) => {
    assert.ok(shell.at - marks[k].at >= FIELD.shelling.warn - 1e-6);
    assert.deepEqual([shell.x, shell.y, shell.radius], [marks[k].x, marks[k].y, FIELD.shelling.blast]);
  });
  const hits = log.filter((e) => e.type === "tank-hit" && e.source === "field");
  assert.ok(hits.some((e) => e.faction === "player") && hits.some((e) => e.faction === "enemy"));
});

test("a friendly bomber pass waits for a crowd, then flies over it", () => {
  const alone = yard(["bombers"]);
  const quiet = run(alone, (s) => s.state.time > FIELD.at[0][1] + 5, safe);
  assert.equal(began(alone, quiet), false);
  const sim = yard(["bombers"], { units: [{ unit: "basic" }, { unit: "basic" }, { unit: "fast" }] });
  const log = run(sim, over, (s) => {
    safe(s);
    for (const t of s.state.enemies) t.frozen = true;
  });
  assert.equal(only(log, "air-support-called").length, 1);
  assert.ok(only(log, "bomb-exploded").length > 0);
  assert.equal(sim.state.air, null);
});

test("a hauler crosses the arena without firing and leaves; shot down it pays score and spills two pickups", () => {
  const free = yard(["hauler"]);
  const left = run(free, over, safe);
  const spawned = only(left, "enemy-spawned").find((e) => e.unit === "hauler");
  assert.ok(spawned);
  assert.equal(left.some((e) => e.type === "enemy-shot-fired"), false);
  const [gone] = only(left, "hauler-escaped");
  assert.equal(gone.enemy, spawned.enemy);
  assert.ok(gone.at - spawned.at <= FIELD.hauler.stay + SIM.dt * 2);
  assert.equal(free.state.enemies.some((t) => t.unit === "hauler"), false);
  assert.equal(free.state.score, 0);

  const sim = yard(["hauler"]);
  const log = run(sim, over, (s) => {
    safe(s);
    const truck = s.state.enemies.find((t) => t.unit === "hauler");
    if (truck && s.state.shells.shells.length === 0) fireShell(s.state.shells, s.state.player, [], { x: truck.x - truck.fx * 1.8, y: truck.y - truck.fy * 1.8, dx: truck.fx, dy: truck.fy, damage: 30 });
  });
  assert.equal(only(log, "hauler-escaped").length, 0);
  assert.equal(only(log, "hauler-destroyed").length, 1);
  assert.equal(sim.state.tally.kills.hauler, 1);
  assert.ok(sim.state.score >= STAKES.score.hauler);
  assert.equal(only(log, "bonus-spawned").length, 2);
});

test("a hauler waits until fewer enemies than the field limit are left", () => {
  const sim = yard(["hauler"], { units: Array.from({ length: DIRECTOR.field }, () => ({ unit: "basic" })) });
  const hold = (s) => {
    safe(s);
    for (const t of s.state.enemies) if (t.unit !== "hauler") t.frozen = true;
  };
  const full = run(sim, () => sim.state.time > FIELD.at[1][1] + 5, hold);
  assert.equal(sim.state.enemies.length, DIRECTOR.field);
  assert.equal(only(full, "enemy-spawned").some((e) => e.unit === "hauler"), false);
});

test("no event starts while a boss is on the field", () => {
  const { stage } = registeredStage("stage-07");
  const sim = createArenaSlice(stage, { seed: 5, phase: stage.phases.findIndex((p) => p.objective.boss !== undefined) });
  assert.notEqual(sim.state.duel, null);
  const log = [];
  for (let k = 0; k < Math.round(70 / SIM.dt) && sim.state.outcome === null; k += 1) {
    sim.state.player.invincible = 9;
    log.push(...stepArenaSlice(sim, IDLE));
  }
  assert.ok(log.length > 0 && sim.state.time > FIELD.at[1][1]);
  assert.equal(only(log, "field-event").length, 0);
});

test("a hauler still on the road does not hold the stage open", () => {
  const phases = [{ objective: { kind: "defend" }, cap: 9, beats: [{ id: "all", gates: ["north", "west"], trigger: { at: 0 }, units: [{ unit: "basic" }, { unit: "basic" }] }] }];
  const sim = createArenaSlice({ ...PROVING_STAGE, id: "field-events", aces: 0, events: ["hauler"], phases }, { seed: 3 });
  sim.state.drones = [];
  const truck = () => sim.state.enemies.find((t) => t.unit === "hauler");
  run(sim, () => truck() !== undefined, (s) => {
    safe(s);
    for (const t of s.state.enemies) t.frozen = true;
  });
  const foes = sim.state.enemies.filter((t) => t !== truck());
  assert.equal(foes.length, 2);
  for (const t of foes) {
    t.frozen = false;
    fireShell(sim.state.shells, sim.state.player, [], { x: t.x - t.fx * 1.8, y: t.y - t.fy * 1.8, dx: t.fx, dy: t.fy, damage: 60 });
  }
  run(sim, (s) => s.state.outcome !== null || s.state.time > 60, safe);
  assert.equal(sim.state.outcome, "level-complete");
  assert.ok(truck() !== undefined);
});
