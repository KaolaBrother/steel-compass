import assert from "node:assert/strict";
import test from "node:test";
import { BOSS_NAMES, bossName, createUiKit } from "./ui-kit.mjs";
import { iconPath, iconSvg } from "./icons.mjs";

function installDomStub() {
  const previous = globalThis.document;
  const makeElement = (tag) => {
    const node = {
      tagName: tag.toUpperCase(),
      children: [],
      className: "",
      innerHTML: "",
      style: {},
      dataset: {},
      get textContent() {
        return this._text ?? "";
      },
      set textContent(value) {
        this._text = value;
        this.children = [];
      },
      append(...nodes) {
        this.children.push(...nodes);
      },
      addEventListener() {},
      setAttribute(name, value) {
        this[name] = value;
      },
    };
    const classes = new Set();
    node.classList = {
      add(...names) {
        for (const name of names) classes.add(name);
        node.className = [...classes].join(" ");
      },
      toggle(name, force) {
        const on = force === undefined ? !classes.has(name) : force;
        if (on) classes.add(name);
        else classes.delete(name);
        node.className = [...classes].join(" ");
      },
      contains(name) {
        return classes.has(name);
      },
    };
    return node;
  };
  globalThis.document = { createElement: makeElement };
  return () => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  };
}

function withDom(run) {
  const restore = installDomStub();
  try {
    run(createUiKit());
  } finally {
    restore();
  }
}

test("button builds a labelled control in its variant and updates", () => {
  withDom((kit) => {
    const control = kit.button({ label: "开始", variant: "primary", icon: "play", hint: "Enter" });
    assert.equal(control.el.tagName, "BUTTON");
    assert.equal(control.el.className, "ui-button ui-button-primary");
    assert.equal(control.el.children[0].className.includes("ui-button-icon"), true);
    assert.equal(control.el.children[0].innerHTML, iconSvg("play", 18));
    assert.equal(control.el.children[1].textContent, "开始");
    assert.equal(control.el.children[2].textContent, "Enter");
    assert.equal(control.el.children[2].className, "ui-hint");
    control.update({ label: "继续", pressed: true, disabled: true });
    assert.equal(control.el.children[1].textContent, "继续");
    assert.equal(control.el.classList.contains("is-pressed"), true);
    assert.equal(control.el.disabled, true);
  });
});

test("stat chip pairs an icon with a tabular number", () => {
  withDom((kit) => {
    const chip = kit.statChip({ icon: "heart", value: "3" });
    assert.equal(chip.el.className, "ui-chip");
    assert.equal(chip.el.children[0].innerHTML, iconSvg("heart", 20));
    assert.equal(chip.el.children[1].className, "ui-chip-value ui-num");
    assert.equal(chip.el.children[1].textContent, "3");
    chip.update({ value: "2" });
    assert.equal(chip.el.children[1].textContent, "2");
  });
});

test("pip row draws filled and empty pips and re-draws on update", () => {
  withDom((kit) => {
    const pips = kit.pipRow({ total: 5, filled: 3 });
    assert.equal(pips.el.children.length, 5);
    assert.deepEqual(
      pips.el.children.map((pip) => pip.classList.contains("is-filled")),
      [true, true, true, false, false],
    );
    pips.update({ total: 4, filled: 1 });
    assert.equal(pips.el.children.length, 4);
    assert.deepEqual(
      pips.el.children.map((pip) => pip.classList.contains("is-filled")),
      [true, false, false, false],
    );
  });
});

test("progress bar clamps its fill width to 0-100%", () => {
  withDom((kit) => {
    const bar = kit.progressBar({ value: 0.4 });
    assert.equal(bar.el.className, "ui-progress");
    assert.equal(bar.el.children[0].style.width, "40%");
    bar.update({ value: 1.6 });
    assert.equal(bar.el.children[0].style.width, "100%");
    bar.update({ value: -0.2 });
    assert.equal(bar.el.children[0].style.width, "0%");
  });
});

test("callout carries its tone and icon", () => {
  withDom((kit) => {
    const note = kit.callout({ text: "基地护盾已激活", tone: "support", icon: "fortify" });
    assert.equal(note.el.className, "ui-callout ui-callout-support");
    assert.equal(note.el.children[0].innerHTML, iconSvg("fortify", 20));
    assert.equal(note.el.children[1].textContent, "基地护盾已激活");
    note.update({ text: "敌军冰冻" });
    assert.equal(note.el.children[1].textContent, "敌军冰冻");
  });
});

test("modal stacks title, message and one button per action", () => {
  withDom((kit) => {
    const dialog = kit.modal({
      title: "游戏暂停",
      message: "继续战斗或返回主菜单",
      actions: [{ label: "继续", variant: "primary" }, { label: "返回主菜单", variant: "ghost" }],
    });
    assert.equal(dialog.el.className, "ui-modal");
    assert.equal(dialog.el.children[0].textContent, "游戏暂停");
    assert.equal(dialog.el.children[1].textContent, "继续战斗或返回主菜单");
    const actions = dialog.el.children[2];
    assert.equal(actions.className, "ui-modal-actions");
    assert.equal(actions.children.length, 2);
    assert.equal(actions.children[0].className, "ui-button ui-button-primary");
    assert.equal(actions.children[1].className, "ui-button ui-button-ghost");
    dialog.update({ title: "游戏结束" });
    assert.equal(dialog.el.children[0].textContent, "游戏结束");
  });
});

test("panel exposes a title and a body", () => {
  withDom((kit) => {
    const card = kit.panel({ title: "组件" });
    assert.equal(card.el.className, "ui-panel");
    assert.equal(card.el.children[0].textContent, "组件");
    assert.equal(card.body.className, "ui-panel-body");
  });
});

test("boss names resolve to the Chinese canon and unknowns pass through", () => {
  assert.equal(bossName("Bridge Guard"), "桥头守卫");
  assert.equal(bossName("Missile Marshal"), "导弹元帅");
  assert.equal(bossName("Citadel Crown"), "城堡王冠");
  assert.equal(bossName("unknown"), "unknown");
  assert.deepEqual(Object.keys(BOSS_NAMES).sort(), ["Bridge Guard", "Citadel Crown", "Missile Marshal"]);
});

test("iconPath is shared with the kit's svg output", () => {
  assert.ok(iconSvg("eagle").includes(iconPath("eagle")));
});
