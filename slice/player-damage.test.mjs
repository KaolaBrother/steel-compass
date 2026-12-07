import { STAKES } from "./stakes.mjs";
import test from "node:test";
import assert from "node:assert/strict";

import { createBomberPass, normalizeMapBounds } from "./bomber-pass.mjs";
import { createCampaign } from "./campaign.mjs";
import {
  PLAYER_TANK,
  WAVE,
  createMissileTarget,
  fireShot,
  launchHomingMissile,
} from "./game-slice.mjs";
import { ACTIONS, LABELS, SCREENS } from "./screens.mjs";
import { STAGES } from "./stage-layouts.mjs";

const FRAMES = [1 / 30, 1 / 60];
const EPS = 1e-6;
const STAGE1_SPAWN = STAGES[0].spawns.player[0];

function stepFor(campaign, seconds, dt, input = {}) {
  const events = [];
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) {
    events.push(...campaign.step(input, dt));
  }
  return events;
}

function startQuietCampaign(overrides = {}) {
  const campaign = createCampaign({ enemySeed: 1, ...overrides });
  campaign.action({ type: ACTIONS.start });
  campaign.slice.wave.spawns = [];
  campaign.slice.wave.timer = 999;
  campaign.slice.enemies.length = 0;
  return campaign;
}

function injectBombOverPlayer(slice, damage = 2) {
  const pass = createBomberPass({
    bounds: normalizeMapBounds(slice.bounds),
    side: "left",
    laneFraction: 0.5,
    seed: 7,
    damage,
  });
  pass.bomber.active = false;
  pass.bombs.push({
    id: 1,
    position: { x: slice.player.x, y: 0.2, z: slice.player.y },
    startPosition: { x: slice.player.x, y: 0, z: slice.player.y },
    targetPosition: { x: slice.player.x, y: 0, z: slice.player.y },
    startHeight: 7,
    targetHeight: 0,
    fallTime: 2.0,
    timer: 1.99,
    driftOffset: { x: 0, y: 0, z: 0 },
    driftSpeed: { x: 0, y: 0, z: 0 },
    rotationZ: 0,
    spinSpeed: 0,
    explosionRadius: 3.0,
    damage,
    droppedAt: 0,
  });
  slice.bomberPasses.push({ id: "air-support-test", pass });
}

function deliverDamage(slice, source, damage) {
  if (source === "bullet") {
    fireShot(slice, {
      x: slice.player.x,
      y: slice.player.y - 1.2,
      direction: "down",
      faction: "enemy",
      damage,
    });
  } else if (source === "missile") {
    launchHomingMissile(slice, {
      position: { x: slice.player.x, y: slice.player.y, altitude: 0.5 },
      target: slice.player,
      damage,
    });
  } else if (source === "bomber") {
    injectBombOverPlayer(slice, damage);
  } else {
    throw new Error(`unknown damage source: ${source}`);
  }
}

function stepUntil(campaign, dt, predicate, maxSteps = 120) {
  const events = [];
  for (let i = 0; i < maxSteps && !predicate(); i += 1) {
    events.push(...campaign.step({}, dt));
  }
  return events;
}

function sourceImpactEvent(events, source) {
  if (source === "bullet") {
    return events.find((event) => event.type === "tank-hit" && event.target === "player");
  }
  if (source === "missile") {
    return events.find((event) => event.type === "missile-impact");
  }
  if (source === "bomber") {
    return events.find((event) => event.type === "target-damaged" && event.kind === "player");
  }
  return null;
}

function sourceBlockedEvent(events, source) {
  if (source === "bullet") {
    return events.find((event) => event.type === "tank-hit" && event.target === "player" && event.blocked === true);
  }
  if (source === "missile") {
    return events.find((event) => event.type === "missile-impact" && event.blocked === true);
  }
  if (source === "bomber") {
    return events.find(
      (event) => event.type === "target-damage-ignored" && event.kind === "player" && event.reason === "invincible",
    );
  }
  return null;
}

for (const source of ["bullet", "missile", "bomber"]) {
  test(`${source}: lethal hit loses one life, waits 2 s unpaused, respawns protected, then moves and fires at 30/60 Hz`, () => {
    for (const dt of FRAMES) {
      const campaign = startQuietCampaign();
      const slice = campaign.slice;
      stepFor(campaign, 0.4, dt, { direction: "up" });
      assert.ok(slice.player.y < STAGE1_SPAWN.y - 1.5, "player moved away from spawn marker");
      slice.player.invincible = 0;

      deliverDamage(slice, source, slice.player.health);
      deliverDamage(slice, source, slice.player.health);
      const killEvents = stepUntil(campaign, dt, () => slice.player.active === false, 30);

      const impact = sourceImpactEvent(killEvents, source);
      assert.ok(impact, `expected ${source} impact event`);
      if (source === "bullet") {
        assert.ok(
          killEvents.some((event) => event.type === "tank-destroyed" && event.target === "player"),
          "bullet preserves tank-destroyed event",
        );
      }
      const destroyed = killEvents.filter((event) => event.type === "player-destroyed");
      assert.equal(destroyed.length, 1, "exactly one player-destroyed event per lethal hit");
      assert.equal(destroyed[0].lives, STAKES.startLives - 1);
      assert.equal(slice.lives, STAKES.startLives - 1);
      assert.equal(campaign.state.lives, STAKES.startLives - 1);
      assert.equal(slice.player.active, false);
      assert.equal(campaign.state.screen, SCREENS.playing);
      assert.ok(slice.wave.respawnTimer !== null && slice.wave.respawnTimer <= WAVE.respawnDelay);

      const deathAt = destroyed[0].at;
      const beforePause = stepFor(campaign, 0.8, dt);
      assert.equal(beforePause.some((event) => event.type === "player-respawned"), false);
      assert.equal(slice.player.active, false);
      const remainingBeforePause = slice.wave.respawnTimer;

      campaign.action({ type: ACTIONS.pause });
      assert.equal(campaign.state.screen, SCREENS.paused);
      const whilePaused = stepFor(campaign, 3.0, dt, { direction: "left", fire: true });
      assert.deepEqual(whilePaused, []);
      assert.equal(slice.wave.respawnTimer, remainingBeforePause);
      assert.equal(slice.player.active, false);

      campaign.action({ type: ACTIONS.resume });
      assert.equal(campaign.state.screen, SCREENS.playing);
      const stillWaiting = stepFor(campaign, 1.0, dt);
      assert.equal(stillWaiting.some((event) => event.type === "player-respawned"), false);
      assert.equal(slice.player.active, false);

      const respawnEvents = stepUntil(campaign, dt, () => slice.player.active === true, Math.ceil(0.5 / dt));
      const respawned = respawnEvents.filter((event) => event.type === "player-respawned");
      assert.equal(respawned.length, 1, "player respawns once after 2 s unpaused");
      const unpausedDelay = respawned[0].at - deathAt;
      assert.ok(
        unpausedDelay >= WAVE.respawnDelay - dt - EPS && unpausedDelay <= WAVE.respawnDelay + 2 * dt + EPS,
        `${source} respawn delay ${unpausedDelay} @${1 / dt}Hz`,
      );
      assert.equal(slice.player.active, true);
      assert.equal(slice.player.x, STAGE1_SPAWN.x);
      assert.equal(slice.player.y, STAGE1_SPAWN.y);
      assert.equal(slice.player.direction, "up");
      assert.equal(slice.player.health, PLAYER_TANK.health);
      assert.equal(slice.player.invincible, PLAYER_TANK.spawnInvincible);
      assert.equal(slice.wave.respawnTimer, null);

      deliverDamage(slice, source, PLAYER_TANK.health);
      const protectedEvents = stepFor(campaign, 0.4, dt);
      assert.ok(sourceBlockedEvent(protectedEvents, source), `expected ${source} blocked during 1 s spawn protection`);
      assert.equal(slice.player.health, PLAYER_TANK.health);
      assert.equal(slice.player.active, true);
      assert.equal(slice.lives, STAKES.startLives - 1);

      stepFor(campaign, 0.7, dt);
      assert.equal(slice.player.invincible, 0);

      const startY = slice.player.y;
      const shotsBefore = slice.counters.shotsFired;
      const moveAndFire = stepFor(campaign, 0.2, dt, { direction: "up", fire: true });
      assert.ok(slice.player.y < startY - 0.5, "respawned player moves");
      assert.ok(
        moveAndFire.some((event) => event.type === "shot-fired" && event.source === "player"),
        "respawned player fires",
      );
      assert.ok(slice.counters.shotsFired > shotsBefore);
    }
  });

  test(`${source}: nonlethal hit grants 1.5 s hit grace and preserves spawn protection at 30/60 Hz`, () => {
    for (const dt of FRAMES) {
      const shielded = startQuietCampaign();
      deliverDamage(shielded.slice, source, 1);
      const spawnBlocked = stepFor(shielded, 0.4, dt);
      assert.ok(sourceBlockedEvent(spawnBlocked, source), `${source} blocked during initial spawn protection`);
      assert.equal(shielded.slice.player.health, PLAYER_TANK.health);
      assert.equal(shielded.slice.lives, STAKES.startLives);

      const campaign = startQuietCampaign();
      const slice = campaign.slice;
      slice.player.invincible = 0;
      const damage = source === "bullet" ? 1 : 2;
      deliverDamage(slice, source, damage);
      const hitEvents = stepUntil(campaign, dt, () => slice.player.health < PLAYER_TANK.health, 30);
      const impact = sourceImpactEvent(hitEvents, source);
      assert.ok(impact, `expected nonlethal ${source} impact`);
      assert.equal(slice.player.health, PLAYER_TANK.health - damage);
      assert.equal(slice.player.active, true);
      assert.equal(slice.lives, STAKES.startLives);
      assert.equal(slice.player.invincible, PLAYER_TANK.hitInvincible);

      deliverDamage(slice, source, PLAYER_TANK.health);
      const graceEvents = stepFor(campaign, 0.5, dt);
      assert.ok(sourceBlockedEvent(graceEvents, source), `${source} blocked during 1.5 s hit grace`);
      assert.equal(slice.player.health, PLAYER_TANK.health - damage);
      assert.equal(slice.player.active, true);

      stepFor(campaign, 1.1, dt);
      assert.equal(slice.player.invincible, 0);

      deliverDamage(slice, source, 1);
      stepUntil(campaign, dt, () => slice.player.health < PLAYER_TANK.health - damage, 30);
      assert.equal(slice.player.health, PLAYER_TANK.health - damage - 1);
    }
  });

  test(`${source}: losing the last life enters Game Over once at 30/60 Hz`, () => {
    for (const dt of FRAMES) {
      const campaign = startQuietCampaign();
      const slice = campaign.slice;
      slice.lives = 1;
      slice.player.invincible = 0;

      deliverDamage(slice, source, slice.player.health);
      const events = stepUntil(campaign, dt, () => slice.outcome !== null, 30);
      const overs = events.filter((event) => event.type === "game-over");
      assert.equal(overs.length, 1);
      assert.equal(overs[0].cause, "lives");
      assert.equal(slice.outcome, "game-over");
      assert.equal(slice.lives, 0);
      assert.equal(slice.wave.respawnTimer, null);
      assert.equal(campaign.state.screen, SCREENS.gameOver);
      assert.equal(campaign.state.gameOverMessage, LABELS.tankDestroyed);
      assert.deepEqual(stepFor(campaign, 3.0, dt), []);
      assert.equal(slice.player.active, false);
    }
  });
}

test("issue 31 reproduction: lethal homing missile at spawn respawns player through campaign.step", () => {
  const campaign = createCampaign({ enemySeed: 1 });
  campaign.action({ type: ACTIONS.start });
  const slice = campaign.slice;
  slice.player.invincible = 0;
  launchHomingMissile(slice, {
    position: { x: slice.player.x, y: slice.player.y, altitude: 0.5 },
    target: slice.player,
    damage: slice.player.health,
  });
  const events = [];
  for (let i = 0; i < 181; i += 1) {
    events.push(...campaign.step({}, 1 / 60));
  }
  assert.equal(events.filter((event) => event.type === "missile-impact").length, 1);
  assert.equal(events.filter((event) => event.type === "player-destroyed").length, 1);
  assert.equal(events.filter((event) => event.type === "player-respawned").length, 1);
  assert.equal(slice.player.health, PLAYER_TANK.health);
  assert.equal(slice.player.active, true);
  assert.equal(slice.lives, STAKES.startLives - 1);
  assert.equal(slice.wave.respawnTimer, null);
  assert.equal(campaign.state.screen, SCREENS.playing);
});

test("homing missile preserves generic target behavior without touching player state at 30/60 Hz", () => {
  for (const dt of FRAMES) {
    const campaign = startQuietCampaign();
    const slice = campaign.slice;
    const genericTarget = createMissileTarget({ x: 0, y: 0, altitude: 0, health: 2 });
    launchHomingMissile(slice, {
      position: { x: 0, y: 0, altitude: 0.5 },
      target: genericTarget,
      damage: 2,
    });
    const events = stepUntil(campaign, dt, () => genericTarget.active === false, 30);
    const impact = events.find((event) => event.type === "missile-impact");
    assert.ok(impact);
    assert.equal(impact.damage, 2);
    assert.equal(impact.blocked, false);
    assert.equal(impact.targetHealth, 0);
    assert.equal(genericTarget.health, 0);
    assert.equal(genericTarget.active, false);
    assert.equal(events.some((event) => event.type === "player-destroyed"), false);
    assert.equal(slice.lives, STAKES.startLives);
    assert.equal(slice.player.active, true);
  }
});

test("eagle loss and simultaneous last-life + eagle loss enter Game Over once at 30/60 Hz", () => {
  for (const dt of FRAMES) {
    const eagleWhileRespawning = startQuietCampaign();
    const s1 = eagleWhileRespawning.slice;
    s1.player.invincible = 0;
    deliverDamage(s1, "missile", s1.player.health);
    stepUntil(eagleWhileRespawning, dt, () => s1.player.active === false, 30);
    assert.ok(s1.wave.respawnTimer !== null);
    const eagle1 = [...s1.stage.walls.values()].find((wall) => wall.element === "eagle");
    fireShot(s1, { x: eagle1.x, y: eagle1.y - 0.3, direction: "down", faction: "enemy", damage: 1 });
    const eagleEvents = stepUntil(eagleWhileRespawning, dt, () => s1.outcome !== null, 30);
    assert.equal(eagleEvents.filter((event) => event.type === "game-over").length, 1);
    assert.equal(eagleEvents.find((event) => event.type === "game-over").cause, "eagle");
    assert.equal(s1.wave.respawnTimer, null);
    assert.equal(s1.lives, STAKES.startLives - 1);
    assert.equal(eagleWhileRespawning.state.screen, SCREENS.gameOver);
    assert.equal(eagleWhileRespawning.state.gameOverMessage, LABELS.eagleDestroyed);
    assert.deepEqual(stepFor(eagleWhileRespawning, 3.0, dt), []);

    const eagleThenMissile = startQuietCampaign();
    const s2 = eagleThenMissile.slice;
    s2.lives = 1;
    s2.player.invincible = 0;
    const eagle2 = [...s2.stage.walls.values()].find((wall) => wall.element === "eagle");
    fireShot(s2, { x: eagle2.x, y: eagle2.y - 0.1, direction: "down", faction: "enemy", damage: 1 });
    launchHomingMissile(s2, {
      position: { x: s2.player.x, y: s2.player.y, altitude: 0.5 },
      target: s2.player,
      damage: s2.player.health,
    });
    const combined1 = eagleThenMissile.step({}, dt);
    assert.equal(combined1.filter((event) => event.type === "game-over").length, 1);
    assert.equal(s2.outcome, "game-over");
    assert.equal(eagleThenMissile.state.screen, SCREENS.gameOver);
    assert.deepEqual(stepFor(eagleThenMissile, 1.0, dt), []);

    const lastLifeThenEagle = startQuietCampaign();
    const s3 = lastLifeThenEagle.slice;
    s3.lives = 1;
    s3.player.invincible = 0;
    const eagle3 = [...s3.stage.walls.values()].find((wall) => wall.element === "eagle");
    fireShot(s3, {
      x: s3.player.x,
      y: s3.player.y - 0.9,
      direction: "down",
      faction: "enemy",
      damage: s3.player.health,
    });
    fireShot(s3, { x: eagle3.x, y: eagle3.y - 0.1, direction: "down", faction: "enemy", damage: 1 });
    const combined2 = lastLifeThenEagle.step({}, dt);
    assert.equal(combined2.filter((event) => event.type === "game-over").length, 1);
    assert.equal(s3.outcome, "game-over");
    assert.equal(lastLifeThenEagle.state.screen, SCREENS.gameOver);
    assert.deepEqual(stepFor(lastLifeThenEagle, 1.0, dt), []);
  }
});
