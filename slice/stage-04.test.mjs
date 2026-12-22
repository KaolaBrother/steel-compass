import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { ARENA_ALLOW, STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { STAGE_03_ENCOUNTER } from "./arenas/stage-03.mjs";
import { CANAL_BRIDGE, CANAL_CRANE, CANAL_FORD, HOLD_ZONES, STAGE_04, STAGE_04_ENCOUNTER } from "./arenas/stage-04.mjs";
import { armTank, createShellState, fireShell, stepShells } from "./ballistics.mjs";
import { createTank, createWorld, driveTank } from "./kinematics.mjs";
import { evaluateMedals } from "./medals.mjs";
import { findPath } from "./nav.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA_BUDGET, ARENA_RULES, DIRECTOR, DRIVE, GUNS, PROPS, SIM, UNITS } from "./tuning.mjs";
import { createWorldProps, createWorldPropsState, stepWorldProps } from "./world-props.mjs";

const compiled = compileArena(STAGE_04);
const ACROSS = CANAL_CRANE.across;

const along = (p, k) => [p[0] + ACROSS[0] * k, p[1] + ACROSS[1] * k];

function yard() {
  const ctx = createWorldProps(compileArena(STAGE_04));
  return { ctx, state: createWorldPropsState(ctx, { seed: 1 }), shells: createShellState(), tanks: [] };
}

function gun(w, [x, y]) {
  const t = armTank(createTank(w.ctx.world, { id: 1, faction: "player", hull: UNITS.player.hull, x, y, fx: 0, fy: 1 }), "player");
  w.tanks.push(t);
  return t;
}

function fire(w, shooter, [tx, ty]) {
  fireShell(w.shells, shooter, [], { dx: tx - shooter.x, dy: ty - shooter.y });
  const out = [];
  for (let k = 0; k < Math.round(PROPS.topple.creak / SIM.dt) + 120; k += 1) {
    const events = [];
    stepShells(w.ctx.ballistics, w.shells, w.tanks, events, { at: w.state.step * SIM.dt, active: w.ctx.isActive });
    stepWorldProps(w.ctx, w.state, w.tanks, w.shells, events);
    out.push(...events);
  }
  return out;
}

const cost = (w, a, b) => findPath(w.ctx.planner, a, b)?.cost ?? Infinity;

test("Canal Bridge passes every arena rule with an empty allow-list, its boss gate and duel floor included", () => {
  assert.equal(ARENA_ALLOW.length, 0);
  const result = evaluateArena(STAGE_04, { only: STAGE_RULE_NAMES });
  assert.deepEqual(result.failures, []);
  assert.ok(ARENA_RULES.bossLevels.includes(STAGE_04.level));
  assert.ok(compiled.markers.gates.some((g) => g.name === STAGE_04.boss.gate), "the boss gate is a gate of the arena");
  assert.ok(2 * STAGE_04.boss.floor.circle[2] >= ARENA_RULES.duelFloor, "the duel floor is wide enough");
});

test("Canal Bridge is stage 4 of the desert: a bridge span, a ford with a current and a dock crane", () => {
  assert.equal(STAGE_04.level, 4);
  assert.equal(STAGE_04.biome, "desert");
  assert.equal(compiled.markers.beacon, null);
  const ford = compiled.water.filter((w) => w.depth === "ford");
  assert.equal(ford.length, 1);
  assert.deepEqual(ford[0].flow, [...CANAL_FORD.flow]);
  const bridges = compiled.props.filter((p) => p.kind === "bridge");
  assert.equal(bridges.length, 1);
  assert.ok(PROPS.bridge.sp > 0);
  const cranes = compiled.props.filter((p) => p.kind === "topple" && p.form === "crane");
  assert.equal(cranes.length, 1);
  assert.equal(cranes[0].becomes, "bridge");
  assert.equal(cranes[0].falls.length, 2);
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
});

test("a tank idling in the ford drifts downstream with the current", () => {
  const world = createWorld(compiled);
  const ford = compiled.water.find((w) => w.depth === "ford").shape.polygon;
  const x = ford.reduce((sum, [px]) => sum + px, 0) / ford.length;
  const y = ford.reduce((sum, [, py]) => sum + py, 0) / ford.length;
  const tank = createTank(world, { id: 1, faction: "player", hull: UNITS.player.hull, x, y, fx: 0, fy: 1 });
  const steps = Math.round(1 / SIM.dt);
  for (let k = 0; k < steps; k += 1) driveTank(world, tank, { move: { x: 0, y: 0 } });
  const along = (tank.x - x) * CANAL_FORD.flow[0] + (tank.y - y) * CANAL_FORD.flow[1];
  const speed = Math.hypot(...CANAL_FORD.flow);
  assert.ok(Math.abs(along / speed - speed) < 0.05, `drift ${along / speed} m in 1 s`);
});

test("the encounter holds the bridgehead and the ford bank and then duels the Warden, its par above stage 3's", () => {
  const { roster, problems } = validateStage(STAGE_04_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.deepEqual(STAGE_04_ENCOUNTER.phases.map((p) => p.objective.kind), ["hold", "hunt"]);
  assert.equal(STAGE_04_ENCOUNTER.phases[1].objective.boss, "warden");
  assert.deepEqual(STAGE_04_ENCOUNTER.phases[1].beats, []);
  assert.deepEqual(STAGE_04_ENCOUNTER.phases[0].objective.zones.map((z) => z.name), HOLD_ZONES.map((z) => z.name));
  assert.ok(STAGE_04_ENCOUNTER.par > STAGE_03_ENCOUNTER.par);
});

test("the bridge can be destroyed and the route over it goes with it", () => {
  const w = yard();
  const south = along(CANAL_BRIDGE.to, 2);
  const north = along(CANAL_BRIDGE.from, -2);
  const before = cost(w, south, north);
  assert.ok(Number.isFinite(before));
  const shooter = gun(w, [-7, 3]);
  const events = [];
  for (let k = 0; k < PROPS.bridge.sp / GUNS.cannon.damage; k += 1) events.push(...fire(w, shooter, [-1, 0.5]));
  assert.ok(events.some((e) => e.type === "prop-settled" && e.kind === "bridge" && e.state === "destroyed"));
  const after = cost(w, south, north);
  assert.ok(after > before + 20, `the route goes round by the ford: ${before} → ${after}`);
});

test("a crane shot from the far bank falls across the canal and the nav crosses on it", () => {
  const w = yard();
  const near = along(CANAL_CRANE.at, -2);
  const far = along(CANAL_CRANE.at, PROPS.topple.length.crane + 1);
  const before = cost(w, near, far);
  const shooter = gun(w, along(CANAL_CRANE.at, -6));
  const events = fire(w, shooter, CANAL_CRANE.at);
  const fell = events.find((e) => e.type === "prop-settled" && e.kind === "topple");
  assert.ok(fell);
  assert.equal(fell.dir, 0, "it falls across");
  const after = cost(w, near, far);
  assert.ok(after < before - 20, `the crane makes a fourth crossing: ${before} → ${after}`);
});

test("a crane shot from the near bank falls inland and blocks the dock road", () => {
  const w = yard();
  const dock = compiled.markers.gates.find((g) => g.name === "dock").at;
  const quay = along(CANAL_BRIDGE.from, -2);
  const before = cost(w, dock, quay);
  const shooter = gun(w, along(CANAL_CRANE.at, 6));
  const events = fire(w, shooter, CANAL_CRANE.at);
  const fell = events.find((e) => e.type === "prop-settled" && e.kind === "topple");
  assert.ok(fell);
  assert.equal(fell.dir, 1, "it falls inland");
  const after = cost(w, dock, quay);
  assert.ok(after > before + 8, `the dock road goes round the fallen crane: ${before} → ${after}`);
});

test("on a few seeds the unarmed bot loses and the stage bot clears both phases", () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  for (const seed of seeds.slice(0, 3)) assert.equal(runArenaStage({ stage: STAGE_04_ENCOUNTER, bot: "unarmed", seed }).outcome, "game-over");
  const cleared = seeds.filter((seed) => runArenaStage({ stage: STAGE_04_ENCOUNTER, bot: "stage", seed }).outcome === "level-complete");
  assert.ok(cleared.length >= 2, `stage bot cleared ${cleared.length} of ${seeds.length}`);
});

function play(script, seed) {
  const sim = createArenaSlice(STAGE_04_ENCOUNTER, { seed });
  const log = [...sim.events];
  for (let k = 0; k < Math.round(240 / SIM.dt) && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, script(sim)));
  return { sim, log };
}

function earned(run, id) {
  return evaluateMedals(run.log, run.sim.state, STAGE_04_ENCOUNTER.medals).find((m) => m.id === id).earned;
}

function holdBot() {
  const bot = createStageBot("hold");
  return (sim) => bot(sim);
}

function craneBot() {
  const hold = createStageBot("hold");
  const c = CANAL_CRANE.at;
  const tip = [c[0] + CANAL_CRANE.inland[0] * PROPS.topple.length.crane, c[1] + CANAL_CRANE.inland[1] * PROPS.topple.length.crane];
  const lane = (x, y) => {
    const ux = tip[0] - c[0];
    const uy = tip[1] - c[1];
    const t = Math.max(0, Math.min(1, ((x - c[0]) * ux + (y - c[1]) * uy) / (ux * ux + uy * uy)));
    return Math.hypot(x - c[0] - ux * t, y - c[1] - uy * t);
  };
  return (sim) => {
    const act = hold(sim);
    const p = sim.state.player;
    if (!sim.state.alive || sim.state.world.props.find((q) => q.kind === "topple").state !== "standing") return act;
    const lead = PROPS.topple.creak;
    const want = sim.state.enemies.some((e) => e.sp > 0 && lane(e.x + (e.vx ?? 0) * lead, e.y + (e.vy ?? 0) * lead) < 1.4 && lane(e.x, e.y) < 2.5);
    if (!want) return act;
    const dx = c[0] - p.x;
    const dy = c[1] - p.y;
    const d = Math.hypot(dx, dy);
    return { ...act, aim: { x: Math.round((dx / d) * DRIVE.axisMax), y: Math.round((dy / d) * DRIVE.axisMax) }, assist: false, fire: (p.tx * dx + p.ty * dy) / d > 0.995 };
  };
}

test("a tank on the bridge when it goes down earns the span drop", () => {
  const sim = createArenaSlice(STAGE_04_ENCOUNTER, { seed: 1 });
  const { state } = sim;
  const bridge = compiled.props.find((p) => p.kind === "bridge");
  const mid = [(bridge.from[0] + bridge.to[0]) / 2, (bridge.from[1] + bridge.to[1]) / 2];
  const log = [];
  for (let k = 0; k < 3600 && state.world.props[bridge.id].state === "intact"; k += 1) {
    state.player.invincible = 9;
    const [foe] = state.enemies;
    if (foe) {
      Object.assign(foe, { x: mid[0], y: mid[1], vx: 0, vy: 0 });
      state.world.props[bridge.id].sp = 1;
      const length = Math.hypot(bridge.to[0] - bridge.from[0], bridge.to[1] - bridge.from[1]);
      const side = [-(bridge.to[1] - bridge.from[1]) / length, (bridge.to[0] - bridge.from[0]) / length];
      fireShell(state.shells, state.player, [], { x: mid[0] + side[0] * bridge.width, y: mid[1] + side[1] * bridge.width, dx: -side[0], dy: -side[1], breach: true });
    }
    log.push(...stepArenaSlice(sim, { move: { x: 0, y: 0 } }));
  }
  assert.equal(earned({ sim, log }, "span-drop"), true);
});

test("a scripted run earns each stage-4 medal, and other runs do not", () => {
  assert.equal(STAGE_04_ENCOUNTER.medals.length, 4);
  const seeds = Array.from({ length: 40 }, (_, k) => k + 1);
  const gentle = () => {
    const guard = createStageBot("stage");
    return (sim) => {
      const action = guard(sim);
      return sim.state.phase === 0 ? { ...action, fire: false, support: false } : action;
    };
  };
  const quietCrane = () => {
    const crane = craneBot();
    return (sim) => ({ ...crane(sim), support: false });
  };
  const some = (make, want, id) => seeds.some((seed) => earned(play(make(), seed), id) === want);
  for (const [make, want, id] of [[gentle, true, "span-held"], [holdBot, false, "span-held"], [quietCrane, true, "crane-drop"], [holdBot, false, "crane-drop"]]) assert.ok(some(make, want, id), `${id} ${want}`);
});
