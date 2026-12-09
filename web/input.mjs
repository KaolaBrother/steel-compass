import { DIRECTIONS } from "../slice/game-slice.mjs";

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
    if (strikeQueued < 1) strikeQueued += 1;
    note("missile-strike", {});
  }
  function airSupport() {
    if (supportQueued < 1) supportQueued += 1;
    note("air-support", {});
  }
  function flush() {
    const before = direction();
    held.length = 0;
    queued = 0;
    strikeQueued = 0;
    supportQueued = 0;
    if (before !== null) note("direction", { direction: null });
  }
  return {
    direction,
    press,
    release,
    override,
    flush,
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
    async run(script, active = () => true) {
      for (const segment of script) {
        if (active()) {
          override(segment.direction ?? null);
          if (segment.fire) fire();
          if (segment.missileStrike) missileStrike();
          if (segment.airSupport) airSupport();
        }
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

const GAMEPAD_DEADZONE = 0.5;
const GAMEPAD_CONFIRM = 0;
const GAMEPAD_BUTTONS = { 12: "up", 13: "down", 14: "left", 15: "right" };

function gamepadDirections(pad) {
  const held = { up: false, down: false, left: false, right: false };
  if (!pad) return held;
  for (const [index, direction] of Object.entries(GAMEPAD_BUTTONS)) {
    if (pad.buttons?.[index]?.pressed === true) held[direction] = true;
  }
  const [axisX = 0, axisY = 0] = pad.axes ?? [];
  if (axisX < -GAMEPAD_DEADZONE) held.left = true;
  if (axisX > GAMEPAD_DEADZONE) held.right = true;
  if (axisY < -GAMEPAD_DEADZONE) held.up = true;
  if (axisY > GAMEPAD_DEADZONE) held.down = true;
  return held;
}

export function bindGamepad(input, { active = () => true, navigate = () => {}, confirm = () => {} } = {}) {
  const held = { up: false, down: false, left: false, right: false, confirm: false };
  let wasActive = null;
  function firstPad() {
    if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return null;
    for (const pad of navigator.getGamepads()) {
      if (pad && pad.connected) return pad;
    }
    return null;
  }
  function releaseAll() {
    for (const direction of ["up", "down", "left", "right"]) {
      if (held[direction]) {
        held[direction] = false;
        input.release(direction);
      }
    }
  }
  return {
    poll() {
      const pad = firstPad();
      const directions = gamepadDirections(pad);
      const confirmHeld = pad?.buttons?.[GAMEPAD_CONFIRM]?.pressed === true;
      const playing = active();
      if (playing !== wasActive) releaseAll();
      wasActive = playing;
      if (playing) {
        for (const direction of Object.values(GAMEPAD_BUTTONS)) {
          if (directions[direction] && !held[direction]) {
            held[direction] = true;
            input.press(direction);
          } else if (!directions[direction] && held[direction]) {
            held[direction] = false;
            input.release(direction);
          }
        }
        if (confirmHeld && !held.confirm) input.fire();
      } else {
        for (const direction of Object.values(GAMEPAD_BUTTONS)) {
          if (directions[direction] && !held[direction]) navigate(direction);
          held[direction] = directions[direction];
        }
        if (confirmHeld && !held.confirm) confirm();
      }
      held.confirm = confirmHeld;
    },
    reset() {
      releaseAll();
      held.confirm = false;
    },
  };
}

const PAD_ACTIONS = { "missile-strike": "missileStrike", "air-support": "airSupport" };

function markPressed(el, pressed) {
  el.classList.toggle("pressed", pressed);
}

export const STICK = Object.freeze({ radius: 52, deadzone: 0.16, hysteresis: 8 });

const HEADINGS = Object.freeze({ right: 0, down: 90, left: 180, up: 270 });

export function stickHeading(dx, dy, previous = null) {
  if (Math.hypot(dx, dy) <= STICK.radius * STICK.deadzone) return null;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const off = (heading) => Math.abs(((angle - HEADINGS[heading] + 540) % 360) - 180);
  if (previous && off(previous) <= 45 + STICK.hysteresis) return previous;
  return Object.keys(HEADINGS).reduce((best, heading) => (off(heading) < off(best) ? heading : best));
}

function bindStick(input, zone) {
  const pad = zone.querySelector("#pad");
  const base = pad.querySelector(".pad-base");
  const nub = pad.querySelector(".pad-nub");
  let stick = null;
  const place = (el, x, y) => {
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  };
  const steer = (heading) => {
    if (heading === stick.heading) return;
    if (heading) input.press(heading);
    if (stick.heading) input.release(stick.heading);
    stick.heading = heading;
    pad.dataset.heading = heading ?? "";
  };
  const track = (event) => {
    const dx = event.clientX - stick.x;
    const dy = event.clientY - stick.y;
    const scale = Math.min(1, STICK.radius / (Math.hypot(dx, dy) || 1));
    place(nub, dx * scale, dy * scale);
    steer(stickHeading(dx, dy, stick.heading));
  };
  const drop = (event) => {
    if (event.pointerId !== stick?.pointerId) return;
    event.preventDefault();
    steer(null);
    stick = null;
    pad.dataset.active = "false";
    place(base, 0, 0);
    place(nub, 0, 0);
  };
  zone.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    if (stick) return;
    const r = pad.getBoundingClientRect();
    const centre = { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
    const onRing = Math.hypot(event.clientX - centre.x, event.clientY - centre.y) <= (r.right - r.left) / 2;
    const origin = onRing ? centre : { x: event.clientX, y: event.clientY };
    stick = { pointerId: event.pointerId, x: origin.x, y: origin.y, heading: null };
    zone.setPointerCapture?.(event.pointerId);
    pad.dataset.active = "true";
    place(base, origin.x - centre.x, origin.y - centre.y);
    track(event);
  });
  zone.addEventListener("pointermove", (event) => {
    if (event.pointerId === stick?.pointerId) track(event);
  });
  zone.addEventListener("pointerup", drop);
  zone.addEventListener("pointercancel", drop);
  zone.addEventListener("lostpointercapture", drop);
  zone.addEventListener("contextmenu", (event) => event.preventDefault());
}

export function bindPad(input, zone, fireButton, specials) {
  bindStick(input, zone);
  fireButton.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    markPressed(fireButton, true);
    input.fire();
  });
  const fireUp = () => markPressed(fireButton, false);
  fireButton.addEventListener("pointerup", fireUp);
  fireButton.addEventListener("pointercancel", fireUp);
  fireButton.addEventListener("lostpointercapture", fireUp);
  for (const el of specials?.querySelectorAll("[data-action]") ?? []) {
    const name = PAD_ACTIONS[el.dataset.action];
    if (!name) continue;
    el.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      markPressed(el, true);
      input[name]?.();
    });
    const specialUp = () => markPressed(el, false);
    el.addEventListener("pointerup", specialUp);
    el.addEventListener("pointercancel", specialUp);
    el.addEventListener("lostpointercapture", specialUp);
  }
}
