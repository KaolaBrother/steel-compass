import assert from "node:assert/strict";
import test from "node:test";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { BIOMES, MAX_STAGE_LAMPS, STAGE_THEMES, stageTheme } from "./stage-themes.mjs";
import { applyStageTheme } from "./lighting.mjs";
import { createLightPool, LIGHT_POOL } from "./light-pool.mjs";
import { QUALITY_PRESETS } from "./quality.mjs";

const PALETTE_KEYS = ["ground", "groundAccent", "brick", "mortar", "steel", "water", "canopy", "perimeter"];
const GRADE_KEYS = ["exposure", "contrast", "saturation", "temperature", "tint"];

function rgbTriple(value) {
  return Array.isArray(value) && value.length === 3 && value.every((v) => Number.isFinite(v) && v >= 0 && v <= 1);
}

function makeRecordingEngine() {
  const globals = new Map();
  const lights = [];
  const engine = {
    globals,
    lights,
    get_max_dynamic_lights: () => 8,
    add_point_light(x, y, z, r, g, b, intensity, range) {
      if (lights.length >= 8) return 4294967295;
      lights.push({ position: [x, y, z], color: [r, g, b], intensity, range, enabled: true });
      return lights.length - 1;
    },
    set_dynamic_light_enabled(id, enabled) {
      lights[id].enabled = Boolean(enabled);
    },
    set_dynamic_light_position(id, x, y, z) {
      lights[id].position = [x, y, z];
      return true;
    },
    set_dynamic_light_color(id, r, g, b) {
      lights[id].color = [r, g, b];
      return true;
    },
    set_dynamic_light_intensity(id, intensity) {
      lights[id].intensity = intensity;
      return true;
    },
    set_dynamic_light_range(id, range) {
      lights[id].range = range;
      return true;
    },
  };
  return new Proxy(engine, {
    get(target, name) {
      if (name in target) return target[name];
      if (typeof name === "string" && name.startsWith("set_")) {
        return (...args) => {
          globals.set(name, args);
          return true;
        };
      }
      return undefined;
    },
  });
}

function bind(engine, pool, theme, quality) {
  applyStageTheme(engine, theme, quality);
  pool.setLamps(theme.lamps);
}

function engineState(engine) {
  const enabledLights = engine.lights.map((light) => (light.enabled ? light : { enabled: false }));
  return { globals: Object.fromEntries([...engine.globals].sort()), lights: enabledLights };
}

test("the table holds ten stage themes and a menu theme with every field", () => {
  assert.equal(ARENA_REGISTRY.length, 10);
  const keys = Object.keys(STAGE_THEMES);
  assert.deepEqual(keys.sort(), ["1", "10", "2", "3", "4", "5", "6", "7", "8", "9", "menu"].sort());
  for (const key of keys) {
    const theme = STAGE_THEMES[key];
    assert.ok(Object.isFrozen(theme) && Object.isFrozen(theme.palette) && Object.isFrozen(theme.sun.color));
    assert.ok(BIOMES.includes(theme.biome), key);
    assert.ok(Number.isFinite(theme.sun.azimuthDeg) && Number.isFinite(theme.sun.elevationDeg) && theme.sun.intensity > 0);
    assert.ok(rgbTriple(theme.sun.color) && rgbTriple(theme.ambient) && rgbTriple(theme.clear));
    assert.ok(rgbTriple(theme.hemisphere.sky) && rgbTriple(theme.hemisphere.ground) && theme.hemisphere.intensity >= 0);
    assert.ok(theme.fog.density >= 0 && rgbTriple(theme.fog.color));
    assert.ok(theme.bloom.intensity >= 0 && theme.bloom.threshold > 0 && theme.bloom.radius > 0);
    assert.deepEqual(Object.keys(theme.grade).sort(), [...GRADE_KEYS].sort());
    assert.ok(theme.vignette.strength >= 0 && theme.vignette.radius > 0);
    assert.ok(theme.lamps.length <= MAX_STAGE_LAMPS);
    for (const lamp of theme.lamps) {
      assert.ok(rgbTriple(lamp.color) && lamp.intensity > 0 && lamp.range > 0);
    }
    assert.deepEqual(Object.keys(theme.palette).sort(), [...PALETTE_KEYS].sort());
    for (const color of Object.values(theme.palette)) assert.ok(rgbTriple([color.r, color.g, color.b]));
    const ground = theme.palette.ground;
    const value = 0.2126 * ground.r + 0.7152 * ground.g + 0.0722 * ground.b;
    assert.ok(value >= 0.4 && value <= 0.75, `${key} ground stays mid-value (${value.toFixed(2)})`);
  }
});

test("the campaign walks five biomes, two stages each, along one day", () => {
  const biomes = ARENA_REGISTRY.map((entry) => stageTheme(entry.number).biome);
  assert.deepEqual(biomes, ["courtyard", "courtyard", "desert", "desert", "river", "river", "citadel", "citadel", "siege", "siege"]);
  assert.deepEqual(STAGE_THEMES[1].sun, { azimuthDeg: 35, elevationDeg: 48, intensity: 3.4, color: [1, 0.95, 0.84] });
  assert.equal(STAGE_THEMES[2].hour, "late morning");
  assert.deepEqual(STAGE_THEMES[2].sun, { azimuthDeg: 20, elevationDeg: 58, intensity: 3.5, color: [1, 0.97, 0.9] });
  assert.deepEqual(STAGE_THEMES[4].sun, { azimuthDeg: 65, elevationDeg: 20, intensity: 3.6, color: [1, 0.56, 0.26] });
  assert.deepEqual(STAGE_THEMES[9].sun, { azimuthDeg: 300, elevationDeg: 52, intensity: 0.9, color: [0.5, 0.62, 1] });
  assert.deepEqual(STAGE_THEMES[9].clear, [0.012, 0.016, 0.035]);
  assert.equal(stageTheme(99), STAGE_THEMES.menu);
  const intensities = ARENA_REGISTRY.map((entry) => stageTheme(entry.number).sun.intensity);
  assert.ok(intensities[0] > intensities[9] * 2);
});

test("applying theme A and then theme B leaves the same engine state as applying B alone", () => {
  const order = ["menu", ...ARENA_REGISTRY.map((entry) => entry.number)];
  for (const quality of Object.values(QUALITY_PRESETS)) {
    for (let index = 0; index + 1 < order.length; index += 1) {
      for (const [a, b] of [[order[index], order[index + 1]], [order[index + 1], order[index]]]) {
        const sequenced = makeRecordingEngine();
        const sequencedPool = createLightPool(sequenced, quality);
        bind(sequenced, sequencedPool, STAGE_THEMES[a], quality);
        bind(sequenced, sequencedPool, STAGE_THEMES[b], quality);

        const alone = makeRecordingEngine();
        const alonePool = createLightPool(alone, quality);
        bind(alone, alonePool, STAGE_THEMES[b], quality);

        assert.deepEqual(engineState(sequenced), engineState(alone), `${quality.name}: ${a} then ${b}`);
        assert.ok(sequenced.lights.length <= LIGHT_POOL.total);
      }
    }
  }
});

test("applyStageTheme sets clear colour, grade, vignette, fog colour and quality switches", () => {
  const engine = makeRecordingEngine();
  const theme = STAGE_THEMES[4];
  const full = applyStageTheme(engine, theme, QUALITY_PRESETS.full);
  assert.equal(full.biome, "desert");
  assert.deepEqual(engine.globals.get("set_clear_color"), [...theme.clear, 1]);
  assert.deepEqual(engine.globals.get("set_temperature"), [0.15]);
  assert.deepEqual(engine.globals.get("set_vignette"), [0.3, 0.75]);
  assert.deepEqual(engine.globals.get("set_vignette_enabled"), [true]);
  assert.deepEqual(engine.globals.get("set_antialias"), ["fxaa"]);
  assert.deepEqual(engine.globals.get("set_bloom_intensity"), [0.35]);
  assert.deepEqual(engine.globals.get("set_resolution_scale"), [1]);
  assert.deepEqual(engine.globals.get("set_sun_direction"), [65, 20, 3.6]);
  assert.deepEqual(engine.globals.get("set_fog_density"), [0]);

  applyStageTheme(engine, theme, QUALITY_PRESETS.lite);
  assert.deepEqual(engine.globals.get("set_bloom_intensity"), [0]);
  assert.deepEqual(engine.globals.get("set_resolution_scale"), [0.85]);
  assert.deepEqual(engine.globals.get("set_fog_color"), [...theme.fog.color]);
});

test("applyStageTheme scales the theme fog density by the view's fog scale", () => {
  const engine = makeRecordingEngine();
  const theme = STAGE_THEMES[5];
  applyStageTheme(engine, theme, QUALITY_PRESETS.full);
  assert.deepEqual(engine.globals.get("set_fog_density"), [theme.fog.density]);
  applyStageTheme(engine, theme, QUALITY_PRESETS.full, 0.5);
  assert.deepEqual(engine.globals.get("set_fog_density"), [theme.fog.density * 0.5]);
});
