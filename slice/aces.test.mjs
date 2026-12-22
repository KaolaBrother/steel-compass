import assert from "node:assert/strict";
import test from "node:test";

import { ACE_TRAITS, aceTrait } from "./aces.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { fireShell } from "./ballistics.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { STAKES } from "./stakes.mjs";
import { ACES, SIM, UNITS } from "./tuning.mjs";

const IDLE = Object.freeze({ move: { x: 0, y: 0 } });

function field(units, { aces = 1, seed = 3, cap = 9 } = {}) {
  const sim = createArenaSlice({ ...PROVING_STAGE, id: "aces", aces, phases: [{ objective: { kind: "defend" }, cap, beats: [{ id: "all", gates: ["north", "west", "east"], trigger: { at: 0 }, units }, { id: "later", gates: ["north"], trigger: { at: 500 }, units: [{ unit: "basic" }] }] }] }, { seed });
  sim.state.drones = [];
  const log = [];
  for (let k = 0; k < 3600 && sim.state.enemies.length < units.length; k += 1) {
    sim.state.player.invincible = 9;
    for (const t of sim.state.enemies) t.frozen = true;
    log.push(...stepArenaSlice(sim, IDLE));
  }
  assert.equal(sim.state.enemies.length, units.length, "every unit is on the field");
  return { sim, log };
}

const aced = (sim) => sim.state.enemies.filter((t) => t.ace !== undefined);

function firstAce(trait, unit = "power") {
  for (let seed = 1; seed < 60; seed += 1) {
    const { sim } = field([{ unit }], { seed });
    if (sim.state.enemies[0].ace === trait) return sim;
  }
  throw new Error(`no ${trait} ace in 60 seeds`);
}

test("at most two aces are alive at once, none without a chance, and marks, escorts and specialists stay plain", () => {
  const four = [{ unit: "basic" }, { unit: "fast" }, { unit: "power" }, { unit: "basic" }];
  const { sim, log } = field(four);
  assert.equal(aced(sim).length, ACES.active);
  assert.deepEqual(log.filter((e) => e.type === "enemy-spawned" && e.ace !== null).map((e) => e.ace), aced(sim).map((t) => t.ace));
  assert.equal(aced(field(four, { aces: 0 }).sim).length, 0);
  const none = { seed: 1, enemies: [] };
  assert.equal(aceTrait(none, 1, { unit: "basic", mark: true }, 4), null);
  assert.equal(aceTrait(none, 1, { unit: "basic", escort: true }, 4), null);
  for (const unit of ["aegis", "ram", "mender", "hauler"]) assert.equal(aceTrait(none, 1, { unit }, 4), null, unit);
  assert.ok(ACE_TRAITS.includes(aceTrait(none, 1, { unit: "basic" }, 4)));
});

test("the seed decides who is an ace and with which trait", () => {
  const draw = (seed) => Array.from({ length: 200 }, (_, id) => aceTrait({ seed, enemies: [] }, 0.1, { unit: "basic" }, id));
  assert.deepEqual(draw(5), draw(5));
  assert.notDeepEqual(draw(5), draw(6));
  const all = Array.from({ length: 20 }, (_, seed) => draw(seed)).flat();
  const share = all.filter((t) => t !== null).length / all.length;
  assert.ok(share > 0.08 && share < 0.12, `share ${share}`);
  for (const trait of ACE_TRAITS) assert.ok(all.filter((t) => t === trait).length > 80, trait);
});

test("each trait changes the tank it names", () => {
  const plated = firstAce("plated").state.enemies[0];
  assert.equal(plated.spMax, Math.ceil(UNITS.power.sp * ACES.traits.plated.sp));
  assert.notEqual(plated.armor, UNITS.power.armor);
  const frenzied = firstAce("frenzied").state.enemies[0];
  assert.deepEqual(frenzied.mods, { speed: ACES.traits.frenzied.speed, turret: ACES.traits.frenzied.turret, reload: ACES.traits.frenzied.reload });
  const sim = firstAce("mending");
  const mending = sim.state.enemies[0];
  const spend = () => {
    sim.state.player.invincible = 9;
    mending.frozen = false;
    Object.assign(mending, { vx: 0, vy: 0 });
    stepArenaSlice(sim, IDLE);
  };
  spend();
  mending.sp = 1;
  for (let k = 0; k < Math.round((ACES.traits.mending.wait - 0.1) / SIM.dt); k += 1) spend();
  assert.equal(mending.sp, 1, "it waits after a hit");
  for (let k = 0; k < Math.round((ACES.traits.mending.rate * 3 + 0.2) / SIM.dt); k += 1) spend();
  assert.ok(mending.sp >= 3 && mending.sp <= mending.spMax);
});

test("a destroyed ace pays double, is counted in the tally and always drops a pickup", () => {
  const { sim } = field([{ unit: "power" }], { seed: 4 });
  const [ace] = aced(sim);
  assert.ok(ACES.drops.includes(ace.carrier));
  const log = [];
  for (let k = 0; k < 600 && sim.state.enemies.includes(ace); k += 1) {
    if (sim.state.shells.shells.length === 0) fireShell(sim.state.shells, sim.state.player, [], { x: ace.x - ace.fx * 1.8, y: ace.y - ace.fy * 1.8, dx: ace.fx, dy: ace.fy, damage: 60 });
    sim.state.player.invincible = 9;
    log.push(...stepArenaSlice(sim, IDLE));
  }
  const [down] = log.filter((e) => e.type === "ace-destroyed");
  assert.deepEqual([down.enemy, down.unit, down.trait], [ace.id, "power", ace.ace]);
  assert.equal(log.filter((e) => e.type === "bonus-spawned" && e.enemy === ace.id).length, 1);
  assert.deepEqual([sim.state.tally.aces, sim.state.tally.aceBonus], [1, STAKES.score.power * (ACES.score - 1)]);
  assert.equal(sim.state.tally.kills.power, 1);
  assert.equal(sim.state.score, STAKES.score.power * ACES.score + sim.state.tally.chainBonus);
});
