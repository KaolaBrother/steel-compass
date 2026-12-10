import { BOSSES, ENCOUNTERS } from "../slice/encounters.mjs";
import { ACTIONS, LABELS, LEVELS, SCREENS, formatDuration } from "../slice/screens.mjs";
import { STAKES } from "../slice/stakes.mjs";
import { stageTheme } from "./stage-themes.mjs";

export const INTRO_SECONDS = 2.2;
export const ROW_SECONDS = 0.3;
export const STAR_SECONDS = 0.25;
export const GAME_OVER_SATURATION = 0.3;

const GAMEPAD_START = 9;
const GAMEPAD_DEADZONE = 0.5;
const PAUSE_KEYS = new Set(["Escape", "KeyP"]);
const TOUCH_POINTERS = new Set(["touch", "pen"]);
const PAUSABLE = new Set([SCREENS.playing, SCREENS.paused]);

export const ENEMY_LOOKS = Object.freeze({
  basic: Object.freeze({ name: "普通坦克", icon: "enemy-tank", does: "shell" }),
  fast: Object.freeze({ name: "快速坦克", icon: "enemy-fast", does: "speed" }),
  power: Object.freeze({ name: "重炮坦克", icon: "enemy-power", does: "heavy-shell" }),
  armor: Object.freeze({ name: "装甲坦克", icon: "enemy-armor", does: "shield" }),
  mortar: Object.freeze({ name: "迫击炮车", icon: "enemy-mortar", does: "lob" }),
  rail: Object.freeze({ name: "轨道炮车", icon: "enemy-rail", does: "beam" }),
  bulwark: Object.freeze({ name: "盾墙坦克", icon: "enemy-bulwark", does: "front-shield" }),
  boss: Object.freeze({ name: "首领", icon: "enemy-boss", does: "crown" }),
  guard: Object.freeze({ name: "桥头守卫", icon: "enemy-boss", does: "rapid-fire" }),
  marshal: Object.freeze({ name: "导弹元帅", icon: "enemy-boss", does: "missile" }),
  crown: Object.freeze({ name: "城堡王冠", icon: "enemy-boss", does: "flame" }),
  warden: Object.freeze({ name: "桥头守卫", icon: "enemy-boss", does: "heavy-shell" }),
});

export const HOUR_GLYPHS = Object.freeze({
  morning: "sunrise",
  "late morning": "sunrise",
  "hard noon": "sun",
  "golden hour": "sunset",
  dusk: "sunset",
  "blue hour": "moon",
  "overcast evening": "cloud",
  night: "moon",
  moonlight: "moon",
  "fires and alarms": "flame",
});

const BONUS_ROWS = Object.freeze([
  Object.freeze({ key: "noDeath", icon: "heart", label: LABELS.bonusNoDeath, value: STAKES.noDeathBonus }),
  Object.freeze({ key: "underPar", icon: "clock", label: LABELS.bonusUnderPar, value: STAKES.parBonus }),
  Object.freeze({ key: "fortress", icon: "fortify", label: LABELS.bonusFortress, value: STAKES.fortressBonus }),
]);

function rosterKinds(level) {
  const roster = ENCOUNTERS.find((entry) => entry.level === level)?.roster ?? [];
  return roster.map((entry) => (typeof entry === "string" ? entry : entry.unit));
}

export function introModel(level) {
  const option = LEVELS.find((entry) => entry.level === level);
  const seen = new Set(ENCOUNTERS.filter((entry) => entry.level < level).flatMap((entry) => rosterKinds(entry.level)));
  const counts = new Map();
  for (const kind of rosterKinds(level)) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  return {
    level,
    title: `${option.ordinal} · ${option.theme}`,
    hour: HOUR_GLYPHS[stageTheme(level).hour],
    roster: [...counts].map(([kind, count]) => ({
      kind,
      count,
      boss: kind in BOSSES,
      isNew: !seen.has(kind),
      ...ENEMY_LOOKS[kind],
    })),
  };
}

export function resultsModel({ stats, tally, score, newBestScore = false, newBestTime = false }) {
  const kills = Object.keys(STAKES.score)
    .filter((kind) => tally.kills[kind] > 0)
    .map((kind) => ({
      key: kind,
      icon: ENEMY_LOOKS[kind].icon,
      label: ENEMY_LOOKS[kind].name,
      count: tally.kills[kind],
      value: tally.kills[kind] * STAKES.score[kind],
    }));
  const chain = {
    key: "chain",
    icon: "rapid-fire",
    label: `${LABELS.bestChain} ×${tally.bestChain}`,
    count: null,
    value: tally.chainBonus,
  };
  const bonuses = BONUS_ROWS
    .filter((row) => stats.bonuses[row.key])
    .map((row) => ({ ...row, count: null }));
  return {
    rows: [...kills, chain, ...bonuses],
    total: stats.stageScore,
    runScore: score,
    stars: stats.stars,
    time: formatDuration(stats.timeSeconds),
    newBestScore,
    newBestTime,
  };
}

export function tallyDuration(model) {
  return (model.rows.length + 1) * ROW_SECONDS + model.stars * STAR_SECONDS;
}

export function tallyFrame(model, elapsed) {
  const done = elapsed >= tallyDuration(model);
  const progress = (index) => (done ? 1 : Math.max(0, Math.min(1, elapsed / ROW_SECONDS - index)));
  const starClock = elapsed - (model.rows.length + 1) * ROW_SECONDS;
  return {
    rows: model.rows.map((row, index) => ({
      shown: done || elapsed >= index * ROW_SECONDS,
      count: row.count === null ? null : Math.round(row.count * progress(index)),
      value: Math.round(row.value * progress(index)),
    })),
    total: Math.round(model.total * progress(model.rows.length)),
    stars: done ? model.stars : Math.max(0, Math.min(model.stars, Math.floor(starClock / STAR_SECONDS) + 1)),
    done,
  };
}

function connectedPads() {
  return globalThis.navigator?.getGamepads?.() ?? [];
}

function heldInputs(pads) {
  const held = new Set();
  const pad = [...pads].find((entry) => entry && entry.connected);
  if (!pad) return held;
  pad.buttons?.forEach((button, index) => {
    if (button?.pressed === true) held.add(index);
  });
  pad.axes?.forEach((value, index) => {
    if (Math.abs(value) > GAMEPAD_DEADZONE) held.add(`axis${index}${Math.sign(value)}`);
  });
  return held;
}

export function createStageFlow({
  campaign,
  records,
  view,
  emit,
  setSaturation,
  themeSaturation,
  panelHeld = () => false,
  target = globalThis.window,
  gamepads = connectedPads,
  coarse = globalThis.matchMedia?.("(pointer: coarse)").matches === true,
}) {
  let intro = null;
  let tally = null;
  let grayed = false;
  let device = null;
  let swallowClick = false;
  let padHeld = new Set();

  function useDevice(next) {
    if (next === device) return;
    device = next;
    view.setDevice(next);
  }

  function holding() {
    return intro !== null;
  }

  function busy() {
    return intro !== null || (tally !== null && !tally.done);
  }

  function endIntro() {
    if (intro === null) return;
    intro = null;
    view.hideIntro();
  }

  function paintTally() {
    const frame = tallyFrame(tally.model, tally.elapsed);
    tally.done = frame.done;
    view.paintTally(frame);
  }

  function startTally() {
    const cleared = records.lastClear?.slice === campaign.slice ? records.lastClear : null;
    const model = resultsModel({
      stats: campaign.state.stats,
      tally: campaign.slice.tally,
      score: campaign.state.score,
      newBestScore: cleared?.newBestScore === true,
      newBestTime: cleared?.newBestTime === true,
    });
    tally = { slice: campaign.slice, model, elapsed: 0, done: false };
    view.showTally(model);
    paintTally();
  }

  function endTally() {
    if (tally === null) return;
    tally = null;
    view.resetTally();
  }

  function skip() {
    if (intro !== null) {
      endIntro();
      return true;
    }
    if (tally !== null && !tally.done) {
      tally.elapsed = tallyDuration(tally.model);
      paintTally();
      return true;
    }
    return false;
  }

  function togglePause() {
    if (!PAUSABLE.has(campaign.state.screen)) return false;
    emit({ type: ACTIONS.pause });
    return true;
  }

  function consume(event) {
    event.preventDefault();
    event.stopPropagation();
  }

  function onKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    useDevice("keyboard");
    swallowClick = false;
    if (busy()) {
      consume(event);
      if (!event.repeat) skip();
      return;
    }
    if (PAUSE_KEYS.has(event.code) && !event.repeat && togglePause()) consume(event);
  }

  function onPointerDown(event) {
    useDevice(TOUCH_POINTERS.has(event.pointerType) ? "touch" : "keyboard");
    swallowClick = skip();
    if (swallowClick) consume(event);
  }

  function onClick(event) {
    if (!swallowClick) return;
    swallowClick = false;
    consume(event);
  }

  function pollGamepad() {
    const held = heldInputs(gamepads());
    const fresh = [...held].filter((input) => !padHeld.has(input));
    padHeld = held;
    if (fresh.length === 0) return;
    useDevice("gamepad");
    if (!skip() && fresh.includes(GAMEPAD_START)) togglePause();
  }

  function syncSaturation() {
    const gray = campaign.state.screen === SCREENS.gameOver && !panelHeld();
    if (gray === grayed) return;
    grayed = gray;
    setSaturation(gray ? GAME_OVER_SATURATION : themeSaturation());
  }

  function bind(slice) {
    endIntro();
    endTally();
    padHeld = heldInputs(gamepads());
    if (slice && slice.time === 0 && campaign.state.screen === SCREENS.playing) {
      intro = { elapsed: 0 };
      view.showIntro(introModel(campaign.level));
    }
  }

  function update(dt) {
    pollGamepad();
    const screen = campaign.state.screen;
    if (intro !== null) {
      intro.elapsed += dt;
      if (intro.elapsed >= INTRO_SECONDS || screen !== SCREENS.playing) endIntro();
    }
    if (screen !== SCREENS.levelComplete) {
      endTally();
    } else if (tally?.slice !== campaign.slice) {
      startTally();
    } else if (!tally.done) {
      tally.elapsed += dt;
      paintTally();
    }
    syncSaturation();
  }

  target.addEventListener("keydown", onKeyDown, true);
  target.addEventListener("pointerdown", onPointerDown, true);
  target.addEventListener("click", onClick, true);
  useDevice(coarse ? "touch" : "keyboard");

  return {
    bind,
    update,
    holding,
    busy,
    skip,
    snapshot: () => ({
      intro: intro === null ? null : { elapsed: intro.elapsed },
      tally: tally === null ? null : { elapsed: tally.elapsed, done: tally.done, model: tally.model },
      grayed,
      device,
    }),
  };
}
