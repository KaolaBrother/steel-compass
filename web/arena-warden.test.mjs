import test from "node:test";
import assert from "node:assert/strict";

import { Group } from "@vrpai/sdk";
import { STAGE_04_ENCOUNTER } from "../slice/arenas/stage-04.mjs";
import { chargeLine } from "../slice/duel.mjs";
import { ARENA_VIEW, SIM, WARDEN } from "../slice/tuning.mjs";
import { cueForEvent } from "./audio.mjs";
import { DUEL_LINE_LOOK, aimLineGeometry, chargeLineGeometry, createDuelLines } from "./arena/duel-lines.mjs";
import { arenaCalloutFor } from "../slice/screens.mjs";
import { capturePoses, createArenaSession, hudInput, viewKindOf } from "./arena/session.mjs";
import { BOSS_VIEW_KINDS, createTankView, tankKindFaction } from "./arena/tank-view.mjs";

const still = () => ({ move: { x: 0, y: 0 }, aim: null, assist: false, fire: false });

function duelSession() {
  const session = createArenaSession(STAGE_04_ENCOUNTER, { seed: 1, phase: 1 });
  session.sim.state.player.invincible = Infinity;
  return session;
}

const bossOf = (session) => session.sim.state.enemies.find((t) => t.id === session.sim.state.duel.boss) ?? null;

function stepUntil(session, done, seconds = 30) {
  for (let k = 0; k < Math.round(seconds / SIM.dt); k += 1) {
    session.step(still());
    if (done()) return true;
  }
  return false;
}

test("the Warden is a four-mesh enemy view with a bow gun, a blade and a stern grille", () => {
  assert.ok(BOSS_VIEW_KINDS.includes("warden"));
  assert.equal(tankKindFaction("warden"), "enemy");
  const view = createTankView({ kind: "warden", id: 9 });
  assert.equal(view.meshes.length, ARENA_VIEW.budget.tankMeshes);
  for (const mesh of view.meshes) {
    assert.equal(mesh.castShadow, true);
    assert.ok(mesh.geometry.getAttribute("uv2"), `${mesh.name} carries uv2`);
  }
  assert.deepEqual(view.meshes.map((m) => m.name), ["arena:tank:9:hull", "arena:tank:9:track-left", "arena:tank:9:track-right", "arena:tank:9:turret"]);
  const pos = view.meshes[0].geometry.getAttribute("position");
  let front = 0;
  let back = 0;
  for (let i = 0; i < pos.count; i += 1) {
    front = Math.min(front, pos.array[i * 3 + 2]);
    back = Math.max(back, pos.array[i * 3 + 2]);
  }
  assert.ok(back - front > WARDEN.length, `the hull with its blade spans ${(back - front).toFixed(2)} m`);
});

test("the duel session spawns the Warden as its own view kind", () => {
  const session = duelSession();
  assert.equal(session.sim.state.phase, 1);
  assert.ok(stepUntil(session, () => bossOf(session) !== null));
  const boss = bossOf(session);
  assert.equal(viewKindOf(boss), "warden");
  assert.ok(capturePoses(session.sim).some((p) => p.id === boss.id && p.kind === "warden"));
});

test("the aim line lies along the bow while a shot aims, brightens when locked and leaves when it fires", () => {
  const scene = new Group();
  const lines = createDuelLines(scene, { height: () => 0.5 });
  const session = duelSession();
  assert.ok(stepUntil(session, () => bossOf(session)?.warden.attack?.kind === "shot"));
  const boss = bossOf(session);
  const first = lines.sync(boss, session.sim.state.time);
  assert.equal(first.kind, "aim");
  assert.equal(scene.children.length, 1);
  const [mesh] = lines.meshes;
  assert.equal(mesh.visible, true);
  const geometry = mesh.geometry;
  assert.equal(mesh.scale.z, WARDEN.range);
  assert.equal(mesh.scale.x, DUEL_LINE_LOOK.aim.width);
  assert.ok(Math.abs(mesh.rotation.y - Math.atan2(boss.tx, boss.ty)) < 1e-9);
  const early = mesh.material.opacity;
  let locked = null;
  stepUntil(session, () => {
    const line = lines.sync(boss, session.sim.state.time);
    if (line?.locked) locked = mesh.material.opacity;
    return boss.warden.attack?.stage !== "aim";
  });
  assert.ok(locked > early, `locked ${locked} > early ${early}`);
  assert.deepEqual([scene.children.length, mesh.visible], [1, false]);
  assert.equal(mesh.geometry, geometry, "the line moves by transform only");
  assert.ok(mesh.material.opacity > 0);
  assert.equal(mesh.material.alphaTest ?? 0, 0);
  assert.equal(mesh.castShadow, false);
  assert.equal(lines.snapshot().aims, 1);
});

test("the charge line marks the run to its end and stays until the charge ends", () => {
  const scene = new Group();
  const lines = createDuelLines(scene);
  const session = duelSession();
  assert.ok(stepUntil(session, () => session.sim.state.duel.stage === "fight"));
  const boss = bossOf(session);
  session.sim.state.duel.phase = 1;
  boss.warden.pause = 0;
  boss.warden.attack = { kind: "charge", stage: "aim", t: 0, aim: WARDEN.charge.aim, shots: [], fired: 0, glints: 0, lock: [boss.fx, boss.fy], line: chargeLine(session.sim.ctx, boss, WARDEN.charge.length), run: null };
  const line = lines.sync(boss, session.sim.state.time);
  assert.equal(line.kind, "charge");
  const [mesh] = lines.meshes;
  assert.ok(Math.abs(mesh.scale.z - boss.warden.attack.line.length) < 1e-9);
  assert.equal(mesh.scale.x, WARDEN.charge.width);
  let ran = false;
  stepUntil(session, () => {
    lines.sync(boss, session.sim.state.time);
    if (boss.warden.attack?.stage === "run") {
      ran = true;
      assert.equal(mesh.visible, true);
    }
    return ran && boss.warden.attack?.stage !== "run";
  }, 8);
  assert.ok(ran);
  assert.deepEqual([scene.children.length, mesh.visible], [1, false]);
  assert.equal(lines.snapshot().charges, 1);
});

test("the line geometries are flat strips with uv and uv2 inside the unit footprint", () => {
  for (const geometry of [aimLineGeometry(), chargeLineGeometry()]) {
    assert.ok(geometry.getAttribute("uv"));
    assert.ok(geometry.getAttribute("uv2"));
    const p = geometry.getAttribute("position");
    for (let i = 0; i < p.count; i += 1) {
      assert.ok(Math.abs(p.array[i * 3]) <= 0.5 + 1e-9);
      assert.equal(p.array[i * 3 + 1], 0);
      assert.ok(p.array[i * 3 + 2] >= -1e-9 && p.array[i * 3 + 2] <= 1.1);
    }
  }
});

test("the Warden's own events map to existing cues", () => {
  assert.equal(cueForEvent({ type: "warden-charge" }), "overdrive");
  assert.equal(cueForEvent({ type: "warden-charge-ended", stunned: true }), "steel-break");
  assert.equal(cueForEvent({ type: "warden-charge-ended", stunned: false }), "tank-clank");
  assert.equal(cueForEvent({ type: "warden-track-hit" }), "weak-hit");
});

test("the HUD names the Warden, shows its SP and calls the incoming warning and each weak window", () => {
  const session = duelSession();
  assert.ok(stepUntil(session, () => bossOf(session) !== null));
  const boss = bossOf(session);
  const input = hudInput(session.sim, { stageLabel: "运河大桥", level: 4 });
  assert.equal(input.objective.label, "桥头守卫");
  assert.equal(input.objective.sp, boss.sp);
  assert.equal(input.objective.spMax, boss.spMax);
  assert.ok(input.markers.some((m) => m.label === "桥头守卫"));
  assert.equal(arenaCalloutFor({ type: "boss-incoming", encounter: "warden" }).text, "桥头守卫来袭");
  for (const cause of ["track", "pylon", "abutment"]) assert.ok(arenaCalloutFor({ type: "duel-weak-window-opened", cause }).text.length > 0, cause);
  assert.equal(arenaCalloutFor({ type: "duel-weak-window-opened", cause: "phase-break" }), null);
});
