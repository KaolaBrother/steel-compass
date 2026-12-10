import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { ARENA_ALLOW, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { createArenaSlice, stepArenaSlice } from "./arena-slice.mjs";
import { evaluateMedals } from "./medals.mjs";
import { STAGE_05, STAGE_05_ENCOUNTER, STAGE_05_MEDALS } from "./arenas/stage-05.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { ARENA_BUDGET, DIRECTOR, SIM } from "./tuning.mjs";

const compiled = compileArena(STAGE_05);

test("Star Fort passes every arena rule with an empty allow-list", () => {
  assert.equal(ARENA_ALLOW.length, 0);
  const result = evaluateArena(STAGE_05);
  assert.deepEqual(result.failures, []);
  assert.ok(result.measures.startExits >= 2);
  assert.ok(result.measures.approaches["西炮台"]);
  assert.ok(result.measures.approaches["东炮台"]);
  assert.ok(result.measures.approaches["主堡"]);
  assert.ok(result.measures.narrowestRoute >= 2.6);
});

test("Star Fort is stage 5 of the river: a scalloped moat ring, one causeway, one postern, a sluice, two batteries and a keep", () => {
  assert.equal(STAGE_05.level, 5);
  assert.equal(STAGE_05.biome, "river");
  assert.equal(STAGE_05.look, "fort");
  assert.equal(compiled.markers.gates.length, 3);
  assert.equal(compiled.markers.supply.length, 2);
  assert.equal(compiled.markers.objectives.length, 3);
  const moat = compiled.water.filter((w) => w.name.startsWith("moat"));
  assert.equal(moat.length, 2);
  assert.ok(moat.every((w) => w.depth === "deep"));
  const sluices = compiled.props.filter((p) => p.kind === "sluice");
  assert.equal(sluices.length, 1);
  assert.deepEqual([...sluices[0].drains].sort(), ["moat", "moat-east"]);
});

test("Star Fort stays inside the arena budget", () => {
  for (const [key, limit] of Object.entries(ARENA_BUDGET)) assert.ok(compiled.budget[key] <= limit, `${key} ${compiled.budget[key]} > ${limit}`);
  assert.ok(compiled.budget.lamps > 0);
});

test("the encounter breaches two batteries, then holds the keep, with two supply drops between", () => {
  const { roster, problems } = validateStage(STAGE_05_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.equal(STAGE_05_ENCOUNTER.arena, STAGE_05);
  assert.equal(STAGE_05_ENCOUNTER.level, STAGE_05.level);
  assert.equal(STAGE_05_MEDALS.length, 3);
  assert.deepEqual(STAGE_05_ENCOUNTER.phases.map((p) => p.objective.kind), ["breach", "hold"]);
  const sim = createArenaSlice(STAGE_05_ENCOUNTER, { seed: 1 });
  assert.equal(sim.state.upgrades.dropsLeft, STAGE_05_ENCOUNTER.phases.length - 1);
  assert.equal(sim.state.strongpoints.length, 2);
});

test("the sluice wheel drains both moat bodies and the ward breach runs its strongpoints", () => {
  const sim = createArenaSlice(STAGE_05_ENCOUNTER, { seed: 2 });
  const drains = sim.ctx.props.sluices[0].drains.map((w) => sim.ctx.props.arena.water[w].name);
  assert.deepEqual([...drains].sort(), ["moat", "moat-east"]);
  assert.equal(sim.state.world.props[0].kind, "sluice");
  assert.equal(sim.state.world.props[0].state, "idle");
  const bot = createStageBot("hold");
  const seen = [];
  for (let k = 0; k < 24000 && sim.state.outcome === null; k += 1) {
    for (const e of stepArenaSlice(sim, bot(sim))) seen.push(e);
  }
  const types = seen.map((e) => e.type);
  assert.ok(types.includes("phase-changed"));
  assert.ok(seen.some((e) => e.type === "objective-progress" && e.kind === "breach" && e.cause === "destroyed"));
  assert.ok(seen.some((e) => e.type === "objective-progress" && e.kind === "hold"));
});

test("a defender run lands one supply drop, picks a card and reaches the hold", () => {
  const sim = createArenaSlice(STAGE_05_ENCOUNTER, { seed: 3 });
  const bot = createStageBot("hold");
  const seen = [];
  for (let k = 0; k < 24000 && sim.state.outcome === null; k += 1) {
    for (const e of stepArenaSlice(sim, bot(sim))) seen.push(e.type);
    if (sim.state.phase === 1) break;
  }
  const count = (type) => seen.filter((t) => t === type).length;
  assert.equal(count("supply-landed"), 1);
  assert.equal(count("upgrade-offered"), 1);
  assert.ok(seen.includes("phase-changed"));
  assert.equal(sim.state.phase, 1);
});

test("on a few seeds the idle bot loses and the objective bot clears", () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
  for (const seed of seeds) assert.equal(runArenaStage({ stage: STAGE_05_ENCOUNTER, bot: "idle", seed }).outcome, "game-over");
  const cleared = seeds.filter((seed) => runArenaStage({ stage: STAGE_05_ENCOUNTER, bot: "hold", seed }).outcome === "level-complete");
  assert.ok(cleared.length >= 2, `hold bot cleared ${cleared.length} of ${seeds.length}`);
});

test("the three medals fire on their events", () => {
  const events = [
    { type: "prop-triggered", kind: "sluice", state: "draining" },
    { type: "tank-hit", cause: "drown", faction: "enemy", target: 7 },
    { type: "style-kill", kind: "rear", target: 9 },
  ];
  const medals = evaluateMedals(events, {}, STAGE_05_MEDALS);
  assert.deepEqual(medals.map((m) => m.earned), [true, true, true]);
});

test("scripted runs earn each medal with real events", () => {
  const drain = createArenaSlice(STAGE_05_ENCOUNTER, { seed: 1 });
  drain.state.player.invincible = Infinity;
  const wheel = [20.5, -2.5];
  const bed = [[4, -14.5], [13.5, -3.5], [4, 6.5], [-7, -3.5]];
  const log = [];
  let dunked = false;
  for (let k = 0; k < 24000 && drain.state.outcome === null; k += 1) {
    const p = drain.state.player;
    const open = log.some((e) => e.type === "prop-triggered" && e.kind === "sluice");
    let act = { move: { x: 0, y: 0 }, aim: { x: 0, y: -127 }, fire: false, assist: false };
    if (!open) {
      p.x = 23; p.y = -4;
      const dx = wheel[0] - p.x, dy = wheel[1] - p.y;
      const d = Math.hypot(dx, dy);
      act = { move: { x: 0, y: 0 }, aim: { x: (dx / d) * 127, y: (dy / d) * 127 }, fire: true, assist: false };
    } else {
      p.x = 15; p.y = -21;
      const sluice = drain.state.world.props.find((q) => q.kind === "sluice");
      if (!dunked && sluice?.state === "filling" && sluice.t > 1 && drain.state.enemies.length > 0) {
        dunked = true;
        drain.state.enemies.forEach((t, i) => { t.x = bed[i % bed.length][0]; t.y = bed[i % bed.length][1]; t.vx = 0; t.vy = 0; });
      }
    }
    log.push(...stepArenaSlice(drain, act));
    if (dunked && log.some((e) => e.type === "tank-hit" && e.cause === "drown" && e.faction === "enemy")) break;
  }
  const flanked = createArenaSlice(STAGE_05_ENCOUNTER, { seed: 1 });
  flanked.state.player.invincible = Infinity;
  for (let k = 0; k < 9000 && flanked.state.outcome === null; k += 1) {
    const battery = flanked.state.strongpoints[0];
    if (!battery) break;
    const p = flanked.state.player;
    p.x = battery.x - battery.fx * 6; p.y = battery.y - battery.fy * 6;
    const dx = battery.x - p.x, dy = battery.y - p.y;
    const d = Math.hypot(dx, dy);
    log.push(...stepArenaSlice(flanked, { move: { x: 0, y: 0 }, aim: { x: (dx / d) * 127, y: (dy / d) * 127 }, fire: true, assist: false }));
    if (log.some((e) => e.type === "style-kill" && e.kind === "rear")) break;
  }
  const medals = evaluateMedals(log, {}, STAGE_05_MEDALS);
  assert.deepEqual(medals.map((m) => [m.id, m.earned]), [["open-sluice", true], ["refilled", true], ["rear-post", true]]);
});

test("an idle run earns no stage-5 medal", () => {
  const sim = createArenaSlice(STAGE_05_ENCOUNTER, { seed: 3 });
  const idle = createStageBot("idle");
  const log = [...sim.events];
  for (let k = 0; k < Math.round(60 / SIM.dt) && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, idle(sim)));
  assert.equal(sim.state.outcome, "game-over");
  assert.equal(log.some((e) => e.type === "prop-triggered" && e.kind === "sluice"), false);
  assert.deepEqual(evaluateMedals(log, sim.state, STAGE_05_MEDALS).map((m) => m.earned), [false, false, false]);
});
