import assert from "node:assert/strict";
import test from "node:test";

import { bindGamepad, bindPad, createInput } from "./input.mjs";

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
  const el = {
    dataset: {},
    listeners,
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
    releasePointerCapture() {},
  };
  return el;
}

function padDom() {
  const pad = fakeElement({ left: 16, top: 194, right: 196, bottom: 374 });
  const arrows = {
    up: fakeElement({ left: 78, top: 194, right: 134, bottom: 250 }),
    left: fakeElement({ left: 16, top: 256, right: 72, bottom: 312 }),
    right: fakeElement({ left: 140, top: 256, right: 196, bottom: 312 }),
    down: fakeElement({ left: 78, top: 318, right: 134, bottom: 374 }),
  };
  for (const [d, el] of Object.entries(arrows)) el.dataset.dir = d;
  pad.querySelectorAll = (sel) => (sel === "[data-dir]" ? Object.values(arrows) : []);
  const fire = fakeElement({ left: 732, top: 278, right: 828, bottom: 374 });
  const special = fakeElement({ left: 732, top: 170, right: 828, bottom: 266 });
  special.querySelectorAll = () => [];
  return { pad, arrows, fire, special };
}

const touch = (pointerId, x, y) => ({ pointerId, clientX: x, clientY: y, pointerType: "touch" });

test("a thumb drag across the pad switches direction and keeps it through gutters", () => {
  const { pad, arrows, fire, special } = padDom();
  const input = createInput();
  bindPad(input, pad, fire, special);

  arrows.up.dispatch("pointerdown", touch(1, 106, 222));
  assert.equal(input.action().direction, "up");
  assert.equal(arrows.up.classList.contains("pressed"), true);

  arrows.up.dispatch("pointermove", touch(1, 106, 253));
  assert.equal(input.direction(), "up");
  assert.equal(arrows.up.classList.contains("pressed"), true);

  arrows.up.dispatch("pointermove", touch(1, 168, 284));
  assert.equal(input.direction(), "right");
  assert.equal(arrows.up.classList.contains("pressed"), false);
  assert.equal(arrows.right.classList.contains("pressed"), true);

  arrows.up.dispatch("pointermove", touch(1, 106, 315));
  assert.equal(input.direction(), "right");

  arrows.up.dispatch("pointermove", touch(1, 106, 346));
  assert.equal(input.direction(), "down");

  arrows.up.dispatch("pointermove", touch(1, 44, 284));
  assert.equal(input.direction(), "left");
  assert.equal(arrows.down.classList.contains("pressed"), false);
  assert.equal(arrows.left.classList.contains("pressed"), true);

  arrows.up.dispatch("pointerup", touch(1, 44, 284));
  assert.equal(input.direction(), null);
  for (const el of Object.values(arrows)) assert.equal(el.classList.contains("pressed"), false);
});

test("dragging outside the pad releases until the stroke ends", () => {
  const { pad, arrows, fire, special } = padDom();
  const input = createInput();
  bindPad(input, pad, fire, special);

  arrows.up.dispatch("pointerdown", touch(2, 106, 222));
  arrows.up.dispatch("pointermove", touch(2, 400, 120));
  assert.equal(input.direction(), null);
  for (const el of Object.values(arrows)) assert.equal(el.classList.contains("pressed"), false);

  arrows.up.dispatch("pointermove", touch(2, 106, 346));
  assert.equal(input.direction(), "down");
  assert.equal(arrows.down.classList.contains("pressed"), true);

  arrows.up.dispatch("pointercancel", touch(2, 106, 346));
  assert.equal(input.direction(), null);
  assert.equal(arrows.down.classList.contains("pressed"), false);
});

test("capture loss releases the held direction, not only the highlight", () => {
  const { pad, arrows, fire, special } = padDom();
  const input = createInput();
  bindPad(input, pad, fire, special);

  arrows.up.dispatch("pointerdown", touch(3, 106, 222));
  arrows.up.dispatch("pointermove", touch(3, 168, 284));
  assert.equal(input.direction(), "right");

  arrows.up.dispatch("lostpointercapture", touch(3, 168, 284));
  assert.equal(input.direction(), null);
  for (const el of Object.values(arrows)) assert.equal(el.classList.contains("pressed"), false);
});

test("a second finger fires and steers independently of the first", () => {
  const { pad, arrows, fire, special } = padDom();
  const input = createInput();
  bindPad(input, pad, fire, special);

  arrows.up.dispatch("pointerdown", touch(1, 106, 222));
  fire.dispatch("pointerdown", touch(2, 780, 326));
  assert.deepEqual(input.action(), { direction: "up", fire: true, missileStrike: false, airSupport: false });
  assert.equal(input.direction(), "up");
  fire.dispatch("pointerup", touch(2, 780, 326));

  arrows.left.dispatch("pointerdown", touch(2, 44, 284));
  assert.equal(input.direction(), "left");
  arrows.up.dispatch("pointerup", touch(1, 106, 222));
  assert.equal(input.direction(), "left");
  arrows.left.dispatch("pointerup", touch(2, 44, 284));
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
