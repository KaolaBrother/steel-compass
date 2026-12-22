import { cardLevel, cardMax, cardOf } from "../../slice/upgrades.mjs";
import { CARD_ICONS, iconSvg } from "../icons.mjs";

export const PICK_LABELS = Object.freeze({
  title: "战地改装",
  families: Object.freeze({
    firepower: "火力",
    mobility: "机动",
    protection: "防护",
    battlefield: "战场",
  }),
  fresh: "新强化",
  level: (from, to) => `${from}级 → ${to}级`,
  top: "满级",
});

export const PICK_GUARD_MS = 350;

const PAD_DEADZONE = 0.5;
const PAD_CONFIRM = 0;
const PAD_BUTTONS = Object.freeze({ 12: "up", 13: "down", 14: "left", 15: "right" });

function padDirections(pad) {
  const held = { up: false, down: false, left: false, right: false };
  if (!pad) return held;
  for (const [index, direction] of Object.entries(PAD_BUTTONS)) {
    if (pad.buttons?.[index]?.pressed === true) held[direction] = true;
  }
  const [axisX = 0, axisY = 0] = pad.axes ?? [];
  if (axisX < -PAD_DEADZONE) held.left = true;
  if (axisX > PAD_DEADZONE) held.right = true;
  if (axisY < -PAD_DEADZONE) held.up = true;
  if (axisY > PAD_DEADZONE) held.down = true;
  return held;
}

function firstPad() {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return null;
  for (const pad of navigator.getGamepads()) {
    if (pad && pad.connected) return pad;
  }
  return null;
}

export function createPickScreen(parent, { doc = globalThis.document, target = null, now = () => performance.now(), onPick = () => {} } = {}) {
  const el = (tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const root = el("div", "apick");
  root.hidden = true;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  const panel = el("section", "ui-panel apick-panel");
  panel.append(el("h2", "ui-panel-title", PICK_LABELS.title));
  const body = el("div", "ui-panel-body apick-body");
  const list = el("div", "apick-list");
  body.append(list);
  panel.append(body);
  root.append(panel);
  parent.append(root);

  let open = false;
  let focus = 0;
  let options = [];
  let openedAt = 0;
  const held = { up: false, down: false, left: false, right: false, confirm: false };

  function settled() {
    return now() - openedAt >= PICK_GUARD_MS;
  }

  function show(node, visible) {
    if (node.hidden !== !visible) node.hidden = !visible;
  }

  function drawFocus() {
    for (let k = 0; k < options.length; k += 1) {
      options[k].classList.toggle("is-focus", k === focus);
    }
    if (open) options[focus]?.focus?.({ preventScroll: true });
  }

  function offer(cardIds, picked = []) {
    list.textContent = "";
    options = cardIds.slice(0, 3).map((id, index) => {
      const card = cardOf(id) ?? { id, name: id, en: "", text: "", family: "" };
      const button = el("button", "ui-button apick-option");
      button.type = "button";
      button.dataset.pick = String(index);
      button.dataset.family = card.family;
      button.append(el("kbd", "ui-hint", String(index + 1)));
      const icon = el("span", "apick-option-icon");
      icon.innerHTML = iconSvg(CARD_ICONS[id]);
      button.append(icon);
      const label = el("span", "ui-button-label apick-option-label");
      label.append(el("span", "apick-option-name", card.name));
      button.append(label);
      const family = PICK_LABELS.families[card.family];
      if (family) button.append(el("span", "apick-option-family", family));
      const level = cardLevel(picked, id);
      const grade = level === 0 ? PICK_LABELS.fresh : PICK_LABELS.level(level, level + 1);
      const rank = el("span", "apick-option-rank", level > 0 && level + 1 >= cardMax(id) ? `${grade} · ${PICK_LABELS.top}` : grade);
      rank.dataset.repeat = String(level > 0);
      button.append(rank);
      const desc = level > 0 ? card.moreDesc : card.desc ?? card.text;
      if (desc) button.append(el("span", "apick-option-text", desc));
      button.addEventListener("click", () => {
        if (settled()) pick(index);
      });
      list.append(button);
      return button;
    });
    open = options.length > 0;
    openedAt = now();
    held.confirm = true;
    focus = 0;
    show(root, open);
    drawFocus();
    return options.length;
  }

  function hide() {
    if (!open) return;
    open = false;
    show(root, false);
    for (const direction of Object.keys(held)) held[direction] = false;
  }

  function pick(index) {
    if (!open || index < 0 || index >= options.length) return false;
    hide();
    onPick(index);
    return true;
  }

  function navigate(direction) {
    if (!open || options.length === 0) return null;
    if (direction === "home") focus = 0;
    else if (direction === "end") focus = options.length - 1;
    else if (direction === "down" || direction === "right") focus = (focus + 1) % options.length;
    else if (direction === "up" || direction === "left") focus = (focus - 1 + options.length) % options.length;
    else return null;
    drawFocus();
    return options[focus];
  }

  function confirm() {
    return open && settled() ? pick(focus) : false;
  }

  function key(event) {
    if (!open) return false;
    const code = event.code ?? "";
    if (/^(Digit|Numpad)[123]$/.test(code) || event.key === "1" || event.key === "2" || event.key === "3") {
      const digit = code.startsWith("Numpad") || code.startsWith("Digit") ? Number(code.slice(-1)) : Number(event.key);
      return pick(digit - 1);
    }
    const direction = { ArrowUp: "up", ArrowLeft: "left", ArrowDown: "down", ArrowRight: "right", Home: "home", End: "end" }[event.key ?? code];
    if (direction) return navigate(direction) !== null;
    if (event.key === "Enter" || event.key === " " || code === "Enter" || code === "Space") {
      if (event.repeat !== true) confirm();
      return true;
    }
    return false;
  }

  function poll(pad = firstPad()) {
    if (!open) {
      for (const direction of Object.keys(held)) held[direction] = false;
      return;
    }
    const directions = padDirections(pad);
    for (const direction of Object.values(PAD_BUTTONS)) {
      if (directions[direction] && !held[direction]) navigate(direction);
      held[direction] = directions[direction];
    }
    const confirmHeld = pad?.buttons?.[PAD_CONFIRM]?.pressed === true;
    if (confirmHeld && !held.confirm) confirm();
    held.confirm = confirmHeld;
  }

  target?.addEventListener?.("keydown", (event) => {
    if (key(event)) event.preventDefault?.();
  });

  return {
    root,
    offer,
    hide,
    pick,
    navigate,
    confirm,
    key,
    poll,
    state() {
      return { open, focus, count: options.length, cards: options.map((button) => Number(button.dataset.pick)) };
    },
  };
}
