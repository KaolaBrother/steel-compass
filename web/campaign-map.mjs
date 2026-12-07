import { CAMPAIGN_GROUPS, campaignLevels, campaignNodes, stageCard } from "../slice/campaign-map.mjs";
import { LABELS, LEVELS, formatDuration } from "../slice/screens.mjs";
import { STAGES } from "../slice/stage-layouts.mjs";
import { HOUR_GLYPHS, introModel } from "./stage-flow.mjs";
import { iconSvg } from "./icons.mjs";
import { stageTheme } from "./stage-themes.mjs";

const MAP_CELL = 6;
const TINT_WEIGHTS = Object.freeze({ clear: 0.45, ground: 0.3, accent: 0.1, sun: 0.15 });
const SHAKE_SECONDS = 0.45;

const PHASE_LABELS = Object.freeze({
  morning: "清晨",
  noon: "正午",
  dusk: "黄昏",
  evening: "傍晚",
  night: "夜晚",
});

const MARKER_COLORS = Object.freeze({
  eagle: "#ffc83d",
  player_spawn: "#6ee7a8",
  enemy_spawn: "#ff6b5a",
  empty: "#0d131b",
});

function clampChannel(value) {
  return Math.max(0, Math.min(1, value));
}

function linearToSrgb(value) {
  const channel = clampChannel(value);
  return channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;
}

function channels(color) {
  if (Array.isArray(color)) return [color[0], color[1], color[2]];
  return [color.r, color.g, color.b];
}

function toHex(color) {
  const digits = channels(color).map((channel) => {
    const value = Math.round(clampChannel(linearToSrgb(channel)) * 255);
    return value.toString(16).padStart(2, "0");
  });
  return `#${digits.join("")}`;
}

function averageColor(colors) {
  const total = [0, 0, 0];
  for (const color of colors) {
    const values = channels(color);
    for (let index = 0; index < 3; index += 1) total[index] += values[index];
  }
  return total.map((value) => value / colors.length);
}

function tintAlpha(hex, alpha) {
  const value = Number.parseInt(hex.slice(1), 16);
  const red = (value >> 16) & 0xff;
  const green = (value >> 8) & 0xff;
  const blue = value & 0xff;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

export function groupTint(levels) {
  const clear = averageColor(levels.map((level) => stageTheme(level).clear));
  const ground = averageColor(levels.map((level) => stageTheme(level).palette.ground));
  const accent = averageColor(levels.map((level) => stageTheme(level).palette.groundAccent));
  const sun = averageColor(levels.map((level) => stageTheme(level).sun.color));
  const mixed = clear.map(
    (value, index) =>
      value * TINT_WEIGHTS.clear
      + ground[index] * TINT_WEIGHTS.ground
      + accent[index] * TINT_WEIGHTS.accent
      + sun[index] * TINT_WEIGHTS.sun,
  );
  return toHex(mixed);
}

export function campaignGroups() {
  return CAMPAIGN_GROUPS.map((group) => {
    const theme = stageTheme(group.stages[0]);
    return {
      index: group.index,
      phase: group.phase,
      stages: group.stages,
      biome: theme.biome,
      hour: theme.hour,
      glyph: HOUR_GLYPHS[theme.hour],
      tint: groupTint(group.stages),
    };
  });
}

export function mapTileColors(palette) {
  return Object.freeze({
    empty: MARKER_COLORS.empty,
    brick: toHex(palette.brick),
    steel: toHex(palette.steel),
    water: toHex(palette.water),
    trees: toHex(palette.canopy),
    eagle: MARKER_COLORS.eagle,
    player_spawn: MARKER_COLORS.player_spawn,
    enemy_spawn: MARKER_COLORS.enemy_spawn,
  });
}

export function paintStageMap(context, stage, palette, cellSize = MAP_CELL) {
  const colors = mapTileColors(palette);
  let painted = 0;
  for (let row = 0; row < stage.cells.length; row += 1) {
    for (let column = 0; column < stage.cells[row].length; column += 1) {
      const kind = stage.cells[row][column];
      context.fillStyle = colors[kind] ?? colors.empty;
      context.fillRect(column * cellSize, row * cellSize, cellSize, cellSize);
      painted += 1;
    }
  }
  return painted;
}

function element(document, tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function labelled(element, label) {
  element.setAttribute("aria-label", label);
  return element;
}

export function createCampaignMap(host, options = {}) {
  if (!host) throw new Error("createCampaignMap needs a host element");
  const document = options.document ?? globalThis.document;
  const records = options.records ?? null;
  const onStart = options.onStart ?? (() => {});
  const isVisible = options.isVisible ?? (() => true);

  host.textContent = "";
  host.classList.add("campaign-map");

  const route = element(document, "div", "campaign-route");
  route.setAttribute("role", "list");
  host.append(route);

  const views = new Map();
  const nodes = new Map();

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

  function paintStars(target, count) {
    labelled(target.row, `${LABELS.stars} ${count}`);
    target.slots.forEach((slot, index) => {
      slot.dataset.earned = String(index < count);
    });
  }

  for (const group of campaignGroups()) {
    const panel = element(document, "section", "campaign-group");
    panel.setAttribute("role", "listitem");
    panel.dataset.phase = group.phase;
    panel.dataset.biome = group.biome;
    panel.style.setProperty("--group-tint", tintAlpha(group.tint, 0.32));
    panel.style.setProperty("--group-line", tintAlpha(group.tint, 0.85));
    labelled(panel, PHASE_LABELS[group.phase] ?? group.hour);
    const head = element(document, "div", "campaign-group-head");
    const glyph = element(document, "span", "campaign-group-glyph");
    glyph.innerHTML = iconSvg(group.glyph, 18);
    glyph.setAttribute("aria-hidden", "true");
    const phase = element(document, "span", "campaign-group-phase");
    phase.textContent = PHASE_LABELS[group.phase] ?? group.hour;
    head.append(glyph, phase);
    panel.append(head);
    const list = element(document, "div", "campaign-nodes");
    panel.append(list);
    for (const level of group.stages) {
      const stage = STAGES[level - 1];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "map-node";
      button.dataset.control = `level-${level}`;
      button.dataset.level = String(level);
      const number = element(document, "span", "map-node-number");
      number.textContent = String(level).padStart(2, "0");
      const canvas = document.createElement("canvas");
      canvas.className = "map-canvas";
      canvas.width = stage.cells[0].length * MAP_CELL;
      canvas.height = stage.cells.length * MAP_CELL;
      canvas.setAttribute("aria-hidden", "true");
      const context = canvas.getContext?.("2d") ?? null;
      if (context) {
        if ("imageSmoothingEnabled" in context) context.imageSmoothingEnabled = false;
        paintStageMap(context, stage, stageTheme(level).palette);
      }
      const stars = makeStarRow("map-node-stars", 14);
      const lock = element(document, "span", "map-lock");
      lock.innerHTML = iconSvg("lock", 18);
      lock.setAttribute("aria-hidden", "true");
      lock.hidden = true;
      button.append(number, canvas, stars.row, lock);
      button.addEventListener("click", () => choose(level));
      list.append(button);
      views.set(level, { button, stars, lock });
    }
    route.append(panel);
  }

  const card = element(document, "div", "campaign-card");
  card.hidden = true;
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  const body = element(document, "div", "campaign-card-body");
  card.append(body);
  host.append(card);

  const eyebrow = element(document, "p", "campaign-card-eyebrow");
  const heading = element(document, "div", "campaign-card-head");
  const hour = element(document, "span", "campaign-card-hour");
  hour.setAttribute("aria-hidden", "true");
  const title = element(document, "h3", "campaign-card-title");
  heading.append(hour, title);
  const stars = makeStarRow("campaign-card-stars", 20);
  const roster = document.createElement("ul");
  roster.className = "campaign-card-roster";
  const stats = element(document, "dl", "campaign-card-stats");
  const statValues = {};
  for (const key of ["par", "bestScore", "bestTime"]) {
    const row = element(document, "div", "campaign-card-row");
    const term = document.createElement("dt");
    term.textContent = LABELS[key];
    const value = document.createElement("dd");
    value.dataset.stat = key;
    statValues[key] = value;
    row.append(term, value);
    stats.append(row);
  }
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
  body.append(eyebrow, heading, stars.row, roster, stats, actions);

  let shakeLevel = null;
  let shakeClock = 0;
  let visible = false;
  let seenSignature = null;

  function startShake(level) {
    if (shakeLevel !== null) views.get(shakeLevel)?.button.removeAttribute("data-shaking");
    shakeLevel = level;
    shakeClock = SHAKE_SECONDS;
    views.get(level)?.button.setAttribute("data-shaking", "true");
  }

  function stopShake() {
    if (shakeLevel === null) return false;
    views.get(shakeLevel)?.button.removeAttribute("data-shaking");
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

  function open(level) {
    const node = nodes.get(level);
    if (!node || node.locked) return false;
    const model = stageCard(level, records?.stage(level) ?? null);
    const intro = introModel(level);
    const option = LEVELS[level - 1];
    eyebrow.textContent = option.ordinal;
    title.textContent = model.name;
    hour.innerHTML = iconSvg(intro.hour, 26);
    hour.dataset.hour = intro.hour;
    paintStars(stars, model.stars);
    roster.textContent = "";
    for (const unit of intro.roster) {
      const item = document.createElement("li");
      item.className = "campaign-card-unit";
      item.dataset.boss = String(unit.boss);
      item.setAttribute("aria-label", `${unit.name} ×${unit.count}`);
      const icon = element(document, "span", "campaign-card-icon");
      icon.innerHTML = iconSvg(unit.icon, 30);
      item.append(icon);
      const count = element(document, "span", "campaign-card-count");
      count.textContent = `×${unit.count}`;
      item.append(count);
      if (unit.isNew) {
        const badge = element(document, "span", "campaign-card-new");
        badge.textContent = LABELS.newType;
        item.append(badge);
      }
      roster.append(item);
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

  function close() {
    const level = Number(card.dataset.level);
    card.hidden = true;
    delete card.dataset.level;
    route.removeAttribute("inert");
    route.removeAttribute("aria-hidden");
    if (Number.isInteger(level) && visible) views.get(level)?.button.focus?.();
    return true;
  }

  function start() {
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

  function readStars() {
    const starsByLevel = {};
    for (const level of campaignLevels()) {
      const entry = records?.stage(level) ?? null;
      if (entry) starsByLevel[level] = entry.stars;
    }
    return starsByLevel;
  }

  function signature() {
    const parts = campaignLevels().map((level) => records?.stage(level)?.stars ?? -1);
    return `${records?.unlockedThrough ?? 0}|${parts.join(",")}`;
  }

  function render() {
    const list = campaignNodes({
      unlockedThrough: records?.unlockedThrough ?? 1,
      stars: readStars(),
    });
    for (const node of list) {
      nodes.set(node.level, node);
      const view = views.get(node.level);
      view.button.dataset.locked = String(node.locked);
      view.button.setAttribute("aria-disabled", String(node.locked));
      view.button.classList.toggle("is-locked", node.locked);
      view.button.classList.toggle("is-current", node.highlighted);
      view.button.setAttribute(
        "aria-label",
        `${LEVELS[node.level - 1].ordinal} ${node.name}${node.locked ? ` ${LABELS.lockedStage}` : ""}`,
      );
      view.lock.hidden = !node.locked;
      paintStars(view.stars, node.stars);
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
    close,
    start,
    choose,
    press: choose,
    closeCard: close,
    state: () => ({
      visible,
      card: card.hidden ? null : Number(card.dataset.level),
      shaking: shakeLevel,
      nodes: [...nodes.values()].map((node) => ({ ...node })),
    }),
  };

  bind();
  return api;
}
