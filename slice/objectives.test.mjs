import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "./arena/compile.mjs";
import { arena, gate, polygon } from "./arena/spec.mjs";
import { armTank, createBallistics, createShellState, fireShell, stepShells } from "./ballistics.mjs";
import { createTank, createWorld } from "./kinematics.mjs";
import { createBeacon, createObjective, hitWarned, huntEscaping, markTarget, stepObjective, warnBeacon } from "./objectives.mjs";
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
  const warnings = log.filter((e) => e.type === "eagle-threatened");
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
  assert.equal(log.filter((e) => e.type === "eagle-threatened").length, 0);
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
  assert.equal(events.filter((e) => e.type === "eagle-threatened").length, 1);
  const warning = events.find((e) => e.type === "eagle-threatened");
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
  assert.throws(() => createObjective(w.compiled, { kind: "escort" }), /unknown objective/);
  assert.throws(() => createObjective(w.compiled, { kind: "hunt", escape: { gate: "south", after: 1 } }), /unknown gate/);
});
