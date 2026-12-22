import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

import { arenaHudModel } from "../slice/screens.mjs";
import { createArenaSlice } from "../slice/game-slice.mjs";
import { STAGE_01_ENCOUNTER } from "../slice/arenas/stage-01.mjs";
import { STAGE_06_ENCOUNTER } from "../slice/arenas/stage-06.mjs";
import { PROVING_GROUND } from "../slice/arenas/proving-ground.mjs";
import { PROVING_STAGE } from "../slice/arenas/proving-stage.mjs";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { createStageBot } from "../slice/sim-harness.mjs";
import { applyMutators } from "../slice/mutators.mjs";
import { SIM } from "../slice/tuning.mjs";
import { CARDS } from "../slice/upgrades.mjs";
import { compileArena } from "../slice/arena/compile.mjs";
import { COURTYARD_LOOK } from "./arena/courtyard.mjs";
import { ARENA_FLOW, createArenaFlow } from "./arena/flow.mjs";
import { buildWorldLayers, createWorldMeshes } from "./arena/world-mesh.mjs";
import { arenaIntroModel, arenaResultsModel, buildModel } from "./arena/screens.mjs";
import { cameraBasis, createArenaSession, hudInput, offeredCards, screenToGround, worldToScreen } from "./arena/session.mjs";
import { ARENA_HINT_IDS, ARENA_HINT_TIMING, ARENA_HINTS, anchorTank, createArenaTeaching, createHintLayer, hintText } from "./arena/teaching.mjs";
import { createArenaRecords } from "./arena/records.mjs";

const VIEWPORT = { w: 1280, h: 720 };
const RECT = { x: 24, y: 64, w: 1232, h: 632 };

function runUntil(session, bot, done, limit = 300 / SIM.dt) {
  const log = [];
  for (let k = 0; k < limit && !done(session.sim, log); k += 1) log.push(...session.step(bot(session.sim)));
  return log;
}

test("the flow runs intro → play → pick → play → complete and pauses only while running", () => {
  const flow = createArenaFlow();
  assert.equal(flow.screen, "intro");
  assert.equal(flow.running(), false);
  assert.equal(flow.togglePause(), false);
  flow.update(ARENA_FLOW.introSeconds + 0.01);
  assert.equal(flow.screen, "play");
  assert.equal(flow.running(), true);
  flow.update(0.1, { offer: true });
  assert.equal(flow.screen, "pick");
  assert.equal(flow.togglePause(), true);
  assert.equal(flow.screen, "paused");
  assert.equal(flow.running(), false);
  flow.update(5, { offer: true, outcome: "level-complete" });
  assert.equal(flow.screen, "paused");
  assert.equal(flow.togglePause(), true);
  assert.equal(flow.screen, "pick");
  flow.update(0.1, { offer: false });
  assert.equal(flow.screen, "play");
  flow.update(ARENA_FLOW.endSeconds / 2, { outcome: "level-complete" });
  assert.equal(flow.screen, "play");
  flow.update(ARENA_FLOW.endSeconds, { outcome: "level-complete" });
  assert.equal(flow.screen, "complete");
  assert.equal(flow.running(), false);
  flow.restart();
  assert.equal(flow.screen, "intro");
  assert.equal(flow.skip(), true);
  flow.update(ARENA_FLOW.endSeconds + 0.1, { outcome: "game-over" });
  assert.equal(flow.screen, "over");
});

test("the flow restores a checkpoint screen without carrying an old ending", () => {
  const flow = createArenaFlow();
  assert.equal(flow.restore("complete"), false);
  assert.equal(flow.screen, "intro");
  assert.equal(flow.restore("pick"), true);
  assert.equal(flow.screen, "pick");
  assert.equal(flow.running(), true);
  assert.equal(flow.togglePause(), true);
  assert.equal(flow.screen, "paused");
  assert.equal(flow.restore("paused", { resumeTo: "pick" }), true);
  assert.equal(flow.screen, "paused");
  assert.equal(flow.togglePause(), true);
  assert.equal(flow.screen, "pick");
  flow.update(ARENA_FLOW.endSeconds / 2, { outcome: "game-over" });
  assert.ok(flow.snapshot().ending);
  assert.equal(flow.restore("play"), true);
  assert.equal(flow.snapshot().ending, null);
  assert.equal(flow.screen, "play");
});


test("the flow stops at a chapter card or a scene before the intro and after the results, never in a fight", () => {
  const flow = createArenaFlow({ introSeconds: Infinity });
  assert.equal(flow.interlude("chapter"), true);
  assert.equal(flow.screen, "chapter");
  assert.equal(flow.running(), false);
  flow.update(ARENA_FLOW.chapterSeconds, { outcome: "level-complete", offer: true });
  assert.equal(flow.screen, "chapter");
  assert.equal(flow.clock, ARENA_FLOW.chapterSeconds);
  assert.equal(flow.togglePause(), false);
  assert.equal(flow.interlude("scene"), true);
  flow.restart();
  assert.equal(flow.screen, "intro");
  assert.equal(flow.interlude("over"), false);
  flow.skip();
  assert.equal(flow.interlude("scene"), false, "a fight is not interrupted");
  flow.togglePause();
  assert.equal(flow.interlude("scene"), false);
  flow.togglePause();
  flow.update(ARENA_FLOW.endSeconds, { outcome: "level-complete" });
  assert.equal(flow.screen, "complete");
  assert.equal(flow.interlude("scene"), true);
});

test("a restored session accepts an equal mutator stage built independently", () => {
  const ids = ["elite", "ironRain"];
  const savedStage = applyMutators(STAGE_01_ENCOUNTER, ids);
  const pageStage = applyMutators(STAGE_01_ENCOUNTER, ids);
  const restored = createArenaSession(savedStage, { seed: 4 }).sim;
  assert.doesNotThrow(() => createArenaSession(pageStage, { sim: restored }));
  assert.throws(() => createArenaSession(STAGE_01_ENCOUNTER, { sim: restored }), /another stage/);
  assert.throws(() => createArenaSession(applyMutators(STAGE_01_ENCOUNTER, ["elite"]), { sim: restored }), /another stage/);
});

test("the projection maps the ground to the screen and back", () => {
  const basis = cameraBasis({ position: { x: 2, y: 24, z: 18 }, target: { x: 2, y: 0, z: 3 }, fov: 36, aspect: VIEWPORT.w / VIEWPORT.h });
  const centre = worldToScreen(basis, 2, 3, 0, VIEWPORT);
  assert.ok(Math.abs(centre.x - VIEWPORT.w / 2) < 1e-6);
  assert.ok(Math.abs(centre.y - VIEWPORT.h / 2) < 1e-6);
  for (const [x, y] of [[0, 0], [8, -4], [-6, 9]]) {
    const s = worldToScreen(basis, x, y, 0, VIEWPORT);
    const back = screenToGround(basis, s.x, s.y, VIEWPORT, 0);
    assert.ok(Math.abs(back.x - x) < 1e-6 && Math.abs(back.y - y) < 1e-6, `${x},${y} → ${back.x},${back.y}`);
  }
  const left = worldToScreen(basis, -4, 3, 0, VIEWPORT);
  assert.ok(left.x < centre.x, "west is left on a north-up camera");
  const north = worldToScreen(basis, 2, -4, 0, VIEWPORT);
  assert.ok(north.y < centre.y, "north is up on screen");
});

test("the session feeds the arena HUD model in every phase of a played stage", () => {
  const session = createArenaSession(PROVING_STAGE, { seed: 3 });
  assert.ok(session.opening.some((e) => e.type === "phase-changed"));
  const basis = cameraBasis({ position: { x: 0, y: 30, z: 18 }, target: { x: 0, y: 0, z: 0 }, fov: 36, aspect: VIEWPORT.w / VIEWPORT.h });
  const project = (x, y) => worldToScreen(basis, x, y, 0, VIEWPORT);
  const bot = createStageBot("hunter");
  const seen = new Set();
  let offered = null;
  runUntil(session, bot, (sim, log) => {
    const model = arenaHudModel(hudInput(sim, { stageLabel: "第二关", level: 2 }), { project, protectedRect: RECT, viewport: VIEWPORT });
    seen.add(`${model.objective.kind}:${model.objective.phaseLabel}`);
    assert.ok(model.band.structure.pips.length > 0);
    if (sim.state.upgrades.drop?.phase === "offer") offered = offeredCards(sim.state.upgrades.drop);
    return sim.state.outcome !== null;
  });
  assert.ok(seen.has("defend:阶段 1/2"), [...seen].join(", "));
  assert.ok(seen.has("hunt:阶段 2/2"), [...seen].join(", "));
  assert.equal(offered?.length, 3);
});

test("a hidden ghost is dropped from poses and the HUD entities", () => {
  const huntOnly = { ...STAGE_06_ENCOUNTER, phases: [STAGE_06_ENCOUNTER.phases[1]] };
  const session = createArenaSession(huntOnly, { seed: 1 });
  const { state } = session.sim;
  state.player.invincible = Infinity;
  runUntil(session, createStageBot("hunter"), (sim) => sim.state.enemies.some((t) => t.ghost === true), 5 / SIM.dt);
  const ghost = state.enemies.find((t) => t.ghost === true);
  assert.ok(ghost, "the ghost spawns in the hunt phase");
  const canopy = session.sim.ctx.compiled.cover.find((c) => c.kind === "canopy");
  [ghost.x, ghost.y] = canopy.shape.circle;
  ghost.revealUntil = -Infinity;
  session.step({});
  assert.equal(ghost.hidden, true, "under canopy with no reveal pending the ghost is hidden");
  assert.ok(!session.poses().some((p) => p.id === ghost.id), "hidden ghost has no pose");
  const model = hudInput(session.sim, { stageLabel: "第六关", level: 6 });
  assert.ok(!model.entities.some((e) => e.x === ghost.x && e.y === ghost.y), "hidden ghost has no HUD entity");
});

test("poses while the player is down leave the enemy roster untouched", () => {
  const session = createArenaSession(STAGE_06_ENCOUNTER, { seed: 1 });
  const { state } = session.sim;
  session.step({});
  assert.ok(state.convoy, "the escort phase spawned its convoy");
  state.alive = false;
  const before = state.enemies.length;
  const poses = session.poses();
  assert.equal(state.enemies.length, before);
  assert.ok(poses.some((p) => p.id === state.convoy.id), "the convoy still poses");
  session.poses();
  assert.equal(state.enemies.length, before);
});

test("stage 1 has an intro card with both objectives and a roster", () => {
  const model = arenaIntroModel(STAGE_01_ENCOUNTER, { title: "第一关 · 集市广场" });
  assert.deepEqual(model.goals.map((g) => g.kind), ["defend", "hunt"]);
  assert.ok(model.roster.some((u) => u.kind === "armor"));
  for (const unit of model.roster) assert.equal(typeof unit.icon, "string");
});

test("a cleared stage 1 gives a results model with stars and the tally", () => {
  const session = createArenaSession(STAGE_01_ENCOUNTER, { seed: 2 });
  session.sim.state.player.invincible = Infinity;
  session.sim.state.player.invincibleSource = null;
  runUntil(session, createStageBot("hunter"), (sim) => sim.state.outcome !== null);
  const { state } = session.sim;
  if (state.outcome !== "level-complete") return;
  const model = arenaResultsModel(state);
  assert.ok(model.stars >= 1);
  assert.equal(model.total, state.score);
  assert.ok(model.rows.length >= 1);
});

test("the intro and the results list the build one chip a card, with its level", () => {
  const build = ["mines", "ap-core", "mines", "wide-tracks"];
  assert.deepEqual(buildModel(build).map((c) => [c.id, c.family, c.level, c.max]), [
    ["ap-core", "firepower", 1, 2],
    ["wide-tracks", "mobility", 1, 1],
    ["mines", "battlefield", 2, 3],
  ]);
  const session = createArenaSession(STAGE_01_ENCOUNTER, { seed: 2, build });
  assert.deepEqual(arenaIntroModel(STAGE_01_ENCOUNTER, { title: "", build: session.sim.state.upgrades.picked }).build, buildModel(build));
  assert.deepEqual(arenaIntroModel(STAGE_01_ENCOUNTER, { title: "" }).build, []);
});

test("each teaching beat shows once: driving, aiming, the back-step and armour facing", () => {
  const teaching = createArenaTeaching();
  const state = {
    alive: true,
    player: { id: 0, x: 0, y: 0, fx: 0, fy: -1 },
    playerFc: { target: null },
    enemies: [],
  };
  const shown = [];
  const run = (dt, events = []) => {
    const out = teaching.update(dt, { state, events });
    shown.push(...out.show.map((s) => s.id));
    return out;
  };
  run(0.1);
  assert.deepEqual(shown, []);
  run(1);
  assert.deepEqual(shown, ["drive"]);
  state.player.y = -5;
  const moved = run(0.1);
  assert.deepEqual(moved.hide, ["drive"]);
  state.enemies = [{ id: 4, x: 0, y: -12 }];
  run(0.1);
  assert.ok(shown.includes("aim"));
  const droned = run(0.1, [{ type: "shot-fired", owner: 0, kind: "drone" }]);
  assert.ok(!droned.hide.includes("aim"), "the drone firing on its own does not teach the big cannon");
  const fired = run(0.1, [{ type: "shot-fired", owner: 0, kind: "big" }]);
  assert.ok(fired.hide.includes("aim"));
  run(0.1, [{ type: "tank-hit", target: 0 }]);
  assert.ok(shown.includes("backstep"));
  run(0.1, [{ type: "armour-hit", target: 4, owner: 0, multiplier: 0, ricochet: true }]);
  assert.ok(shown.includes("armour"));
  for (let k = 0; k < 40; k += 1) run(0.5, [{ type: "tank-hit", target: 0 }, { type: "armour-hit", target: 4, owner: 0, multiplier: 0, ricochet: true }]);
  assert.deepEqual([...shown].sort(), ["aim", "armour", "backstep", "drive"]);
  teaching.reset();
  run(2);
  assert.equal(shown.length, 4);
  for (const id of ARENA_HINT_IDS) {
    assert.ok(hintText(id, "touch").length > 0 && hintText(id, "fine").length > 0);
    assert.ok(ARENA_HINTS[id].art);
  }
});

test("the armour beat also opens for a Heavy that is never hit on its front", () => {
  const teaching = createArenaTeaching();
  const state = { alive: true, player: { id: 0, x: 0, y: 0, fx: 0, fy: -1 }, playerFc: { target: null }, enemies: [{ id: 9, x: 20, y: 0 }] };
  const ids = [];
  ids.push(...teaching.update(0.1, { state, events: [{ type: "enemy-spawned", enemy: 9, marked: true }] }).show.map((s) => s.id));
  for (let k = 0; k < 30; k += 1) ids.push(...teaching.update(0.5, { state, events: [] }).show.map((s) => s.id));
  assert.ok(ids.includes("armour"));
});

test("a hint anchors to a strongpoint as well as to a tank, and the armour hint names no stage's prop", () => {
  const sim = createArenaSlice(ARENA_REGISTRY.find((entry) => entry.number === 3).stage, { seed: 1 });
  const { state } = sim;
  const bunker = state.strongpoints[0];
  assert.equal(anchorTank(state, bunker.id), bunker);
  assert.equal(anchorTank(state, state.player.id), state.player);
  assert.equal(anchorTank(state, 999), null);
  for (const device of ["touch", "fine"]) assert.doesNotMatch(hintText("armour", device), /钟楼/);
});

const TEACHING_ARENA = Object.freeze({
  props: Object.freeze([
    { id: 0, kind: "barrel", at: [1, 0] },
    { id: 1, kind: "ammo-dump", at: [2, 0] },
    { id: 2, kind: "topple", at: [3, 0] },
    { id: 3, kind: "barrier", path: { polyline: [[4, 0], [5, 0]] }, at: null },
    { id: 4, kind: "sluice", at: [6, 0] },
    { id: 5, kind: "bridge", from: [7, 0], to: [8, 0], deck: [[7, -1], [8, -1], [8, 1], [7, 1]] },
    { id: 6, kind: "emplacement", at: [9, 0] },
    { id: 7, kind: "pipeline", path: { polyline: [[10, 0], [12, 0]] }, sections: [{ a: [10, 0], b: [11, 0] }, { a: [11, 0], b: [12, 0] }] },
    { id: 8, kind: "turntable", at: [13, 0], post: [13, 2] },
    { id: 9, kind: "crucible", at: [14, 0], path: { polyline: [[14, -1], [14, 1]] } },
    { id: 10, kind: "tide", at: [15, 0] },
    { id: 11, kind: "collapse", at: [16, 0], path: { polyline: [[16, 0], [17, 0]] } },
  ]),
  cover: Object.freeze([
    { id: 0, kind: "awning", shape: { circle: [20, 0, 2] } },
    { id: 1, kind: "canopy", shape: { circle: [24, 0, 2] } },
    { id: 2, kind: "fog", shape: { polygon: [[30, -1], [32, -1], [32, 1], [30, 1]] } },
  ]),
  chunks: Object.freeze([{ id: 0, a: [22, 0], b: [23, 0] }]),
});

function teachingState(patch = {}) {
  return {
    alive: true,
    player: { id: 0, x: 0, y: 0, fx: 0, fy: -1, sp: 10 },
    playerFc: { target: null },
    enemies: [{ id: 7, x: 40, y: 40, hidden: true }, { id: 8, x: 40, y: 44, hidden: true }],
    world: { storm: undefined, props: [], cover: [], chunks: [] },
    ...patch,
  };
}

function shownIds(teaching, state, events = [], extra = {}) {
  return teaching.update(0.016, { state, events, arena: TEACHING_ARENA, ...extra }).show.map((s) => s.id);
}

test("each new unit callout fires once on its first spawn and never for a boss", () => {
  for (const unit of ["basic", "fast", "power", "mortar", "rail", "armor", "bulwark", "sapper", "aegis", "ram", "mender"]) {
    const teaching = createArenaTeaching();
    const state = teachingState();
    const events = [{ type: "enemy-spawned", enemy: 7, unit, variant: unit, marked: false }];
    assert.deepEqual(shownIds(teaching, state, events), [`unit-${unit}`], unit);
    assert.deepEqual(shownIds(teaching, state, events), [], `${unit} repeats`);
  }
  const boss = createArenaTeaching();
  const state = teachingState();
  const events = [{ type: "enemy-spawned", enemy: 9, unit: "warden", variant: "boss", marked: true }];
  assert.deepEqual(shownIds(boss, state, events), []);
});

test("each toy and mechanic callout fires once when its prop first acts", () => {
  const cases = [
    ["barrel", "toy-barrel"], ["ammo-dump", "toy-ammo"], ["topple", "toy-topple"],
    ["barrier", "toy-gate"], ["sluice", "toy-sluice"], ["bridge", "toy-bridge"],
    ["emplacement", "toy-gun"], ["pipeline", "mech-pipeline"], ["turntable", "mech-turntable"],
    ["crucible", "mech-crucible"], ["tide", "mech-tide"], ["collapse", "mech-collapse"],
  ];
  for (const [kind, id] of cases) {
    for (const type of ["prop-triggered", "prop-settled"]) {
      const teaching = createArenaTeaching();
      const state = teachingState();
      const events = [{ type, prop: 0, kind, state: "x", x: 1, y: 1 }];
      assert.deepEqual(shownIds(teaching, state, events), [id], `${type} ${kind}`);
      assert.deepEqual(shownIds(teaching, state, events), [], `${type} ${kind} repeats`);
    }
  }
});

test("a prop event without coordinates anchors on the prop's own points", () => {
  const teaching = createArenaTeaching();
  const state = teachingState();
  const events = [{ type: "prop-triggered", prop: 3, kind: "barrier", state: "open", trigger: "timer" }];
  const out = teaching.update(0.016, { state, events, arena: TEACHING_ARENA }).show;
  assert.deepEqual(out.map((s) => s.id), ["toy-gate"]);
  assert.deepEqual(out[0].anchor, { kind: "world", id: "prop:3", x: 4, y: 0 });
});

test("the first turret explains itself once, on the turret", () => {
  const teaching = createArenaTeaching();
  const turret = { id: 12, x: 3, y: 1, sp: 12 };
  const state = teachingState({ allies: [turret] });
  const events = [{ type: "turret-placed", turret: 12, x: 3, y: 1 }];
  const out = teaching.update(0.016, { state, events }).show;
  assert.deepEqual(out.map((s) => [s.id, s.anchor.id]), [["support-turret", 12]]);
  assert.equal(anchorTank(state, 12), turret);
  assert.deepEqual(shownIds(teaching, state, events), []);
});

test("an emplacement shot callout fires once", () => {
  const teaching = createArenaTeaching();
  const state = teachingState();
  const events = [{ type: "shot-fired", owner: "prop:6", x: 9, y: 0 }];
  assert.deepEqual(shownIds(teaching, state, events), ["toy-gun"]);
  assert.deepEqual(shownIds(teaching, state, events), []);
});

test("awning, masonry and concealment callouts fire once on their events", () => {
  const cases = [
    [{ type: "cover-triggered", cover: 0, kind: "awning", state: "burning", x: 20, y: 0 }, "mech-awning"],
    [{ type: "cover-settled", cover: 0, kind: "awning", state: "burned", x: 20, y: 0 }, "mech-awning"],
    [{ type: "chunk-cracked", chunk: 0, state: "cracked", x: 22.5, y: 0 }, "toy-masonry"],
    [{ type: "chunk-collapsed", chunk: 0, state: "rubble", x: 22.5, y: 0 }, "toy-masonry"],
    [{ type: "chunk-cleared", chunk: 0, state: "cleared", x: 22.5, y: 0 }, "toy-masonry"],
    [{ type: "ghost-hidden", enemy: 7, x: 1, y: 1 }, "mech-conceal"],
  ];
  for (const [event, id] of cases) {
    const teaching = createArenaTeaching();
    const state = teachingState();
    assert.deepEqual(shownIds(teaching, state, [event]), [id], event.type);
    assert.deepEqual(shownIds(teaching, state, [event]), [], `${event.type} repeats`);
  }
});

test("storm, current and cover callouts fire once while the thing is with the player", () => {
  const player = { id: 0, x: 0, y: 0, fx: 0, fy: -1, sp: 10 };
  const cases = [
    ["mech-sandstorm", teachingState({ player: { ...player, x: 2 } }), { currents: [] }, { storm: { ux: 1, uy: 0, lo: -1, hi: 5 }, props: [], cover: [], chunks: [] }],
    ["mech-current", teachingState({ player: { ...player, y: 3 } }), { currents: [{ depth: "ford", shape: { circle: [0, 3, 2] }, flow: [1, 0] }] }, undefined],
    ["mech-conceal", teachingState({ player: { ...player, x: 24 } }), null, undefined],
    ["mech-awning", teachingState({ player: { ...player, x: 20 } }), null, undefined],
  ];
  for (const [id, state, world, worldState] of cases) {
    const teaching = createArenaTeaching();
    const s = worldState === undefined ? state : { ...state, world: worldState };
    assert.deepEqual(shownIds(teaching, s, [], { world }), [id], id);
    assert.deepEqual(shownIds(teaching, s, [], { world }), [], `${id} repeats`);
  }
});

test("callouts on screen take turns, one world hint at a time, and a spent prop stays quiet", () => {
  const teaching = createArenaTeaching();
  const state = teachingState({
    world: { storm: undefined, props: [{ id: 0, kind: "barrel", state: "spent" }], cover: [], chunks: [] },
  });
  const shown = [];
  for (let k = 0; k < 160; k += 1) {
    const out = teaching.update(0.5, { state, events: [], arena: TEACHING_ARENA, world: null, onScreen: () => true });
    shown.push(...out.show.map((s) => s.id));
    const live = teaching.active().map((entry) => entry.id);
    assert.ok(live.length <= ARENA_HINT_TIMING.limit, live.join());
    assert.ok(live.filter((id) => id.startsWith("toy-") || id.startsWith("mech-")).length <= ARENA_HINT_TIMING.fieldLimit, live.join());
  }
  assert.deepEqual(shown.filter((id) => id !== "drive" && id !== "backstep").sort(), [
    "mech-awning", "mech-collapse", "mech-conceal", "mech-crucible", "mech-pipeline",
    "mech-tide", "mech-turntable", "toy-ammo", "toy-bridge", "toy-gate", "toy-gun",
    "toy-masonry", "toy-sluice", "toy-topple",
  ]);
});

test("a queued unit hint waits for a free slot and lapses unseen when that tank dies first", () => {
  const seen = new Set();
  const records = { seen: (id) => seen.has(id), markSeen: (id) => seen.add(id) };
  const spawn = (enemy, unit) => ({ type: "enemy-spawned", enemy, unit, variant: unit, marked: false });
  const teaching = createArenaTeaching({ records });
  const state = teachingState();
  assert.deepEqual(shownIds(teaching, state, [spawn(7, "basic"), spawn(8, "power")]), ["unit-basic"]);
  assert.deepEqual(teaching.waiting(), ["unit-power"]);
  assert.equal(seen.has("unit-power"), false);
  const later = [];
  for (let k = 0; k < 10; k += 1) later.push(...teaching.update(0.5, { state, events: [] }).show.map((s) => s.id));
  assert.ok(later.includes("unit-power"));

  const fallen = createArenaTeaching();
  shownIds(fallen, state, [spawn(7, "basic"), spawn(8, "power")]);
  const gone = teachingState({ enemies: [state.enemies[0]] });
  for (let k = 0; k < 20; k += 1) assert.ok(!fallen.update(0.5, { state: gone, events: [] }).show.some((s) => s.id === "unit-power"));
  assert.ok(!fallen.seen().includes("unit-power"));
});

test("a control the player already used is not taught from the queue", () => {
  const teaching = createArenaTeaching();
  const state = teachingState({ enemies: [{ id: 7, x: 0, y: -12, sp: 2 }] });
  const events = [{ type: "tank-hit", target: 0 }, { type: "armour-hit", target: 7, owner: 0, multiplier: 0, ricochet: true }];
  const first = teaching.update(0.7, { state, events });
  assert.deepEqual(first.show.map((s) => s.id), ["drive", "aim"]);
  assert.deepEqual(teaching.waiting().sort(), ["armour", "backstep"]);
});

test("a callout marked in the records stays seen for the player", () => {
  const seen = new Set(["unit-fast"]);
  const records = {
    seen: (id) => seen.has(id),
    markSeen: (id) => {
      seen.add(id);
      return true;
    },
  };
  const pre = createArenaTeaching({ records });
  const state = teachingState();
  const fast = [{ type: "enemy-spawned", enemy: 7, unit: "fast", variant: "fast", marked: false }];
  assert.deepEqual(shownIds(pre, state, fast), []);
  const fresh = createArenaTeaching({ records });
  const sapper = [{ type: "enemy-spawned", enemy: 8, unit: "sapper", variant: "sapper", marked: false }];
  assert.deepEqual(shownIds(fresh, state, sapper), ["unit-sapper"]);
  const again = createArenaTeaching({ records });
  assert.deepEqual(shownIds(again, state, [{ type: "enemy-spawned", enemy: 9, unit: "sapper", variant: "sapper", marked: false }]), []);
});

test("arena records persist seen flags", () => {
  const store = new Map();
  const storage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
  };
  const first = createArenaRecords({ storage });
  assert.equal(first.seen("unit-sapper"), false);
  assert.equal(first.markSeen("unit-sapper"), true);
  assert.equal(first.markSeen("unit-sapper"), false);
  assert.equal(first.markSeen(""), false);
  const second = createArenaRecords({ storage });
  assert.equal(second.seen("unit-sapper"), true);
  assert.equal(second.seen("unit-fast"), false);
});

test("a Gauntlet stage neither writes nor offers the single-stage checkpoint", () => {
  const game = readFileSync(new URL("./arena/game.mjs", import.meta.url), "utf8");
  assert.match(game, /enabled: chosen\.number !== null && gauntlet === null && autosaveEnabled\(\)/);
  const docs = readFileSync(new URL("../docs/save-format.md", import.meta.url), "utf8");
  assert.match(docs, /version-2 checkpoint is neither written nor offered there/);
});

test("the arena page reaches browser storage only through its records and checkpoint modules, which write only their current keys", () => {
  const files = readdirSync(new URL("./arena/", import.meta.url)).filter((f) => f.endsWith(".mjs"));
  assert.ok(files.includes("records.mjs"));
  assert.ok(files.includes("checkpoint.mjs"));
  const storageModules = new Set(["records.mjs", "checkpoint.mjs"]);
  for (const file of files) {
    const text = readFileSync(new URL(`./arena/${file}`, import.meta.url), "utf8");
    assert.ok(!/\.\.\/(records|continue-flow)\.mjs/.test(text), `${file} imports a v9 save module`);
    if (file !== "checkpoint.mjs") assert.ok(!/\.\.\/checkpoint\.mjs/.test(text), `${file} imports the v9 checkpoint writer`);
    if (file !== "checkpoint.mjs") assert.ok(!/3dbattlecity:checkpoint:v1/.test(text), `${file} names the v9 checkpoint key`);
    if (storageModules.has(file)) continue;
    assert.ok(!/localStorage|sessionStorage|indexedDB/.test(text), `${file} touches browser storage`);
    assert.ok(!/3dbattlecity:/.test(text), `${file} names a storage key`);
  }
  const records = readFileSync(new URL("./arena/records.mjs", import.meta.url), "utf8");
  assert.deepEqual([...records.matchAll(/"(3dbattlecity:[^"]+)"/g)].map((m) => m[1]).sort(), ["3dbattlecity:gauntlet:run", "3dbattlecity:quality:session", "3dbattlecity:records:v1", "3dbattlecity:records:v2", "3dbattlecity:records:v3"]);
  assert.deepEqual([...records.matchAll(/setItem\(([^,]+),/g)].map((m) => m[1]).sort(), ["ARENA_RECORDS.key", "ARENA_RECORDS.qualityKey", "ARENA_RECORDS.runKey"]);
  const checkpoint = readFileSync(new URL("./arena/checkpoint.mjs", import.meta.url), "utf8");
  assert.deepEqual([...checkpoint.matchAll(/"(3dbattlecity:[^"]+)"/g)].map((m) => m[1]).sort(), ["3dbattlecity:checkpoint:v1", "3dbattlecity:checkpoint:v2"]);
  const page = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(page, /\.\/arena\/game\.mjs/);
});

test("the arena page and every module it loads resolve by relative URL", () => {
  const page = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const urls = [...page.matchAll(/(?:href|src)="([^"]+)"/g), ...page.matchAll(/":\s*"([^"]+\.js)"/g)].map((m) => m[1]);
  assert.ok(urls.length >= 10);
  for (const url of urls) assert.ok(url.startsWith("./"), `${url} is not relative`);
  const seen = new Set();
  const visit = (url) => {
    if (seen.has(url.href)) return;
    seen.add(url.href);
    const text = readFileSync(url, "utf8");
    for (const m of text.matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/g)) {
      assert.ok(!m[1].startsWith("/"), `${url.pathname} imports ${m[1]}`);
      if (m[1].startsWith(".")) visit(new URL(m[1], url));
    }
  };
  visit(new URL("./arena/game.mjs", import.meta.url));
  assert.ok(seen.size > 20);
});

test("the courtyard look dresses stage 1 inside the existing world layers", () => {
  const arena = compileArena(STAGE_01_ENCOUNTER.arena);
  const plain = buildWorldLayers(arena);
  const dressed = buildWorldLayers(arena, { look: "courtyard" });
  assert.deepEqual([...dressed.keys()].sort(), [...new Set([...plain.keys(), "backdrop", "decor", "ground"])].sort());
  for (const key of ["ground", "decor", "backdrop"]) assert.ok(dressed.get(key).vertexCount > plain.get(key).vertexCount, key);
  assert.equal(createWorldMeshes(arena, { look: "courtyard" }).length, createWorldMeshes(arena).length);
  const g = dressed.get("ground").arrays().colors;
  assert.ok(Math.abs(g[0] - COURTYARD_LOOK.ground[0]) < 1e-6);
});

test("the courtyard look skins the proving terrace without adding a mesh", () => {
  const arena = compileArena(PROVING_GROUND);
  const plain = buildWorldLayers(arena);
  const dressed = buildWorldLayers(arena, { look: "courtyard" });
  for (const key of ["ground", "cliffs", "decor"]) assert.ok(dressed.get(key).vertexCount > plain.get(key).vertexCount, key);
  assert.equal(createWorldMeshes(arena, { look: "courtyard" }).length, createWorldMeshes(arena).length);
  assert.deepEqual([...dressed.keys()].sort(), [...plain.keys()].sort());
});

test("the page owns its keys and hint chips, and every card reads in Chinese", () => {
  const game = readFileSync(new URL("./arena/game.mjs", import.meta.url), "utf8");
  assert.match(game, /engine\.set_keyboard_input_enabled\(false\)/);
  const css = readFileSync(new URL("./arena/game.css", import.meta.url), "utf8");
  assert.match(css, /#teaching \.teaching-hint\[hidden\]\s*\{\s*display: none;/);
  for (const card of CARDS) assert.match(card.desc, /[\u4e00-\u9fff]/, `${card.id} has a Chinese description`);
});

test("each registered stage plays the music track its entry names", () => {
  const game = readFileSync(new URL("./arena/game.mjs", import.meta.url), "utf8");
  assert.match(game, /bgm\.setStage\(chosen\.track\)/);
  const tracks = readdirSync(new URL("./audio/bgm/", import.meta.url));
  for (const entry of ARENA_REGISTRY) assert.ok(tracks.includes(`stage-${String(entry.track).padStart(2, "0")}.mp3`), `${entry.stage.id} has its track`);
});

test("the sound warm-up starts at boot and its frames stay out of the quality monitor", () => {
  const game = readFileSync(new URL("./arena/game.mjs", import.meta.url), "utf8");
  const prepared = game.indexOf("audio.prepare()");
  assert.ok(prepared > 0 && prepared < game.indexOf("await engine.default()"));
  assert.match(game, /!audio\.warming\(\) && quality\.update\(frameMs\)/);
});

test("the page resolves its tier before the renderer starts, sizes the canvas from it and takes the direct draw route", () => {
  const game = readFileSync(new URL("./arena/game.mjs", import.meta.url), "utf8");
  const created = game.indexOf("const quality = createQuality({ search: window.location.search, setting: records.quality(), device: readDevice(window), memory: records.qualityMemory })");
  assert.ok(created > 0 && created < game.indexOf("await engine.default()"));
  assert.match(game, /const shadowMapSize = Math\.min\([^;]+quality\.preset\.shadowMapSize,\s*\);/);
  const routed = game.indexOf("requestDrawRoute(engine)");
  assert.ok(routed > game.indexOf("await renderer.init()") && routed < game.indexOf("new App({ renderer })"));
  assert.match(game, /renderSize\(\{ cssWidth, cssHeight, devicePixelRatio: window\.devicePixelRatio \|\| 1 \}, quality\.preset, quality\.pixelScale, quality\.handheld\)/);
  assert.ok(!/maxRenderPixels|maxPixelRatio/.test(game));
  assert.match(game, /dofAt && quality\.preset\.dof/);
  assert.match(game, /quality\.update\(frameMs\)\) applyQuality\("quality-step"\)/);
  assert.match(game, /const kept = records\.setQuality\(key\);\s*if \(quality\.choose\(kept\)\) applyQuality\("quality-choice"\)/);
  assert.match(game, /quality: \{ value: quality\.setting, onChange: \(key\) => chooseQuality\(key\) \}/);
  const screens = readFileSync(new URL("./arena/screens.mjs", import.meta.url), "utf8");
  assert.match(screens, /createQualityControl\(document, \{ value: quality\.value, onChange: quality\.onChange \}\)/);
  const applied = game.slice(game.indexOf("function applyQuality(reason)"), game.indexOf("function chooseQuality(key)"));
  for (const call of ["applyStageTheme(engine, theme, quality.preset)", "installLook(theme.look)", "lightPool.setQuality(quality.preset)", "applyViewport()"]) assert.ok(applied.includes(call), call);
});

test("the page installs the look through the safe fallback and turns GPU failures into a visible message", () => {
  const game = readFileSync(new URL("./arena/game.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(game, /applyLook\(/);
  assert.match(game, /applyLookSafe\(engine, lookBroken \? \{ \.\.\.quality\.preset, look: false \} : quality\.preset, overrides\)/);
  const watched = game.indexOf("watchGpuDevices(window,");
  assert.ok(watched > 0 && watched < game.indexOf("await renderer.init()"));
  assert.match(game, /if \(!lookBroken\) dropLook\(/);
  assert.match(game, /failRender\(`WebGPU \$\{event\.kind\} error: \$\{event\.message\}`\)/);
  assert.match(game, /event\.reason !== "destroyed"/);
  assert.match(game, /const surface = engine\.get_surface_error\?\.\(\);\s*if \(surface\) failRender\(surface\);/);
  assert.match(game, /if \(ready\?\.ok === false\) dropLook\(/);
  const fallBack = game.slice(game.indexOf("const fallBack = () => {"), game.indexOf("let renderFailure"));
  assert.match(fallBack, /if \(!quality\.fallback\(\)\) return false;\s*staleQuality = !live;\s*if \(live\) applyQuality\("quality-fallback"\);/);
  const dropped = game.slice(game.indexOf("const dropLook = (reason) => {"), game.indexOf("watchGpuDevices(window,"));
  assert.match(dropped, /if \(!fallBack\(\) && lookPass\?\.look\) lookPass = installLook\(theme\.look\);/);
  assert.match(game, /note\("look-fallback", \{ reason: "composer", \.\.\.result\.fallback \}\);\s*fallBack\(\);/);
  assert.match(game, /live = true;\s*if \(staleQuality\) applyQuality\("quality-fallback"\);\s*lighting = applyStageTheme/);
  assert.match(game, /quality\.preset\.look && !lookBroken/);
  assert.match(game, /showBootError\(bootErrorText\(err, readBootEnvironment\(window\)\)\)/);
  const css = readFileSync(new URL("./arena/game.css", import.meta.url), "utf8");
  assert.match(css, /#boot-error \{[^}]*position: fixed;[^}]*z-index: 100;[^}]*white-space: pre-wrap;/);
});

test("the intro hides the HUD band and the callouts from the first paint", () => {
  const game = readFileSync(new URL("./arena/game.mjs", import.meta.url), "utf8");
  const tagged = game.indexOf("document.body.dataset.screen = flow.screen");
  assert.ok(tagged > 0 && tagged < game.indexOf("await app.commit()"));
  const css = readFileSync(new URL("./arena/hud.css", import.meta.url), "utf8");
  assert.match(css, /body\[data-screen="intro"\] \.ahud-band,\s*body\[data-screen="intro"\] \.ahud-callouts\s*\{\s*visibility: hidden;/);
});

function hintDocument() {
  const node = () => ({ className: "", dataset: {}, style: {}, hidden: false, innerHTML: "", textContent: "", offsetWidth: 200, offsetHeight: 44, children: [], setAttribute() {}, append(...kids) { this.children.push(...kids); } });
  return { createElement: node, root: node() };
}

function chipRects(doc) {
  return doc.root.children.filter((el) => !el.hidden).map((el) => ({ x: parseFloat(el.style.left) - 100, y: parseFloat(el.style.top) - 22, w: 200, h: 44 }));
}

function overlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

test("teaching chips on neighbouring anchors never cover each other or a protected rectangle", () => {
  const doc = hintDocument();
  const layer = createHintLayer(doc.root, { doc });
  const ids = ARENA_HINT_IDS.slice(0, 3);
  const points = [{ x: 400, y: 300 }, { x: 430, y: 310 }, { x: 410, y: 280 }];
  ids.forEach((id, k) => layer.show(id, { kind: "world", id: k, x: k, y: 0 }, "fine"));
  const guard = { x: 300, y: 214, w: 200, h: 44 };
  layer.place((anchor) => points[anchor.x], { x: 0, y: 0, w: 1280, h: 720 }, [guard]);
  const rects = chipRects(doc);
  assert.equal(rects.length, 3);
  for (let a = 0; a < rects.length; a += 1) {
    assert.ok(!overlap(rects[a], guard), `chip ${a} clears the protected rectangle`);
    for (let b = a + 1; b < rects.length; b += 1) assert.ok(!overlap(rects[a], rects[b]), `chips ${a} and ${b} overlap`);
  }
  layer.hide(ids[1]);
  layer.place((anchor) => points[anchor.x], { x: 0, y: 0, w: 1280, h: 720 }, [guard]);
  assert.equal(chipRects(doc).length, 2);
});

test("a chip with every near spot taken on a phone moves to free space instead of covering another", () => {
  const doc = hintDocument();
  const layer = createHintLayer(doc.root, { doc });
  const ids = ARENA_HINT_IDS.slice(0, 2);
  ids.forEach((id, k) => layer.show(id, { kind: "world", id: k, x: k, y: 0 }, "touch"));
  const guards = [{ x: 0, y: 200, w: 390, h: 330 }];
  layer.place(() => ({ x: 200, y: 360 }), { x: 24, y: 150, w: 342, h: 660 }, guards);
  const rects = chipRects(doc);
  assert.ok(!overlap(rects[0], rects[1]), "the two chips stay apart");
  for (const rect of rects) assert.ok(!overlap(rect, guards[0]), "a chip clears the guard");
});

test("an arena session starts in the chosen difficulty and standard by default", () => {
  const easy = createArenaSession(STAGE_01_ENCOUNTER, { seed: 4, difficulty: "easy" });
  assert.equal(easy.sim.state.difficulty, "easy");
  assert.equal(easy.sim.state.squad.cap, 1);
  assert.ok(hudInput(easy.sim, { stageLabel: "x", level: 1 }).lives > hudInput(createArenaSession(STAGE_01_ENCOUNTER, { seed: 4 }).sim, { stageLabel: "x", level: 1 }).lives);
  const normal = createArenaSession(STAGE_01_ENCOUNTER, { seed: 4, difficulty: "normal" });
  assert.equal("difficulty" in normal.sim.state, false);
});
