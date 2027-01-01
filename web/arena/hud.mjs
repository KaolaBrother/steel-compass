import { iconSvg } from "../icons.mjs";
import { createFace } from "./companion-face.mjs";
import { ARENA_HUD, ARENA_HUD_LABELS, arenaCalloutFor } from "../../slice/screens.mjs";

export const ARENA_HUD_POOL = Object.freeze({ arrows: ARENA_HUD.maxArrows, markers: 8, callouts: 3 });
const LIFE_ICON_LIMIT = 3;
const ANNOUNCE_SECONDS = 2;
const EMPTY_SECONDS = 0.8;

const PIP_CLASS = Object.freeze({ 0: "", 0.5: " is-half", 1: " is-filled" });

function pipFillName(fill) {
  return fill === 1 ? "1" : fill === 0 ? "0" : "0.5";
}

export function createArenaHud(parent, { doc = globalThis.document, target = globalThis.window } = {}) {
  const written = new WeakMap();

  function write(element, key, value, apply) {
    let cache = written.get(element);
    if (cache === undefined) {
      cache = new Map();
      written.set(element, cache);
    }
    if (cache.get(key) === value) return;
    cache.set(key, value);
    apply(value);
  }

  const text = (element, value) => write(element, "text", String(value), (next) => {
    element.textContent = next;
  });
  const attr = (element, name, value) => write(element, name, String(value), (next) => element.setAttribute(name, next));
  const show = (element, visible) => write(element, "hidden", !visible, (next) => {
    element.hidden = next;
  });
  const css = (element, name, value) => write(element, name, String(value), (next) => element.style.setProperty(name, next));
  const transform = (element, value) => css(element, "transform", value);

  function node(host, className, tag = "span") {
    const element = doc.createElement(tag);
    element.className = className;
    host.append(element);
    return element;
  }

  function icon(host, name, className = "ahud-icon") {
    const element = node(host, className);
    element.innerHTML = iconSvg(name);
    element.setAttribute("aria-hidden", "true");
    return element;
  }

  const band = node(parent, "ahud-band", "div");
  const left = node(band, "ahud-group ahud-left", "div");
  const stage = node(left, "ahud-stage");
  stage.setAttribute("role", "img");
  const vitals = node(left, "ahud-vitals", "div");
  const lives = node(vitals, "ahud-lives");
  lives.setAttribute("role", "img");
  const lifeIcons = Array.from({ length: LIFE_ICON_LIMIT }, () => icon(lives, "tank", "ahud-life"));
  const lifeCount = node(lives, "ahud-life-count");
  const structure = node(vitals, "ahud-structure");
  structure.setAttribute("role", "img");
  const structurePips = [];

  const centre = node(band, "ahud-group ahud-centre", "div");
  const objective = node(centre, "ahud-objective", "div");
  const objectiveTop = node(objective, "ahud-objective-top");
  const objectiveLabel = node(objectiveTop, "ahud-objective-label");
  const objectivePhase = node(objectiveTop, "ahud-objective-phase");
  const objectiveBar = node(objective, "ahud-objective-bar", "div");
  const objectiveFill = node(objectiveBar, "ahud-objective-fill", "i");
  const tug = node(objective, "ahud-tug", "div");
  tug.setAttribute("role", "img");
  const tugSide = (side) => {
    const element = node(tug, "ahud-tug-side");
    element.setAttribute("data-side", side);
    return { element, icon: icon(element, side === "own" ? "tank" : "enemy-tank", "ahud-icon ahud-tug-icon"), fill: node(node(element, "ahud-tug-bar"), "ahud-tug-fill", "i") };
  };
  const tugOwn = tugSide("own");
  const tugPosts = node(tug, "ahud-tug-posts");
  const tugPostList = [];
  const tugFoe = tugSide("foe");
  const pair = node(objective, "ahud-pair", "div");
  pair.setAttribute("role", "img");
  const pairSides = [0, 1].map(() => {
    const element = node(pair, "ahud-pair-side");
    return { element, mark: node(element, "ahud-pair-mark"), fill: node(node(element, "ahud-pair-bar"), "ahud-pair-fill", "i") };
  });
  const objectivePips = node(objective, "ahud-objective-pips");
  const objectivePipList = [];
  const cars = node(objectivePips, "ahud-cars");
  cars.setAttribute("role", "img");
  const carList = [];

  const right = node(band, "ahud-group ahud-right", "div");
  const enemies = node(right, "ahud-enemies");
  enemies.setAttribute("role", "img");
  icon(enemies, "enemy-tank");
  const enemiesCount = node(enemies, "ahud-enemies-count ui-num");
  const clock = node(right, "ahud-clock");
  clock.setAttribute("role", "img");
  const clockRing = node(clock, "ahud-clock-ring");
  const clockIcon = icon(clockRing, "clock", "ahud-icon ahud-clock-icon");
  const clockText = node(clock, "ahud-clock-text");
  const clockLabel = node(clockText, "ahud-clock-label");
  const clockSeconds = node(clockText, "ahud-clock-seconds ui-num");
  const momentum = node(right, "ahud-momentum", "span");
  const momentumLabel = node(momentum, "ahud-momentum-label");
  const scoreWrap = node(right, "ahud-score-wrap", "div");
  const score = node(scoreWrap, "ahud-score ui-num");

  const callouts = node(parent, "ahud-callouts", "div");
  const calloutPool = Array.from({ length: ARENA_HUD_POOL.callouts }, () => {
    const element = node(callouts, "ahud-callout");
    const calloutIcon = icon(element, "star", "ahud-icon ahud-callout-icon");
    const calloutText = node(element, "ahud-callout-text");
    show(element, false);
    return { element, icon: calloutIcon, text: calloutText };
  });

  const arrows = node(parent, "ahud-arrows", "div");
  arrows.setAttribute("aria-hidden", "true");
  const arrowPool = Array.from({ length: ARENA_HUD_POOL.arrows }, () => {
    const element = node(arrows, "ahud-arrow");
    const arrowIcon = icon(element, "arrow", "ahud-icon ahud-arrow-icon");
    show(element, false);
    return { element, icon: arrowIcon };
  });

  const markers = node(parent, "ahud-markers", "div");
  markers.setAttribute("aria-hidden", "true");
  const markerPool = Array.from({ length: ARENA_HUD_POOL.markers }, () => {
    const element = node(markers, "ahud-marker");
    const markerIcon = icon(element, "arrow", "ahud-icon ahud-marker-icon");
    const markerLabel = node(element, "ahud-marker-label");
    show(element, false);
    return { element, icon: markerIcon, label: markerLabel };
  });

  const controls = node(parent, "ahud-controls", "div");
  const fire = node(controls, "ahud-fire", "span");
  fire.setAttribute("role", "img");
  fire.setAttribute("aria-label", ARENA_HUD_LABELS.fire);
  const fireRing = node(fire, "ahud-fire-ring");
  const fireIcon = icon(fireRing, "shell", "ahud-icon ahud-fire-icon");
  let fireGlyph = "shell";
  const fireCount = node(fireRing, "ahud-fire-count ui-num");
  const fireLevel = node(fire, "ahud-level ahud-fire-level ui-num");
  const firePips = node(fire, "ahud-charges ahud-fire-pips");
  const firePipList = [];
  const drone = node(controls, "ahud-drone", "span");
  drone.setAttribute("role", "img");
  const droneIcon = icon(drone, "drone", "ahud-icon ahud-drone-icon");
  let droneGlyph = "drone";
  const droneLevel = node(drone, "ahud-level ui-num");
  const droneCount = node(drone, "ahud-drone-count ui-num");
  show(drone, false);
  const companion = node(controls, "ahud-companion", "button");
  companion.type = "button";
  const companionFace = createFace(doc, "ahud-companion-face", { size: 26 });
  companion.append(companionFace.element);
  const companionText = node(companion, "ahud-companion-text");
  const companionName = node(companionText, "ahud-companion-name");
  const companionBar = node(companionText, "ahud-companion-bar");
  const companionFill = node(companionBar, "ahud-companion-fill", "i");
  const companionStatus = node(companionText, "ahud-companion-status ui-num");
  node(companion, "ahud-companion-order").setAttribute("aria-hidden", "true");
  show(companion, false);
  const buttonChips = new Map();

  const live = node(parent, "ahud-live", "div");
  live.setAttribute("role", "status");
  live.setAttribute("aria-live", "polite");

  let targetScore = 0;
  let shownScore = 0;
  let lastChain = 0;
  let announceLeft = 0;
  let emptyLeft = 0;
  const queue = [];
  const resting = new Map();

  function announce(message) {
    text(live, message);
    announceLeft = ANNOUNCE_SECONDS;
  }

  function pushCallout({ icon: iconName, tone, text: message, topic }) {
    if (topic !== undefined) {
      if (resting.has(topic)) return;
      resting.set(topic, ARENA_HUD.calloutRest);
    }
    const same = queue.findIndex((item) => item.text === message);
    if (same >= 0) queue.splice(same, 1);
    if (queue.length >= ARENA_HUD_POOL.callouts) queue.shift();
    queue.push({ icon: iconName, tone, text: message, left: ARENA_HUD.calloutSeconds });
    drawCallouts();
    announce(message);
  }

  function drawCallouts() {
    for (const [index, slot] of calloutPool.entries()) {
      const item = queue[index] ?? null;
      show(slot.element, item !== null);
      if (item === null) continue;
      attr(slot.element, "data-tone", item.tone);
      write(slot.icon, "svg", item.icon, (name) => {
        slot.icon.innerHTML = iconSvg(name);
      });
      text(slot.text, item.text);
    }
  }

  function renderStructure(model) {
    const pips = model.band.structure.pips;
    while (structurePips.length < pips.length) structurePips.push(node(structure, "ahud-sp"));
    structurePips.forEach((pip, index) => {
      const fill = index < pips.length ? pips[index] : 0;
      attr(pip, "data-fill", pipFillName(fill));
      show(pip, index < pips.length);
    });
    attr(structure, "aria-label", `${ARENA_HUD_LABELS.structure} ${model.band.structure.sp}/${model.band.structure.spMax}`);
  }

  function renderLives(model) {
    const compact = model.band.lives > LIFE_ICON_LIMIT;
    const shown = compact ? 1 : model.band.lives;
    lifeIcons.forEach((element, index) => show(element, index < shown));
    show(lifeCount, compact);
    if (compact) text(lifeCount, `×${model.band.lives}`);
    attr(lives, "data-danger", model.band.livesDanger);
    attr(lives, "aria-label", `${ARENA_HUD_LABELS.lives} ${model.band.lives}`);
  }

  function renderPair(entry) {
    show(pair, entry !== null);
    if (entry === null) return;
    show(objectiveBar, false);
    pairSides.forEach((slot, index) => {
      const side = entry[index];
      text(slot.mark, side.mark);
      attr(slot.element, "data-pressed", side.pressed);
      attr(slot.element, "data-low", side.ratio <= 0.4);
      css(slot.fill, "width", `${Math.round(side.ratio * 1000) / 10}%`);
    });
    attr(pair, "aria-label", ARENA_HUD_LABELS.pair(entry));
  }

  function renderTug(entry) {
    show(tug, entry !== null);
    show(objectiveBar, entry === null);
    if (entry === null) return;
    css(tugOwn.fill, "width", `${Math.round(entry.own * 1000) / 10}%`);
    css(tugFoe.fill, "width", `${Math.round(entry.foe * 1000) / 10}%`);
    while (tugPostList.length < entry.posts.length) tugPostList.push(node(tugPosts, "ahud-tug-post"));
    tugPostList.forEach((element, index) => {
      const post = entry.posts[index] ?? null;
      show(element, post !== null);
      if (post === null) return;
      attr(element, "data-owner", post.owner ?? "none");
      attr(element, "data-lean", post.fill > 0 ? "own" : "foe");
      attr(element, "data-contested", post.contested);
      css(element, "--fill", String(Math.round(Math.abs(post.fill) * 20) / 20));
    });
    attr(tug, "aria-label", ARENA_HUD_LABELS.tug(Math.ceil(entry.own * 100), Math.ceil(entry.foe * 100), entry.posts.filter((post) => post.owner === "own").length, entry.posts.length));
  }

  function renderCars(entry) {
    show(cars, entry !== null);
    if (entry === null) return;
    while (carList.length < entry.length) {
      const element = node(cars, "ahud-car");
      carList.push({ element, fill: node(element, "ahud-car-fill", "i") });
    }
    carList.forEach(({ element, fill }, index) => {
      const car = entry[index] ?? null;
      show(element, car !== null);
      if (car === null) return;
      attr(element, "data-unit", car.unit);
      attr(element, "data-lost", car.fill <= 0);
      css(fill, "width", `${Math.round(car.fill * 100)}%`);
    });
    attr(cars, "aria-label", ARENA_HUD_LABELS.cars(entry.filter((car) => car.fill > 0).length, entry.length));
  }

  function renderObjective(model) {
    const entry = model.objective;
    show(objective, entry !== null);
    if (entry === null) return;
    text(objectiveLabel, entry.label);
    const phaseText = entry.note !== "" ? `${entry.phaseLabel} ${entry.note}`.trim() : entry.phaseLabel;
    show(objectivePhase, phaseText !== "");
    if (phaseText !== "") text(objectivePhase, phaseText);
    css(objectiveFill, "width", `${Math.round(entry.progress * 1000) / 10}%`);
    renderTug(entry.tug ?? null);
    renderCars(entry.cars ?? null);
    const pips = entry.pips ?? [];
    while (objectivePipList.length < pips.length) objectivePipList.push(node(objectivePips, "ahud-sp"));
    show(objectivePips, pips.length > 0);
    objectivePipList.forEach((pip, index) => {
      const fill = index < pips.length ? pips[index] : 0;
      attr(pip, "data-fill", pipFillName(fill));
      show(pip, index < pips.length);
    });
    renderPair(entry.pair ?? null);
  }

  function renderClock(model) {
    const entry = model.band.clock;
    show(clock, entry !== null);
    if (entry === null) return;
    write(clockIcon, "svg", entry.icon, (name) => {
      clockIcon.innerHTML = iconSvg(name);
    });
    text(clockLabel, entry.label);
    text(clockSeconds, Math.ceil(entry.seconds));
    css(clockRing, "--ratio", String(Math.round(entry.ratio * 100) / 100));
    attr(clock, "data-urgent", entry.kind !== "wave" && entry.ratio <= 0.15);
    attr(clock, "aria-label", `${entry.label} ${Math.ceil(entry.seconds)}`);
  }

  function renderArrows(model) {
    for (const [index, slot] of arrowPool.entries()) {
      const arrow = model.arrows[index] ?? null;
      show(slot.element, arrow !== null);
      if (arrow === null) continue;
      attr(slot.element, "data-kind", arrow.kind);
      attr(slot.element, "data-pulse", arrow.pulse === true);
      transform(slot.element, `translate(${arrow.x - ARENA_HUD.arrowSize / 2}px, ${arrow.y - ARENA_HUD.arrowSize / 2}px)`);
      transform(slot.icon, `rotate(${arrow.angle}deg)`);
    }
  }

  function renderMarkers(model) {
    for (const [index, slot] of markerPool.entries()) {
      const marker = model.markers[index] ?? null;
      show(slot.element, marker !== null);
      if (marker === null) continue;
      attr(slot.element, "data-kind", marker.kind);
      attr(slot.element, "data-below", marker.below === true);
      transform(slot.element, `translate(${marker.x}px, ${marker.y}px)`);
      show(slot.label, marker.label !== null);
      if (marker.label === null) continue;
      write(slot.label, "text", marker.label, (next) => {
        slot.label.textContent = next;
        slot.half = (slot.label.offsetWidth || 0) / 2 + 4;
      });
      const room = (target?.innerWidth ?? Infinity) - slot.half;
      css(slot.label, "--shift", `${Math.round(Math.max(slot.half, Math.min(room, marker.x)) - marker.x)}px`);
    }
  }

  function renderBig(model) {
    const big = model.big;
    css(fire, "--ratio", String(Math.round(big.ratio * 100) / 100));
    attr(fire, "data-ready", big.ready);
    text(fireCount, big.charges);
    while (firePipList.length < big.max) firePipList.push(node(firePips, "ahud-pip"));
    firePipList.forEach((pip, index) => {
      show(pip, index < big.max);
      attr(pip, "data-filled", index < big.charges);
    });
    if (big.icon !== fireGlyph) {
      fireGlyph = big.icon;
      fireIcon.innerHTML = iconSvg(big.icon);
    }
    text(fireLevel, ARENA_HUD_LABELS.level(big.level));
    attr(fire, "aria-label", `${big.name} ${ARENA_HUD_LABELS.level(big.level)} ${big.charges}/${big.max}`);
  }

  function renderDrone(model) {
    const d = model.drone;
    show(drone, d !== null);
    if (d === null) return;
    if (d.icon !== droneGlyph) {
      droneGlyph = d.icon;
      droneIcon.innerHTML = iconSvg(d.icon);
    }
    text(droneLevel, ARENA_HUD_LABELS.level(d.level));
    show(droneCount, d.count > 1);
    text(droneCount, `×${d.count}`);
    attr(drone, "aria-label", `${ARENA_HUD_LABELS.drone} ${d.name} ${ARENA_HUD_LABELS.level(d.level)}${d.count > 1 ? ` ×${d.count}` : ""}`);
  }

  function renderCompanion(model) {
    const c = model.companion ?? null;
    show(companion, c !== null);
    if (c === null) return;
    companionFace.show(c.who, c.icon);
    text(companionName, c.name);
    text(companionStatus, c.status);
    css(companionFill, "width", `${Math.round(c.share * 100)}%`);
    attr(companion, "data-order", c.order);
    attr(companion, "data-away", c.back !== null);
    attr(companion, "data-low", c.back === null && c.share <= 0.3);
    attr(companion, "aria-label", `${c.name} ${c.status}`);
  }

  function empty() {
    if (emptyLeft > 0) return;
    emptyLeft = EMPTY_SECONDS;
    attr(fire, "data-empty", true);
    pushCallout({ icon: "shell", tone: "info", text: ARENA_HUD_LABELS.empty, topic: "empty" });
  }

  function renderButtons(model) {
    const seen = new Set();
    for (const entry of model.buttons) {
      seen.add(entry.key);
      let chip = buttonChips.get(entry.key);
      if (chip === undefined) {
        const element = node(controls, `ahud-button ahud-${entry.key}`, "button");
        element.type = "button";
        element.setAttribute("data-key", entry.key);
        const glyph = icon(element, entry.icon, "ahud-icon ahud-button-icon");
        const charges = node(element, "ahud-charges");
        const pips = Array.from({ length: entry.maxCharges }, () => node(charges, "ahud-pip"));
        const label = node(element, "ahud-button-label");
        chip = { element, pips, label, glyph, icon: entry.icon };
        buttonChips.set(entry.key, chip);
      }
      if (chip.icon !== entry.icon) {
        chip.icon = entry.icon;
        chip.glyph.innerHTML = iconSvg(entry.icon);
      }
      show(chip.element, true);
      text(chip.label, entry.name);
      chip.pips.forEach((pip, index) => attr(pip, "data-filled", index < entry.charges));
      attr(chip.element, "data-usable", entry.usable);
      attr(chip.element, "aria-label", `${entry.name} ${entry.charges}`);
    }
    for (const [key, chip] of buttonChips) {
      if (!seen.has(key)) show(chip.element, false);
    }
  }

  function render(model) {
    text(stage, model.band.stage);
    attr(stage, "aria-label", model.band.stageLabel);
    renderLives(model);
    renderStructure(model);
    renderObjective(model);
    const hasEnemies = model.band.enemies !== null;
    show(enemies, hasEnemies);
    if (hasEnemies) {
      text(enemiesCount, model.band.enemies);
      attr(enemies, "aria-label", `${ARENA_HUD_LABELS.enemies} ${model.band.enemies}`);
    }
    renderClock(model);
    const active = model.band.momentum.multiplier > 1 || model.band.momentum.overdrive;
    show(momentum, active);
    if (active) {
      text(momentumLabel, model.band.momentum.overdrive
        ? ARENA_HUD_LABELS.overdrive
        : `${ARENA_HUD_LABELS.momentum} ×${model.band.momentum.multiplier}`);
      attr(momentum, "data-overdrive", model.band.momentum.overdrive);
    }
    targetScore = model.band.score;
    if (targetScore < shownScore) shownScore = targetScore;
    text(score, shownScore);
    renderBig(model);
    renderDrone(model);
    renderCompanion(model);
    renderArrows(model);
    renderMarkers(model);
    renderButtons(model);
    if (model.band.chain > lastChain && model.band.chain > 1) {
      pushCallout({ icon: "speed", tone: "player", text: `${ARENA_HUD_LABELS.momentum} ×${model.band.chain}`, topic: "momentum" });
    }
    lastChain = model.band.chain;
  }

  function update(dt, events = []) {
    for (const event of events) {
      const callout = arenaCalloutFor(event);
      if (callout !== null) pushCallout(callout);
    }
    for (const [topic, left] of resting) {
      if (left > dt) resting.set(topic, left - dt);
      else resting.delete(topic);
    }
    let expired = false;
    for (const item of queue) item.left -= dt;
    while (queue.length > 0 && queue[0].left <= 0) {
      queue.shift();
      expired = true;
    }
    if (expired) drawCallouts();
    if (emptyLeft > 0) {
      emptyLeft -= dt;
      if (emptyLeft <= 0) attr(fire, "data-empty", false);
    }
    if (announceLeft > 0) {
      announceLeft -= dt;
      if (announceLeft <= 0) text(live, "");
    }
    if (shownScore !== targetScore) {
      const gap = targetScore - shownScore;
      shownScore += Math.min(gap, Math.max(1, Math.ceil(gap * Math.min(1, dt * 10))));
      text(score, shownScore);
    }
  }

  function bind() {
    queue.length = 0;
    resting.clear();
    drawCallouts();
    announceLeft = 0;
    text(live, "");
    shownScore = targetScore;
    text(score, shownScore);
    lastChain = 0;
  }

  show(enemies, false);
  show(momentum, false);
  show(objective, false);
  show(pair, false);
  show(tug, false);
  show(cars, false);
  show(clock, false);

  return { band, fire, companion, buttons: buttonChips, render, update, bind, empty, say: pushCallout, critical: () => queue.some((item) => item.tone === "danger") };
}
