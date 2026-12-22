import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { validateStage } from "./ai/director.mjs";
import { compileArena } from "./arena/compile.mjs";
import { STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { ARENA_STAGES } from "./arena-snapshot.mjs";
import { CHAPTERS, chapterGroups, chapterOf, opensChapter } from "./arenas/chapters.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { ARENA_REGISTRY, LEGACY_STAGE_IDS, nextRegisteredStage, registeredStage } from "./arenas/registry.mjs";
import { STAGE_01_ENCOUNTER } from "./arenas/stage-01.mjs";
import { TEN_STAGES, withNewStages } from "./fixtures/ten-stages.mjs";
import { createGauntlet, gauntletDay } from "./gauntlet.mjs";
import { PICKUP_TYPES, canonicalPickupType } from "./pickups.mjs";
import { chineseNumber } from "./screens.mjs";
import { CAMPAIGN_SIM } from "./sim-harness.mjs";

test("every registered stage compiles, passes the arena rules and the director's check, and is numbered by its place", () => {
  assert.ok(ARENA_REGISTRY.length >= 1);
  const ids = new Set();
  for (const [index, entry] of ARENA_REGISTRY.entries()) {
    assert.equal(entry.number, index + 1);
    assert.ok(!ids.has(entry.stage.id), `${entry.stage.id} is registered twice`);
    ids.add(entry.stage.id);
    assert.match(entry.title, /[一-鿿]/, `stage ${entry.number} has a Chinese title`);
    assert.equal(typeof entry.hour, "string");
    const compiled = compileArena(entry.stage.arena);
    assert.deepEqual(evaluateArena(entry.stage.arena, { only: STAGE_RULE_NAMES }).failures, [], `stage ${entry.number} arena rules`);
    assert.deepEqual(validateStage(entry.stage, compiled).problems, [], `stage ${entry.number} encounter`);
  }
});

const withMiddleStage = () => withNewStages(TEN_STAGES, 3, TEN_STAGES[2]);

test("every number of an old save names a registered stage, and the table never grows", () => {
  assert.deepEqual(Object.keys(LEGACY_STAGE_IDS), ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
  for (const id of Object.values(LEGACY_STAGE_IDS)) assert.ok(registeredStage(id), id);
});

test("a stage put in the middle moves the numbers after it, in the titles, the next stage and the expedition", () => {
  const registry = withMiddleStage();
  assert.deepEqual(registry.map((entry) => entry.number), registry.map((_, index) => index + 1));
  assert.equal(registeredStage(4, registry).stage.id, "stage-new");
  assert.equal(registeredStage("stage-04", registry).number, 5);
  assert.equal(registeredStage("stage-04", registry).title, `第五关 · ${TEN_STAGES[3].name}`);
  assert.equal(registry.at(-1).title, `第十一关 · ${TEN_STAGES.at(-1).name}`);
  assert.equal(nextRegisteredStage(3, registry).stage.id, "stage-new");
  assert.equal(nextRegisteredStage(registry.length, registry), null);
  const run = createGauntlet({ day: gauntletDay("2026-01-05"), registry, state: { index: registry.length - 1, cleared: registry.length - 1, score: 1, lives: 1, time: 1, outcome: null, carry: null } });
  assert.equal(run.entry().stage.id, TEN_STAGES.at(-1).stage.id);
});

test("the five chapters hold every stage in order, and a new stage joins its chapter by its registry line", () => {
  assert.deepEqual(CHAPTERS.map((chapter) => chapter.title), ["第一章 · 老城", "第二章 · 大漠", "第三章 · 雾河", "第四章 · 铁城", "第五章 · 围城"]);
  for (const chapter of CHAPTERS) assert.match(chapter.line, /^[一-鿿，。]{8,30}$/);
  for (const registry of [ARENA_REGISTRY, withMiddleStage()]) {
    const groups = chapterGroups(registry);
    assert.deepEqual(groups.flatMap((chapter) => chapter.entries), [...registry], "chapters follow the registry without a gap");
    for (const chapter of groups) {
      for (const [index, entry] of chapter.entries.entries()) {
        assert.equal(chapterOf(entry).id, chapter.id);
        assert.equal(opensChapter(entry, registry), index === 0);
      }
    }
  }
  const second = chapterGroups(withMiddleStage())[1];
  assert.deepEqual(second.entries.map((entry) => entry.stage.id), ["stage-03", "stage-new", "stage-04"]);
});

test("stage numbers read in Chinese past ten", () => {
  assert.deepEqual([1, 9, 10, 11, 19, 20, 25, 99, 100].map(chineseNumber), ["一", "九", "十", "十一", "十九", "二十", "二十五", "九十九", "100"]);
});

test("stage 1 is Market Plaza, and a stage is found by number or by id", () => {
  assert.equal(ARENA_REGISTRY[0].number, 1);
  assert.equal(ARENA_REGISTRY[0].stage, STAGE_01_ENCOUNTER);
  assert.equal(registeredStage(1), ARENA_REGISTRY[0]);
  assert.equal(registeredStage("1"), ARENA_REGISTRY[0]);
  assert.equal(registeredStage("stage-01"), ARENA_REGISTRY[0]);
  assert.equal(registeredStage(99), null);
  assert.equal(registeredStage("proving-two-phase"), null);
});

test("the next stage follows registry order and the last stage has none", () => {
  const two = [...ARENA_REGISTRY, { number: ARENA_REGISTRY.at(-1).number + 1, stage: PROVING_STAGE, title: "试车场", hour: "sun" }];
  for (let i = 0; i + 1 < two.length; i += 1) assert.equal(nextRegisteredStage(two[i].number, two).stage, two[i + 1].stage);
  assert.equal(nextRegisteredStage(two.at(-1).number, two), null);
  assert.equal(nextRegisteredStage(ARENA_REGISTRY.at(-1).number), null);
  assert.equal(nextRegisteredStage(99, two), null);
});

test("the page, the map, the gauntlet and the snapshot read the registry and import no stage of their own", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const page = [read("../web/arena/game.mjs"), read("../web/arena/stage-route.mjs"), read("../web/arena/checkpoint.mjs"), read("../web/arena/campaign-map.mjs")];
  const tools = [read("./arena-map.mjs"), read("./gauntlet.mjs"), read("./arena-snapshot.mjs")];
  for (const text of page.slice(1)) assert.match(text, /from "\.\.\/\.\.\/slice\/arenas\/registry\.mjs"/);
  for (const text of tools) assert.match(text, /from "\.\/arenas\/registry\.mjs"/);
  for (const text of [...page, ...tools]) assert.doesNotMatch(text, /arenas\/stage-\d+\.mjs/);
  for (const entry of ARENA_REGISTRY) assert.ok(ARENA_STAGES.includes(entry.stage), `snapshots hydrate stage ${entry.number}`);
});

test("every pickup type is carried somewhere in the campaign, and each stage drops a support charge and at most six pickups", () => {
  const carried = new Set();
  for (const entry of ARENA_REGISTRY) {
    const types = entry.stage.phases.flatMap((phase) => phase.beats.flatMap((beat) => beat.units.map((u) => u.carrier ?? null).filter((c) => c !== null)));
    assert.ok(types.includes("support-charge"), `stage ${entry.number} drops no support charge`);
    assert.ok(types.length <= 6, `stage ${entry.number} drops ${types.length} pickups`);
    for (const type of types) {
      assert.equal(canonicalPickupType(type), type, `stage ${entry.number} carries unknown pickup ${type}`);
      carried.add(type);
    }
  }
  assert.deepEqual([...carried].sort(), [...PICKUP_TYPES].sort());
});

test("every par is a whole 5 s step between one and four minutes: a rescue, a push and a train run take different times, but no stage is over in a blink or drags", () => {
  for (const { number, stage } of ARENA_REGISTRY) {
    assert.equal(stage.par % CAMPAIGN_SIM.parStep, 0, `stage ${number} par ${stage.par}`);
    assert.ok(stage.par >= 60 && stage.par <= 240, `stage ${number} par ${stage.par}`);
  }
});

test("one light has one hour on the stage card", () => {
  const hours = new Map();
  for (const { theme, hour, name } of ARENA_REGISTRY) {
    if (!hours.has(theme)) hours.set(theme, hour);
    assert.equal(hour, hours.get(theme), name);
  }
});
