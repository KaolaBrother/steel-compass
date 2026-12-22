import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createArenaSlice, stepArenaSlice } from "../slice/game-slice.mjs";
import { STAGE_01_ENCOUNTER } from "../slice/arenas/stage-01.mjs";
import { createStageBot } from "../slice/sim-harness.mjs";
import { FEEL_EVENTS, FEEL_KEYS, FEEL_TIERS, feelForEvent } from "./feel.mjs";

const NON_EVENT_TYPE_LITERALS = new Set(["mulberry32", "missile-explosion"]);

function emittedEventTypes() {
  const emitted = new Set();
  for (const dir of ["../slice/", "../slice/ai/"]) {
    const sliceDir = fileURLToPath(new URL(dir, import.meta.url));
    for (const file of readdirSync(sliceDir)) {
      if (!file.endsWith(".mjs") || file.endsWith(".test.mjs")) continue;
      for (const match of readFileSync(new URL(`${dir}${file}`, import.meta.url), "utf8").matchAll(/type:\s*"([a-z][a-z0-9-]*)"/g)) {
        if (!NON_EVENT_TYPE_LITERALS.has(match[1])) emitted.add(match[1]);
      }
    }
  }
  return emitted;
}

const COMPUTED_EVENT_TYPES = ["ally-spawned"];

test("the feel table names every event type the simulation emits, with an explicit none", () => {
  const emitted = emittedEventTypes();
  assert.ok(emitted.size > 40, `scanned ${emitted.size} event types`);
  for (const type of emitted) {
    assert.ok(Object.hasOwn(FEEL_EVENTS, type), `feel table has an entry for ${type}`);
  }
  for (const type of Object.keys(FEEL_EVENTS)) {
    assert.ok(emitted.has(type) || COMPUTED_EVENT_TYPES.includes(type), `feel table entry ${type} is an emitted event type`);
  }
  for (const [type, entry] of Object.entries(FEEL_EVENTS)) {
    assert.ok(entry === null || typeof entry === "function" || Object.hasOwn(FEEL_KEYS, entry), `${type} maps to a known key or none`);
  }
  for (const tier of Object.values(FEEL_KEYS)) assert.ok(Object.hasOwn(FEEL_TIERS, tier));

  const sim = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 0x95 });
  const bot = createStageBot("hunter");
  const seen = new Set();
  for (let i = 0; i < 1800; i += 1) {
    for (const event of stepArenaSlice(sim, bot(sim))) seen.add(event.type);
  }
  assert.ok(seen.size > 5);
  for (const type of seen) assert.ok(Object.hasOwn(FEEL_EVENTS, type), `played event ${type} is in the table`);
});

test("a hit on a friend or a friend's own shot gives the player no feedback", () => {
  const events = [
    { type: "tank-hit", faction: "player", damage: 1 },
    { type: "shot-fired", source: "player" },
    { type: "wall-hit", material: "steel", source: "player" },
    { type: "shell-ricochet" },
  ];
  for (const event of events) {
    assert.notEqual(feelForEvent(event).tier, "none", event.type);
    assert.deepEqual(feelForEvent({ ...event, friend: true }), { tier: "none", key: null });
    assert.deepEqual(feelForEvent({ ...event, helper: true }), { tier: "none", key: null });
  }
  for (const type of ["ally-spawned", "ally-destroyed", "wave-marched", "outpost-changed", "base-shield", "base-destroyed"]) assert.equal(feelForEvent({ type }).tier, "none", type);
});

test("tiers resolve to the documented stops", () => {
  assert.equal(feelForEvent({ type: "shot-fired", source: "player" }).tier, "light");
  assert.equal(feelForEvent({ type: "wall-hit", material: "masonry", source: "player" }).tier, "light");
  assert.equal(feelForEvent({ type: "style-kill", enemy: "e" }).tier, "light");
  assert.equal(feelForEvent({ type: "tank-hit", faction: "player", damage: 1 }).tier, "medium");
  assert.equal(feelForEvent({ type: "wall-hit", material: "steel", source: "player" }).tier, "medium");
  assert.equal(feelForEvent({ type: "boss-phase-changed" }).tier, "light");
  assert.equal(feelForEvent({ type: "boss-destroyed" }).tier, "light");
  assert.equal(feelForEvent({ type: "player-destroyed" }).tier, "heavy");
  assert.equal(feelForEvent({ type: "bomb-exploded" }).tier, "heavy");
  assert.equal(feelForEvent({ type: "enemy-spawned" }).tier, "none");
});
