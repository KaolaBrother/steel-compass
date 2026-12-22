import assert from "node:assert/strict";
import test from "node:test";

import { PROVING_STAGE } from "../slice/arenas/proving-stage.mjs";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { STAGE_01_ENCOUNTER } from "../slice/arenas/stage-01.mjs";
import { arenaRefusalModel } from "./arena/screens.mjs";
import { routeStage, stageHref, stagePageTitle, storyHref } from "./arena/stage-route.mjs";

const TWO = [ARENA_REGISTRY[0], { number: 2, stage: PROVING_STAGE, title: "第二关 · 试车场", hour: "sun" }];

test("no parameter and ?stage=1 both open stage 1", () => {
  for (const search of ["", "?seed=4", "?stage=1", "?stage=1&quality=full"]) {
    const route = routeStage(search);
    assert.equal(route.entry.number, 1, search);
    assert.equal(route.entry.stage, STAGE_01_ENCOUNTER, search);
  }
});

test("an unknown stage is refused with the stages that can be opened", () => {
  for (const asked of ["99", "0", "-1", "1.5", "abc", "", "01x"]) {
    const route = routeStage(`?stage=${asked}`);
    assert.equal(route.entry, null, asked);
    assert.equal(route.asked, asked);
    const model = arenaRefusalModel(route);
    assert.match(model.message, new RegExp(asked.replace(".", "\\.")));
    assert.deepEqual(model.choices.map((c) => c.href), ARENA_REGISTRY.map((e) => `?stage=${e.number}`));
    assert.match(model.title, /[一-鿿]/);
  }
});

test("the results lead to the next registered stage, and the last stage says it is last", () => {
  const first = routeStage("?stage=1", TWO);
  assert.equal(first.next.number, 2);
  assert.equal(first.last, false);
  const second = routeStage("?stage=2", TWO);
  assert.equal(second.entry.stage, PROVING_STAGE);
  assert.equal(second.next, null);
  assert.equal(second.last, true);
  assert.equal(routeStage("?stage=1").last, ARENA_REGISTRY.length === 1);
});

test("the registered stages follow stage 1 in order, and the last one says it is last", () => {
  assert.equal(routeStage("?stage=1").next.number, 2);
  assert.equal(routeStage("?stage=2").next.number, 3);
  assert.equal(routeStage("?stage=3").next.number, 4);
  assert.equal(routeStage("?stage=4").next.number, 5);
  assert.equal(routeStage("?stage=5").next.number, 6);
  assert.equal(routeStage("?stage=6").next.number, 7);
  assert.equal(routeStage("?stage=7").next.number, 8);
  assert.equal(routeStage("?stage=8").next.number, 9);
  assert.equal(routeStage("?stage=9").next.number, 10);
  const last = routeStage("?stage=10");
  assert.equal(last.next, null);
  assert.equal(last.last, true);
});

test("the next stage's address keeps the page options and drops the proving kit", () => {
  assert.equal(stageHref("?stage=1&seed=7&quality=full", 2), "?stage=2&seed=7&quality=full");
  assert.equal(stageHref("", 2), "?stage=2");
  assert.equal(stageHref("?kit=desert&theme=4&seed=3", 1), "?seed=3&stage=1");
  assert.equal(stageHref("?run=story&seed=3", 4), "?seed=3&stage=4", "a replay leaves the story");
  assert.equal(stagePageTitle("第一关 · 集市广场"), "钢铁罗盘 · 第一关 · 集市广场");
});

test("the story's address names no stage and keeps the page options", () => {
  assert.equal(storyHref(""), "?run=story");
  assert.equal(storyHref("?stage=3&seed=7&quality=low"), "?seed=7&quality=low&run=story");
  assert.equal(storyHref("?run=story"), "?run=story");
});

test("a stage opens by its id as well as by its number", () => {
  assert.equal(routeStage("?stage=stage-04").entry.number, 4);
  assert.equal(routeStage("?stage=stage-04").next.number, 5);
});
