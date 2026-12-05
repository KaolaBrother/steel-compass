import {
  App,
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  SphereGeometry,
  Vector3,
} from "@vrpai/sdk";
import { WebGPURenderer } from "@vrpai/sdk/webgpu";
import * as engine from "@vrpai/web-engine";
import { createCampaign } from "/slice/campaign.mjs";
import { BONUS_VISUALS, createMissileTarget, createTankTarget, fireShot, freezeEnemy, launchHomingMissile, spawnEnemy, DIRECTIONS } from "/slice/game-slice.mjs";
import { ACTIONS, LABELS, SCREENS } from "/slice/screens.mjs";
import { GRID, STAGES } from "/slice/stage-layouts.mjs";
import { createTankModel, facingYaw } from "./tank-models.mjs";
import { bindGamepad, bindKeyboard, bindPad, createInput } from "./input.mjs";
import { createBomberPassView, removeSubtree } from "./bomber-pass-view.mjs";
import { createScreens, TOGGLE_SOUND_ACTION } from "./screens.mjs";
import { createAudio } from "./audio.mjs";
import { flatCardGeometry } from "./fx-cards.mjs";
import { buildStageScene } from "./stage-scene.mjs";
import { SCENERY, frameView, stageLevelFromSearch } from "./stage-plan.mjs";
import { applyBattlefieldLighting, readEngineLightingState } from "./lighting.mjs";
import { createCameraFeedback } from "./camera-feedback.mjs";
import { createPickupFx } from "./pickup-fx.mjs";

const hud = document.getElementById("hud");
const report = { state: "boot" };
window.__vrpaiReport = report;

const campaign = createCampaign();
window.__vrpaiCampaign = campaign;

const audio = createAudio();
window.__vrpaiAudio = audio;

let reflect = () => {};

const screens = createScreens(document.getElementById("screens"), { onAction: handleScreenAction });
window.__vrpaiScreens = screens;

function syncSoundButton() {
  const button = screens.control("hud-mute");
  if (button) button.textContent = audio.muted ? LABELS.soundMuted : LABELS.sound;
}

function isPlaying() {
  return campaign.state.screen === SCREENS.playing;
}

function handleScreenAction(action) {
  if (action.type === TOGGLE_SOUND_ACTION) {
    audio.setMuted(!audio.muted);
    syncSoundButton();
    return;
  }
  campaign.action(action);
  reflect();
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

function setSubtreeVisible(node, visible) {
  let changed = false;
  if (node._type !== "Group" && node.visible !== visible) {
    node.visible = visible;
    changed = true;
  }
  if (node.children) {
    for (const child of node.children) {
      if (setSubtreeVisible(child, visible)) changed = true;
    }
  }
  return changed;
}

function makePlayer() {
  return createTankModel("player");
}



const sharedGeometries = new Map();
const sharedMaterials = new Map();
const scratchOffset = new Vector3();

function cachedGeometry(key, create) {
  let geometry = sharedGeometries.get(key);
  if (!geometry) {
    geometry = create();
    sharedGeometries.set(key, geometry);
  }
  return geometry;
}

function cachedMaterial(key, create) {
  let material = sharedMaterials.get(key);
  if (!material) {
    material = create();
    sharedMaterials.set(key, material);
  }
  return material;
}

function makeShot() {
  return new Mesh(
    cachedGeometry("shot:box", () => new BoxGeometry(0.35, 0.35, 0.35)),
    cachedMaterial("shot:mat", () => new MeshStandardMaterial({ color: 0xffc845, emissive: 0x6b4a00, roughness: 0.4 })),
  );
}

function makeMissile() {
  const bodyMaterial = cachedMaterial("missile:body", () => new MeshStandardMaterial({ color: 0xb30000, roughness: 0.45, metalness: 0.25 }));
  const headMaterial = cachedMaterial("missile:head", () => new MeshStandardMaterial({ color: 0xc8c8c8, roughness: 0.28, metalness: 0.65 }));
  const flameMaterial = cachedMaterial("missile:flame", () => new MeshStandardMaterial({ color: 0xff7800, emissive: 0xff3d00, emissiveIntensity: 3, roughness: 0.25 }));
  const finX = cachedGeometry("missile:finX", () => new BoxGeometry(0.05, 0.3, 0.3));
  const finZ = cachedGeometry("missile:finZ", () => new BoxGeometry(0.3, 0.3, 0.05));
  const parts = [];
  const add = (geometry, material, x, y, z) => {
    const mesh = new Mesh(geometry, material);
    parts.push({ mesh, offset: new Vector3(x, y, z) });
  };
  add(cachedGeometry("missile:cyl", () => new CylinderGeometry(0.15, 0.15, 0.8, 16)), bodyMaterial, 0, 0, 0);
  add(cachedGeometry("missile:head", () => new SphereGeometry(0.15, 16, 8)), headMaterial, 0, 0.4, 0);
  add(finX, bodyMaterial, 0.2, -0.3, 0);
  add(finX, bodyMaterial, -0.2, -0.3, 0);
  add(finZ, bodyMaterial, 0, -0.3, 0.2);
  add(finZ, bodyMaterial, 0, -0.3, -0.2);
  add(cachedGeometry("missile:flame", () => new CylinderGeometry(0.1, 0.1, 0.5, 12)), flameMaterial, 0, -0.6, 0);
  return parts;
}

function makeBonusSymbol(type, shellMaterial) {
  const color = BONUS_VISUALS[type]?.color ?? 0xffffff;
  const material = cachedMaterial(`bonus:sym:${type}`, () => new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2.2, roughness: 0.25 }));
  const group = new Group();
  const add = (geometry, x = 0, y = 0, z = 0, rz = 0, mat = material) => {
    const mesh = new Mesh(geometry, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.position.set(x, y, z);
    if (rz) mesh.rotation.z = rz;
    group.add(mesh);
  };
  switch (type) {
    case "invincibility":
      add(cachedGeometry("bonus:inv:outer", () => new SphereGeometry(0.3, 16, 12)));
      add(cachedGeometry("bonus:inv:inner", () => new SphereGeometry(0.25, 16, 12)), 0, 0, -0.1, 0, shellMaterial);
      break;
    case "eagle-shield": {
      const wing = cachedGeometry("bonus:shield:wing", () => new BoxGeometry(0.3, 0.4, 0.1));
      add(cachedGeometry("bonus:shield:base", () => new BoxGeometry(0.5, 0.1, 0.1)), 0, -0.2, 0);
      add(wing, -0.2, 0, 0, Math.PI / 6);
      add(wing, 0.2, 0, 0, -Math.PI / 6);
      break;
    }
    case "missile-strike": {
      const fin = cachedGeometry("bonus:strike:fin", () => new BoxGeometry(0.2, 0.1, 0.05));
      add(cachedGeometry("bonus:strike:body", () => new CylinderGeometry(0.1, 0.1, 0.5, 12)));
      add(cachedGeometry("bonus:strike:head", () => new SphereGeometry(0.1, 12, 8)), 0, 0.25, 0);
      add(fin, 0.1, -0.15, 0);
      add(fin, -0.1, -0.15, 0);
      break;
    }
    case "freeze-enemies": {
      const bar = cachedGeometry("bonus:freeze:bar", () => new BoxGeometry(0.5, 0.05, 0.05));
      add(cachedGeometry("bonus:freeze:core", () => new SphereGeometry(0.05, 10, 8)));
      add(bar);
      add(bar, 0, 0, 0, Math.PI / 3);
      add(bar, 0, 0, 0, (2 * Math.PI) / 3);
      break;
    }
    case "extra-life": {
      const lobe = cachedGeometry("bonus:life:lobe", () => new SphereGeometry(0.2, 12, 10));
      add(lobe, -0.1, 0.1, 0);
      add(lobe, 0.1, 0.1, 0);
      add(cachedGeometry("bonus:life:base", () => new BoxGeometry(0.4, 0.4, 0.1)), 0, -0.1, 0, Math.PI / 4);
      break;
    }
    case "air-support": {
      const dot = cachedGeometry("bonus:air:dot", () => new SphereGeometry(0.05, 8, 6));
      add(cachedGeometry("bonus:air:body", () => new BoxGeometry(0.35, 0.08, 0.15)), 0, 0.05, 0);
      add(cachedGeometry("bonus:air:wing", () => new BoxGeometry(0.1, 0.02, 0.4)), 0, 0.1, 0);
      add(dot, 0, -0.1, 0);
      add(dot, 0.15, -0.15, 0);
      add(dot, -0.15, -0.15, 0);
      break;
    }
    default:
      break;
  }
  return group;
}

function makeBonusBox(type) {
  const root = new Group();
  const color = BONUS_VISUALS[type]?.color ?? 0xffffff;
  const boxMaterial = cachedMaterial(`bonus:shell:${type}`, () => new MeshStandardMaterial({
    color: 0xd0d4da,
    emissive: color,
    emissiveIntensity: 0.45,
    metalness: 0.45,
    roughness: 0.25,
  }));
  const shell = new Mesh(cachedGeometry("bonus:box", () => new BoxGeometry(1, 1, 1)), boxMaterial);
  shell.castShadow = false;
  shell.receiveShadow = false;
  root.add(shell);
  const symbol = makeBonusSymbol(type, boxMaterial);
  symbol.position.set(0, 0, -0.51);
  root.add(symbol);
  return root;
}

function makeExplosion() {
  return new Mesh(
    cachedGeometry("explosion:sphere", () => new SphereGeometry(0.5, 18, 10)),
    new MeshStandardMaterial({ color: 0xff5a00, emissive: 0xff2600, emissiveIntensity: 4, transparent: true, opacity: 0.9, roughness: 0.3 }),
  );
}

function makeFxLeaf(id, options = {}) {
  const color = options.color ?? 0xffc845;
  const width = options.width ?? 1.4;
  const depth = options.depth ?? width;
  const opacity = options.opacity ?? 0.7;
  const mesh = new Mesh(
    flatCardGeometry(width, depth),
    new MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: options.emissiveIntensity ?? 2,
      transparent: opacity < 1,
      opacity,
      roughness: 0.4,
    }),
  );
  mesh.name = `fx:leaf:${id}`;
  return mesh;
}

function poseMissile(parts, missile) {
  const length = Math.hypot(missile.dx, missile.dAltitude, missile.dy);
  const direction = length > 0
    ? { x: missile.dx / length, y: missile.dAltitude / length, z: missile.dy / length }
    : MISSILE_FORWARD;
  for (const part of parts) {
    part.mesh.quaternion.setFromUnitVectors(MISSILE_FORWARD, direction);
    scratchOffset.copy(part.offset).applyQuaternion(part.mesh.quaternion);
    part.mesh.position.set(missile.x + scratchOffset.x, missile.altitude + scratchOffset.y, missile.y + scratchOffset.z);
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

  const lighting = applyBattlefieldLighting(engine);
  const cameraFeedback = createCameraFeedback();
  const pickupFx = createPickupFx(app.scene, { groundTop: GROUND_TOP });

  const log = [];
  function note(type, detail) {
    log.push({ t: Math.round(performance.now()), type, ...detail });
    if (log.length > 200) log.splice(0, log.length - 200);
  }

  const input = createInput(note);

  let stage = null;
  let stageScene = null;
  let boundSlice = null;
  let view = null;
  let player = null;
  let playerVisible = true;
  let lastFacing = null;
  let lastRendered = null;
  const shotMeshes = new Map();
  const missileMeshes = new Map();
  const explosionMeshes = new Map();
  const enemyMeshes = new Map();
  const bonusMeshes = new Map();
  const airSupportViews = new Map();
  const fxLeaves = new Map();

  function aspect() {
    return canvas.width / Math.max(1, canvas.height);
  }

  function applyFrame() {
    if (!stageScene) return;
    view = frameView(stageScene.plan, aspect());
    cameraFeedback.applyToCamera(camera, view);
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
    for (const mesh of fxLeaves.values()) app.scene.remove(mesh);
    fxLeaves.clear();
    pickupFx.clear();
  }

  let sliceRebound = false;
  function rebindSlice() {
    if (campaign.slice === boundSlice) return;
    boundSlice = campaign.slice;
    sliceRebound = true;
    cameraFeedback.reset();
    if (stageScene) {
      stageScene.dispose();
      stageScene = null;
    }
    clearEffects();
    view = null;
    if (boundSlice === null) {
      stage = null;
      if (player && playerVisible) {
        setSubtreeVisible(player.root, false);
        playerVisible = false;
      }
      return;
    }
    stage = STAGES[campaign.level - 1];
    stageScene = buildStageScene(stage, GRID, app);
    if (!player) {
      player = makePlayer();
      app.scene.add(player.root);
      playerVisible = true;
    }
    const facing = FACING[boundSlice.player.direction] ?? FACING.up;
    if (!playerVisible) {
      setSubtreeVisible(player.root, true);
      playerVisible = true;
    }
    player.root.position.set(boundSlice.player.x, GROUND_TOP, boundSlice.player.y);
    player.root.rotation.y = facingYaw(facing.x, facing.z);
    lastFacing = boundSlice.player.direction;
    pickupFx.sync(boundSlice, 0);
    applyFrame();
  }

  function syncScreens() {
    if (campaign.state !== lastRendered) {
      screens.render(campaign.state);
      lastRendered = campaign.state;
    }
  }

  reflect = () => {
    syncScreens();
    rebindSlice();
    if (!isPlaying()) {
      input.override(null);
      if (cameraFeedback.reset() && view) {
        cameraFeedback.applyToCamera(camera, view);
        app.setCamera(camera);
        sliceRebound = true;
      }
    }
  };

  function stageSnapshot() {
    if (!stage || !stageScene) return { level: null, table: null };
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
    const slice = campaign.slice;
    if (!slice) return null;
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
            missileHits: wall.missileHits,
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
  if (new URLSearchParams(search).has("stage") || new URLSearchParams(search).has("level")) {
    campaign.action({ type: ACTIONS.selectLevel, level: initialLevel });
  }
  reflect();

  window.__vrpaiMissile = {
    createTarget: (options = {}) => createMissileTarget(options),
    launch(options = {}) {
      const missile = launchHomingMissile(campaign.slice, options);
      note("missile-launched", { id: missile.id, x: missile.x, y: missile.y, altitude: missile.altitude });
      return missileSnapshot(missile);
    },
    snapshot: () => campaign.slice?.missiles.map(missileSnapshot) ?? [],
  };
  window.__vrpaiEnemies = {
    spawn(options = {}) {
      const enemy = spawnEnemy(campaign.slice, options);
      note("enemy-spawned", { id: enemy.id, variant: enemy.variant, x: enemy.x, y: enemy.y });
      return enemySnapshot(enemy);
    },
    freeze(id, duration) {
      freezeEnemy(campaign.slice, id, duration);
    },
    snapshot: () => campaign.slice?.enemies.map(enemySnapshot) ?? [],
  };
  window.__vrpaiShot = {
    createTank: (options = {}) => {
      const tank = createTankTarget(options);
      campaign.slice?.tanks.push(tank);
      return tank;
    },
    fire(options = {}) {
      const shot = fireShot(campaign.slice, options);
      note("shot-fired", { id: shot.id, x: shot.x, y: shot.y, direction: shot.direction, source: shot.faction });
      return { ...shot };
    },
    snapshot: () => campaign.slice?.shots.map((shot) => ({ ...shot })) ?? [],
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
    current: () => stage?.level ?? null,
    snapshot: stageSnapshot,
    select(levelNumber) {
      if (!Number.isInteger(levelNumber) || levelNumber < 1 || levelNumber > STAGES.length) {
        return Promise.reject(new RangeError(`unknown stage: ${levelNumber}`));
      }
      campaign.action({ type: ACTIONS.selectLevel, level: levelNumber });
      reflect();
      return settledCommit().then(stageSnapshot);
    },
    setViewport(width, height) {
      renderer.setSize(width, height);
      applyFrame();
      return settledCommit().then(stageSnapshot);
    },
  };

  function fxLeafInfo(id) {
    const mesh = fxLeaves.get(id);
    if (!mesh) return { id, present: false };
    return {
      id,
      present: true,
      entity: mesh._serverId,
      visible: mesh.visible,
      position: { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z },
    };
  }

  window.__vrpaiFx = {
    show(id, options = {}) {
      let mesh = fxLeaves.get(id);
      if (!mesh) {
        mesh = makeFxLeaf(id, options);
        mesh.position.set(options.x ?? 0, options.y ?? GROUND_TOP + 0.03, options.z ?? 0);
        fxLeaves.set(id, mesh);
        app.scene.add(mesh);
      } else if (options.x !== undefined || options.y !== undefined || options.z !== undefined) {
        mesh.position.set(
          options.x ?? mesh.position.x,
          options.y ?? mesh.position.y,
          options.z ?? mesh.position.z,
        );
      }
      if (!mesh.visible) mesh.visible = true;
      return settledCommit().then(() => fxLeafInfo(id));
    },
    hide(id) {
      const mesh = fxLeaves.get(id);
      if (!mesh) return Promise.resolve({ id, present: false });
      if (mesh.visible) mesh.visible = false;
      return settledCommit().then(() => fxLeafInfo(id));
    },
    snapshot: () => [...fxLeaves.keys()].map(fxLeafInfo),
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
  bindPad(gameKeyboard, document.getElementById("pad"), document.getElementById("fire"), document.getElementById("special"));
  const gamepad = bindGamepad(input, {
    active: isPlaying,
    navigate: (direction) => screens.navigate(direction),
    confirm: () => screens.confirm(),
  });
  const unlockAudio = () => audio.unlock();
  window.addEventListener("pointerdown", unlockAudio, { passive: true });
  window.addEventListener("keydown", unlockAudio);
  window.addEventListener("click", unlockAudio);
  document.addEventListener("visibilitychange", () => audio.setBackgrounded(document.hidden));
  syncSoundButton();

  let committing = false;
  let wantCommit = false;
  let commitWaiters = [];
  let commitSeq = 0;
  function flush() {
    if (committing) {
      wantCommit = true;
      return;
    }
    committing = true;
    const seq = ++commitSeq;
    app.commit()
      .catch((err) => note("commit-error", { error: String(err?.message ?? err) }))
      .finally(() => {
        committing = false;
        if (wantCommit) {
          wantCommit = false;
          flush();
        }
        const ready = commitWaiters.filter((waiter) => waiter.seq < seq);
        commitWaiters = commitWaiters.filter((waiter) => waiter.seq >= seq);
        for (const waiter of ready) waiter.resolve();
      });
  }

  function settledCommit() {
    return new Promise((resolve) => {
      commitWaiters.push({ seq: commitSeq, resolve });
      flush();
    });
  }

  const maxPixelRatio = 2;
  const maxRenderPixels = 2073600;
  function applyViewport() {
    const cssWidth = Math.max(1, canvas.clientWidth);
    const cssHeight = Math.max(1, canvas.clientHeight);
    let ratio = Math.min(window.devicePixelRatio || 1, maxPixelRatio);
    const area = cssWidth * cssHeight * ratio * ratio;
    if (area > maxRenderPixels) {
      ratio *= Math.sqrt(maxRenderPixels / area);
    }
    const width = Math.max(1, Math.round(cssWidth * ratio));
    const height = Math.max(1, Math.round(cssHeight * ratio));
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

  const liveShots = new Set();
  const liveMissiles = new Set();
  const liveEnemies = new Set();
  const liveExplosions = new Set();
  const liveBonuses = new Set();
  const livePasses = new Set();

  const interactive = { armedAtMs: Math.round(performance.now()), firstFrameCounter: null, firstFrameAtMs: null };
  let lastTick = performance.now();
  function tick(now) {
    const dt = Math.min((now - lastTick) / 1000, 0.1);
    lastTick = now;
    if (interactive.firstFrameAtMs === null) {
      interactive.firstFrameCounter = typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null;
      interactive.firstFrameAtMs = Math.round(now);
    }
    gamepad.poll();
    let dirty = false;
    if (dt > 0 && isPlaying() && boundSlice) {
      const slice = boundSlice;
      let events;
      try {
        events = campaign.step(input.action(), dt);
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
          bonusType: event.bonusType,
          effect: event.effect,
        });
        if (event.type === "wall-destroyed") {
          if (stageScene.removeCell(`${event.column},${event.row}`)) dirty = true;
        }
        if (event.type === "shot-fired" && event.source === "player" && player) {
          player.recoil();
          dirty = true;
        }
        if (event.type === "enemy-shot-fired") {
          const firingTank = enemyMeshes.get(event.enemy);
          if (firingTank) {
            firingTank.recoil();
            dirty = true;
          }
        }
      }
      audio.playEvents(events);
      if (pickupFx.triggerEvents(events)) dirty = true;
      const impactTriggered = cameraFeedback.triggerEvents(events);
      const cameraStep = cameraFeedback.step(dt);
      if ((impactTriggered || cameraStep.changed) && view) {
        cameraFeedback.applyToCamera(camera, view);
        app.setCamera(camera);
        dirty = true;
      }
      const facing = FACING[slice.player.direction];
      const nextPlayerVisible = slice.player.active !== false;
      if (playerVisible !== nextPlayerVisible) {
        setSubtreeVisible(player.root, nextPlayerVisible);
        playerVisible = nextPlayerVisible;
        dirty = true;
      }
      const playerDx = slice.player.x - player.root.position.x;
      const playerDz = slice.player.y - player.root.position.z;
      if (playerDx !== 0 || playerDz !== 0) {
        player.root.position.set(slice.player.x, GROUND_TOP, slice.player.y);
        player.advance(Math.hypot(playerDx, playerDz));
        dirty = true;
      }
      if (lastFacing !== slice.player.direction) {
        player.root.rotation.y = facingYaw(facing.x, facing.z);
        lastFacing = slice.player.direction;
        dirty = true;
      }
      if (player.setDamage(slice.player.health)) dirty = true;
      if (player.update(dt)) dirty = true;
      liveShots.clear();
      for (const shot of slice.shots) {
        liveShots.add(shot.id);
        let mesh = shotMeshes.get(shot.id);
        if (!mesh) {
          mesh = makeShot();
          shotMeshes.set(shot.id, mesh);
          app.scene.add(mesh);
          mesh.position.set(shot.x, GROUND_TOP + 0.55, shot.y);
          dirty = true;
        } else if (mesh.position.x !== shot.x || mesh.position.z !== shot.y) {
          mesh.position.set(shot.x, GROUND_TOP + 0.55, shot.y);
          dirty = true;
        }
      }
      for (const [id, mesh] of shotMeshes) {
        if (!liveShots.has(id)) {
          app.scene.remove(mesh);
          shotMeshes.delete(id);
          dirty = true;
        }
      }
      liveMissiles.clear();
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
      liveEnemies.clear();
      for (const enemy of slice.enemies) {
        liveEnemies.add(enemy.id);
        let tank = enemyMeshes.get(enemy.id);
        if (!tank) {
          tank = createTankModel(enemy.variant);
          enemyMeshes.set(enemy.id, tank);
          app.scene.add(tank.root);
          tank.root.position.set(enemy.x, GROUND_TOP, enemy.y);
          tank.root.rotation.y = facingYaw(enemy.direction.x, enemy.direction.y);
          dirty = true;
        } else {
          const enemyDx = enemy.x - tank.root.position.x;
          const enemyDz = enemy.y - tank.root.position.z;
          if (enemyDx !== 0 || enemyDz !== 0) {
            tank.root.position.set(enemy.x, GROUND_TOP, enemy.y);
            tank.advance(Math.hypot(enemyDx, enemyDz));
            dirty = true;
          }
          const yaw = facingYaw(enemy.direction.x, enemy.direction.y);
          if (tank.root.rotation.y !== yaw) {
            tank.root.rotation.y = yaw;
            dirty = true;
          }
        }
        if (tank.setDamage(enemy.health, enemy.maxHealth)) dirty = true;
        if (tank.setFrozen(enemy.frozen === true)) dirty = true;
        if (tank.update(dt)) dirty = true;
      }
      for (const [id, tank] of enemyMeshes) {
        if (!liveEnemies.has(id)) {
          tank.dispose();
          enemyMeshes.delete(id);
          dirty = true;
        }
      }
      liveExplosions.clear();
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
      liveBonuses.clear();
      for (const bonus of slice.bonuses) {
        liveBonuses.add(bonus.id);
        let box = bonusMeshes.get(bonus.id);
        const by = GROUND_TOP + 0.5 + (bonus.bob ?? 0);
        const spin = bonus.spin ?? 0;
        const vis = bonus.visible !== false;
        if (!box) {
          box = makeBonusBox(bonus.type);
          bonusMeshes.set(bonus.id, box);
          app.scene.add(box);
          box.position.set(bonus.x, by, bonus.y);
          box.rotation.y = spin;
          box.userData.shown = vis;
          if (!vis) setSubtreeVisible(box, false);
          dirty = true;
        } else {
          if (box.position.x !== bonus.x || box.position.y !== by || box.position.z !== bonus.y) {
            box.position.set(bonus.x, by, bonus.y);
            dirty = true;
          }
          if (box.rotation.y !== spin) {
            box.rotation.y = spin;
            dirty = true;
          }
          if (box.userData.shown !== vis) {
            setSubtreeVisible(box, vis);
            box.userData.shown = vis;
            dirty = true;
          }
        }
      }
      for (const [id, box] of bonusMeshes) {
        if (!liveBonuses.has(id)) {
          removeSubtree(app.scene, box);
          bonusMeshes.delete(id);
          dirty = true;
        }
      }
      livePasses.clear();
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
      if (pickupFx.sync(slice, dt)) dirty = true;
    }
    if (dt > 0 && stageScene && stageScene.update(dt)) dirty = true;
    reflect();
    if (sliceRebound) {
      sliceRebound = false;
      dirty = true;
    }
    if (dirty) flush();
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  window.__vrpaiLighting = {
    initial: lighting,
    apply: (overrides) => applyBattlefieldLighting(engine, overrides),
    read: () => readEngineLightingState(engine),
  };
  window.__vrpaiCameraFeedback = cameraFeedback;
  window.__vrpaiPickupFx = pickupFx;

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
    lighting: {
      enumerable: true,
      get: () => ({ ...lighting, live: readEngineLightingState(engine) }),
    },
    cameraFeedback: { enumerable: true, get: () => cameraFeedback.snapshot() },
    pickupFx: { enumerable: true, get: () => pickupFx.snapshot() },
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
    `input       arrows/WASD drive · Space/Enter fire · M strike · N support · gamepad d-pad/stick + button A · touch pad below`,
    `stage api   __vrpaiStage.select(n) · ?stage=n · __vrpaiDrive.run([…])`,
  ];
  function refreshHud() {
    lines[3] = `frame       first presented #${firstFrame}  live #${typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null}`;
    if (stage && stageScene && view) {
      const plan = stageScene.plan;
      const inside = view.projected.every((point) => Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1);
      lines[4] = `stage       ${stage.level} ${stage.table}  bounds (${plan.bounds.x}, ${plan.bounds.y}, ${plan.bounds.w}, ${plan.bounds.h})  cell ${GRID.cellSize}`;
      lines[5] = `scenery     ${plan.tiles.length} tiles · ${plan.obstacles.length} obstacles · ${plan.cover.length} cover · ${plan.spawns.length} spawn markers`;
      lines[6] = `camera      fov ${view.fov} · distance ${view.distance.toFixed(1)} · coverage ${view.coverage.toFixed(2)} · ${inside ? "bounds inside" : "bounds clipped"}`;
    } else {
      lines[4] = "stage       none — menu";
      lines[5] = "";
      lines[6] = "";
    }
    const slice = campaign.slice;
    lines[7] = slice
      ? `slice       player (${slice.player.x.toFixed(1)}, ${slice.player.y.toFixed(1)}) ${slice.player.direction}  shots ${slice.counters.shotsFired}  missiles ${slice.counters.missilesLaunched ?? 0}  walls ${slice.counters.wallsRemoved}`
      : "slice       idle — no run";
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
