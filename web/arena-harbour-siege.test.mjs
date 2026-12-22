import test from "node:test";
import assert from "node:assert/strict";
import { Group } from "@vrpai/sdk";
import { ARENA_VIEW, OBJECTIVES } from "../slice/tuning.mjs";
import { STAGE_09_ENCOUNTER } from "../slice/arenas/stage-09.mjs";
import { STAGE_10_ENCOUNTER } from "../slice/arenas/stage-10.mjs";
import { stepArenaSlice } from "../slice/game-slice.mjs";
import { capturePoses, createArenaSession, hudInput } from "./arena/session.mjs";
import { HARBOUR_LOOK, SIEGE_LOOK } from "./arena/siege.mjs";
import { SHELLING_LOOK, createShellingMark } from "./arena/shelling.mjs";
import { OBJECTIVE_VIEW_KINDS, createTankView } from "./arena/tank-view.mjs";

const B = ARENA_VIEW.budget;

function colored(view, rgb) {
  let n = 0;
  for (const mesh of view.meshes) {
    const color = mesh.geometry.getAttribute("color");
    for (let i = 0; i < color.count; i += 1) if (rgb.every((c, k) => Math.abs(color.array[i * 3 + k] - c) < 1e-6)) n += 1;
  }
  return n;
}

const HUNT = Object.freeze({ ...STAGE_09_ENCOUNTER, phases: [STAGE_09_ENCOUNTER.phases[1]] });
const BREACH = Object.freeze({ ...STAGE_10_ENCOUNTER, phases: [STAGE_10_ENCOUNTER.phases[1]] });

test("the convoy, the gunboat and the siege battery are four-mesh views drawn in the siege looks", () => {
  for (const kind of ["convoy", "gunboat", "battery"]) {
    assert.ok(OBJECTIVE_VIEW_KINDS.includes(kind));
    const view = createTankView({ kind, id: 7 });
    assert.equal(view.meshes.length, B.tankMeshes, kind);
  }
  assert.equal(createTankView({ kind: "convoy", id: 7 }).faction, "player");
  assert.equal(createTankView({ kind: "gunboat", id: 7 }).faction, "enemy");
  assert.ok(colored(createTankView({ kind: "convoy", id: 7 }), HARBOUR_LOOK.plankDark) > 0);
  assert.ok(colored(createTankView({ kind: "gunboat", id: 7 }), HARBOUR_LOOK.tower) > 0);
  assert.ok(colored(createTankView({ kind: "battery", id: 7 }), SIEGE_LOOK.keepTop) > 0);
});

test("stage 9 poses its convoy, then its gunboat with a shelling marker on the HUD", () => {
  const escort = createArenaSession(STAGE_09_ENCOUNTER, { seed: 1 });
  const convoy = capturePoses(escort.sim).filter((p) => p.kind === "convoy");
  assert.equal(convoy.length, 1);
  assert.equal(convoy[0].faction, "player");
  assert.notEqual(convoy[0].id, escort.sim.state.player.id);
  assert.ok(!capturePoses(escort.sim).some((p) => p.kind === "gunboat"));
  const session = createArenaSession(HUNT, { seed: 1 });
  session.sim.state.player.invincible = Infinity;
  const kinds = () => capturePoses(session.sim).map((p) => p.kind);
  assert.ok(kinds().includes("gunboat"));
  for (const pose of capturePoses(session.sim)) assert.doesNotThrow(() => createTankView({ kind: pose.kind, id: pose.id }), pose.kind);
  const { sim } = session;
  for (let k = 0; k < 900 && !sim.state.gunboat.mark; k += 1) stepArenaSlice(sim, { move: { x: 0, y: 0 } });
  assert.ok(sim.state.gunboat.mark, "the gunboat marks the ground");
  const hud = hudInput(sim, { stageLabel: "第九关", level: 9 });
  assert.ok(hud.markers.some((m) => m.kind === "objective" && m.label === "炮艇"));
  assert.ok(hud.markers.some((m) => m.kind === "threat" && m.label === "炮击" && m.x === sim.state.gunboat.mark.x));
  sim.state.gunboat.sp = 0;
  assert.ok(!kinds().includes("gunboat"));
});

test("stage 10 poses no battery while the beacon is defended and both siege batteries in the breach", () => {
  assert.equal(capturePoses(createArenaSession(STAGE_10_ENCOUNTER, { seed: 1 }).sim).filter((p) => p.kind === "battery").length, 0);
  const { sim } = createArenaSession(BREACH, { seed: 1 });
  const batteries = () => capturePoses(sim).filter((p) => p.kind === "battery");
  assert.equal(batteries().length, 2);
  sim.state.strongpoints[0].sp = 0;
  assert.equal(batteries().length, 1);
});

test("the shelling ring sits on the marked ground for its salvo, quickens toward the blast and leaves with the mark", () => {
  const scene = new Group();
  const ring = createShellingMark(scene, { height: () => 0.5 });
  assert.equal(ring.sync(null, 0), false);
  assert.equal(scene.children.length, 0);
  const mark = { x: 3, y: -4, until: 10, salvo: 1 };
  assert.equal(ring.sync(mark, 10 - OBJECTIVES.gunboat.warn), true);
  assert.equal(scene.children.length, 1);
  assert.deepEqual([ring.mesh.position.x, ring.mesh.position.y, ring.mesh.position.z], [3, 0.5 + SHELLING_LOOK.lift, -4]);
  assert.equal(ring.mesh.scale.x, OBJECTIVES.gunboat.blast);
  const early = ring.mesh.material.opacity;
  ring.sync(mark, 9.9);
  assert.ok(ring.mesh.material.opacity > early);
  ring.sync({ ...mark, x: 8, salvo: 2, until: 20 }, 18);
  assert.equal(ring.mesh.position.x, 8);
  assert.deepEqual([scene.children.length, ring.mesh.visible], [1, true]);
  ring.sync(null, 21);
  assert.deepEqual([scene.children.length, ring.mesh.visible], [1, false]);
  assert.equal(ring.snapshot().shown, 2);
});
