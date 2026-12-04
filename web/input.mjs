import { DIRECTIONS } from "/slice/game-slice.mjs";

const VALID = new Set(Object.keys(DIRECTIONS));

const KEYMAP = {
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
};

export function createInput(note = () => {}) {
  const held = [];
  let queued = 0;
  let strikeQueued = 0;
  let supportQueued = 0;
  const direction = () => (held.length ? held[held.length - 1] : null);
  function press(d) {
    if (!VALID.has(d)) return;
    if (!held.includes(d)) held.push(d);
    if (direction() === d) note("direction", { direction: d });
  }
  function release(d) {
    const before = direction();
    for (let i = held.length - 1; i >= 0; i -= 1) {
      if (held[i] === d) held.splice(i, 1);
    }
    if (direction() !== before) note("direction", { direction: direction() });
  }
  function override(d) {
    held.length = 0;
    if (d) held.push(d);
    note("direction", { direction: direction() });
  }
  function fire() {
    queued += 1;
    note("fire", {});
  }
  function missileStrike() {
    strikeQueued += 1;
    note("missile-strike", {});
  }
  function airSupport() {
    supportQueued += 1;
    note("air-support", {});
  }
  return {
    direction,
    press,
    release,
    override,
    fire,
    missileStrike,
    airSupport,
    action() {
      const fireNow = queued > 0;
      if (fireNow) queued -= 1;
      const strikeNow = strikeQueued > 0;
      if (strikeNow) strikeQueued -= 1;
      const supportNow = supportQueued > 0;
      if (supportNow) supportQueued -= 1;
      return { direction: direction(), fire: fireNow, missileStrike: strikeNow, airSupport: supportNow };
    },
    state() {
      return { held: [...held], queued, strikeQueued, supportQueued };
    },
    async run(script) {
      for (const segment of script) {
        override(segment.direction ?? null);
        if (segment.fire) fire();
        if (segment.missileStrike) missileStrike();
        if (segment.airSupport) airSupport();
        note("segment", {
          for: segment.for,
          direction: segment.direction ?? null,
          fire: !!segment.fire,
          missileStrike: !!segment.missileStrike,
          airSupport: !!segment.airSupport,
        });
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, segment.for ?? 0) * 1000));
      }
    },
  };
}

export function bindKeyboard(input, target = window, isActive = () => true) {
  target.addEventListener("keydown", (event) => {
    if (!isActive()) return;
    const d = KEYMAP[event.code];
    if (d) {
      event.preventDefault();
      if (!event.repeat) input.press(d);
      return;
    }
    if ((event.code === "Space" || event.code === "Enter") && !event.repeat) {
      event.preventDefault();
      input.fire();
      return;
    }
    if (event.code === "KeyM" && !event.repeat) {
      event.preventDefault();
      input.missileStrike?.();
      return;
    }
    if (event.code === "KeyN" && !event.repeat) {
      event.preventDefault();
      input.airSupport?.();
    }
  });
  target.addEventListener("keyup", (event) => {
    const d = KEYMAP[event.code];
    if (d) {
      event.preventDefault();
      input.release(d);
    }
  });
  target.addEventListener("blur", () => input.override(null));
}

export function bindPad(input, pad, fireButton) {
  for (const el of pad.querySelectorAll("[data-dir]")) {
    const d = el.dataset.dir;
    el.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      el.setPointerCapture?.(event.pointerId);
      input.press(d);
    });
    const up = (event) => {
      event.preventDefault();
      input.release(d);
    };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }
  fireButton.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    input.fire();
  });
}
