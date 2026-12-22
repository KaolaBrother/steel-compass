import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { createArenaSlice, stageRevision, stepArenaSlice } from "./game-slice.mjs";
import { arenaHash, hydrateArenaCampaignSnapshot } from "./arena-snapshot.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { createStageBot } from "./sim-harness.mjs";

const SPECS = new Map([
  ["stage-01", { hash: "7d862105975609ce", bot: "defender", cut: 480 }],
  ["stage-02", { hash: "755406770f429f64", bot: "escort", cut: 900 }],
  ["stage-03", { hash: "9249ce441c23a2e5", bot: "breach", cut: 600 }],
  ["stage-04", { hash: "17dda754b95f9093", bot: "hold", cut: 960 }],
  ["stage-05", { hash: "5eaaccf2daebef71", bot: "breach", cut: 960 }],
  ["stage-06", { hash: "16bdfe545998b3e2", bot: "escort", cut: 720 }],
  ["stage-07", { hash: "44a27210accce406", bot: "breach", cut: 480 }],
  ["stage-08", { hash: "8c83c285e0e57b87", bot: "hold", cut: 960 }],
  ["stage-09", { hash: "8e5ceeb9bd00a50b", bot: "escort", cut: 540 }],
  ["stage-10", { hash: "b0c71097403b5497", bot: "defender", cut: 900 }],
  ["south-gate", { hash: "33c43c8bae875ca5", bot: "stage", cut: 900 }],
  ["twin-towers", { hash: "1ee69ead2d9dc91b", bot: "stage", cut: 2400 }],
  ["ring-line", { hash: "9de197ade61b9468", bot: "stage", cut: 1200 }],
  ["salt-lake", { hash: "4523b728ff9d46a6", bot: "stage", cut: 1500 }],
  ["oasis", { hash: "30b14b19fb1549bf", bot: "stage", cut: 900 }],
  ["twin-gorge", { hash: "ad16d58bd27cfbb2", bot: "stage", cut: 2400 }],
  ["old-dam", { hash: "7abd2cf7068c659f", bot: "stage", cut: 900 }],
  ["three-ways", { hash: "722fc4cfa10affcd", bot: "stage", cut: 2400 }],
  ["mist-lake", { hash: "7ef949d117042a08", bot: "stage", cut: 900 }],
  ["rail-yard", { hash: "71524ebb751a63d6", bot: "stage", cut: 1200 }],
  ["outer-wall", { hash: "dd32e8366f91bb85", bot: "stage", cut: 1200 }],
  ["arsenal-avenue", { hash: "f5c1de806a5da589", bot: "stage", cut: 2400 }],
  ["beachhead", { hash: "9ef8ff41a2884390", bot: "stage", cut: 2400 }],
  ["rearguard", { hash: "ab31de73ecd0d2cc", bot: "stage", cut: 1200 }],
  ["twin-beacons", { hash: "939206bb4fcac3f8", bot: "stage", cut: 1200 }],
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
