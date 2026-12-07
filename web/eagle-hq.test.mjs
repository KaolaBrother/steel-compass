import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import { createEagleHq, EAGLE_HQ, EAGLE_HQ_STATES, spawnCharge, threatLevel, wardBreak, wardPulse } from "./eagle-hq.mjs";
import { planStage } from "./stage-plan.mjs";
import { stageTheme } from "./stage-themes.mjs";

function installCanvasStub() {
  const previous = globalThis.document;
  const context = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    lineCap: "",
    lineJoin: "",
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    fill() {},
    stroke() {},
  };
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") throw new Error(`unexpected tag: ${tag}`);
      return {
        width: 0,
        height: 0,
        getContext() {
          return context;
        },
      };
    },
  };
  return () => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  };
}

function makeSlice(overrides = {}) {
  return {
    eagleWard: false,
    enemies: [],
    wave: { remaining: 4, active: 0, maxActive: 3, timer: 3, interval: 3 },
    stage: { walls: new Map([["6,12", { element: "eagle", alive: true, column: 6, row: 12 }]]) },
    ...overrides,
  };
}

function bindStage(hq, level = 1) {
  const plan = planStage(STAGES[level - 1], GRID);
  return { plan, snapshot: hq.bind({ plan, theme: stageTheme(level) }) };
}

function byName(scene, name) {
  return scene.children.find((child) => child.name === name);
}

test("spawn charge fills only in the last second before a spawn", () => {
  const base = { remaining: 4, active: 0, maxActive: 3 };
  assert.equal(spawnCharge(null), 0);
  assert.equal(spawnCharge({ ...base, timer: 3 }), 0);
  assert.equal(spawnCharge({ ...base, timer: 1 }), 0);
  assert.equal(spawnCharge({ ...base, timer: 0.75 }), 0.25);
  assert.equal(spawnCharge({ ...base, timer: 0.2 }), 0.8);
  assert.equal(spawnCharge({ ...base, timer: 0 }), 0);
  assert.equal(spawnCharge({ ...base, timer: -0.4 }), 0);
  assert.equal(spawnCharge({ ...base, timer: 0.5, remaining: 0 }), 0);
  assert.equal(spawnCharge({ ...base, timer: 0.5, active: 3 }), 0);
});

test("threat level rises as the nearest living enemy closes in", () => {
  const eagle = { x: 0, z: 12 };
  assert.equal(threatLevel([], eagle), 0);
  assert.equal(threatLevel(null, eagle), 0);
  assert.equal(threatLevel([{ x: 0, y: 12 }], eagle), 1);
  assert.ok(Math.abs(threatLevel([{ x: 0, y: 7.5 }], eagle) - 0.5) < 1e-9);
  assert.equal(threatLevel([{ x: 0, y: 3 }], eagle), 0);
  assert.equal(threatLevel([{ x: 0, y: 12, alive: false }], eagle), 0);
  assert.ok(threatLevel([{ x: 0, y: 9 }, { x: 0, y: 14 }], eagle) > 0);
});

test("ward pulse and break channels stay bounded", () => {
  for (const time of [0, 0.4, 1.3, 2.7, 9]) {
    const pulse = wardPulse(time);
    assert.ok(pulse.opacity >= 0.22 && pulse.opacity <= 0.3);
    assert.ok(pulse.emissiveIntensity >= 0.5 && pulse.emissiveIntensity <= 0.85);
    assert.equal(pulse.scale, 1);
  }
  const start = wardBreak(0);
  assert.equal(start.active, true);
  assert.equal(start.opacity, 0.78);
  assert.ok(start.emissiveIntensity > 3);
  assert.equal(wardBreak(EAGLE_HQ.breakDuration).active, false);
  assert.equal(wardBreak(EAGLE_HQ.breakDuration).opacity, 0);
});

test("bind places the monument, one pad and one gate per enemy spawn", () => {
  const restore = installCanvasStub();
  try {
    const scene = new Scene();
    const hq = createEagleHq(scene);
    const { plan, snapshot } = bindStage(hq, 1);
    assert.equal(EAGLE_HQ.monumentMeshes, 4);
    assert.equal(EAGLE_HQ.gateMeshes, 2);
    assert.equal(snapshot.state, "intact");
    assert.equal(snapshot.gates, plan.counts.enemy_spawn);
    assert.equal(snapshot.gates, 3);
    assert.equal(snapshot.meshes.gateMeshes, 6);
    assert.equal(snapshot.meshes.monument, 4);
    assert.equal(snapshot.meshes.pad, 1);
    assert.equal(snapshot.meshes.dome, 0);
    assert.equal(snapshot.meshes.visible, 4 + 1 + 6);
    assert.deepEqual(snapshot.gatePositions.map((gate) => gate.x), [-12, 0, 12]);
    for (const gate of snapshot.gatePositions) {
      assert.equal(gate.z, -12.85);
      assert.equal(gate.north, true);
    }
    const plinth = byName(scene, "eaglehq:plinth");
    const pad = byName(scene, "eaglehq:pad");
    assert.equal(plinth.position.x, 0);
    assert.equal(plinth.position.z, 12);
    assert.equal(pad.visible, true);
    assert.equal(pad.position.x, -12);
    assert.equal(pad.position.z, 12);
    assert.equal(scene.children.filter((child) => child.name.startsWith("eaglehq:gate:")).length, 6);
    assert.equal(scene.children.every((child) => child._type === "Mesh"), true);
  } finally {
    restore();
  }
});

test("every stage binds one gate per enemy spawn and a single pad", () => {
  const restore = installCanvasStub();
  try {
    for (const stage of STAGES) {
      const scene = new Scene();
      const hq = createEagleHq(scene);
      const { plan, snapshot } = bindStage(hq, stage.level);
      assert.equal(snapshot.gates, plan.counts.enemy_spawn, `stage ${stage.level}`);
      assert.equal(snapshot.gatePositions.length, plan.counts.enemy_spawn);
      assert.equal(snapshot.meshes.pad, 1, `stage ${stage.level}`);
      assert.equal(snapshot.pad.row, 12);
      assert.equal(snapshot.meshes.visible, 4 + 1 + plan.counts.enemy_spawn * 2);
    }
  } finally {
    restore();
  }
});

test("states switch the monument between intact, threatened and destroyed", () => {
  const restore = installCanvasStub();
  try {
    const scene = new Scene();
    const hq = createEagleHq(scene);
    bindStage(hq, 1);
    const plinth = byName(scene, "eaglehq:plinth");
    const trim = byName(scene, "eaglehq:trim");
    const flag = byName(scene, "eaglehq:flag");
    assert.equal(trim.visible, true);
    assert.equal(flag.visible, true);
    assert.equal(byName(scene, "eaglehq:rubble"), undefined);

    hq.setState("destroyed");
    const destroyed = hq.snapshot();
    assert.equal(destroyed.state, "destroyed");
    assert.equal(destroyed.meshes.monument, 0);
    assert.equal(destroyed.meshes.ruins, 2);
    assert.equal(plinth.visible, false);
    assert.equal(trim.visible, false);
    assert.equal(flag.visible, false);
    const rubble = byName(scene, "eaglehq:rubble");
    const broken = byName(scene, "eaglehq:broken");
    assert.equal(rubble.visible, true);
    assert.equal(broken.visible, true);

    hq.setState("intact");
    assert.equal(plinth.visible, true);
    assert.equal(trim.visible, true);
    assert.equal(flag.visible, true);
    assert.equal(rubble.visible, false);
    assert.equal(broken.visible, false);

    hq.setState("threatened", 4);
    const threatened = hq.snapshot();
    assert.equal(threatened.state, "threatened");
    assert.equal(threatened.level, 1);
    hq.update(makeSlice(), 1 / 60);
    assert.equal(trim.material.emissive, EAGLE_HQ.red);
    assert.equal(flag.material.emissive, EAGLE_HQ.red);
    assert.ok(trim.material.emissiveIntensity >= 0.7);

    assert.throws(() => hq.setState("glowing"), /unknown eagle headquarters state/);
    assert.deepEqual([...EAGLE_HQ_STATES], ["intact", "threatened", "destroyed"]);
  } finally {
    restore();
  }
});

test("update destroys the monument when the eagle wall falls", () => {
  const restore = installCanvasStub();
  try {
    const scene = new Scene();
    const hq = createEagleHq(scene);
    bindStage(hq, 1);
    const slice = makeSlice();
    hq.update(slice, 1 / 60);
    assert.equal(hq.snapshot().state, "intact");
    slice.stage.walls.get("6,12").alive = false;
    hq.update(slice, 1 / 60);
    assert.equal(hq.snapshot().state, "destroyed");
    hq.update(makeSlice(), 1 / 60);
    assert.equal(hq.snapshot().state, "intact");
  } finally {
    restore();
  }
});

test("ward dome appears while warded and breaks after the absorb", () => {
  const restore = installCanvasStub();
  try {
    const scene = new Scene();
    const hq = createEagleHq(scene);
    bindStage(hq, 1);
    const slice = makeSlice();
    hq.update(slice, 1 / 60);
    assert.equal(byName(scene, "eaglehq:dome"), undefined);
    assert.equal(hq.snapshot().ward, false);

    slice.eagleWard = true;
    hq.update(slice, 1 / 60);
    const dome = byName(scene, "eaglehq:dome");
    assert.equal(dome.visible, true);
    assert.equal(hq.snapshot().ward, true);
    const firstOpacity = dome.material.opacity;
    hq.update(slice, 0.4);
    assert.notEqual(dome.material.opacity, firstOpacity);

    slice.eagleWard = false;
    hq.update(slice, 1 / 60);
    assert.equal(dome.visible, true);
    assert.equal(hq.snapshot().ward, false);
    assert.ok(dome.material.emissiveIntensity > 1);
    for (let step = 0; step < 60; step += 1) hq.update(slice, 1 / 60);
    assert.equal(dome.visible, false);
    assert.ok(dome.material.opacity < 0.05);
  } finally {
    restore();
  }
});

test("gate light bars fill with the wave timer without touching the slice", () => {
  const restore = installCanvasStub();
  try {
    const scene = new Scene();
    const hq = createEagleHq(scene);
    bindStage(hq, 1);
    const slice = makeSlice();
    slice.wave.timer = 0.4;
    const before = JSON.stringify(slice.wave);
    hq.update(slice, 1 / 60);
    assert.equal(JSON.stringify(slice.wave), before);
    assert.ok(Math.abs(hq.snapshot().charge - 0.6) < 1e-9);
    const bars = scene.children.filter((child) => child.name.startsWith("eaglehq:gate:") && child.name.endsWith(":bar"));
    assert.equal(bars.length, 3);
    for (const bar of bars) {
      assert.ok(Math.abs(bar.scale.x - 0.6) < 1e-9);
      assert.ok(bar.material.emissiveIntensity > 1);
    }
    slice.wave.timer = 2.5;
    hq.update(slice, 1 / 60);
    assert.equal(hq.snapshot().charge, 0);
    for (const bar of bars) assert.ok(bar.scale.x <= 0.01);
  } finally {
    restore();
  }
});

test("update hides the built scene outside a bound stage", () => {
  const restore = installCanvasStub();
  try {
    const scene = new Scene();
    const hq = createEagleHq(scene);
    bindStage(hq, 1);
    hq.bind({ plan: null, theme: null });
    hq.update(makeSlice(), 1 / 60);
    assert.equal(hq.snapshot().gates, 0);
    assert.equal(hq.snapshot().meshes.visible, 0);
    assert.equal(scene.children.filter((child) => child.visible).length, 0);
    bindStage(hq, 3);
    assert.equal(hq.snapshot().gates, 5);
    assert.equal(hq.snapshot().meshes.visible, 4 + 1 + 10);
    hq.update(null, 1 / 60);
    assert.equal(hq.snapshot().meshes.visible, 0);
  } finally {
    restore();
  }
});
