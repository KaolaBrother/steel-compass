import test from "node:test";
import assert from "node:assert/strict";

import {
  SNAPSHOT_VERSION,
  SnapshotError,
  captureCampaignSnapshot,
  createCampaign,
  restoreCampaignSnapshot,
} from "./campaign.mjs";
import { createBomberPass, createSeededRng } from "./bomber-pass.mjs";
import {
  ABILITY,
  BONUS,
  applyBonusEffect,
  callAirSupport,
  fireShot,
  launchHomingMissile,
  spawnEnemy,
  startMissileStrike,
} from "./game-slice.mjs";
import { ACTIONS, SCREENS, screenView } from "./screens.mjs";

const DT = 1 / 30;
const VERIFY_STEPS = 180;

function jsonRoundTrip(snapshot) {
  return JSON.parse(JSON.stringify(snapshot));
}

function scriptedInput(step) {
  const dirs = ["up", "right", "down", "left", null];
  const direction = dirs[Math.floor(step / 12) % dirs.length];
  const input = { direction };
  if (step % 15 === 0) input.fire = true;
  if (step === 40) input.missileStrike = true;
  if (step === 75) input.airSupport = true;
  return input;
}

function compareBranches(live, restored, steps = VERIFY_STEPS, inputAt = scriptedInput) {
  assert.deepEqual(restored.state, live.state);
  assert.deepEqual(screenView(restored.state), screenView(live.state));
  assert.deepEqual(restored.capture(), live.capture());

  for (let i = 0; i < steps; i += 1) {
    const input = inputAt(i);
    const expectedEvents = live.step(input, DT);
    const actualEvents = restored.step(input, DT);
    assert.deepEqual(actualEvents, expectedEvents, `events diverged at step ${i}`);
    assert.deepEqual(restored.state, live.state, `screen state diverged at step ${i}`);
  }

  if (
    live.state.screen === SCREENS.playing
    || live.state.screen === SCREENS.paused
    || (live.state.screen === SCREENS.levelComplete && live.level < 10)
  ) {
    assert.deepEqual(restored.capture(), live.capture());
  }
}

test("capture produces a detached versioned snapshot and restore yields an immediately usable campaign", () => {
  const campaign = createCampaign({ enemySeed: 0x13579bdf });
  campaign.action({ type: ACTIONS.selectLevel, level: 3 });
  for (let i = 0; i < 20; i += 1) {
    campaign.step({ direction: "up", fire: i % 10 === 0 }, DT);
  }

  const snap = campaign.capture();
  assert.equal(snap.version, SNAPSHOT_VERSION);
  assert.equal(snap.screen, SCREENS.playing);
  assert.equal(snap.level, 3);
  assert.deepEqual(snap, captureCampaignSnapshot(campaign));
  assert.deepEqual(snap, captureCampaignSnapshot(campaign.campaign));

  const copy = jsonRoundTrip(snap);
  snap.slice.score = 999999;
  snap.slice.player.x = -999;
  snap.slice.enemies.length = 0;
  assert.notEqual(campaign.slice.score, 999999);
  assert.notEqual(campaign.slice.player.x, -999);

  const beforeStep = jsonRoundTrip(campaign.capture());
  const restored = restoreCampaignSnapshot(copy, { enemySeed: 0x13579bdf });
  assert.ok(restored.slice.stage.walls instanceof Map);
  assert.equal(restored.level, 3);
  assert.deepEqual(restored.state, campaign.state);
  assert.deepEqual(screenView(restored.state), screenView(campaign.state));

  campaign.step({ direction: "right", fire: true }, DT);
  assert.deepEqual(copy, beforeStep);
});

test("round-trip preserves removed/damaged walls, shots, wave spawns and RNG over 180 steps", () => {
  const campaign = createCampaign({ enemySeed: 0x2468ace0 });
  campaign.action({ type: ACTIONS.selectLevel, level: 1 });

  const walls = campaign.slice.stage.walls;
  const brick = [...walls.values()].find((wall) => wall.element === "brick");
  const brickDamaged = [...walls.values()].find((wall) => wall.element === "brick" && wall !== brick);
  const steel = [...walls.values()].find((wall) => wall.element === "steel");
  brick.alive = false;
  brick.health = 0;
  brickDamaged.health = 1;
  steel.missileHits = 1;
  campaign.slice.counters.wallsRemoved += 1;
  campaign.slice.counters.bricksRemoved += 1;

  for (let i = 0; i < 110; i += 1) {
    campaign.step({ direction: i < 40 ? "up" : "left", fire: i % 16 === 0 }, DT);
  }

  const wire = jsonRoundTrip(campaign.capture());
  assert.ok(Object.keys(wire.slice.stage.wallChanges).length >= 3);

  const restored = restoreCampaignSnapshot(wire, { enemySeed: 0x2468ace0 });
  const restoredWalls = restored.slice.stage.walls;
  assert.ok(restoredWalls instanceof Map);
  assert.equal(restoredWalls.size, walls.size);
  assert.equal(restoredWalls.get(`${brick.column},${brick.row}`).alive, false);
  assert.equal(restoredWalls.get(`${brickDamaged.column},${brickDamaged.row}`).health, 1);
  assert.equal(restoredWalls.get(`${steel.column},${steel.row}`).missileHits, 1);

  compareBranches(campaign, restored);
});

test("round-trip preserves hit invincibility and mid-respawn countdown over 180 steps", () => {
  const campaign = createCampaign({ enemySeed: 0x55aa1234 });
  campaign.action({ type: ACTIONS.start });
  campaign.slice.player.invincible = 0;
  campaign.slice.player.invincibleSource = null;

  campaign.step(
    {
      fireShot: {
        x: campaign.slice.player.x,
        y: campaign.slice.player.y - 1.2,
        direction: "down",
        faction: "enemy",
        damage: 1,
      },
    },
    DT,
  );
  for (let i = 0; i < 6; i += 1) {
    campaign.step({ direction: "left" }, DT);
  }
  assert.equal(campaign.slice.player.health, 2);
  assert.equal(campaign.slice.player.invincibleSource, "hit");

  const hitRestored = restoreCampaignSnapshot(jsonRoundTrip(campaign.capture()), { enemySeed: 0x55aa1234 });
  compareBranches(campaign, hitRestored, 60);

  campaign.slice.player.invincible = 0;
  campaign.slice.player.invincibleSource = null;
  for (let i = 0; i < 30 && campaign.slice.player.active !== false; i += 1) {
    campaign.step(
      {
        fireShot: {
          x: campaign.slice.player.x,
          y: campaign.slice.player.y - 1.2,
          direction: "down",
          faction: "enemy",
          damage: 3,
        },
      },
      DT,
    );
  }
  assert.equal(campaign.slice.player.active, false);
  assert.ok(campaign.slice.wave.respawnTimer > 0);
  for (let i = 0; i < 15; i += 1) {
    campaign.step({}, DT);
  }

  const respawnRestored = restoreCampaignSnapshot(jsonRoundTrip(campaign.capture()), { enemySeed: 0x55aa1234 });
  assert.equal(respawnRestored.slice.player.active, false);
  assert.equal(respawnRestored.state.countdown.label, campaign.state.countdown.label);
  compareBranches(campaign, respawnRestored);
});

test("round-trip preserves active pickups, buffs, rapid-fire bursts, frozen enemies, banner and earned charges over 180 steps", () => {
  const campaign = createCampaign({ enemySeed: 0x99887766 });
  campaign.action({ type: ACTIONS.selectLevel, level: 2 });

  for (let i = 0; i < 95; i += 1) {
    campaign.step({}, DT);
  }
  assert.ok(campaign.slice.enemies.length > 0);

  const collect = (type) => {
    campaign.slice.bonuses.push({
      id: `bonus-setup-${type}-${campaign.slice.time}`,
      x: campaign.slice.player.x,
      y: campaign.slice.player.y,
      type,
      lifetime: BONUS.lifetime,
      collected: false,
      age: 0,
      spin: 0,
      bob: 0,
      visible: true,
    });
    campaign.step({}, DT);
  };

  collect("invincibility");
  collect("rapid-fire");
  collect("freeze-enemies");
  collect("heavy-shell");
  collect("eagle-ward");
  collect("missile-strike");
  collect("air-support");
  collect("missile-strike");

  campaign.slice.bonuses.push({
    id: "bonus-field-1",
    x: 8,
    y: 8,
    type: "extra-life",
    lifetime: 4.5,
    collected: false,
    age: 10.5,
    spin: 10.5,
    bob: 0.2,
    visible: true,
  });

  campaign.step({ direction: "up", fire: true }, DT);
  campaign.step({ direction: "up" }, DT);
  assert.ok(campaign.slice.pendingBursts.length > 0);
  assert.ok(campaign.campaign.bonusBanner !== null);
  assert.equal(campaign.slice.heavyShell, 2);
  assert.equal(campaign.slice.eagleWard, true);
  assert.equal(campaign.slice.abilityCharges.missileStrike, 2);
  assert.equal(campaign.slice.abilityCharges.airSupport, 1);

  const wire = jsonRoundTrip(campaign.capture());
  const restored = restoreCampaignSnapshot(wire, { enemySeed: 0x99887766 });
  assert.equal(restored.slice.heavyShell, 2);
  assert.equal(restored.slice.eagleWard, true);
  assert.equal(restored.state.heavyShell, 2);
  assert.equal(restored.state.eagleWard, true);
  compareBranches(campaign, restored);
});

test("round-trip preserves boss AI, missile warning, homing missiles, missile strike, shared bomber RNG and unresolved impacts over 180 steps", () => {
  const campaign = createCampaign({ enemySeed: 0x0badc0de });
  campaign.action({ type: ACTIONS.selectLevel, level: 5 });
  const slice = campaign.slice;

  const boss = spawnEnemy(slice, {
    variant: "boss",
    x: slice.player.x,
    y: slice.player.y - 10,
    direction: "down",
    shotCount: 2,
    missileCooldown: 0,
    thinkTime: 0.01,
  });
  const liveEnemy = spawnEnemy(slice, {
    variant: "armor",
    x: -8,
    y: -8,
    direction: "right",
  });
  const doomedEnemy = spawnEnemy(slice, {
    variant: "basic",
    x: 8,
    y: -8,
    direction: "left",
  });
  doomedEnemy.fromWave = true;
  slice.wave.active += 1;

  applyBonusEffect(slice, "missile-strike");
  applyBonusEffect(slice, "air-support");
  startMissileStrike(slice);
  callAirSupport(slice);

  launchHomingMissile(slice, {
    position: { x: boss.x, y: boss.y, altitude: 1.1 },
    target: slice.player,
    source: boss,
    damage: 1,
    speed: 7,
    lifetime: 4,
    phase: "homing",
    heading: { x: 0, y: 10, altitude: -1.1 },
    guidance: { turnRate: (Math.PI / 180) * 45, window: 0.75 },
  });

  for (let i = 0; i < 82; i += 1) {
    campaign.step({ direction: i % 20 < 10 ? "left" : "right", fire: i % 12 === 0 }, DT);
  }

  const freshVictim = spawnEnemy(slice, {
    variant: "basic",
    x: 6,
    y: -4,
    direction: "left",
  });
  launchHomingMissile(slice, {
    position: { x: freshVictim.x, y: freshVictim.y - 1.5, altitude: 1.5 },
    target: freshVictim,
    source: slice.player,
    damage: 2,
    phase: "homing",
    heading: { x: 0, y: 1, altitude: -0.5 },
  });
  fireShot(slice, {
    x: slice.player.x,
    y: slice.player.y - 2,
    direction: "up",
    source: slice.player,
    faction: "player",
    damage: 1,
  });

  doomedEnemy.takeDamage(doomedEnemy.health);
  assert.equal(doomedEnemy.alive, false);
  assert.ok(slice.enemies.includes(doomedEnemy));

  const wire = jsonRoundTrip(campaign.capture());
  assert.ok(wire.slice.bomberPasses.length > 0);
  assert.ok(wire.slice.bomberPasses[0].pass.bombs.length > 0);
  assert.ok(wire.slice.bomberPasses[0].pass.explosions.length > 0);
  assert.ok(wire.slice.missiles.length > 0);
  assert.ok(wire.slice.shots.length > 0);
  assert.ok(wire.slice.missileStrike !== null);

  const restored = restoreCampaignSnapshot(wire, { enemySeed: 0x0badc0de });

  const restoredLive = restored.slice.enemies.find((entry) => entry.id === liveEnemy.id);
  if (restoredLive) {
    assert.equal(typeof restoredLive.takeDamage, "function");
  }
  for (const missile of restored.slice.missiles) {
    if (missile.source && missile.source.faction === "player") {
      assert.equal(missile.source, restored.slice.player);
    }
    if (missile.target && missile.target.faction === "player") {
      assert.equal(missile.target, restored.slice.player);
    }
  }

  let sawMissileImpact = false;
  let sawEnemyReap = false;
  let sawBombExplosion = false;
  for (let i = 0; i < VERIFY_STEPS; i += 1) {
    const input = scriptedInput(i);
    const expectedEvents = campaign.step(input, DT);
    const actualEvents = restored.step(input, DT);
    assert.deepEqual(actualEvents, expectedEvents, `events diverged at step ${i}`);
    assert.deepEqual(restored.state, campaign.state, `screen state diverged at step ${i}`);
    for (const event of actualEvents) {
      if (event.type === "missile-impact") sawMissileImpact = true;
      if (event.type === "enemy-destroyed" && event.enemy === doomedEnemy.id) sawEnemyReap = true;
      if (event.type === "bomb-exploded") sawBombExplosion = true;
    }
  }
  assert.equal(sawMissileImpact, true);
  assert.equal(sawEnemyReap, true);
  assert.equal(sawBombExplosion, true);
  if (campaign.state.screen === SCREENS.playing) {
    assert.deepEqual(restored.capture(), campaign.capture());
  }
});

test("round-trip preserves boss missile warning, lost missile target, lost missile source and cancelled warning conventions", () => {
  const campaign = createCampaign({ enemySeed: 0x7777aaaa });
  campaign.action({ type: ACTIONS.selectLevel, level: 4 });
  const slice = campaign.slice;

  const warningBoss = spawnEnemy(slice, {
    variant: "boss",
    x: slice.player.x,
    y: slice.player.y - 8,
    direction: "down",
    shotCount: 2,
    missileCooldown: 0,
    thinkTime: 0.01,
  });
  const targetEnemy = spawnEnemy(slice, { variant: "basic", x: 6, y: -6 });
  const deadSourceBoss = spawnEnemy(slice, { variant: "boss", x: -6, y: -6 });

  campaign.step({}, DT);
  assert.ok(slice.missileWarning !== null);
  assert.equal(slice.missileWarning.enemy, warningBoss);

  const strikeMissile = launchHomingMissile(slice, {
    position: { x: slice.player.x, y: slice.player.y, altitude: 1.5 },
    target: targetEnemy,
    source: slice.player,
    phase: "launch",
  });
  const orphanBossMissile = launchHomingMissile(slice, {
    position: { x: deadSourceBoss.x, y: deadSourceBoss.y, altitude: 1.1 },
    target: slice.player,
    source: deadSourceBoss,
    phase: "homing",
    heading: { x: 1, y: 0, altitude: 0 },
    guidance: { turnRate: 0.5, window: 0.75 },
  });

  targetEnemy.takeDamage(targetEnemy.health);
  deadSourceBoss.takeDamage(deadSourceBoss.health);
  campaign.step({}, DT);

  assert.equal(slice.enemies.includes(targetEnemy), false);
  assert.equal(slice.enemies.includes(deadSourceBoss), false);
  assert.equal(strikeMissile.phase, "launch");
  assert.equal(strikeMissile.targetLost, false);
  assert.equal(orphanBossMissile.source, deadSourceBoss);

  const wire = jsonRoundTrip(campaign.capture());
  const restored = restoreCampaignSnapshot(wire, { enemySeed: 0x7777aaaa });
  assert.equal(restored.slice.missileWarning.enemy, restored.slice.enemies.find((e) => e.id === warningBoss.id));
  compareBranches(campaign, restored);
});

test("round-trip preserves warning cancellation when boss is reaped on the same tick", () => {
  const campaign = createCampaign({ enemySeed: 0x10203040 });
  campaign.action({ type: ACTIONS.selectLevel, level: 4 });
  const slice = campaign.slice;

  const boss = spawnEnemy(slice, {
    variant: "boss",
    x: slice.player.x,
    y: slice.player.y - 6,
    direction: "down",
    health: 1,
    shotCount: 2,
    missileCooldown: 0,
    thinkTime: 0.01,
  });
  fireShot(slice, {
    x: boss.x,
    y: boss.y + 0.5,
    direction: "up",
    source: slice.player,
    faction: "player",
    damage: 1,
  });
  campaign.step({}, DT);

  assert.equal(slice.enemies.includes(boss), false);
  assert.ok(slice.missileWarning !== null);

  const restored = restoreCampaignSnapshot(jsonRoundTrip(campaign.capture()), { enemySeed: 0x10203040 });
  compareBranches(campaign, restored, 60);
});

test("round-trip preserves a specialist windup, its locked aim and a tagged shot", () => {
  const campaign = createCampaign({ enemySeed: 0x51ce0de });
  campaign.action({ type: ACTIONS.selectLevel, level: 4 });
  const slice = campaign.slice;

  const mortar = spawnEnemy(slice, {
    variant: "mortar",
    x: slice.player.x,
    y: slice.player.y - 8,
    direction: "down",
    thinkTime: 0.01,
  });
  spawnEnemy(slice, {
    variant: "rail",
    x: slice.player.x - 4,
    y: slice.player.y,
    direction: "right",
    thinkTime: 0.01,
  });
  campaign.step({}, DT);
  assert.equal(mortar.attack?.kind, "mortar");
  assert.equal(mortar.attack?.stage, "aim");
  const shell = fireShot(slice, {
    x: mortar.x,
    y: mortar.y,
    direction: "down",
    source: mortar,
    faction: "enemy",
    damage: 1,
    speed: 8,
  });
  shell.special = "rail";

  const restored = restoreCampaignSnapshot(jsonRoundTrip(campaign.capture()), { enemySeed: 0x51ce0de });
  const restoredMortar = restored.slice.enemies.find((enemy) => enemy.id === mortar.id);
  assert.deepEqual(restoredMortar.attack, mortar.attack);
  assert.equal(restored.slice.shots.find((shot) => shot.id === shell.id).special, "rail");
  compareBranches(campaign, restored, 120);
});

test("round-trip preserves a duel boss phase, cycle and in-flight commitment", () => {
  const campaign = createCampaign({ enemySeed: 0x63d0e10 });
  campaign.action({ type: ACTIONS.selectLevel, level: 4 });
  const slice = campaign.slice;

  const boss = spawnEnemy(slice, {
    variant: "boss",
    encounter: "guard",
    x: slice.player.x,
    y: slice.player.y - 10,
    direction: "down",
  });
  for (let i = 0; i < 50; i += 1) campaign.step({}, DT);
  assert.ok(boss.attack, "a commitment is in flight at capture");

  const wire = jsonRoundTrip(campaign.capture());
  const wireBoss = wire.slice.enemies.find((enemy) => enemy.id === boss.id);
  assert.equal(wireBoss.encounter, "guard");
  assert.ok(wireBoss.duel, "the duel state is on the wire");

  const restored = restoreCampaignSnapshot(wire, { enemySeed: 0x63d0e10 });
  const restoredBoss = restored.slice.enemies.find((enemy) => enemy.id === boss.id);
  assert.deepEqual(restoredBoss.duel, boss.duel);
  assert.deepEqual(restoredBoss.attack, boss.attack);
  compareBranches(campaign, restored, 120);
});

test("corrupt duel fields fail validation without mutating the campaign", () => {
  const campaign = createCampaign({ enemySeed: 0x63d0e11 });
  campaign.action({ type: ACTIONS.selectLevel, level: 4 });
  const slice = campaign.slice;
  spawnEnemy(slice, {
    variant: "boss",
    encounter: "guard",
    x: slice.player.x,
    y: slice.player.y - 10,
    direction: "down",
  });
  spawnEnemy(slice, { variant: "basic", x: slice.player.x + 4, y: slice.player.y - 4, direction: "left" });
  campaign.step({}, DT);
  const wire = jsonRoundTrip(campaign.capture());
  const wireBoss = wire.slice.enemies.find((enemy) => enemy.encounter === "guard");
  const ordinary = wire.slice.enemies.find((enemy) => enemy.alive && enemy.variant !== "boss");
  assert.ok(ordinary, "expected an ordinary enemy on the wire");
  assert.ok(wireBoss?.attack, "expected a captured duel commitment");

  const replaceEnemies = (mutate) => ({
    ...wire,
    slice: {
      ...wire.slice,
      enemies: wire.slice.enemies.map(mutate),
    },
  });
  const seeds = { enemySeed: 0x63d0e11 };
  assert.throws(
    () => restoreCampaignSnapshot(replaceEnemies((e) => (e.id === wireBoss.id ? { ...e, duel: null } : e)), seeds),
    SnapshotError,
  );
  assert.throws(
    () => restoreCampaignSnapshot(replaceEnemies((e) => (e.id === wireBoss.id ? { ...e, encounter: "bogus" } : e)), seeds),
    SnapshotError,
  );
  assert.throws(
    () => restoreCampaignSnapshot(
      replaceEnemies((e) => (e.id === wireBoss.id ? { ...e, attack: { ...e.attack, kind: "nonsense" } } : e)),
      seeds,
    ),
    SnapshotError,
  );
  assert.throws(
    () => restoreCampaignSnapshot(replaceEnemies((e) => (e.id === ordinary.id ? { ...e, encounter: "guard" } : e)), seeds),
    SnapshotError,
  );
  const clean = restoreCampaignSnapshot(jsonRoundTrip(wire), seeds);
  assert.equal(clean.slice.enemies.find((e) => e.id === wireBoss.id).duel.encounter, "guard");
});

test("corrupt specialist attack and shot tags fail validation without mutating the campaign", () => {
  const campaign = createCampaign({ enemySeed: 0x51ce1de });
  campaign.action({ type: ACTIONS.selectLevel, level: 4 });
  const slice = campaign.slice;
  spawnEnemy(slice, {
    variant: "mortar",
    x: slice.player.x,
    y: slice.player.y - 8,
    direction: "down",
    thinkTime: 0.01,
  });
  campaign.step({ fire: true }, DT);
  const wire = jsonRoundTrip(campaign.capture());
  const specialist = wire.slice.enemies.find((enemy) => enemy.attack);
  const ordinary = wire.slice.enemies.find((enemy) => enemy.alive && !enemy.attack && enemy.variant !== "boss");
  assert.ok(specialist, "expected a captured windup");
  assert.ok(ordinary, "expected an ordinary enemy");
  assert.ok(wire.slice.shots.length > 0, "expected a captured shot");

  const replaceEnemies = (mutate) => ({
    ...wire,
    slice: {
      ...wire.slice,
      enemies: wire.slice.enemies.map((enemy) => (enemy === mutate ? { ...enemy, attack: { kind: enemy.variant, stage: "aim", remaining: 1, duration: 1, aim: null, direction: null } } : enemy)),
    },
  });
  const badCases = [
    ["attack on an ordinary variant", replaceEnemies(ordinary), "invalid-enemy"],
    [
      "kind mismatched to variant",
      {
        ...wire,
        slice: {
          ...wire.slice,
          enemies: wire.slice.enemies.map((enemy) => (enemy === specialist ? { ...enemy, attack: { ...enemy.attack, kind: "rail" } } : enemy)),
        },
      },
      "invalid-enemy",
    ],
    [
      "unknown attack stage",
      {
        ...wire,
        slice: {
          ...wire.slice,
          enemies: wire.slice.enemies.map((enemy) => (enemy === specialist ? { ...enemy, attack: { ...enemy.attack, stage: "charge" } } : enemy)),
        },
      },
      "invalid-enemy",
    ],
    [
      "unknown shot special",
      {
        ...wire,
        slice: {
          ...wire.slice,
          shots: wire.slice.shots.map((shot, index) => (index === 0 ? { ...shot, special: "plasma" } : shot)),
        },
      },
      "invalid-shot",
    ],
  ];
  for (const [label, mutated, expectedCode] of badCases) {
    assert.throws(
      () => restoreCampaignSnapshot(jsonRoundTrip(mutated), { enemySeed: 0x51ce1de }),
      (error) => error instanceof SnapshotError && error.code === expectedCode,
      label,
    );
  }
});

test("round-trip preserves paused checkpoint and resumes identically for 180 steps", () => {
  const campaign = createCampaign({ enemySeed: 0xfeedface });
  campaign.action({ type: ACTIONS.selectLevel, level: 3 });
  for (let i = 0; i < 60; i += 1) {
    campaign.step(scriptedInput(i), DT);
  }
  campaign.action({ type: ACTIONS.pause });
  assert.equal(campaign.state.screen, SCREENS.paused);

  const wire = jsonRoundTrip(campaign.capture());
  const restored = restoreCampaignSnapshot(wire, { enemySeed: 0xfeedface });
  assert.equal(restored.state.screen, SCREENS.paused);
  assert.deepEqual(restored.state, campaign.state);
  assert.deepEqual(restored.step({ direction: "up", fire: true }, DT), []);
  assert.equal(restored.slice.time, campaign.slice.time);

  campaign.action({ type: ACTIONS.resume });
  restored.action({ type: ACTIONS.resume });
  compareBranches(campaign, restored);
});

test("round-trip preserves non-final level-complete checkpoint and carries score, lives and charges into next stage", () => {
  const campaign = createCampaign({ enemySeed: 0xabcdef01 });
  campaign.action({ type: ACTIONS.selectLevel, level: 2 });
  campaign.slice.score = 1700;
  campaign.slice.lives = 8;
  campaign.slice.abilityCharges.missileStrike = 2;
  campaign.slice.abilityCharges.airSupport = 1;

  campaign.slice.wave.remaining = 0;
  const last = spawnEnemy(campaign.slice, { variant: "basic", x: 0, y: -10 });
  last.fromWave = true;
  campaign.slice.wave.active += 1;
  last.takeDamage(last.health);
  for (let i = 0; i < 80 && campaign.state.screen !== SCREENS.levelComplete; i += 1) {
    campaign.step({}, DT);
  }
  assert.equal(campaign.state.screen, SCREENS.levelComplete);
  assert.equal(campaign.level, 2);

  const wire = jsonRoundTrip(campaign.capture());
  const restored = restoreCampaignSnapshot(wire, { enemySeed: 0xabcdef01 });
  assert.equal(restored.state.screen, SCREENS.levelComplete);
  assert.deepEqual(restored.state, campaign.state);
  assert.deepEqual(screenView(restored.state), screenView(campaign.state));

  campaign.action({ type: ACTIONS.continue });
  restored.action({ type: ACTIONS.continue });
  assert.equal(restored.level, 3);
  assert.equal(restored.slice.score, campaign.slice.score);
  assert.equal(restored.slice.lives, 8);
  assert.deepEqual(restored.slice.abilityCharges, { missileStrike: 2, airSupport: 1 });

  compareBranches(campaign, restored);
});

test("older v1 snapshot lacking abilityCharges restores zero charges", () => {
  const campaign = createCampaign();
  campaign.action({ type: ACTIONS.start });
  campaign.step({}, DT);

  const wire = jsonRoundTrip(campaign.capture());
  delete wire.slice.abilityCharges;

  const restored = restoreCampaignSnapshot(wire);
  assert.deepEqual(restored.slice.abilityCharges, { missileStrike: 0, airSupport: 0 });
  assert.equal(restored.state.abilities.missileStrike.count, 0);
  assert.equal(restored.state.abilities.airSupport.count, 0);
});

test("injected-RNG callers keep working while opaque RNG capture fails explicitly", () => {
  const customCampaign = createCampaign({ rng: () => 0.25 });
  customCampaign.action({ type: ACTIONS.start });
  const events = customCampaign.step({ direction: "up", fire: true }, DT);
  assert.ok(Array.isArray(events));

  assert.throws(
    () => customCampaign.capture(),
    (error) => error instanceof SnapshotError && error.code === "unsupported-rng",
  );

  const seededCampaign = createCampaign({ enemySeed: 42 });
  seededCampaign.action({ type: ACTIONS.start });
  seededCampaign.slice.bomberPasses.push({
    id: "air-support-opaque",
    pass: createBomberPass({ bounds: seededCampaign.slice.bounds, rng: () => 0.5 }),
  });
  assert.throws(
    () => seededCampaign.capture(),
    (error) => error instanceof SnapshotError && error.code === "unsupported-rng",
  );
});

test("independent seeded bomber passes preserve their own RNG stream across round-trip", () => {
  const campaign = createCampaign({ enemySeed: 1234 });
  campaign.action({ type: ACTIONS.start });
  campaign.slice.bomberPasses.push({
    id: "air-support-pass-seeded",
    pass: createBomberPass({ bounds: campaign.slice.bounds, seed: 9001 }),
  });
  campaign.slice.bomberPasses.push({
    id: "air-support-separate-seeded",
    pass: createBomberPass({ bounds: campaign.slice.bounds, rng: createSeededRng(7777) }),
  });
  for (let i = 0; i < 20; i += 1) {
    campaign.step({}, DT);
  }

  const restored = restoreCampaignSnapshot(jsonRoundTrip(campaign.capture()), { enemySeed: 1234 });
  compareBranches(campaign, restored, 120);
});

test("non-saveable screens reject capture", () => {
  const campaign = createCampaign();
  assert.throws(
    () => campaign.capture(),
    (error) => error instanceof SnapshotError && error.code === "invalid-checkpoint",
  );

  campaign.action({ type: ACTIONS.levelSelect });
  assert.throws(
    () => campaign.capture(),
    (error) => error instanceof SnapshotError && error.code === "invalid-checkpoint",
  );

  campaign.action({ type: ACTIONS.selectLevel, level: 10 });
  campaign.slice.wave.remaining = 0;
  const last = spawnEnemy(campaign.slice, { variant: "basic", x: 0, y: -10 });
  last.fromWave = true;
  campaign.slice.wave.active += 1;
  last.takeDamage(last.health);
  for (let i = 0; i < 80 && campaign.state.screen !== SCREENS.levelComplete; i += 1) {
    campaign.step({}, DT);
  }
  assert.equal(campaign.state.screen, SCREENS.levelComplete);
  assert.throws(
    () => campaign.capture(),
    (error) => error instanceof SnapshotError && error.code === "invalid-checkpoint",
  );

  campaign.action({ type: ACTIONS.selectLevel, level: 1 });
  const eagle = [...campaign.slice.stage.walls.values()].find((wall) => wall.element === "eagle");
  fireShot(campaign.slice, { x: eagle.x, y: eagle.y - 0.4, direction: "down", faction: "player", damage: 1 });
  for (let i = 0; i < 20 && campaign.state.screen !== SCREENS.gameOver; i += 1) {
    campaign.step({}, DT);
  }
  assert.equal(campaign.state.screen, SCREENS.gameOver);
  assert.throws(
    () => campaign.capture(),
    (error) => error instanceof SnapshotError && error.code === "invalid-checkpoint",
  );
});

test("corrupt, version-mismatched and impossible-reference snapshots fail without mutating the current campaign", () => {
  const live = createCampaign({ enemySeed: 0x31415926 });
  live.action({ type: ACTIONS.selectLevel, level: 3 });
  for (let i = 0; i < 35; i += 1) {
    live.step({ direction: "up", fire: i % 10 === 0 }, DT);
  }

  const valid = jsonRoundTrip(live.capture());
  const originalSlice = live.slice;
  const originalState = live.state;
  const originalLevel = live.level;
  const originalSnapshot = jsonRoundTrip(live.capture());

  const badCases = [
    ["null root", null, "invalid-shape"],
    ["array root", [], "invalid-shape"],
    ["unknown version 2", { ...valid, version: 2 }, "unsupported-version"],
    ["string version", { ...valid, version: "1" }, "unsupported-version"],
    ["menu screen", { ...valid, screen: SCREENS.menu }, "invalid-checkpoint"],
    ["game-over screen", { ...valid, screen: SCREENS.gameOver }, "invalid-checkpoint"],
    [
      "final stage level-complete",
      {
        ...valid,
        screen: SCREENS.levelComplete,
        level: 10,
        bonusBanner: null,
        slice: {
          ...valid.slice,
          outcome: "level-complete",
          stage: { level: 10, table: "LEVEL_10_MAP", wallChanges: {} },
        },
      },
      "invalid-checkpoint",
    ],
    ["out-of-range level", { ...valid, level: 11 }, "invalid-stage"],
    [
      "malformed wall key",
      {
        ...valid,
        slice: {
          ...valid.slice,
          stage: {
            ...valid.slice.stage,
            wallChanges: { "01,2": { alive: false, health: 0, missileHits: 0 } },
          },
        },
      },
      "invalid-wall-key",
    ],
    [
      "invalid ability charges over cap",
      {
        ...valid,
        slice: {
          ...valid.slice,
          abilityCharges: { missileStrike: ABILITY.maxCharges + 1, airSupport: 0 },
        },
      },
      "invalid-ability-charges",
    ],
    [
      "invalid negative ability charges",
      {
        ...valid,
        slice: {
          ...valid.slice,
          abilityCharges: { missileStrike: 0, airSupport: -1 },
        },
      },
      "invalid-ability-charges",
    ],
    [
      "zero lives in live checkpoint",
      { ...valid, slice: { ...valid.slice, lives: 0 } },
      "invalid-number",
    ],
    [
      "NaN slice time",
      { ...valid, slice: { ...valid.slice, time: Number.NaN } },
      "invalid-number",
    ],
    [
      "invalid rng state",
      { ...valid, slice: { ...valid.slice, rng: { type: "mulberry32", state: -1 } } },
      "invalid-rng",
    ],
    [
      "wave active mismatch",
      { ...valid, slice: { ...valid.slice, wave: { ...valid.slice.wave, active: 99 } } },
      "invalid-wave",
    ],
    [
      "inactive player without respawnTimer",
      {
        ...valid,
        slice: {
          ...valid.slice,
          player: {
            ...valid.slice.player,
            active: false,
            health: 0,
            invincible: 0,
            invincibleSource: null,
            rapidFire: false,
          },
          wave: { ...valid.slice.wave, respawnTimer: null },
        },
      },
      "invalid-wave",
    ],
    [
      "shot referencing missing enemy",
      {
        ...valid,
        slice: {
          ...valid.slice,
          shots: [
            {
              id: "shot-bad",
              x: 0,
              y: 0,
              dx: 1,
              dy: 0,
              direction: "right",
              speed: 15,
              damage: 1,
              lifetime: 2,
              source: { kind: "enemy", id: "enemy-does-not-exist" },
              faction: "enemy",
              enemy: "enemy-does-not-exist",
            },
          ],
        },
      },
      "invalid-reference",
    ],
    [
      "missile targeting missing enemy",
      {
        ...valid,
        slice: {
          ...valid.slice,
          missiles: [
            {
              id: "missile-bad",
              x: 0,
              y: 0,
              altitude: 2,
              dx: 0,
              dy: 0,
              dAltitude: 1,
              speed: 12,
              damage: 2,
              lifetime: 5,
              initialHeight: 3,
              turnRate: 2,
              collisionRadius: 0.2,
              explosionRadius: 1.6,
              phase: "launch",
              target: { kind: "enemy", id: "enemy-missing" },
              source: { kind: "player" },
              targetLost: false,
              age: 0,
              guidance: null,
            },
          ],
        },
      },
      "invalid-reference",
    ],
    [
      "missileWarning referencing non-existent enemy",
      {
        ...valid,
        slice: {
          ...valid.slice,
          missileWarning: {
            enemy: { kind: "enemy", id: "enemy-missing" },
            remaining: 0.5,
            duration: 1.0,
          },
        },
      },
      "invalid-reference",
    ],
    [
      "missileWarning referencing regular non-boss enemy",
      {
        ...valid,
        slice: {
          ...valid.slice,
          missileWarning: {
            enemy: { kind: "enemy", id: valid.slice.enemies[0].id },
            remaining: 0.5,
            duration: 1.0,
          },
        },
      },
      "invalid-reference",
    ],
    [
      "missileStrike with launched >= max",
      {
        ...valid,
        slice: {
          ...valid.slice,
          missileStrike: { timer: 0, launched: 10, max: 10 },
        },
      },
      "invalid-missile-strike",
    ],
    [
      "expired effect in slice.effects",
      {
        ...valid,
        slice: {
          ...valid.slice,
          effects: [
            {
              id: "eff-1",
              type: "enemy-explosion",
              enemy: "enemy-1",
              x: 0,
              y: 0,
              age: 2,
              lifetime: 2,
            },
          ],
        },
      },
      "invalid-effect",
    ],
  ];

  for (const [label, payload, expectedCode] of badCases) {
    assert.throws(
      () => live.restore(payload),
      (error) => error instanceof SnapshotError && error.code === expectedCode,
      `expected ${expectedCode} for ${label}`,
    );
    assert.equal(live.slice, originalSlice, `slice replaced on rejected ${label}`);
    assert.equal(live.state, originalState, `state replaced on rejected ${label}`);
    assert.equal(live.level, originalLevel, `level mutated on rejected ${label}`);
    assert.deepEqual(live.capture(), originalSnapshot, `campaign mutated on rejected ${label}`);
  }
});

test("in-place campaign.restore replaces an existing campaign atomically when valid", () => {
  const source = createCampaign({ enemySeed: 0x11223344 });
  source.action({ type: ACTIONS.selectLevel, level: 4 });
  for (let i = 0; i < 50; i += 1) {
    source.step(scriptedInput(i), DT);
  }
  const wire = jsonRoundTrip(source.capture());

  const target = createCampaign({ enemySeed: 0x11223344 });
  target.action({ type: ACTIONS.selectLevel, level: 1 });
  target.step({ direction: "right", fire: true }, DT);

  const returned = target.restore(wire);
  assert.equal(returned, target);
  assert.equal(target.level, 4);
  compareBranches(source, target);
});

test("round-trip immediately after earning and spending abilities resumes mid-strike and mid-pass without re-consuming or replacing", () => {
  const campaign = createCampaign({ enemySeed: 0x57ab11e });
  campaign.action({ type: ACTIONS.selectLevel, level: 3 });
  const slice = campaign.slice;

  spawnEnemy(slice, { variant: "armor", x: -8, y: -8, direction: "right", health: 20, intent: "roam" });
  spawnEnemy(slice, { variant: "armor", x: 8, y: -8, direction: "left", health: 20, intent: "roam" });

  const dropAndCollect = (type, tag) => {
    slice.bonuses.push({
      id: `bonus-earn-${tag}`,
      x: slice.player.x,
      y: slice.player.y,
      type,
      lifetime: BONUS.lifetime,
      collected: false,
      age: 0,
      spin: 0,
      bob: 0,
      visible: true,
    });
    const events = campaign.step({}, DT);
    assert.ok(events.some((event) => event.type === "bonus-collected" && event.bonusType === type));
  };

  dropAndCollect("missile-strike", "ms1");
  assert.deepEqual(slice.abilityCharges, { missileStrike: 1, airSupport: 0 });
  const afterEarnStrike = restoreCampaignSnapshot(jsonRoundTrip(campaign.capture()), { enemySeed: 0x57ab11e });
  assert.deepEqual(afterEarnStrike.slice.abilityCharges, { missileStrike: 1, airSupport: 0 });
  assert.equal(afterEarnStrike.state.abilities.missileStrike.count, 1);
  assert.equal(afterEarnStrike.state.abilities.airSupport.count, 0);

  dropAndCollect("missile-strike", "ms2");
  dropAndCollect("air-support", "as1");
  dropAndCollect("air-support", "as2");
  assert.deepEqual(slice.abilityCharges, { missileStrike: 2, airSupport: 2 });
  const afterEarnBoth = restoreCampaignSnapshot(jsonRoundTrip(campaign.capture()), { enemySeed: 0x57ab11e });
  assert.deepEqual(afterEarnBoth.slice.abilityCharges, { missileStrike: 2, airSupport: 2 });

  const spendStrikeEvents = campaign.step({ missileStrike: true }, DT);
  assert.ok(spendStrikeEvents.some((event) => event.type === "missile-strike-started"));
  assert.deepEqual(slice.abilityCharges, { missileStrike: 1, airSupport: 2 });
  assert.equal(slice.counters.missileStrikes, 1);
  assert.ok(slice.missileStrike !== null);

  const immediatelyAfterSpendStrike = restoreCampaignSnapshot(jsonRoundTrip(campaign.capture()), { enemySeed: 0x57ab11e });
  assert.deepEqual(immediatelyAfterSpendStrike.slice.abilityCharges, { missileStrike: 1, airSupport: 2 });
  assert.equal(immediatelyAfterSpendStrike.slice.counters.missileStrikes, 1);
  assert.deepEqual(immediatelyAfterSpendStrike.slice.missileStrike, slice.missileStrike);

  const spendSupportEvents = campaign.step({ airSupport: true }, DT);
  immediatelyAfterSpendStrike.step({ airSupport: true }, DT);
  assert.ok(spendSupportEvents.some((event) => event.type === "air-support-called"));
  assert.deepEqual(slice.abilityCharges, { missileStrike: 1, airSupport: 1 });
  assert.equal(slice.counters.airSupportCalled, 1);
  assert.equal(slice.bomberPasses.length, 1);

  for (let i = 0; i < 65; i += 1) {
    const expected = campaign.step({}, DT);
    const actual = immediatelyAfterSpendStrike.step({}, DT);
    assert.deepEqual(actual, expected, `immediate-spend branch diverged at step ${i}`);
  }
  assert.ok(slice.missileStrike !== null && slice.missileStrike.launched >= 2);
  assert.equal(slice.bomberPasses.length, 1);

  const midEffectWire = jsonRoundTrip(campaign.capture());
  const midEffectRestored = restoreCampaignSnapshot(midEffectWire, { enemySeed: 0x57ab11e });
  assert.deepEqual(midEffectRestored.slice.abilityCharges, { missileStrike: 1, airSupport: 1 });
  assert.equal(midEffectRestored.slice.counters.missileStrikes, 1);
  assert.equal(midEffectRestored.slice.counters.airSupportCalled, 1);

  let sawStrikeComplete = false;
  let sawSupportComplete = false;
  for (let i = 0; i < 620; i += 1) {
    if (slice.enemies.filter((enemy) => enemy.alive).length === 0 && slice.missileStrike !== null) {
      spawnEnemy(slice, { variant: "armor", x: 0, y: -8, direction: "down", health: 20 });
      spawnEnemy(midEffectRestored.slice, { variant: "armor", x: 0, y: -8, direction: "down", health: 20 });
    }
    const expected = campaign.step({}, DT);
    const actual = midEffectRestored.step({}, DT);
    assert.deepEqual(actual, expected, `mid-effect branch diverged at step ${i}`);
    assert.deepEqual(midEffectRestored.state, campaign.state, `mid-effect state diverged at step ${i}`);
    for (const event of actual) {
      if (event.type === "missile-strike-complete") sawStrikeComplete = true;
      if (event.type === "air-support-complete") sawSupportComplete = true;
    }
    if (sawStrikeComplete && sawSupportComplete) break;
  }
  assert.equal(sawStrikeComplete, true);
  assert.equal(sawSupportComplete, true);
  assert.equal(midEffectRestored.slice.missileStrike, null);
  assert.equal(midEffectRestored.slice.bomberPasses.length, 0);
  assert.deepEqual(midEffectRestored.slice.abilityCharges, { missileStrike: 1, airSupport: 1 });
  assert.equal(midEffectRestored.slice.counters.missileStrikes, 1);
  assert.equal(midEffectRestored.slice.counters.airSupportCalled, 1);
});

test("invalid abilityCharges shapes and values are rejected without mutating live state", () => {
  const live = createCampaign({ enemySeed: 0x57c0de });
  live.action({ type: ACTIONS.selectLevel, level: 2 });
  live.step({}, DT);
  const valid = jsonRoundTrip(live.capture());
  const baseline = jsonRoundTrip(live.capture());

  const invalidInventory = [
    ["null abilityCharges", null, "invalid-shape"],
    ["array abilityCharges", [1, 1], "invalid-shape"],
    ["float missileStrike", { missileStrike: 1.5, airSupport: 0 }, "invalid-ability-charges"],
    ["string airSupport", { missileStrike: 0, airSupport: "1" }, "invalid-ability-charges"],
    ["missing airSupport key", { missileStrike: 1 }, "invalid-ability-charges"],
    ["negative missileStrike", { missileStrike: -1, airSupport: 0 }, "invalid-ability-charges"],
    ["over-cap airSupport", { missileStrike: 0, airSupport: ABILITY.maxCharges + 1 }, "invalid-ability-charges"],
  ];

  for (const [label, abilityCharges, expectedCode] of invalidInventory) {
    assert.throws(
      () => live.restore({ ...valid, slice: { ...valid.slice, abilityCharges } }),
      (error) => error instanceof SnapshotError && error.code === expectedCode,
      label,
    );
    assert.deepEqual(live.capture(), baseline, `live campaign mutated on ${label}`);
  }
});

test("mid-combat resume preserves hostile boss windup, cooldown and remaining guidance window identically", () => {
  const campaign = createCampaign({ enemySeed: 0x57b055 });
  campaign.action({ type: ACTIONS.selectLevel, level: 1 });
  const slice = campaign.slice;
  slice.player.invincible = 0;
  slice.player.invincibleSource = null;
  slice.player.x = 0;
  slice.player.y = 4;
  slice.stage.walls.forEach((wall) => {
    if (wall.element === "brick") {
      wall.alive = false;
      wall.health = 0;
    }
  });

  const boss = spawnEnemy(slice, {
    variant: "boss",
    x: 0,
    y: -6,
    direction: "down",
    shotCount: 2,
    missileCooldown: 0,
    thinkTime: 0.01,
    fireCooldown: 99,
  });

  for (let i = 0; i < 12; i += 1) {
    campaign.step({}, DT);
  }
  assert.ok(slice.missileWarning !== null);
  assert.ok(slice.missileWarning.remaining > 0.4 && slice.missileWarning.remaining < slice.missileWarning.duration);

  const windupRestored = restoreCampaignSnapshot(jsonRoundTrip(campaign.capture()), { enemySeed: 0x57b055 });
  assert.equal(windupRestored.slice.missileWarning.remaining, slice.missileWarning.remaining);
  assert.equal(windupRestored.slice.missileWarning.duration, slice.missileWarning.duration);

  let launchedAt = null;
  for (let i = 0; i < 40; i += 1) {
    const expected = campaign.step({}, DT);
    const actual = windupRestored.step({}, DT);
    assert.deepEqual(actual, expected, `windup branch diverged at step ${i}`);
    if (actual.some((event) => event.type === "missile-launched")) {
      launchedAt = i;
      break;
    }
  }
  assert.ok(launchedAt !== null, "expected boss missile to launch after preserved windup");
  assert.ok(boss.missileCooldown > 7.5);
  assert.equal(windupRestored.slice.enemies.find((entry) => entry.id === boss.id).missileCooldown, boss.missileCooldown);

  for (let i = 0; i < 10; i += 1) {
    campaign.step({ direction: "right" }, DT);
  }
  const activeMissile = slice.missiles.find((entry) => entry.guidance !== null);
  assert.ok(activeMissile, "expected guided boss missile in flight");
  assert.ok(activeMissile.age > 0.2 && activeMissile.age < activeMissile.guidance.window);
  assert.ok(boss.missileCooldown > 7 && boss.missileCooldown < 8);

  const guidanceRestored = restoreCampaignSnapshot(jsonRoundTrip(campaign.capture()), { enemySeed: 0x57b055 });
  const restoredMissile = guidanceRestored.slice.missiles.find((entry) => entry.id === activeMissile.id);
  const restoredBoss = guidanceRestored.slice.enemies.find((entry) => entry.id === boss.id);
  assert.equal(restoredMissile.age, activeMissile.age);
  assert.deepEqual(restoredMissile.guidance, activeMissile.guidance);
  assert.equal(restoredBoss.missileCooldown, boss.missileCooldown);

  compareBranches(campaign, guidanceRestored, 120, (step) => ({ direction: step < 30 ? "right" : null }));
});

test("a resumed fight keeps hunters steering to the player cell they were already heading for", () => {
  const campaign = createCampaign({ enemySeed: 0x105 });
  campaign.action({ type: ACTIONS.selectLevel, level: 9 });
  campaign.slice.player.invincible = 1e9;
  campaign.slice.player.invincibleSource = "spawn";
  const playerColumn = () => Math.round((campaign.slice.player.x + 12) / 2);
  for (let i = 0; i < 600 && !campaign.slice.huntGoal; i += 1) campaign.step({}, DT);
  for (let i = 0; i < 90 && campaign.slice.huntGoal.column === playerColumn(); i += 1) {
    campaign.step({ direction: "right" }, DT);
  }
  assert.notEqual(campaign.slice.huntGoal.column, playerColumn(), "the hunt target never went stale");

  const wire = jsonRoundTrip(campaign.capture());
  assert.equal(wire.slice.huntGoal.column, campaign.slice.huntGoal.column);
  const restored = restoreCampaignSnapshot(wire, { enemySeed: 0x105 });
  compareBranches(campaign, restored, VERIFY_STEPS, () => ({}));

  const corrupt = jsonRoundTrip(wire);
  corrupt.slice.huntGoal.column = 13;
  assert.throws(() => restoreCampaignSnapshot(corrupt, { enemySeed: 0x105 }), SnapshotError);
});
