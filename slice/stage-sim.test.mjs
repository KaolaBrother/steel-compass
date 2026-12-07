import test from "node:test";
import assert from "node:assert/strict";
import { BOUNDARY_INNER_FACE, MUZZLE_OFFSET, TANK_HALF_EXTENT, WALL_HALF_EXTENT, createSlice, stepSlice } from "./game-slice.mjs";
import { STAGES, cellCenter } from "./stage-layouts.mjs";
import { replay } from "./replay.mjs";

const LEVEL1 = STAGES[0];
const EPS = 1e-6;
const FRAME = 1 / 60;

function stageSlice(player = {}) {
  return createSlice({ stage: LEVEL1, player });
}

function cell(column, row) {
  return cellCenter(column, row);
}

function passage({ from, direction, toward, clear = [], seconds = 1.5 }) {
  const start = cell(...from);
  const slice = stageSlice({ x: start.x, y: start.y, direction });
  for (const key of clear) slice.stage.walls.get(key).alive = false;
  const target = cell(...toward);
  let minDist = Infinity;
  for (let t = 0; t < seconds; t += FRAME) {
    stepSlice(slice, { direction }, FRAME);
    minDist = Math.min(minDist, Math.hypot(slice.player.x - target.x, slice.player.y - target.y));
  }
  return { slice, minDist };
}

function fireAndSettle(slice) {
  let guard = 0;
  while (slice.fireCooldown > 0 && guard < 2000) {
    stepSlice(slice, {}, FRAME);
    guard += 1;
  }
  const events = [...stepSlice(slice, { fire: true }, FRAME)];
  guard = 0;
  while (slice.shots.length > 0 && guard < 2000) {
    events.push(...stepSlice(slice, {}, FRAME));
    guard += 1;
  }
  return events;
}

function wall(slice, column, row) {
  return slice.stage.walls.get(`${column},${row}`);
}

test("tank passage matches the recorded per-element outcomes", () => {
  const cases = [
    { element: "GROUND", from: [4, 5], toward: [4, 6], direction: "down", pass: true },
    { element: "BRICK", from: [5, 8], toward: [5, 9], direction: "down", pass: false },
    { element: "STEEL", from: [0, 9], toward: [0, 8], direction: "up", pass: false },
    { element: "WATER", from: [6, 4], toward: [6, 5], direction: "down", pass: false },
    { element: "TREES", from: [0, 10], toward: [0, 9], direction: "up", pass: true },
    { element: "EAGLE", from: [4, 12], toward: [6, 12], direction: "right", pass: false, clear: ["5,12"] },
  ];
  const reach = TANK_HALF_EXTENT + WALL_HALF_EXTENT;
  for (const { element, from, toward, direction, pass, clear } of cases) {
    const { minDist } = passage({ from, direction, toward, clear });
    if (pass) {
      assert.ok(minDist < EPS, `${element}: expected to reach the cell centre, got ${minDist}`);
    } else {
      assert.ok(
        Math.abs(minDist - reach) < EPS,
        `${element}: expected to stop ${reach} from the wall centre, got ${minDist}`,
      );
    }
  }
});

test("the boundary ring blocks the tank", () => {
  const { slice } = passage({ from: [10, 0], direction: "right", toward: [12, 0], seconds: 2 });
  assert.ok(
    Math.abs(slice.player.x - (BOUNDARY_INNER_FACE - TANK_HALF_EXTENT)) < EPS,
    `player x ${slice.player.x}`,
  );
});

test("a shot over open ground dies on the boundary steel", () => {
  const start = cell(4, 0);
  const slice = stageSlice({ x: start.x, y: start.y, direction: "left" });
  const events = fireAndSettle(slice);
  const hit = events.find((event) => event.type === "wall-hit");
  assert.ok(hit, "expected a wall hit");
  assert.equal(hit.element, "boundary");
  assert.ok(Math.abs(hit.x - -BOUNDARY_INNER_FACE) < EPS, `hit x ${hit.x}`);
  assert.equal(hit.column, null);
  assert.equal(slice.counters.wallsRemoved, 0);
});

test("brick takes one damage per hit and clears at zero", () => {
  const start = cell(1, 10);
  const slice = stageSlice({ x: start.x, y: start.y, direction: "right" });
  const target = wall(slice, 2, 10);

  const first = fireAndSettle(slice);
  const hit = first.find((event) => event.type === "wall-hit");
  assert.equal(hit.element, "brick");
  assert.equal(hit.health, 1);
  assert.equal(hit.damaged, true);
  assert.equal(hit.destroyed, false);
  assert.ok(Math.abs(hit.x - (cell(1, 10).x + MUZZLE_OFFSET)) < EPS, `hit x ${hit.x}`);
  assert.equal(target.alive, true);
  assert.equal(first.some((event) => event.type === "wall-destroyed"), false);

  const second = fireAndSettle(slice);
  const destroyed = second.find((event) => event.type === "wall-destroyed");
  assert.ok(destroyed, "expected the brick to be destroyed by the second hit");
  assert.equal(destroyed.element, "brick");
  assert.equal(destroyed.column, 2);
  assert.equal(destroyed.row, 10);
  assert.equal(target.alive, false);
  assert.equal(slice.counters.bricksRemoved, 1);
  assert.equal(slice.counters.wallsRemoved, 1);

  const third = fireAndSettle(slice);
  const deeper = third.find((event) => event.type === "wall-hit");
  assert.ok(deeper, "the next shot continues past the cleared cell");
  assert.notDeepEqual([deeper.column, deeper.row], [2, 10]);
});

test("steel stops the shot without damage", () => {
  const start = cell(0, 7);
  const slice = stageSlice({ x: start.x, y: start.y, direction: "down" });
  const target = wall(slice, 0, 8);
  const events = fireAndSettle(slice);
  const hit = events.find((event) => event.type === "wall-hit");
  assert.equal(hit.element, "steel");
  assert.deepEqual([hit.column, hit.row], [0, 8]);
  assert.equal(hit.damaged, false);
  assert.equal(hit.health, 999);
  assert.equal(hit.destroyed, false);
  assert.equal(target.alive, true);
  assert.equal(slice.counters.wallsRemoved, 0);
});

test("a shot passes over water and hits the brick behind it", () => {
  const start = cell(4, 5);
  const slice = stageSlice({ x: start.x, y: start.y, direction: "right" });
  const events = fireAndSettle(slice);
  const hits = events.filter((event) => event.type === "wall-hit");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].element, "brick");
  assert.deepEqual([hits[0].column, hits[0].row], [11, 5]);
  assert.ok(Math.abs(hits[0].x - (cell(11, 5).x - WALL_HALF_EXTENT)) < EPS, `hit x ${hits[0].x}`);
  const water = wall(slice, 6, 5);
  assert.equal(water.health, 999);
  assert.equal(water.alive, true);
});

test("a shot passes through trees and hits the brick behind it", () => {
  const start = cell(1, 12);
  const slice = stageSlice({ x: start.x, y: start.y, direction: "up" });
  const events = fireAndSettle(slice);
  const hits = events.filter((event) => event.type === "wall-hit");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].element, "brick");
  assert.deepEqual([hits[0].column, hits[0].row], [1, 6]);
  const trees = wall(slice, 1, 8);
  assert.equal(trees.health, 1);
  assert.equal(trees.alive, true);
});

test("the base eagle dies to one hit and ends the stage", () => {
  const spawn = cell(4, 12);
  const slice = stageSlice({ x: spawn.x, y: spawn.y, direction: "right" });
  const all = [];
  for (let shot = 0; shot < 3; shot += 1) all.push(...fireAndSettle(slice));

  const brick = wall(slice, 5, 12);
  const eagle = wall(slice, 6, 12);
  assert.equal(brick.alive, false);
  assert.equal(eagle.alive, false);
  assert.equal(slice.counters.shotsFired, 3);
  assert.equal(slice.counters.wallsRemoved, 2);
  assert.equal(slice.counters.bricksRemoved, 1);

  const sequence = all.map((event) => event.type);
  const eagleHit = all.find((event) => event.type === "wall-destroyed" && event.element === "eagle");
  assert.ok(eagleHit, "expected the eagle destruction event");
  assert.deepEqual([eagleHit.column, eagleHit.row], [6, 12]);
  const over = all.find((event) => event.type === "game-over");
  assert.ok(over, "expected the game-over event");
  assert.equal(over.cause, "eagle");
  assert.equal(slice.outcome, "game-over");
  assert.ok(sequence.indexOf("game-over") === sequence.length - 1);

  const after = stepSlice(slice, { direction: "left", fire: true }, FRAME);
  assert.equal(after.length, 0);
  assert.equal(slice.counters.shotsFired, 3);
});

test("a destroyed wall is restored when the stage is loaded again", () => {
  const spawn = cell(4, 12);
  const first = stageSlice({ x: spawn.x, y: spawn.y, direction: "right" });
  fireAndSettle(first);
  fireAndSettle(first);
  assert.equal(wall(first, 5, 12).alive, false);

  const reloaded = stageSlice({ x: spawn.x, y: spawn.y, direction: "right" });
  assert.equal(reloaded.stage.walls.size, first.stage.walls.size);
  for (const entry of reloaded.stage.walls.values()) {
    assert.equal(entry.alive, true, `cell ${entry.column},${entry.row} should be restored`);
    assert.equal(entry.health, { brick: 2, steel: 999, water: 999, trees: 1, eagle: 1 }[entry.element]);
  }
  assert.equal(reloaded.outcome, null);
  assert.equal(reloaded.counters.wallsRemoved, 0);
});

test("stage simulation is deterministic across frame rates", () => {
  const spawn = cell(4, 12);
  const script = [
    { for: 0.4, direction: "right" },
    { for: 0.05, fire: true },
    { for: 0.5 },
    { for: 0.05, fire: true },
    { for: 1.2 },
  ];
  const runs = [30, 60].map((fps) =>
    replay(stageSlice({ x: spawn.x, y: spawn.y, direction: "right" }), script, fps),
  );
  const [a, b] = runs;
  assert.deepEqual(
    a.events.map((event) => event.type),
    b.events.map((event) => event.type),
  );
  assert.equal(a.slice.player.x, b.slice.player.x);
  assert.equal(a.slice.player.y, b.slice.player.y);
  assert.equal(a.slice.counters.wallsRemoved, b.slice.counters.wallsRemoved);
  const hitA = a.events.find((event) => event.type === "wall-hit");
  const hitB = b.events.find((event) => event.type === "wall-hit");
  assert.ok(Math.abs(hitA.x - hitB.x) < EPS && Math.abs(hitA.y - hitB.y) < EPS, "hit positions differ");
});
