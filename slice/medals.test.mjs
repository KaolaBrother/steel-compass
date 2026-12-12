import test from "node:test";
import assert from "node:assert/strict";

import { STAGE_01_ENCOUNTER } from "./arenas/stage-01.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { createStageBot } from "./sim-harness.mjs";
import { evaluateCheck, evaluateMedals, matchEvent, medalEventMatches } from "./medals.mjs";
import { SIM } from "./tuning.mjs";

test("matchEvent compares fields and the comparator object", () => {
  const hit = { type: "tank-hit", cause: "shell", damage: 4, bounced: false };
  assert.equal(matchEvent(hit, { type: "tank-hit" }), true);
  assert.equal(matchEvent(hit, { cause: "splash" }), false);
  assert.equal(matchEvent(hit, { damage: { gte: 4 } }), true);
  assert.equal(matchEvent(hit, { damage: { gt: 4 } }), false);
  assert.equal(matchEvent(hit, { bounced: { not: false } }), false);
  assert.equal(matchEvent(hit, { bounced: { not: true } }), true);
});

test("evaluateCheck honours event, absent and state clauses", () => {
  const events = [{ type: "prop-triggered", kind: "barrel" }, { type: "tank-hit", faction: "player" }];
  const state = { beacon: { sp: 3 }, player: { x: 1 } };
  assert.equal(evaluateCheck({ event: { type: "prop-triggered", kind: "barrel" } }, events, state), true);
  assert.equal(evaluateCheck({ absent: { type: "tank-hit", faction: "enemy" } }, events, state), true);
  assert.equal(evaluateCheck({ absent: { type: "tank-hit", faction: "player" } }, events, state), false);
  assert.equal(evaluateCheck({ state: { "beacon.sp": 3 } }, events, state), true);
  assert.equal(evaluateCheck({ state: { "beacon.sp": { lt: 3 } } }, events, state), false);
  assert.equal(evaluateCheck([{ event: { type: "prop-triggered" } }, { state: { "player.x": 1 } }], events, state), true);
  assert.throws(() => evaluateCheck({ bogus: {} }, events, state), TypeError);
});


test("medalEventMatches keeps only events a medal clause can use", () => {
  const medals = [
    { id: "positive", check: { event: { type: "style-kill", kind: "crush" } } },
    { id: "negative", check: [{ event: { type: "objective-progress", status: "won" } }, { absent: { type: "player-destroyed", phase: 0 } }] },
  ];
  assert.equal(medalEventMatches({ type: "style-kill", kind: "crush" }, medals), true);
  assert.equal(medalEventMatches({ type: "player-destroyed", phase: 0 }, medals), true);
  assert.equal(medalEventMatches({ type: "objective-progress", status: "won" }, medals), true);
  assert.equal(medalEventMatches({ type: "style-kill", kind: "chain" }, medals), false);
  assert.equal(medalEventMatches({ type: "shot-fired" }, medals), false);
});

const STAGE = STAGE_01_ENCOUNTER;

function runScript({ seed, seconds = 150, script }) {
  const sim = createArenaSlice(STAGE, { seed });
  const log = [...sim.events];
  for (let k = 0; k < Math.round(seconds / SIM.dt) && sim.state.outcome === null; k += 1) {
    log.push(...stepArenaSlice(sim, script(sim)));
  }
  return { log, sim };
}

function earned(run, id) {
  return evaluateMedals(run.log, run.sim.state, STAGE.medals).find((m) => m.id === id).earned;
}

function moveToward(p, x, y) {
  const dx = x - p.x, dy = y - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.4) return null;
  return { x: (dx / d) * 127, y: (dy / d) * 127 };
}

function drive(sim, route) {
  const p = sim.state.player;
  const step = route[0];
  if (!step) return null;
  const move = moveToward(p, step[0], step[1]);
  if (move === null) route.shift();
  return { move: move ?? { x: 0, y: 0 } };
}

function segDist(px, py, ax, ay, bx, by) {
  const ux = bx - ax, uy = by - ay;
  const l2 = ux * ux + uy * uy;
  let t = ((px - ax) * ux + (py - ay) * uy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + ux * t), py - (ay + uy * t));
}

function alignedAt(p, x, y, cos = 0.985) {
  const ax = x - p.x, ay = y - p.y;
  const al = Math.hypot(ax, ay);
  return (p.tx * ax + p.ty * ay) / al > cos;
}

const TOWER = [14, -5.2];
const TOWER_FALL = [-1, 0.15];
const TOWER_TIP = (() => {
  const l = Math.hypot(...TOWER_FALL);
  return [TOWER[0] + (TOWER_FALL[0] / l) * 8, TOWER[1] + (TOWER_FALL[1] / l) * 8];
})();
const inTowerLane = (x, y, pad) => segDist(x, y, TOWER[0], TOWER[1], TOWER_TIP[0], TOWER_TIP[1]) < pad;

function towerScriptFactory() {
  const route = [[10, 2.5]];
  return (sim) => {
    const p = sim.state.player;
    const move = drive(sim, route);
    if (move) return { ...move, aim: null, fire: sim.state.playerFc.target !== null };
    let want = false;
    for (const e of sim.state.enemies) {
      if (e.sp <= 0) continue;
      const vx = e.vx ?? 0, vy = e.vy ?? 0;
      const ex = e.x + vx, ey = e.y + vy;
      if ((vx * vx + vy * vy < 1 && inTowerLane(e.x, e.y, 1.4)) || (inTowerLane(ex, ey, 1.2) && inTowerLane(ex + vx * 0.5, ey + vy * 0.5, 1.2))) want = true;
    }
    const near = sim.state.enemies.some((e) => e.sp > 0 && Math.hypot(e.x - p.x, e.y - p.y) < 7 && !inTowerLane(e.x, e.y, 3.5));
    if (near && !want) return { move: { x: 0, y: 0 }, aim: null, aimPoint: null, fire: sim.state.playerFc.target !== null };
    return { move: { x: 0, y: 0 }, aim: { x: TOWER[0] - p.x, y: TOWER[1] - p.y }, aimPoint: { x: TOWER[0], y: TOWER[1] }, fire: want && alignedAt(p, TOWER[0], TOWER[1]) };
  };
}

const BARRELS = [[-4.5, -11.5], [-3.4, -12]];
const POCKET_ROUTE = [[-1.5, -11], [-2.5, -13], [-4.5, -14], [-6.5, -13.5], [-7.4, -12.6]];
const barrelDist = (e) => Math.min(Math.hypot(e.x - BARRELS[0][0], e.y - BARRELS[0][1]), Math.hypot(e.x - BARRELS[1][0], e.y - BARRELS[1][1]));

function barrelScriptFactory() {
  const route = POCKET_ROUTE.map((w) => [...w]);
  return (sim) => {
    const p = sim.state.player;
    if (p.mods && !p.mods.demolition) p.mods.demolition = 1;
    const move = drive(sim, route);
    if (move) return { ...move, aim: null, fire: sim.state.playerFc.target !== null };
    let best = null, bestD = 99;
    for (const e of sim.state.enemies) {
      if (e.sp <= 0) continue;
      const d = barrelDist(e);
      if (d < bestD) { bestD = d; best = e; }
    }
    let aim = null, aimPoint = null, fire = false;
    if (best && bestD < 4.6) {
      const b = Math.hypot(best.x - BARRELS[0][0], best.y - BARRELS[0][1]) < Math.hypot(best.x - BARRELS[1][0], best.y - BARRELS[1][1]) ? BARRELS[0] : BARRELS[1];
      aim = { x: b[0] - p.x, y: b[1] - p.y };
      aimPoint = { x: b[0], y: b[1] };
      fire = alignedAt(p, b[0], b[1], 0.98);
    }
    return { move: { x: 0, y: 0 }, aim, aimPoint, fire };
  };
}

test("a scripted run earns each stage-1 medal", () => {
  assert.equal(STAGE.arena.props.filter((p) => p.prop === "topple").map((p) => p.form).join(), "tower");
  assert.match(STAGE.medals.find((m) => m.id === "bell-toll").desc, /钟楼/);
  const tower = runScript({ seed: 4, script: towerScriptFactory() });
  assert.equal(earned(tower, "bell-toll"), true);
  const barrel = runScript({ seed: 6, script: barrelScriptFactory() });
  assert.equal(earned(barrel, "drum-bloom"), true);
  const stage = createStageBot("stage");
  const banked = runScript({ seed: 40, script: (sim) => ({ ...stage(sim), support: false }) });
  assert.equal(earned(banked, "banked-shell"), true);
});

test("the same scripts on other seeds do not earn the medals", () => {
  const tower = runScript({ seed: 1, script: towerScriptFactory() });
  assert.equal(earned(tower, "bell-toll"), false);
  const barrel = runScript({ seed: 1, script: barrelScriptFactory() });
  assert.equal(earned(barrel, "drum-bloom"), false);
  const hunter = createStageBot("hunter");
  const banked = runScript({ seed: 1, script: (sim) => hunter(sim) });
  assert.equal(earned(banked, "banked-shell"), false);
});
