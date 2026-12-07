import { BOSSES, ENCOUNTERS } from "./encounters.mjs";
import { ABILITY, BONUS_EFFECT, PLAYER_TANK, WAVE } from "./game-slice.mjs";
import { STAKES } from "./stakes.mjs";

export const SCREENS = Object.freeze({
  menu: "menu",
  levelSelect: "level-select",
  playing: "playing",
  paused: "paused",
  gameOver: "game-over",
  levelComplete: "level-complete",
  failure: "failure",
});

const SCREEN_NAMES = new Set(Object.values(SCREENS));

export const ACTIONS = Object.freeze({
  start: "start",
  levelSelect: "level-select",
  quit: "quit",
  back: "back",
  selectLevel: "select-level",
  pause: "pause",
  resume: "resume",
  menu: "menu",
  continue: "continue",
  continueSaved: "continue-saved",
  retry: "retry",
  restart: "restart",
});

export const LABELS = Object.freeze({
  title: "3D坦克大战",
  start: "开始新游戏",
  levelSelect: "选择关卡",
  quit: "退出游戏",
  back: "返回",
  pause: "暂停",
  resume: "继续游戏",
  menu: "主菜单",
  continue: "继续",
  retry: "重试本关",
  restart: "重新开始",
  map: "地图",
  nextStage: "下一关",
  replay: "重玩",
  stageScore: "本关得分",
  runScore: "总分",
  bestChain: "最佳连击",
  bonusNoDeath: "无损通关",
  bonusUnderPar: "限时达成",
  bonusFortress: "围墙完好",
  newBest: "新纪录",
  newType: "新",
  defendBase: "保卫基地",
  stars: "星级",
  stageStart: "开始",
  par: "标准时间",
  bestScore: "最佳得分",
  bestTime: "最佳用时",
  lockedStage: "未解锁",
  controls: "操作方式",
  stageRestart: "从本关开头",
  respawning: "重生中",
  buffInvincibility: "无敌保护",
  buffRapidFire: "连发",
  buffFreeze: "冰冻敌军",
  buffFortify: "基地加固",
  bonusInvincibility: "无敌保护！持续6秒",
  bonusRapidFire: "连发激活！持续8秒",
  bonusFreeze: "敌军冰冻！持续4秒",
  bonusExtraLife: "获得额外生命！",
  bonusHeavyShell: "重型炮弹已装填 ×3！",
  bonusFortify: "基地加固！钢墙持续12秒",
  abilityMissileStrike: "导弹打击",
  abilityAirSupport: "空中支援",
  abilityFull: "已满",
  abilityChargeGained: "充能+1",
  abilityChargeFull: "充能已满",
  missileWarning: "导弹来袭！",
  alertEagle: "基地受到威胁",
  alertHealth: "生命值告急",
  alertPickup: "拾取道具",
  health: "生命值",
  chain: "连击",
  sound: "音效",
  soundMuted: "已静音",
  paused: "游戏暂停",
  gameOver: "游戏结束",
  levelComplete: "关卡完成！",
  tankDestroyed: "坦克被摧毁！",
  eagleDestroyed: "老鹰被摧毁，游戏结束！",
  score: "分数",
  lives: "生命",
  enemies: "剩余敌方坦克",
  time: "用时",
  webgpuTitle: "需要 WebGPU",
  webgpuMessage:
    "此页面需要支持 WebGPU 的浏览器。请使用 Chrome 或 Edge，或 Safari 18 及以上版本，开启硬件加速，并通过 HTTPS 或 localhost 打开。",
});

const NUMERALS = Object.freeze(["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"]);

const THEMES = Object.freeze([
  "砖墙庭院",
  "老城小巷",
  "沙漠碉堡线",
  "运河大桥",
  "河畔要塞",
  "暮色森林",
  "钢铁城门",
  "铸造厂火线",
  "月下港湾",
  "最后的围城",
]);

export const LEVELS = Object.freeze(
  THEMES.map((theme, index) =>
    Object.freeze({
      level: index + 1,
      theme,
      ordinal: `第${NUMERALS[index]}关`,
      label: `第${NUMERALS[index]}关 - ${theme}`,
    }),
  ),
);

export const HUD_DANGER_LIVES = STAKES.dangerLives;

export const BONUS_BANNER_DURATION = 3.0;

export const BONUS_HUD_MESSAGES = Object.freeze({
  invincibility: LABELS.bonusInvincibility,
  "rapid-fire": LABELS.bonusRapidFire,
  "freeze-enemies": LABELS.bonusFreeze,
  "extra-life": LABELS.bonusExtraLife,
  "heavy-shell": LABELS.bonusHeavyShell,
  "eagle-ward": LABELS.bonusFortify,
});

export const ABILITY_NAMES = Object.freeze({
  missileStrike: LABELS.abilityMissileStrike,
  airSupport: LABELS.abilityAirSupport,
});

export function abilityBanner(ability, count, full) {
  const name = ABILITY_NAMES[ability];
  if (name === undefined) return null;
  return full === true ? `${name} ${LABELS.abilityChargeFull}` : `${name} ${LABELS.abilityChargeGained}`;
}

const ABILITY_KEY_HINTS = Object.freeze({
  missileStrike: "M",
  airSupport: "N",
});

const ABILITY_ICONS = Object.freeze({
  missileStrike: "missile",
  airSupport: "bomber",
});

const TIMED_BUFFS = Object.freeze({
  [LABELS.buffInvincibility]: Object.freeze({ kind: "invincibility", duration: BONUS_EFFECT.invincibilityDuration }),
  [LABELS.buffRapidFire]: Object.freeze({ kind: "rapid-fire", duration: BONUS_EFFECT.rapidFireDuration }),
  [LABELS.buffFortify]: Object.freeze({ kind: "eagle-ward", duration: BONUS_EFFECT.fortifyDuration }),
  [LABELS.buffFreeze]: Object.freeze({ kind: "freeze-enemies", duration: BONUS_EFFECT.freezeDuration }),
});

const RING_STEPS = 60;

export function formatDuration(seconds) {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.trunc(seconds)) : 0;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export function stageLabel(level) {
  const stage = LEVELS.find((option) => option.level === level);
  if (stage === undefined) {
    throw new RangeError(`unknown stage: ${level}`);
  }
  return stage.label;
}

const ABILITY_KEYS = Object.freeze(["missileStrike", "airSupport"]);

function normalizeAbilities(input) {
  const abilities = {};
  for (const key of ABILITY_KEYS) {
    const entry = input?.[key];
    if (entry === undefined || entry === null) {
      abilities[key] = { ability: key, count: 0, usable: false, reason: "empty" };
      continue;
    }
    if (
      typeof entry !== "object"
      || !Number.isInteger(entry.count)
      || entry.count < 0
      || typeof entry.usable !== "boolean"
      || (entry.reason !== null && typeof entry.reason !== "string")
    ) {
      throw new TypeError(`invalid abilities.${key}`);
    }
    abilities[key] = { ability: key, count: entry.count, usable: entry.usable, reason: entry.reason };
  }
  return abilities;
}

function normalizeBoss(input) {
  if (input === undefined || input === null) return null;
  if (
    typeof input !== "object"
    || typeof input.encounter !== "string"
    || input.encounter.length === 0
    || typeof input.name !== "string"
    || input.name.length === 0
    || !Number.isFinite(input.health)
    || input.health < 0
    || !Number.isFinite(input.maxHealth)
    || input.maxHealth <= 0
    || !Number.isInteger(input.phase)
    || input.phase < 0
    || !Number.isInteger(input.phaseCount)
    || input.phaseCount < 1
    || !Array.isArray(input.thresholds)
  ) {
    throw new TypeError("invalid boss");
  }
  const thresholds = input.thresholds.map((value) => {
    if (!Number.isFinite(value) || value <= 0 || value >= input.maxHealth) {
      throw new TypeError("invalid boss threshold");
    }
    return value;
  });
  let phaseCue = null;
  if (input.phaseCue !== undefined && input.phaseCue !== null) {
    const cue = input.phaseCue;
    if (
      typeof cue !== "object"
      || !Number.isInteger(cue.nextPhase)
      || cue.nextPhase < 0
      || !Number.isFinite(cue.remaining)
      || cue.remaining < 0
      || !Number.isFinite(cue.duration)
      || cue.duration <= 0
    ) {
      throw new TypeError("invalid boss phaseCue");
    }
    phaseCue = {
      nextPhase: cue.nextPhase,
      remaining: cue.remaining,
      duration: cue.duration,
    };
  }
  return {
    encounter: input.encounter,
    name: input.name,
    health: input.health,
    maxHealth: input.maxHealth,
    phase: input.phase,
    phaseCount: input.phaseCount,
    thresholds,
    phaseCue,
  };
}

export function createScreenState(patch = {}) {
  const score = patch.score ?? 0;
  const state = {
    screen: patch.screen ?? SCREENS.menu,
    level: patch.level ?? 1,
    score,
    lives: patch.lives ?? STAKES.startLives,
    enemies: patch.enemies ?? 20,
    health: patch.health ?? PLAYER_TANK.health,
    chain: patch.chain ?? 1,
    bonus: patch.bonus ?? null,
    countdown: patch.countdown ?? null,
    warning: patch.warning ?? null,
    boss: normalizeBoss(patch.boss),
    abilities: normalizeAbilities(patch.abilities),
    buffs: patch.buffs === undefined
      ? []
      : Array.isArray(patch.buffs)
        ? patch.buffs.map((entry) => {
            if (
              entry === null
              || typeof entry !== "object"
              || typeof entry.label !== "string"
              || !Number.isFinite(entry.seconds)
            ) {
              throw new TypeError("invalid buff");
            }
            return { label: entry.label, seconds: entry.seconds };
          })
        : (() => {
            throw new TypeError("invalid buffs");
          })(),
    heavyShell: patch.heavyShell ?? 0,
    eagleWard: patch.eagleWard ?? false,
    gameOverMessage: patch.gameOverMessage ?? LABELS.tankDestroyed,
    stats: {
      score: patch.stats?.score ?? score,
      tanksDestroyed: patch.stats?.tanksDestroyed ?? 20,
      timeSeconds: patch.stats?.timeSeconds ?? 0,
      stageScore: patch.stats?.stageScore ?? 0,
      stars: patch.stats?.stars ?? 0,
      bonuses: {
        noDeath: patch.stats?.bonuses?.noDeath === true,
        underPar: patch.stats?.bonuses?.underPar === true,
        fortress: patch.stats?.bonuses?.fortress === true,
      },
    },
    failure: patch.failure ?? null,
  };
  if (!SCREEN_NAMES.has(state.screen)) {
    throw new TypeError(`unknown screen: ${state.screen}`);
  }
  if (!Number.isInteger(state.level) || state.level < 1 || state.level > LEVELS.length) {
    throw new RangeError(`unknown stage: ${state.level}`);
  }
  for (const key of ["score", "lives", "enemies", "health", "chain"]) {
    if (!Number.isFinite(state[key])) {
      throw new TypeError(`invalid ${key}: ${state[key]}`);
    }
  }
  if (!Number.isInteger(state.heavyShell) || state.heavyShell < 0) {
    throw new TypeError(`invalid heavyShell: ${state.heavyShell}`);
  }
  if (typeof state.eagleWard !== "boolean") {
    throw new TypeError(`invalid eagleWard: ${state.eagleWard}`);
  }
  if (state.bonus !== null && typeof state.bonus !== "string") {
    throw new TypeError(`invalid bonus: ${state.bonus}`);
  }
  if (state.warning !== null && typeof state.warning !== "string") {
    throw new TypeError(`invalid warning: ${state.warning}`);
  }
  if (
    state.countdown !== null &&
    (typeof state.countdown !== "object" ||
      typeof state.countdown.label !== "string" ||
      !Number.isFinite(state.countdown.seconds))
  ) {
    throw new TypeError("invalid countdown");
  }
  if (state.failure !== null && typeof state.failure !== "object") {
    throw new TypeError("invalid failure");
  }
  return state;
}

function field(label, value) {
  return `${label}: ${value}`;
}

function ringRatio(seconds, duration) {
  return Math.max(0, Math.min(RING_STEPS, Math.ceil((seconds / duration) * RING_STEPS))) / RING_STEPS;
}

function unitRatio(value) {
  return Math.round(Math.max(0, Math.min(1, value)) * 1000) / 1000;
}

function hudBuffs(current) {
  const buffs = [];
  if (current.countdown?.label === LABELS.respawning) {
    buffs.push({ kind: "respawn", ratio: ringRatio(current.countdown.seconds, WAVE.respawnDelay), count: 0 });
  }
  for (const entry of current.buffs) {
    const timed = TIMED_BUFFS[entry.label];
    if (timed) buffs.push({ kind: timed.kind, ratio: ringRatio(entry.seconds, timed.duration), count: 0 });
  }
  if (current.eagleWard && !buffs.some((buff) => buff.kind === "eagle-ward")) {
    buffs.push({ kind: "eagle-ward", ratio: 1, count: 0 });
  }
  if (current.heavyShell > 0) {
    buffs.push({ kind: "heavy-shell", ratio: 1, count: current.heavyShell });
  }
  return buffs;
}

function hudBoss(boss) {
  if (boss === null) return null;
  const edges = [0, ...boss.thresholds, boss.maxHealth].sort((a, b) => a - b);
  return {
    encounter: boss.encounter,
    name: boss.name,
    phaseCue: boss.phaseCue !== null,
    segments: edges.slice(1).map((high, index) => {
      const low = edges[index];
      return {
        size: unitRatio((high - low) / boss.maxHealth),
        fill: unitRatio((boss.health - low) / (high - low)),
      };
    }),
  };
}

function hudModel(current, boss) {
  const roster = ENCOUNTERS.find((entry) => entry.level === current.level)?.roster ?? [];
  const enemies = Math.max(0, current.enemies);
  return {
    stage: current.level,
    stageLabel: stageLabel(current.level),
    lives: Math.max(0, current.lives),
    livesDanger: current.countdown?.label === LABELS.respawning || current.lives <= HUD_DANGER_LIVES,
    health: Math.max(0, Math.min(PLAYER_TANK.health, Math.ceil(current.health))),
    maxHealth: PLAYER_TANK.health,
    enemies,
    enemyTotal: Math.max(roster.length, enemies),
    bossPip: enemies > 0 && roster.some((unit) => unit in BOSSES),
    score: current.score,
    chain: current.chain > 1 ? current.chain : 0,
    abilities: ABILITY_KEYS.map((key) => ({
      ability: key,
      name: ABILITY_NAMES[key],
      icon: ABILITY_ICONS[key],
      key: ABILITY_KEY_HINTS[key],
      count: current.abilities[key].count,
      max: ABILITY.maxCharges,
      usable: current.abilities[key].usable,
    })),
    buffs: hudBuffs(current),
    boss: hudBoss(boss),
  };
}

export function screenView(state) {
  const current = createScreenState(state);
  const { screen } = current;
  const panels = {
    title: screen === SCREENS.menu || screen === SCREENS.levelSelect,
    menu: screen === SCREENS.menu,
    levelSelect: screen === SCREENS.levelSelect,
    hud: screen === SCREENS.playing || screen === SCREENS.paused || screen === SCREENS.gameOver,
    pause: screen === SCREENS.paused,
    gameOver: screen === SCREENS.gameOver,
    levelComplete: screen === SCREENS.levelComplete,
    failure: screen === SCREENS.failure,
  };
  const boss = screen === SCREENS.playing || screen === SCREENS.paused ? current.boss : null;
  const fields = {
    title: LABELS.title,
    "menu-start": LABELS.start,
    "menu-level-select": LABELS.levelSelect,
    "menu-quit": LABELS.quit,
    "level-select-title": LABELS.levelSelect,
    "level-select-back": LABELS.back,
    "hud-pause": LABELS.pause,
    "hud-bonus": current.bonus ?? "",
    "hud-warning": current.warning ?? "",
    "pause-title": LABELS.paused,
    "pause-resume": LABELS.continue,
    "pause-restart": LABELS.restart,
    "pause-map": LABELS.map,
    "gameover-title": LABELS.gameOver,
    "gameover-message": current.gameOverMessage,
    "gameover-stage-score": field(LABELS.stageScore, current.stats.stageScore),
    "gameover-retry": LABELS.retry,
    "gameover-map": LABELS.map,
    "gameover-menu": LABELS.menu,
    "complete-title": LABELS.levelComplete,
    "complete-time": field(LABELS.time, formatDuration(current.stats.timeSeconds)),
    "complete-continue": current.level < LEVELS.length ? LABELS.nextStage : LABELS.menu,
    "complete-retry": LABELS.replay,
    "complete-map": LABELS.map,
    "failure-title": LABELS.webgpuTitle,
    "failure-message": LABELS.webgpuMessage,
    "failure-detail": current.failure?.detail ?? "",
  };
  for (const option of LEVELS) {
    fields[`level-${option.level}`] = option.label;
  }
  return {
    screen,
    level: current.level,
    levelLabel: stageLabel(current.level),
    hud: hudModel(current, boss),
    panels,
    fields,
    gameOverCause: current.gameOverMessage === LABELS.eagleDestroyed ? "eagle" : "tank",
  };
}
