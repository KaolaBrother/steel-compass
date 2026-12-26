import { bindEventGuards } from "../event-guards.mjs";

const AXIS = 127;

export const ARENA_INPUT = Object.freeze({
  axis: AXIS,
  deadzone: 0.16,
  stickRadius: 52,
  ease: 0.05,
  padButtons: Object.freeze({ fire: 7, ability: 6, support: 2, command: 3 }),
});

const KEY_DIRS = Object.freeze({
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
});
const DIR_VEC = Object.freeze({ up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] });
const TOUCH_POINTERS = new Set(["touch", "pen"]);
const SHIFT_CODES = new Set(["ShiftLeft", "ShiftRight"]);

const clampUnit = (v) => Math.max(-1, Math.min(1, v));
const quantize = (v) => Math.round(clampUnit(v) * AXIS) + 0;

export function analogVector(x, y, deadzone) {
  const len = Math.hypot(x, y);
  if (!(len > deadzone)) return { x: 0, y: 0 };
  const m = Math.min(1, (len - deadzone) / (1 - deadzone));
  return { x: (x / len) * m, y: (y / len) * m };
}

export function aimVector(x, y, deadzone) {
  const len = Math.hypot(x, y);
  if (!(len > deadzone)) return null;
  return { x: x / len, y: y / len };
}

function firstPad() {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return null;
  for (const pad of navigator.getGamepads()) {
    if (pad && pad.connected) return pad;
  }
  return null;
}

function padButton(pad, index) {
  const b = pad?.buttons?.[index];
  return b === undefined || b === null ? false : b.pressed === true || (b.value ?? 0) > 0.4;
}

export function createArenaInput(options = {}) {
  const target = options.target ?? (typeof window !== "undefined" ? window : null);
  const root = options.root ?? (typeof document !== "undefined" ? document.body : null);
  const orders = options.orders;
  const controls = options.controls ?? null;
  const deadzone = options.deadzone ?? ARENA_INPUT.deadzone;
  const stickRadius = options.stickRadius ?? ARENA_INPUT.stickRadius;
  const ease = options.ease ?? ARENA_INPUT.ease;
  const now = options.now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));

  const keys = new Set();
  const eased = { x: 0, y: 0 };
  const mouse = { ability: false };
  const pad = { move: { x: 0, y: 0 }, aim: null, fire: false, ability: false, support: false, connected: false };
  let space = false;
  let shift = false;
  let supportKey = false;
  let touchAbility = false;
  let touchSupport = false;
  let commandKey = false;
  let touchCommand = false;
  let fireButton = null;
  let padFireWas = false;
  let stick = null;
  let pick = null;
  let lastT = null;
  const touchZones = [];

  function dropStick() {
    stick = null;
    if (controls?.move) controls.move.dataset.active = "false";
  }

  function dropFire() {
    fireButton = null;
    if (controls?.fire) controls.fire.dataset.active = "false";
  }

  function dropLostTouches(event) {
    for (const [zone, drop] of touchZones) {
      if (![...event.touches].some((touch) => zone.contains(touch.target))) drop();
    }
  }

  function resetHeld() {
    orders?.reset();
    keys.clear();
    eased.x = 0;
    eased.y = 0;
    space = false;
    shift = false;
    supportKey = false;
    touchAbility = false;
    touchSupport = false;
    commandKey = false;
    touchCommand = false;
    mouse.ability = false;
    dropStick();
    dropFire();
    padFireWas = false;
    for (const b of [controls?.ability, controls?.support, controls?.command]) b?.classList.toggle("pressed", false);
  }

  const unbinders = [];
  const on = (el, type, fn, opts) => {
    el.addEventListener(type, fn, opts);
    unbinders.push(() => el.removeEventListener(type, fn, opts));
  };

  if (target) {
    unbinders.push(bindEventGuards(target));
    const reveal = (event) => {
      if (!TOUCH_POINTERS.has(event.pointerType)) return;
      target.removeEventListener("pointerdown", reveal, true);
      if (root) root.dataset.touch = "true";
    };
    target.addEventListener("pointerdown", reveal, true);
    unbinders.push(() => target.removeEventListener("pointerdown", reveal, true));

    on(target, "keydown", (event) => {
      if (event.key === "Meta") keys.clear();
      if (event.metaKey) return;
      const d = KEY_DIRS[event.code];
      if (d) {
        event.preventDefault();
        keys.add(d);
        return;
      }
      if (event.code === "Space") {
        event.preventDefault();
        if (!event.repeat) {
          space = true;
          orders?.fire();
        }
        return;
      }
      if (SHIFT_CODES.has(event.code)) {
        shift = true;
        return;
      }
      if (event.code === "KeyQ") {
        event.preventDefault();
        supportKey = true;
        return;
      }
      if (event.code === "KeyE") {
        event.preventDefault();
        commandKey = true;
      }
    });
    on(target, "keyup", (event) => {
      const d = KEY_DIRS[event.code];
      if (d) {
        event.preventDefault();
        keys.delete(d);
        return;
      }
      if (event.code === "Space") {
        space = false;
        return;
      }
      if (SHIFT_CODES.has(event.code)) {
        shift = false;
        return;
      }
      if (event.code === "KeyQ") {
        event.preventDefault();
        supportKey = false;
        return;
      }
      if (event.code === "KeyE") {
        event.preventDefault();
        commandKey = false;
      }
    });
    on(target, "blur", resetHeld);
    for (const type of ["touchstart", "touchend", "touchcancel"]) on(target, type, dropLostTouches, { capture: true, passive: true });
    on(target, "pointerdown", (event) => {
      if (event.target !== controls?.field) return;
      if (event.button === 0) orders?.tap(event.clientX, event.clientY, event.pointerType !== "mouse");
      if (event.pointerType !== "mouse") return;
      if (event.button === 2) mouse.ability = true;
    });
    on(target, "pointerup", (event) => {
      if (event.pointerType !== "mouse") return;
      if (event.button === 2) mouse.ability = false;
    });
  }

  if (controls?.move) {
    const zone = controls.move;
    on(zone, "pointerdown", (event) => {
      event.preventDefault();
      stick = { pointerId: event.pointerId, ox: event.clientX, oy: event.clientY, dx: 0, dy: 0 };
      zone.setPointerCapture?.(event.pointerId);
      zone.dataset.active = "true";
    });
    on(zone, "pointermove", (event) => {
      if (event.pointerId !== stick?.pointerId) return;
      let dx = event.clientX - stick.ox;
      let dy = event.clientY - stick.oy;
      const len = Math.hypot(dx, dy);
      if (len > stickRadius) {
        dx *= stickRadius / len;
        dy *= stickRadius / len;
      }
      stick.dx = dx;
      stick.dy = dy;
    });
    const drop = (event) => {
      if (event.pointerId !== stick?.pointerId) return;
      event.preventDefault?.();
      dropStick();
    };
    on(zone, "pointerup", drop);
    on(zone, "pointercancel", drop);
    on(zone, "lostpointercapture", drop);
    touchZones.push([zone, dropStick]);
  }

  if (controls?.fire) {
    const zone = controls.fire;
    on(zone, "pointerdown", (event) => {
      event.preventDefault();
      fireButton = event.pointerId;
      zone.setPointerCapture?.(event.pointerId);
      zone.dataset.active = "true";
      orders?.fire();
    });
    const drop = (event) => {
      if (event.pointerId !== fireButton) return;
      event.preventDefault?.();
      dropFire();
    };
    on(zone, "pointerup", drop);
    on(zone, "pointercancel", drop);
    on(zone, "lostpointercapture", drop);
    touchZones.push([zone, dropFire]);
  }

  for (const [el, set] of [
    [controls?.ability, (v) => (touchAbility = v)],
    [controls?.support, (v) => (touchSupport = v)],
    [controls?.command, (v) => (touchCommand = v)],
  ]) {
    if (!el) continue;
    on(el, "pointerdown", (event) => {
      event.preventDefault();
      el.setPointerCapture?.(event.pointerId);
      set(true);
      el.classList.toggle("pressed", true);
    });
    const off = () => {
      set(false);
      el.classList.toggle("pressed", false);
    };
    on(el, "pointerup", off);
    on(el, "pointercancel", off);
    on(el, "lostpointercapture", off);
    touchZones.push([el, off]);
  }

  function action(t = now()) {
    const dt = lastT === null ? 0 : Math.min(0.1, Math.max(0, (t - lastT) / 1000));
    lastT = t;
    let kx = 0;
    let ky = 0;
    for (const d of keys) {
      kx += DIR_VEC[d][0];
      ky += DIR_VEC[d][1];
    }
    const kl = Math.hypot(kx, ky);
    if (kl > 0) {
      kx /= kl;
      ky /= kl;
    }
    const k = ease > 0 ? 1 - Math.exp(-dt / ease) : 1;
    eased.x += (kx - eased.x) * k;
    eased.y += (ky - eased.y) * k;

    const gp = firstPad();
    const padMove = gp ? analogVector(gp.axes?.[0] ?? 0, gp.axes?.[1] ?? 0, deadzone) : { x: 0, y: 0 };
    const padAim = gp ? aimVector(gp.axes?.[2] ?? 0, gp.axes?.[3] ?? 0, deadzone) : null;
    const padFire = padButton(gp, ARENA_INPUT.padButtons.fire);
    const padAbility = padButton(gp, ARENA_INPUT.padButtons.ability);
    const padSupport = padButton(gp, ARENA_INPUT.padButtons.support);
    if (padFire && !padFireWas) orders?.fire();
    padFireWas = padFire;
    pad.move = padMove;
    pad.aim = padAim;
    pad.fire = padFire;
    pad.ability = padAbility;
    pad.support = padSupport;
    pad.connected = gp != null;

    const mv = stick
      ? analogVector(stick.dx / stickRadius, stick.dy / stickRadius, deadzone)
      : padMove.x !== 0 || padMove.y !== 0
        ? padMove
        : eased;
    const move = { x: quantize(mv.x), y: quantize(mv.y) };

    const aim = padAim ? { x: quantize(padAim.x), y: quantize(padAim.y) } : null;

    const p = pick;
    pick = null;
    const commanding = touchCommand || commandKey || padButton(gp, ARENA_INPUT.padButtons.command);
    const command = {
      move,
      aim,
      aimPoint: null,
      fire: false,
      ability: touchAbility || mouse.ability || shift || padAbility,
      support: touchSupport || supportKey || padSupport,
      pick: p,
      ...(commanding ? { command: true } : {}),
    };
    orders?.apply(command, stick || keys.size || padMove.x || padMove.y, padAim);
    return command;
  }

  function setPick(v) {
    pick = v === 0 || v === 1 || v === 2 ? v : null;
  }

  function state() {
    return {
      ordering: orders?.busy() ?? false,
      keys: [...keys],
      eased: { ...eased },
      space,
      shift,
      supportKey,
      commandKey,
      mouse: { ...mouse },
      pad: {
        move: { ...pad.move },
        aim: pad.aim ? { ...pad.aim } : null,
        fire: pad.fire,
        ability: pad.ability,
        support: pad.support,
        connected: pad.connected,
      },
      stick: stick ? { ...stick } : null,
      fireButton,
      touchAbility,
      touchSupport,
      touchCommand,
      pick,
    };
  }

  function unbind() {
    resetHeld();
    for (const un of unbinders.splice(0)) un();
  }

  return { action, setPick, state, reset: resetHeld, unbind };
}
