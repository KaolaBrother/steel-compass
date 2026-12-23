import assert from "node:assert/strict";
import test from "node:test";

import { Group } from "@vrpai/sdk";
import { MIST_LAKE_ENCOUNTER } from "../slice/arenas/mist-lake.mjs";
import { ARENA_REGISTRY, registeredStage } from "../slice/arenas/registry.mjs";
import { arenaCalloutFor } from "../slice/screens.mjs";
import { FLIGHT } from "../slice/tuning.mjs";
import { cueForEvent } from "./audio.mjs";
import { unitBulk } from "./arena/explosions.mjs";
import { capturePoses, createArenaSession, hudInput } from "./arena/session.mjs";
import { stageRoster } from "./arena/tank-roster.mjs";
import { createTankView } from "./arena/tank-view.mjs";
import { createArenaTeaching } from "./arena/teaching.mjs";
import { SWARM_KIND, WASP_LOOK, createWaspView, waspLift } from "./arena/wasp-view.mjs";
import { ENEMY_LOOKS } from "./stage-flow.mjs";

const still = { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false };
const flying = (session) => (session.sim.state.flights ?? []).flatMap((f) => f.wasps);

function raided() {
  const { stage } = registeredStage("salt-lake");
  const session = createArenaSession({ ...stage, events: ["raid"] }, { seed: 1 });
  const log = [];
  for (let k = 0; k < 60 * 40 && flying(session).length === 0; k += 1) log.push(...session.step(still));
  for (const d of session.sim.state.drones) d.reload = 1e6;
  return { session, log };
}

test("a drone rises, climbs to mark and comes down on the point it marks", () => {
  const at = (stage, t, left = 0) => waspLift({ stage, t, left });
  assert.equal(at("rise", 0), WASP_LOOK.rise);
  assert.equal(at("rise", FLIGHT.wasp.rise), WASP_LOOK.hover);
  assert.equal(at("inbound", 1), WASP_LOOK.hover);
  assert.equal(at("mark", FLIGHT.wasp.mark), WASP_LOOK.lift);
  assert.equal(at("dive", 0, 6), WASP_LOOK.lift);
  assert.ok(at("dive", 5 / FLIGHT.wasp.dive, 1) <= WASP_LOOK.low + 1e-9);
});

test("a raid is drawn in one mesh, a drone that marks changes to the red one, and no node joins the scene", () => {
  const { session, log } = raided();
  const { state } = session.sim;
  assert.equal(arenaCalloutFor(log.find((e) => e.type === "field-event")).icon, "drone");
  const scene = new Group();
  const view = createWaspView(scene);
  view.prepare();
  const nodes = scene.children.length;
  const sync = () => view.sync(flying(session), { time: state.time, poses: capturePoses(session.sim) });
  sync();
  assert.deepEqual([view.snapshot().wasps, view.snapshot().hot], [3, 0]);
  assert.ok(flying(session).every((w) => view.has(w.id)));
  assert.equal(capturePoses(session.sim).filter((p) => p.kind === SWARM_KIND).length, 3);
  const enemies = hudInput(session.sim, { stageLabel: "", level: 7 }).enemies;
  assert.equal(enemies, state.enemies.filter((t) => t.swarm !== true && t.unit !== "truck").length + state.director.queue.length);
  let hot = 0;
  for (let k = 0; k < 60 * 12 && flying(session).length > 0; k += 1) {
    state.player.sp = state.player.spMax;
    session.step(still);
    sync();
    hot = Math.max(hot, view.snapshot().hot);
  }
  assert.ok(hot >= 1 && view.snapshot().dives >= 2);
  sync();
  assert.deepEqual([view.snapshot().wasps, view.snapshot().hot], [0, 0]);
  assert.equal(scene.children.length, nodes);
  view.clear();
});

test("the launcher truck has its own shape, name, bulk and hint, and every event of the drones has a sound", () => {
  const view = createTankView({ kind: "drone-truck", id: 4 });
  assert.equal(view.kind, "drone-truck");
  assert.ok(unitBulk("drone-truck") > unitBulk("basic"));
  assert.equal(ENEMY_LOOKS["drone-truck"].icon, "enemy-drone-truck");
  for (const type of ["drones-readied", "drones-launched", "drone-truck-destroyed", "wasp-marked"]) assert.ok(cueForEvent({ type }), type);
  assert.ok(arenaCalloutFor({ type: "drones-launched", count: 4 }).text.includes("4"));
  assert.equal(arenaCalloutFor({ type: "drone-truck-destroyed" }).tone, "player");
  const { session } = raided();
  const teaching = createArenaTeaching({ seen: [] });
  const show = (e) => teaching.update(1 / 60, { state: session.sim.state, events: [e] }).show.map((h) => h.id);
  assert.ok(show({ type: "wasp-marked", enemy: flying(session)[0].id }).includes("wasp"));
});

test("trucks come from chapter two on and the page knows them before the stage starts", () => {
  const stages = ARENA_REGISTRY.filter(({ stage }) => stage.phases.some((p) => p.beats?.some((b) => b.units.some((u) => u.unit === "drone-truck"))));
  assert.ok(stages.length >= 10 && stages.every(({ number }) => number > 6));
  for (const { stage } of stages) assert.ok(stageRoster(stage)["drone-truck"] >= 1, stage.id);
  for (const { number, stage } of ARENA_REGISTRY) assert.equal(stage.events.includes("raid"), number > 6 && stage.id !== MIST_LAKE_ENCOUNTER.id, stage.id);
});
