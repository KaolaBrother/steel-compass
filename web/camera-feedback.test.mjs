import assert from "node:assert/strict";
import test from "node:test";
import { GRID, STAGES } from "../slice/stage-layouts.mjs";
import { frameView, planStage } from "./stage-plan.mjs";
import { HEAVY_IMPACT_STRENGTH, PEAK_OFFSET, SHOT_KICK, createCameraFeedback, impactStrengthForEvent } from "./camera-feedback.mjs";
import { FEEL_TIERS } from "./feel.mjs";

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

test("impact strength follows the feel tiers: light 0.05, medium 0.12, heavy keeps existing strengths", () => {
  assert.equal(impactStrengthForEvent({ type: "boss-destroyed" }), HEAVY_IMPACT_STRENGTH["boss-destroyed"]);
  assert.equal(impactStrengthForEvent({ type: "wall-destroyed", element: "eagle" }), HEAVY_IMPACT_STRENGTH["eagle-destroyed"]);
  assert.equal(impactStrengthForEvent({ type: "bomb-exploded" }), HEAVY_IMPACT_STRENGTH["bomb-exploded"]);
  assert.equal(impactStrengthForEvent({ type: "player-destroyed" }), HEAVY_IMPACT_STRENGTH["player-destroyed"]);
  assert.equal(impactStrengthForEvent({ type: "missile-impact" }), HEAVY_IMPACT_STRENGTH["missile-impact"]);
  assert.equal(impactStrengthForEvent({ type: "missile-wall-impact" }), HEAVY_IMPACT_STRENGTH["missile-wall-impact"]);
  assert.equal(impactStrengthForEvent({ type: "missile-ground-impact" }), HEAVY_IMPACT_STRENGTH["missile-ground-impact"]);
  assert.equal(impactStrengthForEvent({ type: "tank-hit", damage: 2, blocked: false }), HEAVY_IMPACT_STRENGTH["heavy-tank-hit"]);
  assert.equal(impactStrengthForEvent({ type: "boss-phase-changed", enemy: "boss" }), 0);

  assert.equal(impactStrengthForEvent({ type: "shot-fired", source: "player", direction: "up" }), FEEL_TIERS.light.shake);
  assert.equal(impactStrengthForEvent({ type: "brick-hit" }), FEEL_TIERS.light.shake);
  assert.equal(impactStrengthForEvent({ type: "wall-hit", element: "brick", damaged: true, source: "player" }), FEEL_TIERS.light.shake);
  assert.equal(impactStrengthForEvent({ type: "tank-hit", target: "enemy-3", damage: 1, blocked: false, destroyed: false }), FEEL_TIERS.light.shake);
  assert.equal(FEEL_TIERS.light.shake, 0.05);

  assert.equal(impactStrengthForEvent({ type: "enemy-destroyed", enemy: "enemy-3" }), FEEL_TIERS.medium.shake);
  assert.equal(impactStrengthForEvent({ type: "tank-hit", target: "player", damage: 1, blocked: false }), FEEL_TIERS.medium.shake);
  assert.equal(impactStrengthForEvent({ type: "wall-hit", element: "steel", source: "player" }), FEEL_TIERS.medium.shake);
  assert.equal(FEEL_TIERS.medium.shake, 0.12);

  assert.equal(impactStrengthForEvent({ type: "shot-fired" }), 0);
  assert.equal(impactStrengthForEvent({ type: "shot-fired", source: "enemy" }), 0);
  assert.equal(impactStrengthForEvent({ type: "enemy-shot-fired", enemy: "enemy-3" }), 0);
  assert.equal(impactStrengthForEvent({ type: "wall-hit", element: "steel", source: "enemy" }), 0);
  assert.equal(impactStrengthForEvent({ type: "wall-destroyed", element: "brick" }), 0);
  assert.equal(impactStrengthForEvent({ type: "tank-hit", damage: 4, blocked: true }), 0);
  assert.equal(impactStrengthForEvent({ type: "tank-destroyed", target: "enemy-3" }), 0);
  assert.equal(impactStrengthForEvent({ type: "unknown-event" }), 0);
  assert.equal(impactStrengthForEvent(null), 0);
});

test("a player shot kicks the camera along the shot for 60 ms and settles to zero", () => {
  const feedback = createCameraFeedback({ isReducedMotion: () => false });
  assert.equal(feedback.triggerEvents([{ type: "shot-fired", source: "player", direction: "right" }]), true);
  const snap = feedback.snapshot();
  assert.equal(snap.kicking, true);
  assert.ok(feedback.offset().x > 0);
  feedback.step(SHOT_KICK.duration / 2);
  assert.equal(feedback.snapshot().kicking, true);
  feedback.step(SHOT_KICK.duration / 2 + 1e-6);
  assert.equal(feedback.snapshot().kicking, false);
  for (let i = 0; i < 30; i += 1) feedback.step(1 / 60);
  assert.deepEqual(feedback.offset(), { x: 0, y: 0, z: 0 });

  const enemyShot = createCameraFeedback({ isReducedMotion: () => false });
  enemyShot.triggerEvents([{ type: "shot-fired", source: "enemy", direction: "right" }]);
  assert.equal(enemyShot.snapshot().kicks, 0);

  const heavy = createCameraFeedback({ isReducedMotion: () => false });
  heavy.trigger(0.45);
  heavy.kick(1, 0);
  assert.ok(Math.abs(heavy.offset().x) <= PEAK_OFFSET.x + 1e-12);
  assert.ok(Math.abs(heavy.offset().z) <= PEAK_OFFSET.z + 1e-12);
});

test("heavy-impact camera offset is damped, bounded, settles to exact zero, and preserves framing", () => {
  const feedback = createCameraFeedback({ isReducedMotion: () => false });
  const camera = makeStubCamera();
  const plan = planStage(STAGES[0], GRID);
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
  assert.equal(feedback.triggerEvents([{ type: "boss-destroyed" }]), false);
  assert.equal(feedback.triggerEvents([{ type: "shot-fired", source: "player", direction: "up" }]), false);
  assert.equal(feedback.kick(1, 0), false);
  assert.equal(feedback.snapshot().kicks, 0);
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
  feedback.triggerEvents([{ type: "boss-destroyed" }]);
  assert.equal(feedback.snapshot().active, true);
  assert.equal(feedback.reset(), true);
  assert.equal(feedback.reset(), false);
  assert.deepEqual(feedback.offset(), { x: 0, y: 0, z: 0 });
  assert.equal(feedback.snapshot().active, false);
});
