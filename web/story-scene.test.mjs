import assert from "node:assert/strict";
import test from "node:test";

import { SCENE, createSceneSteps } from "./story/scene.mjs";

const LINES = [
  { id: "a", text: "一二三四五六七八九十" },
  { id: "b", text: "好。" },
];

function run(steps, seconds, voice = "none") {
  for (let t = 0; t < seconds - 1e-9; t += 0.05) steps.update(0.05, voice);
}

test("a line types itself and then waits for the player", () => {
  const steps = createSceneSteps(LINES);
  steps.update(3 / SCENE.typing);
  assert.equal(steps.shown(), 3);
  assert.equal(steps.typed(), false);
  run(steps, 60);
  assert.deepEqual([steps.line().id, steps.shown(), steps.typed()], ["a", 10, true]);
});

test("the first press finishes the line and the next one goes on", () => {
  const steps = createSceneSteps(LINES);
  steps.update(0.05);
  steps.advance();
  assert.deepEqual([steps.index(), steps.shown()], [0, 10]);
  steps.advance();
  assert.deepEqual([steps.index(), steps.shown(), steps.over()], [1, 0, false]);
  steps.advance();
  steps.advance();
  assert.deepEqual([steps.over(), steps.line()], [true, null]);
  steps.advance();
  steps.update(1);
  assert.equal(steps.over(), true);
});

test("after a recording the scene goes on by itself with a short rest", () => {
  const steps = createSceneSteps(LINES);
  run(steps, 5, "on");
  assert.equal(steps.index(), 0);
  run(steps, SCENE.rest - 0.1, "done");
  assert.equal(steps.index(), 0);
  run(steps, 0.2, "done");
  assert.equal(steps.index(), 1);
  run(steps, SCENE.rest + 0.3, "done");
  assert.equal(steps.over(), true);
});

test("a recording shorter than the typing does not cut the text", () => {
  const steps = createSceneSteps(LINES, { typing: 5 });
  run(steps, 1.5, "done");
  assert.deepEqual([steps.index(), steps.typed()], [0, false]);
  run(steps, 0.5 + SCENE.rest + 0.1, "done");
  assert.equal(steps.index(), 1);
});

test("skipping ends the scene at once", () => {
  const steps = createSceneSteps(LINES);
  steps.update(0.1);
  steps.skip();
  assert.deepEqual([steps.over(), steps.line(), steps.shown(), steps.typed()], [true, null, 0, true]);
});
