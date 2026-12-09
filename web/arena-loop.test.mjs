import test from "node:test";
import assert from "node:assert/strict";
import { ARENA_VIEW, SIM } from "../slice/tuning.mjs";
import { blendPose, createFixedLoop } from "./arena/loop.mjs";
import { buildScene } from "./arena/scenes.mjs";
import { createPoseScript } from "./arena/script.mjs";

function scriptedLoop(name) {
  const scene = buildScene(name);
  const script = createPoseScript(scene.compiled, scene.tanks);
  const loop = createFixedLoop({ dt: SIM.dt, step: (dt) => script.step(dt), capture: () => script.capture() });
  return { loop, script };
}

test("the loop runs at most the table's steps per frame and drops the rest of a long frame", () => {
  let calls = 0;
  const loop = createFixedLoop({ dt: SIM.dt, step: () => { calls += 1; }, capture: () => calls });
  const result = loop.frame(1);
  assert.equal(ARENA_VIEW.loop.maxSteps, 3);
  assert.equal(result.steps, ARENA_VIEW.loop.maxSteps);
  assert.equal(calls, ARENA_VIEW.loop.maxSteps);
  assert.ok(loop.dropped >= 56);
  assert.ok(result.alpha >= 0 && result.alpha < 1);
  for (let k = 0; k < 50; k += 1) assert.ok(loop.frame(0.2).steps <= ARENA_VIEW.loop.maxSteps);
  assert.equal(loop.frame(0).steps, 0);
  assert.equal(loop.frame(-1).steps, 0);
});

test("a 30 Hz and a 60 Hz frame sequence reach the same sim state at the same sim time", () => {
  const slow = scriptedLoop("budget");
  const fast = scriptedLoop("budget");
  const odd = scriptedLoop("budget");
  for (let k = 0; k < 90; k += 1) slow.loop.frame(1 / 30);
  for (let k = 0; k < 180; k += 1) fast.loop.frame(1 / 60);
  const jitter = [1 / 45, 1 / 90, 1 / 30, 1 / 120, 1 / 50, 1 / 72];
  let elapsed = 0;
  let k = 0;
  while (odd.loop.steps < 180) {
    const dt = jitter[k % jitter.length];
    odd.loop.frame(dt);
    elapsed += dt;
    k += 1;
    if (odd.loop.steps === 180) break;
  }
  assert.equal(slow.loop.steps, 180);
  assert.equal(fast.loop.steps, 180);
  assert.equal(slow.loop.time, fast.loop.time);
  assert.equal(odd.loop.time, fast.loop.time);
  assert.equal(slow.loop.dropped, 0);
  assert.equal(fast.loop.dropped, 0);
  assert.deepEqual(slow.loop.current, fast.loop.current);
  assert.deepEqual(odd.loop.current, fast.loop.current);
  assert.deepEqual(slow.loop.previous, fast.loop.previous);
  assert.ok(Math.abs(elapsed - 3) < SIM.dt + 1e-9);
});

test("drawing blends the two latest states", () => {
  const { loop } = scriptedLoop("proving-ground");
  loop.frame(SIM.dt * 2.5);
  const result = loop.frame(0);
  assert.ok(Math.abs(result.alpha - 0.5) < 1e-6);
  const [a] = result.previous;
  const [b] = result.current;
  const start = blendPose(a, b, 0);
  const end = blendPose(a, b, 1);
  const mid = blendPose(a, b, 0.5);
  assert.ok(Math.abs(start.x - a.x) < 1e-12 && Math.abs(end.x - b.x) < 1e-12);
  assert.ok(Math.abs(mid.x - (a.x + b.x) / 2) < 1e-12);
  assert.ok(Math.abs(start.fx - a.fx) < 1e-12 && Math.abs(end.tx - b.tx) < 1e-12);
  assert.ok(Math.abs(Math.hypot(mid.fx, mid.fy) - 1) < 1e-12);
  assert.ok(Math.abs(Math.hypot(mid.tx, mid.ty) - 1) < 1e-12);
});

test("the scripted pose stream repeats: the same step gives the same poses", () => {
  const one = scriptedLoop("proving-ground");
  const two = scriptedLoop("proving-ground");
  for (let k = 0; k < 600; k += 1) one.loop.frame(SIM.dt);
  for (let k = 0; k < 200; k += 1) two.loop.frame(SIM.dt * 3);
  assert.deepEqual(one.loop.current, two.loop.current);
  const [pose] = one.loop.current;
  assert.ok(Math.abs(Math.hypot(pose.fx, pose.fy) - 1) < 1e-9);
  assert.ok(Math.abs(Math.hypot(pose.tx, pose.ty) - 1) < 1e-9);
});
