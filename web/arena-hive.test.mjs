import test from "node:test";
import assert from "node:assert/strict";

import { Group } from "@vrpai/sdk";
import { MIST_LAKE_ENCOUNTER } from "../slice/arenas/mist-lake.mjs";
import { arenaCalloutFor } from "../slice/screens.mjs";
import { bossPhaseOf } from "../slice/sim-harness.mjs";
import { ARENA_VIEW, HIVE, SIM } from "../slice/tuning.mjs";
import { pointInShape } from "../slice/geom.mjs";
import { cueForEvent } from "./audio.mjs";
import { unitBulk } from "./arena/explosions.mjs";
import { duelLineState } from "./arena/duel-lines.mjs";
import { HIVE_LOOK, SWARM_KIND, createHiveView, hiveViewState, waspLift } from "./arena/hive-view.mjs";
import { capturePoses, createArenaSession, hudInput, viewKindOf } from "./arena/session.mjs";
import { stageRoster } from "./arena/tank-roster.mjs";
import { BOSS_VIEW_KINDS, createTankView, tankKindFaction } from "./arena/tank-view.mjs";
import { ARENA_HINTS, createArenaTeaching } from "./arena/teaching.mjs";
import { shown } from "./fx-park.mjs";

const PHASE = bossPhaseOf(MIST_LAKE_ENCOUNTER);
const still = () => ({ move: { x: 0, y: 0 }, aim: null, assist: false, fire: false });
const bossOf = (session) => session.sim.state.enemies.find((t) => t.hive) ?? null;

function fighting() {
  const session = createArenaSession(MIST_LAKE_ENCOUNTER, { seed: 1, phase: PHASE });
  session.sim.state.player.invincible = Infinity;
  for (const d of session.sim.state.drones) d.reload = 1e6;
  assert.ok(stepUntil(session, () => session.sim.state.duel.stage === "fight"));
  return session;
}

function stepUntil(session, done, seconds = 40, log = null) {
  for (let k = 0; k < Math.round(seconds / SIM.dt); k += 1) {
    const events = session.step(still());
    log?.push(...events);
    if (done(events)) return true;
  }
  return false;
}

function plan(session, kind) {
  const h = bossOf(session).hive;
  h.cycle = HIVE.phases[session.sim.state.duel.phase].indexOf(kind);
  h.pause = 0;
}

function stage(session) {
  const scene = new Group();
  const boss = bossOf(session);
  const { arena } = session.sim.ctx;
  const hive = createHiveView(scene, { lake: MIST_LAKE_ENCOUNTER.arena.boss.lake, dry: (x, y) => !arena.water.some((w) => pointInShape(w.shape, x, y)) });
  hive.prepare();
  const view = createTankView({ kind: "hive", id: boss.id });
  view.enterScene(scene);
  const sync = () => {
    const poses = capturePoses(session.sim);
    view.pose(poses.find((p) => p.id === boss.id));
    return hive.sync(boss, view, { time: session.sim.state.time, poses, player: poses.find((p) => p.faction === "player") });
  };
  return { scene, hive, view, sync, boss };
}

function nodes(scene) {
  let n = 0;
  scene.traverse(() => (n += 1));
  return n;
}

test("the hive is a four-mesh enemy boss view as wide and long as its hull in the simulation", () => {
  assert.ok(BOSS_VIEW_KINDS.includes("hive"));
  assert.equal(tankKindFaction("hive"), "enemy");
  const view = createTankView({ kind: "hive", id: 9 });
  assert.equal(view.meshes.length, ARENA_VIEW.budget.tankMeshes);
  const lo = [Infinity, Infinity];
  const hi = [-Infinity, -Infinity];
  for (const mesh of view.meshes) {
    const { array, count } = mesh.geometry.getAttribute("position");
    assert.ok(mesh.geometry.getAttribute("uv2"));
    for (let i = 0; i < count; i += 1) for (const [k, at] of [[0, array[i * 3] + mesh.position.x], [1, array[i * 3 + 2] + mesh.position.z]]) {
      lo[k] = Math.min(lo[k], at);
      hi[k] = Math.max(hi[k], at);
    }
  }
  assert.ok(Math.abs(hi[0] - lo[0] - HIVE.width) < 0.4, `${(hi[0] - lo[0]).toFixed(2)} m wide`);
  assert.ok(hi[1] - lo[1] >= HIVE.length * 0.95 && hi[1] - lo[1] < HIVE.length * 1.15, `${(hi[1] - lo[1]).toFixed(2)} m long`);
});

test("the drones have poses and no tank view: the roster holds the hive, not the swarm", () => {
  const session = fighting();
  assert.equal(viewKindOf(bossOf(session)), "hive");
  assert.equal(stageRoster(MIST_LAKE_ENCOUNTER).hive, 1);
  assert.equal(stageRoster(MIST_LAKE_ENCOUNTER)[SWARM_KIND], undefined);
  plan(session, "swarm");
  assert.ok(stepUntil(session, () => session.sim.state.enemies.filter((t) => t.swarm).length === 4));
  assert.equal(capturePoses(session.sim).filter((p) => p.kind === SWARM_KIND).length, 4);
  const hud = hudInput(session.sim, { stageLabel: "", level: 7 });
  assert.equal(hud.enemies, 1);
  assert.equal(hud.objective.label, "蜂巢");
  assert.equal(hud.objective.spMax, bossOf(session).spMax);
  assert.ok(unitBulk(SWARM_KIND) < unitBulk("basic") && unitBulk("hive") >= 2);
});

test("the hatch glows red before it opens, slides open to amber and shuts, and no node joins the scene in the fight", () => {
  const session = fighting();
  const { scene, hive, sync } = stage(session);
  sync();
  const before = nodes(scene);
  assert.equal(hive.snapshot().hatch, "shut");
  plan(session, "swarm");
  assert.ok(stepUntil(session, () => hiveViewState(bossOf(session)).hatch === "warn" && sync().urgency > 0.5));
  assert.equal(hive.snapshot().hatch, "warn");
  assert.ok(hive.snapshot().slid < 0.3);
  assert.ok(stepUntil(session, () => sync().hatch === "open" && hive.snapshot().slid === 1));
  assert.ok(stepUntil(session, () => {
    sync();
    return hive.snapshot().dives > 0;
  }));
  assert.equal(hive.snapshot().wasps > 0 && hive.snapshot().lines > 0, true);
  assert.ok([...bossOf(session).hive.swarm].every((w) => hive.has(w.id)));
  assert.ok(stepUntil(session, () => sync().hatch === "shut" && hive.snapshot().slid === 0));
  assert.equal(nodes(scene), before);
  hive.clear();
  assert.equal(hive.snapshot().shown, false);
  assert.equal(hive.has(bossOf(session).id), false);
});

test("a wake follows the hive on the water, its landing path is shown before it comes and its stern glows ashore", () => {
  const session = fighting();
  const { scene, hive, sync, boss } = stage(session);
  const before = nodes(scene);
  let wake = false;
  Object.assign(session.sim.state.player, { x: -3, y: 24 });
  plan(session, "land");
  const log = [];
  assert.ok(stepUntil(session, () => {
    sync();
    wake ||= hive.snapshot().wake;
    return hive.snapshot().landing !== null && !boss.hive.ashore;
  }, 40, log));
  assert.ok(wake);
  assert.equal(hive.snapshot().landing, 1);
  assert.ok(shown(hive.strips[1]) && !shown(hive.strips[0]) && !shown(hive.strips[2]));
  assert.ok(hudInput(session.sim, { stageLabel: "", level: 7 }).markers.some((m) => m.label === "登陆点 · 中滩"));
  assert.ok(stepUntil(session, () => sync().ashore, 40, log));
  assert.equal(hive.snapshot().rear, true);
  assert.equal(hive.snapshot().wake, false);
  assert.ok(!hudInput(session.sim, { stageLabel: "", level: 7 }).markers.some((m) => m.label?.startsWith("登陆点")));
  assert.ok(stepUntil(session, () => !sync().ashore));
  assert.equal(hive.snapshot().rear, false);
  assert.equal(nodes(scene), before);
  assert.equal(arenaCalloutFor(log.find((e) => e.type === "hive-landing")).text, "蜂巢冲向中滩");
  assert.ok(arenaCalloutFor(log.find((e) => e.type === "hive-landed")));
});

test("the drones rise from the deck, climb to mark and come down on the point they mark", () => {
  const at = (stageName, t, left = 0) => waspLift({ stage: stageName, t, left });
  assert.equal(at("rise", 0), HIVE_LOOK.wasp.rise);
  assert.equal(at("rise", HIVE.wasp.rise), HIVE_LOOK.wasp.hover);
  assert.equal(at("mark", HIVE.wasp.mark), HIVE_LOOK.wasp.lift);
  assert.equal(at("dive", 0, 6), HIVE_LOOK.wasp.lift);
  assert.ok(at("dive", 5 / HIVE.wasp.dive, 1) <= HIVE_LOOK.wasp.low + 1e-9);
});

test("its shells draw the aim line of the other bosses", () => {
  const session = fighting();
  Object.assign(session.sim.state.player, { x: 7, y: 15 });
  plan(session, "shot");
  assert.ok(stepUntil(session, () => duelLineState(bossOf(session))?.locked === true));
  assert.equal(duelLineState(bossOf(session)).kind, "aim");
});

test("the hive says what to do: two hints, the weak window, the cleared swarm, and a cue for each of its events", () => {
  assert.ok(ARENA_HINTS["boss-hive"].touch.includes("攻击机"));
  const teaching = createArenaTeaching();
  const session = fighting();
  const show = (event) => teaching.update(0.1, { state: session.sim.state, events: [event], onScreen: () => false }).show.map((h) => h.id);
  const boss = bossOf(session);
  assert.ok(show({ type: "duel-commitment-started", kind: "swarm", enemy: boss.id, x: boss.x, y: boss.y }).includes("boss-hive"));
  assert.ok(arenaCalloutFor({ type: "duel-weak-window-opened", cause: "hatch" }).text.startsWith("舱口打开"));
  assert.ok(arenaCalloutFor({ type: "swarm-cleared" }));
  assert.equal(arenaCalloutFor({ type: "boss-incoming", encounter: "hive" }).text, "蜂巢来袭");
  for (const type of ["hive-landing", "hive-landed", "hive-afloat", "hive-rammed", "hive-beached", "wasp-struck", "swarm-cleared"]) assert.ok(cueForEvent({ type }), type);
  assert.notEqual(cueForEvent({ type: "enemy-spawned", unit: SWARM_KIND }), cueForEvent({ type: "enemy-spawned", unit: "basic" }));
});
