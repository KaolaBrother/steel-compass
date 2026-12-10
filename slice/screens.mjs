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

export const ARENA_HUD = Object.freeze({
  spPerPip: 2,
  maxPips: 10,
  maxArrows: 8,
  arrowSize: 34,
  arrowGap: 6,
  calloutSeconds: 2.4,
});

export const ARENA_HUD_LABELS = Object.freeze({
  lives: "生命",
  score: "分数",
  enemies: "敌军",
  structure: "结构",
  momentum: "势能",
  overdrive: "超载",
  fire: "开火",
  ready: "就绪",
});

export const ARENA_OBJECTIVE_LABELS = Object.freeze({
  defend: "保卫",
  escort: "护送",
  breach: "破袭",
  hold: "坚守",
  hunt: "猎杀",
});

export const ARENA_CLOCK_KINDS = Object.freeze({
  tide: Object.freeze({ label: "潮汐", icon: "clock" }),
  pour: Object.freeze({ label: "浇注", icon: "flame" }),
  storm: Object.freeze({ label: "沙暴", icon: "cloud" }),
  collapse: Object.freeze({ label: "危墙", icon: "warning" }),
});

export const ARENA_STYLE_KILLS = Object.freeze({
  rear: "背击",
  ricochet: "跳弹",
  chain: "连锁",
  high: "高地",
  crush: "碾压",
});

const ARROW_KINDS = new Set(["threat", "objective", "pickup"]);
const ARROW_PRIORITY = Object.freeze({ threat: 30, objective: 20, pickup: 10 });
const OBJECTIVE_KINDS = new Set(Object.keys(ARENA_OBJECTIVE_LABELS));

function finitePoint(point, name) {
  if (
    point === null
    || typeof point !== "object"
    || !Number.isFinite(point.x)
    || !Number.isFinite(point.y)
  ) {
    throw new TypeError(`invalid ${name}`);
  }
  return { x: point.x, y: point.y };
}

function clampUnitInterval(value, name) {
  if (!Number.isFinite(value)) {
    throw new TypeError(`invalid ${name}: ${value}`);
  }
  return Math.min(1, Math.max(0, value));
}

function structurePips(sp, spMax) {
  const per = Math.max(ARENA_HUD.spPerPip, spMax / ARENA_HUD.maxPips);
  const total = Math.ceil(spMax / per - 1e-9);
  const pips = [];
  for (let index = 0; index < total; index += 1) {
    const fill = Math.min(per, Math.max(0, sp - index * per)) / per;
    pips.push(fill === 1 ? 1 : fill === 0 ? 0 : 0.5);
  }
  return pips;
}

function normalizeArenaObjective(input) {
  if (input === undefined || input === null) return null;
  if (typeof input !== "object" || !OBJECTIVE_KINDS.has(input.kind)) {
    throw new TypeError("invalid objective.kind");
  }
  const progress = clampUnitInterval(input.progress, "objective.progress");
  let phase = null;
  if (input.phase !== undefined && input.phase !== null) {
    if (
      typeof input.phase !== "object"
      || !Number.isInteger(input.phase.index)
      || input.phase.index < 1
      || !Number.isInteger(input.phase.count)
      || input.phase.count < input.phase.index
    ) {
      throw new TypeError("invalid objective.phase");
    }
    phase = { index: input.phase.index, count: input.phase.count };
  }
  let pips = null;
  if (input.sp !== undefined || input.spMax !== undefined) {
    if (!Number.isFinite(input.sp) || input.sp < 0 || !Number.isFinite(input.spMax) || input.spMax <= 0) {
      throw new TypeError("invalid objective structure");
    }
    pips = structurePips(input.sp, input.spMax);
  }
  if (input.label !== undefined && input.label !== null && typeof input.label !== "string") {
    throw new TypeError("invalid objective.label");
  }
  if (input.note !== undefined && input.note !== null && typeof input.note !== "string") {
    throw new TypeError("invalid objective.note");
  }
  return {
    kind: input.kind,
    label: input.label ?? ARENA_OBJECTIVE_LABELS[input.kind],
    phase,
    phaseLabel: phase === null ? "" : `阶段 ${phase.index}/${phase.count}`,
    note: input.note ?? "",
    progress,
    pips,
  };
}

function normalizeArenaClock(input) {
  if (input === undefined || input === null) return null;
  if (
    typeof input !== "object"
    || !Number.isFinite(input.seconds)
    || input.seconds < 0
    || !Number.isFinite(input.total)
    || input.total <= 0
  ) {
    throw new TypeError("invalid clock");
  }
  const preset = ARENA_CLOCK_KINDS[input.kind] ?? null;
  const icon = input.icon ?? preset?.icon ?? "clock";
  const label = input.label ?? preset?.label ?? "";
  if (typeof icon !== "string" || typeof label !== "string") {
    throw new TypeError("invalid clock face");
  }
  return {
    kind: input.kind ?? null,
    icon,
    label,
    seconds: input.seconds,
    total: input.total,
    ratio: clampUnitInterval(input.seconds / input.total, "clock.ratio"),
  };
}

function normalizeArenaButton(input) {
  if (
    input === null
    || typeof input !== "object"
    || typeof input.key !== "string"
    || input.key.length === 0
    || typeof input.name !== "string"
    || input.name.length === 0
    || typeof input.icon !== "string"
    || input.icon.length === 0
    || !Number.isInteger(input.charges)
    || !Number.isInteger(input.maxCharges)
    || input.maxCharges < 1
    || typeof input.usable !== "boolean"
  ) {
    throw new TypeError("invalid button");
  }
  return {
    key: input.key,
    name: input.name,
    icon: input.icon,
    charges: Math.min(input.maxCharges, Math.max(0, input.charges)),
    maxCharges: input.maxCharges,
    usable: input.usable,
  };
}

function arrowLayout(entities, project, rect, viewport) {
  const centre = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
  const reach = ARENA_HUD.arrowSize / 2 + ARENA_HUD.arrowGap;
  const ring = {
    x: rect.x - reach,
    y: rect.y - reach,
    w: rect.w + reach * 2,
    h: rect.h + reach * 2,
  };
  const inset = ARENA_HUD.arrowSize / 2 + 2;
  const candidates = [];
  for (const [order, entity] of entities.entries()) {
    const projected = finitePoint(project(entity.x, entity.y), "projected entity");
    if (
      projected.x >= rect.x && projected.x <= rect.x + rect.w
      && projected.y >= rect.y && projected.y <= rect.y + rect.h
    ) {
      continue;
    }
    const dx = projected.x - centre.x;
    const dy = projected.y - centre.y;
    if (dx === 0 && dy === 0) continue;
    const tx = dx > 0
      ? (ring.x + ring.w - centre.x) / dx
      : dx < 0 ? (ring.x - centre.x) / dx : Number.POSITIVE_INFINITY;
    const ty = dy > 0
      ? (ring.y + ring.h - centre.y) / dy
      : dy < 0 ? (ring.y - centre.y) / dy : Number.POSITIVE_INFINITY;
    const t = Math.min(tx, ty);
    const anchor = {
      x: Math.min(viewport.w - inset, Math.max(inset, centre.x + dx * t)),
      y: Math.min(viewport.h - inset, Math.max(inset, centre.y + dy * t)),
    };
    candidates.push({
      x: Math.round(anchor.x * 10) / 10,
      y: Math.round(anchor.y * 10) / 10,
      angle: Math.round((Math.atan2(dy, dx) * 180) / Math.PI * 10) / 10,
      kind: entity.kind,
      priority: entity.priority,
      pulse: entity.pulse === true,
      distance: Math.hypot(dx, dy),
      order,
    });
  }
  candidates.sort((a, b) => (b.pulse === true ? 1 : 0) - (a.pulse === true ? 1 : 0) || b.priority - a.priority || a.distance - b.distance || a.order - b.order);
  return candidates.slice(0, ARENA_HUD.maxArrows).map(({ order, distance, ...arrow }) => arrow);
}

export function arenaHudModel(input, seams) {
  if (input === null || typeof input !== "object") {
    throw new TypeError("invalid arena hud input");
  }
  if (typeof seams?.project !== "function") {
    throw new TypeError("invalid project seam");
  }
  const project = seams.project;
  const rect = seams.protectedRect;
  if (
    rect === null
    || typeof rect !== "object"
    || !Number.isFinite(rect.x)
    || !Number.isFinite(rect.y)
    || !Number.isFinite(rect.w)
    || rect.w <= 0
    || !Number.isFinite(rect.h)
    || rect.h <= 0
  ) {
    throw new TypeError("invalid protectedRect seam");
  }
  const viewport = seams.viewport;
  if (
    viewport === null
    || typeof viewport !== "object"
    || !Number.isFinite(viewport.w)
    || viewport.w <= 0
    || !Number.isFinite(viewport.h)
    || viewport.h <= 0
  ) {
    throw new TypeError("invalid viewport seam");
  }

  if (!Number.isInteger(input.stage) || input.stage < 1) {
    throw new TypeError("invalid stage");
  }
  if (input.stageLabel !== undefined && input.stageLabel !== null && typeof input.stageLabel !== "string") {
    throw new TypeError("invalid stageLabel");
  }
  for (const key of ["lives", "score", "chain"]) {
    if (!Number.isFinite(input[key])) {
      throw new TypeError(`invalid ${key}: ${input[key]}`);
    }
  }
  if (input.enemies !== null && input.enemies !== undefined && !Number.isInteger(input.enemies)) {
    throw new TypeError("invalid enemies");
  }
  if (
    input.structure === null
    || typeof input.structure !== "object"
    || !Number.isFinite(input.structure.sp)
    || input.structure.sp < 0
    || !Number.isFinite(input.structure.spMax)
    || input.structure.spMax <= 0
  ) {
    throw new TypeError("invalid structure");
  }
  if (
    input.reload === null
    || typeof input.reload !== "object"
    || !Number.isFinite(input.reload.remaining)
    || input.reload.remaining < 0
    || !Number.isFinite(input.reload.total)
    || input.reload.total <= 0
  ) {
    throw new TypeError("invalid reload");
  }
  if (!Array.isArray(input.entities)) {
    throw new TypeError("invalid entities");
  }
  const entities = input.entities.map((entity) => {
    if (
      entity === null
      || typeof entity !== "object"
      || !ARROW_KINDS.has(entity.kind)
      || !Number.isFinite(entity.x)
      || !Number.isFinite(entity.y)
      || (entity.priority !== undefined && !Number.isFinite(entity.priority))
      || (entity.pulse !== undefined && typeof entity.pulse !== "boolean")
    ) {
      throw new TypeError("invalid entity");
    }
    return {
      x: entity.x,
      y: entity.y,
      kind: entity.kind,
      priority: entity.priority ?? ARROW_PRIORITY[entity.kind],
      pulse: entity.pulse === true,
    };
  });
  if (!Array.isArray(input.markers)) {
    throw new TypeError("invalid markers");
  }
  const markers = input.markers.flatMap((marker) => {
    if (marker === null || typeof marker !== "object" || typeof marker.kind !== "string") {
      throw new TypeError("invalid marker");
    }
    const projected = finitePoint(project(marker.x, marker.y), "projected marker");
    if (
      projected.x < 0 || projected.x > viewport.w
      || projected.y < 0 || projected.y > viewport.h
    ) {
      return [];
    }
    return [{
      x: projected.x,
      y: projected.y,
      kind: marker.kind,
      label: marker.label ?? null,
    }];
  });
  if (!Array.isArray(input.buttons)) {
    throw new TypeError("invalid buttons");
  }
  const buttons = input.buttons.map(normalizeArenaButton);

  let aim = null;
  if (input.aim !== undefined && input.aim !== null) {
    const from = finitePoint(input.aim.from, "aim.from");
    const to = finitePoint(input.aim.to, "aim.to");
    const a = finitePoint(project(from.x, from.y), "projected aim.from");
    const b = finitePoint(project(to.x, to.y), "projected aim.to");
    aim = { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
  }

  const reloadRatio = 1 - Math.min(1, input.reload.remaining / input.reload.total);
  const chain = input.chain > 1 ? Math.floor(input.chain) : 0;
  const overdrive = input.overdrive !== undefined && input.overdrive !== null
    ? clampUnitInterval(input.overdrive.seconds ?? 0, "overdrive.seconds") > 0
    : false;

  return {
    band: {
      stage: input.stage,
      stageLabel: input.stageLabel ?? `第${NUMERALS[input.stage - 1] ?? input.stage}关`,
      lives: Math.max(0, Math.floor(input.lives)),
      livesDanger: input.lives <= STAKES.dangerLives,
      enemies: input.enemies ?? null,
      score: Math.max(0, Math.round(input.score)),
      chain,
      momentum: {
        multiplier: chain,
        overdrive,
      },
      structure: {
        pips: structurePips(input.structure.sp, input.structure.spMax),
        sp: input.structure.sp,
        spMax: input.structure.spMax,
      },
      clock: normalizeArenaClock(input.clock),
    },
    reload: {
      ratio: reloadRatio,
      ready: input.reload.remaining <= 0,
    },
    aim,
    reticle: aim === null ? null : { x: aim.x1, y: aim.y1 },
    arrows: arrowLayout(entities, seams.project, rect, viewport),
    markers,
    objective: normalizeArenaObjective(input.objective),
    buttons,
  };
}

export const ARENA_BOSS_NAMES = Object.freeze({ warden: "桥头守卫", marshal: "导弹元帅", crown: "城堡王冠" });
export const ARENA_WEAK_WINDOWS = Object.freeze({ track: "履带瘫痪", pylon: "撞上钢柱", abutment: "撞上桥头", racks: "弹架打开 · 打尾部" });
export const ARENA_DUEL_CALLS = Object.freeze({ volley: "导弹齐射", rackLost: "击落弹架", sweep: "光束横扫", turretLost: "击毁角炮", collar: "护盾落下", core: "核心开启 · 打尾部" });

export function arenaCalloutFor(event) {
  if (event === null || typeof event !== "object" || typeof event.type !== "string") return null;
  if (event.type === "style-kill") {
    const text = ARENA_STYLE_KILLS[event.kind];
    if (text === undefined) return null;
    return { icon: "star", tone: "player", text };
  }
  if (event.type === "overdrive-started") {
    return { icon: "rapid-fire", tone: "player", text: `${ARENA_HUD_LABELS.overdrive}！` };
  }
  if (event.type === "supply-landed") {
    return { icon: "heart", tone: "support", text: "补给已着陆" };
  }
  if (event.type === "phase-changed") {
    if (!Number.isInteger(event.phase) || !Number.isInteger(event.phases)) return null;
    return { icon: "arrow", tone: "info", text: `阶段 ${event.phase}/${event.phases}` };
  }
  if (event.type === "boss-incoming") {
    const name = ARENA_BOSS_NAMES[event.encounter];
    return name === undefined ? null : { icon: "enemy-boss", tone: "info", text: `${name}来袭` };
  }
  if (event.type === "duel-weak-window-opened") {
    const text = ARENA_WEAK_WINDOWS[event.cause];
    return text === undefined ? null : { icon: "star", tone: "player", text };
  }
  if (event.type === "duel-commitment-started" && event.kind === "volley") {
    return { icon: "warning", tone: "info", text: ARENA_DUEL_CALLS.volley };
  }
  if (event.type === "marshal-rack-lost") {
    return { icon: "star", tone: "player", text: ARENA_DUEL_CALLS.rackLost };
  }
  if (event.type === "duel-commitment-started" && event.kind === "sweep") {
    return { icon: "warning", tone: "info", text: ARENA_DUEL_CALLS.sweep };
  }
  if (event.type === "crown-turret-lost") {
    return { icon: "star", tone: "player", text: ARENA_DUEL_CALLS.turretLost };
  }
  if (event.type === "boss-phase-changed" && event.encounter === "crown") {
    const text = event.phase === 1 ? ARENA_DUEL_CALLS.collar : event.phase === 2 ? ARENA_DUEL_CALLS.core : undefined;
    return text === undefined ? null : { icon: "star", tone: "player", text };
  }
  return null;
}
