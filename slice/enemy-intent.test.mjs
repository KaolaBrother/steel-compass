import test from "node:test";
import assert from "node:assert/strict";

import { createSlice, stepSlice, spawnEnemy } from "./game-slice.mjs";
import { createCampaign, restoreCampaignSnapshot } from "./campaign.mjs";
import { ACTIONS } from "./screens.mjs";
import { STAGES, GRID, TILE_RULES, cellCenter } from "./stage-layouts.mjs";
import { ENCOUNTERS } from "./encounters.mjs";
import { createEnemyIntent, defaultRaidCap, ENEMY_INTENTS, EAGLE_THREAT } from "./enemy-intent.mjs";
import { createDefenderBot, runStage, summarize } from "./sim-harness.mjs";

const DT = 1 / 30;

function fakeSlice({ walls = [], player = null, enemies = [], raidCap = 99, time = 0 } = {}) {
  const map = new Map();
  for (const wall of walls) {
    const rules = TILE_RULES[wall.element];
    const centre = cellCenter(wall.column, wall.row);
    map.set(`${wall.column},${wall.row}`, {
      element: wall.element,
      column: wall.column,
      row: wall.row,
      x: wall.x ?? centre.x,
      y: wall.y ?? centre.y,
      passable: rules.passable,
      shotPasses: rules.shotPasses,
      destructible: rules.destructible,
      health: wall.health ?? rules.health,
      alive: wall.alive !== false,
      missileHits: 0,
    });
  }
  return {
    stage: { walls: map },
    enemies,
    player,
    wave: { raidCap },
    counters: { wallsRemoved: 0 },
    time,
  };
}

function enemyAt(column, row, options = {}) {
  const centre = cellCenter(column, row);
  return {
    id: options.id ?? "enemy-1",
    variant: options.variant ?? "basic",
    x: centre.x,
    y: centre.y,
    direction: options.direction ?? { x: 0, y: 1 },
    intent: options.intent ?? "raid",
    alive: true,
    thinkRefresh: 1.5,
  };
}

test("defaultRaidCap follows the stage band", () => {
  assert.equal(defaultRaidCap(1), 1);
  assert.equal(defaultRaidCap(2), 1);
  assert.equal(defaultRaidCap(3), 2);
  assert.equal(defaultRaidCap(6), 2);
  assert.equal(defaultRaidCap(7), 3);
  assert.equal(defaultRaidCap(10), 3);
  for (const encounter of ENCOUNTERS) {
    assert.equal(encounter.raidCap, defaultRaidCap(encounter.level));
  }
});

test("spawnEnemy resolves intents from spec, variant default and mix", () => {
  const slice = createSlice({ stage: 1, enemySeed: 1234 });
  assert.equal(spawnEnemy(slice, { variant: "power" }).intent, "raid");
  assert.equal(spawnEnemy(slice, { variant: "armor" }).intent, "raid");
  assert.equal(spawnEnemy(slice, { variant: "bulwark" }).intent, "raid");
  assert.equal(spawnEnemy(slice, { variant: "fast" }).intent, "hunt");
  assert.equal(spawnEnemy(slice, { variant: "mortar" }).intent, "hunt");
  assert.equal(spawnEnemy(slice, { variant: "rail" }).intent, "hunt");
  assert.equal(spawnEnemy(slice, { variant: "basic", intent: "roam" }).intent, "roam");
  assert.equal(spawnEnemy(slice, { variant: "fast", intent: "raid" }).intent, "raid");
  assert.throws(() => spawnEnemy(slice, { variant: "basic", intent: "charge" }), /unknown enemy intent/);
  const basic = spawnEnemy(slice, { variant: "basic" });
  assert.ok(ENEMY_INTENTS.includes(basic.intent));
  const sameSeed = createSlice({ stage: 1, enemySeed: 1234 });
  for (let i = 0; i < 7; i += 1) spawnEnemy(sameSeed, { variant: ["power", "armor", "bulwark", "fast", "mortar", "rail", "basic"][i] });
  const reseed = createSlice({ stage: 1, enemySeed: 1234 });
  for (let i = 0; i < 7; i += 1) spawnEnemy(reseed, { variant: ["power", "armor", "bulwark", "fast", "mortar", "rail", "basic"][i] });
  assert.equal(reseed.enemies.at(-1).intent, sameSeed.enemies.at(-1).intent);
});

test("first roster entry of every encounter carries its authored opening intent", () => {
  for (const encounter of ENCOUNTERS) {
    const head = encounter.roster[0];
    assert.equal(typeof head, "object");
    assert.equal(head.intent, { 1: "roam", 3: "hunt", 9: "hunt" }[encounter.level] ?? "raid");
  }
});

test("raidCap roams extra raiders until a slot frees", () => {
  const intent = createEnemyIntent();
  const a = enemyAt(4, 4, { id: "enemy-1" });
  const b = enemyAt(5, 4, { id: "enemy-2" });
  const c = enemyAt(6, 4, { id: "enemy-3" });
  const slice = fakeSlice({ enemies: [a, b, c], raidCap: 1 });
  assert.equal(intent.effective(slice, a), "raid");
  assert.equal(intent.effective(slice, b), "roam");
  assert.equal(intent.effective(slice, c), "roam");
  a.alive = false;
  assert.equal(intent.effective(slice, b), "raid");
  assert.equal(intent.effective(slice, c), "roam");
});

test("steer turns toward the lower-distance neighbour on the eagle field", () => {
  const intent = createEnemyIntent();
  const enemy = enemyAt(6, 2);
  const slice = fakeSlice({ walls: [{ element: "eagle", column: 6, row: 12 }], enemies: [enemy] });
  const decision = intent.steer(slice, enemy, "raid");
  assert.equal(decision.decided, true);
  assert.deepEqual(decision.direction, { x: 0, y: 1 });
  assert.equal(decision.blocked, false);
  assert.equal(intent.steer(slice, enemy, "raid"), null);
});

test("steer reports a brick next cell as stop-and-shoot", () => {
  const intent = createEnemyIntent();
  const enemy = enemyAt(6, 2);
  const slice = fakeSlice({
    walls: [
      { element: "eagle", column: 6, row: 12 },
      { element: "brick", column: 6, row: 3 },
    ],
    enemies: [enemy],
  });
  const decision = intent.steer(slice, enemy, "raid");
  assert.equal(decision.blocked, true);
  assert.deepEqual(decision.direction, { x: 0, y: 1 });
});

test("steer never picks steel or water cells", () => {
  const intent = createEnemyIntent();
  const enemy = enemyAt(6, 10);
  const slice = fakeSlice({
    walls: [
      { element: "eagle", column: 6, row: 12 },
      { element: "steel", column: 6, row: 11 },
      { element: "water", column: 5, row: 10 },
      { element: "steel", column: 7, row: 10 },
    ],
    enemies: [enemy],
  });
  const decision = intent.steer(slice, enemy, "raid");
  assert.notDeepEqual(decision.direction, { x: 0, y: 1 });
  assert.equal(enemy.lastSteerDetail.chosen, "6,9");
});

test("steer routes around the player's occupied cell", () => {
  const intent = createEnemyIntent();
  const enemy = enemyAt(4, 10);
  const centre = cellCenter(4, 12);
  const slice = fakeSlice({
    walls: [{ element: "eagle", column: 6, row: 12 }],
    enemies: [enemy],
    player: { x: centre.x, y: centre.y, active: true },
  });
  const decision = intent.steer(slice, enemy, "raid");
  assert.notEqual(enemy.lastSteerDetail.chosen, "4,12");
  assert.equal(decision.decided, true);
});

test("laneTarget sees the eagle with no steel between and is blocked by steel", () => {
  const intent = createEnemyIntent();
  const enemy = enemyAt(6, 6, { direction: { x: 0, y: 1 } });
  const open = fakeSlice({ walls: [{ element: "eagle", column: 6, row: 12 }], enemies: [enemy] });
  const target = intent.laneTarget(open, enemy);
  assert.equal(target.kind, "eagle");
  const screened = fakeSlice({
    walls: [
      { element: "eagle", column: 6, row: 12 },
      { element: "steel", column: 6, row: 9 },
    ],
    enemies: [enemy],
  });
  assert.equal(intent.laneTarget(screened, enemy), null);
});

test("laneTarget sees the player in lane", () => {
  const intent = createEnemyIntent();
  const enemy = enemyAt(6, 6, { direction: { x: 0, y: 1 } });
  const centre = cellCenter(6, 10);
  const slice = fakeSlice({ enemies: [enemy], player: { x: centre.x, y: centre.y, active: true } });
  const target = intent.laneTarget(slice, enemy);
  assert.equal(target.kind, "player");
});

test("eagle-threatened fires inside three cells with a side and four-second spacing", () => {
  const intent = createEnemyIntent();
  const enemy = enemyAt(4, 12, { direction: { x: 1, y: 0 } });
  const slice = fakeSlice({ walls: [{ element: "eagle", column: 6, row: 12 }], enemies: [enemy], time: 100 });
  const events = [];
  intent.watchThreat(slice, enemy, "raid", events, () => slice.time);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "eagle-threatened");
  assert.equal(events[0].side, "west");
  slice.time += 1;
  intent.watchThreat(slice, enemy, "raid", events, () => slice.time);
  assert.equal(events.length, 1);
  slice.time += EAGLE_THREAT.interval + 0.5;
  intent.watchThreat(slice, enemy, "raid", events, () => slice.time);
  assert.equal(events.length, 2);
  intent.watchThreat(slice, enemy, "roam", events, () => slice.time);
  assert.equal(events.length, 2);
});

test("noteWallThreat fires for a wall next to the eagle and respects spacing", () => {
  const intent = createEnemyIntent();
  const slice = fakeSlice({ walls: [{ element: "eagle", column: 6, row: 12 }], time: 50 });
  const events = [];
  const at = () => slice.time;
  intent.noteWallThreat(slice, { element: "brick", column: 7, row: 12 }, events, at);
  assert.equal(events.length, 1);
  assert.equal(events[0].side, "east");
  intent.noteWallThreat(slice, { element: "brick", column: 3, row: 3 }, events, at);
  assert.equal(events.length, 1);
  slice.time += EAGLE_THREAT.interval + 0.5;
  intent.noteWallThreat(slice, { element: "brick", column: 6, row: 11 }, events, at);
  assert.equal(events.at(-1).side, "north");
});

test("wave carries the encounter raidCap and the first spawn is the authored opener", () => {
  const slice = createSlice({ stage: 1, wave: { encounter: 1 }, enemySeed: 42 });
  assert.equal(slice.wave.raidCap, 1);
  for (let i = 0; i < Math.round(6 / DT); i += 1) stepSlice(slice, {}, DT);
  assert.ok(slice.enemies.length >= 1);
  assert.equal(slice.enemies[0].intent, "roam");
});

test("an enemy fires when the eagle is in its lane", () => {
  const slice = createSlice({ stage: 1, enemySeed: 7 });
  const centre = cellCenter(6, 5);
  const enemy = spawnEnemy(slice, { variant: "basic", intent: "raid", x: centre.x, y: centre.y, direction: { x: 0, y: 1 } });
  enemy.fireCooldown = 0;
  const events = [];
  for (let i = 0; i < 30; i += 1) events.push(...stepSlice(slice, {}, DT));
  assert.ok(events.some((event) => event.type === "enemy-shot-fired"));
});

test("idle run loses the eagle on every stage with threats and no stuck raiders", { timeout: 300000 }, () => {
  for (const level of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    const runs = [];
    for (let seed = 1; seed <= 20; seed += 1) runs.push(runStage({ level, seed }));
    const summary = summarize(runs);
    assert.equal(summary.lost, 20, `stage ${level} eagle losses`);
    assert.equal(summary.threatStages, 20, `stage ${level} threat coverage`);
    assert.equal(summary.unsatisfiedRaiders, 0, `stage ${level} stuck raiders`);
    if (summary.minThreatGap !== null) {
      assert.ok(summary.minThreatGap >= EAGLE_THREAT.interval - 1e-6, `stage ${level} threat spacing`);
    }
  }
});

test("defender bot keeps the eagle alive in at least 90% of seeds on stages 1-3", { timeout: 300000 }, () => {
  for (const level of [1, 2, 3]) {
    let survived = 0;
    for (let seed = 1; seed <= 20; seed += 1) {
      const run = runStage({ level, seed, player: "defender" });
      if (!run.eagleLost) survived += 1;
    }
    assert.ok(survived >= 18, `stage ${level} defender survival ${survived}/20`);
  }
});

test("the same seed replays the same outcome and event counts", () => {
  const a = runStage({ level: 4, seed: 9, seconds: 60 });
  const b = runStage({ level: 4, seed: 9, seconds: 60 });
  assert.equal(a.lossTime, b.lossTime);
  assert.deepEqual(a.threatTimes, b.threatTimes);
  assert.deepEqual(a.counts, b.counts);
  const c = runStage({ level: 4, seed: 10, seconds: 60 });
  assert.notDeepEqual(c.counts, a.counts);
});

test("stages 5 and 6 give the same event log for the same seed", () => {
  const eventLog = (level, seed) => {
    const stage = STAGES[level - 1];
    const slice = createSlice({ stage, wave: { encounter: level }, enemySeed: seed, player: { invincible: 1e9 } });
    const bot = createDefenderBot(stage);
    const log = [];
    for (let i = 0; i < 60 / DT && slice.outcome === null; i += 1) log.push(...stepSlice(slice, bot(slice), DT));
    return JSON.stringify(log);
  };
  for (const level of [5, 6]) {
    const first = eventLog(level, 4242);
    assert.ok(first.includes("enemy-spawned"), `stage ${level} spawned enemies`);
    assert.equal(eventLog(level, 4242), first, `stage ${level} event log`);
    assert.notEqual(eventLog(level, 4243), first, `stage ${level} seed sensitivity`);
  }
});

test("snapshot round-trips intent and raidCap, and hydrates defaults when absent", () => {
  const campaign = createCampaign({ enemySeed: 0xbeef });
  campaign.action({ type: ACTIONS.selectLevel, level: 2 });
  for (let i = 0; i < 150; i += 1) campaign.step({}, DT);
  assert.ok(campaign.slice.enemies.length > 0);

  const wire = JSON.parse(JSON.stringify(campaign.capture()));
  assert.ok(wire.slice.enemies.every((entry) => ENEMY_INTENTS.includes(entry.intent)));
  assert.equal(wire.slice.wave.raidCap, 1);

  const restored = restoreCampaignSnapshot(wire, { enemySeed: 0xbeef });
  assert.equal(restored.slice.wave.raidCap, wire.slice.wave.raidCap);
  for (const enemy of restored.slice.enemies) {
    const source = wire.slice.enemies.find((entry) => entry.id === enemy.id);
    assert.equal(enemy.intent, source.intent);
  }

  for (const entry of wire.slice.enemies) delete entry.intent;
  delete wire.slice.wave.raidCap;
  const defaulted = restoreCampaignSnapshot(wire, { enemySeed: 0xbeef });
  assert.equal(defaulted.slice.wave.raidCap, defaultRaidCap(2));
  for (const enemy of defaulted.slice.enemies) {
    assert.ok(ENEMY_INTENTS.includes(enemy.intent));
  }
});
