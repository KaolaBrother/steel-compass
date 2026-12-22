import assert from "node:assert/strict";
import test from "node:test";

import { createArenaInput } from "./arena/input.mjs";
import { createPickScreen, PICK_GUARD_MS, PICK_LABELS } from "./arena/pick-screen.mjs";
import { CARDS } from "../slice/upgrades.mjs";

function fakeElement(tag = "div") {
  const listeners = new Map();
  const classes = new Set();
  const node = {
    tagName: tag.toUpperCase(),
    children: [],
    dataset: {},
    style: {},
    listeners,
    hidden: false,
    type: "",
    get textContent() {
      return node._text ?? "";
    },
    set textContent(value) {
      node._text = value;
      node.children = [];
    },
    append(...nodes) {
      node.children.push(...nodes);
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, event = {}) {
      for (const fn of listeners.get(type) ?? []) fn({ preventDefault() {}, type, ...event });
    },
    click() {
      node.dispatch("click");
    },
    focus() {
      node.focused = true;
    },
    setAttribute(name, value) {
      node[name] = value;
    },
    classList: {
      add(...names) {
        for (const name of names) classes.add(name);
      },
      toggle(name, on) {
        if (on) classes.add(name);
        else classes.delete(name);
      },
      contains: (name) => classes.has(name),
    },
  };
  return node;
}

function installDom() {
  const previous = globalThis.document;
  const parent = fakeElement();
  globalThis.document = { createElement: (tag) => fakeElement(tag), body: parent };
  return {
    parent,
    restore() {
      if (previous === undefined) delete globalThis.document;
      else globalThis.document = previous;
    },
  };
}

function makeScreen() {
  const dom = installDom();
  const picks = [];
  const clock = { t: 0, tick: PICK_GUARD_MS };
  const screen = createPickScreen(dom.parent, { now: () => (clock.t += clock.tick), onPick: (i) => picks.push(i) });
  return { ...dom, screen, picks, clock };
}

function optionsOf(screen) {
  return screen.state().cards.map((_, k) => screen.root.children[0].children[1].children[0].children[k]);
}

const OFFER = ["ap-core", "he-shells", "mines"];

test("the offer shows three cards with Chinese names and hides on a pick", () => {
  const { screen, restore } = makeScreen();
  try {
    assert.equal(screen.root.hidden, true, "closed before an offer");
    assert.equal(screen.offer(OFFER), 3);
    assert.equal(screen.root.hidden, false, "the screen opens");
    const options = optionsOf(screen);
    assert.equal(options.length, 3);
    for (const [k, id] of OFFER.entries()) {
      const card = CARDS.find((c) => c.id === id);
      const text = JSON.stringify(options[k]).includes(card.name);
      assert.ok(text, `option ${k} shows ${card.name}`);
      assert.equal(options[k].dataset.pick, String(k));
      assert.equal(options[k].dataset.family, card.family);
    }
  } finally {
    restore();
  }
});

test("a click or tap on a card reports the pick through the callback", () => {
  const { screen, picks, restore } = makeScreen();
  try {
    screen.offer(OFFER);
    optionsOf(screen)[1].click();
    assert.deepEqual(picks, [1], "the callback gets the card index");
    assert.equal(screen.root.hidden, true, "the screen closes on pick");
    assert.equal(screen.state().open, false);
  } finally {
    restore();
  }
});

test("the keyboard navigates with arrows, confirms with Enter and picks digits", () => {
  const { screen, picks, restore } = makeScreen();
  try {
    screen.offer(OFFER);
    assert.equal(screen.key({ code: "Digit3", key: "3" }), true, "digit picks");
    assert.deepEqual(picks, [2]);
    picks.length = 0;
    screen.offer(OFFER);
    screen.key({ code: "ArrowRight", key: "ArrowRight" });
    assert.equal(screen.state().focus, 1, "right arrow moves the focus");
    screen.key({ code: "ArrowDown", key: "ArrowDown" });
    assert.equal(screen.state().focus, 2);
    screen.key({ code: "ArrowLeft", key: "ArrowLeft" });
    assert.equal(screen.state().focus, 1);
    assert.equal(screen.key({ code: "Enter", key: "Enter" }), true, "Enter confirms");
    assert.deepEqual(picks, [1]);
    picks.length = 0;
    screen.offer(OFFER);
    screen.key({ code: "ArrowLeft", key: "ArrowLeft" });
    assert.equal(screen.state().focus, 2, "focus wraps");
    assert.equal(screen.key({ code: "Space", key: " " }), true, "Space confirms");
    assert.deepEqual(picks, [2]);
    picks.length = 0;
    assert.equal(screen.key({ code: "Digit1", key: "1" }), false, "closed screen swallows nothing");
    assert.deepEqual(picks, []);
  } finally {
    restore();
  }
});

test("the gamepad navigates on the d-pad and confirms on the face button", () => {
  const { screen, picks, restore } = makeScreen();
  try {
    screen.offer(OFFER);
    const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })) };
    const press = (i) => {
      pad.buttons[i].pressed = true;
      pad.buttons[i].value = 1;
      screen.poll(pad);
      pad.buttons[i].pressed = false;
      pad.buttons[i].value = 0;
      screen.poll(pad);
    };
    press(15);
    assert.equal(screen.state().focus, 1, "d-pad right");
    press(15);
    assert.equal(screen.state().focus, 2);
    press(15);
    assert.equal(screen.state().focus, 0, "d-pad wraps");
    press(14);
    assert.equal(screen.state().focus, 2, "d-pad left");
    press(0);
    assert.deepEqual(picks, [2], "button A picks the focused card");
    picks.length = 0;
    screen.offer(OFFER);
    pad.axes[1] = 1;
    screen.poll(pad);
    pad.axes[1] = 0;
    screen.poll(pad);
    assert.equal(screen.state().focus, 1, "the left stick also navigates");
    pad.buttons[0].pressed = true;
    pad.buttons[0].value = 1;
    screen.poll(pad);
    assert.deepEqual(picks, [1]);
    assert.equal(screen.root.hidden, true);
  } finally {
    restore();
  }
});

test("the pick index feeds the arena action through input.setPick", () => {
  const { screen, restore } = makeScreen();
  const input = createArenaInput({ target: null, root: null, controls: null });
  const picked = [];
  const wired = createPickScreen(fakeElement(), { onPick: (i) => { picked.push(i); input.setPick(i); } });
  try {
    screen.offer(OFFER);
    optionsOf(screen)[0].click();
    wired.offer(OFFER);
    wired.pick(2);
    assert.deepEqual(picked, [2]);
    assert.equal(input.action().pick, 2, "the action carries the pick once");
    assert.equal(input.action().pick, null, "then clears");
  } finally {
    restore();
  }
});

test("labels cover the four families", () => {
  assert.deepEqual(Object.keys(PICK_LABELS.families), ["firepower", "mobility", "protection", "battlefield"]);
});

test("an offer that opens mid-fight ignores held fire: clicks, confirm keys and button A wait, digits do not", () => {
  const { screen, picks, clock, restore } = makeScreen();
  const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, (_, i) => ({ pressed: i === 0, value: 0 })) };
  try {
    clock.tick = 0;
    screen.offer(OFFER);
    optionsOf(screen)[1].click();
    assert.equal(screen.key({ code: "Space", key: " " }), true, "Space is swallowed, so the focused button never sees it");
    screen.poll(pad);
    clock.t += PICK_GUARD_MS;
    assert.equal(screen.key({ code: "Space", key: " ", repeat: true }), true);
    screen.poll(pad);
    assert.deepEqual(picks, [], "a trigger held since before the offer never picks");
    pad.buttons[0].pressed = false;
    screen.poll(pad);
    pad.buttons[0].pressed = true;
    screen.poll(pad);
    assert.deepEqual(picks, [0], "a fresh press does");
    picks.length = 0;
    screen.offer(OFFER);
    screen.key({ code: "Digit2", key: "2" });
    assert.deepEqual(picks, [1]);
  } finally {
    restore();
  }
});

test("a repeated card shows its next level and what that level adds", () => {
  const { screen, restore } = makeScreen();
  try {
    screen.offer(OFFER, ["ap-core", "mines"]);
    const [core, he, mines] = optionsOf(screen).map((node) => JSON.stringify(node));
    const card = (id) => CARDS.find((c) => c.id === id);
    assert.ok(core.includes(PICK_LABELS.level(1, 2)) && core.includes(PICK_LABELS.top) && core.includes(card("ap-core").moreDesc));
    assert.ok(he.includes(PICK_LABELS.fresh) && he.includes(card("he-shells").desc));
    assert.ok(mines.includes(PICK_LABELS.level(1, 2)) && !mines.includes(PICK_LABELS.top) && mines.includes(card("mines").moreDesc));
  } finally {
    restore();
  }
});
