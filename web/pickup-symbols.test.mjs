import assert from "node:assert/strict";
import test from "node:test";
import { PICKUPS } from "../slice/encounters.mjs";
import { BONUS_VISUALS } from "../slice/game-slice.mjs";
import { createPickupGlyph } from "./pickup-symbols.mjs";

test("every pickup type builds a non-empty glyph", () => {
  for (const type of PICKUPS) {
    const glyph = createPickupGlyph(type);
    assert.equal(glyph.name, `PickupGlyph_${type}`);
    assert.ok(glyph.children.length > 0, `${type} glyph is empty`);
    for (const mesh of glyph.children) {
      assert.equal(mesh.castShadow, false);
      assert.equal(mesh.receiveShadow, false);
    }
  }
});

test("the carrier rewards draw stacked shells and an eagle in a battlement", () => {
  const shells = createPickupGlyph("heavy-shell");
  assert.equal(shells.children.length, 3);
  assert.deepEqual(
    shells.children.map((mesh) => mesh.position.x).sort((a, b) => a - b),
    [-0.15, 0, 0.15],
  );
  assert.ok(shells.children.every((mesh) => mesh.geometry.height > 0.2));

  const ward = createPickupGlyph("eagle-ward");
  assert.equal(ward.children.length, 7);
  const merlons = ward.children.slice(1, 4);
  assert.deepEqual(
    merlons.map((mesh) => mesh.position.x),
    [-0.19, 0, 0.19],
  );
  assert.ok(merlons.every((mesh) => mesh.geometry.height > 0.1));
  const eagle = ward.children.slice(4);
  assert.deepEqual(eagle.map((mesh) => mesh.position.x), [0, -0.14, 0.14]);
  assert.ok(eagle.every((mesh) => mesh.position.y > merlons[0].position.y));
});

test("glyph colors follow the shared bonus visuals and unknown types stay empty", () => {
  for (const type of PICKUPS) {
    const glyph = createPickupGlyph(type);
    const expected = BONUS_VISUALS[type].color;
    assert.ok(glyph.children.some((mesh) => mesh.material.color === expected), `${type} uses its visual color`);
  }
  assert.equal(createPickupGlyph("rail-gun").children.length, 0);
});
