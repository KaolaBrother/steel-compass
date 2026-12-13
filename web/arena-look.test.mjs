import test from "node:test";
import assert from "node:assert/strict";
import { LOOK_DEFAULTS, LOOK_VEIL, LOOK_WGSL, applyLook, applyLookSafe, composerReady, createLookComposer, lookFailed, lookUniforms, veilLevel, veiledLook } from "./arena/look-pass.mjs";
import { QUALITY_PRESETS } from "./quality.mjs";
import { STAGE_THEMES } from "./stage-themes.mjs";

function recordingEngine(reply = '{"ok":true,"results":[{"name":"look","ok":true}]}') {
  const calls = [];
  return {
    calls,
    set_composer_chain(body) {
      calls.push(JSON.parse(body));
      if (reply instanceof Error) throw reply;
      return reply;
    },
  };
}

test("the look shader reads exactly the uniforms the pass declares", () => {
  const used = new Set([...LOOK_WGSL.matchAll(/uniforms\.([A-Za-z]+)/g)].map((m) => m[1]));
  assert.deepEqual([...used].sort(), Object.keys(LOOK_DEFAULTS).sort());
  assert.match(LOOK_WGSL, /@fragment\s+fn fs_look\(in: VertexOut\) -> @location\(0\) vec4<f32>/);
  for (const [key, uniform] of Object.entries(lookUniforms())) assert.equal(uniform.value.length, 4, key);
  assert.deepEqual(lookUniforms({ ink: [0.1, 0.2, 0.3] }).ink.value, [0.1, 0.2, 0.3, 1]);
  assert.deepEqual(lookUniforms().edge.value, [...LOOK_DEFAULTS.edge]);
});

test("the composer carries one named shader pass and no texture or external reference", () => {
  const chain = createLookComposer().composer._toJSON();
  assert.equal(chain.passes.length, 1);
  assert.equal(chain.passes[0].name, "look");
  assert.equal(chain.passes[0].type, "shader");
  assert.equal(chain.passes[0].fragment_wgsl, LOOK_WGSL);
  assert.deepEqual(chain.textures, {});
  assert.doesNotMatch(LOOK_WGSL, /https?:/);
});

test("high installs the look pass and low clears the chain", () => {
  const engine = recordingEngine();
  const high = applyLook(engine, QUALITY_PRESETS.high, { cloud: [0.045, 0.02, 0] });
  assert.equal(high.ok, true);
  assert.equal(high.look, true);
  assert.equal(engine.calls[0].passes[0].name, "look");
  assert.deepEqual(engine.calls[0].passes[0].uniforms.cloud.value, [0.045, 0.02, 0, 0]);
  const low = applyLook(engine, QUALITY_PRESETS.low, { cloud: [0.045, 0.02, 0] });
  assert.equal(low.look, false);
  assert.deepEqual(engine.calls[1], { passes: [], textures: {} });
});

test("a refused or failing look pass falls back to an empty chain", () => {
  assert.equal(lookFailed(null), false);
  assert.equal(lookFailed({ ok: true, results: [{ name: "look", ok: true }] }), false);
  assert.equal(lookFailed({ ok: false, error: "x" }), true);
  assert.equal(lookFailed({ ok: true, results: [{ name: "look", ok: false, code: "pipeline" }] }), true);

  const fine = recordingEngine();
  const kept = applyLookSafe(fine, QUALITY_PRESETS.high);
  assert.equal(kept.look, true);
  assert.equal(kept.fallback, undefined);
  assert.equal(fine.calls.length, 1);

  const refusing = recordingEngine('{"ok":true,"results":[{"name":"look","ok":false,"code":"compile"}]}');
  const refused = applyLookSafe(refusing, QUALITY_PRESETS.high);
  assert.equal(refused.look, false);
  assert.deepEqual(refused.fallback, { error: null, results: [{ name: "look", ok: false, code: "compile" }] });
  assert.deepEqual(refusing.calls.map((body) => body.passes.length), [1, 0]);

  const throwing = recordingEngine(new Error("device lost"));
  const thrown = applyLookSafe(throwing, QUALITY_PRESETS.high);
  assert.equal(thrown.look, false);
  assert.equal(thrown.ok, false);
  assert.match(thrown.fallback.error, /device lost/);

  const low = recordingEngine();
  assert.equal(applyLookSafe(low, QUALITY_PRESETS.low).fallback, undefined);
  assert.equal(low.calls.length, 1);
  assert.equal(applyLookSafe({}, QUALITY_PRESETS.high), null);
});

test("composerReady reads the engine's readiness gate and reports a broken one as not ready", () => {
  assert.equal(composerReady({}), null);
  assert.deepEqual(composerReady({ composer_pass_readiness: () => '{"ok":true,"unready":[]}' }), { ok: true, unready: [] });
  assert.deepEqual(composerReady({ composer_pass_readiness: () => '{"ok":false,"unready":[{"pass":"look","code":"pipeline"}]}' }).unready, [{ pass: "look", code: "pipeline" }]);
  assert.equal(composerReady({ composer_pass_readiness: () => "not json" }).ok, false);
});

test("a missing or failing composer leaves the game running without the look", () => {
  assert.equal(applyLook({}, QUALITY_PRESETS.high), null);
  assert.equal(applyLook(null, QUALITY_PRESETS.high), null);
  const failed = applyLook(recordingEngine(new Error("no composer")), QUALITY_PRESETS.high);
  assert.equal(failed.ok, false);
  assert.match(failed.error, /no composer/);
});

test("every stage theme overrides only uniforms the look pass has", () => {
  for (const [level, theme] of Object.entries(STAGE_THEMES)) {
    for (const [key, value] of Object.entries(theme.look)) {
      assert.ok(key in LOOK_DEFAULTS, `theme ${level} look.${key}`);
      assert.equal(value.length, LOOK_DEFAULTS[key].length, `theme ${level} look.${key} length`);
    }
  }
});

test("a storm veils the outline and the cloud shadows in a few steps and leaves the grade alone", () => {
  assert.equal(veilLevel(0), 0);
  assert.equal(veilLevel(1), 1);
  assert.equal(veilLevel(7), 1);
  assert.equal(veilLevel(-1), 0);
  assert.equal(veilLevel(Number.NaN), 0);
  const levels = new Set();
  for (let k = 0; k <= 1.0001; k += 0.01) levels.add(veilLevel(k));
  assert.equal(levels.size, LOOK_VEIL.steps + 1, "a storm ramp swaps the chain a handful of times, not every frame");
  const base = { grade: [0.4, 0.2, 1, 0.01] };
  assert.equal(veiledLook(base, 0), base);
  const half = veiledLook(base, 0.5);
  assert.deepEqual(half.grade, base.grade);
  assert.deepEqual(half.edge.slice(0, 3), LOOK_DEFAULTS.edge.slice(0, 3));
  assert.ok(Math.abs(half.edge[3] - LOOK_DEFAULTS.edge[3] * 0.25) < 1e-9, "the outline fades faster than the storm thickens");
  assert.ok(Math.abs(half.cloud[2] - LOOK_DEFAULTS.cloud[2] * 0.25) < 1e-9);
  const full = veiledLook({ edge: [2, 0.1, 0.5, 0.9], cloud: [0.05, 0.02, 0.3] }, 1);
  assert.equal(full.edge[3], 0);
  assert.equal(full.cloud[2], 0);
  assert.equal(lookUniforms(full).edge.value[3], 0);
});
