import assert from "node:assert/strict";
import test from "node:test";

import { createDirector, phaseCap, phaseSpent, stageRoster, startPhase, stepDirector, validateStage } from "./ai/director.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { compiledArena } from "./arena-slice.mjs";
import { ARENA_SIM, formatArenaStageSweep, runArenaStageSweep } from "./sim-harness.mjs";
import { DIRECTOR, SIM } from "./tuning.mjs";

const DT = SIM.dt;

function stage(phases) {
  return { id: "test", level: 1, phases };
}

function unitList(n, unit = "basic") {
  return Array.from({ length: n }, () => ({ unit }));
}

function drive(st, { seconds, kill = () => false, progress = () => 0, blocked = () => false }) {
  const d = createDirector();
  startPhase(d, st, 0, 0);
  const alive = [];
  const log = [];
  const samples = [];
  let id = 0;
  for (let k = 0; k < Math.round(seconds / DT); k += 1) {
    const time = k * DT;
    const events = [];
    const view = { time, dt: DT, active: alive.length, progress: progress(time), place: (entry) => (blocked(time, entry) ? null : [0, 0]) };
    for (const { entry } of stepDirector(d, st, view, events)) {
      id += 1;
      alive.push({ id, entry, at: time });
    }
    samples.push({ time, active: alive.length, queue: d.queue.length, cap: d.cap });
    for (const e of events) log.push(e);
    for (let i = alive.length - 1; i >= 0; i -= 1) if (kill(alive[i], time)) alive.splice(i, 1);
  }
  return { d, log, samples, alive };
}

test("the proving stage is a valid two-phase stage with a 15–22 roster", () => {
  const { roster, marked, problems } = validateStage(PROVING_STAGE, compiledArena(PROVING_STAGE.arena));
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1], `roster ${roster}`);
  assert.equal(roster, stageRoster(PROVING_STAGE));
  assert.equal(marked, 1);
  assert.equal(PROVING_STAGE.phases.length, 2);
  assert.deepEqual(PROVING_STAGE.phases.map((p) => p.objective.kind), ["defend", "hunt"]);
});

test("stage validation names a bad roster, gate, role, mark and trigger", () => {
  const arena = compiledArena(PROVING_STAGE.arena);
  const bad = stage([
    { objective: { kind: "defend" }, beats: [{ id: "a", gates: ["south"], units: [{ unit: "basic", role: "pilot", mark: true }] }] },
    { objective: { kind: "hunt" }, beats: [{ id: "b", gates: ["north"], units: [{ unit: "player" }] }] },
  ]);
  const { problems } = validateStage(bad, arena);
  assert.ok(problems.some((p) => p.includes("roster 2")));
  assert.ok(problems.some((p) => p.includes("unknown gate south")));
  assert.ok(problems.some((p) => p.includes("unknown role pilot")));
  assert.ok(problems.some((p) => p.includes("unit player without a role")));
  assert.ok(problems.some((p) => p.includes("hunt phase 1 marks 0")));
  assert.ok(problems.some((p) => p.includes("phase 0 marks a unit but is not a hunt")));
  assert.throws(() => validateStage(stage([{ objective: { kind: "defend" }, beats: [{ id: "c", gates: ["north"], trigger: { soon: 1 }, units: unitList(15) }] }]), arena), /one trigger/);
});

test("a hunt phase marks one unit, or a pair of twins", () => {
  const arena = compiledArena(PROVING_STAGE.arena);
  const hunt = (units) => stage([{ objective: { kind: "hunt" }, beats: [{ id: "h", gates: ["north"], units: [...units, ...unitList(15 - units.length)] }] }]);
  const twin = { unit: "armor", role: "twin", mark: true };
  assert.deepEqual(validateStage(hunt([twin, twin]), arena).problems, []);
  assert.ok(validateStage(hunt([twin, { unit: "armor", mark: true }]), arena).problems.some((p) => p.includes("a pair of twins")));
  assert.ok(validateStage(hunt([twin, twin, twin]), arena).problems.some((p) => p.includes("marks 3")));
});

test("the phase cap starts at three and rises with the phase", () => {
  assert.deepEqual([0, 1, 2, 5].map((i) => phaseCap({}, i)), [3, 5, 6, 6]);
  assert.equal(phaseCap({ cap: 4 }, 0), 4);
});

test("the active count never exceeds the cap, and an empty field brings a reinforcement at once", () => {
  const st = stage([{ objective: { kind: "defend" }, beats: [{ id: "all", gates: ["north"], trigger: { at: 0 }, units: unitList(15) }] }]);
  const { d, log, samples } = drive(st, { seconds: 120, kill: (u, time) => time - u.at >= 7 });
  assert.equal(d.spawned, 15);
  assert.ok(phaseSpent(d));
  assert.ok(samples.every((s) => s.active <= 3), "never above the cap");
  assert.ok(samples.some((s) => s.active === 3), "the cap is reached");
  for (let k = 1; k < samples.length; k += 1) {
    if (samples[k - 1].active === 0 && samples[k - 1].queue > 0) assert.ok(samples[k].active > 0, `the field refills in the next step (t=${samples[k].time})`);
  }
  const spawnsAt = [];
  for (let k = 1; k < samples.length; k += 1) if (samples[k].queue < samples[k - 1].queue) spawnsAt.push(samples[k].time);
  for (let k = 1; k < spawnsAt.length; k += 1) {
    const prev = samples.find((s) => s.time === spawnsAt[k] - DT);
    if (prev && prev.active > 0) assert.ok(spawnsAt[k] - spawnsAt[k - 1] >= DIRECTOR.interval - 1e-6, "a field with units on it keeps the interval");
  }
  assert.equal(log.filter((e) => e.type === "beat-started").length, 1);
});

test("beats fire on time, on units left and on objective progress", () => {
  const st = stage([
    {
      objective: { kind: "defend" },
      cap: 6,
      beats: [
        { id: "open", gates: ["north"], trigger: { at: 0 }, units: unitList(2) },
        { id: "timed", gates: ["north"], trigger: { at: 20 }, units: unitList(1) },
        { id: "thin", gates: ["north"], trigger: { left: 1 }, units: unitList(1) },
        { id: "late", gates: ["north"], trigger: { progress: 0.5 }, units: unitList(1) },
      ],
    },
  ]);
  const { log } = drive(st, { seconds: 40, kill: (u, time) => u.entry.beat === 0 && u.id === 1 && time >= 10, progress: (time) => (time >= 30 ? 0.5 : 0) });
  const started = log.filter((e) => e.type === "beat-started").map((e) => [e.beat, Math.round(e.at * 10) / 10]);
  assert.deepEqual(started.map(([b]) => b), ["open", "thin", "timed", "late"]);
  assert.ok(started[1][1] >= 10 && started[1][1] < 10.1, `thin at ${started[1][1]}`);
  assert.equal(started[2][1], 20);
  assert.equal(started[3][1], 30);
});

test("an empty field with beats left fires the next beat at once, and a blocked gate retries", () => {
  const st = stage([
    {
      objective: { kind: "defend" },
      beats: [
        { id: "a", gates: ["north"], trigger: { at: 0 }, units: unitList(1) },
        { id: "b", gates: ["north"], trigger: { at: 90 }, units: unitList(1) },
      ],
    },
  ]);
  const { log, d } = drive(st, { seconds: 10, kill: (u, time) => time >= 2, blocked: (time) => time >= 2 && time < 3 });
  const b = log.find((e) => e.type === "beat-started" && e.beat === "b");
  assert.ok(b && b.at < 2.1, "beat b fires as soon as the field is empty, not at 90 s");
  const blockedEvents = log.filter((e) => e.type === "enemy-spawn-blocked");
  assert.ok(blockedEvents.length > 0);
  assert.equal(d.spawned, 2, "the blocked spawn lands once the gate clears");
});

test("the B3 sweep holds with the director spawning and units dying", () => {
  const seeds = 12;
  const table = runArenaStageSweep({ seeds, seconds: 60, seedBase: 1 });
  const text = formatArenaStageSweep(table);
  for (const r of table.rows) {
    assert.deepEqual(r.stalledSeeds, [], `${r.bot}: no enemy stalls past ${ARENA_SIM.stallLimit} s\n${text}`);
    assert.equal(r.outside, 0, `${r.bot}: no tank leaves the outline`);
    assert.deepEqual(r.overlapSeeds, [], `${r.bot}: no overlap\n${text}`);
    assert.equal(r.tokenOver, 0, `${r.bot}: the token cap holds`);
    assert.equal(r.glintOver, 0, `${r.bot}: every enemy shell follows its glint`);
    assert.equal(r.specialOver, 0, `${r.bot}: one wind-up at a time`);
    assert.equal(r.overCap, 0, `${r.bot}: the director keeps its cap`);
    assert.ok(r.refillMax <= 1, `${r.bot}: an empty field refills within a step`);
  }
  const hunter = table.rows.find((r) => r.bot === "hunter");
  assert.ok(hunter.spawned > seeds * 3, "the hunter's kills make the director refill");
});
