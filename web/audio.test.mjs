import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  CUE_BUS_GAIN,
  ENGINE_IDLE_HZ,
  ENGINE_MOVE_GAIN,
  ENGINE_TOP_HZ,
  EVENT_CUES,
  SILENT_EVENT_TYPES,
  TOTAL_VOICE_CAP,
  createAudio,
  cueForEvent,
  ducksBgm,
} from "./audio.mjs";
import { createOfflineAudioContext, peakDbfs, spectralCentroid } from "./audio-offline.mjs";
import { BGM_VOLUME } from "./bgm.mjs";
import { COMBAT_FX_EVENT_TYPES } from "./combat-fx.mjs";
import { PICKUP_FX_EVENT_TYPES } from "./pickup-fx.mjs";
import { CAMERA_FEEDBACK_EVENT_TYPES, impactStrengthForEvent } from "./camera-feedback.mjs";
import { BONUS_TYPES, createSlice, spawnEnemy, stepSlice } from "../slice/game-slice.mjs";
import { STAGES, cellCenter } from "../slice/stage-layouts.mjs";

class FakeParam {
  constructor(value = 0) {
    this.value = value;
    this.calls = [];
  }

  setValueAtTime(value, at) {
    this.calls.push(["set", value, at]);
    this.value = value;
  }

  exponentialRampToValueAtTime(value, at) {
    this.calls.push(["exp", value, at]);
    this.value = value;
  }

  setTargetAtTime(value, at, constant) {
    this.calls.push(["target", value, at, constant]);
    this.value = value;
  }

  cancelScheduledValues(at) {
    this.calls.push(["cancel", at]);
  }
}

class FakeNode {
  constructor() {
    this.connections = [];
  }

  connect(node) {
    this.connections.push(node);
    return node;
  }

  disconnect() {}
}

class FakeSource extends FakeNode {
  constructor() {
    super();
    this.started = null;
    this.stopped = null;
    this.onended = null;
    this.playbackRate = new FakeParam(1);
    this.buffer = null;
  }

  start(when, offset) {
    this.started = { when, offset };
  }

  stop(when) {
    this.stopped = when ?? 0;
  }
}

class FakeOscillator extends FakeSource {
  constructor() {
    super();
    this.type = "";
    this.frequency = new FakeParam(0);
  }
}

class FakeBufferSource extends FakeSource {}

class FakeGain extends FakeNode {
  constructor() {
    super();
    this.gain = new FakeParam(0);
  }
}

class FakeBiquad extends FakeNode {
  constructor() {
    super();
    this.type = "";
    this.frequency = new FakeParam(0);
    this.Q = new FakeParam(0);
  }
}

class FakeDynamicsCompressor extends FakeNode {
  constructor() {
    super();
    this.threshold = new FakeParam(0);
    this.knee = new FakeParam(0);
    this.ratio = new FakeParam(0);
    this.attack = new FakeParam(0);
    this.release = new FakeParam(0);
  }
}

class FakeAudioContext {
  static instances = [];

  constructor() {
    this.state = "suspended";
    this.currentTime = 0;
    this.sampleRate = 8000;
    this.destination = new FakeNode();
    this.sources = [];
    FakeAudioContext.instances.push(this);
  }

  createOscillator() {
    const node = new FakeOscillator();
    this.sources.push(node);
    return node;
  }

  createBufferSource() {
    const node = new FakeBufferSource();
    this.sources.push(node);
    return node;
  }

  createGain() {
    return new FakeGain();
  }

  createBiquadFilter() {
    return new FakeBiquad();
  }

  createDynamicsCompressor() {
    return new FakeDynamicsCompressor();
  }

  createBuffer(channels, length) {
    return { getChannelData: () => new Float32Array(length) };
  }

  resume() {
    this.state = "running";
    return Promise.resolve();
  }

  suspend() {
    this.state = "suspended";
    return Promise.resolve();
  }
}

function makeAudio() {
  FakeAudioContext.instances = [];
  return createAudio({ AudioContext: FakeAudioContext });
}

function liveContext() {
  return FakeAudioContext.instances.at(-1);
}

class StuckAudioContext extends FakeAudioContext {
  constructor() {
    super();
    this.resumeCalls = 0;
    this.onstatechange = null;
  }

  resume() {
    this.resumeCalls += 1;
    return Promise.resolve();
  }

  release() {
    this.state = "running";
    this.onstatechange?.();
  }
}

const NON_EVENT_TYPE_LITERALS = new Set([
  "mulberry32",
  "enemy-explosion",
  "missile-explosion",
  "freeze-enemies",
  "rapid-fire",
  "extra-life",
  "eagle-shield",
]);

const WEB_SYNTHETIC_EVENT_TYPES = new Set(["stage-started", "ui-click", "ui-confirm", "reload-ready"]);

function emittedGameplayEventTypes() {
  const emitted = new Set();
  for (const dir of ["../slice/", "../slice/ai/"]) {
    const sliceDir = fileURLToPath(new URL(dir, import.meta.url));
    for (const file of readdirSync(sliceDir)) {
      if (!file.endsWith(".mjs") || file.endsWith(".test.mjs")) continue;
      for (const match of readFileSync(new URL(`${dir}${file}`, import.meta.url), "utf8").matchAll(/type:\s*"([a-z][a-z0-9-]*)"/g)) {
        if (!NON_EVENT_TYPE_LITERALS.has(match[1])) emitted.add(match[1]);
      }
    }
  }
  return emitted;
}

const VISUAL_EVENT_SAMPLES = Object.freeze({
  "shot-fired": { type: "shot-fired", source: "player" },
  "enemy-shot-fired": { type: "enemy-shot-fired", special: null },
  "shot-expired": { type: "shot-expired" },
  "brick-hit": { type: "brick-hit" },
  "wall-hit": { type: "wall-hit", element: "brick", destroyed: false },
  "wall-destroyed": { type: "wall-destroyed", element: "brick" },
  "tank-hit": { type: "tank-hit", target: { variant: "basic" } },
  "shots-collided": { type: "shots-collided" },
  "tank-destroyed": { type: "tank-destroyed", target: { variant: "basic" } },
  "enemy-destroyed": { type: "enemy-destroyed", variant: "basic" },
  "player-destroyed": { type: "player-destroyed" },
  "boss-destroyed": { type: "boss-destroyed" },
  "bonus-collected": { type: "bonus-collected", bonusType: "extra-life" },
  "bomb-exploded": { type: "bomb-exploded" },
  "missile-impact": { type: "missile-impact" },
  "missile-wall-impact": { type: "missile-wall-impact" },
  "missile-ground-impact": { type: "missile-ground-impact" },
});


function rmsBetween(samples, from, to, sampleRate = 44100) {
  const start = Math.max(0, Math.floor(from * sampleRate));
  const end = Math.min(samples.length, Math.floor(to * sampleRate));
  let total = 0;
  for (let i = start; i < end; i += 1) total += samples[i] * samples[i];
  return end > start ? Math.sqrt(total / (end - start)) : 0;
}

async function renderEvents(events, options = {}) {
  const context = createOfflineAudioContext({
    sampleRate: options.sampleRate ?? 44100,
    seconds: options.seconds ?? 0.9,
  });
  const audio = createAudio({ context, engine: false, random: options.random });
  audio.unlock();
  audio.playEvents(events);
  return { audio, context, buffer: await context.startRendering() };
}

async function renderPlaced(events, placement, options = {}) {
  const context = createOfflineAudioContext({
    sampleRate: options.sampleRate ?? 44100,
    seconds: options.seconds ?? 0.9,
  });
  const audio = createAudio({ context, engine: false, random: options.random });
  audio.unlock();
  audio.playEvents(events, () => placement);
  return { audio, context, buffer: await context.startRendering() };
}

test("unlock creates a running context and playEvents stays silent before it", () => {
  const audio = makeAudio();
  audio.playEvents([{ type: "shot-fired" }]);
  assert.equal(audio.snapshot().voices, 0);
  assert.equal(audio.snapshot().contextState, "none");
  assert.equal(audio.unlock(), true);
  assert.equal(audio.snapshot().contextState, "running");
  assert.equal(audio.snapshot().gestureSeen, true);
});

test("every visual-effect simulation event resolves to a cue that builds a voice", () => {
  const types = new Set([
    ...COMBAT_FX_EVENT_TYPES,
    ...PICKUP_FX_EVENT_TYPES,
    ...CAMERA_FEEDBACK_EVENT_TYPES,
  ]);
  for (const type of types) {
    const sample = VISUAL_EVENT_SAMPLES[type] ?? { type };
    assert.ok(EVENT_CUES[type], `event ${type} has a table entry`);
    const cue = cueForEvent(sample);
    assert.equal(typeof cue, "string", `event ${type} resolves a cue`);
    const audio = makeAudio();
    audio.unlock();
    audio.playEvents([sample]);
    assert.equal(audio.snapshot().voices, 1, `cue ${cue} for ${type} built a voice`);
  }
});

test("camera feedback event list matches the event strength function", () => {
  const samples = {
    "wall-hit": { type: "wall-hit", element: "steel", source: "player" },
    "wall-destroyed": { type: "wall-destroyed", element: "eagle" },
    "tank-hit": { type: "tank-hit", target: "player", damage: 2, blocked: false },
    "bomb-exploded": { type: "bomb-exploded" },
    "player-destroyed": { type: "player-destroyed" },
    "missile-impact": { type: "missile-impact" },
    "missile-wall-impact": { type: "missile-wall-impact" },
    "missile-ground-impact": { type: "missile-ground-impact" },
  };
  for (const type of CAMERA_FEEDBACK_EVENT_TYPES) {
    assert.ok(samples[type], `sample for ${type}`);
    assert.ok(impactStrengthForEvent(samples[type]) > 0, `${type} shakes the camera`);
  }
});

test("field variants choose their own cue", () => {
  assert.equal(cueForEvent({ type: "shot-fired" }), "player-shot");
  assert.equal(cueForEvent({ type: "shot-fired", heavy: true }), "heavy-shot");
  assert.equal(cueForEvent({ type: "shot-fired", source: "player" }), "player-shot");
  assert.equal(cueForEvent({ type: "shot-fired", source: "enemy" }), "enemy-shot");
  assert.equal(cueForEvent({ type: "shot-fired", source: "neutral" }), "enemy-shot");
  assert.equal(cueForEvent({ type: "wall-hit", element: "brick" }), "brick-hit");
  assert.equal(cueForEvent({ type: "wall-hit", element: "brick", destroyed: true }), "brick-break");
  assert.equal(cueForEvent({ type: "wall-hit", element: "steel" }), "steel-ping");
  assert.equal(cueForEvent({ type: "wall-hit", element: "steel", destroyed: true }), "steel-break");
  assert.equal(cueForEvent({ type: "enemy-shot-fired", special: "rail" }), "rail-crack");
  assert.equal(cueForEvent({ type: "special-windup-started", kind: "rail" }), "rail-charge");
  assert.equal(cueForEvent({ type: "special-windup-started", kind: "mortar" }), "mortar-launch");
  assert.equal(cueForEvent({ type: "mortar-impact" }), "mortar-blast");
  assert.equal(cueForEvent({ type: "tank-destroyed", target: { variant: "boss" } }), "boss-destroy");
  assert.equal(cueForEvent({ type: "enemy-destroyed", variant: "boss" }), "boss-destroy");
});

test("pickups use one jingle per category and one for an extra life", () => {
  const cues = new Set();
  for (const bonusType of BONUS_TYPES) {
    const event = { type: "bonus-collected", bonusType };
    const cue = cueForEvent(event);
    assert.equal(typeof cue, "string");
    cues.add(cue);
  }
  assert.equal(cueForEvent({ type: "bonus-collected", bonusType: "invincibility" }), "pickup-defensive");
  assert.equal(cueForEvent({ type: "bonus-collected", bonusType: "freeze-enemies" }), "pickup-defensive");
  assert.equal(cueForEvent({ type: "bonus-collected", bonusType: "heavy-shell" }), "pickup-offensive");
  assert.equal(cueForEvent({ type: "bonus-collected", bonusType: "missile-strike" }), "pickup-ability");
  assert.equal(cueForEvent({ type: "bonus-collected", bonusType: "air-support" }), "pickup-ability");
  assert.equal(cueForEvent({ type: "bonus-collected", bonusType: "extra-life" }), "pickup-life");
  assert.equal(cueForEvent({ type: "bonus-collected", bonusType: "rapid-fire" }), "pickup-offensive");
  assert.equal(cues.size, 4);
  assert.equal(cueForEvent({ type: "bonus-collected", bonusType: "heavy-shell" }), "pickup-offensive");
});

test("housekeeping and non-event types produce no cue and no voices", () => {
  const audio = makeAudio();
  audio.unlock();
  audio.playEvents([
    { type: "missile-cleanup" },
    { type: "enemy-cleanup" },
    { type: "explosion-cleaned" },
    { type: "direction" },
    { type: "commit-error" },
  ]);
  assert.equal(audio.snapshot().voices, 0);
  assert.equal(cueForEvent({ type: "missile-cleanup" }), null);
  assert.equal(cueForEvent({ type: "enemy-cleanup" }), null);
  assert.equal(cueForEvent({ type: "explosion-cleaned" }), null);
  assert.equal(cueForEvent(null), null);
});

test("every gameplay event type emitted by the slice resolves to a cue and a voice", () => {
  for (const type of emittedGameplayEventTypes()) {
    if (SILENT_EVENT_TYPES.includes(type)) {
      assert.equal(cueForEvent({ type }), null, `${type} stays silent`);
      continue;
    }
    const cue = cueForEvent({ type });
    assert.equal(typeof cue, "string", `${type} resolves a cue`);
    const audio = makeAudio();
    audio.unlock();
    assert.deepEqual(audio.playEvents([{ type }]), [cue], `${type} builds voice ${cue}`);
  }
});

test("every mapped event type is emitted by the slice or the web shell", () => {
  const emitted = emittedGameplayEventTypes();
  for (const type of Object.keys(EVENT_CUES)) {
    assert.ok(emitted.has(type) || WEB_SYNTHETIC_EVENT_TYPES.has(type), `${type} is emitted`);
  }
  for (const type of SILENT_EVENT_TYPES) assert.equal(EVENT_CUES[type], undefined);
});

test("newly mapped gameplay events resolve to their cues", () => {
  assert.equal(cueForEvent({ type: "level-complete" }), "stage-clear");
  assert.equal(cueForEvent({ type: "game-over" }), "game-over");
  assert.equal(cueForEvent({ type: "stage-started" }), "stage-start");
  assert.equal(cueForEvent({ type: "ui-click" }), "ui-click");
  assert.equal(cueForEvent({ type: "ui-confirm" }), "ui-confirm");
  assert.equal(cueForEvent({ type: "ability-request-denied" }), "ui-denied");
  assert.equal(cueForEvent({ type: "player-respawned" }), "player-respawn");
  assert.equal(cueForEvent({ type: "enemy-spawned" }), "spawn");
  assert.equal(cueForEvent({ type: "enemy-spawn-blocked" }), "spawn-block");
  assert.equal(cueForEvent({ type: "eagle-ward-absorbed" }), "ward-absorb");
  assert.equal(cueForEvent({ type: "eagle-threatened" }), "threat");
  assert.equal(cueForEvent({ type: "bonus-spawned" }), "bonus-spawn");
  assert.equal(cueForEvent({ type: "bonus-expired" }), "bonus-fade");
  assert.equal(cueForEvent({ type: "bonus-effect-applied" }), "bonus-apply");
  assert.equal(cueForEvent({ type: "bonus-effect-expired" }), "bonus-fade");
  assert.equal(cueForEvent({ type: "chain-changed", cause: "kill" }), "chain-up");
  assert.equal(cueForEvent({ type: "chain-changed", cause: "timeout" }), "chain-drop");
  assert.equal(cueForEvent({ type: "chain-changed", cause: "hit" }), "chain-drop");
  assert.equal(cueForEvent({ type: "wall-kind-changed", kind: "steel" }), "fortify");
  assert.equal(cueForEvent({ type: "wall-kind-changed", kind: "brick" }), "fortify-off");
  assert.equal(cueForEvent({ type: "missile-strike-started" }), "launch");
  assert.equal(cueForEvent({ type: "missile-strike-complete" }), "ability-complete");
  assert.equal(cueForEvent({ type: "air-support-called" }), "launch");
  assert.equal(cueForEvent({ type: "air-support-complete" }), "ability-complete");
  assert.equal(cueForEvent({ type: "missile-warning-cancelled" }), "windup-cancel");
  assert.equal(cueForEvent({ type: "special-windup-cancelled" }), "windup-cancel");
  assert.equal(cueForEvent({ type: "missile-expired" }), "shell-pop");
  assert.equal(cueForEvent({ type: "missile-homing" }), "target-lock");
  assert.equal(cueForEvent({ type: "missile-target-lost" }), "target-lock");
  assert.equal(cueForEvent({ type: "bomb-dropped" }), "bomb-drop");
  assert.equal(cueForEvent({ type: "bomber-entered-map" }), "flyby");
  assert.equal(cueForEvent({ type: "bomber-exited-map" }), "flyby");
  assert.equal(cueForEvent({ type: "bomber-despawned" }), "flyby");
  assert.equal(cueForEvent({ type: "target-damage-ignored" }), "steel-ping");
  assert.equal(cueForEvent({ type: "target-damaged", destroyed: false }), "tank-clank");
  assert.equal(cueForEvent({ type: "target-damaged", destroyed: true }), "destroy");
  assert.equal(cueForEvent({ type: "duel-commitment-started" }), "duel-commit");
  assert.equal(cueForEvent({ type: "duel-weak-window-opened" }), "duel-open");
  assert.equal(cueForEvent({ type: "duel-weak-window-closed" }), "duel-close");
  assert.equal(cueForEvent({ type: "duel-phase-broken" }), "duel-break");
  assert.equal(cueForEvent({ type: "duel-finale-started" }), "duel-finale");
  assert.equal(cueForEvent({ type: "duel-escort-removed" }), "tank-destroy");
  assert.equal(cueForEvent({ type: "duel-entrance-completed" }), "duel-land");
  assert.equal(cueForEvent({ type: "boss-phase-changed" }), "duel-phase");
});

test("the arena audio pass maps the new event kinds to their own cues", () => {
  assert.equal(cueForEvent({ type: "barrel-glint" }), "turret-servo");
  assert.equal(cueForEvent({ type: "reload-ready" }), "reload-click");
  assert.equal(cueForEvent({ type: "shell-ricochet" }), "ricochet-ping");
  assert.equal(cueForEvent({ type: "style-kill" }), "style-sting");
  assert.equal(cueForEvent({ type: "chunk-cracked" }), "masonry-crack");
  assert.equal(cueForEvent({ type: "chunk-collapsed" }), "masonry-collapse");
  assert.equal(cueForEvent({ type: "chunk-cleared" }), "masonry-collapse");
  assert.equal(cueForEvent({ type: "prop-triggered", kind: "barrel", state: "spent", blast: 3 }), "barrel-blast");
  assert.equal(cueForEvent({ type: "prop-triggered", kind: "ammo-dump", state: "spent", blast: 5 }), "dump-blast");
  assert.equal(cueForEvent({ type: "prop-triggered", kind: "ammo-dump", state: "damaged" }), "tank-clank");
  assert.equal(cueForEvent({ type: "prop-triggered", kind: "topple", state: "creaking" }), "topple-creak");
  assert.equal(cueForEvent({ type: "prop-settled", kind: "topple", state: "fallen" }), "topple-crash");
  assert.equal(cueForEvent({ type: "prop-triggered", kind: "collapse", state: "warning" }), "topple-creak");
  assert.equal(cueForEvent({ type: "prop-settled", kind: "collapse", state: "fallen" }), "topple-crash");
  assert.equal(cueForEvent({ type: "prop-triggered", kind: "tide", state: "ebbing" }), "tide-bell");
  assert.equal(cueForEvent({ type: "prop-triggered", kind: "tide", state: "flooding" }), "tide-bell");
  assert.equal(cueForEvent({ type: "prop-settled", kind: "tide", state: "low" }), "gate");
  assert.equal(cueForEvent({ type: "prop-triggered", kind: "barrier", state: "open" }), "gate");
  assert.equal(cueForEvent({ type: "prop-settled", kind: "barrier", state: "closed" }), "gate");
  assert.equal(cueForEvent({ type: "prop-triggered", kind: "bridge", state: "destroyed" }), "bridge-break");
  assert.equal(cueForEvent({ type: "prop-settled", kind: "bridge", state: "raised" }), "tide-bell");
  assert.equal(cueForEvent({ type: "prop-settled", kind: "bridge", state: "lowered" }), "gate");
  assert.equal(cueForEvent({ type: "prop-triggered", kind: "pipeline", state: "burning" }), "pour-hiss");
  assert.equal(cueForEvent({ type: "fire-started", section: 2 }), "pour-hiss");
  assert.equal(cueForEvent({ type: "fire-started" }), "fire-ignite");
  assert.equal(cueForEvent({ type: "storm-front", front: 0 }), "sandstorm");
  assert.equal(cueForEvent({ type: "supply-landed" }), "supply-drop");
  assert.equal(cueForEvent({ type: "upgrade-picked" }), "upgrade-picked");
  assert.equal(cueForEvent({ type: "mine-dropped" }), "mine-drop");
  assert.equal(cueForEvent({ type: "overdrive-started" }), "overdrive");
  assert.equal(cueForEvent({ type: "overdrive-ended" }), "overdrive-end");
  assert.equal(cueForEvent({ type: "beat-started" }), "warning");
  assert.equal(cueForEvent({ type: "enemy-stalled" }), null);
});

test("repeats inside one batch dedupe to one voice per cue", () => {
  const audio = makeAudio();
  audio.unlock();
  audio.playEvents([
    { type: "shot-fired" },
    { type: "shot-fired" },
    { type: "enemy-shot-fired" },
    { type: "missile-launched" },
    { type: "brick-hit" },
    { type: "brick-removed" },
    { type: "wall-destroyed", element: "brick" },
    { type: "tank-destroyed", target: { variant: "basic" } },
    { type: "enemy-destroyed", variant: "basic" },
    { type: "boss-destroyed" },
    { type: "bomb-exploded" },
    { type: "bonus-collected", bonusType: "extra-life" },
  ]);
  assert.equal(audio.snapshot().voices, 8);
  assert.equal(TOTAL_VOICE_CAP, 8);
});

test("the mixer never exceeds eight voices and keeps the loudest event", () => {
  const audio = makeAudio();
  audio.unlock();
  const lowCues = [
    { type: "shot-fired" },
    { type: "enemy-shot-fired" },
    { type: "brick-hit" },
    { type: "wall-hit", element: "steel" },
    { type: "shots-collided" },
    { type: "shot-expired" },
    { type: "tank-hit" },
    { type: "wall-hit", element: "boundary" },
  ];
  for (let round = 0; round < 3; round += 1) {
    for (const event of lowCues) audio.playEvents([event]);
    assert.ok(audio.snapshot().voices <= TOTAL_VOICE_CAP);
  }
  const before = audio.snapshot().voices;
  audio.playEvents([{ type: "boss-destroyed" }]);
  const snapshot = audio.snapshot();
  assert.equal(snapshot.voices, before);
  assert.ok(snapshot.recent.includes("boss-destroy"));
  const played = audio.snapshot().played;
  audio.playEvents([{ type: "wall-hit", element: "boundary" }]);
  assert.equal(audio.snapshot().played, played);
});

test("the rail whine lasts its aim window and the mortar whistle falls with its flight", async () => {
  const rail = await renderEvents([{ type: "special-windup-started", kind: "rail", duration: 0.6 }], { seconds: 1.4 });
  const railSamples = rail.buffer.getChannelData(0);
  const railDuring = rmsBetween(railSamples, 0.1, 0.5);
  const railAfter = rmsBetween(railSamples, 0.75, 1.3);
  assert.ok(railDuring > 0.002, `rail whine audible (${railDuring})`);
  assert.ok(railAfter < railDuring * 0.1, `rail whine stops with the aim (${railAfter} vs ${railDuring})`);

  const mortar = await renderEvents([{ type: "special-windup-started", kind: "mortar", duration: 0.6 }], { seconds: 1.1 });
  const mortarSamples = mortar.buffer.getChannelData(0);
  const launch = rmsBetween(mortarSamples, 0.02, 0.2);
  const whistle = rmsBetween(mortarSamples, 0.35, 0.55);
  const silent = rmsBetween(mortarSamples, 0.7, 1.05);
  assert.ok(launch > whistle, `launch thunk leads the whistle (${launch} vs ${whistle})`);
  assert.ok(whistle > 0.001, `whistle audible (${whistle})`);
  assert.ok(silent < whistle * 0.1, `whistle stops at impact (${silent} vs ${whistle})`);
});

test("every trigger gets a small random pitch and gain change", async () => {
  const first = await renderEvents([{ type: "shot-fired" }], { seconds: 0.4 });
  const second = await renderEvents([{ type: "shot-fired" }], { seconds: 0.4 });
  const a = first.buffer.getChannelData(0);
  const b = second.buffer.getChannelData(0);
  let differences = 0;
  let peak = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) differences += 1;
    if (Math.abs(a[i]) > peak) peak = Math.abs(a[i]);
  }
  assert.ok(peak > 0.01, `shot renders audio (${peak})`);
  assert.ok(differences > 1000, `consecutive shots differ (${differences} samples)`);
});

test("brick and steel hits separate by at least a factor of two in spectral centroid", async () => {
  const brick = await renderEvents([{ type: "wall-hit", element: "brick" }], { seconds: 0.5 });
  const steel = await renderEvents([{ type: "wall-hit", element: "steel" }], { seconds: 0.5 });
  const brickSamples = brick.buffer.getChannelData(0);
  const steelSamples = steel.buffer.getChannelData(0);
  const brickCentroid = spectralCentroid(brickSamples, 44100);
  const steelCentroid = spectralCentroid(steelSamples, 44100);
  assert.ok(brickCentroid > 100, `brick centroid ${brickCentroid}`);
  assert.ok(steelCentroid > brickCentroid * 2, `steel ${steelCentroid} vs brick ${brickCentroid}`);
});

test("a rendered ten second four-enemy fight peaks at or below -1 dBFS and stays under eight voices", async () => {
  const slice = createSlice({ stage: STAGES[0], player: { direction: "up", invincible: 900 } });
  const spots = [
    [1, 1, "down"],
    [5, 1, "down"],
    [7, 1, "down"],
    [11, 1, "down"],
  ];
  for (const [column, row, direction] of spots) {
    const centre = cellCenter(column, row);
    spawnEnemy(slice, { variant: "basic", x: centre.x, y: centre.y, direction });
  }
  const context = createOfflineAudioContext({ sampleRate: 44100, seconds: 10.5 });
  const audio = createAudio({ context, engine: true });
  audio.unlock();
  const dt = 1 / 60;
  let frames = 0;
  while (slice.time < 10 && slice.outcome === null) {
    context.advanceTo(slice.time);
    audio.setEngine(frames % 120 < 60 ? 1 : 0);
    const events = stepSlice(slice, { direction: "up", fire: true }, dt);
    audio.playEvents(events);
    frames += 1;
    if (frames > 900) break;
  }
  const buffer = await context.startRendering();
  const samples = buffer.getChannelData(0);
  const peak = peakDbfs(samples);
  const snapshot = audio.snapshot();
  assert.ok(peak <= -1, `peak ${peak.toFixed(2)} dBFS`);
  assert.ok(snapshot.peakVoices <= TOTAL_VOICE_CAP, `peak voices ${snapshot.peakVoices}`);
  assert.ok(snapshot.played > 20, `played ${snapshot.played} cues`);
});

test("muting drops events without building voices", () => {
  const audio = makeAudio();
  audio.unlock();
  audio.setMuted(true);
  assert.equal(audio.muted, true);
  audio.playEvents([{ type: "shot-fired" }, { type: "bonus-collected", bonusType: "extra-life" }]);
  assert.equal(audio.snapshot().voices, 0);
  audio.setMuted(false);
  audio.playEvents([{ type: "shot-fired" }]);
  assert.equal(audio.snapshot().voices, 1);
  assert.ok(CUE_BUS_GAIN > BGM_VOLUME, `cue bus ${CUE_BUS_GAIN} sits above BGM ${BGM_VOLUME}`);
});

test("backgrounding suspends the context and drops events until visible again", () => {
  const audio = makeAudio();
  audio.unlock();
  const context = liveContext();
  audio.playEvents([{ type: "shot-fired" }]);
  assert.equal(audio.snapshot().voices, 1);
  audio.setBackgrounded(true);
  assert.equal(context.state, "suspended");
  audio.playEvents([{ type: "enemy-shot-fired" }]);
  assert.equal(audio.snapshot().voices, 1);
  audio.setBackgrounded(false);
  assert.equal(context.state, "running");
  audio.playEvents([{ type: "enemy-shot-fired" }]);
  assert.equal(audio.snapshot().voices, 2);
});

test("the player engine hum follows movement and stays quiet at rest", () => {
  const audio = makeAudio();
  audio.unlock();
  const idle = audio.snapshot().engine;
  assert.equal(idle.active, true);
  assert.equal(idle.frequency, ENGINE_IDLE_HZ);
  audio.setEngine(1);
  const moving = audio.snapshot().engine;
  assert.equal(moving.frequency, ENGINE_TOP_HZ);
  assert.equal(moving.gain, ENGINE_MOVE_GAIN);
  audio.setEngine(0.5);
  assert.ok(audio.snapshot().engine.frequency > ENGINE_IDLE_HZ);
  assert.ok(audio.snapshot().engine.frequency < ENGINE_TOP_HZ);
  audio.setEngine(Number.NaN);
  assert.equal(audio.snapshot().engine.level, 0);
});

test("voices detach when their sources end", () => {
  const audio = makeAudio();
  audio.unlock();
  audio.playEvents([{ type: "pickup-defensive" }]);
  audio.playEvents([{ type: "bonus-collected", bonusType: "invincibility" }]);
  assert.equal(audio.snapshot().voices, 1);
  for (const source of liveContext().sources) {
    if (source.buffer !== null) continue;
    if (source.started === null || source.started.when < 0.01) continue;
    source.onended?.();
  }
  assert.equal(audio.snapshot().voices, 0);
});

test("events queued while suspended replay after resume resolves", () => {
  FakeAudioContext.instances = [];
  const audio = createAudio({ AudioContext: StuckAudioContext });
  audio.unlock();
  const context = FakeAudioContext.instances.at(-1);
  assert.equal(context.state, "suspended");
  audio.playEvents([{ type: "shot-fired" }, { type: "boss-destroyed" }]);
  assert.equal(audio.snapshot().voices, 0);
  assert.equal(audio.snapshot().pending, 2);
  context.release();
  assert.equal(audio.snapshot().voices, 2);
  assert.equal(audio.snapshot().pending, 0);
});

test("an interrupted context resumes on the next unlock and replays queued cues", () => {
  const audio = makeAudio();
  audio.unlock();
  const context = liveContext();
  context.state = "interrupted";
  audio.playEvents([{ type: "shot-fired" }]);
  assert.equal(audio.snapshot().voices, 0);
  assert.equal(audio.snapshot().pending, 1);
  audio.unlock();
  assert.equal(context.state, "running");
  assert.equal(audio.snapshot().voices, 1);
  assert.equal(audio.snapshot().pending, 0);
});

test("events before the first gesture drop without queueing", () => {
  FakeAudioContext.instances = [];
  const audio = createAudio({ AudioContext: StuckAudioContext });
  audio.playEvents([{ type: "shot-fired" }]);
  assert.equal(audio.snapshot().pending, 0);
  assert.equal(audio.snapshot().voices, 0);
});

test("playEvents returns the played cues and ducksBgm flags only the loud ones", () => {
  const audio = makeAudio();
  audio.unlock();
  assert.deepEqual(
    audio.playEvents([{ type: "shot-fired" }, { type: "brick-removed" }, { type: "shot-fired" }]),
    ["player-shot", "brick-break"],
  );
  assert.equal(ducksBgm(["player-shot", "brick-break"]), false);
  const loud = audio.playEvents([{ type: "tank-destroyed", target: { variant: "basic" } }]);
  assert.equal(ducksBgm(loud), true);
  assert.equal(ducksBgm([]), false);
  assert.equal(ducksBgm("player-shot"), false);
});

test("stage-start, stage-clear, and game-over render audible phrases", async () => {
  const start = await renderEvents([{ type: "stage-started" }], { seconds: 0.8 });
  assert.ok(rmsBetween(start.buffer.getChannelData(0), 0.1, 0.6) > 0.002, "stage-start renders");
  const clear = await renderEvents([{ type: "level-complete" }], { seconds: 1.4 });
  assert.ok(rmsBetween(clear.buffer.getChannelData(0), 0.3, 0.9) > 0.002, "stage-clear renders");
  const over = await renderEvents([{ type: "game-over" }], { seconds: 1.6 });
  assert.ok(rmsBetween(over.buffer.getChannelData(0), 0.2, 1.2) > 0.002, "game-over renders");
  const respawn = await renderEvents([{ type: "player-respawned" }], { seconds: 0.5 });
  assert.ok(rmsBetween(respawn.buffer.getChannelData(0), 0.05, 0.3) > 0.002, "player-respawn renders");
});

test("each new arena cue renders audibly above the noise floor", async () => {
  const cases = [
    [{ type: "barrel-glint", duration: 0.3 }, 0.05, 0.3, "turret-servo"],
    [{ type: "reload-ready" }, 0.0, 0.1, "reload-click"],
    [{ type: "shell-ricochet", speed: 18 }, 0.0, 0.2, "ricochet-ping"],
    [{ type: "style-kill" }, 0.02, 0.35, "style-sting"],
    [{ type: "chunk-cracked" }, 0.0, 0.15, "masonry-crack"],
    [{ type: "chunk-collapsed" }, 0.05, 0.7, "masonry-collapse"],
    [{ type: "prop-triggered", kind: "barrel", state: "spent", blast: 3 }, 0.02, 0.6, "barrel-blast"],
    [{ type: "prop-triggered", kind: "ammo-dump", state: "spent", blast: 5 }, 0.05, 0.9, "dump-blast"],
    [{ type: "prop-triggered", kind: "topple", state: "creaking" }, 0.15, 0.5, "topple-creak"],
    [{ type: "prop-settled", kind: "topple", state: "fallen" }, 0.02, 0.5, "topple-crash"],
    [{ type: "prop-triggered", kind: "barrier", state: "open" }, 0.0, 0.25, "gate"],
    [{ type: "prop-triggered", kind: "bridge", state: "destroyed" }, 0.05, 0.7, "bridge-break"],
    [{ type: "prop-settled", kind: "bridge", state: "raised" }, 0.05, 0.9, "tide-bell"],
    [{ type: "prop-triggered", kind: "pipeline", state: "burning" }, 0.15, 0.7, "pour-hiss"],
    [{ type: "fire-started" }, 0.02, 0.4, "fire-ignite"],
    [{ type: "storm-front", front: 0 }, 1.0, 1.8, "sandstorm"],
    [{ type: "supply-landed" }, 0.0, 0.35, "supply-drop"],
    [{ type: "upgrade-picked" }, 0.02, 0.45, "upgrade-picked"],
    [{ type: "overdrive-started" }, 0.1, 0.7, "overdrive"],
    [{ type: "overdrive-ended" }, 0.05, 0.5, "overdrive-end"],
    [{ type: "mine-dropped" }, 0.0, 0.15, "mine-drop"],
  ];
  for (const [event, from, to, cue] of cases) {
    const rendered = await renderEvents([event], { seconds: Math.max(1.2, to + 0.4) });
    const rms = rmsBetween(rendered.buffer.getChannelData(0), from, to);
    assert.ok(rms > 0.0015, `${cue} renders audibly (rms ${rms})`);
  }
});

test("a placed cue pans toward its side and an off-screen cue plays quieter than a centred one", async () => {
  const options = { seconds: 0.6, random: () => 0.5 };
  const left = await renderPlaced([{ type: "brick-hit", x: -5, y: 0 }], { pan: -0.7, level: 1 }, options);
  const leftL = rmsBetween(left.buffer.getChannelData(0), 0.02, 0.4);
  const leftR = rmsBetween(left.buffer.getChannelData(1), 0.02, 0.4);
  assert.ok(leftL > leftR * 1.5, `left-panned cue favours the left channel (${leftL} vs ${leftR})`);
  const right = await renderPlaced([{ type: "brick-hit", x: 5, y: 0 }], { pan: 0.7, level: 1 }, options);
  const rightL = rmsBetween(right.buffer.getChannelData(0), 0.02, 0.4);
  const rightR = rmsBetween(right.buffer.getChannelData(1), 0.02, 0.4);
  assert.ok(rightR > rightL * 1.5, `right-panned cue favours the right channel (${rightR} vs ${rightL})`);
  const centre = await renderPlaced([{ type: "brick-hit", x: 0, y: 0 }], { pan: 0, level: 1 }, options);
  const off = await renderPlaced([{ type: "brick-hit", x: 0, y: 0 }], { pan: 0, level: 0.2 }, options);
  const centreRms = rmsBetween(centre.buffer.getChannelData(0), 0.02, 0.4);
  const offRms = rmsBetween(off.buffer.getChannelData(0), 0.02, 0.4);
  assert.ok(offRms < centreRms * 0.4, `off-screen cue quieter than centred (${offRms} vs ${centreRms})`);
});

test("events without a position play centred even when a locator is supplied", async () => {
  const rendered = await renderPlaced([{ type: "brick-hit" }], { pan: 1, level: 0.05 }, { seconds: 0.5 });
  const l = rendered.buffer.getChannelData(0);
  const r = rendered.buffer.getChannelData(1);
  const lRms = rmsBetween(l, 0.02, 0.4);
  const rRms = rmsBetween(r, 0.02, 0.4);
  assert.ok(lRms > 0.005, `unplaced cue renders (${lRms})`);
  assert.ok(Math.abs(lRms - rRms) < 1e-12, `unplaced cue is centred (${lRms} vs ${rRms})`);
});

test("the ricochet ping pitches with the shell's remaining speed", async () => {
  const fast = await renderEvents([{ type: "shell-ricochet", speed: 24 }], { seconds: 0.5, random: () => 0.5 });
  const slow = await renderEvents([{ type: "shell-ricochet", speed: 8 }], { seconds: 0.5, random: () => 0.5 });
  const fastCentroid = spectralCentroid(fast.buffer.getChannelData(0), 44100);
  const slowCentroid = spectralCentroid(slow.buffer.getChannelData(0), 44100);
  assert.ok(fastCentroid > slowCentroid * 1.3, `fast ricochet ${fastCentroid} vs slow ${slowCentroid}`);
});

test("the engine hum gains a scrub layer while the hull turns", async () => {
  const audio = makeAudio();
  audio.unlock();
  assert.equal(audio.snapshot().engine.turn, 0);
  audio.setEngine(0.6, 1);
  assert.equal(audio.snapshot().engine.turn, 1);
  audio.setEngine(0.6);
  assert.equal(audio.snapshot().engine.turn, 0);
  audio.setEngine(0, 4);
  assert.equal(audio.snapshot().engine.turn, 1);
  const render = async (turn) => {
    const context = createOfflineAudioContext({ sampleRate: 44100, seconds: 1.0 });
    const offline = createAudio({ context, engine: true });
    offline.unlock();
    offline.setEngine(0.4, turn);
    return (await context.startRendering()).getChannelData(0);
  };
  const straight = await render(0);
  const turning = await render(1);
  assert.ok(rmsBetween(turning, 0.3, 0.9) > rmsBetween(straight, 0.3, 0.9) * 1.5, "turn scrub adds audible energy");
});
