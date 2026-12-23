import assert from "node:assert/strict";
import test from "node:test";
import { validateStage } from "./ai/director.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { fireShell } from "./ballistics.mjs";
import { LANE_ARENA, LANE_STAGE } from "./fixtures/lane-stage.mjs";
import { arenaMarkers, compiledArena, createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { applyMutators } from "./mutators.mjs";
import { createStageBot } from "./sim-harness.mjs";
import { GUNS, LANES, SIM, TROOPS } from "./tuning.mjs";

const IDLE = { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false };

function start(options = {}, stage = LANE_STAGE) {
  const sim = createArenaSlice(stage, { seed: 3, lives: 9, ...options });
  sim.state.player.invincible = Infinity;
  sim.state.player.invincibleSource = null;
  return sim;
}

function run(sim, seconds, each = null) {
  const events = [];
  const steps = Math.round(seconds / SIM.dt);
  for (let k = 0; k < steps && sim.state.outcome === null; k += 1) {
    events.push(...stepArenaSlice(sim, IDLE));
    each?.(sim);
  }
  return events;
}

function base(sim, side, form, k = 0) {
  return sim.state.strongpoints.filter((s) => s.base === side && s.form === form)[k];
}

function only(sim, keep) {
  sim.state.enemies.length = 0;
  sim.state.allies.length = 0;
  sim.state.troops = sim.state.troops.filter((t) => t.order.kind === "post");
  sim.state.lanes.next = Infinity;
  keep?.(sim);
}

test("the trial stage is valid, and a lane on blocked ground or past its outpost is refused", () => {
  const arena = compiledArena(LANE_ARENA);
  assert.deepEqual(validateStage(LANE_STAGE, arena).problems, []);
  const [phase] = LANE_STAGE.phases;
  const lanes = phase.objective.lanes;
  const bent = (lane) => ({ ...LANE_STAGE, phases: [{ ...phase, objective: { ...phase.objective, lanes: [lane, lanes[1]] } }] });
  assert.ok(validateStage(bent({ ...lanes[0], outpost: [0, 0] }), arena).problems.some((p) => p.includes("blocked ground")));
  assert.ok(validateStage(bent({ ...lanes[0], outpost: [-28, 20] }), arena).problems.some((p) => p.includes("passes its outpost by")));
  assert.ok(validateStage({ ...LANE_STAGE, allies: [{ unit: "basic", at: [0, 0], order: { kind: "follow" } }] }, arena).problems.some((p) => p.includes("ally")));
});

test("each living barracks sends the same squad down its own road", () => {
  const sim = start();
  const events = run(sim, LANES.first + 0.2);
  const per = (type, lane) => events.filter((e) => e.type === type && e.lane === lane && e.role === "troop").length;
  for (const lane of [0, 1]) {
    assert.equal(per("ally-spawned", lane), 2);
    assert.equal(per("enemy-spawned", lane), 2);
  }
  assert.equal(events.filter((e) => e.type === "wave-marched").length, 1);
  assert.equal(sim.state.allies.length, 4);
  assert.ok(sim.state.allies.every((t) => t.faction === "player" && t.troop === true));
});

test("troops never crowd past the cap of their side", () => {
  const sim = start();
  let most = 0;
  run(sim, 120, ({ state }) => {
    most = Math.max(most, state.allies.length, state.enemies.filter((t) => t.troop === true).length);
  });
  assert.ok(most <= LANES.cap, `${most} troops on one side`);
});

test("standing on an outpost takes it, opens the barracks behind it and adds a vehicle to the squad", () => {
  const sim = start();
  only(sim);
  const { state } = sim;
  const [x, y] = state.objective.lanes[0].outpost;
  state.player.x = x;
  state.player.y = y;
  const barracks = base(sim, "foe", "barracks", 0);
  assert.equal(barracks.invincible, Infinity);
  const events = run(sim, LANES.outpost.seconds + 0.2);
  assert.equal(state.lanes.outposts[0].owner, "own");
  assert.equal(state.lanes.outposts[1].owner, null);
  assert.ok(events.some((e) => e.type === "outpost-changed" && e.owner === "own"));
  assert.ok(events.some((e) => e.type === "base-shield" && e.base === barracks.id && e.open));
  assert.equal(barracks.invincible, 0);
  assert.equal(base(sim, "foe", "barracks", 1).invincible, Infinity);
  assert.deepEqual(arenaMarkers(sim).outposts.map((o) => o.owner), ["own", null]);
  state.lanes.next = state.lanes.clock;
  run(sim, 0.1);
  const count = (list, lane) => state.troops.filter((t) => t.order.lane === lane && list.some((k) => k.id === t.id)).length;
  assert.equal(count(state.allies, 0), 3);
  assert.equal(count(state.enemies, 0), 2);
});

test("an outpost held by both sides at once is contested and does not move", () => {
  const sim = start();
  run(sim, LANES.first + 0.2);
  const { state } = sim;
  const [x, y] = state.objective.lanes[0].outpost;
  const foe = state.enemies[0];
  const ally = state.allies[0];
  only(sim, () => {
    state.enemies.push(foe);
    state.allies.push(ally);
  });
  run(sim, 1, () => {
    foe.x = x + 2;
    foe.y = y;
    foe.sp = foe.spMax;
    ally.x = x - 2;
    ally.y = y;
    ally.sp = ally.spMax;
  });
  assert.equal(state.lanes.outposts[0].contested, true);
  assert.equal(state.lanes.outposts[0].fill, 0);
});

test("a headquarters opens when one of its barracks falls, and its fall ends the battle", () => {
  for (const [side, outcome] of [["foe", "level-complete"], ["own", "game-over"]]) {
    const sim = start();
    only(sim);
    const hq = base(sim, side, "hq");
    assert.equal(hq.invincible, Infinity);
    base(sim, side, "barracks", 1).sp = 0;
    run(sim, 0.1);
    assert.equal(hq.invincible, 0);
    assert.equal(sim.state.outcome, null);
    hq.sp = 0;
    run(sim, 0.1);
    assert.equal(sim.state.outcome, outcome);
    assert.equal(sim.state.cause, "headquarters");
  }
});

test("a ruined barracks sends no more troops", () => {
  const sim = start();
  base(sim, "foe", "barracks", 0).sp = 0;
  const events = run(sim, LANES.first + 0.2);
  assert.equal(events.filter((e) => e.type === "enemy-spawned" && e.lane === 0).length, 0);
  assert.equal(events.filter((e) => e.type === "enemy-spawned" && e.lane === 1).length, 2);
});

test("the player's shells pass through friends without harm", () => {
  const sim = start();
  run(sim, LANES.first + 0.2);
  const { state } = sim;
  const ally = state.allies[0];
  only(sim, () => state.allies.push(ally));
  const p = state.player;
  p.x = ally.x;
  p.y = ally.y + 5;
  p.tx = 0;
  p.ty = -1;
  const events = [];
  fireShell(state.shells, p, events, { at: state.time });
  events.push(...run(sim, 1));
  assert.equal(events.filter((e) => e.type === "tank-hit" && e.target === ally.id).length, 0);
  assert.equal(ally.sp, ally.spMax);
});

test("in a lane battle a friend's shell does its share of the gun's damage and an enemy's all of it", () => {
  const sim = start();
  const guns = new Map();
  const seen = new Map();
  run(sim, 60, () => {
    for (const t of [...sim.state.allies, ...sim.state.enemies, ...sim.state.strongpoints]) guns.set(t.id, t.gun);
    for (const s of sim.state.shells.shells) if (guns.has(s.owner)) seen.set(s.id, [s.faction, s.damage / GUNS[guns.get(s.owner)].damage]);
  });
  const share = (faction) => new Set([...seen.values()].filter(([f]) => f === faction).map(([, d]) => d));
  assert.deepEqual([...share("player")], [TROOPS.friend]);
  assert.deepEqual([...share("enemy")], [1]);
});

test("a fallen friend leaves the list without score, and the director counts only its own tanks", () => {
  const sim = start();
  run(sim, LANES.first + 0.2);
  const { state } = sim;
  const { score } = state;
  const ally = state.allies[0];
  ally.sp = 0.5;
  const foe = state.enemies[0];
  foe.x = ally.x;
  foe.y = ally.y - 4;
  foe.tx = 0;
  foe.ty = 1;
  const events = [];
  fireShell(state.shells, foe, events, { at: state.time });
  events.push(...run(sim, 1));
  assert.ok(events.some((e) => e.type === "ally-destroyed" && e.ally === ally.id));
  assert.ok(!state.allies.includes(ally) && !state.troops.some((t) => t.id === ally.id));
  assert.equal(state.score, score);
  assert.ok(!events.some((e) => e.type === "enemy-spawn-blocked"));
});

test("friends given with the stage follow the player and shoot at what they meet", () => {
  const stage = { ...LANE_STAGE, id: "lane-escort", allies: [{ unit: "basic", at: [4, 28], order: { kind: "follow", side: 1 } }] };
  const sim = start({}, stage);
  const [friend] = sim.state.allies;
  assert.equal(friend.unit, "basic");
  const p = sim.state.player;
  run(sim, 6, () => {
    p.x = 0;
    p.y = 14;
  });
  assert.ok(Math.hypot(friend.x - p.x, friend.y - p.y) < 9, `the friend is ${Math.hypot(friend.x - p.x, friend.y - p.y)} m away`);
});

test("a saved lane battle goes on exactly as the one that was not saved", () => {
  const sim = start();
  const bot = createStageBot("push");
  for (let k = 0; k < 1500; k += 1) stepArenaSlice(sim, bot(sim));
  const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [LANE_STAGE] });
  assert.equal(arenaHash(copy), arenaHash(sim));
  run(sim, 10);
  run(copy, 10);
  assert.equal(arenaHash(copy), arenaHash(sim));
});

test("a mirrored stage turns its roads, bases and outposts with the arena", () => {
  const stage = applyMutators(LANE_STAGE, ["mirror"]);
  const { objective } = stage.phases[0];
  const [west] = LANE_STAGE.phases[0].objective.lanes;
  const shift = stage.arena.markers.start[0] + LANE_ARENA.markers.start[0];
  assert.ok(Math.abs(objective.lanes[0].outpost[0] - (shift - west.outpost[0])) < 1e-3);
  assert.ok(Math.abs(objective.foe.barracks[0].at[0] - (shift - LANE_STAGE.phases[0].objective.foe.barracks[0].at[0])) < 1e-3);
  const sim = start({}, stage);
  run(sim, 30);
  assert.ok(sim.state.allies.length > 0);
});

test("the front holds without the player and falls to an active one", () => {
  const play = (name, seed) => {
    const sim = start({ seed });
    const bot = createStageBot(name);
    while (sim.state.outcome === null && sim.state.time < 240) stepArenaSlice(sim, bot(sim));
    return sim.state;
  };
  const idle = [1, 2, 3].map((seed) => play("idle", seed));
  const active = [1, 2, 3].map((seed) => play("push", seed));
  assert.ok(idle.filter((s) => s.outcome === "level-complete").length === 0, "an idle player wins");
  assert.equal(active.filter((s) => s.outcome === "level-complete").length, 3);
});
