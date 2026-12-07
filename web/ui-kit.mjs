import { iconSvg } from "./icons.mjs";

export const BOSS_NAMES = Object.freeze({
  "Bridge Guard": "桥头守卫",
  "Missile Marshal": "导弹元帅",
  "Citadel Crown": "城堡王冠",
});

export function bossName(name) {
  return BOSS_NAMES[name] ?? name;
}

export function createUiKit() {
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const icon = (name, size = 20) => {
    const node = el("span", "ui-icon");
    node.innerHTML = iconSvg(name, size);
    return node;
  };

  function button({ label = "", variant = "secondary", icon: iconName, hint, onPress } = {}) {
    const node = el("button", `ui-button ui-button-${variant}`);
    node.type = "button";
    if (iconName) {
      const iconNode = icon(iconName, 18);
      iconNode.classList.add("ui-button-icon");
      node.append(iconNode);
    }
    const text = el("span", "ui-button-label", label);
    node.append(text);
    if (hint) node.append(el("kbd", "ui-hint", hint));
    if (onPress) node.addEventListener("click", onPress);
    return {
      el: node,
      update(next = {}) {
        if (next.label !== undefined) text.textContent = next.label;
        if (next.pressed !== undefined) node.classList.toggle("is-pressed", next.pressed);
        if (next.disabled !== undefined) node.disabled = next.disabled;
      },
    };
  }

  function panel({ title } = {}) {
    const node = el("section", "ui-panel");
    if (title) node.append(el("h2", "ui-panel-title", title));
    const body = el("div", "ui-panel-body");
    node.append(body);
    return { el: node, body };
  }

  function statChip({ icon: iconName, value = "" } = {}) {
    const node = el("span", "ui-chip");
    if (iconName) {
      const iconNode = icon(iconName, 20);
      iconNode.classList.add("ui-chip-icon");
      node.append(iconNode);
    }
    const number = el("span", "ui-chip-value ui-num", value);
    node.append(number);
    return {
      el: node,
      update(next = {}) {
        if (next.value !== undefined) number.textContent = next.value;
      },
    };
  }

  function pipRow({ total = 0, filled = 0, tone = "player" } = {}) {
    const node = el("span", "ui-pips");
    const draw = (count, lit) => {
      node.textContent = "";
      for (let i = 0; i < count; i += 1) {
        const pip = el("span", `ui-pip${tone === "alert" ? " is-alert" : ""}`);
        if (i < lit) pip.classList.add("is-filled");
        node.append(pip);
      }
    };
    draw(total, filled);
    return {
      el: node,
      update(next = {}) {
        draw(next.total ?? total, next.filled ?? filled);
        total = next.total ?? total;
        filled = next.filled ?? filled;
      },
    };
  }

  function progressBar({ value = 0, tone = "player" } = {}) {
    const node = el("div", `ui-progress${tone === "alert" ? " is-alert" : ""}`);
    const fill = el("div", "ui-progress-fill");
    node.append(fill);
    const apply = (v) => {
      const clamped = Math.min(1, Math.max(0, v));
      fill.style.width = `${clamped * 100}%`;
    };
    apply(value);
    return {
      el: node,
      update(next = {}) {
        apply(next.value ?? value);
        value = next.value ?? value;
      },
    };
  }

  function callout({ text = "", tone = "info", icon: iconName } = {}) {
    const node = el("div", `ui-callout ui-callout-${tone}`);
    const defaultIcon = { info: "star", alert: "missile", support: "heart" }[tone];
    const iconNode = icon(iconName ?? defaultIcon ?? "star", 20);
    iconNode.classList.add("ui-callout-icon");
    const body = el("span", "ui-callout-text", text);
    node.append(iconNode, body);
    return {
      el: node,
      update(next = {}) {
        if (next.text !== undefined) body.textContent = next.text;
      },
    };
  }

  function modal({ title = "", message = "", actions = [] } = {}) {
    const node = el("div", "ui-modal");
    const titleNode = el("h2", "ui-modal-title", title);
    const messageNode = el("p", "ui-modal-message", message);
    const actionRow = el("div", "ui-modal-actions");
    for (const action of actions) actionRow.append(button(action).el);
    node.append(titleNode, messageNode, actionRow);
    return {
      el: node,
      update(next = {}) {
        if (next.title !== undefined) titleNode.textContent = next.title;
        if (next.message !== undefined) messageNode.textContent = next.message;
      },
    };
  }

  return { button, panel, statChip, pipRow, progressBar, callout, modal, el };
}
