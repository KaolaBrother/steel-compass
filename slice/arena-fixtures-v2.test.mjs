import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { createArenaSlice, stageRevision, stepArenaSlice } from "./game-slice.mjs";
import { arenaHash, hydrateArenaCampaignSnapshot } from "./arena-snapshot.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { createStageBot } from "./sim-harness.mjs";

const SPECS = new Map([
  ["stage-01", { hash: "a6620e4730455349", bot: "defender", cut: 480 }],
  ["stage-02", { hash: "2dd3ace7246860b2", bot: "escort", cut: 900 }],
  ["stage-03", { hash: "fa129f22945ebdc2", bot: "breach", cut: 600 }],
  ["stage-04", { hash: "edaacae85c50a334", bot: "hold", cut: 960 }],
  ["stage-05", { hash: "637472bdf294c27b", bot: "breach", cut: 960 }],
  ["stage-06", { hash: "c5d7e3e7cee3850d", bot: "escort", cut: 720 }],
  ["stage-07", { hash: "dd4edb743179f68c", bot: "breach", cut: 480 }],
  ["stage-08", { hash: "c4e73ff1a8548295", bot: "hold", cut: 960 }],
  ["stage-09", { hash: "306f1a051a0390e3", bot: "escort", cut: 540 }],
  ["stage-10", { hash: "70fa3552bba6a994", bot: "defender", cut: 900 }],
  ["south-gate", { hash: "bd318fe3fcce5d51", bot: "stage", cut: 900 }],
  ["twin-towers", { hash: "8d033ab169c667da", bot: "stage", cut: 2400 }],
  ["ring-line", { hash: "d3ef8fc73b687522", bot: "stage", cut: 1200 }],
  ["salt-lake", { hash: "fca3f5a43ee6ea96", bot: "stage", cut: 1500 }],
  ["oasis", { hash: "5984b7bdc56a1560", bot: "stage", cut: 900 }],
  ["twin-gorge", { hash: "15335a0eb27ab30b", bot: "stage", cut: 2400 }],
  ["old-dam", { hash: "fa505f9e904bbcae", bot: "stage", cut: 900 }],
  ["three-ways", { hash: "c9ea0860aa147272", bot: "stage", cut: 2400 }],
  ["mist-lake", { hash: "a39483258dde1ab4", bot: "stage", cut: 900 }],
  ["rail-yard", { hash: "a0889dc128d7fcd3", bot: "stage", cut: 1200 }],
  ["outer-wall", { hash: "3c0eadd2ffff6e9c", bot: "stage", cut: 1200 }],
  ["arsenal-avenue", { hash: "dd502c0c8b36467f", bot: "stage", cut: 2400 }],
  ["beachhead", { hash: "ff46cca60278131a", bot: "stage", cut: 2400 }],
  ["rearguard", { hash: "00510104bf93f3b3", bot: "stage", cut: 1200 }],
  ["twin-beacons", { hash: "59b6b3ab510449ea", bot: "stage", cut: 1200 }],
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
