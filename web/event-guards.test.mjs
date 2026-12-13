import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { DOUBLE_TAP, bindEventGuards } from "./event-guards.mjs";

const read = (name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
const GUARDED = ["selectstart", "contextmenu", "dragstart", "gesturestart", "gesturechange", "gestureend"];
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
      entries.push({ fn, capture: options?.capture === true, passive: options?.passive });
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

test("event guards prevent selection, context menu, drag, double click and iOS gestures in capture phase", () => {
  const target = fakeTarget();
  const unbind = bindEventGuards(target);
  for (const type of GUARDED) {
    const entries = target.listeners.get(type) ?? [];
    assert.equal(entries.length, 1, `${type} is not guarded`);
    assert.equal(entries[0].capture, true, `${type} must run in the capture phase`);
    assert.equal(entries[0].passive, false, `${type} must be able to prevent the default`);
    const event = { prevented: false, preventDefault() { this.prevented = true; } };
    target.fire(type, event);
    assert.equal(event.prevented, true, `${type} was not prevented`);
  }
  unbind();
  for (const type of [...GUARDED, "dblclick", "touchstart", "touchend"]) {
    assert.equal((target.listeners.get(type) ?? []).length, 0, `${type} guard was not removed`);
  }
});

test("event guards leave clicks, pointers and keys alone", () => {
  const target = fakeTarget();
  bindEventGuards(target);
  for (const type of ["pointerdown", "pointerup", "pointermove", "keydown", "keyup"]) {
    assert.equal(target.listeners.has(type), false, `${type} must not be intercepted`);
  }
  assert.equal(target.listeners.get("click")[0].passive, true, "clicks are only counted");
  const click = target.fire("click", { target: BUTTON, timeStamp: 0, prevented: false, preventDefault() { this.prevented = true; } });
  assert.equal(click.prevented, false);
  assert.equal(target.listeners.get("touchstart")[0].passive, true);
  assert.equal(target.listeners.get("touchend")[0].passive, false);
});

const FIELD = { closest: () => null };
const BUTTON = { closest: (selector) => (selector.includes("button") ? BUTTON : null) };

function tapper(target) {
  return (at, { node = FIELD, x = 100, y = 100, dx = 0, fingers = 1 } = {}) => {
    const touches = Array.from({ length: fingers }, () => ({ clientX: x, clientY: y }));
    target.fire("touchstart", { touches, timeStamp: at });
    const event = {
      target: node,
      timeStamp: at + 40,
      cancelable: true,
      touches: touches.slice(1),
      changedTouches: [{ clientX: x + dx, clientY: y }],
      prevented: false,
      preventDefault() { this.prevented = true; },
    };
    target.fire("touchend", event);
    return event.prevented;
  };
}

function pressable() {
  const node = { clicks: 0, click() { this.clicks += 1; } };
  node.closest = (selector) => (selector.includes("button") ? node : null);
  return node;
}

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

test("double click never reaches Safari's zoom, and a button still gets both clicks", async () => {
  const target = fakeTarget();
  bindEventGuards(target);
  const entries = target.listeners.get("dblclick") ?? [];
  assert.equal(entries.length, 1);
  assert.equal(entries[0].capture, true);
  assert.equal(entries[0].passive, false);
  const dbl = (node, at) => target.fire("dblclick", { target: node, timeStamp: at, prevented: false, preventDefault() { this.prevented = true; } });
  assert.equal(dbl(FIELD, 0).prevented, true, "a field double click must not zoom");

  const button = pressable();
  target.fire("click", { target: button, timeStamp: 1000 });
  assert.equal(dbl(button, 1010).prevented, true, "a button double click must not zoom either");
  await nextTask();
  assert.equal(button.clicks, 1, "the click WebKit drops after a prevented double click is replayed");

  const fast = pressable();
  target.fire("click", { target: fast, timeStamp: 2000 });
  target.fire("click", { target: fast, timeStamp: 2010 });
  dbl(fast, 2020);
  await nextTask();
  assert.equal(fast.clicks, 0, "both clicks already arrived, so nothing is replayed");

  const other = pressable();
  target.fire("click", { target: other, timeStamp: 3000 });
  dbl(pressable(), 3010);
  await nextTask();
  assert.equal(other.clicks, 0, "a double click on another control replays nothing");
});

test("a quick second tap on the field is prevented so Safari cannot double-tap zoom", () => {
  const target = fakeTarget();
  bindEventGuards(target);
  const tapOn = tapper(target);
  assert.equal(tapOn(0), false, "the first tap stays a plain tap");
  assert.equal(tapOn(200), true, "a tap inside the window is guarded");
  assert.equal(tapOn(400), true, "rapid fire keeps every follow-up tap guarded");
  assert.equal(tapOn(400 + 40 + DOUBLE_TAP.windowMs + 1), false, "a slow tap is left alone");
});

test("the double-tap guard never blocks button clicks, swipes or multi-finger touches", () => {
  const target = fakeTarget();
  bindEventGuards(target);
  const tap = tapper(target);
  tap(0, { node: BUTTON });
  assert.equal(tap(150, { node: BUTTON }), false, "button double taps keep their click");
  tap(1000);
  assert.equal(tap(1150, { dx: DOUBLE_TAP.slopPx + 5 }), false, "a moved touch is a pan, not a tap");
  assert.equal(tap(1300), false, "a pan resets the double-tap window");
  tap(2000);
  assert.equal(tap(2150, { fingers: 2 }), false, "multi-finger touches are not taps");
});

test("the arena input binds the event guards on its target", () => {
  const input = read("arena/input.mjs");
  assert.match(input, /import \{ bindEventGuards \} from "\.\.\/event-guards\.mjs";/u);
  assert.match(input, /bindEventGuards\(target\)/u);
});

test("the campaign map and the refusal page bind the event guards before any stage input exists", () => {
  const game = read("arena/game.mjs");
  assert.match(game, /import \{ bindEventGuards \} from "\.\.\/event-guards\.mjs";/u);
  const main = game.slice(game.indexOf("async function main()"));
  const guard = main.indexOf("if (chosen.refused || chosen.map) bindEventGuards(window);");
  assert.ok(guard > 0, "the non-stage branches must bind the guards");
  assert.ok(guard < main.indexOf("if (chosen.map) {"), "the guards must bind before the map is built");
});

test("the viewport forbids user zoom", () => {
  const meta = read("index.html").match(/<meta name="viewport" content="([^"]+)">/u)?.[1] ?? "";
  const parts = meta.split(",").map((part) => part.trim());
  for (const want of ["width=device-width", "initial-scale=1", "maximum-scale=1", "user-scalable=no", "viewport-fit=cover"]) {
    assert.ok(parts.includes(want), `viewport is missing ${want}`);
  }
});

test("every scrolling panel pans without allowing double-tap zoom", () => {
  for (const name of ["screens.css", "arena/game.css", "arena/hud.css", "ui-kit.css", "teaching.css"]) {
    for (const rule of cssRules(read(name))) {
      if (!/overflow(?:-y)?:\s*(?:auto|scroll)/u.test(rule.body)) continue;
      const action = declared(rule.body, "touch-action");
      assert.ok(action !== null && /^pan-/u.test(action), `${name} ${rule.selector} must declare a pan-only touch-action, got ${action}`);
    }
  }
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
