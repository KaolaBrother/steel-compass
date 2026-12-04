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
  PlaneGeometry,
} from "@vrpai/sdk";
import { WebGPURenderer } from "@vrpai/sdk/webgpu";
import * as engine from "@vrpai/web-engine";
import { GRID } from "/slice/stage-layouts.mjs";
import {
  GODOT_FALLBACK_BOUNDS,
  createBomberPass,
  isBomberPassComplete,
  normalizeMapBounds,
  stepBomberPass,
} from "/slice/bomber-pass.mjs";
import { createBomberPassView, removeSubtree } from "./bomber-pass-view.mjs";

const hud = document.getElementById("hud");
const report = { state: "boot" };
window.__bomberDemoReport = report;

function makeTankMarker(color) {
  const group = new Group();
  const bodyMaterial = new MeshStandardMaterial({ color, roughness: 0.7 });
  const turretMaterial = new MeshStandardMaterial({ color, roughness: 0.55 });
  const body = new Mesh(new BoxGeometry(1.5, 0.7, 1.7), bodyMaterial);
  body.position.y = 0.35;
  const turret = new Mesh(new BoxGeometry(0.9, 0.4, 0.9), turretMaterial);
  turret.position.y = 0.85;
  const barrel = new Mesh(new BoxGeometry(0.22, 0.22, 1.0), turretMaterial);
  barrel.position.set(0, 0.85, 0.85);
  group.add(body, turret, barrel);
  return { group, bodyMaterial, turretMaterial };
}

function makeBoundsFrame(bounds) {
  const group = new Group();
  const mat = new MeshStandardMaterial({ color: 0xc2b280, roughness: 0.85 });
  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxZ - bounds.minZ;
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  const thickness = 0.3;
  const height = 0.2;

  const north = new Mesh(new BoxGeometry(width + thickness, height, thickness), mat);
  north.position.set(cx, height / 2, bounds.minZ);
  const south = new Mesh(new BoxGeometry(width + thickness, height, thickness), mat);
  south.position.set(cx, height / 2, bounds.maxZ);
  const west = new Mesh(new BoxGeometry(thickness, height, depth + thickness), mat);
  west.position.set(bounds.minX, height / 2, cz);
  const east = new Mesh(new BoxGeometry(thickness, height, depth + thickness), mat);
  east.position.set(bounds.maxX, height / 2, cz);

  group.add(north, south, west, east);
  return group;
}

function defaultTargetsForExtent(bounds) {
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  return [
    { id: "player-in", kind: "player", x: -6, y: 0, z: cz, health: 3, maxHealth: 3, alive: true, color: 0x4ea655 },
    { id: "enemy-in", kind: "enemy", x: 0, y: 0, z: cz, health: 2, maxHealth: 2, alive: true, color: 0xc74b3e },
    { id: "boss-in", kind: "boss", x: 6, y: 0, z: cz, health: 4, maxHealth: 4, alive: true, color: 0xb24cc9 },
    { id: "player-invincible", kind: "player", x: -9, y: 0, z: cz, health: 3, maxHealth: 3, alive: true, invincible: true, color: 0xe6c84f },
    { id: "enemy-safe", kind: "enemy", x: 0, y: 0, z: bounds.maxZ - 2, health: 2, maxHealth: 2, alive: true, color: 0x4988cc },
  ];
}

async function main() {
  const canvas = document.getElementById("scene");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
  canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));

  const renderer = new WebGPURenderer({ canvas, engine });
  await renderer.init();

  const app = new App({ renderer });
  const camera = new PerspectiveCamera(50, canvas.width / Math.max(1, canvas.height), 0.1, 500);
  camera.position.set(0, 32, 34);
  camera.lookAt(0, 2, 0);
  app.setCamera(camera);

  const sun = new DirectionalLight(0xfff0dd, 2.8);
  sun.position.set(10, 20, 12);
  sun.target.set(0, 0, 0);
  app.scene.add(sun);
  app.scene.add(new AmbientLight(0xaec4e8, 0.65));
  app.scene.add(new HemisphereLight(0x9fb8e8, 0x3a4a3a, 0.7));

  const ground = new Mesh(
    new PlaneGeometry(60, 60),
    new MeshStandardMaterial({ color: 0x2a3d2f, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  app.scene.add(ground);

  const passView = createBomberPassView(app.scene);
  let frameMesh = null;
  let pass = null;
  let targets = [];
  const targetMeshes = new Map();
  let events = [];
  let trajectorySamples = [];
  let liveRunning = false;
  let committing = false;
  let wantCommit = false;

  function flush() {
    if (committing) {
      wantCommit = true;
      return Promise.resolve();
    }
    committing = true;
    return app
      .commit()
      .catch((err) => {
        report.commitError = String(err?.message ?? err);
      })
      .finally(() => {
        committing = false;
        if (wantCommit) {
          wantCommit = false;
          flush();
        }
      });
  }

  function clearTargetMeshes() {
    for (const entry of targetMeshes.values()) {
      removeSubtree(app.scene, entry.group);
    }
    targetMeshes.clear();
  }

  function syncTargets() {
    let dirty = false;
    for (const target of targets) {
      const entry = targetMeshes.get(target.id);
      if (!entry) continue;
      if (!target.alive) {
        removeSubtree(app.scene, entry.group);
        targetMeshes.delete(target.id);
        dirty = true;
      } else if (target.health < target.maxHealth && !entry.damaged) {
        entry.bodyMaterial.color = 0x885533;
        entry.damaged = true;
        dirty = true;
      }
    }
    return dirty;
  }

  function snapshot() {
    return {
      time: pass ? Number(pass.time.toFixed(4)) : 0,
      complete: pass ? isBomberPassComplete(pass) : false,
      bounds: pass ? { ...pass.bounds } : null,
      bomber: pass
        ? {
            active: pass.bomber.active,
            side: pass.bomber.side,
            position: { ...pass.bomber.position },
            direction: { ...pass.bomber.direction },
            bombingActive: pass.bomber.bombingActive,
          }
        : null,
      activeCounts: {
        bombs: pass ? pass.bombs.length : 0,
        explosions: pass ? pass.explosions.length : 0,
        scene: passView.counts(),
      },
      counters: pass ? { ...pass.counters } : null,
      targets: targets.map((t) => ({
        id: t.id,
        kind: t.kind,
        x: t.x,
        z: t.z,
        health: t.health,
        maxHealth: t.maxHealth,
        alive: t.alive,
        invincible: Boolean(t.invincible),
      })),
      eventsCount: events.length,
      events,
      trajectorySamples,
    };
  }

  function updateHud() {
    if (!pass) return;
    const s = snapshot();
    const lines = [
      `bomber pass   t=${s.time.toFixed(2)}s  complete=${s.complete}  extent=[${s.bounds.minX}..${s.bounds.maxX}]x[${s.bounds.minZ}..${s.bounds.maxZ}]`,
      `bomber        active=${s.bomber.active}  pos=(${s.bomber.position.x.toFixed(2)}, ${s.bomber.position.y.toFixed(2)}, ${s.bomber.position.z.toFixed(2)})  bombing=${s.bomber.bombingActive}`,
      `ordnance      dropped=${s.counters.bombsDropped}  exploded=${s.counters.bombsExploded}  cleaned=${s.counters.explosionsCleaned}  peakActive=${s.counters.peakActiveBombs}`,
      `scene nodes   bomber=${s.activeCounts.scene.bomber}  bombs=${s.activeCounts.scene.bombs}  explosions=${s.activeCounts.scene.explosions}`,
      `targets       ${s.targets.map((t) => `${t.id}:${t.health}/${t.maxHealth}${t.alive ? "" : "(dead)"}`).join("  ")}`,
    ];
    hud.textContent = lines.join("\n");
  }

  async function launch(options = {}) {
    liveRunning = false;
    passView.dispose();
    clearTargetMeshes();
    if (frameMesh) {
      removeSubtree(app.scene, frameMesh);
      frameMesh = null;
    }

    const bounds = normalizeMapBounds(options.bounds ?? GRID.bounds);
    frameMesh = makeBoundsFrame(bounds);
    app.scene.add(frameMesh);

    const suppliedTargets = options.targets ?? defaultTargetsForExtent(bounds);
    targets = suppliedTargets.map((t) => ({
      ...t,
      y: t.y ?? 0,
      maxHealth: t.maxHealth ?? t.health,
      alive: t.alive !== false,
    }));
    for (const target of targets) {
      const marker = makeTankMarker(target.color ?? 0x88aa88);
      marker.group.position.set(target.x, target.y, target.z);
      app.scene.add(marker.group);
      targetMeshes.set(target.id, { ...marker, damaged: false });
    }

    pass = createBomberPass({
      bounds,
      side: options.side ?? "left",
      laneFraction: options.laneFraction ?? 0.5,
      seed: options.seed ?? 42,
      startPosition: options.startPosition,
      direction: options.direction,
    });
    events = [];
    trajectorySamples = [
      {
        t: 0,
        bomber: { ...pass.bomber.position },
        bombingActive: pass.bomber.bombingActive,
        bombs: 0,
        explosions: 0,
      },
    ];
    passView.sync(pass);
    updateHud();
    await flush();
    if (options.autoStep !== false) {
      liveRunning = true;
    }
    return snapshot();
  }

  async function stepFixed(dt, steps = 1) {
    liveRunning = false;
    for (let i = 0; i < steps; i += 1) {
      const stepEvents = stepBomberPass(pass, dt, targets);
      events.push(...stepEvents);
      if (i === steps - 1 || stepEvents.length > 0) {
        trajectorySamples.push({
          t: Number(pass.time.toFixed(4)),
          bomber: { ...pass.bomber.position },
          bomberActive: pass.bomber.active,
          bombingActive: pass.bomber.bombingActive,
          bombs: pass.bombs.length,
          explosions: pass.explosions.length,
        });
      }
    }
    const dirtyView = passView.sync(pass);
    const dirtyTargets = syncTargets();
    updateHud();
    if (dirtyView || dirtyTargets) {
      await flush();
    }
    return snapshot();
  }

  let lastTick = performance.now();
  function tick(now) {
    const dt = Math.min((now - lastTick) / 1000, 0.05);
    lastTick = now;
    if (liveRunning && pass && !isBomberPassComplete(pass) && dt > 0) {
      const stepEvents = stepBomberPass(pass, dt, targets);
      events.push(...stepEvents);
      if (stepEvents.length > 0) {
        trajectorySamples.push({
          t: Number(pass.time.toFixed(4)),
          bomber: { ...pass.bomber.position },
          bomberActive: pass.bomber.active,
          bombingActive: pass.bomber.bombingActive,
          bombs: pass.bombs.length,
          explosions: pass.explosions.length,
        });
      }
      const dirtyView = passView.sync(pass);
      const dirtyTargets = syncTargets();
      if (dirtyView || dirtyTargets) flush();
      updateHud();
      if (isBomberPassComplete(pass)) {
        liveRunning = false;
      }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  document.getElementById("launch-stage").addEventListener("click", () => {
    launch({ bounds: GRID.bounds, side: "left", laneFraction: 0.5, seed: 42 });
  });
  document.getElementById("launch-godot").addEventListener("click", () => {
    launch({ bounds: GODOT_FALLBACK_BOUNDS, side: "left", laneFraction: 0.5, seed: 42 });
  });

  window.__bomberDemo = {
    launch,
    stepFixed,
    snapshot,
    GRID_BOUNDS: GRID.bounds,
    GODOT_FALLBACK_BOUNDS,
  };

  const params = new URLSearchParams(window.location.search);
  const auto = params.get("auto") !== "0";
  const useGodotExtent = params.get("extent") === "godot";
  await launch({
    bounds: useGodotExtent ? GODOT_FALLBACK_BOUNDS : GRID.bounds,
    side: params.get("side") ?? "left",
    laneFraction: params.has("lane") ? Number(params.get("lane")) : 0.5,
    seed: params.has("seed") ? Number(params.get("seed")) : 42,
    autoStep: auto,
  });

  Object.assign(report, {
    state: "ready",
    firstFrame: typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null,
  });
  Object.defineProperty(report, "snapshot", {
    enumerable: true,
    get: snapshot,
  });
}

main().catch((err) => {
  Object.assign(report, { state: "error", error: String(err?.stack ?? err) });
  hud.textContent = String(err?.stack ?? err);
});
