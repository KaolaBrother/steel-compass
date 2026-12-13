import { QUALITY_SETTINGS, qualitySetting } from "../quality.mjs";

export const QUALITY_LABELS = Object.freeze({
  title: "画质",
  options: Object.freeze({ auto: "自动", high: "高", medium: "中", low: "低" }),
});

export function createQualityControl(document, { value = QUALITY_SETTINGS[0], onChange = (key) => key } = {}) {
  const row = document.createElement("div");
  row.className = "quality-row";
  row.setAttribute("role", "radiogroup");
  row.setAttribute("aria-label", QUALITY_LABELS.title);
  const label = document.createElement("span");
  label.className = "quality-row-label";
  label.textContent = QUALITY_LABELS.title;
  row.append(label);
  const buttons = new Map();

  function paint(current) {
    const chosen = qualitySetting(current);
    row.dataset.quality = chosen;
    for (const [key, button] of buttons) {
      button.setAttribute("aria-checked", String(key === chosen));
      button.dataset.selected = String(key === chosen);
    }
    return chosen;
  }

  for (const key of QUALITY_SETTINGS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "quality-row-option";
    button.dataset.control = `quality-${key}`;
    button.dataset.quality = key;
    button.setAttribute("role", "radio");
    button.textContent = QUALITY_LABELS.options[key];
    button.addEventListener("click", (event) => {
      event?.stopPropagation?.();
      paint(onChange(key) ?? key);
    });
    row.append(button);
    buttons.set(key, button);
  }
  paint(value);
  return { row, paint };
}
