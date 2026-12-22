import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "../slice/arena/compile.mjs";
import { RAIL_YARD } from "../slice/arenas/rail-yard.mjs";
import { SIM } from "../slice/tuning.mjs";
import { createWorldProps, createWorldPropsState, stepWorldProps } from "../slice/world-props.mjs";
import { cueForEvent } from "./audio.mjs";
import { FREIGHT_LOOK, freightBody } from "./arena/freight-models.mjs";
import { ARENA_HINTS } from "./arena/teaching.mjs";
import { createToyViews, toyMaterial } from "./arena/toys.mjs";

const arena = compileArena(RAIL_YARD);
const trains = arena.props.filter((p) => p.kind === "freight");

function setup() {
  const ctx = createWorldProps(arena);
  const state = createWorldPropsState(ctx);
  const view = createToyViews(arena);
  const tick = () => {
    stepWorldProps(ctx, state, [], { shells: [] }, []);
    view.sync(state.props, state.step * SIM.dt);
  };
  return { state, view, tick };
}

test("each live track has one train mesh and one mesh of signals, and the rails join the fixtures", () => {
  const { view } = setup();
  assert.equal(view.toys.filter((t) => t.prop.kind === "freight").length, trains.length);
  assert.equal(view.meshes.filter((m) => m.name.endsWith(":signals")).length, trains.length);
  assert.equal(new Set(view.meshes).size, view.toys.length + trains.length + 1);
  const xs = [...view.fixtures.geometry.getAttribute("position").array].filter((_, i) => i % 3 === 0);
  assert.ok(Math.min(...xs) < -RAIL_YARD.size.w / 2 - 30, "the rails run on beyond the wall");
});

test("a train waits out of sight, its signals blink before it comes, and its nose keeps to the simulation's", () => {
  const { state, view, tick } = setup();
  const q = trains.reduce((a, b) => (a.first < b.first ? a : b));
  const toy = view.toys.find((t) => t.prop.id === q.id);
  const signals = view.meshes.find((m) => m.name === `arena:toy:${q.id}:signals`);
  const lit = new Set();
  tick();
  assert.equal(toy.mesh.position.y, FREIGHT_LOOK.parked);
  while (state.props[q.id].state !== "passing") {
    tick();
    if (state.props[q.id].state === "warning") lit.add(signals.material);
  }
  assert.ok(lit.size === 2 && lit.has(toyMaterial("toy")) && lit.has(toyMaterial("signal")));
  for (let k = 0; k < 120; k += 1) tick();
  const run = (state.step * SIM.dt - state.props[q.id].next) * q.speed;
  assert.ok(Math.abs(toy.mesh.position.x - (q.line.ax + q.line.ux * run)) < 1e-9);
  assert.equal(toy.mesh.position.y, 0);
  assert.equal(signals.material, toyMaterial("signal"));
  while (state.props[q.id].state === "passing") tick();
  assert.equal(toy.mesh.position.y, FREIGHT_LOOK.parked);
  assert.equal(signals.material, toyMaterial("toy"));
});

test("the drawn train is as long as the one that blocks shells, and it is heard and explained", () => {
  for (const q of trains) {
    const { positions } = freightBody(q).arrays();
    const xs = [...positions].filter((_, i) => i % 3 === 0);
    assert.ok(Math.abs(Math.min(...xs) + q.length) < 1, `${q.id} ends at ${Math.min(...xs)}`);
    assert.ok(Math.max(...xs) < 0.1);
  }
  assert.equal(cueForEvent({ type: "prop-triggered", kind: "freight", state: "warning" }), "tide-bell");
  assert.equal(cueForEvent({ type: "prop-triggered", kind: "freight", state: "passing" }), "freight-pass");
  assert.ok(ARENA_HINTS["mech-freight"].touch.length <= 22);
});
