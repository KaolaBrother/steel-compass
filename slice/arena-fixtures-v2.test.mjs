import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { createArenaSlice, stageRevision, stepArenaSlice } from "./game-slice.mjs";
import { arenaHash, hydrateArenaCampaignSnapshot } from "./arena-snapshot.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { createStageBot } from "./sim-harness.mjs";

const SPECS = new Map([
  ["stage-01", { hash: "a6620e4730455349", bot: "defender", cut: 480 }],
  ["stage-02", { hash: "07dbb03495040296", bot: "escort", cut: 900 }],
  ["stage-03", { hash: "fa129f22945ebdc2", bot: "breach", cut: 600 }],
  ["stage-04", { hash: "34fa1604b1f1cb3c", bot: "hold", cut: 960 }],
  ["stage-05", { hash: "a1aee5b233027ad1", bot: "breach", cut: 960 }],
  ["stage-06", { hash: "b76dca9a236a5fdb", bot: "escort", cut: 720 }],
  ["stage-07", { hash: "67d09a28d5d2a63f", bot: "breach", cut: 480 }],
  ["stage-08", { hash: "c55c0ace63a6faf6", bot: "hold", cut: 960 }],
  ["stage-09", { hash: "2a09ed88b7edfd89", bot: "escort", cut: 540 }],
  ["stage-10", { hash: "2e38c0c13e62d406", bot: "defender", cut: 900 }],
  ["south-gate", { hash: "d4876376e80595ea", bot: "stage", cut: 900 }],
  ["twin-towers", { hash: "b707ca19df0aea16", bot: "stage", cut: 2400 }],
  ["ring-line", { hash: "9eee79174245be49", bot: "stage", cut: 1200 }],
  ["salt-lake", { hash: "d963c6d06e077c08", bot: "stage", cut: 1500 }],
  ["oasis", { hash: "67b30038fae5b04c", bot: "stage", cut: 900 }],
  ["twin-gorge", { hash: "5dce110249336365", bot: "stage", cut: 2400 }],
  ["old-dam", { hash: "64ce4251d39549e2", bot: "stage", cut: 900 }],
  ["three-ways", { hash: "33eaead78e14bc85", bot: "stage", cut: 2400 }],
  ["mist-lake", { hash: "6db4ac28b1945b3e", bot: "stage", cut: 900 }],
  ["rail-yard", { hash: "497d230dfcd3d20c", bot: "stage", cut: 1200 }],
  ["outer-wall", { hash: "2fee18415733449b", bot: "stage", cut: 1200 }],
  ["arsenal-avenue", { hash: "02d8b4bb5129c239", bot: "stage", cut: 2400 }],
  ["beachhead", { hash: "7e9899e87682a6f6", bot: "stage", cut: 2400 }],
  ["rearguard", { hash: "2feed8f68acc8357", bot: "stage", cut: 1200 }],
  ["twin-beacons", { hash: "a50f0bd50ce21676", bot: "stage", cut: 1200 }],
]);

function fixture(name) {
  return JSON.parse(readFileSync(new URL(`./fixtures/v2/${name}`, import.meta.url), "utf8"));
}

test("one committed mid-fight version-2 fixture per arena stage hydrates and resumes to the uninterrupted hash", () => {
  const names = readdirSync(new URL("./fixtures/v2/", import.meta.url)).filter((name) => name.endsWith(".json")).sort();
  assert.deepEqual(names, [...SPECS.keys()].map((id) => `v2-${id}.json`).sort());
  for (const { stage } of ARENA_REGISTRY) assert.ok(SPECS.has(stage.id), `${stage.id}: record a mid-fight fixture for the new stage`);
  for (const entry of ARENA_REGISTRY) {
    const spec = SPECS.get(entry.stage.id);
    const name = `v2-${entry.stage.id}.json`;
    const wire = fixture(name);
    assert.equal(wire.version, 2, name);
    assert.equal(wire.kind, "campaign", name);
    assert.equal(wire.screen, "play", name);
    assert.equal(wire.level, entry.stage.level, name);
    assert.equal(wire.arena.stage, entry.stage.id, name);
    assert.deepEqual(wire.arena.mutators, [], name);
    assert.ok(Array.isArray(wire.medalEvents), name);
    assert.equal(wire.arena.revision, stageRevision(entry.stage), `${name}: regenerate the fixture for the current stage content`);

    const hydrated = hydrateArenaCampaignSnapshot(wire);
    assert.equal(hydrated.stageStart, false, `${name}: fixture must not fall back to the stage start`);
    assert.ok(hydrated.arena.state.enemies.length > 0, `${name}: fixture is not mid-fight`);
    assert.ok(hydrated.arena.state.score > 0, `${name}: fixture has no earned score`);
    assert.equal(hydrated.arena.state.outcome, null, name);
    assert.deepEqual(hydrated.medalEvents, wire.medalEvents, name);

    const uninterrupted = createArenaSlice(entry.stage, { seed: 100 + entry.stage.level });
    const openingBot = createStageBot(spec.bot);
    for (let k = 0; k < spec.cut; k += 1) stepArenaSlice(uninterrupted, openingBot(uninterrupted));
    assert.equal(arenaHash(hydrated.arena), spec.hash, `${name}: fixture does not hydrate to its recorded hash`);
    assert.equal(arenaHash(uninterrupted), spec.hash, `${name}: deterministic opening no longer reaches the recorded hash`);

    const uninterruptedBot = createStageBot(spec.bot);
    const resumedBot = createStageBot(spec.bot);
    for (let k = 0; k < 120; k += 1) {
      stepArenaSlice(uninterrupted, uninterruptedBot(uninterrupted));
      stepArenaSlice(hydrated.arena, resumedBot(hydrated.arena));
    }
    assert.equal(arenaHash(hydrated.arena), arenaHash(uninterrupted), `${name}: resumed stage diverges from the uninterrupted run`);
  }
});
