import assert from "node:assert/strict";
import test from "node:test";
import { QUALITY_MONITOR, QUALITY_PRESETS, createQuality, qualityFromSearch } from "./quality.mjs";

test("lite drops bloom and pulses, keeps two lamps and renders at 0.85", () => {
  assert.equal(QUALITY_PRESETS.full.antialias, "fxaa");
  assert.equal(QUALITY_PRESETS.full.bloom, true);
  assert.equal(QUALITY_PRESETS.full.maxLamps, 4);
  assert.equal(QUALITY_PRESETS.lite.bloom, false);
  assert.equal(QUALITY_PRESETS.lite.pulses, false);
  assert.equal(QUALITY_PRESETS.lite.maxLamps, 2);
  assert.equal(QUALITY_PRESETS.lite.resolutionScale, 0.85);
});

test("?quality=lite forces lite and never changes", () => {
  assert.equal(qualityFromSearch("?quality=lite"), "lite");
  assert.equal(qualityFromSearch("?stage=3&quality=full"), "full");
  assert.equal(qualityFromSearch("?quality=ultra"), null);
  const forced = createQuality({ search: "?quality=lite" });
  assert.equal(forced.preset.name, "lite");
  for (let index = 0; index < 500; index += 1) assert.equal(forced.update(5), false);
  assert.equal(forced.preset.name, "lite");
});

test("a rolling p95 over 120 frames drops full to lite once and never back", () => {
  const quality = createQuality();
  assert.equal(quality.preset.name, "full");
  for (let index = 0; index < 1000; index += 1) {
    assert.equal(quality.update(index % 20 === 0 ? 40 : 16.7), false);
  }
  assert.equal(quality.preset.name, "full");

  quality.reset();
  let drops = 0;
  for (let index = 0; index < QUALITY_MONITOR.window - 1; index += 1) {
    if (quality.update(40)) drops += 1;
  }
  assert.equal(drops, 0);
  assert.equal(quality.update(40), true);
  assert.equal(quality.preset.name, "lite");
  for (let index = 0; index < 1000; index += 1) {
    if (quality.update(index % 2 ? 40 : 5)) drops += 1;
  }
  assert.equal(drops, 0);
  assert.equal(quality.preset.name, "lite");
  assert.equal(quality.snapshot().dropped, true);
});

test("a stage bind resets the window so a load hitch never counts", () => {
  const quality = createQuality();
  for (let index = 0; index < QUALITY_MONITOR.window - 1; index += 1) quality.update(40);
  quality.reset();
  for (let index = 0; index < QUALITY_MONITOR.window - 1; index += 1) assert.equal(quality.update(16), false);
  assert.equal(quality.preset.name, "full");
});
