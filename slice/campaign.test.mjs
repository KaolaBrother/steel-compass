import test from "node:test";
import assert from "node:assert/strict";

import { createCampaign } from "./campaign.mjs";
import { fireShot, spawnEnemy } from "./game-slice.mjs";
import { ACTIONS, LABELS, SCREENS } from "./screens.mjs";

const DT = 1 / 30;

function run(campaign, seconds, input = {}) {
  const events = [];
  const steps = Math.ceil(seconds / DT);
  for (let i = 0; i < steps; i += 1) {
    events.push(...campaign.step(input, DT));
  }
  return events;
}

function forceLevelComplete(campaign) {
  const slice = campaign.slice;
  slice.wave.remaining = 0;
  const enemy = spawnEnemy(slice, { variant: "basic", x: 0, y: -10 });
  enemy.fromWave = true;
  slice.wave.active += 1;
  enemy.takeDamage(enemy.health);
}

function forceEagleDestroyed(campaign) {
  const slice = campaign.slice;
  const eagle = [...slice.stage.walls.values()].find((wall) => wall.element === "eagle");
  assert.ok(eagle, "stage has an eagle wall");
  eagle.health = 1;
  for (let i = 0; i < 20 && slice.outcome === null; i += 1) {
    fireShot(slice, { x: eagle.x, y: eagle.y - 0.4, direction: "down", faction: "player", damage: 1 });
    run(campaign, DT);
  }
  assert.equal(slice.outcome, "game-over");
}

function forcePlayerDestroyed(campaign) {
  const slice = campaign.slice;
  slice.player.invincible = 0;
  for (let i = 0; i < 60 && slice.player.active !== false; i += 1) {
    campaign.step(
      {
        fireShot: {
          x: slice.player.x,
          y: slice.player.y - 1.5,
          direction: "down",
          faction: "enemy",
          damage: 3,
        },
      },
      DT,
    );
  }
  assert.equal(slice.player.active, false);
}

test("boot lands on the menu at level 1 with fresh counters", () => {
  const campaign = createCampaign();
  assert.equal(campaign.state.screen, SCREENS.menu);
  assert.equal(campaign.state.level, 1);
  assert.equal(campaign.state.score, 0);
  assert.equal(campaign.slice, null);
  assert.deepEqual(run(campaign, 1), []);
});

test("level select opens and returns without touching the run", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.levelSelect });
  assert.equal(campaign.state.screen, SCREENS.levelSelect);
  campaign.action({ type: ACTIONS.back });
  assert.equal(campaign.state.screen, SCREENS.menu);
  campaign.action({ type: ACTIONS.levelSelect });
  campaign.action({ type: ACTIONS.selectLevel, level: 3 });
  assert.equal(campaign.state.screen, SCREENS.playing);
  assert.equal(campaign.state.level, 3);
  assert.equal(campaign.state.score, 0);
  assert.equal(campaign.state.lives, 30);
  assert.equal(campaign.state.enemies, 20);
});

test("start always begins level 1 and a level pick starts that level", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.selectLevel, level: 7 });
  campaign.action({ type: ACTIONS.start });
  assert.equal(campaign.state.screen, SCREENS.playing);
  assert.equal(campaign.state.level, 1);
  assert.equal(campaign.state.score, 0);
  assert.equal(campaign.state.lives, 30);
});

test("pause freezes the slice and resume continues it", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.start });
  const slice = campaign.slice;
  campaign.action({ type: ACTIONS.pause });
  assert.equal(campaign.state.screen, SCREENS.paused);
  const time = slice.time;
  const x = slice.player.x;
  assert.deepEqual(run(campaign, 0.5, { direction: "right" }), []);
  assert.equal(slice.time, time);
  assert.equal(slice.player.x, x);
  campaign.action({ type: ACTIONS.resume });
  assert.equal(campaign.state.screen, SCREENS.playing);
  run(campaign, 0.1);
  assert.ok(slice.time > time);
  campaign.action({ type: ACTIONS.pause });
  assert.equal(campaign.state.screen, SCREENS.paused);
  campaign.action({ type: ACTIONS.menu });
  assert.equal(campaign.state.screen, SCREENS.menu);
  assert.equal(campaign.slice, null);
});

test("a destroyed player costs a life and respawns after the delay", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.start });
  forcePlayerDestroyed(campaign);
  assert.equal(campaign.state.lives, 29);
  assert.equal(campaign.state.screen, SCREENS.playing);
  const events = run(campaign, 2.5);
  assert.ok(events.some((event) => event.type === "player-respawned"));
  assert.equal(campaign.slice.player.active, true);
  assert.equal(campaign.slice.player.health, 3);
  assert.equal(campaign.slice.player.invincible > 0, true);
});

test("losing the last life ends the run with the tank message", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.start });
  campaign.slice.lives = 1;
  forcePlayerDestroyed(campaign);
  assert.equal(campaign.slice.outcome, "game-over");
  assert.equal(campaign.state.screen, SCREENS.gameOver);
  assert.equal(campaign.state.lives, 0);
  assert.equal(campaign.state.gameOverMessage, LABELS.tankDestroyed);
});

test("an eagle hit ends the run without costing a life", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.start });
  forceEagleDestroyed(campaign);
  assert.equal(campaign.state.screen, SCREENS.gameOver);
  assert.equal(campaign.state.gameOverMessage, LABELS.eagleDestroyed);
  assert.equal(campaign.state.lives, 30);
});

test("the pause button on game over restarts the same level fresh", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.selectLevel, level: 4 });
  campaign.slice.score = 800;
  campaign.slice.lives = 1;
  forcePlayerDestroyed(campaign);
  const finished = campaign.slice;
  assert.equal(campaign.state.screen, SCREENS.gameOver);
  campaign.action({ type: ACTIONS.pause });
  assert.equal(campaign.state.screen, SCREENS.playing);
  assert.equal(campaign.state.level, 4);
  assert.equal(campaign.state.score, 0);
  assert.equal(campaign.state.lives, 30);
  assert.equal(campaign.state.enemies, 20);
  assert.notEqual(campaign.slice, finished);
});

test("retry on game over restarts the same level fresh", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.selectLevel, level: 4 });
  campaign.slice.score = 800;
  campaign.slice.lives = 1;
  forcePlayerDestroyed(campaign);
  const finished = campaign.slice;
  assert.equal(campaign.state.screen, SCREENS.gameOver);
  campaign.action({ type: ACTIONS.retry });
  assert.equal(campaign.state.screen, SCREENS.playing);
  assert.equal(campaign.state.level, 4);
  assert.equal(campaign.state.score, 0);
  assert.equal(campaign.state.lives, 30);
  assert.equal(campaign.state.enemies, 20);
  assert.equal(campaign.state.countdown, null);
  assert.notEqual(campaign.slice, finished);
});

test("retry is ignored outside the game-over screen", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.selectLevel, level: 5 });
  const slice = campaign.slice;
  campaign.action({ type: ACTIONS.retry });
  assert.equal(campaign.state.screen, SCREENS.playing);
  assert.equal(campaign.slice, slice);
  campaign.action({ type: ACTIONS.pause });
  campaign.action({ type: ACTIONS.retry });
  assert.equal(campaign.state.screen, SCREENS.paused);
  assert.equal(campaign.slice, slice);
});

test("a pending respawn surfaces a countdown that clears on respawn", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.start });
  forcePlayerDestroyed(campaign);
  assert.equal(campaign.state.countdown.label, LABELS.respawning);
  assert.ok(campaign.state.countdown.seconds > 0);
  run(campaign, 1.0);
  const remaining = campaign.state.countdown;
  assert.equal(remaining.label, LABELS.respawning);
  assert.ok(remaining.seconds > 0 && remaining.seconds < 2.0);
  campaign.action({ type: ACTIONS.pause });
  run(campaign, 0.5);
  assert.equal(campaign.slice.wave.respawnTimer, remaining.seconds);
  campaign.action({ type: ACTIONS.resume });
  run(campaign, 2.0);
  assert.equal(campaign.slice.player.active, true);
  assert.equal(campaign.state.countdown, null);
});

test("level complete shows the statistics and continue carries score and lives", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.start });
  campaign.slice.score = 1234;
  campaign.slice.lives = 7;
  forceLevelComplete(campaign);
  const events = run(campaign, 2.5);
  assert.ok(events.some((event) => event.type === "level-complete"));
  assert.equal(campaign.state.screen, SCREENS.levelComplete);
  assert.equal(campaign.state.stats.score, campaign.slice.score);
  assert.equal(campaign.state.stats.tanksDestroyed, 20);
  assert.equal(campaign.state.stats.timeSeconds, 105);
  const carried = { score: campaign.slice.score, lives: campaign.slice.lives };
  campaign.action({ type: ACTIONS.continue });
  assert.equal(campaign.state.screen, SCREENS.playing);
  assert.equal(campaign.state.level, 2);
  assert.equal(campaign.slice.score, carried.score);
  assert.equal(campaign.slice.lives, carried.lives);
  assert.equal(campaign.state.enemies, 20);
});

test("continue on stage ten exits to the menu", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.selectLevel, level: 10 });
  forceLevelComplete(campaign);
  run(campaign, 2.5);
  assert.equal(campaign.state.screen, SCREENS.levelComplete);
  campaign.action({ type: ACTIONS.continue });
  assert.equal(campaign.state.screen, SCREENS.menu);
  assert.equal(campaign.slice, null);
});

test("menu from level complete clears the world like any menu entry", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.selectLevel, level: 6 });
  forceLevelComplete(campaign);
  run(campaign, 2.5);
  campaign.action({ type: ACTIONS.menu });
  assert.equal(campaign.state.screen, SCREENS.menu);
  assert.equal(campaign.slice, null);
});

test("a fresh start resets the carried run values", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.start });
  campaign.slice.score = 900;
  campaign.slice.lives = 5;
  forceLevelComplete(campaign);
  run(campaign, 2.5);
  campaign.action({ type: ACTIONS.continue });
  assert.equal(campaign.state.level, 2);
  assert.ok(campaign.state.score > 0);
  campaign.action({ type: ACTIONS.start });
  assert.equal(campaign.state.level, 1);
  assert.equal(campaign.state.score, 0);
  assert.equal(campaign.state.lives, 30);
});

test("score and enemies track the live wave", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.start });
  const spawned = run(campaign, 3.5);
  assert.ok(spawned.some((event) => event.type === "enemy-spawned"));
  const slice = campaign.slice;
  assert.equal(campaign.state.enemies, slice.wave.remaining + slice.wave.active);
  const enemy = slice.enemies.find((entry) => entry.fromWave);
  assert.ok(enemy, "a wave enemy is active");
  const before = campaign.state.score;
  enemy.takeDamage(enemy.health);
  run(campaign, DT);
  assert.equal(campaign.state.score, before + (enemy.variant === "boss" ? 400 : 100));
  assert.equal(campaign.state.enemies, slice.wave.remaining + slice.wave.active);
});
