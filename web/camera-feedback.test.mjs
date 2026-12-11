import assert from "node:assert/strict";
import test from "node:test";
import { frameView } from "./arena/camera.mjs";
import { buildScene } from "./arena/scenes.mjs";
import { HEAVY_IMPACT_STRENGTH, PEAK_OFFSET, createCameraFeedback, impactStrengthForEvent } from "./camera-feedback.mjs";
import { FEEL_TIERS } from "./feel.mjs";

function stagePlan() {
  const { compiled } = buildScene("proving-ground");
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of compiled.outline) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { bounds: { x: minX, y: minY, w: maxX - minX, h: maxY - minY } };
}

function makeStubCamera() {
  return {
    fov: 0,
    aspect: 0,
    near: 0,
    far: 0,
    position: {
      x: 0,
      y: 0,
      z: 0,
      set(x, y, z) {
        this.x = x;
        this.y = y;
        this.z = z;
      },
    },
    target: { x: 0, y: 0, z: 0 },
    lookAt(x, y, z) {
      this.target = { x, y, z };
    },
  };
}

test("impact strength follows the feel tiers: light 0, medium 0.12, heavy keeps existing strengths", () => {
  assert.equal(impactStrengthForEvent({ type: "boss-destroyed" }), 0);
  assert.equal(impactStrengthForEvent({ type: "bomb-exploded" }), HEAVY_IMPACT_STRENGTH["bomb-exploded"]);
  assert.equal(impactStrengthForEvent({ type: "player-destroyed" }), HEAVY_IMPACT_STRENGTH["player-destroyed"]);
  assert.equal(impactStrengthForEvent({ type: "missile-impact" }), HEAVY_IMPACT_STRENGTH["missile-impact"]);
  assert.equal(impactStrengthForEvent({ type: "missile-wall-impact" }), HEAVY_IMPACT_STRENGTH["missile-wall-impact"]);
  assert.equal(impactStrengthForEvent({ type: "missile-ground-impact" }), HEAVY_IMPACT_STRENGTH["missile-ground-impact"]);
  assert.equal(impactStrengthForEvent({ type: "tank-hit", faction: "player", damage: 2, blocked: false }), HEAVY_IMPACT_STRENGTH["heavy-tank-hit"]);
  assert.equal(impactStrengthForEvent({ type: "boss-phase-changed", enemy: "boss" }), 0);

  assert.equal(impactStrengthForEvent({ type: "shot-fired", source: "player", direction: "up" }), 0);
  assert.equal(impactStrengthForEvent({ type: "wall-hit", material: "masonry", source: "player" }), 0);
  assert.equal(impactStrengthForEvent({ type: "wall-hit", material: "sandbag", source: "player" }), 0);
  assert.equal(impactStrengthForEvent({ type: "tank-hit", faction: "enemy", damage: 1, blocked: false, destroyed: false }), 0);
  assert.equal(FEEL_TIERS.light.shake, 0);

  assert.equal(impactStrengthForEvent({ type: "tank-destroyed", target: 3 }), 0);
  assert.equal(impactStrengthForEvent({ type: "tank-hit", faction: "player", damage: 1, blocked: false }), FEEL_TIERS.medium.shake);
  assert.equal(impactStrengthForEvent({ type: "wall-hit", material: "steel", source: "player" }), FEEL_TIERS.medium.shake);
  assert.equal(FEEL_TIERS.medium.shake, 0.12);

  assert.equal(impactStrengthForEvent({ type: "shot-fired" }), 0);
  assert.equal(impactStrengthForEvent({ type: "shot-fired", source: "enemy" }), 0);
  assert.equal(impactStrengthForEvent({ type: "enemy-spawned" }), 0);
  assert.equal(impactStrengthForEvent({ type: "wall-hit", material: "steel", source: "enemy" }), 0);
  assert.equal(impactStrengthForEvent({ type: "shots-collided" }), 0);
  assert.equal(impactStrengthForEvent({ type: "tank-hit", damage: 4, blocked: true }), 0);
  assert.equal(impactStrengthForEvent({ type: "tank-destroyed", target: 3 }), 0);
  assert.equal(impactStrengthForEvent({ type: "unknown-event" }), 0);
  assert.equal(impactStrengthForEvent(null), 0);
});

test("cannon fire and its routine hits leave the camera still on every frame", () => {
  for (const source of ["player", "enemy"]) {
    for (const direction of ["up", "down", "left", "right"]) {
      const feedback = createCameraFeedback({ isReducedMotion: () => false });
      const camera = makeStubCamera();
      const baseView = frameView(stagePlan(), 16 / 9);
      for (let frame = 0; frame < 30; frame += 1) {
        const events = [
          ...(frame % 6 === 0 ? [{ type: "shot-fired", source, direction }] : []),
          ...(frame % 6 === 3 ? [
            { type: "wall-hit", material: "masonry", source: "player" },
            { type: "wall-hit", element: "brick", damaged: true, source },
            { type: "tank-destroyed", target: 4 },
            { type: "boss-destroyed", enemy: "boss" },
            { type: "missile-impact", faction: "enemy" },
            { type: "bomb-exploded", hitTargetIds: ["enemy-3"] },
            { type: "tank-hit", faction: "enemy", damage: 2, blocked: false, destroyed: false },
          ] : []),
        ];
        assert.equal(feedback.triggerEvents(events), false, `${source} ${direction} fire cycle moves no camera`);
        assert.equal(feedback.step(1 / 60).changed, false);
        feedback.applyToCamera(camera, baseView);
        assert.deepEqual(feedback.offset(), { x: 0, y: 0, z: 0 });
        assert.deepEqual([camera.position.x, camera.position.y, camera.position.z], [baseView.position.x, baseView.position.y, baseView.position.z]);
      }
      assert.equal(feedback.snapshot().active, false);
      assert.equal(feedback.snapshot().triggers, 0);
    }
  }

  const heavy = createCameraFeedback({ isReducedMotion: () => false });
  heavy.trigger(0.45);
  assert.ok(Math.abs(heavy.offset().x) <= PEAK_OFFSET.x + 1e-12);
  assert.ok(Math.abs(heavy.offset().z) <= PEAK_OFFSET.z + 1e-12);
});

test("heavy-impact camera offset is damped, bounded, settles to exact zero, and preserves framing", () => {
  const feedback = createCameraFeedback({ isReducedMotion: () => false });
  const camera = makeStubCamera();
  const plan = stagePlan();
  const baseView = frameView(plan, 440 / 956);
  const originalPos = { ...baseView.position };
  const originalTarget = { ...baseView.target };

  assert.equal(feedback.triggerEvents([{ type: "boss-destroyed" }, { type: "missile-impact" }]), true);
  const initial = feedback.offset();
  assert.ok(Math.hypot(initial.x, initial.z) > 0.05);
  assert.equal(initial.y, 0);
  assert.ok(Math.hypot(initial.x, initial.z) <= 0.46);

  let maxMag = Math.hypot(initial.x, initial.z);
  for (let i = 0; i < 30; i += 1) {
    const step = feedback.step(1 / 60);
    const mag = Math.hypot(step.x, step.z);
    if (mag > maxMag) maxMag = mag;
    feedback.applyToCamera(camera, baseView);
    assert.deepEqual(baseView.position, originalPos);
    assert.deepEqual(baseView.target, originalTarget);
    assert.ok(Math.abs((camera.position.x - baseView.position.x) - (camera.target.x - baseView.target.x)) < 1e-12);
    assert.ok(Math.abs((camera.position.z - baseView.position.z) - (camera.target.z - baseView.target.z)) < 1e-12);
    for (const [x, z] of [
      [plan.bounds.x, plan.bounds.y],
      [plan.bounds.x + plan.bounds.w, plan.bounds.y],
      [plan.bounds.x, plan.bounds.y + plan.bounds.h],
      [plan.bounds.x + plan.bounds.w, plan.bounds.y + plan.bounds.h],
    ]) {
      const rel = {
        x: x - camera.position.x,
        y: -camera.position.y,
        z: z - camera.position.z,
      };
      const dx = camera.target.x - camera.position.x;
      const dy = camera.target.y - camera.position.y;
      const dz = camera.target.z - camera.position.z;
      const dist = Math.hypot(dx, dy, dz);
      const forward = { x: dx / dist, y: dy / dist, z: dz / dist };
      const right = { x: 1, y: 0, z: 0 };
      const up = {
        x: right.y * forward.z - right.z * forward.y,
        y: right.z * forward.x - right.x * forward.z,
        z: right.x * forward.y - right.y * forward.x,
      };
      const depth = rel.x * forward.x + rel.y * forward.y + rel.z * forward.z;
      const ndcX = (rel.x * right.x + rel.y * right.y + rel.z * right.z) / (depth * baseView.tanX);
      const ndcY = (rel.x * up.x + rel.y * up.y + rel.z * up.z) / (depth * baseView.tanY);
      assert.ok(Math.abs(ndcX) <= 1 && Math.abs(ndcY) <= 1, `corner clipped: ${ndcX}, ${ndcY}`);
    }
  }
  assert.ok(maxMag <= 0.46);
  assert.deepEqual(feedback.offset(), { x: 0, y: 0, z: 0 });
  assert.equal(feedback.snapshot().active, false);
});

test("reduced motion bypasses impulses and reset clears active offset immediately", () => {
  let reduced = true;
  const feedback = createCameraFeedback({ isReducedMotion: () => reduced });
  assert.equal(feedback.triggerEvents([{ type: "player-destroyed" }]), false);
  assert.equal(feedback.triggerEvents([{ type: "shot-fired", source: "player", direction: "up" }]), false);
  assert.deepEqual(feedback.offset(), { x: 0, y: 0, z: 0 });
  assert.equal(feedback.snapshot().active, false);
  assert.equal(feedback.snapshot().reducedMotion, true);

  reduced = false;
  assert.equal(feedback.triggerEvents([{ type: "missile-impact" }]), true);
  assert.equal(feedback.snapshot().active, true);

  reduced = true;
  const cleared = feedback.step(1 / 60);
  assert.equal(cleared.changed, true);
  assert.equal(cleared.active, false);
  assert.deepEqual(feedback.offset(), { x: 0, y: 0, z: 0 });

  reduced = false;
  feedback.triggerEvents([{ type: "player-destroyed" }]);
  assert.equal(feedback.snapshot().active, true);
  assert.equal(feedback.reset(), true);
  assert.equal(feedback.reset(), false);
  assert.deepEqual(feedback.offset(), { x: 0, y: 0, z: 0 });
  assert.equal(feedback.snapshot().active, false);
});
