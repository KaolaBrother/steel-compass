import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BOSS_DUEL,
  BOSS_DUELS,
  createSlice,
  fireShot,
  spawnEnemy,
  stepSlice,
} from "./game-slice.mjs";
import { createCampaign, restoreCampaignSnapshot } from "./campaign.mjs";
import { ACTIONS } from "./screens.mjs";
import { GRID, STAGES } from "./stage-layouts.mjs";

const DT = 1 / 60;
const EPS = 1e-6;
const ARENAS = [
  { encounter: "guard", level: 4 },
  { encounter: "marshal", level: 7 },
  { encounter: "crown", level: 10 },
];

const ofType = (events, type) => events.filter((event) => event.type === type);
const wire = (value) => JSON.parse(JSON.stringify(value));

function arena(level, seed, options = {}) {
  return createSlice({
    stage: STAGES[level - 1],
    enemySeed: seed,
    wave: { encounter: level, remaining: 1 },
    player: { invincible: 1e9 },
    ...options,
  });
}

function drive(slice, predicate, seconds = 30, onStep = null) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / DT) && !predicate(slice, events); i += 1) {
    const step = stepSlice(slice, {}, DT);
    events.push(...step);
    if (onStep) onStep(slice, step);
  }
  return events;
}

const bossOf = (slice) => slice.enemies.find((enemy) => enemy.duel);

function duel(encounter, spec = {}) {
  const slice = createSlice({ player: { x: 0, y: -12, invincible: 1e9 } });
  const boss = spawnEnemy(slice, { variant: "boss", encounter, x: 0, y: 0, direction: "up", ...spec });
  return { slice, boss };
}

function shellAt(slice, boss) {
  fireShot(slice, { x: boss.x, y: boss.y + 1.2, direction: "up", faction: "player", damage: 1 });
  return ofType(stepSlice(slice, {}, DT), "tank-hit").find((event) => event.target === boss.id);
}

test("the last ordinary death announces the boss and it appears at the bridge gate three seconds later", () => {
  const slice = createSlice({
    stage: STAGES[3],
    enemySeed: 1,
    wave: { encounter: 4, remaining: 1 },
    player: { invincible: 1e9 },
  });
  const ordinary = spawnEnemy(slice, { variant: "basic", x: -12, y: -12 });
  assert.equal(ofType(drive(slice, () => false, 1), "boss-incoming").length, 0);
  ordinary.takeDamage(ordinary.health);
  const events = drive(slice, (s) => bossOf(s) !== undefined, 10);
  const [incoming] = ofType(events, "boss-incoming");
  assert.equal(incoming.encounter, "guard");
  assert.deepEqual([incoming.column, incoming.row], [6, 3]);
  assert.equal(incoming.duration, BOSS_DUEL.incoming);
  const spawned = ofType(events, "enemy-spawned").find((event) => event.variant === "boss");
  assert.ok(Math.abs(spawned.at - incoming.at - BOSS_DUEL.incoming) <= 2 * DT + EPS);
  assert.deepEqual([spawned.column, spawned.row], [6, 3]);
});

test("an authored bossGate cell replaces the default gate", () => {
  const stage = { ...STAGES[3], bossGate: { column: 0, row: 0 } };
  const slice = arena(4, 1, { stage });
  const events = drive(slice, (s) => bossOf(s) !== undefined, 10);
  assert.deepEqual([ofType(events, "boss-incoming")[0].column, ofType(events, "boss-incoming")[0].row], [0, 0]);
  assert.equal(bossOf(slice).x, GRID.origin.x);
});

test("an idle player sees each boss leave the gate and reach its arena in 20 of 20 seeds", () => {
  for (const { encounter, level } of ARENAS) {
    for (let seed = 1; seed <= 20; seed += 1) {
      const slice = arena(level, seed);
      const events = drive(slice, (_, all) => all.some((event) => event.type === "duel-entrance-completed"), 12);
      const done = ofType(events, "duel-entrance-completed")[0];
      assert.ok(done, `${encounter} seed ${seed} never completed its entrance`);
      const gateRow = STAGES[level - 1].bossGate?.row ?? 0;
      assert.equal(done.y, GRID.origin.y + (gateRow + BOSS_DUEL.entranceCells) * GRID.cellSize, `${encounter} seed ${seed}`);
      assert.equal(ofType(events, "enemy-shot-fired").length, 0);
      assert.equal(ofType(events, "special-windup-started").length, 0);
    }
  }
});

test("the entering boss takes no damage from any source", () => {
  const slice = arena(4, 1);
  drive(slice, (s) => bossOf(s) !== undefined, 10);
  const boss = bossOf(slice);
  const hit = shellAt(slice, boss);
  assert.equal(hit.damage, 0);
  assert.equal(hit.blocked, true);
  boss.takeDamage(999);
  assert.equal(boss.health, BOSS_DUELS.guard.health);
});

test("each duel runs incoming, entrance, attack, weak window, phase break, finale and destroyed", () => {
  for (const { encounter, level } of ARENAS) {
    const slice = arena(level, 5);
    const events = drive(slice, (s) => s.outcome !== null, 120, (s, step) => {
      const boss = bossOf(s);
      if (boss && step.some((event) => event.type === "duel-weak-window-opened")) boss.takeDamage(8);
    });
    const order = [
      "boss-incoming",
      "enemy-spawned",
      "duel-entrance-completed",
      "special-windup-started",
      "duel-weak-window-opened",
      "duel-phase-broken",
      "boss-phase-changed",
      "duel-finale-started",
      "boss-destroyed",
      "level-complete",
    ];
    let cursor = -1;
    for (const type of order) {
      const index = events.findIndex((event, i) => i > cursor && event.type === type);
      assert.ok(index > cursor, `${encounter} missing ${type} after ${order[order.indexOf(type) - 1]}`);
      cursor = index;
    }
    assert.deepEqual(
      ofType(events, "duel-phase-broken").map((event) => event.phase),
      BOSS_DUELS[encounter].thresholds.map((_, index) => index + 1),
    );
    assert.equal(ofType(events, "boss-destroyed").length, 1);
    const finale = ofType(events, "duel-finale-started")[0];
    const down = ofType(events, "boss-destroyed")[0];
    assert.ok(Math.abs(down.at - finale.at - BOSS_DUEL.finale) <= 2 * DT + EPS);
    const complete = ofType(events, "level-complete")[0];
    assert.ok(complete.at - down.at >= slice.wave.completeDelay - 2 * DT);
  }
});

test("a hit inside the weak window removes twice the health and delays the next wind-up once", () => {
  const { slice, boss } = duel("guard");
  stepSlice(slice, {}, DT);
  const outside = shellAt(slice, boss);
  assert.equal(outside.damage, 1);
  assert.equal(outside.weak, undefined);
  drive(slice, () => boss.attack?.stage === "recover");
  const before = boss.attack.remaining;
  const inside = shellAt(slice, boss);
  assert.equal(inside.damage, 2);
  assert.equal(inside.weak, true);
  assert.ok(Math.abs(boss.attack.remaining - (before + BOSS_DUEL.weakDelay - DT)) <= EPS);
  const delayed = boss.attack.remaining;
  assert.equal(shellAt(slice, boss).damage, 2);
  assert.ok(Math.abs(boss.attack.remaining - (delayed - DT)) <= EPS);
  const events = drive(slice, (_, all) => all.some((event) => event.type === "special-windup-started"));
  assert.equal(ofType(events, "duel-weak-window-closed")[0].cause, "expired");
});

test("a phase break clears enemy shells, keeps player shells and shields the boss for the cue", () => {
  const { slice, boss } = duel("guard", { health: 33 });
  stepSlice(slice, {}, DT);
  fireShot(slice, { x: 10, y: 10, direction: "up", faction: "enemy" });
  fireShot(slice, { x: -10, y: 10, direction: "up", faction: "player" });
  boss.takeDamage(1);
  const events = stepSlice(slice, {}, DT);
  const [broken] = ofType(events, "duel-phase-broken");
  assert.equal(broken.phase, 1);
  assert.equal(broken.shellsCleared, 1);
  assert.deepEqual(slice.shots.map((shot) => shot.faction), ["player"]);
  assert.equal(ofType(events, "special-windup-cancelled")[0].cause, "phase-break");
  const hit = shellAt(slice, boss);
  assert.equal(hit.damage, 0);
  assert.equal(hit.blocked, true);
  assert.equal(boss.health, 32);
});

test("marshal and crown phases bring escorts through the gate and the finale removes the survivors", () => {
  for (const { encounter, level } of ARENAS) {
    const slice = arena(level, 3);
    const events = drive(slice, (s) => bossOf(s)?.duel.entrance === undefined && bossOf(s) !== undefined, 20);
    const boss = bossOf(slice);
    for (const threshold of BOSS_DUELS[encounter].thresholds) {
      boss.health = threshold;
      events.push(...drive(slice, () => false, 4));
    }
    const entered = ofType(events, "enemy-spawned").filter((event) => event.escort);
    assert.equal(entered.length, BOSS_DUELS[encounter].escorts.flat().length, encounter);
    for (const escort of entered) {
      assert.equal(escort.boss, boss.id);
      assert.equal(slice.enemies.find((enemy) => enemy.id === escort.enemy).intent, "raid");
      assert.deepEqual([escort.column, escort.row], [6, 0]);
    }
    fireShot(slice, { x: 12, y: 0, direction: "up", faction: "enemy" });
    const alive = slice.enemies.filter((enemy) => enemy.escort).map((enemy) => enemy.id);
    assert.equal(alive.length, entered.length);
    const score = slice.score;
    boss.health = 0;
    const finale = stepSlice(slice, {}, DT);
    assert.deepEqual(ofType(finale, "duel-escort-removed").map((event) => event.enemy), alive);
    assert.equal(slice.enemies.length, 1);
    assert.equal(slice.shots.filter((shot) => shot.faction === "enemy").length, 0);
    assert.equal(slice.score, score);
  }
});

function savedCampaign(predicate) {
  const campaign = createCampaign({ enemySeed: 21 });
  campaign.action({ type: ACTIONS.selectLevel, level: 7 });
  campaign.slice.wave.remaining = 1;
  campaign.slice.player.invincible = 1e9;
  for (let i = 0; i < Math.round(60 / DT) && !predicate(campaign.slice); i += 1) {
    campaign.step({}, DT);
    const boss = bossOf(campaign.slice);
    if (boss && predicate.provoke) predicate.provoke(boss);
  }
  assert.ok(predicate(campaign.slice), "the moment never arrived");
  return campaign;
}

test("saves taken while incoming, entering, weak, breaking and in the finale resume the same moment", () => {
  const finale = (slice) => bossOf(slice)?.duel.finale !== undefined;
  finale.provoke = (boss) => {
    if (boss.duel.entrance === undefined && boss.duel.finale === undefined) boss.health = 0;
  };
  const delayed = (slice) => bossOf(slice)?.attack?.delayed === true;
  delayed.provoke = (boss) => {
    if (boss.attack?.stage === "recover" && !boss.attack.delayed) boss.takeDamage(1);
  };
  const breaking = (slice) => bossOf(slice)?.attack?.stage === "cue" && bossOf(slice).attack.remaining < 0.6;
  breaking.provoke = (boss) => {
    if (boss.duel.entrance === undefined && boss.duel.phase === 0) boss.health = Math.min(boss.health, 33);
  };
  const moments = {
    breaking,
    incoming: (slice) => slice.wave.bossIncoming !== undefined && slice.wave.bossIncoming < 2,
    entrance: (slice) => bossOf(slice)?.duel.entrance !== undefined && bossOf(slice).y > -11,
    weak: delayed,
    finale,
  };
  for (const [label, predicate] of Object.entries(moments)) {
    const live = savedCampaign(predicate);
    const snapshot = wire(live.capture());
    const restored = restoreCampaignSnapshot(snapshot, { enemySeed: 21 });
    assert.deepEqual(wire(restored.capture()), snapshot, `${label} did not hydrate to the same moment`);
    for (let i = 0; i < Math.round(6 / DT); i += 1) {
      assert.deepEqual(restored.step({}, DT), live.step({}, DT), `${label} diverged at step ${i}`);
    }
  }
});

test("a queued escort survives a save", () => {
  const live = savedCampaign((slice) => bossOf(slice) !== undefined && bossOf(slice).duel.entrance === undefined);
  const boss = bossOf(live.slice);
  boss.duel.phase = 1;
  boss.health = 33;
  boss.duel.escorts = ["basic"];
  live.sync();
  const restored = restoreCampaignSnapshot(wire(live.capture()), { enemySeed: 21 });
  assert.deepEqual(bossOf(restored.slice).duel.escorts, ["basic"]);
  assert.equal(ofType(restored.step({}, DT), "enemy-spawned")[0].escort, true);
  assert.equal(restored.slice.enemies.find((enemy) => enemy.escort).variant, "basic");
});

test("the stage-seven mid-duel v1 save hydrates onto the new health and the duel continues", () => {
  const snapshot = JSON.parse(readFileSync(new URL("./fixtures/v1/v1-stage7-marshal-duel.json", import.meta.url), "utf8"));
  const campaign = restoreCampaignSnapshot(snapshot);
  const boss = bossOf(campaign.slice);
  assert.equal(boss.health, BOSS_DUELS.marshal.health);
  assert.equal(boss.maxHealth, BOSS_DUELS.marshal.health);
  campaign.slice.player.invincible = 1e9;
  const events = [];
  for (let i = 0; i < Math.round(8 / DT); i += 1) events.push(...campaign.step({}, DT));
  assert.ok(ofType(events, "enemy-shot-fired").length >= 1);
  assert.ok(ofType(events, "duel-weak-window-opened").length >= 1);
  assert.equal(ofType(events, "duel-entrance-completed").length, 0);
});

test("the same seed and inputs give the same duel event log", () => {
  const inputs = ["up", null, "left", "up", "right", null];
  const log = () => {
    const slice = arena(10, 77);
    const events = [];
    for (let i = 0; i < Math.round(40 / DT); i += 1) {
      events.push(...stepSlice(slice, { direction: inputs[Math.floor(i / 45) % inputs.length], fire: i % 20 === 0 }, DT));
    }
    return events;
  };
  const first = log();
  assert.ok(ofType(first, "duel-weak-window-opened").length > 3);
  assert.deepEqual(log(), first);
});
