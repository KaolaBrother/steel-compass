import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { BREACHES, OUTER_WALL, OUTER_WALL_ENCOUNTER, OUTER_WALL_MEDALS, SIEGE_TOWER, WALL_GUNS, YARD } from "./arenas/outer-wall.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { evaluateMedals } from "./medals.mjs";
import { applyMutators } from "./mutators.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ALLIED_WAVES, ARENA_BUDGET, DIRECTOR, DRIVE, SIM } from "./tuning.mjs";
import { crewedStage } from "./waves.mjs";

const compiled = compileArena(OUTER_WALL);
const STILL = Object.freeze({ move: { x: 0, y: 0 }, aim: null, fire: false });
const beyondDitch = ([x, y]) => Math.hypot(x + 6, y + 94) < 96;

function run(sim, seconds, act = () => STILL) {
  const log = [];
  const until = sim.state.time + seconds;
  while (sim.state.outcome === null && sim.state.time < until) log.push(...stepArenaSlice(sim, act(sim)));
  return log;
}

test("the outer wall passes every arena rule and keeps to the budget", () => {
  assert.deepEqual(evaluateArena(OUTER_WALL, { only: STAGE_RULE_NAMES }).failures, []);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("the encounter silences the two wall guns and then breaks the yard, with squads in both phases", () => {
  const { roster, problems } = validateStage(OUTER_WALL_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.deepEqual(OUTER_WALL_ENCOUNTER.phases.map((p) => p.objective.points.map((q) => q.name)), [WALL_GUNS, YARD].map((list) => list.map((w) => w.name)));
  assert.ok(OUTER_WALL_ENCOUNTER.phases.every((p) => p.waves.routes.length === 2));
  const lost = { ...OUTER_WALL_ENCOUNTER, phases: OUTER_WALL_ENCOUNTER.phases.map((p) => ({ ...p, waves: { ...p.waves, routes: [{ name: "x", from: [0, 25], wait: [...SIEGE_TOWER], path: [[0, 25]] }] } })) };
  assert.ok(validateStage(lost, compiled).problems.some((text) => text.includes("route x")));
  const carried = OUTER_WALL_ENCOUNTER.phases.flatMap((p) => p.beats).flatMap((b) => b.units).map((u) => u.carrier).filter(Boolean);
  assert.ok(carried.includes("support-charge") && carried.length <= 6);
});

test("while both wall guns fire the squads gather at the ditch and none crosses it", () => {
  const sim = createArenaSlice(OUTER_WALL_ENCOUNTER, { seed: 3 });
  sim.state.player.invincible = Infinity;
  const log = run(sim, 60);
  assert.equal(sim.state.allies.length, ALLIED_WAVES.cap);
  const { first, every } = OUTER_WALL_ENCOUNTER.phases[0].waves;
  assert.equal(log.filter((e) => e.type === "wave-marched").length, Math.floor((60 - first) / every) + 1);
  assert.equal(log.some((e) => e.type === "breach-opened"), false);
  for (const t of sim.state.allies) assert.equal(beyondDitch([t.x, t.y]), false, `${t.unit} at ${t.x},${t.y}`);
  const [wx, wy] = OUTER_WALL_ENCOUNTER.phases[0].waves.routes[0].wait;
  assert.ok(sim.state.allies.every((t) => Math.hypot(t.x - wx, t.y - wy) < 14), "all wait at the camp nearer the player");
});

test("the gun that falls decides the breach: the whole army goes through that one, even from the other camp", () => {
  for (const [k, side] of [[0, "west"], [1, "east"]]) {
    const sim = createArenaSlice(OUTER_WALL_ENCOUNTER, { seed: 2 });
    sim.state.player.invincible = Infinity;
    run(sim, 30);
    const before = sim.state.allies.length;
    assert.ok(before >= 3);
    sim.state.strongpoints[k].sp = 0;
    const log = run(sim, 1);
    const opened = log.filter((e) => e.type === "breach-opened");
    assert.deepEqual(opened.map((e) => [e.x, e.y]), [[...BREACHES[side]]]);
    const marched = sim.state.troops.filter((troop) => troop.order.route !== undefined);
    assert.ok(marched.length >= before && marched.every((troop) => troop.order.route === k));
    const across = () => sim.state.allies.some((t) => beyondDitch([t.x, t.y]));
    for (let k = 0; k < 20 && !across(); k += 1) run(sim, 1);
    assert.ok(across(), `${side}: the squads are across`);
  }
});

test("a player who stands still loses, and the squads do not win the stage for him", () => {
  const idle = runArenaStage({ stage: OUTER_WALL_ENCOUNTER, bot: "idle", seed: 2, medals: true });
  assert.equal(idle.outcome, "game-over");
  assert.deepEqual(idle.medals, []);
});

test("the bot clears the wall, and two medals fall to some of its runs", () => {
  const earned = new Set();
  for (const seed of [14, 3]) {
    const result = runArenaStage({ stage: OUTER_WALL_ENCOUNTER, bot: "stage", seed, medals: true });
    assert.equal(result.outcome, "level-complete", `seed ${seed}`);
    for (const id of result.medals) earned.add(id);
  }
  assert.ok(earned.has("first-breach") && earned.has("main-force"), [...earned].join(" "));
});

test("the siege tower shot from the south bridges the ditch, and falling it crushes what stands there", () => {
  const sim = createArenaSlice(OUTER_WALL_ENCOUNTER, { seed: 2 });
  const { player } = sim.state;
  player.invincible = Infinity;
  const north = { move: { x: 0, y: 0 }, aim: { x: 0, y: -DRIVE.axisMax }, fire: true };
  [player.x, player.y] = [SIEGE_TOWER[0], SIEGE_TOWER[1] + 6];
  const log = [];
  while (!log.some((e) => e.type === "prop-triggered" && e.kind === "topple") && sim.state.time < 20) log.push(...stepArenaSlice(sim, north));
  while (sim.state.enemies.length === 0) log.push(...stepArenaSlice(sim, STILL));
  const foe = sim.state.enemies[0];
  while (!log.some((e) => e.type === "prop-settled" && e.kind === "topple") && sim.state.time < 40) {
    [foe.x, foe.y] = [SIEGE_TOWER[0] - 0.3, SIEGE_TOWER[1] - 2.2];
    log.push(...stepArenaSlice(sim, STILL));
  }
  const won = { ...sim.state, outcome: "level-complete" };
  const got = evaluateMedals(log, won, OUTER_WALL_MEDALS).filter((m) => m.earned).map((m) => m.id);
  assert.ok(got.includes("third-road") && got.includes("tower-fall"), got.join(" "));
});

test("the mirrored wall sends its squads down mirrored routes", () => {
  const mirrored = applyMutators(OUTER_WALL_ENCOUNTER, ["mirror"]);
  assert.deepEqual(validateStage(mirrored, compileArena(mirrored.arena)).problems, []);
  mirrored.phases.forEach((phase, p) => phase.waves.routes.forEach((route, k) => {
    const plain = OUTER_WALL_ENCOUNTER.phases[p].waves.routes[k];
    assert.ok(Math.sign(route.wait[0]) === -Math.sign(plain.wait[0]) && route.path.length === plain.path.length);
  }));
});

test("a save in the middle of the storm goes on step by step like the run it was taken from", () => {
  const sim = createArenaSlice(OUTER_WALL_ENCOUNTER, { seed: 5 });
  const bot = createStageBot("stage");
  const log = [];
  while (!log.some((e) => e.type === "breach-opened")) log.push(...stepArenaSlice(sim, bot(sim)));
  const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [OUTER_WALL_ENCOUNTER] });
  assert.equal(arenaHash(copy), arenaHash(sim));
  const [a, b] = [createStageBot("stage"), createStageBot("stage")];
  for (let k = 0; k < Math.round(15 / SIM.dt); k += 1) {
    stepArenaSlice(sim, a(sim));
    stepArenaSlice(copy, b(copy));
  }
  assert.equal(arenaHash(copy), arenaHash(sim));
});

test("the page keeps room for the squads of a stage with waves and leaves other stages as they are", () => {
  const crew = crewedStage(OUTER_WALL_ENCOUNTER).allies.map((a) => a.unit);
  for (const unit of ["power", "basic", "fast"]) assert.ok(crew.includes(unit), unit);
  assert.ok(crew.length >= ALLIED_WAVES.cap);
  const plain = { ...OUTER_WALL_ENCOUNTER, phases: OUTER_WALL_ENCOUNTER.phases.map(({ waves, ...phase }) => phase) };
  assert.equal(crewedStage(plain), plain);
});
