import assert from "node:assert/strict";
import test from "node:test";

import {
  CAMPAIGN_GROUPS,
  CAMPAIGN_PHASES,
  campaignLevels,
  campaignNodes,
  openThrough,
  stageCard,
  stageName,
} from "./campaign-map.mjs";
import { STAGES } from "./stage-layouts.mjs";

test("the route keeps five groups of two stages in the order of the day", () => {
  assert.equal(CAMPAIGN_GROUPS.length, 5);
  assert.deepEqual(CAMPAIGN_GROUPS.map((group) => group.phase), [...CAMPAIGN_PHASES]);
  assert.deepEqual(
    CAMPAIGN_GROUPS.map((group) => group.stages),
    [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10]],
  );
  assert.deepEqual(campaignLevels(), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(campaignLevels(), STAGES.map((stage) => stage.level));
});

test("the open frontier clamps to the ten stages", () => {
  assert.equal(openThrough(0), 1);
  assert.equal(openThrough(3), 3);
  assert.equal(openThrough(99), 10);
  assert.equal(openThrough(1, true), 10);
});

test("the next open uncleared stage is the only highlighted node", () => {
  const nodes = campaignNodes({ unlockedThrough: 5, stars: { 1: 3, 2: 1, 3: 2, 4: 3 } });
  assert.equal(nodes.length, 10);
  assert.deepEqual(nodes.filter((node) => node.highlighted).map((node) => node.level), [5]);
  assert.deepEqual(nodes.filter((node) => node.locked).map((node) => node.level), [6, 7, 8, 9, 10]);
  assert.deepEqual(nodes.slice(0, 5).map((node) => node.stars), [3, 1, 2, 3, 0]);
  assert.equal(nodes[4].name, stageName(5));
  assert.equal(nodes[4].phase, "dusk");

  const fresh = campaignNodes({ unlockedThrough: 1 });
  assert.deepEqual(fresh.filter((node) => node.highlighted).map((node) => node.level), [1]);
  assert.deepEqual(fresh.filter((node) => node.locked).map((node) => node.level), [2, 3, 4, 5, 6, 7, 8, 9, 10]);

  const all = campaignNodes({ unlockAll: true });
  assert.equal(all.filter((node) => node.locked).length, 0);
  assert.deepEqual(all.filter((node) => node.highlighted).map((node) => node.level), [1]);

  const done = campaignNodes({ unlockedThrough: 10, stars: Object.fromEntries(campaignLevels().map((level) => [level, 2])) });
  assert.equal(done.filter((node) => node.highlighted).length, 0);
});

test("stars outside zero to three are clamped", () => {
  const nodes = campaignNodes({ unlockedThrough: 3, stars: { 1: 9, 2: -2, 3: 2.5 } });
  assert.deepEqual(nodes.slice(0, 3).map((node) => node.stars), [3, 0, 0]);
});

test("the card carries the stored bests and the par time of the encounter", () => {
  const card = stageCard(4, { bestScore: 2300, bestTime: 88.4, stars: 2 });
  assert.equal(card.level, 4);
  assert.equal(card.name, stageName(4));
  assert.equal(card.bestScore, 2300);
  assert.equal(card.bestTime, 88.4);
  assert.equal(card.stars, 2);
  assert.equal(card.cleared, true);
  assert.equal(card.parSeconds, 107);

  const empty = stageCard(4, null);
  assert.equal(empty.bestScore, null);
  assert.equal(empty.bestTime, null);
  assert.equal(empty.stars, 0);
  assert.equal(empty.cleared, false);
  assert.equal(empty.parSeconds, 107);
});
