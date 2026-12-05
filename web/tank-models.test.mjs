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

    assert.equal(tank.setCarrier("eagle-ward"), true);
    assert.equal(badgeShown(badge), true);
    assert.equal(tank.hasCarrier(), true);
    assert.ok(glyphOf(tank).children.length > 0, "the reward glyph is attached");

    assert.equal(tank.setCarrier("eagle-ward"), false, "same reward is a no-op");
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
  tank.setCarrier("eagle-ward");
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
