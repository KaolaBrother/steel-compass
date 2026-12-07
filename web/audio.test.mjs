import assert from "node:assert/strict";
import test from "node:test";
import {
  CUE_BUS_GAIN,
  ENGINE_IDLE_HZ,
  ENGINE_MOVE_GAIN,
  ENGINE_TOP_HZ,
  EVENT_CUES,
  TOTAL_VOICE_CAP,
  createAudio,
  cueForEvent,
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
    "shot-fired": { type: "shot-fired", source: "player", direction: "up" },
    "brick-hit": { type: "brick-hit" },
    "wall-hit": { type: "wall-hit", element: "steel", source: "player" },
    "enemy-destroyed": { type: "enemy-destroyed", enemy: "enemy-1" },
    "wall-destroyed": { type: "wall-destroyed", element: "eagle" },
    "tank-hit": { type: "tank-hit", damage: 2, blocked: false },
    "boss-destroyed": { type: "boss-destroyed" },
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

test("unmapped event types produce no cue and no voices", () => {
  const audio = makeAudio();
  audio.unlock();
  audio.playEvents([{ type: "game-over" }, { type: "level-complete" }, { type: "direction" }, { type: "commit-error" }]);
  assert.equal(audio.snapshot().voices, 0);
  assert.equal(cueForEvent({ type: "game-over" }), null);
  assert.equal(cueForEvent(null), null);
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
  assert.equal(CUE_BUS_GAIN, BGM_VOLUME);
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
