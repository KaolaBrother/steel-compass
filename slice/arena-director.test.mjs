import assert from "node:assert/strict";
import test from "node:test";

import { createDirector, phaseCap, phaseSpent, stageRoster, startPhase, stepDirector, validateStage } from "./ai/director.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { STAGE_04_ENCOUNTER } from "./arenas/stage-04.mjs";
import { TEN_STAGES } from "./fixtures/ten-stages.mjs";
import { compiledArena, createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { ARENA_SIM, formatArenaStageSweep, runArenaStageSweep } from "./sim-harness.mjs";
import { DIRECTOR, SIM } from "./tuning.mjs";

const DT = SIM.dt;

function stage(phases) {
  return { id: "test", level: 1, phases };
}

function unitList(n, unit = "basic") {
  return Array.from({ length: n }, () => ({ unit }));
}

function drive(st, { seconds, kill = () => false, progress = () => 0, blocked = () => false, span = 1 }) {
  const d = createDirector();
  startPhase(d, st, 0, 0);
  const alive = [];
  const log = [];
  const samples = [];
  let id = 0;
  for (let k = 0; k < Math.round(seconds / DT); k += 1) {
    const time = k * DT;
    const events = [];
    const view = { time, dt: DT, active: alive.length, progress: progress(time), span, random: () => 0, place: (entry) => (blocked(time, entry) ? null : [0, 0]) };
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

test("the proving stage is a valid two-phase stage with its training roster", () => {
  const { roster, marked, problems } = validateStage(PROVING_STAGE, compiledArena(PROVING_STAGE.arena));
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1], `roster ${roster}`);
  assert.equal(roster, stageRoster(PROVING_STAGE));
  assert.equal(marked, 1);
  assert.equal(PROVING_STAGE.phases.length, 2);
  assert.deepEqual(PROVING_STAGE.phases.map((p) => p.objective.kind), ["defend", "hunt"]);
});

test("the campaign fields three to six enemies at once, four at least on the ten first stages, and fewer than half of them are basic tanks", () => {
  const ten = TEN_STAGES.map(({ stage }) => stage);
  assert.deepEqual(ten.map(stageRoster), [36, 42, 42, 33, 45, 37, 33, 56, 42, 42]);
  assert.deepEqual(ten.map((stage) => stage.phases.map(phaseCap)), [
    [4, 4], [4, 5], [5, 5], [4, 5], [5, 4], [5, 5], [6, 5], [5, 6], [6, 6], [5, 6, 6],
  ]);
  for (const stage of ten) {
    const full = stage.level === 1 ? 4 : stage.level <= 6 ? 5 : 6;
    const caps = stage.phases.map(phaseCap);
    assert.equal(Math.max(...caps), full, `${stage.id}: its fullest phase fields four on stage 1, five up to stage 6 and six from stage 7`);
    assert.ok(caps.every((cap) => cap >= Math.max(4, full - 1)), `${stage.id}: its other phases field at most one fewer`);
  }
  const campaign = ARENA_REGISTRY.map(({ stage }) => stage);
  for (const stage of campaign) for (const cap of stage.phases.map(phaseCap)) assert.ok(cap >= 3 && cap <= 6, `${stage.id}: a phase fields ${cap}`);
  const units = campaign.flatMap((stage) => stage.phases.flatMap((phase) => phase.beats.flatMap((beat) => beat.units.map((u) => u.unit))));
  assert.ok(units.filter((unit) => unit === "basic").length < units.length / 2);
  for (const unit of ["mortar", "rail", "sapper", "aegis", "ram", "mender"]) assert.ok(units.filter((u) => u === unit).length >= 8, unit);
});

test("a beat arrives in squads of three through one gate, and a squad waits until two of it fit", () => {
  const st = stage([{ objective: { kind: "defend" }, cap: 5, beats: [{ id: "all", gates: ["north", "west"], trigger: { at: 0 }, units: unitList(8) }] }]);
  const d = createDirector();
  startPhase(d, st, 0, 0);
  const draws = [0, 0.6, 0];
  const arrived = [];
  let active = 0;
  for (let k = 0; k < Math.round(20 / DT); k += 1) {
    const time = k * DT;
    if (Math.abs(time - 10) < DT / 2) active = 3;
    for (const { entry } of stepDirector(d, st, { time, dt: DT, active, progress: 0, span: 1, random: () => draws.shift(), place: () => [0, 0] }, [])) {
      active += 1;
      arrived.push({ time, gate: entry.gate, mates: entry.mates });
    }
  }
  assert.deepEqual(arrived.map((a) => a.mates), [3, 0, 0, 3, 0, 0, 2, 0].slice(0, arrived.length));
  assert.deepEqual(arrived.slice(0, 6).map((a) => a.gate), ["north", "north", "north", "west", "west", "west"]);
  const gap = (k) => arrived[k].time - arrived[k - 1].time;
  for (const k of [1, 2, 4]) assert.ok(Math.abs(gap(k) - DIRECTOR.squad.gap) <= DT + 1e-9, `mate ${k} follows after ${gap(k)} s`);
  assert.ok(gap(3) >= DIRECTOR.interval - DT, "the next squad keeps its distance");
  assert.ok(arrived[5].time >= 10, "the third of the squad waits outside a full field");
  assert.equal(arrived.length, 6, "with four and five on the field no new squad starts");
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

test("a boss phase needs a hunt and an arena that declares its boss gate", () => {
  const arena = compiledArena(STAGE_04_ENCOUNTER.arena);
  assert.deepEqual(validateStage(STAGE_04_ENCOUNTER, arena).problems, []);
  const gateless = { ...STAGE_04_ENCOUNTER, arena: { ...STAGE_04_ENCOUNTER.arena, boss: undefined } };
  assert.ok(validateStage(gateless, arena).problems.some((p) => p.includes("without a hunt and the arena's boss gate")));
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
    if (prev && prev.active > 0) assert.ok(spawnsAt[k] - spawnsAt[k - 1] >= DIRECTOR.squad.gap - 1e-6, "a field with units on it keeps the squad gap");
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

function pacedStage(kind) {
  return stage([
    {
      objective: kind === "hold" ? { kind, zones: [{ name: "z", at: [0, 0], radius: 3, seconds: 24 }] } : { kind },
      cap: 5,
      beats: [
        { id: "open", gates: ["north"], trigger: { at: 0 }, units: unitList(6) },
        { id: "mid", gates: ["north"], trigger: { progress: 0.35 }, units: unitList(6) },
        { id: "late", gates: ["north"], trigger: { progress: 0.7 }, units: unitList(6) },
      ],
    },
  ]);
}

function arrivals(samples) {
  const at = [];
  for (let k = 1; k < samples.length; k += 1) if (samples[k].queue < samples[k - 1].queue || samples[k].active > samples[k - 1].active) at.push(samples[k].time);
  return at;
}

test("a hold or escort phase releases its roster along the progress bar, so instant kills never empty it halfway", () => {
  const span = 24;
  const progress = (time) => Math.min(1, time / span);
  for (const kind of ["hold", "escort"]) {
    const { d, samples } = drive(pacedStage(kind), { seconds: span, span, kill: (u, time) => time - u.at >= 0.2, progress });
    const at = arrivals(samples);
    assert.equal(d.spawned, 18, `${kind}: the whole roster arrives before the bar fills`);
    const byHalf = at.filter((t) => progress(t) < 0.5).length;
    assert.ok(byHalf <= 12, `${kind}: ${byHalf} of 18 spawned before half the bar`);
    assert.ok(progress(at.at(-1)) >= 0.75, `${kind}: the last unit arrives at progress ${progress(at.at(-1))}`);
    const gaps = at.slice(1).map((t, k) => t - at[k]);
    assert.ok(Math.max(...gaps) <= (span * DIRECTOR.paced.end * DIRECTOR.squad.size) / 13 + DT, `${kind}: the longest wait between arrivals is ${Math.max(...gaps)} s`);
  }
});

test("a stalled progress bar lets time release one squad ahead of it, and defend, breach and hunt phases are not paced", () => {
  const span = 24;
  const kill = (u, time) => time - u.at >= 0.2;
  const { size } = DIRECTOR.squad;
  assert.equal(DIRECTOR.paced.ahead, size);
  assert.equal(drive(pacedStage("hold"), { seconds: 2, span, kill }).d.spawned, 2 * size, "two squads arrive at once");
  assert.equal(drive(pacedStage("hold"), { seconds: span * DIRECTOR.paced.slack, span, kill }).d.spawned, 3 * size, "a bar stuck at zero holds the rest back");
  assert.equal(drive(pacedStage("escort"), { seconds: span * DIRECTOR.paced.slack, span, kill, progress: () => 0.5 }).d.spawned, 5 * size);
  for (const kind of ["defend", "breach", "hunt"]) assert.equal(drive(pacedStage(kind), { seconds: 10, span, kill }).d.spawned, 18, `${kind} is not paced`);
});

function fastRun(st, phase) {
  const sim = createArenaSlice(st, { seed: 1, phase });
  sim.state.player.invincible = Infinity;
  const born = new Map();
  const spawns = [];
  const kind = st.phases[phase].objective.kind;
  while (sim.state.outcome === null && sim.state.phase === phase && sim.state.objective.kind === kind && sim.state.objective.status === "active") {
    const o = sim.state.objective;
    if (kind === "hold") Object.assign(sim.state.player, { x: o.zones[o.index].at[0], y: o.zones[o.index].at[1], vx: 0, vy: 0 });
    for (const e of stepArenaSlice(sim, { move: { x: 0, y: 0 } })) if (e.type === "enemy-spawned" && e.unit !== "hauler" && e.unit !== "wasp") spawns.push(sim.state.objective.progress);
    for (const t of sim.state.enemies) if (!born.has(t.id)) born.set(t.id, sim.state.time);
    const dead = new Set(sim.state.enemies.filter((t) => sim.state.time - born.get(t.id) >= 0.5).map((t) => t.id));
    sim.state.enemies = sim.state.enemies.filter((t) => !dead.has(t.id));
    sim.state.brains = sim.state.brains.filter((b) => !dead.has(b.id));
  }
  return spawns;
}

test("every campaign hold and escort phase keeps sending enemies across its progress bar when the player kills them at once", () => {
  const runs = [];
  for (const { stage: st } of ARENA_REGISTRY) {
    st.phases.forEach((phase, index) => {
      if (phase.objective.kind === "hold" || phase.objective.kind === "escort") runs.push({ name: `${st.id} P${index + 1} ${phase.objective.kind}`, st, index, roster: phase.beats.reduce((n, b) => n + b.units.length, 0) });
    });
  }
  for (const name of ["stage-02 P1 escort", "stage-02 P2 hold", "stage-04 P1 hold", "stage-05 P2 hold", "stage-06 P1 escort", "stage-08 P1 hold", "stage-09 P1 escort"]) assert.ok(runs.some((r) => r.name === name), name);
  for (const { name, st, index, roster } of runs) {
    const spawns = fastRun(st, index);
    assert.equal(spawns.length, roster, `${name}: the whole roster arrives`);
    const late = spawns.filter((p) => p >= 0.5).length;
    assert.ok(late >= roster / 4, `${name}: only ${late} of ${roster} arrive in the second half of the bar`);
    assert.ok(spawns.at(-1) >= 0.75, `${name}: the last arrival is at progress ${spawns.at(-1)}`);
  }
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
