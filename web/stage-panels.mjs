import { iconSvg } from "./icons.mjs";

const CONTROL_HINTS = Object.freeze({
  touch: Object.freeze([
    { inputs: [{ icon: "joystick" }], action: "tank" },
    { inputs: [{ button: "shell" }], action: "shell" },
    { inputs: [{ button: "missile" }], action: "missile" },
    { inputs: [{ button: "bomber" }], action: "bomber" },
  ]),
  keyboard: Object.freeze([
    { inputs: [{ key: "W" }, { key: "A" }, { key: "S" }, { key: "D" }], action: "tank" },
    { inputs: [{ key: "Space" }], action: "shell" },
    { inputs: [{ key: "M" }], action: "missile" },
    { inputs: [{ key: "N" }], action: "bomber" },
    { inputs: [{ key: "Esc" }], action: "pause" },
  ]),
  gamepad: Object.freeze([
    { inputs: [{ icon: "dpad" }], action: "tank" },
    { inputs: [{ key: "A" }], action: "shell" },
    { inputs: [{ key: "Start" }], action: "pause" },
  ]),
});

function node(parent, className, tag = "div", text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
}

function icon(parent, name, size = 24, className = "stage-icon") {
  const element = node(parent, className, "span");
  element.innerHTML = iconSvg(name, size);
  element.setAttribute("aria-hidden", "true");
  return element;
}

export function createIntroCard(root, { labels }) {
  const overlay = node(root, "intro-card", "section");
  overlay.hidden = true;
  overlay.setAttribute("role", "status");
  const band = node(overlay, "intro-band");

  function show(model) {
    band.textContent = "";
    const heading = node(band, "intro-heading");
    icon(heading, model.hour, 32, "stage-icon intro-hour");
    node(heading, "intro-title", "h2", model.title);
    const roster = node(band, "intro-roster", "ul");
    for (const unit of model.roster) {
      const item = node(roster, "intro-unit", "li");
      item.dataset.boss = String(unit.boss);
      item.setAttribute("aria-label", `${unit.name} ×${unit.count}`);
      icon(item, unit.icon, 36, "stage-icon intro-enemy");
      node(item, "intro-count", "span", `×${unit.count}`);
      if (unit.isNew) {
        node(item, "intro-new", "span", labels.newType);
        icon(item, unit.does, 20, "stage-icon intro-does");
      }
    }
    const goal = node(band, "intro-goal");
    icon(goal, "eagle", 28);
    node(goal, "intro-goal-text", "span", labels.defendBase);
    overlay.hidden = false;
  }

  return {
    show,
    hide() {
      overlay.hidden = true;
    },
  };
}

export function createTallyView(host, { labels }) {
  const stars = node(host, "tally-stars");
  stars.setAttribute("role", "img");
  const starSlots = [0, 1, 2].map(() => icon(stars, "star", 40, "stage-icon tally-star"));
  const list = node(host, "tally-rows", "ul");
  const totalRow = node(host, "tally-total");
  node(totalRow, "tally-label", "span", labels.stageScore);
  const scoreBadge = node(totalRow, "tally-badge", "span", labels.newBest);
  const total = node(totalRow, "tally-value", "span");
  const runScore = node(host, "tally-run", "p");
  let rows = [];
  let model = null;

  function show(next) {
    model = next;
    list.textContent = "";
    rows = model.rows.map((row) => {
      const item = node(list, "tally-row", "li");
      item.dataset.row = row.key;
      icon(item, row.icon, 22);
      node(item, "tally-label", "span", row.label);
      const count = node(item, "tally-count", "span");
      count.hidden = row.count === null;
      const value = node(item, "tally-value", "span");
      return { item, count, value };
    });
    stars.setAttribute("aria-label", `${labels.stars} ${model.stars}`);
    runScore.textContent = `${labels.runScore} ${model.runScore}`;
  }

  function paint(frame) {
    frame.rows.forEach((row, index) => {
      const { item, count, value } = rows[index];
      item.dataset.shown = String(row.shown);
      if (row.count !== null) count.textContent = `×${row.count}`;
      value.textContent = `+${row.value}`;
    });
    total.textContent = String(frame.total);
    starSlots.forEach((slot, index) => {
      slot.dataset.earned = String(index < frame.stars);
    });
    scoreBadge.hidden = !(frame.done && model.newBestScore);
  }

  scoreBadge.hidden = true;
  return { show, paint };
}

export function createControlHints(parent, { labels }) {
  const host = node(parent, "control-hints", "ul");
  host.setAttribute("aria-label", labels.controls);

  function setDevice(device) {
    host.dataset.device = device;
    host.textContent = "";
    for (const hint of CONTROL_HINTS[device]) {
      const item = node(host, "control-hint", "li");
      const inputs = node(item, "control-inputs", "span");
      for (const input of hint.inputs) {
        if (input.key) node(inputs, "control-key", "kbd", input.key);
        else if (input.button) icon(inputs, input.button, 18, "stage-icon control-button");
        else icon(inputs, input.icon, 26);
      }
      icon(item, "arrow", 14, "stage-icon control-arrow");
      icon(item, hint.action, 22);
    }
  }

  return { setDevice };
}
