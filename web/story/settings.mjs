export const STORY_SWITCHES = Object.freeze({
  title: "剧情",
  on: "开",
  off: "关",
  items: Object.freeze([
    Object.freeze({ key: "dialogue", name: "剧情对白", short: "对白" }),
    Object.freeze({ key: "voice", name: "配音", short: "配音" }),
  ]),
});

export function createStorySwitches(document, { read, onChange }) {
  const row = document.createElement("div");
  row.className = "quality-row story-switches";
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", STORY_SWITCHES.title);
  const label = document.createElement("span");
  label.className = "quality-row-label";
  label.textContent = STORY_SWITCHES.title;
  row.append(label);
  const paints = STORY_SWITCHES.items.map(({ key, name, short }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "quality-row-option";
    button.dataset.control = `story-${key}`;
    button.setAttribute("role", "switch");
    button.setAttribute("aria-label", name);
    const paint = () => {
      const on = read(key);
      button.textContent = `${short} ${on ? STORY_SWITCHES.on : STORY_SWITCHES.off}`;
      button.setAttribute("aria-checked", String(on));
      button.dataset.selected = String(on);
    };
    button.addEventListener("click", (event) => {
      event?.stopPropagation?.();
      onChange(key, !read(key));
      paint();
    });
    row.append(button);
    return paint;
  });
  for (const paint of paints) paint();
  return row;
}
