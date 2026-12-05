import assert from "node:assert/strict";
import test from "node:test";

import { bindGamepad, createInput } from "./input.mjs";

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
