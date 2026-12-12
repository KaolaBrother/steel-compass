import { bindEventGuards } from "../event-guards.mjs";

const AXIS = 127;

export const ARENA_INPUT = Object.freeze({
  axis: AXIS,
  deadzone: 0.16,
  stickRadius: 52,
  ease: 0.05,
  padButtons: Object.freeze({ fire: 7, ability: 6, support: 2 }),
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
  const project = options.project ?? ((x, y) => ({ x, y }));
  const playerPosition = options.playerPosition ?? (() => ({ x: 0, y: 0 }));
  const fireMode = options.fireMode === "release" ? "release" : "hold";
  const deadzone = options.deadzone ?? ARENA_INPUT.deadzone;
  const stickRadius = options.stickRadius ?? ARENA_INPUT.stickRadius;
  const ease = options.ease ?? ARENA_INPUT.ease;
  const now = options.now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));

  const aimDeadzone = stickRadius * deadzone;
  const keys = new Set();
  const eased = { x: 0, y: 0 };
  const mouse = { x: 0, y: 0, seen: false, ability: false };
  const pad = { move: { x: 0, y: 0 }, aim: null, fire: false, ability: false, support: false, connected: false };
  const fireHeld = new Set();
  let space = false;
  let shift = false;
  let supportKey = false;
  let touchAbility = false;
  let touchSupport = false;
  let firePulses = 0;
  let padFireWas = false;
  let stick = null;
  let aimPad = null;
  let pick = null;
  let lastT = null;

  function fireDown(src) {
    if (fireHeld.has(src)) return;
    fireHeld.add(src);
    if (fireMode === "hold") firePulses += 1;
  }
  function fireUp(src, intentional) {
    if (!fireHeld.has(src)) return;
    fireHeld.delete(src);
    if (intentional && fireMode === "release") firePulses += 1;
  }
  function resetHeld() {
    orders?.reset();
    mouse.seen = false;
    keys.clear();
    eased.x = 0;
    eased.y = 0;
    space = false;
    shift = false;
    supportKey = false;
    touchAbility = false;
    touchSupport = false;
    mouse.ability = false;
    stick = null;
    aimPad = null;
    fireHeld.clear();
    firePulses = 0;
    padFireWas = false;
    if (controls?.move) controls.move.dataset.active = "false";
    if (controls?.aim) {
      controls.aim.dataset.active = "false";
      controls.aim.dataset.aiming = "false";
    }
    for (const b of [controls?.ability, controls?.support]) b?.classList.toggle("pressed", false);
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
          fireDown("space");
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
        fireUp("space", true);
        return;
      }
      if (SHIFT_CODES.has(event.code)) {
        shift = false;
        return;
      }
      if (event.code === "KeyQ") {
        event.preventDefault();
        supportKey = false;
      }
    });
    on(target, "blur", resetHeld);
    on(target, "pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      mouse.x = event.clientX;
      mouse.y = event.clientY;
      mouse.seen = true;
    });
    on(target, "pointerdown", (event) => {
      if (event.target !== controls?.field) return;
      if (event.button === 0) {
        mouse.seen = false;
        orders?.tap(event.clientX, event.clientY, event.pointerType !== "mouse");
      }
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
      if (stick) return;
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
      stick = null;
      zone.dataset.active = "false";
    };
    on(zone, "pointerup", drop);
    on(zone, "pointercancel", drop);
    on(zone, "lostpointercapture", drop);
  }

  if (controls?.aim) {
    const zone = controls.aim;
    on(zone, "pointerdown", (event) => {
      event.preventDefault();
      if (aimPad) return;
      aimPad = { pointerId: event.pointerId, ox: event.clientX, oy: event.clientY, dx: 0, dy: 0, aiming: false };
      zone.setPointerCapture?.(event.pointerId);
      zone.dataset.active = "true";
      zone.dataset.aiming = "false";
      fireDown("aim");
    });
    on(zone, "pointermove", (event) => {
      if (event.pointerId !== aimPad?.pointerId) return;
      aimPad.dx = event.clientX - aimPad.ox;
      aimPad.dy = event.clientY - aimPad.oy;
      const aiming = Math.hypot(aimPad.dx, aimPad.dy) > aimDeadzone;
      if (aiming !== aimPad.aiming) {
        aimPad.aiming = aiming;
        zone.dataset.aiming = String(aiming);
      }
    });
    const drop = (event) => {
      if (event.pointerId !== aimPad?.pointerId) return;
      event.preventDefault?.();
      aimPad = null;
      zone.dataset.active = "false";
      zone.dataset.aiming = "false";
      fireUp("aim", event.type === "pointerup");
    };
    on(zone, "pointerup", drop);
    on(zone, "pointercancel", drop);
    on(zone, "lostpointercapture", drop);
  }

  for (const [el, set] of [
    [controls?.ability, (v) => (touchAbility = v)],
    [controls?.support, (v) => (touchSupport = v)],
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
    if (padFire !== padFireWas) {
      if (padFire) fireDown("pad");
      else fireUp("pad", gp != null);
      padFireWas = padFire;
    }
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

    const aimPoint = mouse.seen ? project(mouse.x, mouse.y) : null;
    let aimDir = null;
    if (aimPad) {
      if (aimPad.aiming) {
        const len = Math.hypot(aimPad.dx, aimPad.dy) || 1;
        aimDir = { x: aimPad.dx / len, y: aimPad.dy / len };
      }
    } else if (padAim) {
      aimDir = padAim;
    } else if (aimPoint) {
      const pl = playerPosition();
      aimDir = aimVector(aimPoint.x - pl.x, aimPoint.y - pl.y, 1e-6);
    }
    const aim = aimDir ? { x: quantize(aimDir.x), y: quantize(aimDir.y) } : null;

    let fire;
    if (firePulses > 0) {
      fire = true;
      firePulses -= 1;
    } else {
      fire = fireMode === "hold" && fireHeld.size > 0;
    }

    const p = pick;
    pick = null;
    const command = {
      move,
      aim,
      manual: true,
      aimPoint,
      fire,
      ability: touchAbility || mouse.ability || shift || padAbility,
      support: touchSupport || supportKey || padSupport,
      pick: p,
    };
    orders?.apply(command, stick || keys.size || padMove.x || padMove.y, aimPad || padAim || fire);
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
      aimPad: aimPad ? { ...aimPad } : null,
      touchAbility,
      touchSupport,
      fireHeld: [...fireHeld],
      firePulses,
      pick,
    };
  }

  function unbind() {
    resetHeld();
    for (const un of unbinders.splice(0)) un();
  }

  return { action, setPick, state, reset: resetHeld, unbind };
}
