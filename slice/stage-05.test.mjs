import test from "node:test";
import assert from "node:assert/strict";

import { compileArena } from "./arena/compile.mjs";
import { ARENA_ALLOW, STAGE_RULE_NAMES, evaluateArena } from "./arena/rules.mjs";
import { validateStage } from "./ai/director.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { evaluateMedals } from "./medals.mjs";
import { FORT, STAGE_05, STAGE_05_ENCOUNTER, STAGE_05_MEDALS } from "./arenas/stage-05.mjs";
import { createStageBot, runArenaStage } from "./sim-harness.mjs";
import { staticPenetration } from "./kinematics.mjs";
import { ARENA_BUDGET, COLLISION, DIRECTOR, PROPS, SIM, UPGRADES } from "./tuning.mjs";

const compiled = compileArena(STAGE_05);

test("Star Fort passes every arena rule with an empty allow-list", () => {
  assert.equal(ARENA_ALLOW.length, 0);
  const result = evaluateArena(STAGE_05, { only: STAGE_RULE_NAMES });
  assert.deepEqual(result.failures, []);
  assert.ok(result.measures.startExits >= 2);
  assert.ok(result.measures.approaches["西炮台"]);
  assert.ok(result.measures.approaches["东炮台"]);
  assert.ok(result.measures.approaches["主堡"]);
  assert.ok(result.measures.approaches["外墙"]);
  assert.ok(result.measures.narrowestRoute >= 2.6);
});

test("Star Fort is stage 5 of the river: a scalloped moat ring, one causeway, one postern, a sluice, two batteries, a keep and an outer wall", () => {
  assert.equal(STAGE_05.level, 5);
  assert.equal(STAGE_05.biome, "river");
  assert.equal(STAGE_05.look, "fort");
  assert.equal(compiled.markers.gates.length, 3);
  assert.equal(compiled.markers.supply.length, 2);
  assert.deepEqual(compiled.markers.objectives.map((o) => o.name), ["西炮台", "东炮台", "主堡", "外墙"]);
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

test("the encounter breaches two batteries, then holds the keep, with three supplies on the way", () => {
  const { roster, problems } = validateStage(STAGE_05_ENCOUNTER, compiled);
  assert.deepEqual(problems, []);
  assert.ok(roster >= DIRECTOR.roster[0] && roster <= DIRECTOR.roster[1]);
  assert.equal(STAGE_05_ENCOUNTER.arena, STAGE_05);
  assert.equal(STAGE_05_ENCOUNTER.level, STAGE_05.level);
  assert.equal(STAGE_05_MEDALS.length, 4);
  assert.deepEqual(STAGE_05_ENCOUNTER.phases.map((p) => p.objective.kind), ["breach", "hold"]);
  const sim = createArenaSlice(STAGE_05_ENCOUNTER, { seed: 1 });
  assert.equal(sim.state.upgrades.dropsLeft, UPGRADES.supplies);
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

test("a hold run lands a supply, picks a card and reaches the hold", () => {
  const sim = createArenaSlice(STAGE_05_ENCOUNTER, { seed: 3 });
  const bot = createStageBot("hold");
  const seen = [];
  for (let k = 0; k < 24000 && sim.state.outcome === null; k += 1) {
    for (const e of stepArenaSlice(sim, bot(sim))) seen.push(e.type);
    if (sim.state.phase === 1) break;
  }
  const count = (type) => seen.filter((t) => t === type).length;
  assert.ok(count("supply-landed") >= 1);
  assert.ok(count("upgrade-offered") >= 1);
  assert.ok(seen.includes("phase-changed"));
  assert.equal(sim.state.phase, 1);
});

test("on a few seeds the idle bot loses and the stage bot clears", () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
  for (const seed of seeds) assert.equal(runArenaStage({ stage: STAGE_05_ENCOUNTER, bot: "idle", seed }).outcome, "game-over");
  const cleared = seeds.filter((seed) => runArenaStage({ stage: STAGE_05_ENCOUNTER, bot: "stage", seed }).outcome === "level-complete");
  assert.ok(cleared.length >= 3, `stage bot cleared ${cleared.length} of ${seeds.length}`);
});

test("the three medals fire on their events", () => {
  const events = [
    { type: "prop-triggered", kind: "sluice", state: "draining" },
    { type: "tank-hit", cause: "drown", faction: "enemy", target: 7 },
    { type: "style-kill", kind: "rear", target: 9 },
  ];
  const medals = evaluateMedals(events, {}, STAGE_05_MEDALS);
  assert.deepEqual(medals.map((m) => m.earned), [true, true, true, false]);
});

test("scripted runs earn each medal with real events", () => {
  const drain = createArenaSlice(STAGE_05_ENCOUNTER, { seed: 1 });
  drain.state.player.invincible = Infinity;
  const { wheel, bed } = FORT;
  const [startX, startY] = compiled.markers.start;
  const log = [];
  let dunked = false;
  for (let k = 0; k < 24000 && drain.state.outcome === null; k += 1) {
    const p = drain.state.player;
    const open = log.some((e) => e.type === "prop-triggered" && e.kind === "sluice");
    let act = { move: { x: 0, y: 0 }, aim: { x: 0, y: -127 }, fire: false, assist: false };
    if (!open) {
      p.x = wheel[0] + 2.5; p.y = wheel[1] - 1.5;
      const dx = wheel[0] - p.x, dy = wheel[1] - p.y;
      const d = Math.hypot(dx, dy);
      act = { move: { x: 0, y: 0 }, aim: { x: (dx / d) * 127, y: (dy / d) * 127 }, fire: true, assist: false };
    } else {
      p.x = startX; p.y = startY;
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
  assert.deepEqual(medals.map((m) => [m.id, m.earned]), [["open-sluice", true], ["refilled", true], ["rear-post", true], ["powder-keg", false]]);
});

function fallOnShielded(stage, kind, along, side) {
  const sim = createArenaSlice(stage, { seed: 1 });
  sim.state.director.queue = [];
  sim.state.director.fired = sim.state.director.fired.map(() => true);
  const i = sim.ctx.compiled.props.findIndex((q) => q.kind === "topple" && q.becomes === kind);
  const q = sim.ctx.compiled.props[i];
  const [fx, fy] = q.falls[0];
  const length = PROPS.topple.length[q.form];
  const p = sim.state.player;
  const start = [q.at[0] + fx * length * along - fy * side, q.at[1] + fy * length * along + fx * side];
  Object.assign(p, { x: start[0], y: start[1], vx: 0, vy: 0, invincible: Infinity });
  Object.assign(sim.state.world.props[i], { dir: 0, state: "creaking", t: PROPS.topple.creak });
  const log = [];
  for (let k = 0; k < 3; k += 1) log.push(...stepArenaSlice(sim, { move: { x: 0, y: 0 } }));
  return { sim, log, start, p };
}

test("a tree that falls into a wall on a tank it cannot crush sets the tank beside the trunk, never inside it", () => {
  for (const side of [0.4, 0.8]) {
    const { sim, log, start, p } = fallOnShielded(STAGE_05_ENCOUNTER, "wall", 0.35, side);
    assert.ok(log.some((e) => e.type === "prop-settled" && e.state === "fallen"), "the tree falls");
    assert.ok(sim.state.alive && p.sp > 0, "the shielded tank survives");
    assert.equal(staticPenetration(sim.ctx.world, p), 0, `side ${side}: the tank is clear of every solid`);
    const moved = Math.hypot(p.x - start[0], p.y - start[1]);
    assert.ok(moved > 0 && moved <= COLLISION.clearReach, `moved ${moved}`);
  }
});

test("an idle run earns no stage-5 medal", () => {
  const sim = createArenaSlice(STAGE_05_ENCOUNTER, { seed: 3 });
  const idle = createStageBot("idle");
  const log = [...sim.events];
  for (let k = 0; k < Math.round(60 / SIM.dt) && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, idle(sim)));
  assert.equal(sim.state.outcome, "game-over");
  assert.equal(log.some((e) => e.type === "prop-triggered" && e.kind === "sluice"), false);
  assert.deepEqual(evaluateMedals(log, sim.state, STAGE_05_MEDALS).map((m) => m.earned), [false, false, false, false]);
});
