import { arenaMapNodes, arenaStageCard } from "../../slice/arena-map.mjs";
import { ARENA_REGISTRY } from "../../slice/arenas/registry.mjs";
import { compileArena } from "../../slice/arena/compile.mjs";
import { LABELS, formatDuration } from "../../slice/screens.mjs";
import { iconSvg } from "../icons.mjs";
import { stageTheme } from "../stage-themes.mjs";

export const MAP_LABELS = Object.freeze({
  title: "战役地图",
  hours: Object.freeze({ sunrise: "清晨", sun: "正午", sunset: "黄昏", moon: "夜晚", cloud: "阴天", flame: "战火" }),
});

const THUMB = 6;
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

export function paintArenaThumb(context, compiled, palette, size = 96, pad = 2) {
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
      context.lineWidth = Math.max(1.5, radius * 2 * scale);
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
    context.arc(px, py, 1.6, 0, Math.PI * 2);
    context.fill();
  }
  const dot = (point, color, r = 1.8) => {
    const [px, py] = map(point[0], point[1]);
    context.fillStyle = color;
    context.beginPath();
    context.arc(px, py, r, 0, Math.PI * 2);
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
      slot.innerHTML = iconSvg(medal?.earned === true ? "medal" : "medal-empty", target.size ?? 12);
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
      canvas.width = 96;
      canvas.height = 96;
      canvas.setAttribute("aria-hidden", "true");
      const context = canvas.getContext?.("2d") ?? null;
      if (context) {
        if ("imageSmoothingEnabled" in context) context.imageSmoothingEnabled = false;
        const compiled = compiledOf(level);
        if (compiled) paintArenaThumb(context, compiled, stageTheme(level).palette);
      }
      const stars = makeStarRow("map-node-stars", 14);
      const medals = makeMedalRow("amap-medals", 11, entry.stage.medals?.length ?? 0);
      const lock = element(document, "span", "map-lock");
      lock.innerHTML = iconSvg("lock", 18);
      lock.setAttribute("aria-hidden", "true");
      lock.hidden = true;
      button.append(number, canvas, stars.row, medals.row, lock);
      button.addEventListener("click", () => choose(level));
      list.append(button);
      views.set(level, { button, stars, medals, lock });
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
  const medalList = document.createElement("ul");
  medalList.className = "amap-card-medals";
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
  body.append(eyebrow, heading, stars.row, medalList, stats, actions);

  let shakeLevel = null;
  let shakeClock = 0;
  let visible = false;
  let seenSignature = null;

  function startShake(level) {
    if (shakeLevel !== null) views.get(shakeLevel)?.button.removeAttribute("data-shaking");
    shakeLevel = level;
    shakeClock = SHAKE_SECONDS;
    views.get(level)?.button.setAttribute("data-shaking", "true");
    setTimeout(stopShake, SHAKE_SECONDS * 1000);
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
    const model = arenaStageCard(level, records?.stage(level) ?? null, registry);
    if (!model) return false;
    eyebrow.textContent = model.name;
    title.textContent = model.title;
    hour.innerHTML = iconSvg(model.hour, 26);
    hour.dataset.hour = model.hour;
    paintStars(stars, model.stars);
    medalList.textContent = "";
    for (const medal of model.medals) {
      const item = document.createElement("li");
      item.className = "amap-card-medal";
      item.dataset.earned = String(medal.earned);
      const icon = element(document, "span", "amap-card-medal-icon");
      icon.innerHTML = iconSvg(medal.earned ? "medal" : "medal-empty", 22);
      item.append(icon);
      const text = element(document, "span", "amap-card-medal-text");
      text.append(element(document, "span", "amap-card-medal-name", medal.name));
      text.append(element(document, "span", "amap-card-medal-desc", medal.desc));
      item.append(text);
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
    return `${records?.unlockedThrough ?? 1}|${parts.join(",")}`;
  }

  function render() {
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
