import { iconSvg, medalIcon } from "../icons.mjs";
import { LOADOUT_CHOICES } from "../../slice/loadout.mjs";
import { CARDS, cardLevel, cardMax } from "../../slice/upgrades.mjs";
import { ENEMY_LOOKS, resultsModel, tallyDuration, tallyFrame } from "../stage-flow.mjs";
import { createTallyView } from "../stage-panels.mjs";
import { paintById } from "./paints.mjs";
import { createQualityControl } from "./quality-control.mjs";

export const ARENA_SCREEN_LABELS = Object.freeze({
  stageScore: "本关得分",
  runScore: "总分",
  newBest: "新纪录",
  stars: "星级",
  medals: "勋章",
  mutatorActive: "生效中",
  build: "当前强化",
  buildLevel: (n) => `${n}级`,
  service: (gained) => `经验 +${gained}`,
  rank: (n) => `${n}级`,
  rankUp: (from, to) => `${from}级 → ${to}级`,
  newPaint: (name) => `新涂装：${name}`,
  newType: "新",
  complete: "关卡完成！",
  over: "游戏结束",
  paused: "游戏暂停",
  resume: "继续游戏",
  restart: "重新开始",
  retry: "重试本关",
  replay: "重玩",
  next: "下一关",
  nextIn: (n) => `下一关（${n}）`,
  menu: "主菜单",
  lastStage: "已通过最后一关",
  storyDone: "故事全部通关！",
  gauntlet: "远征",
  gauntletDone: "远征完成",
  unknownStage: "找不到这一关",
  unknownStageMessage: (asked) => `没有「${asked}」这一关。`,
  pickStage: "可以进入的关卡：",
  pause: "暂停",
  continueHint: "按 C 继续存档",
  time: "用时",
  skip: "点击或按任意键开始",
  passChapter: "点击或按任意键继续",
  causes: Object.freeze({
    beacon: "信标被摧毁",
    lives: "坦克全部被摧毁",
    escaped: "目标逃脱",
    headquarters: "指挥部被摧毁",
    captive: "没能及时救出队友",
    trucks: "放跑的卡车太多",
  }),
  wins: Object.freeze({ headquarters: "敌方指挥部被摧毁", freed: "队友救回来了", stopped: "卡车队拦下了" }),
});

export const OBJECTIVE_FACES = Object.freeze({
  defend: Object.freeze({ icon: "shield", text: "保卫信标" }),
  hunt: Object.freeze({ icon: "enemy-armor", text: "猎杀重坦" }),
  escort: Object.freeze({ icon: "arrow", text: "护送" }),
  breach: Object.freeze({ icon: "shell", text: "破袭" }),
  hold: Object.freeze({ icon: "star", text: "坚守" }),
  push: Object.freeze({ icon: "tank", text: "推线 · 摧毁敌方指挥部" }),
  rescue: Object.freeze({ icon: "heart", text: "救出队友" }),
  intercept: Object.freeze({ icon: "enemy-truck", text: "拦住卡车队" }),
});

const BOSS_FACES = Object.freeze({ train: Object.freeze({ icon: "enemy-train", text: "拦下装甲列车" }) });

const FALLBACK_LOOK = Object.freeze({ name: "敌军", icon: "tank", does: "shell" });

export function buildModel(picked) {
  const out = [];
  for (const card of CARDS) {
    const level = cardLevel(picked, card.id);
    if (level > 0) out.push({ id: card.id, name: card.name, family: card.family, level, max: cardMax(card.id) });
  }
  return out;
}

export function serviceModel(service, paints = []) {
  if (!service) return null;
  const { hull, gained, before, after } = service;
  const L = ARENA_SCREEN_LABELS;
  return {
    name: LOADOUT_CHOICES.hull.find((choice) => choice.id === hull)?.name ?? hull,
    gained: L.service(gained),
    rank: after.rank > before.rank ? L.rankUp(before.rank, after.rank) : L.rank(after.rank),
    up: after.rank > before.rank,
    share: after.share,
    paints: paints.map((id) => L.newPaint(paintById(id).name)),
  };
}

export function outcomeCause(state) {
  return state.objective.kind === "intercept" && state.cause === "escaped" ? "trucks" : state.cause;
}

function missionUnits(objective) {
  const guards = (objective.captives ?? []).flatMap((captive) => captive.guards ?? []).map((guard) => [guard.unit, 1]);
  return objective.kind === "intercept" ? [["truck", objective.count]] : guards;
}

export function arenaIntroModel(stage, { title, hour = "sunrise", mutators = [], build = [] }) {
  const counts = new Map();
  for (const phase of stage.phases) {
    for (const beat of phase.beats) {
      for (const entry of beat.units) counts.set(entry.unit, (counts.get(entry.unit) ?? 0) + 1);
    }
    for (const unit of phase.objective.squads?.flat() ?? []) counts.set(unit, Infinity);
    for (const [unit, count] of missionUnits(phase.objective)) counts.set(unit, (counts.get(unit) ?? 0) + count);
  }
  return {
    title,
    hour,
    mutators,
    build: buildModel(build),
    roster: [...counts].map(([kind, count]) => {
      const look = ENEMY_LOOKS[kind] ?? FALLBACK_LOOK;
      return { kind, count, name: look.name, icon: look.icon };
    }),
    goals: stage.phases.map((phase, index) => ({ index: index + 1, kind: phase.objective.kind, ...(BOSS_FACES[phase.objective.boss] ?? OBJECTIVE_FACES[phase.objective.kind] ?? OBJECTIVE_FACES.defend) })),
  };
}

export function arenaResultsModel(state, { medals = [], mutators = [], newBestScore = false, newBestTime = false, stageScore = null, service = null } = {}) {
  const result = state.result;
  const won = ARENA_SCREEN_LABELS.wins[state.cause];
  return {
    ...(won ? { won } : {}),
    ...resultsModel({
      stats: { bonuses: result.bonuses, stageScore: stageScore ?? state.score, stars: result.stars, timeSeconds: result.timeSeconds },
      tally: state.tally,
      score: state.score,
      newBestScore,
      newBestTime,
    }),
    medals,
    mutators,
    build: buildModel(state.upgrades.picked),
    service,
  };
}

function node(parent, className, tag = "div", text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
}

function icon(parent, name, size, className = "stage-icon") {
  const element = node(parent, className, "span");
  element.innerHTML = iconSvg(name, size);
  element.setAttribute("aria-hidden", "true");
  return element;
}

function button(parent, label, className, onClick) {
  const element = node(parent, `button ${className}`, "button", label);
  element.type = "button";
  element.addEventListener("click", (event) => {
    event.stopPropagation();
    onClick();
  });
  return element;
}

export function arenaRefusalModel(route) {
  const L = ARENA_SCREEN_LABELS;
  return {
    title: L.unknownStage,
    message: L.unknownStageMessage(route.asked),
    prompt: L.pickStage,
    choices: route.choices.map(({ title, href }) => ({ title, href })),
  };
}

export function showStageRefusal(root, model) {
  root.classList.add("screens");
  const panel = node(root, "panel panel-game-over arena-refusal", "section");
  panel.setAttribute("role", "alert");
  const card = node(panel, "modal");
  node(card, "modal-title", "h2", model.title);
  node(card, "modal-message", "p", model.message);
  node(card, "modal-message", "p", model.prompt);
  for (const choice of model.choices) {
    const link = node(card, "button button-primary", "a", choice.title);
    link.href = choice.href;
  }
  return panel;
}

export function createArenaScreens(root, { onResume, onRestart, onPause, onNext = () => {}, onMenu = () => {}, quality = null, storyRow = null }) {
  const L = ARENA_SCREEN_LABELS;
  root.classList.add("screens");

  const chapter = node(root, "arena-chapter", "section");
  chapter.hidden = true;
  chapter.setAttribute("role", "status");
  const chapterLabel = node(chapter, "arena-chapter-label", "p");
  const chapterName = node(chapter, "arena-chapter-name", "h2");
  const chapterLine = node(chapter, "arena-chapter-line", "p");
  node(chapter, "arena-skip", "p", L.passChapter);
  chapter.addEventListener("click", () => passChapter());
  let chapterDone = null;
  let nextText = null;

  const intro = node(root, "intro-card arena-intro", "section");
  intro.hidden = true;
  intro.setAttribute("role", "status");
  const band = node(intro, "intro-band");

  const pauseButton = node(root, "button button-icon arena-pause", "button");
  pauseButton.type = "button";
  pauseButton.innerHTML = iconSvg("pause", 22);
  pauseButton.setAttribute("aria-label", L.pause);
  pauseButton.hidden = true;
  pauseButton.addEventListener("click", (event) => {
    event.stopPropagation();
    onPause();
  });

  const pause = node(root, "panel panel-game-over arena-paused", "section");
  pause.hidden = true;
  const pauseCard = node(pause, "modal");
  node(pauseCard, "modal-title", "h2", L.paused);
  button(pauseCard, L.resume, "button-primary", onResume);
  button(pauseCard, L.restart, "", onRestart);
  button(pauseCard, L.menu, "", onMenu);
  const qualityControl = quality ? createQualityControl(document, { value: quality.value, onChange: quality.onChange }) : null;
  if (qualityControl) pauseCard.append(qualityControl.row);
  if (storyRow) pauseCard.append(storyRow);

  const over = node(root, "panel panel-game-over arena-over", "section");
  over.hidden = true;
  const overCard = node(over, "modal");
  node(overCard, "modal-title", "h2", L.over);
  const overCause = node(overCard, "modal-message arena-cause", "p");
  const overScore = node(overCard, "modal-message arena-over-score", "p");
  const overService = node(overCard, "arena-service");
  button(overCard, L.retry, "button-primary", onRestart);
  button(overCard, L.menu, "", onMenu);

  const complete = node(root, "panel panel-level-complete arena-complete", "section");
  complete.hidden = true;
  const card = node(complete, "complete");
  node(card, "complete-title", "h2", L.complete);
  const wonLine = node(card, "modal-message arena-cause", "p");
  const lastLine = node(card, "modal-message arena-last", "p", L.lastStage);
  lastLine.hidden = true;
  const tallyHost = node(card, "arena-tally");
  const tallyView = createTallyView(tallyHost, { labels: L });
  const timeRow = node(card, "tally-time", "p");
  const serviceHost = node(card, "arena-service");
  const medalHost = node(card, "arena-medals");
  const mutatorHost = node(card, "arena-mutators");
  const buildHost = node(card, "arena-build");
  const actions = node(card, "complete-actions");
  const nextButton = button(actions, L.next, "button-primary", goNext);
  nextButton.hidden = true;
  const replayButton = button(actions, L.replay, "button-primary", onRestart);
  button(actions, L.menu, "", onMenu);

  complete.addEventListener("pointerdown", (event) => {
    if (!nextButton.contains(event.target)) stay();
  });

  let tally = null;
  let nextLeft = null;

  function goNext() {
    nextLeft = null;
    onNext();
  }

  function stay() {
    if (nextLeft === null || tally.elapsed <= tallyDuration(tally.model)) return false;
    nextLeft = null;
    nextButton.textContent = nextText ?? L.next;
    return true;
  }

  function showChapter(model, done) {
    chapterLabel.textContent = model.label;
    chapterName.textContent = model.name;
    chapterLine.textContent = model.line;
    chapterDone = done;
    chapter.hidden = false;
  }

  function passChapter() {
    const done = chapterDone;
    if (done === null) return false;
    chapterDone = null;
    chapter.hidden = true;
    done();
    return true;
  }

  function drawBuild(host, build) {
    node(host, "arena-build-title", "span", L.build);
    const list = node(host, "arena-build-list", "ul");
    list.setAttribute("aria-label", L.build);
    for (const card of build) {
      const chip = node(list, "arena-build-card", "li");
      chip.dataset.family = card.family;
      node(chip, "arena-build-name", "span", card.name);
      if (card.max > 1) node(chip, "arena-build-level", "span", L.buildLevel(card.level));
    }
  }

  function drawService(host, service) {
    host.textContent = "";
    host.hidden = service === null;
    if (service === null) return;
    const line = node(host, "arena-service-line");
    line.dataset.up = String(service.up);
    node(line, "arena-service-name", "span", service.name);
    node(line, "arena-service-rank", "span", service.rank);
    node(line, "arena-service-gained", "span", service.gained);
    node(host, "aload-xp arena-service-bar", "span").style.setProperty("--share", String(service.share));
    for (const text of service.paints) node(host, "arena-service-paint", "span", text);
  }

  function showIntro(model, { card = null, hint = L.skip } = {}) {
    band.textContent = "";
    const heading = node(band, "intro-heading");
    icon(heading, model.hour, 32, "stage-icon intro-hour");
    node(heading, "intro-title", "h2", model.title);
    const roster = node(band, "intro-roster", "ul");
    for (const unit of model.roster) {
      const item = node(roster, "intro-unit", "li");
      const count = Number.isFinite(unit.count) ? `×${unit.count}` : "×∞";
      item.setAttribute("aria-label", `${unit.name} ${count}`);
      icon(item, unit.icon, 36, "stage-icon intro-enemy");
      node(item, "intro-count", "span", count);
    }
    for (const goal of model.goals) {
      const row = node(band, "intro-goal arena-goal");
      row.dataset.kind = goal.kind;
      node(row, "intro-count", "span", `${goal.index}`);
      icon(row, goal.icon, 28);
      node(row, "intro-goal-text", "span", goal.text);
    }
    if (model.mutators?.length > 0) {
      const fixed = node(band, "arena-mutators intro-mutators");
      for (const mutator of model.mutators) {
        const badge = node(fixed, "arena-mutator", "span");
        icon(badge, mutator.icon ?? "warning", 16, "stage-icon arena-mutator-icon");
        node(badge, "arena-mutator-name", "span", `${mutator.name} ×${mutator.multiplier}`);
      }
    }
    if (model.build?.length > 0) drawBuild(node(band, "arena-build intro-build"), model.build);
    if (card) band.append(card);
    node(band, "arena-skip", "p", hint);
    intro.hidden = false;
  }

  function showResults(model, { next = null, last = false, lastText = null, nextSeconds = null, ending = null } = {}) {
    nextText = ending;
    nextButton.hidden = next === null;
    nextButton.textContent = nextText ?? L.next;
    nextLeft = next === null ? null : nextSeconds;
    replayButton.classList.toggle("button-primary", next === null);
    lastLine.textContent = lastText ?? L.lastStage;
    lastLine.hidden = !last;
    wonLine.textContent = model.won ?? "";
    wonLine.hidden = model.won === undefined;
    tally = { model, elapsed: 0 };
    tallyView.show(model);
    timeRow.textContent = `${L.time} ${model.time}`;
    drawService(serviceHost, model.service);
    medalHost.textContent = "";
    medalHost.hidden = model.medals.length === 0;
    if (model.medals.length > 0) {
      const list = node(medalHost, "arena-medal-list", "ul");
      list.setAttribute("aria-label", L.medals);
      for (const medal of model.medals) {
        const row = node(list, "arena-medal", "li");
        row.dataset.earned = String(medal.earned === true);
        row.dataset.secret = String(medal.secret === true);
        icon(row, medalIcon(medal), 26, "stage-icon arena-medal-icon");
        const text = node(row, "arena-medal-text");
        node(text, "arena-medal-name", "span", medal.name);
        node(text, "arena-medal-desc", "span", medal.desc ?? "");
      }
    }
    mutatorHost.textContent = "";
    mutatorHost.hidden = model.mutators.length === 0;
    for (const mutator of model.mutators) {
      const badge = node(mutatorHost, "arena-mutator", "span");
      icon(badge, mutator.icon ?? "warning", 16, "stage-icon arena-mutator-icon");
      node(badge, "arena-mutator-name", "span", `${mutator.name} ×${mutator.multiplier}`);
    }
    buildHost.textContent = "";
    buildHost.hidden = model.build.length === 0;
    if (model.build.length > 0) drawBuild(buildHost, model.build);
    tallyView.paint(tallyFrame(model, 0));
    complete.hidden = false;
  }

  function showOver({ cause, score, service = null }) {
    overCause.textContent = L.causes[cause] ?? "";
    overScore.textContent = `${L.runScore} ${score}`;
    drawService(overService, service);
    over.hidden = false;
  }

  function sync(screen) {
    intro.hidden = screen !== "intro";
    pause.hidden = screen !== "paused";
    pauseButton.hidden = !(screen === "play" || screen === "pick");
    if (screen !== "over") over.hidden = true;
    if (screen !== "complete") {
      complete.hidden = true;
      tally = null;
      nextLeft = null;
    }
  }

  function update(dt) {
    if (tally === null) return;
    if (tally.elapsed > tallyDuration(tally.model)) {
      if (nextLeft === null) return;
      nextLeft -= dt;
      if (nextLeft > 0) {
        const label = nextText === null ? L.nextIn(Math.ceil(nextLeft)) : `${nextText}（${Math.ceil(nextLeft)}）`;
        if (nextButton.textContent !== label) nextButton.textContent = label;
        return;
      }
      goNext();
      return;
    }
    tally.elapsed += dt;
    tallyView.paint(tallyFrame(tally.model, tally.elapsed));
  }

  return {
    root,
    showChapter,
    passChapter,
    stay,
    showIntro,
    showResults,
    showOver,
    sync,
    update,
    pauseButton,
    nextButton,
    replayButton,
    snapshot: () => ({
      chapter: chapter.hidden ? null : chapterName.textContent,
      intro: !intro.hidden,
      paused: !pause.hidden,
      over: !over.hidden,
      complete: !complete.hidden,
      next: !complete.hidden && !nextButton.hidden,
      nextLeft,
      last: !complete.hidden && !lastLine.hidden,
      tally: tally === null ? null : { elapsed: tally.elapsed, total: tally.model.total, stars: tally.model.stars },
      cause: overCause.textContent,
    }),
  };
}
