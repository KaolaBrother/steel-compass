import { iconSvg } from "./icons.mjs";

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
