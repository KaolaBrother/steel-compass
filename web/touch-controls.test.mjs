import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { PLAYER_TANK, abilityStatuses, applyBonusEffect, createSlice, stepSlice } from "../slice/game-slice.mjs";
import { iconSvg } from "./icons.mjs";
import { NUB_TRAVEL, createTouchControls, reloadRemaining } from "./touch-controls.mjs";

function fakeElement({ dataset = {}, attributes = {}, rect, children = {} } = {}) {
  const listeners = new Map();
  const classes = new Set();
  const properties = new Map();
  const added = [];
  return {
    dataset,
    disabled: false,
    offsetWidth: 64,
    innerHTML: "",
    added,
    properties,
    style: { transform: "", setProperty: (name, value) => properties.set(name, value) },
    classList: {
      add: (name) => {
        classes.add(name);
        added.push(name);
      },
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
    getAttribute: (name) => attributes[name] ?? null,
    setAttribute: (name, value) => {
      attributes[name] = value;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      listeners.set(type, (listeners.get(type) ?? []).filter((entry) => entry !== fn));
    },
    dispatch(type, event = {}) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn(event);
    },
    querySelector: (selector) => children[selector]?.[0] ?? null,
    querySelectorAll: (selector) => children[selector] ?? [],
    getBoundingClientRect: () => rect,
  };
}

function setup() {
  const nub = fakeElement();
  const pad = fakeElement({ rect: { left: 16, top: 280, right: 160, bottom: 424 }, children: { ".pad-nub": [nub] } });
  const shell = fakeElement({ dataset: { icon: "shell" } });
  const fire = fakeElement({ children: { "[data-icon]": [shell] } });
  const support = fakeElement({ dataset: { action: "air-support" }, attributes: { "aria-label": "air support" } });
  const strike = fakeElement({ dataset: { action: "missile-strike" }, attributes: { "aria-label": "missile strike" } });
  const bomber = fakeElement({ dataset: { icon: "bomber" } });
  const missile = fakeElement({ dataset: { icon: "missile" } });
  const special = fakeElement({ children: { "[data-action]": [support, strike], "[data-icon]": [bomber, missile] } });
  const root = fakeElement();
  const target = fakeElement();
  const resizes = [];
  target.dispatchEvent = (event) => resizes.push(event.type);
  const controls = createTouchControls({ pad, fire, special, root, target });
  return { controls, pad, nub, fire, shell, support, strike, bomber, missile, root, target, resizes };
}

const FRAME = 1 / 60;

function framesUntilNextShot(prepare) {
  const slice = createSlice();
  prepare(slice);
  stepSlice(slice, { fire: true }, FRAME);
  const first = slice.counters.shotsFired;
  assert.equal(slice.fireCooldown, PLAYER_TANK.fireRate);
  for (let frame = 1; frame < 120; frame += 1) {
    stepSlice(slice, { fire: true }, FRAME);
    if (slice.fireCooldown === slice.fireRate && slice.counters.shotsFired > first) return frame;
  }
  throw new Error("the second shot never fired");
}

function framesUntilSweepEnds(prepare) {
  const { controls, fire } = setup();
  const slice = createSlice();
  prepare(slice);
  stepSlice(slice, { fire: true }, FRAME);
  controls.update(slice, abilityStatuses(slice));
  assert.equal(fire.dataset.reloading, "true");
  assert.equal(fire.properties.get("--reload"), "1");
  let previous = 1;
  for (let frame = 1; frame < 120; frame += 1) {
    stepSlice(slice, {}, FRAME);
    controls.update(slice, abilityStatuses(slice));
    const shown = Number(fire.properties.get("--reload"));
    assert.ok(shown <= previous, "the sweep only shrinks");
    previous = shown;
    if (fire.dataset.reloading === "false") return frame;
  }
  throw new Error("the sweep never ended");
}

for (const [label, prepare] of [
  ["normal fire", () => {}],
  ["rapid fire", (slice) => applyBonusEffect(slice, "eagle-shield")],
]) {
  test(`the reload sweep ends within one frame of the next possible shot under ${label}`, () => {
    const sweep = framesUntilSweepEnds(prepare);
    const shot = framesUntilNextShot(prepare);
    assert.ok(Math.abs(shot - sweep) <= 1, `sweep ended on frame ${sweep}, shot on frame ${shot}`);
  });
}

test("the sweep is the share of the simulation cooldown that is left", () => {
  assert.equal(reloadRemaining(null), 0);
  assert.equal(reloadRemaining({ fireCooldown: 0, fireRate: 0.5 }), 0);
  assert.equal(reloadRemaining({ fireCooldown: 0.25, fireRate: 0.5 }), 0.5);
  assert.equal(reloadRemaining({ fireCooldown: 2, fireRate: 0.5 }), 1);
});

test("ability buttons show zero, one and two charges", () => {
  const { controls, strike, support } = setup();
  const slice = createSlice();
  for (const [count, label, disabled] of [
    [0, "air support, 0 charges", true],
    [1, "air support, 1 charge", false],
    [2, "air support, 2 charges", false],
  ]) {
    slice.abilityCharges.airSupport = count;
    controls.update(slice, abilityStatuses(slice));
    assert.equal(support.dataset.charges, String(count));
    assert.equal(support.disabled, disabled);
    assert.equal(support.getAttribute("aria-label"), label);
    assert.equal(strike.dataset.charges, "0");
    assert.equal(strike.disabled, true);
  }
});

test("a charged ability that cannot be used keeps its pips and says why", () => {
  const { controls, strike } = setup();
  const slice = createSlice();
  slice.abilityCharges.missileStrike = 1;
  strike.classList.add("pressed");
  controls.update(slice, abilityStatuses(slice));
  assert.equal(strike.dataset.charges, "1");
  assert.equal(strike.disabled, true);
  assert.equal(strike.classList.contains("pressed"), false);
  assert.equal(strike.getAttribute("aria-label"), "missile strike, 1 charge, no target");
});

test("gaining a charge pulses once, and a stage bind or a spent charge does not", () => {
  const { controls, support } = setup();
  const slice = createSlice();
  slice.abilityCharges.airSupport = 1;
  controls.update(slice, abilityStatuses(slice));
  assert.deepEqual(support.added, []);

  applyBonusEffect(slice, "air-support");
  controls.update(slice, abilityStatuses(slice));
  controls.update(slice, abilityStatuses(slice));
  assert.deepEqual(support.added, ["is-gained"]);
  support.dispatch("animationend");
  assert.equal(support.classList.contains("is-gained"), false);

  slice.abilityCharges.airSupport = 0;
  controls.update(slice, abilityStatuses(slice));
  assert.deepEqual(support.added, ["is-gained"]);

  const next = createSlice();
  next.abilityCharges.airSupport = 2;
  controls.update(next, abilityStatuses(next));
  assert.deepEqual(support.added, ["is-gained"]);
});

test("the first touch reveals the controls once and a mouse never does", () => {
  const { root, target, resizes } = setup();
  target.dispatch("pointerdown", { pointerType: "mouse" });
  assert.equal(root.dataset.touch, undefined);
  assert.deepEqual(resizes, []);
  target.dispatch("pointerdown", { pointerType: "touch" });
  target.dispatch("pointerdown", { pointerType: "touch" });
  assert.equal(root.dataset.touch, "true");
  assert.deepEqual(resizes, ["resize"]);
});

test("the nub follows the thumb inside the ring and returns on release", () => {
  const { pad, nub } = setup();
  const arrow = { closest: () => ({}) };
  const centre = { x: 88, y: 352 };

  pad.dispatch("pointerdown", { pointerId: 4, clientX: centre.x, clientY: centre.y - 20, target: arrow });
  assert.equal(nub.style.transform, "translate(0px, -20px)");
  pad.dispatch("pointermove", { pointerId: 9, clientX: centre.x - 20, clientY: centre.y });
  assert.equal(nub.style.transform, "translate(0px, -20px)");
  pad.dispatch("pointermove", { pointerId: 4, clientX: centre.x + 500, clientY: centre.y });
  assert.equal(nub.style.transform, `translate(${NUB_TRAVEL}px, 0px)`);
  pad.dispatch("pointerup", { pointerId: 4 });
  assert.equal(nub.style.transform, "translate(0px, 0px)");

  pad.dispatch("pointerdown", { pointerId: 5, clientX: centre.x, clientY: centre.y, target: { closest: () => null } });
  pad.dispatch("pointermove", { pointerId: 5, clientX: centre.x + 30, clientY: centre.y });
  assert.equal(nub.style.transform, "translate(0px, 0px)");
});

test("every control carries an icon or a chevron and no words", () => {
  const { shell, bomber, missile } = setup();
  assert.equal(shell.innerHTML, iconSvg("shell"));
  assert.equal(bomber.innerHTML, iconSvg("bomber"));
  assert.equal(missile.innerHTML, iconSvg("missile"));
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const markup = html.slice(html.indexOf('<div id="pad"'), html.indexOf('<script type="module"'));
  assert.equal(markup.replace(/<[^>]*>/g, "").trim(), "");
  assert.equal(/#pad|#fire|#special/u.test(html.slice(0, html.indexOf("</style>"))), false);
});
