import assert from "node:assert/strict";
import test from "node:test";

import { arenaStageCard, chapterReview } from "../slice/arena-map.mjs";
import { SECRET_NAME } from "../slice/medals.mjs";
import { ARENA_REGISTRY, LEGACY_STAGE_IDS } from "../slice/arenas/registry.mjs";
import { TEN_STAGES, withNewStages } from "../slice/fixtures/ten-stages.mjs";
import { compileArena } from "../slice/arena/compile.mjs";
import { gauntletDay } from "../slice/gauntlet.mjs";
import { ARENA_RECORDS, createArenaRecords } from "./arena/records.mjs";
import { GAUNTLET_MAP_LABELS, MAP_LABELS, createCampaignMenu, paintArenaThumb } from "./arena/campaign-map.mjs";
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

const PASS = { stars: 2, score: 5100, time: 71.4 };
const id = (number) => LEGACY_STAGE_IDS[number];

function recordsThrough(count, { registry = ARENA_REGISTRY, medals = {} } = {}) {
  const store = new Map();
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  const records = createArenaRecords({ storage, session: null, registry });
  for (const { stage } of registry.slice(0, count)) records.recordClear(stage.id, { ...PASS, medals: medals[stage.id] ?? [] });
  return Object.assign(records, { kept: () => JSON.parse(store.get(ARENA_RECORDS.key)) });
}

function menu(records, options = {}) {
  const host = fakeElement();
  const calls = [];
  const m = createCampaignMenu(host, {
    document: doc,
    records,
    gauntlet: () => ({ ...records.gauntlet(), day: gauntletDay("2026-01-05") }),
    onStory: () => calls.push("story"),
    onStart: (number) => calls.push(number),
    onGauntlet: () => calls.push("gauntlet"),
    ...options,
  });
  return { host, m, calls };
}

function every(root) {
  return [root, ...root.children.flatMap(every)];
}

function control(host, name) {
  return every(host).find((node) => node.dataset.control === name) ?? null;
}

function byClass(host, name) {
  return every(host).filter((node) => node.classList.contains(name));
}

test("chapterReview lists only passed stages under their chapters, with stars and earned medals", () => {
  const review = chapterReview({
    passed: [id(1), id(2), id(5)],
    stage: (stage) => (stage === id(1) ? { stars: 3, medals: ["bell-toll", "banked-shell"] } : null),
    registry: TEN_STAGES,
  });
  assert.deepEqual(review.map((chapter) => [chapter.title, chapter.stages.map((stage) => stage.number)]), [["第一章 · 老城", [1, 2]], ["第三章 · 雾河", [5]]]);
  const [first, second] = review[0].stages;
  assert.equal(first.stars, 3);
  assert.deepEqual(first.medals.map((m) => [m.id, m.earned]), STAGE_01_MEDALS.map((m) => [m.id, m.id === "bell-toll" || m.id === "banked-shell"]));
  assert.equal(second.stars, 0, "a stage passed in an old save without a record has no stars");
});

test("arenaStageCard returns records-backed model or null for a stranger", () => {
  assert.equal(arenaStageCard("stage-42", null), null);
  const card = arenaStageCard("stage-01", { stars: 2, bestScore: 5100, bestTime: 71.4, medals: ["bell-toll"] });
  assert.equal(card.title, "第一关 · 集市广场");
  assert.equal(card.stars, 2);
  assert.equal(card.bestScore, 5100);
  assert.equal(card.medals[0].earned, true);
  assert.equal(card.medals[1].earned, false);
  assert.equal(card.medals[1].name, "桶爆");
  const secret = STAGE_01_MEDALS.at(-1);
  assert.deepEqual([card.medals.at(-1).name, card.medals.at(-1).desc], [SECRET_NAME, secret.hint]);
  const found = arenaStageCard("stage-01", { stars: 1, medals: [secret.id] }).medals.at(-1);
  assert.deepEqual([found.name, found.desc, found.earned], [secret.name, secret.desc, true]);
});

test("a new player sees one story button for the first stage, no review and a locked expedition", () => {
  const { host, m, calls } = menu(recordsThrough(0));
  const story = control(host, "story");
  assert.match(story.textContent, /^开始故事第一章 · 老城第一关 · 集市广场$/);
  assert.equal(control(host, "review").hidden, true);
  const gauntlet = control(host, "gauntlet");
  assert.equal(gauntlet.dataset.locked, "true");
  assert.match(gauntlet.textContent, new RegExp(GAUNTLET_MAP_LABELS.locked));
  assert.equal(m.chooseGauntlet(), false);
  assert.equal(gauntlet.dataset.shaking, "true");
  assert.equal(m.openGauntlet(), false);
  assert.equal(m.state().card, null);
  assert.equal(m.open(id(1)), false, "a stage not passed has no card");
  story.click();
  assert.deepEqual(calls, ["story"]);
});

test("a returning player continues at the first stage not passed", () => {
  const { host } = menu(recordsThrough(6, { registry: TEN_STAGES }), { registry: TEN_STAGES });
  assert.match(control(host, "story").textContent, /^继续故事第四章 · 铁城第七关 · 钢铁城门$/);
  assert.equal(control(host, "review").hidden, false);
  assert.equal(control(host, "story-other"), null, "with no gap behind, the story is the only way on");
});

test("new stages behind a returning player do not take the farthest stage away", () => {
  const registry = withNewStages(TEN_STAGES, 2, TEN_STAGES[1], 3);
  const records = recordsThrough(0, { registry });
  for (const { stage } of TEN_STAGES.slice(0, 6)) records.recordClear(stage.id, PASS);
  const { host, calls } = menu(records, { registry });
  assert.match(control(host, "story").textContent, /第三关 · 新关0$/);
  const other = control(host, "story-other");
  assert.equal(other.textContent, `${MAP_LABELS.farthest}第十关 · 钢铁城门`);
  control(host, "review").click();
  assert.equal(byClass(host, "map-node").length, 6, "every passed stage can be played again");
  other.click();
  assert.deepEqual(calls, ["story"]);
  assert.equal(records.story().entry.stage.id, "stage-07");
  const again = menu(records, { registry });
  assert.match(control(again.host, "story").textContent, /第十关 · 钢铁城门$/);
  const back = control(again.host, "story-other");
  assert.equal(back.textContent, `${MAP_LABELS.missed}第三关 · 新关0`);
  back.click();
  assert.deepEqual(again.calls, ["story"]);
  assert.equal(records.story().entry.stage.id, "stage-new-0");
});

test("after the last stage the story button starts again and keeps every record", () => {
  const records = recordsThrough(ARENA_REGISTRY.length);
  const before = records.kept().stages;
  const { host, calls } = menu(records);
  const story = control(host, "story");
  assert.match(story.textContent, new RegExp(`^${MAP_LABELS.again}`));
  control(host, "difficulty-easy").click();
  story.click();
  assert.deepEqual(calls, ["story"]);
  assert.equal(records.story().entry.stage.id, id(1));
  assert.equal(records.kept().difficulty, "easy");
  assert.deepEqual(records.kept().stages, before);
});

test("the chapter review shows the passed stages and replays one from its card", () => {
  const { host, m, calls } = menu(recordsThrough(3, { registry: TEN_STAGES, medals: { [id(1)]: ["bell-toll"] } }), { registry: TEN_STAGES });
  assert.equal(m.state().view, "home");
  control(host, "review").click();
  assert.equal(m.state().view, "review");
  assert.deepEqual(byClass(host, "campaign-group").map((group) => [group.dataset.chapter, group.children[1].children.length]), [["old-town", 2], ["desert", 1]]);
  assert.equal(control(host, "stage-4"), null);
  const node = control(host, "stage-1");
  assert.equal(byClass(node, "map-node-name")[0].textContent, "集市广场");
  assert.deepEqual(byClass(node, "map-star").map((star) => star.dataset.earned), ["true", "true", "false"]);
  assert.deepEqual(byClass(node, "amap-medal").map((medal) => medal.dataset.earned), ["true", "false", "false", "false"]);
  node.click();
  assert.equal(m.state().card, id(1));
  const card = byClass(host, "campaign-card")[0];
  assert.equal(card.hidden, false);
  assert.match(card.textContent, /第一关 · 集市广场/);
  assert.match(card.textContent, /最佳得分5100/);
  const items = byClass(card, "amap-card-medal");
  assert.equal(items.length, STAGE_01_MEDALS.length);
  assert.deepEqual(items.map((item) => item.dataset.earned), ["true", "false", "false", "false"]);
  assert.match(items[1].textContent, /桶爆用油桶连锁炸毁一辆坦克/);
  assert.deepEqual(items.map((item) => item.dataset.secret), ["false", "false", "false", "true"]);
  assert.match(items[3].textContent, new RegExp(SECRET_NAME));
  assert.equal(control(host, "campaign-start").textContent, MAP_LABELS.replay);
  control(host, "campaign-start").click();
  assert.deepEqual(calls, [1]);
  assert.equal(m.state().card, null);
  control(host, "review").click();
  assert.equal(byClass(host, "map-node").length, 3, "opening the review again draws nothing twice");
  control(host, "review-close").click();
  assert.equal(m.state().view, "home");
});

test("the menu follows a registry with more stages in the middle of a chapter", () => {
  const registry = withNewStages(TEN_STAGES, 1, TEN_STAGES[0], 4);
  const { host, calls } = menu(recordsThrough(7, { registry }), { registry });
  assert.match(control(host, "story").textContent, /第二章 · 大漠第八关 · 运河大桥/);
  control(host, "review").click();
  assert.deepEqual(byClass(host, "campaign-group").map((group) => group.children[1].children.length), [6, 1]);
  control(host, "stage-7").click();
  assert.match(byClass(host, "campaign-card")[0].textContent, /第七关 · 碉堡弧线/);
  control(host, "campaign-start").click();
  assert.deepEqual(calls, [7]);
});

test("the unlocked expedition card shows the day's mutators and best run, and start launches the run", () => {
  const day = gauntletDay("2026-01-05");
  const best = { day: "2026-01-04", cleared: 7, score: 9000, time: 500, mutators: ["rush", "blackout"] };
  const { host, m, calls } = menu(recordsThrough(ARENA_REGISTRY.length), { gauntlet: () => ({ unlocked: true, best, day }) });
  const button = control(host, "gauntlet");
  assert.equal(button.dataset.locked, "false");
  button.click();
  assert.equal(m.state().card, "gauntlet");
  const card = byClass(host, "campaign-card")[0];
  assert.match(card.textContent, /今日种子 2026-01-05/);
  assert.match(card.textContent, /急行 ×1.15/);
  assert.match(card.textContent, /夜战 ×1.15/);
  assert.match(card.textContent, new RegExp(`7/${ARENA_REGISTRY.length}`));
  assert.match(card.textContent, /9000/);
  assert.match(card.textContent, /全部关卡连打/);
  assert.doesNotMatch(card.textContent, new RegExp(GAUNTLET_MAP_LABELS.noBest));
  m.start();
  assert.deepEqual(calls, ["gauntlet"]);
  assert.equal(m.state().card, null);
});

test("an expedition with no record yet says so, and a stage card hides the expedition's note", () => {
  const { host, m } = menu(recordsThrough(ARENA_REGISTRY.length));
  m.openGauntlet();
  const card = byClass(host, "campaign-card")[0];
  const note = byClass(host, "campaign-card-note")[0];
  assert.match(card.textContent, new RegExp(GAUNTLET_MAP_LABELS.noBest));
  assert.equal(note.hidden, false);
  m.close();
  m.open(id(1));
  assert.match(card.textContent, /标准时间/);
  assert.equal(note.hidden, true);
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

test("the menu offers the easy / standard choice and keeps it in the records", () => {
  const records = recordsThrough(1);
  const { host, m } = menu(records);
  const row = byClass(host, "amap-difficulty")[0];
  assert.equal(row.attributes.role, "radiogroup");
  const [label, easy, normal] = row.children;
  assert.equal(label.textContent, MAP_LABELS.difficulty);
  assert.deepEqual([easy.textContent, normal.textContent], ["简单", "标准"]);
  assert.deepEqual([easy.dataset.control, normal.dataset.control], ["difficulty-easy", "difficulty-normal"]);
  assert.deepEqual([easy.attributes["aria-checked"], normal.attributes["aria-checked"]], ["false", "true"]);
  easy.click();
  assert.equal(records.kept().difficulty, "easy");
  assert.equal(m.state().difficulty, "easy");
  assert.deepEqual([easy.attributes["aria-checked"], normal.attributes["aria-checked"]], ["true", "false"]);
  assert.equal(m.setDifficulty("hard"), "easy");
  normal.click();
  assert.equal(records.kept().difficulty, "normal");
});

test("the menu offers the auto / high / medium / low quality choice and keeps it in the records", () => {
  const records = recordsThrough(1);
  const { host, m } = menu(records);
  const row = byClass(host, "quality-row")[0];
  assert.equal(row.attributes.role, "radiogroup");
  assert.equal(row.attributes["aria-label"], QUALITY_LABELS.title);
  const [label, ...choices] = row.children;
  assert.equal(label.textContent, "画质");
  assert.deepEqual(choices.map((b) => b.textContent), ["自动", "高", "中", "低"]);
  assert.deepEqual(choices.map((b) => b.dataset.control), ["quality-auto", "quality-high", "quality-medium", "quality-low"]);
  assert.deepEqual(choices.map((b) => b.attributes["aria-checked"]), ["true", "false", "false", "false"]);
  for (const [k, key] of [[3, "low"], [2, "medium"], [1, "high"]]) {
    choices[k].click();
    assert.equal(records.kept().quality, key);
    assert.equal(m.state().quality, key);
    assert.deepEqual(choices.map((b) => b.dataset.selected), choices.map((_, j) => String(j === k)));
  }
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
