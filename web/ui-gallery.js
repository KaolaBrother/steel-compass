import { BOSS_NAMES, bossName, createUiKit } from "./ui-kit.mjs";
import { ICON_NAMES, PICKUP_ICONS, iconSvg } from "./icons.mjs";
import { PICKUPS } from "/slice/encounters.mjs";

const kit = createUiKit();
const root = document.createElement("main");
root.className = "ui-root";
document.body.append(root);

const node = (tag, className, text) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
};

const section = (title, note) => {
  const element = node("section", "g-section");
  const heading = node("h2", "g-h", title);
  if (note) heading.append(node("small", "", note));
  element.append(heading);
  root.append(element);
  return element;
};

root.append(node("h1", "g-title", "界面语言画廊"));
root.append(node("p", "g-sub", "标记、字体、组件与图标的唯一来源 — 所有界面由同一套令牌驱动。"));

{
  const colours = [
    ["ink", "墨色"],
    ["panel", "面板"],
    ["paper", "纸色"],
    ["player", "玩家金"],
    ["alert", "警示红"],
    ["support", "支援青"],
    ["steel", "钢铁灰"],
    ["plate-top", "金属板·上"],
    ["plate-bottom", "金属板·下"],
    ["plate-line", "描边"],
    ["focus", "聚焦环"],
  ];
  const wrap = node("div", "g-swatches");
  for (const [token, label] of colours) {
    const card = node("div", "g-swatch");
    const value = getComputedStyle(document.documentElement).getPropertyValue(`--ui-${token}`).trim();
    const chip = node("div", "g-swatch-color");
    chip.style.background = `var(--ui-${token})`;
    card.append(chip, Object.assign(node("div", "g-swatch-name"), { innerHTML: `<b>${label}</b>--ui-${token}<br>${value}` }));
    wrap.append(card);
  }
  section("色彩").append(wrap);
}

{
  const sizes = [["xs", 12], ["sm", 14], ["md", 16], ["lg", 20], ["xl", 28], ["xxl", 44]];
  const wrap = section("字体", "系统圆体栈 · 数字用等宽表格数字");
  for (const [token, size] of sizes) {
    const row = node("div", "g-type-row");
    row.append(node("span", "g-type-tag", `--ui-text-${token} ${size}`));
    const sample = node("span", "", "3D坦克大战 第9关 0123456789");
    sample.style.fontSize = `var(--ui-text-${token})`;
    row.append(sample);
    wrap.append(row);
  }
}

{
  const wrap = section("间距 · 圆角 · 动效", "4 px 网格 · 全部动效随 reduced-motion 关闭");
  const bars = node("div", "g-bars");
  for (const token of ["1", "2", "3", "4", "5", "6", "8", "10", "12"]) {
    const row = node("div");
    const bar = node("i");
    bar.style.width = `var(--ui-space-${token})`;
    row.append(bar, node("span", "", `--ui-space-${token}`));
    bars.append(row);
  }
  wrap.append(bars);
  const radii = node("div", "g-radii");
  for (const [token, label] of [["sm", "6"], ["md", "12"], ["lg", "20"]]) {
    const box = node("div", "", `--ui-radius-${token} ${label}`);
    box.style.borderRadius = `var(--ui-radius-${token})`;
    radii.append(box);
  }
  wrap.append(radii);
  const motion = node("div", "g-bars");
  for (const [token, ms] of [["fast", "120"], ["med", "200"], ["slow", "320"]]) {
    motion.append(node("div", "", `--ui-motion-${token} ${ms} ms`));
  }
  wrap.append(motion);
}

{
  const wrap = section("组件", "按压金属板 · 任何可交互件不小于 44 CSS px");
  const row = node("div", "g-row");
  row.append(
    kit.button({ label: "开始战斗", variant: "primary", icon: "play", hint: "Enter" }).el,
    kit.button({ label: "选择关卡", variant: "secondary", icon: "tank" }).el,
    kit.button({ label: "返回", variant: "ghost", icon: "arrow" }).el,
  );
  const pressed = kit.button({ label: "按住", variant: "secondary" });
  pressed.update({ pressed: true });
  row.append(pressed.el);
  const disabled = kit.button({ label: "未解锁", variant: "secondary", icon: "lock" });
  disabled.update({ disabled: true });
  row.append(disabled.el);
  wrap.append(row);

  const chips = node("div", "g-row");
  chips.append(
    kit.statChip({ icon: "heart", value: "3" }).el,
    kit.statChip({ icon: "tank", value: "09" }).el,
    kit.statChip({ icon: "enemy-tank", value: "17" }).el,
    kit.statChip({ icon: "star", value: "12400" }).el,
    kit.pipRow({ total: 5, filled: 3 }).el,
    kit.pipRow({ total: 3, filled: 3, tone: "alert" }).el,
  );
  wrap.append(chips);

  const bars = node("div", "g-stack");
  bars.append(kit.progressBar({ value: 0.62 }).el, kit.progressBar({ value: 0.28, tone: "alert" }).el);
  wrap.append(bars);

  const calls = node("div", "g-stack");
  calls.append(
    kit.callout({ text: "基地护盾已激活！", tone: "support", icon: "fortify" }).el,
    kit.callout({ text: "导弹来袭！", tone: "alert", icon: "missile" }).el,
    kit.callout({ text: "获得额外生命！", tone: "info", icon: "star" }).el,
  );
  wrap.append(calls);

  const pair = node("div", "g-row");
  const card = kit.panel({ title: "面板标题" });
  card.body.append(node("p", "", "面板正文 — 所有面板与按钮都读作压合金属板。"), kit.progressBar({ value: 0.8 }).el);
  pair.append(card.el);
  pair.append(
    kit.modal({
      title: "游戏暂停",
      message: "选择下一步行动",
      actions: [
        { label: "继续游戏", variant: "primary", hint: "Esc" },
        { label: "返回主菜单", variant: "ghost" },
      ],
    }).el,
  );
  wrap.append(pair);
}

{
  const wrap = section("拾取物图标", "与 web/pickup-symbols.mjs 同一组身份 · 28 px");
  const grid = node("div", "g-pickups");
  for (const type of PICKUPS) {
    const cell = node("div", "g-pickup");
    cell.insertAdjacentHTML("beforeend", iconSvg(PICKUP_ICONS[type], 28));
    cell.append(node("small", "", type));
    grid.append(cell);
  }
  wrap.append(grid);
}

{
  const wrap = section("图标全集", `${ICON_NAMES.length} 枚 · 24×24 路径`);
  const grid = node("div", "g-icons");
  for (const name of ICON_NAMES) {
    const cell = node("div", "g-icon");
    cell.insertAdjacentHTML("beforeend", iconSvg(name, 24));
    cell.append(node("small", "", name));
    grid.append(cell);
  }
  wrap.append(grid);
}

{
  const wrap = section("语言", "面向玩家的文字用中文 · 键盘提示在粗指针上隐藏");
  const bosses = node("div", "g-bosses");
  for (const name of Object.keys(BOSS_NAMES)) {
    bosses.append(kit.statChip({ icon: "shield", value: bossName(name) }).el);
  }
  wrap.append(bosses);
  const hintDemo = node("div", "g-row");
  hintDemo.append(kit.button({ label: "开火", variant: "primary", hint: "J" }).el, node("span", "", "键盘提示只在指针精确的设备上出现。"));
  wrap.append(hintDemo);
}
