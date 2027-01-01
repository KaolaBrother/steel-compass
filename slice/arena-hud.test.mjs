import test from "node:test";
import assert from "node:assert/strict";

import {
  ARENA_HUD,
  ARENA_HUD_LABELS,
  ARENA_STYLE_KILLS,
  arenaCalloutFor,
  arenaHudModel,
} from "./screens.mjs";

const RECT = { x: 100, y: 100, w: 200, h: 200 };
const VIEWPORT = { w: 400, h: 400 };
const CENTRE = { x: 200, y: 200 };

const identity = (x, y) => ({ x, y });

function baseInput(patch = {}) {
  return {
    stage: 1,
    stageLabel: "第一关 · 集市广场",
    lives: 3,
    enemies: 6,
    score: 1250,
    chain: 1,
    structure: { sp: 8, spMax: 8 },
    big: { charges: 5, max: 5, remaining: 0, total: 3.5 },
    entities: [],
    markers: [],
    objective: null,
    buttons: [],
    clock: null,
    ...patch,
  };
}

const model = (patch = {}, seams = {}) =>
  arenaHudModel(baseInput(patch), {
    project: identity,
    protectedRect: RECT,
    viewport: VIEWPORT,
    ...seams,
  });

function targetAt(bearing, distance = 400) {
  const rad = (bearing * Math.PI) / 180;
  return { x: CENTRE.x + Math.cos(rad) * distance, y: CENTRE.y + Math.sin(rad) * distance };
}

test("structure pips fold two SP into one pip with a half state", () => {
  assert.deepEqual(model().band.structure.pips, [1, 1, 1, 1]);
  assert.deepEqual(model({ structure: { sp: 5, spMax: 8 } }).band.structure.pips, [1, 1, 0.5, 0]);
  assert.deepEqual(model({ structure: { sp: 1, spMax: 8 } }).band.structure.pips, [0.5, 0, 0, 0]);
  assert.deepEqual(model({ structure: { sp: 0, spMax: 8 } }).band.structure.pips, [0, 0, 0, 0]);
  assert.deepEqual(model({ structure: { sp: 5, spMax: 5 } }).band.structure.pips, [1, 1, 0.5]);
  assert.deepEqual(model({ structure: { sp: 12, spMax: 12 } }).band.structure.pips.length, 6);
});

test("a large structure folds its SP into at most ARENA_HUD.maxPips pips", () => {
  assert.deepEqual(model({ structure: { sp: 800, spMax: 800 } }).band.structure.pips.length, ARENA_HUD.maxPips);
  assert.deepEqual(model({ structure: { sp: 420, spMax: 800 } }).band.structure.pips, [1, 1, 1, 1, 1, 0.5, 0, 0, 0, 0]);
  assert.deepEqual(model({ structure: { sp: 20, spMax: 20 } }).band.structure.pips.length, 10);
});

test("the big cannon shows its charges and fills toward the next one", () => {
  const empty = model({ big: { charges: 0, max: 5, remaining: 0.875, total: 3.5 } }).big;
  assert.deepEqual(empty, { charges: 0, max: 5, ratio: 0.75, ready: false, icon: "shell", name: "大炮", level: 1 });
  const some = model({ big: { charges: 2, max: 5, remaining: 3.5, total: 3.5 } }).big;
  assert.deepEqual(some, { charges: 2, max: 5, ratio: 0, ready: true, icon: "shell", name: "大炮", level: 1 });
  const full = model({ big: { charges: 5, max: 5, remaining: 3.5, total: 3.5 } }).big;
  assert.deepEqual(full, { charges: 5, max: 5, ratio: 1, ready: true, icon: "shell", name: "大炮", level: 1 });
  const rocket = model({ big: { charges: 6, max: 7, remaining: 2, total: 2, icon: "rocket", name: "火箭炮", level: 3 } }).big;
  assert.deepEqual([rocket.icon, rocket.name, rocket.level, rocket.max], ["rocket", "火箭炮", 3, 7]);
  assert.equal(model({}).drone, null);
  assert.deepEqual(model({ drone: { icon: "laser", name: "激光", level: 3, count: 2 } }).drone, { icon: "laser", name: "激光", level: 3, count: 2 });
  assert.throws(() => model({ drone: { level: 0, count: 1 } }), /invalid drone/);
});

test("a target at each of the eight bearings lands an arrow on the right edge at the right angle", () => {
  const reach = ARENA_HUD.arrowSize / 2 + ARENA_HUD.arrowGap;
  const ring = {
    left: RECT.x - reach,
    right: RECT.x + RECT.w + reach,
    top: RECT.y - reach,
    bottom: RECT.y + RECT.h + reach,
  };
  const entities = [0, 45, 90, 135, 180, 225, 270, 315].map((bearing) => ({
    ...targetAt(bearing),
    kind: "threat",
  }));
  const { arrows } = model({ entities });
  assert.equal(arrows.length, ARENA_HUD.maxArrows);
  const byAngle = new Map(arrows.map((arrow) => [arrow.angle, arrow]));
  for (const bearing of [0, 90, 180, 225, 270, 315, 45, 135]) {
    const expected = bearing > 180 ? bearing - 360 : bearing;
    const arrow = byAngle.get(expected);
    assert.ok(arrow, `no arrow for bearing ${bearing}`);
    const onVertical = Math.abs(arrow.x - ring.left) < 0.15 || Math.abs(arrow.x - ring.right) < 0.15;
    const onHorizontal = Math.abs(arrow.y - ring.top) < 0.15 || Math.abs(arrow.y - ring.bottom) < 0.15;
    assert.ok(onVertical || onHorizontal, `bearing ${bearing}: arrow at ${arrow.x},${arrow.y} off the ring`);
    const box = {
      x: arrow.x - ARENA_HUD.arrowSize / 2,
      y: arrow.y - ARENA_HUD.arrowSize / 2,
      w: ARENA_HUD.arrowSize,
      h: ARENA_HUD.arrowSize,
    };
    const overlap = box.x < RECT.x + RECT.w && box.x + box.w > RECT.x
      && box.y < RECT.y + RECT.h && box.y + box.h > RECT.y;
    assert.equal(overlap, false, `bearing ${bearing}: arrow box enters the protected rect`);
  }
  const east = byAngle.get(0);
  assert.ok(Math.abs(east.x - ring.right) < 0.15 && Math.abs(east.y - CENTRE.y) < 0.15);
  const south = byAngle.get(90);
  assert.ok(Math.abs(south.x - CENTRE.x) < 0.15 && Math.abs(south.y - ring.bottom) < 0.15);
  const west = byAngle.get(180);
  assert.ok(Math.abs(west.x - ring.left) < 0.15 && Math.abs(west.y - CENTRE.y) < 0.15);
});

test("a ninth off-screen target is dropped by priority", () => {
  const entities = [
    ...[0, 45, 90, 135, 180, 225, 270, 315].map((bearing) => ({ ...targetAt(bearing), kind: "threat" })),
    { ...targetAt(30), kind: "pickup" },
  ];
  const { arrows } = model({ entities });
  assert.equal(arrows.length, ARENA_HUD.maxArrows);
  assert.ok(arrows.every((arrow) => arrow.kind === "threat"));
  const lowPriorityDropped = [
    ...[0, 45, 90, 135, 180, 225, 270, 315].map((bearing) => ({ ...targetAt(bearing), kind: "threat" })),
    { ...targetAt(30), kind: "threat", priority: -1 },
  ];
  const next = model({ entities: lowPriorityDropped });
  assert.ok(next.arrows.every((arrow) => arrow.priority >= 0));
});

test("targets inside the protected rect and on its border produce no arrow", () => {
  const inside = [{ x: CENTRE.x + 20, y: CENTRE.y - 30, kind: "threat" }];
  assert.equal(model({ entities: inside }).arrows.length, 0);
  const onBorder = [{ x: RECT.x + RECT.w, y: CENTRE.y, kind: "threat" }];
  assert.equal(model({ entities: onBorder }).arrows.length, 0);
});

test("an explicit priority outranks the kind default", () => {
  const entities = [
    { ...targetAt(0), kind: "pickup", priority: 99 },
    { ...targetAt(90), kind: "threat" },
  ];
  const { arrows } = model({ entities });
  assert.equal(arrows[0].kind, "pickup");
  assert.equal(arrows[0].priority, 99);
});

test("a pulsing entity keeps its arrow ahead of the cap and the flag reaches the arrow", () => {
  const entities = [
    ...[0, 45, 90, 135, 180, 225, 270, 315].map((bearing) => ({ ...targetAt(bearing), kind: "threat" })),
    { ...targetAt(30), kind: "pickup", pulse: true },
  ];
  const { arrows } = model({ entities });
  assert.equal(arrows.length, ARENA_HUD.maxArrows);
  assert.equal(arrows.filter((arrow) => arrow.pulse === true).length, 1);
  assert.equal(arrows[0].pulse, true);
  assert.equal(arrows[0].kind, "pickup");
  const plain = model({ entities: [{ ...targetAt(0), kind: "threat" }] });
  assert.equal(plain.arrows[0].pulse, false);
  const inside = model({ entities: [{ x: CENTRE.x, y: CENTRE.y, kind: "threat", pulse: true }] });
  assert.equal(inside.arrows.length, 0);
});

test("markers project to screen positions with their kind and label", () => {
  const { markers } = model({ markers: [{ x: 120, y: 200, kind: "objective", label: "信标" }] });
  assert.deepEqual(markers, [{ x: 120, y: 200, kind: "objective", label: "信标" }]);
});

test("a marker projected off the viewport is dropped for its arrow", () => {
  const { markers } = model({
    markers: [
      { x: 120, y: 200, kind: "objective", label: "信标" },
      { x: -400, y: 60, kind: "threat", label: null },
      { x: 10, y: 9999, kind: "pickup" },
    ],
  });
  assert.deepEqual(markers, [{ x: 120, y: 200, kind: "objective", label: "信标" }]);
});

test("the objective banner carries the Chinese kind label, phase progress and structure pips", () => {
  const banner = model({
    objective: {
      kind: "defend",
      phase: { index: 2, count: 3 },
      progress: 0.5,
      sp: 3,
      spMax: 6,
    },
  }).objective;
  assert.equal(banner.label, "保卫");
  assert.equal(banner.phaseLabel, "阶段 2/3");
  assert.equal(banner.progress, 0.5);
  assert.deepEqual(banner.pips, [1, 0.5, 0]);
  const named = model({ objective: { kind: "hold", label: "坚守渡口", progress: 0.2 } }).objective;
  assert.equal(named.label, "坚守渡口");
  assert.equal(named.phaseLabel, "");
  assert.equal(model({ objective: { kind: "hunt", progress: 1.6 } }).objective.progress, 1);
});

test("the new objective kinds carry their banner labels, progress, pips and a note", () => {
  const escort = model({ objective: { kind: "escort", progress: 0.4, sp: 6, spMax: 10, note: "受阻" } }).objective;
  assert.equal(escort.label, "护送");
  assert.equal(escort.progress, 0.4);
  assert.deepEqual(escort.pips, [1, 1, 1, 0, 0]);
  assert.equal(escort.note, "受阻");
  assert.equal(model({ objective: { kind: "breach", progress: 0.5 } }).objective.label, "破袭");
  assert.equal(model({ objective: { kind: "hold", progress: 0.5 } }).objective.label, "坚守");
  assert.equal(model({ objective: { kind: "escort", progress: 0 } }).objective.note, "");
  assert.throws(() => model({ objective: { kind: "escort", progress: 0, note: 4 } }), TypeError);
});

test("the world clock reads the tide and pour presets or a custom face", () => {
  const tide = model({ clock: { kind: "tide", seconds: 12, total: 40 } }).band.clock;
  assert.deepEqual(
    { icon: tide.icon, label: tide.label, seconds: tide.seconds, total: tide.total, ratio: tide.ratio },
    { icon: "clock", label: "潮汐", seconds: 12, total: 40, ratio: 0.3 },
  );
  const pour = model({ clock: { kind: "pour", seconds: 6, total: 6 } }).band.clock;
  assert.equal(pour.label, "浇注");
  assert.equal(pour.icon, "flame");
  const custom = model({ clock: { icon: "sun", label: "沙暴", seconds: 5, total: 35 } }).band.clock;
  assert.equal(custom.label, "沙暴");
  assert.equal(model({ clock: null }).band.clock, null);
});

test("buttons keep their charges, icons and usability", () => {
  const { buttons } = model({
    buttons: [
      { key: "ability", name: "导弹齐射", icon: "missile", charges: 5, maxCharges: 2, usable: true },
      { key: "support", name: "支援", icon: "heart", charges: 0, maxCharges: 3, usable: false },
    ],
  });
  assert.equal(buttons[0].charges, 2);
  assert.equal(buttons[0].icon, "missile");
  assert.equal(buttons[1].usable, false);
  assert.throws(() => model({ buttons: [{ key: "ability", name: "", icon: "missile", charges: 0, maxCharges: 2, usable: true }] }), TypeError);
});

test("the band carries stage, lives, enemies, score, momentum and danger state", () => {
  const { band } = model({ lives: 1, score: 1250.6, chain: 4, enemies: 11 });
  assert.equal(band.stage, 1);
  assert.equal(band.stageLabel, "第一关 · 集市广场");
  assert.equal(model({ stage: 4, stageLabel: null }).band.stageLabel, "第四关");
  assert.equal(band.lives, 1);
  assert.equal(band.livesDanger, true);
  assert.equal(band.score, 1251);
  assert.equal(band.chain, 4);
  assert.equal(band.momentum.multiplier, 4);
  assert.equal(band.enemies, 11);
  assert.equal(model({ chain: 1 }).band.chain, 0);
  assert.equal(model({ lives: 2 }).band.livesDanger, false);
  assert.equal(model({ enemies: null }).band.enemies, null);
  assert.equal(model({ overdrive: { seconds: 3 } }).band.momentum.overdrive, true);
});

test("a defence banner carries both beacons by name", () => {
  const defend = (pair) => model({ objective: { kind: "defend", phase: { index: 1, count: 2 }, progress: 0.5, pair } }).objective;
  assert.deepEqual(defend([{ name: "西烽火", ratio: 1.4, pressed: true }, { name: "东烽火", ratio: 0.5 }]).pair, [
    { name: "西烽火", mark: "西", ratio: 1, pressed: true },
    { name: "东烽火", mark: "东", ratio: 0.5, pressed: false },
  ]);
  assert.equal("pair" in defend(undefined), false);
  assert.throws(() => defend([{ name: "西烽火", ratio: 1 }]), /objective\.pair/);
});

test("a push banner carries both base shares and every outpost", () => {
  const posts = [{ owner: "own", fill: 1, contested: false }, { owner: null, fill: -0.25, contested: true }];
  const { objective } = model({ objective: { kind: "push", phase: { index: 1, count: 1 }, progress: 0.5, tug: { own: 1.2, foe: 0.5, posts } } });
  assert.equal(objective.label, "推线");
  assert.deepEqual(objective.tug, { own: 1, foe: 0.5, posts });
  assert.equal(model({ objective: { kind: "hold", phase: { index: 1, count: 1 }, progress: 0.5 } }).objective.tug, undefined);
  assert.throws(() => model({ objective: { kind: "push", phase: { index: 1, count: 1 }, progress: 0.5, tug: { own: 1, foe: 1, posts: [{ owner: "someone", fill: 0 }] } } }), /objective\.tug/);
});

test("lane events say who took an outpost and whose base lost its shield", () => {
  const say = (event) => {
    const call = arenaCalloutFor(event);
    return call && [call.tone, call.text];
  };
  assert.deepEqual(say({ type: "outpost-changed", name: "西路", owner: "own", from: null }), ["support", "占领西路据点"]);
  assert.deepEqual(say({ type: "outpost-changed", name: "西路", owner: "foe", from: null }), ["danger", "敌军占领西路据点"]);
  assert.deepEqual(say({ type: "outpost-changed", name: "西路", owner: null, from: "own" }), ["danger", "西路据点失守"]);
  assert.equal(say({ type: "outpost-changed", name: "西路", owner: null, from: "foe" }), null);
  assert.deepEqual(say({ type: "base-shield", name: "敌西兵营", side: "foe", open: true }), ["player", "敌西兵营护盾已破 · 进攻"]);
  assert.deepEqual(say({ type: "base-shield", name: "西兵营", side: "own", open: true }), ["danger", "西兵营失去护盾 · 回防"]);
  assert.equal(say({ type: "base-shield", name: "西兵营", side: "own", open: false }), null);
  assert.deepEqual(say({ type: "tank-destroyed", fort: { side: "foe", form: "barracks", name: "敌西兵营" } }), ["player", "摧毁敌西兵营！"]);
  assert.deepEqual(say({ type: "tank-destroyed", fort: { side: "own", form: "hq", name: "指挥部" } }), ["danger", "指挥部被摧毁"]);
  assert.equal(say({ type: "tank-destroyed" }), null);
});

test("callouts map arena events to Chinese text and tone", () => {
  for (const [kind, text] of Object.entries(ARENA_STYLE_KILLS)) {
    const callout = arenaCalloutFor({ type: "style-kill", kind });
    assert.equal(callout.text, text);
    assert.equal(callout.tone, "player");
  }
  assert.equal(arenaCalloutFor({ type: "overdrive-started" }).text, `${ARENA_HUD_LABELS.overdrive}！`);
  assert.equal(arenaCalloutFor({ type: "supply-landed" }).text, "补给已着陆");
  assert.equal(arenaCalloutFor({ type: "missile-strike-started", max: 10 }).text, "基地发射塔开火 · 10 枚导弹");
  assert.equal(arenaCalloutFor({ type: "turret-placed", standing: 1, cap: 2 }).text, "炮台就位 · 1/2 座");
  assert.equal(arenaCalloutFor({ type: "turret-refused" }).text, "这里放不下炮台");
  assert.equal(arenaCalloutFor({ type: "ally-destroyed", unit: "turret" }).text, "炮台被摧毁");
  assert.equal(arenaCalloutFor({ type: "ally-destroyed", unit: "basic" }), null);
  assert.deepEqual(arenaCalloutFor({ type: "phase-changed", phase: 2, phases: 3 }).text, "阶段 2/3");
  assert.equal(arenaCalloutFor({ type: "style-kill", kind: "unknown" }), null);
  assert.equal(arenaCalloutFor({ type: "shell-ricochet" }), null);
  assert.equal(arenaCalloutFor(null), null);
});

test("invalid input and seams are rejected", () => {
  assert.throws(() => arenaHudModel(null, {}), TypeError);
  assert.throws(() => arenaHudModel(baseInput(), {}), TypeError);
  assert.throws(() => model({}, { protectedRect: { x: 0, y: 0, w: 0, h: 10 } }), TypeError);
  assert.throws(() => model({}, { viewport: { w: 0, h: 10 } }), TypeError);
  assert.throws(() => model({ stage: 0 }), TypeError);
  assert.throws(() => model({ stageLabel: 7 }), TypeError);
  assert.throws(() => model({ lives: Number.NaN }), TypeError);
  assert.throws(() => model({ enemies: 1.5 }), TypeError);
  assert.throws(() => model({ structure: { sp: -1, spMax: 8 } }), TypeError);
  assert.throws(() => model({ big: { charges: 6, max: 5, remaining: 0, total: 3.5 } }), TypeError);
  assert.throws(() => model({ big: { charges: 1, max: 5, remaining: -0.1, total: 3.5 } }), TypeError);
  assert.throws(() => model({ entities: null }), TypeError);
  assert.throws(() => model({ entities: [{ x: 0, y: 0, kind: "other" }] }), TypeError);
  assert.throws(() => model({ entities: [{ x: Number.NaN, y: 0, kind: "threat" }] }), TypeError);
  assert.throws(() => model({ markers: [{ x: 0, y: 0 }] }), TypeError);
  assert.throws(() => model({ objective: { kind: "other", progress: 0 } }), TypeError);
  assert.throws(() => model({ objective: { kind: "defend", progress: 0, phase: { index: 3, count: 2 } } }), TypeError);
  assert.throws(() => model({ clock: { seconds: -1, total: 40 } }), TypeError);
});
