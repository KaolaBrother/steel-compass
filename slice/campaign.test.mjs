import test from "node:test";
import assert from "node:assert/strict";

import { createCampaign } from "./campaign.mjs";
import { ABILITY, BONUS, BONUS_TYPES, fireShot, spawnEnemy } from "./game-slice.mjs";
import { ACTIONS, BONUS_HUD_MESSAGES, LABELS, SCREENS, abilityBanner, screenView } from "./screens.mjs";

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

function collectBonus(campaign, type) {
  const slice = campaign.slice;
  slice.bonuses.push({
    id: `bonus-test-${type}-${slice.time}`,
    x: slice.player.x,
    y: slice.player.y,
    type,
    lifetime: BONUS.lifetime,
    collected: false,
  });
  return campaign.step({}, DT);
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
  assert.equal(campaign.state.lives, 3);
  assert.equal(campaign.state.enemies, 9);
});

test("start always begins level 1 and a level pick starts that level", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.selectLevel, level: 7 });
  campaign.action({ type: ACTIONS.start });
  assert.equal(campaign.state.screen, SCREENS.playing);
  assert.equal(campaign.state.level, 1);
  assert.equal(campaign.state.score, 0);
  assert.equal(campaign.state.lives, 3);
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
  assert.equal(campaign.state.lives, 2);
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
  assert.equal(campaign.state.lives, 3);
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
  assert.equal(campaign.state.lives, 3);
  assert.equal(campaign.state.enemies, 8);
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
  assert.equal(campaign.state.lives, 3);
  assert.equal(campaign.state.enemies, 8);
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
  assert.equal(campaign.state.stats.tanksDestroyed, 6);
  assert.equal(campaign.state.stats.timeSeconds, Math.round(campaign.slice.clearTime * 1000) / 1000);
  const carried = { score: campaign.slice.score, lives: campaign.slice.lives };
  campaign.action({ type: ACTIONS.continue });
  assert.equal(campaign.state.screen, SCREENS.playing);
  assert.equal(campaign.state.level, 2);
  assert.equal(campaign.slice.score, carried.score);
  assert.equal(campaign.slice.lives, carried.lives);
  assert.equal(campaign.state.enemies, 8);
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
  assert.equal(campaign.state.lives, 3);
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

test("HUD timed buff labels cover all six pickups, pause, death and stage exit", () => {
  function dropAndCollect(campaign, type) {
    const slice = campaign.slice;
    slice.bonuses.push({
      id: `bonus-hud-${type}-${slice.time}`,
      x: slice.player.x,
      y: slice.player.y,
      type,
      lifetime: BONUS.lifetime,
      collected: false,
    });
    return campaign.step({}, DT);
  }

  const campaign = createCampaign({ enemySeed: 1 });
  campaign.action({ type: ACTIONS.start });
  campaign.slice.wave.spawns = [];
  campaign.slice.wave.timer = 999;
  campaign.slice.enemies.length = 0;

  assert.equal(campaign.slice.player.invincibleSource, "spawn");
  assert.equal(campaign.state.countdown, null);
  assert.deepEqual(campaign.state.buffs, []);

  run(campaign, 1.1);
  assert.equal(campaign.slice.player.invincible, 0);

  for (const type of BONUS_TYPES) {
    if (type === "freeze-enemies") {
      spawnEnemy(campaign.slice, { variant: "basic", x: 6, y: 6, direction: "left", directionChangeTime: 99 });
    }
    const events = dropAndCollect(campaign, type);
    assert.ok(events.some((event) => event.type === "bonus-collected" && event.bonusType === type));
    const ability = ABILITY.bonuses[type];
    const expected = ability !== undefined ? abilityBanner(ability, 1, false) : BONUS_HUD_MESSAGES[type];
    assert.equal(campaign.state.bonus, expected);
    const view = screenView(campaign.state);
    assert.equal(view.fields["hud-bonus"], expected);
    if (type === "invincibility") {
      assert.ok(campaign.state.buffs.some((entry) => entry.label === LABELS.buffInvincibility));
      assert.match(view.fields["hud-countdown"], /无敌保护: 00:0[56]/);
    } else if (type === "rapid-fire") {
      assert.ok(campaign.state.buffs.some((entry) => entry.label === LABELS.buffRapidFire));
      assert.match(view.fields["hud-countdown"], /连发: 00:0[78]/);
      assert.doesNotMatch(view.fields["hud-bonus"], /护盾/);
      assert.doesNotMatch(view.fields["hud-countdown"], /护盾/);
    } else if (type === "freeze-enemies") {
      assert.ok(campaign.state.buffs.some((entry) => entry.label === LABELS.buffFreeze));
      assert.match(view.fields["hud-countdown"], /冰冻敌军: 00:0[34]/);
    }
  }

  const heavy = dropAndCollect(campaign, "heavy-shell");
  assert.ok(heavy.some((event) => event.type === "bonus-collected" && event.bonusType === "heavy-shell"));
  assert.equal(campaign.state.bonus, BONUS_HUD_MESSAGES["heavy-shell"]);
  let view = screenView(campaign.state);
  assert.equal(view.fields["hud-bonus"], BONUS_HUD_MESSAGES["heavy-shell"]);
  assert.equal(view.fields["hud-shells"], "重型炮弹 ×3");
  assert.equal(view.fields["hud-ward"], "");

  const ward = dropAndCollect(campaign, "eagle-ward");
  assert.ok(ward.some((event) => event.type === "bonus-collected" && event.bonusType === "eagle-ward"));
  assert.equal(campaign.state.bonus, BONUS_HUD_MESSAGES["eagle-ward"]);
  view = screenView(campaign.state);
  assert.equal(view.fields["hud-bonus"], BONUS_HUD_MESSAGES["eagle-ward"]);
  assert.equal(view.fields["hud-ward"], "基地护盾");
  assert.equal(view.fields["hud-shells"], "重型炮弹 ×3");

  const beforePause = campaign.state.buffs.map((entry) => ({ ...entry }));
  const bannerBeforePause = campaign.state.bonus;
  campaign.action({ type: ACTIONS.pause });
  run(campaign, 2.0);
  assert.deepEqual(campaign.state.buffs, beforePause);
  assert.equal(campaign.state.bonus, bannerBeforePause);
  campaign.action({ type: ACTIONS.resume });
  run(campaign, 0.5);
  assert.ok(campaign.state.buffs[0].seconds < beforePause[0].seconds);

  campaign.slice.player.invincible = 0;
  campaign.slice.player.invincibleSource = null;
  forcePlayerDestroyed(campaign);
  assert.equal(campaign.state.bonus, null);
  assert.equal(campaign.state.countdown.label, LABELS.respawning);
  assert.deepEqual(campaign.state.buffs, []);

  run(campaign, 2.2);
  assert.equal(campaign.slice.player.active, true);
  assert.equal(campaign.slice.player.invincibleSource, "spawn");
  assert.equal(campaign.state.buffs.some((entry) => entry.label === LABELS.buffRapidFire), false);
  assert.equal(campaign.state.buffs.some((entry) => entry.label === LABELS.buffInvincibility), false);

  dropAndCollect(campaign, "rapid-fire");
  assert.ok(campaign.state.buffs.some((entry) => entry.label === LABELS.buffRapidFire));
  campaign.action({ type: ACTIONS.menu });
  assert.equal(campaign.state.bonus, null);
  assert.equal(campaign.state.countdown, null);
  assert.deepEqual(campaign.state.buffs, []);
});

test("simultaneous buffs, refreshed countdowns, ward cues, cap recharge and retry restore", () => {
  const campaign = createCampaign({ enemySeed: 1 });
  campaign.action({ type: ACTIONS.start });
  campaign.slice.wave.spawns = [];
  campaign.slice.wave.timer = 999;
  campaign.slice.enemies.length = 0;
  run(campaign, 1.1);

  assert.deepEqual(campaign.state.buffs, []);
  assert.equal(campaign.state.countdown, null);
  assert.equal(screenView(campaign.state).fields["hud-countdown"], "");

  collectBonus(campaign, "invincibility");
  collectBonus(campaign, "rapid-fire");
  assert.deepEqual(
    campaign.state.buffs.map((entry) => entry.label),
    [LABELS.buffInvincibility, LABELS.buffRapidFire],
  );
  let view = screenView(campaign.state);
  assert.match(view.fields["hud-countdown"], /无敌保护: 00:0[56]/);
  assert.match(view.fields["hud-countdown"], /连发: 00:0[78]/);
  assert.ok(view.fields["hud-countdown"].includes(" · "));

  run(campaign, 2.0);
  const decayed = campaign.state.buffs.find((entry) => entry.label === LABELS.buffInvincibility);
  assert.ok(decayed.seconds < 4.5, `invincibility decayed to ${decayed.seconds}`);
  collectBonus(campaign, "invincibility");
  const refreshed = campaign.state.buffs.find((entry) => entry.label === LABELS.buffInvincibility);
  assert.ok(refreshed.seconds > 5.5, `recollected invincibility shows ${refreshed.seconds}`);
  view = screenView(campaign.state);
  assert.match(view.fields["hud-countdown"], /无敌保护: 00:0[56]/);

  run(campaign, 3.2);
  assert.equal(campaign.state.bonus, null, "the collection banner expired while buffs persist");
  view = screenView(campaign.state);
  assert.equal(view.fields["hud-bonus"], "", "no collection animation replays on restore");
  assert.ok(campaign.state.buffs.length > 0);
  assert.match(view.fields["hud-countdown"], /无敌保护: 00:0[0-5]/);

  collectBonus(campaign, "eagle-ward");
  assert.equal(campaign.state.eagleWard, true);
  view = screenView(campaign.state);
  assert.equal(view.fields["hud-ward"], "基地护盾");
  assert.equal(view.fields["hud-ward-pip"], "◆");
  assert.match(view.fields["hud-countdown"], /基地加固: 00:1[12]/);

  run(campaign, 12.2);
  assert.equal(campaign.slice.fortify, null);
  assert.equal(campaign.state.eagleWard, true, "the ward outlasts the steel walls");

  const slice = campaign.slice;
  const eagle = [...slice.stage.walls.values()].find((wall) => wall.element === "eagle");
  assert.ok(eagle, "stage has an eagle wall");
  for (let i = 0; i < 2; i += 1) {
    campaign.step(
      { fireShot: { x: eagle.x, y: eagle.y - 3.0, direction: "down", faction: "enemy", damage: 1 } },
      DT,
    );
    run(campaign, 0.3);
  }
  const casing = slice.stage.walls.get(`${eagle.column},${eagle.row - 1}`);
  assert.equal(casing?.alive !== true, true, "the casing brick above the eagle is gone");

  const impact = campaign.step(
    { fireShot: { x: eagle.x, y: eagle.y - 1.4, direction: "down", faction: "enemy", damage: 1 } },
    DT,
  );
  const absorbed = [...impact, ...run(campaign, 0.4)].find((event) => event.type === "eagle-ward-absorbed");
  assert.ok(absorbed, "the ward absorbed the lethal eagle impact");
  assert.equal(slice.eagleWard, false, "the ward is consumed");
  assert.equal(eagle.alive, true);
  view = screenView(campaign.state);
  assert.equal(view.fields["hud-ward"], "");
  assert.equal(view.fields["hud-ward-pip"], "");

  collectBonus(campaign, "missile-strike");
  collectBonus(campaign, "missile-strike");
  assert.equal(campaign.state.abilities.missileStrike.count, 2);
  collectBonus(campaign, "missile-strike");
  assert.equal(campaign.state.abilities.missileStrike.count, 2, "recharge at cap keeps two");
  assert.equal(campaign.state.bonus, `${LABELS.abilityMissileStrike} ${LABELS.abilityChargeFull}`);

  collectBonus(campaign, "heavy-shell");
  assert.equal(campaign.state.heavyShell, 3);
  campaign.slice.lives = 1;
  forcePlayerDestroyed(campaign);
  assert.equal(campaign.state.screen, SCREENS.gameOver);
  campaign.action({ type: ACTIONS.retry });
  assert.equal(campaign.state.screen, SCREENS.playing);
  assert.deepEqual(campaign.state.buffs, []);
  assert.equal(campaign.state.heavyShell, 0);
  assert.equal(campaign.state.eagleWard, false);
  assert.equal(campaign.state.abilities.missileStrike.count, 0);
  assert.equal(screenView(campaign.state).fields["hud-ward-pip"], "");
  assert.equal(screenView(campaign.state).fields["hud-shells"], "");
});

test("ability charges carry through pause, respawn and Continue, and reset on every fresh entry", () => {
  const campaign = createCampaign({ enemySeed: 1 });
  campaign.action({ type: ACTIONS.start });
  campaign.slice.wave.spawns = [];
  campaign.slice.wave.timer = 999;

  collectBonus(campaign, "missile-strike");
  collectBonus(campaign, "air-support");
  collectBonus(campaign, "air-support");
  assert.deepEqual(campaign.slice.abilityCharges, { missileStrike: 1, airSupport: 2 });
  assert.equal(campaign.state.abilities.missileStrike.count, 1);
  assert.equal(campaign.state.abilities.airSupport.count, 2);
  assert.equal(campaign.state.abilities.airSupport.usable, true);
  const view = screenView(campaign.state);
  assert.equal(view.fields["hud-abilities"], "导弹打击 [M] ×1（无目标） · 空中支援 [N] ×2");

  campaign.action({ type: ACTIONS.pause });
  assert.deepEqual(campaign.state.abilities.airSupport, {
    ability: "airSupport",
    count: 2,
    usable: true,
    reason: null,
  }, "pause keeps the bank and its usability");
  campaign.action({ type: ACTIONS.resume });

  forcePlayerDestroyed(campaign);
  const respawn = run(campaign, 2.5);
  assert.ok(respawn.some((event) => event.type === "player-respawned"));
  assert.deepEqual(campaign.slice.abilityCharges, { missileStrike: 1, airSupport: 2 }, "respawn keeps the bank");
  assert.equal(campaign.state.abilities.missileStrike.count, 1);

  forceLevelComplete(campaign);
  run(campaign, 2.5);
  assert.equal(campaign.state.screen, SCREENS.levelComplete);
  campaign.action({ type: ACTIONS.continue });
  assert.equal(campaign.state.screen, SCREENS.playing);
  assert.equal(campaign.state.level, 2);
  assert.deepEqual(campaign.slice.abilityCharges, { missileStrike: 1, airSupport: 2 }, "normal progression keeps the bank");
  assert.equal(campaign.state.abilities.missileStrike.count, 1);
  assert.equal(campaign.state.abilities.missileStrike.reason, "no-target", "the fresh stage has no enemy yet");

  campaign.action({ type: ACTIONS.start });
  assert.equal(campaign.state.level, 1);
  assert.deepEqual(campaign.slice.abilityCharges, { missileStrike: 0, airSupport: 0 }, "New Game starts empty");
  assert.deepEqual(campaign.state.abilities.missileStrike, {
    ability: "missileStrike",
    count: 0,
    usable: false,
    reason: "empty",
  });
});

test("fresh stage selection and game-over retry start with empty banks", () => {
  const campaign = createCampaign({ enemySeed: 1 });
  campaign.action({ type: ACTIONS.start });
  campaign.slice.wave.spawns = [];
  campaign.slice.wave.timer = 999;
  collectBonus(campaign, "missile-strike");
  assert.equal(campaign.slice.abilityCharges.missileStrike, 1);

  campaign.action({ type: ACTIONS.menu });
  campaign.action({ type: ACTIONS.levelSelect });
  campaign.action({ type: ACTIONS.selectLevel, level: 5 });
  assert.equal(campaign.state.level, 5);
  assert.deepEqual(campaign.slice.abilityCharges, { missileStrike: 0, airSupport: 0 }, "a fresh stage pick starts empty");
  assert.equal(campaign.state.abilities.missileStrike.count, 0);

  campaign.slice.wave.spawns = [];
  campaign.slice.wave.timer = 999;
  collectBonus(campaign, "missile-strike");
  campaign.slice.lives = 1;
  forcePlayerDestroyed(campaign);
  assert.equal(campaign.state.screen, SCREENS.gameOver);
  campaign.action({ type: ACTIONS.retry });
  assert.equal(campaign.state.screen, SCREENS.playing);
  assert.equal(campaign.state.level, 5);
  assert.deepEqual(campaign.slice.abilityCharges, { missileStrike: 0, airSupport: 0 }, "retry starts empty");
});

test("the HUD warning follows the windup through pause, resume and cancel", () => {
  const campaign = createCampaign({ enemySeed: 1 });
  campaign.action({ type: ACTIONS.start });
  campaign.slice.wave.spawns = [];
  campaign.slice.wave.timer = 999;

  const boss = spawnEnemy(campaign.slice, { variant: "boss", x: 4, y: 4, direction: "down" });
  campaign.slice.missileWarning = { enemy: boss, remaining: 1, duration: 1 };
  run(campaign, DT);
  assert.equal(campaign.state.warning, LABELS.missileWarning);
  assert.equal(screenView(campaign.state).fields["hud-warning"], "导弹来袭！");

  const remainingBeforePause = campaign.slice.missileWarning.remaining;
  campaign.action({ type: ACTIONS.pause });
  run(campaign, 0.5);
  assert.equal(campaign.state.warning, LABELS.missileWarning, "pause keeps the warning visible");
  assert.equal(campaign.slice.missileWarning.remaining, remainingBeforePause, "the windup does not tick while paused");
  campaign.action({ type: ACTIONS.resume });

  boss.alive = false;
  const events = run(campaign, DT);
  assert.ok(events.some((event) => event.type === "missile-warning-cancelled"));
  assert.equal(campaign.state.warning, null);
  assert.equal(screenView(campaign.state).fields["hud-warning"], "");
});

test("the boss HUD tracks phase change cue, freeze hold, restore rebind and lethal hit", () => {
  const campaign = createCampaign({ enemySeed: 1 });
  campaign.action({ type: ACTIONS.selectLevel, level: 4 });
  campaign.slice.wave.spawns = [];
  campaign.slice.wave.timer = 999;

  const boss = spawnEnemy(campaign.slice, {
    variant: "boss",
    encounter: "guard",
    x: 0,
    y: -8,
    direction: "down",
  });
  campaign.sync();
  assert.equal(campaign.state.boss.name, "Bridge Guard");
  assert.equal(campaign.state.boss.health, 64);
  assert.equal(campaign.state.boss.maxHealth, 64);
  assert.equal(campaign.state.boss.phase, 0);
  assert.deepEqual(campaign.state.boss.thresholds, [32]);
  assert.equal(campaign.state.boss.phaseCue, null);

  boss.health = 32;
  boss.attack = null;
  run(campaign, DT);
  assert.ok(campaign.state.boss.phaseCue !== null);
  assert.equal(campaign.state.boss.phaseCue.nextPhase, 1);
  assert.equal(campaign.state.boss.phaseCue.duration, 1.0);
  assert.equal(screenView(campaign.state).fields["hud-boss-cue"], "PHASE 2");

  const cueAtFreeze = campaign.state.boss.phaseCue.remaining;
  boss.frozen = true;
  boss.frozenTimer = 4;
  run(campaign, 0.3);
  assert.equal(campaign.state.boss.phaseCue.remaining, cueAtFreeze);

  const snapshot = campaign.capture();
  const restored = createCampaign({ enemySeed: 1 });
  restored.restore(snapshot);
  assert.equal(restored.state.boss.name, "Bridge Guard");
  assert.equal(restored.state.boss.health, 32);
  assert.equal(restored.state.boss.phaseCue.nextPhase, 1);
  assert.equal(restored.state.boss.phaseCue.remaining, cueAtFreeze);

  boss.frozen = false;
  boss.frozenTimer = 0;
  run(campaign, 1.1);
  assert.equal(campaign.state.boss.phase, 1);
  assert.equal(campaign.state.boss.phaseCue, null);
  assert.equal(screenView(campaign.state).fields["hud-boss-phase"], "P2/2");

  boss.takeDamage(boss.health * 2);
  run(campaign, DT);
  assert.equal(campaign.state.boss.health, 0);
  run(campaign, 1.7);
  assert.equal(campaign.state.boss, null);
  assert.equal(screenView(campaign.state).fields["hud-boss-name"], "");
});
