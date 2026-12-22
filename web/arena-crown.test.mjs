import test from "node:test";
import assert from "node:assert/strict";

import { Group } from "@vrpai/sdk";
import { STAGE_10_ENCOUNTER } from "../slice/arenas/stage-10.mjs";
import { gapHeading, turretPoint } from "../slice/crown.mjs";
import { bossPhaseOf } from "../slice/sim-harness.mjs";
import { ARENA_VIEW, CROWN, SIM } from "../slice/tuning.mjs";
import { arenaCalloutFor } from "../slice/screens.mjs";
import { cueForEvent } from "./audio.mjs";
import { beamGeometry, collarGeometry, coreGeometry, cornerTurretGeometry, createCrownView, crownViewState } from "./arena/crown-view.mjs";
import { capturePoses, createArenaSession, hudInput, viewKindOf } from "./arena/session.mjs";
import { createShellingMark } from "./arena/shelling.mjs";
import { BOSS_VIEW_KINDS, createTankView, tankKindFaction } from "./arena/tank-view.mjs";
import { shown } from "./fx-park.mjs";

const PHASE = bossPhaseOf(STAGE_10_ENCOUNTER);
const still = () => ({ move: { x: 0, y: 0 }, aim: null, assist: false, fire: false });

function duelSession() {
  const session = createArenaSession(STAGE_10_ENCOUNTER, { seed: 1, phase: PHASE });
  session.sim.state.player.invincible = Infinity;
  return session;
}

const bossOf = (session) => session.sim.state.enemies.find((t) => t.id === session.sim.state.duel.boss) ?? null;

function stepUntil(session, done, seconds = 40) {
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
  const view = createTankView({ kind: "crown", id: boss.id });
  view.enterScene(scene);
  const pose = () => view.pose({ x: boss.x, y: boss.y, h: boss.h, fx: boss.fx, fy: boss.fy, tx: boss.tx, ty: boss.ty, vx: 0, vy: 0 });
  pose();
  return { scene, view, pose };
}

function worldOf(root, local) {
  const yaw = root.rotation.y;
  return [root.position.x + local.x * Math.cos(yaw) + local.z * Math.sin(yaw), root.position.z - local.x * Math.sin(yaw) + local.z * Math.cos(yaw)];
}

function directionOf(yaw) {
  return [-Math.sin(yaw), -Math.cos(yaw)];
}

test("the Crown is a four-mesh enemy boss view, wider and longer than the Marshal", () => {
  assert.ok(BOSS_VIEW_KINDS.includes("crown"));
  assert.equal(tankKindFaction("crown"), "enemy");
  const view = createTankView({ kind: "crown", id: 9 });
  assert.equal(view.meshes.length, ARENA_VIEW.budget.tankMeshes);
  let x0 = 0;
  let x1 = 0;
  let z0 = 0;
  let z1 = 0;
  for (const mesh of view.meshes) {
    assert.equal(mesh.castShadow, true);
    assert.ok(mesh.geometry.getAttribute("uv2"), `${mesh.name} carries uv2`);
    const pos = mesh.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i += 1) {
      x0 = Math.min(x0, pos.array[i * 3]);
      x1 = Math.max(x1, pos.array[i * 3]);
      z0 = Math.min(z0, pos.array[i * 3 + 2]);
      z1 = Math.max(z1, pos.array[i * 3 + 2]);
    }
  }
  assert.ok(x1 - x0 >= CROWN.width * 0.9, `the hull is ${(x1 - x0).toFixed(2)} m wide`);
  assert.ok(z1 - z0 >= CROWN.length * 0.9, `the hull is ${(z1 - z0).toFixed(2)} m long`);
});

test("the duel session spawns the Crown as its own view kind", () => {
  const session = duelSession();
  assert.ok(stepUntil(session, () => bossOf(session) !== null));
  const boss = bossOf(session);
  assert.equal(viewKindOf(boss), "crown");
  assert.ok(capturePoses(session.sim).some((p) => p.id === boss.id && p.kind === "crown"));
});

test("the collar's gap faces the sim's gap heading and the corner turrets sit where the sim fires from", () => {
  const session = fighting();
  const boss = bossOf(session);
  for (const [fx, fy, collar] of [[1, 0, 0.7], [0, -1, 2.4], [-0.6, 0.8, -1.9]]) {
    boss.fx = fx;
    boss.fy = fy;
    boss.crown.collar = collar;
    [boss.gap.x, boss.gap.y] = gapHeading(boss);
    const { scene, view } = posedView(boss);
    const crown = createCrownView(scene);
    crown.sync(boss, view, 0);
    const [gx, gy] = gapHeading(boss);
    const [cx, cy] = directionOf(crown.root.rotation.y + crown.collar.rotation.y);
    assert.ok(Math.abs(cx - gx) < 1e-6 && Math.abs(cy - gy) < 1e-6, `gap (${cx.toFixed(3)}, ${cy.toFixed(3)}) vs (${gx.toFixed(3)}, ${gy.toFixed(3)})`);
    for (let index = 0; index < CROWN.turrets.count; index += 1) {
      const [wx, wz] = worldOf(crown.root, crown.turret(index).position);
      const [sx, sy] = turretPoint(boss, index);
      assert.ok(Math.hypot(wx - sx, wz - sy) < 1e-6, `turret ${index} at (${wx.toFixed(2)}, ${wz.toFixed(2)}) vs (${sx.toFixed(2)}, ${sy.toFixed(2)})`);
    }
  }
});

test("turrets in the gap glow gold, salvo turrets glow red, a lost turret is hidden and the collar drops after phase 1", () => {
  const session = fighting();
  const boss = bossOf(session);
  const { scene, view, pose } = posedView(boss);
  const crown = createCrownView(scene);
  boss.crown.collar = 0;
  [boss.gap.x, boss.gap.y] = gapHeading(boss);
  const state = crown.sync(boss, view, 0);
  assert.ok(state.exposed.length >= 1);
  assert.deepEqual(crown.snapshot().exposed, state.exposed);
  assert.equal(crown.meshes.length, 1 + CROWN.turrets.count + 1);
  boss.crown.attack = { kind: "salvo", stage: "aim", t: 0, aim: CROWN.salvo.aim, shots: [{ turret: 2, at: 0, lock: null }], glints: 0, fired: 0 };
  crown.sync(boss, view, 0);
  assert.equal(crown.turret(2).material.emissive, 0xff3a12);
  boss.crown.attack = null;
  boss.crown.turrets[1].lost = true;
  pose();
  crown.sync(boss, view, 0);
  assert.deepEqual(crown.snapshot().turrets, [0, 2, 3]);
  assert.equal(crown.snapshot().lost, 1);
  delete boss.gap;
  crown.sync(boss, view, 0);
  assert.equal(crown.snapshot().drops, 1);
  assert.ok(crown.collar.position.y <= 0);
  crown.sync(boss, view, 0.5);
  assert.ok(crown.collar.position.y < 0, "the collar is sinking");
  crown.sync(boss, view, 5);
  assert.equal(crown.snapshot().collar, false);
  assert.equal(crown.snapshot().exposed.length, 0);
  crown.sync(null, null, 6);
  assert.equal(shown(crown.root), false);
  crown.clear();
  crown.sync(boss, view, 7);
  assert.deepEqual(crown.snapshot().turrets, [0, 2, 3]);
});

test("the stern core stays dim until the rear is a weak point, then pulses gold", () => {
  const session = fighting();
  const boss = bossOf(session);
  const { scene, view } = posedView(boss);
  const crown = createCrownView(scene);
  crown.sync(boss, view, 0);
  assert.equal(crown.snapshot().core, "shut");
  boss.weak = { ...boss.weak, rear: 2 };
  crown.sync(boss, view, 0.1);
  assert.equal(crown.snapshot().core, "open");
  assert.equal(crown.snapshot().opens, 1);
});

test("the beam line warns at the sweep's start bearing, then burns along the swept bearing out to the beam's end", () => {
  const session = fighting();
  const boss = bossOf(session);
  const { scene, view } = posedView(boss);
  const crown = createCrownView(scene);
  boss.crown.attack = { kind: "sweep", stage: "warn", t: 0.5, aim: CROWN.sweep.warn, from: 1.2, angle: 1.2, turn: 1, swept: 0, end: null };
  crown.sync(boss, view, 0);
  assert.equal(crown.snapshot().beam, "warn");
  assert.equal(shown(crown.beam), true);
  let [bx, by] = directionOf(crown.beam.rotation.y);
  assert.ok(Math.abs(-bx - Math.cos(1.2)) < 1e-6 && Math.abs(-by - Math.sin(1.2)) < 1e-6);
  assert.equal(crown.beam.scale.z, CROWN.sweep.range);
  const angle = 1.2 + 0.4;
  const end = [boss.x + Math.cos(angle) * 6, boss.y + Math.sin(angle) * 6];
  boss.crown.attack = { kind: "sweep", stage: "sweep", t: 0.2, aim: CROWN.sweep.warn, from: 1.2, angle, turn: 1, swept: 0.4, end };
  crown.sync(boss, view, 0.1);
  assert.equal(crown.snapshot().beam, "burn");
  [bx, by] = directionOf(crown.beam.rotation.y);
  assert.ok(Math.abs(-bx - Math.cos(angle)) < 1e-6 && Math.abs(-by - Math.sin(angle)) < 1e-6);
  assert.ok(Math.abs(crown.beam.scale.z - 6) < 1e-6);
  assert.ok(crown.beam.material.opacity > 0.5);
  boss.crown.attack = null;
  crown.sync(boss, view, 0.2);
  assert.equal(shown(crown.beam), false);
  assert.deepEqual([crown.snapshot().warns, crown.snapshot().burns], [1, 1]);
});

test("a real sweep reaches the view: its state follows the sim's attack", () => {
  const session = fighting();
  const boss = bossOf(session);
  session.sim.state.duel.phase = 1;
  boss.crown.pause = 0;
  boss.crown.cycle = CROWN.phases[1].indexOf("sweep");
  let seen = null;
  assert.ok(stepUntil(session, () => {
    const s = crownViewState(boss);
    if (s?.beam?.mode === "burn") seen = s;
    return seen !== null;
  }, 20));
  assert.equal(seen.beam.angle, boss.crown.attack.angle);
});

test("the Crown's barrage marks show on their own shelling ring sized to the blast", () => {
  const scene = new Group();
  const mark = createShellingMark(scene, { radius: CROWN.barrage.blast, warn: CROWN.barrage.warn });
  mark.sync({ x: 3, y: 4, until: 1.4, salvo: 1, radius: CROWN.barrage.blast }, 0);
  assert.equal(mark.mesh.scale.x, CROWN.barrage.blast);
  assert.equal(mark.snapshot().live, true);
  mark.sync(null, 1.5);
  assert.equal(mark.snapshot().live, false);
});

test("the Crown's geometries carry uv and uv2, only the collar and turrets cast shadows and nothing fades to zero", () => {
  for (const geometry of [collarGeometry(), cornerTurretGeometry(), coreGeometry(), beamGeometry()]) {
    assert.ok(geometry.getAttribute("uv"));
    assert.ok(geometry.getAttribute("uv2"));
    assert.ok(geometry.getIndex());
  }
  const session = fighting();
  const boss = bossOf(session);
  const { scene, view } = posedView(boss);
  const crown = createCrownView(scene);
  boss.crown.attack = { kind: "sweep", stage: "warn", t: 0, aim: CROWN.sweep.warn, from: 0, angle: 0, turn: 1, swept: 0, end: null };
  crown.sync(boss, view, 0);
  for (const mesh of crown.meshes) {
    assert.equal(mesh.material.alphaTest ?? 0, 0);
    assert.notEqual(mesh.material.opacity, 0);
    const caster = mesh.name.endsWith(":collar") || mesh.name.includes(":turret:");
    assert.equal(mesh.castShadow, caster, mesh.name);
  }
  assert.ok(crown.root.visible !== false);
});

test("the Crown's events map to existing cues", () => {
  assert.equal(cueForEvent({ type: "crown-turret-lost" }), "steel-break");
  assert.equal(cueForEvent({ type: "crown-sweep-started" }), "rail-charge");
  assert.equal(cueForEvent({ type: "crown-beam-blocked" }), "masonry-crack");
  assert.equal(cueForEvent({ type: "crown-beam-hit" }), "rail-crack");
  assert.equal(cueForEvent({ type: "crown-shelling-marked" }), "warning");
  assert.equal(cueForEvent({ type: "crown-shelled" }), "mortar-blast");
  assert.equal(cueForEvent({ type: "duel-commitment-started", kind: "sweep" }), "warning");
});

test("the HUD names the Crown and calls the sweep, a lost turret, the collar dropping and the open core", () => {
  const session = duelSession();
  assert.ok(stepUntil(session, () => bossOf(session) !== null));
  const boss = bossOf(session);
  const input = hudInput(session.sim, { stageLabel: "最后的围城", level: 10 });
  assert.equal(input.objective.label, "城堡王冠");
  assert.equal(input.objective.sp, boss.sp);
  assert.ok(arenaCalloutFor({ type: "duel-commitment-started", kind: "sweep" }).text.includes("光束横扫"));
  assert.ok(arenaCalloutFor({ type: "crown-turret-lost" }).text.includes("击毁角炮"));
  assert.ok(arenaCalloutFor({ type: "boss-phase-changed", encounter: "crown", phase: 1 }).text.includes("护盾落下"));
  assert.ok(arenaCalloutFor({ type: "boss-phase-changed", encounter: "crown", phase: 2 }).text.includes("核心开启"));
});
