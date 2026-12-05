import assert from "node:assert/strict";
import test from "node:test";
import { MISSILE_TRAIL, createTrailSampler, trailChannels } from "./missile-trail.mjs";

function close(actual, expected, epsilon = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= epsilon, `expected ${expected}, got ${actual}`);
}

test("trail sampler anchors samples along the flight at the configured spacing", () => {
  const sampler = createTrailSampler({ cap: 4, spacing: 1 });
  assert.equal(sampler.push({ x: 0, y: 0, z: 0 }), true);
  assert.equal(sampler.points().length, 1);

  assert.equal(sampler.push({ x: 0.4, y: 0, z: 0 }), false);
  assert.equal(sampler.points().length, 1);
  assert.equal(sampler.points()[0].x, 0);

  assert.equal(sampler.push({ x: 1.1, y: 0.2, z: 0 }), true);
  assert.equal(sampler.points().length, 2);
  assert.equal(sampler.points()[0].x, 1.1);
  assert.equal(sampler.points()[1].x, 0);
});

test("trail sampler bends with the flight and is capped", () => {
  const cap = 5;
  const spacing = 0.5;
  const sampler = createTrailSampler({ cap, spacing });
  sampler.push({ x: 0, y: 0, z: 0 });
  for (let i = 1; i <= 20; i += 1) {
    sampler.push({ x: i * spacing, y: Math.sin(i * 0.4) * 0.3, z: i * spacing });
  }
  const points = sampler.points();
  assert.equal(points.length, cap);
  const head = points[0];
  assert.equal(head.x, 20 * spacing);
  assert.equal(head.z, 20 * spacing);
  const tail = points[cap - 1];
  assert.equal(tail.x, 16 * spacing);
  for (let i = 1; i < points.length; i += 1) {
    const step = Math.hypot(points[i - 1].x - points[i].x, points[i - 1].y - points[i].y, points[i - 1].z - points[i].z);
    assert.ok(step >= spacing - 1e-9 && step <= spacing * 2 + 1e-9, `sample spacing ${step}`);
  }
});

test("trail channels taper size, opacity and emissive toward the oldest sample", () => {
  const head = trailChannels(0);
  const tail = trailChannels(MISSILE_TRAIL.cap - 1);
  close(head.size, MISSILE_TRAIL.headSize);
  close(head.opacity, MISSILE_TRAIL.headOpacity);
  close(head.emissiveIntensity, MISSILE_TRAIL.headEmissive);
  close(tail.size, MISSILE_TRAIL.tailSize);
  close(tail.opacity, MISSILE_TRAIL.tailOpacity);
  close(tail.emissiveIntensity, MISSILE_TRAIL.tailEmissive);
  const mid = trailChannels(4);
  assert.ok(mid.size < head.size && mid.size > tail.size);
  assert.ok(mid.opacity < head.opacity && mid.opacity > tail.opacity);
});
