import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { createCampaign } from "../slice/campaign.mjs";
import { ACTIONS } from "../slice/screens.mjs";
import { createInput } from "./input.mjs";
import { createCameraFeedback } from "./camera-feedback.mjs";
import { createTankModel, tankKindPalette } from "./tank-models.mjs";
import {
  DUST_CAP,
  FEEL_EVENTS,
  FEEL_KEYS,
  FEEL_TIERS,
  FLASH_TIME,
  HEAVY_STOP,
  HIT_STOP_BUDGET,
  createFeel,
  feelForEvent,
  stopForEvent,
} from "./feel.mjs";

const FRAME = 1 / 60;
const SLICE_SOURCES = ["game-slice.mjs", "bomber-pass.mjs", "campaign.mjs", "encounters.mjs", "enemy-intent.mjs", "stakes.mjs"];

function emittedEventTypes() {
  const types = new Set();
  for (const file of SLICE_SOURCES) {
    const source = readFileSync(new URL(`../slice/${file}`, import.meta.url), "utf8");
    for (const match of source.matchAll(/type:\s*"([a-z0-9-]+)",\s*at\b/g)) types.add(match[1]);
  }
  return types;
}

function campaignAt(level, seed) {
  const campaign = createCampaign({ enemySeed: seed });
  campaign.action({ type: ACTIONS.selectLevel, level });
  return campaign;
}

function scriptedInput(step) {
  const dirs = ["up", "right", "down", "left", null];
  return { direction: dirs[Math.floor(step / 20) % dirs.length], fire: step % 9 === 0 };
}

function makeFeel(options = {}) {
  const scene = new Scene();
  const enemies = options.enemies ?? new Map();
  const feel = createFeel(scene, {
    groundTop: 0.4,
    enemies,
    player: options.player ?? (() => null),
    slice: options.slice ?? (() => null),
    isReducedMotion: options.isReducedMotion ?? (() => false),
  });
  return { scene, feel, enemies };
}

function placeTank(scene, kind, x, z) {
  const tank = createTankModel(kind);
  tank.root.position.set(x, 0.4, z);
  scene.add(tank.root);
  return tank;
}

function chassisEmissive(tank) {
  let found = null;
  tank.root.traverse((node) => {
    if (!found && node.name?.startsWith("Chassis_")) found = node.material.emissive;
  });
  return found;
}

test("the feel table names every event type the simulation emits, with an explicit none", () => {
  const emitted = emittedEventTypes();
  assert.ok(emitted.size > 40, `scanned ${emitted.size} event types`);
  for (const type of emitted) {
    assert.ok(Object.hasOwn(FEEL_EVENTS, type), `feel table has an entry for ${type}`);
  }
  for (const type of Object.keys(FEEL_EVENTS)) {
    assert.ok(emitted.has(type), `feel table entry ${type} is an emitted event type`);
  }
  for (const [type, entry] of Object.entries(FEEL_EVENTS)) {
    assert.ok(entry === null || typeof entry === "function" || Object.hasOwn(FEEL_KEYS, entry), `${type} maps to a known key or none`);
  }
  for (const tier of Object.values(FEEL_KEYS)) assert.ok(Object.hasOwn(FEEL_TIERS, tier));

  const campaign = campaignAt(1, 0x95);
  const seen = new Set();
  for (let i = 0; i < 1800; i += 1) {
    for (const event of campaign.step(scriptedInput(i), FRAME)) seen.add(event.type);
  }
  assert.ok(seen.size > 5);
  for (const type of seen) assert.ok(Object.hasOwn(FEEL_EVENTS, type), `played event ${type} is in the table`);
});

test("tiers resolve to the documented stops", () => {
  assert.equal(feelForEvent({ type: "shot-fired", source: "player" }).tier, "light");
  assert.equal(feelForEvent({ type: "brick-hit" }).tier, "light");
  assert.equal(feelForEvent({ type: "enemy-destroyed", enemy: "e" }).tier, "medium");
  assert.equal(feelForEvent({ type: "tank-hit", target: "player", damage: 1 }).tier, "medium");
  assert.equal(feelForEvent({ type: "wall-hit", element: "steel", source: "player" }).tier, "medium");
  assert.equal(feelForEvent({ type: "boss-phase-changed" }).tier, "heavy");
  assert.equal(feelForEvent({ type: "boss-destroyed" }).tier, "heavy");
  assert.equal(feelForEvent({ type: "wall-destroyed", element: "eagle" }).tier, "heavy");
  assert.equal(feelForEvent({ type: "bomb-exploded" }).tier, "heavy");
  assert.equal(feelForEvent({ type: "enemy-spawned" }).tier, "none");

  assert.equal(stopForEvent({ type: "shot-fired", source: "player" }), 0);
  assert.equal(stopForEvent({ type: "enemy-destroyed", enemy: "e" }), 0.045);
  for (const event of [
    { type: "boss-phase-changed" },
    { type: "boss-destroyed" },
    { type: "wall-destroyed", element: "eagle" },
    { type: "bomb-exploded" },
  ]) {
    const stop = stopForEvent(event);
    assert.ok(stop >= 0.09 && stop <= 0.12, `${event.type} stops ${stop}`);
  }
  for (const stop of Object.values(HEAVY_STOP)) assert.ok(stop >= 0.09 && stop <= 0.12);
});

test("an enemy kill freezes the simulation for three 60 fps frames while the flash continues", () => {
  const { scene, feel, enemies } = makeFeel();
  const victim = placeTank(scene, "basic", 3, 3);
  enemies.set("enemy-1", victim);
  let steps = 0;
  const advance = () => {
    steps += 1;
    return steps === 1 ? [{ type: "enemy-destroyed", enemy: "enemy-1", x: 3, y: 3 }] : [];
  };
  assert.notEqual(feel.step(FRAME, advance), null);
  assert.equal(enemies.has("enemy-1"), false);
  assert.equal(feel.snapshot().held, 1);
  assert.equal(chassisEmissive(victim), 0xffffff);

  const frames = [];
  for (let i = 0; i < 6; i += 1) {
    frames.push(feel.step(FRAME, advance) === null ? "frozen" : "stepped");
  }
  assert.deepEqual(frames, ["frozen", "frozen", "frozen", "stepped", "stepped", "stepped"]);
  assert.equal(steps, 4);
  assert.equal(feel.snapshot().stoppedFrames, 3);
  assert.equal(feel.snapshot().held, 0);
  assert.equal(victim.root.parent, null);
});

test("a held kill flashes for at least the flash time even without a stop", () => {
  const { scene, feel, enemies } = makeFeel({ isReducedMotion: () => true });
  const victim = placeTank(scene, "basic", 0, 0);
  enemies.set("enemy-2", victim);
  feel.step(FRAME, () => [{ type: "enemy-destroyed", enemy: "enemy-2" }]);
  assert.equal(feel.snapshot().held, 1);
  for (let t = FRAME; t < FLASH_TIME - 1e-9; t += FRAME) feel.step(FRAME, () => []);
  assert.equal(feel.snapshot().held, 1);
  feel.step(FRAME, () => []);
  assert.equal(feel.snapshot().held, 0);
});

test("a replay with hit-stop on gives the same event log as with it off", () => {
  const steps = 900;
  const plain = campaignAt(2, 0x5eed95);
  const expected = [];
  for (let i = 0; i < steps; i += 1) expected.push(plain.step(scriptedInput(i), FRAME));

  const gated = campaignAt(2, 0x5eed95);
  const { feel } = makeFeel({ slice: () => gated.slice });
  const actual = [];
  let frames = 0;
  while (actual.length < steps && frames < steps * 4) {
    frames += 1;
    feel.step(FRAME, () => {
      const events = gated.step(scriptedInput(actual.length), FRAME);
      actual.push(events);
      return events;
    });
  }
  assert.deepEqual(actual, expected);
  assert.ok(feel.snapshot().stoppedFrames > 0, "the run actually stopped");
  assert.equal(frames, steps + feel.snapshot().stoppedFrames);
});

test("a fire press made during a stop produces a shot on the next step", () => {
  const campaign = campaignAt(1, 0x77);
  const input = createInput();
  const { feel } = makeFeel({ slice: () => campaign.slice });
  for (let i = 0; i < 90; i += 1) feel.step(FRAME, () => campaign.step(input.action(), FRAME));
  const cooledShots = campaign.slice.shots.length;
  assert.equal(cooledShots, 0);
  feel.step(FRAME, () => [{ type: "enemy-destroyed", enemy: "absent" }]);
  assert.equal(feel.snapshot().stopping, true);

  input.fire();
  assert.equal(feel.step(FRAME, () => campaign.step(input.action(), FRAME)), null);
  assert.equal(input.state().queued, 1, "the press waits in the input queue");
  assert.equal(campaign.slice.shots.length, 0);

  let events = null;
  while (events === null) events = feel.step(FRAME, () => campaign.step(input.action(), FRAME));
  assert.ok(events.some((event) => event.type === "shot-fired" && event.source === "player"));
  assert.equal(input.state().queued, 0);
});

test("reduced motion keeps the flash and drops the stop, shake and kicks", () => {
  const { scene, feel, enemies } = makeFeel({ isReducedMotion: () => true });
  const target = placeTank(scene, "basic", 2, 0);
  enemies.set("enemy-4", target);
  const events = [
    { type: "shot-fired", source: "player", direction: "right", x: 0, y: 0 },
    { type: "tank-hit", target: "enemy-4", x: 1.5, y: 0, damage: 1, blocked: false, destroyed: false },
    { type: "boss-destroyed", enemy: "boss" },
  ];
  assert.notEqual(feel.step(FRAME, () => events), null);
  assert.equal(chassisEmissive(target), 0xffffff, "flash stays");
  assert.equal(target.model.rotation.x, 0);
  assert.equal(target.model.rotation.z, 0);
  const snap = feel.snapshot();
  assert.equal(snap.stopping, false);
  assert.equal(snap.stops, 0);
  assert.equal(snap.kicks, 0);
  assert.ok(snap.flashes >= 1);
  assert.notEqual(feel.step(FRAME, () => []), null);

  const camera = createCameraFeedback({ isReducedMotion: () => true });
  assert.equal(camera.triggerEvents(events), false);
  assert.deepEqual(camera.offset(), { x: 0, y: 0, z: 0 });
  assert.equal(camera.snapshot().kicks, 0);
});

test("with motion allowed a hit flashes and rocks the hull, and firing rocks the shooter", () => {
  const { scene, feel, enemies } = makeFeel();
  const shooter = placeTank(scene, "player", 0, 0);
  const target = placeTank(scene, "basic", 4, 0);
  enemies.set("enemy-5", target);
  const { feel: shooterFeel } = makeFeel({ player: () => shooter });
  shooterFeel.step(FRAME, () => [{ type: "shot-fired", source: "player", direction: "right" }]);
  assert.ok(shooter.model.rotation.x !== 0 || shooter.model.rotation.z !== 0);
  feel.step(FRAME, () => [{ type: "tank-hit", target: "enemy-5", x: 3.2, y: 0, damage: 1, blocked: false, destroyed: false }]);
  assert.equal(chassisEmissive(target), 0xffffff);
  assert.ok(target.model.rotation.x !== 0 || target.model.rotation.z !== 0);
  for (let i = 0; i < 30; i += 1) target.update(FRAME);
  assert.equal(chassisEmissive(target), tankKindPalette("basic").hull);
  assert.equal(target.model.rotation.z, 0);
});

test("ten kills in two seconds never stop the simulation for more than 150 ms in any second", () => {
  const { feel } = makeFeel();
  let kills = 0;
  const stoppedAt = [];
  let clock = 0;
  for (let frame = 0; frame < 240; frame += 1) {
    clock += FRAME;
    const result = feel.step(FRAME, () => {
      if (kills >= 10 || clock > 2) return [];
      kills += 1;
      return [{ type: "enemy-destroyed", enemy: `e${kills}` }, { type: "boss-destroyed", enemy: `e${kills}` }];
    });
    if (result === null) stoppedAt.push(clock);
  }
  assert.equal(kills, 10);
  assert.ok(stoppedAt.length > 0);
  for (const end of stoppedAt) {
    const inWindow = stoppedAt.filter((t) => t > end - 1 + 1e-9 && t <= end + 1e-9).length * FRAME;
    assert.ok(inWindow <= HIT_STOP_BUDGET.max + 1e-9, `window ending ${end.toFixed(3)} stopped ${inWindow.toFixed(3)} s`);
  }
  assert.ok(feel.snapshot().budgetCut > 0);
});

test("a stop never starts or runs while nothing steps, and bind clears it", () => {
  const { feel } = makeFeel();
  feel.step(FRAME, () => [{ type: "boss-destroyed", enemy: "b" }]);
  assert.equal(feel.snapshot().stopping, true);
  assert.equal(feel.step(0, () => assert.fail("no step on a zero frame")), null);
  feel.bind(null);
  assert.equal(feel.snapshot().stopping, false);
  assert.notEqual(feel.step(FRAME, () => []), null);
});

test("tread dust stays inside its pool and the scene mesh count is steady over a 30 s drive", () => {
  const slice = {
    player: { x: 0, y: 0, direction: "up", active: true },
    enemies: [
      { id: "enemy-a", x: 5, y: 5, direction: { x: 1, y: 0 }, alive: true },
      { id: "enemy-b", x: -5, y: 5, direction: { x: 0, y: 1 }, alive: true },
    ],
  };
  const { scene, feel } = makeFeel({ slice: () => slice });
  feel.bind({ palette: { ground: { r: 0.6, g: 0.53, b: 0.42 } } });
  const baseline = scene.children.length;
  const dirs = ["up", "right", "down", "left"];
  let peakLive = 0;
  for (let frame = 0; frame < 30 * 60; frame += 1) {
    const phase = Math.floor(frame / 30) % 3;
    feel.step(FRAME, () => {
      if (phase !== 2) {
        const d = dirs[Math.floor(frame / 90) % 4];
        slice.player.direction = d;
        slice.player.x += (d === "right" ? 1 : d === "left" ? -1 : 0) * 0.05;
        slice.player.y += (d === "down" ? 1 : d === "up" ? -1 : 0) * 0.05;
        for (const enemy of slice.enemies) {
          if (frame % 45 === 0) enemy.direction = { x: enemy.direction.y, y: -enemy.direction.x };
          enemy.x += enemy.direction.x * 0.04;
          enemy.y += enemy.direction.y * 0.04;
        }
      }
      return [];
    });
    const snap = feel.snapshot();
    assert.ok(snap.dust.live <= DUST_CAP);
    assert.equal(snap.dust.pool, DUST_CAP);
    assert.equal(scene.children.length, baseline, `mesh count steady at frame ${frame}`);
    for (const mesh of scene.children) {
      if (mesh.name.startsWith("fx:feel:dust:")) assert.ok(mesh.material.opacity > 0, "puff opacity never reaches 0");
    }
    if (snap.dust.live > peakLive) peakLive = snap.dust.live;
  }
  assert.ok(feel.snapshot().puffs > DUST_CAP, "the pool recycled");
  assert.ok(peakLive > 0);
  assert.notEqual(feel.snapshot().tint, 0xb0a48c, "tinted from the ground palette");
  feel.bind(null);
  for (const mesh of scene.children) {
    if (mesh.name.startsWith("fx:feel:dust:")) {
      assert.equal(mesh.visible, false);
      assert.ok(mesh.material.opacity > 0, "bind hides puffs without zeroing opacity");
    }
  }
});

test("starting, turning and braking each raise dust behind the tank; cruising does not", () => {
  const slice = { player: { x: 0, y: 0, direction: "up", active: true }, enemies: [] };
  const { feel } = makeFeel({ slice: () => slice });
  feel.step(FRAME, () => []);
  for (let i = 0; i < 20; i += 1) feel.step(FRAME, () => []);
  assert.equal(feel.snapshot().puffs, 0, "standing still raises none");
  feel.step(FRAME, () => {
    slice.player.y -= 0.05;
    return [];
  });
  assert.equal(feel.snapshot().puffs, 2, "start");
  for (let i = 0; i < 30; i += 1) {
    feel.step(FRAME, () => {
      slice.player.y -= 0.05;
      return [];
    });
  }
  assert.equal(feel.snapshot().puffs, 2, "cruising raises none");
  feel.step(FRAME, () => {
    slice.player.direction = "right";
    slice.player.x += 0.05;
    return [];
  });
  assert.equal(feel.snapshot().puffs, 4, "turn");
  for (let i = 0; i < 20; i += 1) {
    feel.step(FRAME, () => {
      slice.player.x += 0.05;
      return [];
    });
  }
  feel.step(FRAME, () => []);
  assert.equal(feel.snapshot().puffs, 6, "brake");
});
