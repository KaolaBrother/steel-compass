import test from "node:test";
import assert from "node:assert/strict";

import {
  SnapshotError,
  createCampaign,
  restoreCampaignSnapshot,
} from "./campaign.mjs";
import { ENCOUNTERS } from "./encounters.mjs";
import {
  applyBonusEffect,
  createTankTarget,
  fireShot,
  spawnEnemy,
} from "./game-slice.mjs";
import { ACTIONS, SCREENS, screenView } from "./screens.mjs";
import { STAGES } from "./stage-layouts.mjs";

const DT = 1 / 30;
const VERIFY_STEPS = 180;

function jsonRoundTrip(value) {
  return JSON.parse(JSON.stringify(value));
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

const passiveInput = () => ({});

function assertSamePlayfield(live, restored) {
  assert.equal(restored.slice.score, live.slice.score, "score diverged");
  assert.equal(restored.slice.lives, live.slice.lives, "lives diverged");
  assert.equal(restored.slice.player.health, live.slice.player.health, "player health diverged");
  assert.deepEqual(
    restored.slice.enemies.map((enemy) => enemy.id),
    live.slice.enemies.map((enemy) => enemy.id),
    "enemy ids diverged",
  );
  assert.deepEqual(
    restored.slice.enemies.map((enemy) => enemy.health),
    live.slice.enemies.map((enemy) => enemy.health),
    "enemy health diverged",
  );
}

function compareBranches(live, restored, steps = VERIFY_STEPS, inputAt = scriptedInput) {
  assert.deepEqual(restored.state, live.state);
  assert.deepEqual(screenView(restored.state), screenView(live.state));
  assert.deepEqual(restored.capture(), live.capture());
  assertSamePlayfield(live, restored);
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
    || (live.state.screen === SCREENS.levelComplete && live.level < STAGES.length)
  ) {
    assert.deepEqual(restored.capture(), live.capture());
  }
}

function driveUntil(campaign, predicate, maxSteps, input = {}) {
  const events = [];
  for (let i = 0; i < maxSteps && !predicate(campaign); i += 1) {
    events.push(...campaign.step(input, DT));
  }
  return events;
}

function admissionSteps(level, ordinal) {
  return Math.round(((ordinal - 1) * ENCOUNTERS[level - 1].spawnInterval + 3) / DT);
}

function authoredCampaign(level, seed) {
  const campaign = createCampaign({ enemySeed: seed });
  campaign.action({ type: ACTIONS.selectLevel, level });
  campaign.slice.player.invincible = 1e9;
  campaign.slice.player.invincibleSource = "spawn";
  return campaign;
}

test("every authored stage round-trips mid-roster with revision, counts, RNG and timers intact", () => {
  for (const encounter of ENCOUNTERS) {
    const level = encounter.level;
    const seed = 0x5eed0000 + level;
    const campaign = authoredCampaign(level, seed);
    driveUntil(
      campaign,
      (c) => c.slice.wave.active >= Math.min(2, encounter.maxActive),
      Math.round(12 / DT),
    );
    assert.ok(campaign.slice.wave.active >= 1, `stage ${level} admitted no roster enemies`);

    const wire = jsonRoundTrip(campaign.capture());
    assert.equal(wire.level, level);
    assert.equal(wire.slice.stage.level, level);
    assert.deepEqual(wire.slice.wave.encounter, { level, revision: encounter.revision });
    assert.equal(wire.slice.wave.remaining + wire.slice.wave.active, encounter.roster.length);
    assert.equal(
      wire.slice.wave.active,
      wire.slice.enemies.filter((enemy) => enemy.fromWave && enemy.alive).length,
    );
    assert.ok(Number.isInteger(wire.slice.rng.state) && wire.slice.rng.state >= 0);
    assert.ok(Number.isFinite(wire.slice.wave.timer));
    assert.equal(wire.slice.player.direction, campaign.slice.player.direction);
    assert.ok(wire.slice.enemies.every((enemy) => typeof enemy.id === "string" && enemy.fromWave));

    const restored = restoreCampaignSnapshot(wire, { enemySeed: seed });
    assert.deepEqual(restored.slice.wave.encounter, campaign.slice.wave.encounter);
    assert.equal(restored.slice.wave.remaining, campaign.slice.wave.remaining);
    assert.equal(restored.slice.wave.active, campaign.slice.wave.active);
    assert.equal(restored.slice.wave.timer, campaign.slice.wave.timer);
    assertSamePlayfield(campaign, restored);
    compareBranches(campaign, restored);
  }
});

test("carrier death and pickup collection round-trip on both sides of each event", () => {
  const seed = 0xc0ffee;
  const campaign = authoredCampaign(1, seed);
  campaign.slice.wave.raidCap = 0;
  driveUntil(
    campaign,
    (c) => c.slice.enemies.some((enemy) => enemy.carrier === "invincibility"),
    admissionSteps(1, 2),
  );
  const carrier = campaign.slice.enemies.find((enemy) => enemy.carrier === "invincibility");
  assert.ok(carrier, "the authored carrier never entered");

  const beforeDeathWire = jsonRoundTrip(campaign.capture());
  assert.equal(beforeDeathWire.slice.enemies.find((enemy) => enemy.id === carrier.id).carrier, "invincibility");
  const restoredBeforeDeath = restoreCampaignSnapshot(beforeDeathWire, { enemySeed: seed });
  assert.equal(restoredBeforeDeath.slice.enemies.find((enemy) => enemy.id === carrier.id).carrier, "invincibility");
  compareBranches(campaign, restoredBeforeDeath, 90, passiveInput);
  assert.ok(carrier.alive, "the scripted probe killed the carrier");

  carrier.takeDamage(carrier.health);
  const dropEvents = campaign.step({}, DT);
  assert.ok(dropEvents.some(
    (event) => event.type === "bonus-spawned" && event.enemy === carrier.id && event.bonusType === "invincibility",
  ));
  campaign.step({}, DT);

  const drop = campaign.slice.bonuses.find((bonus) => bonus.type === "invincibility");
  assert.ok(drop, "the carrier dropped nothing");
  const afterDeathWire = jsonRoundTrip(campaign.capture());
  const wireDrop = afterDeathWire.slice.bonuses.find((bonus) => bonus.id === drop.id);
  assert.ok(wireDrop && wireDrop.lifetime > 0 && wireDrop.age > 0);
  const restoredAfterDeath = restoreCampaignSnapshot(afterDeathWire, { enemySeed: seed });
  assertSamePlayfield(campaign, restoredAfterDeath);
  compareBranches(campaign, restoredAfterDeath, 90, passiveInput);
  assert.ok(campaign.slice.bonuses.includes(drop), "the probe collected the drop early");

  campaign.slice.player.x = drop.x;
  campaign.slice.player.y = drop.y;
  const beforeCollectWire = jsonRoundTrip(campaign.capture());
  const restoredBeforeCollect = restoreCampaignSnapshot(beforeCollectWire, { enemySeed: seed });
  const collectEvents = campaign.step({}, DT);
  assert.ok(collectEvents.some((event) => event.type === "bonus-collected" && event.id === drop.id));
  assert.deepEqual(restoredBeforeCollect.step({}, DT), collectEvents, "restore replayed the collection");
  compareBranches(campaign, restoredBeforeCollect, 60, passiveInput);

  assert.equal(campaign.slice.player.invincibleSource, "pickup");
  assert.ok(campaign.slice.player.invincible > 0);
  const afterCollectWire = jsonRoundTrip(campaign.capture());
  const restoredAfterCollect = restoreCampaignSnapshot(afterCollectWire, { enemySeed: seed });
  assert.equal(restoredAfterCollect.state.bonus, campaign.state.bonus);
  assertSamePlayfield(campaign, restoredAfterCollect);
  compareBranches(campaign, restoredAfterCollect);
});

test("a blocked roster spawn round-trips and resumes on the authored interval once clear", () => {
  const encounter = ENCOUNTERS[0];
  const seed = 0xbeef01;
  const campaign = authoredCampaign(1, seed);
  for (const point of STAGES[0].spawns.enemy) {
    campaign.slice.tanks.push(createTankTarget({ x: point.x, y: point.y }));
  }
  const blocked = [];
  for (let i = 0; i < Math.round((encounter.spawnInterval * 2.5) / DT) && blocked.length < 2; i += 1) {
    blocked.push(...campaign.step({}, DT).filter((event) => event.type === "enemy-spawn-blocked"));
  }
  assert.ok(blocked.length >= 2, "blocked markers did not stall the roster");
  assert.equal(campaign.slice.wave.remaining, encounter.roster.length);
  assert.equal(campaign.slice.enemies.length, 0);

  const wire = jsonRoundTrip(campaign.capture());
  assert.equal(wire.slice.wave.remaining, encounter.roster.length);
  assert.equal(wire.slice.wave.active, 0);
  assert.equal(wire.slice.tanks.length, STAGES[0].spawns.enemy.length);
  const restored = restoreCampaignSnapshot(wire, { enemySeed: seed });
  compareBranches(campaign, restored, 120, passiveInput);
  assert.equal(campaign.slice.enemies.length, 0, "a spawn slipped past the blockers");

  for (const tank of campaign.slice.tanks) tank.active = false;
  for (const tank of restored.slice.tanks) tank.active = false;
  compareBranches(campaign, restored, Math.round((encounter.spawnInterval + 1) / DT), passiveInput);
  assert.ok(campaign.slice.wave.remaining < encounter.roster.length, "the roster never resumed");
  assert.ok(campaign.slice.enemies.some((enemy) => enemy.fromWave));
});

test("mid-freeze round-trips the freeze clock and the frozen roster members", () => {
  const seed = 0xf26e;
  const campaign = authoredCampaign(3, seed);
  driveUntil(campaign, (c) => c.slice.wave.active >= 2, admissionSteps(3, 2));
  const carrier = campaign.slice.enemies.find((enemy) => enemy.carrier === "freeze-enemies");
  assert.ok(carrier, "the freeze carrier never entered");
  carrier.takeDamage(carrier.health);
  campaign.step({}, DT);
  const drop = campaign.slice.bonuses.find((bonus) => bonus.type === "freeze-enemies");
  assert.ok(drop, "the freeze carrier dropped nothing");
  campaign.slice.player.x = drop.x;
  campaign.slice.player.y = drop.y;
  campaign.step({}, DT);
  assert.ok(
    campaign.slice.enemies.some((enemy) => enemy.frozen && enemy.frozenTimer > 0),
    "the freeze never landed",
  );
  campaign.step({}, DT);

  const wire = jsonRoundTrip(campaign.capture());
  const frozen = wire.slice.enemies.filter((enemy) => enemy.frozen);
  assert.ok(frozen.length >= 1);
  assert.ok(frozen.every((enemy) => enemy.frozenTimer > 0));
  const freezeEntry = wire.slice.activeBonuses.find((entry) => entry.type === "freeze-enemies");
  assert.ok(freezeEntry && freezeEntry.timer > 0 && freezeEntry.targets.length >= 1);
  const restored = restoreCampaignSnapshot(wire, { enemySeed: seed });
  assert.deepEqual(
    restored.slice.enemies.filter((enemy) => enemy.frozen).map((enemy) => enemy.id),
    campaign.slice.enemies.filter((enemy) => enemy.frozen).map((enemy) => enemy.id),
  );
  assertSamePlayfield(campaign, restored);
  compareBranches(campaign, restored);
});

test("locked mortar and rail aims round-trip their aim cells, lanes and remaining clocks", () => {
  const mortarSeed = 0xa1b2;
  const mortarRun = authoredCampaign(3, mortarSeed);
  driveUntil(
    mortarRun,
    (c) => c.slice.enemies.some(
      (enemy) => enemy.variant === "mortar" && enemy.attack?.stage === "aim" && enemy.attack.aim !== null,
    ),
    Math.round(20 / DT),
  );
  const mortar = mortarRun.slice.enemies.find(
    (enemy) => enemy.variant === "mortar" && enemy.attack?.stage === "aim",
  );
  assert.ok(mortar, "the roster mortar never locked a cell");
  const mortarWire = jsonRoundTrip(mortarRun.capture());
  const wireMortar = mortarWire.slice.enemies.find((enemy) => enemy.id === mortar.id);
  assert.equal(wireMortar.attack.kind, "mortar");
  assert.equal(wireMortar.attack.stage, "aim");
  assert.ok(wireMortar.attack.aim !== null && Number.isInteger(wireMortar.attack.aim.column));
  assert.ok(wireMortar.attack.remaining > 0);
  const restoredMortar = restoreCampaignSnapshot(mortarWire, { enemySeed: mortarSeed });
  assert.deepEqual(restoredMortar.slice.enemies.find((enemy) => enemy.id === mortar.id).attack, mortar.attack);
  compareBranches(mortarRun, restoredMortar);

  const railSeed = 0xc3d4;
  const railRun = authoredCampaign(5, railSeed);
  driveUntil(
    railRun,
    (c) => c.slice.enemies.some((enemy) => enemy.variant === "rail"),
    Math.round(12 / DT),
  );
  const rail = railRun.slice.enemies.find((enemy) => enemy.variant === "rail");
  assert.ok(rail, "the roster rail never entered");
  railRun.slice.player.x = rail.x - 4;
  railRun.slice.player.y = rail.y;
  rail.thinkTime = Math.min(rail.thinkTime, 0.05);
  driveUntil(
    railRun,
    () => rail.attack?.stage === "aim" && rail.attack.direction !== null,
    Math.round(3 / DT),
  );
  assert.equal(rail.attack?.kind, "rail");
  assert.ok(rail.attack.direction !== null, "the rail never locked a lane");
  const railWire = jsonRoundTrip(railRun.capture());
  const wireRail = railWire.slice.enemies.find((enemy) => enemy.id === rail.id);
  assert.equal(wireRail.attack.kind, "rail");
  assert.deepEqual(wireRail.attack.direction, rail.attack.direction);
  const restoredRail = restoreCampaignSnapshot(railWire, { enemySeed: railSeed });
  assert.deepEqual(restoredRail.slice.enemies.find((enemy) => enemy.id === rail.id).attack, rail.attack);
  compareBranches(railRun, restoredRail);
});

test("a mid-burst save round-trips remaining heavy rounds and pending burst shots", () => {
  const seed = 0x5e11;
  const campaign = authoredCampaign(5, seed);
  driveUntil(
    campaign,
    (c) => c.slice.enemies.some((enemy) => enemy.carrier === "heavy-shell"),
    Math.round(8 / DT),
  );
  const carrier = campaign.slice.enemies.find((enemy) => enemy.carrier === "heavy-shell");
  assert.ok(carrier, "the heavy-shell carrier never entered");
  carrier.takeDamage(carrier.health);
  campaign.step({}, DT);
  const drop = campaign.slice.bonuses.find((bonus) => bonus.type === "heavy-shell");
  assert.ok(drop, "the heavy-shell carrier dropped nothing");
  campaign.slice.player.x = drop.x;
  campaign.slice.player.y = drop.y;
  campaign.step({}, DT);
  assert.equal(campaign.slice.heavyShell, 3);

  applyBonusEffect(campaign.slice, "rapid-fire");
  assert.equal(campaign.slice.player.rapidFire, true);
  campaign.slice.player.x = 0;
  campaign.slice.player.y = -4;
  campaign.slice.player.direction = "down";
  const burstEvents = campaign.step({ fire: true }, DT);
  assert.ok(burstEvents.some((event) => event.type === "shot-fired"));
  assert.equal(campaign.slice.heavyShell, 2, "a heavy round was not spent");
  assert.equal(campaign.slice.pendingBursts.length, 2, "no burst is pending");

  const wire = jsonRoundTrip(campaign.capture());
  assert.equal(wire.slice.heavyShell, 2);
  assert.equal(wire.slice.pendingBursts.length, 2);
  assert.ok(wire.slice.shots.length >= 1, "the in-flight shot was not captured");
  const restored = restoreCampaignSnapshot(wire, { enemySeed: seed });
  assert.equal(restored.slice.heavyShell, 2);
  assert.equal(restored.slice.pendingBursts.length, 2);
  assertSamePlayfield(campaign, restored);
  compareBranches(campaign, restored);
});

test("a ward absorption round-trips the consumed ward and the surviving eagle", () => {
  const seed = 0x7a6d;
  const campaign = authoredCampaign(6, seed);
  driveUntil(
    campaign,
    (c) => c.slice.enemies.some((enemy) => enemy.carrier === "eagle-ward"),
    admissionSteps(6, 2),
  );
  const carrier = campaign.slice.enemies.find((enemy) => enemy.carrier === "eagle-ward");
  assert.ok(carrier, "the ward carrier never entered");
  carrier.takeDamage(carrier.health);
  campaign.step({}, DT);
  const drop = campaign.slice.bonuses.find((bonus) => bonus.type === "eagle-ward");
  assert.ok(drop, "the ward carrier dropped nothing");
  campaign.slice.player.x = drop.x;
  campaign.slice.player.y = drop.y;
  campaign.step({}, DT);
  assert.equal(campaign.slice.eagleWard, true);
  assert.equal(campaign.state.eagleWard, true);

  const eagle = [...campaign.slice.stage.walls.values()].find((wall) => wall.element === "eagle");
  fireShot(campaign.slice, {
    x: eagle.x,
    y: eagle.y - 1.05,
    direction: "down",
    faction: "enemy",
    damage: 2,
    speed: 20,
  });
  const absorb = campaign.step({}, DT);
  assert.ok(absorb.some((event) => event.type === "eagle-ward-absorbed"), "the ward never absorbed");
  assert.equal(campaign.slice.eagleWard, false);
  assert.equal(eagle.alive, true);
  assert.equal(campaign.slice.outcome, null);

  const wire = jsonRoundTrip(campaign.capture());
  assert.equal(wire.slice.eagleWard, false);
  const restored = restoreCampaignSnapshot(wire, { enemySeed: seed });
  const restoredEagle = [...restored.slice.stage.walls.values()].find((wall) => wall.element === "eagle");
  assert.equal(restoredEagle.alive, true);
  assertSamePlayfield(campaign, restored);
  compareBranches(campaign, restored);
});

test("boss duel phase boundaries round-trip on both sides for every authored boss", () => {
  const specs = [
    { level: 4, encounter: "guard", thresholds: [32] },
    { level: 7, encounter: "marshal", thresholds: [33] },
    { level: 10, encounter: "crown", thresholds: [52, 26] },
  ];
  for (const { level, encounter, thresholds } of specs) {
    const seed = 0xb0550000 + level;
    const campaign = authoredCampaign(level, seed);
    campaign.slice.wave.remaining = 1;
    driveUntil(campaign, (c) => c.slice.enemies.some((enemy) => enemy.duel && !enemy.duel.entrance), Math.round(10 / DT));
    const boss = campaign.slice.enemies.find((enemy) => enemy.variant === "boss");
    assert.ok(boss, `stage ${level} boss never entered`);
    assert.equal(boss.encounter, encounter);
    assert.equal(campaign.state.boss?.encounter, encounter);

    for (const [index, threshold] of thresholds.entries()) {
      const phase = index + 1;
      boss.health = threshold + 1;
      boss.duel.pendingPhase = null;
      driveUntil(campaign, () => boss.attack === null, Math.round(8 / DT));
      assert.equal(boss.duel.phase, index, `${encounter} skipped phase ${index}`);
      campaign.sync();

      const beforeWire = jsonRoundTrip(campaign.capture());
      const wireBoss = beforeWire.slice.enemies.find((enemy) => enemy.id === boss.id);
      assert.equal(wireBoss.encounter, encounter);
      assert.equal(wireBoss.duel.phase, index);
      compareBranches(campaign, restoreCampaignSnapshot(beforeWire, { enemySeed: seed }), 120);

      boss.health = threshold - 1;
      driveUntil(campaign, () => boss.attack?.kind === "phase-cue", Math.round(6 / DT));
      assert.equal(boss.attack?.kind, "phase-cue", `${encounter} never cued phase ${phase}`);
      const cueWire = jsonRoundTrip(campaign.capture());
      const cueBoss = cueWire.slice.enemies.find((enemy) => enemy.id === boss.id);
      assert.equal(cueBoss.attack.phase, phase);
      compareBranches(campaign, restoreCampaignSnapshot(cueWire, { enemySeed: seed }), 120);

      driveUntil(campaign, () => boss.duel.phase === phase && boss.attack === null, Math.round(6 / DT));
      assert.equal(boss.duel.phase, phase, `${encounter} never entered phase ${phase}`);
      const escorts = new Set(campaign.slice.enemies.filter((enemy) => enemy.escort).map((enemy) => enemy.id));
      campaign.slice.enemies = campaign.slice.enemies.filter((enemy) => !enemy.escort);
      campaign.slice.shots = campaign.slice.shots.filter((shot) => !escorts.has(shot.source?.id));
      const afterWire = jsonRoundTrip(campaign.capture());
      assert.equal(afterWire.slice.enemies.find((enemy) => enemy.id === boss.id).duel.phase, phase);
      compareBranches(campaign, restoreCampaignSnapshot(afterWire, { enemySeed: seed }), 120);
    }
    boss.takeDamage(boss.health);
  }
});

test("a mid clear-delay save round-trips the pending stage transition", () => {
  const seed = 0xc1e4;
  const campaign = authoredCampaign(2, seed);
  driveUntil(campaign, (c) => c.slice.wave.active >= 1, Math.round(6 / DT));
  campaign.slice.wave.remaining = 0;
  for (const enemy of campaign.slice.enemies) enemy.takeDamage(enemy.health);
  campaign.step({}, DT);
  assert.ok(campaign.slice.wave.completeTimer !== null, "the clear delay never started");
  campaign.step({}, DT);
  assert.ok(campaign.slice.wave.completeTimer > 0);

  const wire = jsonRoundTrip(campaign.capture());
  assert.ok(wire.slice.wave.completeTimer !== null && wire.slice.wave.completeTimer > 0);
  assert.equal(wire.slice.wave.remaining, 0);
  const restored = restoreCampaignSnapshot(wire, { enemySeed: seed });
  assert.equal(restored.slice.wave.completeTimer, campaign.slice.wave.completeTimer);
  compareBranches(campaign, restored, 120);
  assert.equal(campaign.state.screen, SCREENS.levelComplete, "the live stage never completed");
  assert.equal(restored.state.screen, SCREENS.levelComplete, "the restored stage never completed");
});

test("a level-complete save round-trips and Continue carries earned ability counts", () => {
  const level = 3;
  const seed = 0xe0a1;
  const campaign = authoredCampaign(level, seed);
  let carrier = null;
  for (let i = 0; i < admissionSteps(level, 5) && !carrier; i += 1) {
    campaign.step({}, DT);
    for (const enemy of campaign.slice.enemies) {
      if (enemy.alive && enemy.carrier === "missile-strike") carrier = enemy;
      else if (enemy.alive) enemy.takeDamage(enemy.health);
    }
  }
  assert.ok(carrier, "the missile-strike carrier never entered");
  carrier.takeDamage(carrier.health);
  campaign.step({}, DT);
  const drop = campaign.slice.bonuses.find((bonus) => bonus.type === "missile-strike");
  assert.ok(drop, "the strike carrier dropped nothing");
  campaign.slice.player.x = drop.x;
  campaign.slice.player.y = drop.y;
  campaign.step({}, DT);
  assert.equal(campaign.slice.abilityCharges.missileStrike, 1, "the charge was never earned");

  campaign.slice.wave.remaining = 0;
  const last = spawnEnemy(campaign.slice, { variant: "basic", x: 0, y: -10 });
  last.fromWave = true;
  campaign.slice.wave.active += 1;
  last.takeDamage(last.health);
  driveUntil(campaign, (c) => c.state.screen === SCREENS.levelComplete, Math.round(5 / DT));
  assert.equal(campaign.state.screen, SCREENS.levelComplete);

  const wire = jsonRoundTrip(campaign.capture());
  assert.equal(wire.screen, SCREENS.levelComplete);
  assert.equal(wire.slice.abilityCharges.missileStrike, 1);
  const restored = restoreCampaignSnapshot(wire, { enemySeed: seed });
  assert.equal(restored.slice.abilityCharges.missileStrike, 1);
  assert.deepEqual(restored.state, campaign.state);

  campaign.action({ type: ACTIONS.continue });
  restored.action({ type: ACTIONS.continue });
  assert.equal(restored.level, level + 1);
  assert.equal(restored.slice.abilityCharges.missileStrike, 1, "Continue dropped the earned count");
  assert.equal(restored.slice.wave.encounter.level, level + 1);
  assert.equal(restored.state.enemies, campaign.state.enemies);
  compareBranches(campaign, restored, 120);
});

test("invalid encounter ids, wave counts and versions use the declared rejection paths", () => {
  const level = 2;
  const seed = 0xbad1;
  const campaign = authoredCampaign(level, seed);
  driveUntil(campaign, (c) => c.slice.wave.active >= 1, Math.round(8 / DT));
  const wire = jsonRoundTrip(campaign.capture());
  const mutateWave = (patch) => ({
    ...wire,
    slice: { ...wire.slice, wave: { ...wire.slice.wave, ...patch } },
  });

  const cases = [
    ["unknown encounter level", mutateWave({ encounter: { level: 99, revision: 1 } }), "invalid-wave"],
    ["encounter level zero", mutateWave({ encounter: { level: 0, revision: 1 } }), "invalid-number"],
    ["encounter of another stage", mutateWave({ encounter: { level: 3, revision: 1 } }), "invalid-wave"],
    ["negative remaining", mutateWave({ remaining: -1 }), "invalid-number"],
    ["active beyond the wave count", mutateWave({ active: wire.slice.wave.active + 1 }), "invalid-wave"],
    ["unsupported snapshot version", { ...wire, version: 99 }, "unsupported-version"],
  ];
  for (const [label, snapshot, code] of cases) {
    assert.throws(
      () => restoreCampaignSnapshot(snapshot, { enemySeed: seed }),
      (error) => error instanceof SnapshotError && error.code === code,
      label,
    );
  }
  const clean = restoreCampaignSnapshot(jsonRoundTrip(wire), { enemySeed   : seed });
  assert.equal(clean.slice.wave.encounter.level, level);
});

test("a wave-format save without a roster keeps its legacy schedule through the stage", () => {
  const seed = 0x1e9a;
  const campaign = authoredCampaign(2, seed);
  driveUntil(campaign, (c) => c.slice.wave.active >= 1, Math.round(6 / DT));
  const wire = jsonRoundTrip(campaign.capture());
  assert.equal(wire.slice.wave.encounter.level, 2);
  wire.slice.wave.encounter = null;

  const restored = restoreCampaignSnapshot(wire, { enemySeed: seed });
  assert.equal(restored.slice.wave.encounter, null);
  assert.equal(restored.slice.wave.remaining, wire.slice.wave.remaining);

  const spawns = [];
  for (let i = 0; i < Math.round((wire.slice.wave.interval + 1) / DT) && restored.slice.wave.remaining > 0; i += 1) {
    for (const event of restored.step({}, DT)) {
      if (event.type === "enemy-spawned") spawns.push(event);
    }
  }
  assert.ok(spawns.length >= 1, "the legacy wave stopped spawning");
  assert.ok(spawns.every((event) => event.carrier === null));
  assert.ok(restored.slice.enemies.every((enemy) => enemy.encounter === undefined));
  assert.ok(restored.slice.wave.remaining < wire.slice.wave.remaining);

  const wire2 = jsonRoundTrip(restored.capture());
  assert.equal(wire2.slice.wave.encounter, null);
});

test("stage ten matches continuous events across carrier, spent Ward and Crown phase transition", () => {
  const seed = 0x1068;
  const live = authoredCampaign(10, seed);
  driveUntil(
    live,
    (c) => c.slice.enemies.some((enemy) => enemy.carrier === "eagle-ward"),
    admissionSteps(10, 2),
  );
  const carrier = live.slice.enemies.find((enemy) => enemy.carrier === "eagle-ward");
  assert.ok(carrier, "stage 10 eagle-ward carrier never entered");

  const carrierRestored = restoreCampaignSnapshot(jsonRoundTrip(live.capture()), { enemySeed: seed });
  compareBranches(live, carrierRestored, 60, passiveInput);

  carrier.takeDamage(carrier.health);
  live.step({}, DT);
  const drop = live.slice.bonuses.find((bonus) => bonus.type === "eagle-ward");
  assert.ok(drop, "stage 10 eagle-ward drop missing");
  live.slice.player.x = drop.x;
  live.slice.player.y = drop.y;
  live.step({}, DT);
  assert.equal(live.slice.eagleWard, true);

  const eagle = [...live.slice.stage.walls.values()].find((wall) => wall.element === "eagle");
  fireShot(live.slice, {
    x: eagle.x,
    y: eagle.y - 1.05,
    direction: "down",
    faction: "enemy",
    damage: 2,
    speed: 20,
  });
  const absorb = live.step({}, DT);
  assert.ok(absorb.some((event) => event.type === "eagle-ward-absorbed"));
  assert.equal(live.slice.eagleWard, false);
  assert.equal(eagle.alive, true);

  const wardRestored = restoreCampaignSnapshot(jsonRoundTrip(live.capture()), { enemySeed: seed });
  compareBranches(live, wardRestored, 90, passiveInput);

  for (const enemy of [...live.slice.enemies]) enemy.takeDamage(enemy.health);
  live.slice.wave.remaining = 1;
  driveUntil(live, (c) => c.slice.enemies.some((enemy) => enemy.encounter === "crown" && !enemy.duel.entrance), Math.round(15 / DT));
  const crown = live.slice.enemies.find((enemy) => enemy.encounter === "crown");
  assert.ok(crown, "stage 10 Crown never entered");
  crown.health = 52;
  driveUntil(live, () => crown.attack?.kind === "phase-cue", Math.round(8 / DT));
  assert.equal(crown.attack?.kind, "phase-cue");

  const bossRestored = restoreCampaignSnapshot(jsonRoundTrip(live.capture()), { enemySeed: seed });
  compareBranches(live, bossRestored, 120, scriptedInput);

  let liveCompletes = 0;
  let restoredCompletes = 0;
  const liveCrown = live.slice.enemies.find((enemy) => enemy.encounter === "crown");
  const restoredCrown = bossRestored.slice.enemies.find((enemy) => enemy.encounter === "crown");
  if (liveCrown?.alive) liveCrown.health = 0;
  if (restoredCrown?.alive) restoredCrown.health = 0;
  for (let i = 0; i < Math.round(5 / DT); i += 1) {
    liveCompletes += live.step({}, DT).filter((event) => event.type === "level-complete").length;
    restoredCompletes += bossRestored.step({}, DT).filter((event) => event.type === "level-complete").length;
  }
  assert.equal(liveCompletes, 1);
  assert.equal(restoredCompletes, 1);
  assert.equal(live.state.screen, SCREENS.levelComplete);
  assert.equal(bossRestored.state.screen, SCREENS.levelComplete);
});
