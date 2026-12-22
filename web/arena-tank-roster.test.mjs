import assert from "node:assert/strict";
import test from "node:test";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { LANE_STAGE } from "../slice/fixtures/lane-stage.mjs";
import { ARENA_VIEW, LANES, TRAIN } from "../slice/tuning.mjs";
import { poolBudget, stageRoster } from "./arena/tank-roster.mjs";
import { unitOf } from "./arena/sides.mjs";
import { BOSS_VIEW_KINDS, OBJECTIVE_VIEW_KINDS, TANK_VIEW_KINDS } from "./arena/tank-view.mjs";

const VIEW_KINDS = [...TANK_VIEW_KINDS, ...OBJECTIVE_VIEW_KINDS, ...BOSS_VIEW_KINDS];

test("a stage's roster names every unit it can send and fits the tank stock", () => {
  for (const { number, stage: encounter } of ARENA_REGISTRY) {
    const roster = stageRoster(encounter);
    const units = encounter.phases.flatMap((phase) => (phase.beats ?? []).flatMap((beat) => beat.units.map(({ unit }) => unit)));
    for (const kind of new Set(units)) assert.ok(roster[kind] > 0, `stage ${number} ${kind}`);
    for (const kind of Object.keys(roster)) assert.ok(VIEW_KINDS.includes(unitOf(kind)), `stage ${number} ${kind} has a view`);
    const count = Object.values(roster).reduce((sum, n) => sum + n, 0);
    assert.ok(count <= (poolBudget(encounter).stock ?? ARENA_VIEW.budget.tankStock), `stage ${number} prepares ${count}`);
  }
});

test("a roster counts the busiest two beats in a row plus room for wrecks, and never more than the stage sends", () => {
  const beat = (...units) => ({ units: units.map((unit) => ({ unit })) });
  const stage = { phases: [{ beats: [beat("basic", "basic"), beat("basic", "basic"), beat("fast")], objective: { boss: "warden" } }], events: ["hauler"] };
  assert.deepEqual(stageRoster(stage), { fast: 1, warden: 1, hauler: 1, basic: 4 });
  assert.equal(stageRoster({ phases: [{ beats: Array.from({ length: 6 }, () => beat("basic")) }] }).basic, 3);
  assert.equal(stageRoster({ phases: [] }, ["strongpoint", "strongpoint"]).strongpoint, 2);
});

test("a push stage prepares both sides' troops, and every other stage keeps the shared tank budget, with a seat more for each car of the train", () => {
  const train = ({ objective }) => objective.boss === "train";
  for (const { stage } of ARENA_REGISTRY) if (!stage.allies && !stage.phases.some(({ objective }) => ["push", "rescue", "intercept"].includes(objective.kind))) assert.deepEqual(poolBudget(stage), stage.phases.some(train) ? { size: ARENA_VIEW.budget.tanks + TRAIN.cars.length } : {});
  const roster = stageRoster(LANE_STAGE);
  for (const unit of ["basic", "power"]) {
    assert.ok(roster[unit] >= roster[`ally-${unit}`], unit);
    assert.ok(roster[`ally-${unit}`] >= 4 && roster[`ally-${unit}`] <= LANES.cap, unit);
  }
  const budget = poolBudget(LANE_STAGE);
  const count = Object.values(roster).reduce((sum, n) => sum + n, 0);
  assert.equal(budget.slim, true);
  assert.equal(budget.size, ARENA_VIEW.budget.tanks + 2 * LANES.cap);
  assert.ok(budget.stock > count, `${budget.stock} views for ${count} prepared`);
  const squad = { phases: [{ beats: [], objective: { kind: "assault" } }], allies: [{ unit: "power" }, { unit: "power" }] };
  assert.equal(stageRoster(squad)["ally-power"], 2);
  assert.equal(poolBudget(squad).size, ARENA_VIEW.budget.tanks + 2);
});
