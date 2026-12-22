import assert from "node:assert/strict";
import test from "node:test";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { ARENA_VIEW } from "../slice/tuning.mjs";
import { stageRoster } from "./arena/tank-roster.mjs";
import { BOSS_VIEW_KINDS, OBJECTIVE_VIEW_KINDS, TANK_VIEW_KINDS } from "./arena/tank-view.mjs";

const VIEW_KINDS = [...TANK_VIEW_KINDS, ...OBJECTIVE_VIEW_KINDS, ...BOSS_VIEW_KINDS];

test("a stage's roster names every unit it can send and fits the tank stock", () => {
  for (const { number, stage: encounter } of ARENA_REGISTRY) {
    const roster = stageRoster(encounter);
    const units = encounter.phases.flatMap((phase) => (phase.beats ?? []).flatMap((beat) => beat.units.map(({ unit }) => unit)));
    for (const kind of new Set(units)) assert.ok(roster[kind] > 0, `stage ${number} ${kind}`);
    for (const kind of Object.keys(roster)) assert.ok(VIEW_KINDS.includes(kind), `stage ${number} ${kind} has a view`);
    const count = Object.values(roster).reduce((sum, n) => sum + n, 0);
    assert.ok(count <= ARENA_VIEW.budget.tankStock, `stage ${number} prepares ${count}`);
  }
});

test("a roster counts the busiest two beats in a row plus room for wrecks, and never more than the stage sends", () => {
  const beat = (...units) => ({ units: units.map((unit) => ({ unit })) });
  const stage = { phases: [{ beats: [beat("basic", "basic"), beat("basic", "basic"), beat("fast")], objective: { boss: "warden" } }], events: ["hauler"] };
  assert.deepEqual(stageRoster(stage), { fast: 1, warden: 1, hauler: 1, basic: 4 });
  assert.equal(stageRoster({ phases: [{ beats: Array.from({ length: 6 }, () => beat("basic")) }] }).basic, 3);
  assert.equal(stageRoster({ phases: [] }, ["strongpoint", "strongpoint"]).strongpoint, 2);
});
