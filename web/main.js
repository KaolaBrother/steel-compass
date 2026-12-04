import {
  AmbientLight,
  App,
  BoxGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  SphereGeometry,
  Vector3,
} from "@vrpai/sdk";
import { WebGPURenderer } from "@vrpai/sdk/webgpu";
import * as engine from "@vrpai/web-engine";
import { BONUS_VISUALS, createMissileTarget, createSlice, createTankTarget, fireShot, freezeEnemy, launchHomingMissile, spawnEnemy, stepSlice, DIRECTIONS } from "/slice/game-slice.mjs";
import { ACTIONS, LABELS, SCREENS } from "/slice/screens.mjs";
import { GRID, STAGES } from "/slice/stage-layouts.mjs";
import { createTankModel, facingYaw } from "./tank-models.mjs";
import { bindKeyboard, bindPad, createInput } from "./input.mjs";
import { createBomberPassView, removeSubtree } from "./bomber-pass-view.mjs";
import { createScreens } from "./screens.mjs";
import { buildStageScene } from "./stage-scene.mjs";
import { SCENERY, frameView, stageLevelFromSearch } from "./stage-plan.mjs";

const hud = document.getElementById("hud");
const report = { state: "boot" };
window.__vrpaiReport = report;

let gameInput = null;
let stageSwitch = null;

const screens = createScreens(document.getElementById("screens"), { onAction: handleScreenAction });
window.__vrpaiScreens = screens;

function isPlaying() {
  return screens.state().screen === SCREENS.playing;
}

function handleScreenAction(action) {
  const current = screens.state();
  if (action.type === ACTIONS.start) {
    screens.render({ screen: SCREENS.playing, level: 1, score: 0, lives: 30, enemies: 20 });
    stageSwitch?.(1);
  } else if (action.type === ACTIONS.levelSelect) {
    screens.show({ screen: SCREENS.levelSelect });
  } else if (action.type === ACTIONS.back) {
    screens.show({ screen: SCREENS.menu });
  } else if (action.type === ACTIONS.selectLevel) {
    screens.render({ screen: SCREENS.playing, level: action.level, score: 0, lives: 30, enemies: 20 });
    stageSwitch?.(action.level);
  } else if (action.type === ACTIONS.pause) {
    if (current.screen === SCREENS.playing) {
      screens.show({ screen: SCREENS.paused });
    } else if (current.screen === SCREENS.paused) {
      screens.show({ screen: SCREENS.playing });
    } else {
      screens.render({ screen: SCREENS.playing, level: current.level, score: 0, lives: 30, enemies: 20 });
      stageSwitch?.(current.level);
    }
  } else if (action.type === ACTIONS.resume) {
    screens.show({ screen: SCREENS.playing });
  } else if (action.type === ACTIONS.menu) {
    screens.show({ screen: SCREENS.menu });
  } else if (action.type === ACTIONS.continue) {
    if (current.level >= 10) {
      screens.show({ screen: SCREENS.menu });
    } else {
      screens.show({ screen: SCREENS.playing, level: current.level + 1 });
      stageSwitch?.(current.level + 1);
    }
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
const GROUND_TOP = SCENERY.ground.y + SCENERY.ground.thickness / 2;

function say(lines) {
  hud.textContent = lines.join("\n");
}

function makePlayer() {
  const tank = createTankModel("player");
  return tank.root;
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

function makeBonusSymbol(type, shellMaterial) {
  const color = BONUS_VISUALS[type]?.color ?? 0xffffff;
  const material = new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2, roughness: 0.3 });
  const group = new Group();
  const add = (geometry, x = 0, y = 0, z = 0, rz = 0, mat = material) => {
    const mesh = new Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    if (rz) mesh.rotation.z = rz;
    group.add(mesh);
  };
  switch (type) {
    case "invincibility":
      add(new SphereGeometry(0.3, 16, 12));
      add(new SphereGeometry(0.25, 16, 12), 0, 0, -0.1, 0, shellMaterial);
      break;
    case "eagle-shield":
      add(new BoxGeometry(0.5, 0.1, 0.1), 0, -0.2, 0);
      add(new BoxGeometry(0.3, 0.4, 0.1), -0.2, 0, 0, Math.PI / 6);
      add(new BoxGeometry(0.3, 0.4, 0.1), 0.2, 0, 0, -Math.PI / 6);
      break;
    case "missile-strike":
      add(new CylinderGeometry(0.1, 0.1, 0.5, 12));
      add(new SphereGeometry(0.1, 12, 8), 0, 0.25, 0);
      add(new BoxGeometry(0.2, 0.1, 0.05), 0.1, -0.15, 0);
      add(new BoxGeometry(0.2, 0.1, 0.05), -0.1, -0.15, 0);
      break;
    case "freeze-enemies":
      add(new SphereGeometry(0.05, 10, 8));
      add(new BoxGeometry(0.5, 0.05, 0.05));
      add(new BoxGeometry(0.5, 0.05, 0.05), 0, 0, 0, Math.PI / 3);
      add(new BoxGeometry(0.5, 0.05, 0.05), 0, 0, 0, (2 * Math.PI) / 3);
      break;
    case "extra-life":
      add(new SphereGeometry(0.2, 12, 10), -0.1, 0.1, 0);
      add(new SphereGeometry(0.2, 12, 10), 0.1, 0.1, 0);
      add(new BoxGeometry(0.4, 0.4, 0.1), 0, -0.1, 0, Math.PI / 4);
      break;
    case "air-support":
      add(new BoxGeometry(0.35, 0.08, 0.15), 0, 0.05, 0);
      add(new BoxGeometry(0.1, 0.02, 0.4), 0, 0.1, 0);
      add(new SphereGeometry(0.05, 8, 6), 0, -0.1, 0);
      add(new SphereGeometry(0.05, 8, 6), 0.15, -0.15, 0);
      add(new SphereGeometry(0.05, 8, 6), -0.15, -0.15, 0);
      break;
    default:
      break;
  }
  return group;
}

function makeBonusBox(type) {
  const root = new Group();
  const boxMaterial = new MeshStandardMaterial({ color: 0xcccccc, metalness: 0.7, roughness: 0.2 });
  root.add(new Mesh(new BoxGeometry(1, 1, 1), boxMaterial));
  const symbol = makeBonusSymbol(type, boxMaterial);
  symbol.position.set(0, 0, -0.51);
  root.add(symbol);
  root.add(new PointLight(BONUS_VISUALS[type]?.color ?? 0xffffff, 1.0, 3.0));
  return root;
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
  mesh.position.set(effect.x, effect.altitude ?? GROUND_TOP + 0.55, effect.y);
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

function enemySnapshot(enemy) {
  return {
    id: enemy.id,
    variant: enemy.variant,
    x: enemy.x,
    y: enemy.y,
    direction: { x: enemy.direction.x, y: enemy.direction.y },
    speed: enemy.speed,
    health: enemy.health,
    maxHealth: enemy.maxHealth,
    damage: enemy.damage,
    fireRate: enemy.fireRate,
    fireCooldown: enemy.fireCooldown,
    thinkTime: enemy.thinkTime,
    directionChangeTime: enemy.directionChangeTime,
    frozen: enemy.frozen,
    frozenTimer: enemy.frozenTimer,
    alive: enemy.alive,
    shotCount: enemy.shotCount,
    missileCooldown: enemy.missileCooldown,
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
  gameInput = input;

  let stage = STAGES[0];
  let stageScene = null;
  let slice = null;
  let view = null;
  let player = null;
  let lastFacing = null;
  const shotMeshes = new Map();
  const missileMeshes = new Map();
  const explosionMeshes = new Map();
  const enemyMeshes = new Map();
  const bonusMeshes = new Map();
  const airSupportViews = new Map();

  function aspect() {
    return canvas.width / Math.max(1, canvas.height);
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

  function clearEffects() {
    for (const mesh of shotMeshes.values()) app.scene.remove(mesh);
    shotMeshes.clear();
    for (const parts of missileMeshes.values()) {
      for (const part of parts) app.scene.remove(part.mesh);
    }
    missileMeshes.clear();
    for (const mesh of explosionMeshes.values()) app.scene.remove(mesh);
    explosionMeshes.clear();
    for (const tank of enemyMeshes.values()) tank.dispose();
    enemyMeshes.clear();
    for (const box of bonusMeshes.values()) removeSubtree(app.scene, box);
    bonusMeshes.clear();
    for (const passView of airSupportViews.values()) passView.dispose();
    airSupportViews.clear();
  }

  function loadStage(level) {
    stage = STAGES[level - 1];
    if (stageScene) stageScene.dispose();
    clearEffects();
    stageScene = buildStageScene(stage, GRID, app);

    const spawn = stageScene.plan.spawns.find((marker) => marker.kind === "player_spawn");
    if (!spawn) throw new Error(`stage ${level} has no player spawn`);
    slice = createSlice({
      stage,
      player: { x: spawn.x, y: spawn.z, direction: "right" },
      bounds: { x: GRID.bounds.x, y: GRID.bounds.y, w: GRID.bounds.w, h: GRID.bounds.h },
    });

    if (!player) {
      player = makePlayer();
      app.scene.add(player);
    }
    player.position.set(spawn.x, GROUND_TOP, spawn.z);
    player.rotation.y = facingYaw(FACING.right.x, FACING.right.z);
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
      bricks: [...stageScene.cells.keys()].filter((key) => stageScene.cells.get(key).tile.kind === "brick"),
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
      shots: slice.shots.map((shot) => ({ ...shot })),
      tanks: slice.tanks.map((tank) => ({ ...tank })),
      enemies: slice.enemies.map(enemySnapshot),
      missiles: slice.missiles.map(missileSnapshot),
      effects: slice.effects.map(effectSnapshot),
      bonuses: slice.bonuses.map((bonus) => ({ ...bonus })),
      missileStrike: slice.missileStrike ? { ...slice.missileStrike } : null,
      bomberPasses: slice.bomberPasses.map((entry) => ({ id: entry.id, side: entry.pass.bomber.side })),
      outcome: slice.outcome,
      walls: slice.stage
        ? [...slice.stage.walls.values()].map((wall) => ({
            element: wall.element,
            column: wall.column,
            row: wall.row,
            health: wall.health,
            alive: wall.alive,
          }))
        : null,
      brickRemoved: slice.brick.removed,
      counters: { ...slice.counters },
      input: input.state(),
    };
  }

  const search = window.location.search;
  const initialLevel = stageLevelFromSearch(search);
  loadStage(initialLevel);
  if (new URLSearchParams(search).has("stage") || new URLSearchParams(search).has("level")) {
    screens.render({ screen: SCREENS.playing, level: initialLevel, score: 0, lives: 30, enemies: 20 });
  }

  stageSwitch = (level) => {
    loadStage(level);
    flush();
  };

  window.__vrpaiMissile = {
    createTarget: (options = {}) => createMissileTarget(options),
    launch(options = {}) {
      const missile = launchHomingMissile(slice, options);
      note("missile-launched", { id: missile.id, x: missile.x, y: missile.y, altitude: missile.altitude });
      return missileSnapshot(missile);
    },
    snapshot: () => slice.missiles.map(missileSnapshot),
  };
  window.__vrpaiEnemies = {
    spawn(options = {}) {
      const enemy = spawnEnemy(slice, options);
      note("enemy-spawned", { id: enemy.id, variant: enemy.variant, x: enemy.x, y: enemy.y });
      return enemySnapshot(enemy);
    },
    freeze(id, duration) {
      freezeEnemy(slice, id, duration);
    },
    snapshot: () => slice.enemies.map(enemySnapshot),
  };
  window.__vrpaiShot = {
    createTank: (options = {}) => {
      const tank = createTankTarget(options);
      slice.tanks.push(tank);
      return tank;
    },
    fire(options = {}) {
      const shot = fireShot(slice, options);
      note("shot-fired", { id: shot.id, x: shot.x, y: shot.y, direction: shot.direction, source: shot.faction });
      return { ...shot };
    },
    snapshot: () => slice.shots.map((shot) => ({ ...shot })),
  };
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
      screens.render({ screen: SCREENS.playing, level: levelNumber, score: 0, lives: 30, enemies: 20 });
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

  const gameKeyboard = {
    press: (direction) => {
      if (isPlaying()) input.press(direction);
    },
    release: (direction) => input.release(direction),
    fire: () => {
      if (isPlaying()) input.fire();
    },
    missileStrike: () => {
      if (isPlaying()) input.missileStrike();
    },
    airSupport: () => {
      if (isPlaying()) input.airSupport();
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
    if (stageScene) {
      applyFrame();
    } else {
      camera.aspect = width / height;
    }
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
          enemy: event.enemy,
          variant: event.variant,
          element: event.element,
          column: event.column,
          row: event.row,
          source: event.source,
          x: event.x,
          y: event.y,
          altitude: event.altitude,
          direction: event.direction,
          damage: event.damage,
          health: event.health,
          target: event.target,
          faction: event.faction,
          blocked: event.blocked,
          destroyed: event.destroyed,
          sources: event.sources,
          targetHealth: event.targetHealth,
          cause: event.cause,
        });
        if (event.type === "wall-destroyed") {
          if (stageScene.removeCell(`${event.column},${event.row}`)) dirty = true;
        } else if (event.type === "game-over") {
          screens.show({ screen: SCREENS.gameOver, gameOverMessage: LABELS.eagleDestroyed });
          input.override(null);
          dirty = true;
        }
      }
      const facing = FACING[slice.player.direction];
      if (player.visible !== (slice.player.active !== false)) {
        player.visible = slice.player.active !== false;
        dirty = true;
      }
      if (player.position.x !== slice.player.x || player.position.z !== slice.player.y) {
        player.position.set(slice.player.x, GROUND_TOP, slice.player.y);
        dirty = true;
      }
      if (lastFacing !== slice.player.direction) {
        player.rotation.y = facingYaw(facing.x, facing.z);
        lastFacing = slice.player.direction;
        dirty = true;
      }
      const liveShots = new Set();
      for (const shot of slice.shots) {
        liveShots.add(shot.id);
        let mesh = shotMeshes.get(shot.id);
        if (!mesh) {
          mesh = makeShot();
          shotMeshes.set(shot.id, mesh);
          app.scene.add(mesh);
        }
        mesh.position.set(shot.x, GROUND_TOP + 0.55, shot.y);
        dirty = true;
      }
      for (const [id, mesh] of shotMeshes) {
        if (!liveShots.has(id)) {
          app.scene.remove(mesh);
          shotMeshes.delete(id);
          dirty = true;
        }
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
      const liveEnemies = new Set();
      for (const enemy of slice.enemies) {
        liveEnemies.add(enemy.id);
        let tank = enemyMeshes.get(enemy.id);
        if (!tank) {
          tank = createTankModel(enemy.variant);
          enemyMeshes.set(enemy.id, tank);
          app.scene.add(tank.root);
        }
        tank.root.position.set(enemy.x, GROUND_TOP, enemy.y);
        tank.root.rotation.y = facingYaw(enemy.direction.x, enemy.direction.y);
        tank.setDamage(enemy.health, enemy.maxHealth);
        tank.update(dt);
        dirty = true;
      }
      for (const [id, tank] of enemyMeshes) {
        if (!liveEnemies.has(id)) {
          tank.dispose();
          enemyMeshes.delete(id);
          dirty = true;
        }
      }
      const liveExplosions = new Set();
      for (const effect of slice.effects) {
        if (effect.type !== "missile-explosion" && effect.type !== "enemy-explosion") continue;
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
      const liveBonuses = new Set();
      for (const bonus of slice.bonuses) {
        liveBonuses.add(bonus.id);
        let box = bonusMeshes.get(bonus.id);
        if (!box) {
          box = makeBonusBox(bonus.type);
          bonusMeshes.set(bonus.id, box);
          app.scene.add(box);
        }
        box.position.set(bonus.x, GROUND_TOP + 0.5 + (bonus.bob ?? 0), bonus.y);
        box.rotation.y = bonus.spin ?? 0;
        if (box.visible !== (bonus.visible !== false)) box.visible = bonus.visible !== false;
        dirty = true;
      }
      for (const [id, box] of bonusMeshes) {
        if (!liveBonuses.has(id)) {
          removeSubtree(app.scene, box);
          bonusMeshes.delete(id);
          dirty = true;
        }
      }
      const livePasses = new Set();
      for (const entry of slice.bomberPasses) {
        livePasses.add(entry.id);
        let passView = airSupportViews.get(entry.id);
        if (!passView) {
          passView = createBomberPassView(app.scene);
          airSupportViews.set(entry.id, passView);
        }
        if (passView.sync(entry.pass)) dirty = true;
      }
      for (const [id, passView] of airSupportViews) {
        if (!livePasses.has(id)) {
          passView.dispose();
          airSupportViews.delete(id);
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
    stage: { enumerable: true, get: stageSnapshot },
    slice: { enumerable: true, get: sliceSnapshot },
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
    `frame       first presented #${firstFrame}  live #…`,
    "",
    "",
    "",
    "",
    `input       arrows/WASD drive · Space/Enter fire · M strike · N support · touch pad below`,
    `stage api   __vrpaiStage.select(n) · ?stage=n · __vrpaiDrive.run([…])`,
  ];
  function refreshHud() {
    const snap = stageSnapshot();
    const player = sliceSnapshot();
    lines[3] = `frame       first presented #${firstFrame}  live #${typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null}`;
    lines[4] = `stage       ${snap.level} ${snap.table}  bounds (${snap.bounds.x}, ${snap.bounds.y}, ${snap.bounds.w}, ${snap.bounds.h})  cell ${snap.grid.cellSize}`;
    lines[5] = `scenery     ${snap.scenery.tiles} tiles · ${snap.scenery.obstacles} obstacles · ${snap.scenery.cover} cover · ${snap.scenery.spawnMarkers} spawn markers`;
    lines[6] = `camera      fov ${snap.camera.fov} · distance ${snap.camera.distance.toFixed(1)} · coverage ${snap.camera.coverage.toFixed(2)} · ${snap.visible.inside ? "bounds inside" : "bounds clipped"}`;
    lines[7] = `slice       player (${player.player.x.toFixed(1)}, ${player.player.y.toFixed(1)}) ${player.player.direction}  shots ${player.counters.shotsFired}  missiles ${player.counters.missilesLaunched ?? 0}  walls ${player.counters.wallsRemoved}`;
    say(lines);
  }
  refreshHud();
  setInterval(refreshHud, 250);
}

main().catch((err) => {
  Object.assign(report, { state: "error", error: String(err?.stack ?? err) });
  screens.show({ screen: SCREENS.failure, failure: { detail: String(err?.stack ?? err) } });
  hud.textContent = String(err?.stack ?? err);
});
