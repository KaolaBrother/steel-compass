import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

import { createArenaSlice, stepArenaSlice } from "./arena-slice.mjs";
import {
  ARENA_CAMPAIGN_KIND,
  ARENA_SNAPSHOT_VERSION,
  arenaHash,
  captureArenaCampaignSnapshot,
  hydrateArenaCampaignSnapshot,
  readSnapshot,
} from "./arena-snapshot.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { STAGE_01_ENCOUNTER } from "./arenas/stage-01.mjs";
import { STAGE_02_ENCOUNTER } from "./arenas/stage-02.mjs";
import { createCampaign } from "./campaign.mjs";
import { SnapshotError } from "./campaign-snapshot.mjs";
import { ACTIONS } from "./screens.mjs";
import { STAKES } from "./stakes.mjs";
import { createStageBot } from "./sim-harness.mjs";
import { MUTATOR_ORDER, applyMutators } from "./mutators.mjs";

function fixture(name) {
  return JSON.parse(readFileSync(new URL(`./fixtures/v1/${name}`, import.meta.url), "utf8"));
}

test("a version-2 campaign snapshot embeds the arena snapshot and resumes exactly", () => {
  const sim = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 7 });
  const bot = createStageBot("hunter");
  for (let k = 0; k < 300; k += 1) stepArenaSlice(sim, bot(sim));
  const wire = captureArenaCampaignSnapshot(sim, { screen: "play" });
  assert.equal(wire.version, ARENA_SNAPSHOT_VERSION);
  assert.equal(wire.kind, ARENA_CAMPAIGN_KIND);
  assert.equal(wire.screen, "play");
  assert.equal(wire.level, 1);
  assert.equal(wire.score, sim.state.score);
  assert.equal(wire.lives, sim.state.pickups.lives);
  assert.equal(wire.arena.kind, "arena");
  assert.equal(wire.arena.stage, STAGE_01_ENCOUNTER.id);

  const hydrated = hydrateArenaCampaignSnapshot(JSON.parse(JSON.stringify(wire)));
  assert.equal(hydrated.sourceVersion, 2);
  assert.equal(hydrated.stageStart, false);
  assert.equal(hydrated.arena.stage, STAGE_01_ENCOUNTER);
  assert.equal(arenaHash(hydrated.arena), arenaHash(sim));

  const ahead = createStageBot("hunter");
  const behind = createStageBot("hunter");
  for (let k = 0; k < 180; k += 1) {
    stepArenaSlice(sim, ahead(sim));
    stepArenaSlice(hydrated.arena, behind(hydrated.arena));
  }
  assert.equal(arenaHash(hydrated.arena), arenaHash(sim));

  const read = readSnapshot(JSON.parse(JSON.stringify(wire)));
  assert.equal(read.version, 2);
  assert.equal(read.kind, ARENA_CAMPAIGN_KIND);
  assert.equal(read.campaign.arena.state.step, sim.state.step - 180);
});

test("every committed v1 fixture reads as an arena stage restart with its saved score and lives", () => {
  const names = readdirSync(new URL("./fixtures/v1/", import.meta.url)).filter((name) => name.endsWith(".json")).sort();
  assert.equal(names.length, 10);
  for (const name of names) {
    const wire = fixture(name);
    const hydrated = hydrateArenaCampaignSnapshot(wire);
    assert.equal(hydrated.sourceVersion, 1, name);
    assert.equal(hydrated.stageStart, true, name);
    assert.equal(hydrated.level, wire.level, name);
    assert.equal(hydrated.score, wire.slice.score, name);
    assert.equal(hydrated.lives, Math.min(STAKES.maxLives, wire.slice.lives), name);
    assert.equal(hydrated.arena.stage.level, wire.level, name);
    assert.equal(hydrated.arena.state.step, 0, name);
    assert.equal(hydrated.arena.state.score, wire.slice.score, name);
    assert.equal(hydrated.arena.state.pickups.lives, Math.min(STAKES.maxLives, wire.slice.lives), name);
    assert.equal(hydrated.arena.state.enemies.length, 0, name);
    assert.equal(hydrated.screen, wire.screen === "paused" ? "paused" : "play", name);
  }
});

test("a v1 stage-2 save maps to the registered second arena stage, not the proving stage", () => {
  const campaign = createCampaign({ enemySeed: 22 });
  campaign.action({ type: ACTIONS.selectLevel, level: 2 });
  for (let k = 0; k < 20; k += 1) campaign.step({ direction: "up", fire: k % 7 === 0 }, 1 / 30);
  const hydrated = hydrateArenaCampaignSnapshot(JSON.parse(JSON.stringify(campaign.capture())));
  assert.equal(hydrated.arena.stage, STAGE_02_ENCOUNTER);
  assert.equal(hydrated.level, 2);
});

test("a version-2 save inside each boss duel hydrates and continues exactly", () => {
  for (const entry of ARENA_REGISTRY.filter((e) => [4, 7, 10].includes(e.number))) {
    const sim = createArenaSlice(entry.stage, { seed: 44, phase: entry.stage.phases.length - 1 });
    sim.state.player.invincible = Infinity;
    sim.state.player.invincibleSource = null;
    for (let k = 0; k < 1320; k += 1) stepArenaSlice(sim, null);
    assert.equal(sim.state.duel?.stage, "fight", entry.stage.id);
    const hydrated = hydrateArenaCampaignSnapshot(JSON.parse(JSON.stringify(captureArenaCampaignSnapshot(sim, { screen: "play" }))));
    assert.equal(hydrated.stageStart, false, entry.stage.id);
    assert.equal(arenaHash(hydrated.arena), arenaHash(sim), entry.stage.id);
    for (let k = 0; k < 180; k += 1) {
      stepArenaSlice(sim, null);
      stepArenaSlice(hydrated.arena, null);
    }
    assert.equal(arenaHash(hydrated.arena), arenaHash(sim), entry.stage.id);
  }
});


test("a mutator-run snapshot hydrates the same stage variant exactly", () => {
  for (const picked of [["mirror"], ["elite", "ironRain", "blackout", "rush"]]) {
    const ids = MUTATOR_ORDER.filter((id) => picked.includes(id));
    const stage = applyMutators(STAGE_01_ENCOUNTER, ids);
    const sim = createArenaSlice(stage, { seed: 9 });
    const bot = createStageBot("defender");
    for (let k = 0; k < 180; k += 1) stepArenaSlice(sim, bot(sim));
    const wire = captureArenaCampaignSnapshot(sim, { screen: "play" });
    assert.deepEqual(wire.arena.mutators, ids);
    const hydrated = hydrateArenaCampaignSnapshot(JSON.parse(JSON.stringify(wire)));
    assert.equal(hydrated.stageStart, false);
    assert.deepEqual(hydrated.arena.stage.mutators?.ids ?? [], ids);
    assert.equal(arenaHash(hydrated.arena), arenaHash(sim));
    const ahead = createStageBot("defender");
    const behind = createStageBot("defender");
    for (let k = 0; k < 120; k += 1) {
      stepArenaSlice(sim, ahead(sim));
      stepArenaSlice(hydrated.arena, behind(hydrated.arena));
    }
    assert.equal(arenaHash(hydrated.arena), arenaHash(sim));
  }
});


test("a campaign snapshot carries medal events and a stage restart discards them", () => {
  const sim = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 5 });
  const medalEvents = [
    { type: "style-kill", kind: "crush", target: 12, at: 4.5 },
    { type: "player-destroyed", phase: 0, at: 8 },
  ];
  const wire = captureArenaCampaignSnapshot(sim, { screen: "play", medalEvents });
  assert.deepEqual(wire.medalEvents, medalEvents);
  assert.notEqual(wire.medalEvents, medalEvents);
  const hydrated = hydrateArenaCampaignSnapshot(JSON.parse(JSON.stringify(wire)));
  assert.deepEqual(hydrated.medalEvents, medalEvents);
  const stale = JSON.parse(JSON.stringify(wire));
  stale.arena.revision = "stale-revision";
  const restarted = hydrateArenaCampaignSnapshot(stale);
  assert.equal(restarted.stageStart, true);
  assert.deepEqual(restarted.medalEvents, []);
  assert.throws(
    () => hydrateArenaCampaignSnapshot({ ...wire, medalEvents: null }),
    (error) => error instanceof SnapshotError && error.code === "invalid-shape",
  );
});

test("malformed campaign envelopes and mismatched summaries are rejected by code", () => {
  const sim = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 3 });
  const wire = captureArenaCampaignSnapshot(sim, { screen: "play" });
  for (const [label, mutated, code] of [
    ["kind", { ...wire, kind: "arena" }, "invalid-shape"],
    ["screen", { ...wire, screen: "intro" }, "invalid-checkpoint"],
    ["terminal", { ...wire, screen: "complete" }, "invalid-checkpoint"],
    ["score", { ...wire, score: -1 }, "invalid-number"],
    ["lives", { ...wire, lives: 0 }, "invalid-number"],
    ["summary", { ...wire, score: wire.score + 1 }, "invalid-checkpoint"],
    ["unknown mutator", { ...wire, arena: { ...wire.arena, mutators: ["bogus"] } }, "invalid-shape"],
    ["mutator mismatch", { ...wire, arena: { ...wire.arena, mutators: ["elite"] } }, "invalid-checkpoint"],
    ["version", { ...wire, version: 3 }, "unsupported-version"],
  ]) {
    assert.throws(
      () => hydrateArenaCampaignSnapshot(mutated),
      (error) => error instanceof SnapshotError && error.code === code,
      label,
    );
  }
});
