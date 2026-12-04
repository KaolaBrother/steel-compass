import {
  AmbientLight,
  App,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  SphereGeometry,
  Vector3,
} from "@vrpai/sdk";
import { WebGPURenderer } from "@vrpai/sdk/webgpu";
import * as engine from "@vrpai/web-engine";
import { createMissileTarget, createSlice, launchHomingMissile, stepSlice, DIRECTIONS } from "/slice/game-slice.mjs";
import { ACTIONS, SCREENS } from "/slice/screens.mjs";
import { bindKeyboard, bindPad, createInput } from "./input.mjs";
import { createScreens } from "./screens.mjs";

const hud = document.getElementById("hud");
const report = { state: "boot" };
window.__vrpaiReport = report;

let gameInput = null;

const screens = createScreens(document.getElementById("screens"), { onAction: handleScreenAction });
window.__vrpaiScreens = screens;

function isPlaying() {
  return screens.state().screen === SCREENS.playing;
}

function handleScreenAction(action) {
  const current = screens.state();
  if (action.type === ACTIONS.start) {
    screens.render({ screen: SCREENS.playing, level: 1, score: 0, lives: 30, enemies: 20 });
  } else if (action.type === ACTIONS.levelSelect) {
    screens.show({ screen: SCREENS.levelSelect });
  } else if (action.type === ACTIONS.back) {
    screens.show({ screen: SCREENS.menu });
  } else if (action.type === ACTIONS.selectLevel) {
    screens.render({ screen: SCREENS.playing, level: action.level, score: 0, lives: 30, enemies: 20 });
  } else if (action.type === ACTIONS.pause) {
    if (current.screen === SCREENS.playing) {
      screens.show({ screen: SCREENS.paused });
    } else if (current.screen === SCREENS.paused) {
      screens.show({ screen: SCREENS.playing });
    } else {
      screens.render({ screen: SCREENS.playing, level: current.level, score: 0, lives: 30, enemies: 20 });
    }
  } else if (action.type === ACTIONS.resume) {
    screens.show({ screen: SCREENS.playing });
  } else if (action.type === ACTIONS.menu) {
    screens.show({ screen: SCREENS.menu });
  } else if (action.type === ACTIONS.continue) {
    screens.show(current.level >= 10 ? { screen: SCREENS.menu } : { screen: SCREENS.playing, level: current.level + 1 });
  }
  if (screens.state().screen !== SCREENS.playing) {
    gameInput?.override(null);
  }
}

const SLICE_DIRS = new Set(Object.keys(DIRECTIONS));
const FACING = Object.fromEntries(
  Object.entries(DIRECTIONS).map(([name, v]) => [name, { x: v.x, z: v.y }]),
);
const MISSILE_FORWARD = Object.freeze({ x: 0, y: 1, z: 0 });

function say(lines) {
  hud.textContent = lines.join("\n");
}

function makeBrickTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  g.fillStyle = "#93331f";
  g.fillRect(0, 0, 128, 64);
  for (let i = 0; i < 320; i += 1) {
    const x = (i * 53 + 11) % 128;
    const y = (i * 97 + 7) % 64;
    g.fillStyle = i % 3 === 0 ? "#7d2a1b" : "#a03d26";
    g.globalAlpha = 0.28 + ((i * 13) % 10) / 40;
    g.fillRect(x, y, 3 + (i % 4), 2);
  }
  g.globalAlpha = 1;
  g.strokeStyle = "#cbbfa8";
  g.lineWidth = 6;
  g.strokeRect(0, 0, 128, 64);
  g.strokeStyle = "#c05a40";
  g.lineWidth = 2;
  g.strokeRect(5, 5, 118, 54);
  g.fillStyle = "rgba(255,255,255,0.10)";
  g.fillRect(6, 6, 116, 8);
  g.fillStyle = "rgba(0,0,0,0.18)";
  g.fillRect(6, 50, 116, 8);
  return new CanvasTexture(canvas);
}

function makeWall(z) {
  const texture = makeBrickTexture();
  const variants = [0xffffff, 0xf2d8cc, 0xe8c2b2].map(
    (color) => new MeshStandardMaterial({ color, map: texture, roughness: 0.9 }),
  );
  const geometry = new BoxGeometry(2, 1, 1);
  const wall = [];
  const rows = 4;
  const cols = 6;
  for (let row = 0; row < rows; row += 1) {
    const offset = row % 2 === 0 ? 0 : 1;
    for (let col = -1; col < cols; col += 1) {
      const brick = new Mesh(geometry, variants[(row + col + 10) % variants.length]);
      brick.position.set((col + offset) * 2 - (cols - 1), row + 0.5, z);
      wall.push(brick);
    }
  }
  return wall;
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

function makeBrickTarget(brick, texture) {
  const mesh = new Mesh(
    new BoxGeometry(brick.w, 1, brick.h),
    new MeshStandardMaterial({ color: 0xffffff, map: texture, roughness: 0.9 }),
  );
  mesh.position.set(brick.x + brick.w / 2, 0.5, brick.y + brick.h / 2);
  return mesh;
}

function makeShot() {
  return new Mesh(
    new BoxGeometry(0.35, 0.35, 0.35),
    new MeshStandardMaterial({ color: 0xffc845, emissive: 0x6b4a00, roughness: 0.4 }),
  );
}

function makeMissile() {
  const bodyMaterial = new MeshStandardMaterial({ color: 0xb30000, roughness: 0.45, metalness: 0.25 });
  const headMaterial = new MeshStandardMaterial({ color: 0xc8c8c8, roughness: 0.28, metalness: 0.65 });
  const flameMaterial = new MeshStandardMaterial({ color: 0xff7800, emissive: 0xff3d00, emissiveIntensity: 3, roughness: 0.25 });
  const parts = [];
  const add = (geometry, material, x, y, z) => {
    const mesh = new Mesh(geometry, material);
    parts.push({ mesh, offset: new Vector3(x, y, z) });
  };
  add(new CylinderGeometry(0.15, 0.15, 0.8, 16), bodyMaterial, 0, 0, 0);
  add(new SphereGeometry(0.15, 16, 8), headMaterial, 0, 0.4, 0);
  add(new BoxGeometry(0.05, 0.3, 0.3), bodyMaterial, 0.2, -0.3, 0);
  add(new BoxGeometry(0.05, 0.3, 0.3), bodyMaterial, -0.2, -0.3, 0);
  add(new BoxGeometry(0.3, 0.3, 0.05), bodyMaterial, 0, -0.3, 0.2);
  add(new BoxGeometry(0.3, 0.3, 0.05), bodyMaterial, 0, -0.3, -0.2);
  add(new CylinderGeometry(0.1, 0.1, 0.5, 12), flameMaterial, 0, -0.6, 0);
  return parts;
}

function makeExplosion() {
  return new Mesh(
    new SphereGeometry(0.5, 18, 10),
    new MeshStandardMaterial({ color: 0xff5a00, emissive: 0xff2600, emissiveIntensity: 4, transparent: true, opacity: 0.9, roughness: 0.3 }),
  );
}

function poseMissile(parts, missile) {
  const length = Math.hypot(missile.dx, missile.dAltitude, missile.dy);
  const direction = length > 0
    ? { x: missile.dx / length, y: missile.dAltitude / length, z: missile.dy / length }
    : MISSILE_FORWARD;
  for (const part of parts) {
    part.mesh.quaternion.setFromUnitVectors(MISSILE_FORWARD, direction);
    const offset = part.offset.clone().applyQuaternion(part.mesh.quaternion);
    part.mesh.position.set(missile.x + offset.x, missile.altitude + offset.y, missile.y + offset.z);
  }
}

function poseExplosion(mesh, effect) {
  mesh.position.set(effect.x, effect.altitude, effect.y);
  const grow = Math.min(1, effect.age / 0.3);
  const shrink = Math.min(1, Math.max(0, (effect.age - 0.3) / 0.3));
  mesh.scale.setScalar((1 + grow) * (1 - shrink * 0.9));
  if (mesh.material) mesh.material.opacity = Math.max(0, 0.9 * (1 - effect.age / effect.lifetime));
}

function targetSnapshot(target) {
  if (!target) return null;
  return {
    x: target.x,
    y: target.y,
    altitude: target.altitude ?? 0,
    width: target.width,
    depth: target.depth,
    height: target.height,
    health: target.health ?? null,
    active: target.active !== false,
  };
}

function missileSnapshot(missile) {
  return {
    id: missile.id,
    x: missile.x,
    y: missile.y,
    altitude: missile.altitude,
    direction: { x: missile.dx, y: missile.dy, altitude: missile.dAltitude },
    speed: missile.speed,
    damage: missile.damage,
    lifetime: missile.lifetime,
    phase: missile.phase,
    target: targetSnapshot(missile.target),
  };
}

function effectSnapshot(effect) {
  return {
    id: effect.id,
    type: effect.type,
    missile: effect.missile,
    cause: effect.cause,
    x: effect.x,
    y: effect.y,
    altitude: effect.altitude,
    age: effect.age,
    lifetime: effect.lifetime,
  };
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
  const camera = new PerspectiveCamera(50, canvas.clientWidth / Math.max(1, canvas.clientHeight), 0.1, 500);
  camera.position.set(0, 30, 28);
  camera.lookAt(0, 0, -2);
  app.setCamera(camera);

  const sun = new DirectionalLight(0xfff0dd, 2.8);
  sun.position.set(6, 10, 8);
  sun.target.set(0, 1.5, 0);
  app.scene.add(sun);
  app.scene.add(new AmbientLight(0xaec4e8, 0.6));
  app.scene.add(new HemisphereLight(0x9fb8e8, 0x3a4a3a, 0.7));

  const ground = new Mesh(
    new PlaneGeometry(40, 40),
    new MeshStandardMaterial({ color: 0x2e4433, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  app.scene.add(ground);

  for (const brick of makeWall(-8)) app.scene.add(brick);

  const slice = createSlice({
    player: { x: 0, y: 0, direction: "right" },
    brick: { x: 6, y: -1, w: 2, h: 2 },
    bounds: { x: -20, y: -20, w: 40, h: 40 },
  });

  const player = makePlayer();
  player.position.set(slice.player.x, 0, slice.player.y);
  app.scene.add(player);

  const brickTarget = makeBrickTarget(slice.brick, makeBrickTexture());
  app.scene.add(brickTarget);

  const log = [];
  function note(type, detail) {
    log.push({ t: Math.round(performance.now()), type, ...detail });
    if (log.length > 200) log.splice(0, log.length - 200);
  }

  const input = createInput(note);
  gameInput = input;
  function snapshot() {
    return {
      time: slice.time,
      player: { ...slice.player },
      shot: slice.shot ? { ...slice.shot } : null,
      missiles: slice.missiles.map(missileSnapshot),
      effects: slice.effects.map(effectSnapshot),
      brickRemoved: slice.brick.removed,
      counters: { ...slice.counters },
      input: input.state(),
    };
  }
  window.__vrpaiMissile = {
    createTarget: (options = {}) => createMissileTarget(options),
    launch(options = {}) {
      const missile = launchHomingMissile(slice, options);
      note("missile-launched", { id: missile.id, x: missile.x, y: missile.y, altitude: missile.altitude });
      return missileSnapshot(missile);
    },
    snapshot: () => slice.missiles.map(missileSnapshot),
  };
  window.__vrpaiDrive = {
    press: (d) => input.press(d),
    release: (d) => input.release(d),
    fire: () => input.fire(),
    state: () => input.state(),
    snapshot,
    run(script) {
      if (!Array.isArray(script)) return Promise.reject(new TypeError("script must be a list of segments"));
      for (const segment of script) {
        if (segment.direction != null && !SLICE_DIRS.has(segment.direction)) {
          return Promise.reject(new TypeError(`unknown direction: ${segment.direction}`));
        }
      }
      return input.run(script).then(snapshot);
    },
  };

  say(["engine up — committing the slice scene…"]);
  const result = await app.commit();
  const adapter = await adapterInfo();
  const firstFrame = typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null;

  const gameKeyboard = {
    press: (direction) => {
      if (isPlaying()) input.press(direction);
    },
    release: (direction) => input.release(direction),
    fire: () => {
      if (isPlaying()) input.fire();
    },
    override: (direction) => input.override(direction),
  };
  bindKeyboard(gameKeyboard, window, isPlaying);
  bindPad(gameKeyboard, document.getElementById("pad"), document.getElementById("fire"));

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

  const maxPixelRatio = 2;
  function applyViewport() {
    const ratio = Math.min(window.devicePixelRatio || 1, maxPixelRatio);
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    renderer.setSize(width, height);
    camera.aspect = width / height;
    flush();
  }
  let viewportScheduled = false;
  function scheduleViewport() {
    if (viewportScheduled) {
      return;
    }
    viewportScheduled = true;
    requestAnimationFrame(() => {
      viewportScheduled = false;
      applyViewport();
    });
  }
  applyViewport();
  window.addEventListener("resize", scheduleViewport);
  window.addEventListener("orientationchange", scheduleViewport);

  let shotMesh = null;
  const missileMeshes = new Map();
  const explosionMeshes = new Map();
  let lastFacing = null;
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
    if (dt > 0 && isPlaying()) {
      let events;
      try {
        events = stepSlice(slice, input.action(), dt);
      } catch (err) {
        note("slice-error", { error: String(err?.message ?? err) });
        events = [];
      }
      for (const event of events) {
        note(event.type, {
          id: event.id,
          x: event.x,
          y: event.y,
          altitude: event.altitude,
          direction: event.direction,
          damage: event.damage,
          targetHealth: event.targetHealth,
          cause: event.cause,
        });
        if (event.type === "brick-removed" && brickTarget.parent) {
          app.scene.remove(brickTarget);
          dirty = true;
        }
      }
      const facing = FACING[slice.player.direction];
      const yaw = Math.atan2(facing.x, facing.z);
      if (player.position.x !== slice.player.x || player.position.z !== slice.player.y) {
        player.position.set(slice.player.x, 0, slice.player.y);
        dirty = true;
      }
      if (lastFacing !== slice.player.direction) {
        player.rotation.y = yaw;
        lastFacing = slice.player.direction;
        dirty = true;
      }
      if (slice.shot) {
        if (!shotMesh) {
          shotMesh = makeShot();
          app.scene.add(shotMesh);
        }
        shotMesh.position.set(slice.shot.x, 0.55, slice.shot.y);
        dirty = true;
      } else if (shotMesh) {
        app.scene.remove(shotMesh);
        shotMesh = null;
        dirty = true;
      }
      const liveMissiles = new Set();
      for (const missile of slice.missiles) {
        liveMissiles.add(missile.id);
        let missileParts = missileMeshes.get(missile.id);
        if (!missileParts) {
          missileParts = makeMissile();
          missileMeshes.set(missile.id, missileParts);
          for (const part of missileParts) app.scene.add(part.mesh);
        }
        poseMissile(missileParts, missile);
        dirty = true;
      }
      for (const [id, parts] of missileMeshes) {
        if (!liveMissiles.has(id)) {
          for (const part of parts) app.scene.remove(part.mesh);
          missileMeshes.delete(id);
          dirty = true;
        }
      }
      const liveExplosions = new Set();
      for (const effect of slice.effects) {
        if (effect.type !== "missile-explosion") continue;
        liveExplosions.add(effect.id);
        let explosionMesh = explosionMeshes.get(effect.id);
        if (!explosionMesh) {
          explosionMesh = makeExplosion();
          explosionMeshes.set(effect.id, explosionMesh);
          app.scene.add(explosionMesh);
        }
        poseExplosion(explosionMesh, effect);
        dirty = true;
      }
      for (const [id, mesh] of explosionMeshes) {
        if (!liveExplosions.has(id)) {
          app.scene.remove(mesh);
          explosionMeshes.delete(id);
          dirty = true;
        }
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
    slice: { enumerable: true, get: snapshot },
    screens: { enumerable: true, get: () => screens.snapshot() },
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
    `browser     ${navigator.userAgent}`,
    `frame       first presented #${firstFrame}  live #…`,
    `slice       player (${slice.player.x.toFixed(1)}, ${slice.player.y.toFixed(1)}) ${slice.player.direction}  shots 0  bricks 0`,
    `input       arrows/WASD drive · Space/Enter fire · touch pad below`,
    `drive       __vrpaiDrive.run([{for,direction,fire}…])`,
  ];
  say(lines);
  setInterval(() => {
    lines[4] = `frame       first presented #${firstFrame}  live #${typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null}`;
    lines[5] = `slice       player (${slice.player.x.toFixed(1)}, ${slice.player.y.toFixed(1)}) ${slice.player.direction}  shots ${slice.counters.shotsFired}  missiles ${slice.counters.missilesLaunched}  bricks ${slice.counters.bricksRemoved}  brick ${slice.brick.removed ? "removed" : "standing"}`;
    say(lines);
  }, 250);
}

main().catch((err) => {
  Object.assign(report, { state: "error", error: String(err?.stack ?? err) });
  screens.show({ screen: SCREENS.failure, failure: { detail: String(err?.stack ?? err) } });
  hud.textContent = String(err?.stack ?? err);
});
