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
  ["stage-04", { hash: "dcfecc319d8af0d3", bot: "hold", cut: 960 }],
  ["stage-05", { hash: "86fe50556c51de5c", bot: "breach", cut: 960 }],
  ["stage-06", { hash: "e390852178d4287c", bot: "escort", cut: 720 }],
  ["stage-07", { hash: "dee0aaf961482e39", bot: "breach", cut: 480 }],
  ["stage-08", { hash: "c55c0ace63a6faf6", bot: "hold", cut: 960 }],
  ["stage-09", { hash: "912b2f275269b206", bot: "escort", cut: 540 }],
  ["stage-10", { hash: "1f972675c70ea2e3", bot: "defender", cut: 900 }],
  ["south-gate", { hash: "da8900bb815b7185", bot: "stage", cut: 900 }],
  ["twin-towers", { hash: "fd0f70eca656bf78", bot: "stage", cut: 2400 }],
  ["ring-line", { hash: "9eee79174245be49", bot: "stage", cut: 1200 }],
  ["salt-lake", { hash: "40923c55efde1f98", bot: "stage", cut: 1500 }],
  ["oasis", { hash: "816258fca2468cf7", bot: "stage", cut: 900 }],
  ["twin-gorge", { hash: "67d6eb40f5d9216e", bot: "stage", cut: 2400 }],
  ["old-dam", { hash: "39e4f53e3a4f80c3", bot: "stage", cut: 900 }],
  ["three-ways", { hash: "3c44b2cf46b3a666", bot: "stage", cut: 2400 }],
  ["mist-lake", { hash: "6db4ac28b1945b3e", bot: "stage", cut: 900 }],
  ["rail-yard", { hash: "497d230dfcd3d20c", bot: "stage", cut: 1200 }],
  ["outer-wall", { hash: "2fee18415733449b", bot: "stage", cut: 1200 }],
  ["arsenal-avenue", { hash: "c2b866804b2fd15a", bot: "stage", cut: 2400 }],
  ["beachhead", { hash: "06010a10b913428a", bot: "stage", cut: 2400 }],
  ["rearguard", { hash: "3756affa5095be6f", bot: "stage", cut: 1200 }],
  ["twin-beacons", { hash: "9abb3b80bdf28659", bot: "stage", cut: 1200 }],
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
