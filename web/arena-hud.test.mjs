import assert from "node:assert/strict";
import test from "node:test";
import { ARENA_HUD, arenaHudModel } from "../slice/screens.mjs";
import { ARENA_HUD_POOL, createArenaHud } from "./arena/hud.mjs";

const RECT = { x: 100, y: 100, w: 200, h: 200 };
const VIEWPORT = { w: 400, h: 400 };
const CENTRE = { x: 200, y: 200 };
const identity = (x, y) => ({ x, y });

function stubDom() {
  const writes = { count: 0 };
  const listeners = new Map();
  const element = (tag) => {
    const attributes = new Map();
    const node = {
      tag,
      className: "",
      children: [],
      attributes,
      style: {
        values: new Map(),
        setProperty(name, value) {
          writes.count += 1;
          this.values.set(name, value);
        },
      },
      append(...nodes) {
        writes.count += 1;
        node.children.push(...nodes);
      },
      setAttribute(name, value) {
        writes.count += 1;
        attributes.set(name, String(value));
      },
    };
    for (const key of ["textContent", "innerHTML", "hidden"]) {
      let value = key === "hidden" ? false : "";
      Object.defineProperty(node, key, {
        get: () => value,
        set(next) {
          writes.count += 1;
          value = next;
          if (key === "textContent") node.children.length = 0;
        },
      });
    }
    return node;
  };
  const doc = { createElement: element };
  const target = {
    addEventListener: (type, listener) => listeners.set(type, listener),
    emit: (type, detail) => listeners.get(type)?.({ detail }),
  };
  return { doc, target, writes, root: element("section") };
}

function find(node, className) {
  const found = [];
  const walk = (current) => {
    if (String(current.className).split(" ").includes(className)) found.push(current);
    current.children.forEach(walk);
  };
  walk(node);
  return found;
}

function baseInput(patch = {}) {
  return {
    stage: 1,
    stageLabel: "第一关 · 集市广场",
    lives: 3,
    enemies: 6,
    score: 1250,
    chain: 1,
    structure: { sp: 8, spMax: 8 },
    big: { charges: 3, max: 5, remaining: 1.5, total: 3 },
    entities: [{ x: 700, y: 200, kind: "threat" }],
    markers: [{ x: 150, y: 150, kind: "objective", label: "信标" }],
    objective: { kind: "defend", phase: { index: 1, count: 2 }, progress: 0.5, sp: 6, spMax: 6 },
    buttons: [
      { key: "ability", name: "导弹齐射", icon: "missile", charges: 1, maxCharges: 2, usable: true },
      { key: "support", name: "支援", icon: "heart", charges: 2, maxCharges: 2, usable: false },
    ],
    clock: { kind: "tide", seconds: 12, total: 40 },
    ...patch,
  };
}

const model = (patch = {}) =>
  arenaHudModel(baseInput(patch), { project: identity, protectedRect: RECT, viewport: VIEWPORT });

function mount() {
  const dom = stubDom();
  const hud = createArenaHud(dom.root, { doc: dom.doc, target: dom.target });
  const one = (className) => find(dom.root, className)[0];
  return { ...dom, hud, one, all: (className) => find(dom.root, className) };
}

test("the model drives the DOM: band, pips, banner, arrows, big-cannon charges, buttons and clock", () => {
  const { hud, one, all } = mount();
  hud.render(model({ structure: { sp: 5, spMax: 8 }, enemies: 9 }));
  assert.equal(one("ahud-stage").textContent, "1");
  assert.equal(one("ahud-stage").attributes.get("aria-label"), "第一关 · 集市广场");
  assert.deepEqual(
    all("ahud-sp").slice(0, 4).map((pip) => pip.attributes.get("data-fill")),
    ["1", "1", "0.5", "0"],
  );
  assert.equal(one("ahud-enemies-count").textContent, "9");
  assert.equal(one("ahud-objective-label").textContent, "保卫");
  assert.equal(one("ahud-objective-phase").textContent, "阶段 1/2");
  assert.equal(one("ahud-objective-fill").style.values.get("width"), "50%");
  assert.equal(one("ahud-clock-seconds").textContent, "12");
  assert.equal(one("ahud-clock-label").textContent, "潮汐");
  const arrow = all("ahud-arrow")[0];
  assert.equal(arrow.hidden, false);
  assert.equal(arrow.attributes.get("data-kind"), "threat");
  assert.match(arrow.style.values.get("transform"), /^translate\(3\d\d\.?.*px, 183px\)$/u);
  const arrowIcon = find(arrow, "ahud-arrow-icon")[0];
  assert.equal(arrowIcon.style.values.get("transform"), "rotate(0deg)");
  assert.equal(all("ahud-aim-line").length, 0);
  assert.equal(all("ahud-reticle").length, 0);
  const fire = one("ahud-fire");
  assert.equal(one("ahud-fire-count").textContent, "3");
  assert.deepEqual(find(fire, "ahud-pip").map((pip) => pip.attributes.get("data-filled")), ["true", "true", "true", "false", "false"]);
  assert.equal(fire.style.values.get("--ratio"), "0.5");
  assert.equal(fire.attributes.get("data-ready"), "true");
  assert.equal(fire.attributes.get("aria-label"), "大炮 1级 3/5");
  assert.equal(one("ahud-fire-level").textContent, "1级");
  assert.equal(one("ahud-drone").hidden, true);
  const ability = hud.buttons.get("ability");
  assert.ok(ability);
  assert.equal(ability.label.textContent, "导弹齐射");
  assert.deepEqual(ability.pips.map((pip) => pip.attributes.get("data-filled")), ["true", "false"]);
  const support = hud.buttons.get("support");
  assert.equal(support.element.attributes.get("data-usable"), "false");
  hud.render(model({ enemies: null, objective: null, clock: null, entities: [], big: { charges: 0, max: 5, remaining: 3, total: 3 } }));
  assert.equal(one("ahud-enemies").hidden, true);
  assert.equal(one("ahud-objective").hidden, true);
  assert.equal(one("ahud-clock").hidden, true);
  assert.equal(all("ahud-arrow")[0].hidden, true);
  assert.equal(one("ahud-fire-count").textContent, "0");
  assert.equal(fire.attributes.get("data-ready"), "false");
  assert.equal(fire.style.values.get("--ratio"), "0");
  hud.render(model({ big: { charges: 6, max: 7, remaining: 0, total: 2, icon: "rocket", name: "火箭炮", level: 3 }, drone: { icon: "laser", name: "激光", level: 3, count: 2 } }));
  assert.equal(fire.attributes.get("aria-label"), "火箭炮 3级 6/7");
  assert.equal(one("ahud-drone").hidden, false);
  assert.equal(one("ahud-drone-count").textContent, "×2");
  assert.equal(one("ahud-drone").attributes.get("aria-label"), "无人机 激光 3级 ×2");
});

test("an empty big-cannon tap shakes the fire button and raises one callout until it expires", () => {
  const { hud, all, one } = mount();
  hud.render(model({ big: { charges: 0, max: 5, remaining: 2, total: 3 } }));
  hud.empty();
  hud.empty();
  const fire = one("ahud-fire");
  assert.equal(fire.attributes.get("data-empty"), "true");
  const shown = all("ahud-callout").filter((c) => c.hidden === false);
  assert.equal(shown.length, 1);
  assert.equal(find(shown[0], "ahud-callout-text")[0].textContent, "大炮充能中");
  hud.update(1, []);
  assert.equal(fire.attributes.get("data-empty"), "false");
});

test("a frame with no value change performs no DOM write", () => {
  const { hud, writes } = mount();
  const busy = model({ chain: 1, score: 0 });
  hud.render(busy);
  for (let i = 0; i < 200; i += 1) hud.update(1 / 60);
  const settled = writes.count;
  for (let i = 0; i < 60; i += 1) {
    hud.render(busy);
    hud.update(1 / 60, []);
  }
  assert.equal(writes.count, settled);
});

test("the score counts up to its target and snaps on bind", () => {
  const { hud, one } = mount();
  hud.render(model({ score: 0 }));
  hud.render(model({ score: 500 }));
  assert.equal(one("ahud-score").textContent, "0");
  hud.update(1 / 60);
  const part = Number(one("ahud-score").textContent);
  assert.ok(part > 0 && part < 500, `mid count ${part}`);
  for (let i = 0; i < 120; i += 1) hud.update(1 / 60);
  assert.equal(one("ahud-score").textContent, "500");
  hud.render(model({ score: 900 }));
  hud.bind();
  assert.equal(one("ahud-score").textContent, "900");
});

test("style-kill, supply, phase and overdrive events raise Chinese callouts that expire", () => {
  const { hud, all, one } = mount();
  hud.render(model());
  const shown = () => all("ahud-callout").filter((c) => c.hidden === false);
  hud.update(1 / 60, [{ type: "style-kill", kind: "rear" }]);
  assert.equal(shown().length, 1);
  hud.update(1.5, []);
  assert.equal(shown().length, 1);
  hud.update(0, [{ type: "overdrive-started" }]);
  assert.equal(shown().length, 2);
  const texts = shown().map((c) => find(c, "ahud-callout-text")[0].textContent);
  assert.deepEqual(texts, ["背击", "超载！"]);
  assert.equal(one("ahud-live").textContent, "超载！");
  hud.update(1.0, []);
  assert.equal(shown().length, 1);
  assert.equal(find(shown()[0], "ahud-callout-text")[0].textContent, "超载！");
  hud.update(ARENA_HUD.calloutSeconds, []);
  assert.equal(shown().length, 0);
  hud.update(1 / 60, [{ type: "phase-changed", phase: 2, phases: 3 }]);
  assert.equal(shown()[0].attributes.get("data-tone"), "info");
  assert.equal(find(shown()[0], "ahud-callout-text")[0].textContent, "阶段 2/3");
});

test("a callout that is still on the screen is refreshed instead of shown twice", () => {
  const { hud, all } = mount();
  hud.render(model());
  const shown = () => all("ahud-callout").filter((c) => c.hidden === false).map((c) => find(c, "ahud-callout-text")[0].textContent);
  hud.update(1 / 60, [{ type: "phase-changed", phase: 1, phases: 2 }]);
  hud.update(1, []);
  hud.update(0, [{ type: "phase-changed", phase: 1, phases: 2 }, { type: "overdrive-started" }]);
  assert.deepEqual(shown(), ["阶段 1/2", "超载！"]);
  hud.update(ARENA_HUD.calloutSeconds - 0.5, []);
  assert.deepEqual(shown(), ["阶段 1/2", "超载！"], "the second notice starts its time again");
});

test("a chain increase raises a momentum callout once", () => {
  const { hud, all } = mount();
  hud.render(model({ chain: 1 }));
  hud.render(model({ chain: 3 }));
  const shown = all("ahud-callout").filter((c) => c.hidden === false);
  assert.equal(shown.length, 1);
  assert.equal(find(shown[0], "ahud-callout-text")[0].textContent, "势能 ×3");
  hud.render(model({ chain: 3 }));
  assert.equal(all("ahud-callout").filter((c) => c.hidden === false).length, 1);
});

test("the band names the momentum multiplier once", () => {
  const { hud, one } = mount();
  hud.render(model({ chain: 3 }));
  const band = [];
  const walk = (node) => {
    if (node.hidden === true) return;
    if (node.children.length === 0 && typeof node.textContent === "string") band.push(node.textContent);
    node.children.forEach(walk);
  };
  walk(one("ahud-band"));
  assert.equal(band.filter((value) => value.includes("×3")).length, 1);
  assert.equal(one("ahud-momentum-label").textContent, "势能 ×3");
});

test("a defence of two beacons shows one short bar for each and marks the one under attack", () => {
  const { hud, one, all } = mount();
  hud.render(model());
  assert.equal(one("ahud-pair").hidden, true);
  const pair = [{ name: "西烽火", ratio: 0.3, pressed: true }, { name: "东烽火", ratio: 1, pressed: false }];
  hud.render(model({ objective: { kind: "defend", phase: { index: 1, count: 2 }, progress: 0.7, pair } }));
  assert.equal(one("ahud-pair").hidden, false);
  assert.equal(one("ahud-objective-bar").hidden, true);
  assert.deepEqual(all("ahud-pair-mark").map((mark) => mark.textContent), ["西", "东"]);
  assert.deepEqual(all("ahud-pair-fill").map((fill) => fill.style.values.get("width")), ["30%", "100%"]);
  assert.deepEqual(all("ahud-pair-side").map(({ attributes: a }) => [a.get("data-pressed"), a.get("data-low")]), [["true", "true"], ["false", "false"]]);
  assert.equal(one("ahud-pair").attributes.get("aria-label"), "西烽火 30% · 东烽火 100%");
  hud.render(model());
  assert.equal(one("ahud-pair").hidden, true);
  assert.equal(one("ahud-objective-bar").hidden, false);
});

test("markers render at projected positions with their label", () => {
  const { hud, all } = mount();
  hud.render(model());
  const marker = all("ahud-marker")[0];
  assert.equal(marker.hidden, false);
  assert.equal(marker.attributes.get("data-kind"), "objective");
  assert.equal(marker.style.values.get("transform"), "translate(150px, 150px)");
  assert.equal(find(marker, "ahud-marker-label")[0].textContent, "信标");
});

const TUG = { own: 0.625, foe: 0.4, posts: [{ owner: "own", fill: 1, contested: false }, { owner: null, fill: -0.5, contested: true }] };

test("a push shows two base bars and the outposts between them, and no enemy count", () => {
  const { hud, one, all } = mount();
  hud.render(model());
  assert.equal(one("ahud-tug").hidden, true);
  assert.equal(one("ahud-objective-bar").hidden, false);
  hud.render(model({ enemies: null, objective: { kind: "push", phase: { index: 1, count: 1 }, progress: 0.6, tug: TUG }, clock: { kind: "wave", seconds: 2, total: 20 } }));
  assert.equal(one("ahud-objective-label").textContent, "推线");
  assert.equal(one("ahud-tug").hidden, false);
  assert.equal(one("ahud-objective-bar").hidden, true);
  assert.deepEqual(all("ahud-tug-fill").map((fill) => fill.style.values.get("width")), ["62.5%", "40%"]);
  const posts = all("ahud-tug-post").map(({ attributes: a, style }) => [a.get("data-owner"), a.get("data-lean"), a.get("data-contested"), style.values.get("--fill")]);
  assert.deepEqual(posts, [["own", "own", "false", "1"], ["none", "foe", "true", "0.5"]]);
  assert.equal(one("ahud-tug").attributes.get("aria-label"), "我方基地 63% · 敌方基地 40% · 据点 1/2");
  assert.equal(one("ahud-enemies").hidden, true);
  assert.equal(one("ahud-clock").attributes.get("data-urgent"), "false", "a coming wave is no alarm");
  hud.render(model());
  assert.equal(one("ahud-tug").hidden, true);
});

test("a train shows one bar for each car beside the boss pips, and an empty one for a lost car", () => {
  const { hud, one, all } = mount();
  hud.render(model());
  assert.equal(one("ahud-cars").hidden, true);
  const cars = [{ unit: "gun-car", fill: 0 }, { unit: "troop-car", fill: 0.5 }, { unit: "gun-car", fill: 1 }];
  hud.render(model({ objective: { kind: "hunt", phase: { index: 2, count: 2 }, progress: 0.2, sp: 60, spMax: 76, label: "装甲列车", note: "锅炉暴露", cars } }));
  assert.equal(one("ahud-cars").hidden, false);
  assert.equal(one("ahud-objective-phase").textContent, "阶段 2/2 锅炉暴露");
  assert.deepEqual(all("ahud-car").map(({ attributes: a }) => [a.get("data-unit"), a.get("data-lost")]), [["gun-car", "true"], ["troop-car", "false"], ["gun-car", "false"]]);
  assert.deepEqual(all("ahud-car-fill").map((fill) => fill.style.values.get("width")), ["0%", "50%", "100%"]);
  assert.equal(one("ahud-cars").attributes.get("aria-label"), "车厢剩 2/3");
  hud.render(model());
  assert.equal(one("ahud-cars").hidden, true);
});

test("the page can raise its own callout", () => {
  const { hud, all } = mount();
  hud.render(model());
  hud.say({ icon: "lock", tone: "info", text: "敌西兵营有护盾 · 先占据点" });
  assert.deepEqual(all("ahud-callout-text").map((c) => c.textContent).filter(Boolean), ["敌西兵营有护盾 · 先占据点"]);
});

test("the arrow pool matches the model cap", () => {
  const { all } = mount();
  assert.equal(all("ahud-arrow").length, ARENA_HUD_POOL.arrows);
  assert.equal(all("ahud-marker").length, ARENA_HUD_POOL.markers);
  assert.equal(all("ahud-callout").length, ARENA_HUD_POOL.callouts);
});

test("no rendered text carries an English word", () => {
  const { hud, root } = mount();
  hud.render(model({ chain: 3 }));
  hud.update(1 / 60, [{ type: "style-kill", kind: "crush" }, { type: "supply-landed" }]);
  const words = [];
  const walk = (node) => {
    if (node.hidden !== true && typeof node.textContent === "string" && node.textContent.length > 0) {
      words.push(node.textContent);
    }
    node.children.forEach(walk);
  };
  walk(root);
  for (const value of words) {
    assert.equal(/[A-Za-z]/u.test(value), false, `English text: ${value}`);
  }
});
