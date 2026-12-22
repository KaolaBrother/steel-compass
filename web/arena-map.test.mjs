import assert from "node:assert/strict";
import test from "node:test";

import { arenaMapNodes, arenaStageCard, openThrough } from "../slice/arena-map.mjs";
import { SECRET_NAME } from "../slice/medals.mjs";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { compileArena } from "../slice/arena/compile.mjs";
import { gauntletDay } from "../slice/gauntlet.mjs";
import { GAUNTLET_MAP_LABELS, MAP_LABELS, arenaMapGroups, createArenaCampaignMap, paintArenaThumb } from "./arena/campaign-map.mjs";
import { STAGE_01_ENCOUNTER, STAGE_01_MEDALS } from "../slice/arenas/stage-01.mjs";
import { QUALITY_LABELS, createQualityControl } from "./arena/quality-control.mjs";
import { stageTheme } from "./stage-themes.mjs";

function fakeContext() {
  const calls = [];
  const ctx = {
    calls,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    imageSmoothingEnabled: true,
    fillRect: (...a) => calls.push(["fillRect", ...a]),
    beginPath: () => calls.push(["beginPath"]),
    moveTo: (...a) => calls.push(["moveTo", ...a]),
    lineTo: (...a) => calls.push(["lineTo", ...a]),
    closePath: () => calls.push(["closePath"]),
    arc: (...a) => calls.push(["arc", ...a]),
    fill: () => calls.push(["fill"]),
    stroke: () => calls.push(["stroke"]),
    save: () => calls.push(["save"]),
    restore: () => calls.push(["restore"]),
  };
  return ctx;
}

function fakeElement(tag = "div") {
  const listeners = new Map();
  const classes = new Set();
  const ctx = tag === "canvas" ? fakeContext() : null;
  const node = {
    tagName: tag.toUpperCase(),
    children: [],
    dataset: {},
    attributes: {},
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
    focus() {},
    getContext() {
      return ctx;
    },
    ctx,
    setAttribute(name, value) {
      node.attributes[name] = String(value);
    },
    removeAttribute(name) {
      delete node.attributes[name];
    },
    classList: {
      add(name) {
        classes.add(name);
      },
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

function fakeRecords(entries = {}, unlockedThrough = 1) {
  return {
    unlockedThrough,
    stage: (level) => entries[level] ?? null,
  };
}

function map(host, records, options = {}) {
  const starts = [];
  const m = createArenaCampaignMap(host, {
    document: doc,
    records,
    onStart: (level) => starts.push(level),
    ...options,
  });
  m.update();
  return { m, starts };
}

function nodeOf(host, level) {
  return host.children[0].querySelectorAll?.("button")
    ?? host.children[0].children.flatMap((g) => g.children[1].children).find((b) => b.dataset.level === String(level));
}

function nodesOf(host) {
  return host.children[0].children.flatMap((g) => g.children[1].children);
}

test("openThrough clamps the unlock frontier to the registry", () => {
  assert.equal(openThrough(1), 1);
  assert.equal(openThrough(0), 1);
  assert.equal(openThrough(99), 10);
  assert.equal(openThrough(undefined), 1);
});

test("arenaMapNodes locks past the frontier, carries stars and earned medals, highlights the next stage", () => {
  const nodes = arenaMapNodes({
    unlockedThrough: 3,
    entries: {
      1: { stars: 3, medals: ["bell-toll", "banked-shell"] },
      2: { stars: 1, medals: [] },
    },
  });
  assert.equal(nodes.length, 10);
  assert.equal(nodes[0].locked, false);
  assert.equal(nodes[0].stars, 3);
  assert.equal(nodes[2].locked, false);
  assert.equal(nodes[3].locked, true);
  assert.deepEqual(nodes[0].medals.map((m) => [m.id, m.earned]), STAGE_01_MEDALS.map((m) => [m.id, m.id === "bell-toll" || m.id === "banked-shell"]));
  assert.equal(nodes[2].highlighted, true);
  assert.equal(nodes[1].highlighted, false);
});

test("arenaStageCard returns records-backed model or null for a stranger", () => {
  assert.equal(arenaStageCard(42, null), null);
  const card = arenaStageCard(1, { stars: 2, bestScore: 5100, bestTime: 71.4, medals: ["bell-toll"] });
  assert.equal(card.title, "第一关 · 集市广场");
  assert.equal(card.stars, 2);
  assert.equal(card.bestScore, 5100);
  assert.equal(card.medals[0].earned, true);
  assert.equal(card.medals[1].earned, false);
  assert.equal(card.medals[1].name, "桶爆");
  const secret = STAGE_01_MEDALS.at(-1);
  assert.deepEqual([card.medals.at(-1).name, card.medals.at(-1).desc], [SECRET_NAME, secret.hint]);
  const found = arenaStageCard(1, { stars: 1, medals: [secret.id] }).medals.at(-1);
  assert.deepEqual([found.name, found.desc, found.earned], [secret.name, secret.desc, true]);
});

test("the map paints a node per stage with hour groups, thumbnails, stars and medal pips", () => {
  const host = fakeElement();
  const { m } = map(host, fakeRecords({ 1: { stars: 2, medals: ["bell-toll"] } }, 3));
  const groups = host.children[0].children;
  assert.deepEqual(arenaMapGroups().map((g) => [g.hour, g.entries.length]), groups.slice(0, arenaMapGroups().length).map((g) => [g.dataset.hour, g.children[1].children.length]));
  assert.equal(groups[arenaMapGroups().length].dataset.hour, "gauntlet");
  const node = nodeOf(host, 1);
  assert.equal(node.dataset.locked, "false");
  assert.equal(node.classList.contains("is-current"), false);
  assert.equal(node.children[2].textContent, "集市广场");
  assert.equal(nodeOf(host, 10).children[2].textContent, "最后的围城");
  const stars = node.children[3].children;
  assert.deepEqual(stars.map((s) => s.dataset.earned), ["true", "true", "false"]);
  const medals = node.children[4].children;
  assert.deepEqual(medals.map((s) => s.dataset.earned), ["true", "false", "false", "false"]);
  const second = nodeOf(host, 2);
  assert.equal(second.classList.contains("is-current"), true);
  assert.equal(nodeOf(host, 3).classList.contains("is-current"), false);
  assert.equal(nodeOf(host, 4).dataset.locked, "true");
  assert.equal(m.state().card, null);
});

test("a locked node shakes and cannot be opened; an open node shows its card and starts it", () => {
  const host = fakeElement();
  const { m, starts } = map(host, fakeRecords({}, 2));
  assert.equal(m.choose(4), false);
  assert.equal(m.state().shaking, 4);
  assert.equal(m.state().card, null);
  assert.equal(m.choose(2), true);
  assert.equal(m.state().card, 2);
  const card = host.children[1];
  assert.equal(card.hidden, false);
  assert.match(card.textContent, /第二关 · 老城弯街/);
  assert.match(card.textContent, /最佳得分/);
  m.start();
  assert.deepEqual(starts, [2]);
  assert.equal(m.state().card, null);
});

test("the card lists each medal's ask with its earned state", () => {
  const host = fakeElement();
  const { m } = map(host, fakeRecords({ 1: { stars: 1, medals: ["drum-bloom"] } }, 2));
  m.open(1);
  const medalList = host.children[1].children[0].children[3];
  const items = medalList.children;
  assert.equal(items.length, STAGE_01_MEDALS.length);
  assert.equal(items[1].dataset.earned, "true");
  assert.match(items[1].textContent, /桶爆/);
  assert.match(items[1].textContent, /油桶连锁炸毁一辆坦克/);
  assert.equal(items[0].dataset.earned, "false");
  assert.deepEqual(items.map((item) => item.dataset.secret), ["false", "false", "false", "true"]);
  assert.match(items[3].textContent, new RegExp(SECRET_NAME));
});

test("the gauntlet node sits after the ten stages and stays locked until stage ten clears", () => {
  const host = fakeElement();
  const { m } = map(host, fakeRecords({}, 4), { gauntlet: () => ({ unlocked: false, best: null, day: gauntletDay("2026-01-05") }) });
  const gauntlet = host.children[0].children.at(-1);
  const button = gauntlet.children[1].children[0];
  assert.equal(button.dataset.control, "gauntlet");
  assert.equal(button.dataset.locked, "true");
  assert.match(button.getAttribute?.("aria-label") ?? button.attributes["aria-label"], /通关第十关后解锁/);
  assert.equal(m.chooseGauntlet(), false);
  assert.equal(m.state().gauntlet.unlocked, false);
  assert.equal(m.state().gauntletCard, false);
});

test("the unlocked gauntlet card shows the day's mutators and best run, and start launches the run", () => {
  const host = fakeElement();
  const launched = [];
  const day = gauntletDay("2026-01-05");
  const info = { unlocked: true, best: { day: "2026-01-04", cleared: 7, score: 9000, time: 500, mutators: ["rush", "blackout"] }, day };
  const { m } = map(host, fakeRecords({}, 10), { gauntlet: () => info, onGauntlet: () => launched.push("go") });
  const button = host.children[0].children.at(-1).children[1].children[0];
  assert.equal(button.dataset.locked, "false");
  assert.match(button.textContent, /7\/10/);
  button.click();
  assert.equal(m.state().gauntletCard, true);
  const card = host.children[1];
  assert.match(card.textContent, /今日种子 2026-01-05/);
  assert.match(card.textContent, /急行 ×1.15/);
  assert.match(card.textContent, /夜战 ×1.15/);
  assert.match(card.textContent, /7\/10/);
  assert.match(card.textContent, /9000/);
  assert.match(card.textContent, /十关连打/);
  m.start();
  assert.deepEqual(launched, ["go"]);
  assert.equal(m.state().gauntletCard, false);
});

test("a gauntlet run with no record yet invites a first attempt", () => {
  const host = fakeElement();
  const info = { unlocked: true, best: null, day: gauntletDay("2026-02-14") };
  const { m } = map(host, fakeRecords({}, 10), { gauntlet: () => info });
  const button = host.children[0].children.at(-1).children[1].children[0];
  assert.match(button.textContent, new RegExp(GAUNTLET_MAP_LABELS.mark));
  m.openGauntlet();
  assert.match(host.children[1].textContent, /暂无战绩/);
  const card = host.children[1];
  m.close();
  m.open(1);
  assert.equal(m.state().gauntletCard, false);
  assert.match(card.textContent, /标准时间/);
  assert.equal(card.children[0].children[5].hidden, true);
});

test("records changes re-render the nodes on the next update", () => {
  const entries = {};
  const records = fakeRecords(entries, 1);
  const host = fakeElement();
  const { m } = map(host, records);
  assert.equal(nodeOf(host, 2).dataset.locked, "true");
  entries[1] = { stars: 3, medals: ["bell-toll"] };
  records.unlockedThrough = 2;
  assert.equal(m.update(0.016), true);
  assert.equal(nodeOf(host, 2).dataset.locked, "false");
  assert.equal(nodeOf(host, 2).classList.contains("is-current"), true);
});

test("paintArenaThumb draws every view descriptor layer", () => {
  const compiled = compileArena(STAGE_01_ENCOUNTER.arena);
  const ctx = fakeContext();
  paintArenaThumb(ctx, compiled, stageTheme(1).palette);
  const fills = ctx.calls.filter(([k]) => k === "fill").length;
  const strokes = ctx.calls.filter(([k]) => k === "stroke").length;
  const arcs = ctx.calls.filter(([k]) => k === "arc").length;
  const solids = compiled.view.solids.reduce((n, g) => n + g.solids.length, 0);
  const chunks = compiled.view.runs.reduce((n, r) => n + r.chunks.length, 0);
  assert.ok(fills + strokes >= solids + chunks, `draws ${fills + strokes} vs solids+chunks ${solids + chunks}`);
  assert.ok(strokes >= chunks, `strokes ${strokes} vs run chunks ${chunks}`);
  assert.ok(arcs >= compiled.markers.gates.length + 2, `marker arcs ${arcs}`);
});

test("the map offers an easy / standard toggle after the existing children and keeps the choice in the records", () => {
  let chosen = "normal";
  const records = { ...fakeRecords({}, 2), difficulty: () => chosen, setDifficulty: (key) => (chosen = key) };
  const host = fakeElement();
  const { m } = map(host, records);
  assert.equal(host.children[2].classList.contains("amap-wordmark"), true);
  assert.equal(host.children[3].classList.contains("amap-tagline"), true);
  const row = host.children[4];
  assert.equal(row.classList.contains("amap-difficulty"), true);
  assert.equal(row.attributes.role, "radiogroup");
  assert.equal(row.hidden, false);
  const [label, easy, normal] = row.children;
  assert.equal(label.textContent, MAP_LABELS.difficulty);
  assert.deepEqual([easy.textContent, normal.textContent], ["简单", "标准"]);
  assert.deepEqual([easy.dataset.control, normal.dataset.control], ["difficulty-easy", "difficulty-normal"]);
  assert.deepEqual([easy.attributes["aria-checked"], normal.attributes["aria-checked"]], ["false", "true"]);
  assert.equal(m.state().difficulty, "normal");
  easy.click();
  assert.equal(chosen, "easy");
  assert.equal(m.state().difficulty, "easy");
  assert.deepEqual([easy.attributes["aria-checked"], normal.attributes["aria-checked"]], ["true", "false"]);
  assert.equal(m.setDifficulty("hard"), "easy");
  normal.click();
  assert.equal(chosen, "normal");
  const bare = fakeElement();
  const { m: plain } = map(bare, fakeRecords({}, 2));
  assert.equal(bare.children[4].hidden, true);
  assert.equal(plain.state().difficulty, "normal");
});

test("the map offers the auto / high / medium / low quality choice after the difficulty row and keeps it in the records", () => {
  let chosen = "auto";
  const asked = [];
  const records = { ...fakeRecords({}, 2), quality: () => chosen, setQuality: (key) => { asked.push(key); chosen = key; return chosen; } };
  const host = fakeElement();
  const { m } = map(host, records);
  assert.equal(host.children[4].classList.contains("amap-difficulty"), true);
  const row = host.children[5];
  assert.equal(row.classList.contains("quality-row"), true);
  assert.equal(row.attributes.role, "radiogroup");
  assert.equal(row.attributes["aria-label"], QUALITY_LABELS.title);
  assert.equal(row.hidden, false);
  const [label, auto, high, medium, low] = row.children;
  assert.equal(row.children.length, 5);
  assert.equal(label.textContent, "画质");
  assert.deepEqual([auto, high, medium, low].map((b) => b.textContent), ["自动", "高", "中", "低"]);
  assert.deepEqual([auto, high, medium, low].map((b) => b.dataset.control), ["quality-auto", "quality-high", "quality-medium", "quality-low"]);
  assert.deepEqual([auto, high, medium, low].map((b) => b.attributes["aria-checked"]), ["true", "false", "false", "false"]);
  assert.equal(m.state().quality, "auto");
  low.click();
  assert.deepEqual(asked, ["low"]);
  assert.equal(m.state().quality, "low");
  assert.deepEqual([auto, high, medium, low].map((b) => b.attributes["aria-checked"]), ["false", "false", "false", "true"]);
  assert.deepEqual([auto, high, medium, low].map((b) => b.dataset.selected), ["false", "false", "false", "true"]);
  medium.click();
  assert.deepEqual(asked, ["low", "medium"]);
  assert.equal(m.state().quality, "medium");
  assert.deepEqual([auto, high, medium, low].map((b) => b.attributes["aria-checked"]), ["false", "false", "true", "false"]);
  high.click();
  assert.equal(chosen, "high");
  assert.equal(row.dataset.quality, "high");
  const bare = fakeElement();
  const { m: plain } = map(bare, fakeRecords({}, 2));
  assert.equal(bare.children[5].hidden, true);
  assert.equal(plain.state().quality, null);
});

test("the quality control paints what its owner kept, not what was tapped", () => {
  const asked = [];
  const control = createQualityControl(doc, { value: "low", onChange: (key) => { asked.push(key); return key === "high" ? "low" : key; } });
  const [, auto, high, medium, low] = control.row.children;
  assert.deepEqual([auto, high, medium, low].map((b) => b.attributes.role), ["radio", "radio", "radio", "radio"]);
  assert.deepEqual([auto, high, medium, low].map((b) => b.attributes["aria-checked"]), ["false", "false", "false", "true"]);
  high.click();
  assert.deepEqual(asked, ["high"]);
  assert.deepEqual([auto, high, medium, low].map((b) => b.attributes["aria-checked"]), ["false", "false", "false", "true"]);
  auto.click();
  assert.deepEqual([auto, high, medium, low].map((b) => b.attributes["aria-checked"]), ["true", "false", "false", "false"]);
  medium.click();
  assert.deepEqual([auto, high, medium, low].map((b) => b.attributes["aria-checked"]), ["false", "false", "true", "false"]);
  assert.equal(control.paint("ultra"), "auto");
  assert.equal(control.paint("high"), "high");
  assert.equal(high.dataset.selected, "true");
  const plain = createQualityControl(doc);
  assert.equal(plain.row.dataset.quality, "auto");
  plain.row.children[3].click();
  assert.equal(plain.row.dataset.quality, "medium");
  plain.row.children[4].click();
  assert.equal(plain.row.dataset.quality, "low");
});
