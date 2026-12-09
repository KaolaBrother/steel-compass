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

test("main.js binds the event guards on window", () => {
  const main = read("main.js");
  assert.match(main, /import \{ bindEventGuards \} from "\.\/event-guards\.mjs";/u);
  assert.match(main, /bindEventGuards\(window\)/u);
});

test("index.html locks the document root and the canvas", () => {
  const html = read("index.html");
  const style = html.match(/<style>([\s\S]*?)<\/style>/u)?.[1];
  assert.ok(style, "index.html has no inline style block");
  const root = ruleBody(style, "html, body");
  assertLocked(root, { ...LOCKED, "overscroll-behavior": "none" }, "html, body");
  assertLocked(ruleBody(style, "#scene"), LOCKED, "#scene");
});

test("screens.css locks the whole screen surface and keeps scroll panes scrollable", () => {
  const css = read("screens.css");
  const surfaceProps = Object.fromEntries(SELECTION_ONLY.map((prop) => [prop, LOCKED[prop]]));
  assertLocked(ruleBody(css, "#screens, #screens *"), surfaceProps, "#screens surface");
  assertLocked(ruleBody(css, "#screens"), { "touch-action": "none" }, "#screens");
  for (const scroller of [".campaign-card-body", ".failure-detail"]) {
    const body = ruleBody(css, scroller);
    assert.ok(body, `${scroller} rule is missing`);
    assert.equal(declared(body, "touch-action"), null, `${scroller} must stay scrollable`);
  }
  assertLocked(ruleBody(css, "#pad-zone, #pad, #fire, #special button"), LOCKED, "touch controls");
});

test("hud.css, teaching.css and ui-kit.css carry the same lockdown", () => {
  assertLocked(ruleBody(read("hud.css"), "#screens .panel-hud"), LOCKED, ".panel-hud");
  assertLocked(ruleBody(read("teaching.css"), "#teaching"), LOCKED, "#teaching");
  const kit = ruleBody(read("ui-kit.css"), ".ui-root");
  assertLocked(kit, Object.fromEntries(SELECTION_ONLY.map((prop) => [prop, LOCKED[prop]])), ".ui-root");
  assert.equal(declared(kit, "touch-action"), null, ".ui-root must stay scrollable for the gallery page");
  const button = ruleBody(read("ui-kit.css"), ".ui-button");
  assert.equal(declared(button, "touch-action"), "manipulation");
  assert.equal(declared(button, "-webkit-touch-callout"), "none");
  assert.equal(declared(button, "-webkit-tap-highlight-color"), "transparent");
});
