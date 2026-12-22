import { arenaStageCard, chapterReview } from "../../slice/arena-map.mjs";
import { chapterOf } from "../../slice/arenas/chapters.mjs";
import { ARENA_REGISTRY, registeredStage } from "../../slice/arenas/registry.mjs";
import { compileArena } from "../../slice/arena/compile.mjs";
import { mutatorChoice } from "../../slice/mutators.mjs";
import { LABELS, formatDuration } from "../../slice/screens.mjs";
import { iconSvg, medalIcon } from "../icons.mjs";
import { stageTheme } from "../stage-themes.mjs";
import { STORY_LABELS } from "../story/layer.mjs";
import { createQualityControl } from "./quality-control.mjs";

export const MAP_LABELS = Object.freeze({
  title: "主菜单",
  tagline: "自清晨至围城之夜",
  emblem: "./emblem.svg",
  begin: "开始故事",
  resume: "继续故事",
  again: "重新开始故事",
  againNote: "选好难度再出发，成绩都会保留",
  farthest: "从最远的一关继续",
  missed: "回去补打新关",
  review: "章节回顾",
  replay: "重玩",
  difficulty: "难度",
  difficulties: Object.freeze({ easy: "简单", normal: "标准" }),
});

export const GAUNTLET_MAP_LABELS = Object.freeze({
  title: "远征",
  locked: "通关故事后解锁",
  seed: "今日种子",
  rules: "全部关卡连打 · 共用生命 · 改装延续",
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
  if (compiled.markers.secondBeacon) dot(compiled.markers.secondBeacon, MARKER_COLORS.beacon, 2.2);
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

export function createCampaignMenu(host, options = {}) {
  if (!host) throw new Error("createCampaignMenu needs a host element");
  const document = options.document ?? globalThis.document;
  const { records } = options;
  const registry = options.registry ?? ARENA_REGISTRY;
  const onStory = options.onStory ?? (() => {});
  const onStart = options.onStart ?? (() => {});
  const onGauntlet = options.onGauntlet ?? (() => {});
  const tales = options.tales ?? null;

  host.textContent = "";
  host.classList.add("campaign-map");
  host.classList.add("amap");

  function button(className, control, text, onClick) {
    const node = element(document, "button", className, text);
    node.type = "button";
    node.dataset.control = control;
    node.addEventListener("click", onClick);
    return node;
  }

  function thumb(className, entry) {
    const canvas = element(document, "canvas", className);
    canvas.width = THUMB_PIXELS;
    canvas.height = THUMB_PIXELS;
    canvas.setAttribute("aria-hidden", "true");
    const context = canvas.getContext?.("2d") ?? null;
    if (context) paintArenaThumb(context, compileArena(entry.stage.arena), stageTheme(entry.theme).palette, THUMB_PIXELS);
    return canvas;
  }

  function starRow(className, size) {
    const row = element(document, "span", className);
    row.setAttribute("role", "img");
    const slots = [0, 1, 2].map(() => {
      const slot = element(document, "span", "map-star");
      slot.innerHTML = iconSvg("star", size);
      row.append(slot);
      return slot;
    });
    const paint = (count) => {
      labelled(row, `${LABELS.stars} ${count}`);
      slots.forEach((slot, index) => {
        slot.dataset.earned = String(index < count);
      });
    };
    return { row, paint };
  }

  const wordmark = element(document, "h1", "amap-wordmark");
  const emblem = element(document, "img", "amap-emblem");
  emblem.src = MAP_LABELS.emblem;
  emblem.alt = "";
  emblem.setAttribute("aria-hidden", "true");
  wordmark.append(emblem, element(document, "span", "amap-wordmark-text", LABELS.title));
  const tagline = element(document, "p", "amap-tagline", MAP_LABELS.tagline);

  const { entry: storyEntry, started, other } = records.story();
  const storyLabel = storyEntry === null ? MAP_LABELS.again : started ? MAP_LABELS.resume : MAP_LABELS.begin;
  const shownEntry = storyEntry ?? registry[0];
  const home = element(document, "div", "amap-home");
  const story = element(document, "section", "amap-story");
  const storyButton = button("button button-primary amap-story-start", "story", undefined, () => {
    if (storyEntry === null) records.restartStory();
    onStory(shownEntry);
  });
  const where = element(document, "span", "amap-story-where");
  if (storyEntry === null) where.textContent = MAP_LABELS.againNote;
  else where.append(element(document, "span", "", chapterOf(storyEntry).title), element(document, "span", "", storyEntry.title));
  storyButton.append(element(document, "span", "amap-story-label", storyLabel), where);
  story.append(thumb("map-canvas amap-story-map", shownEntry), storyButton);
  if (other !== null) {
    const otherButton = button("button amap-story-other", "story-other", undefined, () => {
      records.switchStory();
      onStory();
    });
    otherButton.append(element(document, "span", "", other.ahead ? MAP_LABELS.farthest : MAP_LABELS.missed), element(document, "span", "amap-story-where", other.entry.title));
    story.dataset.other = other.ahead ? "farthest" : "missed";
    story.append(otherButton);
  }

  const difficultyRow = element(document, "div", "amap-difficulty");
  difficultyRow.setAttribute("role", "radiogroup");
  labelled(difficultyRow, MAP_LABELS.difficulty);
  difficultyRow.append(element(document, "span", "amap-difficulty-label", MAP_LABELS.difficulty));
  const difficultyButtons = Object.entries(MAP_LABELS.difficulties).map(([key, label]) => {
    const node = button("amap-difficulty-option", `difficulty-${key}`, label, () => setDifficulty(key));
    node.setAttribute("role", "radio");
    difficultyRow.append(node);
    return [key, node];
  });

  function setDifficulty(key) {
    const kept = records.setDifficulty(key);
    paintDifficulty();
    return kept;
  }

  function paintDifficulty() {
    const current = records.difficulty();
    for (const [key, node] of difficultyButtons) {
      node.setAttribute("aria-checked", String(key === current));
      node.dataset.selected = String(key === current);
    }
  }

  const qualityControl = createQualityControl(document, { value: records.quality(), onChange: (key) => records.setQuality(key) });

  const passed = records.passed();
  const gauntlet = options.gauntlet();
  const links = element(document, "div", "amap-links");
  const reviewButton = button("button", "review", MAP_LABELS.review, () => showReview(true));
  reviewButton.hidden = passed.length === 0;
  const gauntletButton = button("button amap-gauntlet", "gauntlet", undefined, () => chooseGauntlet());
  const gauntletIcon = element(document, "span", "amap-gauntlet-icon");
  gauntletIcon.innerHTML = iconSvg(gauntlet.unlocked ? "flame" : "lock", 18);
  gauntletIcon.setAttribute("aria-hidden", "true");
  const gauntletText = element(document, "span", "amap-gauntlet-text");
  gauntletText.append(element(document, "span", "", GAUNTLET_MAP_LABELS.title));
  if (!gauntlet.unlocked) gauntletText.append(element(document, "span", "amap-gauntlet-note", GAUNTLET_MAP_LABELS.locked));
  gauntletButton.dataset.locked = String(!gauntlet.unlocked);
  gauntletButton.setAttribute("aria-disabled", String(!gauntlet.unlocked));
  gauntletButton.append(gauntletIcon, gauntletText);
  links.append(reviewButton, gauntletButton);

  const side = element(document, "div", "amap-side");
  side.append(difficultyRow, qualityControl.row, links);
  if (tales !== null) qualityControl.row.after(tales.settings);
  home.append(wordmark, tagline, story, side);

  const review = element(document, "div", "amap-review");
  review.hidden = true;
  const reviewHead = element(document, "div", "amap-review-head");
  reviewHead.append(button("button", "review-close", LABELS.back, () => showReview(false)), element(document, "h2", "section-title", MAP_LABELS.review));
  if (tales !== null) reviewHead.append(button("button amap-prologue", "prologue", STORY_LABELS.prologue, () => tales.replayPrologue()));
  const route = element(document, "div", "campaign-route");
  route.setAttribute("role", "list");
  review.append(reviewHead, route);
  const nodes = new Map();

  function drawReview() {
    for (const chapter of chapterReview({ passed, stage: records.stage, registry })) {
      const panel = element(document, "section", "campaign-group");
      panel.setAttribute("role", "listitem");
      panel.dataset.chapter = chapter.id;
      panel.append(element(document, "h3", "campaign-group-head", chapter.title));
      const list = element(document, "div", "campaign-nodes");
      for (const stage of chapter.stages) {
        const node = button("map-node", `stage-${stage.number}`, undefined, () => open(stage.id));
        labelled(node, stage.title);
        const stars = starRow("map-node-stars", 14);
        stars.paint(stage.stars);
        const medals = element(document, "span", "amap-medals");
        medals.setAttribute("role", "img");
        labelled(medals, `勋章 ${stage.medals.filter((m) => m.earned).length}/${stage.medals.length}`);
        for (const medal of stage.medals) {
          const slot = element(document, "span", "amap-medal");
          slot.dataset.earned = String(medal.earned);
          slot.innerHTML = iconSvg(medalIcon(medal), 11);
          medals.append(slot);
        }
        node.append(element(document, "span", "map-node-number", String(stage.number)), thumb("map-canvas", registeredStage(stage.id, registry)), element(document, "span", "map-node-name", stage.name), stars.row, medals);
        list.append(node);
        nodes.set(stage.id, node);
      }
      panel.append(list);
      route.append(panel);
    }
  }

  function showReview(on) {
    if (on && nodes.size === 0) drawReview();
    review.hidden = !on;
    home.hidden = on;
    (on ? nodes.values().next().value : reviewButton)?.focus?.();
    return on;
  }

  const card = element(document, "div", "campaign-card");
  card.hidden = true;
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  const body = element(document, "div", "campaign-card-body");
  card.append(body);
  const eyebrow = element(document, "p", "campaign-card-eyebrow");
  const heading = element(document, "div", "campaign-card-head");
  const hour = element(document, "span", "campaign-card-hour");
  hour.setAttribute("aria-hidden", "true");
  const title = element(document, "h3", "campaign-card-title");
  heading.append(hour, title);
  const stars = starRow("campaign-card-stars", 20);
  const medalList = element(document, "ul", "amap-card-medals");
  const stats = element(document, "dl", "campaign-card-stats");
  const statValues = {};
  const statTerms = {};
  for (const key of ["par", "bestScore", "bestTime"]) {
    const row = element(document, "div", "campaign-card-row");
    statTerms[key] = element(document, "dt", "", LABELS[key]);
    statValues[key] = element(document, "dd");
    row.append(statTerms[key], statValues[key]);
    stats.append(row);
  }
  const note = element(document, "p", "campaign-card-note", gauntlet.best ? GAUNTLET_MAP_LABELS.rules : `${GAUNTLET_MAP_LABELS.rules} · ${GAUNTLET_MAP_LABELS.noBest}`);
  const actions = element(document, "div", "campaign-card-actions");
  const startButton = button("button button-primary campaign-card-start", "campaign-start", undefined, () => start());
  actions.append(startButton, button("button campaign-card-close", "campaign-close", LABELS.back, () => close()));
  const taleButton = button("button amap-tale", "campaign-tale", STORY_LABELS.replay, () => tales.replay(registeredStage(shown, registry)));
  taleButton.hidden = true;
  body.append(eyebrow, heading, stars.row, medalList, stats, note, taleButton, actions);

  host.append(home, review, card);

  let shown = null;

  function chooseGauntlet() {
    if (gauntlet.unlocked) return openGauntlet();
    gauntletButton.dataset.shaking = "true";
    setTimeout(() => delete gauntletButton.dataset.shaking, SHAKE_SECONDS * 1000);
    return false;
  }

  function fillMedalRow(medal) {
    const item = element(document, "li", "amap-card-medal");
    item.dataset.earned = String(medal.earned);
    item.dataset.secret = String(medal.secret === true);
    const icon = element(document, "span", "amap-card-medal-icon");
    icon.innerHTML = iconSvg(medal.icon ?? medalIcon(medal), 22);
    const text = element(document, "span", "amap-card-medal-text");
    text.append(element(document, "span", "amap-card-medal-name", medal.name), element(document, "span", "amap-card-medal-desc", medal.desc));
    item.append(icon, text);
    medalList.append(item);
  }

  function showCard(next) {
    shown = next;
    taleButton.hidden = tales === null || shown === null || shown === "gauntlet" || !tales.hasScenes(registeredStage(shown, registry));
    card.hidden = shown === null;
    for (const layer of [home, review]) {
      if (shown === null) layer.removeAttribute("inert");
      else layer.setAttribute("inert", "");
    }
    if (shown !== null) startButton.focus?.();
  }

  function open(id) {
    if (!passed.includes(id)) return false;
    const model = arenaStageCard(id, records.stage(id), registry);
    stars.row.hidden = false;
    note.hidden = true;
    eyebrow.textContent = model.name;
    title.textContent = model.title;
    hour.innerHTML = iconSvg(model.hour, 26);
    stars.paint(model.stars);
    medalList.textContent = "";
    model.medals.forEach(fillMedalRow);
    statTerms.par.textContent = LABELS.par;
    statValues.par.textContent = model.parSeconds === null ? "—" : formatDuration(model.parSeconds);
    statValues.bestScore.textContent = model.bestScore === null ? "—" : String(model.bestScore);
    statValues.bestTime.textContent = model.bestTime === null ? "—" : formatDuration(model.bestTime);
    startButton.textContent = MAP_LABELS.replay;
    showCard(id);
    return true;
  }

  function openGauntlet() {
    if (!gauntlet.unlocked) return false;
    const { best, day } = gauntlet;
    stars.row.hidden = true;
    note.hidden = false;
    eyebrow.textContent = `${GAUNTLET_MAP_LABELS.seed} ${day.key}`;
    title.textContent = GAUNTLET_MAP_LABELS.title;
    hour.innerHTML = iconSvg("flame", 26);
    medalList.textContent = "";
    for (const id of day.mutators) {
      const choice = mutatorChoice(id);
      fillMedalRow({ earned: true, name: `${choice.name} ×${choice.multiplier}`, desc: choice.desc, icon: choice.icon });
    }
    statTerms.par.textContent = GAUNTLET_MAP_LABELS.cleared;
    statValues.par.textContent = best ? `${best.cleared}/${registry.length}` : "—";
    statValues.bestScore.textContent = best ? String(best.score) : "—";
    statValues.bestTime.textContent = best ? formatDuration(best.time) : "—";
    startButton.textContent = LABELS.stageStart;
    showCard("gauntlet");
    return true;
  }

  function close() {
    const from = shown === "gauntlet" ? gauntletButton : nodes.get(shown);
    showCard(null);
    from?.focus?.();
  }

  function start() {
    const id = shown;
    if (id === null) return false;
    close();
    if (id === "gauntlet") onGauntlet();
    else onStart(registeredStage(id, registry).number);
    return true;
  }

  paintDifficulty();
  storyButton.focus?.();

  return {
    host,
    open,
    openGauntlet,
    close,
    start,
    showReview,
    chooseGauntlet,
    setDifficulty,
    state: () => ({
      view: review.hidden ? "home" : "review",
      story: { label: storyLabel, stage: storyEntry?.stage.id ?? null },
      passed: [...passed],
      card: shown,
      gauntlet,
      difficulty: records.difficulty(),
      quality: records.quality(),
    }),
  };
}
