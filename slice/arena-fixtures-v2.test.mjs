import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { createArenaSlice, stageRevision, stepArenaSlice } from "./arena-slice.mjs";
import { arenaHash, hydrateArenaCampaignSnapshot } from "./arena-snapshot.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { createStageBot } from "./sim-harness.mjs";

const SPECS = new Map([
  [1, { hash: "c1e9b1d661ee7209", bot: "defender", cut: 480 }],
  [2, { hash: "299d873b6b8bd52d", bot: "escort", cut: 480 }],
  [3, { hash: "ad0800be03175b88", bot: "breach", cut: 480 }],
  [4, { hash: "b2f7a8f847fa638b", bot: "hold", cut: 480 }],
  [5, { hash: "0e7a333911a71210", bot: "breach", cut: 778 }],
  [6, { hash: "78d680bc0587574b", bot: "escort", cut: 720 }],
  [7, { hash: "2203ba7fa16d555b", bot: "breach", cut: 480 }],
  [8, { hash: "3f7d3b735d0f94be", bot: "hold", cut: 480 }],
  [9, { hash: "4a8c109763cd64ac", bot: "escort", cut: 480 }],
  [10, { hash: "6f29f699e5c4d179", bot: "defender", cut: 485 }],
]);

function fixture(name) {
  return JSON.parse(readFileSync(new URL(`./fixtures/v2/${name}`, import.meta.url), "utf8"));
}

test("one committed mid-fight version-2 fixture per arena stage hydrates and resumes to the uninterrupted hash", () => {
  const names = readdirSync(new URL("./fixtures/v2/", import.meta.url)).filter((name) => name.endsWith(".json")).sort();
  assert.deepEqual(names, [...SPECS.keys()].map((level) => `v2-stage-${String(level).padStart(2, "0")}.json`));
  for (const entry of ARENA_REGISTRY) {
    const spec = SPECS.get(entry.number);
    const name = `v2-stage-${String(entry.number).padStart(2, "0")}.json`;
    const wire = fixture(name);
    assert.equal(wire.version, 2, name);
    assert.equal(wire.kind, "campaign", name);
    assert.equal(wire.screen, "play", name);
    assert.equal(wire.level, entry.number, name);
    assert.equal(wire.arena.stage, entry.stage.id, name);
    assert.equal(wire.arena.revision, stageRevision(entry.stage), `${name}: regenerate the fixture for the current stage content`);

    const hydrated = hydrateArenaCampaignSnapshot(wire);
    assert.equal(hydrated.stageStart, false, `${name}: fixture must not fall back to the stage start`);
    assert.ok(hydrated.arena.state.enemies.length > 0, `${name}: fixture is not mid-fight`);
    assert.ok(hydrated.arena.state.score > 0, `${name}: fixture has no earned score`);
    assert.equal(hydrated.arena.state.outcome, null, name);

    const uninterrupted = createArenaSlice(entry.stage, { seed: 100 + entry.number });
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
