import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GRID } from "./stage-layouts.mjs";
import {
  BOMBER_CONFIG,
  BOMB_CONFIG,
  GODOT_FALLBACK_BOUNDS,
  createBomberPass,
  explosionVisualState,
  isBomberPassComplete,
  isInMap,
  isOutsideMapExtended,
  normalizeMapBounds,
  selectEntryPose,
  stepBomberPass,
} from "./bomber-pass.mjs";

function approx(actual, expected, tolerance = 1e-6, label = "") {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label ? `${label}: ` : ""}expected ${expected} +/- ${tolerance}, got ${actual}`,
  );
}

describe("bomber pass bounds and entry poses", () => {
  it("normalizes stage GRID.bounds, camelCase and Godot snake_case bounds", () => {
    assert.deepEqual(normalizeMapBounds(GRID.bounds), {
      minX: -13,
      maxX: 13,
      minZ: -13,
      maxZ: 13,
    });
    assert.deepEqual(normalizeMapBounds({ min_x: -20, max_x: 20, min_z: -20, max_z: 20 }), GODOT_FALLBACK_BOUNDS);
    assert.deepEqual(normalizeMapBounds({ minX: -5, maxX: 7, minZ: -4, maxZ: 8 }), {
      minX: -5,
      maxX: 7,
      minZ: -4,
      maxZ: 8,
    });
  });

  it("places entry pose 5 units outside each side at altitude 8 matching game_manager.gd", () => {
    const bounds = GRID.bounds;
    const cases = [
      { side: "left", lane: 0.5, pos: [-18, 8, 0], dir: [1, 0, 0], yaw: 0 },
      { side: "right", lane: 0.25, pos: [18, 8, -6.5], dir: [-1, 0, 0], yaw: Math.PI },
      { side: "top", lane: 0.75, pos: [6.5, 8, -18], dir: [0, 0, 1], yaw: -Math.PI / 2 },
      { side: "bottom", lane: 0.0, pos: [-13, 8, 18], dir: [0, 0, -1], yaw: Math.PI / 2 },
    ];
    for (const c of cases) {
      const pose = selectEntryPose(bounds, { side: c.side, laneFraction: c.lane });
      approx(pose.position.x, c.pos[0], 1e-9, `${c.side} x`);
      approx(pose.position.y, c.pos[1], 1e-9, `${c.side} y`);
      approx(pose.position.z, c.pos[2], 1e-9, `${c.side} z`);
      approx(pose.direction.x, c.dir[0], 1e-9, `${c.side} dx`);
      approx(pose.direction.y, c.dir[1], 1e-9, `${c.side} dy`);
      approx(pose.direction.z, c.dir[2], 1e-9, `${c.side} dz`);
      approx(pose.yaw, c.yaw, 1e-9, `${c.side} yaw`);
    }
  });

  it("normalizes custom startPosition and direction like bomber.initialize", () => {
    const pose = selectEntryPose(GRID.bounds, {
      startPosition: { x: -16, y: 8, z: -16 },
      direction: { x: 3, y: 0, z: 4 },
    });
    assert.equal(pose.side, "custom");
    approx(pose.direction.x, 0.6, 1e-9);
    approx(pose.direction.z, 0.8, 1e-9);
  });
});

describe("bomber trajectory, drops and despawn parity with bomber.gd", () => {
  it("flies at 15 u/s, starts dropping inside bounds at 0.2 s intervals and despawns 7 units past exit", () => {
    const dt = 1 / 60;
    const pass = createBomberPass({
      bounds: GRID.bounds,
      side: "left",
      laneFraction: 0.5,
      seed: 42,
    });
    assert.equal(pass.bomber.position.x, -18);
    assert.equal(pass.bomber.position.y, 8);
    assert.equal(pass.bomber.position.z, 0);
    assert.equal(isInMap(pass.bomber.position, pass.bounds), false);
    assert.equal(isOutsideMapExtended(pass.bomber.position, pass.bounds), false);

    const events = [];
    let guard = 0;
    while (!isBomberPassComplete(pass) && guard < 1000) {
      events.push(...stepBomberPass(pass, dt));
      guard += 1;
    }
    assert.equal(isBomberPassComplete(pass), true);

    const entered = events.find((e) => e.type === "bomber-entered-map");
    const exited = events.find((e) => e.type === "bomber-exited-map");
    const despawned = events.find((e) => e.type === "bomber-despawned");
    const drops = events.filter((e) => e.type === "bomb-dropped");
    const explosions = events.filter((e) => e.type === "bomb-exploded");
    const cleanups = events.filter((e) => e.type === "explosion-cleaned");

    assert.ok(entered);
    assert.ok(exited);
    assert.ok(despawned);

    approx(entered.at, 5 / 15, dt + 1e-6, "enter time");
    approx(entered.position.x, -13, 0.26, "enter x");
    approx(exited.at, (5 + 26) / 15, dt + 1e-6, "exit time");
    approx(despawned.at, (5 + 26 + 7) / 15, dt + 1e-6, "despawn time");
    assert.ok(despawned.position.x > 13 + BOMBER_CONFIG.extensionDistance);

    assert.equal(drops.length, 9);
    approx(drops[0].at, entered.at + dt, 1e-6, "first drop immediately on step after map entry");
    for (const drop of drops) {
      approx(drop.position.y, BOMBER_CONFIG.altitude + BOMBER_CONFIG.bombSpawnOffsetY, 1e-9, "drop y");
    }
    for (let i = 1; i < drops.length; i += 1) {
      approx(drops[i].at - drops[i - 1].at, BOMBER_CONFIG.bombInterval, dt + 1e-6, `drop cadence ${i}`);
      approx(drops[i].position.x - drops[i - 1].position.x, BOMBER_CONFIG.speed * BOMBER_CONFIG.bombInterval, 0.3, `drop spacing ${i}`);
    }

    assert.equal(explosions.length, drops.length);
    assert.equal(cleanups.length, drops.length);
    for (let i = 0; i < drops.length; i += 1) {
      const exp = explosions.find((e) => e.bombId === drops[i].bombId);
      const cln = cleanups.find((e) => e.bombId === drops[i].bombId);
      assert.ok(exp);
      assert.ok(cln);
      approx(exp.at - drops[i].at, BOMB_CONFIG.fallTime, dt + 1e-6, `fall duration bomb ${drops[i].bombId}`);
      approx(cln.at - exp.at, BOMB_CONFIG.cleanupDuration, dt + 1e-6, `cleanup duration bomb ${drops[i].bombId}`);
    }

    assert.equal(pass.bomber.active, false);
    assert.equal(pass.bombs.length, 0);
    assert.equal(pass.explosions.length, 0);
    assert.equal(pass.counters.bombsDropped, drops.length);
    assert.equal(pass.counters.bombsExploded, drops.length);
    assert.equal(pass.counters.explosionsCleaned, drops.length);
  });

  it("matches Godot -20..20 reference pass metrics from pickups-probe observation", () => {
    const dt = 1 / 60;
    const pass = createBomberPass({
      bounds: GODOT_FALLBACK_BOUNDS,
      side: "left",
      laneFraction: 0.7817,
      seed: 1001,
    });
    const events = [];
    while (!isBomberPassComplete(pass)) {
      events.push(...stepBomberPass(pass, dt));
    }
    const drops = events.filter((e) => e.type === "bomb-dropped");
    const despawned = events.find((e) => e.type === "bomber-despawned");

    approx(despawned.at, (5 + 40 + 7) / 15, dt + 1e-6, "godot -20..20 despawn time");
    assert.ok(drops.length >= 13 && drops.length <= 14, `expected 13-14 drops on 40u extent, got ${drops.length}`);
    assert.ok(
      pass.counters.peakFallingBombs >= 10 && pass.counters.peakFallingBombs <= 11,
      `expected 10-11 concurrent falling bombs, got ${pass.counters.peakFallingBombs}`,
    );
    assert.ok(
      pass.counters.peakActiveBombs >= 13 && pass.counters.peakActiveBombs <= 14,
      `expected 13-14 active bomb+explosion nodes, got ${pass.counters.peakActiveBombs}`,
    );
  });

  it("produces consistent trajectory, drops and despawn at 30 fps and 60 fps", () => {
    const runAt = (fps) => {
      const dt = 1 / fps;
      const pass = createBomberPass({
        bounds: GRID.bounds,
        side: "top",
        laneFraction: 0.5,
        seed: 77,
      });
      const events = [];
      while (!isBomberPassComplete(pass)) {
        events.push(...stepBomberPass(pass, dt));
      }
      return {
        pass,
        drops: events.filter((e) => e.type === "bomb-dropped"),
        despawned: events.find((e) => e.type === "bomber-despawned"),
      };
    };
    const r30 = runAt(30);
    const r60 = runAt(60);
    assert.equal(r30.drops.length, r60.drops.length);
    approx(r30.despawned.at, r60.despawned.at, 1 / 30 + 1e-6);
    approx(r30.pass.time, r60.pass.time, 1 / 30 + 1e-6);
  });
});

describe("bomb fall equations, blast damage and explosion visual envelope parity with bomb.gd", () => {
  it("reproduces exact vertical lerp, sinusoidal drift and Z spin over 2.0 s fall", () => {
    const pass = createBomberPass({
      bounds: { minX: -2, maxX: 2, minZ: -2, maxZ: 2 },
      startPosition: { x: 0, y: 8, z: 0 },
      direction: { x: 1, y: 0, z: 0 },
      rng: () => 0.5,
    });
    stepBomberPass(pass, 0.01);
    const dropEvents = stepBomberPass(pass, 0.01);
    assert.equal(dropEvents.filter((e) => e.type === "bomb-dropped").length, 1);

    const bomb = pass.bombs[0];
    const startX = bomb.startPosition.x;
    const startZ = bomb.startPosition.z;
    approx(bomb.targetPosition.x, startX, 1e-9);
    approx(bomb.targetPosition.z, startZ, 1e-9);
    approx(bomb.driftOffset.x, 0.6, 1e-9);
    approx(bomb.driftOffset.z, 0.6, 1e-9);
    approx(bomb.driftSpeed.x, 4.0, 1e-9);
    approx(bomb.driftSpeed.z, 4.0, 1e-9);

    stepBomberPass(pass, 0.5);
    const mid = pass.bombs.find((b) => b.id === bomb.id);
    approx(mid.position.y, 7.0 * (1 - 0.5 / 2.0), 1e-9, "height at t=0.5");
    approx(mid.position.x, startX + Math.sin(0.5 * 4.0) * 0.6, 1e-9, "drift x at t=0.5");
    approx(mid.position.z, startZ + Math.sin(0.5 * 4.0) * 0.6, 1e-9, "drift z at t=0.5");
    approx(mid.rotationZ, 1.0, 1e-9, "spin at t=0.5");

    let exploded = null;
    for (let i = 0; i < 150; i += 1) {
      const ev = stepBomberPass(pass, 0.01);
      const found = ev.find((e) => e.type === "bomb-exploded" && e.bombId === bomb.id);
      if (found) {
        exploded = found;
        break;
      }
    }
    assert.ok(exploded);
    approx(exploded.position.y, 0, 1e-9, "explosion ground y");
    approx(exploded.position.x, startX + Math.sin(2.0 * 4.0) * 0.6, 1e-6, "impact x");
    approx(exploded.position.z, startZ + Math.sin(2.0 * 4.0) * 0.6, 1e-6, "impact z");
  });

  it("damages both player and enemy targets within radius 3.0 by 2, respects invincibility and distance boundary", () => {
    const pass = createBomberPass({
      bounds: { minX: -1, maxX: 1, minZ: -1, maxZ: 1 },
      startPosition: { x: 0, y: 8, z: 0 },
      direction: { x: 1, y: 0, z: 0 },
      rng: () => 0.5,
    });
    stepBomberPass(pass, 0.01);
    stepBomberPass(pass, 0.01);
    const bomb = pass.bombs[0];
    const impactX = bomb.startPosition.x + Math.sin(2.0 * 4.0) * 0.6;
    const impactZ = bomb.startPosition.z + Math.sin(2.0 * 4.0) * 0.6;

    const callbackHits = [];
    const targets = [
      { id: "player-in", kind: "player", x: impactX + 1.0, z: impactZ, health: 3, alive: true },
      { id: "player-invincible", kind: "player", x: impactX, z: impactZ, health: 3, alive: true, invincible: true },
      { id: "enemy-edge", kind: "enemy", x: impactX + 3.0, z: impactZ, health: 2, alive: true },
      { id: "enemy-outside", kind: "enemy", x: impactX + 3.01, z: impactZ, health: 2, alive: true },
      {
        id: "boss-callback",
        kind: "boss",
        position: { x: impactX, y: 0, z: impactZ + 2.0 },
        health: 4,
        alive: true,
        takeDamage(amount, ctx) {
          callbackHits.push({ amount, bombId: ctx.bombId });
          this.health -= amount;
          if (this.health <= 0) this.alive = false;
        },
      },
      { id: "enemy-dead", kind: "enemy", x: impactX, z: impactZ, health: 0, alive: false },
    ];

    const events = [];
    for (let i = 0; i < 200; i += 1) {
      events.push(...stepBomberPass(pass, 0.01, targets));
      if (pass.counters.bombsExploded >= 1) {
        break;
      }
    }

    assert.equal(targets[0].health, 1);
    assert.equal(targets[0].alive, true);
    assert.equal(targets[1].health, 3);
    assert.equal(targets[2].health, 0);
    assert.equal(targets[2].alive, false);
    assert.equal(targets[3].health, 2);
    assert.equal(targets[3].alive, true);
    assert.equal(targets[4].health, 2);
    assert.equal(targets[4].alive, true);
    assert.equal(callbackHits.length, 1);
    assert.equal(callbackHits[0].amount, 2);

    const ignored = events.filter((e) => e.type === "target-damage-ignored");
    assert.equal(ignored.length, 1);
    assert.equal(ignored[0].targetId, "player-invincible");

    const damaged = events.filter((e) => e.type === "target-damaged");
    assert.deepEqual(
      damaged.map((e) => e.targetId),
      ["player-in", "enemy-edge", "boss-callback"],
    );
  });

  it("matches the bomb.gd explosion sphere and light tween envelope", () => {
    const t0 = explosionVisualState(0);
    approx(t0.radius, 0.1);
    approx(t0.emissionEnergy, 3.0);
    approx(t0.lightEnergy, 8.0);
    approx(t0.lightRange, 5.0);

    const t15 = explosionVisualState(0.15);
    approx(t15.radius, 1.55);
    approx(t15.emissionEnergy, 5.0);
    approx(t15.lightEnergy, 8.0);

    const t30 = explosionVisualState(0.3);
    approx(t30.radius, 3.0);
    approx(t30.emissionEnergy, 5.0);
    approx(t30.lightEnergy, 8.0);

    const t40 = explosionVisualState(0.4);
    approx(t40.radius, 1.55);
    approx(t40.emissionEnergy, 2.5);
    approx(t40.lightEnergy, 8.0 * (2 / 3), 1e-6);

    const t50 = explosionVisualState(0.5);
    approx(t50.radius, 0.1);
    approx(t50.emissionEnergy, 0.0);
    approx(t50.lightEnergy, 8.0 * (1 / 3), 1e-6);

    const t60 = explosionVisualState(0.6);
    approx(t60.radius, 0.1);
    approx(t60.emissionEnergy, 0.0);
    approx(t60.lightEnergy, 0.0);
  });

  it("rejects invalid dt and malformed bounds", () => {
    const pass = createBomberPass({ bounds: GRID.bounds, side: "left", laneFraction: 0.5 });
    assert.throws(() => stepBomberPass(pass, 0));
    assert.throws(() => stepBomberPass(pass, -0.1));
    assert.throws(() => stepBomberPass(pass, Number.NaN));
    assert.throws(() => normalizeMapBounds(null));
    assert.throws(() => normalizeMapBounds({ minX: 10, maxX: 5, minZ: 0, maxZ: 10 }));
  });
});
