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
  "第一关 - 基础战场",
  "第二关 - 迷宫风格",
  "第三关 - 防御阵地",
  "第四关 - 水网格局",
  "第五关 - 初级决战",
  "第六关 - 森林迷宫",
  "第七关 - 钢铁要塞",
  "第八关 - 交叉火力",
  "第九关 - 水陆两栖",
  "第十关 - 终极决战",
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

test("the gameplay HUD shows lives, stage, score, remaining enemies and pause", () => {
  const view = screenView({ screen: SCREENS.playing, score: 1334, lives: 7, enemies: 4, level: 3 });
  assert.equal(view.panels.hud, true);
  assert.equal(view.panels.title, false);
  assert.equal(view.panels.menu, false);
  assert.equal(view.fields.title, "3D坦克大战");
  assert.equal(view.fields["hud-lives"], "生命: 7");
  assert.equal(view.fields["hud-stage"], "关卡: 第三关 - 防御阵地");
  assert.equal(view.fields["hud-score"], "分数: 1334");
  assert.equal(view.fields["hud-enemies"], "剩余敌方坦克: 4");
  assert.equal(view.fields["hud-pause"], "暂停");
  assert.equal(view.level, 3);
});

test("the HUD danger flag follows the respawn countdown and low lives", () => {
  assert.equal(screenView({ screen: SCREENS.playing, lives: 30 }).danger, false);
  assert.equal(
    screenView({ screen: SCREENS.playing, lives: 30, countdown: { label: LABELS.respawning, seconds: 2 } }).danger,
    true,
  );
  assert.equal(
    screenView({ screen: SCREENS.playing, lives: 30, countdown: { label: "快枪手模式", seconds: 45 } }).danger,
    false,
  );
  assert.equal(screenView({ screen: SCREENS.playing, lives: 1 }).danger, true);
  assert.equal(screenView({ screen: SCREENS.playing, lives: 2 }).danger, false);
});

test("transient bonus and countdown labels appear only when supplied", () => {
  const quiet = screenView({ screen: SCREENS.playing });
  assert.equal(quiet.fields["hud-bonus"], "");
  assert.equal(quiet.fields["hud-countdown"], "");

  const busy = screenView({
    screen: SCREENS.playing,
    bonus: "获得额外生命！",
    countdown: { label: "快枪手模式", seconds: 45 },
  });
  assert.equal(busy.fields["hud-bonus"], "获得额外生命！");
  assert.equal(busy.fields["hud-countdown"], "快枪手模式: 00:45");
});

test("pause keeps the HUD and shows the pause panel", () => {
  const view = screenView({ screen: SCREENS.paused, score: 12, lives: 29, level: 2 });
  assert.equal(view.panels.hud, true);
  assert.equal(view.panels.pause, true);
  assert.equal(view.panels.gameOver, false);
  assert.equal(view.fields["pause-title"], "游戏暂停");
  assert.equal(view.fields["pause-resume"], "继续游戏");
  assert.equal(view.fields["pause-menu"], "返回主菜单");
  assert.equal(view.fields["hud-score"], "分数: 12");
});

test("game over reports the final score and the loss message", () => {
  const tank = screenView({
    screen: SCREENS.gameOver,
    score: 1334,
    lives: 0,
    gameOverMessage: LABELS.tankDestroyed,
  });
  assert.equal(tank.panels.hud, true);
  assert.equal(tank.panels.gameOver, true);
  assert.equal(tank.fields["gameover-title"], "游戏结束");
  assert.equal(tank.fields["gameover-message"], "坦克被摧毁！");
  assert.equal(tank.fields["gameover-final-score"], "最终分数: 1334");
  assert.equal(tank.fields["gameover-retry"], "重试");
  assert.equal(tank.fields["gameover-menu"], "返回主菜单");
  assert.equal(tank.fields["hud-lives"], "生命: 0");

  const eagle = screenView({ screen: SCREENS.gameOver, score: 40, gameOverMessage: LABELS.eagleDestroyed });
  assert.equal(eagle.fields["gameover-message"], "老鹰被摧毁，游戏结束！");
  assert.equal(eagle.fields["gameover-final-score"], "最终分数: 40");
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
  assert.equal(view.fields["complete-score"], "得分: 1334");
  assert.equal(view.fields["complete-tanks"], "摧毁坦克: 17");
  assert.equal(view.fields["complete-time"], "用时: 01:45");
  assert.equal(view.fields["complete-continue"], "继续");
  assert.equal(view.fields["complete-menu"], "返回主菜单");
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

test("level-complete statistics reuse the run score by default", () => {
  const view = screenView({ screen: SCREENS.levelComplete, score: 900 });
  assert.equal(view.fields["complete-score"], "得分: 900");
  assert.equal(view.fields["complete-time"], "用时: 00:00");
});

test("the HUD exposes the Heavy Shell count and the Eagle Ward pip", () => {
  const quiet = screenView({ screen: SCREENS.playing });
  assert.equal(quiet.fields["hud-shells"], "");
  assert.equal(quiet.fields["hud-ward"], "");
  assert.equal(quiet.fields["hud-ward-pip"], "");

  const armed = screenView({ screen: SCREENS.playing, heavyShell: 2, eagleWard: true });
  assert.equal(armed.fields["hud-shells"], "重型炮弹 ×2");
  assert.equal(armed.fields["hud-ward"], "基地护盾");
  assert.equal(armed.fields["hud-ward-pip"], "◆");

  const empty = screenView({ screen: SCREENS.playing, heavyShell: 0, eagleWard: false });
  assert.equal(empty.fields["hud-shells"], "");
  assert.equal(empty.fields["hud-ward"], "");
  assert.equal(empty.fields["hud-ward-pip"], "");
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

test("timed buff labels render accurately in the HUD and yield to respawn countdown", () => {
  const single = screenView({
    screen: SCREENS.playing,
    bonus: LABELS.bonusTripleFire,
    countdown: { label: LABELS.buffTripleFire, seconds: 59.8 },
    buffs: [{ label: LABELS.buffTripleFire, seconds: 59.8 }],
  });
  assert.equal(single.fields["hud-bonus"], "三连发激活！持续8秒");
  assert.equal(single.fields["hud-countdown"], "三连发: 00:59");
  assert.equal(single.danger, false);

  const stacked = screenView({
    screen: SCREENS.playing,
    countdown: { label: LABELS.buffInvincibility, seconds: 8.4 },
    buffs: [
      { label: LABELS.buffInvincibility, seconds: 8.4 },
      { label: LABELS.buffTripleFire, seconds: 54.2 },
      { label: LABELS.buffFreeze, seconds: 6.1 },
    ],
  });
  assert.equal(stacked.fields["hud-countdown"], "无敌保护: 00:08 · 三连发: 00:54 · 冰冻敌军: 00:06");
  assert.equal(stacked.danger, false);

  const respawning = screenView({
    screen: SCREENS.playing,
    countdown: { label: LABELS.respawning, seconds: 1.5 },
    buffs: [{ label: LABELS.buffFreeze, seconds: 6.1 }],
  });
  assert.equal(respawning.fields["hud-countdown"], "重生中: 00:01");
  assert.equal(respawning.danger, true);
});

test("the HUD exposes ability counts with usability reasons for all controls", () => {
  const view = screenView({
    screen: SCREENS.playing,
    abilities: {
      missileStrike: { ability: "missileStrike", count: 2, usable: false, reason: "busy" },
      airSupport: { ability: "airSupport", count: 0, usable: false, reason: "empty" },
    },
  });
  assert.equal(view.fields["hud-abilities"], "导弹打击 [M] ×2（进行中） · 空中支援 [N] ×0");
  assert.deepEqual(view.abilities.missileStrike, {
    ability: "missileStrike",
    count: 2,
    usable: false,
    reason: "busy",
  });
  const denied = screenView({
    screen: SCREENS.playing,
    abilities: {
      missileStrike: { ability: "missileStrike", count: 1, usable: false, reason: "no-target" },
      airSupport: { ability: "airSupport", count: 1, usable: false, reason: "no-player" },
    },
  });
  assert.equal(denied.fields["hud-abilities"], "导弹打击 [M] ×1（无目标） · 空中支援 [N] ×1（阵亡）");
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
    "resume",
    "retry",
    "select-level",
    "start",
  ]);
});

test("the boss HUD exposes name, remaining/max HP, phase marks and the one-second phase cue", () => {
  const calm = screenView({ screen: SCREENS.playing });
  assert.equal(calm.boss, null);
  assert.equal(calm.fields["hud-boss-name"], "");
  assert.equal(calm.fields["hud-boss-hp"], "");
  assert.equal(calm.fields["hud-boss-phase"], "");
  assert.equal(calm.fields["hud-boss-cue"], "");

  const crown = screenView({
    screen: SCREENS.playing,
    boss: {
      encounter: "crown",
      name: "Citadel Crown",
      health: 8,
      maxHealth: 12,
      phase: 0,
      phaseCount: 3,
      thresholds: [8, 4],
      phaseCue: { nextPhase: 1, remaining: 0.4, duration: 1.0 },
    },
  });
  assert.equal(crown.fields["hud-boss-name"], "Citadel Crown");
  assert.equal(crown.fields["hud-boss-hp"], "8/12");
  assert.equal(crown.fields["hud-boss-phase"], "P1→P2");
  assert.equal(crown.fields["hud-boss-cue"], "PHASE 2");
  assert.equal(crown.boss.ratio, 8 / 12);
  assert.deepEqual(crown.boss.marks, [
    { threshold: 8, ratio: 8 / 12, phase: 2, crossed: true },
    { threshold: 4, ratio: 4 / 12, phase: 3, crossed: false },
  ]);
  assert.equal(Math.round(crown.boss.phaseCue.progress * 100), 60);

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
  assert.equal(lost.boss, null);
  assert.equal(lost.fields["hud-boss-name"], "");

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
