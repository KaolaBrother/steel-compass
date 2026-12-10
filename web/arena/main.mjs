import { App, Mesh, MeshStandardMaterial, PerspectiveCamera } from "@vrpai/sdk";
import { WebGPURenderer } from "@vrpai/sdk/webgpu";
import * as engine from "@vrpai/web-engine";
import { ARENA_VIEW, SIM } from "../../slice/tuning.mjs";
import { createWorld, heightAt } from "../../slice/kinematics.mjs";
import { createCameraFeedback } from "../camera-feedback.mjs";
import { enter } from "../fx-park.mjs";
import { uv2BoxGeometry } from "../fx-cards.mjs";
import { createLightPool } from "../light-pool.mjs";
import { applyStageTheme, requestShadowMapSize } from "../lighting.mjs";
import { createQuality } from "../quality.mjs";
import { stageTheme } from "../stage-themes.mjs";
import { createFollowCamera, fitFollowView, outlineLimits, viewClass } from "./camera.mjs";
import { blendPose, createFixedLoop } from "./loop.mjs";
import { createDemolition } from "./demolition.mjs";
import { runMeshes } from "./masonry.mjs";
import { countMeshes, createFrameStats, formatReadout, installPassCounter, meshGroups } from "./readout.mjs";
import { buildScene, budgetStates } from "./scenes.mjs";
import { createPoseScript } from "./script.mjs";
import { createShadowFollow, shadowSpec } from "./shadow-follow.mjs";
import { createTankPool, createTankView, tankKindFaction } from "./tank-view.mjs";
import { createToyViews } from "./toys.mjs";
import { createCoverViews } from "./covers.mjs";
import { createMarkerViews } from "./markers.mjs";
import { createWorldMeshes } from "./world-mesh.mjs";
import { createWorldView } from "./world-view.mjs";

const ARENA_PAGE = Object.freeze({
  maxPixelRatio: 2,
  maxRenderPixels: 2073600,
  theme: 2,
  lamp: Object.freeze({ height: 2.2, color: Object.freeze([1, 0.7, 0.36]), intensity: 40, range: 9 }),
  lampRefreshMeters: 4,
  lampFadeSeconds: 0.55,
  threatRadius: 14,
  threatCount: 4,
  nudged: 4,
  maxFrameSeconds: 0.25,
  tide: Object.freeze({ amplitude: 0.25, period: 20 }),
});

const DUMMY_UNIT = Object.freeze({ vanguard: "player" });

const params = new URLSearchParams(window.location.search);
const passCounter = installPassCounter(window);
const log = [];
const report = { state: "boot", log };
window.__arena = report;

function note(type, detail = {}) {
  log.push({ type, t: Math.round(performance.now()), ...detail });
  if (log.length > 400) log.shift();
}

function focusFromParams(limits) {
  const value = params.get("focus");
  if (!value) return null;
  if (value === "centre" || value === "center") return { x: (limits.minX + limits.maxX) / 2, y: (limits.minZ + limits.maxZ) / 2 };
  if (value === "corner") return { x: limits.minX, y: limits.minZ };
  const [x, y] = value.split(",").map(Number);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function soloFromParams() {
  const value = params.get("solo");
  if (!value) return null;
  const [kind, deg, x, y] = value.split(":");
  if (!kind || !tankKindFaction(kind)) return null;
  return {
    kind,
    deg: Number.isFinite(Number(deg)) ? Number(deg) : 0,
    x: Number.isFinite(Number(x)) ? Number(x) : 10,
    y: Number.isFinite(Number(y)) ? Number(y) : 0,
  };
}

function nearestLamps(lamps, x, y) {
  return lamps
    .map(([lx, ly]) => ({ lx, ly, d: (lx - x) * (lx - x) + (ly - y) * (ly - y) }))
    .sort((a, b) => a.d - b.d)
    .map(({ lx, ly }) => ({ x: lx, y: ARENA_PAGE.lamp.height, z: ly, color: [...ARENA_PAGE.lamp.color], intensity: ARENA_PAGE.lamp.intensity, range: ARENA_PAGE.lamp.range }));
}

function fillerMeshes(count, limits) {
  const material = new MeshStandardMaterial({ color: 0x8a8070, roughness: 0.9, metalness: 0 });
  const out = [];
  const w = limits.maxX - limits.minX - 8;
  const h = limits.maxZ - limits.minZ - 8;
  for (let k = 0; k < count; k += 1) {
    const mesh = new Mesh(uv2BoxGeometry(0.3, 0.06, 0.3), material);
    mesh.name = `arena:filler:${k}`;
    const u = ((k * 0.618034) % 1) * w;
    const v = ((k * 0.381966 + 0.5) % 1) * h;
    mesh.position.set(limits.minX + 4 + u, 0.04, limits.minZ + 4 + v);
    out.push(mesh);
  }
  return out;
}

async function main() {
  const sceneName = params.get("scene") === "budget" ? "budget" : "proving-ground";
  const masonry = params.get("masonry") === "runs" ? "runs" : "instanced";
  const scene = buildScene(sceneName);
  const arena = scene.compiled;
  const canvas = document.getElementById("scene");
  const readoutEl = document.getElementById("readout");
  const showReadout = params.has("readout");
  if (showReadout) readoutEl.hidden = false;

  const viewShortSide = () => Math.min(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
  const shadowMapSize = () => {
    const screenShort = Math.min(window.screen?.availWidth ?? 0, window.screen?.availHeight ?? 0);
    return Math.max(screenShort, viewShortSide()) >= ARENA_VIEW.camera.largeScreen.minShortSide
      ? ARENA_VIEW.shadow.large.mapSize
      : ARENA_VIEW.shadow.mapSize;
  };
  await engine.default();
  const shadowMap = requestShadowMapSize(engine, shadowMapSize());
  const renderer = new WebGPURenderer({ canvas, engine });
  await renderer.init();
  const app = new App({ renderer });
  const camera = new PerspectiveCamera(ARENA_VIEW.camera.fov, 1, ARENA_VIEW.camera.near, ARENA_VIEW.camera.far);
  app.setCamera(camera);

  const quality = createQuality({ search: window.location.search });
  const lightPool = createLightPool(engine, quality.preset);
  const baseTheme = stageTheme(ARENA_PAGE.theme);
  const theme = { ...baseTheme, lamps: [] };
  const shadow = createShadowFollow(engine, { sun: theme.sun, ...shadowSpec(viewClass(viewShortSide())), mapSize: shadowMapSize() });
  let lighting = applyStageTheme(engine, theme, quality.preset);
  shadow.frame();

  let instanced = null;
  let view = null;
  if (masonry === "instanced") {
    view = createWorldView({ scene: app.scene, arena, lightPool, quality, look: scene.spec.biome });
    instanced = view.masonry;
    if (params.get("chunks") === "pattern") for (const [id, state] of budgetStates(arena).entries()) instanced.set(id, state);
  } else {
    for (const mesh of createWorldMeshes(arena, { look: scene.spec.biome })) enter(app.scene, mesh);
    for (const mesh of runMeshes(arena, scene.states)) enter(app.scene, mesh);
    for (const mesh of createToyViews(arena).meshes) enter(app.scene, mesh);
    for (const mesh of createCoverViews(app.scene, arena).meshes) enter(app.scene, mesh);
    for (const mesh of createMarkerViews(arena).meshes) enter(app.scene, mesh);
  }
  const world = createWorld(arena);
  const height = (x, y) => heightAt(world, x, y);
  const solo = soloFromParams();
  const tankSpecs = solo ? [{ id: 0, faction: tankKindFaction(solo.kind), kind: solo.kind }] : scene.tanks;
  const pool = createTankPool({ scene: app.scene, height });
  const tanks = tankSpecs.map((spec) => {
    if (spec.faction === "player") {
      const view = createTankView({ kind: spec.kind, id: spec.id, height });
      view.enterScene(app.scene);
      return view;
    }
    return pool.acquire(spec);
  });
  let parkLeft = Math.max(0, Number(params.get("park") ?? 0));
  for (const spec of tankSpecs) {
    if (parkLeft <= 0) break;
    if (spec.faction !== "enemy") continue;
    pool.release(spec.id);
    parkLeft -= 1;
  }
  const limits = outlineLimits(arena.outline);
  const pad = Number(params.get("pad") ?? 0);
  const before = countMeshes(app.scene).meshes;
  if (pad > before) for (const mesh of fillerMeshes(pad - before, limits)) enter(app.scene, mesh);

  const script = createPoseScript(arena, scene.tanks);
  const demolition = view && params.has("demolition")
    ? createDemolition(arena, {
        seed: Number(params.get("seed") ?? 1),
        period: Number(params.get("period") ?? 0.3),
        only: params.get("only"),
        dummies: scene.tanks.map((spec) => ({ id: spec.id, unit: DUMMY_UNIT[spec.kind] ?? spec.kind, faction: spec.faction, x: 0, y: 0 })),
      })
    : null;
  const frozen = params.get("freeze") === "1";
  const pending = [];
  let resets = 0;
  function simStep() {
    demolition.pose(script.capture());
    const result = demolition.step();
    if (result.reset) {
      view.reset();
      pending.length = 0;
      resets += 1;
    }
    for (const event of result.events) pending.push(event);
  }
  const loop = createFixedLoop({
    dt: SIM.dt,
    step: (dt) => {
      script.step(dt);
      if (demolition && !frozen) simStep();
    },
    capture: () => script.capture(),
  });
  if (demolition) {
    const prime = Math.round(Number(params.get("prime") ?? 0) / SIM.dt);
    for (let k = 0; k < prime; k += 1) simStep();
    pending.length = 0;
    view.frame({ dt: 0, time: demolition.time, world: demolition.state, shells: demolition.shells, events: [] });
  }
  const waterParam = Number(params.get("water"));
  if (view && Number.isFinite(waterParam)) view.setWaterLevel(waterParam);
  const tide = view && params.get("tide") === "1";
  const soloPose = solo
    ? (() => {
        const rad = (solo.deg * Math.PI) / 180;
        const fx = Math.cos(rad);
        const fy = Math.sin(rad);
        return { x: solo.x, y: solo.y, h: height(solo.x, solo.y), fx, fy, tx: fx, ty: fy, vx: 0, vy: 0 };
      })()
    : null;
  let poses = soloPose ? [soloPose] : loop.current;
  for (let k = 0; k < tanks.length; k += 1) if (tanks[k]?.inScene) tanks[k].pose(poses[k]);
  const shotAt = tanks.map((_, k) => 2 + k * 1.1);

  const feedback = createCameraFeedback();
  let fit = null;
  let follow = null;
  let pose = null;
  function applyCamera() {
    feedback.applyToCamera(camera, { fov: fit.fov, aspect: fit.aspect, near: fit.near, far: fit.far, position: pose.position, target: pose.target });
    app.setCamera(camera);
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
    let ratio = Math.min(window.devicePixelRatio || 1, ARENA_PAGE.maxPixelRatio);
    const area = cssWidth * cssHeight * ratio * ratio;
    if (area > ARENA_PAGE.maxRenderPixels) ratio *= Math.sqrt(ARENA_PAGE.maxRenderPixels / area);
    renderer.setSize(Math.max(1, Math.round(cssWidth * ratio)), Math.max(1, Math.round(cssHeight * ratio)));
    fit = fitFollowView({ aspect: cssWidth / cssHeight, shortSide: Math.min(cssWidth, cssHeight) });
    shadow.reframe(shadowSpec(fit.class).half);
    if (!follow) {
      follow = createFollowCamera({ outline: arena.outline, fit, start: poses[0] });
      follow.pin(soloPose ? { x: soloPose.x, y: soloPose.y } : focusFromParams(limits));
      pose = follow.snap(poses[0]);
    } else pose = follow.refit(fit);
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
  applyViewport();
  window.addEventListener("resize", scheduleViewport);
  window.addEventListener("orientationchange", scheduleViewport);

  let lampAnchor = null;
  function refreshLamps(x, y) {
    if (lampAnchor && Math.hypot(lampAnchor.x - x, lampAnchor.y - y) < ARENA_PAGE.lampRefreshMeters) return;
    lampAnchor = { x, y };
    lightPool.crossfadeLamps(nearestLamps(arena.view.lamps, x, y), ARENA_PAGE.lampFadeSeconds);
  }
  refreshLamps(pose.focus.x, pose.focus.y);

  await app.commit();
  const clearedAt = engine.get_frame_counter();
  await new Promise((resolve) => {
    const wait = () => (engine.get_frame_counter() > clearedAt ? resolve() : requestAnimationFrame(wait));
    requestAnimationFrame(wait);
  });
  lighting = applyStageTheme(engine, theme, quality.preset);
  shadow.frame();
  applyCamera();

  const frames = createFrameStats();
  const forceZoom = params.get("dolly") === "1";
  let nudgeAt = 0;
  let lastTick = performance.now();
  function tick(now) {
    try {
      const frameMs = now - lastTick;
      lastTick = now;
      frames.sample(now);
      passCounter?.endFrame();
      const seconds = Math.min(frameMs / 1000, ARENA_PAGE.maxFrameSeconds);
      const result = loop.frame(seconds);
      poses = soloPose ? [soloPose] : result.previous.map((p, k) => blendPose(p, result.current[k], result.alpha));
      for (let k = 0; k < tanks.length; k += 1) {
        const view = tanks[k];
        if (!view) continue;
        if (view.inScene && poses[k]) view.pose(poses[k]);
        view.update(seconds);
        if (loop.time >= shotAt[k]) {
          view.recoil();
          shotAt[k] += 3.4 + (k % 3);
        }
      }
      const player = poses[0];
      let threats = 0;
      for (let k = 1; k < poses.length; k += 1) {
        if (Math.hypot(poses[k].x - player.x, poses[k].y - player.y) < ARENA_PAGE.threatRadius) threats += 1;
      }
      pose = follow.step(seconds, player, { zoom: forceZoom || threats >= ARENA_PAGE.threatCount });
      applyCamera();
      refreshLamps(pose.focus.x, pose.focus.y);
      if (demolition) {
        const events = pending.splice(0, pending.length);
        view.frame({ dt: seconds, time: demolition.time, world: demolition.state, shells: demolition.shells, events });
      } else if (view) view.frame({ dt: seconds });
      if (tide) view.setWaterLevel(ARENA_PAGE.tide.amplitude * Math.sin((2 * Math.PI * loop.time) / ARENA_PAGE.tide.period));
      if (instanced && (params.get("nudge") === "1" || params.get("masonry") === "instanced")) {
        const ids = [];
        for (let k = 0; k < ARENA_PAGE.nudged; k += 1) ids.push((nudgeAt + k * 37) % instanced.count);
        nudgeAt += 1;
        instanced.nudge(ids, loop.time);
      }
      if (quality.update(frameMs)) {
        lighting = applyStageTheme(engine, theme, quality.preset);
        lightPool.setQuality(quality.preset);
        shadow.frame();
        lampAnchor = null;
        note("quality-drop", quality.snapshot());
      }
      lightPool.update(seconds);
      flush();
    } catch (err) {
      note("tick-error", { error: String(err?.message ?? err) });
    } finally {
      requestAnimationFrame(tick);
    }
  }
  requestAnimationFrame(tick);

  function snapshot() {
    return {
      scene: scene.name,
      masonry,
      revision: arena.revision,
      budget: arena.budget,
      meshes: countMeshes(app.scene),
      meshGroups: meshGroups(app.scene),
      passes: passCounter?.last() ?? null,
      bundlesEncoded: passCounter?.bundlesEncoded() ?? null,
      frames: frames.snapshot(),
      steps: { steps: loop.steps, dropped: loop.dropped, time: loop.time },
      tanks: tanks.map((v) => (v ? { id: v.id, kind: v.kind, faction: v.faction, inScene: v.inScene } : null)),
      pool: { size: pool.size, cap: pool.cap, active: pool.active.size, idle: pool.idle.length },
      camera: pose ? { focus: pose.focus, dolly: pose.dolly, footprint: pose.footprint, position: pose.position, target: pose.target, fov: fit.fov, aspect: fit.aspect } : null,
      limits,
      shadow: shadow.snapshot(),
      shadowMap,
      lights: lightPool.snapshot(),
      quality: quality.snapshot(),
      lighting: lighting?.readback ?? null,
      commits,
      commitErrors: log.filter((entry) => entry.type === "commit-error").length,
      world: view ? view.snapshot() : null,
      demolition: demolition ? { ...demolition.snapshot(), resets } : null,
      cull: typeof engine.get_cull_stats === "function" ? JSON.parse(engine.get_cull_stats()) : null,
      frameCounter: engine.get_frame_counter(),
    };
  }
  Object.assign(report, {
    state: "ready",
    snapshot,
    frames,
    engine,
    pin: (point) => follow.pin(point),
    setFocus(value) {
      follow.pin(value === null ? null : value);
      pose = follow.snap(poses[0]);
      applyCamera();
      flush();
      return pose;
    },
    setTankParked(index, on) {
      const view = tanks[index];
      if (!view) return false;
      const spec = tankSpecs[index];
      if (on) {
        if (spec.faction === "enemy") return pool.release(spec.id);
        return view.park();
      }
      if (view.inScene) return true;
      if (spec.faction === "enemy") pool.reinstate(view);
      return view.enterScene(app.scene);
    },
  });
  if (showReadout) {
    setInterval(() => {
      const s = snapshot();
      readoutEl.textContent = formatReadout({ scene: `${s.scene} · ${s.masonry}`, meshes: s.meshes, passes: s.passes ?? [], frames: s.frames, camera: s.camera, steps: s.steps });
    }, 250);
  }
}

main().catch((err) => {
  Object.assign(report, { state: "error", error: String(err?.stack ?? err) });
  const el = document.getElementById("readout");
  el.hidden = false;
  el.textContent = String(err?.stack ?? err);
});
