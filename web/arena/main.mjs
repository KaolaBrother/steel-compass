import { App, Mesh, MeshStandardMaterial, PerspectiveCamera } from "@vrpai/sdk";
import { WebGPURenderer } from "@vrpai/sdk/webgpu";
import * as engine from "@vrpai/web-engine";
import { ARENA_VIEW, SIM } from "../../slice/tuning.mjs";
import { createCameraFeedback } from "../camera-feedback.mjs";
import { enter } from "../fx-park.mjs";
import { uv2BoxGeometry } from "../fx-cards.mjs";
import { createLightPool } from "../light-pool.mjs";
import { applyStageTheme, requestShadowMapSize } from "../lighting.mjs";
import { createQuality } from "../quality.mjs";
import { stageTheme } from "../stage-themes.mjs";
import { createFollowCamera, fitFollowView, outlineLimits } from "./camera.mjs";
import { blendPose, createFixedLoop } from "./loop.mjs";
import { createInstancedMasonry, runMeshes } from "./masonry.mjs";
import { createPropMeshes } from "./props.mjs";
import { countMeshes, createFrameStats, formatReadout, installPassCounter } from "./readout.mjs";
import { buildScene } from "./scenes.mjs";
import { createPoseScript } from "./script.mjs";
import { createShadowFollow } from "./shadow-follow.mjs";
import { createStandInTank } from "./tank.mjs";
import { createWorldMeshes } from "./world-mesh.mjs";

const ARENA_PAGE = Object.freeze({
  maxPixelRatio: 2,
  maxRenderPixels: 2073600,
  theme: 2,
  lamp: Object.freeze({ height: 2.2, color: Object.freeze([1, 0.7, 0.36]), intensity: 40, range: 9 }),
  lampRefreshMeters: 4,
  threatRadius: 14,
  threatCount: 4,
  nudged: 4,
  maxFrameSeconds: 0.25,
});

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
  const masonry = params.get("masonry") === "instanced" ? "instanced" : "runs";
  const scene = buildScene(sceneName);
  const arena = scene.compiled;
  const canvas = document.getElementById("scene");
  const readoutEl = document.getElementById("readout");
  const showReadout = params.has("readout");
  if (showReadout) readoutEl.hidden = false;

  await engine.default();
  const shadowMap = requestShadowMapSize(engine, ARENA_VIEW.shadow.mapSize);
  const renderer = new WebGPURenderer({ canvas, engine });
  await renderer.init();
  const app = new App({ renderer });
  const camera = new PerspectiveCamera(ARENA_VIEW.camera.fov, 1, ARENA_VIEW.camera.near, ARENA_VIEW.camera.far);
  app.setCamera(camera);

  const quality = createQuality({ search: window.location.search });
  const lightPool = createLightPool(engine, quality.preset);
  const baseTheme = stageTheme(ARENA_PAGE.theme);
  const theme = { ...baseTheme, lamps: [] };
  const shadow = createShadowFollow(engine, { sun: theme.sun });
  let lighting = applyStageTheme(engine, theme, quality.preset);
  shadow.frame();

  for (const mesh of createWorldMeshes(arena)) enter(app.scene, mesh);
  let instanced = null;
  if (masonry === "instanced") {
    instanced = createInstancedMasonry(arena, scene.states);
    for (const mesh of instanced.meshes) enter(app.scene, mesh);
  } else {
    for (const mesh of runMeshes(arena, scene.states)) enter(app.scene, mesh);
  }
  for (const mesh of createPropMeshes(arena)) enter(app.scene, mesh);
  const tanks = scene.tanks.map((spec) => createStandInTank(spec));
  for (const tank of tanks) enter(app.scene, tank.root);
  const limits = outlineLimits(arena.outline);
  const pad = Number(params.get("pad") ?? 0);
  const before = countMeshes(app.scene).meshes;
  if (pad > before) for (const mesh of fillerMeshes(pad - before, limits)) enter(app.scene, mesh);

  const script = createPoseScript(arena, scene.tanks);
  const loop = createFixedLoop({ dt: SIM.dt, step: (dt) => script.step(dt), capture: () => script.capture() });
  let poses = loop.current;
  for (let k = 0; k < tanks.length; k += 1) tanks[k].pose(poses[k]);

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
    fit = fitFollowView({ aspect: cssWidth / cssHeight });
    if (!follow) {
      follow = createFollowCamera({ outline: arena.outline, fit, start: poses[0] });
      follow.pin(focusFromParams(limits));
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
    lightPool.setLamps(nearestLamps(arena.view.lamps, x, y));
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
      poses = result.previous.map((p, k) => blendPose(p, result.current[k], result.alpha));
      for (let k = 0; k < tanks.length; k += 1) tanks[k].pose(poses[k]);
      const player = poses[0];
      let threats = 0;
      for (let k = 1; k < poses.length; k += 1) {
        if (Math.hypot(poses[k].x - player.x, poses[k].y - player.y) < ARENA_PAGE.threatRadius) threats += 1;
      }
      pose = follow.step(seconds, player, { zoom: forceZoom || threats >= ARENA_PAGE.threatCount });
      applyCamera();
      refreshLamps(pose.focus.x, pose.focus.y);
      if (instanced) {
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
      passes: passCounter?.last() ?? null,
      bundlesEncoded: passCounter?.bundlesEncoded() ?? null,
      frames: frames.snapshot(),
      steps: { steps: loop.steps, dropped: loop.dropped, time: loop.time },
      camera: pose ? { focus: pose.focus, dolly: pose.dolly, footprint: pose.footprint, position: pose.position, target: pose.target } : null,
      limits,
      shadow: shadow.snapshot(),
      shadowMap,
      lights: lightPool.snapshot(),
      quality: quality.snapshot(),
      lighting: lighting?.readback ?? null,
      commits,
      commitErrors: log.filter((entry) => entry.type === "commit-error").length,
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
