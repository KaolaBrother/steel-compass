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
import { createMissileTarget, createTankTarget, fireShot, freezeEnemy, launchHomingMissile, spawnEnemy, DIRECTIONS } from "/slice/game-slice.mjs";
import { ACTIONS, SCREENS } from "/slice/screens.mjs";
import { GRID, STAGES } from "/slice/stage-layouts.mjs";
import { createTankModel, facingYaw, tankModelKindForEnemy } from "./tank-models.mjs";
import { bindGamepad, bindKeyboard, bindPad, createInput } from "./input.mjs";
import { bindEventGuards } from "./event-guards.mjs";
import { createBomberPassView, removeSubtree } from "./bomber-pass-view.mjs";
import { createScreens, TOGGLE_SOUND_ACTION } from "./screens.mjs";
import { createCampaignMap } from "./campaign-map.mjs";
import { frameObstacles } from "./hud.mjs";
import { createAudio, ducksBgm } from "./audio.mjs";
import { createBgm } from "./bgm.mjs";
import { flatCardGeometry, flatRingGeometry, uv2SphereGeometry } from "./fx-cards.mjs";
import { createCombatFx } from "./combat-fx.mjs";
import { createShellFx } from "./shell-fx.mjs";
import { createTelegraphFx } from "./telegraph-fx.mjs";
import { MISSILE_TRAIL, createTrailSampler, trailChannels } from "./missile-trail.mjs";
import { BLAST, blastChannels } from "./blast-fx.mjs";
import { buildStageScene } from "./stage-scene.mjs";
import { biomeKit, createBiomeKits } from "./biomes/index.mjs";
import { createEagleHq } from "./eagle-hq.mjs";
import { createCanopy } from "./tile-canopy.mjs";
import { createTileWater } from "./tile-water.mjs";
import { SCENERY, fogScaleForView, frameView, stageLevelFromSearch } from "./stage-plan.mjs";
import { applyBattlefieldLighting, applyStageTheme, readEngineLightingState, requestShadowMapSize } from "./lighting.mjs";
import { STAGE_THEMES, stageTheme } from "./stage-themes.mjs";
import { createLightPool } from "./light-pool.mjs";
import { createQuality } from "./quality.mjs";
import { createCameraFeedback, PEAK_OFFSET } from "./camera-feedback.mjs";
import { createFeel } from "./feel.mjs";
import { applyDestructionCamera, createDestructionFx } from "./destruction-fx.mjs";
import { createDuelFx } from "./duel-fx.mjs";
import { createPickupFx } from "./pickup-fx.mjs";
import { createContinueFlow } from "./continue-flow.mjs";
import { createRecords } from "./records.mjs";
import { createStageFlow } from "./stage-flow.mjs";
import { createFlowScore } from "./flow-score.mjs";
import { createTouchControls } from "./touch-controls.mjs";
import { createBattleScars } from "./battle-scars.mjs";
import { createTeaching } from "./teaching.mjs";
import { createMenuDiorama } from "./menu-diorama.mjs";

const hud = document.getElementById("hud");
const report = { state: "boot" };
window.__vrpaiReport = report;

const campaign = createCampaign();
window.__vrpaiCampaign = campaign;
const continueFlow = createContinueFlow({
  campaign,
  search: window.location.search,
  now: () => performance.now(),
});
window.__vrpaiContinue = continueFlow;
const records = createRecords({ search: window.location.search, checkpoint: continueFlow.summary() });
window.__vrpaiRecords = records;
let flushInput = () => {};

const audio = createAudio();
window.__vrpaiAudio = audio;

const bgm = createBgm();
window.__vrpaiBgm = bgm;

let reflect = () => {};

const screens = createScreens(document.getElementById("screens"), {
  onAction: handleScreenAction,
  onNavigate: () => audio.playEvents([{ type: "ui-click" }]),
});
window.__vrpaiScreens = screens;

const campaignMap = createCampaignMap(screens.levelSelectHost, {
  records,
  isVisible: () => campaign.state.screen === SCREENS.levelSelect,
  onStart: (level) => handleScreenAction({ type: ACTIONS.selectLevel, level }),
});
window.__vrpaiCampaignMap = campaignMap;

bindEventGuards(window);

function syncSoundButton() {
  screens.setMuted(audio.muted);
}

function isPlaying() {
  return campaign.state.screen === SCREENS.playing;
}

function syncBgm() {
  bgm.setStage(campaign.level);
  const screen = campaign.state.screen;
  if (screen === SCREENS.menu || screen === SCREENS.levelSelect) bgm.setScene("menu");
  else if (screen === SCREENS.failure) bgm.setScene("off");
  else bgm.setScene("stage");
  bgm.setPaused(screen === SCREENS.paused);
}

function handleScreenAction(action) {
  audio.playEvents([{ type: "ui-confirm" }]);
  if (action.type === TOGGLE_SOUND_ACTION) {
    audio.setMuted(!audio.muted);
    bgm.setMuted(audio.muted);
    syncSoundButton();
    return;
  }
  if (action.type === ACTIONS.quit) {
    globalThis.webkit?.messageHandlers?.quit?.postMessage("quit");
    return;
  }
  const outcome = continueFlow.action(action);
  if (outcome.restored) flushInput();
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

function makeMissile() {
  const bodyMaterial = cachedMaterial("missile:body", () => new MeshStandardMaterial({ color: 0xb30000, roughness: 0.45, metalness: 0.25 }));
  const headMaterial = cachedMaterial("missile:head", () => new MeshStandardMaterial({ color: 0xc8c8c8, roughness: 0.28, metalness: 0.65 }));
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
  return parts;
}

function sceneMeshStats(root) {
  let meshes = 0;
  let visibleMeshes = 0;
  const materialSet = new Set();
  const geometrySet = new Set();
  const walk = (node) => {
    if (!node) return;
    if (node._type === "Mesh") {
      meshes += 1;
      if (node.visible !== false) visibleMeshes += 1;
      if (node.material) materialSet.add(node.material);
      if (node.geometry) geometrySet.add(node.geometry);
    }
    if (Array.isArray(node.children)) {
      for (const child of node.children) walk(child);
    }
  };
  walk(root);
  return {
    meshes,
    visibleMeshes,
    materials: materialSet.size,
    geometries: geometrySet.size,
  };
}

function makeExplosion() {
  return new Mesh(
    cachedGeometry("explosion:sphere", () => new SphereGeometry(0.5, 18, 10)),
    new MeshStandardMaterial({ color: 0xff5a00, emissive: 0xff2600, emissiveIntensity: 4, transparent: true, opacity: 0.9, roughness: 0.3 }),
  );
}

function makeMissileImpact(effect) {
  const root = new Group();
  const flashMaterial = new MeshStandardMaterial({
    color: 0xffd090,
    emissive: 0xff6a00,
    emissiveIntensity: BLAST.flashEmissive,
    transparent: true,
    opacity: 1,
    roughness: 0.3,
  });
  const flash = new Mesh(uv2SphereGeometry(1, 18, 10), flashMaterial);
  flash.position.set(effect.x, effect.altitude ?? GROUND_TOP + 0.55, effect.y);
  const ringMaterial = new MeshStandardMaterial({
    color: 0xffa050,
    emissive: 0xff7830,
    emissiveIntensity: 2.4,
    transparent: true,
    opacity: BLAST.ringOpacity,
    roughness: 0.5,
  });
  const ring = new Mesh(flatRingGeometry(1, BLAST.ringInner, 24), ringMaterial);
  ring.position.set(effect.x, GROUND_TOP + 0.03, effect.y);
  root.add(flash, ring);
  return { kind: "missile", root, flash, flashMaterial, ring, ringMaterial };
}

function poseMissileImpact(visual, effect) {
  const channels = blastChannels(effect.age, effect.lifetime, effect.radius ?? 1);
  visual.flash.scale.setScalar(channels.flash.scale);
  visual.flashMaterial.opacity = channels.flash.opacity;
  visual.flashMaterial.emissiveIntensity = channels.flash.emissiveIntensity;
  visual.ring.scale.set(channels.ring.radius, 1, channels.ring.radius);
  visual.ringMaterial.opacity = channels.ring.opacity;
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
    radius: effect.radius ?? null,
    age: effect.age,
    lifetime: effect.lifetime,
  };
}

function enemySnapshot(enemy) {
  return {
    id: enemy.id,
    variant: enemy.variant,
    modelKind: tankModelKindForEnemy(enemy),
    carrier: enemy.carrier ?? null,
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
    encounter: enemy.encounter ?? null,
    phase: enemy.duel?.phase ?? null,
    attack: enemy.attack
      ? {
          kind: enemy.attack.kind,
          stage: enemy.attack.stage,
          remaining: enemy.attack.remaining,
          duration: enemy.attack.duration,
          aim: enemy.attack.aim ? { ...enemy.attack.aim } : null,
          direction: enemy.attack.direction ? { ...enemy.attack.direction } : null,
          lane: enemy.attack.lane === true,
          shotsRemaining: Array.isArray(enemy.attack.shots) ? enemy.attack.shots.length : null,
        }
      : null,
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
  const [pin, gameRevision] = await Promise.all([
    fetch("/vendor/vrpai-pin.json").then((r) => r.json()),
    fetch("/game-revision.txt").then((r) => r.text()).catch(() => ""),
  ]);
  const revision = gameRevision.trim();
  if (revision) screens.setRevision(revision.slice(0, 12));
  const canvas = document.getElementById("scene");
  await engine.default();
  const shadowMap = requestShadowMapSize(engine);
  const renderer = new WebGPURenderer({ canvas, engine });
  await renderer.init();

  const app = new App({ renderer });
  const camera = new PerspectiveCamera(SCENERY.frame.fov, 1, SCENERY.frame.near, SCENERY.frame.far);
  app.setCamera(camera);

  const quality = createQuality({ search: window.location.search });
  const lightPool = createLightPool(engine, quality.preset);
  const biomeKits = createBiomeKits({ lightPool });
  window.__vrpaiBiomes = biomeKits;
  let theme = null;
  let lighting = null;
  let activeKit = null;
  let fogScale = 1;
  function bindTheme(next) {
    theme = next;
    lighting = applyStageTheme(engine, theme, quality.preset, fogScale);
    lightPool.setLamps(theme.lamps);
    activeKit = biomeKits.bind(theme);
    quality.reset();
  }
  bindTheme(STAGE_THEMES.menu);
  const stageFlow = createStageFlow({
    campaign,
    records,
    view: screens.stage,
    emit: handleScreenAction,
    setSaturation: (value) => engine.set_saturation(value),
    themeSaturation: () => theme.grade.saturation,
    panelHeld: () => destructionFx.holdsGameOver(),
  });
  window.__vrpaiStageFlow = stageFlow;
  const flowScore = createFlowScore({ campaign, stageFlow, bgm, root: screens.root });
  window.__vrpaiFlowScore = flowScore;
  const cameraFeedback = createCameraFeedback();
  const pickupFx = createPickupFx(app.scene, { groundTop: GROUND_TOP });
  const eagleHq = createEagleHq(app.scene);
  const tileWater = createTileWater(app.scene);
  const menuDiorama = createMenuDiorama({
    app,
    camera,
    setCamera: (next) => app.setCamera(next),
    tileWater,
    eagleHq,
    aspect,
  });
  window.__vrpaiMenu = menuDiorama;

  const log = [];
  function note(type, detail) {
    log.push({ t: Math.round(performance.now()), type, ...detail });
    if (log.length > 200) log.splice(0, log.length - 200);
  }

  const input = createInput(note);
  flushInput = () => input.flush();

  let stage = null;
  let stageScene = null;
  let boundSlice = null;
  let view = null;
  let player = null;
  let playerVisible = true;
  let lastFacing = null;
  let lastRendered = null;
  const missileMeshes = new Map();
  const missileTrails = new Map();
  const explosionMeshes = new Map();
  const enemyMeshes = new Map();
  const airSupportViews = new Map();
  const fxLeaves = new Map();
  const combatFx = createCombatFx(app.scene, { groundTop: GROUND_TOP, shotAltitude: GROUND_TOP + 0.55 });
  const shellFx = createShellFx(app.scene, { groundTop: GROUND_TOP, shotAltitude: GROUND_TOP + 0.55, lightPool, quality });
  const feel = createFeel(app.scene, { groundTop: GROUND_TOP, enemies: enemyMeshes, player: () => player, slice: () => boundSlice });
  const destructionFx = createDestructionFx(app.scene, {
    groundTop: GROUND_TOP,
    lightPool,
    eagleHq,
    shake: (strength) => cameraFeedback.trigger(strength),
    onWreck: (x, z, kind) => note("wreck", { x, z, kind }),
  });
  const telegraphFx = createTelegraphFx(app.scene, { groundTop: GROUND_TOP });
  const duelFx = createDuelFx(app.scene, {
    groundTop: GROUND_TOP,
    enemies: enemyMeshes,
    eagleHq,
    lightPool,
    host: document.querySelector(".panel-hud"),
  });
  const battleScars = createBattleScars(app.scene, { groundTop: GROUND_TOP });
  const liveMissiles = new Set();
  const liveEnemies = new Set();
  const liveExplosions = new Set();
  const livePasses = new Set();

  function aspect() {
    return canvas.width / Math.max(1, canvas.height);
  }

  function gameplayChrome() {
    const restores = [];
    const reveal = (element) => {
      if (!element?.hidden) return;
      element.hidden = false;
      restores.push(() => {
        element.hidden = true;
      });
    };
    const previousScreen = document.body.dataset.screen;
    document.body.dataset.screen = "playing";
    restores.push(() => {
      document.body.dataset.screen = previousScreen;
    });
    reveal(document.querySelector(".panel-hud"));
    const obstacles = frameObstacles(document);
    const probe = document.createElement("div");
    probe.style.cssText =
      "position:absolute;visibility:hidden;pointer-events:none;" +
      "padding-top:env(safe-area-inset-top,0px);" +
      "padding-right:env(safe-area-inset-right,0px);" +
      "padding-bottom:env(safe-area-inset-bottom,0px);" +
      "padding-left:env(safe-area-inset-left,0px);";
    document.body.append(probe);
    const style = getComputedStyle(probe);
    const px = (value) => {
      const parsed = Number.parseFloat(value);
      return Number.isFinite(parsed) ? parsed : 0;
    };
    const insets = {
      top: px(style.paddingTop),
      right: px(style.paddingRight),
      bottom: px(style.paddingBottom),
      left: px(style.paddingLeft),
    };
    probe.remove();
    for (const restore of restores.reverse()) restore();
    return { obstacles, insets };
  }

  function applyFrame() {
    if (!stageScene) return;
    const viewport = { width: canvas.clientWidth, height: canvas.clientHeight };
    const chrome = gameplayChrome();
    view = frameView(stageScene.plan, aspect(), {
      viewport,
      obstacles: chrome.obstacles,
      insets: chrome.insets,
      shake: PEAK_OFFSET,
    });
    const nextFogScale = fogScaleForView(stageScene.plan, view.distance);
    if (nextFogScale !== fogScale) {
      fogScale = nextFogScale;
      lighting = applyStageTheme(engine, theme, quality.preset, fogScale);
    }
    cameraFeedback.applyToCamera(camera, view);
    app.setCamera(camera);
  }

  function clearEffects() {
    for (const parts of missileMeshes.values()) {
      for (const part of parts) app.scene.remove(part.mesh);
    }
    missileMeshes.clear();
    for (const trail of missileTrails.values()) {
      for (const card of trail.cards) app.scene.remove(card);
    }
    missileTrails.clear();
    for (const visual of explosionMeshes.values()) {
      if (visual.root) removeSubtree(app.scene, visual.root);
      else app.scene.remove(visual.mesh);
    }
    explosionMeshes.clear();
    for (const tank of enemyMeshes.values()) tank.dispose();
    enemyMeshes.clear();
    for (const passView of airSupportViews.values()) passView.dispose();
    airSupportViews.clear();
    for (const mesh of fxLeaves.values()) app.scene.remove(mesh);
    fxLeaves.clear();
    telegraphFx.dispose();
    pickupFx.clear();
    combatFx.clear();
    battleScars.clear();
    destructionFx.bind();
  }

  function syncSliceActors(slice, dt) {
    let dirty = false;
    const facing = FACING[slice.player.direction] ?? FACING.up;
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
      if (dt > 0) player.advance(Math.hypot(playerDx, playerDz));
      dirty = true;
    }
    if (lastFacing !== slice.player.direction) {
      player.root.rotation.y = facingYaw(facing.x, facing.z);
      lastFacing = slice.player.direction;
      dirty = true;
    }
    if (player.setDamage(slice.player.health)) dirty = true;
    if (dt > 0 && player.update(dt)) dirty = true;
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
      syncMissileTrail(missile);
      dirty = true;
    }
    for (const [id, parts] of missileMeshes) {
      if (!liveMissiles.has(id)) {
        for (const part of parts) app.scene.remove(part.mesh);
        missileMeshes.delete(id);
        dropMissileTrail(id);
        dirty = true;
      }
    }
    liveEnemies.clear();
    for (const enemy of slice.enemies) {
      liveEnemies.add(enemy.id);
      const modelKind = tankModelKindForEnemy(enemy);
      let tank = enemyMeshes.get(enemy.id);
      if (!tank || tank.kind !== modelKind) {
        if (tank) tank.dispose();
        tank = createTankModel(modelKind);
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
          if (dt > 0) tank.advance(Math.hypot(enemyDx, enemyDz));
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
      if (tank.setCarrier(enemy.carrier ?? null)) dirty = true;
      if (tank.sync(enemy)) dirty = true;
      if (dt > 0 && tank.update(dt)) dirty = true;
    }
    for (const [id, tank] of enemyMeshes) {
      if (!liveEnemies.has(id)) {
        tank.dispose();
        enemyMeshes.delete(id);
        dirty = true;
      }
    }
    if (telegraphFx.sync(slice)) dirty = true;
    liveExplosions.clear();
    for (const effect of slice.effects) {
      if (effect.type !== "missile-explosion") continue;
      liveExplosions.add(effect.id);
      let visual = explosionMeshes.get(effect.id);
      if (!visual) {
        visual = effect.type === "missile-explosion"
          ? makeMissileImpact(effect)
          : { kind: "enemy", mesh: makeExplosion() };
        explosionMeshes.set(effect.id, visual);
        app.scene.add(visual.root ?? visual.mesh);
      }
      if (visual.kind === "missile") {
        poseMissileImpact(visual, effect);
      } else {
        poseExplosion(visual.mesh, effect);
      }
      dirty = true;
    }
    for (const [id, visual] of explosionMeshes) {
      if (!liveExplosions.has(id)) {
        if (visual.root) removeSubtree(app.scene, visual.root);
        else app.scene.remove(visual.mesh);
        explosionMeshes.delete(id);
        dirty = true;
      }
    }
    livePasses.clear();
    for (const entry of slice.bomberPasses) {
      livePasses.add(entry.id);
      let passView = airSupportViews.get(entry.id);
      if (!passView) {
        passView = createBomberPassView(app.scene, { groundY: GROUND_TOP, id: entry.id });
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
    return dirty;
  }

  let sliceRebound = false;
  function rebindSlice() {
    if (campaign.slice === boundSlice) return;
    boundSlice = campaign.slice;
    sliceRebound = true;
    audio.setEngine(0);
    cameraFeedback.reset();
    const sameStage = boundSlice !== null && stageScene !== null && stage?.level === campaign.level;
    if (!sameStage && stageScene) {
      stageScene.dispose();
      stageScene = null;
    }
    menuDiorama.hide();
    clearEffects();
    if (!sameStage) view = null;
    const baseTheme = boundSlice === null ? STAGE_THEMES.menu : stageTheme(campaign.level);
    const kit = biomeKit(baseTheme.biome);
    const nextStage = boundSlice === null ? null : STAGES[campaign.level - 1];
    const nextTheme = kit?.theme ? kit.theme(campaign.level, baseTheme, nextStage) : baseTheme;
    activeKit = kit;
    shellFx.bindStage({ brickColor: nextTheme.palette.brick });
    if (nextTheme !== theme) bindTheme(nextTheme);
    feel.bind(nextTheme);
    screens.hud.bind();
    stageFlow.bind(boundSlice);
    if (boundSlice !== null && boundSlice.time === 0 && campaign.state.screen === SCREENS.playing) {
      audio.playEvents([{ type: "stage-started" }]);
    }
    flowScore.bind(boundSlice);
    campaignMap.bind();
    duelFx.bind(boundSlice);
    if (boundSlice === null) {
      stage = null;
      menuDiorama.show();
      if (player && playerVisible) {
        setSubtreeVisible(player.root, false);
        playerVisible = false;
      }
      return;
    }
    if (sameStage) {
      stageScene.reset();
    } else {
      stage = nextStage;
      stageScene = buildStageScene(stage, GRID, app, nextTheme, createCanopy({ app, theme: nextTheme }));
      tileWater.bind(stageScene.plan, theme);
    }
    eagleHq.bind({ plan: stageScene.plan, theme: nextTheme, level: campaign.level });
    if (boundSlice.stage) {
      for (const wall of boundSlice.stage.walls.values()) {
        if (!wall.alive) stageScene.removeCell(`${wall.column},${wall.row}`);
      }
      stageScene.updateWalls(boundSlice.stage.walls);
    }
    battleScars.bind(stageScene, boundSlice, nextTheme);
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
    syncSliceActors(boundSlice, 0);
    applyFrame();
    teaching.bind(boundSlice ? { level: campaign.level, slice: boundSlice } : null);
  }

  const touchControls = createTouchControls({
    fire: document.getElementById("fire"),
    special: document.getElementById("special"),
  });

  const teaching = createTeaching({
    root: document.getElementById("teaching"),
    records,
    groundTop: GROUND_TOP,
  });

  let lastContinueLabel = null;
  let lastPanelHold = false;
  function syncScreens() {
    const continueSummary = continueFlow.summary();
    screens.setContinueRun(continueSummary);
    const continueLabel = continueSummary?.label ?? null;
    const panelHold = campaign.state.screen === SCREENS.gameOver && destructionFx.holdsGameOver();
    const renderState = panelHold ? { ...campaign.state, screen: SCREENS.playing, gameOverMessage: null } : campaign.state;
    if (campaign.state !== lastRendered || continueLabel !== lastContinueLabel || panelHold !== lastPanelHold) {
      screens.render(renderState);
      lastRendered = campaign.state;
      lastContinueLabel = continueLabel;
      lastPanelHold = panelHold;
    }
    touchControls.update(campaign.slice, campaign.state.abilities);
  }

  reflect = () => {
    campaign.sync();
    syncScreens();
    rebindSlice();
    syncBgm();
    if (!isPlaying()) {
      input.flush();
      if (
        boundSlice
        && (campaign.state.screen === SCREENS.gameOver
          || campaign.state.screen === SCREENS.levelComplete
          || boundSlice.outcome !== null)
      ) {
        if (telegraphFx.dispose()) sliceRebound = true;
      }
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
            shift: view.shift ? { ...view.shift } : null,
            clearance: view.clearance ?? null,
            margins: view.margins ? { ...view.margins } : null,
            canvas: view.canvas ? { ...view.canvas } : null,
            obstacles: view.obstacles ? view.obstacles.map((rect) => ({ ...rect })) : null,
            polygon: view.polygon ? view.polygon.map((point) => ({ ...point })) : null,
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
      missileWarning: slice.missileWarning
        ? {
            enemy: slice.missileWarning.enemy?.id ?? null,
            x: slice.missileWarning.enemy?.x ?? null,
            y: slice.missileWarning.enemy?.y ?? null,
            remaining: slice.missileWarning.remaining,
            duration: slice.missileWarning.duration,
          }
        : null,
      missileStrike: slice.missileStrike ? { ...slice.missileStrike } : null,
      bomberPasses: slice.bomberPasses.map((entry) => ({ id: entry.id, side: entry.pass.bomber.side })),
      abilityCharges: { ...slice.abilityCharges },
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
    continueFlow.action({ type: ACTIONS.selectLevel, level: initialLevel });
  }
  reflect();
  if (boundSlice === null) menuDiorama.show();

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
      note("enemy-spawned", { id: enemy.id, variant: enemy.variant, encounter: enemy.encounter ?? null, x: enemy.x, y: enemy.y });
      return enemySnapshot(enemy);
    },
    freeze(id, duration) {
      freezeEnemy(campaign.slice, id, duration);
    },
    models: () => [...enemyMeshes.entries()].map(([id, tank]) => ({ id, kind: tank.kind })),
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
    press: (d) => {
      if (isPlaying()) input.press(d);
    },
    release: (d) => input.release(d),
    fire: () => {
      if (isPlaying()) input.fire();
    },
    state: () => input.state(),
    snapshot: sliceSnapshot,
    run(script) {
      if (!Array.isArray(script)) return Promise.reject(new TypeError("script must be a list of segments"));
      for (const segment of script) {
        if (segment.direction != null && !SLICE_DIRS.has(segment.direction)) {
          return Promise.reject(new TypeError(`unknown direction: ${segment.direction}`));
        }
      }
      return input.run(script, isPlaying).then(sliceSnapshot);
    },
  };

  window.__vrpaiCombatFx = {
    snapshot: () => ({ ...combatFx.snapshot(), commits: commitSeq }),
  };

  window.__vrpaiDestructionFx = {
    snapshot: () => ({ ...destructionFx.snapshot(), commits: commitSeq }),
  };

  window.__vrpaiShellFx = {
    snapshot: () => ({ ...shellFx.snapshot(), commits: commitSeq }),
    sceneStats: () => sceneMeshStats(app.scene),
  };

  window.__vrpaiTelegraphs = {
    snapshot: () => telegraphFx.snapshot(),
    sceneStats: () => sceneMeshStats(app.scene),
    sync() {
      reflect();
      if (boundSlice) {
        syncSliceActors(boundSlice, 0);
      }
      return settledCommit().then(() => ({
        telegraphs: telegraphFx.snapshot(),
        screens: screens.snapshot(),
        models: [...enemyMeshes.entries()].map(([id, tank]) => ({ id, kind: tank.kind })),
        scene: sceneMeshStats(app.scene),
      }));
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
      continueFlow.action({ type: ACTIONS.selectLevel, level: levelNumber });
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
  const clearedAt = engine.get_frame_counter();
  await new Promise((resolve) => {
    const wait = () => (engine.get_frame_counter() > clearedAt ? resolve() : requestAnimationFrame(wait));
    requestAnimationFrame(wait);
  });
  lighting = applyStageTheme(engine, theme, quality.preset, fogScale);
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
  bindPad(gameKeyboard, document.getElementById("pad-zone"), document.getElementById("fire"), document.getElementById("special"));
  const gamepad = bindGamepad(input, {
    active: () => isPlaying() && !stageFlow.busy(),
    navigate: (direction) => {
      if (!stageFlow.busy()) screens.navigate(direction);
    },
    confirm: () => {
      if (!stageFlow.busy()) screens.confirm();
    },
  });
  const unlockAudio = () => {
    audio.unlock();
    bgm.unlock();
  };
  window.addEventListener("pointerdown", unlockAudio, { passive: true, capture: true });
  window.addEventListener("touchstart", unlockAudio, { passive: true, capture: true });
  window.addEventListener("keydown", unlockAudio, true);
  window.addEventListener("click", unlockAudio, true);
  const setBackgrounded = (hidden) => {
    audio.setBackgrounded(hidden);
    bgm.setBackgrounded(hidden);
  };
  document.addEventListener("visibilitychange", () => setBackgrounded(document.hidden));
  window.addEventListener("pagehide", () => setBackgrounded(true));
  window.addEventListener("pageshow", () => setBackgrounded(document.hidden));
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

  function syncMissileTrail(missile) {
    let trail = missileTrails.get(missile.id);
    if (!trail) {
      trail = { sampler: createTrailSampler(), cards: [] };
      missileTrails.set(missile.id, trail);
    }
    const length = Math.hypot(missile.dx, missile.dAltitude, missile.dy);
    const dir = length > 0
      ? { x: missile.dx / length, y: missile.dAltitude / length, z: missile.dy / length }
      : MISSILE_FORWARD;
    trail.sampler.push({
      x: missile.x - dir.x * MISSILE_TRAIL.tail,
      y: missile.altitude - dir.y * MISSILE_TRAIL.tail,
      z: missile.y - dir.z * MISSILE_TRAIL.tail,
    });
    const points = trail.sampler.points();
    for (let i = 0; i < points.length; i += 1) {
      let card = trail.cards[i];
      if (!card) {
        const channels = trailChannels(i);
        card = new Mesh(
          flatCardGeometry(1, 1),
          new MeshStandardMaterial({
            color: 0xff7800,
            emissive: 0xff3d00,
            emissiveIntensity: channels.emissiveIntensity,
            transparent: true,
            opacity: channels.opacity,
            roughness: 0.4,
          }),
        );
        card.scale.set(channels.size, 1, channels.size);
        trail.cards[i] = card;
        app.scene.add(card);
      }
      if (!card.visible) card.visible = true;
      card.position.set(points[i].x, points[i].y, points[i].z);
    }
    for (let i = points.length; i < trail.cards.length; i += 1) {
      trail.cards[i].visible = false;
    }
  }

  function dropMissileTrail(id) {
    const trail = missileTrails.get(id);
    if (!trail) return;
    for (const card of trail.cards) app.scene.remove(card);
    missileTrails.delete(id);
  }

  function effectCounts() {
    let trailCards = 0;
    for (const trail of missileTrails.values()) trailCards += trail.cards.length;
    let passBombs = 0;
    let passExplosions = 0;
    let passParts = 0;
    let passCues = 0;
    for (const passView of airSupportViews.values()) {
      const c = passView.counts();
      passBombs += c.bombs;
      passExplosions += c.explosions;
      passParts += c.blastParts;
      passCues += c.groundCue;
    }
    return {
      missiles: missileMeshes.size,
      trailCards,
      trailCap: MISSILE_TRAIL.cap,
      bomberPasses: airSupportViews.size,
      bombs: passBombs,
      explosions: passExplosions,
      blastParts: passParts,
      groundCues: passCues,
      lights: lightPool.snapshot().enabled,
    };
  }

  const interactive = { armedAtMs: Math.round(performance.now()), firstFrameCounter: null, firstFrameAtMs: null };
  let lastTick = performance.now();
  function tick(now) {
    try {
      const frameMs = now - lastTick;
      const dt = Math.min(frameMs / 1000, 0.1);
      lastTick = now;
    if (interactive.firstFrameAtMs === null) {
      interactive.firstFrameCounter = typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null;
      interactive.firstFrameAtMs = Math.round(now);
    }
    gamepad.poll();
    let dirty = false;
    let frameEvents = [];
    if (dt > 0 && isPlaying() && boundSlice && !stageFlow.holding()) {
      const slice = boundSlice;
      let events;
      const fromX = slice.player?.x ?? 0;
      const fromY = slice.player?.y ?? 0;
      try {
        events = feel.step(dt, () => campaign.step(input.action(), dt));
      } catch (err) {
        note("slice-error", { error: String(err?.message ?? err) });
        events = [];
      }
      if (events === null) {
        events = [];
      } else if (slice.player && slice.playerSpeed > 0) {
        const moved = Math.hypot(slice.player.x - fromX, slice.player.y - fromY);
        audio.setEngine(Math.min(1, moved / dt / slice.playerSpeed));
      } else {
        audio.setEngine(0);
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
        if (event.type === "bonus-collected") {
          window.dispatchEvent(new CustomEvent("pickup-collected", {
            detail: { id: event.id, type: event.bonusType, x: event.x, y: event.y },
          }));
        }
      }
      frameEvents = events;
      continueFlow.afterStep(events);
      records.observe(campaign, events);
      if (ducksBgm(audio.playEvents(events))) bgm.duck();
      if (pickupFx.triggerEvents(events)) dirty = true;
      if (shellFx.update(slice, events, dt)) dirty = true;
      if (destructionFx.handleEvents(events)) dirty = true;
      if (combatFx.handleEvents(events)) dirty = true;
      const impactTriggered = cameraFeedback.triggerEvents(events);
      const cameraStep = cameraFeedback.step(dt);
      if ((impactTriggered || cameraStep.changed) && view) {
        cameraFeedback.applyToCamera(camera, view);
        app.setCamera(camera);
        dirty = true;
      }
      if (slice.stage && stageScene.updateWalls(slice.stage.walls)) dirty = true;
      if (battleScars.update(dt, events, slice)) dirty = true;
      if (syncSliceActors(slice, dt)) dirty = true;
      if (combatFx.update(dt)) dirty = true;
    }
    if (dt > 0 && destructionFx.update(dt)) dirty = true;
    const destructionCue = destructionFx.cameraCue();
    if (destructionCue && view && applyDestructionCamera(camera, view, destructionCue, cameraFeedback.offset())) {
      app.setCamera(camera);
      dirty = true;
    }
    if (dt > 0 && stageScene && stageScene.update(dt, boundSlice?.player)) dirty = true;
    if (dt > 0 && activeKit?.update?.(dt, boundSlice?.time ?? 0)) dirty = true;
    if (eagleHq.update(boundSlice ?? menuDiorama.ambientSlice(), dt)) dirty = true;
    if (duelFx.update(dt, boundSlice, frameEvents)) dirty = true;
    if (dt > 0 && tileWater.update(dt)) dirty = true;
    if (dt > 0 && menuDiorama.update(dt)) dirty = true;
    if (isPlaying() && quality.update(frameMs)) {
      lighting = applyStageTheme(engine, theme, quality.preset, fogScale);
      lightPool.setQuality(quality.preset);
      note("quality-drop", quality.snapshot());
    }
    if (dt > 0) lightPool.update(dt);
    continueFlow.update();
    reflect();
    stageFlow.update(dt);
    flowScore.update(dt, frameEvents);
    campaignMap.update(dt);
    screens.hud.update(dt, frameEvents);
    teaching.update(dt, {
      playing: isPlaying(),
      paused: stageFlow.holding(),
      level: campaign.level,
      slice: boundSlice,
      events: frameEvents,
      view,
      viewport: { width: canvas.clientWidth, height: canvas.clientHeight },
      telegraphs: telegraphFx.snapshot(),
    });
    if (sliceRebound) {
      sliceRebound = false;
      dirty = true;
    }
    if (dirty) flush();
    } catch (err) {
      note("tick-error", { error: String(err?.message ?? err) });
    } finally {
      requestAnimationFrame(tick);
    }
  }
  requestAnimationFrame(tick);

  window.__vrpaiLighting = {
    shadowMap,
    get current() {
      return lighting;
    },
    theme: () => theme,
    quality,
    lights: lightPool,
    apply: (overrides) => applyBattlefieldLighting(engine, overrides),
    read: () => readEngineLightingState(engine),
  };
  window.__vrpaiCameraFeedback = cameraFeedback;
  window.__vrpaiPickupFx = pickupFx;
  window.__vrpaiEagle = eagleHq;
  window.__vrpaiTileWater = tileWater;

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
      get: () => ({ ...lighting, shadowMap, quality: quality.snapshot(), lights: lightPool.snapshot(), live: readEngineLightingState(engine) }),
    },
    cameraFeedback: { enumerable: true, get: () => cameraFeedback.snapshot() },
    feel: { enumerable: true, get: () => feel.snapshot() },
    destructionFx: { enumerable: true, get: () => destructionFx.snapshot() },
    pickupFx: { enumerable: true, get: () => pickupFx.snapshot() },
    tileWater: { enumerable: true, get: () => tileWater.snapshot() },
    telegraphs: { enumerable: true, get: () => telegraphFx.snapshot() },
    battleScars: { enumerable: true, get: () => battleScars.snapshot() },
    sceneStats: { enumerable: true, get: () => sceneMeshStats(app.scene) },
    biomeKit: { enumerable: true, get: () => activeKit?.biome ?? null },
    effects: { enumerable: true, get: effectCounts },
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
    `input       arrows/WASD drive · Space/Enter fire · M strike · N support · gamepad d-pad/stick + button A · touch joystick bottom left`,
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
