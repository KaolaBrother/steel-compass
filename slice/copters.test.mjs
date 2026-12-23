import assert from "node:assert/strict";
import test from "node:test";

import { arc, arena, gate, polygon, polyline, wall } from "./arena/spec.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { aloft } from "./fire-control.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { createStageBot } from "./sim-harness.mjs";
import { COPTER, SIM, UNITS } from "./tuning.mjs";

const STILL = Object.freeze({ move: { x: 0, y: 0 } });
const only = (log, type) => log.filter((e) => e.type === type);

function ground(solids = []) {
  return arena({
    level: 2,
    name: "空地",
    biome: "courtyard",
    landmark: "nothing",
    tacticalIdea: "open ground",
    size: { w: 80, h: 80 },
    outline: polygon([[-39, -39], [39, -39], [39, 39], [-39, 39]]),
    terrain: [],
    solids: [wall({ material: "masonry", height: "full", path: arc(-30, -30, 1.2, 0, 360) }), ...solids],
    props: [],
    cover: [],
    lamps: [[0, 0]],
    markers: { start: [0, 0], beacon: [-30, -30], gates: [gate("north", [0, 20])], perches: [], supply: [[-2, 4]], objectives: [] },
  });
}

const OPEN = ground();

function sky({ seed = 1, drones = false, later = true, field = OPEN } = {}) {
  const beats = [{ id: "air", gates: ["north"], trigger: { at: 0 }, units: [{ unit: "copter" }] }];
  if (later) beats.push({ id: "later", gates: ["north"], trigger: { at: 500 }, units: [{ unit: "basic" }] });
  const sim = createArenaSlice({ ...PROVING_STAGE, arena: field, id: "sky", level: 12, aces: 0, phases: [{ objective: { kind: "defend" }, cap: 9, beats }] }, { seed });
  if (!drones) sim.state.drones = [];
  sim.state.beacon.invincible = Infinity;
  run(sim, () => sim.state.enemies.length > 0);
  return { sim, copter: sim.state.enemies[0] };
}

function run(sim, until, { act = () => STILL, seconds = 40 } = {}) {
  const log = [];
  for (let k = 0; k < seconds / SIM.dt && !until(sim, log); k += 1) {
    sim.state.player.sp = sim.state.player.spMax;
    log.push(...stepArenaSlice(sim, act(sim)));
  }
  return log;
}

test("it circles high, stops low, gives a sign, fires three shells and rests before it flies on", () => {
  const { sim, copter } = sky();
  const { player: p } = sim.state;
  assert.equal(aloft(copter), true);
  const heights = [];
  const log = run(sim, (s, l) => only(l, "shot-fired").length === 3, { act: () => { heights.push(copter.air); return STILL; } });
  const sign = only(log, "barrel-glint")[0];
  const shots = only(log, "shot-fired");
  assert.ok(Math.abs(shots[0].at - sign.at - COPTER.warn) <= 2 * SIM.dt);
  assert.equal(aloft(copter), false);
  assert.ok(Math.hypot(copter.vx, copter.vy) < 0.01);
  const d = Math.hypot(copter.x - p.x, copter.y - p.y);
  assert.ok(d >= COPTER.near - 1 && d <= COPTER.far);
  assert.ok(Math.max(...heights) > COPTER.air.over && Math.min(...heights) >= COPTER.air.low - 1e-9);
  const rest = run(sim, () => copter.copter.stage === "roam");
  assert.equal(copter.copter.stage, "roam");
  assert.equal(only(rest, "shot-fired").filter((e) => e.owner === copter.id).length, 0);
  run(sim, () => aloft(copter), { seconds: 2 });
  assert.equal(aloft(copter), true);
});

test("the big gun waits for it to come low, and a shell passes below it while it is high", () => {
  const { sim, copter } = sky();
  const { state } = sim;
  let high = 0;
  let low = 0;
  run(sim, () => low > 5, { act: () => {
    if (aloft(copter)) {
      high += 1;
      assert.equal(state.playerFc.target, null);
    } else if (state.playerFc.target === copter.id) low += 1;
    return STILL;
  } });
  assert.ok(high > 60 && low > 5);
  const other = sky();
  const { state: s } = other.sim;
  const up = other.copter;
  Object.assign(up, { x: 6, y: 0 });
  const sp = up.sp;
  s.player.tx = 1;
  s.player.ty = 0;
  s.player.fx = 1;
  s.player.fy = 0;
  const log = run(other.sim, () => false, { seconds: 0.6, act: () => { Object.assign(up, { x: 6, y: 0, vx: 0, vy: 0 }); up.copter.t = 0; return { ...STILL, aim: { x: 127, y: 0 }, aimPoint: { x: 20, y: 0 }, fire: true }; } });
  assert.ok(only(log, "shot-fired").length > 0);
  assert.equal(up.sp, sp);
});

test("the escort drones shoot it at any height and bring it down by themselves", () => {
  for (const seed of [1, 2, 3]) {
    const { sim, copter } = sky({ seed, drones: true });
    const log = run(sim, () => !(copter.sp > 0));
    const { time } = sim.state;
    assert.ok(only(log, "tank-destroyed").some((e) => e.target === copter.id && e.owner === sim.state.player.id));
    assert.ok(time > 5 && time < 16, `down after ${time.toFixed(1)} s`);
  }
});

test("a player who drives across is seldom hit, one who stands still is", () => {
  const count = (act) => [1, 2, 3, 4, 5, 6].reduce((n, seed) => {
    const { sim } = sky({ seed });
    const log = run(sim, () => false, { act, seconds: 25 });
    n.shots += only(log, "shot-fired").length;
    n.hits += only(log, "tank-hit").filter((e) => e.target === sim.state.player.id).length;
    return n;
  }, { shots: 0, hits: 0 });
  const still = count(() => STILL);
  const drive = count(({ state: { time: t } }) => ({ move: { x: 127 * Math.cos(t * 0.35), y: 127 * Math.sin(t * 0.35) } }));
  assert.ok(still.hits / still.shots > 0.6, `${still.hits} of ${still.shots}`);
  assert.ok(drive.shots > 10 && drive.hits / drive.shots < 0.15, `${drive.hits} of ${drive.shots}`);
});

test("it flies over a wall, never fires from behind one, and neither pushes tanks nor stays when the stage is clear", () => {
  const field = ground([wall({ material: "steel", height: "full", path: polyline([[-12, 5], [12, 5]]) })]);
  const { sim, copter } = sky({ field });
  let over = false;
  let behind = 0;
  const log = run(sim, () => false, { seconds: 30, act: () => { over ||= Math.abs(copter.y - 5) < 0.4 && Math.abs(copter.x) < 11; return STILL; } });
  assert.ok(over);
  for (const e of only(log, "shot-fired")) if (e.y > 5.5 && Math.abs(e.x) < 10) behind += 1;
  assert.equal(behind, 0);
  const { player: p } = sim.state;
  Object.assign(copter, { x: p.x, y: p.y });
  const at = [p.x, p.y];
  run(sim, () => false, { seconds: 0.2 });
  assert.ok(Math.hypot(p.x - at[0], p.y - at[1]) < 0.01);
  const last = sky({ later: false });
  last.copter.sp = 1;
  last.sim.state.drones = createArenaSlice(PROVING_STAGE, { seed: 1 }).state.drones;
  run(last.sim, () => last.sim.state.outcome !== null);
  assert.equal(last.sim.state.outcome, "level-complete");
});

test("helicopters come from stage 11 on, never more than two in a stage", () => {
  assert.equal(UNITS.copter.flies, true);
  for (const { number, stage } of ARENA_REGISTRY) {
    const n = stage.phases.flatMap((p) => p.beats).flatMap((b) => b.units).filter((u) => u.unit === "copter").length;
    assert.ok(number < 11 ? n === 0 : n <= 2, `stage ${number}: ${n}`);
  }
});

test("a fight with a helicopter is deterministic and survives a save in the middle of its burst", () => {
  const { stage } = ARENA_REGISTRY.find((e) => e.stage.id === "stage-06");
  const play = (sim, bot, until) => { for (let k = 0; k < 9000 && !until(sim); k += 1) stepArenaSlice(sim, bot(sim)); };
  const firing = ({ state }) => state.enemies.some((t) => t.copter?.stage === "burst");
  const [a, b] = [1, 1].map((seed) => createArenaSlice(stage, { seed }));
  play(a, createStageBot("stage"), firing);
  play(b, createStageBot("stage"), firing);
  assert.equal(firing(a), true);
  assert.equal(arenaHash(a), arenaHash(b));
  const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(a))), { stages: [stage] });
  assert.equal(arenaHash(copy), arenaHash(a));
  for (let k = 0; k < 600; k += 1) {
    stepArenaSlice(a, STILL);
    stepArenaSlice(copy, STILL);
  }
  assert.equal(arenaHash(copy), arenaHash(a));
});
