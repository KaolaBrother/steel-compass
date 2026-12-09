import assert from "node:assert/strict";
import test from "node:test";

import { STICK, bindGamepad, bindPad, createInput, stickHeading } from "./input.mjs";

function padFixture() {
  return {
    connected: true,
    axes: [0, 0],
    buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
  };
}

function setButton(pad, index, pressed) {
  pad.buttons[index].pressed = pressed;
  pad.buttons[index].value = pressed ? 1 : 0;
}

function usePad(pad) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { getGamepads: () => [pad] },
  });
  return () => {
    if (original) {
      Object.defineProperty(globalThis, "navigator", original);
    } else {
      delete globalThis.navigator;
    }
  };
}

test("standard gamepad d-pad drives each play direction and releases", () => {
  const input = createInput();
  const pad = padFixture();
  const restore = usePad(pad);
  const gamepad = bindGamepad(input, { active: () => true });
  try {
    for (const [index, direction] of [
      [12, "up"],
      [13, "down"],
      [14, "left"],
      [15, "right"],
    ]) {
      setButton(pad, index, true);
      gamepad.poll();
      assert.equal(input.direction(), direction);
      setButton(pad, index, false);
      gamepad.poll();
      assert.equal(input.direction(), null);
    }
  } finally {
    restore();
  }
});

test("standard gamepad d-pad navigates each menu direction", () => {
  const navigations = [];
  const pad = padFixture();
  const restore = usePad(pad);
  const gamepad = bindGamepad(createInput(), {
    active: () => false,
    navigate: (direction) => navigations.push(direction),
  });
  try {
    for (const [index, direction] of [
      [12, "up"],
      [13, "down"],
      [14, "left"],
      [15, "right"],
    ]) {
      setButton(pad, index, true);
      gamepad.poll();
      setButton(pad, index, false);
      gamepad.poll();
    }
    assert.deepEqual(navigations, ["up", "down", "left", "right"]);
  } finally {
    restore();
  }
});

test("gamepad stick button 11 does not navigate or drive", () => {
  const input = createInput();
  const navigations = [];
  const pad = padFixture();
  const restore = usePad(pad);
  let playing = false;
  const gamepad = bindGamepad(input, {
    active: () => playing,
    navigate: (direction) => navigations.push(direction),
  });
  try {
    setButton(pad, 11, true);
    gamepad.poll();
    playing = true;
    gamepad.poll();
    assert.equal(input.direction(), null);
    assert.deepEqual(navigations, []);
    setButton(pad, 11, false);
    gamepad.poll();
  } finally {
    restore();
  }
});

test("gamepad button A confirms once in menus and fires once in play", () => {
  const input = createInput();
  const confirms = [];
  const pad = padFixture();
  const restore = usePad(pad);
  let playing = false;
  const gamepad = bindGamepad(input, {
    active: () => playing,
    confirm: () => confirms.push("confirm"),
  });
  try {
    setButton(pad, 0, true);
    gamepad.poll();
    gamepad.poll();
    assert.deepEqual(confirms, ["confirm"]);
    setButton(pad, 0, false);
    gamepad.poll();

    playing = true;
    gamepad.poll();
    setButton(pad, 0, true);
    gamepad.poll();
    assert.equal(input.action().fire, true);
    gamepad.poll();
    assert.equal(input.action().fire, false);
    setButton(pad, 0, false);
    gamepad.poll();
  } finally {
    restore();
  }
});

test("gamepad menu confirm enters play and the d-pad drives the tank", () => {
  const input = createInput();
  const navigations = [];
  const confirms = [];
  const pad = padFixture();
  const restore = usePad(pad);
  let playing = false;
  const gamepad = bindGamepad(input, {
    active: () => playing,
    navigate: (direction) => navigations.push(direction),
    confirm: () => {
      confirms.push("confirm");
      playing = true;
    },
  });
  try {
    setButton(pad, 13, true);
    gamepad.poll();
    setButton(pad, 13, false);
    gamepad.poll();
    assert.deepEqual(navigations, ["down"]);

    setButton(pad, 0, true);
    gamepad.poll();
    assert.deepEqual(confirms, ["confirm"]);
    assert.equal(playing, true);
    setButton(pad, 0, false);
    gamepad.poll();
    assert.equal(input.action().fire, false);

    setButton(pad, 12, true);
    gamepad.poll();
    assert.equal(input.direction(), "up");
    setButton(pad, 12, false);
    gamepad.poll();
    assert.equal(input.direction(), null);
  } finally {
    restore();
  }
});

test("the left stick keeps the half dead zone", () => {
  const input = createInput();
  const pad = padFixture();
  const restore = usePad(pad);
  const gamepad = bindGamepad(input, { active: () => true });
  try {
    pad.axes = [0.4, 0];
    gamepad.poll();
    assert.equal(input.direction(), null);

    pad.axes = [-0.6, 0];
    gamepad.poll();
    assert.equal(input.direction(), "left");

    pad.axes = [0, 0.6];
    gamepad.poll();
    assert.equal(input.direction(), "down");

    pad.axes = [0, -0.6];
    gamepad.poll();
    assert.equal(input.direction(), "up");

    pad.axes = [0.6, 0];
    gamepad.poll();
    assert.equal(input.direction(), "right");

    pad.axes = [0, 0];
    gamepad.poll();
    assert.equal(input.direction(), null);
  } finally {
    restore();
  }
});

function fakeElement(rect) {
  const listeners = new Map();
  const classes = new Set();
  return {
    dataset: {},
    style: { transform: "" },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, event) {
      for (const fn of listeners.get(type) ?? []) fn({ preventDefault() {}, ...event });
    },
    classList: {
      toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
      contains: (name) => classes.has(name),
    },
    getBoundingClientRect: () => rect,
    setPointerCapture() {},
    querySelectorAll: () => [],
  };
}

const CENTRE = { x: 88, y: 352 };

function padDom(note) {
  const base = fakeElement();
  const nub = fakeElement();
  const pad = fakeElement({ left: 16, top: 280, right: 160, bottom: 424 });
  pad.querySelector = (selector) => ({ ".pad-base": base, ".pad-nub": nub })[selector];
  const zone = fakeElement({ left: 0, top: 100, right: 202, bottom: 440 });
  zone.querySelector = () => pad;
  const fire = fakeElement();
  const strike = fakeElement();
  strike.dataset.action = "missile-strike";
  const support = fakeElement();
  support.dataset.action = "air-support";
  const special = fakeElement();
  special.querySelectorAll = () => [strike, support];
  const input = createInput(note);
  bindPad(input, zone, fire, special);
  return { input, zone, pad, base, nub, fire, strike, support };
}

const touch = (pointerId, x, y) => ({ pointerId, clientX: x, clientY: y, pointerType: "touch" });

function at(pointerId, degrees, distance = 40, from = CENTRE) {
  const radians = (degrees * Math.PI) / 180;
  return touch(pointerId, from.x + Math.cos(radians) * distance, from.y + Math.sin(radians) * distance);
}

const nearest = (degrees) => ["right", "down", "left", "up"][Math.round((((degrees % 360) + 360) % 360) / 90) % 4];

test("the heading is the nearest cardinal at every angle", () => {
  for (let degrees = 0; degrees < 360; degrees += 1) {
    if (degrees % 90 === 45) continue;
    const radians = (degrees * Math.PI) / 180;
    assert.equal(stickHeading(Math.cos(radians) * 40, Math.sin(radians) * 40), nearest(degrees), `${degrees} deg`);
  }
});

test("the dead zone is a share of the stick radius and releases the heading", () => {
  assert.ok(STICK.deadzone >= 0.14 && STICK.deadzone <= 0.18);
  const edge = STICK.radius * STICK.deadzone;
  assert.equal(stickHeading(0, 0, "up"), null);
  assert.equal(stickHeading(edge - 0.5, 0, "right"), null);
  assert.equal(stickHeading(edge + 0.5, 0), "right");

  const { input, zone } = padDom();
  zone.dispatch("pointerdown", at(1, 0, 0));
  assert.equal(input.direction(), null);
  zone.dispatch("pointermove", at(1, -90, 30));
  assert.equal(input.direction(), "up");
  zone.dispatch("pointermove", at(1, -90, edge - 1));
  assert.equal(input.direction(), null);
  zone.dispatch("pointermove", at(1, 90, 30));
  assert.equal(input.direction(), "down");
});

for (const [label, step] of [["clockwise", 1], ["anticlockwise", -1]]) {
  test(`a ${label} roll steps through all four headings without a gap or a reversal`, () => {
    const seen = [];
    const { input, zone } = padDom((type, detail) => {
      if (type === "direction") seen.push(detail.direction);
    });
    zone.dispatch("pointerdown", at(1, 0));
    for (let turned = 1; turned <= 360; turned += 1) {
      zone.dispatch("pointermove", at(1, turned * step));
      assert.notEqual(input.direction(), null, `${turned} deg`);
    }
    const order = step > 0 ? ["right", "down", "left", "up", "right"] : ["right", "up", "left", "down", "right"];
    assert.deepEqual(seen.filter((direction, index) => direction !== seen[index - 1]), order);
    assert.equal(input.state().held.length, 1);
  });
}

test("jitter on a diagonal keeps the held heading until it clearly leaves", () => {
  const changes = [];
  const { input, zone } = padDom((type, detail) => {
    if (type === "direction") changes.push(detail.direction);
  });
  zone.dispatch("pointerdown", at(1, 0));
  for (const degrees of [44, 46, 43, 48, 45, 45 + STICK.hysteresis - 1]) {
    zone.dispatch("pointermove", at(1, degrees));
    assert.equal(input.direction(), "right", `${degrees} deg`);
  }
  zone.dispatch("pointermove", at(1, 45 + STICK.hysteresis + 1));
  assert.equal(input.direction(), "down");
  for (const degrees of [46, 44, 45 - STICK.hysteresis + 1]) {
    zone.dispatch("pointermove", at(1, degrees));
    assert.equal(input.direction(), "down", `${degrees} deg`);
  }
  zone.dispatch("pointermove", at(1, 45 - STICK.hysteresis - 1));
  assert.equal(input.direction(), "right");
  assert.deepEqual(changes.filter((direction, index) => direction !== changes[index - 1]), ["right", "down", "right"]);
});

test("the knob follows the thumb to the stick radius and returns on release", () => {
  const { input, zone, pad, base, nub } = padDom();
  zone.dispatch("pointerdown", at(4, -90, 20));
  assert.equal(base.style.transform, "translate(0px, 0px)");
  assert.equal(nub.style.transform, "translate(0px, -20px)");
  assert.equal(pad.dataset.active, "true");
  assert.equal(pad.dataset.heading, "up");
  zone.dispatch("pointermove", at(4, 30, 20));
  assert.equal(nub.style.transform, "translate(17px, 10px)");
  zone.dispatch("pointermove", at(4, 0, 500));
  assert.equal(nub.style.transform, `translate(${STICK.radius}px, 0px)`);
  assert.equal(input.direction(), "right");
  assert.equal(pad.dataset.heading, "right");
  zone.dispatch("pointerup", at(4, 0, 500));
  assert.equal(nub.style.transform, "translate(0px, 0px)");
  assert.equal(pad.dataset.active, "false");
  assert.equal(pad.dataset.heading, "");
  assert.equal(input.direction(), null);
});

test("a touch away from the ring anchors the stick where the thumb landed", () => {
  const { input, zone, base, nub } = padDom();
  const landed = { x: 150, y: 180 };
  zone.dispatch("pointerdown", touch(1, landed.x, landed.y));
  assert.equal(input.direction(), null);
  assert.equal(base.style.transform, `translate(${landed.x - CENTRE.x}px, ${landed.y - CENTRE.y}px)`);
  assert.equal(nub.style.transform, "translate(0px, 0px)");
  zone.dispatch("pointermove", at(1, 180, 30, landed));
  assert.equal(input.direction(), "left");
  zone.dispatch("pointerup", at(1, 180, 30, landed));
  assert.equal(base.style.transform, "translate(0px, 0px)");
});

test("cancel and capture loss release the heading and centre the knob", () => {
  for (const ending of ["pointercancel", "lostpointercapture"]) {
    const { input, zone, nub } = padDom();
    zone.dispatch("pointerdown", at(3, 0));
    assert.equal(input.direction(), "right");
    zone.dispatch(ending, at(3, 0));
    assert.equal(input.direction(), null);
    assert.equal(nub.style.transform, "translate(0px, 0px)");
    zone.dispatch("pointermove", at(3, 90));
    assert.equal(input.direction(), null);
  }
});

test("a second finger on the stick zone neither steers nor releases the first", () => {
  const { input, zone } = padDom();
  zone.dispatch("pointerdown", at(1, -90));
  zone.dispatch("pointerdown", at(2, 180));
  zone.dispatch("pointermove", at(2, 90));
  assert.equal(input.direction(), "up");
  zone.dispatch("pointerup", at(2, 90));
  assert.equal(input.direction(), "up");
  zone.dispatch("pointerup", at(1, -90));
  assert.equal(input.direction(), null);
});

test("fire, air support and missile strike work while the stick is held", () => {
  const { input, zone, fire, strike, support } = padDom();
  zone.dispatch("pointerdown", at(1, -90));
  fire.dispatch("pointerdown", touch(2, 780, 326));
  strike.dispatch("pointerdown", touch(3, 700, 326));
  support.dispatch("pointerdown", touch(4, 780, 240));
  assert.deepEqual(input.action(), { direction: "up", fire: true, missileStrike: true, airSupport: true });
  zone.dispatch("pointermove", at(1, 0));
  assert.equal(input.direction(), "right");
  fire.dispatch("pointerup", touch(2, 780, 326));
  fire.dispatch("lostpointercapture", touch(2, 780, 326));
  assert.equal(input.direction(), "right");
  zone.dispatch("pointerup", at(1, 0));
  assert.equal(input.direction(), null);
});

test("flush drops held directions and every queued request", () => {
  const input = createInput();
  input.press("up");
  input.fire();
  input.missileStrike();
  input.airSupport();
  input.flush();
  assert.equal(input.direction(), null);
  assert.deepEqual(input.state(), { held: [], queued: 0, strikeQueued: 0, supportQueued: 0 });
  assert.deepEqual(input.action(), { direction: null, fire: false, missileStrike: false, airSupport: false });
});

test("repeated ability taps collapse into one queued request", () => {
  const input = createInput();
  input.missileStrike();
  input.missileStrike();
  input.airSupport();
  input.airSupport();
  assert.deepEqual(input.action(), { direction: null, fire: false, missileStrike: true, airSupport: true });
  assert.deepEqual(input.action(), { direction: null, fire: false, missileStrike: false, airSupport: false });
});

test("replay segments share the in-play gate so out-of-play requests never land", async () => {
  const live = createInput();
  await live.run([{ for: 0, direction: "up", fire: true, missileStrike: true }], () => true);
  assert.deepEqual(live.action(), { direction: "up", fire: true, missileStrike: true, airSupport: false });

  const paused = createInput();
  await paused.run(
    [{ for: 0, direction: "up", fire: true, missileStrike: true, airSupport: true }],
    () => false,
  );
  assert.deepEqual(paused.state(), { held: [], queued: 0, strikeQueued: 0, supportQueued: 0 });

  const toggling = createInput();
  let active = true;
  await toggling.run(
    [
      { for: 0, direction: "up" },
      { for: 0, fire: true, missileStrike: true },
    ],
    () => {
      const now = active;
      active = false;
      return now;
    },
  );
  assert.equal(toggling.direction(), "up");
  assert.deepEqual(toggling.action(), { direction: "up", fire: false, missileStrike: false, airSupport: false });
});
