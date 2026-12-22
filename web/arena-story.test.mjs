import assert from "node:assert/strict";
import test from "node:test";

import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { CHAPTERS } from "../slice/arenas/chapters.mjs";
import { ARENA_FLOW } from "./arena/flow.mjs";
import { ARENA_SCREEN_LABELS, createArenaScreens } from "./arena/screens.mjs";
import { STORY_PLACES, createStory } from "./arena/story.mjs";
import { tallyDuration } from "./stage-flow.mjs";

function fakeElement() {
  const listeners = new Map();
  return {
    children: [],
    dataset: {},
    style: { setProperty() {} },
    classList: { add() {}, toggle() {} },
    hidden: false,
    textContent: "",
    append(...nodes) {
      this.children.push(...nodes);
    },
    contains(other) {
      return other === this || this.children.some((child) => child.contains(other));
    },
    setAttribute() {},
    addEventListener(type, fn) {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
    fire(type, target = this) {
      for (const fn of listeners.get(type) ?? []) fn({ target, stopPropagation() {} });
    },
  };
}

function screensWith(options = {}) {
  globalThis.document = { createElement: fakeElement };
  const calls = [];
  const root = fakeElement();
  const screens = createArenaScreens(root, { onResume() {}, onRestart() {}, onPause() {}, onNext: () => calls.push("next"), ...options });
  const panel = root.children.find((node) => node.contains(screens.nextButton));
  const chapter = root.children.find((node) => node.className === "arena-chapter");
  return { screens, calls, panel, chapter };
}

const RESULT = { rows: [], stars: 1, total: 100, runScore: 100, newBestScore: false, time: "01:00", service: null, medals: [], mutators: [], build: [] };
const NEXT = ARENA_REGISTRY[1];

test("without a script every place goes straight on and shows no scene", () => {
  const scenes = [];
  const story = createStory({ onScene: (place) => scenes.push(place) });
  const passed = [];
  for (const place of STORY_PLACES) assert.equal(story.play(place, ARENA_REGISTRY[0], () => passed.push(place)), false);
  assert.deepEqual(passed, [...STORY_PLACES]);
  assert.deepEqual(scenes, []);
});

test("a script for one stage plays there, holds the flow until it ends, and leaves the other stages alone", () => {
  const scenes = [];
  let end = null;
  const story = createStory({
    scripts: { closing: (entry) => (entry.stage.id === "stage-02" ? (done) => { end = done; } : null) },
    onScene: (place) => scenes.push(place),
  });
  const log = [];
  assert.equal(story.play("closing", ARENA_REGISTRY[1], () => log.push("on")), true);
  assert.deepEqual([scenes, log], [["closing"], []]);
  end();
  assert.deepEqual(log, ["on"]);
  assert.equal(story.play("closing", ARENA_REGISTRY[2], () => log.push("third")), false);
  assert.deepEqual([scenes, log], [["closing"], ["on", "third"]]);
});

test("the chapter card shows its chapter and goes on once, by a tap or by a key", () => {
  const { screens, chapter } = screensWith();
  const log = [];
  assert.equal(screens.passChapter(), false);
  screens.showChapter(CHAPTERS[1], () => log.push("tap"));
  assert.equal(chapter.hidden, false);
  assert.deepEqual(chapter.children.slice(0, 3).map((node) => node.textContent), ["第二章", "大漠", CHAPTERS[1].line]);
  chapter.fire("click");
  assert.equal(chapter.hidden, true);
  assert.equal(screens.passChapter(), false);
  screens.showChapter(CHAPTERS[2], () => log.push("key"));
  assert.equal(screens.passChapter(), true);
  assert.deepEqual(log, ["tap", "key"]);
});

test("the story's results count down after the tally and go on by themselves", () => {
  const { screens, calls } = screensWith();
  screens.showResults(RESULT, { next: NEXT, nextSeconds: ARENA_FLOW.nextSeconds });
  const tally = tallyDuration(RESULT);
  screens.update(tally + 0.01);
  screens.update(1);
  assert.equal(screens.nextButton.textContent, ARENA_SCREEN_LABELS.nextIn(ARENA_FLOW.nextSeconds - 1));
  assert.deepEqual(calls, []);
  screens.update(ARENA_FLOW.nextSeconds);
  assert.deepEqual(calls, ["next"]);
  screens.update(ARENA_FLOW.nextSeconds);
  assert.deepEqual(calls, ["next"], "it goes on once");
});

test("a touch on the results stops the countdown, a touch on the next button does not", () => {
  const { screens, calls, panel } = screensWith();
  screens.showResults(RESULT, { next: NEXT, nextSeconds: ARENA_FLOW.nextSeconds });
  screens.update(tallyDuration(RESULT) + 0.01);
  panel.fire("pointerdown", screens.nextButton);
  screens.update(1);
  assert.ok(screens.snapshot().nextLeft > 0);
  panel.fire("pointerdown");
  assert.equal(screens.snapshot().nextLeft, null);
  assert.equal(screens.nextButton.textContent, ARENA_SCREEN_LABELS.next);
  screens.update(ARENA_FLOW.nextSeconds * 2);
  assert.deepEqual(calls, []);
  screens.nextButton.fire("click");
  assert.deepEqual(calls, ["next"]);
});

test("a replay never counts down, and the last stage offers no next one", () => {
  const { screens, calls } = screensWith();
  screens.showResults(RESULT, { next: NEXT });
  screens.update(tallyDuration(RESULT) + 0.01);
  screens.update(ARENA_FLOW.nextSeconds * 2);
  assert.deepEqual(calls, []);
  screens.showResults(RESULT, { next: null, last: true, lastText: ARENA_SCREEN_LABELS.storyDone, nextSeconds: ARENA_FLOW.nextSeconds });
  screens.update(tallyDuration(RESULT) + 0.01);
  screens.update(ARENA_FLOW.nextSeconds * 2);
  assert.deepEqual(calls, []);
  assert.deepEqual([screens.nextButton.hidden, screens.snapshot().last], [true, true]);
});
