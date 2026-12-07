import assert from "node:assert/strict";
import test from "node:test";
import { ACTIONS, LABELS, SCREENS } from "../slice/screens.mjs";
import { createScreens, TOGGLE_SOUND_ACTION } from "./screens.mjs";

class FakeElement {
  constructor(tag, doc) {
    this.tagName = String(tag).toUpperCase();
    this.ownerDocument = doc;
    this.children = [];
    this.parentElement = null;
    this.dataset = {};
    this.attributes = new Map();
    this.listeners = new Map();
    this.style = { setProperty: (name, value) => { this.style[name] = value; } };
    this._text = "";
    this._classes = new Set();
    this.hidden = false;
    this.disabled = false;
    this.focused = false;
    this.classList = {
      add: (...names) => names.forEach((name) => this._classes.add(name)),
      remove: (...names) => names.forEach((name) => this._classes.delete(name)),
      toggle: (name, force) => {
        const on = force === undefined ? !this._classes.has(name) : Boolean(force);
        if (on) this._classes.add(name);
        else this._classes.delete(name);
        return on;
      },
      contains: (name) => this._classes.has(name),
    };
  }

  get className() {
    return [...this._classes].join(" ");
  }

  set className(value) {
    this._classes = new Set(String(value).split(/\s+/).filter(Boolean));
  }

  get textContent() {
    return this._text;
  }

  set textContent(value) {
    this._text = String(value);
    for (const child of this.children) child.parentElement = null;
    this.children = [];
  }

  append(...nodes) {
    for (const node of nodes) {
      node.parentElement = this;
      this.children.push(node);
    }
  }

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  querySelectorAll(selector) {
    const want = String(selector).toLowerCase();
    const out = [];
    const walk = (element) => {
      for (const child of element.children) {
        if (child.tagName.toLowerCase() === want) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }

  getClientRects() {
    let element = this;
    while (element) {
      if (element.hidden === true) return [];
      element = element.parentElement;
    }
    return [{}];
  }

  focus() {
    this.ownerDocument.activeElement = this;
    this.focused = true;
  }

  blur() {
    if (this.ownerDocument.activeElement === this) {
      this.ownerDocument.activeElement = null;
    }
    this.focused = false;
  }

  click() {
    for (const fn of this.listeners.get("click") ?? []) {
      fn({ type: "click", target: this });
    }
  }

  contains(node) {
    let element = node;
    while (element) {
      if (element === this) return true;
      element = element.parentElement;
    }
    return false;
  }
}

function installDom() {
  const previous = {
    document: globalThis.document,
    window: globalThis.window,
    HTMLElement: globalThis.HTMLElement,
  };
  const doc = {
    activeElement: null,
    createElement(tag) {
      return new FakeElement(tag, doc);
    },
    querySelectorAll() {
      return [];
    },
  };
  doc.body = new FakeElement("body", doc);
  globalThis.document = doc;
  globalThis.window = { addEventListener() {} };
  globalThis.HTMLElement = FakeElement;
  return () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  };
}

function makeScreens(options = {}) {
  const restore = installDom();
  const root = new FakeElement("div", globalThis.document);
  const emitted = [];
  const screens = createScreens(root, {
    onAction: (action) => emitted.push({ ...action }),
    ...options,
  });
  return { restore, root, screens, emitted };
}

function keydown(root, key) {
  for (const fn of root.listeners.get("keydown") ?? []) {
    const event = { key, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    fn(event);
    return event;
  }
  return null;
}

test("menu shows the title lockup and hides quit without a host bridge", () => {
  const { restore, screens } = makeScreens();
  try {
    screens.render({ screen: SCREENS.menu });
    const snap = screens.snapshot();
    assert.equal(snap.screen, "menu");
    assert.ok(snap.panels.includes("title"));
    assert.ok(snap.panels.includes("menu"));
    const title = screens.control("title");
    assert.equal(title, null);
    const quit = screens.control("menu-quit");
    assert.equal(quit.hidden, true);
    assert.equal(screens.press("menu-quit"), null);
    const lockup = screens.root.querySelectorAll("h1").find((el) => el.classList.contains("game-title"));
    assert.equal(lockup.textContent, LABELS.title);
    const icon = screens.root.querySelectorAll("span").find((el) => el.classList.contains("title-icon"));
    assert.ok(icon.innerHTML.includes("<svg"));
  } finally {
    restore();
  }
});

test("quit stays hidden with a bridge on other screens and calls it on the menu", () => {
  const { restore, screens, emitted } = makeScreens({ quitBridge: () => true });
  try {
    screens.render({ screen: SCREENS.menu });
    const quit = screens.control("menu-quit");
    assert.equal(quit.hidden, false);
    assert.equal(screens.press("menu-quit").type, ACTIONS.quit);
    assert.equal(emitted.at(-1).type, ACTIONS.quit);
    screens.render({ screen: SCREENS.levelSelect });
    assert.equal(quit.hidden, true);
    assert.equal(screens.press("menu-quit"), null);
  } finally {
    restore();
  }
});

test("quit bridge may be a boolean option", () => {
  const { restore, screens } = makeScreens({ quitBridge: true });
  try {
    screens.render({ screen: SCREENS.menu });
    assert.equal(screens.control("menu-quit").hidden, false);
  } finally {
    restore();
  }
});

test("primary action follows the checkpoint: continue names the stage when a save exists", () => {
  const { restore, screens } = makeScreens();
  try {
    screens.render({ screen: SCREENS.menu });
    const start = screens.control("menu-start");
    const resume = screens.control("menu-continue");
    assert.equal(start.classList.contains("button-primary"), true);
    assert.equal(resume.classList.contains("button-primary"), false);
    assert.equal(resume.hidden, true);
    screens.setContinueRun({ label: "继续 · 第2关 · 分数 1200", level: 2 });
    screens.render({ screen: SCREENS.menu });
    assert.equal(resume.hidden, false);
    assert.equal(resume.textContent, "继续 · 第2关 · 分数 1200");
    assert.equal(resume.classList.contains("button-primary"), true);
    assert.equal(start.classList.contains("button-primary"), false);
    const snap = screens.snapshot();
    assert.equal(snap.continueRun.label, "继续 · 第2关 · 分数 1200");
    const ids = snap.controls.map((control) => control.id);
    assert.equal(ids[0], "menu-continue");
  } finally {
    restore();
  }
});

test("footer sound toggle and revision render and act", () => {
  const { restore, screens, emitted } = makeScreens();
  try {
    screens.render({ screen: SCREENS.menu });
    const sound = screens.control("menu-sound");
    assert.ok(sound);
    assert.equal(sound.getAttribute("aria-pressed"), "false");
    assert.equal(sound.getAttribute("aria-label"), LABELS.sound);
    screens.setMuted(true);
    assert.equal(sound.getAttribute("aria-pressed"), "true");
    assert.equal(sound.getAttribute("aria-label"), LABELS.soundMuted);
    screens.setRevision("abc123def456");
    const snap = screens.snapshot();
    assert.equal(snap.revision, "abc123def456");
    screens.press("menu-sound");
    assert.equal(emitted.at(-1).type, TOGGLE_SOUND_ACTION);
  } finally {
    restore();
  }
});

test("keyboard navigation moves focus and confirm activates the control", () => {
  const { restore, root, screens, emitted } = makeScreens();
  try {
    screens.render({ screen: SCREENS.menu });
    const snap = screens.snapshot();
    assert.ok(snap.controls.length > 0);
    assert.equal(globalThis.document.activeElement, screens.control(snap.controls[0].id));
    const event = keydown(root, "ArrowDown");
    assert.equal(event.defaultPrevented, true);
    assert.equal(globalThis.document.activeElement, screens.control(snap.controls[1].id));
    screens.navigate("up");
    assert.equal(screens.confirm(), true);
    assert.equal(emitted.at(-1).type, ACTIONS.start);
  } finally {
    restore();
  }
});
