import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";

import { SPECIALISTS, UNITS } from "../slice/tuning.mjs";
import { STAKES } from "../slice/stakes.mjs";
import { SPECIALIST_FX, createSpecialistFx } from "./arena/specialist-fx.mjs";
import { UNIT_BULK } from "./arena/explosions.mjs";
import { ENEMY_VIEW_KINDS } from "./arena/tank-view.mjs";
import { cueForEvent } from "./audio.mjs";
import { ICON_NAMES } from "./icons.mjs";
import { ENEMY_LOOKS, resultsModel } from "./stage-flow.mjs";

function meshesIn(scene) {
  const out = [];
  scene.traverse((node) => {
    if (node.isMesh && node.visible) out.push(node);
  });
  return out;
}

const pose = (id, x, y) => ({ id, x, y, h: 0 });

test("a ward follows its tank, bursts when it is spent and is put away", () => {
  const scene = new Scene();
  const fx = createSpecialistFx(scene);
  const tank = { id: 4, unit: "basic", sp: 3, absorb: true, warder: 9 };
  fx.frame({ time: 1, enemies: [tank], poses: [pose(4, 2, 3), pose(9, 5, 3)], events: [{ type: "ward-raised", enemy: 4, by: 9 }] });
  assert.deepEqual([fx.snapshot().wards, fx.snapshot().links], [1, 1]);
  fx.frame({ time: 1.3, enemies: [tank], poses: [pose(4, 6, 1), pose(9, 5, 3)], events: [] });
  const bubble = meshesIn(scene).find((m) => m.name.startsWith("fx:arena:ward"));
  assert.deepEqual([bubble.position.x, bubble.position.z], [6, 1]);
  assert.ok(bubble.scale.x > 1.5 && bubble.castShadow === false);
  const shell = { id: 5, unit: "basic", sp: 3, absorb: true };
  fx.frame({ time: 1.4, enemies: [{ ...tank, absorb: false }, shell], poses: [pose(4, 6, 1), pose(5, 0, 0)], events: [] });
  assert.equal(fx.snapshot().started.pops, 1);
  assert.equal(fx.snapshot().wards, 0, "a pickup shield is not a ward");
  assert.ok(meshesIn(scene).includes(bubble), "the burst stays for a moment");
  fx.frame({ time: 1.9, enemies: [], poses: [], events: [] });
  assert.equal(meshesIn(scene).length, 0);
});

test("a mend shows a green line between the two trucks and an armed ram shows its blast radius", () => {
  const scene = new Scene();
  const fx = createSpecialistFx(scene, { height: () => 0.5 });
  const ram = { id: 7, unit: "ram", sp: 4, fuse: SPECIALISTS.ram.fuse };
  const poses = [pose(1, 0, 0), pose(2, 4, 0), pose(7, 9, 9)];
  fx.frame({ time: 2, enemies: [ram], poses, events: [{ type: "unit-mended", enemy: 1, by: 2 }] });
  const link = meshesIn(scene).find((m) => m.name.startsWith("fx:arena:link"));
  assert.equal(link.material.color.getHex?.() ?? link.material.color, SPECIALIST_FX.link.mend);
  assert.ok(Math.abs(link.scale.z - 4) < 1e-9);
  const ring = meshesIn(scene).find((m) => m.name.startsWith("fx:arena:fuse"));
  assert.equal(ring.scale.x, SPECIALISTS.ram.blast);
  assert.ok(ring.position.y > 0.5);
  const calm = ring.material.emissiveIntensity;
  fx.frame({ time: 2.7, enemies: [{ ...ram, fuse: 0.05 }], poses, events: [] });
  assert.ok(ring.material.emissiveIntensity > calm);
  assert.equal(fx.snapshot().links, 0);
  fx.frame({ time: 2.8, enemies: [], poses, events: [] });
  assert.equal(meshesIn(scene).length, 0);
});

test("the effect pools stay bounded and clear hides everything", () => {
  const scene = new Scene();
  const fx = createSpecialistFx(scene);
  const enemies = Array.from({ length: 12 }, (_, id) => ({ id, unit: id < 6 ? "basic" : "ram", sp: 4, ...(id < 6 ? { absorb: true, warder: 99 } : { fuse: 0.5 }) }));
  const poses = enemies.map((t) => pose(t.id, t.id, 0));
  fx.frame({ time: 0, enemies, poses, events: Array.from({ length: 9 }, (_, k) => ({ type: "unit-mended", enemy: k, by: k + 1 })) });
  const { pool } = fx.snapshot();
  assert.deepEqual(pool, { wards: SPECIALIST_FX.ward.cap, links: SPECIALIST_FX.link.cap, fuses: SPECIALIST_FX.fuse.cap });
  fx.clear();
  assert.equal(meshesIn(scene).length, 0);
  assert.deepEqual([fx.snapshot().wards, fx.snapshot().links, fx.snapshot().fuses], [0, 0, 0]);
});

test("every enemy unit has a view, a results row, an icon, a bulk and sounds for what it does", () => {
  const roster = Object.keys(UNITS).filter((unit) => UNITS[unit].roles.length > 0);
  for (const unit of roster) {
    assert.ok(ENEMY_VIEW_KINDS.includes(unit), `${unit} view`);
    assert.ok(UNIT_BULK[unit] > 0, `${unit} bulk`);
    assert.ok(STAKES.score[unit] > 0, `${unit} score`);
  }
  for (const kind of Object.keys(STAKES.score)) {
    assert.ok(ENEMY_LOOKS[kind], `${kind} look`);
    assert.ok(ICON_NAMES.includes(ENEMY_LOOKS[kind].icon), `${kind} icon`);
  }
  const kills = Object.fromEntries(Object.keys(STAKES.score).map((kind) => [kind, 1]));
  const model = resultsModel({ stats: { bonuses: {}, stageScore: 0, stars: 1, timeSeconds: 60 }, tally: { kills, bestChain: 1, chainBonus: 0 }, score: 0 });
  assert.equal(model.rows.length, Object.keys(STAKES.score).length + 1);
  const aces = resultsModel({ stats: { bonuses: {}, stageScore: 0, stars: 1, timeSeconds: 60 }, tally: { kills: {}, bestChain: 1, chainBonus: 0, aces: 2, aceBonus: 400 }, score: 0 });
  assert.deepEqual(aces.rows.map((row) => [row.key, row.count, row.value]), [["aces", 2, 400], ["chain", null, 0]]);
  assert.equal(cueForEvent({ type: "tank-hit", faction: "enemy", absorbed: true, blocked: true, cause: "shell" }), "ward-absorb");
  for (const type of ["ward-raised", "ward-dropped", "unit-mended", "ram-armed", "ram-blast"]) assert.ok(cueForEvent({ type }), type);
});
