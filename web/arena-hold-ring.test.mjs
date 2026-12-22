import assert from "node:assert/strict";
import test from "node:test";
import { Group } from "@vrpai/sdk";

import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { STAGE_02_ENCOUNTER } from "../slice/arenas/stage-02.mjs";
import { HOLD_RING, createHoldRing, hasHoldRing, liveZone } from "./arena/hold-ring.mjs";
import { createArenaSession } from "./arena/session.mjs";
import { shown } from "./fx-park.mjs";

const OBJECTIVE = { kind: "hold", zones: [{ name: "a", at: [3, 4], radius: 5 }, { name: "b", at: [-6, 1], radius: 2 }] };

test("every stage with a hold phase draws the ring and no other stage pays for it", () => {
  for (const { stage } of ARENA_REGISTRY) assert.equal(hasHoldRing(stage), stage.phases.some((p) => p.objective.kind === "hold"), stage.id);
  assert.ok(ARENA_REGISTRY.filter(({ stage }) => hasHoldRing(stage)).length >= 8);
});

test("the ring lies on the zone that counts now, fills with it and turns red when contested", () => {
  const scene = new Group();
  const view = createHoldRing(scene, { height: () => 1.4 });
  view.prepare();
  const nodes = scene.children.length;
  const [ring, fill] = view.meshes;
  assert.deepEqual([shown(ring), shown(fill)], [false, false]);
  view.frame(OBJECTIVE, [{ state: "active", fill: 0 }, { state: "waiting", fill: 0 }]);
  assert.deepEqual([shown(ring), shown(fill)], [true, false]);
  assert.deepEqual([ring.position.x, ring.position.z, ring.scale.x], [3, 4, 5]);
  assert.ok(Math.abs(ring.position.y - 1.4 - HOLD_RING.lift) < 1e-9);
  const calm = ring.material;
  view.frame(OBJECTIVE, [{ state: "done", fill: 1 }, { state: "contested", fill: 0.25 }]);
  assert.deepEqual([ring.position.x, ring.scale.x], [-6, 2]);
  assert.ok(Math.abs(fill.scale.x - (2 - HOLD_RING.band) / 2) < 1e-9);
  assert.notEqual(ring.material, calm);
  view.frame({ kind: "defend" }, null);
  assert.deepEqual([shown(ring), shown(fill)], [false, false]);
  assert.equal(scene.children.length, nodes, "nothing joins the scene in a fight");
});

test("the session names the live zone the way the ring reads it", () => {
  const session = createArenaSession(STAGE_02_ENCOUNTER, { seed: 1, phase: 1 });
  const zone = liveZone(session.sim.state.objective, session.markers().zones);
  const [want] = STAGE_02_ENCOUNTER.phases[1].objective.zones;
  assert.deepEqual([zone.x, zone.y, zone.radius], [...want.at, want.radius]);
});
