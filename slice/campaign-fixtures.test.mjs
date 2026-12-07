import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createCampaign, restoreCampaignSnapshot } from "./campaign.mjs";
import {
  SNAPSHOT_V1_DEFAULTS,
  SNAPSHOT_VERSION,
  SnapshotError,
  hydrateCampaignSnapshot,
  stageContentRevision,
} from "./campaign-snapshot.mjs";
import { ENCOUNTERS } from "./encounters.mjs";
import { stage3MidFightOnCurrentContent } from "./fixtures/stage3-current.mjs";
import { ACTIONS, SCREENS } from "./screens.mjs";
import { STAGES } from "./stage-layouts.mjs";

const DT = 1 / 30;

function loadFixture(name) {
  return JSON.parse(readFileSync(new URL(`./fixtures/v1/${name}.json`, import.meta.url), "utf8"));
}

function jsonRoundTrip(value) {
  return JSON.parse(JSON.stringify(value));
}

function stageStartAsserts(hydrated, level, score, lives, label) {
  assert.equal(hydrated.stageStart, true, label);
  assert.equal(hydrated.level, level, label);
  assert.equal(hydrated.screen, SCREENS.playing, label);
  assert.equal(hydrated.slice.score, score, label);
  assert.equal(hydrated.slice.lives, lives, label);
  assert.equal(hydrated.slice.enemies.length, 0, label);
  assert.equal(hydrated.slice.wave.active, 0, label);
  assert.equal(hydrated.slice.wave.remaining, ENCOUNTERS[level - 1].roster.length, label);
}

test("the three committed v1 fixtures hydrate on the current layouts and re-capture is stable", () => {
  const stage3 = stage3MidFightOnCurrentContent();
  const h3 = hydrateCampaignSnapshot(stage3);
  assert.equal(h3.stageStart, false);
  assert.equal(h3.level, 3);
  assert.equal(h3.screen, SCREENS.playing);
  assert.equal(h3.slice.score, 740);
  assert.equal(h3.slice.lives, 9);
  assert.deepEqual(
    h3.slice.enemies.filter((enemy) => enemy.frozen).map((enemy) => enemy.id).sort(),
    ["enemy-1", "enemy-2"],
  );
  assert.equal(h3.slice.activeBonuses.length, 1);
  assert.equal(h3.slice.activeBonuses[0].type, "freeze-enemies");
  assert.equal(h3.slice.stage.walls.get("5,3").alive, false);
  assert.equal(h3.slice.stage.walls.get("1,5").missileHits, 1);

  const stage7 = loadFixture("v1-stage7-marshal-duel");
  const h7 = hydrateCampaignSnapshot(stage7);
  assert.equal(h7.stageStart, false);
  const marshal = h7.slice.enemies.find((enemy) => enemy.variant === "boss");
  assert.ok(marshal !== undefined && marshal.alive, "the marshal boss is missing");
  assert.equal(marshal.encounter, "marshal");
  assert.deepEqual(marshal.duel, { encounter: "marshal", phase: 0, pendingPhase: null, cycle: 1 });

  const stage5 = loadFixture("v1-stage5-level-complete");
  assert.notEqual(stage5.slice.stage.revision, stageContentRevision(STAGES[4]));
  stageStartAsserts(hydrateCampaignSnapshot(stage5), 5, 1050, 9, "stage-5 level-complete save");

  for (const [name, fixture] of [
    ["v1-stage3-mid-fight", stage3MidFightOnCurrentContent()],
    ["v1-stage7-marshal-duel", stage7],
    ["v1-stage5-level-complete", stage5],
  ]) {
    const wire = jsonRoundTrip(restoreCampaignSnapshot(fixture).capture());
    assert.equal(wire.version, SNAPSHOT_VERSION);
    const again = jsonRoundTrip(restoreCampaignSnapshot(wire).capture());
    assert.deepEqual(again, wire, `${name} capture did not reach a fixed point`);
  }
});

test("a swapped stage layout lands the matching fixture at the start of that stage with its score and lives", () => {
  const snapshot = stage3MidFightOnCurrentContent();
  const swapped = STAGES.map((stage) => (stage.level === 3
    ? { ...stage, table: STAGES[3].table, cells: STAGES[3].cells }
    : stage));

  const hydrated = hydrateCampaignSnapshot(snapshot, { stages: swapped });
  stageStartAsserts(hydrated, 3, snapshot.slice.score, 9);
  assert.equal(hydrated.slice.stage.table, STAGES[3].table);
});

test("every stale stage-content kind hydrates to stage start instead of throwing", () => {
  const snapshot = stage3MidFightOnCurrentContent();
  const { score } = snapshot.slice;
  const cases = [
    ["revision differs", { ...snapshot, slice: { ...snapshot.slice, stage: { ...snapshot.slice.stage, revision: stageContentRevision(STAGES[2]) + 1 } } }],
    ["table differs", { ...snapshot, slice: { ...snapshot.slice, stage: { ...snapshot.slice.stage, table: "LEVEL_4_MAP" } } }],
    ["unknown wall key", { ...snapshot, slice: { ...snapshot.slice, stage: { ...snapshot.slice.stage, wallChanges: { "0,0": { alive: false, health: 0, missileHits: 0 } } } } }],
    ["impossible wall state", { ...snapshot, slice: { ...snapshot.slice, stage: { ...snapshot.slice.stage, wallChanges: { "6,12": { alive: false, health: 0, missileHits: 0 } } } } }],
    ["encounter revision differs", { ...snapshot, slice: { ...snapshot.slice, wave: { ...snapshot.slice.wave, encounter: { level: 3, revision: 99 } } } }],
    ["roster cursor past the roster", { ...snapshot, slice: { ...snapshot.slice, wave: { ...snapshot.slice.wave, remaining: ENCOUNTERS[2].roster.length + 1 } } }],
  ];
  for (const [label, mutated] of cases) {
    stageStartAsserts(hydrateCampaignSnapshot(mutated), 3, score, 9, label);
  }
});

test("the changed-stage-1 save lands at stage start with its recorded score and lives", () => {
  const snapshot = loadFixture("v1-stage1-brick-courtyard");
  assert.notEqual(snapshot.slice.stage.revision, stageContentRevision(STAGES[0]));
  const hydrated = hydrateCampaignSnapshot(snapshot);
  stageStartAsserts(hydrated, 1, snapshot.slice.score, snapshot.slice.lives, "stage-1 content revision");
});

test("saves from the old stages 3 and 4 land at stage start with their recorded score and lives", () => {
  for (const [name, level] of [["v1-stage3-mid-fight", 3], ["v1-stage4-canal-bridge", 4]]) {
    const snapshot = loadFixture(name);
    const hydrated = hydrateCampaignSnapshot(snapshot);
    stageStartAsserts(hydrated, level, snapshot.slice.score, Math.min(9, snapshot.slice.lives), name);
  }
});

test("the changed-stage-5 and stage-6 saves land at stage start with their recorded score and lives", () => {
  for (const [name, level] of [["v1-stage5-river-fortress", 5], ["v1-stage6-dusk-forest", 6]]) {
    const snapshot = loadFixture(name);
    assert.equal(snapshot.screen, SCREENS.playing);
    assert.ok(snapshot.slice.enemies.length > 0, `${name} is a mid-fight save`);
    assert.notEqual(snapshot.slice.stage.revision, stageContentRevision(STAGES[level - 1]));
    stageStartAsserts(hydrateCampaignSnapshot(snapshot), level, snapshot.slice.score, snapshot.slice.lives, `stage-${level} content revision`);
  }
});

test("a later-added field reads with its recorded default and malformed or unknown-version envelopes are still rejected", () => {
  const snapshot = stage3MidFightOnCurrentContent();
  const legacy = jsonRoundTrip(snapshot);
  delete legacy.slice.abilityCharges;
  delete legacy.slice.heavyShell;
  delete legacy.slice.eagleWard;
  const hydrated = hydrateCampaignSnapshot(legacy);
  assert.equal(hydrated.stageStart, false);
  assert.deepEqual(hydrated.slice.abilityCharges, SNAPSHOT_V1_DEFAULTS.abilityCharges);
  assert.equal(hydrated.slice.heavyShell, SNAPSHOT_V1_DEFAULTS.heavyShell);
  assert.equal(hydrated.slice.eagleWard, SNAPSHOT_V1_DEFAULTS.eagleWard);

  assert.throws(
    () => hydrateCampaignSnapshot({ ...snapshot, version: 99 }),
    (error) => error instanceof SnapshotError && error.code === "unsupported-version",
  );
  assert.throws(
    () => hydrateCampaignSnapshot({ version: 1, screen: SCREENS.playing, level: 3 }),
    (error) => error instanceof SnapshotError && error.code === "invalid-number",
  );
  assert.throws(
    () => hydrateCampaignSnapshot({ ...snapshot, slice: undefined }),
    (error) => error instanceof SnapshotError && error.code === "invalid-shape",
  );
});

test("a save whose stage content is unchanged resumes exactly as before", () => {
  const campaign = createCampaign({ enemySeed: 0x5150 });
  campaign.action({ type: ACTIONS.selectLevel, level: 4 });
  for (let i = 0; i < 40; i += 1) {
    campaign.step({ direction: i % 3 === 0 ? "up" : "left", fire: i % 8 === 0 }, DT);
  }
  const wire = jsonRoundTrip(campaign.capture());

  const hydrated = hydrateCampaignSnapshot(wire);
  assert.equal(hydrated.stageStart, false);
  const restored = restoreCampaignSnapshot(wire, { enemySeed: 0x5150 });
  assert.equal(restored.level, 4);
  assert.deepEqual(restored.state, campaign.state);
  assert.equal(restored.slice.score, campaign.slice.score);
  assert.equal(restored.slice.time, campaign.slice.time);
});

test("saves from the old stages 9 and 10 land at stage start with their recorded score and lives", () => {
  for (const [name, level] of [["v1-stage9-moonlit-harbour", 9], ["v1-stage10-last-siege", 10]]) {
    const snapshot = loadFixture(name);
    assert.equal(snapshot.screen, SCREENS.playing);
    assert.ok(snapshot.slice.enemies.length > 0, `${name} is a mid-fight save`);
    assert.notEqual(snapshot.slice.stage.revision, stageContentRevision(STAGES[level - 1]));
    stageStartAsserts(hydrateCampaignSnapshot(snapshot), level, snapshot.slice.score, snapshot.slice.lives, `stage-${level} content revision`);
  }
});
