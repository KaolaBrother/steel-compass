import { STAKES } from "./stakes.mjs";
import { COMPANIONS, UNITS } from "./tuning.mjs";

export const SCREENS = Object.freeze({
  menu: "menu",
  levelSelect: "level-select",
  playing: "playing",
  paused: "paused",
  gameOver: "game-over",
  levelComplete: "level-complete",
  failure: "failure",
});

export const LABELS = Object.freeze({
  title: "钢铁罗盘",
  back: "返回",
  resume: "继续游戏",
  restart: "重新开始",
  stageStart: "开始",
  stageRestart: "从本关开头",
  score: "分数",
  lives: "生命",
  par: "标准时间",
  bestScore: "最佳得分",
  bestTime: "最佳用时",
  aces: "王牌",
  bestChain: "最佳连击",
  bonusNoDeath: "无损通关",
  bonusUnderPar: "限时达成",
  stars: "星级",
  lockedStage: "未解锁",
});

export function formatDuration(seconds) {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.trunc(seconds)) : 0;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

const DIGITS = Object.freeze(["", "一", "二", "三", "四", "五", "六", "七", "八", "九"]);

export function chineseNumber(n) {
  if (!Number.isInteger(n) || n < 1 || n > 99) return String(n);
  const tens = Math.floor(n / 10);
  return `${tens > 1 ? DIGITS[tens] : ""}${tens > 0 ? "十" : ""}${DIGITS[n % 10]}`;
}

export const ARENA_HUD = Object.freeze({
  spPerPip: 2,
  maxPips: 10,
  maxArrows: 8,
  arrowSize: 34,
  arrowGap: 6,
  markerRoom: Object.freeze({ marker: 80, ally: 24 }),
  calloutSeconds: 2.4,
  calloutRest: 12,
});

export const ARENA_HUD_LABELS = Object.freeze({
  lives: "生命",
  score: "分数",
  enemies: "敌军",
  structure: "结构",
  momentum: "势能",
  overdrive: "超载",
  fire: "大炮",
  empty: "大炮充能中",
  drone: "无人机",
  level: (n) => `${n}级`,
  pair: (sides) => sides.map((side) => `${side.name} ${Math.ceil(side.ratio * 100)}%`).join(" · "),
  tug: (own, foe, held, posts) => `我方基地 ${own}% · 敌方基地 ${foe}% · 据点 ${held}/${posts}`,
  shielded: (name) => `${name}有护盾 · 先占据点`,
  cars: (left, count) => `车厢剩 ${left}/${count}`,
  captive: (name) => `${name}等你来救 · 开进光圈`,
  companionOrder: Object.freeze({ follow: "跟我走", hold: "守住这里" }),
  companionBack: (seconds) => `${seconds} 秒后回来`,
});

function normalizeArenaDrone(drone) {
  if (drone === undefined || drone === null) return null;
  if (typeof drone !== "object" || !Number.isInteger(drone.level) || drone.level < 1 || !Number.isInteger(drone.count) || drone.count < 1) {
    throw new TypeError("invalid drone");
  }
  return { icon: drone.icon ?? "drone", name: drone.name ?? ARENA_HUD_LABELS.drone, level: drone.level, count: drone.count };
}

function normalizeArenaCompanion(companion) {
  if (companion === undefined || companion === null) return null;
  if (typeof companion !== "object" || typeof companion.who !== "string" || typeof companion.name !== "string" || ARENA_HUD_LABELS.companionOrder[companion.order] === undefined || (companion.back !== null && !Number.isInteger(companion.back))) {
    throw new TypeError("invalid companion");
  }
  const { who, name, icon, order, back } = companion;
  return { who, name, icon, order, back, share: clampUnitInterval(companion.share, "companion.share"), status: back === null ? ARENA_HUD_LABELS.companionOrder[order] : ARENA_HUD_LABELS.companionBack(back) };
}

export const ARENA_OBJECTIVE_LABELS = Object.freeze({
  defend: "保卫",
  escort: "护送",
  breach: "破袭",
  hold: "坚守",
  hunt: "猎杀",
  push: "推线",
  rescue: "救援",
  intercept: "拦截",
});

export const ARENA_CLOCK_KINDS = Object.freeze({
  tide: Object.freeze({ label: "潮汐", icon: "clock" }),
  pour: Object.freeze({ label: "浇注", icon: "flame" }),
  storm: Object.freeze({ label: "沙暴", icon: "cloud" }),
  collapse: Object.freeze({ label: "危墙", icon: "warning" }),
  wave: Object.freeze({ label: "下一波", icon: "enemy-tank" }),
});

export const ARENA_STYLE_KILLS = Object.freeze({
  rear: "背击",
  ricochet: "跳弹",
  chain: "连锁",
  high: "高地",
  crush: "碾压",
});

export const ACE_NAMES = Object.freeze({ plated: "重甲", frenzied: "狂热", mending: "自愈" });

const FIELD_CALLS = Object.freeze({
  airdrop: Object.freeze({ icon: "fortify", tone: "support", text: "空投物资 · 绿圈处接" }),
  shelling: Object.freeze({ icon: "warning", tone: "info", text: "敌方炮击 · 避开红圈" }),
  bombers: Object.freeze({ icon: "missile", tone: "support", text: "友军空袭 · 轰炸机到了" }),
  hauler: Object.freeze({ icon: "enemy-hauler", tone: "player", text: "运输车出现 · 截下补给" }),
  raid: Object.freeze({ icon: "drone", tone: "danger", text: "自爆无人机来袭 · 变红就躲" }),
});

const LANE_SIDES = new Set([null, "own", "foe"]);

const ARROW_KINDS = new Set(["threat", "objective", "pickup", "own", "foe", "neutral"]);
const ARROW_PRIORITY = Object.freeze({ threat: 30, objective: 20, pickup: 10, own: 22, foe: 24, neutral: 23 });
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

function normalizePair(pair) {
  if (!Array.isArray(pair) || pair.length !== 2 || pair.some((side) => typeof side?.name !== "string" || side.name.length === 0)) {
    throw new TypeError("invalid objective.pair");
  }
  return pair.map((side) => ({ name: side.name, mark: side.name[0], ratio: clampUnitInterval(side.ratio, "objective.pair.ratio"), pressed: side.pressed === true }));
}

function normalizeTug(tug) {
  if (typeof tug !== "object" || !Array.isArray(tug.posts) || tug.posts.some((post) => !LANE_SIDES.has(post.owner))) {
    throw new TypeError("invalid objective.tug");
  }
  return {
    own: clampUnitInterval(tug.own, "objective.tug.own"),
    foe: clampUnitInterval(tug.foe, "objective.tug.foe"),
    posts: tug.posts.map((post) => ({ owner: post.owner, fill: Math.min(1, Math.max(-1, post.fill)), contested: post.contested === true })),
  };
}

function normalizeCars(cars) {
  if (!Array.isArray(cars) || cars.some((car) => typeof car?.unit !== "string")) throw new TypeError("invalid objective.cars");
  return cars.map(({ unit, fill }) => ({ unit, fill: clampUnitInterval(fill, "objective.cars.fill") }));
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
    ...(input.pair ? { pair: normalizePair(input.pair) } : {}),
    ...(input.tug ? { tug: normalizeTug(input.tug) } : {}),
    ...(input.cars ? { cars: normalizeCars(input.cars) } : {}),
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
    input.big === null
    || typeof input.big !== "object"
    || !Number.isInteger(input.big.charges)
    || !Number.isInteger(input.big.max)
    || input.big.max < 1
    || input.big.charges < 0
    || input.big.charges > input.big.max
    || !Number.isFinite(input.big.remaining)
    || input.big.remaining < 0
    || !Number.isFinite(input.big.total)
    || input.big.total <= 0
  ) {
    throw new TypeError("invalid big");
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
      || projected.y < rect.y || projected.y > viewport.h
    ) {
      return [];
    }
    return [{
      x: projected.x,
      y: projected.y,
      kind: marker.kind,
      label: marker.label ?? null,
      ...(projected.y - rect.y < ARENA_HUD.markerRoom[marker.kind === "ally" ? "ally" : "marker"] ? { below: true } : {}),
    }];
  });
  if (!Array.isArray(input.buttons)) {
    throw new TypeError("invalid buttons");
  }
  const buttons = input.buttons.map(normalizeArenaButton);

  const full = input.big.charges >= input.big.max;
  const chain = input.chain > 1 ? Math.floor(input.chain) : 0;
  const overdrive = input.overdrive !== undefined && input.overdrive !== null
    ? clampUnitInterval(input.overdrive.seconds ?? 0, "overdrive.seconds") > 0
    : false;

  return {
    band: {
      stage: input.stage,
      stageLabel: input.stageLabel ?? `第${chineseNumber(input.stage)}关`,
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
    big: {
      charges: input.big.charges,
      max: input.big.max,
      ratio: full ? 1 : 1 - Math.min(1, input.big.remaining / input.big.total),
      ready: input.big.charges > 0,
      icon: input.big.icon ?? "shell",
      name: input.big.name ?? ARENA_HUD_LABELS.fire,
      level: Number.isInteger(input.big.level) ? input.big.level : 1,
    },
    drone: normalizeArenaDrone(input.drone),
    companion: normalizeArenaCompanion(input.companion),
    arrows: arrowLayout(entities, seams.project, rect, viewport),
    markers,
    objective: normalizeArenaObjective(input.objective),
    buttons,
  };
}

export const ARENA_BOSS_NAMES = Object.freeze({ warden: "桥头守卫", marshal: "导弹元帅", crown: "城堡王冠", train: "装甲列车", hive: "蜂巢" });
export const ARENA_WEAK_WINDOWS = Object.freeze({ track: "履带瘫痪", pylon: "撞上钢柱", abutment: "撞上桥头", racks: "弹架打开 · 打尾部", siding: "锅炉暴露 · 集中开火", hatch: "舱口打开 · 打它！" });
export const ARENA_DUEL_CALLS = Object.freeze({ volley: "导弹齐射", rackLost: "击落弹架", sweep: "光束横扫", turretLost: "击毁角炮", collar: "护盾落下", core: "核心开启 · 打尾部", swarm: "机群全灭 · 舱口开得更久", ashore: "蜂巢上岸 · 绕后打" });
export const ARENA_TRAIN_CALLS = Object.freeze({
  siding: (name) => `${name}已接通`,
  main: (name) => `${name}已断开`,
  diverted: "列车开进岔线",
  leaving: "列车倒车离站",
  car: Object.freeze({ "gun-car": "击毁炮塔车厢", "troop-car": "击毁运兵车厢" }),
  faster: "列车加速",
  rammed: "被列车撞飞 · 离开铁轨",
});

function laneCallout(event) {
  if (event.type === "outpost-changed") {
    if (event.owner === "own") return { icon: "star", tone: "support", text: `占领${event.name}据点` };
    if (event.owner === "foe") return { icon: "warning", tone: "danger", text: `敌军占领${event.name}据点` };
    return event.from === "own" ? { icon: "warning", tone: "danger", text: `${event.name}据点失守` } : null;
  }
  if (event.type === "base-shield") {
    if (!event.open) return null;
    return event.side === "foe"
      ? { icon: "shield", tone: "player", text: `${event.name}护盾已破 · 进攻` }
      : { icon: "warning", tone: "danger", text: `${event.name}失去护盾 · 回防` };
  }
  if (event.type !== "tank-destroyed" || !event.fort) return null;
  return event.fort.side === "foe"
    ? { icon: "star", tone: "player", text: `摧毁${event.fort.name}！` }
    : { icon: "warning", tone: "danger", text: `${event.fort.name}被摧毁` };
}

function trainCallout(event) {
  const T = ARENA_TRAIN_CALLS;
  if (event.type === "switch-thrown") return event.thrown ? { icon: "star", tone: "player", text: T.siding(event.name) } : { icon: "arrow", tone: "info", text: T.main(event.name) };
  if (event.type === "train-diverted") return { icon: "enemy-train", tone: "player", text: T.diverted };
  if (event.type === "duel-weak-window-closed" && event.cause === "siding") return { icon: "warning", tone: "danger", text: T.leaving };
  if (event.type === "train-rammed" && event.faction === "player") return { icon: "warning", tone: "danger", text: T.rammed };
  if (event.type === "car-destroyed") return { icon: "star", tone: "player", text: `${T.car[event.unit]} · ${T.faster}` };
  return null;
}

const MISSION_PHASES = Object.freeze({ rescue: "救出队友", intercept: "拦住卡车队" });

function missionCallout(event) {
  const name = event.name ?? "队友";
  if (event.type === "phase-changed" && MISSION_PHASES[event.objective] !== undefined && Number.isInteger(event.phase) && Number.isInteger(event.phases)) {
    return { icon: "arrow", tone: "info", text: `阶段 ${event.phase}/${event.phases} · ${MISSION_PHASES[event.objective]}` };
  }
  if (event.type === "captive-freed") return { icon: "heart", tone: "support", text: `${name}：多谢！我跟你走` };
  if (event.type === "command-destroyed") return { icon: "star", tone: "player", text: "指挥车没了 · 敌人慢下来了" };
  if (event.type === "drones-launched") return { icon: "enemy-drone-truck", tone: "danger", text: `无人机车放出 ${event.count} 架自爆无人机` };
  if (event.type === "drone-truck-destroyed") return { icon: "star", tone: "player", text: "无人机车没了 · 天上的也掉下来了" };
  if (event.type === "transport-opening") return { icon: "enemy-transport", tone: "info", text: "运兵车放下跳板了" };
  if (event.type === "truck-escaped") {
    const left = event.limit - event.escaped;
    return { icon: "enemy-truck", tone: "danger", text: left > 0 ? `跑掉一辆卡车 · 还能放 ${left} 辆` : left === 0 ? "跑掉一辆卡车 · 不能再放了" : "放跑的卡车太多了" };
  }
  return null;
}

function companionCallout(event) {
  const { name, icon } = COMPANIONS.crew[event.who];
  if (event.type === "companion-joined") return event.at > 0 ? { icon, tone: "support", text: `${name}归队了` } : null;
  if (event.type === "companion-down") return { icon, tone: "info", text: `${name}的${UNITS[COMPANIONS.crew[event.who].unit].flies ? "飞机" : "车"}坏了 · ${event.seconds} 秒后回来` };
  if (event.type === "companion-returning") return { icon, tone: "support", text: `${name}修好了 · ${event.seconds} 秒后归队` };
  if (event.type === "companion-order") return { icon, tone: "support", text: `${name} · ${ARENA_HUD_LABELS.companionOrder[event.order]}` };
  return null;
}

export function arenaCalloutFor(event) {
  if (event === null || typeof event !== "object" || typeof event.type !== "string") return null;
  const train = trainCallout(event);
  if (train !== null) return train;
  if (event.who !== undefined && event.type.startsWith("companion-")) return companionCallout(event);
  const lane = laneCallout(event);
  if (lane !== null) return lane;
  const mission = missionCallout(event);
  if (mission !== null) return mission;
  if (event.type === "style-kill") {
    const text = ARENA_STYLE_KILLS[event.kind];
    if (text === undefined) return null;
    return { icon: "star", tone: "player", text, topic: event.kind };
  }
  if (event.type === "overdrive-started") {
    return { icon: "rapid-fire", tone: "player", text: `${ARENA_HUD_LABELS.overdrive}！`, topic: "overdrive" };
  }
  if (event.type === "field-event") return FIELD_CALLS[event.event] ?? null;
  if (event.type === "hauler-destroyed") return { icon: "star", tone: "player", text: "截获运输车！" };
  if (event.type === "hauler-escaped") return { icon: "enemy-hauler", tone: "info", text: "运输车开走了" };
  if (event.type === "enemy-spawned" && ACE_NAMES[event.ace] !== undefined) {
    return { icon: "crown", tone: "info", text: `王牌来袭 · ${ACE_NAMES[event.ace]}` };
  }
  if (event.type === "enemy-spawned" && event.unit === "copter") return { icon: "enemy-copter", tone: "danger", text: "敌方直升机来了" };
  if (event.type === "breach-opened") return { icon: "star", tone: "support", text: `${event.name}打开了 · 友军冲锋` };
  if (event.type === "ace-destroyed") return { icon: "star", tone: "player", text: "击毁王牌！" };
  if (event.type === "missile-strike-started") return { icon: "missile", tone: "support", text: `基地发射塔开火 · ${event.max} 枚导弹` };
  if (event.type === "turret-placed") return { icon: "turret", tone: "support", text: `炮台就位 · ${event.standing}/${event.cap} 座` };
  if (event.type === "turret-refused") return { icon: "turret", tone: "info", text: "这里放不下炮台" };
  if (event.type === "ally-destroyed" && event.unit === "turret") return { icon: "turret", tone: "info", text: "炮台被摧毁" };
  if (event.type === "ally-destroyed" && event.unit === "truck") return { icon: "warning", tone: "danger", text: "丢了一辆卡车" };
  if (event.type === "assault-shifted" && event.name) return { icon: "warning", tone: "danger", text: `敌军转攻${event.name}` };
  if (event.type === "bridge-blown") return { icon: "star", tone: "player", text: event.fallen > 0 ? `大桥炸断 · 带走 ${event.fallen} 辆` : "大桥炸断" };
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
  if (event.type === "hive-landing") return { icon: "warning", tone: "info", text: `蜂巢冲向${event.name}` };
  if (event.type === "hive-landed") return { icon: "star", tone: "player", text: ARENA_DUEL_CALLS.ashore };
  if (event.type === "swarm-cleared") return { icon: "star", tone: "player", text: ARENA_DUEL_CALLS.swarm };
  if (event.type === "boss-phase-changed" && event.encounter === "crown") {
    const text = event.phase === 1 ? ARENA_DUEL_CALLS.collar : event.phase === 2 ? ARENA_DUEL_CALLS.core : undefined;
    return text === undefined ? null : { icon: "star", tone: "player", text };
  }
  return null;
}
