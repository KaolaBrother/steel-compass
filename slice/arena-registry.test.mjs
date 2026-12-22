import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { validateStage } from "./ai/director.mjs";
import { compileArena } from "./arena/compile.mjs";
import { STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { ARENA_STAGES } from "./arena-snapshot.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { ARENA_REGISTRY, nextRegisteredStage, registeredStage } from "./arenas/registry.mjs";
import { STAGE_01_ENCOUNTER } from "./arenas/stage-01.mjs";
import { PICKUP_TYPES, canonicalPickupType } from "./pickups.mjs";

test("every registered stage compiles, passes the arena rules and the director's check, under a unique number", () => {
  assert.ok(ARENA_REGISTRY.length >= 1);
  const numbers = new Set();
  const ids = new Set();
  for (const entry of ARENA_REGISTRY) {
    assert.ok(Number.isInteger(entry.number) && entry.number >= 1, `${entry.number} is a stage number`);
    assert.ok(!numbers.has(entry.number), `stage ${entry.number} is registered twice`);
    assert.ok(!ids.has(entry.stage.id), `${entry.stage.id} is registered twice`);
    numbers.add(entry.number);
    ids.add(entry.stage.id);
    assert.match(entry.title, /[一-鿿]/, `stage ${entry.number} has a Chinese title`);
    assert.equal(typeof entry.hour, "string");
    const compiled = compileArena(entry.stage.arena);
    assert.deepEqual(evaluateArena(entry.stage.arena, { only: STAGE_RULE_NAMES }).failures, [], `stage ${entry.number} arena rules`);
    assert.deepEqual(validateStage(entry.stage, compiled).problems, [], `stage ${entry.number} encounter`);
  }
  assert.deepEqual([...numbers], [...numbers].sort((a, b) => a - b), "the registry is in stage order");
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

test("pars rise from stage 1 to the last stage", () => {
  for (let i = 1; i < ARENA_REGISTRY.length; i += 1) assert.ok(ARENA_REGISTRY[i].stage.par > ARENA_REGISTRY[i - 1].stage.par, `stage ${ARENA_REGISTRY[i].number} par ${ARENA_REGISTRY[i].stage.par} after ${ARENA_REGISTRY[i - 1].stage.par}`);
});
