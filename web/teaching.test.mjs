import assert from "node:assert/strict";
import test from "node:test";

import { GRID } from "../slice/stage-layouts.mjs";
import { createSlice, stepSlice } from "../slice/game-slice.mjs";
import {
  HINT_IDS,
  HINT_LABELS,
  MOVE_DISTANCE,
  TEACHING_SECONDS,
  createTeaching,
  hintForEvent,
  pictogram,
  placeHint,
  projectWorld,
} from "./teaching.mjs";

const VIEWPORT = { width: 1000, height: 700 };
const VIEW = Object.freeze({
  position: { x: 0, y: 26, z: 30 },
  target: { x: 0, y: 0, z: 0 },
  tanX: 0.62,
  tanY: 0.62,
  near: 0.5,
  fov: 45,
  aspect: VIEWPORT.width / VIEWPORT.height,
  viewport: VIEWPORT,
});

function fakeElement() {
  const element = {
    children: [],
    dataset: {},
    className: "",
    textContent: "",
    innerHTML: "",
    removed: false,
    style: {
      left: "",
      top: "",
      values: new Map(),
      setProperty(name, value) {
        this.values.set(name, value);
      },
    },
    classList: {
      values: new Set(),
      add(name) {
        this.values.add(name);
      },
      remove(name) {
        this.values.delete(name);
      },
      contains(name) {
        return this.values.has(name);
      },
    },
    append(...nodes) {
      element.children.push(...nodes);
    },
    setAttribute(name, value) {
      element.dataset[name] = value;
    },
    remove() {
      element.removed = true;
    },
  };
  return element;
}

function fakeRoot() {
  return {
    children: [],
    append(element) {
      this.children.push(element);
    },
  };
}

function fakeRecords(initial = {}) {
  const seen = new Set(Object.keys(initial).filter((id) => initial[id] === true));
  return {
    seen: (id) => seen.has(id),
    markSeen(id) {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    },
    snapshot: () => ({ seen: Object.fromEntries([...seen].map((id) => [id, true])) }),
  };
}

function fakeSlice(patch = {}) {
  const walls = new Map();
  walls.set("eagle", { element: "eagle", alive: true, x: 0, y: 8, column: 6, row: 10 });
  return {
    time: 0,
    player: { x: 0, y: -8, direction: "up", active: true },
    enemies: [],
    bonuses: [],
    stage: { walls },
    ...patch,
  };
}

function make(options = {}) {
  const root = fakeRoot();
  const records = options.records ?? fakeRecords(options.seen);
  const teaching = createTeaching({
    doc: { createElement: () => fakeElement() },
    root,
    records,
    pointer: () => options.pointer ?? "fine",
    measure: () => ({
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
      obstacles: options.obstacles ?? [],
      controls: options.controls ?? {},
    }),
    groundTop: 0,
  });
  const ctx = (patch = {}) => ({
    playing: true,
    level: 1,
    slice: fakeSlice(),
    events: [],
    view: VIEW,
    viewport: VIEWPORT,
    telegraphs: { mode: "none", position: null },
    ...patch,
  });
  return { teaching, root, records, ctx };
}

function ids(teaching) {
  return teaching.snapshot().active.map((hint) => hint.id);
}

test("every hint label stays within four Chinese characters and has a pictogram", () => {
  for (const id of HINT_IDS) {
    const chinese = [...HINT_LABELS[id]].filter((glyph) => /[\u4e00-\u9fff]/u.test(glyph));
    assert.ok(chinese.length <= 4, `${id}: ${HINT_LABELS[id]}`);
    assert.ok(pictogram(id).includes("<svg"), `${id} has no pictogram`);
  }
});

test("the move hint is a thumb on a coarse pointer and key caps on a fine one, never both", () => {
  const coarse = make({ pointer: "touch" });
  coarse.teaching.bind({ level: 1, slice: fakeSlice() });
  let active = coarse.teaching.snapshot().active;
  assert.equal(active.length, 1);
  assert.equal(active[0].id, "move");
  assert.equal(active[0].form, "touch");
  assert.equal(active[0].kind, "thumb");
  assert.deepEqual(coarse.root.children[0].children.map((child) => child.className), ["teaching-thumb-dot", "teaching-text"]);

  const fine = make({ pointer: "fine" });
  fine.teaching.bind({ level: 1, slice: fakeSlice() });
  active = fine.teaching.snapshot().active;
  assert.equal(active[0].form, "fine");
  assert.equal(active[0].kind, "keys");
  const kinds = fine.root.children[0].children.map((child) => child.className);
  assert.ok(kinds.includes("teaching-keygrid"));
  assert.ok(!kinds.includes("teaching-thumb-dot"));
});

test("the move hint keeps the fire beat waiting until it ends", () => {
  const { teaching, ctx } = make({ seen: { move: false } });
  teaching.bind({ level: 1, slice: fakeSlice() });
  teaching.update(0.1, ctx({ slice: fakeSlice({ enemies: [{ id: "enemy-1", alive: true }] }) }));
  assert.deepEqual(ids(teaching), ["move"]);
});

test("an intro hold does not spend the hint timer", () => {
  const { teaching, ctx } = make({ seen: { move: false } });
  teaching.bind({ level: 1, slice: fakeSlice() });
  teaching.update(2.5, ctx({ paused: true }));
  assert.deepEqual(ids(teaching), ["move"]);
  teaching.update(0.1, ctx({ paused: false }));
  assert.deepEqual(ids(teaching), ["move"]);
  teaching.update(1.7, ctx({ paused: false }));
  assert.deepEqual(ids(teaching), ["move"]);
  teaching.update(0.2, ctx({ paused: false }));
  assert.deepEqual(ids(teaching), []);
});

test("the thumb and tap hints stay on their own control instead of moving off it", () => {
  const pad = { x: 16, y: 796, w: 144, h: 144 };
  const fire = { x: 336, y: 852, w: 88, h: 88 };
  const phone = { width: 440, height: 956 };
  const thumb = make({ pointer: "touch", obstacles: [pad], controls: { pad } });
  thumb.teaching.bind({ level: 1, slice: fakeSlice() });
  thumb.teaching.update(0.1, thumb.ctx({ viewport: phone }));
  const move = thumb.teaching.snapshot().active[0];
  assert.equal(move.kind, "thumb");
  assert.ok(Math.abs(move.rect.x + move.rect.w / 2 - 88) < 2);
  assert.ok(Math.abs(move.rect.y + move.rect.h / 2 - 868) < 2);

  const tap = make({ pointer: "touch", obstacles: [fire], controls: { fire }, seen: { move: true } });
  tap.teaching.bind({ level: 1, slice: fakeSlice() });
  tap.teaching.update(0.1, tap.ctx({ viewport: phone, slice: fakeSlice({ enemies: [{ id: "enemy-1", alive: true }] }) }));
  const shoot = tap.teaching.snapshot().active[0];
  assert.equal(shoot.kind, "tap");
  assert.ok(Math.abs(shoot.rect.x + shoot.rect.w / 2 - 380) < 2);
  assert.ok(Math.abs(shoot.rect.y + shoot.rect.h / 2 - 896) < 2);
});

test("the move hint ends once the tank has covered two cells", () => {
  const { teaching, ctx } = make({ seen: { move: false } });
  teaching.bind({ level: 1, slice: fakeSlice() });
  teaching.update(0.1, ctx({ slice: fakeSlice({ player: { x: 1, y: -8, direction: "up", active: true } }) }));
  assert.deepEqual(ids(teaching), ["move"]);
  for (const x of [1, 2, 3, 4]) {
    teaching.update(0.1, ctx({ slice: fakeSlice({ player: { x, y: -8, direction: "up", active: true } }) }));
  }
  assert.deepEqual(ids(teaching), []);
  assert.equal(MOVE_DISTANCE, GRID.cellSize * 2);
});

test("the fire hint appears when the first enemy is on screen and stops at the first player shot", () => {
  const { teaching, ctx } = make({ seen: { move: true } });
  const enemy = { id: "enemy-1", alive: true, x: 0, y: 6 };
  teaching.bind({ level: 2, slice: fakeSlice() });
  teaching.update(0.1, ctx({ level: 2, slice: fakeSlice({ enemies: [enemy] }) }));
  assert.deepEqual(ids(teaching), []);
  teaching.clear();
  teaching.bind({ level: 1, slice: fakeSlice() });
  teaching.update(0.1, ctx({ slice: fakeSlice({ enemies: [enemy] }) }));
  assert.deepEqual(ids(teaching), ["fire"]);
  const fire = teaching.snapshot().active[0];
  assert.equal(fire.kind, "keycap");
  teaching.update(0.1, ctx({
    slice: fakeSlice({ enemies: [enemy] }),
    events: [{ type: "shot-fired", source: "player" }],
  }));
  assert.deepEqual(ids(teaching), []);
  teaching.update(0.1, ctx({ slice: fakeSlice({ enemies: [enemy] }) }));
  assert.deepEqual(ids(teaching), []);
});

test("each stage-1 teaching event shows its beat once, on stage 1 only", () => {
  const triggers = [
    ["steel", { type: "wall-hit", element: "steel", source: "player", x: 2, y: 2 }],
    ["base", { type: "eagle-threatened", side: "north" }],
    ["pickup", { type: "bonus-spawned", id: "bonus-1", x: -2, y: 3, bonusType: "rapid-fire" }],
  ];
  for (const [id, event] of triggers) {
    const { teaching, ctx } = make({ seen: { move: true, fire: true } });
    teaching.bind({ level: 1, slice: fakeSlice() });
    teaching.update(0.1, ctx({ events: [event] }));
    assert.deepEqual(ids(teaching), [id], id);
    teaching.update(0.1, ctx({ events: [event] }));
    assert.deepEqual(ids(teaching), [id], `${id} duplicated`);
    teaching.end(id);
    teaching.update(0.1, ctx({ events: [event] }));
    assert.deepEqual(ids(teaching), [], `${id} repeated after seen`);
    teaching.clear();
    teaching.bind({ level: 2, slice: fakeSlice() });
    teaching.update(0.1, ctx({ level: 2, events: [event] }));
    assert.deepEqual(ids(teaching), [], `${id} on stage 2`);
  }
});

test("callouts 6-10 fire once each on their first event", () => {
  const triggers = [
    ["mortar", { type: "special-windup-started", kind: "mortar", x: 1, y: -3, aim: { x: 2, y: -2 } }],
    ["rail", { type: "special-windup-started", kind: "rail", x: -4, y: 1, direction: { x: 0, y: 1 } }],
    ["bulwark", { type: "enemy-spawned", variant: "bulwark", x: 4, y: 4 }],
    ["ability", { type: "bonus-effect-applied", effect: "ability-charge", ability: "missileStrike", count: 1, full: false }],
    ["weak", { type: "duel-weak-window-opened", enemy: "boss", x: 0, y: 6 }],
  ];
  for (const [id, event] of triggers) {
    const { teaching, ctx } = make({ seen: { move: true, fire: true } });
    teaching.bind({ level: 4, slice: fakeSlice() });
    teaching.update(0.1, ctx({ level: 4, events: [event] }));
    assert.deepEqual(ids(teaching), [id], id);
    teaching.update(0.1, ctx({ level: 4, events: [event] }));
    assert.deepEqual(ids(teaching), [id], `${id} duplicated`);
    teaching.end(id);
    teaching.update(0.1, ctx({ level: 4, events: [event] }));
    assert.deepEqual(ids(teaching), [], `${id} repeated after seen`);
  }
  assert.equal(hintForEvent({ type: "tank-hit", target: "player" }, 4), null);
});

test("a callout chip prefers a free screen edge over the middle of the field", () => {
  const placement = placeHint({
    preferred: { x: 640, y: 360 },
    size: { w: 152, h: 42 },
    viewport: VIEWPORT,
    insets: {},
    obstacles: [{ x: 600, y: 320, w: 80, h: 80 }],
    edgeFirst: true,
  });
  assert.ok(placement);
  const onEdge = placement.x <= 12 + 76 + 1
    || placement.x >= VIEWPORT.width - 12 - 76 - 1
    || placement.y <= 12 + 21 + 1
    || placement.y >= VIEWPORT.height - 12 - 21 - 1;
  assert.ok(onEdge, JSON.stringify(placement));
});

test("an ability-charge callout is skipped when the charge was already full", () => {
  const { teaching, ctx } = make({ seen: { move: true, fire: true } });
  teaching.bind({ level: 4, slice: fakeSlice() });
  teaching.update(0.1, ctx({
    level: 4,
    events: [{ type: "bonus-effect-applied", effect: "ability-charge", ability: "airSupport", count: 2, full: true }],
  }));
  assert.deepEqual(ids(teaching), []);
});

test("a chip that cannot be placed is still kept inside the viewport", () => {
  const { teaching, ctx } = make({ seen: { move: true, fire: true } });
  teaching.bind({ level: 4, slice: fakeSlice() });
  teaching.update(0.1, ctx({ level: 4, events: [{ type: "duel-weak-window-opened", x: 1000, y: 1000 }] }));
  const chip = teaching.snapshot().active[0];
  assert.equal(chip.id, "weak");
  assert.ok(chip.rect.x >= 0 && chip.rect.y >= 0);
  assert.ok(chip.rect.x + chip.rect.w <= VIEWPORT.width);
  assert.ok(chip.rect.y + chip.rect.h <= VIEWPORT.height);
});

test("placement keeps a hint out of the Eagle, the player and a telegraph", () => {
  const forbidden = [
    { x: 420, y: 300, w: 160, h: 120 },
    { x: 40, y: 40, w: 200, h: 80 },
  ];
  const placement = placeHint({
    preferred: { x: 500, y: 360 },
    size: { w: 152, h: 42 },
    viewport: VIEWPORT,
    insets: {},
    obstacles: forbidden,
  });
  assert.ok(placement);
  for (const rect of forbidden) {
    const left = Math.max(placement.rect.x, rect.x);
    const top = Math.max(placement.rect.y, rect.y);
    const right = Math.min(placement.rect.x + placement.rect.w, rect.x + rect.w);
    const bottom = Math.min(placement.rect.y + placement.rect.h, rect.y + rect.h);
    assert.ok(right <= left || bottom <= top, JSON.stringify({ placement, rect }));
  }
});

test("projectWorld maps the camera target to the viewport centre", () => {
  const point = projectWorld(VIEW, { x: 0, y: 0, z: 0 }, VIEWPORT);
  assert.ok(point);
  assert.ok(Math.abs(point.x - VIEWPORT.width / 2) < 1);
  assert.ok(Math.abs(point.y - VIEWPORT.height / 2) < 1);
  assert.equal(projectWorld(VIEW, { x: 0, y: 40, z: 44 }, VIEWPORT), null);
});

test("hints expire after the two second cap", () => {
  const { teaching, ctx } = make({ seen: { move: true, fire: true } });
  teaching.bind({ level: 3, slice: fakeSlice() });
  teaching.update(0.1, ctx({ level: 3, events: [{ type: "duel-weak-window-opened", x: 0, y: 6 }] }));
  assert.deepEqual(ids(teaching), ["weak"]);
  teaching.update(TEACHING_SECONDS - 0.1, ctx({ level: 3 }));
  assert.deepEqual(ids(teaching), ["weak"]);
  teaching.update(0.2, ctx({ level: 3 }));
  assert.deepEqual(ids(teaching), []);
});

test("seen flags suppress every hint for the profile", () => {
  const seen = Object.fromEntries(HINT_IDS.map((id) => [id, true]));
  const { teaching, ctx } = make({ seen });
  teaching.bind({ level: 1, slice: fakeSlice() });
  teaching.update(0.1, ctx({
    slice: fakeSlice({ enemies: [{ id: "enemy-1", alive: true }] }),
    events: [
      { type: "wall-hit", element: "steel", source: "player", x: 1, y: 1 },
      { type: "eagle-threatened", side: "west" },
      { type: "bonus-spawned", id: "bonus-1", x: 0, y: 0 },
    ],
  }));
  assert.deepEqual(ids(teaching), []);
});

test("observing a run with hints leaves the simulation event log identical", () => {
  function run(observe) {
    const slice = createSlice({ stage: 1, enemySeed: 7 });
    const events = [];
    const started = observe ? make({ seen: { move: true, fire: true } }) : null;
    if (started) started.teaching.bind({ level: 1, slice });
    for (let tick = 0; tick < 180; tick += 1) {
      const action = {
        direction: tick < 30 ? "right" : tick < 60 ? "up" : null,
        fire: tick % 20 === 0,
      };
      const step = stepSlice(slice, action, 1 / 60);
      events.push(...step);
      if (started) {
        started.teaching.update(1 / 60, started.ctx({
          level: 1,
          slice,
          events: step,
          telegraphs: { mode: "none", position: null },
        }));
      }
    }
    return { events, time: slice.time, player: { ...slice.player }, counters: { ...slice.counters } };
  }
  const plain = run(false);
  const hinted = run(true);
  assert.deepEqual(hinted.events, plain.events);
  assert.equal(hinted.time, plain.time);
  assert.deepEqual(hinted.player, plain.player);
  assert.deepEqual(hinted.counters, plain.counters);
});
