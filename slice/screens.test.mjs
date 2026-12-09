import test from "node:test";
import assert from "node:assert/strict";

import {
  ACTIONS,
  LABELS,
  LEVELS,
  SCREENS,
  abilityBanner,
  createScreenState,
  formatDuration,
  screenView,
  stageLabel,
} from "./screens.mjs";

const STAGE_LABELS = [
  "第一关 - 砖墙庭院",
  "第二关 - 老城小巷",
  "第三关 - 沙漠碉堡线",
  "第四关 - 运河大桥",
  "第五关 - 河畔要塞",
  "第六关 - 暮色森林",
  "第七关 - 钢铁城门",
  "第八关 - 铸造厂火线",
  "第九关 - 月下港湾",
  "第十关 - 最后的围城",
];

test("the ten stage labels match the reference level select", () => {
  assert.deepEqual(
    LEVELS.map((option) => option.label),
    STAGE_LABELS,
  );
  for (let level = 1; level <= 10; level += 1) {
    assert.equal(stageLabel(level), STAGE_LABELS[level - 1]);
    assert.equal(screenView({ level }).levelLabel, STAGE_LABELS[level - 1]);
  }
  assert.throws(() => stageLabel(0), RangeError);
  assert.throws(() => stageLabel(11), RangeError);
});

test("durations render as MM:SS", () => {
  assert.equal(formatDuration(0), "00:00");
  assert.equal(formatDuration(5), "00:05");
  assert.equal(formatDuration(59), "00:59");
  assert.equal(formatDuration(60), "01:00");
  assert.equal(formatDuration(105), "01:45");
  assert.equal(formatDuration(65.9), "01:05");
  assert.equal(formatDuration(3599), "59:59");
  assert.equal(formatDuration(3600), "60:00");
  assert.equal(formatDuration(-12), "00:00");
  assert.equal(formatDuration(Number.NaN), "00:00");
});

test("a fresh screen state carries the reference defaults", () => {
  const state = createScreenState();
  assert.equal(state.screen, SCREENS.menu);
  assert.equal(state.level, 1);
  assert.equal(state.score, 0);
  assert.equal(state.lives, 3);
  assert.equal(state.enemies, 20);
  assert.equal(state.gameOverMessage, LABELS.tankDestroyed);
  assert.deepEqual(state.stats, {
    score: 0,
    tanksDestroyed: 20,
    timeSeconds: 0,
    stageScore: 0,
    stars: 0,
    bonuses: { noDeath: false, underPar: false, fortress: false },
  });
  assert.deepEqual(state.abilities, {
    missileStrike: { ability: "missileStrike", count: 0, usable: false, reason: "empty" },
    airSupport: { ability: "airSupport", count: 0, usable: false, reason: "empty" },
  });
});

test("the menu shows the title and its three controls only", () => {
  const view = screenView({ screen: SCREENS.menu });
  assert.deepEqual(view.panels, {
    title: true,
    menu: true,
    levelSelect: false,
    hud: false,
    pause: false,
    gameOver: false,
    levelComplete: false,
    failure: false,
  });
  assert.equal(view.fields.title, "3D坦克大战");
  assert.equal(view.fields["menu-start"], "开始新游戏");
  assert.equal(view.fields["menu-level-select"], "选择关卡");
  assert.equal(view.fields["menu-quit"], "退出游戏");
});

test("the level select lists the ten named stages and a back control", () => {
  const view = screenView({ screen: SCREENS.levelSelect });
  assert.equal(view.panels.title, true);
  assert.equal(view.panels.levelSelect, true);
  assert.equal(view.panels.menu, false);
  assert.equal(view.fields["level-select-title"], "选择关卡");
  assert.equal(view.fields["level-select-back"], "返回");
  for (let level = 1; level <= 10; level += 1) {
    assert.equal(view.fields[`level-${level}`], STAGE_LABELS[level - 1]);
  }
});

test("the gameplay HUD model carries lives, stage, score, remaining enemies and pause", () => {
  const view = screenView({ screen: SCREENS.playing, score: 1334, lives: 7, enemies: 4, level: 3 });
  assert.equal(view.panels.hud, true);
  assert.equal(view.panels.title, false);
  assert.equal(view.panels.menu, false);
  assert.equal(view.fields.title, "3D坦克大战");
  assert.equal(view.hud.lives, 7);
  assert.equal(view.hud.stage, 3);
  assert.equal(view.hud.stageLabel, "第三关 - 沙漠碉堡线");
  assert.equal(view.hud.score, 1334);
  assert.equal(view.hud.enemies, 4);
  assert.equal(view.hud.enemyTotal, 17);
  assert.equal(view.hud.bossPip, false);
  assert.equal(view.fields["hud-pause"], "暂停");
  assert.equal(view.level, 3);
});

test("the HUD danger flag follows the respawn countdown and low lives", () => {
  assert.equal(screenView({ screen: SCREENS.playing, lives: 30 }).hud.livesDanger, false);
  assert.equal(
    screenView({ screen: SCREENS.playing, lives: 30, countdown: { label: LABELS.respawning, seconds: 2 } }).hud.livesDanger,
    true,
  );
  assert.equal(
    screenView({ screen: SCREENS.playing, lives: 30, countdown: { label: "快枪手模式", seconds: 45 } }).hud.livesDanger,
    false,
  );
  assert.equal(screenView({ screen: SCREENS.playing, lives: 1 }).hud.livesDanger, true);
  assert.equal(screenView({ screen: SCREENS.playing, lives: 2 }).hud.livesDanger, false);
});

test("transient bonus banners and buff chips appear only when supplied", () => {
  const quiet = screenView({ screen: SCREENS.playing });
  assert.equal(quiet.fields["hud-bonus"], "");
  assert.deepEqual(quiet.hud.buffs, []);

  const busy = screenView({
    screen: SCREENS.playing,
    bonus: "获得额外生命！",
    countdown: { label: "快枪手模式", seconds: 45 },
  });
  assert.equal(busy.fields["hud-bonus"], "获得额外生命！");
  assert.deepEqual(busy.hud.buffs, [], "an unknown countdown label draws no chip");
});

test("pause keeps the HUD and shows the pause panel", () => {
  const view = screenView({ screen: SCREENS.paused, score: 12, lives: 29, level: 2 });
  assert.equal(view.panels.hud, true);
  assert.equal(view.panels.pause, true);
  assert.equal(view.panels.gameOver, false);
  assert.equal(view.fields["pause-title"], "游戏暂停");
  assert.equal(view.fields["pause-resume"], "继续");
  assert.equal(view.fields["pause-restart"], "重新开始");
  assert.equal(view.fields["pause-map"], "地图");
  assert.equal(view.hud.score, 12);
});

test("game over reports the final score and the loss message", () => {
  const tank = screenView({
    screen: SCREENS.gameOver,
    score: 1334,
    lives: 0,
    stats: { stageScore: 700 },
    gameOverMessage: LABELS.tankDestroyed,
  });
  assert.equal(tank.panels.hud, true);
  assert.equal(tank.panels.gameOver, true);
  assert.equal(tank.fields["gameover-title"], "游戏结束");
  assert.equal(tank.fields["gameover-message"], "坦克被摧毁！");
  assert.equal(tank.fields["gameover-stage-score"], "本关得分: 700");
  assert.equal(tank.fields["gameover-retry"], "重试本关");
  assert.equal(tank.fields["gameover-map"], "地图");
  assert.equal(tank.fields["gameover-menu"], "主菜单");
  assert.equal(tank.gameOverCause, "tank");
  assert.equal(tank.hud.lives, 0);

  const eagle = screenView({ screen: SCREENS.gameOver, score: 40, gameOverMessage: LABELS.eagleDestroyed });
  assert.equal(eagle.fields["gameover-message"], "老鹰被摧毁，游戏结束！");
  assert.equal(eagle.fields["gameover-stage-score"], "本关得分: 0");
  assert.equal(eagle.gameOverCause, "eagle");
});

test("level complete replaces the HUD and reports the statistics", () => {
  const view = screenView({
    screen: SCREENS.levelComplete,
    score: 1334,
    stats: { score: 1334, tanksDestroyed: 17, timeSeconds: 105 },
    level: 10,
  });
  assert.equal(view.panels.levelComplete, true);
  assert.equal(view.panels.hud, false);
  assert.equal(view.panels.title, false);
  assert.equal(view.fields["complete-title"], "关卡完成！");
  assert.equal(view.fields["complete-time"], "用时: 01:45");
  assert.equal(view.fields["complete-continue"], "主菜单");
  assert.equal(view.fields["complete-retry"], "重玩");
  assert.equal(view.fields["complete-map"], "地图");
  assert.equal(screenView({ screen: SCREENS.levelComplete, level: 9 }).fields["complete-continue"], "下一关");
});

test("the failure screen carries the WebGPU requirement and the detail", () => {
  const view = screenView({
    screen: SCREENS.failure,
    failure: { detail: "WebGPURenderer: navigator.gpu is unavailable" },
  });
  assert.equal(view.panels.failure, true);
  assert.equal(view.panels.title, false);
  assert.equal(view.fields["failure-title"], "需要 WebGPU");
  assert.match(view.fields["failure-message"], /WebGPU/);
  assert.equal(view.fields["failure-detail"], "WebGPURenderer: navigator.gpu is unavailable");
});

test("level-complete statistics default to the run score and no elapsed time", () => {
  const view = screenView({ screen: SCREENS.levelComplete, score: 900 });
  assert.equal(createScreenState({ screen: SCREENS.levelComplete, score: 900 }).stats.score, 900);
  assert.equal(view.fields["complete-time"], "用时: 00:00");
});

test("the HUD model lists Heavy Shell and Eagle Ward chips only while they hold", () => {
  assert.deepEqual(screenView({ screen: SCREENS.playing }).hud.buffs, []);
  const armed = screenView({ screen: SCREENS.playing, heavyShell: 2, eagleWard: true });
  assert.deepEqual(armed.hud.buffs, [
    { kind: "eagle-ward", ratio: 1, count: 0 },
    { kind: "heavy-shell", ratio: 1, count: 2 },
  ]);
  assert.deepEqual(screenView({ screen: SCREENS.playing, heavyShell: 0, eagleWard: false }).hud.buffs, []);
});

test("invalid screens, stages and values are refused", () => {
  assert.throws(() => createScreenState({ heavyShell: -1 }), TypeError);
  assert.throws(() => createScreenState({ heavyShell: 1.5 }), TypeError);
  assert.throws(() => createScreenState({ eagleWard: 1 }), TypeError);
  assert.throws(() => createScreenState({ screen: "nope" }), TypeError);
  assert.throws(() => createScreenState({ level: 0 }), RangeError);
  assert.throws(() => createScreenState({ level: 11 }), RangeError);
  assert.throws(() => createScreenState({ level: 2.5 }), RangeError);
  assert.throws(() => createScreenState({ score: Number.NaN }), TypeError);
  assert.throws(() => createScreenState({ bonus: 7 }), TypeError);
  assert.throws(() => createScreenState({ warning: 7 }), TypeError);
  assert.throws(() => createScreenState({ countdown: { label: "x" } }), TypeError);
  assert.throws(() => createScreenState({ buffs: "nope" }), TypeError);
  assert.throws(() => createScreenState({ buffs: [{ label: "x" }] }), TypeError);
  assert.throws(() => createScreenState({ abilities: { missileStrike: { count: "x" } } }), TypeError);
  assert.throws(() => createScreenState({ abilities: { airSupport: { count: 1, usable: "yes" } } }), TypeError);
});

test("timed buffs become radial countdowns and respawn takes its own chip", () => {
  const single = screenView({
    screen: SCREENS.playing,
    bonus: LABELS.bonusRapidFire,
    countdown: { label: LABELS.buffRapidFire, seconds: 4 },
    buffs: [{ label: LABELS.buffRapidFire, seconds: 4 }],
  });
  assert.equal(single.fields["hud-bonus"], "连发激活！持续8秒");
  assert.deepEqual(single.hud.buffs, [{ kind: "rapid-fire", ratio: 0.5, count: 0 }]);
  assert.equal(single.hud.livesDanger, false);

  const stacked = screenView({
    screen: SCREENS.playing,
    buffs: [
      { label: LABELS.buffInvincibility, seconds: 3 },
      { label: LABELS.buffFortify, seconds: 12 },
      { label: LABELS.buffFreeze, seconds: 1 },
    ],
  });
  assert.deepEqual(stacked.hud.buffs.map((buff) => [buff.kind, buff.ratio]), [
    ["invincibility", 0.5],
    ["eagle-ward", 1],
    ["freeze-enemies", 0.25],
  ]);

  const respawning = screenView({
    screen: SCREENS.playing,
    countdown: { label: LABELS.respawning, seconds: 1 },
  });
  assert.deepEqual(respawning.hud.buffs, [{ kind: "respawn", ratio: 0.5, count: 0 }]);
  assert.equal(respawning.hud.livesDanger, true);
});

test("the HUD model exposes ability charges, usability and key caps", () => {
  const view = screenView({
    screen: SCREENS.playing,
    abilities: {
      missileStrike: { ability: "missileStrike", count: 2, usable: false, reason: "busy" },
      airSupport: { ability: "airSupport", count: 1, usable: true, reason: null },
    },
  });
  assert.deepEqual(
    view.hud.abilities.map(({ ability, key, count, max, usable }) => ({ ability, key, count, max, usable })),
    [
      { ability: "missileStrike", key: "M", count: 2, max: 2, usable: false },
      { ability: "airSupport", key: "N", count: 1, max: 2, usable: true },
    ],
  );
});

test("the HUD model carries health, chain and the boss pip", () => {
  const calm = screenView({ screen: SCREENS.playing, level: 4, enemies: 8 });
  assert.equal(calm.hud.health, 3);
  assert.equal(calm.hud.maxHealth, 3);
  assert.equal(calm.hud.chain, 0);
  assert.equal(calm.hud.enemyTotal, 18);
  assert.equal(calm.hud.bossPip, true);
  const hot = screenView({ screen: SCREENS.playing, level: 4, enemies: 0, health: 1, chain: 3 });
  assert.equal(hot.hud.health, 1);
  assert.equal(hot.hud.chain, 3);
  assert.equal(hot.hud.bossPip, false);
});

test("the HUD warning line follows the warning state and pickup banners announce charges", () => {
  const view = screenView({ screen: SCREENS.playing, warning: LABELS.missileWarning });
  assert.equal(view.fields["hud-warning"], "导弹来袭！");
  const calm = screenView({ screen: SCREENS.playing });
  assert.equal(calm.fields["hud-warning"], "");
  assert.equal(abilityBanner("missileStrike", 1, false), "导弹打击 充能+1");
  assert.equal(abilityBanner("airSupport", 3, true), "空中支援 充能已满");
  assert.equal(abilityBanner("shield", 1, false), null);
});

test("the action vocabulary covers every menu control", () => {
  assert.deepEqual(Object.values(ACTIONS).sort(), [
    "back",
    "continue",
    "continue-saved",
    "level-select",
    "menu",
    "pause",
    "quit",
    "restart",
    "resume",
    "retry",
    "select-level",
    "start",
  ]);
});

test("the boss HUD model has one segment per phase and flags the phase cue", () => {
  assert.equal(screenView({ screen: SCREENS.playing }).hud.boss, null);

  const crown = screenView({
    screen: SCREENS.playing,
    boss: {
      encounter: "crown",
      name: "Citadel Crown",
      health: 6,
      maxHealth: 12,
      phase: 0,
      phaseCount: 3,
      thresholds: [8, 4],
      phaseCue: { nextPhase: 1, remaining: 0.4, duration: 1.0 },
    },
  });
  assert.equal(crown.hud.boss.name, "Citadel Crown");
  assert.equal(crown.hud.boss.phaseCue, true);
  assert.deepEqual(crown.hud.boss.segments, [
    { size: 0.333, fill: 1 },
    { size: 0.333, fill: 0.5 },
    { size: 0.333, fill: 0 },
  ]);

  const lost = screenView({
    screen: SCREENS.gameOver,
    boss: {
      encounter: "guard",
      name: "Bridge Guard",
      health: 3,
      maxHealth: 6,
      phase: 1,
      phaseCount: 2,
      thresholds: [3],
      phaseCue: null,
    },
  });
  assert.equal(lost.hud.boss, null);

  assert.throws(() => createScreenState({ boss: { encounter: "guard" } }), TypeError);
  assert.throws(
    () => createScreenState({
      boss: {
        encounter: "guard",
        name: "Bridge Guard",
        health: 3,
        maxHealth: 6,
        phase: 0,
        phaseCount: 2,
        thresholds: [6],
        phaseCue: null,
      },
    }),
    TypeError,
  );
});
