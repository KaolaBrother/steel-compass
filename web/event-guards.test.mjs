import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { bindEventGuards } from "./event-guards.mjs";

const read = (name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
const GUARDED = ["selectstart", "contextmenu", "dragstart", "gesturestart"];
const LOCKED = {
  "user-select": "none",
  "-webkit-user-select": "none",
  "-webkit-touch-callout": "none",
  "-webkit-tap-highlight-color": "transparent",
  "touch-action": "none",
};
const SELECTION_ONLY = ["user-select", "-webkit-user-select", "-webkit-touch-callout", "-webkit-tap-highlight-color"];

function fakeTarget() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener(type, fn, options) {
      const entries = listeners.get(type) ?? [];
      entries.push({ fn, capture: options?.capture === true });
      listeners.set(type, entries);
    },
    removeEventListener(type, fn, options) {
      const capture = options?.capture === true;
      listeners.set(type, (listeners.get(type) ?? []).filter((entry) => !(entry.fn === fn && entry.capture === capture)));
    },
    fire(type, event = {}) {
      for (const { fn } of [...(listeners.get(type) ?? [])]) fn(event);
      return event;
    },
  };
}

function cssRules(css) {
  const rules = [];
  for (const match of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    rules.push({ selector: match[1].trim().replace(/\s+/g, " "), body: match[2] });
  }
  return rules;
}

function ruleBody(css, selector) {
  const want = selector.trim().replace(/\s+/g, " ");
  return cssRules(css).find((rule) => rule.selector === want)?.body ?? null;
}

function declared(body, property) {
  const match = body?.match(new RegExp(`(?:^|[;{\\s])${property}:\\s*([^;]+);`));
  return match ? match[1].trim() : null;
}

function assertLocked(body, props, label) {
  assert.ok(body, `${label} rule is missing`);
  for (const [property, value] of Object.entries(props)) {
    assert.equal(declared(body, property), value, `${label} ${property} must be ${value}`);
  }
}

test("event guards prevent selection, context menu, drag and iOS gesture in capture phase", () => {
  const target = fakeTarget();
  const unbind = bindEventGuards(target);
  for (const type of GUARDED) {
    const entries = target.listeners.get(type) ?? [];
    assert.equal(entries.length, 1, `${type} is not guarded`);
    assert.equal(entries[0].capture, true, `${type} must run in the capture phase`);
    const event = { prevented: false, preventDefault() { this.prevented = true; } };
    target.fire(type, event);
    assert.equal(event.prevented, true, `${type} was not prevented`);
  }
  unbind();
  for (const type of GUARDED) {
    assert.equal((target.listeners.get(type) ?? []).length, 0, `${type} guard was not removed`);
  }
});

test("event guards leave clicks, taps, pointers and keys alone", () => {
  const target = fakeTarget();
  bindEventGuards(target);
  for (const type of ["click", "pointerdown", "pointerup", "pointermove", "touchstart", "touchend", "keydown", "keyup"]) {
    assert.equal(target.listeners.has(type), false, `${type} must not be intercepted`);
  }
});

test("the arena input binds the event guards on its target", () => {
  const input = read("arena/input.mjs");
  assert.match(input, /import \{ bindEventGuards \} from "\.\.\/event-guards\.mjs";/u);
  assert.match(input, /bindEventGuards\(target\)/u);
});

test("the arena stylesheet locks the document root and the canvas", () => {
  const css = read("arena/game.css");
  const root = ruleBody(css, "html, body");
  assertLocked(root, { ...LOCKED, "overscroll-behavior": "none" }, "html, body");
  const scene = ruleBody(css, "#scene");
  assert.ok(scene, "#scene rule is missing");
  assert.equal(declared(scene, "touch-action"), "none", "#scene touch-action must be none");
});

test("the arena HUD surface and the ui kit carry the same lockdown", () => {
  assertLocked(ruleBody(read("arena/hud.css"), ".ahud"), LOCKED, ".ahud");
  const kit = ruleBody(read("ui-kit.css"), ".ui-root");
  assertLocked(kit, Object.fromEntries(SELECTION_ONLY.map((prop) => [prop, LOCKED[prop]])), ".ui-root");
  assert.equal(declared(kit, "touch-action"), null, ".ui-root must stay scrollable");
  const button = ruleBody(read("ui-kit.css"), ".ui-button");
  assert.equal(declared(button, "touch-action"), "manipulation");
  assert.equal(declared(button, "-webkit-touch-callout"), "none");
  assert.equal(declared(button, "-webkit-tap-highlight-color"), "transparent");
});
