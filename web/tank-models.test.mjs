import assert from "node:assert/strict";
import test from "node:test";
import { TANK_KINDS, createTankModel } from "./tank-models.mjs";

function badgeOf(tank) {
  return tank.model.children.find((child) => child.name.startsWith("CarrierBadge_"));
}

function glyphOf(tank) {
  const badge = badgeOf(tank);
  return badge?.children.find((child) => child.name.startsWith("CarrierGlyph_"));
}

function badgeShown(badge) {
  let shown = false;
  const visit = (node) => {
    if (node._type !== "Group" && node.visible) shown = true;
    for (const child of node.children ?? []) visit(child);
  };
  visit(badge);
  return shown;
}

test("every tank kind carries a hidden badge that arms only for valid rewards", () => {
  for (const kind of TANK_KINDS) {
    const tank = createTankModel(kind);
    const badge = badgeOf(tank);
    assert.ok(badge, `${kind} has a carrier badge`);
    assert.equal(badgeShown(badge), false);
    assert.equal(tank.hasCarrier(), false);

    assert.equal(tank.setCarrier("beacon-ward"), true);
    assert.equal(badgeShown(badge), true);
    assert.equal(tank.hasCarrier(), true);
    assert.ok(glyphOf(tank).children.length > 0, "the reward glyph is attached");

    assert.equal(tank.setCarrier("beacon-ward"), false, "same reward is a no-op");
    assert.equal(tank.setCarrier("heavy-shell"), true, "a new reward swaps the glyph");
    assert.equal(tank.setCarrier(null), true);
    assert.equal(badgeShown(badge), false);
    assert.equal(tank.hasCarrier(), false);
    assert.equal(tank.setCarrier(null), false);
    assert.equal(tank.setCarrier("rail-gun"), false, "unknown rewards never arm");
    tank.dispose();
  }
});

test("the carrier glyph spins and bobs while armed and freezes when cleared", () => {
  const tank = createTankModel("basic");
  tank.setCarrier("beacon-ward");
  const glyph = glyphOf(tank);
  const spinBefore = glyph.rotation.y;
  const bobBefore = glyph.position.y;
  assert.equal(tank.update(0.5), true);
  assert.notEqual(glyph.rotation.y, spinBefore);
  assert.notEqual(glyph.position.y, bobBefore);
  tank.setCarrier(null);
  const frozenSpin = glyph.rotation.y;
  const frozenBob = glyph.position.y;
  tank.update(0.5);
  assert.equal(glyph.rotation.y, frozenSpin);
  assert.equal(glyph.position.y, frozenBob);
  tank.dispose();
});

function meshNamed(root, prefix) {
  let found = null;
  (function walk(node) {
    if (found) return;
    if (node._type === "Mesh" && node.name.startsWith(prefix)) {
      found = node;
      return;
    }
    for (const child of node.children ?? []) walk(child);
  })(root);
  return found;
}

function meshesNamed(root, prefix) {
  const found = [];
  (function walk(node) {
    if (node._type === "Mesh" && node.name.startsWith(prefix)) found.push(node);
    for (const child of node.children ?? []) walk(child);
  })(root);
  return found;
}

function meshCount(root) {
  let count = 0;
  (function walk(node) {
    if (node._type === "Mesh") count += 1;
    for (const child of node.children ?? []) walk(child);
  })(root);
  return count;
}

test("classic tanks use faction hulls, type accents and one shared 128 pixel albedo atlas", () => {
  const expectedHulls = {
    player: 0xf2b824,
    basic: 0x7d95b5,
    fast: 0x7d95b5,
    power: 0x7d95b5,
    armor: 0x7d95b5,
  };
  const expectedTypes = {
    player: 0x1fc0b2,
    basic: 0xc9c2ad,
    fast: 0x2ed3d0,
    power: 0xe0453a,
    armor: 0xc8b432,
  };
  for (const [kind, hull] of Object.entries(expectedHulls)) {
    const tank = createTankModel(kind);
    const chassis = meshNamed(tank.root, "Chassis_");
    const turret = meshNamed(tank.root, "TurretBase_");
    const track = meshNamed(tank.root, "LeftTrack_");
    const details = meshNamed(tank.root, "TypeDetails_");
    assert.equal(chassis.material.color, hull, `${kind} hull colour`);
    assert.equal(chassis.material.emissive, hull, `${kind} hull glows in its own colour`);
    assert.ok(chassis.material.emissiveIntensity > 0 && chassis.material.emissiveIntensity < 1, `${kind} hull glow stays below a flash`);
    assert.equal(details.material.color, expectedTypes[kind], `${kind} type colour`);
    assert.equal(details.material.emissive, expectedTypes[kind], `${kind} emissive marker colour`);
    assert.ok(chassis.material.map, `${kind} hull has the atlas`);
    assert.equal(chassis.material.map, turret.material.map);
    assert.equal(chassis.material.map, track.material.map);
    assert.equal(chassis.material.map.width, 128);
    assert.equal(chassis.material.map.height, 128);
    tank.dispose();
  }
});

test("classic silhouettes carry their type-specific shape tells within the baseline mesh budget", () => {
  const baseline = { player: 13, basic: 13, fast: 14, power: 14, armor: 16 };
  for (const [kind, maximum] of Object.entries(baseline)) {
    const tank = createTankModel(kind);
    assert.ok(meshCount(tank.root) <= maximum, `${kind} mesh count ${meshCount(tank.root)} exceeds ${maximum}`);
    assert.ok(meshNamed(tank.root, "Headlamps_"), `${kind} has merged headlamps`);
    assert.ok(meshNamed(tank.root, "TypeDetails_"), `${kind} has merged type details`);
    tank.dispose();
  }
  const player = createTankModel("player");
  assert.ok(meshNamed(player.root, "PlayerStar_"), "player carries the white roof star");
  assert.equal(meshNamed(player.root, "PlayerStar_").material.color, 0xffffff);
  player.dispose();
  const fast = createTankModel("fast");
  assert.ok(meshNamed(fast.root, "FastRearFins_"), "fast carries rear fins");
  assert.equal(fast.model.scale.x, 0.85);
  fast.dispose();
  const power = createTankModel("power");
  const barrel = meshNamed(power.root, "Barrel_");
  assert.equal(barrel.scale.y, 1.26, "power keeps the long barrel");
  assert.equal(power.model.scale.x, 1.05);
  power.dispose();
  const armor = createTankModel("armor");
  assert.ok(meshNamed(armor.root, "ArmorShell_"), "armor carries merged skirts and front plate");
  assert.equal(armor.model.scale.x, 1.12);
  armor.dispose();
});

test("classic damage appears as a scorch layer at two thirds and smoke at one third without a red tint", () => {
  for (const kind of ["player", "basic", "fast", "power", "armor"]) {
    const tank = createTankModel(kind);
    const chassis = meshNamed(tank.root, "Chassis_");
    const originalColor = chassis.material.color;
    const scorch = meshNamed(tank.root, "ScorchOverlay_");
    assert.ok(scorch, `${kind} has a scorch layer`);
    assert.equal(scorch.visible, false);
    assert.equal(tank.hasSmoke(), false);

    tank.setDamage(2, 3);
    assert.equal(scorch.visible, true, `${kind} scorches at two thirds health`);
    assert.equal(tank.hasSmoke(), false, `${kind} does not smoke at two thirds health`);
    assert.equal(chassis.material.color, originalColor, `${kind} keeps faction colour instead of a red tint`);

    tank.setDamage(1, 3);
    assert.equal(scorch.visible, true);
    assert.equal(tank.hasSmoke(), true, `${kind} smokes at one third health`);
    assert.equal(chassis.material.color, originalColor);

    tank.setDamage(3, 3);
    assert.equal(scorch.visible, false);
    assert.equal(tank.hasSmoke(), false);
    tank.dispose();
  }
});

test("the transparent scorch card uses the WebKit-safe uv2 layout", () => {
  const tank = createTankModel("basic");
  const scorch = meshNamed(tank.root, "ScorchOverlay_");
  const position = scorch.geometry.getAttribute("position");
  const uv = scorch.geometry.getAttribute("uv");
  const uv2 = scorch.geometry.getAttribute("uv2");
  assert.ok(position && uv && uv2);
  assert.equal(uv2.count, position.count);
  assert.equal(uv2.array.length, position.count * 2);
  assert.equal(scorch.geometry._toJSON().shape, "custom_mesh");
  assert.equal(scorch.material.transparent, true);
  tank.dispose();
});

test("flash and kick stay invisible until called and decay back to rest", () => {
  const tank = createTankModel("basic");
  const chassis = meshNamed(tank.root, "Chassis_");
  const resting = chassis.material.emissive;
  const restingIntensity = chassis.material.emissiveIntensity;
  assert.equal(resting, chassis.material.color);
  assert.equal(tank.model.rotation.x, 0);
  assert.equal(tank.model.rotation.z, 0);

  assert.equal(tank.flash(1), true);
  assert.equal(chassis.material.emissive, 0xffffff);
  const flashing = chassis.material.emissiveIntensity;
  assert.ok(flashing > 1);
  tank.update(0.1);
  assert.ok(chassis.material.emissiveIntensity < flashing);
  for (let i = 0; i < 8; i += 1) tank.update(0.1);
  assert.equal(chassis.material.emissive, resting);
  assert.equal(chassis.material.emissiveIntensity, restingIntensity);

  assert.equal(tank.kick(0, 0), false);
  assert.equal(tank.model.rotation.x, 0);
  assert.equal(tank.model.rotation.z, 0);
  assert.equal(tank.kick(1, 0), true);
  assert.notEqual(tank.model.rotation.z, 0);
  tank.update(0.1);
  const rocking = Math.abs(tank.model.rotation.z);
  assert.ok(rocking > 0);
  for (let i = 0; i < 4; i += 1) tank.update(0.1);
  assert.equal(tank.model.rotation.x, 0);
  assert.equal(tank.model.rotation.z, 0);
  tank.dispose();
});

test("a timed flash holds white for its duration and then clears", () => {
  const tank = createTankModel("basic");
  const chassis = meshNamed(tank.root, "Chassis_");
  const resting = chassis.material.emissive;
  assert.equal(tank.flash(1.5, 0.08), true);
  assert.equal(chassis.material.emissive, 0xffffff);
  tank.update(0.05);
  assert.equal(chassis.material.emissive, 0xffffff);
  tank.update(0.031);
  assert.equal(chassis.material.emissive, resting);
  tank.dispose();
});
