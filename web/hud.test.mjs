import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { LABELS, SCREENS, screenView } from "../slice/screens.mjs";
import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import { PEAK_OFFSET } from "./camera-feedback.mjs";
import { frameView, planStage } from "./stage-plan.mjs";
import { HUD_BAND, THREAT_SECONDS, createHud, frameObstacles } from "./hud.mjs";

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

const model = (patch = {}) => screenView({ screen: SCREENS.playing, ...patch }).hud;

function mount() {
  const dom = stubDom();
  const hud = createHud(dom.root, { labels: LABELS, doc: dom.doc, target: dom.target });
  const one = (className) => find(dom.root, className)[0];
  return { ...dom, hud, one, all: (className) => find(dom.root, className) };
}

const busy = () => model({
  level: 10,
  enemies: 5,
  score: 1200,
  health: 2,
  chain: 3,
  heavyShell: 2,
  buffs: [{ label: LABELS.buffRapidFire, seconds: 5 }],
  boss: {
    encounter: "crown",
    name: "Citadel Crown",
    health: 40,
    maxHealth: 78,
    phase: 1,
    phaseCount: 3,
    thresholds: [52, 26],
    phaseCue: null,
  },
});

test("a frame with no value change performs no DOM write", () => {
  const { hud, writes } = mount();
  hud.render(busy());
  for (let i = 0; i < 200; i += 1) hud.update(1 / 60);
  const settled = writes.count;
  for (let i = 0; i < 60; i += 1) {
    hud.render(busy());
    hud.update(1 / 60, []);
  }
  assert.equal(writes.count, settled);
});

test("the score counts up to its target and snaps on a stage bind", () => {
  const { hud, one } = mount();
  hud.render(model({ score: 0 }));
  hud.render(model({ score: 500 }));
  assert.equal(one("hud-score").textContent, "0");
  hud.update(1 / 60);
  const part = Number(one("hud-score").textContent);
  assert.ok(part > 0 && part < 500, `mid count ${part}`);
  for (let i = 0; i < 120; i += 1) hud.update(1 / 60);
  assert.equal(one("hud-score").textContent, "500");
  hud.render(model({ score: 900 }));
  hud.bind();
  assert.equal(one("hud-score").textContent, "900");
  hud.render(model({ score: 100 }));
  assert.equal(one("hud-score").textContent, "100");
});

test("enemy pips disappear one by one and the boss pip keeps the crown", () => {
  const { hud, all } = mount();
  const spent = () => all("hud-enemy").filter((pip) => pip.attributes.get("data-spent") === "true").length;
  const crowned = () => all("hud-enemy").map((pip) => pip.attributes.get("data-boss"));
  hud.render(model({ level: 4, enemies: 18 }));
  assert.equal(all("hud-enemy").length, 18);
  assert.equal(spent(), 0);
  assert.deepEqual(crowned(), [...Array(17).fill("false"), "true"]);
  hud.render(model({ level: 4, enemies: 17 }));
  assert.equal(spent(), 1);
  assert.equal(all("hud-enemy")[0].attributes.get("data-spent"), "true");
});

test("the boss bar shows the Chinese name, one segment per phase, and hides without a boss", () => {
  const { hud, one, all } = mount();
  hud.render(model());
  assert.equal(one("hud-boss").hidden, true);
  hud.render(busy());
  assert.equal(one("hud-boss").hidden, false);
  assert.equal(one("hud-boss-name").textContent, "城堡王冠");
  assert.equal(all("hud-boss-segment").length, 3);
  hud.render(model());
  assert.equal(one("hud-boss").hidden, true);
});

test("a base threat flashes the eagle and the matching edge, announces, then clears", () => {
  const { hud, one, all } = mount();
  const edges = () => all("hud-edge")
    .filter((edge) => edge.attributes.get("data-on") === "true")
    .map((edge) => edge.attributes.get("data-side"));
  hud.render(model());
  assert.deepEqual(edges(), []);
  hud.update(1 / 60, [{ type: "eagle-threatened", side: "west" }]);
  assert.deepEqual(edges(), ["west"]);
  assert.equal(one("hud-eagle").attributes.get("data-alert"), "true");
  assert.equal(one("hud-live").attributes.get("aria-live"), "polite");
  assert.equal(one("hud-live").textContent, LABELS.alertEagle);
  hud.update(THREAT_SECONDS);
  assert.deepEqual(edges(), []);
  assert.equal(one("hud-eagle").attributes.get("data-alert"), "false");
});

test("health at one pulses and is announced, and a collected pickup pops its chip", () => {
  const { hud, one, all, target } = mount();
  hud.render(model({ health: 2 }));
  hud.render(model({ health: 1, buffs: [{ label: LABELS.buffRapidFire, seconds: 8 }] }));
  assert.equal(one("hud-health").attributes.get("data-low"), "true");
  assert.equal(one("hud-live").textContent, LABELS.alertHealth);
  const chip = all("hud-buff").find((node) => node.attributes.get("data-kind") === "rapid-fire");
  target.emit("pickup-collected", { type: "rapid-fire" });
  hud.update(1 / 60);
  assert.equal(chip.attributes.get("data-pop"), "true");
  hud.update(1);
  assert.equal(chip.attributes.get("data-pop"), "false");
  target.emit("pickup-collected", { type: "extra-life" });
  hud.update(1 / 60);
  assert.equal(one("hud-lives").attributes.get("data-pop"), "true");
});

const SIZES = [[440, 956], [956, 440], [1280, 800], [1280, 720], [1440, 900]];
const bandHeight = (width, height) => (height > width ? HUD_BAND.portrait : HUD_BAND.landscape);

function framed(level, width, height) {
  const doc = {
    querySelectorAll: (selector) => (selector === ".hud-band"
      ? [{ getBoundingClientRect: () => ({ left: 0, top: 0, width, height: bandHeight(width, height) }) }]
      : []),
  };
  return frameView(planStage(STAGES[level - 1], GRID), width / height, {
    viewport: { width, height },
    obstacles: frameObstacles(doc),
    shake: PEAK_OFFSET,
  });
}

test("stage 3 and stage 4 are framed identically at every supported size", () => {
  for (const [width, height] of SIZES) {
    const three = framed(3, width, height);
    const four = framed(4, width, height);
    assert.deepEqual(four.position, three.position, `${width}x${height}`);
    assert.deepEqual(four.target, three.target, `${width}x${height}`);
    assert.equal(four.distance, three.distance, `${width}x${height}`);
  }
});

test("the band never covers the enemy spawn row at any supported size", () => {
  for (const [width, height] of SIZES) {
    for (const stage of STAGES) {
      const view = framed(stage.level, width, height);
      const top = Math.min(...view.polygon.map((point) => point.y));
      assert.ok(top >= bandHeight(width, height), `${stage.level} ${width}x${height}: arena top ${top}`);
    }
  }
});

test("the band heights in the stylesheet match the framing contract", () => {
  const css = readFileSync(new URL("./hud.css", import.meta.url), "utf8");
  assert.match(css, new RegExp(`--hud-content: ${HUD_BAND.landscape}px;`, "u"));
  assert.match(css, new RegExp(`orientation: portrait[^]*?--hud-content: ${HUD_BAND.portrait}px;`, "u"));
});

test("a full-width band leaves the arena horizontally centred", () => {
  for (const [width, height] of SIZES) {
    const xs = framed(3, width, height).polygon.map((point) => point.x);
    const centre = (Math.min(...xs) + Math.max(...xs)) / 2;
    assert.ok(Math.abs(centre - width / 2) < 1, `${width}x${height}: arena centre ${centre}`);
  }
});
