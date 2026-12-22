import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "../slice/arena/compile.mjs";
import { ARSENAL_AVENUE, ARSENAL_AVENUE_ENCOUNTER, GANTRY, OUTPOSTS } from "../slice/arenas/arsenal-avenue.mjs";
import { STAGE_04 } from "../slice/arenas/stage-04.mjs";
import { applyMutators } from "../slice/mutators.mjs";
import { LANES, PROPS } from "../slice/tuning.mjs";
import { createToyViews } from "./arena/toys.mjs";

function crane(spec) {
  const arena = compileArena(spec);
  const toy = createToyViews(arena).toys.find((t) => t.prop.kind === "topple" && t.prop.form === "crane");
  const a = toy.mesh.geometry.getAttribute("position").array;
  const points = [];
  for (let i = 0; i < a.length; i += 3) points.push([a[i], a[i + 1], a[i + 2]]);
  return { prop: toy.prop, points };
}

test("the gantry's hook hangs over the middle outpost, above every tank, and its mast stays inside the body that shells meet", () => {
  const { prop, points } = crane(ARSENAL_AVENUE);
  const [ax, ay] = prop.arm;
  const tip = Math.max(...points.map(([x, , z]) => (x * ax + z * ay) / Math.hypot(ax, ay)));
  assert.ok(Math.abs(tip - Math.hypot(ax, ay)) < 0.1);
  const [ox, oy] = OUTPOSTS.avenue;
  assert.ok(Math.hypot(GANTRY[0] + ax - ox, GANTRY[1] + ay - oy) < LANES.outpost.radius);
  for (const [x, y, z] of points) if (y > 0.5 && y < 4) assert.ok(Math.max(Math.abs(x), Math.abs(z)) <= PROPS.topple.radius, `${x} ${y} ${z}`);
  assert.ok(Math.max(...points.map((p) => p[1])) >= PROPS.topple.length.crane);
});

test("a crane without an arm keeps its old body, and a mirrored avenue swings the arm to the other side", () => {
  const { points } = crane(STAGE_04);
  assert.ok(points.every(([x, , z]) => Math.max(Math.abs(x), Math.abs(z)) < 1));
  const mirrored = crane(applyMutators(ARSENAL_AVENUE_ENCOUNTER, ["mirror"]).arena);
  assert.deepEqual(mirrored.prop.arm, [-ARSENAL_AVENUE.props.find((p) => p.arm).arm[0], ARSENAL_AVENUE.props.find((p) => p.arm).arm[1]]);
});
