import assert from "node:assert/strict";
import test from "node:test";

import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { circleContact, pointInShape, queryCircle } from "./geom.mjs";
import { homeOf, towerOf } from "./launch-tower.mjs";
import { compiledArena } from "./game-slice.mjs";
import { createWorld, heightAt } from "./kinematics.mjs";
import { SUPPORT } from "./tuning.mjs";

test("every stage has a launch tower beside its base, on open ground clear of walls and marks", () => {
  const { foot, near, far } = SUPPORT.tower;
  for (const { number, stage } of ARENA_REGISTRY) {
    const compiled = compiledArena(stage.arena);
    const tower = towerOf(stage, compiled);
    const home = homeOf(stage, compiled.markers);
    const away = Math.hypot(tower.x - home[0], tower.y - home[1]);
    assert.ok(away >= near - 1e-9 && away <= far + 1e-9, `stage ${number}: ${away.toFixed(1)} m from its base`);
    const world = createWorld(compiled);
    const walls = [];
    queryCircle(world.hash, tower.x, tower.y, foot, walls);
    assert.ok(walls.every((id) => circleContact({ nx: 0, ny: 0 }, world.shapes[id], tower.x, tower.y, foot) <= 0), `stage ${number}: a wall in the tower`);
    assert.ok(compiled.water.every((w) => !pointInShape(w.shape, tower.x, tower.y)), `stage ${number}: a tower in the water`);
    assert.equal(tower.h, heightAt(world, tower.x, tower.y));
    for (const at of [compiled.markers.start, ...compiled.markers.gates.map((g) => g.at), ...(compiled.markers.objectives ?? []).map((o) => o.at)]) {
      assert.ok(Math.hypot(at[0] - tower.x, at[1] - tower.y) >= SUPPORT.tower.clear, `stage ${number}: a mark under the tower`);
    }
    assert.equal(towerOf(stage, compiled), tower, "found once per stage");
  }
});

test("the base is the beacon to defend, the own headquarters in a push, and the start elsewhere", () => {
  const markers = { start: [1, 2], beacon: [3, 4] };
  const stage = (objective) => ({ phases: [{ objective }] });
  assert.deepEqual(homeOf(stage({ kind: "defend" }), markers), [3, 4]);
  assert.deepEqual(homeOf(stage({ kind: "push", own: { hq: { at: [5, 6] } } }), markers), [5, 6]);
  for (const kind of ["escort", "breach", "hold", "hunt"]) assert.deepEqual(homeOf(stage({ kind }), markers), [1, 2]);
});
