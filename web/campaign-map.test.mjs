import assert from "node:assert/strict";
import test from "node:test";

import { CAMPAIGN_PHASES } from "../slice/campaign-map.mjs";
import { LABELS, formatDuration } from "../slice/screens.mjs";
import { STAGES } from "../slice/stage-layouts.mjs";
import {
  campaignGroups,
  createCampaignMap,
  groupTint,
  mapTileColors,
} from "./campaign-map.mjs";
import { createRecords } from "./records.mjs";
import { stageTheme } from "./stage-themes.mjs";

function fakeDocument() {
  const created = [];
  const contexts = [];
  const document = {
    activeElement: null,
    created,
    contexts,
    createElement(tag) {
      const listeners = new Map();
      const attributes = new Map();
      const classes = new Set();
      const record = {
        tag,
        className: "",
        textContent: "",
        innerHTML: "",
        hidden: false,
        disabled: false,
        width: 0,
        height: 0,
        dataset: {},
        children: [],
        style: {
          values: new Map(),
          setProperty(name, value) {
            this.values.set(name, value);
          },
        },
        classList: {
          add: (name) => classes.add(name),
          contains: (name) => classes.has(name),
          toggle: (name, on) => {
            const next = on === undefined ? !classes.has(name) : on;
            if (next) classes.add(name);
            else classes.delete(name);
            return next;
          },
        },
        append(...nodes) {
          record.children.push(...nodes);
        },
        appendChild(node) {
          record.children.push(node);
        },
        setAttribute(name, value) {
          attributes.set(name, String(value));
        },
        getAttribute(name) {
          return attributes.get(name) ?? null;
        },
        removeAttribute(name) {
          attributes.delete(name);
        },
        addEventListener(type, fn) {
          if (!listeners.has(type)) listeners.set(type, []);
          listeners.get(type).push(fn);
        },
        removeEventListener(type, fn) {
          listeners.set(type, (listeners.get(type) ?? []).filter((entry) => entry !== fn));
        },
        click() {
          for (const fn of [...(listeners.get("click") ?? [])]) fn({ type: "click", target: record });
        },
        focus() {
          document.activeElement = record;
        },
        getClientRects() {
          return [{ width: 1, height: 1 }];
        },
      };
      if (tag === "canvas") {
        record.getContext = () => {
          const context = {
            fillStyle: "",
            fills: [],
            fillRect(x, y, width, height) {
              context.fills.push({ fillStyle: context.fillStyle, x, y, width, height });
            },
          };
          contexts.push({ canvas: record, context });
          return context;
        };
      }
      created.push(record);
      return record;
    },
  };
  return document;
}

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
}

function fakeRecords({ unlockedThrough = 1, stages = {} } = {}) {
  return {
    unlockedThrough,
    stage: (level) => (stages[level] ? { ...stages[level] } : null),
  };
}

function makeMap({ records = fakeRecords(), onStart = () => {} } = {}) {
  const document = fakeDocument();
  const host = document.createElement("div");
  const starts = [];
  const map = createCampaignMap(host, {
    document,
    records,
    onStart: (level) => {
      starts.push(level);
      onStart(level);
    },
  });
  map.update(0);
  return { document, host, map, starts };
}

function nodeFor(document, level) {
  return document.created.find((element) => element.dataset.control === `level-${level}`) ?? null;
}

function contextFor(document, level) {
  const node = nodeFor(document, level);
  const canvas = node.children.find((child) => child.tag === "canvas");
  return document.contexts.find((entry) => entry.canvas === canvas).context;
}

test("every small map draws the tile kinds of its stage from STAGES", () => {
  const { document, map } = makeMap({ records: fakeRecords({ unlockedThrough: 10 }) });
  assert.equal(map.state().nodes.length, 10);
  for (const stage of STAGES) {
    const palette = stageTheme(stage.level).palette;
    const colors = mapTileColors(palette);
    const expected = stage.cells.flat().map((kind) => colors[kind]);
    const context = contextFor(document, stage.level);
    assert.equal(context.fills.length, stage.cells.length * stage.cells[0].length, `stage ${stage.level} cells`);
    assert.deepEqual(
      context.fills.map((fill) => fill.fillStyle),
      expected,
      `stage ${stage.level} tile colours`,
    );
    assert.ok(context.fills.every((fill) => fill.width === 6 && fill.height === 6));
    const canvas = nodeFor(document, stage.level).children.find((child) => child.tag === "canvas");
    assert.equal(canvas.width, stage.cells[0].length * 6);
    assert.equal(canvas.height, stage.cells.length * 6);
  }
});

test("a tile kind keeps one palette colour per biome across neighbouring stages", () => {
  const courtyard = mapTileColors(stageTheme(1).palette);
  const courtyardTwo = mapTileColors(stageTheme(2).palette);
  const desert = mapTileColors(stageTheme(3).palette);
  assert.equal(courtyard.brick, courtyardTwo.brick);
  assert.notEqual(courtyard.brick, desert.brick);
  assert.notEqual(courtyard.water, mapTileColors(stageTheme(5).palette).water);
  assert.notEqual(courtyard.steel, mapTileColors(stageTheme(9).palette).steel);
});

test("the next open uncleared stage is highlighted and focused", () => {
  const { document } = makeMap({
    records: fakeRecords({ unlockedThrough: 5, stages: { 1: { stars: 3 }, 2: { stars: 1 }, 3: { stars: 2 }, 4: { stars: 3 } } }),
  });
  assert.equal(document.activeElement, nodeFor(document, 5));
  assert.equal(nodeFor(document, 5).classList.contains("is-current"), true);
  assert.equal(nodeFor(document, 5).getAttribute("aria-disabled"), "false");
  assert.equal(nodeFor(document, 6).getAttribute("aria-disabled"), "true");
  assert.equal(nodeFor(document, 6).classList.contains("is-locked"), true);
  assert.equal(nodeFor(document, 6).children.find((child) => child.className === "map-lock").hidden, false);
  assert.equal(nodeFor(document, 5).children.find((child) => child.className === "map-lock").hidden, true);
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((level) =>
      nodeFor(document, level).children.find((child) => child.className === "map-node-stars").children.map((slot) => slot.dataset.earned),
    ),
    [
      ["true", "true", "true"],
      ["true", "false", "false"],
      ["true", "true", "false"],
      ["true", "true", "true"],
      ["false", "false", "false"],
    ],
  );
});

test("a locked stage cannot be started by touch, keyboard, gamepad or the direct screen action", () => {
  const { document, map, starts } = makeMap({ records: fakeRecords({ unlockedThrough: 2 }) });
  const locked = nodeFor(document, 5);
  for (const source of ["touch", "keyboard", "gamepad"]) {
    locked.click();
    assert.equal(starts.length, 0, source);
    assert.equal(locked.getAttribute("data-shaking"), "true", source);
    assert.equal(map.state().card, null, source);
    assert.equal(locked.disabled, false, source);
    map.update(1);
    assert.equal(locked.getAttribute("data-shaking"), null, source);
  }
  assert.equal(map.press(5), false);
  assert.equal(starts.length, 0);
  assert.equal(map.state().card, null);
  assert.equal(map.choose(2), true);
  assert.equal(map.start(), true);
  assert.deepEqual(starts, [2]);
});

test("the card carries the record's stars, best score and best time, and placeholders without a record", () => {
  const { document, map } = makeMap({
    records: fakeRecords({ unlockedThrough: 4, stages: { 2: { bestScore: 2300, bestTime: 73.4, stars: 2 } } }),
  });
  assert.equal(map.open(2), true);
  const card = document.created.find((element) => element.className === "campaign-card");
  assert.equal(card.hidden, false);
  const values = Object.fromEntries(
    document.created
      .filter((element) => element.tag === "dd")
      .map((element) => [element.dataset.stat, element.textContent]),
  );
  assert.equal(values.bestScore, "2300");
  assert.equal(values.bestTime, formatDuration(73.4));
  assert.equal(values.par, formatDuration(128));
  const starRow = document.created.find((element) => element.className === "campaign-card-stars");
  assert.deepEqual(starRow.children.map((slot) => slot.dataset.earned), ["true", "true", "false"]);
  assert.equal(starRow.getAttribute("aria-label"), `${LABELS.stars} 2`);
  const badges = document.created.filter((element) => element.className === "campaign-card-new");
  assert.deepEqual(badges.map((badge) => badge.textContent), [LABELS.newType]);

  const empty = makeMap({ records: fakeRecords({ unlockedThrough: 2 }) });
  assert.equal(empty.map.open(2), true);
  const emptyValues = Object.fromEntries(
    empty.document.created
      .filter((element) => element.tag === "dd")
      .map((element) => [element.dataset.stat, element.textContent]),
  );
  assert.deepEqual(emptyValues, { par: formatDuration(128), bestScore: "—", bestTime: "—" });
  const emptyStars = empty.document.created.find((element) => element.className === "campaign-card-stars");
  assert.deepEqual(emptyStars.children.map((slot) => slot.dataset.earned), ["false", "false", "false"]);
});

test("with an unlock-all profile every node is open", () => {
  const storage = memoryStorage();
  const records = createRecords({ storage, search: "?unlock=all" });
  assert.equal(records.unlockedThrough, STAGES.length);
  const { document } = makeMap({ records });
  for (const stage of STAGES) {
    assert.equal(nodeFor(document, stage.level).getAttribute("aria-disabled"), "false", `stage ${stage.level}`);
  }
});

test("the five group tints follow the order of the day and neighbouring groups differ", () => {
  const groups = campaignGroups();
  assert.deepEqual(groups.map((group) => group.phase), [...CAMPAIGN_PHASES]);
  assert.deepEqual(groups.map((group) => group.stages.length), [2, 2, 2, 2, 2]);
  const channels = (hex) => [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16));
  const distance = (left, right) =>
    Math.hypot(...channels(left).map((value, index) => value - channels(right)[index]));
  for (const group of groups) {
    assert.equal(group.tint, groupTint(group.stages));
    assert.match(group.tint, /^#[0-9a-f]{6}$/u);
  }
  for (let index = 1; index < groups.length; index += 1) {
    assert.notEqual(groups[index].tint, groups[index - 1].tint);
    assert.ok(distance(groups[index].tint, groups[index - 1].tint) > 18, `groups ${index - 1} and ${index}`);
  }
  for (const index of [0, 1]) {
    const [red, , blue] = channels(groups[index].tint);
    assert.ok(red > blue, `group ${index} is warm`);
  }
  for (const index of [3, 4]) {
    const [red, , blue] = channels(groups[index].tint);
    assert.ok(blue > red, `group ${index} is cool`);
  }
});
