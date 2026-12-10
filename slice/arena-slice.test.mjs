import assert from "node:assert/strict";
import test from "node:test";

import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { BREACH_PROVING, ESCORT_PROVING, HOLD_PROVING } from "./arenas/proving-objectives.mjs";
import { arenaHash } from "./arena-snapshot.mjs";
import { arenaView, createArenaSlice, normalizeAction, stepArenaSlice } from "./arena-slice.mjs";
import { ARENA_BOTS, createStageBot, formatArenaStageTable, runArenaSeedSet, runArenaStage } from "./sim-harness.mjs";
import { STAKES } from "./stakes.mjs";
import { hitWarned } from "./objectives.mjs";
import { threatAhead } from "./fire-control.mjs";
import { DIRECTOR, DRIVE, HULLS, SIM, STAGE, SUPPORT } from "./tuning.mjs";

const DT = SIM.dt;
const LIMIT = Math.round(300 / DT);

function play(sim, choose, limit = LIMIT) {
  const log = [];
  for (let k = 0; k < limit && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, choose(sim)));
  return log;
}

function invincible(sim) {
  sim.state.player.invincible = Infinity;
  sim.state.player.invincibleSource = null;
  return sim;
}

function types(log, wanted) {
  return log.filter((e) => wanted.includes(e.type)).map((e) => e.type);
}

test("the scripted two-phase stage clears headless: defend, supply pick, hunt, results", () => {
  let won = null;
  for (let seed = 1; seed <= 10 && !won; seed += 1) {
    const sim = createArenaSlice(PROVING_STAGE, { seed });
    const log = [...sim.events, ...play(sim, createStageBot("hunter"))];
    if (sim.state.outcome === "level-complete") won = { sim, log, seed };
  }
  assert.ok(won, "the hunter bot clears the stage on some seed of 1–10");
  const { sim, log } = won;
  assert.deepEqual(types(log, ["phase-changed", "supply-landed", "upgrade-offered", "upgrade-picked", "level-complete"]), [
    "phase-changed",
    "supply-landed",
    "upgrade-offered",
    "upgrade-picked",
    "phase-changed",
    "level-complete",
  ]);
  const settled = log.filter((e) => e.type === "objective-progress" && e.status !== "active").map((e) => [e.kind, e.status, e.cause]);
  assert.deepEqual(settled, [["defend", "won", "spent"], ["hunt", "won", "destroyed"]]);
  const done = log.find((e) => e.type === "level-complete");
  assert.ok(done.stars >= 1);
  assert.equal(done.score, sim.state.score);
  assert.ok(sim.state.score > 0);
  assert.equal(sim.state.upgrades.picked.length, 1);
  assert.equal(sim.state.phase, 1);
  const spawned = log.filter((e) => e.type === "enemy-spawned");
  assert.ok(spawned.some((e) => e.marked), "the hunt target is spawned and marked");
  const view = arenaView(sim);
  assert.deepEqual(Object.keys(view.objective), ["kind", "status", "progress", "markers"]);
  assert.equal(view.objective.status, "won");
  assert.equal(view.outcome, "level-complete");
});

test("the idle bot loses the stage on lives, with v9's lives, respawn and game over", () => {
  const sim = createArenaSlice(PROVING_STAGE, { seed: 2 });
  assert.equal(sim.state.pickups.lives, STAKES.startLives);
  assert.equal(sim.state.player.invincible, STAGE.spawnInvincible);
  const log = play(sim, createStageBot("idle"));
  assert.equal(sim.state.outcome, "game-over");
  assert.equal(sim.state.cause, "lives");
  assert.equal(sim.state.pickups.lives, 0);
  assert.equal(sim.state.livesLost, STAKES.startLives);
  const deaths = log.filter((e) => e.type === "player-destroyed");
  const respawns = log.filter((e) => e.type === "player-respawned");
  assert.equal(deaths.length, STAKES.startLives);
  assert.equal(respawns.length, STAKES.startLives - 1);
  respawns.forEach((r, k) => {
    assert.ok(Math.abs(r.at - deaths[k].at - STAGE.respawnDelay) < DT + 1e-9, "respawn after the v9 delay");
    assert.equal(r.invincible, STAGE.spawnInvincible);
  });
  assert.deepEqual(types(log, ["game-over"]), ["game-over"]);
  assert.deepEqual(stepArenaSlice(sim, null), [], "a finished stage no longer steps");
});

test("left alone, the assault units breach the ring and the beacon falls; every hit is announced", () => {
  const sim = invincible(createArenaSlice(PROVING_STAGE, { seed: 3 }));
  const log = play(sim, createStageBot("idle"));
  assert.equal(sim.state.outcome, "game-over");
  assert.equal(sim.state.cause, "beacon");
  assert.equal(sim.state.beacon.sp, 0);
  const hits = log.filter((e) => e.type === "tank-hit" && e.target === sim.state.beacon.id && e.damage > 0);
  assert.ok(hits.length >= 2);
  const warnings = log.filter((e) => e.type === "eagle-threatened");
  for (const hit of hits) assert.ok(hitWarned(hit, warnings), `hit at ${hit.at} by ${hit.shell ?? hit.owner} was announced`);
  assert.ok(log.some((e) => e.type === "chunk-collapsed" || e.type === "chunk-cleared" || e.type === "chunk-cracked"), "the ring is breached");
});

test("a beacon ward takes the next hit on the beacon and is spent", () => {
  const sim = invincible(createArenaSlice(PROVING_STAGE, { seed: 3 }));
  sim.state.pickups.beaconWard = true;
  const log = play(sim, createStageBot("idle"));
  const absorbed = log.filter((e) => e.type === "eagle-ward-absorbed");
  assert.equal(absorbed.length, 1);
  const blocked = log.filter((e) => e.type === "tank-hit" && e.target === sim.state.beacon.id && e.absorbed === true);
  assert.equal(blocked.length, 1);
  assert.equal(blocked[0].at, absorbed[0].at);
  assert.equal(sim.state.pickups.beaconWard, false);
  const firstDamage = log.find((e) => e.type === "tank-hit" && e.target === sim.state.beacon.id && e.damage > 0);
  assert.ok(firstDamage.at > absorbed[0].at, "the first hit is the one absorbed");
  assert.equal(sim.state.cause, "beacon");
});

test("a hunt target left alone runs for its gate and the stage is lost", () => {
  const sim = invincible(createArenaSlice(PROVING_STAGE, { seed: 4 }));
  const hunter = createStageBot("hunter");
  const idle = createStageBot("idle");
  const log = play(sim, (s) => (s.state.phase >= 1 && s.state.intermission === null ? idle(s) : hunter(s)));
  assert.equal(sim.state.outcome, "game-over");
  assert.equal(sim.state.cause, "escaped");
  const run = log.find((e) => e.type === "target-escaping");
  assert.ok(run);
  const begun = log.findLast((e) => e.type === "phase-changed");
  const escape = PROVING_STAGE.phases[1].objective.escape;
  assert.ok(Math.abs(run.at - begun.at - escape.after) <= 2 * DT, "the run starts at the authored time after the target spawns");
});

test("the view marks the front queue's gates during the warning before a spawn", () => {
  const sim = createArenaSlice(PROVING_STAGE, { seed: 2 });
  const bot = createStageBot("idle");
  let warnedAt = null;
  let secondSpawn = null;
  let warningGates = null;
  for (let k = 0; k < Math.round(6 / DT) && secondSpawn === null; k += 1) {
    const gates = arenaView(sim).gates.filter((g) => g.state === "warning").map((g) => g.name);
    if (gates.length > 0 && warnedAt === null) {
      warnedAt = sim.state.time;
      warningGates = gates;
    }
    const events = stepArenaSlice(sim, bot(sim));
    if (events.filter((e) => e.type === "enemy-spawned").length > 0 && sim.state.director.spawned === 2) secondSpawn = sim.state.time;
  }
  assert.ok(warnedAt !== null, "a gate warning appears");
  assert.ok(secondSpawn !== null, "the queued enemy then spawns");
  assert.deepEqual(warningGates.sort(), [...PROVING_STAGE.phases[0].beats[0].gates].sort());
  const lead = secondSpawn - warnedAt;
  assert.ok(lead <= DIRECTOR.gateWarning + DT + 1e-9, `warning lead ${lead}`);
  assert.ok(lead >= DIRECTOR.gateWarning - 2 * DT - 1e-9, `warning lead ${lead}`);
});

test("the director keeps each phase's cap and refills an empty field at once on the scripted stage", () => {
  for (const bot of ARENA_BOTS) {
    for (const seed of [1, 2, 3]) {
      const r = runArenaStage({ bot, seed, invinciblePlayer: bot === "idle", seconds: 120 });
      assert.equal(r.overCap, 0, `${bot} seed ${seed}`);
      assert.ok(r.maxActive <= Math.max(...PROVING_STAGE.phases.map((p, i) => p.cap ?? [3, 5, 6][i])));
      assert.ok(r.refillMax <= 1 && r.refillPending <= 1, `${bot} seed ${seed}: refill ${r.refillMax}`);
    }
  }
});

test("the same seed and action stream give the same state hash; another seed does not", () => {
  const a = runArenaStage({ bot: "hunter", seed: 5, seconds: 40 });
  const b = runArenaStage({ bot: "hunter", seed: 5, seconds: 40 });
  const c = runArenaStage({ bot: "hunter", seed: 6, seconds: 40 });
  assert.equal(a.hash, b.hash);
  assert.notEqual(a.hash, c.hash);
  assert.match(a.hash, /^[0-9a-f]{16}$/);
});

test("each objective stage keeps the same hash for the same seed and action stream", () => {
  for (const [stage, bot] of [[ESCORT_PROVING, "escort"], [BREACH_PROVING, "breach"], [HOLD_PROVING, "hold"]]) {
    const a = runArenaStage({ stage, bot, seed: 3, seconds: 60 });
    const b = runArenaStage({ stage, bot, seed: 3, seconds: 60 });
    const c = runArenaStage({ stage, bot, seed: 4, seconds: 60 });
    assert.equal(a.hash, b.hash, `${stage.id} is deterministic`);
    assert.notEqual(a.hash, c.hash, `${stage.id} varies with the seed`);
    assert.equal(a.outcome, "level-complete", `${stage.id}: the ${bot} bot finishes the stage`);
  }
});

test("an open supply offer pauses the world until the pick", () => {
  const hunter = createStageBot("hunter");
  const fresh = createArenaSlice(PROVING_STAGE, { seed: 7 });
  let offered = null;
  for (let k = 0; k < LIMIT && fresh.state.outcome === null && !offered; k += 1) {
    const events = stepArenaSlice(fresh, hunter(fresh));
    if (events.some((e) => e.type === "upgrade-offered")) offered = fresh;
  }
  assert.ok(offered, "the bot reaches the supply drop");
  const step = offered.state.step;
  const shells = JSON.stringify(offered.state.shells);
  const tanks = JSON.stringify(offered.state.enemies);
  for (let k = 0; k < 30; k += 1) assert.deepEqual(stepArenaSlice(offered, { move: { x: 127, y: 0 }, fire: true }), []);
  assert.equal(offered.state.step, step);
  assert.equal(JSON.stringify(offered.state.shells), shells);
  assert.equal(JSON.stringify(offered.state.enemies), tanks);
  const picked = stepArenaSlice(offered, { pick: 2 });
  assert.deepEqual(types(picked, ["upgrade-picked", "phase-changed"]), ["upgrade-picked", "phase-changed"]);
  assert.equal(offered.state.phase, 1);
});

test("the support button spends a charge on a missile strike at live enemies", () => {
  const sim = createArenaSlice(PROVING_STAGE, { seed: 8 });
  play(sim, createStageBot("idle"), Math.round(3 / DT));
  assert.ok(sim.state.enemies.length > 0);
  sim.state.pickups.supportCharges = 1;
  const first = stepArenaSlice(sim, { support: true });
  assert.deepEqual(types(first, ["missile-strike-started", "missile-launched"]), ["missile-strike-started", "missile-launched"]);
  assert.equal(sim.state.pickups.supportCharges, 0);
  assert.deepEqual(types(stepArenaSlice(sim, { support: true }), ["missile-strike-started"]), [], "a held button starts nothing more");
  const later = play(sim, () => ({}), Math.round((SUPPORT.interval + 0.1) / DT));
  assert.ok(later.some((e) => e.type === "missile-launched"), "the strike keeps launching on its interval");
});

test("pulled back from a visible enemy ahead the player reverses past the grace with its front kept; with none in sight it turns round", () => {
  const pull = (t) => ({ x: Math.round(-t.fx * DRIVE.axisMax), y: Math.round(-t.fy * DRIVE.axisMax) });
  const alone = createArenaSlice(PROVING_STAGE, { seed: 3 });
  const a = alone.state.player;
  const bow = { x: a.fx, y: a.fy };
  const away = pull(a);
  for (let k = 0; k < Math.round(1 / DT); k += 1) {
    assert.equal(threatAhead(a, [a, ...alone.state.enemies], alone.ctx.visible), false, `step ${k}: no enemy in sight`);
    stepArenaSlice(alone, { move: away });
  }
  assert.ok(a.fx * bow.x + a.fy * bow.y < 0, "the hull has turned round");

  const sim = invincible(createArenaSlice(PROVING_STAGE, { seed: 3 }));
  const p = sim.state.player;
  let faced = false;
  for (let k = 0; k < LIMIT && !faced; k += 1) {
    const seen = sim.state.enemies.find((t) => sim.ctx.visible(p, t)) ?? null;
    let move = { x: 0, y: 0 };
    if (seen) {
      const dx = seen.x - p.x;
      const dy = seen.y - p.y;
      const d = Math.hypot(dx, dy);
      faced = (dx * p.fx + dy * p.fy) / d > 0.98;
      if (!faced) move = { x: Math.round((dx / d) * 38), y: Math.round((dy / d) * 38) };
    }
    if (!faced) stepArenaSlice(sim, { move });
  }
  assert.ok(faced, "the player faces an enemy in sight");
  const from = { x: p.x, y: p.y, fx: p.fx, fy: p.fy };
  const back = pull(p);
  const seconds = 0.75;
  assert.ok(seconds > HULLS[p.hull].backStepGrace + 0.25);
  for (let k = 0; k < Math.round(seconds / DT); k += 1) {
    assert.equal(threatAhead(p, [p, ...sim.state.enemies], sim.ctx.visible), true, `step ${k}: the enemy is ahead`);
    stepArenaSlice(sim, { move: back });
    assert.ok(p.fx === from.fx && p.fy === from.fy, `step ${k}: the heading is kept`);
  }
  const backed = (from.x - p.x) * from.fx + (from.y - p.y) * from.fy;
  assert.ok(backed > 2, `backed ${backed} m`);
});

test("actions are quantised at the boundary to what the step applies", () => {
  assert.deepEqual(normalizeAction({ move: { x: 300.4, y: -0.6 }, aim: { x: 12.5, y: -200 }, fire: 1, pick: 3, aimPoint: { x: 2, y: Infinity } }), {
    move: { x: 127, y: -1 },
    aim: { x: 13, y: -127 },
    assist: false,
    aimPoint: null,
    fire: false,
    ability: false,
    support: false,
    pick: null,
  });
  assert.deepEqual(normalizeAction(null).move, { x: 0, y: 0 });
  assert.equal(normalizeAction(null).aim, null);
});

test("each objective proving stage is lost by the idle bot and cleared by its bot", () => {
  const cases = [
    [ESCORT_PROVING, "escort", "convoy"],
    [BREACH_PROVING, "breach", "lives"],
    [HOLD_PROVING, "hold", "lives"],
  ];
  for (const [stage, bot, cause] of cases) {
    const loss = runArenaStage({ stage, bot: "idle", seed: 2, seconds: 120 });
    assert.equal(loss.outcome, "game-over", `${stage.id} idle`);
    assert.equal(loss.cause, cause, `${stage.id} idle cause`);
    for (const seed of [1, 2, 3]) {
      const r = runArenaStage({ stage, bot, seed, seconds: 180 });
      assert.equal(r.outcome, "level-complete", `${stage.id} ${bot} seed ${seed}`);
    }
  }
});

test("the bot table prints, and prints the same twice", () => {
  const options = { seeds: 3, seconds: 60, seedBase: 11 };
  const a = formatArenaStageTable(runArenaSeedSet(options));
  const b = formatArenaStageTable(runArenaSeedSet(options));
  assert.equal(a, b);
  for (const bot of ARENA_BOTS) assert.match(a, new RegExp(`^${bot} `, "m"));
  assert.match(a, /run digest: [0-9a-f]{8}/);
  const sim = createArenaSlice(PROVING_STAGE, { seed: 11 });
  assert.match(arenaHash(sim), /^[0-9a-f]{16}$/);
});
