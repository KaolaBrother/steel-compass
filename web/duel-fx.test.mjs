import assert from "node:assert/strict";
import test from "node:test";
import { BOSS_DUELS, createSlice, spawnEnemy, stepSlice } from "../slice/game-slice.mjs";
import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import { PEAK_OFFSET } from "./camera-feedback.mjs";
import { frameView, planStage } from "./stage-plan.mjs";
import { frameObstacles } from "./hud.mjs";
import { cueForEvent } from "./audio.mjs";
import { feelForEvent, stopForEvent } from "./feel.mjs";
import { createDestructionFx } from "./destruction-fx.mjs";
import { createDuelFx, DUEL_BAND_NAME } from "./duel-fx.mjs";

const DT = 1 / 60;
const ARENAS = [
  { encounter: "guard", level: 4, name: "桥头守卫", segments: 2 },
  { encounter: "marshal", level: 7, name: "导弹元帅", segments: 2 },
  { encounter: "crown", level: 10, name: "城堡王冠", segments: 3 },
];

const ofType = (events, type) => events.filter((event) => event.type === type);
const bossOf = (slice) => slice.enemies.find((enemy) => enemy.duel);

function stubScene() {
  return {
    children: [],
    add(mesh) {
      this.children.push(mesh);
    },
    remove(mesh) {
      const index = this.children.indexOf(mesh);
      if (index >= 0) this.children.splice(index, 1);
    },
  };
}

function queryByClass(root, className) {
  const found = [];
  const walk = (node) => {
    if (node !== root && String(node.className).split(" ").includes(className)) found.push(node);
    for (const child of node.children) walk(child);
  };
  walk(root);
  return found;
}

function stubElement(tag = "div") {
  const attributes = new Map();
  const element = {
    tag,
    className: "",
    children: [],
    attributes,
    hidden: false,
    innerHTML: "",
    textContent: "",
    style: {
      values: new Map(),
      setProperty(name, value) {
        this.values.set(name, String(value));
      },
    },
    append(...nodes) {
      element.children.push(...nodes);
    },
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    removeAttribute(name) {
      attributes.delete(name);
    },
    getAttribute(name) {
      return attributes.get(name) ?? null;
    },
    querySelector(selector) {
      return queryByClass(element, selector.replace(/^\./, ""))[0] ?? null;
    },
    querySelectorAll(selector) {
      return queryByClass(element, selector.replace(/^\./, ""));
    },
    remove() {},
  };
  return element;
}

function stubHost(segmentCount) {
  const host = stubElement("section");
  const bar = stubElement("div");
  bar.className = "hud-boss";
  for (let i = 0; i < segmentCount; i += 1) {
    const segment = stubElement("div");
    segment.className = "hud-boss-segment";
    bar.append(segment);
  }
  host.append(bar);
  return host;
}

function stubDoc() {
  return { createElement: (tag) => stubElement(tag) };
}

function stubEagleHq() {
  return {
    calls: [],
    duelAlert(seconds) {
      this.calls.push(["alert", seconds]);
      return true;
    },
    duelGateHold(x) {
      this.calls.push(["hold", x]);
      return true;
    },
    duelGateRelease() {
      this.calls.push(["release"]);
      return true;
    },
  };
}

function stubLightPool() {
  return {
    pulses: [],
    pulse(spec) {
      this.pulses.push(spec);
      return 4;
    },
  };
}

function stubModel() {
  return {
    weakCalls: [],
    flashes: [],
    setWeak(on) {
      this.weakCalls.push(on);
      return true;
    },
    flash(strength, seconds) {
      this.flashes.push([strength, seconds]);
      return true;
    },
  };
}

function liteOf(slice) {
  return {
    outcome: slice.outcome,
    wave: slice.wave
      ? {
          bossIncoming: slice.wave.bossIncoming,
          remaining: slice.wave.remaining,
          encounter: slice.wave.encounter ? { roster: slice.wave.encounter.roster } : null,
        }
      : null,
    enemies: slice.enemies.map((enemy) => ({
      id: enemy.id,
      alive: enemy.alive,
      x: enemy.x,
      y: enemy.y,
      attack: enemy.attack
        ? { stage: enemy.attack.stage, remaining: enemy.attack.remaining, phase: enemy.attack.phase }
        : null,
      duel: enemy.duel
        ? {
            entrance: enemy.duel.entrance ? { length: enemy.duel.entrance.length } : undefined,
            finale: enemy.duel.finale,
          }
        : null,
    })),
  };
}

function record(level, seed, seconds = 120) {
  const slice = createSlice({
    stage: STAGES[level - 1],
    enemySeed: seed,
    wave: { encounter: level, remaining: 1 },
    player: { invincible: 1e9 },
  });
  const steps = [];
  for (let i = 0; i < Math.round(seconds / DT) && slice.outcome === null; i += 1) {
    const events = stepSlice(slice, {}, DT);
    for (const escort of slice.enemies.filter((enemy) => enemy.escort)) escort.takeDamage(escort.health);
    steps.push({ events, lite: liteOf(slice) });
    if (events.some((event) => event.type === "duel-weak-window-opened")) bossOf(slice)?.takeDamage(8);
  }
  assert.ok(slice.outcome !== null, `level ${level} duel never finished`);
  return steps;
}

function replay(steps, { reduced = false, segments = 3 } = {}) {
  const scene = stubScene();
  const eagle = stubEagleHq();
  const pool = stubLightPool();
  const host = stubHost(segments);
  const models = new Map();
  const tanks = new Map();
  const fx = createDuelFx(scene, {
    groundTop: 0,
    enemies: tanks,
    eagleHq: eagle,
    lightPool: pool,
    host,
    doc: stubDoc(),
    isReducedMotion: () => reduced,
  });
  const band = queryByClass(host, "duel-band")[0];
  const bar = host.querySelector(".hud-boss");
  const trace = [];
  let bandAtIncoming = null;
  let fillDuringEntrance = null;
  for (const { events, lite } of steps) {
    for (const enemy of lite.enemies) {
      if (!models.has(enemy.id)) {
        models.set(enemy.id, enemy.id);
        tanks.set(enemy.id, stubModel());
      }
    }
    fx.update(DT, lite, events);
    if (bandAtIncoming === null && lite.wave?.bossIncoming !== undefined) {
      bandAtIncoming = { hidden: band.hidden, name: queryByClass(band, "duel-band-name")[0]?.textContent };
    }
    if (fillDuringEntrance === null && fx.snapshot().barState === "entrance") {
      fillDuringEntrance = bar.style.values.get("--duel-fill") ?? null;
    }
    const state = fx.snapshot().barState;
    if (trace.length === 0 || trace[trace.length - 1] !== state) trace.push(state);
  }
  return { fx, scene, eagle, pool, host, band, bar, tanks, trace, bandAtIncoming, fillDuringEntrance };
}

for (const { encounter, level, name, segments } of ARENAS) {
  test(`the recorded ${encounter} event log triggers every presentation step once`, () => {
    const steps = record(level, 5);
    const all = steps.flatMap((step) => step.events);
    const { fx, eagle, pool, band, bar, tanks, trace, bandAtIncoming } = replay(steps, { segments });
    const snap = fx.snapshot();

    assert.equal(snap.warnings, 1);
    assert.equal(snap.entrances, 1);
    assert.equal(snap.weakOpens, ofType(all, "duel-weak-window-opened").length);
    assert.ok(snap.weakOpens > 0);
    assert.equal(snap.weakCloses, ofType(all, "duel-weak-window-closed").length);
    assert.equal(snap.breaks, BOSS_DUELS[encounter].thresholds.length);
    assert.equal(snap.finales, 1);

    assert.equal(bandAtIncoming.hidden, false);
    assert.equal(bandAtIncoming.name, name);
    assert.equal(band.getAttribute("data-encounter"), encounter);
    assert.equal(band.hidden, true);

    const calls = eagle.calls.map(([kind]) => kind);
    assert.deepEqual(calls.filter((kind) => kind === "alert"), ["alert"]);
    assert.ok(calls.filter((kind) => kind === "hold").length >= 1);
    assert.ok(calls.filter((kind) => kind === "release").length >= 1);
    assert.equal(eagle.calls.find((call) => call[0] === "alert")[1], 3);

    assert.equal(pool.pulses.length, snap.breaks);
    assert.ok(pool.pulses.every((pulse) => pulse.intensity === 30 && pulse.duration === 0.35));

    const bossId = steps.flatMap((s) => s.lite.enemies).find((enemy) => enemy.duel)?.id;
    const bossModel = tanks.get(bossId);
    assert.ok(bossModel.weakCalls.includes(true));
    assert.ok(bossModel.weakCalls[bossModel.weakCalls.length - 1] === false || snap.weak === null);
    assert.ok(bossModel.flashes.length >= snap.breaks);

    const broken = [...bar.children].filter((segment) => segment.getAttribute("data-broken") === "true");
    assert.equal(broken.length, snap.breaks);
    assert.deepEqual(
      [...bar.children].map((segment, index) => (segment.getAttribute("data-broken") === "true" ? index : null)).filter((index) => index !== null),
      ofType(all, "duel-phase-broken").map((event) => segments - event.phase).sort((a, b) => a - b),
    );

    const states = trace.filter((state) => state !== null);
    assert.equal(states[0], "entrance");
    assert.ok(states.includes("weak"));
    assert.ok(states.includes("break"));
    assert.equal(states[states.length - 1], "finale");
    assert.equal(snap.iconVisible, false);
  });
}

test("the warning band carries every boss name in Chinese", () => {
  for (const { encounter, name } of ARENAS) {
    assert.equal(DUEL_BAND_NAME[encounter], name);
  }
  assert.deepEqual(Object.keys(DUEL_BAND_NAME).sort(), ["crown", "guard", "marshal"]);
});

test("the weak window is recognisable in a still frame: lit core, icon over the boss, gold bar, no text", () => {
  const slice = createSlice({ player: { x: 0, y: -12, invincible: 1e9 } });
  const boss = spawnEnemy(slice, { variant: "boss", encounter: "guard", x: 0, y: 0, direction: "up" });
  stepSlice(slice, {}, DT);
  const steps = [];
  for (let i = 0; i < Math.round(30 / DT) && boss.attack?.stage !== "recover"; i += 1) {
    steps.push({ events: stepSlice(slice, {}, DT), lite: liteOf(slice) });
  }
  assert.equal(boss.attack?.stage, "recover");
  assert.ok(steps.flatMap((step) => step.events).some((event) => event.type === "duel-weak-window-opened"));

  const scene = stubScene();
  const tanks = new Map([[boss.id, stubModel()]]);
  const host = stubHost(2);
  const fx = createDuelFx(scene, {
    groundTop: 0,
    enemies: tanks,
    eagleHq: stubEagleHq(),
    lightPool: stubLightPool(),
    host,
    doc: stubDoc(),
    isReducedMotion: () => false,
  });
  for (const { events, lite } of steps) fx.update(DT, lite, events);
  const snap = fx.snapshot();
  assert.equal(snap.weak.enemy, boss.id);
  assert.equal(snap.iconVisible, true);
  assert.equal(snap.barState, "weak");
  assert.equal(tanks.get(boss.id).weakCalls.at(-1), true);
  const icon = scene.children.find((child) => child.name === "fx:duel:weak-icon");
  assert.ok(icon);
  assert.ok(icon.children.length > 0);
  assert.ok(icon.children.every((mesh) => mesh.visible));
  assert.ok(Math.abs(icon.position.x - boss.x) < 1e-6);
  assert.ok(Math.abs(icon.position.z - boss.y) < 1e-6);
  assert.ok(icon.position.y > 2);
  const band = queryByClass(host, "duel-band")[0];
  assert.equal(band.hidden, true);
  for (let i = 0; i < Math.round(3 / DT) && boss.attack?.stage === "recover"; i += 1) {
    fx.update(DT, liteOf(slice), stepSlice(slice, {}, DT));
  }
  assert.equal(fx.snapshot().weak, null);
  assert.equal(fx.snapshot().iconVisible, false);
});

test("a weak-window hit pops a larger spark and brighter flash; reduced motion keeps core, icon and bar", () => {
  const scene = stubScene();
  const tanks = new Map([["boss", stubModel()]]);
  const lite = {
    outcome: null,
    wave: null,
    enemies: [{ id: "boss", alive: true, x: 1, y: -2, attack: { stage: "recover", remaining: 1 }, duel: {} }],
  };
  for (const reduced of [false, true]) {
    const fx = createDuelFx(scene, {
      groundTop: 0,
      enemies: tanks,
      eagleHq: stubEagleHq(),
      lightPool: stubLightPool(),
      host: stubHost(2),
      doc: stubDoc(),
      isReducedMotion: () => reduced,
    });
    tanks.get("boss").flashes.length = 0;
    fx.update(DT, lite, [{ type: "duel-weak-window-opened", enemy: "boss", x: 1, y: -2, duration: 1 }]);
    fx.update(DT, lite, [{ type: "tank-hit", target: "boss", x: 1, y: -2, weak: true, damage: 2 }]);
    assert.equal(fx.snapshot().weakHits, 1);
    assert.equal(fx.snapshot().sparks, 1);
    if (reduced) {
      assert.equal(tanks.get("boss").flashes.length, 0);
    } else {
      assert.ok(tanks.get("boss").flashes.length >= 1);
      assert.ok(tanks.get("boss").flashes.at(-1)[0] > 1.5);
    }
    fx.update(DT, lite, []);
    const spark = scene.children.find((child) => child.name === "fx:duel:spark:0");
    assert.equal(spark.visible, true);
    assert.equal(fx.snapshot().iconVisible, true);
    assert.equal(fx.snapshot().barState, "weak");
  }
});

test("a phase break under reduced motion drops the flash but keeps the bar break and the light pulse", () => {
  const scene = stubScene();
  const boss = stubModel();
  const tanks = new Map([["boss", boss]]);
  const pool = stubLightPool();
  const host = stubHost(2);
  const lite = {
    outcome: null,
    wave: null,
    enemies: [{ id: "boss", alive: true, x: 0, y: -2, attack: { stage: "cue", remaining: 1, phase: 1 }, duel: {} }],
  };
  const fx = createDuelFx(scene, {
    groundTop: 0,
    enemies: tanks,
    eagleHq: stubEagleHq(),
    lightPool: pool,
    host,
    doc: stubDoc(),
    isReducedMotion: () => true,
  });
  fx.update(DT, lite, [{ type: "duel-phase-broken", enemy: "boss", phase: 1, x: 0, y: -2, duration: 1 }]);
  const snap = fx.snapshot();
  assert.equal(snap.breaks, 1);
  assert.equal(snap.barState, "break");
  assert.equal(pool.pulses.length, 1);
  assert.equal(boss.flashes.length, 0);
  assert.equal(host.querySelector(".hud-boss").children[1].getAttribute("data-broken"), "true");
});

test("the camera frame inputs never include the duel chrome at either supported size", () => {
  const bandRect = { left: 0, top: 0, width: 1280, height: 48 };
  const obstaclesFor = (width, height, withBand) => {
    const doc = {
      querySelectorAll: (selector) => {
        if (selector === ".hud-band") {
          return [{ getBoundingClientRect: () => ({ ...bandRect, width, height: height > width ? 56 : 48 }) }];
        }
        if (selector === ".duel-band" && withBand) {
          return [{ getBoundingClientRect: () => ({ left: 0, top: height * 0.3, width, height: 56 }) }];
        }
        return [];
      },
    };
    return { obstacles: frameObstacles(doc), doc };
  };
  for (const [width, height] of [[1280, 720], [440, 956]]) {
    const before = obstaclesFor(width, height, false).obstacles;
    const during = obstaclesFor(width, height, true).obstacles;
    assert.deepEqual(during, before);
    const plan = planStage(STAGES[3], GRID);
    const args = { viewport: { width, height }, obstacles: during, shake: PEAK_OFFSET };
    const duel = frameView(plan, width / height, args);
    const idle = frameView(plan, width / height, { ...args, obstacles: before });
    assert.deepEqual(duel.position, idle.position);
    assert.deepEqual(duel.target, idle.target);
    assert.equal(duel.distance, idle.distance);
  }
});

test("the boss death sequence plays across the 1.5 s finale and is not repeated by the death events", () => {
  const scene = stubScene();
  const fx = createDestructionFx(scene, { groundTop: 0 });
  fx.handleEvents([{ type: "duel-finale-started", enemy: 1, encounter: "guard", x: 0, y: -6, duration: 1.5 }]);
  let bosses = fx.snapshot().sequences.filter((seq) => seq.type === "boss");
  assert.equal(bosses.length, 1);
  assert.equal(bosses[0].duration, 1.55);
  for (let i = 0; i < 90; i += 1) fx.update(DT);
  fx.handleEvents([
    { type: "boss-destroyed", enemy: 1, encounter: "guard", x: 0, y: -6 },
    { type: "enemy-destroyed", enemy: 1, variant: "boss", x: 0, y: -6 },
  ]);
  bosses = fx.snapshot().sequences.filter((seq) => seq.type === "boss");
  assert.equal(bosses.length, 1);
});

test("the siren and weak-hit cues and the phase-break feel are wired to their events", () => {
  assert.equal(cueForEvent({ type: "boss-incoming" }), "siren");
  assert.equal(cueForEvent({ type: "tank-hit", weak: true }), "weak-hit");
  assert.equal(cueForEvent({ type: "tank-hit" }), "tank-clank");
  assert.deepEqual(feelForEvent({ type: "duel-phase-broken" }), { tier: "heavy", key: "boss-phase-break" });
  assert.equal(stopForEvent({ type: "duel-phase-broken" }), 0.1);
});

test("a bind mid-window restores the lit core and icon, and a bind mid-entrance re-holds the gate", () => {
  const scene = stubScene();
  const eagle = stubEagleHq();
  const tanks = new Map([["boss", stubModel()]]);
  const host = stubHost(2);
  const fx = createDuelFx(scene, {
    groundTop: 0,
    enemies: tanks,
    eagleHq: eagle,
    lightPool: stubLightPool(),
    host,
    doc: stubDoc(),
    isReducedMotion: () => false,
  });
  const weakSlice = {
    outcome: null,
    wave: null,
    enemies: [{ id: "boss", alive: true, x: 0, y: -2, attack: { stage: "recover", remaining: 1 }, duel: {} }],
  };
  fx.bind(weakSlice);
  fx.update(DT, weakSlice, []);
  assert.equal(fx.snapshot().weak.enemy, "boss");
  assert.equal(fx.snapshot().iconVisible, true);
  assert.equal(fx.snapshot().barState, "weak");
  assert.equal(tanks.get("boss").weakCalls.at(-1), true);

  const entranceSlice = {
    outcome: null,
    wave: null,
    enemies: [{ id: "boss", alive: true, x: 0, y: -11, attack: null, duel: { entrance: { length: 4 } } }],
  };
  fx.bind(entranceSlice);
  fx.update(DT, entranceSlice, []);
  assert.ok(eagle.calls.filter(([kind]) => kind === "hold").length >= 1);
  assert.equal(fx.snapshot().barState, "entrance");

  const incomingSlice = {
    outcome: null,
    wave: { bossIncoming: 2, remaining: 1, encounter: { roster: ["basic", "guard"] } },
    enemies: [],
  };
  fx.bind(incomingSlice);
  fx.update(DT, incomingSlice, []);
  const band = queryByClass(host, "duel-band")[0];
  assert.equal(band.hidden, false);
  assert.equal(queryByClass(band, "duel-band-name")[0].textContent, "桥头守卫");
});
