import test from "node:test";
import assert from "node:assert/strict";

import { Group } from "@vrpai/sdk";
import { STAGE_07_ENCOUNTER } from "../slice/arenas/stage-07.mjs";
import { bossPhaseOf } from "../slice/sim-harness.mjs";
import { ARENA_VIEW, MARSHAL, SIM } from "../slice/tuning.mjs";
import { arenaCalloutFor } from "../slice/screens.mjs";
import { cueForEvent } from "./audio.mjs";
import { DUEL_LINE_LOOK, createDuelLines } from "./arena/duel-lines.mjs";
import { MARSHAL_RACK_LOOK, createMarshalRacks, rackBodyGeometry, rackGlowGeometry, rackHatchGeometry } from "./arena/marshal-racks.mjs";
import { capturePoses, createArenaSession, hudInput, viewKindOf } from "./arena/session.mjs";
import { BOSS_VIEW_KINDS, createTankView, tankKindFaction } from "./arena/tank-view.mjs";
import { shown } from "./fx-park.mjs";

const PHASE = bossPhaseOf(STAGE_07_ENCOUNTER);
const still = () => ({ move: { x: 0, y: 0 }, aim: null, assist: false, fire: false });

function duelSession() {
  const session = createArenaSession(STAGE_07_ENCOUNTER, { seed: 1, phase: PHASE });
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

function fighting() {
  const session = duelSession();
  assert.ok(stepUntil(session, () => session.sim.state.duel.stage === "fight"));
  return session;
}

function posedView(boss) {
  const scene = new Group();
  const view = createTankView({ kind: "marshal", id: boss.id });
  view.enterScene(scene);
  const pose = () => view.pose({ x: boss.x, y: boss.y, h: boss.h, fx: boss.fx, fy: boss.fy, tx: boss.tx, ty: boss.ty, vx: 0, vy: 0 });
  pose();
  return { scene, view, pose };
}

test("the Marshal is a four-mesh enemy view, wider than a tank, with a turret gun and a radar mast", () => {
  assert.ok(BOSS_VIEW_KINDS.includes("marshal"));
  assert.equal(tankKindFaction("marshal"), "enemy");
  const view = createTankView({ kind: "marshal", id: 7 });
  assert.equal(view.meshes.length, ARENA_VIEW.budget.tankMeshes);
  for (const mesh of view.meshes) {
    assert.equal(mesh.castShadow, true);
    assert.ok(mesh.geometry.getAttribute("uv2"), `${mesh.name} carries uv2`);
  }
  const pos = view.meshes[0].geometry.getAttribute("position");
  let x0 = 0;
  let x1 = 0;
  let top = 0;
  for (let i = 0; i < pos.count; i += 1) {
    x0 = Math.min(x0, pos.array[i * 3]);
    x1 = Math.max(x1, pos.array[i * 3]);
    top = Math.max(top, pos.array[i * 3 + 1]);
  }
  assert.ok(x1 - x0 >= 2.1, `the hull is ${(x1 - x0).toFixed(2)} m wide`);
  assert.ok(top > 2, "the radar mast stands above the hull");
});

test("the duel session spawns the Marshal as its own view kind", () => {
  const session = duelSession();
  assert.ok(stepUntil(session, () => bossOf(session) !== null));
  const boss = bossOf(session);
  assert.equal(viewKindOf(boss), "marshal");
  assert.ok(capturePoses(session.sim).some((p) => p.id === boss.id && p.kind === "marshal"));
});

test("the aim line follows the Marshal's turret while a shot aims and spans its range", () => {
  const scene = new Group();
  const lines = createDuelLines(scene, { height: () => 0 });
  const session = fighting();
  const boss = bossOf(session);
  boss.marshal.attack = { kind: "shot", stage: "aim", t: 0, aim: MARSHAL.shot.aim, shots: [...MARSHAL.shot.shots], fired: 0, glints: 0, lock: null };
  session.step(still());
  const line = lines.sync(boss, session.sim.state.time);
  assert.equal(line.kind, "aim");
  const [mesh] = lines.meshes;
  assert.equal(mesh.scale.z, MARSHAL.range);
  assert.equal(mesh.scale.x, DUEL_LINE_LOOK.aim.width);
  assert.ok(Math.abs(mesh.rotation.y - Math.atan2(boss.tx, boss.ty)) < 1e-9);
  stepUntil(session, () => {
    lines.sync(boss, session.sim.state.time);
    return boss.marshal.attack?.stage !== "aim";
  }, 4);
  assert.equal(mesh.visible, false);
});

test("the racks lift and glow red through the volley warning, then drop and open their stern hatches in gold for the weak window", () => {
  const session = fighting();
  const boss = bossOf(session);
  const { scene, view, pose } = posedView(boss);
  const racks = createMarshalRacks(scene);
  const sides = boss.marshal.racks.map((r) => r.side);
  boss.marshal.attack = { kind: "volley", stage: "warn", t: 0, aim: MARSHAL.volley.warn, count: MARSHAL.volley.perRack * sides.length, launched: 0, racks: sides };
  const seen = { warn: [], open: [], idleAfter: null };
  const geometries = new Set();
  stepUntil(session, () => {
    pose();
    const r = racks.sync(boss, view, session.sim.state.time);
    for (const mesh of racks.meshes) geometries.add(mesh.geometry);
    if (r.mode === "warn") seen.warn.push({ raise: r.raise, glow: racks.snapshot().tone, k: r.k });
    if (r.mode === "open") seen.open.push({ hatch: r.hatch, tone: racks.snapshot().tone });
    if (seen.open.length > 0 && r.mode === "idle") seen.idleAfter = r;
    return seen.idleAfter !== null;
  }, 8);
  assert.ok(seen.warn.length > 30);
  assert.ok(seen.warn.every((w) => w.glow === "warn"));
  assert.ok(seen.warn[seen.warn.length - 1].raise > seen.warn[0].raise, "the racks lift through the warning");
  assert.ok(Math.abs(seen.warn[seen.warn.length - 1].raise - MARSHAL_RACK_LOOK.raise) < 1e-9);
  assert.ok(seen.open.every((o) => o.tone === "open"));
  assert.ok(Math.max(...seen.open.map((o) => o.hatch)) > 1, "the stern hatches swing open");
  assert.equal(seen.idleAfter.hatch, 0);
  assert.equal(seen.idleAfter.raise, 0);
  assert.equal(racks.snapshot().warns, 1);
  assert.equal(racks.snapshot().opens, 1);
  assert.equal(geometries.size, 3, "the racks move by transform only");
});

test("a rack shot off is hidden and the view hides when the Marshal is gone", () => {
  const session = fighting();
  const boss = bossOf(session);
  const { scene, view, pose } = posedView(boss);
  const racks = createMarshalRacks(scene);
  racks.sync(boss, view, 0);
  assert.deepEqual(racks.snapshot().racks, ["left", "right"]);
  assert.equal(racks.meshes.length, 6);
  boss.marshal.racks[1].lost = true;
  pose();
  racks.sync(boss, view, 0);
  assert.deepEqual(racks.snapshot().racks, ["left"]);
  assert.equal(racks.meshes.length, 3);
  assert.equal(racks.snapshot().lost, 1);
  racks.sync(null, null, 0);
  assert.equal(shown(racks.root), false);
  racks.clear();
  racks.sync(boss, view, 0);
  assert.deepEqual(racks.snapshot().racks, ["left"]);
});

test("the left rack sits on the Marshal's left, where the sim launches its missiles", () => {
  const session = fighting();
  const boss = bossOf(session);
  boss.fx = 1;
  boss.fy = 0;
  const { scene, view } = posedView(boss);
  const racks = createMarshalRacks(scene);
  racks.sync(boss, view, 0);
  const pivot = racks.root.children[0].children.find((c) => c.name.endsWith(":left"));
  const yaw = racks.root.rotation.y;
  const wx = racks.root.position.x + pivot.position.x * Math.cos(yaw) + pivot.position.z * Math.sin(yaw);
  const wz = racks.root.position.z - pivot.position.x * Math.sin(yaw) + pivot.position.z * Math.cos(yaw);
  const left = [-boss.fy, boss.fx];
  assert.ok((wx - boss.x) * left[0] + (wz - boss.y) * left[1] > 0.4);
});

test("the rack geometries carry uv and uv2, the glow cells cast no shadow and nothing fades to zero", () => {
  for (const geometry of [rackBodyGeometry(), rackGlowGeometry(), rackHatchGeometry()]) {
    assert.ok(geometry.getAttribute("uv"));
    assert.ok(geometry.getAttribute("uv2"));
    assert.ok(geometry.getIndex());
  }
  const racks = createMarshalRacks(new Group());
  const session = fighting();
  const boss = bossOf(session);
  const { view } = posedView(boss);
  racks.sync(boss, view, 0);
  for (const mesh of racks.meshes) {
    assert.equal(mesh.material.alphaTest ?? 0, 0);
    assert.notEqual(mesh.material.opacity, 0);
    if (mesh.name.endsWith(":cells")) assert.equal(mesh.castShadow, false);
  }
});

test("the Marshal's events map to existing cues", () => {
  assert.equal(cueForEvent({ type: "marshal-rack-lost" }), "steel-break");
  assert.equal(cueForEvent({ type: "marshal-reposition" }), "tank-clank");
  assert.equal(cueForEvent({ type: "duel-commitment-started", kind: "volley" }), "warning");
  assert.equal(cueForEvent({ type: "duel-commitment-started", kind: "shot" }), "duel-commit");
  assert.equal(cueForEvent({ type: "missile-launched", source: "enemy" }), "launch");
});

test("the HUD names the Marshal, shows its SP and calls the incoming warning, the volley, the open racks and a rack shot off", () => {
  const session = duelSession();
  assert.ok(stepUntil(session, () => bossOf(session) !== null));
  const boss = bossOf(session);
  const input = hudInput(session.sim, { stageLabel: "钢铁城门", level: 7 });
  assert.equal(input.objective.label, "导弹元帅");
  assert.equal(input.objective.sp, boss.sp);
  assert.equal(input.objective.spMax, boss.spMax);
  assert.ok(input.markers.some((m) => m.label === "导弹元帅"));
  assert.equal(arenaCalloutFor({ type: "boss-incoming", encounter: "marshal" }).text, "导弹元帅来袭");
  assert.ok(arenaCalloutFor({ type: "duel-weak-window-opened", cause: "racks" }).text.includes("弹架"));
  assert.equal(arenaCalloutFor({ type: "duel-commitment-started", kind: "volley" }).text, "导弹齐射");
  assert.equal(arenaCalloutFor({ type: "duel-commitment-started", kind: "shot" }), null);
  assert.equal(arenaCalloutFor({ type: "marshal-rack-lost", rack: "left" }).text, "击落弹架");
});
