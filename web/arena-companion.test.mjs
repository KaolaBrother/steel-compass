import assert from "node:assert/strict";
import test from "node:test";
import { Group, Scene } from "@vrpai/sdk";

import { STAGE_01_ENCOUNTER } from "../slice/arenas/stage-01.mjs";
import { COMPANION_IDS } from "../slice/companions.mjs";
import { LANE_STAGE } from "../slice/fixtures/lane-stage.mjs";
import { stepArenaSlice } from "../slice/game-slice.mjs";
import { ARENA_HUD_LABELS, arenaCalloutFor, arenaHudModel } from "../slice/screens.mjs";
import { ARENA_VIEW, COMPANIONS, LOADOUT } from "../slice/tuning.mjs";
import { COMPANION_PORTRAITS, createFace } from "./arena/companion-face.mjs";
import { COMPANION_VIEW, createCompanionView } from "./arena/companion-view.mjs";
import { createArenaHud } from "./arena/hud.mjs";
import { ARENA_INPUT, createArenaInput } from "./arena/input.mjs";
import { LOADOUT_LABELS, createLoadoutCard, loadoutCardModel } from "./arena/loadout-card.mjs";
import { ARENA_RECORDS, createArenaRecords } from "./arena/records.mjs";
import { createArenaSession, hudInput, viewKindOf } from "./arena/session.mjs";
import { allyKind } from "./arena/sides.mjs";
import { poolBudget } from "./arena/tank-roster.mjs";
import { COMPANION_KITS, createTankPool, createTankView, isCompanionKind, tankKindFaction, tankModelName } from "./arena/tank-view.mjs";
import { createArenaTeaching, hintText } from "./arena/teaching.mjs";
import { cueForEvent } from "./audio.mjs";
import { iconPath } from "./icons.mjs";

const IDLE = Object.freeze({ move: { x: 0, y: 0 }, aim: null, assist: false, fire: false });

function element(tag = "div") {
  const listeners = new Map();
  const classes = new Set();
  const node = {
    tagName: tag.toUpperCase(),
    children: [],
    dataset: {},
    attributes: {},
    style: { values: {}, setProperty(name, value) { node.style.values[name] = value; } },
    innerHTML: "",
    _text: "",
    get textContent() { return node._text + node.children.map((c) => c.textContent).join(""); },
    set textContent(value) { node._text = value; node.children = []; },
    get className() { return [...classes].join(" "); },
    set className(value) { classes.clear(); for (const name of String(value).split(/\s+/).filter(Boolean)) classes.add(name); },
    append(...nodes) { node.children.push(...nodes); },
    addEventListener(type, fn) { listeners.set(type, [...(listeners.get(type) ?? []), fn]); },
    removeEventListener() {},
    setPointerCapture() {},
    dispatch(type, event = {}) { for (const fn of listeners.get(type) ?? []) fn({ preventDefault() {}, stopPropagation() {}, type, ...event }); },
    click() { node.dispatch("click"); },
    setAttribute(name, value) { node.attributes[name] = String(value); },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100 }),
    classList: { toggle(name, on) { if (on) classes.add(name); else classes.delete(name); }, contains: (name) => classes.has(name) },
  };
  return node;
}

function page() {
  const made = [];
  return { made, createElement(tag) { const node = element(tag); made.push(node); return node; } };
}

function find(node, name) {
  if (node.classList?.contains(name)) return node;
  for (const child of node.children ?? []) {
    const hit = find(child, name);
    if (hit) return hit;
  }
  return null;
}

function storage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { map, getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key) };
}

const line = (...ids) => ids.map((id, k) => ({ number: k + 1, name: id, stage: { id, medals: [] } }));
const FULL = line("a", "b", "south-gate", "c", "d", "stage-03", "e", "oasis", "f", "old-dam");

function cleared(store, registry, ...ids) {
  const records = createArenaRecords({ storage: store, registry });
  for (const id of ids) records.recordClear(id, { stars: 1, score: 10, time: 50 });
  return records;
}

test("the card offers all four after support, and a locked one says when it joins", () => {
  const records = createArenaRecords({ storage: storage(), registry: FULL });
  const model = loadoutCardModel({ loadout: records.loadout(), stars: 0, companions: records.companions() });
  assert.deepEqual(model.rows.map((r) => r.slot), ["hull", "gun", "drone", "support", "companion"]);
  const row = model.rows.at(-1);
  assert.equal(row.label, "伙伴");
  assert.deepEqual(row.choices.map((c) => [c.name, c.locked, c.need, c.selected]), [
    ["独自出战", false, null, true],
    ["麻雀", true, "第 2 关后加入", false],
    ["扳手", true, "第 5 关后加入", false],
    ["铁砧", true, "第 7 关后加入", false],
    ["雨燕", true, "第 9 关后加入", false],
  ]);
  for (const choice of row.choices.slice(1)) assert.ok(choice.vehicle.length > 0 && choice.desc.length > 0 && iconPath(choice.icon), choice.id);
  const doc = page();
  const changes = [];
  const card = createLoadoutCard({ doc, onChange: (l) => changes.push(l) });
  card.render(model);
  const buttons = card.root.children[1].children.at(-1).children[1].children;
  assert.match(buttons[1].textContent, /麻雀.*第 2 关后加入/);
  assert.equal(buttons[1].attributes["aria-disabled"], "true");
  buttons[1].click();
  assert.deepEqual(changes, []);
  const short = createArenaRecords({ storage: storage(), registry: line("a", "south-gate") });
  const late = loadoutCardModel({ loadout: LOADOUT.start, stars: 0, companions: short.companions() }).rows.at(-1).choices;
  assert.deepEqual(late.map((c) => c.need), [null, "第 1 关后加入", ...Array(3).fill(LOADOUT_LABELS.joins(null))]);
  assert.equal(loadoutCardModel({ loadout: LOADOUT.start, stars: 0 }).rows.some((r) => r.slot === "companion"), false);
});

test("an open companion can be picked, dropped and started with, and shows vehicle and one line", () => {
  const records = cleared(storage(), FULL, "a", "b", "c", "d");
  const starts = [];
  const card = createLoadoutCard({ doc: page(), onStart: (l) => starts.push(l) });
  card.render(loadoutCardModel({ loadout: { ...LOADOUT.start, companion: "sparrow" }, stars: 4, companions: records.companions() }));
  const row = card.root.children[1].children.find((r) => r.dataset.slot === "companion");
  const button = (id) => row.children[1].children.find((b) => b.dataset.choice === id);
  assert.equal(button("sparrow").classList.contains("is-selected"), true);
  button("wrench").click();
  assert.equal(card.loadout().companion, "wrench");
  assert.match(button("wrench").textContent, /扳手中型工程车/);
  assert.match(row.textContent, /修你/);
  button("anvil").click();
  assert.equal(card.loadout().companion, "wrench", "the locked one stays put");
  button("none").click();
  card.startButton.click();
  assert.equal(starts[0].companion, "none");
});

test("a stage that frees a character leaves the name off its card", () => {
  const { rows } = loadoutCardModel({ loadout: { ...LOADOUT.start, companion: "sparrow" }, stars: 0, companions: { open: ["sparrow", "wrench"], gates: {}, out: ["sparrow"] } });
  const row = rows.find((r) => r.slot === "companion");
  assert.deepEqual(row.choices.map((c) => c.id), ["none", "wrench", "anvil", "swift"]);
  assert.equal(row.choices.find((c) => c.selected).id, "none");
});

test("the record takes nobody first, the first friend once one is open, and then keeps the player's choice", () => {
  const store = storage();
  assert.equal("companion" in createArenaRecords({ storage: store, registry: FULL }).loadout(), false);
  const records = cleared(store, FULL, "a", "b");
  assert.equal(records.loadout().companion, "sparrow");
  records.setLoadout({ ...LOADOUT.start, companion: "none" });
  const alone = createArenaRecords({ storage: store, registry: FULL });
  assert.equal("companion" in alone.loadout(), false, "a player who goes alone stays alone");
  assert.equal("companion" in cleared(store, FULL, "c", "d").loadout(), false);
  const later = createArenaRecords({ storage: store, registry: FULL });
  assert.equal(later.setLoadout({ ...LOADOUT.start, companion: "wrench" }).companion, "wrench");
  assert.equal(createArenaRecords({ storage: store, registry: FULL }).loadout().companion, "wrench");
  assert.equal("companion" in later.setLoadout({ ...LOADOUT.start, companion: "anvil" }), false, "a locked one is not taken");
});

test("a stage that keeps the chosen friend out does not lose the choice", () => {
  const store = storage();
  const records = cleared(store, FULL, "a", "b", "c", "d");
  records.setLoadout({ ...LOADOUT.start, companion: "sparrow" });
  records.setLoadout({ ...LOADOUT.start, companion: "none" }, { out: ["sparrow"] });
  assert.equal(records.loadout().companion, "sparrow");
  records.setLoadout({ ...LOADOUT.start, companion: "wrench" }, { out: ["sparrow"] });
  assert.equal(records.loadout().companion, "wrench");
});

test("an old record without the field loads, and a damaged field means nobody was chosen", () => {
  const store = storage();
  cleared(store, FULL, "a");
  const key = ARENA_RECORDS.key;
  const old = JSON.parse(store.getItem(key));
  delete old.loadout.companion;
  store.setItem(key, JSON.stringify(old));
  assert.deepEqual(createArenaRecords({ storage: store, registry: FULL }).loadout(), { ...LOADOUT.start });
  store.setItem(key, JSON.stringify({ ...old, loadout: { ...old.loadout, companion: { evil: 1 } } }));
  assert.deepEqual(createArenaRecords({ storage: store, registry: FULL }).loadout(), { ...LOADOUT.start });
});

test("a portrait replaces the icon only when its file loads", () => {
  const doc = page();
  const face = createFace(doc, "face");
  face.show("sparrow", "aim");
  const [, image] = doc.made;
  assert.equal(image.src, COMPANION_PORTRAITS.sparrow);
  assert.match(face.element.innerHTML, /<svg/);
  assert.equal(face.element.children.length, 0);
  image.onload();
  assert.equal(face.element.innerHTML, "");
  assert.deepEqual(face.element.children, [image]);
  face.show("wrench", "wrench");
  assert.match(face.element.innerHTML, /<svg/);
  image.onload();
  assert.equal(face.element.attributes["data-portrait"], "false", "a late picture of someone else is dropped");
  assert.deepEqual(Object.keys(COMPANION_PORTRAITS), [...COMPANION_IDS]);
});

function chipOf(state) {
  const model = arenaHudModel({ ...hudInput(state, { stageLabel: "x", level: 1 }) }, { project: (x, y) => ({ x, y }), protectedRect: { x: 0, y: 0, w: 100, h: 100 }, viewport: { w: 200, h: 200 } });
  return model.companion;
}

test("the chip shows name, health and order, and counts the seconds of a fallen friend", () => {
  const { sim } = createArenaSession(STAGE_01_ENCOUNTER, { seed: 4, loadout: { companion: "wrench" } });
  const tank = sim.state.allies[0];
  tank.sp = tank.spMax / 4;
  assert.deepEqual(chipOf(sim), { who: "wrench", name: "扳手", icon: "wrench", order: "follow", back: null, share: 0.25, status: ARENA_HUD_LABELS.companionOrder.follow });
  sim.state.companion.order = "hold";
  assert.equal(chipOf(sim).status, "守住这里");
  sim.state.allies.length = 0;
  Object.assign(sim.state.companion, { id: null, backAt: sim.state.time + 11.4 });
  assert.deepEqual([chipOf(sim).status, chipOf(sim).share], ["12 秒后回来", 0]);
  assert.equal(chipOf(createArenaSession(STAGE_01_ENCOUNTER, { seed: 4 }).sim), null);
  const doc = page();
  const root = element();
  const hud = createArenaHud(root, { doc, target: { addEventListener() {} } });
  assert.equal(hud.companion.hidden, true);
  const seams = { project: (x, y) => ({ x, y }), protectedRect: { x: 0, y: 0, w: 100, h: 100 }, viewport: { w: 200, h: 200 } };
  hud.render(arenaHudModel(hudInput(sim, { stageLabel: "x", level: 1 }), seams));
  assert.equal(hud.companion.hidden, false);
  assert.equal(hud.companion.attributes["data-away"], "true");
  assert.equal(find(root, "ahud-companion-name").textContent, "扳手");
});

test("a fall, the warning and the return each speak once in plain words, the start of a stage does not", () => {
  const at = { who: "anvil", x: 0, y: 0 };
  assert.equal(arenaCalloutFor({ type: "companion-joined", at: 0, ...at }), null);
  assert.equal(arenaCalloutFor({ type: "companion-joined", at: 40, ...at }).text, "铁砧归队了");
  assert.equal(arenaCalloutFor({ type: "companion-down", at: 9, seconds: 25, ...at }).text, "铁砧的车坏了 · 25 秒后回来");
  assert.equal(arenaCalloutFor({ type: "companion-down", at: 9, seconds: 10, ...at, who: "swift" }).text, "雨燕的飞机坏了 · 10 秒后回来");
  assert.equal(arenaCalloutFor({ type: "companion-returning", at: 31, seconds: 3, ...at }).text, "铁砧修好了 · 3 秒后归队");
  assert.equal(arenaCalloutFor({ type: "companion-order", at: 5, order: "hold", ...at }).text, "铁砧 · 守住这里");
  for (const type of ["companion-joined", "companion-down", "companion-returning", "companion-order", "companion-mended", "target-marked"]) assert.ok(cueForEvent({ type, at: 3, ...at }), type);
});

test("E, the pad's top button and a touch on the chip all give the command, and nothing else sends it", () => {
  const target = element();
  const chip = element();
  let t = 0;
  const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })) };
  const before = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { getGamepads: () => [pad] } });
  try {
    const input = createArenaInput({ target, root: element(), controls: { command: chip }, now: () => t });
    const act = () => input.action((t += 16));
    assert.equal("command" in act(), false);
    target.dispatch("keydown", { code: "KeyE" });
    assert.equal(act().command, true);
    target.dispatch("keyup", { code: "KeyE" });
    assert.equal("command" in act(), false);
    chip.dispatch("pointerdown", { pointerId: 3, clientX: 1, clientY: 1, pointerType: "touch" });
    assert.equal(act().command, true);
    chip.dispatch("pointerup", { pointerId: 3, clientX: 1, clientY: 1, pointerType: "touch" });
    assert.equal("command" in act(), false);
    const button = ARENA_INPUT.padButtons.command;
    assert.equal(Object.values(ARENA_INPUT.padButtons).filter((b) => b === button).length, 1);
    pad.buttons[button] = { pressed: true, value: 1 };
    assert.equal(act().command, true);
  } finally {
    if (before) Object.defineProperty(globalThis, "navigator", before);
    else delete globalThis.navigator;
  }
});

test("the companions are told apart at a glance and keep the base unit's body", () => {
  const seen = new Set();
  for (const who of COMPANION_IDS) {
    const kind = allyKind(who);
    assert.ok(isCompanionKind(kind));
    assert.equal(tankKindFaction(kind), "player");
    assert.equal(tankModelName(kind), COMPANIONS.crew[who].unit);
    const plain = createTankView({ kind: allyKind(COMPANIONS.crew[who].unit), id: 1, slim: true });
    const view = createTankView({ kind, id: 2, slim: true });
    assert.equal(view.meshes.length, 2);
    const count = (v) => v.meshes.reduce((sum, mesh) => sum + mesh.geometry.getAttribute("position").count, 0);
    assert.ok(count(view) > count(plain), `${who} carries its own gear`);
    seen.add(Array.from(view.meshes[0].geometry.getAttribute("color").array.slice(0, 3)).map((c) => c.toFixed(3)).join());
    assert.ok(COMPANION_KITS[who].turret().length > 0);
  }
  assert.equal(seen.size, COMPANION_IDS.length);
  assert.equal(isCompanionKind(allyKind("basic")), false);
  assert.equal(isCompanionKind("sparrow"), false);
});

test("the pool makes room for one friend at the start and adds no node when it falls and returns", () => {
  assert.deepEqual(poolBudget(STAGE_01_ENCOUNTER), { size: ARENA_VIEW.budget.tanks + 1 });
  assert.deepEqual(poolBudget(STAGE_01_ENCOUNTER, 1), { size: ARENA_VIEW.budget.tanks + 2, stock: ARENA_VIEW.budget.tankStock + 1 });
  assert.equal(poolBudget(LANE_STAGE, 1).size, poolBudget(LANE_STAGE).size + 1);
  const scene = new Group();
  const pool = createTankPool({ scene, ...poolBudget(STAGE_01_ENCOUNTER, 1) });
  pool.prepare({ basic: 2, [allyKind("wrench")]: 1 });
  const { size } = pool;
  const nodes = scene.children.length;
  for (let k = 0; k < 3; k += 1) {
    const view = pool.acquire({ kind: allyKind("wrench"), id: 10 + k });
    assert.equal(view.meshes.length, 2);
    pool.release(10 + k);
    const wreck = pool.borrow(allyKind("wrench"), "wreck:0");
    pool.giveBack(wreck);
  }
  assert.deepEqual([pool.size, scene.children.length], [size, nodes]);
  const { sim } = createArenaSession(STAGE_01_ENCOUNTER, { seed: 4, loadout: { companion: "sparrow" } });
  assert.equal(viewKindOf(sim.state.allies[0]), allyKind("sparrow"));
});

function field() {
  const scene = new Scene();
  const view = createCompanionView(scene);
  const meshes = new Map();
  scene.traverse((node) => node.name?.startsWith("arena:companion:") && meshes.set(node.name.slice(16), node));
  const lit = () => [...meshes].filter(([, mesh]) => mesh.visible).map(([name]) => name);
  return { scene, view, meshes, lit };
}

const POSES = [{ id: 0, x: 0, y: 0, h: 0 }, { id: 5, x: 4, y: 0, h: 0 }, { id: 9, x: 0, y: -12, h: 0 }];

test("the mark, the order sign and the repair show only while they are due, without a new node", () => {
  const { scene, view, meshes, lit } = field();
  assert.deepEqual([...meshes.keys()].sort(), ["aim", "follow", "hold", "mark", "plus", "ring"]);
  const nodes = scene.children.length;
  const companion = { who: "sparrow", id: 5, order: "follow", mark: null };
  const frame = (events = [], dt = 1 / 60) => view.frame({ dt, state: { companion }, poses: POSES, events });
  view.frame({ dt: 1 / 60, state: {}, poses: POSES });
  assert.deepEqual(lit(), []);
  frame();
  assert.deepEqual(lit(), ["follow"]);
  companion.order = "hold";
  companion.mark = { id: 9, until: 5 };
  frame();
  assert.deepEqual(lit().sort(), ["aim", "hold", "mark"], "the mark is a frame and a sight, not a colour alone");
  const at = meshes.get("mark").getMatrixAt(0);
  assert.deepEqual([at[12], at[14]], [0, -12]);
  companion.mark = { id: 77, until: 5 };
  frame();
  assert.deepEqual(lit(), ["hold"], "a mark on a tank out of sight draws nothing");
  companion.mark = null;
  frame([{ type: "companion-mended", target: 0, x: 0, y: 0 }]);
  for (let k = 0; k < 12; k += 1) frame();
  assert.deepEqual(lit().sort(), ["hold", "plus", "ring"]);
  for (let t = 0; t < COMPANION_VIEW.mend.seconds; t += 1 / 60) frame();
  assert.deepEqual(lit(), ["hold"]);
  companion.id = null;
  frame();
  assert.deepEqual(lit(), []);
  assert.equal(scene.children.length, nodes);
  view.clear();
  assert.equal(view.snapshot().follow, 0);
});

test("every sign can be drawn anywhere on the field: no batch is culled to one corner", () => {
  const { meshes } = field();
  for (const [name, mesh] of meshes) {
    const corners = Array.from({ length: Math.min(4, mesh.count) }, (_, k) => mesh.getMatrixAt(k)).map((m) => `${Math.sign(m[12])},${Math.sign(m[14])}`);
    assert.equal(new Set(corners).size, 4, name);
  }
});

test("the first time a friend is there, a hint tells how to command it, and the first order closes it", () => {
  const teaching = createArenaTeaching();
  const { sim } = createArenaSession(STAGE_01_ENCOUNTER, { seed: 4, loadout: { companion: "sparrow" } });
  const show = [];
  const hide = [];
  const run = (dt, events = []) => {
    const out = teaching.update(dt, { state: sim.state, events });
    show.push(...out.show.map((s) => s.id));
    hide.push(...out.hide);
  };
  for (let k = 0; k < 60 && !show.includes("companion"); k += 1) run(0.5);
  assert.ok(show.includes("companion"));
  const events = [...stepArenaSlice(sim, { ...IDLE, command: true })];
  assert.ok(events.some((e) => e.type === "companion-order"));
  run(0.1, events);
  assert.ok(hide.includes("companion"));
  assert.match(hintText("companion", "fine"), /按 E/);
  assert.match(hintText("companion", "touch"), /点/);
  const plain = createArenaTeaching();
  const alone = createArenaSession(STAGE_01_ENCOUNTER, { seed: 4 }).sim;
  const seen = [];
  for (let k = 0; k < 30; k += 1) seen.push(...plain.update(0.5, { state: alone.state, events: [] }).show.map((s) => s.id));
  assert.equal(seen.includes("companion"), false);
});
