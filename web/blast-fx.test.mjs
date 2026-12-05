import assert from "node:assert/strict";
import test from "node:test";
import { BLAST, blastChannels, debrisOffsets } from "./blast-fx.mjs";

test("blast ring expands to the damage footprint then fades out", () => {
  const maxRadius = 3;
  const duration = 1;
  const early = blastChannels(0.05, duration, maxRadius);
  assert.ok(early.ring.radius < maxRadius);
  const peak = blastChannels(BLAST.ringExpand + 0.02, duration, maxRadius);
  assert.equal(peak.ring.radius, maxRadius);
  const late = blastChannels(duration, duration, maxRadius);
  assert.equal(late.ring.opacity, 0);
  const mid = blastChannels(0.4, duration, maxRadius);
  assert.ok(mid.ring.opacity > 0 && mid.ring.opacity < BLAST.ringOpacity);
});

test("flash renders the simulation radius and fades, all channels end at zero", () => {
  const withSim = blastChannels(0.2, 1, 3, { simRadius: 1.7 });
  assert.equal(withSim.flash.scale, 1.7);
  const grown = blastChannels(BLAST.flashGrow, 1, 3);
  assert.equal(grown.flash.scale, 3);
  const end = blastChannels(1, 1, 3);
  assert.equal(end.flash.opacity, 0);
  assert.equal(end.flash.emissiveIntensity, 0);
  assert.equal(end.ring.opacity, 0);
  assert.equal(end.scorch.opacity, 0);
  assert.equal(end.debrisOpacity, 0);
});

test("scorch and debris fade within the effect duration", () => {
  const start = blastChannels(0.02, 1, 3);
  assert.ok(Math.abs(start.scorch.opacity - BLAST.scorchOpacity * 0.98) < 1e-9);
  assert.equal(start.debris.length, BLAST.debrisCount);
  assert.ok(Math.abs(start.debrisOpacity - 0.98) < 1e-9);
  const end = blastChannels(1.5, 1, 3);
  assert.equal(end.scorch.opacity, 0);
  assert.equal(end.debrisOpacity, 0);
});

test("debris offsets are deterministic per seed and bounded", () => {
  const a = debrisOffsets(7);
  const b = debrisOffsets(7);
  const c = debrisOffsets(8);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(a.length, BLAST.debrisCount);
  for (const off of a) {
    assert.ok(off.speed > 0 && off.speed <= BLAST.debrisSpeed * 1.3);
    assert.ok(off.lift > 0);
  }
});
