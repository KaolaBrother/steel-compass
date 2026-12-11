export const TONE_MAPPING = Object.freeze({
  none: 0,
  linear: 1,
  reinhard: 2,
  cineon: 3,
  acesFilmic: 4,
  custom: 5,
  agx: 6,
  neutral: 7,
});

export const BATTLEFIELD_LIGHTING = Object.freeze({
  sun: Object.freeze({
    azimuthDeg: 32,
    elevationDeg: 46,
    intensity: 2.9,
    color: Object.freeze([1.0, 0.94, 0.85]),
  }),
  ambient: Object.freeze([0.07, 0.085, 0.11]),
  hemisphere: Object.freeze({
    sky: Object.freeze([0.42, 0.56, 0.82]),
    ground: Object.freeze([0.14, 0.14, 0.12]),
    intensity: 0.45,
  }),
  shadow: Object.freeze({
    enabled: true,
    target: Object.freeze([0, 0, 0]),
    frustum: Object.freeze({
      left: -17,
      right: 17,
      top: 17,
      bottom: -17,
      near: 1,
      far: 60,
    }),
    bias: -0.0015,
    softness: 1.5,
  }),
  postFx: Object.freeze({
    bloomIntensity: 0.0,
    bloomThreshold: 1.2,
    bloomRadius: 0.4,
    toneMapping: TONE_MAPPING.acesFilmic,
    exposure: 1.0,
  }),
  fog: Object.freeze({
    density: 0,
    depthFogEnabled: false,
  }),
});

function mergeConfig(base, overrides = {}) {
  return {
    sun: { ...base.sun, ...(overrides.sun ?? {}) },
    ambient: overrides.ambient ?? base.ambient,
    hemisphere: { ...base.hemisphere, ...(overrides.hemisphere ?? {}) },
    shadow: {
      ...base.shadow,
      ...(overrides.shadow ?? {}),
      frustum: { ...base.shadow.frustum, ...(overrides.shadow?.frustum ?? {}) },
    },
    postFx: { ...base.postFx, ...(overrides.postFx ?? {}) },
    fog: { ...base.fog, ...(overrides.fog ?? {}) },
  };
}

export function readEngineLightingState(engineModule) {
  if (!engineModule) return null;
  const frustumRaw = typeof engineModule.get_shadow_frustum === "function"
    ? engineModule.get_shadow_frustum()
    : null;
  const targetRaw = typeof engineModule.get_shadow_target === "function"
    ? engineModule.get_shadow_target()
    : null;
  return {
    shadowEnabled: typeof engineModule.get_shadow_enabled === "function"
      ? engineModule.get_shadow_enabled()
      : null,
    shadowMapSize: typeof engineModule.get_shadow_map_size === "function"
      ? engineModule.get_shadow_map_size()
      : null,
    shadowFrustum: frustumRaw ? Array.from(frustumRaw) : null,
    shadowTarget: targetRaw ? Array.from(targetRaw) : null,
    bloomThreshold: typeof engineModule.get_bloom_threshold === "function"
      ? engineModule.get_bloom_threshold()
      : null,
    bloomRadius: typeof engineModule.get_bloom_radius === "function"
      ? engineModule.get_bloom_radius()
      : null,
    toneMapping: typeof engineModule.get_tone_mapping === "function"
      ? engineModule.get_tone_mapping()
      : null,
    fogDensity: typeof engineModule.get_fog_density === "function"
      ? engineModule.get_fog_density()
      : null,
    depthFogEnabled: typeof engineModule.get_depth_fog_enabled === "function"
      ? engineModule.get_depth_fog_enabled()
      : null,
  };
}

export function applyBattlefieldLighting(engineModule, overrides = {}) {
  const config = mergeConfig(BATTLEFIELD_LIGHTING, overrides);
  const applied = {
    sunDirection: false,
    sunColor: false,
    ambient: false,
    hemisphere: false,
    shadowEnabled: false,
    shadowTarget: false,
    shadowFrustum: false,
    shadowBias: false,
    shadowSoftness: false,
    bloomIntensity: false,
    bloomThreshold: false,
    bloomRadius: false,
    toneMapping: false,
    exposure: false,
    fog: false,
  };
  if (engineModule) {
    if (typeof engineModule.set_sun_direction === "function") {
      engineModule.set_sun_direction(config.sun.azimuthDeg, config.sun.elevationDeg, config.sun.intensity);
      applied.sunDirection = true;
    }
    if (typeof engineModule.set_sun_color === "function") {
      const result = engineModule.set_sun_color(config.sun.color[0], config.sun.color[1], config.sun.color[2]);
      applied.sunColor = result !== false;
    }
    if (typeof engineModule.set_ambient_color === "function") {
      engineModule.set_ambient_color(config.ambient[0], config.ambient[1], config.ambient[2]);
      applied.ambient = true;
    }
    if (typeof engineModule.set_hemisphere_light === "function") {
      engineModule.set_hemisphere_light(
        config.hemisphere.sky[0],
        config.hemisphere.sky[1],
        config.hemisphere.sky[2],
        config.hemisphere.ground[0],
        config.hemisphere.ground[1],
        config.hemisphere.ground[2],
        config.hemisphere.intensity,
      );
      applied.hemisphere = true;
    }
    if (typeof engineModule.set_shadow_enabled === "function") {
      engineModule.set_shadow_enabled(Boolean(config.shadow.enabled));
      applied.shadowEnabled = true;
    }
    if (typeof engineModule.set_shadow_target === "function") {
      const result = engineModule.set_shadow_target(
        config.shadow.target[0],
        config.shadow.target[1],
        config.shadow.target[2],
      );
      applied.shadowTarget = result !== false;
    }
    if (typeof engineModule.set_shadow_frustum === "function") {
      const f = config.shadow.frustum;
      const result = engineModule.set_shadow_frustum(f.left, f.right, f.top, f.bottom, f.near, f.far);
      applied.shadowFrustum = result !== false;
    }
    if (typeof engineModule.set_shadow_bias === "function") {
      engineModule.set_shadow_bias(config.shadow.bias);
      applied.shadowBias = true;
    }
    if (typeof engineModule.set_shadow_softness === "function") {
      engineModule.set_shadow_softness(config.shadow.softness);
      applied.shadowSoftness = true;
    }
    if (typeof engineModule.set_bloom_intensity === "function") {
      engineModule.set_bloom_intensity(config.postFx.bloomIntensity);
      applied.bloomIntensity = true;
    }
    if (typeof engineModule.set_bloom_threshold === "function") {
      engineModule.set_bloom_threshold(config.postFx.bloomThreshold);
      applied.bloomThreshold = true;
    }
    if (typeof engineModule.set_bloom_radius === "function") {
      engineModule.set_bloom_radius(config.postFx.bloomRadius);
      applied.bloomRadius = true;
    }
    if (typeof engineModule.set_tone_mapping === "function") {
      engineModule.set_tone_mapping(config.postFx.toneMapping);
      applied.toneMapping = true;
    }
    if (typeof engineModule.set_exposure === "function") {
      engineModule.set_exposure(config.postFx.exposure);
      applied.exposure = true;
    }
    if (typeof engineModule.set_fog_density === "function") {
      engineModule.set_fog_density(config.fog.density);
      applied.fog = true;
    }
    if (typeof engineModule.set_depth_fog_enabled === "function") {
      engineModule.set_depth_fog_enabled(Boolean(config.fog.depthFogEnabled));
      applied.fog = true;
    }
  }
  return {
    config,
    applied,
    readback: readEngineLightingState(engineModule),
  };
}

export const STAGE_SHADOW_MAP_SIZE = 1024;

export function requestShadowMapSize(engineModule, size = STAGE_SHADOW_MAP_SIZE) {
  if (typeof engineModule?.set_shadow_config !== "function") return null;
  try {
    return JSON.parse(engineModule.set_shadow_config(JSON.stringify({ map_size: size })));
  } catch (err) {
    return { ok: false, error: String(err?.message ?? err) };
  }
}

export const DRAW_ROUTE = "force_original";

export function requestDrawRoute(engineModule, mode = DRAW_ROUTE) {
  if (typeof engineModule?.set_meshlet_route_mode !== "function") return null;
  try {
    engineModule.set_meshlet_route_mode(mode);
    return mode;
  } catch {
    return null;
  }
}

export function applyStageTheme(engineModule, theme, quality, fogScale = 1) {
  const base = applyBattlefieldLighting(engineModule, {
    sun: theme.sun,
    ambient: theme.ambient,
    hemisphere: theme.hemisphere,
    postFx: {
      bloomIntensity: quality.bloom ? theme.bloom.intensity : 0,
      bloomThreshold: theme.bloom.threshold,
      bloomRadius: theme.bloom.radius,
      exposure: theme.grade.exposure,
    },
    fog: { density: theme.fog.density * fogScale },
  });
  const applied = { ...base.applied };
  if (engineModule) {
    const run = (key, name, ...args) => {
      if (typeof engineModule[name] !== "function") return;
      applied[key] = engineModule[name](...args) !== false;
    };
    run("fogColor", "set_fog_color", theme.fog.color[0], theme.fog.color[1], theme.fog.color[2]);
    run("clear", "set_clear_color", theme.clear[0], theme.clear[1], theme.clear[2], 1);
    run("contrast", "set_contrast", theme.grade.contrast);
    run("saturation", "set_saturation", theme.grade.saturation);
    run("temperature", "set_temperature", theme.grade.temperature);
    run("tint", "set_tint", theme.grade.tint);
    run("vignette", "set_vignette", theme.vignette.strength, theme.vignette.radius);
    run("vignetteEnabled", "set_vignette_enabled", theme.vignette.strength > 0);
    run("antialias", "set_antialias", quality.antialias);
    run("resolutionScale", "set_resolution_scale", quality.resolutionScale);
  }
  return {
    level: theme.level,
    biome: theme.biome,
    quality: quality.name,
    applied,
    readback: {
      ...readEngineLightingState(engineModule),
      antialias: typeof engineModule?.get_antialias === "function" ? engineModule.get_antialias() : null,
      resolutionScale: typeof engineModule?.get_resolution_scale === "function" ? engineModule.get_resolution_scale() : null,
    },
  };
}
