import assert from "node:assert/strict";
import test from "node:test";

import { ARENA_REGISTRY, registeredStage } from "./arenas/registry.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { applyDamage, fireShell } from "./ballistics.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { SIM, TANK, VETERANS } from "./tuning.mjs";
import { CARDS, cardMax } from "./upgrades.mjs";
import { onActiveDeck } from "./world-props.mjs";

const IDLE = Object.freeze({ move: { x: 0, y: 0 }, aim: null, fire: false, assist: false });
const DECK = CARDS.flatMap((card) => Array.from({ length: cardMax(card.id) }, () => card.id));

function run(sim, seconds, each = () => {}, until = () => false) {
  const log = [...sim.events];
  for (let k = 0; k < Math.round(seconds / SIM.dt) && sim.state.outcome === null && !until(log); k += 1) {
    each(sim);
    log.push(...stepArenaSlice(sim, IDLE));
  }
  return log;
}

function firstEnemy(stage, build) {
  const sim = createArenaSlice(stage, { seed: 3, build });
  run(sim, 5, (s) => (s.state.player.invincible = 9), () => sim.state.enemies.length > 0);
  return sim.state.enemies[0];
}

test("enemies wear each hit thinner once the carried build passes the free cards, and no thinner past the last one", () => {
  const [free, most] = VETERANS.cards;
  assert.ok(DECK.length > most);
  for (const n of [0, free]) assert.equal(firstEnemy(PROVING_STAGE, DECK.slice(0, n)).tough, undefined, `${n} cards`);
  const toughness = [free + 1, free + 6, most, most + 3].map((n) => firstEnemy(PROVING_STAGE, DECK.slice(0, n)).tough);
  assert.deepEqual(toughness, [1, 6, most - free, most - free].map((extra) => 1 + VETERANS.tough * extra));
  const tank = firstEnemy(PROVING_STAGE, DECK.slice(0, most));
  tank.sp = 10;
  applyDamage(tank, 2, [], { at: 0 });
  assert.ok(Math.abs(tank.sp - (10 - 2 / tank.tough)) < 1e-9);
});

test("strongpoints and bosses are hardened by the same build, and hits on the player bite deeper", () => {
  const { stage } = registeredStage("stage-07");
  const build = DECK.slice(0, VETERANS.cards[1]);
  const breach = createArenaSlice(stage, { seed: 1, build });
  assert.ok(breach.state.strongpoints.length > 0);
  assert.ok(breach.state.strongpoints.every((s) => s.tough > 1));
  const extra = VETERANS.cards[1] - VETERANS.cards[0];
  assert.equal(breach.state.player.tough, 1 / (1 + VETERANS.bite * extra));
  const { player } = breach.state;
  Object.assign(player, { sp: 8, invincible: 0 });
  applyDamage(player, 1, [], { at: 0 });
  assert.ok(Math.abs(player.sp - (8 - (1 + VETERANS.bite * extra))) < 1e-9);
  assert.equal(createArenaSlice(stage, { seed: 1, build: DECK.slice(0, VETERANS.cards[0]) }).state.player.tough, undefined);
  const duel = createArenaSlice({ ...stage, phases: [stage.phases[1]] }, { seed: 1, build });
  run(duel, 20, (s) => (s.state.player.invincible = 9), (log) => log.some((e) => e.variant === "boss"));
  assert.ok(duel.state.enemies.find((t) => t.id === duel.state.duel.boss).tough > 1);
});

test("a blast beside a strongpoint hits it once", () => {
  const { stage } = registeredStage("stage-07");
  const sim = createArenaSlice(stage, { seed: 1, build: ["he-shells"] });
  const { state } = sim;
  const safe = () => {
    state.player.invincible = 9;
    for (const t of state.enemies) t.frozen = true;
  };
  run(sim, 5, safe, () => state.enemies.length > 0);
  const [point] = state.strongpoints;
  const [prey] = state.enemies;
  Object.assign(prey, { x: point.x - point.fy * 2.2, y: point.y + point.fx * 2.2, vx: 0, vy: 0 });
  fireShell(state.shells, state.player, [], { x: prey.x + point.fx * 1.8, y: prey.y + point.fy * 1.8, dx: -point.fx, dy: -point.fy });
  const log = run(sim, 0.5, safe, (l) => l.some((e) => e.type === "tank-hit" && e.target === prey.id));
  assert.equal(log.filter((e) => e.type === "tank-hit" && e.target === point.id && e.cause === "splash").length, 1);
});

test("a boss drives in past a tank parked on its gate instead of waiting for it", () => {
  const bosses = ARENA_REGISTRY.filter(({ stage }) => ["warden", "marshal", "crown"].includes(stage.phases.at(-1).objective.boss));
  assert.equal(bosses.length, 3);
  for (const { number, stage } of bosses) {
    const sim = createArenaSlice({ ...stage, phases: [stage.phases.at(-1)] }, { seed: 1 });
    const [x, y] = sim.state.duel.gate;
    const log = run(sim, 60, (s) => {
      Object.assign(s.state.player, { x, y, vx: 0, vy: 0, invincible: 9 });
      for (const t of s.state.enemies) if (t.id !== s.state.duel.boss) t.sp = 0;
    }, (l) => l.some((e) => e.variant === "boss"));
    const boss = log.find((e) => e.variant === "boss");
    assert.ok(boss, `stage ${number}`);
    assert.ok(Math.hypot(boss.x - x, boss.y - y) >= 2 * TANK.radius, `stage ${number}`);
  }
});

test("a supply earned over a bridge deck lands on firm ground", () => {
  const { stage } = registeredStage("stage-04");
  const landed = (at) => {
    const sim = createArenaSlice(stage, { seed: 1 });
    const { state, ctx } = sim;
    state.upgrades.kills = [1];
    const safe = () => {
      state.player.invincible = 9;
      for (const t of state.enemies) t.frozen = true;
    };
    run(sim, 10, safe, () => state.enemies.length > 0);
    const [prey] = state.enemies;
    Object.assign(prey, { x: at[0], y: at[1], vx: 0, vy: 0, sp: 1, armor: "light" });
    fireShell(state.shells, state.player, [], { x: at[0] - 1.6, y: at[1], dx: 1, dy: 0, damage: 30 });
    const log = run(sim, 20, safe, (l) => l.some((e) => e.type === "supply-landed"));
    const drop = log.find((e) => e.type === "supply-landed");
    assert.ok(drop);
    return { drop, deck: onActiveDeck(ctx.props, drop.x, drop.y) };
  };
  const open = landed([-14, 8]);
  assert.ok(Math.hypot(open.drop.x + 14, open.drop.y - 8) < 1, "on open ground it lands where the tank fell");
  const { from, to } = createArenaSlice(stage, { seed: 1 }).ctx.compiled.props.find((p) => p.kind === "bridge");
  assert.equal(landed([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]).deck, false);
});
