export const STORY_SWITCHES = Object.freeze({
  title: "剧情",
  words: Object.freeze({ true: "开", soft: "轻", false: "关", zh: "中文", en: "English" }),
  items: Object.freeze([
    Object.freeze({ key: "dialogue", name: "剧情对白", short: "对白", states: Object.freeze([true, false]) }),
    Object.freeze({ key: "voice", name: "配音", short: "配音", states: Object.freeze([true, "soft", false]) }),
    Object.freeze({ key: "language", name: "语言", short: "语言", states: Object.freeze(["zh", "en"]) }),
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
  const paints = STORY_SWITCHES.items.map(({ key, name, short, states }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "quality-row-option";
    button.dataset.control = `story-${key}`;
    const paint = () => {
      const word = STORY_SWITCHES.words[read(key)];
      button.textContent = `${short} ${word}`;
      button.setAttribute("aria-label", `${name} ${word}`);
      button.dataset.selected = String(read(key) !== false);
    };
    button.addEventListener("click", (event) => {
      event?.stopPropagation?.();
      onChange(key, states[(states.indexOf(read(key)) + 1) % states.length]);
      paint();
    });
    row.append(button);
    return paint;
  });
  for (const paint of paints) paint();
  return row;
}
