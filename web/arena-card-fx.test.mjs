import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";

import { STAGE_05_ENCOUNTER } from "../slice/arenas/stage-05.mjs";
import { moraleOf } from "../slice/game-slice.mjs";
import { CARDS } from "../slice/upgrades.mjs";
import { CARD_FX, cardsAhead, createCardFx } from "./arena/card-fx.mjs";
import { createExplosions } from "./arena/explosions.mjs";
import { createArenaSession, hudInput } from "./arena/session.mjs";
import { cueForEvent } from "./audio.mjs";
import { feelForEvent } from "./feel.mjs";
import { createFirePool } from "./arena/fires.mjs";
import { createPickupFx } from "./pickup-fx.mjs";

const HIGH = { preset: { name: "high", pulses: false } };
const OLD = CARDS.filter((card) => card.after === undefined && card.support === undefined).map((card) => card.id);

function field() {
  const scene = new Scene();
  const explosions = createExplosions(scene, { quality: HIGH });
  const fx = createCardFx(scene, { explosions });
  return { scene, explosions, fx, nodes: count(scene) };
}

function count(scene) {
  let n = 0;
  scene.traverse(() => {
    n += 1;
  });
  return n;
}

const pose = (id, x, y) => ({ id, x, y, h: 0 });

function state({ enemies = [], allies = [], stand = false, time = 1 } = {}) {
  return { time, alive: true, player: { id: 0, sp: 2, stand, fx: 0, fy: -1 }, enemies, allies };
}

test("every card event shows a ring for a moment and adds no node", () => {
  const { scene, fx, nodes } = field();
  const events = [
    { type: "chain-blast", x: 1, y: 2, blast: 3 },
    { type: "shock-wave", x: 0, y: 0, radius: 8 },
    { type: "salvage-repaired", x: 0, y: 0 },
    { type: "pickup-pulled", x: 4, y: 1 },
    { type: "armour-hit", x: 5, y: 1, flank: true },
    { type: "armour-hit", x: 6, y: 1 },
  ];
  fx.frame({ dt: 0.05, state: state(), poses: [pose(0, 0, 0)], events });
  assert.equal(fx.snapshot().rings, 5, "a hit without the card shows nothing");
  assert.equal(fx.snapshot().ring, 5);
  fx.frame({ dt: 0.4, state: state({ time: 1.4 }), poses: [pose(0, 0, 0)] });
  assert.ok(fx.snapshot().plus > 0, "the repair shows its signs");
  fx.frame({ dt: 1, state: state({ time: 2.4 }), poses: [pose(0, 0, 0)] });
  assert.deepEqual([fx.snapshot().ring, fx.snapshot().plus], [0, 0]);
  assert.equal(count(scene), nodes);
});

test("a burning tank throws flames, and a tank that is not alight does not", () => {
  const { scene, fx, explosions, nodes } = field();
  const alight = { id: 3, unit: "basic", sp: 3, burn: { until: 9, tick: 2 } };
  const poses = [pose(0, 0, 0), pose(3, 4, 4), pose(4, 8, 8)];
  for (let k = 0; k < 60; k += 1) {
    fx.frame({ dt: 1 / 60, state: state({ enemies: [{ id: 4, unit: "basic", sp: 3 }], time: 1 + k / 60 }), poses });
    explosions.step(1 / 60);
  }
  assert.equal(explosions.snapshot().started.flames, 0);
  for (let k = 0; k < 60; k += 1) {
    fx.frame({ dt: 1 / 60, state: state({ enemies: [alight], time: 2 + k / 60 }), poses });
    explosions.step(1 / 60);
  }
  assert.ok(explosions.snapshot().started.flames >= 10 && explosions.snapshot().started.flames <= 14);
  assert.equal(count(scene), nodes);
});

test("the last stand rings the player and lights the exhaust until it ends", () => {
  const { fx, explosions } = field();
  fx.frame({ dt: 1 / 60, state: state({ stand: true }), poses: [pose(0, 2, 2)] });
  assert.equal(fx.snapshot().ring, 1);
  assert.equal(explosions.snapshot().started.flames, 1);
  fx.frame({ dt: 1 / 60, state: state({ stand: false }), poses: [pose(0, 2, 2)] });
  assert.equal(fx.snapshot().ring, 0);
  fx.frame({ dt: 1 / 60, state: { ...state({ stand: true }), alive: false }, poses: [] });
  assert.equal(fx.snapshot().ring, 0);
});

test("the morale sign stands over the friends in reach only", () => {
  const { fx } = field();
  const allies = [{ id: 5, sp: 4, x: 3, y: 0 }, { id: 6, sp: 4, x: 30, y: 0 }, { id: 7, sp: 0, x: 1, y: 0 }, { id: 8, unit: "turret", sp: 4, x: 0, y: 4 }];
  const poses = [pose(0, 0, 0), pose(5, 3, 0), pose(6, 30, 0), pose(7, 1, 0)];
  fx.frame({ dt: 0.02, state: state({ allies }), poses, morale: { x: 0, y: 0, reach: 10 } });
  assert.equal(fx.snapshot().morale, 2, "the friend and the turret, which has no pose of its own");
  fx.frame({ dt: 0.02, state: state({ allies }), poses });
  assert.equal(fx.snapshot().morale, 0);
});

test("the pools stay bounded and clear empties them", () => {
  const { fx } = field();
  const events = Array.from({ length: 40 }, (_, k) => ({ type: "chain-blast", x: k, y: 0, blast: 3 }));
  fx.frame({ dt: 0.01, state: state(), poses: [pose(0, 0, 0)], events });
  assert.ok(fx.snapshot().ring <= CARD_FX.ring.most);
  fx.clear();
  assert.equal(fx.snapshot().ring, 0);
});

test("the effects are made ready only when the first batch is within reach of the stage", () => {
  const ahead = (size) => cardsAhead(createArenaSession(STAGE_05_ENCOUNTER, { seed: 1, build: OLD.slice(0, size) }).sim.state);
  assert.equal(CARD_FX.from, 6);
  assert.deepEqual([0, 2, 3, 6, 11].map(ahead), [false, false, true, true, true]);
});

test("a page with the cards has its fires and its frost ready before the fight", () => {
  const scene = new Scene();
  const fires = createFirePool(scene, {});
  fires.prepare(CARD_FX.fires);
  const pickups = createPickupFx(scene, { groundTop: 0 });
  pickups.prepareFrosts(CARD_FX.frosts);
  const nodes = count(scene);
  fires.sync(Array.from({ length: CARD_FX.fires }, (_, id) => ({ id, x: id, y: 0, radius: 1.4, until: 3 })), 0);
  const enemies = Array.from({ length: CARD_FX.frosts }, (_, id) => ({ id, x: id * 3, y: 0, alive: true, frozen: true, direction: { x: 0, y: 1 } }));
  pickups.sync({ time: 0, bonuses: [], player: null, enemies }, 0.02);
  assert.equal(pickups.snapshot().live.frost, CARD_FX.frosts);
  assert.equal(count(scene), nodes);
});

test("the readout shows the magazine of the spare rack", () => {
  const read = (build) => hudInput(createArenaSession(STAGE_05_ENCOUNTER, { seed: 1, build }).sim, {}).big;
  assert.deepEqual([read([]).max, read(["spare-rack", "spare-rack"]).max], [5, 7]);
  assert.equal(read(["spare-rack", "spare-rack"]).charges, 7);
});

test("each card event has its sound, and the ticks of a fire stay silent and still", () => {
  const cues = ["chain-blast", "tank-ignited", "last-stand-started", "last-stand-ended", "salvage-repaired", "pickup-pulled", "shock-wave"].map((type) => cueForEvent({ type }));
  assert.ok(cues.every((cue) => typeof cue === "string"));
  assert.equal(cueForEvent({ type: "armour-hit", damage: 4, multiplier: 1, flank: true }), "weak-hit");
  assert.equal(cueForEvent({ type: "armour-hit", damage: 4, multiplier: 1 }), "armour-pierce");
  const tick = { type: "tank-hit", cause: "burn", source: "burn", faction: "enemy", damage: 0.5, blocked: false };
  assert.equal(cueForEvent(tick), null);
  assert.equal(feelForEvent(tick).key, null);
});
