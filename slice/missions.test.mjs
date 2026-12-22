import assert from "node:assert/strict";
import test from "node:test";
import { validateStage } from "./ai/director.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { INTERCEPT_STAGE, RESCUE_STAGE } from "./fixtures/mission-stages.mjs";
import { compiledArena, createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { createStageBot } from "./sim-harness.mjs";
import { INTERCEPT, RESCUE, SIM, SPECIALISTS } from "./tuning.mjs";

const IDLE = { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false };

function start(stage, options = {}) {
  const sim = createArenaSlice(stage, { seed: 5, lives: 5, ...options });
  sim.state.player.invincible = Infinity;
  sim.state.player.invincibleSource = null;
  return sim;
}

function quiet(stage) {
  const [phase] = stage.phases;
  return { ...stage, id: `${stage.id}-quiet`, phases: [{ ...phase, beats: [{ id: "never", gates: ["north-west"], trigger: { at: 9999 }, units: phase.beats[0].units }] }] };
}

function run(sim, seconds, each = null) {
  const events = [];
  const steps = Math.round(seconds / SIM.dt);
  for (let k = 0; k < steps && sim.state.outcome === null; k += 1) {
    each?.(sim);
    events.push(...stepArenaSlice(sim, IDLE));
  }
  return events;
}

function clearing(sim) {
  sim.state.enemies.length = 0;
  sim.state.brains.length = 0;
  sim.state.director.queue.length = 0;
  sim.state.director.fired.fill(true);
}

test("both trial stages are valid, and a captive in a wall or a road through one is refused", () => {
  const arena = compiledArena(RESCUE_STAGE.arena);
  assert.deepEqual(validateStage(RESCUE_STAGE, arena).problems, []);
  assert.deepEqual(validateStage(INTERCEPT_STAGE, arena).problems, []);
  const buried = { ...RESCUE_STAGE, phases: [{ ...RESCUE_STAGE.phases[0], objective: { kind: "rescue", captives: [{ name: "x", at: [-20, 6] }] } }] };
  assert.ok(validateStage(buried, arena).problems.some((p) => p.includes("captive")));
  const free = { ...INTERCEPT_STAGE, phases: [{ ...INTERCEPT_STAGE.phases[0], objective: { ...INTERCEPT_STAGE.phases[0].objective, limit: 6 } }] };
  assert.ok(validateStage(free, arena).problems.some((p) => p.includes("escape")));
});

test("a captive weakens by the clock alone, and its end loses the stage", () => {
  const sim = start(quiet(RESCUE_STAGE));
  const { state } = sim;
  clearing(sim);
  const [captive] = state.allies;
  assert.equal(captive.captive, true);
  run(sim, 11);
  const gone = 11 / RESCUE.lasts;
  assert.ok(Math.abs(captive.sp - captive.spMax * (1 - gone)) < 0.1, `${captive.sp} SP left`);
  const events = run(sim, RESCUE.lasts);
  assert.equal(state.outcome, "game-over");
  assert.equal(state.cause, "captive");
  assert.ok(events.some((e) => e.type === "ally-destroyed"));
  assert.ok(state.time >= RESCUE.lasts, `lost after ${state.time} s`);
});

test("standing by a captive frees it once no enemy is near, and the friend then follows", () => {
  const stage = quiet({ ...RESCUE_STAGE, phases: [{ ...RESCUE_STAGE.phases[0], objective: { kind: "rescue", captives: [...RESCUE_STAGE.phases[0].objective.captives, { name: "二号", at: [20, -4] }] } }] });
  const sim = start(stage);
  const { state } = sim;
  const [captive] = state.objective.captives;
  const beside = () => {
    state.player.x = captive.at[0] + 2.5;
    state.player.y = captive.at[1];
  };
  state.director.fired.fill(true);
  const guard = start(RESCUE_STAGE);
  run(guard, 3);
  const foe = guard.state.enemies[0];
  state.enemies.push(foe);
  run(sim, 1, () => {
    beside();
    foe.x = captive.at[0];
    foe.y = captive.at[1] - 5;
    foe.sp = foe.spMax;
  });
  assert.equal(captive.fill, 0);
  assert.equal(captive.contested, true);
  state.enemies.length = 0;
  const events = run(sim, RESCUE.seconds + 0.2, beside);
  assert.ok(events.some((e) => e.type === "captive-freed" && e.name === "麻雀"));
  const friend = state.allies.find((t) => t.id === captive.id);
  assert.equal(friend.captive, undefined);
  assert.equal(friend.invincible, 0);
  assert.equal(friend.sp, friend.spMax);
  assert.equal(state.outcome, null);
  run(sim, 6, () => {
    state.player.x = 0;
    state.player.y = 12;
  });
  assert.ok(Math.hypot(friend.x, friend.y - 12) < 9);
});

test("trucks drive the road one after another, and one too many that gets away loses the stage", () => {
  const sim = start(quiet(INTERCEPT_STAGE));
  const { state } = sim;
  const { limit, count } = state.objective;
  state.director.fired.fill(true);
  const events = run(sim, 200);
  const starts = events.filter((e) => e.type === "enemy-spawned" && e.unit === "truck").map((e) => e.at);
  assert.ok(starts[0] >= INTERCEPT.first - 0.1 && starts[1] - starts[0] >= INTERCEPT.gap - 0.1);
  assert.equal(events.filter((e) => e.type === "truck-escaped").length, limit + 1);
  assert.equal(state.outcome, "game-over");
  assert.equal(state.cause, "escaped");
  assert.ok(starts.length <= count);
  assert.ok(!events.some((e) => e.type === "shell-fired" && e.faction === "enemy"));
});

test("stopping enough trucks wins the stage", () => {
  const sim = start(quiet(INTERCEPT_STAGE));
  sim.state.director.fired.fill(true);
  run(sim, 200, ({ state }) => {
    for (const t of state.enemies) if (t.unit === "truck" && t.x > 0 && state.objective.escaped >= 1) t.sp = 0;
    state.enemies.filter((t) => !(t.sp > 0)).forEach((t) => state.enemies.splice(state.enemies.indexOf(t), 1));
  });
  assert.equal(sim.state.outcome, "level-complete");
  assert.equal(sim.state.cause, "stopped");
  assert.equal(sim.state.objective.escaped, 1);
});

test("a command car drives its neighbours on, and its loss ends that at once", () => {
  const sim = start(RESCUE_STAGE);
  const { state } = sim;
  run(sim, 4);
  const [a] = state.enemies;
  const leader = { ...a, id: 900, unit: "command", x: a.x + 3, y: a.y };
  state.enemies.push(leader);
  const events = run(sim, 0.1);
  assert.ok(events.some((e) => e.type === "unit-rallied" && e.enemy === a.id && e.by === 900));
  assert.equal(a.rallied, 900);
  assert.equal(leader.rallied, undefined);
  state.enemies.splice(state.enemies.indexOf(leader), 1);
  run(sim, 0.1);
  assert.equal(a.rallied, undefined);
});

test("a transport opens in sight of the player and lets three tanks out; dead before that it lets none out", () => {
  const stage = { ...RESCUE_STAGE, phases: [{ ...RESCUE_STAGE.phases[0], beats: [{ id: "one", gates: ["north-west"], trigger: { at: 0 }, units: [{ unit: "transport" }] }, { id: "never", gates: ["north-west"], trigger: { at: 9999 }, units: RESCUE_STAGE.phases[0].beats[0].units }] }] };
  for (const killed of [false, true]) {
    const sim = start(stage);
    const { state } = sim;
    run(sim, 2);
    const transport = state.enemies.find((t) => t.unit === "transport");
    const events = run(sim, SPECIALISTS.transport.open + 1.5, () => {
      state.player.x = transport.x + 6;
      state.player.y = transport.y + 6;
      if (killed && transport.unloadAt !== undefined) transport.sp = 0;
    });
    assert.ok(events.some((e) => e.type === "transport-opening"));
    const out = events.filter((e) => e.type === "enemy-spawned").length;
    assert.equal(out, killed ? 0 : SPECIALISTS.transport.squad.length);
    if (!killed) assert.equal(state.brains.find((b) => b.id === transport.id).role, "bulwark");
  }
});

test("a transport that has no sight of a player close by drives on until it can open", () => {
  const stage = { ...RESCUE_STAGE, phases: [{ ...RESCUE_STAGE.phases[0], beats: [{ id: "one", gates: ["north-west"], trigger: { at: 0 }, units: [{ unit: "transport" }] }, { id: "never", gates: ["north-west"], trigger: { at: 9999 }, units: RESCUE_STAGE.phases[0].beats[0].units }] }] };
  for (const [x, y] of [[-4, 5], [-2, 5], [0, 5]]) {
    const sim = start(stage);
    const { state } = sim;
    const events = run(sim, 25, () => {
      Object.assign(state.player, { x, y, vx: 0, vy: 0 });
      for (const tank of [...state.enemies, ...state.allies]) tank.sp = tank.spMax;
    });
    assert.ok(events.some((e) => e.type === "transport-opening"), `behind the wall at ${x}, ${y}`);
  }
});

test("a saved mission goes on exactly as the one that was not saved", () => {
  for (const stage of [RESCUE_STAGE, INTERCEPT_STAGE]) {
    const sim = start(stage);
    const bot = createStageBot("defender");
    for (let k = 0; k < 420 && sim.state.outcome === null; k += 1) stepArenaSlice(sim, bot(sim));
    const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [stage] });
    run(sim, 8);
    run(copy, 8);
    assert.equal(arenaHash(copy), arenaHash(sim));
  }
});
