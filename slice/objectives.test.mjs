import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "./arena/compile.mjs";
import { arena, gate, polygon, polyline, wall } from "./arena/spec.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { armTank, createBallistics, createShellState, fireShell, stepShells } from "./ballistics.mjs";
import { createTank, createWorld } from "./kinematics.mjs";
import { createBeacon, createConvoy, createObjective, createStrongpoint, hitWarned, huntEscaping, markTarget, stepObjective, warnBeacon } from "./objectives.mjs";
import { startSpecialAttack } from "./special-attacks.mjs";
import { GUNS, OBJECTIVES, SHELL, SIM, UNITS } from "./tuning.mjs";

const DT = SIM.dt;

function yard() {
  const compiled = compileArena(
    arena({
      level: 1,
      name: "objective yard",
      biome: "courtyard",
      landmark: "test",
      tacticalIdea: "test",
      size: { w: 60, h: 44 },
      outline: polygon([[-30, -22], [30, -22], [30, 22], [-30, 22]]),
      markers: { start: [-20, -18], beacon: [0, -10], gates: [gate("north", [0, 18]), gate("west", [-26, 0])] },
    }),
  );
  const world = createWorld(compiled);
  return { compiled, world, ctx: createBallistics(compiled, world), shells: createShellState() };
}

function enemy(w, id, x, y, unit = "basic") {
  const t = armTank(createTank(w.world, { id, faction: "enemy", hull: UNITS[unit].hull, x, y, fx: 0, fy: -1 }), unit);
  return t;
}

function step(w, objective, beacon, tanks, view = {}) {
  const events = [];
  const at = (view.step ?? 0) * DT;
  stepShells(w.ctx, w.shells, [...tanks, beacon].filter(Boolean), events, { at });
  stepObjective(objective, { at, time: at, events: [...events], beacon, shells: w.shells.shells, tanks, spent: view.spent === true }, events);
  return events;
}

test("defend: every shell that reaches the beacon is announced first, and the beacon falls at zero SP", () => {
  const w = yard();
  const objective = createObjective(w.compiled, { kind: "defend" });
  const beacon = createBeacon(w.world, w.compiled.markers.beacon);
  assert.equal(beacon.sp, OBJECTIVES.beacon.sp);
  const shooter = enemy(w, 1, 0, 8);
  const log = [];
  let k = 0;
  let shots = 0;
  while (objective.status === "active" && k < 60 * 60) {
    if (k % 30 === 0) {
      fireShell(w.shells, shooter, log, { at: k * DT });
      shots += 1;
    }
    log.push(...step(w, objective, beacon, [shooter], { step: k }));
    k += 1;
  }
  assert.equal(objective.status, "lost");
  assert.equal(objective.cause, "beacon");
  assert.equal(beacon.sp, 0);
  const hits = log.filter((e) => e.type === "tank-hit" && e.target === beacon.id && e.damage > 0);
  assert.equal(hits.length, OBJECTIVES.beacon.sp / GUNS.light.damage);
  const warnings = log.filter((e) => e.type === "beacon-threatened");
  for (const hit of hits) {
    assert.ok(hitWarned(hit, warnings), `hit at ${hit.at} by shell ${hit.shell} was announced in an earlier step`);
    const warning = warnings.find((w) => w.shells.includes(hit.shell));
    const reach = OBJECTIVES.warning.lead + (OBJECTIVES.warning.margin + SHELL.radius) / GUNS.light.speed + DT;
    assert.ok(hit.at - warning.at <= reach + 1e-9, "and no earlier than the look-ahead");
  }
  const progress = log.filter((e) => e.type === "objective-progress" && e.status === "active");
  assert.equal(progress.length, hits.length);
  assert.ok(Math.abs(progress[0].progress - GUNS.light.damage / OBJECTIVES.beacon.sp) < 1e-9);
  assert.equal(progress.at(-1).progress, 1);
  assert.deepEqual(log.filter((e) => e.type === "objective-progress" && e.status !== "active").map((e) => [e.status, e.cause]), [["lost", "beacon"]]);
  assert.ok(shots >= hits.length);
});

test("defend: a shell flying past the beacon raises no warning, and spent waves win the phase", () => {
  const w = yard();
  const objective = createObjective(w.compiled, { kind: "defend" });
  const beacon = createBeacon(w.world, w.compiled.markers.beacon);
  const shooter = enemy(w, 1, 10, 8);
  const log = [];
  fireShell(w.shells, shooter, log, { at: 0 });
  for (let k = 0; k < 120; k += 1) log.push(...step(w, objective, beacon, [shooter], { step: k }));
  assert.equal(log.filter((e) => e.type === "beacon-threatened").length, 0);
  assert.equal(beacon.sp, beacon.spMax);
  const events = step(w, objective, beacon, [shooter], { step: 121, spent: true });
  assert.equal(objective.status, "won");
  assert.deepEqual(events.filter((e) => e.type === "objective-progress").map((e) => [e.status, e.cause]), [["won", "spent"]]);
});

test("defend: a mortar wind-up aimed at the beacon warns once for the whole wind-up", () => {
  const w = yard();
  const objective = createObjective(w.compiled, { kind: "defend" });
  const beacon = createBeacon(w.world, w.compiled.markers.beacon);
  const mortar = enemy(w, 2, 0, 4, "mortar");
  const events = [];
  assert.ok(startSpecialAttack([mortar, beacon], mortar, "mortar", { x: beacon.x + 1, y: beacon.y }, events, { at: 0 }));
  assert.equal(warnBeacon(objective, beacon, [], [mortar], events, 0), true);
  assert.equal(warnBeacon(objective, beacon, [], [mortar], events, DT), false);
  assert.equal(events.filter((e) => e.type === "beacon-threatened").length, 1);
  const warning = events.find((e) => e.type === "beacon-threatened");
  assert.equal(warning.source, "mortar");
  assert.deepEqual(warning.enemies, [mortar.id]);
  assert.equal(hitWarned({ at: 2, shell: null, owner: mortar.id }, [warning]), true);
  assert.equal(hitWarned({ at: 2, shell: null, owner: 9 }, [warning]), false);
});

test("hunt: destroying the marked target wins, and only the first mark counts", () => {
  const w = yard();
  const objective = createObjective(w.compiled, { kind: "hunt" });
  const target = enemy(w, 5, 0, 0, "power");
  const other = enemy(w, 6, 4, 0);
  assert.equal(markTarget(objective, target, 0), true);
  assert.equal(markTarget(objective, other, 0), false);
  assert.equal(objective.target, 5);
  target.sp -= 4;
  const hurt = [];
  stepObjective(objective, { at: 0, time: 0, events: [], tanks: [target, other], shells: [] }, hurt);
  assert.deepEqual(hurt.map((e) => [e.type, e.status, e.progress]), [["objective-progress", "active", 0.5]]);
  const kill = [{ type: "tank-destroyed", target: 6 }];
  stepObjective(objective, { at: 0, time: 0, events: kill, tanks: [target], shells: [] }, []);
  assert.equal(objective.status, "active", "another unit's death is not the hunt");
  const done = [];
  stepObjective(objective, { at: 1, time: 1, events: [{ type: "tank-destroyed", target: 5 }], tanks: [], shells: [] }, done);
  assert.equal(objective.status, "won");
  assert.equal(objective.cause, "destroyed");
  assert.equal(objective.progress, 1);
  assert.deepEqual(done.map((e) => [e.status, e.cause]), [["won", "destroyed"]]);
});

test("hunt: a pair of marks wins only when both are destroyed, and the marker follows the one left", () => {
  const w = yard();
  const objective = createObjective(w.compiled, { kind: "hunt", marks: 2 });
  const a = enemy(w, 5, 0, 0, "armor");
  const b = enemy(w, 6, 3, 0, "armor");
  const other = enemy(w, 7, 6, 0);
  assert.equal(markTarget(objective, a, 0), true);
  assert.equal(markTarget(objective, b, 0), true);
  assert.equal(markTarget(objective, other, 0), false);
  assert.deepEqual(objective.targets, [5, 6]);
  assert.equal(objective.target, 5);
  assert.equal(objective.spMax, a.spMax + b.spMax);
  stepObjective(objective, { at: 0, time: 0, events: [], tanks: [a, b, other], shells: [] }, []);
  assert.deepEqual(objective.markers, [[a.x, a.y], [b.x, b.y]]);
  a.sp = 0;
  const first = [];
  stepObjective(objective, { at: 1, time: 1, events: [{ type: "tank-destroyed", target: 5 }], tanks: [b, other], shells: [] }, first);
  assert.equal(objective.status, "active", "one twin down is not the hunt");
  assert.equal(objective.target, 6);
  assert.deepEqual(objective.markers, [[b.x, b.y]]);
  assert.equal(objective.progress, 0.5);
  const done = [];
  stepObjective(objective, { at: 2, time: 2, events: [{ type: "tank-destroyed", target: 6 }], tanks: [other], shells: [] }, done);
  assert.equal(objective.status, "won");
  assert.equal(objective.progress, 1);
});

test("hunt: the target escapes only after its time and only at its gate", () => {
  const w = yard();
  const objective = createObjective(w.compiled, { kind: "hunt", escape: { gate: "north", after: 10 } });
  assert.deepEqual(objective.escape.at, [0, 18]);
  const target = enemy(w, 5, 0, 17.5, "power");
  markTarget(objective, target, 2);
  assert.equal(huntEscaping(objective, 11.9), false);
  stepObjective(objective, { at: 5, time: 5, events: [], tanks: [target], shells: [] }, []);
  assert.equal(objective.status, "active", "at the gate too early is no escape");
  assert.equal(huntEscaping(objective, 12), true);
  target.x = 6;
  stepObjective(objective, { at: 12, time: 12, events: [], tanks: [target], shells: [] }, []);
  assert.equal(objective.status, "active", "away from the gate is no escape");
  target.x = 0;
  const events = [];
  stepObjective(objective, { at: 12.5, time: 12.5, events: [], tanks: [target], shells: [] }, events);
  assert.equal(objective.status, "lost");
  assert.equal(objective.cause, "escaped");
  assert.deepEqual(events.map((e) => [e.type, e.status, e.cause]), [["objective-progress", "lost", "escaped"]]);
  assert.throws(() => createObjective(w.compiled, { kind: "escort" }), /convoy path/);
  assert.throws(() => createObjective(w.compiled, { kind: "hunt", escape: { gate: "south", after: 1 } }), /unknown gate/);
});

function stepObj(w, objective, view = {}) {
  const events = [];
  const at = (view.step ?? 0) * DT;
  stepObjective(objective, {
    at,
    time: at,
    dt: DT,
    events: view.events ?? [],
    beacon: view.beacon ?? null,
    shells: view.shells ?? [],
    tanks: view.tanks ?? [],
    player: view.player ?? null,
    convoy: view.convoy ?? null,
    strongpoints: view.strongpoints ?? [],
    world: w.world,
    active: view.active ?? (() => true),
    spent: view.spent === true,
  }, events);
  return events;
}

function walled() {
  const compiled = compileArena(
    arena({
      level: 1,
      name: "walled yard",
      biome: "courtyard",
      landmark: "test",
      tacticalIdea: "test",
      size: { w: 60, h: 44 },
      outline: polygon([[-30, -22], [30, -22], [30, 22], [-30, 22]]),
      solids: [wall({ material: "masonry", height: "full", path: polyline([[0, -10], [0, 10]]) })],
      markers: { start: [-20, -18], gates: [gate("north", [0, 18])] },
    }),
  );
  const world = createWorld(compiled);
  return { compiled, world, ctx: createBallistics(compiled, world), shells: createShellState() };
}

function objectiveStage(objective) {
  const spec = arena({
    level: 2,
    name: "objective stage",
    biome: "courtyard",
    landmark: "test",
    tacticalIdea: "test",
    size: { w: 60, h: 44 },
    outline: polygon([[-30, -22], [30, -22], [30, 22], [-30, 22]]),
    markers: { start: [-20, -18], gates: [gate("north", [0, 18])] },
  });
  return { id: `objective-${objective.kind}`, arena: spec, level: 2, phases: [{ objective, cap: 2, beats: [] }] };
}

function killPlayer(sim) {
  const p = sim.state.player;
  p.invincible = 0;
  p.invincibleSource = null;
  p.sp = 1;
  const shooter = armTank(createTank(sim.ctx.world, { id: 99, faction: "enemy", hull: UNITS.basic.hull, x: p.x + 6, y: p.y, fx: -1, fy: 0 }), "basic");
  shooter.tx = -1;
  shooter.ty = 0;
  fireShell(sim.state.shells, shooter, [], { at: sim.state.time });
}

test("escort: the convoy follows the road to the end and wins", () => {
  const w = yard();
  const path = [[-20, 0], [20, 0]];
  const objective = createObjective(w.compiled, { kind: "escort", path });
  const convoy = createConvoy(w.world, path);
  assert.equal(convoy.sp, OBJECTIVES.escort.sp);
  const log = [];
  let k = 0;
  while (objective.status === "active" && k < 60 * 60) {
    log.push(...stepObj(w, objective, { convoy, tanks: [convoy], step: k }));
    k += 1;
  }
  assert.equal(objective.status, "won");
  assert.equal(objective.cause, "arrived");
  assert.equal(objective.progress, 1);
  assert.ok(Math.abs(convoy.x - 20) <= OBJECTIVES.escort.waypointReach + OBJECTIVES.escort.speed * DT + 1e-9);
  const causes = log.filter((e) => e.type === "objective-progress").map((e) => [e.status, e.cause]);
  assert.deepEqual(causes.at(-1), ["won", "arrived"]);
  assert.ok(log.every((e) => e.cause !== "blocked"), "a clear road never waits");
});

test("escort: the convoy waits while rubble or a tank blocks the road and resumes when clear", () => {
  const w = walled();
  const path = [[-16, 0], [16, 0]];
  const objective = createObjective(w.compiled, { kind: "escort", path });
  const convoy = createConvoy(w.world, path);
  const wallSolids = new Set(w.compiled.solids.map((s, i) => (s.material === "masonry" ? i : -1)).filter((i) => i >= 0));
  const active = (i) => !activeCleared.has(i);
  const activeCleared = new Set();
  const log = [];
  let k = 0;
  while (!objective.waiting && k < 60 * 60) {
    log.push(...stepObj(w, objective, { convoy, tanks: [convoy], step: k, active }));
    k += 1;
  }
  assert.equal(objective.waiting, true, "the wall's rubble blocks the road");
  assert.ok(convoy.x < 0 - 0.5, "stopped short of the wall");
  const holdX = convoy.x;
  for (let m = 0; m < 90; m += 1) stepObj(w, objective, { convoy, tanks: [convoy], step: k + m, active });
  assert.equal(convoy.x, holdX, "stays put while blocked");
  for (const i of wallSolids) activeCleared.add(i);
  log.push(...stepObj(w, objective, { convoy, tanks: [convoy], step: k + 90, active }));
  assert.equal(objective.waiting, false, "resumes once the rubble is cleared");
  const blocker = enemy(w, 7, convoy.x + OBJECTIVES.escort.lookAhead, 0);
  while (!objective.waiting && k < 60 * 60) {
    log.push(...stepObj(w, objective, { convoy, tanks: [convoy, blocker], step: k, active }));
    k += 1;
  }
  assert.equal(objective.waiting, true, "a tank in the road blocks it");
  blocker.x = 8;
  blocker.y = 6;
  while (objective.status === "active" && k < 60 * 60) {
    log.push(...stepObj(w, objective, { convoy, tanks: [convoy, blocker], step: k, active }));
    k += 1;
  }
  assert.equal(objective.status, "won");
  const waits = log.filter((e) => e.type === "objective-progress" && (e.cause === "blocked" || e.cause === "resumed"));
  assert.deepEqual(waits.map((e) => e.cause), ["blocked", "resumed", "blocked", "resumed"]);
});

test("escort: a convoy carried or pushed off its road is set back on it and still arrives", () => {
  const w = yard();
  const path = [[-20, 0], [0, 0], [0, 14]];
  const objective = createObjective(w.compiled, { kind: "escort", path });
  const convoy = createConvoy(w.world, path);
  const offRoad = (x, y) => Math.min(Math.hypot(x - Math.max(-20, Math.min(0, x)), y), Math.hypot(x, y - Math.max(0, Math.min(14, y))));
  let k = 0;
  while (objective.status === "active" && k < 60 * 60) {
    convoy.x += 0.4 * DT;
    convoy.y += 0.3 * DT;
    stepObj(w, objective, { convoy, tanks: [convoy], step: k });
    assert.ok(offRoad(convoy.x, convoy.y) <= OBJECTIVES.escort.waypointReach + 1e-9, `step ${k}: the convoy left its road at ${convoy.x}, ${convoy.y}`);
    k += 1;
  }
  assert.equal(objective.status, "won");
  assert.equal(objective.cause, "arrived");
});

test("escort: the stage is lost when the convoy is destroyed", () => {
  const w = yard();
  const path = [[-20, 0], [20, 0]];
  const objective = createObjective(w.compiled, { kind: "escort", path });
  const convoy = createConvoy(w.world, path);
  for (let k = 0; k < 30; k += 1) stepObj(w, objective, { convoy, tanks: [convoy], step: k });
  convoy.sp = 0;
  const events = stepObj(w, objective, { convoy, tanks: [convoy], step: 31 });
  assert.equal(objective.status, "lost");
  assert.equal(objective.cause, "convoy");
  assert.deepEqual(events.map((e) => [e.status, e.cause]), [["lost", "convoy"]]);
  assert.equal(convoy.hull, OBJECTIVES.escort.hull);
  assert.equal(convoy.faction, "player");
});

test("escort: a stage lost by lives ends the escort cleanly", () => {
  const stage = objectiveStage({ kind: "escort", path: [[-20, -14], [20, -14]] });
  const sim = createArenaSlice(stage, { seed: 5, lives: 1 });
  assert.equal(sim.state.convoy.unit, "convoy");
  killPlayer(sim);
  for (let k = 0; k < 90 && sim.state.outcome === null; k += 1) stepArenaSlice(sim, {});
  assert.equal(sim.state.outcome, "game-over");
  assert.equal(sim.state.cause, "lives");
  assert.equal(sim.state.objective.status, "active");
  assert.deepEqual(stepArenaSlice(sim, {}), []);
});

test("breach: strongpoints carry SP and an armour facing, and the phase wins when all are destroyed", () => {
  const w = yard();
  const objective = createObjective(w.compiled, {
    kind: "breach",
    points: [
      { name: "nest", at: [0, 0], facing: [0, -1], sp: 6 },
      { name: "winch", at: [10, 4], facing: [-1, 0], armor: "structure", sp: 4 },
    ],
  });
  const strongpoints = objective.points.map((pt, i) => createStrongpoint(w.world, pt, { id: 40 + i }));
  assert.equal(objective.spMax, 10);
  const rear = enemy(w, 60, 0, 6, "player");
  rear.faction = "player";
  const events = [];
  for (let k = 0; k < 4; k += 1) {
    rear.tx = 0;
    rear.ty = -1;
    fireShell(w.shells, rear, events, { at: k * DT });
  }
  for (let k = 0; k < 60; k += 1) {
    const at = (4 + k) * DT;
    const from = events.length;
    stepShells(w.ctx, w.shells, [rear, ...strongpoints], events, { at });
    events.push(...stepObj(w, objective, { strongpoints, tanks: [rear, ...strongpoints], events: events.slice(from), step: 4 + k }));
  }
  assert.equal(strongpoints[0].sp, 0, "rear shots destroy the facing bunker");
  assert.equal(objective.destroyed, 1);
  assert.equal(objective.status, "active", "one strongpoint left keeps the phase alive");
  strongpoints[1].sp = 0;
  const done = stepObj(w, objective, { strongpoints, tanks: strongpoints, events: [{ type: "tank-destroyed", target: strongpoints[1].id }], step: 70 });
  assert.equal(objective.status, "won");
  assert.equal(objective.cause, "destroyed");
  assert.equal(objective.progress, 1);
  assert.equal(done.at(-1).status, "won");
});

test("breach: frontal shells bounce off a facing strongpoint", () => {
  const w = yard();
  const objective = createObjective(w.compiled, { kind: "breach", points: [{ name: "nest", at: [0, 0], facing: [0, -1], sp: 6 }] });
  const s = createStrongpoint(w.world, objective.points[0], { id: 40 });
  const front = enemy(w, 61, 0, -6, "player");
  front.faction = "player";
  const events = [];
  for (let k = 0; k < 3; k += 1) {
    front.tx = 0;
    front.ty = 1;
    fireShell(w.shells, front, events, { at: k * DT });
  }
  for (let k = 0; k < 60 && s.sp > 0; k += 1) {
    const at = (3 + k) * DT;
    stepShells(w.ctx, w.shells, [front, s], events, { at });
  }
  const hits = events.filter((e) => e.type === "armour-hit" && e.target === s.id);
  assert.ok(hits.length >= 3, "frontal shells land");
  assert.ok(hits.every((e) => e.zone === "front" && e.multiplier === 0 && e.ricochet === true), "and bounce without damage");
  assert.equal(events.filter((e) => e.type === "tank-hit" && e.target === s.id && e.damage > 0).length, 0);
  assert.equal(s.sp, s.spMax);
});

test("breach: a stage lost by lives ends the breach cleanly", () => {
  const stage = objectiveStage({ kind: "breach", points: [{ name: "nest", at: [8, 8], facing: [-1, -1] }] });
  const sim = createArenaSlice(stage, { seed: 7, lives: 1 });
  assert.equal(sim.state.strongpoints.length, 1);
  assert.equal(sim.state.strongpoints[0].unit, "strongpoint");
  killPlayer(sim);
  for (let k = 0; k < 90 && sim.state.outcome === null; k += 1) stepArenaSlice(sim, {});
  assert.equal(sim.state.outcome, "game-over");
  assert.equal(sim.state.cause, "lives");
  assert.equal(sim.state.objective.status, "active");
  assert.deepEqual(stepArenaSlice(sim, {}), []);
});

test("hold: the meter rises while the player holds the zone and chained zones win in order", () => {
  const w = yard();
  const objective = createObjective(w.compiled, {
    kind: "hold",
    zones: [
      { name: "yard", at: [0, 0], radius: 3, seconds: 0.6 },
      { name: "annex", at: [10, 0], radius: 3, seconds: 0.6 },
    ],
  });
  const player = enemy(w, 1, 0, 0, "player");
  player.faction = "player";
  const log = [];
  for (let k = 0; k < 45 && objective.index === 0; k += 1) {
    log.push(...stepObj(w, objective, { player, tanks: [player], step: k }));
  }
  assert.equal(objective.index, 1, "the first zone is captured");
  assert.ok(Math.abs(objective.zones[0].fill - 0.6) < 1e-9);
  assert.deepEqual(log.filter((e) => e.cause === "captured").map((e) => e.zone), ["yard"]);
  const enemyIn = enemy(w, 2, 10, 0);
  const fillAt = () => objective.zones[1].fill;
  stepObj(w, objective, { player, tanks: [player, enemyIn], step: 45 });
  player.x = 10;
  for (let k = 0; k < 45; k += 1) stepObj(w, objective, { player, tanks: [player, enemyIn], step: 46 + k });
  assert.equal(fillAt(), 0, "a contested zone does not fill");
  assert.equal(objective.contested, true);
  enemyIn.x = 30;
  for (let k = 0; k < 45 && objective.status === "active"; k += 1) {
    log.push(...stepObj(w, objective, { player, tanks: [player, enemyIn], step: 100 + k }));
  }
  assert.equal(objective.status, "won");
  assert.equal(objective.cause, "captured");
  assert.equal(objective.progress, 1);
});

test("hold: leaving the zone pauses the meter without losing progress", () => {
  const w = yard();
  const objective = createObjective(w.compiled, { kind: "hold", zones: [{ name: "yard", at: [0, 0], radius: 3, seconds: 1 }] });
  const player = enemy(w, 1, 0, 0, "player");
  player.faction = "player";
  for (let k = 0; k < 30; k += 1) stepObj(w, objective, { player, tanks: [player], step: k });
  const filled = objective.zones[0].fill;
  assert.ok(filled > 0);
  player.x = 10;
  for (let k = 0; k < 45; k += 1) stepObj(w, objective, { player, tanks: [player], step: 30 + k });
  assert.equal(objective.zones[0].fill, filled, "the meter holds while empty");
  player.x = 0;
  for (let k = 0; k < 45 && objective.status === "active"; k += 1) stepObj(w, objective, { player, tanks: [player], step: 90 + k });
  assert.equal(objective.status, "won");
});

test("hold: a stage lost by lives ends the hold cleanly", () => {
  const stage = objectiveStage({ kind: "hold", zones: [{ name: "yard", at: [-20, -18], radius: 3, seconds: 2 }] });
  const sim = createArenaSlice(stage, { seed: 9, lives: 1 });
  killPlayer(sim);
  for (let k = 0; k < 90 && sim.state.outcome === null; k += 1) stepArenaSlice(sim, {});
  assert.equal(sim.state.outcome, "game-over");
  assert.equal(sim.state.cause, "lives");
  assert.equal(sim.state.objective.status, "active");
  assert.deepEqual(stepArenaSlice(sim, {}), []);
});
