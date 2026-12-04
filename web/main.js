import {
  AmbientLight,
  App,
  BoxGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
} from "@vrpai/sdk";
import { WebGPURenderer } from "@vrpai/sdk/webgpu";
import * as engine from "@vrpai/web-engine";
import { DIRECTIONS, createSlice, stepSlice } from "/slice/game-slice.mjs";
import { GRID, STAGES } from "/slice/stage-layouts.mjs";
import { bindKeyboard, bindPad, createInput } from "./input.mjs";
import { buildStageScene } from "./stage-scene.mjs";
import { SCENERY, frameView, stageLevelFromSearch } from "./stage-plan.mjs";

const hud = document.getElementById("hud");
const report = { state: "boot" };
window.__vrpaiReport = report;

const SLICE_DIRS = new Set(Object.keys(DIRECTIONS));
const FACING = Object.fromEntries(
  Object.entries(DIRECTIONS).map(([name, v]) => [name, { x: v.x, z: v.y }]),
);
const GROUND_TOP = SCENERY.ground.y + SCENERY.ground.thickness / 2;

function say(lines) {
  hud.textContent = lines.join("\n");
}

function makePlayer() {
  const group = new Group();
  const body = new Mesh(
    new BoxGeometry(1.5, 0.7, 1.7),
    new MeshStandardMaterial({ color: 0x5b8c46, roughness: 0.7 }),
  );
  body.position.y = 0.35;
  const turret = new Mesh(
    new BoxGeometry(0.9, 0.4, 0.9),
    new MeshStandardMaterial({ color: 0x446a35, roughness: 0.7 }),
  );
  turret.position.y = 0.85;
  const barrel = new Mesh(
    new BoxGeometry(0.22, 0.22, 1.0),
    new MeshStandardMaterial({ color: 0x2e4624, roughness: 0.6 }),
  );
  barrel.position.set(0, 0.85, 0.85);
  group.add(body, turret, barrel);
  return group;
}

function makeShot() {
  return new Mesh(
    new BoxGeometry(0.35, 0.35, 0.35),
    new MeshStandardMaterial({ color: 0xffc845, emissive: 0x6b4a00, roughness: 0.4 }),
  );
}

async function adapterInfo() {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) return { available: false };
  const info = adapter.info ?? {};
  return {
    available: true,
    vendor: info.vendor ?? "",
    architecture: info.architecture ?? "",
    device: info.device ?? "",
    description: info.description ?? "",
    isFallbackAdapter: info.isFallbackAdapter ?? adapter.isFallbackAdapter ?? null,
  };
}

async function main() {
  const pin = await fetch("/vendor/vrpai-pin.json").then((r) => r.json());
  const canvas = document.getElementById("scene");
  const renderer = new WebGPURenderer({ canvas, engine });
  await renderer.init();

  const app = new App({ renderer });
  const camera = new PerspectiveCamera(SCENERY.frame.fov, 1, SCENERY.frame.near, SCENERY.frame.far);
  app.setCamera(camera);

  const sun = new DirectionalLight(0xfff0dd, 3.2);
  sun.position.set(6, 10, 8);
  sun.target.set(0, 1.5, 0);
  app.scene.add(sun);
  app.scene.add(new AmbientLight(0xaec4e8, 0.9));
  app.scene.add(new HemisphereLight(0x9fb8e8, 0x3a4a3a, 1.0));

  const log = [];
  function note(type, detail) {
    log.push({ t: Math.round(performance.now()), type, ...detail });
    if (log.length > 200) log.splice(0, log.length - 200);
  }

  const input = createInput(note);
  let stage = STAGES[0];
  let stageScene = null;
  let slice = null;
  let view = null;
  let player = null;
  let shotMesh = null;
  let lastFacing = null;
  let targetKey = null;

  function aspect() {
    return canvas.clientWidth / Math.max(1, canvas.clientHeight);
  }

  function applyFrame() {
    view = frameView(stageScene.plan, aspect());
    camera.fov = view.fov;
    camera.aspect = view.aspect;
    camera.near = view.near;
    camera.far = view.far;
    camera.position.set(view.position.x, view.position.y, view.position.z);
    camera.lookAt(view.target.x, view.target.y, view.target.z);
    app.setCamera(camera);
  }

  function loadStage(level) {
    stage = STAGES[level - 1];
    if (stageScene) stageScene.dispose();
    if (shotMesh) {
      app.scene.remove(shotMesh);
      shotMesh = null;
    }
    stageScene = buildStageScene(stage, GRID, app);

    const spawn = stageScene.plan.spawns.find((marker) => marker.kind === "player_spawn");
    if (!spawn) throw new Error(`stage ${level} has no player spawn`);
    const targetTile = stageScene.plan.tiles.find(
      (tile) => tile.kind === "brick" && tile.row === spawn.row && tile.column === spawn.column + 1,
    );
    targetKey = targetTile ? `${targetTile.column},${targetTile.row}` : null;
    slice = createSlice({
      player: { x: spawn.x, y: spawn.z, direction: "right" },
      brick: targetTile
        ? {
            x: targetTile.x - targetTile.size.width / 2,
            y: targetTile.z - targetTile.size.depth / 2,
            w: targetTile.size.width,
            h: targetTile.size.depth,
          }
        : undefined,
      bounds: { x: -40, y: -40, w: 80, h: 80 },
    });

    if (!player) {
      player = makePlayer();
      app.scene.add(player);
    }
    player.position.set(spawn.x, GROUND_TOP, spawn.z);
    player.rotation.y = Math.atan2(FACING.right.x, FACING.right.z);
    lastFacing = "right";
    applyFrame();
  }

  function stageSnapshot() {
    const inside = view
      ? view.projected.every((point) => Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1)
      : false;
    return {
      level: stage.level,
      table: stage.table,
      bounds: { ...stageScene.plan.bounds },
      grid: {
        columns: GRID.columns,
        rows: GRID.rows,
        cellSize: GRID.cellSize,
        origin: { ...GRID.origin },
      },
      counts: { ...stageScene.plan.counts },
      scenery: {
        tiles: stageScene.plan.tiles.length,
        obstacles: stageScene.plan.obstacles.length,
        cover: stageScene.plan.cover.length,
        spawnMarkers: stageScene.plan.spawns.length,
        treeCells: stageScene.plan.cover.length,
        objects: stageScene.objects.length,
      },
      bricks: [...stageScene.bricks.keys()],
      target: targetKey,
      camera: view
        ? {
            position: { ...view.position },
            target: { ...view.target },
            fov: view.fov,
            aspect: view.aspect,
            distance: view.distance,
            coverage: view.coverage,
            frame: { ...view.frame },
          }
        : null,
      visible: view
        ? {
            inside,
            minX: Math.min(...view.projected.map((point) => point.x)),
            maxX: Math.max(...view.projected.map((point) => point.x)),
            minY: Math.min(...view.projected.map((point) => point.y)),
            maxY: Math.max(...view.projected.map((point) => point.y)),
          }
        : null,
    };
  }

  function sliceSnapshot() {
    return {
      time: slice.time,
      player: { ...slice.player },
      shot: slice.shot ? { ...slice.shot } : null,
      brickRemoved: slice.brick.removed,
      counters: { ...slice.counters },
      input: input.state(),
    };
  }

  const level = stageLevelFromSearch(window.location.search);
  loadStage(level);

  window.__vrpaiDrive = {
    press: (d) => input.press(d),
    release: (d) => input.release(d),
    fire: () => input.fire(),
    state: () => input.state(),
    snapshot: sliceSnapshot,
    run(script) {
      if (!Array.isArray(script)) return Promise.reject(new TypeError("script must be a list of segments"));
      for (const segment of script) {
        if (segment.direction != null && !SLICE_DIRS.has(segment.direction)) {
          return Promise.reject(new TypeError(`unknown direction: ${segment.direction}`));
        }
      }
      return input.run(script).then(sliceSnapshot);
    },
  };

  window.__vrpaiStage = {
    levels: STAGES.map((entry) => entry.level),
    current: () => stage.level,
    snapshot: stageSnapshot,
    select(levelNumber) {
      if (!Number.isInteger(levelNumber) || levelNumber < 1 || levelNumber > STAGES.length) {
        return Promise.reject(new RangeError(`unknown stage: ${levelNumber}`));
      }
      loadStage(levelNumber);
      return app.commit().then(stageSnapshot);
    },
    setViewport(width, height) {
      renderer.setSize(width, height);
      applyFrame();
      return app.commit().then(stageSnapshot);
    },
  };

  say(["engine up — committing the stage scenery…"]);
  const result = await app.commit();
  const adapter = await adapterInfo();
  const firstFrame = typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null;

  bindKeyboard(input);
  bindPad(input, document.getElementById("pad"), document.getElementById("fire"));

  let committing = false;
  let wantCommit = false;
  function flush() {
    if (committing) {
      wantCommit = true;
      return;
    }
    committing = true;
    app.commit()
      .catch((err) => note("commit-error", { error: String(err?.message ?? err) }))
      .finally(() => {
        committing = false;
        if (wantCommit) {
          wantCommit = false;
          flush();
        }
      });
  }

  window.addEventListener("resize", () => {
    if (!stageScene) return;
    applyFrame();
    flush();
  });

  const interactive = { armedAtMs: Math.round(performance.now()), firstFrameCounter: null, firstFrameAtMs: null };
  let lastTick = performance.now();
  function tick(now) {
    const dt = Math.min((now - lastTick) / 1000, 0.1);
    lastTick = now;
    if (interactive.firstFrameAtMs === null) {
      interactive.firstFrameCounter = typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null;
      interactive.firstFrameAtMs = Math.round(now);
    }
    let dirty = false;
    if (dt > 0) {
      let events;
      try {
        events = stepSlice(slice, input.action(), dt);
      } catch (err) {
        note("slice-error", { error: String(err?.message ?? err) });
        events = [];
      }
      for (const event of events) {
        note(event.type, { x: event.x, y: event.y, direction: event.direction });
        if (event.type === "brick-removed" && targetKey) {
          const target = stageScene.bricks.get(targetKey);
          if (target) {
            stageScene.remove(target);
            stageScene.bricks.delete(targetKey);
            dirty = true;
          }
        }
      }
      const facing = FACING[slice.player.direction];
      if (player.position.x !== slice.player.x || player.position.z !== slice.player.y) {
        player.position.set(slice.player.x, GROUND_TOP, slice.player.y);
        dirty = true;
      }
      if (lastFacing !== slice.player.direction) {
        player.rotation.y = Math.atan2(facing.x, facing.z);
        lastFacing = slice.player.direction;
        dirty = true;
      }
      if (slice.shot) {
        if (!shotMesh) {
          shotMesh = makeShot();
          app.scene.add(shotMesh);
        }
        shotMesh.position.set(slice.shot.x, GROUND_TOP + 0.55, slice.shot.y);
        dirty = true;
      } else if (shotMesh) {
        app.scene.remove(shotMesh);
        shotMesh = null;
        dirty = true;
      }
    }
    if (dirty) flush();
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  Object.assign(report, {
    state: "ready",
    pinRevision: pin.source.revision,
    packages: pin.packages,
    adapter,
    userAgent: navigator.userAgent,
    commitCommandCount: result?.commandCount ?? null,
    firstFrame,
    interactive,
    interaction: { log },
  });
  Object.defineProperties(report, {
    stage: { enumerable: true, get: stageSnapshot },
    slice: { enumerable: true, get: sliceSnapshot },
    frameNow: {
      enumerable: true,
      get() {
        return typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null;
      },
    },
  });

  const lines = [
    `vrpai pin   ${pin.source.revision.slice(0, 12)}  sdk ${pin.packages["@vrpai/sdk"].version}  engine ${pin.packages["@vrpai/web-engine"].version}`,
    `wasm sha256 ${pin.packages["@vrpai/web-engine"].wasm_sha256.slice(0, 16)}…`,
    `adapter     ${adapter.available ? `${adapter.vendor} ${adapter.architecture} ${adapter.device}`.trim() || "webgpu adapter" : "unavailable"}`,
    `frame       first presented #${firstFrame}  live #…`,
    "",
    "",
    "",
    `input       arrows/WASD drive · Space/Enter fire · touch pad below`,
    `stage api   __vrpaiStage.select(n) · ?stage=n · __vrpaiDrive.run([…])`,
  ];
  function refreshHud() {
    const snap = stageSnapshot();
    lines[4] = `stage       ${snap.level} ${snap.table}  bounds (${snap.bounds.x}, ${snap.bounds.y}, ${snap.bounds.w}, ${snap.bounds.h})  cell ${snap.grid.cellSize}`;
    lines[5] = `scenery     ${snap.scenery.tiles} tiles · ${snap.scenery.obstacles} obstacles · ${snap.scenery.cover} cover · ${snap.scenery.spawnMarkers} spawn markers`;
    lines[6] = `camera      fov ${snap.camera.fov} · distance ${snap.camera.distance.toFixed(1)} · coverage ${snap.camera.coverage.toFixed(2)} · ${snap.visible.inside ? "bounds inside" : "bounds clipped"}`;
    lines[3] = `frame       first presented #${firstFrame}  live #${typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null}`;
    say(lines);
  }
  refreshHud();
  setInterval(refreshHud, 250);
}

main().catch((err) => {
  Object.assign(report, { state: "error", error: String(err?.stack ?? err) });
  hud.innerHTML = `<span class="err">${String(err?.stack ?? err)}</span>`;
});
