import assert from "node:assert/strict";
import test from "node:test";

import { createArenaSlice, stepArenaSlice } from "../slice/game-slice.mjs";
import { STAGE_03_ENCOUNTER } from "../slice/arenas/stage-03.mjs";
import { createOrders } from "./arena/orders.mjs";
import { ARENA_INPUT, createArenaInput } from "./arena/input.mjs";

const RADIUS = ARENA_INPUT.stickRadius;
const DEADZONE = ARENA_INPUT.deadzone;

function fakeElement() {
  const listeners = new Map();
  const classes = new Set();
  return {
    dataset: {},
    listeners,
    addEventListener(type, fn, opts) {
      const key = `${type}:${opts === true || opts?.capture === true ? "1" : "0"}`;
      if (!listeners.has(key)) listeners.set(key, []);
      listeners.get(key).push(fn);
    },
    removeEventListener(type, fn, opts) {
      const key = `${type}:${opts === true || opts?.capture === true ? "1" : "0"}`;
      listeners.set(key, (listeners.get(key) ?? []).filter((f) => f !== fn));
    },
    dispatch(type, event) {
      for (const fn of listeners.get(`${type}:0`) ?? []) fn({ preventDefault() {}, type, ...event });
      for (const fn of listeners.get(`${type}:1`) ?? []) fn({ preventDefault() {}, type, ...event });
    },
    classList: {
      toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
      contains: (name) => classes.has(name),
    },
    setPointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 144, bottom: 144 }),
  };
}

function fakeOrders() {
  const calls = { fire: 0, tap: [], apply: 0, reset: 0 };
  return {
    calls,
    fire: () => (calls.fire += 1),
    tap: (x, y, touch) => calls.tap.push({ x, y, touch }),
    apply: () => (calls.apply += 1),
    reset: () => (calls.reset += 1),
    busy: () => false,
  };
}

function makeInput(over = {}) {
  const target = fakeElement();
  const moveZone = fakeElement();
  const fireZone = fakeElement();
  const ability = fakeElement();
  const support = fakeElement();
  const root = fakeElement();
  const orders = fakeOrders();
  let t = 0;
  const input = createArenaInput({
    target,
    root,
    orders,
    controls: { move: moveZone, fire: fireZone, ability, support },
    now: () => t,
    ...over,
  });
  const tick = (ms = 16) => {
    t += ms;
    return input.action(t);
  };
  return { input, target, moveZone, fireZone, ability, support, root, tick, orders };
}

const touch = (id, x, y) => ({ pointerId: id, clientX: x, clientY: y, pointerType: "touch" });
const mouse = (x, y, extra = {}) => ({ pointerType: "mouse", clientX: x, clientY: y, ...extra });

function padFixture() {
  return {
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })),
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

const angleOf = (v) => (Math.atan2(v.y, v.x) * 180) / Math.PI;
const angleDiff = (a, b) => {
  let d = Math.abs(a - b) % 360;
  if (d > 180) d = 360 - d;
  return d;
};

test("a 360° sweep of the touch stick gives a move within 1° of the thumb", () => {
  const { input, moveZone, tick } = makeInput();
  moveZone.dispatch("pointerdown", touch(1, 100, 600));
  const r = RADIUS * 0.9;
  for (let deg = 0; deg < 360; deg += 3) {
    const rad = (deg * Math.PI) / 180;
    moveZone.dispatch("pointermove", touch(1, 100 + Math.cos(rad) * r, 600 + Math.sin(rad) * r));
    const a = tick();
    assert.ok(Math.hypot(a.move.x, a.move.y) > 100, `${deg}° move too small: ${JSON.stringify(a.move)}`);
    assert.ok(angleDiff(angleOf(a.move), deg) <= 1, `${deg}° → ${JSON.stringify(a.move)} (${angleOf(a.move)}°)`);
  }
  assert.equal(input.state().stick.pointerId, 1);
});

test("the stick dead zone is idle, the ring is full deflection and release is zero", () => {
  const { moveZone, tick } = makeInput();
  const dz = RADIUS * DEADZONE;
  moveZone.dispatch("pointerdown", touch(1, 100, 600));
  moveZone.dispatch("pointermove", touch(1, 100 + dz - 1, 600));
  assert.deepEqual(tick().move, { x: 0, y: 0 });
  moveZone.dispatch("pointermove", touch(1, 100 + dz + 1, 600));
  const a = tick();
  assert.ok(a.move.x > 0 && a.move.y === 0, JSON.stringify(a.move));
  moveZone.dispatch("pointermove", touch(1, 100 + RADIUS, 600));
  assert.equal(tick().move.x, ARENA_INPUT.axis);
  moveZone.dispatch("pointermove", touch(1, 100 + RADIUS * 3, 600));
  assert.equal(tick().move.x, ARENA_INPUT.axis);
  moveZone.dispatch("pointerup", touch(1, 100, 600));
  assert.deepEqual(tick().move, { x: 0, y: 0 });
});

test("a second finger on the stick zone neither steers nor releases the first", () => {
  const { moveZone, tick } = makeInput();
  moveZone.dispatch("pointerdown", touch(1, 100, 600));
  moveZone.dispatch("pointermove", touch(1, 100, 560));
  moveZone.dispatch("pointerdown", touch(2, 60, 500));
  moveZone.dispatch("pointermove", touch(2, 60, 600));
  assert.deepEqual(tick().move, { x: 0, y: -92 });
  moveZone.dispatch("pointerup", touch(2, 60, 600));
  assert.equal(tick().move.y, -92);
  moveZone.dispatch("pointerup", touch(1, 100, 560));
  assert.deepEqual(tick().move, { x: 0, y: 0 });
});

test("each fire-button press asks for one big shot and never holds fire or aims", () => {
  const { input, fireZone, tick, orders } = makeInput();
  fireZone.dispatch("pointerdown", touch(2, 300, 500));
  let a = tick();
  assert.equal(orders.calls.fire, 1);
  assert.equal(a.fire, false);
  assert.equal(a.aim, null);
  assert.equal(fireZone.dataset.active, "true");
  assert.equal(input.state().fireButton, 2);
  fireZone.dispatch("pointerdown", touch(5, 320, 500));
  fireZone.dispatch("pointermove", touch(2, 360, 500));
  a = tick();
  assert.equal(orders.calls.fire, 1);
  assert.equal(a.aim, null);
  fireZone.dispatch("pointerup", touch(2, 360, 500));
  tick();
  assert.equal(fireZone.dataset.active, "false");
  assert.equal(input.state().fireButton, null);
  fireZone.dispatch("pointerdown", touch(2, 300, 500));
  fireZone.dispatch("pointerup", touch(2, 300, 500));
  tick();
  assert.equal(orders.calls.fire, 2);
});

test("ability and support buttons hold while pressed and clear on release", () => {
  const { ability, support, tick } = makeInput();
  ability.dispatch("pointerdown", touch(3, 0, 0));
  support.dispatch("pointerdown", touch(4, 0, 0));
  const a = tick();
  assert.equal(a.ability, true);
  assert.equal(a.support, true);
  ability.dispatch("pointerup", touch(3, 0, 0));
  support.dispatch("pointercancel", touch(4, 0, 0));
  const b = tick();
  assert.equal(b.ability, false);
  assert.equal(b.support, false);
});

test("the stick keeps steering while the other thumb presses fire", () => {
  const { input, moveZone, fireZone, tick, orders } = makeInput();
  moveZone.dispatch("pointerdown", touch(1, 100, 600));
  moveZone.dispatch("pointermove", touch(1, 100, 560));
  fireZone.dispatch("pointerdown", touch(2, 300, 500));
  const a = tick();
  assert.equal(a.move.y, -92);
  assert.equal(orders.calls.fire, 1);
  moveZone.dispatch("pointerup", touch(1, 100, 560));
  fireZone.dispatch("pointerup", touch(2, 300, 500));
  const b = tick();
  assert.deepEqual(b.move, { x: 0, y: 0 });
  assert.equal(input.state().fireButton, null);
});

test("pointer cancel and capture loss leave no stuck input", () => {
  for (const ending of ["pointercancel", "lostpointercapture"]) {
    const { input, moveZone, fireZone, tick, orders } = makeInput();
    moveZone.dispatch("pointerdown", touch(1, 100, 600));
    moveZone.dispatch("pointermove", touch(1, 140, 600));
    fireZone.dispatch("pointerdown", touch(2, 300, 500));
    tick();
    moveZone.dispatch(ending, touch(1, 140, 600));
    fireZone.dispatch(ending, touch(2, 300, 500));
    const a = tick();
    assert.deepEqual(a.move, { x: 0, y: 0 }, ending);
    assert.equal(input.state().fireButton, null, ending);
    assert.equal(fireZone.dataset.active, "false", ending);
    moveZone.dispatch("pointermove", touch(1, 180, 600));
    const b = tick();
    assert.deepEqual(b.move, { x: 0, y: 0 });
    fireZone.dispatch("pointerdown", touch(2, 300, 500));
    assert.equal(orders.calls.fire, 2, ending);
  }
});

test("mouse hover never aims and a left click on the field goes to the orders", () => {
  const field = fakeElement();
  const { target, tick, orders } = makeInput({ controls: { field } });
  target.dispatch("pointermove", { ...mouse(150, 50), target: field });
  let a = tick();
  assert.equal(a.aim, null);
  assert.equal(a.aimPoint, null);
  target.dispatch("pointerdown", { ...mouse(150, 150), target: field, button: 0 });
  a = tick();
  assert.deepEqual(orders.calls.tap, [{ x: 150, y: 150, touch: false }]);
  assert.equal(a.fire, false);
  assert.equal(orders.calls.fire, 0);
});

test("the right button or Shift is the ability and Q is support", () => {
  const target = fakeElement();
  let t = 0;
  const input = createArenaInput({ target, root: fakeElement(), now: () => t });
  const tick = (ms = 16) => {
    t += ms;
    return input.action(t);
  };
  target.dispatch("pointerdown", mouse(10, 10, { button: 2 }));
  assert.equal(tick().ability, true);
  target.dispatch("pointerup", mouse(10, 10, { button: 2 }));
  target.dispatch("keydown", { code: "ShiftLeft" });
  assert.equal(tick().ability, true);
  target.dispatch("keyup", { code: "ShiftLeft" });
  assert.equal(tick().ability, false);
  target.dispatch("keydown", { code: "KeyQ" });
  assert.equal(tick().support, true);
  target.dispatch("keyup", { code: "KeyQ" });
  assert.equal(tick().support, false);
});

test("each Space press asks for one big shot and key repeat adds none", () => {
  const { target, tick, orders } = makeInput();
  target.dispatch("keydown", { code: "Space" });
  target.dispatch("keydown", { code: "Space", repeat: true });
  const a = tick();
  assert.equal(orders.calls.fire, 1);
  assert.equal(a.fire, false);
  target.dispatch("keyup", { code: "Space" });
  target.dispatch("keydown", { code: "Space" });
  tick();
  assert.equal(orders.calls.fire, 2);
});

test("WASD and arrows ease to the eight-way direction and decay on release", () => {
  const target = fakeElement();
  let t = 0;
  const input = createArenaInput({ target, root: fakeElement(), now: () => t });
  const tick = (ms = 16) => {
    t += ms;
    return input.action(t);
  };
  target.dispatch("keydown", { code: "KeyW" });
  target.dispatch("keydown", { code: "ArrowRight" });
  const first = tick();
  assert.deepEqual(first.move, { x: 0, y: 0 });
  const ramp = tick(16);
  const ramped = Math.hypot(ramp.move.x, ramp.move.y);
  assert.ok(ramped > 0 && ramped < 100, `eased magnitude ${ramped}`);
  let full;
  for (let i = 0; i < 8; i += 1) full = tick(100);
  assert.deepEqual(full.move, { x: 90, y: -90 });
  target.dispatch("keyup", { code: "KeyW" });
  const turned = tick(200);
  assert.ok(turned.move.x > 0 && Math.abs(turned.move.y) < 90, JSON.stringify(turned.move));
  target.dispatch("keyup", { code: "ArrowRight" });
  let idle;
  for (let i = 0; i < 8; i += 1) idle = tick(100);
  assert.deepEqual(idle.move, { x: 0, y: 0 });
});

test("opposite keys cancel and key repeat changes nothing", () => {
  const target = fakeElement();
  let t = 0;
  const input = createArenaInput({ target, root: fakeElement(), now: () => t });
  const tick = (ms = 16) => {
    t += ms;
    return input.action(t);
  };
  target.dispatch("keydown", { code: "KeyW" });
  target.dispatch("keydown", { code: "KeyS" });
  let a = tick(300);
  assert.deepEqual(a.move, { x: 0, y: 0 });
  target.dispatch("keydown", { code: "KeyW", repeat: true });
  tick(16);
  target.dispatch("keyup", { code: "KeyS" });
  for (let i = 0; i < 8; i += 1) a = tick(100);
  assert.equal(a.move.y, -127);
});

test("the gamepad sticks drive move and aim and the triggers map fire and ability", () => {
  const pad = padFixture();
  const restore = usePad(pad);
  try {
    const { tick, orders } = makeInput();
    pad.axes = [1, 0, 0, 0];
    assert.deepEqual(tick().move, { x: 127, y: 0 });
    pad.axes = [0.5, 0.5, 0, 0];
    let a = tick();
    assert.ok(a.move.x > 30 && a.move.x < 90, JSON.stringify(a.move));
    pad.axes = [0, 0, 0, -1];
    a = tick();
    assert.deepEqual(a.move, { x: 0, y: 0 });
    assert.deepEqual(a.aim, { x: 0, y: -127 });
    pad.axes = [0, 0, 0.05, 0.05];
    assert.equal(tick().aim, null);
    setButton(pad, ARENA_INPUT.padButtons.fire, true);
    assert.equal(tick().fire, false);
    assert.equal(orders.calls.fire, 1);
    setButton(pad, ARENA_INPUT.padButtons.ability, true);
    setButton(pad, ARENA_INPUT.padButtons.support, true);
    a = tick();
    assert.equal(a.ability, true);
    assert.equal(a.support, true);
    assert.equal(orders.calls.fire, 1);
    setButton(pad, ARENA_INPUT.padButtons.fire, false);
    tick();
    setButton(pad, ARENA_INPUT.padButtons.fire, true);
    tick();
    assert.equal(orders.calls.fire, 2);
  } finally {
    restore();
  }
});

test("a gamepad trigger held across a disconnect fires again only on its next press", () => {
  const pad = padFixture();
  const restore = usePad(pad);
  try {
    const { tick, orders } = makeInput();
    setButton(pad, ARENA_INPUT.padButtons.fire, true);
    tick();
    pad.connected = false;
    tick();
    assert.equal(orders.calls.fire, 1);
    pad.connected = true;
    setButton(pad, ARENA_INPUT.padButtons.fire, false);
    tick();
    assert.equal(orders.calls.fire, 1);
  } finally {
    restore();
  }
});

test("a first touch reveals the controls on the root element", () => {
  const { target, root } = makeInput();
  target.dispatch("pointerdown", { pointerType: "mouse", clientX: 1, clientY: 1 });
  assert.equal(root.dataset.touch, undefined);
  target.dispatch("pointerdown", { pointerType: "touch", clientX: 1, clientY: 1 });
  assert.equal(root.dataset.touch, "true");
});

test("window blur clears keys, buttons, sticks and queued orders", () => {
  const { input, target, moveZone, fireZone, tick, orders } = makeInput();
  target.dispatch("keydown", { code: "KeyW" });
  target.dispatch("keydown", { code: "Space" });
  moveZone.dispatch("pointerdown", touch(1, 100, 600));
  moveZone.dispatch("pointermove", touch(1, 140, 600));
  fireZone.dispatch("pointerdown", touch(2, 300, 500));
  target.dispatch("blur", {});
  const a = tick(100);
  assert.deepEqual(a.move, { x: 0, y: 0 });
  assert.equal(a.aim, null);
  assert.equal(a.fire, false);
  assert.equal(orders.calls.reset, 1);
  assert.equal(input.state().space, false);
  assert.equal(input.state().fireButton, null);
  assert.equal(moveZone.dataset.active, "false");
  assert.equal(fireZone.dataset.active, "false");
});

test("the pick setter feeds one action and clears", () => {
  const { input, tick } = makeInput();
  input.setPick(1);
  assert.equal(tick().pick, 1);
  assert.equal(tick().pick, null);
  input.setPick(9);
  assert.equal(tick().pick, null);
  input.setPick(2);
  input.setPick(null);
  assert.equal(tick().pick, null);
});

test("an idle input returns a zero action", () => {
  const { tick } = makeInput();
  assert.deepEqual(tick(), {
    move: { x: 0, y: 0 },
    aim: null,
    aimPoint: null,
    fire: false,
    ability: false,
    support: false,
    pick: null,
  });
});

const bigShot = (e, id) => e.type === "shot-fired" && e.owner === id && e.kind !== "drone";

test("Stage 3 mouse clicks still route to ground or fire one big shot at the selected unit", () => {
  const sim = createArenaSlice(STAGE_03_ENCOUNTER, { seed: 1 });
  const { state } = sim;
  const project = (x, y) => ({ x: x * 20, y: y * 20 });
  const orders = createOrders({ simulation: () => sim, project, unproject: (x, y) => ({ x: x / 20, y: y / 20 }) });
  const field = fakeElement();
  const { target, tick } = makeInput({ controls: { field }, orders });
  const tap = (x, y) => target.dispatch("pointerdown", { ...mouse(x * 20, y * 20), target: field, button: 0 });
  const step = () => stepArenaSlice(sim, tick());
  for (let i = 0; i < 30; i++) step();
  tap(2, 16);
  assert.ok(tick().move.y < 0);
  target.dispatch("keydown", { code: "KeyD" });
  assert.ok(tick().move.x > 0);
  target.dispatch("keyup", { code: "KeyD" });
  assert.equal(orders.busy(), false);
  Object.assign(state.enemies[0], { x: -3, y: 12, sp: 100, frozen: true });
  for (const t of [state.enemies[0], state.strongpoints[2]]) {
    tap(t.x + 0.5, t.y);
    const shots = [];
    const before = state.bigGun.charges;
    for (let i = 0; i < 60; i++) shots.push(...step().filter((e) => bigShot(e, 0)));
    assert.equal(shots.length, 1);
    assert.equal(shots[0].kind, "big");
    assert.equal(state.bigGun.charges, before - 1);
    const dx = t.x - state.player.x;
    const dy = t.y - state.player.y;
    assert.ok(shots[0].heading.x * dx + shots[0].heading.y * dy > 0.999 * Math.hypot(dx, dy));
  }
});

test("touch fires one big shot per world point without routing, snapping or dropping the steering finger", () => {
  const sim = createArenaSlice(STAGE_03_ENCOUNTER, { seed: 1 });
  const { state } = sim;
  const field = fakeElement();
  const move = fakeElement();
  const orders = createOrders({
    simulation: () => sim,
    project: (x, y) => ({ x: x * 20, y: y * 20 }),
    unproject: (x, y) => ({ x: x / 20, y: y / 20 }),
  });
  const { target, tick } = makeInput({ controls: { field, move }, orders });
  const tap = (x, y) => {
    const event = { ...touch(2, x * 20, y * 20), target: field, button: 0 };
    target.dispatch("pointerdown", event);
    target.dispatch("pointerup", event);
  };
  const shots = [];
  function advance(frames, steering) {
    for (let i = 0; i < frames; i++) {
      const action = tick();
      assert.deepEqual(action.move, { x: steering ? 127 : 0, y: 0 });
      for (const e of stepArenaSlice(sim, action)) {
        if (!bigShot(e, state.player.id)) continue;
        shots.push(action.aimPoint);
        const dx = action.aimPoint.x - state.player.x;
        const dy = action.aimPoint.y - state.player.y;
        assert.ok(e.heading.x * dx + e.heading.y * dy > 0.999 * Math.hypot(dx, dy));
      }
    }
  }
  tap(2, 16);
  advance(30, false);
  assert.deepEqual(shots, [{ x: 2, y: 16 }]);
  move.dispatch("pointerdown", touch(1, 50, 600));
  move.dispatch("pointermove", touch(1, 120, 600));
  const bunker = state.strongpoints[2];
  const tank = state.enemies[0];
  Object.assign(tank, { x: -3, y: 12 });
  const offset = { x: bunker.x + 0.5, y: bunker.y };
  tap(offset.x, offset.y);
  tap(tank.x, tank.y);
  tank.x += 2;
  advance(90, true);
  move.dispatch("pointerup", touch(1, 120, 600));
  advance(30, false);
  assert.deepEqual(shots, [{ x: 2, y: 16 }, offset, { x: -3, y: 12 }]);
  assert.equal(orders.busy(), false);
});

test("with no big-cannon charge a tap or the fire button is harmless and says so, while a ground click still routes", () => {
  const sim = createArenaSlice(STAGE_03_ENCOUNTER, { seed: 1 });
  const { state } = sim;
  let empties = 0;
  const orders = createOrders({
    simulation: () => sim,
    project: (x, y) => ({ x: x * 20, y: y * 20 }),
    unproject: (x, y) => ({ x: x / 20, y: y / 20 }),
    onEmpty: () => (empties += 1),
  });
  const field = fakeElement();
  const fire = fakeElement();
  const { target, tick } = makeInput({ controls: { field, fire }, orders });
  for (const d of state.drones) d.reload = Infinity;
  state.bigGun.charges = 0;
  const big = [];
  const step = () => big.push(...stepArenaSlice(sim, tick()).filter((e) => bigShot(e, 0)));
  target.dispatch("pointerdown", { ...touch(2, 40, 320), target: field, button: 0 });
  step();
  assert.equal(empties, 1);
  assert.equal(orders.busy(), false);
  fire.dispatch("pointerdown", touch(3, 0, 0));
  fire.dispatch("pointerup", touch(3, 0, 0));
  step();
  assert.equal(empties, 2);
  const enemy = state.enemies[0];
  Object.assign(enemy, { x: -3, y: 12, sp: 100, frozen: true });
  target.dispatch("pointerdown", { ...mouse(enemy.x * 20, enemy.y * 20), target: field, button: 0 });
  step();
  assert.equal(empties, 3);
  for (let i = 0; i < 30; i++) step();
  assert.deepEqual(big, []);
  assert.equal(state.player.sp > 0, true);
  target.dispatch("pointerdown", { ...mouse(2 * 20, 16 * 20), target: field, button: 0 });
  assert.equal(orders.busy(), true);
  assert.ok(tick().move.y < 0);
});

test("the fire button sends the big shot at the turret's auto target", () => {
  const sim = createArenaSlice(STAGE_03_ENCOUNTER, { seed: 1 });
  const { state } = sim;
  const orders = createOrders({
    simulation: () => sim,
    project: (x, y) => ({ x: x * 20, y: y * 20 }),
    unproject: (x, y) => ({ x: x / 20, y: y / 20 }),
  });
  const fire = fakeElement();
  const { tick } = makeInput({ controls: { fire }, orders });
  for (const d of state.drones) d.reload = Infinity;
  for (let i = 0; i < 300 && state.enemies.length === 0; i++) stepArenaSlice(sim, tick());
  const enemy = state.enemies[0];
  const place = () => Object.assign(enemy, { x: state.player.x + 6, y: state.player.y, vx: 0, vy: 0, sp: 100, frozen: true });
  place();
  for (let i = 0; i < 20; i++) {
    place();
    stepArenaSlice(sim, tick());
  }
  assert.equal(state.playerFc.target, enemy.id);
  fire.dispatch("pointerdown", touch(3, 0, 0));
  fire.dispatch("pointerup", touch(3, 0, 0));
  const shots = [];
  for (let i = 0; i < 60; i++) {
    place();
    shots.push(...stepArenaSlice(sim, tick()).filter((e) => bigShot(e, 0)));
  }
  assert.equal(shots.length, 1);
  assert.ok(shots[0].heading.x > 0.99, JSON.stringify(shots[0].heading));
  assert.equal(state.bigGun.charges, 4);
});
