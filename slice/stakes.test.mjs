import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createCampaign, restoreCampaignSnapshot } from "./campaign.mjs";
import { hydrateCampaignSnapshot } from "./campaign-snapshot.mjs";
import { ENCOUNTERS } from "./encounters.mjs";
import { applyBonusEffect, createSlice, spawnEnemy, stepSlice } from "./game-slice.mjs";
import { ACTIONS, SCREENS, screenView } from "./screens.mjs";
import { STAKES } from "./stakes.mjs";

const DT = 1 / 30;
const SCORE_TABLE = [
  ["basic", null, 100],
  ["fast", null, 200],
  ["power", null, 300],
  ["armor", null, 400],
  ["mortar", null, 300],
  ["rail", null, 300],
  ["bulwark", null, 400],
  ["boss", "guard", 2000],
  ["boss", "marshal", 3000],
  ["boss", "crown", 5000],
];

function arena() {
  const slice = createSlice({
    wave: { remaining: 1, spawns: [], playerSpawn: { x: 0, y: 10 } },
    player: { x: 0, y: 10, invincible: 1e9 },
  });
  return slice;
}

function kill(slice, variant = "basic", encounter = null, dt = DT) {
  const enemy = spawnEnemy(slice, { variant, ...(encounter ? { encounter } : {}), x: 0, y: -10 });
  enemy.takeDamage(enemy.health);
  const events = stepSlice(slice, {}, dt);
  while (slice.enemies.includes(enemy)) events.push(...stepSlice(slice, {}, dt));
  return events;
}

function idle(slice, seconds, dt = DT) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / dt); i += 1) events.push(...stepSlice(slice, {}, dt));
  return events;
}

function ofType(events, type) {
  return events.filter((event) => event.type === type);
}

function stageCampaign(level = 1) {
  const campaign = createCampaign({ enemySeed: 7 });
  campaign.action({ type: ACTIONS.selectLevel, level });
  campaign.slice.player.invincible = 1e9;
  return campaign;
}

function clearStage(campaign, seconds = 10) {
  const slice = campaign.slice;
  slice.wave.remaining = 0;
  slice.time = seconds - DT;
  const last = spawnEnemy(slice, { variant: "basic", x: 0, y: -10 });
  last.fromWave = true;
  slice.wave.active = 1;
  last.takeDamage(last.health);
  const events = [];
  for (let i = 0; i < 120 && campaign.state.screen !== SCREENS.levelComplete; i += 1) {
    events.push(...campaign.step({}, DT));
  }
  assert.equal(campaign.state.screen, SCREENS.levelComplete);
  return ofType(events, "level-complete")[0];
}

function breakFortress(slice) {
  const wall = slice.stage.walls.get("6,11");
  wall.alive = false;
  wall.health = 0;
}

function loseLife(campaign) {
  const slice = campaign.slice;
  slice.player.invincible = 0;
  const events = [];
  slice.shots.push({
    id: "test-shot",
    x: slice.player.x,
    y: slice.player.y - 1.3,
    direction: "down",
    dx: 0,
    dy: 1,
    speed: 15,
    damage: 3,
    lifetime: 5,
    faction: "enemy",
    source: null,
  });
  events.push(...campaign.step({}, DT));
  assert.equal(ofType(events, "player-destroyed").length, 1);
  return events;
}

test("every enemy type and boss is worth its table score", () => {
  for (const [variant, encounter, points] of SCORE_TABLE) {
    const slice = arena();
    kill(slice, variant, encounter);
    assert.equal(slice.score, points, encounter ?? variant);
  }
});

test("kills inside four seconds raise the multiplier to five and no further", () => {
  const slice = arena();
  const multipliers = [];
  for (let i = 0; i < 7; i += 1) {
    const before = slice.score;
    kill(slice);
    multipliers.push((slice.score - before) / STAKES.score.basic);
    idle(slice, 1);
  }
  assert.deepEqual(multipliers, [1, 2, 3, 4, 5, 5, 5]);
});

test("a kill at four seconds still chains and a later one starts again, with chain-changed events", () => {
  const linked = arena();
  kill(linked);
  idle(linked, 4 - DT);
  const second = kill(linked);
  assert.deepEqual(ofType(second, "chain-changed").map((e) => [e.multiplier, e.cause]), [[2, "kill"]]);
  assert.equal(linked.score, 300);

  const lapsed = idle(linked, 4.1);
  assert.deepEqual(ofType(lapsed, "chain-changed").map((e) => [e.multiplier, e.cause]), [[1, "timeout"]]);
  kill(linked);
  assert.equal(linked.score, 400);
});

test("a damaging hit on the player resets the chain and a blocked hit does not", () => {
  const campaign = stageCampaign();
  kill(campaign.slice);
  kill(campaign.slice);
  assert.equal(campaign.slice.chain.multiplier, 2);

  applyBonusEffect(campaign.slice, "invincibility");
  const blocked = campaign.step({ fireShot: { x: campaign.slice.player.x, y: campaign.slice.player.y - 1.3, direction: "down", faction: "enemy" } }, DT);
  assert.equal(ofType(blocked, "tank-hit")[0].blocked, true);
  assert.equal(campaign.slice.chain.multiplier, 2);

  const events = loseLife(campaign);
  assert.deepEqual(ofType(events, "chain-changed").map((e) => [e.multiplier, e.cause]), [[1, "hit"]]);
});

test("a new campaign starts with three lives and the extra-life pickup stops at nine", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.start });
  assert.equal(campaign.slice.lives, 3);
  for (let i = 0; i < 10; i += 1) applyBonusEffect(campaign.slice, "extra-life");
  assert.equal(campaign.slice.lives, 9);
});

test("a clean clear adds one life up to five and never lowers a higher count", () => {
  for (const [lives, expected] of [[3, 4], [4, 5], [5, 5], [8, 8]]) {
    const campaign = stageCampaign();
    campaign.slice.lives = lives;
    clearStage(campaign);
    assert.equal(campaign.slice.lives, expected, `from ${lives}`);
  }
});

test("each clear bonus is paid on its own condition", () => {
  const par = ENCOUNTERS[0].par;
  assert.equal(par, ENCOUNTERS[0].roster.length * 12);
  const cases = [
    ["all three", {}, par - 1, { noDeath: true, underPar: true, fortress: true }, 2000],
    ["at par", {}, par, { noDeath: true, underPar: false, fortress: true }, 1500],
    ["broken fortress", { fortress: true }, par - 1, { noDeath: true, underPar: true, fortress: false }, 1500],
    ["a lost life", { death: true }, par - 1, { noDeath: false, underPar: true, fortress: true }, 1000],
  ];
  for (const [label, setup, seconds, bonuses, bonusScore] of cases) {
    const campaign = stageCampaign();
    if (setup.fortress) breakFortress(campaign.slice);
    if (setup.death) loseLife(campaign);
    const event = clearStage(campaign, seconds);
    assert.deepEqual(event.bonuses, bonuses, label);
    assert.equal(event.bonusScore, bonusScore, label);
    assert.equal(campaign.slice.score, STAKES.score.basic + bonusScore, label);
    assert.deepEqual(campaign.state.stats.bonuses, bonuses, label);
  }
});

test("stars are one for clearing, two without a death and three also under par", () => {
  const par = ENCOUNTERS[0].par;
  for (const [death, seconds, stars] of [[true, par - 1, 1], [true, par + 1, 1], [false, par + 1, 2], [false, par - 1, 3]]) {
    const campaign = stageCampaign();
    if (death) loseLife(campaign);
    clearStage(campaign, seconds);
    assert.equal(campaign.state.stats.stars, stars, `death ${death} time ${seconds}`);
  }
});

test("a stage cleared in 73 seconds shows 01:13", () => {
  const campaign = stageCampaign();
  clearStage(campaign, 73);
  assert.equal(campaign.state.stats.timeSeconds, 73);
  assert.equal(screenView(campaign.state).fields["complete-time"], "用时: 01:13");
});

test("retry restarts the stage with its entry score and charges and three lives", () => {
  for (const action of [ACTIONS.retry, ACTIONS.pause]) {
    const campaign = stageCampaign();
    campaign.slice.abilityCharges.airSupport = 1;
    clearStage(campaign);
    campaign.action({ type: ACTIONS.continue });
    const entryScore = campaign.slice.score;
    assert.ok(entryScore > 0);

    campaign.slice.score += 700;
    campaign.slice.abilityCharges.airSupport = 0;
    campaign.slice.lives = 1;
    loseLife(campaign);
    assert.equal(campaign.state.screen, SCREENS.gameOver);

    campaign.action({ type: action });
    assert.equal(campaign.state.screen, SCREENS.playing);
    assert.equal(campaign.level, 2);
    assert.equal(campaign.slice.score, entryScore);
    assert.equal(campaign.slice.lives, 3);
    assert.equal(campaign.slice.abilityCharges.airSupport, 1);
  }
});

test("chain, deaths, clear time and stage entry survive a save and are optional when read", () => {
  const campaign = stageCampaign(2);
  loseLife(campaign);
  kill(campaign.slice);
  kill(campaign.slice);
  const wire = JSON.parse(JSON.stringify(campaign.capture()));
  const restored = restoreCampaignSnapshot(wire);
  assert.deepEqual(restored.slice.chain, campaign.slice.chain);
  assert.equal(restored.slice.livesLost, 1);
  assert.deepEqual(restored.slice.entry, campaign.slice.entry);

  delete wire.slice.chain;
  delete wire.slice.livesLost;
  delete wire.slice.clearTime;
  delete wire.slice.entry;
  delete wire.stats.stageScore;
  delete wire.stats.stars;
  delete wire.stats.bonuses;
  const legacy = hydrateCampaignSnapshot(wire);
  assert.deepEqual(legacy.slice.chain, { multiplier: 1, lastKillAt: null });
  assert.equal(legacy.slice.livesLost, 0);
  assert.equal(legacy.slice.clearTime, null);
  assert.equal(legacy.slice.entry.score, wire.slice.score);
  assert.equal(legacy.stats.stars, 0);
});

test("a v1 save with more than nine lives loads with nine", () => {
  const url = new URL("./fixtures/v1/v1-stage3-mid-fight.json", import.meta.url);
  const snapshot = JSON.parse(readFileSync(url, "utf8"));
  assert.ok(snapshot.slice.lives > 9);
  assert.equal(hydrateCampaignSnapshot(snapshot).slice.lives, 9);
});
