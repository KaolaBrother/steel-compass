import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "./arena/compile.mjs";
import { arena, polygon } from "./arena/spec.mjs";
import { armTank, applyDamage, createShellState } from "./ballistics.mjs";
import { createTank } from "./kinematics.mjs";
import { ARENA_STYLE_KILLS } from "./screens.mjs";
import { classifyKill, createMomentum, drawSupportCharge, momentumKill, STYLE_KINDS } from "./stakes.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { MOMENTUM, PICKUP, SIM, UNITS } from "./tuning.mjs";
import { createUpgradeState, createUpgrades, stepUpgrades } from "./upgrades.mjs";
import { createWorldProps, createWorldPropsState, stepWorldProps } from "./world-props.mjs";

const DT = SIM.dt;
const CHAIN_MAX = 5;

function yard() {
  return arena({
    level: 1,
    name: "toy yard",
    biome: "courtyard",
    landmark: "test",
    tacticalIdea: "test",
    size: { w: 60, h: 44 },
    outline: polygon([[-30, -22], [30, -22], [30, 22], [-30, 22]]),
    markers: { start: [-28, -20], supply: [[10, 10]] },
  });
}

function setup(seed = 1) {
  const compiled = compileArena(yard());
  const ctx = createWorldProps(compiled);
  const state = createWorldPropsState(ctx, { seed });
  const uctx = createUpgrades({ compiled, ballistics: ctx.ballistics, isActive: ctx.isActive });
  const up = createUpgradeState(uctx, { seed });
  return { compiled, ctx, state, uctx, up, shells: createShellState(), tanks: [], log: [] };
}

function addTank(w, { id, faction = "enemy", unit = "basic", x, y, fx = 0, fy = 1, tier }) {
  const t = armTank(createTank(w.ctx.world, { id, faction, hull: UNITS[unit].hull, x, y, fx, fy, tier }), unit);
  w.tanks.push(t);
  return t;
}

function step(w, pre = null) {
  const events = [];
  pre?.(events);
  const player = w.tanks.find((t) => t.faction === "player") ?? null;
  stepWorldProps(w.ctx, w.state, w.tanks, w.shells, events);
  stepUpgrades(w.uctx, w.up, w.tanks, w.shells, events, { player });
  w.log.push(...events);
  return events;
}

function killAt(w, tank, info = {}) {
  return step(w, (events) => {
    applyDamage(tank, 99, events, {
      at: w.up.step * DT,
      x: tank.x,
      y: tank.y,
      cause: "shell",
      zone: "side",
      shell: 1,
      bounced: false,
      originTier: 0,
      source: "player",
      owner: 0,
      ...info,
    });
  });
}

test("each style kill classifies from its hit shape and is named", () => {
  assert.equal(classifyKill({ cause: "shell", zone: "rear" }), "rear");
  assert.equal(classifyKill({ cause: "shell", bounced: true }), "ricochet");
  assert.equal(classifyKill({ cause: "splash", source: "prop" }), "chain");
  assert.equal(classifyKill({ cause: "shell", originTier: 1 }, 0), "high");
  assert.equal(classifyKill({ cause: "crush" }), "crush");
  assert.equal(classifyKill({ cause: "shell" }), null, "a plain kill is not styled");
  assert.equal(classifyKill({ cause: "shell", zone: "rear", blocked: true }), null, "a blocked hit is no kill");
  for (const kind of STYLE_KINDS) assert.ok(ARENA_STYLE_KILLS[kind], `${kind} is named on screen`);
});

test("a styled kill climbs one extra chain step", () => {
  const m = createMomentum();
  const events = [];
  assert.equal(momentumKill(m, 1, null, events), 1);
  assert.equal(momentumKill(m, 2, "rear", events), 3, "styled kill steps +2");
  assert.ok(events.some((e) => e.type === "style-kill" && e.kind === "rear"));
});

test("style kills are detected and named once each through the sim", () => {
  const w = setup();
  addTank(w, { id: 0, faction: "player", unit: "player", x: 0, y: 0 });
  const seen = new Set();
  const cases = [
    { zone: "rear" },
    { bounced: true },
    { cause: "splash", source: "prop", owner: "prop:0", by: 0 },
    { originTier: 1 },
    { cause: "crush", source: "prop", owner: "prop:0", by: 0 },
  ];
  cases.forEach((info, k) => {
    const tank = addTank(w, { id: k + 1, unit: "basic", x: 10 + k, y: 0, tier: 0 });
    const events = killAt(w, tank, info);
    const style = events.find((e) => e.type === "style-kill");
    assert.ok(style, `kill ${k} announces a style`);
    assert.equal(style.target, tank.id);
    seen.add(style.kind);
  });
  assert.deepEqual([...seen].sort(), [...STYLE_KINDS].sort(), "all five kinds detected once");
  for (const kind of seen) assert.ok(ARENA_STYLE_KILLS[kind], `${kind} is named on screen`);
});

test("the chain reaches Overdrive at five steps for six seconds at reload times 0.6", () => {
  const w = setup();
  const player = addTank(w, { id: 0, faction: "player", unit: "player", x: 0, y: 0 });
  const m = w.up.momentum;
  for (let k = 0; k < 3; k += 1) {
    killAt(w, addTank(w, { id: k + 1, unit: "basic", x: 10 + k * 2, y: 0 }), { zone: "rear" });
  }
  assert.equal(m.chain.multiplier, CHAIN_MAX, "styled kills climb +2");
  const started = w.log.filter((e) => e.type === "overdrive-started");
  assert.equal(started.length, 1, "Overdrive starts once");
  assert.equal(m.overdrive.active, true);
  assert.ok(player.mods && player.mods.reload === MOMENTUM.overdrive.reload, "reload -40 %");
  const until = m.overdrive.until;
  assert.ok(Math.abs(until - started[0].at - MOMENTUM.overdrive.seconds) < 1e-9, `until ${until}`);
  while (w.up.step * DT < until - DT) step(w);
  assert.equal(m.overdrive.active, true, "still on inside the window");
  step(w);
  step(w);
  const ended = w.log.filter((e) => e.type === "overdrive-ended");
  assert.equal(ended.length, 1, "Overdrive ends once");
  assert.equal(m.overdrive.active, false);
  assert.equal(player.mods.reload, player.mods.reloadCard, "reload restores after Overdrive");
});

test("a hit taken resets the chain and ends Overdrive", () => {
  const w = setup();
  const player = addTank(w, { id: 0, faction: "player", unit: "player", x: 0, y: 0 });
  const m = w.up.momentum;
  for (let k = 0; k < 3; k += 1) {
    killAt(w, addTank(w, { id: k + 1, unit: "basic", x: 10 + k * 2, y: 0 }), { zone: "rear" });
  }
  assert.equal(m.overdrive.active, true);
  const events = step(w, (evs) => {
    applyDamage(player, 1, evs, { at: w.up.step * DT, x: player.x, y: player.y, cause: "shell", zone: "side", source: "enemy", owner: 9 });
  });
  assert.equal(m.chain.multiplier, 1, "the chain resets");
  assert.equal(m.overdrive.active, false, "Overdrive ends on the hit");
  assert.ok(events.some((e) => e.type === "overdrive-ended"));
});

test("the chain charges the support ability", () => {
  const w = setup();
  addTank(w, { id: 0, faction: "player", unit: "player", x: 0, y: 0 });
  const m = w.up.momentum;
  killAt(w, addTank(w, { id: 1, unit: "basic", x: 10, y: 0 }), {});
  assert.equal(m.support, 1 * MOMENTUM.chargePerStep);
  killAt(w, addTank(w, { id: 2, unit: "basic", x: 12, y: 0 }), { zone: "rear" });
  assert.equal(m.support, (1 + 1 + MOMENTUM.styleStep) * MOMENTUM.chargePerStep, "styled kills charge double");
});

test("a full support meter pays one support charge, and holds one charge's worth while the slots are full", () => {
  const m = createMomentum();
  m.support = MOMENTUM.supportCost - 1;
  assert.equal(drawSupportCharge(m, true), false);
  assert.equal(m.support, MOMENTUM.supportCost - 1);
  m.support = MOMENTUM.supportCost + 3;
  assert.equal(drawSupportCharge(m, false), false);
  assert.equal(m.support, MOMENTUM.supportCost, "no room: the meter keeps one charge ready");
  m.support += 2;
  assert.equal(drawSupportCharge(m, true), true);
  assert.equal(m.support, 2);

  const sim = createArenaSlice(ARENA_REGISTRY[0].stage, { seed: 1 });
  const s = sim.state;
  s.player.invincible = Infinity;
  s.player.invincibleSource = null;
  assert.equal(s.pickups.supportCharges, 0);
  s.upgrades.momentum.support = MOMENTUM.supportCost;
  const granted = stepArenaSlice(sim, {}).filter((e) => e.type === "bonus-effect-applied");
  assert.deepEqual(granted.map((e) => [e.effect, e.count, e.source]), [["support-charge", 1, "momentum"]]);
  assert.equal(s.pickups.supportCharges, 1);
  assert.equal(s.upgrades.momentum.support, 0);
  s.pickups.supportCharges = PICKUP.supportChargeMax;
  s.upgrades.momentum.support = MOMENTUM.supportCost + 4;
  assert.equal(stepArenaSlice(sim, {}).filter((e) => e.type === "bonus-effect-applied").length, 0);
  assert.equal(s.pickups.supportCharges, PICKUP.supportChargeMax);
  assert.equal(s.upgrades.momentum.support, MOMENTUM.supportCost);
});

test("an absorbed hit still resets momentum but an invincible block does not", () => {
  const w = setup();
  const player = addTank(w, { id: 0, faction: "player", unit: "player", x: 0, y: 0 });
  const m = w.up.momentum;
  killAt(w, addTank(w, { id: 1, unit: "basic", x: 10, y: 0 }), { zone: "rear" });
  assert.ok(m.chain.multiplier > 1);
  player.absorb = true;
  step(w, (evs) => {
    applyDamage(player, 4, evs, { at: w.up.step * DT, x: player.x, y: player.y, cause: "shell", zone: "side", source: "enemy", owner: 9 });
  });
  assert.equal(m.chain.multiplier, 1, "an absorbed hit still breaks the chain");
  killAt(w, addTank(w, { id: 2, unit: "basic", x: 12, y: 0 }), { zone: "rear" });
  assert.ok(m.chain.multiplier > 1);
  player.invincible = 5;
  step(w, (evs) => {
    applyDamage(player, 4, evs, { at: w.up.step * DT, x: player.x, y: player.y, cause: "shell", zone: "side", source: "enemy", owner: 9 });
  });
  assert.ok(m.chain.multiplier > 1, "an invincible block keeps the chain");
});
