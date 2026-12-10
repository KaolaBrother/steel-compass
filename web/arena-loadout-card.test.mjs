import assert from "node:assert/strict";
import test from "node:test";

import { LOADOUT_LABELS, createLoadoutCard, loadoutCardModel } from "./arena/loadout-card.mjs";
import { createArenaSession, hudInput, viewKindOf } from "./arena/session.mjs";
import { STAGE_01_ENCOUNTER } from "../slice/arenas/stage-01.mjs";
import { LOADOUT, UNLOCKS } from "../slice/tuning.mjs";

function fakeElement(tag = "div") {
  const listeners = new Map();
  const classes = new Set();
  const node = {
    tagName: tag.toUpperCase(),
    children: [],
    dataset: {},
    attributes: {},
    innerHTML: "",
    _text: "",
    get textContent() {
      return node._text + node.children.map((c) => c.textContent).join("");
    },
    set textContent(value) {
      node._text = value;
      node.children = [];
    },
    set className(value) {
      for (const name of String(value).split(/\s+/).filter(Boolean)) classes.add(name);
    },
    append(...nodes) {
      node.children.push(...nodes);
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    click() {
      for (const fn of listeners.get("click") ?? []) fn({ stopPropagation() {} });
    },
    setAttribute(name, value) {
      node.attributes[name] = String(value);
    },
    classList: {
      toggle(name, on) {
        if (on) classes.add(name);
        else classes.delete(name);
      },
      contains: (name) => classes.has(name),
    },
  };
  return node;
}

const doc = { createElement: (tag) => fakeElement(tag) };

function card(stars, loadout = LOADOUT.start, table = UNLOCKS) {
  const changes = [];
  const starts = [];
  const c = createLoadoutCard({ doc, onChange: (l) => changes.push(l), onStart: (l) => starts.push(l) });
  c.render(loadoutCardModel({ loadout, stars, table }));
  return { c, changes, starts };
}

function rowsOf(c) {
  return c.root.children[1].children;
}

function buttonOf(c, slot, id) {
  const row = rowsOf(c).find((r) => r.dataset.slot === slot);
  return row.children[1].children.find((b) => b.dataset.choice === id);
}

test("the card offers three slots in Chinese; a locked choice shows its price in stars", () => {
  const model = loadoutCardModel({ loadout: LOADOUT.start, stars: 5 });
  assert.deepEqual(model.rows.map((r) => r.label), ["车体", "火炮", "支援"]);
  const gun = model.rows[1].choices;
  assert.deepEqual(gun.map((c) => [c.id, c.locked, c.price]), [["cannon", false, 0], ["autocannon", false, 4], ["howitzer", true, 10], ["railgun", true, 18]]);
  const { c } = card(5);
  const rail = buttonOf(c, "gun", "railgun");
  assert.equal(rail.dataset.locked, "true");
  assert.match(rail.textContent, /★18/);
  assert.equal(rail.attributes["aria-disabled"], "true");
  assert.match(c.root.children[0].textContent, /★ 5/);
});

test("unlock prices are read from the one table: change the table and the card follows", () => {
  const cheaper = { ...UNLOCKS, gun: { ...UNLOCKS.gun, railgun: { stars: 2 } } };
  const { c } = card(5, LOADOUT.start, cheaper);
  const rail = buttonOf(c, "gun", "railgun");
  assert.equal(rail.dataset.locked, "false");
  assert.doesNotMatch(rail.textContent, /★/);
  const dear = { ...UNLOCKS, gun: { ...UNLOCKS.gun, autocannon: { stars: 30 } } };
  assert.match(buttonOf(card(5, LOADOUT.start, dear).c, "gun", "autocannon").textContent, /★30/);
});

test("touch or mouse: a tap selects an unlocked choice, a locked one stays put, and 出击 starts with the loadout", () => {
  const { c, changes, starts } = card(6);
  buttonOf(c, "gun", "railgun").click();
  assert.deepEqual(changes, []);
  buttonOf(c, "hull", "scout").click();
  buttonOf(c, "support", "smoke").click();
  assert.deepEqual(changes.at(-1), { hull: "scout", gun: "cannon", support: "smoke" });
  assert.equal(buttonOf(c, "hull", "scout").classList.contains("is-selected"), true);
  assert.equal(c.startButton.textContent, LOADOUT_LABELS.start);
  c.startButton.click();
  assert.deepEqual(starts, [{ hull: "scout", gun: "cannon", support: "smoke" }]);
});

test("keyboard: ←→ change the focused slot among unlocked choices, ↑↓ move between slots, Enter starts", () => {
  const { c, starts } = card(10);
  assert.equal(c.key({ key: "ArrowDown", code: "ArrowDown" }), true);
  c.key({ key: "ArrowRight", code: "ArrowRight" });
  c.key({ key: "ArrowRight", code: "ArrowRight" });
  assert.equal(c.loadout().gun, "howitzer");
  c.key({ key: "ArrowRight", code: "ArrowRight" });
  assert.equal(c.loadout().gun, "cannon", "the locked Railgun is skipped");
  c.key({ key: "ArrowLeft", code: "ArrowLeft" });
  assert.equal(c.loadout().gun, "howitzer");
  c.key({ key: "ArrowUp", code: "ArrowUp" });
  c.key({ key: "ArrowRight", code: "ArrowRight" });
  assert.equal(c.loadout().hull, "scout");
  assert.equal(c.key({ key: "q", code: "KeyQ" }), false);
  assert.equal(c.key({ key: "Enter", code: "Enter" }), true);
  assert.deepEqual(starts, [{ hull: "scout", gun: "howitzer", support: "missiles" }]);
  c.close();
  assert.equal(c.key({ key: "Enter", code: "Enter" }), false);
});

test("gamepad: the d-pad changes the loadout and A starts", () => {
  const { c, starts } = card(4);
  const pad = (pressed = [], axes = [0, 0]) => ({ connected: true, axes, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: pressed.includes(i) })) });
  c.poll(pad([13]));
  c.poll(pad());
  c.poll(pad([15]));
  c.poll(pad([15]));
  assert.equal(c.loadout().gun, "autocannon", "a held button moves once");
  c.poll(pad([0]));
  assert.deepEqual(starts, [{ hull: "vanguard", gun: "autocannon", support: "missiles" }]);
});

test("the session starts with the chosen loadout: the player's view follows the hull and the support button the support", () => {
  const session = createArenaSession(STAGE_01_ENCOUNTER, { seed: 4, loadout: { hull: "bastion", gun: "railgun", support: "smoke" } });
  const p = session.sim.state.player;
  assert.equal(viewKindOf(p), "bastion");
  assert.equal(p.gun, "railgun");
  assert.equal(p.spMax, LOADOUT.hulls.bastion.sp);
  const support = hudInput(session.sim, { stageLabel: "x", level: 1 }).buttons.find((b) => b.key === "support");
  assert.equal(support.name, "烟幕");
  assert.equal(support.icon, "cloud");
  const plain = createArenaSession(STAGE_01_ENCOUNTER, { seed: 4 });
  assert.equal(viewKindOf(plain.sim.state.player), "vanguard");
  assert.equal(hudInput(plain.sim, { stageLabel: "x", level: 1 }).buttons[0].name, "导弹齐射");
});
