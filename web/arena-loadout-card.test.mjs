import assert from "node:assert/strict";
import test from "node:test";

import { LOADOUT_LABELS, createLoadoutCard, loadoutCardModel } from "./arena/loadout-card.mjs";
import { createArenaSession, hudInput, viewKindOf } from "./arena/session.mjs";
import { STAGE_01_ENCOUNTER } from "../slice/arenas/stage-01.mjs";
import { serviceRank } from "../slice/service.mjs";
import { LOADOUT, SERVICE, UNLOCKS } from "../slice/tuning.mjs";
import { PAINTS } from "./arena/paints.mjs";

function fakeElement(tag = "div") {
  const listeners = new Map();
  const classes = new Set();
  const node = {
    tagName: tag.toUpperCase(),
    children: [],
    dataset: {},
    attributes: {},
    style: {
      values: {},
      setProperty(name, value) {
        node.style.values[name] = value;
      },
    },
    innerHTML: "",
    _text: "",
    get textContent() {
      return node._text + node.children.map((c) => c.textContent).join("");
    },
    set textContent(value) {
      node._text = value;
      node.children = [];
    },
    set className(value) {
      for (const name of String(value).split(/\s+/).filter(Boolean)) classes.add(name);
    },
    append(...nodes) {
      node.children.push(...nodes);
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    click() {
      for (const fn of listeners.get("click") ?? []) fn({ stopPropagation() {} });
    },
    setAttribute(name, value) {
      node.attributes[name] = String(value);
    },
    classList: {
      toggle(name, on) {
        if (on) classes.add(name);
        else classes.delete(name);
      },
      contains: (name) => classes.has(name),
    },
  };
  return node;
}

const doc = { createElement: (tag) => fakeElement(tag) };

function card(stars, loadout = LOADOUT.start, table = UNLOCKS) {
  const changes = [];
  const starts = [];
  const c = createLoadoutCard({ doc, onChange: (l) => changes.push(l), onStart: (l) => starts.push(l) });
  c.render(loadoutCardModel({ loadout, stars, table }));
  return { c, changes, starts };
}

function rowsOf(c) {
  return c.root.children[1].children;
}

function buttonOf(c, slot, id) {
  const row = rowsOf(c).find((r) => r.dataset.slot === slot);
  return row.children[1].children.find((b) => b.dataset.choice === id);
}

test("the card offers four slots in Chinese; a locked choice shows its price in stars", () => {
  const model = loadoutCardModel({ loadout: LOADOUT.start, stars: 5 });
  assert.deepEqual(model.rows.map((r) => r.label), ["车体", "大炮", "无人机", "支援"]);
  const gun = model.rows[1].choices;
  assert.deepEqual(gun.map((c) => [c.id, c.locked, c.price]), [["cannon", false, 0], ["autocannon", false, 4], ["howitzer", true, 10], ["railgun", true, 18], ["rocket", true, 12], ["grenade", true, 24]]);
  const { c } = card(5);
  const rail = buttonOf(c, "gun", "railgun");
  assert.equal(rail.dataset.locked, "true");
  assert.match(rail.textContent, /★18/);
  assert.equal(rail.attributes["aria-disabled"], "true");
  assert.match(c.root.children[0].textContent, /★ 5/);
});

test("the turret waits for the companion who builds it and says after which stage", () => {
  const gates = { sparrow: 2, wrench: 5, anvil: 7 };
  const supports = (companions) => loadoutCardModel({ loadout: LOADOUT.start, stars: 75, companions }).rows[3].choices;
  const turret = (companions) => supports(companions).find((choice) => choice.id === "turret");
  assert.deepEqual([turret({ open: ["sparrow"], gates }).locked, turret({ open: ["sparrow"], gates }).price], [true, "第 5 关后"]);
  assert.equal(turret({ open: ["sparrow"], gates }).need, "第 5 关后由扳手交给你");
  assert.equal(turret({ open: ["sparrow", "wrench"], gates }).locked, false);
  assert.equal(turret({ open: ["sparrow"], gifts: ["sparrow", "turret"], gates }).locked, false);
  assert.ok(supports({ open: [], gates }).filter((choice) => choice.id !== "turret").every((choice) => !choice.locked));
});

test("unlock prices are read from the one table: change the table and the card follows", () => {
  const cheaper = { ...UNLOCKS, gun: { ...UNLOCKS.gun, railgun: { stars: 2 } } };
  const { c } = card(5, LOADOUT.start, cheaper);
  const rail = buttonOf(c, "gun", "railgun");
  assert.equal(rail.dataset.locked, "false");
  assert.doesNotMatch(rail.textContent, /★/);
  const dear = { ...UNLOCKS, gun: { ...UNLOCKS.gun, autocannon: { stars: 30 } } };
  assert.match(buttonOf(card(5, LOADOUT.start, dear).c, "gun", "autocannon").textContent, /★30/);
});

test("touch or mouse: a tap selects an unlocked choice, a locked one stays put, and 出击 starts with the loadout", () => {
  const { c, changes, starts } = card(6);
  buttonOf(c, "gun", "railgun").click();
  assert.deepEqual(changes, []);
  buttonOf(c, "hull", "scout").click();
  buttonOf(c, "support", "air").click();
  assert.deepEqual(changes.at(-1), { hull: "scout", gun: "cannon", drone: "gun", support: "air" });
  assert.equal(buttonOf(c, "hull", "scout").classList.contains("is-selected"), true);
  assert.equal(c.startButton.textContent, LOADOUT_LABELS.start);
  c.startButton.click();
  assert.deepEqual(starts, [{ hull: "scout", gun: "cannon", drone: "gun", support: "air" }]);
});

test("keyboard: ←→ change the focused slot among unlocked choices, ↑↓ move between slots, Enter starts", () => {
  const { c, starts } = card(10);
  assert.equal(c.key({ key: "ArrowDown", code: "ArrowDown" }), true);
  c.key({ key: "ArrowRight", code: "ArrowRight" });
  c.key({ key: "ArrowRight", code: "ArrowRight" });
  assert.equal(c.loadout().gun, "howitzer");
  c.key({ key: "ArrowRight", code: "ArrowRight" });
  assert.equal(c.loadout().gun, "cannon", "the locked Railgun is skipped");
  c.key({ key: "ArrowLeft", code: "ArrowLeft" });
  assert.equal(c.loadout().gun, "howitzer");
  c.key({ key: "ArrowUp", code: "ArrowUp" });
  c.key({ key: "ArrowRight", code: "ArrowRight" });
  assert.equal(c.loadout().hull, "scout");
  assert.equal(c.key({ key: "q", code: "KeyQ" }), false);
  assert.equal(c.key({ key: "Enter", code: "Enter" }), true);
  assert.deepEqual(starts, [{ hull: "scout", gun: "howitzer", drone: "gun", support: "missiles" }]);
  c.close();
  assert.equal(c.key({ key: "Enter", code: "Enter" }), false);
});

test("gamepad: the d-pad changes the loadout and A starts", () => {
  const { c, starts } = card(4);
  const pad = (pressed = [], axes = [0, 0]) => ({ connected: true, axes, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: pressed.includes(i) })) });
  c.poll(pad([13]));
  c.poll(pad());
  c.poll(pad([15]));
  c.poll(pad([15]));
  assert.equal(c.loadout().gun, "autocannon", "a held button moves once");
  c.poll(pad([0]));
  assert.deepEqual(starts, [{ hull: "vanguard", gun: "autocannon", drone: "gun", support: "missiles" }]);
});

function cardWithMutators(stars, medals, mutators = [], loadout = LOADOUT.start) {
  const changes = [];
  const starts = [];
  const c = createLoadoutCard({ doc, onChange: (l) => changes.push(l), onStart: (l) => starts.push(l) });
  c.render(loadoutCardModel({ loadout, stars, medals, mutators }));
  return { c, changes, starts };
}

test("the mutator row appears only when medals are tracked; prices gate each choice", () => {
  const plain = loadoutCardModel({ loadout: LOADOUT.start, stars: 5 });
  assert.deepEqual(plain.rows.map((r) => r.slot), ["hull", "gun", "drone", "support"]);
  const model = loadoutCardModel({ loadout: LOADOUT.start, stars: 5, medals: 5, mutators: ["mirror"] });
  const row = model.rows.at(-1);
  assert.equal(row.slot, "mutators");
  assert.equal(row.label, "变异");
  assert.equal(row.multiple, true);
  assert.deepEqual(row.choices.map((c) => [c.id, c.locked, c.price, c.selected]), [
    ["mirror", false, 2, true],
    ["elite", true, 14, false],
    ["ironRain", true, 9, false],
    ["blackout", true, 18, false],
    ["rush", false, 5, false],
  ]);
  const { c } = cardWithMutators(5, 5, ["mirror"]);
  const elite = buttonOf(c, "mutators", "elite");
  assert.equal(elite.dataset.locked, "true");
  assert.match(elite.attributes["aria-label"], /14 枚勋章/);
  assert.equal(buttonOf(c, "mutators", "mirror").classList.contains("is-selected"), true);
});

test("tapping toggles unlocked mutators into the mutators list; locked ones stay put", () => {
  const { c, changes, starts } = cardWithMutators(5, 5);
  buttonOf(c, "mutators", "blackout").click();
  assert.deepEqual(changes, []);
  buttonOf(c, "mutators", "rush").click();
  assert.deepEqual(changes.at(-1).mutators, ["rush"]);
  buttonOf(c, "mutators", "mirror").click();
  assert.deepEqual(changes.at(-1).mutators, ["mirror", "rush"]);
  buttonOf(c, "mutators", "rush").click();
  assert.deepEqual(changes.at(-1).mutators, ["mirror"]);
  assert.equal(buttonOf(c, "mutators", "rush").classList.contains("is-selected"), false);
  c.startButton.click();
  assert.deepEqual(starts.at(-1), { hull: "vanguard", gun: "cannon", drone: "gun", support: "missiles", mutators: ["mirror"] });
});

test("keyboard: ←→ move the dashed cursor on the mutator row, Enter toggles the focused mutator", () => {
  const { c } = cardWithMutators(5, 18);
  c.key({ key: "ArrowDown", code: "ArrowDown" });
  c.key({ key: "ArrowDown", code: "ArrowDown" });
  c.key({ key: "ArrowDown", code: "ArrowDown" });
  c.key({ key: "ArrowDown", code: "ArrowDown" });
  assert.equal(c.state().focus, 4);
  c.key({ key: "ArrowRight", code: "ArrowRight" });
  assert.deepEqual(c.loadout().mutators, []);
  c.key({ key: "Enter", code: "Enter" });
  assert.deepEqual(c.loadout().mutators, ["elite"], "cursor sat on elite after one right step");
  c.key({ key: "ArrowLeft", code: "ArrowLeft" });
  c.key({ key: "Enter", code: "Enter" });
  assert.deepEqual(c.loadout().mutators, ["mirror", "elite"]);
  c.key({ key: "ArrowRight", code: "ArrowRight" });
  c.key({ key: "Enter", code: "Enter" });
  assert.deepEqual(c.loadout().mutators, ["mirror"], "elite toggled back off");
  const cursor = rowsOf(c).find((r) => r.dataset.slot === "mutators").children[1].children.findIndex((b) => b.classList.contains("is-cursor"));
  assert.equal(cursor, 1);
});

test("the mutator multiplier label rides on each choice's description", () => {
  const { c } = cardWithMutators(5, 18);
  c.key({ key: "ArrowDown", code: "ArrowDown" });
  c.key({ key: "ArrowDown", code: "ArrowDown" });
  c.key({ key: "ArrowDown", code: "ArrowDown" });
  c.key({ key: "ArrowDown", code: "ArrowDown" });
  c.key({ key: "ArrowRight", code: "ArrowRight" });
  const desc = rowsOf(c).find((r) => r.dataset.slot === "mutators").children[2].textContent;
  assert.match(desc, /得分 ×1\.3/);
  assert.match(buttonOf(c, "mutators", "elite").textContent, /×1\.3/);
});

test("the session starts with the chosen loadout: the player's view follows the hull and the support button the support", () => {
  const session = createArenaSession(STAGE_01_ENCOUNTER, { seed: 4, loadout: { hull: "bastion", gun: "railgun", support: "air" } });
  const p = session.sim.state.player;
  assert.equal(viewKindOf(p), "bastion");
  assert.equal(p.gun, "railgun");
  assert.equal(p.spMax, LOADOUT.hulls.bastion.sp);
  const support = hudInput(session.sim, { stageLabel: "x", level: 1 }).buttons.find((b) => b.key === "support");
  assert.equal(support.name, "空袭");
  assert.equal(support.icon, "bomber");
  const plain = createArenaSession(STAGE_01_ENCOUNTER, { seed: 4 });
  assert.equal(viewKindOf(plain.sim.state.player), "vanguard");
  assert.equal(hudInput(plain.sim, { stageLabel: "x", level: 1 }).buttons[0].name, "导弹齐射");
});

test("the hull row shows the chosen hull's rank, its experience and what the rank gives", () => {
  const xp = { vanguard: 0, scout: SERVICE.xp[2] + 100, bastion: SERVICE.xp.at(-1) };
  const c = createLoadoutCard({ doc });
  c.render(loadoutCardModel({ loadout: LOADOUT.start, stars: 30, service: (hull) => serviceRank(xp[hull]) }));
  const row = rowsOf(c).find((r) => r.dataset.slot === "hull");
  const rank = () => row.children[0].children[0].textContent;
  const share = () => Number(row.children[2].style.values["--share"]);
  const desc = () => row.children[3].textContent;
  assert.equal(rank(), "1级");
  assert.match(desc(), /经验 0\/150$/);
  c.select("hull", "scout");
  assert.equal(rank(), "3级");
  assert.equal(share(), 100 / (SERVICE.xp[3] - SERVICE.xp[2]));
  assert.match(desc(), /装填 −2% · 移动 \+2% · 经验 100\/400$/);
  c.select("hull", "bastion");
  assert.equal(rank(), "10级");
  assert.equal(share(), 1);
  assert.match(desc(), /经验已满$/);
  const others = loadoutCardModel({ loadout: LOADOUT.start, stars: 30, service: (hull) => serviceRank(xp[hull]) }).rows.filter((r) => r.slot !== "hull");
  assert.ok(others.every((r) => r.choices.every((choice) => choice.service === undefined)));
});

test("the paint row shows every paint as a swatch, names what opens a locked one, and reports the pick", () => {
  const changes = [];
  const c = createLoadoutCard({ doc, onChange: (l) => changes.push(l) });
  c.render(loadoutCardModel({ loadout: LOADOUT.start, stars: 8, paint: "gold", paints: ["gold", "porcelain"] }));
  const row = rowsOf(c).find((r) => r.dataset.slot === "paint");
  const buttons = row.children[1].children;
  assert.equal(buttons.length, PAINTS.length);
  for (const button of buttons) {
    assert.match(button.children[0].style.values["--hull"], /^#[0-9a-f]{6}$/);
    assert.ok(button.attributes["aria-label"].length > 0);
  }
  const locked = buttonOf(c, "paint", "monarch");
  assert.equal(locked.attributes["aria-label"], "王者（任一车体升到 10 级）");
  assert.match(locked.textContent, /10级/);
  locked.click();
  assert.equal(c.loadout().paint, "gold");
  assert.equal(changes.length, 0);
  buttonOf(c, "paint", "porcelain").click();
  assert.equal(changes.at(-1).paint, "porcelain");
  assert.equal(loadoutCardModel({ loadout: LOADOUT.start, stars: 8 }).rows.some((r) => r.slot === "paint"), false);
});
