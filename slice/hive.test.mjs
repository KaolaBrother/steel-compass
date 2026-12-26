import assert from "node:assert/strict";
import test from "node:test";
import { fireShell } from "./ballistics.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { applyMutators } from "./mutators.mjs";
import { pointInShape } from "./geom.mjs";
import { MIST_LAKE_ENCOUNTER, MIST_LAKE_MEDALS } from "./arenas/mist-lake.mjs";
import { evaluateMedals } from "./medals.mjs";
import { lakeOf } from "./hive.mjs";
import { FIRE, HIVE, SIM } from "./tuning.mjs";

const IDLE = { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false };
const AWAY = [-3, 30];

function fight(options = {}, stage = MIST_LAKE_ENCOUNTER) {
  const sim = createArenaSlice(stage, { seed: 5, lives: 9, phase: 1, ...options });
  sim.state.player.invincible = Infinity;
  sim.state.player.invincibleSource = null;
  sim.state.drones.length = 0;
  return sim;
}

function run(sim, seconds, until = null, act = null) {
  const events = [];
  for (let k = 0; k < Math.round(seconds / SIM.dt) && sim.state.outcome === null; k += 1) {
    const now = stepArenaSlice(sim, act ? act(sim) : IDLE);
    events.push(...now);
    if (until?.(now, sim)) break;
  }
  return events;
}

const boss = (sim) => sim.state.enemies.find((t) => t.hive);
const wasps = (sim) => sim.state.enemies.filter((t) => t.swarm);
const has = (type, more = () => true) => (events) => events.some((e) => e.type === type && more(e));
const find = (events, type) => events.find((e) => e.type === type);
const earned = (log, state = {}) => evaluateMedals(log, state, MIST_LAKE_MEDALS).filter((m) => m.earned).map((m) => m.id);

function stand(sim, x, y) {
  Object.assign(sim.state.player, { x, y, vx: 0, vy: 0 });
}

function plan(sim, kind) {
  const h = boss(sim).hive;
  h.cycle = HIVE.phases[sim.state.duel.phase].indexOf(kind);
  h.pause = 0;
}

function begun(options, stage) {
  const sim = fight(options, stage);
  const log = run(sim, 30, has("duel-entrance-completed"));
  assert.ok(has("duel-entrance-completed")(log), "the entrance ends");
  return { sim, log };
}

function down(sim, wasp) {
  const tank = sim.state.enemies.find((t) => t.id === wasp.id);
  fireShell(sim.state.shells, sim.state.player, [], { at: sim.state.time, x: tank.x - 1.4, y: tank.y, dx: 1, dy: 0, damage: 9 });
}

test("the hive swims in from the fog and stays on deep water until it calls a landing", () => {
  const sim = fight();
  const lake = lakeOf(sim.ctx);
  const deep = (x, y) => sim.ctx.arena.water.some((w) => w.depth === "deep" && pointInShape(w.shape, x, y));
  assert.ok([lake.entry, ...lake.stations].every(([x, y]) => deep(x, y)));
  stand(sim, ...AWAY);
  let swims = true;
  run(sim, 40, has("hive-landed"), () => {
    const t = boss(sim);
    if (t && sim.state.duel.stage === "fight" && t.hive.attack?.kind !== "land" && !t.hive.ashore) swims &&= deep(t.x, t.y);
    return IDLE;
  });
  assert.ok(swims);
});

test("the hatch gives its signal first, opens on 4, 5 or 6 drones and shows the weak deck", () => {
  assert.deepEqual([...HIVE.hatch.count], [4, 5, 6]);
  const { sim } = begun();
  stand(sim, ...AWAY);
  plan(sim, "swarm");
  const signal = find(run(sim, 4, has("duel-commitment-started")), "duel-commitment-started");
  assert.equal(signal.kind, "swarm");
  assert.ok(signal.duration >= 1.5);
  assert.equal(boss(sim).weak.front, HIVE.afloat.front);
  const opened = find(run(sim, 4, has("duel-weak-window-opened")), "duel-weak-window-opened");
  assert.ok(Math.abs(opened.at - signal.at - signal.duration) < 0.05);
  assert.equal(opened.cause, "hatch");
  assert.equal(boss(sim).weak.front, HIVE.open.front);
  run(sim, HIVE.hatch.gap * 4 + 0.1);
  assert.equal(wasps(sim).length, 4);
  assert.ok(wasps(sim).every((t) => t.escort && !t.marked));
});

test("every drone shot down holds the hatch open longer, and a whole swarm the longest", () => {
  const held = (kills) => {
    const { sim } = begun();
    stand(sim, 24, 12);
    plan(sim, "swarm");
    const log = run(sim, 8, has("duel-weak-window-opened"));
    run(sim, HIVE.hatch.gap * 4 + 0.5);
    for (let k = 0; k < kills; k += 1) {
      down(sim, wasps(sim)[0]);
      log.push(...run(sim, 0.35));
    }
    log.push(...run(sim, 20, has("duel-weak-window-closed")));
    const open = find(log, "duel-weak-window-opened").at;
    return { seconds: find(log, "duel-weak-window-closed").at - open, cleared: find(log, "swarm-cleared"), log };
  };
  const none = held(0);
  const one = held(1);
  const all = held(4);
  assert.ok(Math.abs(one.seconds - none.seconds - HIVE.hatch.gain) < 0.05, `${none.seconds} then ${one.seconds}`);
  assert.ok(all.seconds > none.seconds + HIVE.hatch.gain * 3);
  assert.equal(none.cleared, undefined);
  assert.equal(all.cleared.count, 4);
  assert.ok(earned(all.log).includes("empty-sky"));
  assert.ok(!earned(one.log).includes("empty-sky"));
});

test("a drone marks its dive, a player who keeps driving gets away and one who stands still is stung", () => {
  const { sim } = begun();
  const { player } = sim.state;
  stand(sim, 24, 12);
  plan(sim, "swarm");
  const marks = [];
  const log = run(sim, 14, has("wasp-struck"), () => {
    for (const w of boss(sim).hive.swarm) if (w.stage === "mark" && !marks.some((m) => m.id === w.id)) marks.push({ id: w.id, at: sim.state.time });
    player.invincible = 0;
    player.sp = player.spMax;
    return IDLE;
  });
  const hit = find(log, "wasp-struck");
  assert.equal(hit.target, player.id);
  assert.ok(hit.at - marks.find((m) => m.id === hit.enemy).at >= HIVE.wasp.mark - 0.05);
  assert.ok(player.sp >= player.spMax - HIVE.wasp.damage - 1e-6);

  const other = begun().sim;
  stand(other, 0, 24);
  plan(other, "swarm");
  const free = run(other, 16, null, () => ({ ...IDLE, move: { x: other.state.time % 10 < 5 ? 127 : -127, y: 0 } }));
  assert.ok(free.filter((e) => e.type === "tank-destroyed" && e.source === "crash").length >= 3);
  assert.ok(!has("wasp-struck", (e) => e.target === other.state.player.id)(free));
});

test("a drone that is led into an enemy stings it", () => {
  const { sim } = begun();
  stand(sim, 24, 12);
  plan(sim, "swarm");
  run(sim, 8, (events) => has("tank-destroyed")(events) || boss(sim).hive.swarm.some((w) => w.stage === "dive"));
  const w = boss(sim).hive.swarm.find((x) => x.stage === "dive");
  const t = boss(sim);
  const other = sim.state.enemies.find((e) => e !== t && !e.swarm) ?? t;
  Object.assign(w, { x: other.x - other.body - 1, y: other.y, fx: 1, fy: 0, left: 4 });
  const log = run(sim, 0.5, has("wasp-struck"));
  assert.ok(has("wasp-struck", (e) => e.faction === "enemy")(log));
  assert.ok(earned(log).includes("own-sting"));
});

test("it calls the beach it comes to, crawls ashore, front hard and tail soft, and swims off again", () => {
  const { sim } = begun();
  stand(sim, -3, 24);
  plan(sim, "land");
  const log = run(sim, 25, has("hive-landed"));
  const call = find(log, "hive-landing");
  assert.equal(call.name, "中滩");
  assert.ok(find(log, "hive-landed").at - call.at >= HIVE.landing.warn);
  const t = boss(sim);
  assert.equal(t.weak.front, 0);
  assert.equal(t.weak.rear, HIVE.ashore.rear);
  assert.ok(t.weak.rear > 4 * t.weak.side);
  stand(sim, 30, 28);
  const back = run(sim, 25, has("hive-afloat"));
  assert.ok(has("hive-afloat")(back));
  assert.equal(t.weak.rear, HIVE.afloat.rear);
});

test("ashore it crushes what stands in front of it", () => {
  const { sim } = begun();
  const { player } = sim.state;
  stand(sim, -3, 24);
  plan(sim, "land");
  run(sim, 25, has("hive-landed"));
  const t = boss(sim);
  player.invincible = 0;
  player.sp = player.spMax;
  stand(sim, t.x + t.fx * 3.6, t.y + t.fy * 3.6);
  const log = run(sim, 2, has("hive-rammed"));
  assert.ok(has("hive-rammed", (e) => e.faction === "player")(log));
  assert.ok(player.sp <= player.spMax - HIVE.ram.damage);
});

test("three stages of the fight, a finale without drones, and a hive that dies ashore is stranded", () => {
  assert.equal(HIVE.thresholds.length + 1, HIVE.phases.length);
  const { sim } = begun();
  const log = [];
  const t = boss(sim);
  stand(sim, ...AWAY);
  for (const floor of HIVE.thresholds) {
    plan(sim, "swarm");
    log.push(...run(sim, 12, () => wasps(sim).length >= 3));
    t.sp = floor;
    log.push(...run(sim, 6, has("boss-phase-changed")));
    assert.equal(wasps(sim).length, 0, "the swarm falls with the stage");
    assert.equal(t.hive.swarm.length, 0);
    log.push(...run(sim, 6, (events, s) => s.state.duel.stage === "fight"));
  }
  assert.equal(log.filter((e) => e.type === "duel-phase-broken").length, 2);
  plan(sim, "land");
  log.push(...run(sim, 25, has("hive-landed")));
  t.sp = 0;
  log.push(...run(sim, 20));
  assert.ok(has("hive-beached", (e) => e.cause === "finale")(log));
  assert.equal(wasps(sim).length, 0);
  assert.equal(sim.state.outcome, "level-complete");
  assert.ok(earned(log, sim.state).includes("stranded"));
});

test("a frozen hive floats still and both difficulties give the same hatch signal", () => {
  const { sim } = begun();
  stand(sim, ...AWAY);
  const t = boss(sim);
  t.frozen = true;
  const [x, y] = [t.x, t.y];
  run(sim, 0.05);
  assert.ok(Math.hypot(t.x - x, t.y - y) < 0.05);
  const warn = (difficulty) => {
    const other = begun({ difficulty }).sim;
    stand(other, ...AWAY);
    plan(other, "swarm");
    return find(run(other, 4, has("duel-commitment-started")), "duel-commitment-started").duration;
  };
  assert.equal(warn("easy"), warn("normal"));
});

test("each shell of the hive is announced by a glint and flies where the glint pointed", () => {
  const { sim } = begun();
  stand(sim, 7, 15);
  plan(sim, "shot");
  const log = run(sim, 8, has("shot-fired", (e) => e.owner === boss(sim).id));
  const glint = log.findLast((e) => e.type === "barrel-glint" && e.owner === boss(sim).id);
  const shot = log.findLast((e) => e.type === "shot-fired" && e.owner === boss(sim).id);
  assert.ok(shot && glint);
  assert.ok(Math.abs(shot.at - glint.at - FIRE.glint) < 0.05);
});

test("a long glint may overlap the next shell of a burst, on easy too", () => {
  for (const difficulty of ["normal", "easy"]) {
    const { sim } = begun({ difficulty });
    stand(sim, 7, 15);
    boss(sim).hive.attack = { kind: "shot", stage: "aim", t: 0, aim: HIVE.shot.aim, shots: [0, HIVE.shot.gap, 2 * HIVE.shot.gap], fired: 0, glints: 0, lock: null };
    const log = run(sim, HIVE.shot.aim + 3 * HIVE.shot.gap).filter((e) => e.owner === boss(sim).id);
    assert.equal(log.filter((e) => e.type === "shot-fired").length, 3, difficulty);
  }
});

test("the fight survives a snapshot with the swarm in the air and runs mirrored", () => {
  const { sim } = begun();
  stand(sim, 24, 12);
  plan(sim, "swarm");
  run(sim, 12, () => wasps(sim).length === 4);
  const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [MIST_LAKE_ENCOUNTER] });
  assert.equal(arenaHash(copy), arenaHash(sim));
  run(sim, 20);
  run(copy, 20);
  assert.equal(arenaHash(copy), arenaHash(sim));
  const { sim: mirrored } = begun({}, applyMutators(MIST_LAKE_ENCOUNTER, ["mirror"]));
  const [x] = lakeOf(sim.ctx).entry;
  assert.equal(lakeOf(mirrored.ctx).entry[0], -x);
  stand(mirrored, 3, 24);
  plan(mirrored, "land");
  assert.ok(has("hive-landed")(run(mirrored, 30, has("hive-landed"))));
});
