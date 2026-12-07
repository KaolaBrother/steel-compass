import {
  ACTIONS,
  LABELS,
  LEVELS,
  SCREENS,
  createScreenState,
  screenView,
} from "/slice/screens.mjs";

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

export function createScreens(root, options = {}) {
  if (!root) {
    throw new Error("createScreens needs a root element");
  }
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
  makeControl(menuActions, "menu-continue", LABELS.resume, { type: ACTIONS.continueSaved }, "button-primary");
  makeControl(menuActions, "menu-start", LABELS.start, { type: ACTIONS.start }, "button-primary");
  makeControl(menuActions, "menu-level-select", LABELS.levelSelect, { type: ACTIONS.levelSelect });
  makeControl(menuActions, "menu-quit", LABELS.quit, { type: ACTIONS.quit });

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
  makeField(title, "title", "h1", "game-title");

  const hud = makePanel("hud", "panel-hud");
  const hudBar = document.createElement("div");
  hudBar.className = "hud";
  hud.append(hudBar);
  const hudStats = document.createElement("div");
  hudStats.className = "hud-stats";
  hudBar.append(hudStats);
  makeField(hudStats, "hud-lives", "div", "hud-stat hud-stat-lives");
  makeField(hudStats, "hud-stage", "div", "hud-stat hud-stat-stage");
  makeField(hudStats, "hud-score", "div", "hud-stat hud-stat-score");
  makeField(hudStats, "hud-enemies", "div", "hud-stat hud-stat-enemies");
  makeField(hudStats, "hud-abilities", "div", "hud-stat hud-stat-abilities");
  makeField(hudStats, "hud-shells", "div", "hud-stat hud-stat-shells");
  makeField(hudStats, "hud-ward", "div", "hud-stat hud-stat-ward");
  makeField(hudStats, "hud-ward-pip", "div", "hud-stat hud-pip hud-pip-ward");
  const hudActions = document.createElement("div");
  hudActions.className = "hud-actions";
  hudBar.append(hudActions);
  makeControl(hudActions, "hud-pause", LABELS.pause, { type: ACTIONS.pause }, "button-pause");
  makeControl(hudActions, "hud-mute", LABELS.sound, { type: TOGGLE_SOUND_ACTION }, "button-mute");
  makeField(hud, "hud-bonus", "p", "hud-bonus");
  makeField(hud, "hud-countdown", "p", "hud-countdown");
  makeField(hud, "hud-warning", "p", "hud-warning");
  const bossHud = document.createElement("div");
  bossHud.className = "hud-boss";
  bossHud.dataset.bossHud = "true";
  bossHud.hidden = true;
  hud.append(bossHud);
  const bossHeader = document.createElement("div");
  bossHeader.className = "hud-boss-header";
  bossHud.append(bossHeader);
  makeField(bossHeader, "hud-boss-name", "span", "hud-boss-name");
  const bossMeta = document.createElement("div");
  bossMeta.className = "hud-boss-meta";
  bossHeader.append(bossMeta);
  makeField(bossMeta, "hud-boss-phase", "span", "hud-boss-phase");
  makeField(bossMeta, "hud-boss-hp", "span", "hud-boss-hp");
  const bossTrack = document.createElement("div");
  bossTrack.className = "hud-boss-track";
  bossTrack.dataset.bossTrack = "true";
  bossHud.append(bossTrack);
  const bossFill = document.createElement("div");
  bossFill.className = "hud-boss-fill";
  bossFill.dataset.bossFill = "true";
  bossTrack.append(bossFill);
  const bossMarks = document.createElement("div");
  bossMarks.className = "hud-boss-marks";
  bossMarks.dataset.bossMarks = "true";
  bossTrack.append(bossMarks);
  const bossCueWrap = document.createElement("div");
  bossCueWrap.className = "hud-boss-cue-wrap";
  bossCueWrap.dataset.bossCueWrap = "true";
  bossCueWrap.hidden = true;
  bossHud.append(bossCueWrap);
  makeField(bossCueWrap, "hud-boss-cue", "span", "hud-boss-cue");
  const bossCueTrack = document.createElement("div");
  bossCueTrack.className = "hud-boss-cue-track";
  bossCueWrap.append(bossCueTrack);
  const bossCueBar = document.createElement("div");
  bossCueBar.className = "hud-boss-cue-bar";
  bossCueBar.dataset.bossCueBar = "true";
  bossCueTrack.append(bossCueBar);
  let lastBossMarksKey = "";
  let bossMarkNodes = [];

  const pause = makePanel("pause", "panel-pause");
  const pauseCard = document.createElement("div");
  pauseCard.className = "modal";
  pause.append(pauseCard);
  makeField(pauseCard, "pause-title", "h2", "modal-title");
  makeControl(pauseCard, "pause-resume", LABELS.resume, { type: ACTIONS.resume }, "button-primary");
  makeControl(pauseCard, "pause-menu", LABELS.menu, { type: ACTIONS.menu });

  const gameOver = makePanel("gameOver", "panel-game-over");
  const gameOverCard = document.createElement("div");
  gameOverCard.className = "modal";
  gameOver.append(gameOverCard);
  makeField(gameOverCard, "gameover-title", "h2", "modal-title");
  makeField(gameOverCard, "gameover-message", "p", "modal-message");
  makeField(gameOverCard, "gameover-final-score", "p", "score-line");
  makeControl(gameOverCard, "gameover-retry", LABELS.retry, { type: ACTIONS.retry }, "button-primary");
  makeControl(gameOverCard, "gameover-menu", LABELS.menu, { type: ACTIONS.menu });

  const levelComplete = makePanel("levelComplete", "panel-level-complete");
  const complete = document.createElement("div");
  complete.className = "complete";
  levelComplete.append(complete);
  makeField(complete, "complete-title", "h2", "complete-title");
  const completeStats = document.createElement("div");
  completeStats.className = "stats";
  complete.append(completeStats);
  makeField(completeStats, "complete-score", "div");
  makeField(completeStats, "complete-tanks", "div");
  makeField(completeStats, "complete-time", "div");
  const divider = document.createElement("div");
  divider.className = "divider";
  complete.append(divider);
  makeControl(complete, "complete-continue", LABELS.continue, { type: ACTIONS.continue }, "button-primary");
  makeControl(complete, "complete-menu", LABELS.menu, { type: ACTIONS.menu });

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
    root.dataset.screen = view.screen;
    document.body.dataset.screen = view.screen;
    for (const key of PANEL_KEYS) {
      panels.get(key).hidden = !view.panels[key];
    }
    hudBar.classList.toggle("hud-danger", view.danger === true);
    const boss = view.boss;
    const hideBoss = boss === null;
    if (bossHud.hidden !== hideBoss) {
      bossHud.hidden = hideBoss;
    }
    if (boss !== null) {
      bossHud.dataset.encounter = boss.encounter;
      bossHud.dataset.phase = String(boss.phase + 1);
      bossHud.dataset.phaseCue = boss.phaseCue ? "active" : "idle";
      bossHud.classList.toggle("hud-boss-cue-active", boss.phaseCue !== null);
      bossFill.style.width = `${(boss.ratio * 100).toFixed(2)}%`;
      const marksKey = `${boss.encounter}:${boss.maxHealth}:${boss.thresholds.join(",")}`;
      if (marksKey !== lastBossMarksKey) {
        bossMarks.textContent = "";
        bossMarkNodes = boss.marks.map((mark) => {
          const node = document.createElement("span");
          node.className = "hud-boss-mark";
          node.dataset.bossMark = String(mark.phase);
          node.dataset.threshold = String(mark.threshold);
          node.style.left = `${(mark.ratio * 100).toFixed(2)}%`;
          bossMarks.append(node);
          return node;
        });
        lastBossMarksKey = marksKey;
      }
      for (let i = 0; i < bossMarkNodes.length; i += 1) {
        const crossed = boss.marks[i].crossed;
        bossMarkNodes[i].dataset.crossed = crossed ? "true" : "false";
        bossMarkNodes[i].classList.toggle("is-crossed", crossed);
      }
      const hideCue = boss.phaseCue === null;
      if (bossCueWrap.hidden !== hideCue) {
        bossCueWrap.hidden = hideCue;
      }
      if (boss.phaseCue !== null) {
        bossCueBar.style.width = `${((1 - boss.phaseCue.progress) * 100).toFixed(2)}%`;
      }
    } else {
      bossHud.classList.remove("hud-boss-cue-active");
      bossCueWrap.hidden = true;
    }
    for (const [id, text] of Object.entries(view.fields)) {
      const element = fields.get(id);
      if (!element) {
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
    if (mounted && previous !== view.screen) {
      const active = document.activeElement;
      if (view.screen === SCREENS.playing) {
        if (active instanceof HTMLElement && root.contains(active)) {
          active.blur();
        }
      } else {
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
      boss: view.boss,
      controls: visibleControls().map((element) => ({
        id: element.dataset.control,
        label: element.textContent,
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
    setUnlockedThrough,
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
