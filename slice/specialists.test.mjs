import assert from "node:assert/strict";
import test from "node:test";

import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { STAKES, enemyScore } from "./stakes.mjs";
import { DIFFICULTY, SIM, SPECIALISTS, UNITS } from "./tuning.mjs";

const IDLE = Object.freeze({ move: { x: 0, y: 0 } });
const PLAYER = [-12, -14];

function field(units, { difficulty = null, seed = 3 } = {}) {
  const stage = {
    ...PROVING_STAGE,
    id: "specialists",
    phases: [{ objective: { kind: "defend" }, cap: 9, beats: [{ id: "all", gates: ["north", "west", "east"], trigger: { at: 0 }, units }, { id: "later", gates: ["north"], trigger: { at: 500 }, units: [{ unit: "basic" }] }] }],
  };
  const sim = createArenaSlice(stage, { seed, difficulty });
  sim.state.drones = [];
  const log = [];
  for (let k = 0; k < 3600 && sim.state.enemies.length < units.length; k += 1) {
    sim.state.player.invincible = 9;
    for (const t of sim.state.enemies) t.frozen = true;
    log.push(...stepArenaSlice(sim, IDLE));
  }
  assert.equal(sim.state.enemies.length, units.length, "every unit is on the field");
  sim.state.player.invincible = 0;
  sim.state.player.invincibleSource = null;
  Object.assign(sim.state.player, { x: PLAYER[0], y: PLAYER[1], vx: 0, vy: 0 });
  return sim;
}

function put(sim, unit, x, y, { frozen = true } = {}) {
  const tank = sim.state.enemies.find((t) => t.unit === unit && t.placed !== true);
  Object.assign(tank, { x, y, vx: 0, vy: 0, frozen, placed: true });
  return tank;
}

function run(sim, seconds, each = () => {}) {
  const log = [];
  for (let k = 0; k < Math.round(seconds / SIM.dt); k += 1) {
    each(sim);
    log.push(...stepArenaSlice(sim, IDLE));
  }
  return log;
}

const only = (log, type) => log.filter((e) => e.type === type);

test("a shield car wards the nearest ally at a steady pace, the ward stops one hit, and killing the car drops what it raised", () => {
  const sim = field([{ unit: "aegis" }, { unit: "basic" }, { unit: "power" }, { unit: "ram" }]);
  const basic = put(sim, "basic", 4, 4);
  const power = put(sim, "power", 6, 4);
  put(sim, "ram", 2.5, 1);
  const car = put(sim, "aegis", 2, 4, { frozen: false });
  car.wardAt = sim.state.time;
  const hold = () => Object.assign(car, { x: 2, y: 4, vx: 0, vy: 0 });
  const first = run(sim, 0.1, hold);
  assert.deepEqual(only(first, "ward-raised").map((e) => [e.enemy, e.by]), [[basic.id, car.id]]);
  assert.equal(basic.absorb, true);
  const second = run(sim, SPECIALISTS.aegis.interval, hold);
  assert.deepEqual(only(second, "ward-raised").map((e) => e.enemy), [power.id], "a warded ally is skipped");
  assert.equal(run(sim, SPECIALISTS.aegis.interval * 2, hold).filter((e) => e.type === "ward-raised").length, 0, "neither itself nor a ram is warded");
  car.sp = 0;
  const gone = run(sim, 0.05);
  assert.deepEqual(only(gone, "ward-dropped").map((e) => e.enemy).sort(), [basic.id, power.id].sort());
  assert.equal(basic.absorb, false);
  assert.equal(basic.warder, undefined);
});

test("a ward swallows one hit whole", () => {
  const sim = field([{ unit: "aegis" }, { unit: "basic" }]);
  const basic = put(sim, "basic", PLAYER[0] + 6, PLAYER[1]);
  put(sim, "aegis", 20, 20);
  basic.absorb = true;
  basic.warder = sim.state.enemies.find((t) => t.unit === "aegis").id;
  const log = [];
  for (let k = 0; k < 240 && log.filter((e) => e.type === "tank-hit" && e.target === basic.id).length < 2; k += 1) {
    log.push(...stepArenaSlice(sim, { move: { x: 0, y: 0 }, aim: { x: 127, y: 0 }, fire: true }));
  }
  const hits = log.filter((e) => e.type === "tank-hit" && e.target === basic.id);
  assert.equal(hits[0].absorbed, true);
  assert.equal(hits[0].damage, 0);
  assert.ok(hits[1].damage > 0, "the next shell goes through");
});

test("a mender restores one point a second to a damaged ally in reach, never past full and never a marked target", () => {
  const sim = field([{ unit: "mender" }, { unit: "power" }, { unit: "armor" }]);
  const power = put(sim, "power", 4, 4);
  const marked = put(sim, "armor", 3, 6);
  const car = put(sim, "mender", 2, 4, { frozen: false });
  power.sp = power.spMax - 2;
  marked.marked = true;
  marked.sp = 1;
  const hold = () => Object.assign(car, { x: 2, y: 4, vx: 0, vy: 0 });
  const log = run(sim, 5, hold);
  const mended = only(log, "unit-mended");
  assert.deepEqual(mended.map((e) => e.enemy), [power.id, power.id]);
  assert.ok(mended[1].at - mended[0].at >= SPECIALISTS.mender.interval - 1e-6);
  assert.equal(power.sp, power.spMax);
  assert.equal(marked.sp, 1);
});

test("a ram arms beside the player, bursts after its fuse and gives no score; a player who drives off is spared", () => {
  const near = field([{ unit: "ram" }]);
  const ram = put(near, "ram", PLAYER[0] + 3, PLAYER[1], { frozen: false });
  const before = near.state.player.sp;
  const log = run(near, SPECIALISTS.ram.fuse + 0.1);
  const armed = only(log, "ram-armed");
  assert.equal(armed.length, 1);
  assert.equal(armed[0].enemy, ram.id);
  const blast = only(log, "ram-blast");
  assert.equal(blast.length, 1);
  assert.ok(Math.abs(blast[0].at - armed[0].at - SPECIALISTS.ram.fuse) <= 2 * SIM.dt);
  assert.ok(near.state.player.sp < before && near.state.player.sp >= before - SPECIALISTS.ram.damage, "one blast never kills a full-strength tank");
  assert.ok(!near.state.enemies.includes(ram));
  assert.equal(near.state.score, 0);

  const away = field([{ unit: "ram" }]);
  put(away, "ram", PLAYER[0] + 3, PLAYER[1], { frozen: false });
  run(away, 0.05);
  Object.assign(away.state.player, { x: PLAYER[0] - 6 });
  const full = away.state.player.sp;
  run(away, SPECIALISTS.ram.fuse + 0.1);
  assert.equal(away.state.player.sp, full);
});

test("a ram shot down among its own side takes them with it, for the player's score", () => {
  const sim = field([{ unit: "ram" }, { unit: "ram" }, { unit: "basic" }]);
  const [a, b] = sim.state.enemies.filter((t) => t.unit === "ram");
  const at = [PLAYER[0] + 7, PLAYER[1]];
  Object.assign(a, { x: at[0], y: at[1], vx: 0, vy: 0, frozen: true });
  Object.assign(b, { x: at[0] + 2.4, y: at[1], vx: 0, vy: 0, frozen: true });
  put(sim, "basic", at[0] + 4.8, at[1]);
  const log = [];
  for (let k = 0; k < 120 && only(log, "ram-blast").length === 0; k += 1) log.push(...stepArenaSlice(sim, { move: { x: 0, y: 0 }, aim: { x: 127, y: 0 }, fire: true }));
  assert.deepEqual(only(log, "ram-blast").map((e) => e.owner), [sim.state.player.id, sim.state.player.id], "one blast sets off the next");
  assert.equal(sim.state.tally.kills.ram, 2);
  assert.ok(sim.state.score >= 2 * enemyScore("ram"));
  assert.ok(only(log, "style-kill").some((e) => e.kind === "chain"));
});

test("a shield car or a mender with nobody to serve fights like a hunter, so it never stalls a stage", () => {
  for (const unit of ["aegis", "mender"]) {
    const sim = field([{ unit }]);
    put(sim, unit, PLAYER[0] + 9, PLAYER[1], { frozen: false });
    const log = run(sim, 8);
    assert.ok(only(log, "shot-fired").some((e) => e.source === "enemy"), `${unit} opens fire`);
  }
});

test("the easy pace gives a longer fuse and slower wards", () => {
  const sim = field([{ unit: "ram" }], { difficulty: "easy" });
  put(sim, "ram", PLAYER[0] + 3, PLAYER[1], { frozen: false });
  const [armed] = only(run(sim, 0.1), "ram-armed");
  assert.ok(Math.abs(armed.duration - SPECIALISTS.ram.fuse * DIFFICULTY.levels.easy.glint) < 1e-9);
});

test("a stage full of specialists is deterministic, survives a save in mid-fight and always ends", () => {
  const units = ["basic", "aegis", "power", "mender", "ram", "basic", "ram", "aegis", "mender", "fast", "ram", "mortar", "aegis", "basic", "mender"].map((unit) => ({ unit }));
  const stage = { ...PROVING_STAGE, id: "specialist-stage", phases: [{ objective: { kind: "defend" }, cap: 6, beats: [{ id: "all", gates: ["north", "west", "east"], trigger: { at: 0 }, units }] }] };
  const a = runArenaStage({ stage, bot: "hunter", seed: 5, seconds: 240 });
  assert.equal(a.hash, runArenaStage({ stage, bot: "hunter", seed: 5, seconds: 240 }).hash);
  for (let seed = 1; seed <= 6; seed += 1) assert.notEqual(runArenaStage({ stage, bot: "hunter", seed, seconds: 300 }).outcome, "timeout", `seed ${seed}`);

  const live = createArenaSlice(stage, { seed: 5 });
  const bot = createStageBot("hunter");
  for (let k = 0; k < 900; k += 1) stepArenaSlice(live, bot(live));
  const wire = JSON.parse(JSON.stringify(captureArenaSnapshot(live)));
  const back = hydrateArenaSnapshot(wire, { stages: [stage] });
  assert.equal(arenaHash(back), arenaHash(live));
  for (let k = 0; k < 300; k += 1) {
    stepArenaSlice(live, IDLE);
    stepArenaSlice(back, IDLE);
  }
  assert.equal(arenaHash(back), arenaHash(live));
});

test("every enemy unit the campaign can field has its own score", () => {
  for (const unit of Object.keys(UNITS).filter((u) => UNITS[u].roles.length > 0)) assert.ok(Object.hasOwn(STAKES.score, unit), unit);
});
