import { GRID } from "../slice/stage-layouts.mjs";
import { iconPath } from "./icons.mjs";

export const TEACHING_SECONDS = 2;
export const MOVE_DISTANCE = GRID.cellSize * 2;

export const HINT_LABELS = Object.freeze({
  move: "移动",
  fire: "开火",
  steel: "钢墙挡弹",
  base: "老鹰危险",
  pickup: "拾取道具",
  mortar: "炮弹落点",
  rail: "侧移闪避",
  bulwark: "绕后攻击",
  ability: "点击使用",
  weak: "弱点开启",
});

export const HINT_IDS = Object.freeze(Object.keys(HINT_LABELS));

const SIZE = Object.freeze({
  thumb: Object.freeze({ w: 64, h: 64 }),
  keys: Object.freeze({ w: 172, h: 88 }),
  keycap: Object.freeze({ w: 112, h: 58 }),
  tap: Object.freeze({ w: 74, h: 64 }),
  arrow: Object.freeze({ w: 56, h: 56 }),
  marker: Object.freeze({ w: 152, h: 42 }),
  chip: Object.freeze({ w: 152, h: 42 }),
});

const KIND = Object.freeze({
  move: Object.freeze({ touch: "thumb", fine: "keys" }),
  fire: Object.freeze({ touch: "tap", fine: "keycap" }),
  steel: Object.freeze({ touch: "marker", fine: "marker" }),
  base: Object.freeze({ touch: "arrow", fine: "arrow" }),
  pickup: Object.freeze({ touch: "marker", fine: "marker" }),
  mortar: Object.freeze({ touch: "chip", fine: "chip" }),
  rail: Object.freeze({ touch: "chip", fine: "chip" }),
  bulwark: Object.freeze({ touch: "chip", fine: "chip" }),
  ability: Object.freeze({ touch: "chip", fine: "chip" }),
  weak: Object.freeze({ touch: "chip", fine: "chip" }),
});

const ABILITY_ACTIONS = Object.freeze({
  missileStrike: "missile-strike",
  airSupport: "air-support",
});

const MARGIN = 12;
const INSET_PROBE =
  "position:absolute;visibility:hidden;pointer-events:none;" +
  "padding-top:env(safe-area-inset-top,0px);" +
  "padding-right:env(safe-area-inset-right,0px);" +
  "padding-bottom:env(safe-area-inset-bottom,0px);" +
  "padding-left:env(safe-area-inset-left,0px);";

function svg(body) {
  return `<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" focusable="false" aria-hidden="true">${body}</svg>`;
}

function iconBody(name) {
  return `<path d="${iconPath(name)}"/>`;
}

const PICTURES = Object.freeze({
  move: () => svg(iconBody("dpad")),
  fire: () => svg(iconBody("shell")),
  steel: () => svg(
    `<g transform="rotate(35 12 12)">${iconBody("shell")}</g>` +
    `<g transform="rotate(-35 12 12)" opacity="0.55">${iconBody("shell")}</g>`,
  ),
  base: () => svg(iconBody("arrow")),
  pickup: () => svg(`<g transform="rotate(90 12 12)">${iconBody("arrow")}</g>`),
  mortar: () => svg(
    `<path d="M4 9 A9 9 0 0 1 20 9" fill="none" stroke="currentColor" stroke-width="2"/>` +
    `<circle cx="12" cy="15.5" r="4.6" fill="none" stroke="currentColor" stroke-width="2"/>` +
    `<path d="M16.6 3.2 L22 8.4 L15.4 9 Z"/>`,
  ),
  rail: () => svg(
    `<path d="M2.5 20 H21.5" fill="none" stroke="currentColor" stroke-width="2"/>` +
    `<path d="M4.5 13 h7 v-3 l5 4 -5 4 v-3 h-7 Z"/>`,
  ),
  bulwark: () => svg(
    `<g transform="translate(0.4 2.4) scale(0.62)">${iconBody("shield")}</g>` +
    `<path d="M14.5 19 C19 17 20.6 12.4 19.4 6.2" fill="none" stroke="currentColor" stroke-width="2"/>` +
    `<path d="M16 4.4 L21 3.6 L19.8 8.6 Z"/>`,
  ),
  ability: () => svg(
    `<path d="M9 21 V11.2 a2.8 2.8 0 0 1 5.6 0 V16 h2.6 a2.4 2.4 0 0 1 2.4 2.4 V21 Z"/>` +
    `<path d="M12 2 v3.4 M6.6 4.2 L8.4 6.8 M17.4 4.2 L15.6 6.8" fill="none" stroke="currentColor" stroke-width="1.8"/>`,
  ),
  weak: () => svg(
    `<path d="M3 2.5 h3.4 v9.6 H3 Z M3 14.4 h3.4 v3.4 H3 Z"/>` +
    `<g transform="translate(9 5.6) scale(0.6)">${iconBody("shell")}</g>`,
  ),
  "unit-basic": () => svg(iconBody("enemy-tank")),
  "unit-fast": () => svg(iconBody("enemy-fast")),
  "unit-power": () => svg(iconBody("enemy-power")),
  "unit-mortar": () => svg(iconBody("enemy-mortar")),
  "unit-rail": () => svg(iconBody("enemy-rail")),
  "unit-armor": () => svg(iconBody("enemy-armor")),
  "unit-bulwark": () => svg(iconBody("enemy-bulwark")),
  "unit-sapper": () => svg(
    `<g opacity="0.85">${iconBody("enemy-tank")}</g>` +
    `<path d="M18.6 1.4 l1.1 2.3 2.3 1.1 -2.3 1.1 -1.1 2.3 -1.1 -2.3 -2.3 -1.1 2.3 -1.1 Z"/>`,
  ),
  "toy-masonry": () => svg(
    `<rect x="3" y="3.5" width="18" height="17" fill="none" stroke="currentColor" stroke-width="1.7"/>` +
    `<path d="M3 8.7 h18 M3 14 h18 M3 19.3 h18 M10.5 3.5 v5.2 M15 8.7 v5.3 M10.5 14 v5.3" fill="none" stroke="currentColor" stroke-width="1.3"/>`,
  ),
  "toy-barrel": () => svg(
    `<path d="M7 3 h10 v18 H7 Z" fill="none" stroke="currentColor" stroke-width="1.7"/>` +
    `<path d="M7 7.2 h10 M7 16.8 h10" fill="none" stroke="currentColor" stroke-width="1.3"/>` +
    `<circle cx="12" cy="12" r="2.1"/>`,
  ),
  "toy-ammo": () => svg(
    `<path d="M4.5 10.5 h15 v9.5 h-15 Z M4.5 10.5 L8 6 h8 l3.5 4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>` +
    `<path d="M9 6 V3.6 M12 6 V2.8 M15 6 V3.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>`,
  ),
  "toy-topple": () => svg(
    `<rect x="9" y="2.5" width="6.5" height="13" rx="1" transform="rotate(15 12.2 12)" fill="none" stroke="currentColor" stroke-width="1.8"/>` +
    `<path d="M5.5 20.5 h13 M12 15 v4.2 M10 18.2 l2 2.4 2 -2.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  "toy-gate": () => svg(
    `<path d="M4.5 4 v16 M19.5 4 v16 M4.5 8.5 h15 M4.5 15.5 h15" fill="none" stroke="currentColor" stroke-width="1.8"/>` +
    `<circle cx="17" cy="18.8" r="2.7" fill="none" stroke="currentColor" stroke-width="1.6"/>`,
  ),
  "toy-sluice": () => svg(
    `<circle cx="7.5" cy="12" r="5.2" fill="none" stroke="currentColor" stroke-width="1.8"/>` +
    `<path d="M7.5 7.2 v9.6 M3.3 12 h8.4" fill="none" stroke="currentColor" stroke-width="1.3"/>` +
    `<path d="M14.5 8.5 h5.5 v8 h-5.5 Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`,
  ),
  "toy-bridge": () => svg(
    `<path d="M3 17.5 Q12 5.5 21 17.5" fill="none" stroke="currentColor" stroke-width="2.1"/>` +
    `<path d="M3 17.5 v3.5 M21 17.5 v3.5" fill="none" stroke="currentColor" stroke-width="1.8"/>` +
    `<path d="M7.5 14.6 v3 M12 11.9 v5.4 M16.5 14.6 v3" fill="none" stroke="currentColor" stroke-width="1.3"/>`,
  ),
  "toy-gun": () => svg(
    `<path d="M6 20.5 h12 l-1.6 -5.5 h-8.8 Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>` +
    `<path d="M12 15 V8 M12 8 L18.6 5.2" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>` +
    `<circle cx="12" cy="15" r="2.3"/>`,
  ),
  "mech-awning": () => svg(
    `<path d="M4 5.5 Q12 0.5 20 5.5 L20 8.5 L4 8.5 Z" fill="currentColor"/>` +
    `<path d="M5.5 8.5 V20 M9 8.5 V20 M12 8.5 V20 M15 8.5 V20 M18.5 8.5 V20" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.6"/>` +
    `<path d="M4 8.5 h16" fill="none" stroke="currentColor" stroke-width="1.6"/>`,
  ),
  "mech-sandstorm": () => svg(
    `<path d="M3 8 h8.5 a3 3 0 1 0 -3 -3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>` +
    `<path d="M4 13.5 h12.5 a3.4 3.4 0 1 1 -3.4 3.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" opacity="0.75"/>` +
    `<path d="M4 19 h6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" opacity="0.5"/>`,
  ),
  "mech-pipeline": () => svg(
    `<path d="M12 1.6 C14.2 5.8 16.6 7.8 16.6 11.2 a4.6 4.6 0 0 1 -9.2 0 C7.4 7.8 10 5.8 12 1.6 Z" fill="currentColor"/>` +
    `<path d="M3 14 h18 v5 H3 Z" fill="none" stroke="currentColor" stroke-width="1.9"/>` +
    `<path d="M7 14 v5 M12 14 v5 M17 14 v5" fill="none" stroke="currentColor" stroke-width="1.2"/>`,
  ),
  "mech-current": () => svg(
    `<path d="M3 8 q4.5 -3.2 9 0 t9 0" fill="none" stroke="currentColor" stroke-width="1.9"/>` +
    `<path d="M3 14 q4.5 -3.2 9 0 t9 0" fill="none" stroke="currentColor" stroke-width="1.9" opacity="0.7"/>` +
    `<path d="M14.5 3.6 L19.5 8 L14.5 12.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  "mech-conceal": () => svg(
    `<circle cx="12" cy="9" r="6.2" fill="currentColor"/>` +
    `<path d="M12 15.2 V21 M12 18.2 l-4.2 -2.4 M12 20.4 l4.2 -2.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  ),
  "mech-turntable": () => svg(
    `<path d="M12 3.6 a8.4 8.4 0 1 1 -8.2 6.4" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>` +
    `<path d="M3.4 8.8 L4 13.4 L8 9.9 Z" fill="currentColor"/>` +
    `<circle cx="12" cy="12" r="2.6" fill="currentColor"/>`,
  ),
  "mech-crucible": () => svg(
    `<path d="M6.5 9 L10 20.5 h4 L17.5 9" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>` +
    `<path d="M10.6 12.8 h2.8 M10.9 20.5 v2.2 M13.1 20.5 v2.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>` +
    `<path d="M12 3.4 v3.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  ),
  "mech-tide": () => svg(
    `<path d="M3 9 q3 -3.6 6 0 t6 0 t6 0" fill="none" stroke="currentColor" stroke-width="1.9"/>` +
    `<path d="M3 15 q3 -3.6 6 0 t6 0 t6 0" fill="none" stroke="currentColor" stroke-width="1.9" opacity="0.65"/>` +
    `<path d="M17.6 2.6 a5.6 5.6 0 1 0 3.6 10 A7.2 7.2 0 0 1 17.6 2.6 Z" fill="currentColor" opacity="0.9"/>`,
  ),
  "mech-collapse": () => svg(
    `<rect x="3" y="12.5" width="18" height="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/>` +
    `<path d="M7 12.5 V6.5 l4.5 3 -2 3.4 4 2.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>` +
    `<path d="M14.5 9.5 l2 2.4 M16.5 9.5 l-2 2.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>`,
  ),
});

export function pictogram(id) {
  return (PICTURES[id] ?? (() => ""))();
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function subtract(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function normalize(v) {
  const length = Math.hypot(v.x, v.y, v.z);
  if (!(length > 0)) return null;
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function projectWorld(view, point, viewport) {
  if (!view || !point || !viewport) return null;
  if (!isFiniteNumber(view.tanX) || !isFiniteNumber(view.tanY)) return null;
  if (!(viewport.width > 0) || !(viewport.height > 0)) return null;
  const target = view.target;
  const position = view.position;
  if (!target || !position) return null;
  const forward = normalize(subtract(target, position));
  if (!forward) return null;
  const right = normalize(cross(forward, { x: 0, y: 1, z: 0 }));
  if (!right) return null;
  const up = cross(right, forward);
  const rel = subtract(point, position);
  const depth = dot(rel, forward);
  if (!(depth > (view.near ?? 0.1))) return null;
  const ndcX = dot(rel, right) / (depth * view.tanX);
  const ndcY = dot(rel, up) / (depth * view.tanY);
  return {
    x: ((ndcX + 1) * viewport.width) / 2,
    y: ((1 - ndcY) * viewport.height) / 2,
    depth,
    ndcX,
    ndcY,
  };
}

function rectAt(center, size) {
  return {
    x: center.x - size.w / 2,
    y: center.y - size.h / 2,
    w: size.w,
    h: size.h,
  };
}

function inflate(rect, margin) {
  return { x: rect.x - margin, y: rect.y - margin, w: rect.w + margin * 2, h: rect.h + margin * 2 };
}

function intersectionArea(a, b) {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  if (right <= left || bottom <= top) return 0;
  return (right - left) * (bottom - top);
}

function clampCenter(center, size, viewport, insets) {
  const left = insets.left + MARGIN + size.w / 2;
  const right = viewport.width - insets.right - MARGIN - size.w / 2;
  const top = insets.top + MARGIN + size.h / 2;
  const bottom = viewport.height - insets.bottom - MARGIN - size.h / 2;
  const x = right >= left ? Math.min(right, Math.max(left, center.x)) : viewport.width / 2;
  const y = bottom >= top ? Math.min(bottom, Math.max(top, center.y)) : viewport.height / 2;
  return { x, y };
}

export function placeHint({ preferred, size, viewport, insets = {}, obstacles = [], edgeFirst = false }) {
  if (!viewport || !(viewport.width > 0) || !(viewport.height > 0)) return null;
  const bounds = {
    top: insets.top ?? 0,
    right: insets.right ?? 0,
    bottom: insets.bottom ?? 0,
    left: insets.left ?? 0,
  };
  const inside = [];
  const rings = [0, 44, 88, 140];
  const directions = [
    [0, 0], [0, -1], [1, 0], [0, 1], [-1, 0],
    [1, -1], [-1, -1], [1, 1], [-1, 1],
  ];
  for (const radius of rings) {
    for (const [dx, dy] of directions) {
      inside.push({ x: preferred.x + dx * radius, y: preferred.y + dy * radius });
    }
  }
  const edges = [];
  const scrollX = viewport.width - bounds.right - bounds.left - MARGIN * 2 - size.w;
  const scrollY = viewport.height - bounds.bottom - bounds.top - MARGIN * 2 - size.h;
  for (const fx of [0.1, 0.5, 0.9]) {
    edges.push({ x: bounds.left + MARGIN + size.w / 2 + scrollX * fx, y: bounds.top + MARGIN + size.h / 2 });
    edges.push({ x: bounds.left + MARGIN + size.w / 2 + scrollX * fx, y: viewport.height - bounds.bottom - MARGIN - size.h / 2 });
  }
  for (const fy of [0.25, 0.5, 0.75]) {
    edges.push({ x: bounds.left + MARGIN + size.w / 2, y: bounds.top + MARGIN + size.h / 2 + scrollY * fy });
    edges.push({ x: viewport.width - bounds.right - MARGIN - size.w / 2, y: bounds.top + MARGIN + size.h / 2 + scrollY * fy });
  }
  edges.sort((a, b) => Math.hypot(a.x - preferred.x, a.y - preferred.y) - Math.hypot(b.x - preferred.x, b.y - preferred.y));
  const candidates = edgeFirst ? [...edges, ...inside] : [...inside, ...edges];
  let best = null;
  for (const candidate of candidates) {
    const center = clampCenter(candidate, size, viewport, bounds);
    const rect = rectAt(center, size);
    let overlap = 0;
    for (const obstacle of obstacles) overlap += intersectionArea(rect, inflate(obstacle, 6));
    const score = overlap * 1000 + Math.hypot(center.x - preferred.x, center.y - preferred.y);
    if (best === null || score < best.score) best = { center, rect, score, overlap };
    if (overlap === 0) break;
  }
  return best ? { ...best.center, rect: best.rect, overlap: best.overlap } : null;
}

export function hintForEvent(event, level = null) {
  if (!event || typeof event !== "object") return null;
  switch (event.type) {
    case "wall-hit":
      if (level !== 1 || event.element !== "steel" || event.source !== "player") return null;
      return { id: "steel", anchor: { kind: "world", x: event.x, y: event.y } };
    case "eagle-threatened":
      if (level !== 1) return null;
      return { id: "base", anchor: { kind: "eagle" } };
    case "bonus-spawned":
      if (level !== 1) return null;
      return { id: "pickup", anchor: { kind: "bonus", id: event.id, x: event.x, y: event.y } };
    case "special-windup-started":
      if (event.kind === "mortar") {
        return {
          id: "mortar",
          anchor: { kind: "world", x: event.aim?.x ?? event.x, y: event.aim?.y ?? event.y },
        };
      }
      if (event.kind === "rail") return { id: "rail", anchor: { kind: "world", x: event.x, y: event.y } };
      return null;
    case "enemy-spawned":
      if (event.variant !== "bulwark") return null;
      return { id: "bulwark", anchor: { kind: "world", x: event.x ?? 0, y: event.y ?? 0 } };
    case "bonus-effect-applied":
      if (event.effect !== "ability-charge" || event.full === true) return null;
      return { id: "ability", anchor: { kind: "ability", ability: event.ability ?? null } };
    case "duel-weak-window-opened":
      return { id: "weak", anchor: { kind: "world", x: event.x, y: event.y } };
    default:
      return null;
  }
}

function readInsets(doc) {
  if (!doc?.createElement || !doc.body?.append) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  const probe = doc.createElement("div");
  probe.style.cssText = INSET_PROBE;
  doc.body.append(probe);
  let style = null;
  try {
    style = globalThis.getComputedStyle?.(probe) ?? null;
  } catch {
    style = null;
  }
  probe.remove?.();
  const px = (value) => {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  if (!style) return { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    top: px(style.paddingTop),
    right: px(style.paddingRight),
    bottom: px(style.paddingBottom),
    left: px(style.paddingLeft),
  };
}

function elementRect(element) {
  if (!element?.getBoundingClientRect) return null;
  const rect = element.getBoundingClientRect();
  if (!(rect.width > 0) || !(rect.height > 0)) return null;
  return { x: rect.left, y: rect.top, w: rect.width, h: rect.height };
}

function centerOf(rect) {
  return rect ? { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2, rect } : null;
}

export function defaultMeasure(doc, insets = null) {
  const obstacles = [];
  for (const selector of [".hud-band", ".hud-abilities", ".hud-buffs", "#pad", "#fire", "#special button"]) {
    for (const element of doc?.querySelectorAll?.(selector) ?? []) {
      const rect = elementRect(element);
      if (rect) obstacles.push(rect);
    }
  }
  return {
    insets: insets ?? readInsets(doc),
    obstacles,
    controls: {
      pad: elementRect(doc?.getElementById?.("pad")),
      fire: elementRect(doc?.getElementById?.("fire")),
    },
  };
}

export function pointerKind(query = null) {
  try {
    return query?.("(pointer: coarse)")?.matches === true ? "touch" : "fine";
  } catch {
    return "fine";
  }
}

function buildKeys(doc) {
  const cluster = doc.createElement("div");
  cluster.className = "teaching-keygrid";
  const caps = ["↑", "←", "↓", "→", "W", "A", "S", "D"];
  for (const glyph of caps) {
    const key = doc.createElement("span");
    key.className = "teaching-key";
    key.textContent = glyph;
    cluster.append(key);
  }
  return cluster;
}

function buildElement(doc, id, form) {
  const kind = KIND[id]?.[form === "touch" ? "touch" : "fine"] ?? "chip";
  const element = doc.createElement("div");
  element.className = `teaching-hint teaching-${kind}`;
  element.dataset.hint = id;
  element.dataset.form = form;
  element.setAttribute("aria-hidden", "true");
  if (kind === "thumb") {
    const dotElement = doc.createElement("span");
    dotElement.className = "teaching-thumb-dot";
    element.append(dotElement);
  } else if (kind === "keys") {
    element.append(buildKeys(doc));
  } else if (kind === "keycap") {
    const key = doc.createElement("span");
    key.className = "teaching-key teaching-key-space";
    key.textContent = "空格";
    element.append(key);
  } else {
    const art = doc.createElement("span");
    art.className = "teaching-art";
    art.innerHTML = pictogram(id);
    element.append(art);
  }
  const label = doc.createElement("span");
  label.className = "teaching-text";
  label.textContent = HINT_LABELS[id];
  element.append(label);
  return { element, kind };
}

export function createTeaching(options = {}) {
  const doc = options.doc ?? globalThis.document;
  const root = options.root ?? doc?.getElementById?.("teaching");
  if (!root) throw new Error("createTeaching needs a root element");
  const records = options.records ?? null;
  const insets = readInsets(doc);
  const measure = options.measure ?? (() => defaultMeasure(doc, insets));
  const pointer = options.pointer ?? (() => pointerKind(options.query ?? globalThis.matchMedia?.bind(globalThis)));
  const groundTop = options.groundTop ?? 0;

  const active = new Map();
  const marked = new Set();
  let level = null;
  let slice = null;
  let lastX = null;
  let lastY = null;
  let moved = 0;
  let fired = false;

  function hasSeen(id) {
    if (marked.has(id)) return true;
    return records?.seen?.(id) === true;
  }

  function noteSeen(id) {
    marked.add(id);
    records?.markSeen?.(id);
  }

  function applyPulse(element) {
    if (!element?.classList) return;
    element.classList.add("is-teaching");
  }

  function releasePulse(element) {
    if (!element) return;
    element.classList.remove("is-teaching");
  }

  function visibleElement(selector) {
    if (!doc?.querySelectorAll) return null;
    for (const element of doc.querySelectorAll(selector)) {
      if (elementRect(element)) return element;
    }
    return null;
  }

  function abilityElement(ability) {
    const action = ABILITY_ACTIONS[ability];
    if (!action) return null;
    return visibleElement(`#special [data-action="${action}"], .hud-ability[data-ability="${ability}"]`);
  }

  function end(id) {
    const hint = active.get(id);
    if (!hint) return false;
    active.delete(id);
    releasePulse(hint.pulse);
    hint.element.remove?.();
    return true;
  }

  function clear() {
    for (const id of [...active.keys()]) end(id);
    slice = null;
    level = null;
    lastX = null;
    lastY = null;
    moved = 0;
    fired = false;
  }

  function show(id, anchor = { kind: "world", x: 0, y: 0 }) {
    if (!HINT_LABELS[id] || hasSeen(id)) return false;
    if (active.has(id)) return false;
    noteSeen(id);
    const form = pointer();
    const { element, kind } = buildElement(doc, id, form);
    const pulse = id === "fire" || id === "ability"
      ? (id === "fire" ? doc?.getElementById?.("fire") : abilityElement(anchor.ability))
      : id === "base" ? doc?.querySelector?.(".hud-eagle") : null;
    applyPulse(pulse);
    root.append(element);
    const hint = {
      id,
      form,
      kind,
      anchor,
      element,
      pulse,
      remaining: TEACHING_SECONDS,
      placed: null,
    };
    active.set(id, hint);
    return true;
  }

  function worldPoint(anchor, state) {
    if (anchor.kind === "eagle") {
      const wall = eagleWall(state);
      return wall ? { x: wall.x, y: groundTop + 0.8, z: wall.y } : null;
    }
    if (anchor.kind === "bonus") {
      const bonus = state.bonuses?.find((entry) => entry.id === anchor.id) ?? anchor;
      if (!isFiniteNumber(bonus.x) || !isFiniteNumber(bonus.y)) return null;
      return { x: bonus.x, y: groundTop + 1.1, z: bonus.y };
    }
    if (anchor.kind === "world") {
      if (!isFiniteNumber(anchor.x) || !isFiniteNumber(anchor.y)) return null;
      return { x: anchor.x, y: groundTop + 0.6, z: anchor.y };
    }
    return null;
  }

  function eagleWall(state) {
    if (!state?.stage?.walls) return null;
    for (const wall of state.stage.walls.values()) {
      if (wall.element === "eagle" && wall.alive !== false) return wall;
    }
    return null;
  }

  function playerPoint(state) {
    if (!state?.player || state.player.active === false) return null;
    return { x: state.player.x, y: groundTop + 0.6, z: state.player.y };
  }

  function sameRect(a, b) {
    return a !== null && b !== null && a !== undefined && b !== undefined
      && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1
      && Math.abs(a.w - b.w) < 1 && Math.abs(a.h - b.h) < 1;
  }

  function obstacles(ctx, hint) {
    const measured = ctx.measured ?? measure();
    const self = hint.kind === "thumb" ? measured.controls?.pad : hint.kind === "tap" ? measured.controls?.fire : null;
    const list = (measured.obstacles ?? []).filter((rect) => !(self && sameRect(rect, self)));
    const viewport = ctx.viewport;
    const view = ctx.view;
    const state = ctx.slice;
    const player = playerPoint(state);
    const projectedPlayer = player ? projectWorld(view, player, viewport) : null;
    if (projectedPlayer) list.push(rectAt(projectedPlayer, { w: 64, h: 64 }));
    const eagle = eagleWall(state);
    const projectedEagle = eagle ? projectWorld(view, { x: eagle.x, y: groundTop + 0.8, z: eagle.y }, viewport) : null;
    if (projectedEagle) list.push(rectAt(projectedEagle, { w: 76, h: 76 }));
    const telegraph = ctx.telegraphs;
    if (telegraph?.position) {
      const projected = projectWorld(view, { x: telegraph.position.x, y: groundTop + 0.4, z: telegraph.position.y }, viewport);
      if (projected) list.push(rectAt(projected, { w: 84, h: 84 }));
    }
    for (const [id, other] of active) {
      if (id === hint.id || !other.placed) continue;
      list.push(other.placed);
    }
    return { list, measured };
  }

  function edgePoint(point, viewport, insets, size) {
    const top = (insets?.top ?? 0) + MARGIN + size.h / 2;
    const bottom = viewport.height - (insets?.bottom ?? 0) - MARGIN - size.h / 2;
    const left = (insets?.left ?? 0) + MARGIN + size.w / 2;
    const right = viewport.width - (insets?.right ?? 0) - MARGIN - size.w / 2;
    const gap = Math.min(point.y - top, bottom - point.y, point.x - left, right - point.x);
    if (gap === point.y - top) return { x: Math.min(right, Math.max(left, point.x)), y: top };
    if (gap === bottom - point.y) return { x: Math.min(right, Math.max(left, point.x)), y: bottom };
    if (gap === point.x - left) return { x: left, y: Math.min(bottom, Math.max(top, point.y)) };
    return { x: right, y: Math.min(bottom, Math.max(top, point.y)) };
  }

  function preferredPoint(hint, ctx, measured) {
    const viewport = ctx.viewport;
    const view = ctx.view;
    const state = ctx.slice;
    const size = SIZE[hint.kind] ?? SIZE.chip;
    if (hint.id === "move" || hint.id === "fire") {
      if (hint.form === "touch") {
        const control = hint.id === "move" ? measured.controls?.pad : measured.controls?.fire;
        const center = centerOf(control);
        if (center) return { x: center.x, y: center.y };
        return hint.id === "move"
          ? { x: 90, y: viewport.height - 90 }
          : { x: viewport.width - 90, y: viewport.height - 90 };
      }
      if (hint.id === "move") return { x: 118, y: viewport.height - 96 };
      return { x: viewport.width / 2, y: viewport.height - 72 };
    }
    if (hint.id === "base") {
      const eagle = eagleWall(state);
      const projected = eagle ? projectWorld(view, { x: eagle.x, y: groundTop + 0.8, z: eagle.y }, viewport) : null;
      if (!projected) return { x: viewport.width / 2, y: 96 };
      const nearLeft = projected.x < viewport.width / 2;
      return { x: projected.x + (nearLeft ? -64 : 64), y: projected.y - 12 };
    }
    let projected = null;
    if (hint.anchor.kind === "ability") {
      const center = centerOf(elementRect(abilityElement(hint.anchor.ability)));
      projected = center ?? null;
    } else {
      const point = worldPoint(hint.anchor, state);
      projected = point ? projectWorld(view, point, viewport) : null;
    }
    if (!projected) return { x: viewport.width / 2, y: viewport.height / 2 };
    if (hint.kind === "chip") return edgePoint(projected, viewport, measured.insets, size);
    if (hint.id === "steel") return { x: projected.x, y: projected.y - 46 };
    if (hint.id === "pickup") return { x: projected.x, y: projected.y - 54 };
    return { x: projected.x, y: projected.y };
  }

  function place(hint, ctx) {
    const size = SIZE[hint.kind] ?? SIZE.chip;
    const measured = ctx.measured ?? measure();
    const { list } = obstacles({ ...ctx, measured }, hint);
    const preferred = preferredPoint(hint, ctx, measured);
    if (!preferred) return;
    const placement = placeHint({
      preferred,
      size,
      viewport: ctx.viewport,
      insets: measured.insets ?? {},
      obstacles: list,
      edgeFirst: hint.kind === "chip",
    });
    if (!placement) return;
    hint.placed = { x: placement.x - size.w / 2, y: placement.y - size.h / 2, w: size.w, h: size.h };
    hint.element.style.left = `${Math.round(placement.x)}px`;
    hint.element.style.top = `${Math.round(placement.y)}px`;
    if (hint.id === "base") {
      const eagle = eagleWall(ctx.slice);
      const projected = eagle ? projectWorld(ctx.view, { x: eagle.x, y: groundTop + 0.8, z: eagle.y }, ctx.viewport) : null;
      if (projected) {
        const angle = (Math.atan2(projected.y - placement.y, projected.x - placement.x) * 180) / Math.PI;
        hint.element.style.setProperty("--point", `${Math.round(angle)}deg`);
      }
    }
  }

  function bind(next = null) {
    clear();
    if (!next || !next.slice) return;
    level = next.level ?? next.slice.level ?? null;
    slice = next.slice;
    lastX = next.slice.player?.x ?? null;
    lastY = next.slice.player?.y ?? null;
    if (level === 1 && !hasSeen("move")) show("move", { kind: "control" });
  }

  function update(dt, ctx = {}) {
    if (!ctx.playing || !ctx.slice) {
      if (active.size > 0) clear();
      return;
    }
    if (ctx.paused) return;
    slice = ctx.slice;
    if (ctx.level !== undefined && ctx.level !== null && ctx.level !== level) {
      level = ctx.level;
      moved = 0;
    }
    const step = Math.max(0, dt);
    for (const hint of [...active.values()]) {
      hint.remaining -= step;
      if (hint.remaining <= 0) end(hint.id);
    }
    const player = slice.player;
    if (player) {
      if (lastX === null || lastY === null) {
        lastX = player.x;
        lastY = player.y;
      } else {
        const delta = Math.hypot(player.x - lastX, player.y - lastY);
        if (delta < GRID.cellSize) moved += delta;
        lastX = player.x;
        lastY = player.y;
      }
    }
    if (active.has("move") && moved >= MOVE_DISTANCE) end("move");
    for (const event of ctx.events ?? []) {
      if (event.type === "shot-fired" && event.source === "player") {
        fired = true;
        end("fire");
      }
      const hit = hintForEvent(event, level);
      if (hit) show(hit.id, hit.anchor);
    }
    if (level === 1 && !fired && !hasSeen("fire") && !active.has("fire") && !active.has("move")) {
      if ((slice.enemies ?? []).some((enemy) => enemy.alive !== false)) {
        show("fire", { kind: "control" });
      }
    }
    if (active.size === 0) return;
    const measured = measure();
    for (const hint of active.values()) place(hint, { ...ctx, measured });
  }

  function snapshot() {
    return {
      level,
      active: [...active.values()].map((hint) => ({
        id: hint.id,
        form: hint.form,
        kind: hint.kind,
        remaining: Math.max(0, hint.remaining),
        rect: hint.placed ? { ...hint.placed } : null,
      })),
    };
  }

  return {
    bind,
    update,
    snapshot,
    end,
    clear,
  };
}
