import { App, Mesh, MeshStandardMaterial, PerspectiveCamera } from "@vrpai/sdk";
import { WebGPURenderer } from "@vrpai/sdk/webgpu";
import * as engine from "@vrpai/web-engine";
import { ARENA_HUD, ARENA_HUD_LABELS, arenaHudModel } from "../../slice/screens.mjs";
import { evaluateMedals, medalEventMatches } from "../../slice/medals.mjs";
import { createGauntlet, gauntletDay } from "../../slice/gauntlet.mjs";
import { applyMutators, mutatorChoice, normalizeMutators } from "../../slice/mutators.mjs";
import { DESERT_PROVING_STAGE } from "../../slice/arenas/desert-proving.mjs";
import { LANE_STAGE } from "../../slice/fixtures/lane-stage.mjs";
import { INTERCEPT_STAGE, RESCUE_STAGE } from "../../slice/fixtures/mission-stages.mjs";
import { RIVER_PROVING_STAGE } from "../../slice/arenas/river-proving.mjs";
import { CITADEL_PROVING_STAGE } from "../../slice/arenas/citadel-proving.mjs";
import { SIEGE_PROVING_STAGE } from "../../slice/arenas/siege-proving.mjs";
import { PROVING_STAGE } from "../../slice/arenas/proving-stage.mjs";
import { BREACH_PROVING, ESCORT_PROVING, HOLD_PROVING } from "../../slice/arenas/proving-objectives.mjs";
import { pointInShape } from "../../slice/geom.mjs";
import { heightAt } from "../../slice/kinematics.mjs";
import { crewedStage } from "../../slice/waves.mjs";
import { towerOf } from "../../slice/launch-tower.mjs";
import { arsenalLevels } from "../../slice/arsenal.mjs";
import { moraleOf } from "../../slice/game-slice.mjs";
import { serviceXp } from "../../slice/service.mjs";
import { lobPose } from "../../slice/loadout.mjs";
import { COMPANION_IDS, companionStaysOut } from "../../slice/companions.mjs";
import { hydrateArenaCampaignSnapshot } from "../../slice/arena-snapshot.mjs";
import { chapterOf, opensChapter } from "../../slice/arenas/chapters.mjs";
import { ARENA_VIEW, COPTER, CROWN, HULLS, LOADOUT, SHELL, SIM, difficultyKey } from "../../slice/tuning.mjs";
import { createAudio, ducksBgm, PLACEMENT_ROLLOFF } from "../audio.mjs";
import { createBgm } from "../bgm.mjs";
import { cueOf, stageCues } from "../score.mjs";
import { createCameraFeedback } from "../camera-feedback.mjs";
import { bindEventGuards } from "../event-guards.mjs";
import { enter, leave, stow, warm } from "../fx-park.mjs";
import { uv2BoxGeometry } from "../fx-cards.mjs";
import { createLightPool } from "../light-pool.mjs";
import { applyStageTheme, requestDrawRoute, requestShadowMapSize } from "../lighting.mjs";
import { applyLookSafe, composerReady, veilLevel, veiledLook } from "./look-pass.mjs";
import { bootErrorText, readBootEnvironment, renderErrorText, showBootError } from "../boot-error.mjs";
import { watchGpuDevices } from "../gpu-watch.mjs";
import { skipOutputDither } from "../output-dither.mjs";
import { createPickupFx } from "../pickup-fx.mjs";
import { createQuality, readDevice, renderSize } from "../quality.mjs";
import { stageTheme } from "../stage-themes.mjs";
import { clampFocus, createFollowCamera, fitFollowView, playFootprint, poseFor, viewClass, viewFootprint } from "./camera.mjs";
import { ARENA_FLOW, createArenaFlow } from "./flow.mjs";
import { createArenaCheckpoint, sameArenaCheckpointMutators } from "./checkpoint.mjs";
import { createArenaHud } from "./hud.mjs";
import { createMinimap } from "./minimap.mjs";
import { createOrders } from "./orders.mjs";
import { createArenaInput } from "./input.mjs";
import { MAP_LABELS, createCampaignMenu } from "./campaign-map.mjs";
import { LOADOUT_LABELS, createLoadoutCard, loadoutCardModel } from "./loadout-card.mjs";
import { createLoadoutFx } from "./loadout-fx.mjs";
import { createFieldFx } from "./field-fx.mjs";
import { createSpecialistFx, rampShare } from "./specialist-fx.mjs";
import { createMissionFx } from "./mission-fx.mjs";
import { createHoldRing, hasHoldRing } from "./hold-ring.mjs";
import { CARD_FX, cardsAhead, createCardFx } from "./card-fx.mjs";
import { createCompanionView } from "./companion-view.mjs";
import { loadOrdnanceModels } from "./ordnance-models.mjs";
import { ORDNANCE_VIEW, createOrdnanceView } from "./ordnance-view.mjs";
import { createDroneView } from "./drone-view.mjs";
import { blendPose, createFixedLoop } from "./loop.mjs";
import { createPickScreen } from "./pick-screen.mjs";
import { countMeshes, createFrameStats, installPassCounter, meshGroups } from "./readout.mjs";
import { ARENA_SCREEN_LABELS, arenaIntroModel, arenaRefusalModel, arenaResultsModel, createArenaScreens, outcomeCause, serviceModel, showStageRefusal } from "./screens.mjs";
import { ARENA_SESSION, cameraBasis, createArenaSession, hudInput, offeredCards, screenToGround, sessionFromSim, worldToScreen } from "./session.mjs";
import { paintById, paintPalette } from "./paints.mjs";
import { CHAPTER_SEEN, createArenaRecords } from "./records.mjs";
import { createShadowFollow, shadowSpec } from "./shadow-follow.mjs";
import { createShots, inputBusy } from "./shots.mjs";
import { DAY_PARAM, RUN_PARAM, mapHref, routeStage, runHref, stageHref, stagePageTitle, storyHref } from "./stage-route.mjs";
import { createBars } from "./bars.mjs";
import { createBaseViews } from "./bases.mjs";
import { allyKind, createSideTags } from "./sides.mjs";
import { createStory } from "./story.mjs";
import { STORY_LABELS, createStoryLayer } from "../story/layer.mjs";
import { poolBudget, stageRoster } from "./tank-roster.mjs";
import { createTankPool, createTankView } from "./tank-view.mjs";
import { loadUnitModels } from "./unit-models.mjs";
import { anchorTank, createArenaTeaching, createHintLayer } from "./teaching.mjs";
import { createStormView } from "./weather-view.mjs";
import { createDuelLines } from "./duel-lines.mjs";
import { createMarshalRacks } from "./marshal-racks.mjs";
import { createShellingMark } from "./shelling.mjs";
import { createCrownView } from "./crown-view.mjs";
import { createHiveView } from "./hive-view.mjs";
import { SWARM_KIND, createWaspView } from "./wasp-view.mjs";
import { createTelegraphs } from "./telegraph.mjs";
import { createTowerView } from "./tower-view.mjs";
import { createTurretView } from "./turret-view.mjs";
import { TRAIN_TOP, createTrainView, isTrainCar } from "./train-view.mjs";
import { createWorldView } from "./world-view.mjs";
import { nearestLamps } from "./lamps.mjs";
import { RIVER_LOOKS } from "./river.mjs";
import { CITADEL_LOOKS } from "./citadel.mjs";
import { SIEGE_LOOKS, createAlarm } from "./siege.mjs";
import { createFogWeather } from "./weather.mjs";

export const ARENA_GAME = Object.freeze({
  maxFrameSeconds: 0.25,
  lamp: Object.freeze({ height: 2.2, color: Object.freeze([1, 0.72, 0.4]), intensity: 34, range: 9 }),
  lampRefreshMeters: 4,
  lampFadeSeconds: 0.55,
  threatRadius: 14,
  threatCount: 4,
  supply: Object.freeze({ size: 1.1, color: 0x2f8f6a, lift: 0.55, spin: 1.4 }),
  pauseKeys: Object.freeze(["Escape", "KeyP"]),
  gpuErrorGraceFrames: 3,
  tremor: Object.freeze({ every: 0.18, strength: 0.055, buzz: 120 }),
});

const ARENA_KITS = Object.freeze({
  desert: Object.freeze({ stage: DESERT_PROVING_STAGE, title: "沙丘试车场", hours: Object.freeze({ 3: "sun", 4: "sunset" }) }),
  river: Object.freeze({ stage: RIVER_PROVING_STAGE, title: "河湾试车场", hours: Object.freeze({ 5: "sunset", 6: "moon" }), looks: Object.freeze({ 5: "fort", 6: "forest" }) }),
  citadel: Object.freeze({ stage: CITADEL_PROVING_STAGE, title: "铸城试车场", hours: Object.freeze({ 7: "cloud", 8: "moon" }), looks: Object.freeze({ 7: "forecourt", 8: "foundry" }) }),
  siege: Object.freeze({ stage: SIEGE_PROVING_STAGE, title: "围港试车场", hours: Object.freeze({ 9: "moon", 10: "flame" }), looks: Object.freeze({ 9: "harbour", 10: "siege" }) }),
});

const params = new URLSearchParams(window.location.search);

const PROVING_STAGES = Object.freeze(Object.fromEntries(
  [PROVING_STAGE, ESCORT_PROVING, BREACH_PROVING, HOLD_PROVING, LANE_STAGE, RESCUE_STAGE, INTERCEPT_STAGE].map((stage) => [stage.id, stage]),
));

function stageFace({ stage, number, title, hour, theme, track }) {
  return { stage, number, level: number, title, hour, theme, track };
}

function chosenStage(records) {
  const kit = ARENA_KITS[params.get("kit")] ?? null;
  if (!kit) {
    const proving = PROVING_STAGES[params.get("stage")] ?? null;
    if (proving) return { stage: proving, number: null, level: proving.level, theme: proving.level, track: proving.level, title: proving.name, hour: "sun", next: null, last: false };
    const run = params.get(RUN_PARAM);
    if (run === "gauntlet") return { gauntlet: true };
    const tale = run === "story" ? records.story().entry : null;
    if (tale === null && !params.has("stage")) return { map: true };
    const route = routeStage(tale === null ? window.location.search : stageHref("", tale.number));
    if (route.entry === null) return { refused: route };
    return { ...stageFace(route.entry), tale, next: route.next, last: route.last };
  }
  const levels = Object.keys(kit.hours).map(Number);
  const asked = Number(params.get("theme"));
  const level = levels.includes(asked) ? asked : levels[0];
  return { stage: kit.stage, number: null, level, theme: level, track: level, title: kit.title, hour: kit.hours[level], look: kit.looks?.[level], next: null, last: false };
}
const passCounter = installPassCounter(window);
const log = [];
const report = { state: "boot", log };
window.__arena = report;

function note(type, detail = {}) {
  log.push({ type, t: Math.round(performance.now()), ...detail });
  if (log.length > 400) log.shift();
}

function phaseFromParams(stage) {
  const value = Number(params.get("phase"));
  return Number.isInteger(value) && value >= 1 && value <= stage.phases.length ? value - 1 : 0;
}

function seedFromParams() {
  const value = Number(params.get("seed"));
  return Number.isInteger(value) && value > 0 ? value : ((Date.now() % 100000) + 1);
}

function difficultyFromParams(records) {
  const asked = params.get("difficulty");
  return asked !== null && difficultyKey(asked) === asked ? asked : records.difficulty();
}

function autosaveEnabled() {
  const value = params.get("save") ?? params.get("autosave");
  return value !== "0" && value !== "off" && value !== "false";
}

function dayFromParams() {
  const raw = params.get(DAY_PARAM);
  return typeof raw === "string" && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(raw.trim()) ? gauntletDay(raw.trim()) : null;
}

function slopeOf(shell) {
  const flown = Math.min(1, (SHELL.range - shell.range) / ORDNANCE_VIEW.slope);
  const from = shell.from ?? 0;
  return from + ((shell.high ? COPTER.air.cruise : 0) - from) * flown;
}

function ordnanceInFlight(state) {
  const shells = [];
  const rockets = [];
  const grenades = [];
  for (const shell of state.shells.shells) {
    if (shell.kind === "rocket") rockets.push({ id: `rocket:${shell.id}`, x: shell.x, y: shell.y, altitude: shell.h + ORDNANCE_VIEW.rocket.lift, dx: shell.dx, dy: shell.dy, dAltitude: 0, scale: ORDNANCE_VIEW.scale.rocket, burst: shell.splash });
    else shells.push(shell.from > 0 || shell.high ? { ...shell, h: shell.h + slopeOf(shell) } : shell);
  }
  for (const lob of state.lobs) {
    const pose = lobPose(lob);
    if (pose.kind === "grenade") grenades.push({ id: `grenade:${pose.id}`, position: { x: pose.x, y: pose.h, z: pose.y }, scale: ORDNANCE_VIEW.scale.grenade });
    else shells.push(pose);
  }
  return { shells, rockets, grenades };
}

function hudEvent(event) {
  if (event.type === "phase-changed") return { ...event, phase: event.phase + 1 };
  return event;
}

function playInsets(hud, stick, viewport) {
  const top = hud.band.getBoundingClientRect().bottom;
  let edge = viewport.h;
  for (const element of [stick, hud.fire]) {
    const rect = element?.getBoundingClientRect();
    if (rect && rect.height > 0 && rect.top < edge) edge = rect.top;
  }
  return { top: top / viewport.h, bottom: (viewport.h - edge) / viewport.h };
}

function protectedRect(hud, viewport) {
  const band = hud.band.getBoundingClientRect();
  const top = Math.round(band.bottom) + 8;
  const bottom = viewport.h - 24;
  return { x: 24, y: top, w: Math.max(80, viewport.w - 48), h: Math.max(80, bottom - top) };
}

function createSupplyCrate(scene) {
  const material = new MeshStandardMaterial({ color: ARENA_GAME.supply.color, roughness: 0.6, metalness: 0.2, emissive: 0x0d3a2a });
  const mesh = new Mesh(uv2BoxGeometry(ARENA_GAME.supply.size, ARENA_GAME.supply.size, ARENA_GAME.supply.size), material);
  mesh.name = "arena:supply";
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  stow(scene, mesh);
  let shown = false;
  return {
    sync(drop, height, time) {
      const want = drop !== null && drop !== undefined && drop.phase === "ground";
      if (want !== shown) {
        shown = want;
        if (want) enter(scene, mesh);
        else leave(mesh);
      }
      if (!want) return;
      mesh.position.set(drop.x, height(drop.x, drop.y) + ARENA_GAME.supply.lift, drop.y);
      mesh.rotation.y = time * ARENA_GAME.supply.spin;
    },
    get shown() {
      return shown;
    },
  };
}

function pickupView(state) {
  const p = state.player;
  return {
    time: state.time,
    bonuses: state.pickups.pickups.map((q) => ({ id: q.id, x: q.x, y: q.y, type: q.type, bonusType: q.type, age: q.age, lifetime: q.lifetime })),
    player: state.alive ? { x: p.x, y: p.y, invincible: p.invincible > 0 ? p.invincible : 0, invincibleSource: p.invincibleSource ?? null } : null,
    enemies: state.enemies.map((t) => ({ id: t.id, x: t.x, y: t.y, alive: true, direction: { x: t.fx, y: t.fy }, carrier: t.carrier ?? null, frozen: t.frozen === true })),
  };
}

async function main() {
  const records = createArenaRecords({ search: window.location.search });
  const chosen = chosenStage(records);
  if (chosen.refused || chosen.map) bindEventGuards(window);
  if (chosen.refused) {
    document.title = stagePageTitle(ARENA_SCREEN_LABELS.unknownStage);
    showStageRefusal(document.getElementById("screens"), arenaRefusalModel(chosen.refused));
    document.body.dataset.screen = "refused";
    Object.assign(report, { state: "refused", asked: chosen.refused.asked });
    return;
  }
  if (chosen.map) {
    document.title = stagePageTitle(MAP_LABELS.title);
    const bgm = createBgm();
    bgm.prepare(["title"]);
    bgm.play("title");
    const tales = createStoryLayer({ document, records, onTalk: bgm.setTalking });
    for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, () => bgm.unlock(), true);
    document.addEventListener("visibilitychange", () => bgm.setBackgrounded(document.visibilityState === "hidden"));
    const map = createCampaignMenu(document.getElementById("screens"), {
      records,
      tales,
      gauntlet: () => ({ ...records.gauntlet(), day: dayFromParams() ?? gauntletDay() }),
      onStory: (entry) => tales.prologue(entry, () => window.location.assign(storyHref(window.location.search))),
      onStart: (number) => window.location.assign(stageHref(window.location.search, number)),
      onGauntlet: () => window.location.assign(runHref(window.location.search)),
    });
    document.body.dataset.screen = "map";
    Object.assign(report, { state: "map", map: map.state(), tales });
    window.__arenaMap = map;
    return;
  }
  let gauntlet = null;
  if (chosen.gauntlet) {
    const day = dayFromParams();
    const stored = records.loadRun();
    const resumable = stored !== null && (day === null || stored.day.key === day.key);
    gauntlet = resumable ? createGauntlet({ state: stored }) : createGauntlet({ day: day ?? gauntletDay() });
    if (gauntlet.entry() === null || gauntlet.outcome !== null) gauntlet = createGauntlet({ day: day ?? gauntletDay() });
    const entry = gauntlet.entry();
    Object.assign(chosen, {
      ...stageFace(entry),
      stage: gauntlet.stage(),
      title: `${ARENA_SCREEN_LABELS.gauntlet} · ${entry.title}`,
      next: null,
      last: false,
    });
    note("gauntlet", { day: gauntlet.day.key, index: gauntlet.index, resumed: stored !== null, mutators: [...gauntlet.day.mutators] });
  }
  document.title = stagePageTitle(chosen.title);
  const canvas = document.getElementById("scene");
  const hudRoot = document.getElementById("arena-hud");
  const screensRoot = document.getElementById("screens");
  const teachingRoot = document.getElementById("teaching");
  const pickRoot = document.getElementById("pick");
  const stickZone = document.getElementById("stick-zone");
  const stickEl = document.getElementById("stick");
  const stickBase = stickEl.querySelector(".stick-base");
  const stickNub = stickEl.querySelector(".stick-nub");

  const quality = createQuality({ search: window.location.search, setting: records.quality(), device: readDevice(window), memory: records.qualityMemory });
  const viewShortSide = () => Math.min(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
  const screenShort = Math.min(window.screen?.availWidth ?? 0, window.screen?.availHeight ?? 0);
  const shadowMapSize = Math.min(
    Math.max(screenShort, viewShortSide()) >= ARENA_VIEW.camera.largeScreen.minShortSide ? ARENA_VIEW.shadow.large.mapSize : ARENA_VIEW.shadow.mapSize,
    quality.preset.shadowMapSize,
  );
  const audio = createAudio();
  audio.prepare();
  const unitModels = Promise.all([loadUnitModels(), loadOrdnanceModels()]);
  let lookBroken = false;
  let lookPass = null;
  let live = false;
  let staleQuality = false;
  const fallBack = () => {
    if (!quality.fallback()) return false;
    staleQuality = !live;
    if (live) applyQuality("quality-fallback");
    return live;
  };
  let renderFailure = null;
  const gpu = { errors: 0, lost: null, droppedAt: null };
  const frameNow = () => {
    try {
      return engine.get_frame_counter();
    } catch {
      return 0;
    }
  };
  const failRender = (detail) => {
    if (renderFailure !== null) return;
    renderFailure = detail;
    note("render-failure", { detail });
    if (live) {
      checkpoint.writeCheckpoint();
      if (flow.running()) flow.togglePause();
    }
    showBootError(renderErrorText(detail), document, () => window.location.reload());
  };
  const dropLook = (reason) => {
    if (lookBroken) return;
    lookBroken = true;
    gpu.droppedAt = frameNow();
    note("look-fallback", { reason });
    if (!fallBack() && lookPass?.look) lookPass = installLook(theme.look);
  };
  watchGpuDevices(window, (event) => {
    note(event.type, event);
    if (event.type === "gpu-error") {
      gpu.errors += 1;
      if (!lookBroken) dropLook(`${event.kind}: ${event.message}`);
      else if (frameNow() > gpu.droppedAt + ARENA_GAME.gpuErrorGraceFrames) failRender(`WebGPU ${event.kind} error: ${event.message}`);
    } else if (event.reason !== "destroyed") {
      gpu.lost = event;
      failRender(`GPU device lost (${event.reason}) ${event.message}`);
    }
  });
  skipOutputDither(window);
  await engine.default();
  const shadowMap = requestShadowMapSize(engine, shadowMapSize);
  const renderer = new WebGPURenderer({ canvas, engine });
  await renderer.init();
  engine.set_keyboard_input_enabled(false);
  const drawRoute = requestDrawRoute(engine);
  const app = new App({ renderer });
  const camera = new PerspectiveCamera(ARENA_VIEW.camera.fov, 1, ARENA_VIEW.camera.near, ARENA_VIEW.camera.far);
  app.setCamera(camera);

  const lightPool = createLightPool(engine, quality.preset);
  const theme = { ...stageTheme(chosen.theme), lamps: [] };
  theme.fog = { ...theme.fog, density: theme.fog.density / ARENA_VIEW.camera.viewScale };
  const shadow = createShadowFollow(engine, { sun: theme.sun, ...shadowSpec(viewClass(viewShortSide())), mapSize: shadowMapSize });
  let lighting = applyStageTheme(engine, theme, quality.preset);
  function installLook(overrides) {
    const result = applyLookSafe(engine, lookBroken ? { ...quality.preset, look: false } : quality.preset, overrides);
    if (result?.fallback) {
      lookBroken = true;
      note("look-fallback", { reason: "composer", ...result.fallback });
      fallBack();
    }
    return result;
  }
  lookPass = installLook(theme.look);
  let lookVeil = 0;
  shadow.frame();
  const stormView = createStormView(engine, theme.fog);

  const mutators = gauntlet ? [] : normalizeMutators(params.get("mut") ?? "", { medals: records.medals() });
  const stage = mutators.length === 0 ? chosen.stage : applyMutators(chosen.stage, mutators);
  const freshSession = (loadout, seed) => {
    const levels = arsenalLevels(records.stars());
    const { rank } = records.service(loadout.hull);
    if (gauntlet) return sessionFromSim(gauntlet.begin({ loadout, levels, rank }));
    const build = chosen.number === null ? [] : records.build(chosen.stage.id);
    return createArenaSession(stage, { seed, loadout, phase: phaseFromParams(stage), difficulty: difficultyFromParams(records), levels, build, rank });
  };
  const companionsOut = COMPANION_IDS.filter((who) => companionStaysOut(stage, who));
  let session = freshSession(records.loadout(), seedFromParams());
  const arena = session.sim.ctx.compiled;
  const height = (x, y) => heightAt(session.sim.ctx.world, x, y);
  const look = chosen.look ?? stage.arena.look ?? stage.arena.biome;
  const lampLook = (RIVER_LOOKS[look] ?? CITADEL_LOOKS[look] ?? SIEGE_LOOKS[look])?.lamp ?? ARENA_GAME.lamp;
  const lampStyle = { ...lampLook, intensity: lampLook.intensity * theme.lampGain };
  const pool = createTankPool({ scene: app.scene, height, look, ...poolBudget(crewedStage(stage), records.companions().open.length > 0 ? 1 : 0) });
  const worldView = createWorldView({ scene: app.scene, arena, lightPool, quality, look, tanks: pool, outposts: session.markers().outposts, playerPalette: () => paintPalette(paintById(records.paint())) });
  const baseViews = createBaseViews(app.scene, { stage, height, explosions: worldView.explosions });
  let bars = stage.aces > 0 || session.sim.state.allies || baseViews.sites.length > 0 || stage.phases.some((phase) => phase.objective.captives) ? createBars(app.scene, { height, bases: baseViews.sites.length }) : null;
  const sideTags = createSideTags();
  const weather = createFogWeather(engine, { arena, base: theme.fog });
  const alarm = createAlarm(engine, { arena, base: theme.grade });
  const pickupFx = createPickupFx(app.scene, { groundTop: 0 });
  await unitModels;
  const roster = stageRoster(crewedStage(stage), session.poses().map((p) => p.kind).filter((kind) => kind !== SWARM_KIND));
  pool.prepare(roster);
  const playerViews = new Map();
  const playerViewFor = (kind) => {
    const paint = paintById(records.paint());
    if (!playerViews.has(kind)) playerViews.set(kind, createTankView({ kind, id: 0, label: `player-${kind}`, height, paint }));
    const view = playerViews.get(kind);
    view.repaint(paint);
    return view;
  };
  let playerKind = session.sim.state.loadout.hull;
  let playerView = playerViewFor(playerKind);
  const loadoutFx = createLoadoutFx(app.scene, { height });
  const specialistFx = createSpecialistFx(app.scene, { height });
  const missionFx = createMissionFx(app.scene, { height, lights: lightPool });
  const fieldFx = createFieldFx(app.scene, { height });
  const ordnance = createOrdnanceView(app.scene, { explosions: worldView.explosions, height });
  const turretView = createTurretView(app.scene, { explosions: worldView.explosions, height });
  const towerView = createTowerView(app.scene, { spot: towerOf(stage, arena), explosions: worldView.explosions, lightPool });
  let companionView = null;
  let cardFx = null;
  const droneView = createDroneView(app.scene, { height });
  const crate = createSupplyCrate(app.scene);
  const shelling = createShellingMark(app.scene, { height, name: "gunboat" });
  const duelLines = createDuelLines(app.scene, { height });
  const marshalRacks = createMarshalRacks(app.scene);
  const crownView = createCrownView(app.scene, { height });
  const crownShelling = createShellingMark(app.scene, { height, name: "crown", radius: CROWN.barrage.blast, warn: CROWN.barrage.warn });
  const trainView = roster.train ? createTrainView(app.scene, { arena, rail: stage.arena.boss.rail, height, pool, explosions: worldView.explosions }) : null;
  const holdRing = hasHoldRing(stage) ? createHoldRing(app.scene, { height }) : null;
  const hiveView = createHiveView(app.scene, { height, lake: roster.hive ? stage.arena.boss.lake : null, dry: (x, y) => !arena.water.some((w) => w.depth === "deep" && pointInShape(w.shape, x, y)) });
  const waspView = createWaspView(app.scene, { height });
  pickupFx.prepare();
  loadoutFx.prepare();
  specialistFx.prepare(Object.keys(roster));
  missionFx.prepare(stage);
  fieldFx.prepare();
  droneView.prepare(2);
  shelling.prepare();
  if (roster.warden || roster.marshal || roster.hive) duelLines.prepare();
  if (roster.hive) hiveView.prepare();
  if (roster.hive || roster["drone-truck"] || stage.events?.includes("raid")) waspView.prepare();
  if (roster.marshal) marshalRacks.prepare();
  if (roster.crown) {
    crownView.prepare();
    crownShelling.prepare();
  }
  trainView?.prepare();
  holdRing?.prepare();
  const feedback = createCameraFeedback();
  const shots = createShots();

  const hud = createArenaHud(hudRoot);
  const minimap = createMinimap(hudRoot, arena, theme.palette);
  const flow = createArenaFlow({ introSeconds: Infinity });
  const teaching = createArenaTeaching({ records });
  const hints = createHintLayer(teachingRoot);
  const bgm = createBgm({ mix: () => audio.mixBus() });
  bgm.play("title");
  const tales = createStoryLayer({
    document,
    records,
    mix: () => audio.mixBus(),
    onTalk(on) {
      bgm.setTalking(on);
      audio.setTalking(on);
    },
    stage: gauntlet === null && chosen.number !== null ? chosen.stage.id : null,
  });
  const story = createStory({ scripts: tales.scripts, onScene: () => interlude("scene") });

  let viewport = { w: Math.max(1, canvas.clientWidth), h: Math.max(1, canvas.clientHeight) };
  let fit = fitFollowView({ aspect: viewport.w / viewport.h, shortSide: Math.min(viewport.w, viewport.h), play: playInsets(hud, stickEl, viewport) });
  let follow = createFollowCamera({ outline: arena.outline, fit, start: session.sim.state.player });
  let pose = follow.snap(session.sim.state.player);
  let basis = cameraBasis({ position: pose.position, target: pose.target, fov: fit.fov, aspect: fit.aspect });
  let lastPlayer = { x: session.sim.state.player.x, y: session.sim.state.player.y, h: session.sim.state.player.h };
  let lastHeading = null;
  let lastCharges = null;

  const firstModel = arenaHudModel(hudInput(session.sim, { stageLabel: chosen.title, level: chosen.level }), {
    project: (x, y) => worldToScreen(basis, x, y, height(x, y), viewport),
    protectedRect: { x: 0, y: 0, w: viewport.w, h: viewport.h },
    viewport,
  });
  hud.render({ ...firstModel, buttons: [...firstModel.buttons, { key: "ability", name: "地雷", icon: "shell", charges: 0, maxCharges: 3, usable: false }] });
  hud.render(firstModel);

  const input = createArenaInput({
    target: window,
    root: document.body,
    orders: createOrders({
      simulation: () => flow.screen === "play" ? session.sim : null,
      project: (x, y, h) => worldToScreen(basis, x, y, h, viewport),
      unproject: (x, y) => {
        const point = screenToGround(basis, x, y, viewport, lastPlayer.h);
        return point && screenToGround(basis, x, y, viewport, height(point.x, point.y));
      },
      onEmpty: () => hud.empty(),
      onShielded: (base) => hud.say({ icon: "lock", tone: "info", text: ARENA_HUD_LABELS.shielded(base.name) }),
      onCaptive: (tank) => hud.say({ icon: "heart", tone: "info", text: ARENA_HUD_LABELS.captive(tank.name ?? ARENA_SESSION.captiveLabel) }),
    }),
    controls: { field: canvas, move: stickZone, fire: hud.fire, support: hud.buttons.get("support")?.element ?? null, ability: hud.buttons.get("ability")?.element ?? null, command: hud.companion },
  });

  const pick = createPickScreen(pickRoot, {
    target: window,
    onPick: (index) => {
      input.reset();
      input.setPick(index);
      note("pick", { index });
    },
  });

  const coarse = window.matchMedia?.("(pointer: coarse)").matches === true;
  if (coarse) document.body.dataset.touch = "true";
  const pending = [];
  const medalEvents = [];
  const telegraphs = createTelegraphs();
  let loop = null;
  let lampAnchor = null;
  let lastTremor = -Infinity;
  const leverSpots = stage.arena.boss?.rail?.spurs.map((spur) => spur.lever) ?? [];
  let outcomeShown = null;
  let outcomeShot = false;
  let dofOn = false;
  let muted = false;

  function makeLoop() {
    return createFixedLoop({
      dt: SIM.dt,
      step: () => {
        const events = session.step(input.action());
        for (const event of events) {
          pending.push(event);
          if (medalEventMatches(event, stage.medals ?? [])) medalEvents.push(event);
        }
        checkpoint.afterStep(events);
      },
      capture: () => session.poses(),
    });
  }

  function releaseAll() {
    for (const view of [...pool.active.values()]) pool.release(view);
    playerView.park();
    droneView.park();
  }

  function readyCompanion() {
    for (const view of [...pool.active.values()]) pool.release(view);
    companionView?.clear();
    const { companion } = session.sim.state;
    if (!companion) return;
    pool.prepare({ [allyKind(companion.who)]: 1 });
    bars ??= createBars(app.scene, { height, bases: baseViews.sites.length });
    companionView ??= createCompanionView(app.scene, { height });
  }

  function readyCards() {
    if (cardFx !== null || !cardsAhead(session.sim.state)) return;
    cardFx = createCardFx(app.scene, { explosions: worldView.explosions, height });
    worldView.fires.prepare(CARD_FX.fires);
    pickupFx.prepareFrosts(CARD_FX.frosts);
  }

  function settleSession() {
    shots.skip();
    readyCompanion();
    readyCards();
    pending.length = 0;
    medalEvents.length = 0;
    telegraphs.clear();
    shelling.clear();
    duelLines.clear();
    marshalRacks.clear();
    crownView.clear();
    crownShelling.clear();
    trainView?.clear();
    holdRing?.clear();
    hiveView.clear();
    waspView.clear();
    baseViews.clear();
    sideTags.clear();
    for (const event of session.opening) {
      pending.push(event);
      if (medalEventMatches(event, stage.medals ?? [])) medalEvents.push(event);
    }
    loop = makeLoop();
    const kind = session.sim.state.loadout.hull;
    if (kind !== playerKind) {
      playerView.park();
      playerKind = kind;
      playerView = playerViewFor(kind);
      pool.prepare({ [kind]: 1 });
    }
    follow = createFollowCamera({ outline: arena.outline, fit, start: session.sim.state.player });
    pose = follow.snap(session.sim.state.player);
    playerView.enterScene(app.scene);
  }

  function continueSaved() {
    const result = checkpoint.continueSaved();
    note(result.restored ? "continue-restored" : "continue-missing", { tick: result.tick ?? null });
    return result.restored;
  }

  function showIntro() {
    const touch = document.body.dataset.touch === "true" || coarse;
    const model = loadoutCardModel({ loadout: session.sim.state.loadout, stars: records.stars(), medals: gauntlet ? null : records.medals(), mutators, service: records.service, companions: { ...records.companions(), out: companionsOut }, paint: records.paint(), paints: records.paints() });
    let content = card.render(model);
    let hint = touch ? LOADOUT_LABELS.hintTouch : LOADOUT_LABELS.hintKeys;
    const summary = checkpoint.summary();
    if (summary !== null) {
      const wrap = document.createElement("div");
      wrap.className = "arena-intro-actions";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button-primary arena-continue";
      button.textContent = summary.label;
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        continueSaved();
      });
      wrap.append(button, content);
      content = wrap;
      if (!touch) hint = `${hint} · ${ARENA_SCREEN_LABELS.continueHint}`;
    }
    const fixed = gauntlet
      ? gauntlet.day.mutators.map((id) => {
          const choice = mutatorChoice(id);
          return { id, icon: choice.icon, name: choice.name, multiplier: choice.multiplier };
        })
      : [];
    screens.showIntro(arenaIntroModel(stage, { title: chosen.title, hour: chosen.hour, mutators: fixed, build: session.sim.state.upgrades.picked }), { card: content, hint });
  }

  function interlude(screen) {
    flow.interlude(screen);
    screens.sync(screen);
    document.body.dataset.screen = screen;
  }

  function openIntro() {
    flow.restart();
    screens.sync("intro");
    document.body.dataset.screen = "intro";
    showIntro();
  }

  function openStory(entry) {
    if (checkpoint.summary() !== null) {
      openIntro();
      return;
    }
    const opening = () => story.play("opening", entry, openIntro);
    const chapter = chapterOf(entry);
    if (!opensChapter(entry) || !records.markSeen(`${CHAPTER_SEEN}${chapter.id}`)) {
      opening();
      return;
    }
    story.play("chapter", entry, () => {
      interlude("chapter");
      screens.showChapter(tales.chapterCard(chapter), opening);
    });
  }

  function start(seed, { restore = null, fresh = false, tale = null } = {}) {
    if (loop !== null || restore !== null) {
      session = restore === null
        ? freshSession(records.loadout(), seed)
        : createArenaSession(stage, { sim: restore.arena });
      worldView.reset();
      pickupFx.clear();
      loadoutFx.clear();
      specialistFx.clear();
      missionFx.clear();
      fieldFx.clear();
      ordnance.clear();
      towerView.clear();
      turretView.clear();
      cardFx?.clear();
      releaseAll();
      hints.clear();
      teaching.reset();
      pick.hide();
      input.reset();
      lampAnchor = null;
    }
    settleSession();
    tales.reset(session.sim.state);
    outcomeShown = null;
    outcomeShot = false;
    lastTremor = -Infinity;
    lastHeading = null;
    lastCharges = null;
    if (restore !== null) {
      medalEvents.length = 0;
      medalEvents.push(...restore.medalEvents);
      const resumeTo = restore.arena.state.upgrades.drop?.phase === "offer" ? "pick" : "play";
      flow.restore(restore.screen, { resumeTo });
      note("restore", { level: restore.level, screen: restore.screen, stageStart: restore.stageStart, sourceVersion: restore.sourceVersion });
    } else {
      if (fresh) checkpoint.clear();
      if (tale === null) openIntro();
      else openStory(tale);
    }
    note("start", { seed: session.seed, loadout: { ...session.sim.state.loadout } });
  }

  function restoreSnapshot(snapshot) {
    const hydrated = hydrateArenaCampaignSnapshot(snapshot);
    if (hydrated.stage !== chosen.stage.id) return false;
    start(null, { restore: hydrated });
    return true;
  }

  function objectivePoint() {
    const { state } = session.sim;
    const foeHq = state.strongpoints.find((s) => s.base === "foe" && s.form === "hq");
    if (foeHq) return { x: foeHq.x, y: foeHq.y };
    const marker = state.objective?.markers?.[0];
    if (marker) return { x: marker[0], y: marker[1] };
    if (state.beacon) return { x: state.beacon.x, y: state.beacon.y };
    const beacon = arena.markers?.beacon;
    return beacon ? { x: beacon[0], y: beacon[1] } : null;
  }

  function begin(next) {
    if (flow.screen !== "intro") return false;
    const kit = records.setLoadout(next, { out: companionsOut });
    const current = session.sim.state.loadout;
    if (kit.hull !== current.hull || kit.gun !== current.gun || kit.support !== current.support || kit.drone !== (current.drone ?? LOADOUT.start.drone) || kit.companion !== current.companion) {
      session = freshSession(kit, session.seed);
      settleSession();
    }
    checkpoint.clear();
    card.close();
    flow.skip();
    checkpoint.writeCheckpoint();
    shots.flyover(objectivePoint(), pose);
    note("begin", { loadout: { ...kit } });
    return true;
  }

  function nextEntry() {
    return chosen.tale && !chosen.last ? records.story().entry : chosen.next;
  }

  const card = createLoadoutCard({
    onChange: (next) => {
      note("loadout-change", { ...next });
      records.setPaint(next.paint);
      playerView.repaint(paintById(records.paint()));
      const nextMutators = next.mutators ?? [];
      if (nextMutators.length !== mutators.length || nextMutators.some((id, i) => mutators[i] !== id)) {
        records.setLoadout(next, { out: companionsOut });
        const p = new URLSearchParams(window.location.search);
        if (nextMutators.length > 0) p.set("mut", nextMutators.join(","));
        else p.delete("mut");
        window.location.assign(`?${p}`);
      }
    },
    onStart: (next) => begin(next),
  });

  const screens = createArenaScreens(screensRoot, {
    onResume: () => {
      if (renderFailure === null) flow.togglePause();
      else window.location.reload();
    },
    onPause: () => flow.togglePause(),
    onRestart: () => {
      if (gauntlet) {
        records.clearRun();
        window.location.assign(runHref(window.location.search));
        return;
      }
      start(seedFromParams() + Math.floor(Math.random() * 1000), { fresh: true });
    },
    onMenu: () => window.location.assign(mapHref(window.location.search)),
    quality: { value: quality.setting, onChange: (key) => chooseQuality(key) },
    storyRow: gauntlet === null ? tales.settings : null,
    onNext: () => {
      if (gauntlet) {
        note("next-stage", { run: "gauntlet", index: gauntlet.index + 1 });
        window.location.assign(runHref(window.location.search));
        return;
      }
      const next = nextEntry();
      if (next === null) {
        if (chosen.tale) story.play("closing", chosen.tale, () => window.location.assign(mapHref(window.location.search)));
        return;
      }
      note("next-stage", { from: chosen.number, to: next.number });
      const follows = next.stage.id === records.story().entry?.stage.id;
      const leave = () => window.location.assign(follows ? storyHref(window.location.search) : stageHref(window.location.search, next.number));
      if (chosen.tale) story.play("closing", chosen.tale, leave);
      else leave();
    },
  });

  function unlockAudio() {
    audio.unlock();
    bgm.unlock();
  }

  window.addEventListener("pointerdown", () => {
    unlockAudio();
  }, true);
  window.addEventListener("keydown", (event) => {
    unlockAudio();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (flow.screen === "chapter") {
      if (!event.repeat && screens.passChapter()) event.preventDefault();
      return;
    }
    if (flow.screen === "complete" && !event.repeat) screens.stay();
    if (flow.screen === "intro") {
      if (!event.repeat && event.code === "KeyC" && checkpoint.summary() !== null) {
        if (continueSaved()) event.preventDefault();
        return;
      }
      if (!event.repeat && card.key(event)) event.preventDefault();
      return;
    }
    if (ARENA_GAME.pauseKeys.includes(event.code) && !event.repeat) {
      if (flow.togglePause()) event.preventDefault();
      return;
    }
    if (event.code === "KeyM" && !event.repeat) {
      muted = !muted;
      audio.setMuted(muted);
      bgm.setMuted(muted);
      tales.setMuted(muted);
    }
  }, true);
  document.addEventListener("visibilitychange", () => {
    const hidden = document.visibilityState === "hidden";
    audio.setBackgrounded(hidden);
    bgm.setBackgrounded(hidden);
    if (hidden && flow.running()) flow.togglePause();
  });

  const checkpoint = createArenaCheckpoint({
    enabled: chosen.number !== null && gauntlet === null && autosaveEnabled(),
    stage: () => chosen.stage.id,
    accepts: (snapshot) => sameArenaCheckpointMutators(snapshot, mutators),
    current: () => ({ sim: session.sim, screen: flow.screen, medalEvents }),
    restore: restoreSnapshot,
  });

  function applyCamera() {
    feedback.applyToCamera(camera, { fov: fit.fov, aspect: fit.aspect, near: fit.near, far: fit.far, position: pose.position, target: pose.target });
    app.setCamera(camera);
    basis = cameraBasis({ position: pose.position, target: pose.target, fov: fit.fov, aspect: fit.aspect });
    const f = pose.footprint;
    shadow.update((f.minX + f.maxX) / 2, 0, (f.minZ + f.maxZ) / 2);
  }

  let committing = false;
  let wantCommit = false;
  let commits = 0;
  function flush() {
    if (committing) {
      wantCommit = true;
      return;
    }
    committing = true;
    commits += 1;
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

  function applyViewport() {
    const cssWidth = Math.max(1, canvas.clientWidth);
    const cssHeight = Math.max(1, canvas.clientHeight);
    const size = renderSize({ cssWidth, cssHeight, devicePixelRatio: window.devicePixelRatio || 1 }, quality.preset, quality.pixelScale, quality.handheld);
    renderer.setSize(size.width, size.height);
    viewport = { w: cssWidth, h: cssHeight };
    fit = fitFollowView({ aspect: cssWidth / cssHeight, shortSide: Math.min(cssWidth, cssHeight), play: playInsets(hud, stickEl, viewport) });
    pose = follow.refit(fit);
    shadow.reframe(shadowSpec(fit.class, viewFootprint(fit, ARENA_VIEW.shots.flyover.dolly), shadow.basis).half);
    applyCamera();
    flush();
  }
  let viewportScheduled = false;
  function scheduleViewport() {
    if (viewportScheduled) return;
    viewportScheduled = true;
    requestAnimationFrame(() => {
      viewportScheduled = false;
      applyViewport();
    });
  }

  function applyQuality(reason) {
    lighting = applyStageTheme(engine, theme, quality.preset);
    lookPass = installLook(theme.look);
    lookVeil = 0;
    weather.reset(theme.fog);
    alarm.reset(theme.grade);
    stormView.invalidate();
    lightPool.setQuality(quality.preset);
    shadow.frame();
    lampAnchor = null;
    applyViewport();
    note(reason, quality.snapshot());
  }

  function chooseQuality(key) {
    const kept = records.setQuality(key);
    if (quality.choose(kept)) applyQuality("quality-choice");
    return kept;
  }

  function refreshLamps(x, y) {
    if (session.sim.state.mutators?.blackout === true) return;
    if (lampAnchor && Math.hypot(lampAnchor.x - x, lampAnchor.y - y) < ARENA_GAME.lampRefreshMeters) return;
    lampAnchor = { x, y };
    lightPool.crossfadeLamps(nearestLamps(arena.view.lamps, x, y, lampStyle), ARENA_GAME.lampFadeSeconds);
  }

  start(session.seed, { tale: chosen.tale ?? null });
  document.body.dataset.screen = flow.screen;
  const chill = warm(app.scene);
  applyViewport();
  window.addEventListener("resize", scheduleViewport);
  window.addEventListener("orientationchange", scheduleViewport);
  refreshLamps(pose.focus.x, pose.focus.y);

  await app.commit();
  const clearedAt = engine.get_frame_counter();
  await new Promise((resolve) => {
    const wait = () => (engine.get_frame_counter() > clearedAt ? resolve() : requestAnimationFrame(wait));
    requestAnimationFrame(wait);
  });
  chill();
  live = true;
  if (staleQuality) applyQuality("quality-fallback");
  lighting = applyStageTheme(engine, theme, quality.preset);
  lookPass = installLook(theme.look);
  lookVeil = 0;
  weather.reset(theme.fog);
  alarm.reset(theme.grade);
  shadow.frame();
  stormView.invalidate();
  applyCamera();
  const ready = lookPass?.look ? composerReady(engine) : null;
  note("composer-ready", { ready });
  if (ready?.ok === false) dropLook(`composer: ${JSON.stringify(ready.unready ?? ready.error ?? null).slice(0, 300)}`);

  bgm.prepare(stageCues(chosen));
  const frames = createFrameStats();
  let lastTick = performance.now();
  let previousScreen = flow.screen;

  function blended(result) {
    const before = new Map(result.previous.map((p) => [p.id, p]));
    return result.current.map((p) => {
      const a = before.get(p.id);
      return a ? { ...blendPose(a, p, result.alpha), kind: p.kind, faction: p.faction, ...(p.air > 0 ? { air: p.air } : {}) } : p;
    });
  }

  function tankViewOf(id) {
    return id === playerView.id ? playerView : pool.active.get(id);
  }

  function withUnits(events) {
    return events.map((e) => {
      if (e.type !== "tank-destroyed") return e;
      const view = tankViewOf(e.target);
      const pose = view?.lastPose;
      return { ...e, variant: view?.kind ?? (waspView.has(e.target) ? SWARM_KIND : undefined), ...(pose?.air > 0 ? { altitude: pose.h } : {}) };
    });
  }

  function syncTanks(poses, events, seconds) {
    const live = new Set();
    const gone = new Set();
    for (const e of events) {
      if (e.type !== "tank-destroyed") continue;
      const view = tankViewOf(e.target);
      if (!view) continue;
      const { kind, lastPose } = view;
      if (pool.release(e.target)) gone.add(e.target);
      if (!isTrainCar(kind)) worldView.wreck(kind, lastPose);
    }
    for (const p of poses) {
      if (gone.has(p.id)) continue;
      if (p.kind === SWARM_KIND) continue;
      live.add(p.id);
      if (p.id === playerView.id) {
        if (!playerView.inScene) playerView.enterScene(app.scene);
        playerView.pose(p);
        continue;
      }
      let view = pool.active.get(p.id);
      if (!view) view = pool.acquire({ id: p.id, kind: p.kind });
      if (view) view.pose(p);
    }
    if (!live.has(playerView.id) && playerView.inScene) playerView.park();
    for (const [id, view] of [...pool.active]) if (!live.has(id)) pool.release(view);
    for (const e of events) {
      if (e.type === "shot-fired" && e.kind !== "drone") tankViewOf(e.owner)?.recoil();
    }
    playerView.update(seconds);
    for (const view of pool.active.values()) view.update(seconds);
  }

  function syncInputVisuals() {
    const st = input.state();
    if (st.stick) {
      const r = stickEl.getBoundingClientRect();
      const cx = (r.left + r.right) / 2;
      const cy = (r.top + r.bottom) / 2;
      stickBase.style.transform = `translate(${st.stick.ox - cx}px, ${st.stick.oy - cy}px)`;
      stickNub.style.transform = `translate(${st.stick.dx}px, ${st.stick.dy}px)`;
    } else {
      stickBase.style.transform = "translate(0px, 0px)";
      stickNub.style.transform = "translate(0px, 0px)";
    }
  }

  function creditService(state, keep = () => null) {
    const open = records.paints();
    const kept = keep();
    const score = state.score - (gauntlet?.entryScore ?? 0);
    const service = chosen.number === null && !gauntlet ? null : records.addService(state.loadout.hull, serviceXp({ score, won: state.outcome === "level-complete" }));
    const fresh = records.paints().filter((id) => !open.includes(id));
    note("service", { ...service, paints: fresh });
    return { kept, service: serviceModel(service, fresh) };
  }

  function onScreenChange(screen) {
    const { state } = session.sim;
    screens.sync(screen);
    if (screen === "complete" && outcomeShown === null) {
      outcomeShown = "complete";
      if (gauntlet) {
        const stageScore = state.score - gauntlet.entryScore;
        const { service } = creditService(state);
        gauntlet.settle(session.sim);
        const active = gauntlet.day.mutators.map((id) => {
          const choice = mutatorChoice(id);
          return { id, icon: choice.icon, name: choice.name, multiplier: choice.multiplier };
        });
        if (gauntlet.outcome === "cleared") {
          const best = records.recordGauntlet(gauntlet.result());
          records.clearRun();
          note("gauntlet-record", { best });
          screens.showResults(arenaResultsModel(state, { stageScore, service, mutators: active, newBestScore: best?.newBest === true }), { next: null, last: true, lastText: ARENA_SCREEN_LABELS.gauntletDone });
        } else {
          records.saveRun(gauntlet);
          screens.showResults(arenaResultsModel(state, { stageScore, service, mutators: active }), { next: { number: gauntlet.index + 1 }, last: false });
        }
      } else {
        const medalResults = evaluateMedals(medalEvents, state, stage.medals ?? [], records.stage(chosen.stage.id)?.medals);
        const earned = medalResults.filter((m) => m.earned).map((m) => m.id);
        const { kept: best, service } = creditService(state, () => (chosen.number === null ? null : records.recordClear(chosen.stage.id, { stars: state.result.stars, score: state.score, time: state.result.timeSeconds, medals: earned, build: state.upgrades.picked })));
        note("records", { stage: chosen.number, best, medals: earned });
        const active = mutators.map((id) => {
          const choice = mutatorChoice(id);
          return { id, icon: choice.icon, name: choice.name, multiplier: choice.multiplier };
        });
        const ending = chosen.tale && nextEntry() === null && tales.unseenClosing(chosen.tale) ? STORY_LABELS.ending : null;
        screens.showResults(arenaResultsModel(state, { ...(best ?? {}), service, medals: medalResults, mutators: active }), {
          next: nextEntry() ?? (ending === null ? null : chosen.tale),
          ending,
          last: chosen.tale ? nextEntry() === null : chosen.last,
          lastText: chosen.tale && records.story().entry === null ? ARENA_SCREEN_LABELS.storyDone : null,
          nextSeconds: chosen.tale ? ARENA_FLOW.nextSeconds : null,
        });
      }
    }
    if (screen === "over" && outcomeShown === null) {
      outcomeShown = "over";
      const { service } = creditService(state);
      if (gauntlet) {
        gauntlet.settle(session.sim);
        const best = records.recordGauntlet(gauntlet.result());
        records.clearRun();
        note("gauntlet-record", { best, outcome: gauntlet.outcome });
      }
      screens.showOver({ cause: outcomeCause(state), score: state.score, service });
    }
    bgm.setPaused(screen === "paused");
    if (screen === "paused") checkpoint.writeCheckpoint();
    document.body.dataset.screen = screen;
    if (screen !== "play") shots.skip();
    if (screen !== "play" && screen !== "pick") input.reset();
  }

  function tick(now) {
    try {
      const frameMs = now - lastTick;
      lastTick = now;
      frames.sample(now);
      passCounter?.endFrame();
      const seconds = Math.min(frameMs / 1000, ARENA_GAME.maxFrameSeconds);
      const { state } = session.sim;
      const result = loop.frame(flow.running() && !shots.blocksSim() ? seconds : 0);
      const offer = state.upgrades.drop?.phase === "offer";
      if (flow.screen === "chapter" && flow.clock >= ARENA_FLOW.chapterSeconds && !tales.talking()) screens.passChapter();
      const screen = flow.update(seconds, { outcome: state.outcome, offer });
      if (screen !== previousScreen) {
        note("screen", { from: previousScreen, to: screen, time: state.time });
        previousScreen = screen;
        onScreenChange(screen);
      }
      bgm.play(cueOf({ screen, track: chosen.track, duel: state.duel }));
      const events = turretView.tag(sideTags.tag(state, withUnits(pending.splice(0, pending.length))));
      telegraphs.note(events);
      for (const e of events) {
        if (flow.screen === "play" && (e.type === "boss-incoming" || (e.type === "enemy-spawned" && e.variant === "boss"))) shots.bossEntrance({ x: e.x, y: e.y }, pose);
        if (flow.screen === "play" && e.type === "prop-triggered" && e.state === "lit" && e.blast === undefined) shots.start("boss", { x: e.x, y: e.y }, pose);
      }
      if (!outcomeShot && flow.screen === "play" && (state.outcome === "level-complete" || state.outcome === "game-over")) {
        const kill = events.findLast((e) => e.fort?.form === "hq") ?? events.findLast((e) => e.type === "tank-destroyed");
        if (kill && Number.isFinite(kill.x) && Number.isFinite(kill.y)) {
          outcomeShot = true;
          shots.lastKill({ x: kill.x, y: kill.y }, pose);
        }
      }
      const poses = blended(result);
      syncTanks(poses, events, seconds);
      const player = poses.find((p) => p.id === playerView.id);
      if (player) lastPlayer = { x: player.x, y: player.y, h: player.h, tx: player.tx, ty: player.ty, vx: player.vx, vy: player.vy };
      const subject = player ?? { ...lastPlayer, tx: lastPlayer.tx ?? 0, ty: lastPlayer.ty ?? 1, vx: 0, vy: 0 };

      const markers = session.markers();
      const flight = ordnanceInFlight(state);
      worldView.frame({ dt: seconds, time: state.time, world: state.world, shells: flight.shells, events, markers });
      baseViews.frame({ dt: seconds, bases: state.strongpoints, events });
      loadoutFx.frame({ time: state.time, events });
      specialistFx.frame({ time: state.time, enemies: state.enemies, poses, events });
      missionFx.frame({ state, events });
      for (const t of state.enemies) if (t.unit === "transport") pool.active.get(t.id)?.lower(rampShare(t, state.time));
      fieldFx.frame({ time: state.time, field: state.field ?? null, enemies: state.enemies, poses });
      ordnance.frame({ dt: seconds, missiles: state.missiles.missiles, rockets: flight.rockets, grenades: flight.grenades, air: state.air, events });
      towerView.frame({ dt: seconds, events });
      turretView.frame({ dt: seconds, state, events });
      companionView?.frame({ dt: seconds, state, poses, events });
      cardFx?.frame({ dt: flow.running() ? seconds : 0, state, poses, events, morale: moraleOf(state) });
      droneView.frame({ drones: state.alive ? state.drones : null, player, time: state.time - (1 - result.alpha) * SIM.dt, targets: state.enemies });
      if (state.world.storm !== undefined) {
        const veil = veilLevel(stormView.frame(state.world.storm, subject.x, subject.y, Math.hypot(pose.position.x - pose.target.x, pose.position.y - pose.target.y, pose.position.z - pose.target.z)).k);
        if (veil !== lookVeil && quality.preset.look && !lookBroken) {
          lookVeil = veil;
          lookPass = installLook(veiledLook(theme.look, veil));
        }
      }
      pickupFx.sync(pickupView(state), seconds);
      pickupFx.triggerEvents(events);
      crate.sync(state.upgrades.drop, height, state.time);
      shelling.sync(state.gunboat?.sp > 0 ? state.gunboat.mark : state.rain?.mark ?? null, state.time);
      const duelBoss = state.duel?.boss != null ? state.enemies.find((t) => t.id === state.duel.boss) ?? null : null;
      duelLines.sync(duelBoss, state.time);
      marshalRacks.sync(duelBoss, duelBoss ? pool.active.get(duelBoss.id) ?? null : null, state.time);
      crownView.sync(duelBoss, duelBoss ? pool.active.get(duelBoss.id) ?? null : null, state.time);
      crownShelling.sync(duelBoss?.crown?.mark ?? null, state.time);
      trainView?.frame({ boss: duelBoss, poses, events, time: state.time, alpha: result.alpha, dt: flow.running() ? seconds : 0, viewOf: tankViewOf });
      holdRing?.frame(state.objective, markers.zones);
      const passing = flow.running() ? trainView?.near(subject.x, subject.y) ?? null : null;
      if (passing !== null && passing.level > 0.3 && state.time - lastTremor > ARENA_GAME.tremor.every) {
        lastTremor = state.time;
        feedback.trigger(ARENA_GAME.tremor.strength * passing.level);
      }
      if (events.some((e) => e.type === "train-rammed" && e.faction === "player")) navigator.vibrate?.(ARENA_GAME.tremor.buzz);
      hiveView.sync(duelBoss, duelBoss ? pool.active.get(duelBoss.id) ?? null : null, { time: state.time });
      waspView.sync([...(duelBoss?.hive?.swarm ?? []), ...(state.flights ?? []).flatMap((f) => f.wasps)], { time: state.time, poses });

      let threats = 0;
      for (const t of state.enemies) if (Math.hypot(t.x - subject.x, t.y - subject.y) < ARENA_GAME.threatRadius) threats += 1;
      feedback.triggerEvents(events);
      feedback.step(seconds);
      pose = follow.step(seconds, subject, { zoom: threats >= ARENA_GAME.threatCount });
      const shotPose = shots.step(seconds, pose, inputBusy(input.state()));
      if (shotPose) {
        const fp = viewFootprint(fit, shotPose.dolly);
        pose = poseFor(fit, clampFocus(shotPose.focus, playFootprint(fit, shotPose.dolly), follow.limits), shotPose.dolly, fp);
      }
      applyCamera();
      bars?.frame({ state, poses, footprint: pose.footprint });
      const dofAt = shots.dof();
      if (dofAt && quality.preset.dof) {
        engine.set_dof_enabled(true);
        engine.set_dof_focus_distance(Math.hypot(pose.position.x - dofAt.x, pose.position.y - height(dofAt.x, dofAt.y), pose.position.z - dofAt.y));
        engine.set_dof_focal_length(ARENA_VIEW.shots.dof.focalLength);
        engine.set_dof_aperture(ARENA_VIEW.shots.dof.aperture);
        dofOn = true;
      } else if (dofOn) {
        engine.set_dof_enabled(false);
        dofOn = false;
      }
      refreshLamps(pose.focus.x, pose.focus.y);
      weather.update(subject.x, subject.y, seconds, Math.hypot(pose.position.x - pose.target.x, pose.position.y - pose.target.y, pose.position.z - pose.target.z));
      alarm.update(state.world, state.time);

      const project = (x, y) => worldToScreen(basis, x, y, height(x, y), viewport);
      const readout = hudInput(session.sim, { stageLabel: chosen.title, level: chosen.level, glints: telegraphs.ids() });
      if (screen === "play") minimap(state, readout, markers.gates);
      const free = protectedRect(hud, viewport);
      const model = arenaHudModel(readout, { project, protectedRect: free, viewport });
      if (readout.field) for (const arrow of model.arrows) arrow.y = Math.max(arrow.y, free.y + ARENA_HUD.arrowSize / 2);
      hud.render(model);
      hud.update(seconds, events.map(hudEvent));
      telegraphs.tick(seconds);

      if (flow.running()) {
        const onScreen = (x, y) => {
          const s = worldToScreen(basis, x, y, height(x, y), viewport);
          return s.x >= 0 && s.x <= viewport.w && s.y >= 0 && s.y <= viewport.h;
        };
        const out = teaching.update(seconds, { state, events, arena: session.sim.ctx.arena, world: session.sim.ctx.world, onScreen, levers: leverSpots, talking: tales.onAir() });
        const device = document.body.dataset.touch === "true" || coarse ? "touch" : "fine";
        for (const shown of out.show) {
          hints.show(shown.id, shown.anchor, device);
          note("hint", { id: shown.id, time: state.time });
        }
        for (const id of out.hide) hints.hide(id);
      } else if (screen !== "paused") {
        hints.clear();
      }
      tales.frame(seconds, { screen, state, events, hint: hints.visible().length > 0, busy: hud.critical() || shots.blocksSim() });
      const hintObstacles = [];
      if (state.alive) {
        const sp = worldToScreen(basis, state.player.x, state.player.y, state.player.h, viewport);
        hintObstacles.push({ x: sp.x - 44, y: sp.y - 82, w: 88, h: 96 });
      }
      for (const el of [screens.pauseButton, ...hudRoot.querySelectorAll(".ahud-fire, .ahud-fire-pips, .ahud-drone, .ahud-button, .ahud-companion, .ahud-map, .ahud-marker-label, .ahud-callout")]) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) hintObstacles.push({ x: r.left, y: r.top, w: r.width, h: r.height });
      }
      const stickRect = stickEl.getBoundingClientRect();
      if (stickRect.width > 0 && stickRect.height > 0) hintObstacles.push({ x: stickRect.left, y: stickRect.top, w: stickRect.width, h: stickRect.height });
      hints.place((anchor) => {
        if (anchor.kind === "world") {
          if (!Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) return null;
          return worldToScreen(basis, anchor.x, anchor.y, height(anchor.x, anchor.y), viewport);
        }
        const tank = anchorTank(state, anchor.id);
        return tank ? worldToScreen(basis, tank.x, tank.y, tank.h, viewport) : null;
      }, protectedRect(hud, viewport), hintObstacles);

      if (screen === "pick" && !pick.state().open && state.upgrades.drop?.phase === "offer") pick.offer(offeredCards(state.upgrades.drop), state.upgrades.picked);
      if (screen !== "pick" && pick.state().open) pick.hide();
      pick.poll();
      if (screen === "intro") card.poll();

      const p = state.player;
      const charges = state.bigGun.charges;
      const audioEvents = state.alive && flow.running() && lastCharges !== null && charges > lastCharges
        ? [...events, { type: "reload-ready", at: state.time }]
        : events;
      lastCharges = charges;
      const hear = (x, y) => {
        const s = project(x, y);
        const nx = (s.x / Math.max(1, viewport.w)) * 2 - 1;
        const ny = 1 - (s.y / Math.max(1, viewport.h)) * 2;
        return { pan: Math.max(-1, Math.min(1, nx)), level: 1 / (1 + PLACEMENT_ROLLOFF * (nx * nx + ny * ny)) };
      };
      if (ducksBgm(audio.playEvents(audioEvents, hear))) bgm.duck();
      const hullRate = (HULLS[p.hull]?.turnRate ?? HULLS.vanguard.turnRate) * (Math.PI / 180);
      let turn = 0;
      if (lastHeading !== null && seconds > 0 && Number.isFinite(subject.h)) {
        const d = Math.abs(Math.atan2(Math.sin(subject.h - lastHeading), Math.cos(subject.h - lastHeading)));
        turn = Math.min(1, d / (seconds * hullRate));
      }
      if (Number.isFinite(subject.h)) lastHeading = subject.h;
      audio.setEngine(state.alive && flow.running() ? Math.min(1, Math.hypot(p.vx, p.vy) / 6.5) : 0, state.alive && flow.running() ? turn : 0);

      if (trainView) audio.setRumble(passing === null ? 0 : hear(passing.x, passing.y).level, Math.abs(duelBoss?.train?.speed ?? 0) / TRAIN_TOP);
      if (roster.copter) audio.setRotor(flow.running() ? Math.max(0, ...poses.filter((q) => q.air > 0 && q.faction === "enemy").map((q) => hear(q.x, q.y).level)) : 0);

      screens.update(seconds);
      syncInputVisuals();

      if (!audio.warming() && quality.update(frameMs)) applyQuality("quality-step");
      const surface = engine.get_surface_error?.();
      if (surface) failRender(surface);
      lightPool.update(seconds);
      checkpoint.update();
      flush();
    } catch (err) {
      note("tick-error", { error: String(err?.stack ?? err) });
    } finally {
      requestAnimationFrame(tick);
    }
  }
  requestAnimationFrame(tick);

  function snapshot() {
    const { state } = session.sim;
    return {
      seed: session.seed,
      stage: { number: chosen.number, id: stage.id, title: chosen.title, next: chosen.next?.number ?? null, last: chosen.last },
      gauntlet: gauntlet?.snapshot() ?? null,
      title: document.title,
      screen: flow.screen,
      flow: flow.snapshot(),
      sim: {
        time: state.time,
        step: state.step,
        phase: state.phase,
        outcome: state.outcome,
        cause: state.cause,
        score: state.score,
        lives: state.pickups.lives,
        difficulty: difficultyKey(state.difficulty),
        alive: state.alive,
        enemies: state.enemies.map((t) => ({ id: t.id, unit: t.unit, x: t.x, y: t.y, sp: t.sp, marked: t.marked === true })),
        ...(state.allies ? { allies: state.allies.map((t) => ({ id: t.id, unit: t.unit, x: t.x, y: t.y, sp: t.sp })) } : {}),
        player: { x: state.player.x, y: state.player.y, fx: state.player.fx, fy: state.player.fy, sp: state.player.sp, spMax: state.player.spMax, hull: state.player.hull, gun: state.player.gun },
        loadout: { ...state.loadout },
        companion: state.companion ? { who: state.companion.who, id: state.companion.id, order: state.companion.order, backAt: state.companion.backAt, mark: state.companion.mark?.id ?? null } : null,
        supportCharges: state.pickups.supportCharges,
        lobs: state.lobs.length,
        charge: state.charge !== null,
        air: state.air !== null,
        fortify: state.world.fortify ? { chunks: state.world.fortify.chunks.length, until: state.world.fortify.until } : null,
        beacon: state.beacon ? { sp: state.beacon.sp, spMax: state.beacon.spMax } : null,
        objective: { kind: state.objective.kind, status: state.objective.status, progress: state.objective.progress },
        drop: state.upgrades.drop ? { phase: state.upgrades.drop.phase, x: state.upgrades.drop.x, y: state.upgrades.drop.y } : null,
        picked: [...state.upgrades.picked],
        props: state.world.props.map((q) => ({ id: q.id, kind: q.kind, state: q.state })),
        cover: state.world.cover.map((c) => ({ id: c.id, kind: c.kind, state: c.state })),
        gates: session.markers().gates,
      },
      meshes: countMeshes(app.scene),
      meshGroups: meshGroups(app.scene),
      passes: passCounter?.last() ?? null,
      frames: frames.snapshot(),
      steps: loop ? { steps: loop.steps, dropped: loop.dropped } : null,
      pool: { size: pool.size, cap: pool.cap, active: pool.active.size, idle: pool.idle.length },
      camera: pose ? { focus: pose.focus, dolly: pose.dolly, footprint: pose.footprint, class: fit.class, groundWidth: fit.width } : null,
      shot: shots.snapshot(),
      dof: dofOn,
      viewport,
      quality: quality.snapshot(),
      canvas: { width: canvas.width, height: canvas.height },
      drawRoute,
      lighting: lighting?.readback ?? null,
      look: lookPass ? { ...lookPass, veil: lookVeil, broken: lookBroken } : null,
      gpu: { errors: gpu.errors, lost: gpu.lost, renderFailure },
      shadowMapSize: typeof engine.get_shadow_map_size === "function" ? engine.get_shadow_map_size() : null,
      shadowMap,
      shadow: shadow.snapshot(),
      lights: lightPool.snapshot(),
      commits,
      commitErrors: log.filter((entry) => entry.type === "commit-error").length,
      tickErrors: log.filter((entry) => entry.type === "tick-error").length,
      world: worldView.snapshot(),
      weather: weather.snapshot(),
      alarm: alarm.snapshot(),
      storm: state.world.storm === undefined ? null : { band: state.world.storm, view: stormView.snapshot() },
      crate: crate.shown,
      pick: pick.state(),
      card: card.state(),
      records: records.snapshot(),
      checkpoint: checkpoint.snapshot(),
      medals: { events: medalEvents.length },
      loadoutFx: loadoutFx.snapshot(),
      specialistFx: specialistFx.snapshot(),
      missionFx: missionFx.snapshot(),
      fieldFx: fieldFx.snapshot(),
      ordnance: ordnance.snapshot(),
      tower: towerView.snapshot(),
      turrets: turretView.snapshot(),
      companion: companionView?.snapshot() ?? null,
      cardFx: cardFx?.snapshot() ?? null,
      shelling: shelling.snapshot(),
      duelLines: duelLines.snapshot(),
      marshalRacks: marshalRacks.snapshot(),
      crownView: crownView.snapshot(),
      crownShelling: crownShelling.snapshot(),
      train: trainView?.snapshot() ?? null,
      hiveView: hiveView.snapshot(),
      waspView: waspView.snapshot(),
      bases: baseViews.snapshot(),
      bars: bars?.snapshot() ?? null,
      duel: state.duel ? { stage: state.duel.stage, phase: state.duel.phase, boss: state.duel.boss } : null,
      hints: { seen: teaching.seen(), visible: hints.visible() },
      tales: tales.snapshot(),
      screens: screens.snapshot(),
      audio: audio.snapshot(),
      bgm: (({ cue, heard, path, seconds, paused, playing, unlocked, muted }) => ({ cue, heard, path, seconds, paused, playing, unlocked, muted }))(bgm.snapshot()),
      frameCounter: engine.get_frame_counter(),
    };
  }

  Object.assign(report, {
    state: "ready",
    stage: { number: chosen.number, id: stage.id, title: chosen.title, next: chosen.next?.number ?? null, last: chosen.last },
    snapshot,
    frames,
    engine,
    sim: () => session.sim,
    session: () => session,
    project: (x, y) => worldToScreen(basis, x, y, height(x, y), viewport),
    unproject: (sx, sy) => screenToGround(basis, sx, sy, viewport, lastPlayer.h),
    flow,
    input,
    pick,
    card,
    records,
    checkpoint,
    teaching,
    hints,
    begin,
    restart: (seed) => start(seed ?? seedFromParams()),
    chooseQuality,
    pin: (point) => follow.pin(point),
    shots,
    direct: (kind, point) => shots.start(kind, point, pose),
  });
}

main().catch((err) => {
  Object.assign(report, { state: "error", error: String(err?.stack ?? err) });
  showBootError(bootErrorText(err, readBootEnvironment(window)));
});
