import assert from "node:assert/strict";
import test from "node:test";

import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { LEGACY_STAGE_IDS, registeredStage } from "./arenas/registry.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { createSquad, releaseToken, requestToken, tokenCap } from "./ai/roles.mjs";
import { createFireControl, stepEnemyGun } from "./fire-control.mjs";
import { createTank, slewTurret, stepTanks } from "./kinematics.mjs";
import { STAKES } from "./stakes.mjs";
import { CROWN, DIFFICULTY, DRIVE, FIRE, GUNS, HULLS, MARSHAL, SIM, TOKENS, WARDEN, difficultyKey, difficultyPace, paceOf } from "./tuning.mjs";

const EASY = DIFFICULTY.levels.easy;
const STAGE_ONE = registeredStage("stage-01").stage;
const STAGE_EIGHT = registeredStage("stage-08").stage;

function invincible(sim) {
  sim.state.player.invincible = Infinity;
  sim.state.player.invincibleSource = null;
  return sim;
}

function idle(sim, steps) {
  const log = [];
  for (let k = 0; k < steps && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, {}));
  return log;
}

function drive(sim, steps) {
  for (let k = 0; k < steps && sim.state.outcome === null; k += 1) {
    stepArenaSlice(sim, { move: { x: Math.sin(k / 40) * DRIVE.axisMax, y: -DRIVE.axisMax }, aim: { x: 0, y: -1 }, fire: k % 30 === 0 });
  }
  return arenaHash(sim);
}

test("difficulty keys fall back to standard, and standard carries no pace", () => {
  assert.equal(DIFFICULTY.default, "normal");
  assert.equal(difficultyKey("easy"), "easy");
  assert.equal(difficultyKey("normal"), "normal");
  for (const bad of [undefined, null, "", "hard", "EASY", 1, {}, "toString", "__proto__"]) assert.equal(difficultyKey(bad), "normal", String(bad));
  assert.equal(difficultyPace("normal"), null);
  assert.equal(difficultyPace(null), null);
  assert.equal(difficultyPace("easy"), EASY);
  assert.ok(EASY.reload > 1 && EASY.glint > 1 && EASY.speed < 1 && EASY.turret < 1 && EASY.tokenCooldown > 1 && EASY.lives > 0);
  assert.equal(EASY.tokens, 1);
});

test("standard is the untouched default: same state and hash as before, no difficulty fields", () => {
  const plain = createArenaSlice(STAGE_ONE, { seed: 7 });
  const normal = createArenaSlice(STAGE_ONE, { seed: 7, difficulty: "normal" });
  const unknown = createArenaSlice(STAGE_ONE, { seed: 7, difficulty: "hard" });
  assert.equal("difficulty" in plain.state, false);
  assert.equal("difficulty" in plain.state.squad, false);
  assert.equal(plain.state.pickups.lives, STAKES.startLives);
  assert.equal(plain.state.squad.cap, tokenCap(STAGE_ONE.level));
  assert.equal(arenaHash(normal), arenaHash(plain));
  assert.equal(arenaHash(unknown), arenaHash(plain));
  assert.equal(drive(normal, 900), drive(plain, 900));
  assert.equal("difficulty" in captureArenaSnapshot(normal), false);
});

test("easy grants extra starting lives, one fire token and paced enemies", () => {
  for (const stage of [STAGE_ONE, STAGE_EIGHT]) {
    const sim = invincible(createArenaSlice(stage, { seed: 3, difficulty: "easy" }));
    assert.equal(sim.state.difficulty, "easy");
    assert.equal(sim.state.pickups.lives, Math.min(STAKES.maxLives, STAKES.startLives + EASY.lives));
    assert.equal(sim.state.squad.difficulty, "easy");
    assert.equal(sim.state.squad.cap, 1, `stage ${stage.level}`);
    idle(sim, Math.round(20 / SIM.dt));
    assert.ok(sim.state.enemies.length > 0, "enemies arrived");
    for (const tank of sim.state.enemies) assert.deepEqual(tank.pace, { speed: EASY.speed, turret: EASY.turret });
    assert.ok(sim.state.squad.tokens.size <= 1);
  }
  assert.equal(createArenaSlice(STAGE_ONE, { seed: 3, difficulty: "easy", lives: 4 }).state.pickups.lives, 4, "an explicit life count wins");
  assert.equal(tokenCap(9, "easy"), 1);
  assert.equal(tokenCap(9, "normal"), TOKENS.lateCap);
});

test("easy lengthens the barrel glint and the reload after an enemy shot", () => {
  function fire(pace) {
    const world = createArenaSlice(STAGE_ONE, { seed: 1 }).ctx.world;
    const tank = createTank(world, { id: 5, faction: "enemy", hull: "vanguard", x: 0, y: 0, fx: 0, fy: 1 });
    tank.gun = "cannon";
    const fc = createFireControl();
    const order = { target: null, point: [0, 20], face: null, fire: true, ready: true };
    const events = [];
    let steps = 0;
    while (!stepEnemyGun(fc, tank, order, { events, at: 0, pace })) steps += 1;
    return { steps, reload: fc.reload, glint: events.filter((e) => e.type === "barrel-glint").length, lead: events.find((e) => e.type === "barrel-glint").lead };
  }
  const normal = fire(null);
  const easy = fire(EASY);
  assert.equal(normal.glint, 1);
  assert.equal(easy.glint, 1);
  assert.equal(normal.steps, Math.round(FIRE.glint / SIM.dt));
  assert.equal(easy.steps, Math.round((FIRE.glint * EASY.glint) / SIM.dt));
  assert.ok(Math.abs(normal.lead - FIRE.glint) < 1e-9, "the glint event carries its own lead");
  assert.ok(Math.abs(easy.lead - easy.steps * SIM.dt) < 1e-9);
  assert.ok(Math.abs(normal.reload - GUNS.cannon.reload) < 1e-9);
  assert.ok(Math.abs(easy.reload - GUNS.cannon.reload * EASY.reload) < 1e-9);
});

function duel(level, difficulty, seconds = 60) {
  const stage = registeredStage(LEGACY_STAGE_IDS[level]).stage;
  const sim = invincible(createArenaSlice(stage, { seed: 2, phase: stage.phases.length - 1, difficulty }));
  const log = [];
  const missiles = new Map();
  for (let k = 0; k < Math.round(seconds / SIM.dt) && sim.state.outcome === null; k += 1) {
    log.push(...stepArenaSlice(sim, {}));
    for (const m of sim.state.missiles.missiles) if (m.source?.faction === "enemy") missiles.set(m.id, m.speed);
  }
  const boss = sim.state.enemies.find((t) => t.id === sim.state.duel.boss);
  const commits = log.filter((e) => e.type === "duel-commitment-started");
  const durations = new Map(commits.map((e) => [e.kind, e.duration]));
  const leads = log.filter((e) => e.type === "barrel-glint" && e.owner === boss.id).map((e) => e.lead);
  return { boss, commits, durations, leads, missiles: [...missiles.values()] };
}

test("easy paces the three bosses: longer warnings, longer rests, slower hulls and missiles", () => {
  const table = [
    [4, { shot: WARDEN.shot.aim }, { shot: WARDEN.shot.aim }],
    [7, { shot: MARSHAL.shot.aim, volley: MARSHAL.volley.warn }, { shot: MARSHAL.shot.aim, volley: MARSHAL.volley.warn * EASY.glint }],
    [10, { barrage: CROWN.barrage.warn }, { barrage: CROWN.barrage.warn * EASY.glint }],
  ];
  for (const [level, standard, eased] of table) {
    const normal = duel(level, null);
    const easy = duel(level, "easy");
    assert.equal(normal.boss.pace, undefined, `stage ${level}: a standard boss carries no pace`);
    assert.deepEqual(easy.boss.pace, { speed: EASY.speed, turret: EASY.turret, glint: EASY.glint, reload: EASY.reload }, `stage ${level}`);
    assert.equal(paceOf(normal.boss, "reload"), 1);
    assert.equal(paceOf(easy.boss, "reload"), EASY.reload);
    for (const [kind, seconds] of Object.entries(standard)) assert.ok(Math.abs(normal.durations.get(kind) - seconds) < 1e-9, `stage ${level}: standard ${kind}`);
    for (const [kind, seconds] of Object.entries(eased)) assert.ok(Math.abs(easy.durations.get(kind) - seconds) < 1e-9, `stage ${level}: easy ${kind}`);
    if (level !== 10) assert.ok(normal.leads.length > 0 && easy.leads.length > 0, `stage ${level}: both bosses fired`);
    for (const lead of normal.leads) assert.ok(Math.abs(lead - FIRE.glint) < 1e-9, `stage ${level}: standard glint`);
    for (const lead of easy.leads) assert.ok(Math.abs(lead - FIRE.glint * EASY.glint) < 1e-9, `stage ${level}: easy glint`);
    assert.ok(easy.commits.length < normal.commits.length, `stage ${level}: easy ${easy.commits.length} attacks, standard ${normal.commits.length}`);
  }
  const marshal = duel(7, "easy");
  assert.ok(marshal.missiles.length > 0, "the marshal launched");
  for (const speed of marshal.missiles) assert.ok(Math.abs(speed - MARSHAL.missile.speed * EASY.speed) < 1e-9);
  for (const speed of duel(7, null).missiles) assert.equal(speed, MARSHAL.missile.speed);
});

test("easy holds a released fire token back longer", () => {
  const sim = createArenaSlice(STAGE_ONE, { seed: 1 });
  const normal = createSquad(sim.ctx.arena, sim.ctx.planner, { level: 1 });
  const easy = createSquad(sim.ctx.arena, sim.ctx.planner, { level: 1, difficulty: "easy" });
  for (const squad of [normal, easy]) {
    assert.equal(requestToken(squad, 1, 0), true);
    releaseToken(squad, 1, 2);
  }
  assert.ok(Math.abs(normal.cooldown.get(1) - (2 + TOKENS.cooldown)) < 1e-9);
  assert.ok(Math.abs(easy.cooldown.get(1) - (2 + TOKENS.cooldown * EASY.tokenCooldown)) < 1e-9);
  assert.equal(requestToken(easy, 2, 0), true);
  assert.equal(requestToken(easy, 3, 0), false, "one token at a time");
});

test("a paced enemy drives and turns its turret slower than a standard one", () => {
  const { world, compiled } = createArenaSlice(STAGE_ONE, { seed: 1 }).ctx;
  const [sx, sy] = compiled.markers.start;
  const make = (pace) => {
    const tank = createTank(world, { id: pace ? 2 : 1, faction: "enemy", hull: "vanguard", x: sx, y: sy, fx: 0, fy: 1 });
    if (pace) tank.pace = { speed: EASY.speed, turret: EASY.turret };
    return tank;
  };
  const a = make(null);
  const b = make(EASY);
  const ahead = { move: { x: 0, y: DRIVE.axisMax } };
  for (const tank of [a, b]) for (let k = 0; k < 90; k += 1) stepTanks(world, [tank], [ahead]);
  const travelled = (t) => Math.hypot(t.x - sx, t.y - sy);
  assert.ok(Math.hypot(a.vx, a.vy) > HULLS.vanguard.topSpeed * 0.95 && Math.hypot(b.vx, b.vy) > 1, "nothing stops either tank on its run");
  assert.ok(travelled(b) < travelled(a) * 0.9, `${travelled(b)} vs ${travelled(a)}`);
  a.tx = 0;
  a.ty = -1;
  b.tx = 0;
  b.ty = -1;
  slewTurret(a, 1, 0);
  slewTurret(b, 1, 0);
  assert.ok(Math.atan2(b.tx, -b.ty) < Math.atan2(a.tx, -a.ty), "the paced turret swings less in one step");
});

test("easy is deterministic, differs from standard and fires fewer enemy shots", () => {
  const steps = Math.round(60 / SIM.dt);
  const shots = (difficulty) => {
    const sim = invincible(createArenaSlice(STAGE_ONE, { seed: 11, difficulty }));
    const log = idle(sim, steps);
    return { hash: arenaHash(sim), shots: log.filter((e) => e.type === "shot-fired" && e.source === "enemy").length };
  };
  const easy = shots("easy");
  const again = shots("easy");
  const normal = shots("normal");
  assert.equal(easy.hash, again.hash);
  assert.equal(easy.shots, again.shots);
  assert.notEqual(easy.hash, normal.hash);
  assert.ok(normal.shots > 0, "standard enemies fire");
  assert.ok(easy.shots < normal.shots, `easy ${easy.shots} vs standard ${normal.shots}`);
});

test("an easy checkpoint keeps its difficulty through a snapshot and a stage restart", () => {
  const sim = createArenaSlice(STAGE_ONE, { seed: 5, difficulty: "easy" });
  idle(sim, 120);
  const snapshot = captureArenaSnapshot(sim);
  assert.equal(snapshot.difficulty, "easy");
  const restored = hydrateArenaSnapshot(JSON.parse(JSON.stringify(snapshot)));
  assert.equal(restored.state.difficulty, "easy");
  assert.equal(restored.state.squad.cap, 1);
  assert.equal(arenaHash(restored), arenaHash(sim));
  const restarted = hydrateArenaSnapshot({ ...JSON.parse(JSON.stringify(snapshot)), revision: "stale" });
  assert.equal(restarted.stageStart, true);
  assert.equal(restarted.state.difficulty, "easy");
});
