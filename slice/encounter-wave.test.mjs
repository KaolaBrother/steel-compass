import test from "node:test";
import assert from "node:assert/strict";
import { BOSSES, ENCOUNTERS } from "./encounters.mjs";
import { BOSS_DUEL, createSlice, createTankTarget, spawnEnemy, stepSlice } from "./game-slice.mjs";
import { createCampaign } from "./campaign.mjs";
import { ACTIONS, BONUS_HUD_MESSAGES, SCREENS } from "./screens.mjs";
import { STAGES } from "./stage-layouts.mjs";

const DTS = [1 / 30, 1 / 60];
const ROSTER_TOTALS = ENCOUNTERS.map((encounter) => encounter.roster.length);

function eventsOfType(events, type) {
  return events.filter((event) => event.type === type);
}

function runEncounter(level, dt, seed, onStep) {
  const encounter = ENCOUNTERS[level - 1];
  const slice = createSlice({
    stage: STAGES[level - 1],
    wave: { encounter: level },
    enemySeed: seed,
    player: { invincible: 1e9 },
  });
  const spawned = [];
  const drops = [];
  const collected = [];
  const all = [];
  const cap = Math.round((encounter.roster.length * encounter.spawnInterval + 30) / dt);
  for (let i = 0; i < cap && spawned.length < encounter.roster.length; i += 1) {
    const events = stepSlice(slice, {}, dt);
    all.push(...events);
    for (const event of events) {
      if (event.type === "enemy-spawned") {
        const enemy = slice.enemies.find((entry) => entry.id === event.enemy);
        spawned.push({
          ordinal: spawned.length + 1,
          id: event.enemy,
          variant: event.variant,
          encounter: enemy?.encounter ?? null,
          carrier: enemy?.carrier ?? null,
          event,
        });
      } else if (event.type === "bonus-spawned") {
        drops.push(event);
      } else if (event.type === "bonus-collected") {
        collected.push(event);
      }
    }
    for (const enemy of [...slice.enemies]) enemy.takeDamage(enemy.health);
    const target = slice.bonuses[0] ?? slice.wave.playerSpawn;
    slice.player.x = target.x;
    slice.player.y = target.y;
    if (onStep) onStep(slice, events);
  }
  return { encounter, slice, spawned, drops, collected, all };
}

test("every encounter admits its authored roster in order at 30 and 60 Hz", () => {
  for (const dt of DTS) {
    for (const encounter of ENCOUNTERS) {
      const { slice, spawned } = runEncounter(encounter.level, dt, 1000 + encounter.level);
      assert.equal(
        spawned.length,
        encounter.roster.length,
        `stage ${encounter.level} spawned ${spawned.length} of ${encounter.roster.length} at dt ${dt}`,
      );
      assert.deepEqual(
        spawned.map((entry) => entry.variant),
        encounter.roster.map((unit) => {
          const name = typeof unit === "string" ? unit : unit.unit;
          return BOSSES[name] ? "boss" : name;
        }),
        `stage ${encounter.level} roster order at dt ${dt}`,
      );
      for (const [index, unit] of encounter.roster.entries()) {
        const name = typeof unit === "string" ? unit : unit.unit;
        const entry = spawned[index];
        const carrier = encounter.carriers.find((c) => c.ordinal === index + 1) ?? null;
        assert.equal(entry.encounter, BOSSES[name] ? name : null, `stage ${encounter.level} ordinal ${index + 1} duel id`);
        assert.equal(entry.carrier, carrier?.pickup ?? null, `stage ${encounter.level} ordinal ${index + 1} carrier`);
        assert.equal(entry.event.carrier, carrier?.pickup ?? null, `stage ${encounter.level} ordinal ${index + 1} spawn record`);
        assert.equal(entry.event.remaining, encounter.roster.length - entry.ordinal, `stage ${encounter.level} ordinal ${index + 1} remaining`);
      }
      for (let i = 1; i < spawned.length; i += 1) {
        if (BOSSES[encounter.roster[i]]) continue;
        const gap = spawned[i].event.at - spawned[i - 1].event.at;
        assert.ok(gap <= 0.35, `stage ${encounter.level} spawn gap ${gap} exceeds empty-field beat`);
      }
      assert.equal(slice.wave.remaining, 0, `stage ${encounter.level} remaining`);
    }
  }
});

test("every carrier drops exactly its named pickup at the death position and the player collects it", () => {
  for (const dt of DTS) {
    for (const encounter of ENCOUNTERS) {
      const { spawned, drops, collected, all } = runEncounter(encounter.level, dt, 2000 + encounter.level);
      const carriers = spawned.filter((entry) => entry.carrier !== null);
      assert.equal(carriers.length, encounter.carriers.length, `stage ${encounter.level} carrier count`);
      assert.equal(drops.length, encounter.carriers.length, `stage ${encounter.level} drop count`);
      for (const carrier of carriers) {
        const drop = drops.find((event) => event.enemy === carrier.id);
        assert.ok(drop, `stage ${encounter.level} ordinal ${carrier.ordinal} missing its drop`);
        assert.equal(drop.bonusType, carrier.carrier, `stage ${encounter.level} ordinal ${carrier.ordinal} drop type`);
        const destroyed = all.find((event) => event.type === "enemy-destroyed" && event.enemy === carrier.id);
        assert.ok(destroyed, `stage ${encounter.level} ordinal ${carrier.ordinal} missing enemy-destroyed`);
        assert.equal(drop.x, destroyed.x, `stage ${encounter.level} ordinal ${carrier.ordinal} drop x`);
        assert.equal(drop.y, destroyed.y, `stage ${encounter.level} ordinal ${carrier.ordinal} drop y`);
        const take = collected.find((event) => event.id === drop.id && event.bonusType === carrier.carrier);
        assert.ok(take, `stage ${encounter.level} ordinal ${carrier.ordinal} was never collected`);
        assert.ok(
          all.some((event) => event.type === "bonus-effect-applied" && event.bonusType === carrier.carrier),
          `stage ${encounter.level} ordinal ${carrier.ordinal} effect never applied`,
        );
      }
      const nonCarrier = spawned.filter((entry) => entry.carrier === null);
      for (const drop of drops) {
        assert.ok(
          carriers.some((entry) => entry.id === drop.enemy),
          `stage ${encounter.level} stray drop from ${drop.enemy}`,
        );
      }
      assert.equal(nonCarrier.length + carriers.length, encounter.roster.length);
    }
  }
});

test("an ability kill still drops the carrier's named collectible", () => {
  for (const dt of DTS) {
    const slice = createSlice({
      stage: STAGES[2],
      wave: { encounter: 3 },
      enemySeed: 11,
      player: { invincible: 1e9 },
    });
    const spawned = run(slice, 0.2, dt, "enemy-spawned");
    assert.equal(spawned.length, 1);
    const carrier = slice.enemies[0];
    carrier.intent = "roam";
    assert.equal(carrier.carrier, "freeze-enemies");
    slice.abilityCharges.missileStrike = 1;
    const events = [stepSlice(slice, { missileStrike: true }, dt)];
    let guard = Math.round(15 / dt);
    while (carrier.alive && guard-- > 0) events.push(stepSlice(slice, {}, dt));
    assert.equal(carrier.alive, false, "the strike never killed the carrier");
    while (slice.enemies.includes(carrier) && guard-- > 0) events.push(stepSlice(slice, {}, dt));
    const flat = events.flat();
    const drops = eventsOfType(flat, "bonus-spawned").filter((event) => event.enemy === carrier.id);
    assert.equal(drops.length, 1);
    assert.equal(drops[0].bonusType, "freeze-enemies");
    assert.equal(drops[0].x, carrier.x);
    assert.equal(drops[0].y, carrier.y);
  }
});

function run(slice, seconds, dt, type) {
  const found = [];
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) {
    const events = stepSlice(slice, {}, dt);
    if (type) found.push(...eventsOfType(events, type));
  }
  return found;
}

test("an occupied field keeps its cadence and a full field holds its roster cursor", () => {
  for (const dt of DTS) {
    const encounter = ENCOUNTERS[0];
    const slice = createSlice({
      stage: STAGES[0],
      wave: { encounter: 1 },
      enemySeed: 7,
      player: { invincible: 1e9 },
    });
    const spawned = run(slice, encounter.spawnInterval * encounter.maxActive, dt, "enemy-spawned");
    assert.equal(spawned.length, encounter.maxActive);
    for (let i = 1; i < spawned.length; i += 1) {
      assert.ok(Math.abs(spawned[i].at - spawned[i - 1].at - encounter.spawnInterval) < 2 * dt);
    }
    const remaining = slice.wave.remaining;
    assert.deepEqual(run(slice, encounter.spawnInterval + dt, dt, "enemy-spawned"), []);
    assert.equal(slice.wave.active, encounter.maxActive);
    assert.equal(slice.wave.remaining, remaining);
  }
});

test("blocked markers leave the entry pending and retry at the authored interval until released", () => {
  for (const dt of DTS) {
    const encounter = ENCOUNTERS[0];
    const slice = createSlice({ stage: STAGES[0], wave: { encounter: 1 }, enemySeed: 3 });
    const blockers = STAGES[0].spawns.enemy.map((point) => createTankTarget({ x: point.x, y: point.y }));
    slice.tanks.push(...blockers);
    const blocked = run(slice, encounter.spawnInterval * 2.5, dt, "enemy-spawn-blocked");
    assert.ok(blocked.length >= 2, `blocked attempts: ${blocked.length}`);
    for (const event of blocked) {
      assert.equal(event.remaining, encounter.roster.length);
      assert.equal(event.active, 0);
    }
    for (let i = 1; i < blocked.length; i += 1) {
      const gap = blocked[i].at - blocked[i - 1].at;
      assert.ok(Math.abs(gap - encounter.spawnInterval) < dt * 2, `retry gap ${gap}`);
    }
    assert.equal(slice.wave.remaining, encounter.roster.length);
    assert.equal(slice.enemies.length, 0);
    blockers.forEach((tank) => { tank.active = false; });
    const spawned = run(slice, encounter.spawnInterval + 0.5, dt, "enemy-spawned");
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0].variant, "basic");
    assert.equal(slice.wave.remaining, encounter.roster.length - 1);
    assert.equal(slice.wave.active, 1);
  }
});

test("blocking, clearing and defeating the remaining roster settles stage completion once", () => {
  for (const dt of DTS) {
    for (const level of [1, 10]) {
      const encounter = ENCOUNTERS[level - 1];
      const stage = STAGES[level - 1];
      const slice = createSlice({
        stage,
        wave: { encounter: level },
        enemySeed: 400 + level,
        player: { invincible: 1e9 },
      });
      const blockers = stage.spawns.enemy.map((point) => createTankTarget({ x: point.x, y: point.y }));
      slice.tanks.push(...blockers);

      const initialBlocked = [];
      let completes = 0;
      for (let i = 0; i < Math.round((encounter.spawnInterval * 2.5) / dt); i += 1) {
        const events = stepSlice(slice, {}, dt);
        initialBlocked.push(...eventsOfType(events, "enemy-spawn-blocked"));
        completes += eventsOfType(events, "level-complete").length;
      }
      assert.ok(initialBlocked.length >= 2, `stage ${level} initial block count ${initialBlocked.length}`);
      assert.equal(slice.wave.remaining, encounter.roster.length);
      assert.equal(slice.wave.active, 0);
      assert.equal(slice.outcome, null);
      assert.equal(completes, 0);

      for (const tank of blockers) tank.active = false;
      const spawned = [];
      const pauseAt = Math.max(2, encounter.roster.length - 2);
      const maxSteps = Math.round((encounter.roster.length * encounter.spawnInterval + 40) / dt);
      for (let i = 0; i < maxSteps && spawned.length < pauseAt; i += 1) {
        const events = stepSlice(slice, {}, dt);
        completes += eventsOfType(events, "level-complete").length;
        for (const event of eventsOfType(events, "enemy-spawned")) {
          const enemy = slice.enemies.find((entry) => entry.id === event.enemy);
          spawned.push({ variant: event.variant, encounter: enemy?.encounter ?? null });
        }
        for (const enemy of [...slice.enemies]) enemy.takeDamage(enemy.health);
      }
      for (let i = 0; i < Math.round(1 / dt) && slice.wave.active > 0; i += 1) {
        completes += eventsOfType(stepSlice(slice, {}, dt), "level-complete").length;
      }
      assert.equal(spawned.length, pauseAt);
      assert.equal(slice.wave.remaining, encounter.roster.length - pauseAt);
      assert.equal(slice.outcome, null);
      assert.equal(completes, 0);

      for (const tank of blockers) tank.active = true;
      const midBlocked = [];
      for (let i = 0; i < Math.round((encounter.spawnInterval * 2.5) / dt); i += 1) {
        const events = stepSlice(slice, {}, dt);
        midBlocked.push(...eventsOfType(events, "enemy-spawn-blocked"));
        completes += eventsOfType(events, "level-complete").length;
      }
      assert.ok(midBlocked.length >= 2, `stage ${level} mid-wave block count ${midBlocked.length}`);
      assert.equal(slice.wave.remaining, encounter.roster.length - pauseAt);
      assert.equal(slice.wave.active, 0);
      assert.equal(slice.outcome, null);
      assert.equal(completes, 0);

      for (const tank of blockers) tank.active = false;
      for (let i = 0; i < maxSteps && completes === 0; i += 1) {
        const events = stepSlice(slice, {}, dt);
        completes += eventsOfType(events, "level-complete").length;
        for (const event of eventsOfType(events, "enemy-spawned")) {
          const enemy = slice.enemies.find((entry) => entry.id === event.enemy);
          spawned.push({ variant: event.variant, encounter: enemy?.encounter ?? null });
        }
        for (const enemy of [...slice.enemies]) enemy.takeDamage(enemy.health);
      }
      for (let i = 0; i < Math.round(2 / dt); i += 1) {
        completes += eventsOfType(stepSlice(slice, {}, dt), "level-complete").length;
      }
      assert.deepEqual(
        spawned.map((entry) => entry.variant),
        encounter.roster.map((unit) => {
          const name = typeof unit === "string" ? unit : unit.unit;
          return BOSSES[name] ? "boss" : name;
        }),
      );
      if (level === 10) {
        assert.equal(spawned[spawned.length - 1].encounter, "crown");
      }
      assert.equal(slice.wave.remaining, 0);
      assert.equal(slice.wave.active, 0);
      assert.equal(slice.outcome, "level-complete");
      assert.equal(completes, 1);
    }
  }
});

test("a living escort leaves the boss admission pending until the field is empty", () => {
  for (const dt of DTS) {
    const slice = createSlice({
      stage: STAGES[3],
      wave: { encounter: 4 },
      enemySeed: 5,
      player: { invincible: 1e9 },
    });
    slice.wave.remaining = 1;
    const escort = spawnEnemy(slice, { variant: "basic", x: 0, y: 0 });
    const pending = run(slice, ENCOUNTERS[3].spawnInterval * 2.5, dt, "enemy-spawned");
    assert.equal(pending.length, 0, "the boss spawned while an escort lived");
    assert.equal(slice.wave.remaining, 1);
    assert.deepEqual(slice.enemies, [escort]);
    escort.takeDamage(99);
    const spawned = run(slice, ENCOUNTERS[3].spawnInterval + 1, dt, "enemy-spawned");
    assert.equal(spawned.length, 1, "the boss did not enter once alone");
    assert.equal(spawned[0].variant, "boss");
    const boss = slice.enemies[0];
    assert.equal(boss.variant, "boss");
    assert.equal(boss.encounter, "guard");
    assert.equal(boss.duel.encounter, "guard");
    assert.equal(slice.enemies.length, 1);
    assert.equal(slice.wave.remaining, 0);
    assert.equal(slice.wave.active, 1);
  }
});

test("the same seed and input sequence reproduce spawn events at the same timestep", () => {
  for (const dt of DTS) {
    const script = () => createSlice({
      stage: STAGES[4],
      wave: { encounter: 5 },
      enemySeed: 77,
      player: { invincible: 1e9 },
    });
    const sequences = [script(), script()].map((slice) => {
      const events = [];
      for (let i = 0; i < Math.round((ENCOUNTERS[4].roster.length * ENCOUNTERS[4].spawnInterval + 2) / dt); i += 1) {
        const input = i % 3 === 0 ? { direction: "left" } : {};
        events.push(...stepSlice(slice, input, dt));
        for (const enemy of [...slice.enemies]) enemy.takeDamage(enemy.health);
      }
      return eventsOfType(events, "enemy-spawned");
    });
    assert.deepEqual(sequences[0], sequences[1]);
    assert.equal(sequences[0].length, ENCOUNTERS[4].roster.length);
  }
});

test("campaign entry loads the authored roster and HUD totals track start and clear", () => {
  const campaign = createCampaign({ enemySeed: 9 });
  campaign.action({ type: ACTIONS.start });
  assert.equal(campaign.state.screen, SCREENS.playing);
  assert.equal(campaign.state.enemies, ROSTER_TOTALS[0]);
  assert.equal(campaign.slice.wave.encounter.level, 1);
  assert.equal(campaign.slice.wave.remaining + campaign.slice.wave.active, ROSTER_TOTALS[0]);

  campaign.slice.wave.remaining = 0;
  const last = spawnEnemy(campaign.slice, { variant: "basic", x: 0, y: -10 });
  last.fromWave = true;
  campaign.slice.wave.active += 1;
  last.takeDamage(last.health);
  for (let i = 0; i < 200 && campaign.state.screen !== SCREENS.levelComplete; i += 1) {
    campaign.step({}, 1 / 30);
  }
  assert.equal(campaign.state.screen, SCREENS.levelComplete);
  assert.equal(campaign.state.enemies, 0);
  assert.equal(campaign.state.stats.tanksDestroyed, ROSTER_TOTALS[0]);

  campaign.action({ type: ACTIONS.continue });
  assert.equal(campaign.state.level, 2);
  assert.equal(campaign.state.enemies, ROSTER_TOTALS[1]);
  assert.equal(campaign.slice.wave.encounter.level, 2);

  campaign.action({ type: ACTIONS.menu });
  campaign.action({ type: ACTIONS.levelSelect });
  campaign.action({ type: ACTIONS.selectLevel, level: 7 });
  assert.equal(campaign.state.enemies, ROSTER_TOTALS[6]);
  assert.equal(campaign.slice.wave.encounter.level, 7);

  campaign.slice.lives = 1;
  campaign.slice.player.invincible = 0;
  for (let i = 0; i < 90 && campaign.slice.player.active !== false; i += 1) {
    campaign.step({
      fireShot: {
        x: campaign.slice.player.x,
        y: campaign.slice.player.y - 1.5,
        direction: "down",
        faction: "enemy",
        damage: 3,
      },
    }, 1 / 30);
  }
  for (let i = 0; i < 90 && campaign.state.screen !== SCREENS.gameOver; i += 1) campaign.step({}, 1 / 30);
  assert.equal(campaign.state.screen, SCREENS.gameOver);
  campaign.action({ type: ACTIONS.retry });
  assert.equal(campaign.state.screen, SCREENS.playing);
  assert.equal(campaign.state.level, 7);
  assert.equal(campaign.state.enemies, ROSTER_TOTALS[6]);
  assert.equal(campaign.slice.wave.remaining, ROSTER_TOTALS[6]);
});

test("a carrier drop flows through campaign actions into a collection and the HUD banner", () => {
  const campaign = createCampaign({ enemySeed: 4 });
  campaign.action({ type: ACTIONS.start });
  const slice = campaign.slice;
  const spawned = [];
  for (let i = 0; i < Math.round((ENCOUNTERS[0].spawnInterval + 3) * 30) && spawned.length < 2; i += 1) {
    for (const event of campaign.step({}, 1 / 30)) {
      if (event.type === "enemy-spawned") spawned.push(event);
    }
  }
  assert.equal(spawned.length, 2);
  assert.equal(spawned[1].carrier, "invincibility");
  const carrier = slice.enemies.find((enemy) => enemy.id === spawned[1].enemy);
  assert.equal(carrier.carrier, "invincibility");
  carrier.takeDamage(carrier.health);
  const drop = campaign.step({}, 1 / 30).find((event) => event.type === "bonus-spawned" && event.enemy === carrier.id);
  assert.ok(drop, "the carrier never dropped");
  assert.equal(drop.bonusType, "invincibility");
  assert.equal(drop.x, carrier.x);
  assert.equal(drop.y, carrier.y);
  slice.player.x = drop.x;
  slice.player.y = drop.y;
  const collected = campaign.step({}, 1 / 30).find((event) => event.type === "bonus-collected");
  assert.ok(collected, "the drop was never collected");
  assert.equal(collected.bonusType, "invincibility");
  assert.equal(campaign.state.bonus, BONUS_HUD_MESSAGES["invincibility"]);
});

test("the stage ten boss is one counted enemy and must die before the completion screen", () => {
  for (const dt of DTS) {
    const campaign = createCampaign({ enemySeed: 13 });
    campaign.action({ type: ACTIONS.selectLevel, level: 10 });
    const slice = campaign.slice;
    assert.equal(campaign.state.enemies, ROSTER_TOTALS[9]);
    slice.wave.remaining = 1;
    slice.player.invincible = 1e9;

    const spawned = [];
    const deadline = Math.round((BOSS_DUEL.incoming + 2) / dt);
    for (let i = 0; i < deadline && spawned.length === 0; i += 1) {
      spawned.push(...campaign.step({}, dt).filter((event) => event.type === "enemy-spawned"));
    }
    assert.equal(spawned.length, 1, "the Crown never entered");
    const crown = slice.enemies[0];
    assert.equal(crown.variant, "boss");
    assert.equal(crown.encounter, "crown");
    assert.equal(slice.wave.remaining, 0);
    assert.equal(slice.wave.active, 1);
    assert.equal(campaign.state.enemies, 1);

    const settled = [];
    for (let i = 0; i < Math.round(5.0 / dt); i += 1) settled.push(...campaign.step({}, dt));
    assert.equal(eventsOfType(settled, "level-complete").length, 0, "level completed before the boss died");
    assert.equal(campaign.state.enemies, 1);

    const scoreBefore = slice.score;
    crown.takeDamage(crown.health * 2);
    const kill = [];
    for (let i = 0; i < Math.round((BOSS_DUEL.finale + 0.5) / dt) && eventsOfType(kill, "boss-destroyed").length === 0; i += 1) {
      kill.push(...campaign.step({}, dt));
    }
    const destroyed = eventsOfType(kill, "enemy-destroyed");
    assert.equal(destroyed.length, 1);
    assert.equal(destroyed[0].remaining, 0);
    assert.equal(destroyed[0].active, 0);
    assert.equal(destroyed[0].score, scoreBefore + 5000);
    const bossDown = eventsOfType(kill, "boss-destroyed");
    assert.equal(bossDown.length, 1);
    assert.equal(bossDown[0].encounter, "crown");
    assert.equal(bossDown[0].score, scoreBefore + 5000);
    assert.equal(slice.score, scoreBefore + 5000, "the boss counted its score once");
    assert.equal(slice.counters.enemiesDestroyed, 1);
    assert.equal(slice.counters.bossesDestroyed, 1);
    assert.equal(eventsOfType(kill, "bonus-spawned").length, 0, "the boss rolled a random drop");
    assert.equal(campaign.state.enemies, 0);

    let completed = [];
    for (let i = 0; i < Math.round(3 / dt) && completed.length === 0; i += 1) {
      completed.push(...campaign.step({}, dt).filter((event) => event.type === "level-complete"));
    }
    assert.equal(completed.length, 1, "the Crown's death never completed the stage");
    assert.equal(completed[0].score, scoreBefore + 5000 + completed[0].bonusScore);
    assert.equal(campaign.state.screen, SCREENS.levelComplete);
    assert.equal(campaign.state.enemies, 0);
    assert.equal(campaign.state.stats.tanksDestroyed, ROSTER_TOTALS[9]);
  }
});

test("a generic wave without an encounter keeps the random variant and boss drop roll", () => {
  for (const dt of DTS) {
    const slice = createSlice({
      stage: STAGES[0],
      wave: { total: 1, maxActive: 1 },
      rng: () => 0.0,
      player: { invincible: 1e9 },
    });
    run(slice, 0.2, dt);
    assert.equal(slice.wave.encounter, null);
    assert.equal(slice.enemies[0].variant, "boss");
    slice.enemies[0].takeDamage(99);
    const drops = run(slice, 0.2, dt, "bonus-spawned");
    assert.equal(drops.length, 1, "the generic boss drop did not roll");
  }
});

test("an unknown encounter level or stale revision is refused at attach", () => {
  assert.throws(
    () => createSlice({ stage: STAGES[0], wave: { encounter: 11 } }),
    /unknown wave encounter level: 11/,
  );
  assert.throws(
    () => createSlice({ stage: STAGES[0], wave: { encounter: { level: 1, revision: 99 } } }),
    /revision 99 does not match authored 4/,
  );
  assert.throws(
    () => createSlice({ stage: STAGES[0], wave: { encounter: 1, remaining: 16 } }),
    /exceeds the encounter roster of 15/,
  );
});
