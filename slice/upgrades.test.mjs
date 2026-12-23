import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "./arena/compile.mjs";
import { arena, barrel, plateau, polygon, polyline, ramp, surface, wall } from "./arena/spec.mjs";
import { armTank, createShellState, fireShell, stepShells } from "./ballistics.mjs";
import { createTank, stepTanks } from "./kinematics.mjs";
import { DRIVE, GUNS, HULLS, PROPS, SIM, UNITS, UPGRADES } from "./tuning.mjs";
import { CARDS, applyBuild, cardLevel, cardMax, cardOf, createUpgradeState, createUpgrades, killSupply, landSupply, normalizeBuild, oweSupply, settleSupply, stepCards, stepUpgrades } from "./upgrades.mjs";
import { createWorldProps, createWorldPropsState, stepWorldProps } from "./world-props.mjs";

const DT = SIM.dt;
const AXIS = DRIVE.axisMax;

function stick(x, y) {
  return { move: { x: Math.round(x * AXIS), y: Math.round(y * AXIS) } };
}

function yard({ terrain = [], solids = [], props = [], markers = {} } = {}) {
  return arena({
    level: 1,
    name: "toy yard",
    biome: "courtyard",
    landmark: "test",
    tacticalIdea: "test",
    size: { w: 60, h: 44 },
    outline: polygon([[-30, -22], [30, -22], [30, 22], [-30, 22]]),
    terrain,
    solids,
    props,
    markers: { start: [-28, -20], supply: [[10, 10]], ...markers },
  });
}

function setup(spec, { seed = 1, drops = 1 } = {}) {
  const compiled = compileArena(spec);
  const ctx = createWorldProps(compiled);
  const state = createWorldPropsState(ctx, { seed });
  const uctx = createUpgrades({ compiled, ballistics: ctx.ballistics, isActive: ctx.isActive });
  const up = createUpgradeState(uctx, { seed, drops });
  return { compiled, ctx, state, uctx, up, shells: createShellState(), tanks: [], log: [] };
}

function addTank(w, { id, faction = "enemy", unit = "basic", x, y, fx = 0, fy = 1, tx, ty, tier }) {
  const t = armTank(
    createTank(w.ctx.world, { id, faction, hull: UNITS[unit].hull, x, y, fx, fy, tier }),
    unit,
  );
  if (tx !== undefined) {
    t.tx = tx;
    t.ty = ty;
  }
  w.tanks.push(t);
  return t;
}

function step(w, actions = null, fire = null) {
  const events = [];
  const at = w.up.step * DT;
  const player = w.tanks.find((t) => t.faction === "player") ?? null;
  const paused = w.up.drop?.phase === "offer";
  if (!paused) {
    fire?.(events);
    if (actions) stepTanks(w.ctx.world, w.tanks, actions);
    stepShells(w.ctx.ballistics, w.shells, w.tanks, events, { at, active: w.ctx.isActive });
    stepWorldProps(w.ctx, w.state, w.tanks, w.shells, events);
  }
  if (!paused) stepCards(w.uctx, w.up, { tanks: w.tanks, pickups: [], player, owner: player?.id ?? null, at }, events);
  stepUpgrades(w.uctx, w.up, w.tanks, w.shells, events, { action: actions?.[0], player });
  w.log.push(...events);
  return events;
}

function run(w, seconds, actions = null, fire = null) {
  const out = [];
  const n = Math.round(seconds / DT);
  for (let k = 0; k < n; k += 1) out.push(...step(w, actions, fire));
  return out;
}

function until(w, predicate, seconds = 5, actions = null, fire = null) {
  const n = Math.round(seconds / DT);
  for (let k = 0; k < n; k += 1) {
    const events = step(w, actions, fire);
    if (predicate(events)) return events;
  }
  throw new Error("condition not reached");
}

function give(w, cardIds, { index = 0, at = null } = {}) {
  const idx = cardIds.map((id) => CARDS.findIndex((c) => c.id === id));
  const rest = w.up.deck.filter((i) => !idx.includes(i));
  w.up.deck = [...idx];
  landSupply(w.uctx, w.up, w.log);
  const player = w.tanks.find((t) => t.faction === "player");
  player.x = w.up.drop.x;
  player.y = w.up.drop.y;
  until(w, (events) => events.some((e) => e.type === "upgrade-offered"), 2);
  step(w, [{ pick: w.up.drop.cards.indexOf(idx[index]) }]);
  w.up.deck.push(...rest);
  const picked = w.log.at(-1);
  assert.equal(picked.type, "upgrade-picked");
  assert.equal(picked.card, cardIds[index]);
  if (at) {
    player.x = at[0];
    player.y = at[1];
    if (at.length > 2) {
      player.fx = at[2];
      player.fy = at[3];
      player.tx = at[2];
      player.ty = at[3];
    }
    player.vx = 0;
    player.vy = 0;
    player.drive = 0;
  }
  return picked.card;
}

test("the card table lists twenty-four cards in four families", () => {
  assert.equal(CARDS.length, 24);
  const families = {};
  for (const card of CARDS) {
    families[card.family] = (families[card.family] ?? 0) + 1;
    assert.equal(cardOf(card.id), card);
    assert.ok(card.name && card.text, `${card.id} carries text`);
  }
  assert.deepEqual(families, { firepower: 8, mobility: 4, protection: 5, battlefield: 7 });
});

test("a supply drop lands at a marked point and repeats under one seed", () => {
  const spec = yard({ markers: { supply: [[10, 10], [-15, 5]] } });
  const a = setup(spec);
  const b = setup(spec);
  const ea = [];
  const eb = [];
  assert.equal(landSupply(a.uctx, a.up, ea), true);
  assert.equal(landSupply(b.uctx, b.up, eb), true);
  assert.deepEqual(ea, eb);
  assert.equal(ea[0].type, "supply-landed");
  assert.ok(spec.markers.supply.some(([x, y]) => x === ea[0].x && y === ea[0].y), "lands on a supply point");
  assert.equal(landSupply(a.uctx, a.up, ea), false, "one drop at a time");
});

test("driving onto the drop pauses the sim and opens the seeded offer", () => {
  const a = setup(yard());
  const b = setup(yard());
  for (const w of [a, b]) {
    addTank(w, { id: 0, faction: "player", unit: "player", x: -20, y: -10 });
    landSupply(w.uctx, w.up, w.log);
    w.tanks[0].x = w.up.drop.x;
    w.tanks[0].y = w.up.drop.y;
    until(w, (events) => events.some((e) => e.type === "upgrade-offered"), 2);
    assert.equal(w.up.drop.phase, "offer");
    const tick = w.up.step;
    step(w);
    step(w);
    assert.equal(w.up.step, tick, "the offer freezes the upgrade clock");
  }
  assert.deepEqual(a.up.drop.cards, b.up.drop.cards, "same seed, same offer");
  assert.equal(a.up.drop.cards.length, UPGRADES.offer);
});

test("an offer holds only cards the equipped gun can use: a gun that fires no shell is never offered a shell card", () => {
  const shellCards = CARDS.filter((c) => c.shells === true).map((c) => c.id);
  assert.deepEqual(shellCards, ["ap-core", "he-shells", "double-tap", "bank-shot"]);
  const offer = (gun, deck) => {
    const w = setup(yard());
    const player = addTank(w, { id: 0, faction: "player", unit: "player", x: -20, y: -10 });
    player.gun = gun;
    w.up.deck = deck.map((id) => CARDS.findIndex((c) => c.id === id));
    if (!landSupply(w.uctx, w.up, w.log, null, gun)) return { w, cards: null };
    player.x = w.up.drop.x;
    player.y = w.up.drop.y;
    until(w, (events) => events.some((e) => e.type === "upgrade-offered"), 2);
    return { w, player, cards: w.up.drop.cards.map((i) => CARDS[i].id) };
  };
  const deck = ["double-tap", "tuned-engine", "ap-core", "bank-shot", "mines", "he-shells", "side-skirts", "wide-tracks"];
  for (const gun of ["cannon", "autocannon"]) {
    const { cards } = offer(gun, deck);
    assert.equal(new Set(cards).size, 3, `${gun} is offered three different cards`);
    assert.ok(cards.every((id) => deck.includes(id)));
  }
  for (const gun of ["howitzer", "railgun"]) {
    const o = offer(gun, deck);
    assert.equal(o.cards.length, 3);
    assert.ok(o.cards.every((id) => !shellCards.includes(id)), `${gun} skips the shell cards`);
    assert.deepEqual(o.w.up.deck.map((i) => CARDS[i].id), deck.filter((id) => !o.cards.includes(id)), "the skipped cards stay in the deck in order");
    step(o.w, [{ pick: 0 }]);
    assert.equal(o.player.mods.reloadCard, 1, "no reload penalty reaches a gun that cannot fire the burst");
    assert.equal(offer(gun, shellCards).cards, null, `no supply lands for a ${gun} when only shell cards are left`);
    assert.deepEqual(offer(gun, ["bank-shot", "repair-drone", "he-shells"]).cards, ["repair-drone"], "a short deck offers what fits");
  }
});

test("a pick applies the card, closes the offer and resumes the sim", () => {
  const w = setup(yard());
  const player = addTank(w, { id: 0, faction: "player", unit: "player", x: -20, y: -10 });
  w.up.deck = [0, 1, 2];
  landSupply(w.uctx, w.up, w.log);
  player.x = w.up.drop.x;
  player.y = w.up.drop.y;
  until(w, (events) => events.some((e) => e.type === "upgrade-offered"), 2);
  const pick = w.up.drop.cards.indexOf(1);
  step(w, [{ pick }]);
  const picked = w.log.at(-1);
  assert.equal(picked.type, "upgrade-picked");
  assert.equal(picked.pick, pick);
  assert.equal(picked.card, CARDS[1].id);
  assert.equal(picked.level, 1);
  assert.equal(w.up.drop, null, "the offer closes");
  assert.deepEqual(w.up.picked, [CARDS[1].id]);
  assert.deepEqual([...w.up.deck].sort(), [0, 1, 2], "unchosen cards return to the deck, and so does a card that can still grow");
  step(w);
  assert.equal(w.up.step, 2, "the sim resumes after the pick");
});

test("AP core opens a heavy front one armour class", () => {
  const w = setup(yard());
  const player = addTank(w, { id: 0, faction: "player", unit: "player", x: 0, y: 5, fx: 0, fy: -1, tx: 0, ty: -1 });
  const heavy = addTank(w, { id: 1, unit: "armor", x: 0, y: -8, fx: 0, fy: 1 });
  const shoot = (events) => {
    if (w.shells.shells.length === 0) fireShell(w.shells, player, events);
  };
  const plain = until(
    w,
    (events) => events.some((e) => e.type === "armour-hit" || e.type === "tank-hit"),
    3,
    null,
    shoot,
  );
  const bounce = plain.find((e) => e.type === "armour-hit" && e.target === 1);
  assert.equal(bounce.multiplier, 0);
  assert.equal(bounce.ricochet, true, "a stock shell bounces off a heavy front");
  assert.equal(heavy.sp, UNITS.armor.sp);
  run(w, 0.2);
  w.shells.shells.length = 0;
  give(w, ["ap-core"], { at: [0, 5, 0, -1] });
  const carded = until(w, (events) => events.some((e) => e.type === "tank-hit"), 3, null, shoot);
  const hit = carded.find((e) => e.type === "tank-hit" && e.target === 1);
  assert.ok(hit, "AP core pierces the shifted class");
  assert.equal(hit.damage, GUNS.cannon.damage * 0.5);
});

test("HE shells splash two metres and break a masonry chunk in one hit", () => {
  const w = setup(
    yard({
      solids: [wall({ material: "masonry", height: "full", path: polyline([[-10, -4], [-10, 4]]) })],
    }),
  );
  const player = addTank(w, { id: 0, faction: "player", unit: "player", x: -14, y: 0, fx: 1, fy: 0, tx: 1, ty: 0 });
  const a = addTank(w, { id: 1, unit: "basic", x: 4, y: -1 });
  const b = addTank(w, { id: 2, unit: "basic", x: 4, y: 0.6 });
  const shootWall = (events) => {
    if (w.shells.shells.length === 0) fireShell(w.shells, player, events, { dx: -10 - player.x, dy: -player.y });
  };
  const crack = until(w, (events) => events.some((e) => e.type === "chunk-cracked"), 3, null, shootWall);
  const chunk = crack.find((e) => e.type === "chunk-cracked").chunk;
  assert.equal(w.state.chunks[chunk].state, "cracked", "a plain shell cracks the chunk");
  give(w, ["he-shells"], { at: [-14, 0, 1, 0] });
  for (const c of w.state.chunks) {
    c.state = "whole";
    c.hits = 0;
  }
  const events = until(w, (e) => e.some((ev) => ev.type === "chunk-collapsed"), 3, null, shootWall);
  assert.ok(events.some((e) => e.type === "chunk-collapsed"), "HE breaks a whole chunk in one hit");
  player.x = -8;
  player.y = 0;
  const hp = [a.sp, b.sp];
  const events2 = until(w, (e) => e.some((ev) => ev.type === "tank-hit"), 3, null, (evs) => {
    if (w.shells.shells.length === 0) fireShell(w.shells, player, evs, { dx: a.x - player.x, dy: a.y - player.y });
  });
  assert.ok(a.sp < hp[0], "the shell lands on the target");
  assert.ok(b.sp < hp[1], "the neighbour takes the 2 m splash");
  assert.ok(events2.every((e) => !(e.type === "tank-hit" && e.target === a.id && e.cause === "splash")), "the direct target is not splashed twice");
});

test("an HE shell that bursts beside its own side hurts neither the player nor the convoy", () => {
  const w = setup(
    yard({
      solids: [wall({ material: "steel", height: "full", path: polyline([[-10, -4], [-10, 4]]) })],
    }),
  );
  const player = addTank(w, { id: 0, faction: "player", unit: "player", x: -14, y: 0, fx: 1, fy: 0, tx: 1, ty: 0 });
  give(w, ["he-shells"], { at: [-11.6, 0, 1, 0] });
  const convoy = addTank(w, { id: 1, faction: "player", unit: "power", x: -11.4, y: 1.9 });
  const enemy = addTank(w, { id: 2, unit: "basic", x: -11.4, y: -1.9 });
  const sp = [player.sp, convoy.sp, enemy.sp];
  const events = until(w, (e) => e.some((ev) => ev.type === "wall-hit"), 3, null, (evs) => {
    if (w.shells.shells.length === 0) fireShell(w.shells, player, evs, { dx: 1, dy: 0 });
  });
  const burst = events.find((e) => e.type === "wall-hit");
  assert.ok(Math.hypot(burst.x - player.x, burst.y - player.y) < UPGRADES.heShells.splash[0], "the shell bursts within its own blast of the player");
  assert.equal(player.sp, sp[0], "the owner is spared");
  assert.equal(convoy.sp, sp[1], "the convoy is spared");
  assert.ok(enemy.sp < sp[2], "an enemy in the same blast is hit");
  assert.equal(events.some((e) => e.type === "tank-hit" && e.faction === "player"), false);
});

test("double tap pairs every shot with a second round after the burst gap", () => {
  const w = setup(yard());
  const player = addTank(w, { id: 0, faction: "player", unit: "player", x: 0, y: 0, fx: 1, fy: 0, tx: 1, ty: 0 });
  give(w, ["double-tap"]);
  assert.equal(player.mods.reload, UPGRADES.doubleTap.reload[0], "reload costs +25 %");
  const first = w.up.step;
  const events = run(w, UPGRADES.doubleTap.gap + 3 * DT, null, (evs) => {
    if (w.up.step === first) fireShell(w.shells, player, evs, { at: w.up.step * DT });
  });
  const shots = events.filter((e) => e.type === "shot-fired");
  assert.equal(shots.length, 2, "two shells from one trigger");
  assert.ok(
    Math.abs(shots[1].at - shots[0].at - UPGRADES.doubleTap.gap) <= DT + 1e-9,
    `second round ${shots[1].at - shots[0].at}s after the first`,
  );
});

test("bank shot adds a bounce and pays 1.5 on a bounced shell", () => {
  const spec = yard({
    solids: [wall({ material: "steel", height: "full", path: polyline([[10, -20], [10, 20]]) })],
  });
  const results = [];
  for (const withCard of [false, true]) {
    const w = setup(spec);
    const player = addTank(w, { id: 0, faction: "player", unit: "player", x: 8, y: -12, fx: 0, fy: 1 });
    if (withCard) give(w, ["bank-shot"], { at: [8, -12, 0, 1] });
    const ric = until(w, (events) => events.some((e) => e.type === "shell-ricochet"), 3, null, (evs) => {
      if (w.shells.shells.length === 0) fireShell(w.shells, player, evs, { dx: 0.2, dy: Math.sqrt(1 - 0.04) });
    });
    const r = ric.find((e) => e.type === "shell-ricochet");
    const target = addTank(w, { id: 1, unit: "basic", x: r.x + r.heading.x * 3, y: r.y + r.heading.y * 3, fx: -r.heading.x, fy: -r.heading.y });
    const events = until(w, (e) => e.some((ev) => ev.type === "tank-hit" && ev.target === 1), 2);
    const hit = events.find((e) => e.type === "tank-hit" && e.target === 1);
    const armour = w.log.filter((e) => e.type === "armour-hit" && e.target === target.id).at(-1);
    results.push({ bounced: hit.bounced, damage: hit.damage, multiplier: armour?.multiplier });
  }
  assert.equal(results[0].bounced, true, "the stock shell keeps its one bounce");
  assert.equal(results[1].bounced, true);
  assert.ok(results[0].multiplier > 0, "the banked shell lands");
  assert.ok(
    Math.abs(results[1].damage - results[0].damage * UPGRADES.bankShot.damage[0]) < 1e-9,
    `bounced pay ${results[1].damage} vs ${results[0].damage}×${UPGRADES.bankShot.damage[0]}`,
  );
});

test("tuned engine adds fifteen percent speed and a full-speed back-step", () => {
  const w = setup(yard());
  const modded = addTank(w, { id: 0, faction: "player", unit: "player", x: -20, y: -10, fx: 1, fy: 0 });
  const plain = addTank(w, { id: 1, faction: "enemy", unit: "player", x: -20, y: -14, fx: 1, fy: 0 });
  give(w, ["tuned-engine"], { at: [-20, -10, 1, 0] });
  run(w, 2, w.tanks.map(() => stick(1, 0)));
  const top = HULLS.vanguard.topSpeed;
  assert.ok(Math.abs(plain.drive - top) < 0.05, `stock drive ${plain.drive}`);
  assert.ok(Math.abs(modded.drive - top * UPGRADES.tunedEngine.speed[0]) < 0.05, `modded drive ${modded.drive}`);
  modded.drive = plain.drive = 0;
  run(w, HULLS.vanguard.backStepGrace - 0.02, w.tanks.map(() => stick(-1, 0)));
  assert.ok(Math.abs(plain.drive - -top * HULLS.vanguard.reverseShare) < 0.05, `stock back-step ${plain.drive}`);
  assert.ok(Math.abs(modded.drive - -top * UPGRADES.tunedEngine.speed[0] * UPGRADES.tunedEngine.reverse) < 0.05, `modded back-step ${modded.drive}`);
});

test("wide tracks ignore grip and slope penalties", () => {
  const spec = yard({
    terrain: [
      surface({ kind: "mud", shape: polygon([[-29, -21], [-2, -21], [-2, 21], [-29, 21]]) }),
      plateau({ tier: 1, shape: polygon([[10, -21], [29, -21], [29, 21], [10, 21]]) }),
      ramp({ from: 0, to: 1, quad: [[4, -6], [4, 6], [10, 6], [10, -6]] }),
    ],
  });
  const w = setup(spec);
  const modded = addTank(w, { id: 0, faction: "player", unit: "player", x: -26, y: 0, fx: 1, fy: 0 });
  const plain = addTank(w, { id: 1, faction: "enemy", unit: "player", x: -26, y: 8, fx: 1, fy: 0 });
  give(w, ["wide-tracks"], { at: [-26, 0, 1, 0] });
  run(w, 2, w.tanks.map(() => stick(1, 0)));
  for (const tank of w.tanks) {
    stepTanks(w.ctx.world, [tank], [stick(0, 1)]);
    const lateral = tank.vx * -tank.fy + tank.vy * tank.fx;
    const name = tank === modded ? "wide" : "stock";
    if (tank === modded) assert.ok(Math.abs(lateral) < 1e-9, `${name} lateral ${lateral}`);
    else assert.ok(Math.abs(lateral) > 0.05, `${name} lateral ${lateral}`);
  }
  modded.x = 4.5;
  modded.y = 0;
  plain.x = 4.5;
  plain.y = -3;
  modded.fx = 1;
  modded.fy = 0;
  plain.fx = 1;
  plain.fy = 0;
  modded.vx = modded.vy = plain.vx = plain.vy = 0;
  modded.drive = plain.drive = 0;
  run(w, 0.6, w.tanks.map(() => stick(1, 0)));
  assert.ok(modded.drive > plain.drive + 0.1, `uphill ${modded.drive} vs ${plain.drive}`);
  assert.ok(Math.abs(modded.drive - HULLS.vanguard.topSpeed) < 0.05, `wide tracks ignore the slope: ${modded.drive}`);
});

test("fast traverse slews the turret half again faster and cuts reload", () => {
  const w = setup(yard());
  const modded = addTank(w, { id: 0, faction: "player", unit: "player", x: 0, y: 0, fx: 1, fy: 0 });
  const plain = addTank(w, { id: 1, faction: "enemy", unit: "player", x: -20, y: 0, fx: 1, fy: 0 });
  give(w, ["fast-traverse"], { at: [0, 0, 1, 0] });
  const steps = [modded, plain].map((tank) => {
    let n = 0;
    while (!(tank.tx === 0 && tank.ty === 1) && n < 400) {
      stepTanks(w.ctx.world, [tank], [{ aim: { x: 0, y: AXIS } }]);
      n += 1;
    }
    return n;
  });
  assert.ok(
    Math.abs(steps[0] / steps[1] - 1 / UPGRADES.fastTraverse.turret[0]) < 0.2,
    `slew ${steps[0]} vs ${steps[1]} steps`,
  );
  assert.equal(modded.mods.reload, UPGRADES.fastTraverse.reload[0]);
});

test("side skirts rate a side hit as frontal", () => {
  const w = setup(yard());
  const player = addTank(w, { id: 0, faction: "player", unit: "player", x: 0, y: 0, fx: 0, fy: 1 });
  const enemy = addTank(w, { id: 1, faction: "enemy", unit: "basic", x: 6, y: 0, fx: -1, fy: 0, tx: -1, ty: 0 });
  const shoot = (events) => {
    if (w.shells.shells.length === 0) fireShell(w.shells, enemy, events);
  };
  const plain = until(w, (events) => events.some((e) => e.type === "tank-hit" && e.target === 0), 3, null, shoot);
  const first = plain.find((e) => e.type === "tank-hit" && e.target === 0);
  assert.equal(first.zone, "side");
  player.sp = player.spMax;
  give(w, ["side-skirts"], { at: [0, 0, 0, 1] });
  const carded = until(w, (events) => events.some((e) => e.type === "tank-hit" && e.target === 0), 3, null, shoot);
  const hit = carded.find((e) => e.type === "tank-hit" && e.target === 0);
  assert.equal(hit.zone, "side");
  assert.equal(hit.damage, GUNS.light.damage * 0.5, `side hit ${hit.damage} counts as frontal`);
  assert.ok(hit.damage < first.damage);
});

test("repair drone restores one SP every six seconds after four without a hit", () => {
  const w = setup(yard());
  const player = addTank(w, { id: 0, faction: "player", unit: "player", x: 0, y: 0 });
  give(w, ["repair-drone"]);
  player.sp = 3;
  run(w, UPGRADES.repairDrone.wait - 0.1);
  assert.equal(player.sp, 3, "no tick inside the quiet window");
  run(w, UPGRADES.repairDrone.rate[0] + 0.2);
  assert.equal(player.sp, 4, "one SP after the wait plus the rate");
  run(w, UPGRADES.repairDrone.rate[0]);
  assert.equal(player.sp, 5, "one more SP a rate later");
});

test("reactive plate absorbs the first hit after ten unhit seconds", () => {
  const w = setup(yard());
  const player = addTank(w, { id: 0, faction: "player", unit: "player", x: 0, y: 0 });
  const enemy = addTank(w, { id: 1, faction: "enemy", unit: "basic", x: 0, y: 6, fx: 0, fy: -1, tx: 0, ty: -1 });
  give(w, ["reactive-plate"], { at: [0, 0, 0, 1] });
  run(w, UPGRADES.reactivePlate.charge[0] - 0.2);
  assert.notEqual(player.absorb, true, "the plate is still charging");
  run(w, 0.4);
  assert.equal(player.absorb, true, "charged after ten unhit seconds");
  const events = until(w, (e) => e.some((ev) => ev.type === "tank-hit" && ev.target === 0), 3, null, (evs) => {
    if (w.shells.shells.length === 0) fireShell(w.shells, enemy, evs);
  });
  const hit = events.find((e) => e.type === "tank-hit" && e.target === 0);
  assert.equal(hit.absorbed, true);
  assert.equal(hit.damage, 0);
  assert.equal(player.sp, player.spMax, "the plate eats the whole hit");
  assert.notEqual(player.absorb, true, "the plate is spent");
});

test("mines drop on the ability button and detonate under an enemy", () => {
  const w = setup(yard());
  const player = addTank(w, { id: 0, faction: "player", unit: "player", x: 0, y: 0 });
  const enemy = addTank(w, { id: 1, faction: "enemy", unit: "basic", x: 0, y: 6 });
  give(w, ["mines"], { at: [0, 0] });
  assert.equal(w.up.mineCharges, UPGRADES.mines.charges);
  const dropped = step(w, [{ ability: true }]);
  assert.ok(dropped.some((e) => e.type === "mine-dropped"), "one mine on the press edge");
  step(w, [{ ability: true }]);
  assert.equal(w.up.mineCharges, UPGRADES.mines.charges - 1, "holding the button drops one");
  step(w, [{ ability: false }]);
  step(w, [{ ability: true }]);
  step(w, [{ ability: false }]);
  step(w, [{ ability: true }]);
  assert.equal(w.up.mineCharges, 0, "three charges spent");
  step(w, [{ ability: false }]);
  step(w, [{ ability: true }]);
  assert.equal(w.up.mines.length, UPGRADES.mines.charges, "no fourth mine");
  enemy.x = 0;
  enemy.y = -1.1;
  enemy.flies = true;
  for (let k = 0; k < (UPGRADES.mines.arm + 1) / DT; k += 1) step(w);
  assert.equal(w.up.mines.length, UPGRADES.mines.charges, "nothing in the air sets one off");
  enemy.flies = false;
  const events = until(w, (e) => e.some((ev) => ev.type === "mine-detonated"), UPGRADES.mines.arm + 1);
  assert.ok(events.some((e) => e.type === "mine-detonated"));
  assert.ok(enemy.sp < UNITS.basic.sp, "the enemy takes the blast");
  assert.equal(player.sp, player.spMax, "the owner is spared");
});

test("demolition widens player-set blasts and spares the player", () => {
  const spec = yard({ props: [barrel(0, 0)] });
  const w = setup(spec);
  const player = addTank(w, { id: 0, faction: "player", unit: "player", x: -3.2, y: 0, fx: 1, fy: 0, tx: 1, ty: 0 });
  give(w, ["demolition"], { at: [-3.2, 0, 1, 0] });
  const events = until(w, (e) => e.some((ev) => ev.type === "prop-triggered" && ev.kind === "barrel" && ev.state === "spent"), 3, null, (evs) => {
    if (w.shells.shells.length === 0) fireShell(w.shells, player, evs);
  });
  const boom = events.find((e) => e.type === "prop-triggered" && e.kind === "barrel");
  assert.ok(
    Math.abs(boom.blast - PROPS.barrel.blast * (1 + UPGRADES.demolition.reach)) < 1e-9,
    `blast ${boom.blast}`,
  );
  run(w, 0.3);
  assert.equal(player.sp, player.spMax, "the owner stands in his own blast");
});

test("a pick inside an action stream replays to the same state hash", () => {
  const spec = yard({ props: [barrel(6, -4)] });
  const runs = [];
  for (let k = 0; k < 2; k += 1) {
    const w = setup(spec, { seed: 7 });
    const player = addTank(w, { id: 0, faction: "player", unit: "player", x: -20, y: -10, fx: 1, fy: 0 });
    addTank(w, { id: 1, unit: "basic", x: 14, y: -6 });
    landSupply(w.uctx, w.up, w.log);
    const script = [
      [40, stick(1, 0)],
      [40, stick(1, 1)],
      [30, null],
    ];
    for (const [frames, action] of script) {
      for (let i = 0; i < frames; i += 1) step(w, w.tanks.map((t) => (t === player ? action : null)));
    }
    player.x = w.up.drop.x;
    player.y = w.up.drop.y;
    until(w, (events) => events.some((e) => e.type === "upgrade-offered"), 2);
    step(w, [{ pick: 1 }]);
    run(w, 2, w.tanks.map((t) => (t === player ? stick(1, 0) : null)));
    runs.push(
      JSON.stringify({
        tanks: w.tanks,
        shells: w.shells,
        up: w.up,
        props: w.state.props,
        chunks: w.state.chunks,
        revision: w.state.worldRevision,
      }),
    );
  }
  assert.equal(runs[0], runs[1], "same actions and pick, same state");
});

test("a card grows by level up to its limit and then leaves the deck", () => {
  const all = CARDS.flatMap((card) => Array(cardMax(card.id) + 2).fill(card.id));
  const build = normalizeBuild([...all, "no-such-card", 7]);
  for (const card of CARDS) assert.equal(cardLevel(build, card.id), cardMax(card.id), card.id);
  assert.deepEqual(normalizeBuild(null), []);
  const at = (count, id) => {
    const w = setup(yard());
    const player = addTank(w, { id: 0, faction: "player", unit: "player", x: 0, y: 0 });
    applyBuild(w.up, player, Array(count).fill(id));
    return { m: player.mods, up: w.up };
  };
  const rises = [["ap-core", "frontShift"], ["he-shells", "splash"], ["double-tap", "burst"], ["bank-shot", "bounceDamage"], ["tuned-engine", "speed"], ["fast-traverse", "turret"], ["demolition", "demolition"]];
  for (const [id, key] of rises) for (let n = 2; n <= cardMax(id); n += 1) assert.ok(at(n, id).m[key] > at(n - 1, id).m[key], `${id} level ${n}`);
  assert.ok(at(3, "fast-traverse").m.reloadCard < at(1, "fast-traverse").m.reloadCard);
  assert.equal(at(2, "double-tap").m.reloadCard, UPGRADES.doubleTap.reload[1], "a third round costs more reload");
  assert.equal(at(3, "mines").up.mineCharges, 3 * UPGRADES.mines.charges);
  const full = at(cardMax("ap-core"), "ap-core").up;
  assert.ok(!full.deck.some((i) => CARDS[i].id === "ap-core"), "a full card is offered no more");
  assert.ok(at(1, "ap-core").up.deck.some((i) => CARDS[i].id === "ap-core"));
  for (const card of CARDS) assert.equal(Boolean(card.moreDesc), cardMax(card.id) > 1, `${card.id} names its next level`);
});

test("a family the player leans on comes up more often", () => {
  const share = (build) => {
    let family = 0;
    let total = 0;
    for (let seed = 1; seed <= 300; seed += 1) {
      const w = setup(yard(), { seed });
      const player = addTank(w, { id: 0, faction: "player", unit: "player", x: 10, y: 10 });
      applyBuild(w.up, player, build);
      landSupply(w.uctx, w.up, w.log);
      until(w, (events) => events.some((e) => e.type === "upgrade-offered"), 2);
      for (const i of w.up.drop.cards) {
        total += 1;
        if (CARDS[i].family === "protection") family += 1;
      }
    }
    return family / total;
  };
  assert.ok(share(["repair-drone", "reactive-plate", "repair-drone"]) > share([]) * 1.3);
});

test("a supply owed while another lies on the field lands when that one is taken", () => {
  const w = setup(yard(), { drops: 3 });
  w.up.kills = [2];
  const player = addTank(w, { id: 0, faction: "player", unit: "player", x: -20, y: -10 });
  killSupply(w.uctx, w.up, w.log, 0, player.gun, 1, [3, 4]);
  assert.equal(w.up.drop, null);
  killSupply(w.uctx, w.up, w.log, 0, player.gun, 2, [3, 4]);
  assert.deepEqual([w.up.drop.x, w.up.drop.y], [3, 4], "the wreck drops it where it stood");
  killSupply(w.uctx, w.up, w.log, 0, player.gun, 3, [8, 8]);
  assert.equal(w.up.due, 0, "one supply for one mark");
  oweSupply(w.uctx, w.up, w.log, 0, player.gun);
  settleSupply(w.uctx, w.up, w.log, 0, player.gun);
  assert.equal(w.up.due, 1);
  player.x = 3;
  player.y = 4;
  until(w, (events) => events.some((e) => e.type === "upgrade-offered"), 2);
  step(w, [{ pick: 0 }]);
  settleSupply(w.uctx, w.up, w.log, 0, player.gun);
  assert.deepEqual([w.up.due, w.up.drop.x, w.up.drop.y, w.up.dropsLeft], [0, 10, 10, 1]);
});
