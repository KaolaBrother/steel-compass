import { arenaMapNodes, arenaStageCard } from "../../slice/arena-map.mjs";
import { ARENA_REGISTRY } from "../../slice/arenas/registry.mjs";
import { compileArena } from "../../slice/arena/compile.mjs";
import { mutatorChoice } from "../../slice/mutators.mjs";
import { LABELS, formatDuration } from "../../slice/screens.mjs";
import { DIFFICULTY, difficultyKey } from "../../slice/tuning.mjs";
import { iconSvg, medalIcon } from "../icons.mjs";
import { stageTheme } from "../stage-themes.mjs";
import { createQualityControl } from "./quality-control.mjs";

export const MAP_LABELS = Object.freeze({
  title: "战役地图",
  tagline: "十道战场 · 自清晨至围城之夜",
  emblem: "./emblem.svg",
  hours: Object.freeze({ sunrise: "清晨", sun: "正午", sunset: "黄昏", moon: "夜晚", cloud: "阴天", flame: "战火" }),
  difficulty: "难度",
  difficulties: Object.freeze({ easy: "简单", normal: "标准" }),
});

export const GAUNTLET_MAP_LABELS = Object.freeze({
  title: "远征",
  mark: "远",
  locked: "通关第十关后解锁",
  seed: "今日种子",
  mutators: "今日变异",
  rules: "十关连打 · 共用生命 · 改装延续",
  cleared: "通关",
  noBest: "暂无战绩",
});

const THUMB = 6;
const THUMB_PIXELS = 192;
const SHAKE_SECONDS = 0.45;
const MARKER_COLORS = Object.freeze({ beacon: "#ffc83d", start: "#6ee7a8", gate: "#ff6b5a", supply: "#e8eef5" });
const LANDMARK_PROPS = new Set(["tower", "topple", "turntable", "collapse", "crucible", "emplacement", "sluice", "drawbridge", "ammo-dump", "bunker", "mortar", "radar", "gatehouse"]);

function clampChannel(value) {
  return Math.max(0, Math.min(1, value));
}

function linearToSrgb(value) {
  const channel = clampChannel(value);
  return channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;
}

function toHex(color) {
  const channels = Array.isArray(color) ? color : [color.r, color.g, color.b];
  const digits = channels.map((channel) =>
    Math.round(clampChannel(linearToSrgb(channel)) * 255)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${digits.join("")}`;
}

function blend(a, b, weight) {
  const mix = (x, y) => x * (1 - weight) + y * weight;
  return { r: mix(a.r, b.r), g: mix(a.g, b.g), b: mix(a.b, b.b) };
}

function materialColor(material, height, palette) {
  const base =
    {
      boundary: palette.perimeter,
      masonry: palette.brick,
      rock: palette.perimeter,
      steel: palette.steel,
      timber: palette.mortar,
      sandbag: palette.groundAccent,
      water: palette.water,
    }[material] ?? palette.mortar;
  return toHex(height === "low" || height === "none" ? blend(base, palette.ground, 0.45) : base);
}

function fillShape(context, shape, map, scale) {
  if (shape?.polygon) {
    context.beginPath();
    shape.polygon.forEach(([x, y], i) => {
      const [px, py] = map(x, y);
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    });
    context.closePath();
    context.fill();
    return;
  }
  if (shape?.circle) {
    const [x, y, r] = shape.circle;
    const [px, py] = map(x, y);
    context.beginPath();
    context.arc(px, py, r * scale, 0, Math.PI * 2);
    context.fill();
    return;
  }
  if (shape?.capsule) {
    const [ax, ay, bx, by, r] = shape.capsule;
    const [pax, pay] = map(ax, ay);
    const [pbx, pby] = map(bx, by);
    context.save();
    context.strokeStyle = context.fillStyle;
    context.lineCap = "round";
    context.lineWidth = Math.max(1, r * 2 * scale);
    context.beginPath();
    context.moveTo(pax, pay);
    context.lineTo(pbx, pby);
    context.stroke();
    context.restore();
  }
}

export function paintTerrain(context, compiled, palette, size, pad) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of compiled.outline) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const scale = size / (Math.max(maxX - minX, maxY - minY) + pad * 2);
  const offX = (size - (maxX - minX) * scale) / 2;
  const offY = (size - (maxY - minY) * scale) / 2;
  const map = (x, y) => [offX + (x - minX) * scale, offY + (y - minY) * scale];
  const k = size / 96;

  context.fillStyle = "#0d131b";
  context.fillRect(0, 0, size, size);
  context.fillStyle = toHex(palette.ground);
  fillShape(context, { polygon: compiled.outline }, map, scale);
  for (const i of compiled.view.terrain.tiers) {
    context.fillStyle = toHex(blend(palette.ground, palette.mortar, 0.5));
    fillShape(context, compiled.tiers[i].shape, map, scale);
  }
  for (const i of compiled.view.terrain.ramps) {
    context.fillStyle = toHex(blend(palette.ground, palette.groundAccent, 0.6));
    fillShape(context, { polygon: compiled.ramps[i].polygon }, map, scale);
  }
  for (const i of compiled.view.terrain.surfaces) {
    context.fillStyle = toHex(palette.groundAccent);
    fillShape(context, compiled.surfaces[i].shape, map, scale);
  }
  for (const i of compiled.view.water) {
    context.fillStyle = toHex(compiled.water[i].depth === "deep" ? palette.water : blend(palette.water, palette.ground, 0.35));
    fillShape(context, compiled.water[i].shape, map, scale);
  }
  for (const group of compiled.view.solids) {
    context.fillStyle = materialColor(group.material, group.height, palette);
    for (const id of group.solids) fillShape(context, compiled.solids[id].shape, map, scale);
  }
  for (const run of compiled.view.runs) {
    context.strokeStyle = materialColor(run.material, run.height, palette);
    context.lineCap = "round";
    for (const id of run.chunks) {
      const chunk = compiled.chunks[id];
      const solid = compiled.solids[chunk.solid];
      const radius = solid?.shape?.capsule?.[4] ?? 0.4;
      const [ax, ay] = map(chunk.a[0], chunk.a[1]);
      const [bx, by] = map(chunk.b[0], chunk.b[1]);
      context.lineWidth = Math.max(1.5 * k, radius * 2 * scale);
      context.beginPath();
      context.moveTo(ax, ay);
      context.lineTo(bx, by);
      context.stroke();
    }
  }
  for (const i of compiled.view.cover) {
    const cover = compiled.cover[i];
    context.fillStyle = toHex(cover.kind === "canopy" ? palette.canopy : palette.groundAccent);
    fillShape(context, cover.shape, map, scale);
  }
  context.fillStyle = toHex(palette.steel);
  for (const i of compiled.view.props) {
    const prop = compiled.props[i];
    if (!LANDMARK_PROPS.has(prop.kind) || !Array.isArray(prop.at)) continue;
    const [px, py] = map(prop.at[0], prop.at[1]);
    context.beginPath();
    context.arc(px, py, 1.6 * k, 0, Math.PI * 2);
    context.fill();
  }
  return map;
}

export function paintArenaThumb(context, compiled, palette, size = 96, pad = 2) {
  const map = paintTerrain(context, compiled, palette, size, pad);
  const k = size / 96;
  const dot = (point, color, r = 1.8) => {
    const [px, py] = map(point[0], point[1]);
    context.fillStyle = color;
    context.beginPath();
    context.arc(px, py, r * k, 0, Math.PI * 2);
    context.fill();
  };
  for (const gate of compiled.markers.gates) dot(gate.at, MARKER_COLORS.gate);
  for (const supply of compiled.markers.supply) dot(supply, MARKER_COLORS.supply, 1.3);
  if (compiled.markers.beacon) dot(compiled.markers.beacon, MARKER_COLORS.beacon, 2.2);
  dot(compiled.markers.start, MARKER_COLORS.start, 2);
}

function element(document, tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function labelled(element, label) {
  element.setAttribute("aria-label", label);
  return element;
}

export function arenaMapGroups(registry = ARENA_REGISTRY) {
  const groups = [];
  for (const entry of registry) {
    const last = groups[groups.length - 1];
    if (last && last.hour === entry.hour) last.entries.push(entry);
    else groups.push({ hour: entry.hour, entries: [entry] });
  }
  return groups;
}

export function createArenaCampaignMap(host, options = {}) {
  if (!host) throw new Error("createArenaCampaignMap needs a host element");
  const document = options.document ?? globalThis.document;
  const records = options.records ?? null;
  const registry = options.registry ?? ARENA_REGISTRY;
  const onStart = options.onStart ?? (() => {});
  const onGauntlet = options.onGauntlet ?? (() => {});
  const isVisible = options.isVisible ?? (() => true);

  host.textContent = "";
  host.classList.add("campaign-map", "amap");

  const route = element(document, "div", "campaign-route");
  route.setAttribute("role", "list");
  host.append(route);

  const views = new Map();
  const nodes = new Map();
  const compiledByLevel = new Map();
  const compiledOf = (level) => {
    if (!compiledByLevel.has(level)) {
      const entry = registry.find((e) => e.number === level);
      compiledByLevel.set(level, entry ? compileArena(entry.stage.arena) : null);
    }
    return compiledByLevel.get(level);
  };

  function makeStarRow(className, size) {
    const row = element(document, "span", className);
    row.setAttribute("role", "img");
    const slots = [0, 1, 2].map(() => {
      const slot = element(document, "span", "map-star");
      slot.innerHTML = iconSvg("star", size);
      slot.dataset.earned = "false";
      row.append(slot);
      return slot;
    });
    return { row, slots };
  }

  function makeMedalRow(className, size, count) {
    const row = element(document, "span", className);
    row.setAttribute("role", "img");
    const slots = Array.from({ length: count }, () => {
      const slot = element(document, "span", "amap-medal");
      slot.innerHTML = iconSvg("medal-empty", size);
      slot.dataset.earned = "false";
      row.append(slot);
      return slot;
    });
    return { row, slots };
  }

  function paintStars(target, count) {
    labelled(target.row, `${LABELS.stars} ${count}`);
    target.slots.forEach((slot, index) => {
      slot.dataset.earned = String(index < count);
    });
  }

  function paintMedals(target, medals) {
    labelled(target.row, `勋章 ${medals.filter((m) => m.earned).length}/${medals.length}`);
    target.slots.forEach((slot, index) => {
      const medal = medals[index];
      slot.dataset.earned = String(medal?.earned === true);
      slot.innerHTML = iconSvg(medalIcon(medal), target.size ?? 12);
    });
  }

  for (const group of arenaMapGroups(registry)) {
    const panel = element(document, "section", "campaign-group");
    panel.setAttribute("role", "listitem");
    panel.dataset.hour = group.hour;
    labelled(panel, MAP_LABELS.hours[group.hour] ?? group.hour);
    const head = element(document, "div", "campaign-group-head");
    const glyph = element(document, "span", "campaign-group-glyph");
    glyph.innerHTML = iconSvg(group.hour, 18);
    glyph.setAttribute("aria-hidden", "true");
    const phase = element(document, "span", "campaign-group-phase");
    phase.textContent = MAP_LABELS.hours[group.hour] ?? group.hour;
    head.append(glyph, phase);
    panel.append(head);
    const list = element(document, "div", "campaign-nodes");
    panel.append(list);
    for (const entry of group.entries) {
      const level = entry.number;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "map-node";
      button.dataset.control = `level-${level}`;
      button.dataset.level = String(level);
      const number = element(document, "span", "map-node-number");
      number.textContent = String(level).padStart(2, "0");
      const canvas = document.createElement("canvas");
      canvas.className = "map-canvas";
      canvas.width = THUMB_PIXELS;
      canvas.height = THUMB_PIXELS;
      canvas.setAttribute("aria-hidden", "true");
      const context = canvas.getContext?.("2d") ?? null;
      if (context) {
        const compiled = compiledOf(level);
        if (compiled) paintArenaThumb(context, compiled, stageTheme(level).palette, THUMB_PIXELS);
      }
      const name = element(document, "span", "map-node-name", String(entry.title ?? "").split(" · ").pop());
      const stars = makeStarRow("map-node-stars", 14);
      const medals = makeMedalRow("amap-medals", 11, entry.stage.medals?.length ?? 0);
      const lock = element(document, "span", "map-lock");
      lock.innerHTML = iconSvg("lock", 18);
      lock.setAttribute("aria-hidden", "true");
      lock.hidden = true;
      button.append(number, canvas, name, stars.row, medals.row, lock);
      button.addEventListener("click", () => choose(level));
      list.append(button);
      views.set(level, { button, stars, medals, lock });
    }
    route.append(panel);
  }

  const gauntletPanel = element(document, "section", "campaign-group amap-gauntlet");
  gauntletPanel.setAttribute("role", "listitem");
  gauntletPanel.dataset.hour = "gauntlet";
  labelled(gauntletPanel, GAUNTLET_MAP_LABELS.title);
  const gauntletHead = element(document, "div", "campaign-group-head");
  const gauntletGlyph = element(document, "span", "campaign-group-glyph");
  gauntletGlyph.innerHTML = iconSvg("flame", 18);
  gauntletGlyph.setAttribute("aria-hidden", "true");
  gauntletHead.append(gauntletGlyph, element(document, "span", "campaign-group-phase", GAUNTLET_MAP_LABELS.title));
  gauntletPanel.append(gauntletHead);
  const gauntletList = element(document, "div", "campaign-nodes");
  gauntletPanel.append(gauntletList);
  const gauntletButton = document.createElement("button");
  gauntletButton.type = "button";
  gauntletButton.className = "map-node amap-gauntlet-node";
  gauntletButton.dataset.control = "gauntlet";
  const gauntletNumber = element(document, "span", "map-node-number", GAUNTLET_MAP_LABELS.mark);
  const gauntletIcon = element(document, "span", "map-canvas amap-gauntlet-icon");
  gauntletIcon.innerHTML = iconSvg("flame", 40);
  gauntletIcon.setAttribute("aria-hidden", "true");
  const gauntletDay = element(document, "span", "map-node-stars amap-gauntlet-day");
  const gauntletLock = element(document, "span", "map-lock");
  gauntletLock.innerHTML = iconSvg("lock", 18);
  gauntletLock.setAttribute("aria-hidden", "true");
  gauntletLock.hidden = true;
  gauntletButton.append(gauntletNumber, gauntletIcon, gauntletDay, gauntletLock);
  gauntletButton.addEventListener("click", () => chooseGauntlet());
  gauntletList.append(gauntletButton);
  route.append(gauntletPanel);

  const card = element(document, "div", "campaign-card");
  card.hidden = true;
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  const body = element(document, "div", "campaign-card-body");
  card.append(body);
  host.append(card);

  const wordmark = element(document, "h1", "amap-wordmark");
  const emblem = document.createElement("img");
  emblem.className = "amap-emblem";
  emblem.src = MAP_LABELS.emblem;
  emblem.alt = "";
  emblem.setAttribute("aria-hidden", "true");
  wordmark.append(emblem, element(document, "span", "amap-wordmark-text", LABELS.title));
  host.append(wordmark);
  host.append(element(document, "p", "amap-tagline", MAP_LABELS.tagline));

  const canChooseDifficulty = typeof records?.difficulty === "function" && typeof records?.setDifficulty === "function";
  const difficultyRow = element(document, "div", "amap-difficulty");
  difficultyRow.setAttribute("role", "radiogroup");
  labelled(difficultyRow, MAP_LABELS.difficulty);
  difficultyRow.hidden = !canChooseDifficulty;
  difficultyRow.append(element(document, "span", "amap-difficulty-label", MAP_LABELS.difficulty));
  const difficultyButtons = new Map();
  for (const key of Object.keys(MAP_LABELS.difficulties)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "amap-difficulty-option";
    button.dataset.control = `difficulty-${key}`;
    button.dataset.difficulty = key;
    button.setAttribute("role", "radio");
    button.textContent = MAP_LABELS.difficulties[key];
    button.addEventListener("click", () => setDifficulty(key));
    difficultyRow.append(button);
    difficultyButtons.set(key, button);
  }
  host.append(difficultyRow);

  function currentDifficulty() {
    return canChooseDifficulty ? difficultyKey(records.difficulty()) : DIFFICULTY.default;
  }

  function paintDifficulty() {
    const current = currentDifficulty();
    difficultyRow.dataset.difficulty = current;
    for (const [key, button] of difficultyButtons) {
      button.setAttribute("aria-checked", String(key === current));
      button.dataset.selected = String(key === current);
    }
  }

  function setDifficulty(key) {
    if (!canChooseDifficulty || difficultyKey(key) !== key) return currentDifficulty();
    records.setDifficulty(key);
    paintDifficulty();
    return currentDifficulty();
  }

  const canChooseQuality = typeof records?.quality === "function" && typeof records?.setQuality === "function";
  const qualityControl = createQualityControl(document, {
    value: canChooseQuality ? records.quality() : undefined,
    onChange: (key) => (canChooseQuality ? records.setQuality(key) : key),
  });
  qualityControl.row.hidden = !canChooseQuality;
  host.append(qualityControl.row);

  const eyebrow = element(document, "p", "campaign-card-eyebrow");
  const heading = element(document, "div", "campaign-card-head");
  const hour = element(document, "span", "campaign-card-hour");
  hour.setAttribute("aria-hidden", "true");
  const title = element(document, "h3", "campaign-card-title");
  heading.append(hour, title);
  const stars = makeStarRow("campaign-card-stars", 20);
  const medalList = document.createElement("ul");
  medalList.className = "amap-card-medals";
  const stats = element(document, "dl", "campaign-card-stats");
  const statValues = {};
  const statTerms = {};
  for (const key of ["par", "bestScore", "bestTime"]) {
    const row = element(document, "div", "campaign-card-row");
    const term = document.createElement("dt");
    term.textContent = LABELS[key];
    statTerms[key] = term;
    const value = document.createElement("dd");
    value.dataset.stat = key;
    statValues[key] = value;
    row.append(term, value);
    stats.append(row);
  }
  const note = element(document, "p", "campaign-card-note");
  note.hidden = true;
  const actions = element(document, "div", "campaign-card-actions");
  const startButton = document.createElement("button");
  startButton.type = "button";
  startButton.className = "button button-primary campaign-card-start";
  startButton.dataset.control = "campaign-start";
  startButton.textContent = LABELS.stageStart;
  startButton.addEventListener("click", start);
  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "button campaign-card-close";
  closeButton.dataset.control = "campaign-close";
  closeButton.textContent = LABELS.back;
  closeButton.addEventListener("click", close);
  actions.append(startButton, closeButton);
  body.append(eyebrow, heading, stars.row, medalList, stats, note, actions);

  let shakeLevel = null;
  let shakeClock = 0;
  let visible = false;
  let seenSignature = null;

  function gauntletInfo() {
    const given = typeof options.gauntlet === "function" ? options.gauntlet() : options.gauntlet ?? null;
    return { unlocked: given?.unlocked === true, best: given?.best ?? null, day: given?.day ?? null };
  }

  function shakeButton(level) {
    return level === "gauntlet" ? gauntletButton : views.get(level)?.button ?? null;
  }

  function startShake(level) {
    if (shakeLevel !== null) shakeButton(shakeLevel)?.removeAttribute("data-shaking");
    shakeLevel = level;
    shakeClock = SHAKE_SECONDS;
    shakeButton(level)?.setAttribute("data-shaking", "true");
    setTimeout(stopShake, SHAKE_SECONDS * 1000);
  }

  function stopShake() {
    if (shakeLevel === null) return false;
    shakeButton(shakeLevel)?.removeAttribute("data-shaking");
    shakeLevel = null;
    shakeClock = 0;
    return true;
  }

  function choose(level) {
    const node = nodes.get(level);
    if (!node || node.locked) {
      startShake(level);
      return false;
    }
    open(level);
    return true;
  }

  function chooseGauntlet() {
    if (!gauntletInfo().unlocked) {
      startShake("gauntlet");
      return false;
    }
    return openGauntlet();
  }

  function fillMedalRow(medal, item) {
    item.dataset.earned = String(medal.earned);
    item.dataset.secret = String(medal.secret === true);
    const icon = element(document, "span", "amap-card-medal-icon");
    icon.innerHTML = iconSvg(medal.icon ?? medalIcon(medal), 22);
    item.append(icon);
    const text = element(document, "span", "amap-card-medal-text");
    text.append(element(document, "span", "amap-card-medal-name", medal.name));
    text.append(element(document, "span", "amap-card-medal-desc", medal.desc));
    item.append(text);
  }

  function open(level) {
    const node = nodes.get(level);
    if (!node || node.locked) return false;
    const model = arenaStageCard(level, records?.stage(level) ?? null, registry);
    if (!model) return false;
    delete card.dataset.gauntlet;
    stars.row.hidden = false;
    note.hidden = true;
    statTerms.par.textContent = LABELS.par;
    statTerms.bestScore.textContent = LABELS.bestScore;
    statTerms.bestTime.textContent = LABELS.bestTime;
    eyebrow.textContent = model.name;
    title.textContent = model.title;
    hour.innerHTML = iconSvg(model.hour, 26);
    hour.dataset.hour = model.hour;
    paintStars(stars, model.stars);
    medalList.textContent = "";
    for (const medal of model.medals) {
      const item = document.createElement("li");
      item.className = "amap-card-medal";
      fillMedalRow(medal, item);
      medalList.append(item);
    }
    statValues.par.textContent = model.parSeconds === null ? "—" : formatDuration(model.parSeconds);
    statValues.bestScore.textContent = model.bestScore === null ? "—" : String(model.bestScore);
    statValues.bestTime.textContent = model.bestTime === null ? "—" : formatDuration(model.bestTime);
    card.dataset.level = String(level);
    card.hidden = false;
    route.setAttribute("inert", "");
    route.setAttribute("aria-hidden", "true");
    startButton.focus?.();
    return true;
  }

  function openGauntlet() {
    const info = gauntletInfo();
    if (!info.unlocked) return false;
    card.dataset.gauntlet = "true";
    delete card.dataset.level;
    stars.row.hidden = true;
    eyebrow.textContent = `${GAUNTLET_MAP_LABELS.seed} ${info.day?.key ?? "—"}`;
    title.textContent = GAUNTLET_MAP_LABELS.title;
    hour.innerHTML = iconSvg("flame", 26);
    hour.dataset.hour = "flame";
    medalList.textContent = "";
    for (const id of info.day?.mutators ?? []) {
      const choice = mutatorChoice(id);
      if (choice === null) continue;
      const item = document.createElement("li");
      item.className = "amap-card-medal";
      fillMedalRow({ earned: true, name: `${choice.name} ×${choice.multiplier}`, desc: choice.desc, icon: choice.icon }, item);
      medalList.append(item);
    }
    statTerms.par.textContent = GAUNTLET_MAP_LABELS.cleared;
    statTerms.bestScore.textContent = LABELS.bestScore;
    statTerms.bestTime.textContent = LABELS.bestTime;
    statValues.par.textContent = info.best ? `${info.best.cleared}/${registry.length}` : "—";
    statValues.bestScore.textContent = info.best ? String(info.best.score) : "—";
    statValues.bestTime.textContent = info.best ? formatDuration(info.best.time) : "—";
    note.textContent = info.best ? GAUNTLET_MAP_LABELS.rules : `${GAUNTLET_MAP_LABELS.rules} · ${GAUNTLET_MAP_LABELS.noBest}`;
    note.hidden = false;
    card.hidden = false;
    route.setAttribute("inert", "");
    route.setAttribute("aria-hidden", "true");
    startButton.focus?.();
    return true;
  }

  function close() {
    const level = Number(card.dataset.level);
    const wasGauntlet = card.dataset.gauntlet === "true";
    card.hidden = true;
    delete card.dataset.level;
    delete card.dataset.gauntlet;
    route.removeAttribute("inert");
    route.removeAttribute("aria-hidden");
    if (wasGauntlet && visible) gauntletButton.focus?.();
    else if (Number.isInteger(level) && visible) views.get(level)?.button.focus?.();
    return true;
  }

  function start() {
    if (card.dataset.gauntlet === "true") {
      close();
      onGauntlet();
      return true;
    }
    const level = Number(card.dataset.level);
    const node = nodes.get(level);
    if (!Number.isInteger(level) || !node || node.locked) {
      close();
      return false;
    }
    close();
    onStart(level);
    return true;
  }

  function readStages() {
    const out = {};
    for (const entry of registry) {
      const stage = records?.stage(entry.number) ?? null;
      if (stage) out[entry.number] = stage;
    }
    return out;
  }

  function signature() {
    const stages = readStages();
    const parts = registry.map(
      (entry) => `${stages[entry.number]?.stars ?? -1}:${(stages[entry.number]?.medals ?? []).join("+")}`,
    );
    const info = gauntletInfo();
    const best = info.best;
    return `${records?.unlockedThrough ?? 1}|${parts.join(",")}|${info.unlocked}:${best?.cleared ?? -1}/${best?.score ?? 0}/${best?.time ?? 0}:${(info.day?.mutators ?? []).join("+")}`;
  }

  function render() {
    paintDifficulty();
    const list = arenaMapNodes({ unlockedThrough: records?.unlockedThrough ?? 1, entries: readStages(), registry });
    for (const node of list) {
      nodes.set(node.level, node);
      const view = views.get(node.level);
      view.button.dataset.locked = String(node.locked);
      view.button.setAttribute("aria-disabled", String(node.locked));
      view.button.classList.toggle("is-locked", node.locked);
      view.button.classList.toggle("is-current", node.highlighted);
      view.button.setAttribute(
        "aria-label",
        `${node.title}${node.locked ? ` ${LABELS.lockedStage}` : ""}`,
      );
      view.lock.hidden = !node.locked;
      paintStars(view.stars, node.stars);
      paintMedals(view.medals, node.medals);
    }
    const info = gauntletInfo();
    gauntletButton.dataset.locked = String(!info.unlocked);
    gauntletButton.setAttribute("aria-disabled", String(!info.unlocked));
    gauntletButton.classList.toggle("is-locked", !info.unlocked);
    gauntletButton.setAttribute("aria-label", `${GAUNTLET_MAP_LABELS.title}${info.unlocked ? "" : ` ${GAUNTLET_MAP_LABELS.locked}`}`);
    gauntletLock.hidden = info.unlocked;
    gauntletNumber.textContent = info.best ? `${info.best.cleared}/${registry.length}` : GAUNTLET_MAP_LABELS.mark;
    gauntletDay.textContent = "";
    for (const id of info.day?.mutators ?? []) {
      const choice = mutatorChoice(id);
      if (choice === null) continue;
      const badge = element(document, "span", "arena-mutator");
      badge.innerHTML = iconSvg(choice.icon, 11);
      badge.setAttribute("aria-label", `${choice.name} ×${choice.multiplier}`);
      gauntletDay.append(badge);
    }
    return list;
  }

  function focusCurrent(list) {
    const target = list.find((node) => node.highlighted)
      ?? list.find((node) => !node.locked)
      ?? list[0]
      ?? null;
    if (target !== null) views.get(target.level)?.button.focus?.();
  }

  function update(dt = 0) {
    if (!isVisible()) {
      visible = false;
      if (!card.hidden) close();
      stopShake();
      return false;
    }
    const nextSignature = signature();
    const entered = !visible;
    visible = true;
    let changed = false;
    if (entered || nextSignature !== seenSignature) {
      seenSignature = nextSignature;
      const list = render();
      if (entered) focusCurrent(list);
      changed = true;
    }
    if (shakeLevel !== null) {
      shakeClock -= dt;
      if (shakeClock <= 0) stopShake();
    }
    return changed;
  }

  function bind() {
    close();
    seenSignature = null;
    stopShake();
  }

  const api = {
    host,
    bind,
    update,
    render,
    open,
    openGauntlet,
    close,
    start,
    choose,
    chooseGauntlet,
    setDifficulty,
    press: choose,
    closeCard: close,
    state: () => ({
      visible,
      card: card.hidden || card.dataset.gauntlet === "true" ? null : Number(card.dataset.level),
      gauntletCard: !card.hidden && card.dataset.gauntlet === "true",
      gauntlet: gauntletInfo(),
      difficulty: currentDifficulty(),
      quality: canChooseQuality ? records.quality() : null,
      shaking: shakeLevel,
      nodes: [...nodes.values()].map((node) => ({ ...node })),
    }),
  };

  bind();
  return api;
}
