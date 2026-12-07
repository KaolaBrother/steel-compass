import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import { buildStageScene } from "./stage-scene.mjs";
import { biomeKit } from "./biomes/index.mjs";
import { createCanopy } from "./tile-canopy.mjs";
import { createEagleHq } from "./eagle-hq.mjs";
import { frameView } from "./stage-plan.mjs";
import { STAGE_THEMES } from "./stage-themes.mjs";
import { prefersReducedMotion } from "./feel.mjs";

export const MENU_DIARAMA = Object.freeze({
  driftDegrees: 5,
  driftPeriodSeconds: 26,
});

const MENU_SLICE = Object.freeze({
  enemies: Object.freeze([]),
  eagleWard: false,
  wave: null,
  stage: Object.freeze({ walls: new Map() }),
});

export function createMenuDiorama(options = {}) {
  const app = options.app;
  const camera = options.camera;
  const setCamera = typeof options.setCamera === "function" ? options.setCamera : () => {};
  const tileWater = options.tileWater ?? null;
  const sharedEagle = options.eagleHq ?? null;
  const aspect = typeof options.aspect === "function" ? options.aspect : () => 1;
  const reducedMotion = typeof options.reducedMotion === "function"
    ? options.reducedMotion
    : prefersReducedMotion;
  const stage = options.stage ?? STAGES[0];
  if (!app?.scene) throw new Error("createMenuDiorama needs an app with a scene");
  if (!camera) throw new Error("createMenuDiorama needs a camera");

  let handle = null;
  let theme = null;
  let eagleHq = null;
  let ownsEagle = false;
  let time = 0;
  let baseView = null;
  let baseAspect = null;
  let lastAngle = null;
  let lastAspect = null;

  function driftAngle() {
    if (reducedMotion()) return 0;
    const amplitude = (MENU_DIARAMA.driftDegrees * Math.PI) / 180;
    return amplitude * Math.sin((time * Math.PI * 2) / MENU_DIARAMA.driftPeriodSeconds);
  }

  function pose() {
    const nextAspect = aspect();
    if (!baseView || baseAspect !== nextAspect) {
      baseView = frameView(handle.plan, nextAspect);
      baseAspect = nextAspect;
    }
    const angle = driftAngle();
    const { position, target } = baseView;
    const dx = position.x - target.x;
    const dz = position.z - target.z;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    camera.fov = baseView.fov;
    camera.aspect = baseView.aspect;
    camera.near = baseView.near;
    camera.far = baseView.far;
    camera.position.set(
      target.x + dx * cos + dz * sin,
      position.y,
      target.z - dx * sin + dz * cos,
    );
    camera.lookAt(target.x, target.y, target.z);
    return { angle, aspect: nextAspect };
  }

  function show() {
    if (handle) return false;
    const baseTheme = STAGE_THEMES.menu;
    const kit = biomeKit(baseTheme.biome);
    theme = kit?.theme ? kit.theme(stage.level ?? 1, baseTheme, stage) : baseTheme;
    handle = buildStageScene(
      stage,
      GRID,
      app,
      theme,
      createCanopy({ app, theme, reducedMotion: reducedMotion() }),
    );
    tileWater?.bind(handle.plan, theme);
    eagleHq = sharedEagle ?? createEagleHq(app.scene);
    ownsEagle = sharedEagle === null;
    eagleHq.bind({ plan: handle.plan, theme, level: stage.level ?? 1 });
    time = 0;
    baseView = null;
    baseAspect = null;
    lastAngle = null;
    lastAspect = null;
    const applied = pose();
    lastAngle = applied.angle;
    lastAspect = applied.aspect;
    setCamera(camera);
    return true;
  }

  function hide() {
    if (!handle) return false;
    handle.dispose();
    handle = null;
    theme = null;
    if (ownsEagle) eagleHq?.dispose();
    else eagleHq?.bind({});
    eagleHq = null;
    ownsEagle = false;
    tileWater?.clear();
    baseView = null;
    lastAngle = null;
    lastAspect = null;
    return true;
  }

  function update(dt) {
    if (!handle) return false;
    let dirty = false;
    if (dt > 0) {
      time += dt;
      if (handle.update(dt, null)) dirty = true;
      if (ownsEagle && eagleHq?.update(MENU_SLICE, dt)) dirty = true;
    }
    const applied = pose();
    const moved = lastAngle === null
      || lastAspect !== applied.aspect
      || Math.abs(applied.angle - lastAngle) > 1e-9;
    lastAngle = applied.angle;
    lastAspect = applied.aspect;
    if (moved) {
      setCamera(camera);
      dirty = true;
    }
    return dirty;
  }

  function ambientSlice() {
    return handle ? MENU_SLICE : null;
  }

  function snapshot() {
    if (!handle) return { shown: false };
    const counts = {};
    for (const tile of handle.plan.tiles) {
      counts[tile.kind] = (counts[tile.kind] ?? 0) + 1;
    }
    const { x, y, z } = camera.position;
    const target = baseView?.target ?? { x: 0, y: 0, z: 0 };
    return {
      shown: true,
      level: handle.plan.level,
      biome: theme.biome,
      hour: theme.hour,
      counts,
      eagle: eagleHq?.snapshot() ?? null,
      camera: {
        position: { x, y, z },
        target: { ...target },
        distance: Math.hypot(x - target.x, y - target.y, z - target.z),
      },
      time,
      reducedMotion: reducedMotion(),
    };
  }

  return {
    show,
    hide,
    update,
    ambientSlice,
    snapshot,
    get shown() {
      return handle !== null;
    },
  };
}
