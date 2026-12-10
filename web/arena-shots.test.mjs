import test from "node:test";
import assert from "node:assert/strict";
import { ARENA_VIEW } from "../slice/tuning.mjs";
import { createShots, inputBusy } from "./arena/shots.mjs";

const S = ARENA_VIEW.shots;
const PLAY = { focus: { x: 0, y: 0 }, dolly: 1 };
const IDLE = { keys: [], fireHeld: [], stick: null, aimPad: null, pad: { move: { x: 0, y: 0 }, aim: null, fire: false, ability: false, support: false }, mouse: {} };

function run(shots, seconds, held = false, step = 0.05) {
  const poses = [];
  for (let t = 0; t < seconds; t += step) {
    const p = shots.step(step, PLAY, held);
    if (p === null) return { poses, ended: true };
    poses.push(p);
  }
  return { poses, ended: false };
}

test("inputBusy sees stick, aim pad, keys, fire and pad input, and an idle state", () => {
  assert.equal(inputBusy(IDLE), false);
  assert.equal(inputBusy({ ...IDLE, stick: { ox: 1, oy: 1 } }), true);
  assert.equal(inputBusy({ ...IDLE, aimPad: {} }), true);
  assert.equal(inputBusy({ ...IDLE, keys: ["KeyW"] }), true);
  assert.equal(inputBusy({ ...IDLE, fireHeld: [1] }), true);
  assert.equal(inputBusy({ ...IDLE, space: true }), true);
  assert.equal(inputBusy({ ...IDLE, touchAbility: true }), true);
  assert.equal(inputBusy({ ...IDLE, mouse: { ability: true } }), true);
  assert.equal(inputBusy({ ...IDLE, pad: { ...IDLE.pad, fire: true } }), true);
  assert.equal(inputBusy({ ...IDLE, pad: { ...IDLE.pad, move: { x: 0.2, y: 0 } } }), true);
  assert.equal(inputBusy({ ...IDLE, pad: { ...IDLE.pad, aim: { x: 0, y: 0 } } }), true);
  assert.equal(inputBusy(null), false);
});

test("the flyover starts on the objective, lands on the play framing and blocks the sim", () => {
  const shots = createShots();
  const objective = { x: 8, y: -4 };
  assert.equal(shots.flyover(objective, PLAY), true);
  const { poses, ended } = run(shots, S.flyover.seconds + 0.2);
  assert.equal(ended, true);
  assert.equal(shots.active, null);
  assert.equal(poses[0].focus.x > PLAY.focus.x, true);
  assert.ok(Math.abs(poses[0].focus.x - objective.x) < Math.abs(poses[0].focus.x - PLAY.focus.x));
  assert.ok(poses[0].dolly > PLAY.dolly, "flyover opens wider than play");
  const last = poses.at(-1);
  assert.ok(Math.abs(last.focus.x - PLAY.focus.x) < 0.15, `lands on play focus, got ${last.focus.x}`);
  assert.ok(Math.abs(last.dolly - PLAY.dolly) < 0.05, `lands on play dolly, got ${last.dolly}`);
});

test("a shot queued while input is held waits, then abandons without running", () => {
  const shots = createShots();
  shots.flyover({ x: 8, y: -4 }, PLAY);
  let saw = shots.step(0.05, PLAY, true);
  assert.ok(saw !== null && Math.abs(saw.focus.x - PLAY.focus.x) < 1e-9, "held input keeps the play pose");
  for (let t = 0; t < S.abandon + 0.2; t += 0.05) saw = shots.step(0.05, PLAY, true);
  assert.equal(saw, null);
  assert.equal(shots.active, null);
  assert.equal(shots.step(0.05, PLAY, false), null, "an abandoned shot never runs");
});

test("a shot queued while input is held still runs once the input releases", () => {
  const shots = createShots();
  shots.bossEntrance({ x: 4, y: 4 }, PLAY);
  shots.step(0.05, PLAY, true);
  const out = shots.step(0.05, PLAY, false);
  assert.ok(out !== null);
  assert.equal(shots.active, "boss");
});

test("any input skips a running shot back onto the play framing", () => {
  const shots = createShots();
  shots.bossEntrance({ x: 4, y: 4 }, PLAY);
  for (let t = 0; t < 0.5; t += 0.05) shots.step(0.05, PLAY, false);
  const skipped = shots.step(0.05, PLAY, true);
  assert.equal(skipped, null);
  assert.equal(shots.active, null);
  assert.equal(shots.step(0.05, PLAY, false), null);
});

test("the boss shot arrives on the point, holds, and the kill shot returns home", () => {
  for (const [kind, spec, start] of [["boss", S.boss, (s, p) => s.bossEntrance({ x: 4, y: 4 }, p)], ["kill", S.kill, (s, p) => s.lastKill({ x: -6, y: 2 }, p)]]) {
    const shots = createShots();
    start(shots, PLAY);
    const { poses, ended } = run(shots, spec.seconds + 0.2);
    assert.equal(ended, true);
    const arrived = poses[Math.floor((spec.arrive * spec.seconds) / 0.05) + 1];
    const want = kind === "boss" ? { x: 4, y: 4 } : { x: -6, y: 2 };
    assert.ok(Math.hypot(arrived.focus.x - want.x, arrived.focus.y - want.y) < 0.3, `${kind} arrives on the point`);
    assert.ok(Math.abs(arrived.dolly - spec.dolly) < 0.06, `${kind} reaches its dolly`);
    const held = poses[Math.floor((((spec.arrive + spec.hold) / 2) * spec.seconds) / 0.05)];
    assert.ok(Math.hypot(held.focus.x - want.x, held.focus.y - want.y) < 0.4, `${kind} holds on the point`);
    const last = poses.at(-1);
    assert.ok(Math.hypot(last.focus.x - PLAY.focus.x, last.focus.y - PLAY.focus.y) < 0.2, `${kind} ends on play focus`);
  }
});

test("only the flyover blocks the sim, and only while it is running", () => {
  const shots = createShots();
  shots.flyover({ x: 8, y: -4 }, PLAY);
  assert.equal(shots.blocksSim(), false, "not while waiting for input");
  shots.step(0.05, PLAY, false);
  assert.equal(shots.blocksSim(), true);
  const boss = createShots();
  boss.bossEntrance({ x: 4, y: 4 }, PLAY);
  boss.step(0.05, PLAY, false);
  assert.equal(boss.blocksSim(), false);
});

test("depth of field rides only the flyover and reports its focus point", () => {
  const shots = createShots();
  shots.flyover({ x: 8, y: -4 }, PLAY);
  assert.equal(shots.dof(), null, "no dof while the shot waits");
  shots.step(0.05, PLAY, false);
  assert.ok(shots.dof() !== null);
  const boss = createShots();
  boss.bossEntrance({ x: 4, y: 4 }, PLAY);
  boss.step(0.05, PLAY, false);
  assert.equal(boss.dof(), null);
});

test("a second shot cannot cut in and an invalid point does not start one", () => {
  const shots = createShots();
  assert.equal(shots.bossEntrance({ x: 4, y: 4 }, PLAY), true);
  assert.equal(shots.lastKill({ x: 0, y: 0 }, PLAY), false);
  shots.skip();
  assert.equal(shots.lastKill(null, PLAY), false);
  assert.equal(shots.lastKill({ x: NaN, y: 0 }, PLAY), false);
  assert.equal(shots.lastKill({ x: 0, y: 0 }, PLAY), true);
});
