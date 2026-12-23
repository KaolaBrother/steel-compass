import assert from "node:assert/strict";
import test from "node:test";
import { BATTLEFIELD_LIGHTING, DRAW_ROUTE, TONE_MAPPING, applyBattlefieldLighting, readEngineLightingState, requestDrawRoute, skyAndGround } from "./lighting.mjs";
import { TANK_KINDS, createTankModel } from "./tank-models.mjs";

function makeFakeEngine() {
  const calls = [];
  const state = {
    shadowEnabled: true,
    shadowMapSize: 512,
    shadowFrustum: new Float32Array([-10, 10, 10, -10, 0.1, 30]),
    shadowTarget: new Float32Array([0, 0, 0]),
    bloomThreshold: 1.2,
    bloomRadius: 0.4,
    toneMapping: 4,
    fogDensity: 0,
    depthFogEnabled: false,
  };
  return {
    calls,
    state,
    set_sun_direction(azimuth, elevation, intensity) {
      calls.push(["set_sun_direction", azimuth, elevation, intensity]);
    },
    set_sun_color(r, g, b) {
      calls.push(["set_sun_color", r, g, b]);
      return true;
    },
    set_ambient_color(r, g, b) {
      calls.push(["set_ambient_color", r, g, b]);
    },
    set_hemisphere_light(sr, sg, sb, gr, gg, gb, intensity) {
      calls.push(["set_hemisphere_light", sr, sg, sb, gr, gg, gb, intensity]);
    },
    set_shadow_enabled(enabled) {
      state.shadowEnabled = Boolean(enabled);
      calls.push(["set_shadow_enabled", state.shadowEnabled]);
    },
    set_shadow_target(x, y, z) {
      state.shadowTarget = new Float32Array([x, y, z]);
      calls.push(["set_shadow_target", x, y, z]);
      return true;
    },
    set_shadow_frustum(left, right, top, bottom, near, far) {
      state.shadowFrustum = new Float32Array([left, right, top, bottom, near, far]);
      calls.push(["set_shadow_frustum", left, right, top, bottom, near, far]);
      return true;
    },
    set_shadow_bias(bias) {
      calls.push(["set_shadow_bias", bias]);
    },
    set_shadow_softness(softness) {
      calls.push(["set_shadow_softness", softness]);
    },
    set_bloom_intensity(intensity) {
      calls.push(["set_bloom_intensity", intensity]);
    },
    set_bloom_threshold(threshold) {
      state.bloomThreshold = threshold;
      calls.push(["set_bloom_threshold", threshold]);
    },
    set_bloom_radius(radius) {
      state.bloomRadius = radius;
      calls.push(["set_bloom_radius", radius]);
    },
    set_tone_mapping(mode) {
      state.toneMapping = mode;
      calls.push(["set_tone_mapping", mode]);
    },
    set_exposure(value) {
      calls.push(["set_exposure", value]);
    },
    set_fog_density(density) {
      state.fogDensity = density;
      calls.push(["set_fog_density", density]);
    },
    set_depth_fog_enabled(enabled) {
      state.depthFogEnabled = Boolean(enabled);
      calls.push(["set_depth_fog_enabled", state.depthFogEnabled]);
    },
    get_shadow_enabled() {
      return state.shadowEnabled;
    },
    get_shadow_map_size() {
      return state.shadowMapSize;
    },
    get_shadow_frustum() {
      return state.shadowFrustum;
    },
    get_shadow_target() {
      return state.shadowTarget;
    },
    get_bloom_threshold() {
      return state.bloomThreshold;
    },
    get_bloom_radius() {
      return state.bloomRadius;
    },
    get_tone_mapping() {
      return state.toneMapping;
    },
    get_fog_density() {
      return state.fogDensity;
    },
    get_depth_fog_enabled() {
      return state.depthFogEnabled;
    },
  };
}

test("applyBattlefieldLighting configures fixed key/fill, tight arena shadows, post-FX and fog off", () => {
  const fake = makeFakeEngine();
  const result = applyBattlefieldLighting(fake);

  assert.equal(result.applied.sunDirection, true);
  assert.equal(result.applied.sunColor, true);
  assert.equal(result.applied.ambient, true);
  assert.equal(result.applied.hemisphere, true);
  assert.equal(result.applied.shadowEnabled, true);
  assert.equal(result.applied.shadowTarget, true);
  assert.equal(result.applied.shadowFrustum, true);
  assert.equal(result.applied.shadowBias, true);
  assert.equal(result.applied.shadowSoftness, true);
  assert.equal(result.applied.bloomIntensity, true);
  assert.equal(result.applied.toneMapping, true);
  assert.equal(result.applied.fog, true);

  const f = BATTLEFIELD_LIGHTING.shadow.frustum;
  assert.deepEqual(result.readback.shadowFrustum, [f.left, f.right, f.top, f.bottom, f.near, f.far]);
  assert.deepEqual(result.readback.shadowTarget, [0, 0, 0]);
  assert.equal(result.readback.shadowEnabled, BATTLEFIELD_LIGHTING.shadow.enabled);
  assert.equal(result.readback.fogDensity, 0);
  assert.equal(result.readback.depthFogEnabled, false);
  assert.equal(result.readback.toneMapping, BATTLEFIELD_LIGHTING.postFx.toneMapping);
});

test("the ambient light reaches the engine inside the sky and ground light", () => {
  const fake = makeFakeEngine();
  applyBattlefieldLighting(fake, { ambient: [0.4, 0.2, 0.1], hemisphere: { sky: [1, 0.5, 0], ground: [0.2, 0.4, 0.6], intensity: 0.5 } });
  const near = (actual, expected) => expected.forEach((value, i) => assert.ok(Math.abs(actual[i] - value) < 1e-9, `${actual}`));
  assert.deepEqual(fake.calls.find(([name]) => name === "set_ambient_color"), ["set_ambient_color", 0, 0, 0]);
  near(fake.calls.find(([name]) => name === "set_hemisphere_light").slice(1), [0.58, 0.29, 0.02, 0.18, 0.24, 0.32, 1]);
  near(skyAndGround({ ambient: [0, 0, 0], hemisphere: { sky: [1, 1, 1], ground: [0, 0, 0], intensity: 0.3 } }), [0.3, 0.3, 0.3, 0, 0, 0]);
});

test("applyBattlefieldLighting supports overrides and missing engine methods safely", () => {
  const fake = makeFakeEngine();
  const off = applyBattlefieldLighting(fake, {
    shadow: { enabled: false },
    postFx: { bloomIntensity: 0, toneMapping: TONE_MAPPING.neutral },
  });
  assert.equal(off.readback.shadowEnabled, false);
  assert.equal(off.readback.toneMapping, TONE_MAPPING.neutral);

  const empty = applyBattlefieldLighting({});
  assert.equal(empty.applied.sunDirection, false);
  assert.equal(empty.applied.shadowEnabled, false);
  assert.equal(readEngineLightingState(null), null);
});

test("tanks enable shadows only on primary silhouette leaves and keep pads and smoke off", () => {
  function collectMeshes(node, out = []) {
    if (node._type === "Mesh") out.push(node);
    if (Array.isArray(node.children)) {
      for (const child of node.children) collectMeshes(child, out);
    }
    return out;
  }

  for (const kind of TANK_KINDS) {
    const tank = createTankModel(kind);
    tank.setDamage(1, 3);
    const meshes = collectMeshes(tank.root);
    const casters = meshes.filter((mesh) => mesh.castShadow);
    const nonCasters = meshes.filter((mesh) => !mesh.castShadow);

    assert.equal(casters.length, 5, `${kind} should have exactly 5 shadow-casting leaves`);
    for (const mesh of casters) {
      assert.match(mesh.name, /^(Chassis|LeftTrack|RightTrack|TurretBase|Barrel)_/);
      assert.equal(mesh.receiveShadow, true);
    }
    const pads = nonCasters.filter((mesh) => mesh.name.startsWith("TrackPad_"));
    const puffs = nonCasters.filter((mesh) => mesh.name.startsWith("SmokePuff_"));
    const expectedPads = kind === "boss" ? 4 : 2;
    assert.equal(pads.length, expectedPads);
    assert.ok(puffs.length >= 5);
    for (const mesh of [...pads, ...puffs]) {
      assert.equal(mesh.castShadow, false);
      assert.equal(mesh.receiveShadow, false);
    }
  }
});

test("requestDrawRoute asks for the direct draw route and survives an engine without it", () => {
  const calls = [];
  assert.equal(DRAW_ROUTE, "force_original");
  assert.equal(requestDrawRoute({ set_meshlet_route_mode: (mode) => calls.push(mode) }), DRAW_ROUTE);
  assert.equal(requestDrawRoute({ set_meshlet_route_mode: (mode) => calls.push(mode) }, "auto"), "auto");
  assert.deepEqual(calls, ["force_original", "auto"]);
  assert.equal(requestDrawRoute({}), null);
  assert.equal(requestDrawRoute(null), null);
  assert.equal(requestDrawRoute({ set_meshlet_route_mode() { throw new Error("no route"); } }), null);
});
