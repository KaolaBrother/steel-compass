import assert from "node:assert/strict";
import test from "node:test";
import { Box3, Vector3 } from "@vrpai/sdk";
import { BOSS_AI, BOSS_DUELS, createSlice, spawnEnemy, stepSlice } from "../slice/game-slice.mjs";
import { MARSHAL_WARHEADS, marshalWarheadsFor } from "./elite-tank-models.mjs";
import { createTankModel, tankModelKindForEnemy } from "./tank-models.mjs";

const DT = 1 / 60;
const BOSSES = ["guard", "marshal", "crown"];
const SPECIALISTS = ["mortar", "rail", "bulwark"];

function meshes(root) {
  const found = [];
  (function walk(node) {
    if (node._type === "Mesh") found.push(node);
    for (const child of node.children ?? []) walk(child);
  })(root);
  return found;
}

function named(tank, prefix) {
  return meshes(tank.root).filter((mesh) => mesh.name.startsWith(`${prefix}_`));
}

function modelFor(enemy) {
  return createTankModel(tankModelKindForEnemy(enemy));
}

function stepUntil(slice, predicate, each = () => {}, seconds = 30) {
  for (let i = 0; i < seconds / DT; i += 1) {
    stepSlice(slice, {}, DT);
    each();
    if (predicate()) return true;
  }
  return false;
}

test("specialists and bosses stay inside the mesh budget with every state part shown", () => {
  const ceiling = { mortar: 19, rail: 15, bulwark: 16, guard: 18, marshal: 19, crown: 22 };
  const charging = { attack: { kind: "rail", stage: "aim", duration: 1.2, remaining: 0.6 } };
  for (const [kind, maximum] of Object.entries(ceiling)) {
    const tank = createTankModel(kind);
    tank.setDamage(2, 3);
    if (kind === "rail") tank.sync(charging);
    const solid = meshes(tank.root).filter((mesh) => !mesh.name.startsWith("SmokePuff_"));
    assert.ok(solid.length <= maximum, `${kind} has ${solid.length} meshes, ceiling ${maximum}`);
    tank.dispose();
  }
});

test("specialists keep the steel-blue enemy hull and carry their type colour on the weapon", () => {
  const colours = { mortar: 0xf0861c, rail: 0x3d86f5, bulwark: 0xa86e34 };
  for (const kind of SPECIALISTS) {
    const tank = createTankModel(kind);
    assert.equal(named(tank, "Chassis")[0].material.color, 0x7d95b5);
    assert.equal(named(tank, "Barrel")[0].material.color, colours[kind]);
    tank.setDamage(1, 3);
    assert.equal(named(tank, "Chassis")[0].material.color, 0x7d95b5, `${kind} does not tint red`);
    tank.dispose();
  }
});

test("every specialist and boss keeps the world muzzle at the slice shot offset", () => {
  for (const kind of [...SPECIALISTS, ...BOSSES]) {
    const tank = createTankModel(kind);
    tank.root.updateMatrixWorld(true);
    const muzzle = tank.shootPoint.getWorldPosition(new Vector3());
    assert.ok(Math.abs(muzzle.x) < 1e-6 && Math.abs(muzzle.y - 0.6) < 1e-6 && Math.abs(muzzle.z + 2.4) < 1e-6, `${kind} muzzle`);
    tank.dispose();
  }
});

test("each boss is drawn 1.25 times wide and 1.6 times tall on a dark ground ring", () => {
  function drawn(kind) {
    const tank = createTankModel(kind);
    tank.root.updateMatrixWorld(true);
    const box = new Box3();
    for (const mesh of meshes(tank.model)) {
      if (/^(Barrel|CommandAntenna|CarrierBandMesh|ScorchOverlay)_/.test(mesh.name)) continue;
      box.union(new Box3().setFromObject(mesh));
    }
    const size = box.getSize(new Vector3());
    const ring = named(tank, "BossRing");
    tank.dispose();
    return { width: size.x, top: box.max.y, ring };
  }
  const basic = drawn("basic");
  assert.equal(basic.ring.length, 0);
  for (const kind of BOSSES) {
    const boss = drawn(kind);
    assert.ok(Math.abs(boss.width / basic.width - 1.25) < 0.01, `${kind} width ${boss.width / basic.width}`);
    assert.ok(Math.abs(boss.top / basic.top - 1.6) < 0.01, `${kind} height ${boss.top / basic.top}`);
    assert.equal(boss.ring.length, 1);
  }
});

test("the rail strip fills from breech to muzzle over the aim time of the telegraph", () => {
  const slice = createSlice({ player: { x: 0, y: -12, invincible: 99 }, rng: () => 0.99 });
  const enemy = spawnEnemy(slice, {
    variant: "rail", x: 0, y: 0, direction: "up", directionChangeTime: 99, thinkTime: 0, speed: 0,
  });
  const tank = modelFor(enemy);
  tank.sync(enemy);
  assert.equal(named(tank, "RailStrip").length, 0);

  const samples = [];
  const sample = () => {
    tank.sync(enemy);
    if (enemy.attack?.stage !== "aim") return;
    const [strip] = named(tank, "RailStrip");
    samples.push({
      expected: 1 - enemy.attack.remaining / enemy.attack.duration,
      length: strip ? strip.scale.z : 0,
      breech: strip ? strip.position.z : null,
    });
  };
  assert.ok(stepUntil(slice, () => enemy.attack?.stage === "recover", sample));
  assert.ok(samples.length > 60, "the aim lasts over a second of frames");
  for (let i = 1; i < samples.length; i += 1) {
    assert.ok(samples[i].length > samples[i - 1].length, "the strip only grows");
    assert.equal(samples[i].breech, samples.at(-1).breech, "the breech end stays put");
  }
  const full = samples.at(-1).length / samples.at(-1).expected;
  for (const entry of samples) assert.ok(Math.abs(entry.length - entry.expected * full) < 1e-6);
  assert.ok(samples.at(-1).length > full * 0.95);
  assert.equal(named(tank, "RailStrip").length, 0, "the strip is gone after the shot");
  tank.dispose();
});

test("the marshal's warheads leave on launch and return as the missile reloads", () => {
  const slice = createSlice({ player: { x: 0, y: -12, invincible: 99 }, rng: () => 0.99 });
  const enemy = spawnEnemy(slice, { variant: "boss", encounter: "marshal", x: 0, y: 0, direction: "up" });
  const tank = modelFor(enemy);
  const loaded = () => named(tank, "Warhead").length;
  tank.sync(enemy);
  assert.equal(loaded(), MARSHAL_WARHEADS);

  enemy.health = BOSS_DUELS.marshal.thresholds[0];
  assert.ok(stepUntil(slice, () => slice.missiles.length > 0, () => tank.sync(enemy)));
  assert.equal(loaded(), 0, "the rack empties when the missile leaves");

  const seen = [loaded()];
  assert.ok(stepUntil(slice, () => enemy.missileCooldown <= 0, () => {
    tank.sync(enemy);
    assert.equal(loaded(), marshalWarheadsFor(enemy));
    if (loaded() !== seen.at(-1)) seen.push(loaded());
  }, BOSS_AI.missileFireRate + 4));
  tank.sync(enemy);
  if (loaded() !== seen.at(-1)) seen.push(loaded());
  assert.deepEqual(seen, [0, 1, 2, 3, 4]);
  tank.dispose();
});

test("each health threshold removes a set of armour panels, read from the duel phase", () => {
  for (const kind of BOSSES) {
    const tank = createTankModel(kind);
    const sets = BOSS_DUELS[kind].thresholds.length;
    for (let phase = 0; phase <= sets; phase += 1) {
      tank.sync({ duel: { phase } });
      assert.equal(named(tank, "ArmorPanels").length, sets - phase, `${kind} phase ${phase}`);
    }
    assert.equal(tank.sync({ duel: { phase: sets } }), false);
    assert.equal(tank.sync({ duel: { phase: 0 } }), true);
    assert.equal(named(tank, "ArmorPanels").length, sets);
    tank.dispose();
  }
});

test("setWeak lights and darkens each boss core without touching other tanks", () => {
  const other = createTankModel("guard");
  for (const kind of BOSSES) {
    const tank = createTankModel(kind);
    const [core] = named(tank, "WeakCore");
    assert.equal(core.material.emissiveIntensity, 0);
    assert.equal(tank.setWeak(true), true);
    assert.ok(core.material.emissiveIntensity > 1);
    assert.equal(named(other, "WeakCore")[0].material.emissiveIntensity, 0);
    assert.equal(tank.setWeak(true), false);
    assert.equal(tank.setWeak(false), true);
    assert.equal(core.material.emissiveIntensity, 0);
    tank.dispose();
  }
  other.dispose();
  for (const kind of ["player", "basic", "boss", ...SPECIALISTS]) {
    const tank = createTankModel(kind);
    assert.equal(tank.setWeak(true), false);
    tank.dispose();
  }
});

test("specialist and boss scorch is absent at full health and added only when damaged", () => {
  for (const kind of [...SPECIALISTS, ...BOSSES]) {
    const tank = createTankModel(kind);
    assert.equal(named(tank, "ScorchOverlay").length, 0);
    tank.setDamage(1, 2);
    assert.equal(named(tank, "ScorchOverlay").length, 1);
    tank.setDamage(2, 2);
    assert.equal(named(tank, "ScorchOverlay").length, 0);
    tank.dispose();
  }
});
