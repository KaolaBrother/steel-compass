import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createCampaign, restoreCampaignSnapshot } from "./campaign.mjs";
import { hydrateCampaignSnapshot } from "./campaign-snapshot.mjs";
import { BONUS_EFFECT, applyBonusEffect, createSlice, stepSlice } from "./game-slice.mjs";
import { ACTIONS } from "./screens.mjs";
import { STAGES } from "./stage-layouts.mjs";
import { fortressIntact } from "./stakes.mjs";
import { stage3MidFightOnCurrentContent } from "./fixtures/stage3-current.mjs";

const DT = 1 / 30;
const RING = ["5,12", "7,12", "5,11", "6,11", "7,11"].sort();

function quietSlice(level = 1) {
  return createSlice({
    stage: STAGES[level - 1],
    wave: { remaining: 0, spawns: [], playerSpawn: { x: -12, y: -12 }, completeDelay: 999 },
    player: { invincible: 0 },
  });
}

function run(target, seconds, action = {}) {
  const events = [];
  for (let step = 0; step < Math.round(seconds / DT); step += 1) {
    events.push(...(target.step ? target.step(action, DT) : stepSlice(target, action, DT)));
  }
  return events;
}

function ring(slice) {
  return RING.map((key) => slice.stage.walls.get(key));
}

function kinds(events) {
  return events.filter((event) => event.type === "wall-kind-changed");
}

function cellKeys(event) {
  return event.cells.map((cell) => `${cell.column},${cell.row}`).sort();
}

function shootCasing(slice) {
  const casing = slice.stage.walls.get("6,11");
  return [
    ...stepSlice(slice, { fireShot: { x: casing.x, y: casing.y - 2, direction: "down", faction: "enemy", damage: 1 } }, DT),
    ...run(slice, 0.4),
  ];
}

test("the fortify pickup turns the ring to steel and announces the cells, kind and end time", () => {
  const slice = quietSlice();
  const events = applyBonusEffect(slice, "eagle-ward");
  const [changed] = kinds(events);
  assert.deepEqual(cellKeys(changed), RING);
  assert.equal(changed.kind, "steel");
  assert.equal(changed.until, BONUS_EFFECT.fortifyDuration);
  assert.equal(BONUS_EFFECT.fortifyDuration, 12);
  assert.equal(slice.eagleWard, true);
  for (const wall of ring(slice)) {
    assert.equal(wall.element, "steel");
    assert.equal(wall.alive, true);
    assert.equal(wall.destructible, false);
  }
});

test("a shell fired at a fortified ring cell leaves it standing", () => {
  const slice = quietSlice();
  applyBonusEffect(slice, "eagle-ward");
  const events = shootCasing(slice);
  const hit = events.find((event) => event.type === "wall-hit" && event.column === 6 && event.row === 11);
  assert.equal(hit.element, "steel");
  assert.equal(hit.damaged, false);
  assert.equal(slice.stage.walls.get("6,11").alive, true);
});

test("fortify ends after 12 s and the ring returns as whole brick", () => {
  const slice = quietSlice();
  applyBonusEffect(slice, "eagle-ward");
  assert.deepEqual(kinds(run(slice, 11.9)), []);
  assert.ok(ring(slice).every((wall) => wall.element === "steel"));
  const [changed] = kinds(run(slice, 0.2));
  assert.equal(changed.kind, "brick");
  assert.deepEqual(cellKeys(changed), RING);
  assert.ok(Math.abs(changed.until - 12) < DT * 1.5);
  assert.equal(slice.fortify, null);
  for (const wall of ring(slice)) {
    assert.equal(wall.element, "brick");
    assert.equal(wall.health, 2);
    assert.equal(wall.alive, true);
  }
  assert.equal(slice.eagleWard, true);
  assert.equal(fortressIntact(slice.stage), true);
});

test("fortify rebuilds destroyed and damaged ring cells and repairs them as brick afterwards", () => {
  const slice = quietSlice();
  shootCasing(slice);
  shootCasing(slice);
  assert.equal(slice.stage.walls.get("6,11").alive, false);
  slice.stage.walls.get("5,11").health = 1;
  applyBonusEffect(slice, "eagle-ward");
  assert.ok(ring(slice).every((wall) => wall.element === "steel" && wall.alive));
  run(slice, 12.1);
  assert.ok(ring(slice).every((wall) => wall.element === "brick" && wall.alive && wall.health === 2));
});

test("a second pickup refills the 12 s window", () => {
  const slice = quietSlice();
  applyBonusEffect(slice, "eagle-ward");
  run(slice, 8);
  applyBonusEffect(slice, "eagle-ward");
  run(slice, 11.9);
  assert.ok(ring(slice).every((wall) => wall.element === "steel"));
  run(slice, 0.2);
  assert.ok(ring(slice).every((wall) => wall.element === "brick"));
});

test("a destroyed ring cell with a tank on it changes only after the tank leaves", () => {
  const slice = quietSlice();
  const wall = slice.stage.walls.get("5,11");
  wall.alive = false;
  slice.player.x = wall.x;
  slice.player.y = wall.y;
  const first = kinds(applyBonusEffect(slice, "eagle-ward"));
  assert.ok(!cellKeys(first[0]).includes("5,11"));
  assert.equal(wall.element, "brick");
  slice.player.x = -12;
  slice.player.y = -12;
  const late = kinds(run(slice, DT));
  assert.deepEqual(cellKeys(late[0]), ["5,11"]);
  assert.equal(wall.element, "steel");

  wall.alive = false;
  slice.player.x = wall.x;
  slice.player.y = wall.y;
  run(slice, 12.5);
  assert.equal(wall.alive, false);
  assert.deepEqual(slice.fortify.cells, ["5,11"]);
  slice.player.x = -12;
  slice.player.y = -12;
  run(slice, DT);
  assert.equal(slice.fortify, null);
  assert.equal(wall.element, "brick");
  assert.equal(wall.alive, true);
});

function fortifiedCampaign() {
  const campaign = createCampaign({ enemySeed: 0x5150 });
  campaign.action({ type: ACTIONS.start });
  applyBonusEffect(campaign.slice, "eagle-ward");
  run(campaign, 5);
  return campaign;
}

test("a mid-fortify save hydrates with the remaining time and reverts on schedule", () => {
  const live = fortifiedCampaign();
  live.slice.stage.walls.get("5,11").missileHits = 1;
  const wire = JSON.parse(JSON.stringify(live.capture()));
  const restored = restoreCampaignSnapshot(wire);
  assert.equal(hydrateCampaignSnapshot(wire).stageStart, false);
  assert.ok(Math.abs(restored.slice.fortify.timer - 7) < DT * 1.5);
  assert.ok(ring(restored.slice).every((wall) => wall.element === "steel"));
  assert.equal(restored.slice.stage.walls.get("5,11").missileHits, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(restored.capture())), wire);
  const a = run(live, 8);
  const b = run(restored, 8);
  assert.deepEqual(b, a);
  assert.equal(kinds(a).at(-1).kind, "brick");
  assert.ok(ring(restored.slice).every((wall) => wall.element === "brick" && wall.health === 2));
});

test("the same seed and inputs give the same event log through a fortify", () => {
  const first = fortifiedCampaign();
  const second = fortifiedCampaign();
  assert.deepEqual(run(first, 30), run(second, 30));
});

test("a saved eagle-shield carrier and drop are read as rapid-fire", () => {
  const fixture = stage3MidFightOnCurrentContent();
  fixture.slice.enemies[0].carrier = "eagle-shield";
  const droppedFixture = stage3MidFightOnCurrentContent();
  droppedFixture.slice.bonuses.push({ id: "bonus-legacy", x: 0, y: 0, type: "eagle-shield", lifetime: 10, collected: false, age: 0, spin: 0, bob: 0, visible: true });
  const carried = hydrateCampaignSnapshot(fixture);
  const dropped = hydrateCampaignSnapshot(droppedFixture);
  assert.equal(carried.stageStart, false);
  assert.equal(carried.slice.enemies[0].carrier, "rapid-fire");
  assert.equal(dropped.slice.bonuses[0].type, "rapid-fire");
  assert.equal(carried.slice.fortify, null);
});
