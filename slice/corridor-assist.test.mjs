import test from "node:test";
import assert from "node:assert/strict";
import {
  BOUNDARY_INNER_FACE,
  CORRIDOR_ASSIST,
  MUZZLE_OFFSET,
  TANK_HALF_EXTENT,
  WALL_HALF_EXTENT,
  createSlice,
  freezeEnemy,
  spawnEnemy,
  stepSlice,
} from "./game-slice.mjs";
import { GRID, STAGES } from "./stage-layouts.mjs";
import { createCampaign, restoreCampaignSnapshot } from "./campaign.mjs";
import { ACTIONS } from "./screens.mjs";

const LEVEL1 = STAGES[0];
const EPS = 1e-6;
const FRAME = 1 / 60;
const LANE_X = -4;
const LIP_Y = 8.2;
const REACH = TANK_HALF_EXTENT + WALL_HALF_EXTENT;
const EDGE = BOUNDARY_INNER_FACE - TANK_HALF_EXTENT;

function approach(offset, direction = "down", startY = 8, steps = 45) {
  const slice = createSlice({ stage: LEVEL1, player: { x: LANE_X + offset, y: startY, direction } });
  const path = [];
  for (let i = 0; i < steps; i += 1) {
    stepSlice(slice, { direction }, FRAME);
    path.push({ x: slice.player.x, y: slice.player.y, facing: slice.player.direction });
  }
  return { slice, path };
}

function customStage(edits) {
  const cells = Array.from({ length: GRID.rows }, () => Array(GRID.columns).fill("empty"));
  for (const [column, row, element] of edits) cells[row][column] = element;
  return { level: 99, cells };
}

function assertNoPenetration(slice) {
  for (const wall of slice.stage.walls.values()) {
    if (!wall.alive || wall.passable) continue;
    const overlap = Math.abs(slice.player.x - wall.x) < REACH - 1e-9
      && Math.abs(slice.player.y - wall.y) < REACH - 1e-9;
    assert.ok(!overlap, `player penetrates wall ${wall.column},${wall.row}`);
  }
}

function holdStable(slice, direction, ticks = 120) {
  const pose = { x: slice.player.x, y: slice.player.y };
  for (let i = 0; i < ticks; i += 1) {
    stepSlice(slice, { direction }, FRAME);
    assert.equal(slice.player.x, pose.x, `x drifted at tick ${i}`);
    assert.equal(slice.player.y, pose.y, `y drifted at tick ${i}`);
  }
  return pose;
}

test("the measured Stage 1 approach passes inside natural clearance, slides in near misses, stops wide", () => {
  for (const offset of [0, 0.19, -0.19, 0.2, -0.2]) {
    const { slice, path } = approach(offset);
    assert.ok(Math.abs(slice.player.y - 11.75) < EPS, `offset ${offset} should pass unaided, y=${slice.player.y}`);
    assert.ok(Math.abs(slice.player.x - (LANE_X + offset)) < EPS, `offset ${offset} drifted laterally`);
    assert.ok(path.every((pose) => pose.facing === "down"));
  }
  for (const offset of [0.21, -0.21, 0.5, -0.5, CORRIDOR_ASSIST.threshold, -CORRIDOR_ASSIST.threshold]) {
    const { slice, path } = approach(offset);
    assert.ok(slice.player.y > LIP_Y + 0.5, `offset ${offset} should enter, y=${slice.player.y}`);
    const settled = LANE_X + Math.sign(offset) * 0.2;
    assert.ok(Math.abs(slice.player.x - settled) < EPS, `offset ${offset} settled at x=${slice.player.x}`);
    for (let i = 1; i < path.length; i += 1) {
      const step = Math.abs(path[i].x - path[i - 1].x) + Math.abs(path[i].y - path[i - 1].y);
      assert.ok(step <= 5 * FRAME + EPS, `offset ${offset} gained a speed bonus at step ${i}`);
      assert.equal(path[i].facing, "down");
    }
    assert.ok(
      path.every((pose) => Math.sign(offset) * (pose.x - LANE_X) >= 0.2 - 1e-4),
      `offset ${offset} overshot the corridor edge`,
    );
  }
  for (const offset of [0.61, -0.61, 0.8, -0.8]) {
    const { slice, path } = approach(offset);
    assert.equal(slice.player.x, LANE_X + offset, `offset ${offset} should not slide`);
    assert.equal(slice.player.y, LIP_Y, `offset ${offset} should stop at the lip`);
    assert.ok(path.every((pose) => pose.facing === "down"));
  }
});

test("the approach mirrors across directions and both lateral sides", () => {
  const mirror = customStage([[3, 7, "brick"], [5, 7, "brick"]]);
  const run = (offset) => {
    const slice = createSlice({ stage: mirror, player: { x: LANE_X + offset, y: 6, direction: "up" } });
    for (let i = 0; i < 45; i += 1) stepSlice(slice, { direction: "up" }, FRAME);
    return slice.player;
  };
  for (const offset of [0.21, -0.21, 0.5, -0.5]) {
    const player = run(offset);
    assert.ok(player.y < 3.8 - 0.5, `up offset ${offset} should enter, y=${player.y}`);
    assert.ok(Math.abs(player.x - (LANE_X + Math.sign(offset) * 0.2)) < EPS);
  }
  for (const offset of [0.8, -0.8]) {
    const player = run(offset);
    assert.equal(player.x, LANE_X + offset);
    assert.equal(player.y, 3.8);
  }
});

test("a 90-degree turn into a perpendicular lane is assisted early and late on both axes", () => {
  const junction = customStage([[4, 5, "brick"], [4, 7, "brick"]]);
  const slide = createSlice({ stage: junction, player: { x: -8, y: 0.5, direction: "right" } });
  for (let i = 0; i < 60; i += 1) stepSlice(slide, { direction: "right" }, FRAME);
  assert.ok(slide.player.x > -5.8, `x-turn should enter, x=${slide.player.x}`);
  assert.ok(Math.abs(slide.player.y - 0.2) < EPS, `y=${slide.player.y}`);

  const mirrored = createSlice({ stage: junction, player: { x: -8, y: -0.5, direction: "right" } });
  for (let i = 0; i < 60; i += 1) stepSlice(mirrored, { direction: "right" }, FRAME);
  assert.ok(mirrored.player.x > -5.8);
  assert.ok(Math.abs(mirrored.player.y - -0.2) < EPS);

  const late = createSlice({ stage: LEVEL1, player: { x: -4, y: 8.3, direction: "right" } });
  for (let i = 0; i < 60; i += 1) stepSlice(late, { direction: "right" }, FRAME);
  assert.ok(late.player.x > -3.8, `late turn x=${late.player.x}`);
  assert.ok(Math.abs(late.player.y - 8.2) < EPS, `late turn y=${late.player.y}`);

  const early = createSlice({ stage: LEVEL1, player: { x: -4, y: 7.7, direction: "right" } });
  for (let i = 0; i < 60; i += 1) stepSlice(early, { direction: "right" }, FRAME);
  assert.ok(early.player.x > -3.8, `early turn x=${early.player.x}`);
  assert.ok(Math.abs(early.player.y - 7.8) < EPS, `early turn y=${early.player.y}`);
});

test("release mid-correction freezes the pose and resuming completes the entry", () => {
  const slice = createSlice({ stage: LEVEL1, player: { x: -3.5, y: 8, direction: "down" } });
  for (let i = 0; i < 4; i += 1) stepSlice(slice, { direction: "down" }, FRAME);
  const mid = { x: slice.player.x, y: slice.player.y };
  assert.ok(mid.y === LIP_Y && mid.x < -3.5 && mid.x > -3.8, `mid pose ${mid.x},${mid.y}`);
  for (let i = 0; i < 3; i += 1) stepSlice(slice, {}, FRAME);
  assert.equal(slice.player.x, mid.x);
  assert.equal(slice.player.y, mid.y);
  for (let i = 0; i < 30; i += 1) stepSlice(slice, { direction: "down" }, FRAME);
  assert.ok(slice.player.y > LIP_Y + 0.5);
  assert.ok(Math.abs(slice.player.x - -3.8) < EPS);
});

test("reversal during a correction cancels the slide immediately", () => {
  const slice = createSlice({ stage: LEVEL1, player: { x: -3.5, y: 8, direction: "down" } });
  for (let i = 0; i < 4; i += 1) stepSlice(slice, { direction: "down" }, FRAME);
  const mid = { x: slice.player.x, y: slice.player.y };
  for (let i = 0; i < 3; i += 1) stepSlice(slice, { direction: "up" }, FRAME);
  assert.equal(slice.player.x, mid.x, "reversal should not keep sliding");
  assert.ok(slice.player.y < mid.y, "reversal should move up");
  for (let i = 0; i < 30; i += 1) stepSlice(slice, { direction: "down" }, FRAME);
  assert.ok(slice.player.y > LIP_Y + 0.5);
});

test("centered impacts on brick, steel, water and eagle give stable stops", () => {
  const cases = [
    { from: [-2, -10], direction: "down", stop: { x: -2, y: -9.8 }, name: "brick" },
    { from: [-12, 4], direction: "up", stop: { x: -12, y: 3.8 }, name: "steel" },
    { from: [0, -2], direction: "down", stop: { x: 0, y: 0.2 }, name: "water" },
    { from: [0, 8], direction: "down", stop: { x: 0, y: 10.2 }, name: "eagle", clear: ["6,11"] },
  ];
  for (const { from, direction, stop, name, clear = [] } of cases) {
    const slice = createSlice({ stage: LEVEL1, player: { x: from[0], y: from[1], direction } });
    for (const key of clear) slice.stage.walls.get(key).alive = false;
    for (let i = 0; i < 30; i += 1) stepSlice(slice, { direction }, FRAME);
    assert.ok(Math.abs(slice.player.x - stop.x) < EPS, `${name} x=${slice.player.x}`);
    assert.ok(Math.abs(slice.player.y - stop.y) < EPS, `${name} y=${slice.player.y}`);
    holdStable(slice, direction);
    assertNoPenetration(slice);
  }
});

test("a closed two-sided gap and an occupied entrance are stable stops", () => {
  const closed = customStage([[4, 5, "brick"], [4, 6, "brick"], [4, 7, "brick"]]);
  const gapSlice = createSlice({ stage: closed, player: { x: -8, y: 0.5, direction: "right" } });
  for (let i = 0; i < 30; i += 1) stepSlice(gapSlice, { direction: "right" }, FRAME);
  assert.ok(Math.abs(gapSlice.player.x - -5.8) < EPS, `closed gap x=${gapSlice.player.x}`);
  assert.equal(gapSlice.player.y, 0.5);
  holdStable(gapSlice, "right");

  const pocket = customStage([[4, 5, "brick"], [4, 7, "brick"], [5, 6, "brick"]]);
  const pocketSlice = createSlice({ stage: pocket, player: { x: -8, y: 0.5, direction: "right" } });
  for (let i = 0; i < 70; i += 1) stepSlice(pocketSlice, { direction: "right" }, FRAME);
  assert.ok(Math.abs(pocketSlice.player.x - -3.8) < EPS, `pocket x=${pocketSlice.player.x}`);
  assert.ok(Math.abs(pocketSlice.player.y - 0.2) < EPS, `pocket y=${pocketSlice.player.y}`);
  holdStable(pocketSlice, "right");
  assertNoPenetration(pocketSlice);

  const slice = createSlice({ stage: LEVEL1, player: { x: -3.5, y: 8, direction: "down" } });
  const blocker = spawnEnemy(slice, { x: -4, y: 10, direction: "up" });
  freezeEnemy(slice, blocker, 30);
  for (let i = 0; i < 30; i += 1) stepSlice(slice, { direction: "down" }, FRAME);
  assert.equal(slice.player.x, -3.5);
  assert.equal(slice.player.y, LIP_Y);
  holdStable(slice, "down");
});

test("a blocked sideways sweep keeps the tank at the lip", () => {
  const slice = createSlice({ stage: LEVEL1, player: { x: -3.5, y: 8, direction: "down" } });
  const blocker = spawnEnemy(slice, { x: -5.5, y: 8.2, direction: "up" });
  freezeEnemy(slice, blocker, 30);
  for (let i = 0; i < 30; i += 1) stepSlice(slice, { direction: "down" }, FRAME);
  assert.equal(slice.player.x, -3.5);
  assert.equal(slice.player.y, LIP_Y);
  holdStable(slice, "down");
});

test("a removed brick opens the flank and passable trees never engage the assist", () => {
  const slice = createSlice({ stage: LEVEL1, player: { x: -3.5, y: 8, direction: "down" } });
  slice.stage.walls.get("5,11").alive = false;
  for (let i = 0; i < 60; i += 1) stepSlice(slice, { direction: "down" }, FRAME);
  assert.equal(slice.player.y, EDGE, "a removed lip frees the approach");
  assert.ok(Math.abs(slice.player.x - -3.8) < EPS, `x=${slice.player.x}`);

  const grown = customStage([[4, 5, "brick"], [4, 7, "brick"], [5, 6, "trees"], [6, 6, "trees"]]);
  const treeSlice = createSlice({ stage: grown, player: { x: -8, y: 0, direction: "right" } });
  for (let i = 0; i < 300; i += 1) stepSlice(treeSlice, { direction: "right" }, FRAME);
  assert.equal(treeSlice.player.y, 0, "trees must not push the tank off its line");
  assert.equal(treeSlice.player.x, EDGE, `trees should be passable, x=${treeSlice.player.x}`);
});

test("the arena edges stop cleanly inside every open lane", () => {
  const open = customStage([]);
  const cases = [
    { from: [-4, 8], direction: "down", axis: "y", stop: EDGE },
    { from: [-4, -8], direction: "up", axis: "y", stop: -EDGE },
    { from: [-8, -12], direction: "right", axis: "x", stop: EDGE },
    { from: [8, -12], direction: "left", axis: "x", stop: -EDGE },
  ];
  for (const { from, direction, axis, stop } of cases) {
    const slice = createSlice({ stage: open, player: { x: from[0], y: from[1], direction } });
    for (let i = 0; i < 300; i += 1) stepSlice(slice, { direction }, FRAME);
    assert.ok(Math.abs(slice.player[axis] - stop) < EPS, `${direction} edge stop ${slice.player[axis]}`);
    holdStable(slice, direction);
  }
});

test("a large dt crossing an entire tile keeps the same budget rule with no tunneling", () => {
  const slice = createSlice({ stage: LEVEL1, player: { x: -3.5, y: 8, direction: "down" } });
  stepSlice(slice, { direction: "down" }, 0.5);
  assert.ok(Math.abs(slice.player.x - -3.8) < EPS, `x=${slice.player.x}`);
  assert.ok(slice.player.y > LIP_Y && slice.player.y <= 12.6, `y=${slice.player.y}`);
  assertNoPenetration(slice);
  for (let i = 0; i < 5; i += 1) {
    stepSlice(slice, { direction: "down" }, 0.7);
    assertNoPenetration(slice);
  }
  assert.equal(slice.player.y, EDGE);
  holdStable(slice, "down");
});

test("free non-stage movement is unchanged", () => {
  const slice = createSlice({ player: { x: 0, y: 0, direction: "right" } });
  for (let i = 0; i < 30; i += 1) stepSlice(slice, { direction: "right" }, FRAME);
  assert.equal(slice.player.x, 30 * 5 * FRAME);
  assert.equal(slice.player.y, 0);
});

test("shots stay clean from the corridor centre and each legal edge and on the cleared frame", () => {
  for (const offset of [-0.2, 0, 0.2]) {
    const slice = createSlice({ stage: LEVEL1, player: { x: LANE_X + offset, y: 8, direction: "down" } });
    const events = [...stepSlice(slice, { direction: "down", fire: true }, FRAME)];
    const fired = events.find((event) => event.type === "shot-fired");
    assert.ok(fired, "expected a shot");
    assert.equal(fired.direction, "down");
    assert.equal(fired.x, slice.player.x);
    assert.ok(Math.abs(fired.y - (slice.player.y + MUZZLE_OFFSET)) < EPS, `muzzle y=${fired.y}`);
    let guard = 0;
    while (slice.shots.length > 0 && guard < 400) {
      events.push(...stepSlice(slice, { direction: "down" }, FRAME));
      guard += 1;
    }
    const hit = events.find((event) => event.type === "wall-hit");
    assert.ok(hit, "shot should reach an end wall");
    assert.equal(hit.element, "boundary");
    assert.ok(Math.abs(hit.y - BOUNDARY_INNER_FACE) < EPS, `hit y=${hit.y}`);
    for (const key of ["3,11", "5,11"]) {
      const flank = slice.stage.walls.get(key);
      assert.equal(flank.alive, true);
      assert.equal(flank.health, 2);
    }
  }

  const turning = createSlice({ stage: LEVEL1, player: { x: -3.5, y: 8, direction: "down" } });
  let cleared = null;
  for (let i = 0; i < 45; i += 1) {
    const events = stepSlice(turning, { direction: "down", fire: true }, FRAME);
    if (cleared === null && turning.player.y > LIP_Y) {
      cleared = events.find((event) => event.type === "shot-fired") ?? cleared;
      if (cleared) {
        assert.equal(cleared.direction, "down");
        assert.ok(Math.abs(cleared.x - -3.8) < EPS, `shot x=${cleared.x}`);
      }
    }
  }
  assert.ok(cleared, "the assisted entry never cleared");
});

test("assisted motion is identical at 30 and 60 Hz at equal elapsed time", () => {
  const run = (fps, offset) => {
    const slice = createSlice({ stage: LEVEL1, player: { x: LANE_X + offset, y: 8, direction: "down" } });
    const poses = [];
    const dt = 1 / fps;
    for (let i = 0; i < 60 * (fps / 30); i += 1) {
      stepSlice(slice, { direction: "down" }, dt);
      poses.push({ x: slice.player.x, y: slice.player.y, facing: slice.player.direction });
    }
    return { slice, poses };
  };
  const slow = run(30, 0.5);
  const fast = run(60, 0.5);
  for (let i = 0; i < slow.poses.length; i += 1) {
    assert.ok(
      Math.abs(fast.poses[i * 2 + 1].x - slow.poses[i].x) < EPS
        && Math.abs(fast.poses[i * 2 + 1].y - slow.poses[i].y) < EPS,
      `pose diverged at t=${(i + 1) / 30}s`,
    );
  }
  assert.ok(Math.abs(fast.slice.player.x - slow.slice.player.x) < EPS);
  assert.ok(Math.abs(fast.slice.player.y - slow.slice.player.y) < EPS);
});

test("a campaign mid-nudge save round-trips and resumes identically", () => {
  const seed = 0x7a11;
  const campaign = createCampaign({ enemySeed: seed });
  campaign.action({ type: ACTIONS.selectLevel, level: 1 });
  campaign.slice.player.x = -3.5;
  campaign.slice.player.y = 8;
  campaign.slice.player.direction = "down";
  campaign.step({ direction: "down" }, 1 / 30);
  const wire = JSON.parse(JSON.stringify(campaign.capture()));
  assert.equal(wire.version, 1);
  const restored = restoreCampaignSnapshot(wire, { enemySeed: seed });
  assert.equal(restored.slice.player.x, campaign.slice.player.x);
  assert.equal(restored.slice.player.y, campaign.slice.player.y);
  for (let i = 0; i < 60; i += 1) {
    const expected = campaign.step({ direction: "down" }, 1 / 30);
    const actual = restored.step({ direction: "down" }, 1 / 30);
    assert.deepEqual(actual, expected, `events diverged at step ${i}`);
    assert.equal(restored.slice.player.x, campaign.slice.player.x);
    assert.equal(restored.slice.player.y, campaign.slice.player.y);
  }
});
