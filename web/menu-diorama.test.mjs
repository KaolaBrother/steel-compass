import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import { MENU_DIARAMA, createMenuDiorama } from "./menu-diorama.mjs";
import { STAGE_THEMES } from "./stage-themes.mjs";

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

function fakeCamera() {
  return {
    fov: 0,
    aspect: 0,
    near: 0,
    far: 0,
    position: {
      x: 0,
      y: 0,
      z: 0,
      set(x, y, z) {
        this.x = x;
        this.y = y;
        this.z = z;
      },
    },
    lookAt(x, y, z) {
      this.target = { x, y, z };
    },
  };
}

function fakeWater() {
  const calls = { bind: [], update: 0, clear: 0 };
  return {
    calls,
    bind(plan, theme) {
      calls.bind.push({ level: plan.level, biome: theme.biome });
    },
    update() {
      calls.update += 1;
      return false;
    },
    clear() {
      calls.clear += 1;
    },
    snapshot() {
      return { clusters: 0 };
    },
  };
}

function makeDiorama({ reducedMotion = () => false, tileWater = null, stage = STAGES[0] } = {}) {
  const restore = installCanvasStub();
  const app = { scene: new Scene() };
  const camera = fakeCamera();
  const applied = [];
  const diorama = createMenuDiorama({
    app,
    camera,
    setCamera: (next) => applied.push(next),
    tileWater,
    aspect: () => 16 / 9,
    reducedMotion,
    stage,
  });
  return { restore, app, camera, applied, diorama };
}

test("show builds the stage-1 diorama under the menu theme", () => {
  const { restore, app, diorama } = makeDiorama();
  try {
    assert.equal(diorama.shown, false);
    diorama.show();
    assert.equal(diorama.shown, true);
    const snap = diorama.snapshot();
    assert.equal(snap.shown, true);
    assert.equal(snap.level, 1);
    assert.equal(snap.biome, STAGE_THEMES.menu.biome);
    assert.equal(snap.hour, STAGE_THEMES.menu.hour);
    assert.equal(snap.counts.brick > 0, true);
    assert.equal(snap.counts.eagle, 1);
    assert.equal(snap.eagle.state, "intact");
    assert.equal(app.scene.children.length > 0, true);
  } finally {
    restore();
  }
});

test("update animates scenery and drifts the camera a few degrees", () => {
  const { restore, camera, diorama } = makeDiorama();
  try {
    diorama.show();
    const base = diorama.snapshot().camera;
    const positions = [base.position];
    for (let i = 0; i < 240; i += 1) {
      assert.equal(diorama.update(1 / 60), true);
      positions.push({ ...camera.position });
    }
    const xs = positions.map((p) => p.x);
    const zs = positions.map((p) => p.z);
    assert.equal(Math.max(...xs) - Math.min(...xs) > 0.01, true);
    const angle = MENU_DIARAMA.driftDegrees * Math.PI / 180;
    const t = diorama.snapshot().camera.target;
    const dist = Math.hypot(
      camera.position.x - t.x,
      camera.position.y - t.y,
      camera.position.z - t.z,
    );
    const baseDist = base.distance;
    assert.equal(Math.abs(dist - baseDist) < 0.001, true);
    const azimuth = Math.atan2(camera.position.x - t.x, camera.position.z - t.z);
    const azimuthBase = Math.atan2(base.position.x - t.x, base.position.z - t.z);
    let delta = Math.abs(azimuth - azimuthBase);
    if (delta > Math.PI) delta = 2 * Math.PI - delta;
    assert.equal(delta <= angle + 1e-6, true);
    assert.equal(delta > angle * 0.5, true);
  } finally {
    restore();
  }
});

test("reduced motion holds the camera still while scenery keeps moving", () => {
  const { restore, camera, diorama } = makeDiorama({ reducedMotion: () => true });
  try {
    diorama.show();
    const first = { ...camera.position };
    for (let i = 0; i < 120; i += 1) diorama.update(1 / 60);
    assert.deepEqual({ ...camera.position }, first);
    const snap = diorama.snapshot();
    assert.equal(snap.reducedMotion, true);
    assert.equal(snap.time > 0, true);
  } finally {
    restore();
  }
});

test("hide removes the diorama and returns the scene to its shell", () => {
  const { restore, app, diorama } = makeDiorama();
  try {
    diorama.show();
    const during = app.scene.children.length;
    assert.equal(during > 0, true);
    diorama.hide();
    assert.equal(diorama.shown, false);
    assert.equal(diorama.update(0.016), false);
    assert.deepEqual(diorama.snapshot(), { shown: false });
    assert.equal(app.scene.children.length < during, true);
  } finally {
    restore();
  }
});

test("show after hide rebuilds a fresh diorama", () => {
  const { restore, diorama } = makeDiorama();
  try {
    diorama.show();
    diorama.hide();
    diorama.show();
    const snap = diorama.snapshot();
    assert.equal(snap.shown, true);
    assert.equal(snap.time, 0);
    assert.equal(snap.eagle.state, "intact");
  } finally {
    restore();
  }
});

test("tile water is bound on show and cleared on hide", () => {
  const water = fakeWater();
  const { restore, diorama } = makeDiorama({ tileWater: water });
  try {
    diorama.show();
    assert.equal(water.calls.bind.length, 1);
    assert.equal(water.calls.bind[0].level, 1);
    assert.equal(water.calls.bind[0].biome, STAGE_THEMES.menu.biome);
    diorama.hide();
    assert.equal(water.calls.clear, 1);
  } finally {
    restore();
  }
});

test("update never steps a simulation slice", () => {
  const { restore, diorama } = makeDiorama();
  try {
    diorama.show();
    for (let i = 0; i < 60; i += 1) diorama.update(1 / 30);
    const snap = diorama.snapshot();
    assert.equal(snap.shown, true);
    assert.equal(typeof snap.time, "number");
    assert.equal(snap.eagle.state, "intact");
  } finally {
    restore();
  }
});
