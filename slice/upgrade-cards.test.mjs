import assert from "node:assert/strict";
import test from "node:test";

import { arena, gate, polygon, polyline, wall } from "./arena/spec.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { bigWeapon } from "./arsenal.mjs";
import { armTank, fireShell } from "./ballistics.mjs";
import { companionTank } from "./companions.mjs";
import { LANE_STAGE } from "./fixtures/lane-stage.mjs";
import { createArenaSlice, moraleOf, stepArenaSlice } from "./game-slice.mjs";
import { createTank } from "./kinematics.mjs";
import { playerBigGun } from "./loadout.mjs";
import { spawnPickup } from "./pickups.mjs";
import { createStageBot, STAGE_BOT } from "./sim-harness.mjs";
import { COMPANIONS, PICKUP, SIM, UNITS, UPGRADES } from "./tuning.mjs";
import { turretsOf } from "./turrets.mjs";
import { CARDS, cardFits, cardLevel, cardMax, cardOf } from "./upgrades.mjs";

const IDLE = Object.freeze({ move: { x: 0, y: 0 }, aim: null, assist: false, fire: false });
const NEW = Object.freeze(["chain-blast", "magnet", "last-stand", "ignite", "flank", "spare-rack", "side-by-side", "salvage", "shock-call", "morale"]);
const LATER = [{ id: "later", gates: ["far"], trigger: { at: 9999 }, units: [{ unit: "basic" }] }];
const OLD = CARDS.filter((card) => card.after === undefined && card.support === undefined).flatMap((card) => Array.from({ length: cardMax(card.id) }, () => card.id));

function yard({ id = "card-yard", solids = [], phases = [{ objective: { kind: "defend" }, cap: 3, beats: LATER }], markers = {} } = {}) {
  return Object.freeze({
    id,
    name: "card yard",
    arena: arena({
      level: 1,
      name: "card yard",
      biome: "courtyard",
      landmark: "an open yard",
      tacticalIdea: "one card at a time",
      size: { w: 60, h: 44 },
      outline: polygon([[-30, -22], [30, -22], [30, 22], [-30, 22]]),
      terrain: [],
      solids,
      props: [],
      cover: [],
      lamps: [],
      markers: { start: [0, 12], beacon: [-24, 16], gates: [gate("far", [26, -18])], perches: [], supply: [[2, 12]], ...markers },
    }),
    level: 1,
    par: 100,
    phases,
  });
}

const OPEN = yard();

test("a hunted tank that dies on the player's mine counts for the hunt", () => {
  const hunt = yard({ id: "mine-hunt", phases: [{ objective: { kind: "hunt" }, cap: 1, beats: [{ id: "prey", gates: ["far"], trigger: { at: 0 }, units: [{ unit: "basic", mark: true }] }] }] });
  const sim = createArenaSlice(hunt, { seed: 5, build: ["mines"] });
  const { state } = sim;
  for (const drone of state.drones) drone.reload = Infinity;
  const log = [];
  for (let k = 0; k < 20 / SIM.dt && state.outcome === null; k += 1) {
    state.player.invincible = 9;
    const prey = state.enemies[0];
    if (prey && state.upgrades.mines.length === 0) log.push(...stepArenaSlice(sim, { ...IDLE, ability: true }));
    if (state.upgrades.mines.length > 0 && prey) Object.assign(prey, { x: state.upgrades.mines[0].x, y: state.upgrades.mines[0].y, vx: 0, vy: 0, sp: 0.5 });
    log.push(...stepArenaSlice(sim, IDLE));
  }
  assert.ok(log.some((e) => e.type === "tank-destroyed" && e.source === "mine"), "the mine kills it");
  assert.equal(state.objective.status, "won");
  assert.equal(state.outcome, "level-complete");
});

function full(id) {
  return Array.from({ length: cardMax(id) }, () => id);
}

function start(build = [], { stage = OPEN, drones = false, ...options } = {}) {
  const sim = createArenaSlice(stage, { seed: 5, build, ...options });
  sim.state.player.invincible = 0;
  sim.state.player.invincibleSource = null;
  if (!drones) for (const drone of sim.state.drones) drone.reload = Infinity;
  if (stage === OPEN) foe(sim, "basic", 28, -20, { hidden: true, invincible: Infinity });
  return sim;
}

function foe(sim, unit, x, y, extra = {}) {
  const { ctx, state } = sim;
  const tank = armTank(createTank(ctx.world, { id: state.nextId, faction: "enemy", hull: UNITS[unit].hull, x, y, fx: 0, fy: 1 }), unit);
  state.nextId += 1;
  Object.assign(tank, { reload: Infinity, invincible: 0 }, extra);
  state.enemies.push(tank);
  return tank;
}

function run(sim, seconds, action = IDLE) {
  const events = [];
  const steps = Math.round(seconds / SIM.dt);
  for (let k = 0; k < steps && sim.state.outcome === null; k += 1) events.push(...stepArenaSlice(sim, action));
  return events;
}

function shoot(sim, target, { from = [target.x, target.y + 2.2], damage = 100, kind = "big" } = {}) {
  const d = Math.hypot(target.x - from[0], target.y - from[1]);
  fireShell(sim.state.shells, sim.state.player, [], { x: from[0], y: from[1], dx: (target.x - from[0]) / d, dy: (target.y - from[1]) / d, damage, kind });
  return run(sim, 0.12);
}

function kill(sim, target) {
  return shoot(sim, target, { from: [target.x, target.y - 2.2] });
}

function offerOf(sim) {
  const { state } = sim;
  state.upgrades.drop = { id: 90, x: state.player.x, y: state.player.y, phase: "ground", cards: null };
  run(sim, 0.05);
  assert.equal(state.upgrades.drop.phase, "offer");
  return state.upgrades.drop.cards.map((i) => CARDS[i].id);
}

function deckIds(sim) {
  return sim.state.upgrades.deck.map((i) => CARDS[i].id);
}

test("the second set joins the end of the card list, and every line says what its table says", () => {
  assert.deepEqual(CARDS.slice(14).map((card) => card.id), NEW);
  assert.ok(CARDS.slice(0, 14).every((card) => card.after === undefined));
  const U = UPGRADES;
  const percent = (x) => `${Math.round((x - 1) * 100)}%`;
  assert.ok(cardOf("flank").desc.includes(percent(U.flank.damage[0])) && cardOf("flank").moreDesc.includes(percent(U.flank.damage[1])));
  assert.ok(cardOf("magnet").desc.includes(`${U.magnet.reach} 米`));
  assert.ok(cardOf("shock-call").desc.includes(`${U.shockCall.reach[0]} 米`));
  assert.deepEqual(U.salvage.every, [5, 4]);
  assert.ok(cardOf("salvage").desc.includes(`${U.salvage.reach} 米`));
  const longest = Math.max(...CARDS.slice(0, 14).flatMap((card) => [card.desc, card.moreDesc ?? ""]).map((s) => s.length));
  for (const id of NEW) {
    const card = cardOf(id);
    assert.ok(Math.max(card.desc.length, card.moreDesc?.length ?? 0) <= longest, `${id} is no longer than the first set`);
    assert.equal(Boolean(card.moreDesc), cardMax(id) > 1);
  }
});

test("a new card is offered only once the build holds as many cards as its batch asks", () => {
  for (const size of [0, 5, 6, 11, 12, 17, 18]) {
    const sim = start(OLD.slice(0, size), { loadout: { companion: "anvil" } });
    const want = NEW.filter((id) => cardOf(id).after <= size);
    assert.deepEqual(deckIds(sim).filter((id) => NEW.includes(id)), want, `${size} cards`);
  }
  assert.deepEqual([...new Set(NEW.map((id) => cardOf(id).after))], [6, 12, 18]);
});

test("the sixth pick of a stage opens the first batch and keeps the rest of the deck as it was", () => {
  const sim = start(OLD.slice(0, 5));
  const { upgrades } = sim.state;
  const before = [...upgrades.deck];
  const offered = offerOf(sim);
  assert.ok(offered.every((id) => !NEW.includes(id)));
  run(sim, 1 / 60, { pick: 0 });
  assert.equal(upgrades.picked.length, 6);
  assert.deepEqual(deckIds(sim).slice(-3), ["chain-blast", "magnet", "last-stand"]);
  assert.ok(upgrades.deck.slice(0, -3).every((i) => before.includes(i)));
  assert.equal(new Set(upgrades.deck).size, upgrades.deck.length, "no card stands in the deck twice");
});

test("a full new card leaves the deck, and one that can still grow comes back once", () => {
  const sim = start([...OLD.slice(0, 6), "chain-blast", "chain-blast"]);
  const { upgrades } = sim.state;
  assert.equal(deckIds(sim).filter((id) => id === "chain-blast").length, 1);
  upgrades.deck = upgrades.deck.filter((i) => CARDS[i].id === "chain-blast");
  assert.deepEqual(offerOf(sim), ["chain-blast"]);
  run(sim, 1 / 60, { pick: 0 });
  assert.equal(cardLevel(upgrades.picked, "chain-blast"), 3);
  assert.ok(!deckIds(sim).includes("chain-blast"));
});

test("the companion card needs a companion and the morale card any friend", () => {
  const build = OLD.slice(0, 18);
  const has = (id, options) => deckIds(start(build, options)).includes(id);
  assert.equal(has("side-by-side", {}), false);
  assert.equal(has("side-by-side", { loadout: { support: "turret" } }), false);
  assert.equal(has("side-by-side", { loadout: { companion: "wrench" } }), true);
  assert.equal(has("morale", {}), false);
  assert.equal(has("morale", { loadout: { support: "turret" } }), true);
  assert.equal(has("morale", { loadout: { companion: "wrench" } }), true);
  assert.equal(has("morale", { stage: LANE_STAGE }), true);
});

test("the flank card is not for a gun that lobs, and a magazine is for every gun", () => {
  for (const gun of ["cannon", "autocannon", "rocket", "railgun"]) assert.equal(cardFits(cardOf("flank"), gun), true, gun);
  for (const gun of ["howitzer", "grenade"]) assert.equal(cardFits(cardOf("flank"), gun), false, gun);
  for (const gun of ["cannon", "howitzer", "railgun"]) assert.equal(cardFits(cardOf("spare-rack"), gun), true, gun);
});

test("a build without a new card adds no field to the state", () => {
  const sim = start(OLD.slice(0, 5));
  const target = foe(sim, "basic", 0, 0);
  kill(sim, target);
  const { player, upgrades } = sim.state;
  for (const key of ["blasts", "salvage"]) assert.equal(key in upgrades, false, key);
  for (const key of ["stand", "burn"]) assert.equal(key in player, false, key);
  for (const key of ["flank", "ignite"]) assert.equal(key in player.mods, false, key);
});

test("a tank the player destroys explodes a moment later and hurts only the enemies close by", () => {
  const sim = start(["chain-blast"], { loadout: { companion: "anvil" } });
  const { state } = sim;
  const [radius, damage] = [UPGRADES.chainBlast.radius[0], UPGRADES.chainBlast.damage[0]];
  const target = foe(sim, "basic", 0, -4);
  const near = foe(sim, "power", 2.4, -4);
  const far = foe(sim, "power", radius + 4, -4);
  const friend = companionTank(state);
  Object.assign(friend, { x: -2.4, y: -4 });
  Object.assign(state.player, { x: 0, y: -1.6 });
  const sp = [state.player.sp, friend.sp];
  const log = kill(sim, target);
  assert.ok(log.some((e) => e.type === "tank-destroyed" && e.target === target.id));
  assert.equal(log.some((e) => e.type === "chain-blast"), false, "the blast waits");
  log.push(...run(sim, 0.2));
  const blast = log.find((e) => e.type === "chain-blast");
  assert.deepEqual([blast.x, blast.y, blast.blast, blast.damage], [target.x, target.y, radius, damage]);
  assert.ok(near.sp < near.spMax);
  assert.equal(far.sp, far.spMax);
  assert.deepEqual([state.player.sp, friend.sp], sp, "neither the player nor a friend is hurt");
  assert.equal(state.beacon.sp, state.beacon.spMax);
});

test("a chain runs along a row of tanks, credits the player for each and ends with the last", () => {
  const sim = start(full("chain-blast"));
  const row = Array.from({ length: 5 }, (_, k) => foe(sim, "basic", k * 2.6, -8, { sp: 0.5 }));
  const wrecks = kill(sim, row[0]);
  wrecks.push(...run(sim, 3));
  const dead = wrecks.filter((e) => e.type === "tank-destroyed");
  assert.deepEqual(dead.map((e) => e.target).sort((a, b) => a - b), row.map((t) => t.id));
  assert.ok(dead.every((e) => e.owner === sim.state.player.id));
  assert.equal(Object.values(sim.state.tally.kills).reduce((sum, n) => sum + n, 0), row.length);
  assert.equal(wrecks.filter((e) => e.type === "chain-blast").length, row.length, "one blast a wreck");
  assert.deepEqual(sim.state.upgrades.blasts, []);
});

test("a wall stops the blast, and a kill of someone else starts none", () => {
  const walled = yard({ id: "card-walled", solids: [wall({ material: "steel", height: "full", path: polyline([[1.3, -8], [1.3, 0]]) })] });
  const sim = start(full("chain-blast"), { stage: walled });
  const target = foe(sim, "basic", 0, -4);
  const behind = foe(sim, "basic", 2.7, -4);
  kill(sim, target);
  run(sim, 0.3);
  assert.equal(behind.sp, behind.spMax);
  const other = start(full("chain-blast"), { loadout: { support: "turret" } });
  other.state.pickups.supportCharges = 1;
  run(other, 1 / 60, { support: true });
  const [turret] = turretsOf(other.state);
  const prey = foe(other, "basic", 0, -4);
  fireShell(other.state.shells, turret, [], { x: 0, y: -6, dx: 0, dy: 1, damage: 100 });
  const log = run(other, 0.5);
  assert.ok(log.some((e) => e.type === "tank-destroyed" && e.target === prey.id));
  assert.equal(log.some((e) => e.type === "chain-blast"), false);
});

test("the objective counts a target that the chain finishes", () => {
  const stage = yard({ id: "card-hunt", phases: [{ objective: { kind: "hunt" }, cap: 3, beats: [{ id: "mark", gates: ["far"], trigger: { at: 0 }, units: [{ unit: "power", mark: true }] }] }] });
  const sim = start(full("chain-blast"), { stage });
  run(sim, 2);
  const mark = sim.state.enemies.find((t) => t.id === sim.state.objective.target);
  Object.assign(mark, { sp: 1, invincible: 0, x: 12, y: -6, frozen: true, frozenTimer: 60 });
  const bait = foe(sim, "basic", 9.6, -6);
  const log = kill(sim, bait);
  log.push(...run(sim, 0.5));
  assert.ok(log.some((e) => e.type === "tank-destroyed" && e.target === mark.id && e.source === "chain"));
  assert.equal(sim.state.outcome, "level-complete");
});

test("a drone hit sets the target alight for its seconds, and a fresh hit starts them again", () => {
  const { seconds, interval, damage } = UPGRADES.ignite;
  const sim = start(["ignite"]);
  const target = foe(sim, "power", 0, -4, { sp: 60, spMax: 60 });
  shoot(sim, target, { damage: 1, kind: "big" });
  assert.equal("burn" in target, false, "the big gun does not set fire");
  shoot(sim, target, { damage: 1, kind: "drone" });
  assert.ok(target.burn);
  assert.ok(sim.state.enemies.includes(target));
  const sp = target.sp;
  const log = run(sim, seconds + 0.5);
  const ticks = log.filter((e) => e.type === "tank-hit" && e.source === "burn");
  assert.equal(ticks.length, seconds / interval);
  assert.ok(ticks.every((e) => e.owner === sim.state.player.id && e.cause === "burn"));
  assert.ok(Math.abs(sp - target.sp - ticks.length * damage) < 1e-9);
  assert.equal("burn" in target, false);
  shoot(sim, target, { damage: 1, kind: "drone" });
  run(sim, 2);
  shoot(sim, target, { damage: 1, kind: "drone" });
  assert.ok(target.burn.until > sim.state.time + seconds - 0.2);
});

test("every drone weapon sets fire", () => {
  for (const drone of ["gun", "laser", "micro"]) {
    const sim = start(["ignite"], { drones: true, loadout: { drone } });
    const target = foe(sim, "power", 0, 3, { sp: 90, spMax: 90 });
    run(sim, 2.5);
    assert.ok(target.burn, drone);
  }
});

test("the fire spares a protected tank and never burns a friend", () => {
  const sim = start(["ignite"]);
  const target = foe(sim, "power", 0, -4);
  shoot(sim, target, { damage: 1, kind: "drone" });
  target.absorb = true;
  const sp = target.sp;
  run(sim, 1);
  assert.equal(target.absorb, true, "a tick does not eat the ward");
  assert.equal(target.sp, sp);
});

test("at level two a burning tank leaves a fire that hurts enemies and spares the player's side", () => {
  const { slick } = UPGRADES.ignite;
  const leave = (level) => {
    const sim = start(Array.from({ length: level }, () => "ignite"));
    const target = foe(sim, "basic", 0, -4, { sp: 1 });
    return { sim, target, log: shoot(sim, target, { damage: 5, kind: "drone" }) };
  };
  assert.equal(leave(1).log.some((e) => e.type === "fire-started"), false);
  const { sim, log } = leave(2);
  const lit = log.find((e) => e.type === "fire-started");
  assert.deepEqual([lit.x, lit.y, lit.radius], [0, -4, slick.radius]);
  const { player } = sim.state;
  Object.assign(player, { x: 0, y: -4 });
  const other = foe(sim, "power", 1.6, -4);
  const sp = player.sp;
  const burnt = run(sim, slick.seconds + 0.5);
  assert.equal(player.sp, sp);
  assert.ok(other.sp < other.spMax);
  assert.ok(burnt.filter((e) => e.type === "tank-hit" && e.target === other.id).every((e) => e.owner === player.id));
  assert.deepEqual(sim.state.world.fires, []);
});

test("no more than the set number of slicks burn at once", () => {
  const sim = start(full("ignite"));
  for (let k = 0; k < 4; k += 1) shoot(sim, foe(sim, "basic", k * 5 - 10, -8, { sp: 1 }), { damage: 5, kind: "drone" });
  assert.equal(sim.state.world.fires.length, UPGRADES.ignite.slick.most);
});

test("side and rear hits of the big gun deal more, front hits and drone hits do not", () => {
  const dealt = (build, from, kind = "big") => {
    const sim = start(build);
    const target = foe(sim, "power", 0, -4, { sp: 90, spMax: 90 });
    const hit = shoot(sim, target, { from, damage: 4, kind }).find((e) => e.type === "armour-hit");
    return { damage: hit.damage, flank: hit.flank === true, lost: 90 - target.sp };
  };
  const [front, side, rear] = [[0, -1.6], [2.4, -4], [0, -6.4]];
  for (const level of [1, 2]) {
    const build = Array.from({ length: level }, () => "flank");
    for (const from of [side, rear]) {
      const plain = dealt([], from);
      const hit = dealt(build, from);
      assert.ok(Math.abs(hit.damage / plain.damage - UPGRADES.flank.damage[level - 1]) < 1e-9);
      assert.ok(Math.abs(hit.lost - hit.damage) < 1e-9);
      assert.deepEqual([plain.flank, hit.flank], [false, true]);
    }
    assert.deepEqual(dealt(build, front), dealt([], front));
    assert.deepEqual(dealt(build, side, "drone"), dealt([], side, "drone"));
  }
});

test("the railgun beam takes the flank card too", () => {
  const beam = (build, fx, fy) => {
    const sim = start(build, { loadout: { gun: "railgun" } });
    const target = foe(sim, "power", 0, 2, { sp: 200, spMax: 200, fx, fy, frozen: true, frozenTimer: 60 });
    Object.assign(sim.state.player, { fx: 0, fy: -1, tx: 0, ty: -1 });
    const log = [...run(sim, 0.1, { ...IDLE, aimPoint: { x: 0, y: 2 }, fire: true }), ...run(sim, 1.2, { ...IDLE, aimPoint: { x: 0, y: 2 } })];
    assert.ok(log.some((e) => e.type === "tank-hit" && e.target === target.id));
    return log.find((e) => e.type === "armour-hit" && e.target === target.id);
  };
  assert.ok(Math.abs(beam(full("flank"), 0, -1).damage / beam([], 0, -1).damage - UPGRADES.flank.damage[1]) < 1e-9);
  assert.equal(beam(full("flank"), 0, 1).damage, beam([], 0, 1).damage);
});

test("the last stand starts at a third of the SP, speeds up guns and tracks, and ends with a repair", () => {
  const { share, reload, speed } = UPGRADES.lastStand;
  const sim = start(["last-stand"]);
  const { player } = sim.state;
  const plain = { ...player.mods };
  const { recharge } = playerBigGun(sim.state);
  player.sp = Math.ceil(player.spMax * share) + 0.5;
  assert.equal(run(sim, 0.1).some((e) => e.type === "last-stand-started"), false);
  player.sp = player.spMax * share;
  const log = run(sim, 0.1);
  assert.equal(log.filter((e) => e.type === "last-stand-started").length, 1);
  assert.ok(Math.abs(player.mods.speed - plain.speed * speed[0]) < 1e-9);
  assert.ok(Math.abs(player.mods.reload - plain.reload * reload[0]) < 1e-9);
  assert.ok(Math.abs(playerBigGun(sim.state).recharge - recharge * reload[0]) < 1e-9);
  player.sp = player.spMax;
  assert.equal(run(sim, 0.1).filter((e) => e.type === "last-stand-ended").length, 1);
  assert.equal(player.mods.speed, plain.speed);
  assert.equal(playerBigGun(sim.state).recharge, recharge);
});

test("a lost life ends the last stand at the return", () => {
  const sim = start(full("last-stand"));
  const { player } = sim.state;
  player.sp = 1;
  run(sim, 0.1);
  assert.equal(player.stand, true);
  const shooter = foe(sim, "power", 0, 6);
  fireShell(sim.state.shells, shooter, [], { x: 0, y: 9, dx: 0, dy: 1, damage: 50 });
  run(sim, 0.5);
  assert.equal(sim.state.alive, false);
  run(sim, 6);
  assert.equal(sim.state.alive, true);
  assert.equal(player.stand, false);
});

test("every fifth kill close by, then every fourth, gives back one SP, and the count waits for a scratch", () => {
  for (const level of [1, 2]) {
    const need = UPGRADES.salvage.every[level - 1];
    const sim = start(Array.from({ length: level }, () => "salvage"));
    const { player } = sim.state;
    const near = player.y - UPGRADES.salvage.reach + 1;
    player.sp = player.spMax - 3;
    kill(sim, foe(sim, "basic", 0, near - 2));
    assert.equal(sim.state.upgrades.salvage, undefined, "a kill further off does not count");
    const log = [];
    for (let k = 0; k < need; k += 1) {
      assert.equal(log.some((e) => e.type === "salvage-repaired"), false);
      log.push(...kill(sim, foe(sim, "basic", 0, near)));
    }
    assert.equal(log.filter((e) => e.type === "salvage-repaired").length, 1);
    assert.equal(player.sp, player.spMax - 2);
    player.sp = player.spMax;
    for (let k = 0; k < need + 2; k += 1) kill(sim, foe(sim, "basic", 0, near));
    assert.equal(player.sp, player.spMax);
    player.sp -= 1;
    kill(sim, foe(sim, "basic", 0, near));
    assert.equal(player.sp, player.spMax, "a full count pays at the next kill");
  }
});

test("pickups and the supply crate within reach come to the player, others stay", () => {
  const sim = start(["magnet"]);
  const { player, pickups, upgrades } = sim.state;
  const { reach } = UPGRADES.magnet;
  spawnPickup(pickups, "repair", player.x + reach - 0.5, player.y, [], { at: 0 });
  spawnPickup(pickups, "shield", player.x, player.y - reach - 2, [], { at: 0 });
  upgrades.drop = { id: 1, x: player.x - reach + 0.5, y: player.y, phase: "ground", cards: null };
  player.sp -= 3;
  const log = run(sim, 1.2);
  assert.ok(log.some((e) => e.type === "bonus-collected"));
  assert.ok(log.some((e) => e.type === "upgrade-offered"));
  assert.equal(log.filter((e) => e.type === "pickup-pulled").length, 2, "one sign for each");
  assert.equal(pickups.pickups.length, 1);
  assert.equal(pickups.pickups[0].y, player.y - reach - 2);
});

test("calling a support stuns the enemies near the player, a boss for half as long", () => {
  for (const support of ["missiles", "air", "turret"]) {
    const sim = start(["shock-call"], { loadout: { support } });
    const { state } = sim;
    const [radius, seconds] = [UPGRADES.shockCall.reach[0], UPGRADES.shockCall.seconds[0]];
    const near = foe(sim, "power", 3, 12 - radius + 3);
    const boss = foe(sim, "power", -3, 12 - radius + 3, { boss: "warden" });
    const far = foe(sim, "power", 0, 12 - radius - 3);
    state.pickups.supportCharges = 0;
    assert.equal(run(sim, 0.1, { support: true }).some((e) => e.type === "shock-wave"), false, "no call, no shock");
    run(sim, 0.1);
    state.pickups.supportCharges = 1;
    const log = run(sim, 0.1, { support: true });
    assert.deepEqual(log.filter((e) => e.type === "shock-wave").map((e) => [e.radius, e.count]), [[radius, 2]], support);
    assert.deepEqual([near.frozen, boss.frozen, far.frozen === true], [true, true, false]);
    run(sim, seconds / 2);
    assert.deepEqual([near.frozen, boss.frozen], [true, false]);
    run(sim, seconds / 2);
    assert.equal(near.frozen, false);
  }
});

test("a shock does not cut a longer freeze short", () => {
  const sim = start(["shock-call"]);
  const near = foe(sim, "power", 0, 6, { frozen: true, frozenTimer: PICKUP.freeze });
  sim.state.pickups.supportCharges = 1;
  run(sim, 0.1, { support: true });
  assert.ok(near.frozenTimer > UPGRADES.shockCall.seconds[0]);
});

test("side by side brings the companion back sooner and sharpens each special", () => {
  const level = 3;
  const build = full("side-by-side");
  const { back, mark, mend, draw } = UPGRADES.sideBySide;
  const anvil = start(build, { loadout: { companion: "anvil" } });
  run(anvil, 0.1);
  assert.equal(companionTank(anvil.state).draw, COMPANIONS.crew.anvil.draw + draw[level - 1]);
  const { id } = companionTank(anvil.state);
  const shooter = foe(anvil, "power", 20, 10);
  const tank = companionTank(anvil.state);
  tank.sp = 0.5;
  fireShell(anvil.state.shells, shooter, [], { x: tank.x + 3, y: tank.y, dx: -1, dy: 0, damage: 90 });
  const log = run(anvil, back[level - 1] + 1);
  assert.equal(log.find((e) => e.type === "companion-down").seconds, back[level - 1]);
  const joined = log.find((e) => e.type === "companion-joined");
  assert.ok(joined && joined.ally !== id);
  const sparrow = start(build, { loadout: { companion: "sparrow" } });
  const target = foe(sparrow, "armor", 0, 2);
  run(sparrow, 3, { ...IDLE, aim: { x: 0, y: 127 } });
  assert.equal(target.spotted, mark[level - 1]);
  const wrench = start(build, { loadout: { companion: "wrench" } });
  wrench.state.player.sp = 1;
  wrench.state.upgrades.drone.lastHit = -100;
  const mends = run(wrench, 25, { ...IDLE, aim: { x: 0, y: 127 } }).filter((e) => e.type === "companion-mended");
  assert.ok(Math.abs(mends[1].at - mends[0].at - COMPANIONS.mend.interval.player * mend[level - 1]) < 0.05);
});

test("morale makes only the friends near the player shoot faster", () => {
  const shots = (build, x) => {
    const sim = start(build, { loadout: { support: "turret" } });
    const { state } = sim;
    Object.assign(state.player, { fx: 0, fy: -1, tx: 0, ty: -1 });
    state.pickups.supportCharges = 1;
    run(sim, 1 / 60, { support: true });
    const [turret] = turretsOf(state);
    foe(sim, "armor", turret.x, turret.y - 6, { sp: 900, spMax: 900, frozen: true, frozenTimer: 90 });
    state.player.x = x;
    return run(sim, 20).filter((e) => e.type === "shot-fired" && e.owner === turret.id).length;
  };
  const near = shots(full("morale"), 0);
  const plain = shots([], 0);
  assert.ok(near > plain * 1.3, `${near} against ${plain}`);
  assert.equal(shots(full("morale"), 25), shots([], 25));
  assert.equal(moraleOf(start([]).state), null);
});

test("the spare rack adds shots to the big gun of any arsenal level", () => {
  for (const levels of [null, { drone: 1, big: 5 }]) {
    const { max } = bigWeapon(levels?.big ?? 1);
    for (const level of [0, 1, 2]) {
      const sim = start(Array.from({ length: level }, () => "spare-rack"), { levels });
      assert.equal(sim.state.bigGun.charges, max + level * UPGRADES.spareRack.shots);
      assert.equal(playerBigGun(sim.state).max, sim.state.bigGun.charges);
      const shot = run(sim, 0.5, { ...IDLE, aim: { x: 0, y: -127 }, fire: true }).filter((e) => e.type === "shot-fired" && e.kind === "big").length;
      assert.ok(shot > 0);
      run(sim, 30);
      assert.equal(sim.state.bigGun.charges, max + level * UPGRADES.spareRack.shots);
    }
  }
});

test("a snapshot in the middle of a chain, a fire and a stun goes on to the same end", () => {
  const build = [...full("chain-blast"), ...full("ignite"), ...full("shock-call"), ...full("salvage"), ...full("last-stand")];
  const sim = start(build);
  const { state } = sim;
  state.player.sp = 2;
  state.pickups.supportCharges = 1;
  const row = Array.from({ length: 4 }, (_, k) => foe(sim, "basic", k * 2.6 - 4, 4, { sp: 3 }));
  foe(sim, "power", 8, 6);
  run(sim, 0.1, { support: true });
  shoot(sim, row[0], { damage: 90, kind: "drone" });
  assert.ok(state.upgrades.blasts.length > 0);
  assert.ok(state.world.fires.length > 0);
  assert.ok(state.enemies.some((t) => t.frozen === true));
  assert.equal(state.player.stand, true);
  const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))), { stages: [OPEN] });
  assert.equal(arenaHash(copy), arenaHash(sim));
  const [a, b] = [run(sim, 6), run(copy, 6)];
  assert.deepEqual(b, a);
  assert.ok(a.some((e) => e.type === "chain-blast"));
  assert.equal(arenaHash(copy), arenaHash(sim));
});

test("a run with the whole deck in the build repeats under one seed", () => {
  const build = CARDS.filter((card) => card.support === undefined).flatMap((card) => full(card.id));
  const play = () => {
    const sim = createArenaSlice(OPEN, { seed: 9, build, loadout: { companion: "sparrow" } });
    const bot = createStageBot(STAGE_BOT);
    for (let k = 0; k < 4; k += 1) foe(sim, "power", k * 4 - 6, -6);
    for (let k = 0; k < 900 && sim.state.outcome === null; k += 1) stepArenaSlice(sim, bot(sim));
    return arenaHash(sim);
  };
  assert.equal(play(), play());
});
