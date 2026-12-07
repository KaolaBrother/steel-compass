import {
  ACTIONS,
  LABELS,
  LEVELS,
  SCREENS,
  createScreenState,
  screenView,
} from "../slice/screens.mjs";
import { createHud } from "./hud.mjs";
import { iconSvg } from "./icons.mjs";
import { createControlHints, createIntroCard, createTallyView } from "./stage-panels.mjs";

export const TOGGLE_SOUND_ACTION = "toggle-sound";

const PANEL_KEYS = [
  "title",
  "menu",
  "levelSelect",
  "hud",
  "pause",
  "gameOver",
  "levelComplete",
  "failure",
];

function hostQuitBridge() {
  return () => typeof globalThis.webkit?.messageHandlers?.quit?.postMessage === "function";
}

export function createScreens(root, options = {}) {
  if (!root) {
    throw new Error("createScreens needs a root element");
  }
  const quitBridge = options.quitBridge === undefined ? hostQuitBridge() : options.quitBridge;
  const actions = [];
  const fields = new Map();
  const panels = new Map();
  const controls = new Map();
  let state = createScreenState({ screen: SCREENS.menu });
  let continueRun = null;
  let mounted = false;

  root.textContent = "";
  root.classList.add("screens");

  function makePanel(key, className) {
    const element = document.createElement("section");
    element.className = `panel ${className}`;
    element.hidden = true;
    root.append(element);
    panels.set(key, element);
    return element;
  }

  function makeField(parent, id, tag = "span", className = "") {
    const element = document.createElement(tag);
    element.dataset.field = id;
    if (className) {
      element.className = className;
    }
    parent.append(element);
    fields.set(id, element);
    return element;
  }

  function makeControl(parent, id, label, action, className = "") {
    const element = document.createElement("button");
    element.type = "button";
    element.dataset.control = id;
    element.className = className ? `button ${className}` : "button";
    element.textContent = label;
    element.addEventListener("click", () => emit(action));
    parent.append(element);
    fields.set(id, element);
    controls.set(id, element);
    return element;
  }

  function emit(action) {
    actions.push({ ...action, at: Date.now() });
    if (actions.length > 200) {
      actions.splice(0, actions.length - 200);
    }
    options.onAction?.(action);
  }

  const menu = makePanel("menu", "panel-menu");
  const menuActions = document.createElement("nav");
  menuActions.className = "menu-actions";
  menu.append(menuActions);
  const menuContinue = makeControl(menuActions, "menu-continue", LABELS.resume, { type: ACTIONS.continueSaved }, "button-primary");
  const menuStart = makeControl(menuActions, "menu-start", LABELS.start, { type: ACTIONS.start }, "button-primary");
  makeControl(menuActions, "menu-level-select", LABELS.levelSelect, { type: ACTIONS.levelSelect });
  const menuQuit = makeControl(menuActions, "menu-quit", LABELS.quit, { type: ACTIONS.quit });
  const menuFooter = document.createElement("div");
  menuFooter.className = "menu-footer";
  menu.append(menuFooter);
  const menuSound = makeControl(menuFooter, "menu-sound", "", { type: TOGGLE_SOUND_ACTION }, "button-icon");
  menuSound.innerHTML = iconSvg("sound-on", 22);
  menuSound.setAttribute("aria-label", LABELS.sound);
  menuSound.setAttribute("aria-pressed", "false");
  const menuRevision = makeField(menuFooter, "menu-revision", "span", "menu-revision");

  const levelSelect = makePanel("levelSelect", "panel-level-select");
  const levelCard = document.createElement("div");
  levelCard.className = "level-card";
  levelSelect.append(levelCard);
  makeField(levelCard, "level-select-title", "h2", "section-title");
  const levelGrid = document.createElement("div");
  levelGrid.className = "level-grid";
  levelCard.append(levelGrid);
  for (const option of LEVELS) {
    makeControl(
      levelGrid,
      `level-${option.level}`,
      option.label,
      { type: ACTIONS.selectLevel, level: option.level },
      "button-level",
    );
  }
  makeControl(levelCard, "level-select-back", LABELS.back, { type: ACTIONS.back }, "button-back");

  const title = makePanel("title", "panel-game-title");
  const titleLockup = document.createElement("div");
  titleLockup.className = "title-lockup";
  title.append(titleLockup);
  const titleIcon = document.createElement("span");
  titleIcon.className = "title-icon";
  titleIcon.innerHTML = iconSvg("tank", 72);
  titleIcon.setAttribute("aria-hidden", "true");
  titleLockup.append(titleIcon);
  makeField(titleLockup, "title", "h1", "game-title");

  const hud = makePanel("hud", "panel-hud");
  const band = createHud(hud, { labels: LABELS });
  const pauseButton = makeControl(band.actions, "hud-pause", "", { type: ACTIONS.pause }, "button-icon");
  pauseButton.innerHTML = iconSvg("pause");
  pauseButton.setAttribute("aria-label", LABELS.pause);
  const muteButton = makeControl(band.actions, "hud-mute", "", { type: TOGGLE_SOUND_ACTION }, "button-icon");
  makeField(hud, "hud-bonus", "p", "hud-bonus");
  makeField(hud, "hud-warning", "p", "hud-warning");

  const pause = makePanel("pause", "panel-pause");
  const pauseCard = document.createElement("div");
  pauseCard.className = "modal";
  pause.append(pauseCard);
  makeField(pauseCard, "pause-title", "h2", "modal-title");
  makeControl(pauseCard, "pause-resume", LABELS.continue, { type: ACTIONS.resume }, "button-primary");
  makeControl(pauseCard, "pause-restart", LABELS.restart, { type: ACTIONS.restart });
  makeControl(pauseCard, "pause-map", LABELS.map, { type: ACTIONS.levelSelect });
  const pauseSound = makeControl(pauseCard, "pause-sound", "", { type: TOGGLE_SOUND_ACTION }, "button-sound");
  const hints = createControlHints(pauseCard, { labels: LABELS });
  let muted = null;
  function setMuted(next) {
    if (next === muted) return;
    muted = next;
    const name = next ? "sound-off" : "sound-on";
    const label = next ? LABELS.soundMuted : LABELS.sound;
    muteButton.innerHTML = iconSvg(name);
    muteButton.setAttribute("aria-label", label);
    pauseSound.innerHTML = `${iconSvg(name, 20)}<span>${label}</span>`;
    pauseSound.setAttribute("aria-pressed", String(next));
    menuSound.innerHTML = iconSvg(name, 22);
    menuSound.setAttribute("aria-label", label);
    menuSound.setAttribute("aria-pressed", String(next));
  }
  setMuted(false);

  const gameOver = makePanel("gameOver", "panel-game-over");
  const gameOverCard = document.createElement("div");
  gameOverCard.className = "modal";
  gameOver.append(gameOverCard);
  makeField(gameOverCard, "gameover-title", "h2", "modal-title");
  const cause = document.createElement("span");
  cause.className = "gameover-cause";
  cause.setAttribute("aria-hidden", "true");
  gameOverCard.append(cause);
  makeField(gameOverCard, "gameover-message", "p", "modal-message");
  makeField(gameOverCard, "gameover-stage-score", "p", "score-line");
  makeControl(gameOverCard, "gameover-retry", LABELS.retry, { type: ACTIONS.retry }, "button-primary");
  makeControl(gameOverCard, "gameover-map", LABELS.map, { type: ACTIONS.levelSelect });
  makeControl(gameOverCard, "gameover-menu", LABELS.menu, { type: ACTIONS.menu });

  const levelComplete = makePanel("levelComplete", "panel-level-complete");
  const complete = document.createElement("div");
  complete.className = "complete";
  levelComplete.append(complete);
  makeField(complete, "complete-title", "h2", "complete-title");
  const tallyView = createTallyView(complete, { labels: LABELS });
  const timeRow = document.createElement("div");
  timeRow.className = "tally-time";
  complete.append(timeRow);
  makeField(timeRow, "complete-time", "span");
  const timeBadge = document.createElement("span");
  timeBadge.className = "tally-badge";
  timeBadge.textContent = LABELS.newBest;
  timeBadge.hidden = true;
  timeRow.append(timeBadge);
  const completeActions = document.createElement("div");
  completeActions.className = "complete-actions";
  complete.append(completeActions);
  const resultControls = [
    makeControl(completeActions, "complete-continue", LABELS.nextStage, { type: ACTIONS.continue }, "button-primary"),
    makeControl(completeActions, "complete-retry", LABELS.replay, { type: ACTIONS.restart }),
    makeControl(completeActions, "complete-map", LABELS.map, { type: ACTIONS.levelSelect }),
  ];
  let tallyModel = null;
  let tallyReady = false;
  function setTallyReady(ready) {
    tallyReady = ready;
    completeActions.dataset.ready = String(ready);
    for (const control of resultControls) control.disabled = !ready;
  }
  setTallyReady(false);
  const introCard = createIntroCard(root, { labels: LABELS });
  const stage = {
    showIntro: introCard.show,
    hideIntro: introCard.hide,
    setDevice: hints.setDevice,
    showTally(model) {
      tallyModel = model;
      timeBadge.hidden = true;
      setTallyReady(false);
      tallyView.show(model);
    },
    paintTally(frame) {
      tallyView.paint(frame);
      timeBadge.hidden = !(frame.done && tallyModel.newBestTime);
      if (frame.done && !tallyReady) {
        setTallyReady(true);
        resultControls[0].focus({ preventScroll: true });
      }
    },
    resetTally() {
      setTallyReady(false);
    },
  };

  const failure = makePanel("failure", "panel-failure");
  const failureCard = document.createElement("div");
  failureCard.className = "failure-card";
  failure.append(failureCard);
  makeField(failureCard, "failure-title", "h2", "failure-title");
  makeField(failureCard, "failure-message", "p", "failure-message");
  makeField(failureCard, "failure-detail", "pre", "failure-detail");

  function activePanel() {
    for (const key of ["failure", "levelComplete", "gameOver", "pause", "levelSelect", "menu"]) {
      if (!panels.get(key).hidden) {
        return panels.get(key);
      }
    }
    return null;
  }

  function reachable(element) {
    return !element.disabled && element.getClientRects().length > 0;
  }

  function visibleControls() {
    const scope = activePanel();
    if (scope === null) {
      return [...controls.values()].filter(reachable);
    }
    return [...scope.querySelectorAll("button")].filter(reachable);
  }

  function focusFirst() {
    const [first] = visibleControls();
    first?.focus({ preventScroll: true });
  }

  function render(next) {
    state = createScreenState(next);
    const view = screenView(state);
    const previous = root.dataset.screen;
    if (previous !== view.screen) root.dataset.screen = view.screen;
    if (document.body.dataset.screen !== view.screen) document.body.dataset.screen = view.screen;
    for (const key of PANEL_KEYS) {
      const panel = panels.get(key);
      if (panel.hidden !== !view.panels[key]) panel.hidden = !view.panels[key];
    }
    band.render(view.hud);
    if (cause.dataset.cause !== view.gameOverCause) {
      cause.dataset.cause = view.gameOverCause;
      cause.innerHTML = iconSvg(view.gameOverCause, 56);
    }
    for (const [id, text] of Object.entries(view.fields)) {
      const element = fields.get(id);
      if (!element || id === "hud-pause") {
        continue;
      }
      if (element.textContent !== text) {
        element.textContent = text;
      }
      const hidden = text === "";
      if (element.hidden !== hidden) {
        element.hidden = hidden;
      }
    }
    const continueElement = fields.get("menu-continue");
    const continueText = continueRun?.label ?? LABELS.resume;
    if (continueElement.textContent !== continueText) {
      continueElement.textContent = continueText;
    }
    const continueHidden = view.screen !== SCREENS.menu || continueRun === null;
    if (continueElement.hidden !== continueHidden) {
      continueElement.hidden = continueHidden;
    }
    const hasSave = continueRun !== null;
    menuContinue.classList.toggle("button-primary", hasSave);
    menuStart.classList.toggle("button-primary", !hasSave);
    const quitAvailable = typeof quitBridge === "function" ? Boolean(quitBridge()) : quitBridge === true;
    const quitHidden = view.screen !== SCREENS.menu || !quitAvailable;
    if (menuQuit.hidden !== quitHidden) {
      menuQuit.hidden = quitHidden;
    }
    if (mounted && previous !== view.screen) {
      const active = document.activeElement;
      if (view.screen === SCREENS.playing) {
        if (active instanceof HTMLElement && root.contains(active)) {
          active.blur();
        }
      } else {
        focusFirst();
      }
    } else if (mounted && view.screen !== SCREENS.playing) {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !visibleControls().includes(active)) {
        focusFirst();
      }
    }
    mounted = true;
    return view;
  }

  function show(patch) {
    return render({
      ...state,
      ...patch,
      stats: { ...state.stats, ...(patch.stats ?? {}) },
    });
  }

  function setUnlockedThrough(level) {
    for (const option of LEVELS) {
      const element = controls.get(`level-${option.level}`);
      const locked = option.level > level;
      if (element.disabled !== locked) element.disabled = locked;
    }
  }

  function setContinueRun(summary) {
    continueRun = summary === null || summary === undefined ? null : { ...summary };
  }

  function setRevision(text) {
    menuRevision.textContent = text ?? "";
    menuRevision.hidden = !text;
  }

  function currentState() {
    return {
      ...state,
      stats: { ...state.stats },
      buffs: state.buffs.map((entry) => ({ ...entry })),
      boss: state.boss
        ? {
            ...state.boss,
            thresholds: [...state.boss.thresholds],
            phaseCue: state.boss.phaseCue ? { ...state.boss.phaseCue } : null,
          }
        : null,
      abilities: {
        missileStrike: { ...state.abilities.missileStrike },
        airSupport: { ...state.abilities.airSupport },
      },
    };
  }

  function snapshot() {
    const view = screenView(state);
    const visibleFields = {};
    for (const [id, text] of Object.entries(view.fields)) {
      const element = fields.get(id);
      if (element && element.getClientRects().length > 0) {
        visibleFields[id] = element.textContent;
      }
    }
    return {
      screen: view.screen,
      panels: PANEL_KEYS.filter((key) => !panels.get(key).hidden),
      fields: visibleFields,
      continueRun: continueRun === null ? null : { ...continueRun },
      revision: fields.get("menu-revision")?.textContent ?? "",
      hud: view.hud,
      controls: visibleControls().map((element) => ({
        id: element.dataset.control,
        label: element.getAttribute("aria-label") ?? element.textContent,
      })),
      actions: actions.map((action) => ({ ...action })),
    };
  }

  function press(id) {
    const element = controls.get(id);
    if (!element || element.getClientRects().length === 0) {
      return null;
    }
    const before = actions.length;
    element.click();
    return actions.length > before ? { ...actions[actions.length - 1] } : null;
  }

  function navigate(direction) {
    const available = visibleControls();
    if (available.length === 0) {
      return null;
    }
    const index = available.indexOf(document.activeElement);
    let next = index;
    if (index < 0 || direction === "home") {
      next = 0;
    } else if (direction === "down" || direction === "right") {
      next = (index + 1) % available.length;
    } else if (direction === "up" || direction === "left") {
      next = (index - 1 + available.length) % available.length;
    } else if (direction === "end") {
      next = available.length - 1;
    } else {
      return null;
    }
    available[next].focus({ preventScroll: true });
    return available[next];
  }

  function confirm() {
    const active = document.activeElement;
    if (active instanceof HTMLElement && visibleControls().includes(active)) {
      active.click();
      return true;
    }
    return false;
  }

  const KEY_NAV = { ArrowDown: "down", ArrowRight: "right", ArrowUp: "up", ArrowLeft: "left", Home: "home", End: "end" };
  root.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const direction = KEY_NAV[event.key];
    if (!direction) {
      return;
    }
    if (navigate(direction)) {
      event.preventDefault();
    }
  });

  const api = {
    root,
    render,
    show,
    setContinueRun,
    setRevision,
    setUnlockedThrough,
    setMuted,
    hud: band,
    stage,
    snapshot,
    press,
    navigate,
    confirm,
    control: (id) => controls.get(id) ?? null,
    state: currentState,
    actions: () => actions.map((action) => ({ ...action })),
  };

  render(state);
  return api;
}
