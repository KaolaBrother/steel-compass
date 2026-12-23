import test from "node:test";
import assert from "node:assert/strict";

import { compileArena, navCellIndex } from "./arena/compile.mjs";
import { ARENA_ALLOW, STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { evaluateMedals } from "./medals.mjs";
import { STAGE_06, STAGE_06_ENCOUNTER, STAGE_06_MEDALS } from "./arenas/stage-06.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { syncWorldProps } from "./world-props.mjs";
import { currentAt } from "./kinematics.mjs";
import { fireShell } from "./ballistics.mjs";
import { ARENA_BUDGET, DIRECTOR, OBJECTIVES, SIM, UPGRADES } from "./tuning.mjs";

const compiled = compileArena(STAGE_06);

test("Twilight Forest passes every arena rule with an empty allow-list", () => {
  assert.equal(ARENA_ALLOW.length, 0);
  const result = evaluateArena(STAGE_06, { only: STAGE_RULE_NAMES });
  assert.deepEqual(result.failures, []);
  assert.ok(result.measures.startExits >= 2);
  assert.ok(result.measures.narrowestRoute >= 2.6);
  assert.ok(result.measures.diagonalSightline);
});

test("Twilight Forest is stage 6 of the river: a gully split by a timber bridge, canopy nests, water and a winding convoy road", () => {
  assert.equal(STAGE_06.level, 6);
  assert.equal(STAGE_06.biome, "river");
  assert.equal(STAGE_06.look, "forest");
  assert.equal(compiled.markers.gates.length, 4);
  assert.equal(compiled.markers.supply.length, 2);
  assert.equal(compiled.markers.objectives.length, 0);
  assert.ok(compiled.markers.convoy.length >= 8);
  const ravines = compiled.water.filter((w) => w.ravine === true);
  assert.equal(ravines.length, 3);
  const bridges = compiled.props.filter((p) => p.kind === "bridge");
  assert.equal(bridges.length, 1);
  assert.ok(compiled.props.some((p) => p.kind === "topple" && p.becomes === "bridge"));
});

test("Twilight Forest stays inside the arena budget", () => {
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
  assert.ok(compiled.budget.lamps > 0);
});

test("the encounter escorts the convoy over the gully, then hunts a marked rail ghost", () => {
  const { roster, problems } = validateStage(STAGE_06_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.equal(STAGE_06_ENCOUNTER.arena, STAGE_06);
  assert.equal(STAGE_06_ENCOUNTER.level, STAGE_06.level);
  assert.equal(STAGE_06_MEDALS.length, 4);
  assert.deepEqual(STAGE_06_ENCOUNTER.phases.map((p) => p.objective.kind), ["escort", "hunt"]);
  const ghostBeat = STAGE_06_ENCOUNTER.phases[1].beats.find((b) => b.units.some((u) => u.role === "ghost"));
  assert.equal(ghostBeat.units[0].unit, "rail");
  assert.equal(ghostBeat.units[0].mark, true);
  const sim = createArenaSlice(STAGE_06_ENCOUNTER, { seed: 1 });
  assert.equal(sim.state.upgrades.dropsLeft, UPGRADES.supplies);
  assert.ok(sim.state.convoy);
});

test("the escort bot walks the convoy across the timber bridge and into the hunt", () => {
  const sim = createArenaSlice(STAGE_06_ENCOUNTER, { seed: 3 });
  const bot = createStageBot("escort");
  const seen = [];
  for (let k = 0; k < 24000 && sim.state.outcome === null; k += 1) {
    for (const e of stepArenaSlice(sim, bot(sim))) seen.push(e);
    if (sim.state.phase === 1) break;
  }
  const types = seen.map((e) => e.type);
  assert.ok(types.includes("phase-changed"));
  assert.equal(sim.state.phase, 1);
  assert.ok(seen.some((e) => e.type === "objective-progress" && e.kind === "escort" && e.status === "won" && e.cause === "arrived"));
});

test("the convoy can finish the escort after any tree falls in either direction", () => {
  const { objective } = STAGE_06_ENCOUNTER.phases[0];
  const stage = { ...STAGE_06_ENCOUNTER, phases: [{ objective, cap: 1, beats: [] }] };
  for (const tree of compiled.props.filter((p) => p.kind === "topple")) {
    for (const dir of tree.falls.keys()) {
      const sim = createArenaSlice(stage, { seed: 1 });
      const s = sim.state;
      const prop = s.world.props[tree.id];
      prop.state = "creaking";
      prop.dir = dir;
      for (let k = 0; k < Math.round(150 / SIM.dt) && s.objective.status === "active"; k += 1) stepArenaSlice(sim, {});
      assert.equal(prop.state, "fallen");
      assert.equal(s.objective.cause, "arrived", `tree at ${tree.at}, direction ${dir}, leg ${s.objective.leg}`);
    }
  }
});

test("no mix of fallen trees and a lost bridge cuts the forest in two", () => {
  const sim = createArenaSlice(STAGE_06_ENCOUNTER, { seed: 1 });
  const { nav } = sim.ctx.planner;
  const props = sim.state.world.props;
  const movable = compiled.props.filter((p) => p.kind === "topple" || p.kind === "bridge");
  const states = movable.map((p) => (p.kind === "bridge" ? [["intact", -1], ["destroyed", -1]] : [["standing", -1], ...p.falls.map((_, dir) => ["fallen", dir])]));
  const mixes = states.reduce((rows, choices) => rows.flatMap((row) => choices.map((choice) => [...row, choice])), [[]]);
  assert.equal(mixes.length, 2 * 3 ** 4);
  const width = nav.columns;
  for (const mix of mixes) {
    mix.forEach(([state, dir], k) => Object.assign(props[movable[k].id], { state, dir }));
    syncWorldProps(sim.ctx.props, sim.state.world);
    const seen = new Uint8Array(nav.blocked.length);
    const stack = [navCellIndex(nav, ...compiled.markers.start)];
    let reached = 0;
    seen[stack[0]] = 1;
    while (stack.length > 0) {
      const i = stack.pop();
      reached += 1;
      for (const j of [i - 1, i + 1, i - width, i + width]) {
        if (seen[j] !== 0 || nav.blocked[j] !== 0) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    const open = nav.blocked.reduce((sum, v) => sum + (v === 0 ? 1 : 0), 0);
    assert.ok(reached / open > 0.95, `${JSON.stringify(mix)} leaves ${reached} of ${open} cells`);
  }
});

test("a convoy held up inside the flowing east ford stays on its road and arrives once the way is clear", () => {
  const escort = STAGE_06_ENCOUNTER.phases[0];
  const sim = createArenaSlice({ ...STAGE_06_ENCOUNTER, phases: [{ objective: escort.objective, cap: 1, beats: [] }] }, { seed: 1 });
  const s = sim.state;
  const home = [s.player.x, s.player.y];
  let held = 0;
  let inFord = false;
  for (let k = 0; k < Math.round(150 / SIM.dt) && s.objective.status === "active"; k += 1) {
    const flowing = currentAt(sim.ctx.world, s.convoy.x, s.convoy.y) !== null;
    if (s.objective.progress > 0.92 && flowing && held < Math.round(5 / SIM.dt)) {
      const next = s.objective.path[s.objective.leg + 1];
      const d = Math.hypot(next[0] - s.convoy.x, next[1] - s.convoy.y);
      s.player.x = s.convoy.x + ((next[0] - s.convoy.x) / d) * OBJECTIVES.escort.lookAhead;
      s.player.y = s.convoy.y + ((next[1] - s.convoy.y) / d) * OBJECTIVES.escort.lookAhead;
      held += 1;
      inFord = true;
      if (held === Math.round(5 / SIM.dt)) [s.player.x, s.player.y] = home;
    }
    stepArenaSlice(sim, {});
  }
  assert.ok(inFord, "the convoy was stopped inside the ford");
  assert.equal(held, Math.round(5 / SIM.dt), "it was held for five seconds");
  assert.equal(s.objective.status, "won");
  assert.equal(s.objective.cause, "arrived");
});

test("the player's own rockets cannot drop the timber bridge while the convoy still has to cross it", () => {
  const escort = STAGE_06_ENCOUNTER.phases[0];
  const sim = createArenaSlice({ ...STAGE_06_ENCOUNTER, phases: [{ objective: escort.objective, cap: 1, beats: [] }] }, { seed: 1, loadout: { gun: "rocket" } });
  const s = sim.state;
  const bridge = sim.ctx.props.arena.props.findIndex((q) => q.kind === "bridge");
  s.player.invincible = Infinity;
  s.player.x = 4.5;
  s.player.y = -6.2;
  let hits = 0;
  for (let n = 0; n < 6; n += 1) {
    fireShell(s.shells, s.player, [], { dx: 0, dy: 1 });
    for (let k = 0; k < 60; k += 1) {
      for (const e of stepArenaSlice(sim, {})) if (e.type === "wall-hit" && e.prop === bridge) hits += 1;
    }
  }
  assert.equal(hits, 6, "every rocket struck the bridge rail");
  assert.equal(s.world.props[bridge].state, "intact");
  for (let k = 0; k < Math.round(200 / SIM.dt) && s.objective.status === "active"; k += 1) stepArenaSlice(sim, {});
  assert.equal(s.objective.status, "won");
  assert.equal(s.objective.cause, "arrived");
});

test("the ghost conceals, leaves tracks while shifting nests and fires its rail", () => {
  const huntOnly = { ...STAGE_06_ENCOUNTER, phases: [STAGE_06_ENCOUNTER.phases[1]] };
  const sim = createArenaSlice(huntOnly, { seed: 5 });
  sim.state.player.invincible = Infinity;
  sim.state.player.x = -9;
  sim.state.player.y = -6;
  const parked = () => ({ move: { x: 0, y: 0 }, aim: null, fire: false, assist: false });
  const types = new Set();
  for (let k = 0; k < 12000 && sim.state.outcome === null; k += 1) {
    for (const e of stepArenaSlice(sim, parked)) types.add(e.type);
  }
  assert.ok(types.has("ghost-hidden"));
  assert.ok(types.has("ghost-track"));
  assert.ok(types.has("ghost-revealed"));
  assert.ok(types.has("special-windup-started"));
  assert.ok(types.has("enemy-shot-fired"));
});

test("a run lands a supply by the time the convoy arrives", () => {
  const sim = createArenaSlice(STAGE_06_ENCOUNTER, { seed: 3 });
  const bot = createStageBot("escort");
  const seen = [];
  for (let k = 0; k < 24000 && sim.state.outcome === null; k += 1) {
    for (const e of stepArenaSlice(sim, bot(sim))) seen.push(e.type);
    if (sim.state.phase === 1) break;
  }
  const count = (type) => seen.filter((t) => t === type).length;
  assert.ok(count("supply-landed") >= 1);
  assert.ok(seen.includes("phase-changed"));
  assert.equal(sim.state.phase, 1);
});

test("on a few seeds the unarmed bot loses the convoy and the escort bot clears", () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
  for (const seed of seeds) assert.equal(runArenaStage({ stage: STAGE_06_ENCOUNTER, bot: "unarmed", seed }).outcome, "game-over");
  const cleared = seeds.filter((seed) => runArenaStage({ stage: STAGE_06_ENCOUNTER, bot: "escort", seed }).outcome === "level-complete");
  assert.ok(cleared.length >= 2, `escort bot cleared ${cleared.length} of ${seeds.length}`);
});

test("the three medals fire on their events", () => {
  const events = [
    { type: "ghost-track", enemy: 5 },
    { type: "objective-progress", kind: "escort", cause: "arrived" },
    { type: "style-kill", kind: "crush", target: 9 },
  ];
  const medals = evaluateMedals(events, {}, STAGE_06_MEDALS);
  assert.deepEqual(medals.map((m) => m.earned), [true, true, true, false]);
});

test("scripted runs earn each medal with real events", () => {
  const log = [];
  const hunt = createArenaSlice({ ...STAGE_06_ENCOUNTER, phases: [STAGE_06_ENCOUNTER.phases[1]] }, { seed: 5 });
  hunt.state.player.invincible = Infinity;
  hunt.state.player.x = -9;
  hunt.state.player.y = -6;
  const parked = { move: { x: 0, y: 0 }, aim: null, fire: false, assist: false };
  for (let k = 0; k < 12000 && hunt.state.outcome === null; k += 1) {
    log.push(...stepArenaSlice(hunt, parked));
    if (log.some((e) => e.type === "ghost-track")) break;
  }
  const fell = createArenaSlice(STAGE_06_ENCOUNTER, { seed: 2 });
  fell.state.player.invincible = Infinity;
  const { at: tree, falls: [fall] } = STAGE_06.props.find((p) => p.prop === "topple" && p.becomes === "low-cover");
  const aside = compiled.markers.gates.find((g) => g.name === "northeast").at;
  for (let k = 0; k < 9000 && fell.state.outcome === null; k += 1) {
    const p = fell.state.player;
    const [e, ...rest] = fell.state.enemies;
    if (e && e.sp > 0) { e.x = tree[0] + fall[0] * 3; e.y = tree[1] + fall[1] * 3; e.vx = 0; e.vy = 0; }
    rest.forEach((t, i) => { t.x = aside[0] - i * 2; t.y = aside[1]; t.vx = 0; t.vy = 0; });
    p.x = tree[0] - fall[0] * 5; p.y = tree[1] - fall[1] * 5;
    const dx = tree[0] - p.x, dy = tree[1] - p.y;
    const d = Math.hypot(dx, dy);
    log.push(...stepArenaSlice(fell, { move: { x: 0, y: 0 }, aim: { x: (dx / d) * 127, y: (dy / d) * 127 }, fire: true, assist: false }));
    if (log.some((ev) => ev.type === "style-kill" && ev.kind === "crush")) break;
  }
  const clean = createArenaSlice(STAGE_06_ENCOUNTER, { seed: 2 });
  clean.state.player.invincible = Infinity;
  const cleanLog = [];
  for (let k = 0; k < 24000 && clean.state.outcome === null && clean.state.phase === 0; k += 1) {
    for (const t of clean.state.enemies) t.sp = 0;
    cleanLog.push(...stepArenaSlice(clean, parked));
  }
  assert.ok(cleanLog.some((e) => e.type === "objective-progress" && e.cause === "arrived"));
  const earned = (events, id) => evaluateMedals(events, {}, STAGE_06_MEDALS).find((m) => m.id === id).earned;
  assert.equal(earned(log, "on-trail"), true);
  assert.equal(earned(cleanLog, "unblocked"), true);
  assert.equal(earned(log, "felled"), true);
});

test("an idle run earns no stage-6 medal: the escort is blocked, nothing tracked or felled", () => {
  const sim = createArenaSlice(STAGE_06_ENCOUNTER, { seed: 7 });
  const idle = createStageBot("idle");
  const log = [...sim.events];
  for (let k = 0; k < Math.round(60 / SIM.dt) && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, idle(sim)));
  assert.equal(sim.state.outcome, "game-over");
  assert.equal(log.some((e) => e.type === "objective-progress" && e.cause === "blocked"), true);
  assert.equal(log.some((e) => e.type === "ghost-track"), false);
  assert.deepEqual(evaluateMedals(log, sim.state, STAGE_06_MEDALS).map((m) => m.earned), [false, false, false, false]);
});
