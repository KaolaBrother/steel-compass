import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createSlice, stepSlice } from "./game-slice.mjs";
import { replay } from "./replay.mjs";

const TOLERANCE = 1e-9;
const FIXTURE_DIR = new URL("./fixtures/", import.meta.url);

function loadSpec(name) {
  return JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), "utf8"));
}

function displacement(slice, start) {
  return Math.hypot(slice.player.x - (start.x ?? 0), slice.player.y - (start.y ?? 0));
}

for (const name of readdirSync(FIXTURE_DIR).filter((entry) => entry.endsWith(".json"))) {
  const spec = loadSpec(name);
  test(`${spec.name}: same distance, shot outcome and single removal at 30 and 60 fps`, () => {
    const start = spec.slice.player ?? { x: 0, y: 0 };
    const runs = [30, 60].map((fps) => replay(createSlice(spec.slice), spec.script, fps));
    const [a, b] = runs;

    const movedA = displacement(a.slice, start);
    const movedB = displacement(b.slice, start);
    assert.ok(Math.abs(movedA - movedB) < TOLERANCE, `distance ${movedA} vs ${movedB}`);
    assert.ok(Math.abs(movedA - spec.expect.distance) < TOLERANCE, `distance ${movedA} vs expected ${spec.expect.distance}`);

    assert.deepEqual(
      a.events.map((event) => event.type),
      b.events.map((event) => event.type),
    );
    assert.equal(a.slice.brick.removed, b.slice.brick.removed);
    assert.equal(a.slice.counters.bricksRemoved, b.slice.counters.bricksRemoved);
    assert.equal(a.slice.counters.bricksRemoved, spec.expect.brickRemoved ? 1 : 0);
    assert.equal(
      a.events.filter((event) => event.type === "brick-removed").length,
      spec.expect.brickRemoved ? 1 : 0,
    );

    const hitA = a.events.find((event) => event.type === "brick-hit");
    const hitB = b.events.find((event) => event.type === "brick-hit");
    if (spec.expect.shotOutcome === "hit") {
      assert.ok(hitA && hitB, "expected a brick hit at both rates");
      assert.ok(Math.abs(hitA.x - hitB.x) < TOLERANCE, `hit x ${hitA.x} vs ${hitB.x}`);
      assert.ok(Math.abs(hitA.y - hitB.y) < TOLERANCE, `hit y ${hitA.y} vs ${hitB.y}`);
    }
    if (spec.expect.shotOutcome === "expired") {
      assert.ok(a.events.some((event) => event.type === "shot-expired"));
      assert.ok(b.events.some((event) => event.type === "shot-expired"));
      assert.equal(a.slice.brick.removed, false);
      assert.equal(b.slice.brick.removed, false);
    }
  });
}

test("slice exposes position and hit/removal state", () => {
  const slice = createSlice({ player: { x: 1, y: 2, direction: "right" } });
  const events = sliceEvents(slice, [
    [{ direction: "right" }, 0.5],
    [{ fire: true }, 1 / 30],
    [{}, 0.3],
  ]);
  assert.ok(slice.player.x > 1);
  assert.equal(slice.player.y, 2);
  assert.ok(events.some((event) => event.type === "shot-fired"));
  assert.ok(slice.brick.removed || slice.shots.length > 0 || events.some((event) => event.type === "shot-expired"));
});

test("fire cadence follows the fire-rate cooldown in game time", () => {
  const slice = createSlice({
    player: { x: 0, y: 0, direction: "right" },
    brick: { x: 15, y: 15, w: 1, h: 1 },
  });
  sliceEvents(slice, [[{ fire: true }, 1 / 60]]);
  assert.equal(slice.counters.shotsFired, 1);
  sliceEvents(slice, [[{ fire: true }, 0.3]]);
  assert.equal(slice.counters.shotsFired, 1);
  sliceEvents(slice, [[{ fire: true }, 0.2]]);
  assert.equal(slice.counters.shotsFired, 2);
  assert.equal(slice.shots.length, 2);
});

test("removal is idempotent once the brick is gone", () => {
  const slice = createSlice({
    player: { x: 0, y: 0, direction: "right" },
    brick: { x: 2, y: -1, w: 2, h: 2 },
  });
  const events = sliceEvents(slice, [[{ fire: true }, 1.0]]);
  assert.equal(events.filter((event) => event.type === "brick-removed").length, 1);
  const after = sliceEvents(slice, [[{ fire: true }, 1.0]]);
  assert.equal(after.filter((event) => event.type === "brick-removed").length, 0);
  assert.equal(slice.counters.bricksRemoved, 1);
});

function sliceEvents(slice, steps) {
  const events = [];
  for (const [action, dt] of steps) {
    events.push(...stepSlice(slice, action, dt));
  }
  return events;
}
