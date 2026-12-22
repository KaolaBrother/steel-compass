import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  CUE_BUS_GAIN,
  CUE_TALK_LEVEL,
  CUE_LAYERS,
  CUE_PRIORITY,
  ENGINE_IDLE_HZ,
  ENGINE_MOVE_GAIN,
  ENGINE_STEM,
  ENGINE_STEM_LOOP,
  ENGINE_TOP_HZ,
  EVENT_CUES,
  OUTPUT_CEILING,
  SFX_STEMS,
  SILENT_EVENT_TYPES,
  TOTAL_VOICE_CAP,
  ceilingCurve,
  createAudio,
  cueForEvent,
  cueLayers,
  ducksBgm,
  layerSynth,
  sfxStemPath,
} from "./audio.mjs";
import { createOfflineAudioContext, peakDbfs, spectralCentroid } from "./audio-offline.mjs";
import { SYNTH_RATE, bakeLoop, hasSynth, renderImpulse, renderSynth, synthLoops, synthNames } from "./audio/sfx-synth.mjs";
import { BGM_VOLUME, createBgm } from "./bgm.mjs";
import { COMBAT_FX_EVENT_TYPES } from "./combat-fx.mjs";
import { PICKUP_FX_EVENT_TYPES } from "./pickup-fx.mjs";
import { CAMERA_FEEDBACK_EVENT_TYPES, impactStrengthForEvent } from "./camera-feedback.mjs";
import { createArenaSlice, stepArenaSlice } from "../slice/game-slice.mjs";
import { PICKUP_TYPES } from "../slice/pickups.mjs";
import { STAGE_01_ENCOUNTER } from "../slice/arenas/stage-01.mjs";
import { createStageBot } from "../slice/sim-harness.mjs";

class FakeParam {
  constructor(value = 0) {
    this.value = value;
    this.calls = [];
  }

  setValueAtTime(value, at) {
    this.calls.push(["set", value, at]);
    this.value = value;
  }

  linearRampToValueAtTime(value, at) {
    this.calls.push(["linear", value, at]);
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

class FakeConvolver extends FakeNode {
  constructor() {
    super();
    this.buffer = null;
    this.normalize = true;
  }
}

class FakeWaveShaper extends FakeNode {
  constructor() {
    super();
    this.curve = null;
  }
}

class FakePanner extends FakeNode {
  constructor() {
    super();
    this.pan = new FakeParam(0);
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

function makeAudio(options = {}) {
  FakeAudioContext.instances = [];
  return createAudio({ AudioContext: FakeAudioContext, ...options });
}

class RichAudioContext extends FakeAudioContext {
  constructor() {
    super();
    this.convolvers = [];
    this.shapers = [];
    this.panners = [];
    this.gains = [];
    this.decoded = [];
  }

  createGain() {
    const node = super.createGain();
    this.gains.push(node);
    return node;
  }

  createConvolver() {
    const node = new FakeConvolver();
    this.convolvers.push(node);
    return node;
  }

  createWaveShaper() {
    const node = new FakeWaveShaper();
    this.shapers.push(node);
    return node;
  }

  createStereoPanner() {
    const node = new FakePanner();
    this.panners.push(node);
    return node;
  }

  decodeAudioData(bytes) {
    this.decoded.push(bytes);
    return Promise.resolve(stemBuffer(bytes.name));
  }
}

function stemBuffer(name, seconds = 3, sampleRate = 8000) {
  const length = Math.floor(seconds * sampleRate);
  const data = new Float32Array(length);
  for (let i = 0; i < length; i += 1) data[i] = 0.5 * Math.sin((2 * Math.PI * 86 * i) / sampleRate);
  return { name, length, sampleRate, numberOfChannels: 1, duration: seconds, getChannelData: () => data };
}

function addWaveShaper(context) {
  context.createWaveShaper = () => {
    const node = {
      context,
      inputs: [],
      curve: null,
      connect(target) {
        target.inputs.push(node);
        return target;
      },
      disconnect() {},
      render(sample, time, channel = 0) {
        let sum = 0;
        for (const input of node.inputs) sum += input.render(sample, time, channel);
        if (node.curve === null) return sum;
        const position = (Math.min(1, Math.max(-1, sum)) + 1) * 0.5 * (node.curve.length - 1);
        const index = Math.min(node.curve.length - 2, Math.floor(position));
        return node.curve[index] + (node.curve[index + 1] - node.curve[index]) * (position - index);
      },
    };
    context.nodes.push(node);
    return node;
  };
  return context;
}

function attackSeconds(samples, sampleRate = 44100) {
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) peak = Math.max(peak, Math.abs(samples[i]));
  let onset = -1;
  for (let i = 0; i < samples.length; i += 1) {
    const value = Math.abs(samples[i]);
    if (onset < 0 && value > peak * 0.01) onset = i;
    if (onset >= 0 && value >= peak * 0.708) return (i - onset) / sampleRate;
  }
  return Infinity;
}

function energyOf(samples) {
  let total = 0;
  for (let i = 0; i < samples.length; i += 1) total += samples[i] * samples[i];
  return total;
}

function lowShare(samples, sampleRate = 44100, cutoff = 250) {
  const k = 1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate);
  let first = 0;
  let second = 0;
  let low = 0;
  for (let i = 0; i < samples.length; i += 1) {
    first += k * (samples[i] - first);
    second += k * (first - second);
    low += second * second;
  }
  return low / energyOf(samples);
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
  "missile-explosion",
]);

const WEB_SYNTHETIC_EVENT_TYPES = new Set(["reload-ready"]);

const COMPUTED_EVENT_TYPES = new Set(["enemy-shot-fired", "ally-spawned"]);

function sliceSourceMentions(literal) {
  for (const dir of ["../slice/", "../slice/ai/"]) {
    const sliceDir = fileURLToPath(new URL(dir, import.meta.url));
    for (const file of readdirSync(sliceDir)) {
      if (!file.endsWith(".mjs") || file.endsWith(".test.mjs")) continue;
      if (readFileSync(new URL(`${dir}${file}`, import.meta.url), "utf8").includes(`"${literal}"`)) return true;
    }
  }
  return false;
}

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
  "shot-expired": { type: "shot-expired" },
  "wall-hit": { type: "wall-hit", material: "masonry" },
  "tank-hit": { type: "tank-hit", target: { variant: "basic" } },
  "shots-collided": { type: "shots-collided" },
  "tank-destroyed": { type: "tank-destroyed", target: { variant: "basic" } },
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
    "wall-hit": { type: "wall-hit", material: "steel", source: "player" },
    "tank-hit": { type: "tank-hit", faction: "player", damage: 2, blocked: false },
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
  assert.equal(cueForEvent({ type: "wall-hit", material: "masonry" }), "brick-hit");
  assert.equal(cueForEvent({ type: "wall-hit", material: "sandbag" }), "brick-hit");
  assert.equal(cueForEvent({ type: "wall-hit", material: "steel" }), "steel-ping");
  assert.equal(cueForEvent({ type: "wall-hit", material: "rock" }), "tank-clank");
  assert.equal(cueForEvent({ type: "wall-hit" }), "shell-pop");
  assert.equal(cueForEvent({ type: "special-windup-started", kind: "rail" }), "rail-charge");
  assert.equal(cueForEvent({ type: "special-windup-started", kind: "mortar" }), "mortar-launch");
  assert.equal(cueForEvent({ type: "mortar-impact" }), "mortar-blast");
  assert.equal(cueForEvent({ type: "tank-destroyed", target: { variant: "boss" } }), "boss-destroy");
});

test("pickups use one jingle per category and one for an extra life", () => {
  const cues = new Set();
  for (const bonusType of PICKUP_TYPES) {
    const event = { type: "bonus-collected", bonusType };
    const cue = cueForEvent(event);
    assert.equal(typeof cue, "string");
    cues.add(cue);
  }
  assert.equal(cueForEvent({ type: "bonus-collected", bonusType: "shield" }), "pickup-defensive");
  assert.equal(cueForEvent({ type: "bonus-collected", bonusType: "freeze" }), "pickup-defensive");
  assert.equal(cueForEvent({ type: "bonus-collected", bonusType: "heavy-shell" }), "pickup-offensive");
  assert.equal(cueForEvent({ type: "bonus-collected", bonusType: "support-charge" }), "pickup-ability");
  assert.equal(cueForEvent({ type: "bonus-collected", bonusType: "beacon-ward" }), "pickup-defensive");
  assert.equal(cueForEvent({ type: "bonus-collected", bonusType: "repair" }), "pickup-defensive");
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
    { type: "explosion-cleaned" },
    { type: "direction" },
    { type: "commit-error" },
  ]);
  assert.equal(audio.snapshot().voices, 0);
  assert.equal(cueForEvent({ type: "missile-cleanup" }), null);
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
    assert.ok(emitted.has(type) || WEB_SYNTHETIC_EVENT_TYPES.has(type) || COMPUTED_EVENT_TYPES.has(type), `${type} is emitted`);
  }
  for (const type of COMPUTED_EVENT_TYPES) {
    assert.ok(sliceSourceMentions(type), `${type} is still built by the slice`);
    const cue = cueForEvent({ type });
    assert.equal(typeof cue, "string", `${type} resolves a cue`);
    const audio = makeAudio();
    audio.unlock();
    assert.deepEqual(audio.playEvents([{ type }]), [cue], `${type} builds voice ${cue}`);
  }
  for (const type of SILENT_EVENT_TYPES) assert.equal(EVENT_CUES[type], undefined);
});

test("newly mapped gameplay events resolve to their cues", () => {
  assert.equal(cueForEvent({ type: "level-complete" }), "stage-clear");
  assert.equal(cueForEvent({ type: "game-over" }), "game-over");
  assert.equal(cueForEvent({ type: "phase-changed" }), "stage-start");
  assert.equal(cueForEvent({ type: "player-respawned" }), "player-respawn");
  assert.equal(cueForEvent({ type: "enemy-spawned" }), "spawn");
  assert.equal(cueForEvent({ type: "enemy-spawn-blocked" }), "spawn-block");
  assert.equal(cueForEvent({ type: "beacon-ward-absorbed" }), "ward-absorb");
  assert.equal(cueForEvent({ type: "beacon-threatened" }), "threat");
  assert.equal(cueForEvent({ type: "bonus-spawned" }), "bonus-spawn");
  assert.equal(cueForEvent({ type: "bonus-expired" }), "bonus-fade");
  assert.equal(cueForEvent({ type: "bonus-effect-applied" }), "bonus-apply");
  assert.equal(cueForEvent({ type: "bonus-effect-expired" }), "bonus-fade");
  assert.equal(cueForEvent({ type: "wall-kind-changed", kind: "steel" }), "fortify");
  assert.equal(cueForEvent({ type: "wall-kind-changed", kind: "brick" }), "fortify-off");
  assert.equal(cueForEvent({ type: "missile-strike-started" }), "launch");
  assert.equal(cueForEvent({ type: "missile-strike-complete" }), "ability-complete");
  assert.equal(cueForEvent({ type: "air-support-called" }), "launch");
  assert.equal(cueForEvent({ type: "air-support-complete" }), "ability-complete");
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

test("lane events choose their cue by side, and an ally's gun never sounds like the player's", () => {
  assert.equal(cueForEvent({ type: "outpost-changed", owner: "own", from: null }), "duel-open");
  assert.equal(cueForEvent({ type: "outpost-changed", owner: "foe", from: null }), "threat");
  assert.equal(cueForEvent({ type: "outpost-changed", owner: null, from: "own" }), "threat");
  assert.equal(cueForEvent({ type: "outpost-changed", owner: null, from: "foe" }), "duel-close");
  assert.equal(cueForEvent({ type: "base-shield", side: "foe", open: true }), "duel-break");
  assert.equal(cueForEvent({ type: "base-shield", side: "own", open: true }), "siren");
  assert.equal(cueForEvent({ type: "base-shield", side: "own", open: false }), "fortify");
  assert.equal(cueForEvent({ type: "tank-destroyed", fort: { side: "foe", form: "barracks" } }), "big-destroy");
  assert.equal(cueForEvent({ type: "tank-destroyed", fort: { side: "own", form: "hq" } }), "boss-destroy");
  assert.equal(cueForEvent({ type: "shot-fired", source: "player", kind: "shell" }), "player-shot");
  assert.equal(cueForEvent({ type: "shot-fired", source: "player", kind: "shell", helper: true }), "enemy-shot");
});

test("repeats inside one batch dedupe to one voice per cue", () => {
  const audio = makeAudio();
  audio.unlock();
  audio.playEvents([
    { type: "shot-fired" },
    { type: "shot-fired" },
    { type: "shot-fired", source: "enemy" },
    { type: "missile-launched" },
    { type: "wall-hit", material: "masonry" },
    { type: "wall-hit", material: "masonry" },
    { type: "tank-destroyed", target: { variant: "basic" } },
    { type: "tank-destroyed", target: { variant: "fast" } },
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
    { type: "shot-fired", source: "enemy" },
    { type: "wall-hit", material: "masonry" },
    { type: "wall-hit", material: "steel" },
    { type: "shots-collided" },
    { type: "shot-expired" },
    { type: "tank-hit" },
    { type: "wall-hit" },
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
  audio.playEvents([{ type: "wall-hit" }]);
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
  const brick = await renderEvents([{ type: "wall-hit", material: "masonry" }], { seconds: 0.5 });
  const steel = await renderEvents([{ type: "wall-hit", material: "steel" }], { seconds: 0.5 });
  const brickSamples = brick.buffer.getChannelData(0);
  const steelSamples = steel.buffer.getChannelData(0);
  const brickCentroid = spectralCentroid(brickSamples, 44100);
  const steelCentroid = spectralCentroid(steelSamples, 44100);
  assert.ok(brickCentroid > 100, `brick centroid ${brickCentroid}`);
  assert.ok(steelCentroid > brickCentroid * 2, `steel ${steelCentroid} vs brick ${brickCentroid}`);
});

test("a rendered ten second arena fight peaks at or below -1 dBFS and stays under eight voices", async () => {
  const sim = createArenaSlice(STAGE_01_ENCOUNTER, { seed: 3 });
  const bot = createStageBot("hunter");
  const context = createOfflineAudioContext({ sampleRate: 44100, seconds: 10.5 });
  const audio = createAudio({ context, engine: true });
  audio.unlock();
  let frames = 0;
  while (sim.state.time < 10 && sim.state.outcome === null) {
    context.advanceTo(sim.state.time);
    audio.setEngine(frames % 120 < 60 ? 1 : 0);
    audio.playEvents(stepArenaSlice(sim, bot(sim)));
    frames += 1;
    if (frames > 900) break;
  }
  const buffer = await context.startRendering();
  const samples = buffer.getChannelData(0);
  const peak = peakDbfs(samples);
  const snapshot = audio.snapshot();
  assert.ok(peak <= 0, `peak before the output ceiling ${peak.toFixed(2)} dBFS`);
  const curve = ceilingCurve();
  const middle = (curve.length - 1) / 2;
  const heard = curve[Math.ceil(middle + (10 ** (peak / 20) / 2) * middle)];
  assert.ok(20 * Math.log10(heard) <= -1, `peak ${(20 * Math.log10(heard)).toFixed(2)} dBFS`);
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

test("the effects step back while someone speaks, also through a mute", () => {
  const gains = [];
  class Recorded extends FakeAudioContext {
    createGain() {
      gains.push(super.createGain());
      return gains.at(-1);
    }
  }
  const audio = makeAudio({ AudioContext: Recorded });
  audio.unlock();
  const master = gains.find((node) => node.gain.value === CUE_BUS_GAIN);
  audio.setTalking(true);
  assert.equal(master.gain.value, CUE_BUS_GAIN * CUE_TALK_LEVEL);
  audio.setMuted(true);
  assert.equal(master.gain.value, 0);
  audio.setMuted(false);
  assert.equal(master.gain.value, CUE_BUS_GAIN * CUE_TALK_LEVEL);
  audio.setTalking(false);
  assert.equal(master.gain.value, CUE_BUS_GAIN);
});

test("backgrounding suspends the context and drops events until visible again", () => {
  const audio = makeAudio();
  audio.unlock();
  const context = liveContext();
  audio.playEvents([{ type: "shot-fired" }]);
  assert.equal(audio.snapshot().voices, 1);
  audio.setBackgrounded(true);
  assert.equal(context.state, "suspended");
  audio.playEvents([{ type: "shot-fired", source: "enemy" }]);
  assert.equal(audio.snapshot().voices, 1);
  audio.setBackgrounded(false);
  assert.equal(context.state, "running");
  audio.playEvents([{ type: "shot-fired", source: "enemy" }]);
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
  audio.playEvents([{ type: "bonus-collected", bonusType: "shield" }]);
  assert.equal(audio.snapshot().voices, 1);
  for (const source of liveContext().sources) {
    if (source.loop === true) continue;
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
    audio.playEvents([{ type: "shot-fired" }, { type: "wall-hit", material: "masonry" }, { type: "shot-fired" }]),
    ["player-shot", "brick-hit"],
  );
  assert.equal(ducksBgm(["player-shot", "brick-hit"]), false);
  const loud = audio.playEvents([{ type: "tank-destroyed", target: { variant: "basic" } }]);
  assert.equal(ducksBgm(loud), true);
  assert.equal(ducksBgm([]), false);
  assert.equal(ducksBgm("player-shot"), false);
});

test("stage-start, stage-clear, and game-over render audible phrases", async () => {
  const start = await renderEvents([{ type: "phase-changed" }], { seconds: 0.8 });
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
  const left = await renderPlaced([{ type: "wall-hit", material: "masonry", x: -5, y: 0 }], { pan: -0.7, level: 1 }, options);
  const leftL = rmsBetween(left.buffer.getChannelData(0), 0.02, 0.4);
  const leftR = rmsBetween(left.buffer.getChannelData(1), 0.02, 0.4);
  assert.ok(leftL > leftR * 1.5, `left-panned cue favours the left channel (${leftL} vs ${leftR})`);
  const right = await renderPlaced([{ type: "wall-hit", material: "masonry", x: 5, y: 0 }], { pan: 0.7, level: 1 }, options);
  const rightL = rmsBetween(right.buffer.getChannelData(0), 0.02, 0.4);
  const rightR = rmsBetween(right.buffer.getChannelData(1), 0.02, 0.4);
  assert.ok(rightR > rightL * 1.5, `right-panned cue favours the right channel (${rightR} vs ${rightL})`);
  const centre = await renderPlaced([{ type: "wall-hit", material: "masonry", x: 0, y: 0 }], { pan: 0, level: 1 }, options);
  const off = await renderPlaced([{ type: "wall-hit", material: "masonry", x: 0, y: 0 }], { pan: 0, level: 0.2 }, options);
  const centreRms = rmsBetween(centre.buffer.getChannelData(0), 0.02, 0.4);
  const offRms = rmsBetween(off.buffer.getChannelData(0), 0.02, 0.4);
  assert.ok(offRms < centreRms * 0.4, `off-screen cue quieter than centred (${offRms} vs ${centreRms})`);
});

test("events without a position play centred even when a locator is supplied", async () => {
  const rendered = await renderPlaced([{ type: "wall-hit", material: "steel" }], { pan: 1, level: 0.05 }, { seconds: 0.5 });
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

const HEAVY_BURST = Object.freeze([
  { type: "boss-destroyed" },
  { type: "bomb-exploded" },
  { type: "prop-triggered", kind: "ammo-dump", state: "spent", blast: 5 },
  { type: "tank-destroyed", target: { variant: "basic" } },
  { type: "mortar-impact" },
  { type: "shot-fired", special: "rail" },
  { type: "prop-triggered", kind: "barrel", state: "spent", blast: 3 },
  { type: "mine-detonated" },
]);

test("every adopted stem ships under web/audio/sfx and resolves by a relative URL", () => {
  assert.equal(SFX_STEMS.length, 14);
  let bytes = 0;
  for (const name of SFX_STEMS) {
    const path = sfxStemPath(name);
    assert.ok(path.startsWith("./audio/sfx/") && path.endsWith(".mp3"), `${name} path ${path}`);
    assert.equal(new URL(path, "file:///srv/games/tank/index.html").pathname, `/srv/games/tank/audio/sfx/${name}.mp3`);
    const file = new URL(path, new URL("./index.html", import.meta.url));
    assert.ok(existsSync(file), `${name} is shipped`);
    bytes += statSync(file).size;
  }
  assert.ok(bytes > 0 && bytes < 400000, `stems weigh ${bytes} bytes`);
  const shipped = readdirSync(new URL("./audio/sfx/", import.meta.url))
    .filter((file) => file.endsWith(".mp3"))
    .map((file) => file.slice(0, -4))
    .sort();
  assert.deepEqual(shipped, [...SFX_STEMS].sort());
});

test("every cue has layers and every layer has a procedural fallback", () => {
  assert.deepEqual(Object.keys(CUE_LAYERS).sort(), Object.keys(CUE_PRIORITY).sort());
  const used = new Set([ENGINE_STEM]);
  for (const cue of Object.keys(CUE_LAYERS)) {
    const variants = typeof CUE_LAYERS[cue].layers === "function"
      ? ["crush", "chain", "ricochet", "kill", undefined].map((kind) => cueLayers(cue, { kind }))
      : [cueLayers(cue, {})];
    for (const layers of variants) {
      assert.ok(layers.length >= 1 && layers.length <= 3, `${cue} uses ${layers.length} layers`);
      for (const layer of layers) {
        assert.ok(hasSynth(layerSynth(layer)), `${cue} falls back to synth ${layerSynth(layer)}`);
        assert.ok(layer.gain > 0, `${cue} layer gain`);
        if (layer.loop === true) assert.ok(synthLoops(layerSynth(layer)), `${cue} loops ${layerSynth(layer)}`);
        if (layer.stem === undefined) continue;
        assert.ok(SFX_STEMS.includes(layer.stem), `${cue} stem ${layer.stem} is adopted`);
        used.add(layer.stem);
      }
    }
  }
  assert.equal(cueLayers("no-such-cue", {}), null);
  assert.ok(hasSynth(ENGINE_STEM) && synthLoops(ENGINE_STEM), "engine loop has a procedural fallback");
  assert.ok(hasSynth("tread") && synthLoops("tread"), "turn scrub loop exists");
  assert.deepEqual([...used].sort(), [...SFX_STEMS].sort());
});

test("stems load after the first gesture and replace the procedural layer once decoded", async () => {
  const requested = [];
  const pending = [];
  const audio = makeAudio({
    loadStem(path) {
      requested.push(path);
      return new Promise((resolve) => pending.push(() => resolve(stemBuffer(path))));
    },
  });
  assert.equal(requested.length, 0);
  audio.unlock();
  await Promise.resolve();
  assert.deepEqual(requested, SFX_STEMS.map(sfxStemPath));
  assert.deepEqual(audio.snapshot().stems, { total: 14, ready: 0, failed: 0 });
  assert.equal(audio.snapshot().engine.active, false);
  assert.deepEqual(audio.playEvents([{ type: "tank-destroyed", target: { variant: "basic" } }]), ["tank-destroy"]);
  const early = liveContext().sources.at(-1);
  assert.notEqual(early.buffer, null);
  assert.equal(early.buffer.name, undefined);
  for (const release of pending) release();
  await audio.ready();
  assert.deepEqual(audio.snapshot().stems, { total: 14, ready: 14, failed: 0 });
  assert.equal(audio.snapshot().engine.active, true);
  assert.equal(audio.snapshot().engine.source, "stem");
  const before = liveContext().sources.length;
  assert.deepEqual(audio.playEvents([{ type: "boss-destroyed" }]), ["boss-destroy"]);
  const late = liveContext().sources.slice(before);
  assert.deepEqual(
    late.map((source) => source.buffer.name),
    cueLayers("boss-destroy", {}).map((layer) => sfxStemPath(layer.stem)),
  );
  assert.equal(late[0].buffer.name, sfxStemPath("boss-destroy"));
  assert.equal(late[0].started.offset, 0);
  audio.playEvents([{ type: "reload-ready" }]);
  assert.ok(liveContext().sources.at(-1).started.offset > 0.1, "the reload stem skips its lead-in");
});

test("a stem that fails to load keeps its cue on the procedural layer", async () => {
  const audio = makeAudio({
    loadStem(path) {
      if (path.includes("tank-destroy") || path.includes(ENGINE_STEM)) return Promise.reject(new Error("offline"));
      return Promise.resolve(stemBuffer(path));
    },
  });
  audio.unlock();
  await audio.ready();
  const snapshot = audio.snapshot();
  assert.deepEqual(snapshot.stems, { total: 14, ready: 12, failed: 2 });
  assert.equal(snapshot.lastError, "offline");
  assert.equal(snapshot.engine.active, true);
  assert.equal(snapshot.engine.source, "synth");
  assert.deepEqual(audio.playEvents([{ type: "tank-destroyed", target: { variant: "basic" } }]), ["tank-destroy"]);
  assert.equal(liveContext().sources.at(-1).buffer.name, undefined);
});

test("the default loader fetches each stem by its relative URL and decodes it", async () => {
  FakeAudioContext.instances = [];
  const fetched = [];
  const audio = createAudio({
    AudioContext: RichAudioContext,
    fetch(path) {
      fetched.push(path);
      if (path.includes("weak-hit")) return Promise.resolve({ ok: false, status: 404 });
      return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve({ name: path }) });
    },
  });
  audio.unlock();
  await audio.ready();
  assert.deepEqual(fetched, SFX_STEMS.map(sfxStemPath));
  assert.deepEqual(audio.snapshot().stems, { total: 14, ready: 13, failed: 1 });
  assert.equal(audio.snapshot().lastError, "SFX fetch failed with 404");
  assert.equal(liveContext().decoded.length, 13);

  FakeAudioContext.instances = [];
  let calls = 0;
  const procedural = createAudio({
    AudioContext: RichAudioContext,
    stems: false,
    fetch() {
      calls += 1;
      return Promise.reject(new Error("unused"));
    },
  });
  procedural.unlock();
  await procedural.ready();
  assert.equal(calls, 0);
  assert.deepEqual(procedural.snapshot().stems, { total: 14, ready: 0, failed: 14 });
  assert.equal(procedural.snapshot().lastError, null);
  assert.deepEqual(procedural.playEvents([{ type: "shot-fired" }]), ["player-shot"]);
});

test("cue voices feed one reverb send and the bus ends in a soft ceiling", () => {
  FakeAudioContext.instances = [];
  const audio = createAudio({ AudioContext: RichAudioContext, stems: false });
  assert.equal(audio.mixBus(), null);
  audio.unlock();
  const context = liveContext();
  const snapshot = audio.snapshot();
  assert.equal(snapshot.reverb, true);
  assert.equal(snapshot.ceiling, true);
  assert.equal(context.convolvers.length, 1);
  assert.equal(context.convolvers[0].normalize, false);
  const ceiling = context.shapers.find((node) => node.connections.includes(context.destination));
  assert.ok(ceiling, "a wave shaper is the last node before the destination");
  assert.equal(ceiling.curve.length, ceilingCurve().length);
  const mix = audio.mixBus();
  assert.equal(mix.context, context);
  assert.equal(mix.input.connections[0].connections[0], ceiling);
  audio.playEvents([{ type: "shot-fired", x: 1, y: 1 }], () => ({ pan: -0.5, level: 0.8 }));
  assert.equal(context.panners.length, 1);
  assert.equal(context.panners[0].pan.value, -0.5);
  const sends = context.gains.filter((node) => node.connections.includes(context.convolvers[0]));
  assert.equal(sends.length, 1);
  assert.equal(sends[0].gain.value, CUE_LAYERS["player-shot"].send);
  audio.playEvents([{ type: "boss-destroyed" }]);
  assert.equal(context.gains.filter((node) => node.connections.includes(context.convolvers[0])).length, 2);
  assert.equal(context.convolvers.length, 1);
});

test("the output ceiling is transparent below its knee and never passes its limit", () => {
  const curve = ceilingCurve();
  const shaped = (level) => {
    const position = (Math.min(1, Math.max(-1, level / 2)) + 1) * 0.5 * (curve.length - 1);
    const index = Math.min(curve.length - 2, Math.floor(position));
    return curve[index] + (curve[index + 1] - curve[index]) * (position - index);
  };
  for (const level of [0, 0.05, 0.3, 0.635, 0.69]) {
    assert.ok(Math.abs(shaped(level) - level) < 1e-4, `level ${level} passes unchanged (${shaped(level)})`);
    assert.ok(Math.abs(shaped(-level) + level) < 1e-4, `level -${level} passes unchanged`);
  }
  let previous = -Infinity;
  for (const value of curve) {
    assert.ok(value >= previous, "the curve never folds back");
    assert.ok(Math.abs(value) <= OUTPUT_CEILING + 1e-6, `curve value ${value}`);
    previous = value;
  }
  assert.ok(shaped(1) > 0.8 && shaped(1) < OUTPUT_CEILING);
  assert.ok(shaped(3) > 0.88 && shaped(3) <= OUTPUT_CEILING + 1e-6);
  assert.ok(20 * Math.log10(OUTPUT_CEILING) <= -1, "the ceiling sits at or below -1 dBFS");
});

test("a pile-up of the heaviest cues over a loud bed stays under the ceiling", async () => {
  const render = async (limited) => {
    const plain = createOfflineAudioContext({ sampleRate: 44100, seconds: 1.2 });
    const context = limited ? addWaveShaper(plain) : plain;
    const audio = createAudio({ context, engine: true, random: () => 1 });
    audio.unlock();
    const bed = context.createOscillator();
    bed.frequency.setValueAtTime(220, 0);
    const level = context.createGain();
    level.gain.setValueAtTime(0.6, 0);
    bed.connect(level);
    level.connect(audio.mixBus().input);
    bed.start(0);
    audio.setEngine(1, 1);
    assert.equal(audio.playEvents(HEAVY_BURST).length, TOTAL_VOICE_CAP);
    const buffer = await context.startRendering();
    assert.equal(audio.snapshot().ceiling, limited);
    return Math.max(peakDbfs(buffer.getChannelData(0)), peakDbfs(buffer.getChannelData(1)));
  };
  const open = await render(false);
  const limited = await render(true);
  assert.ok(open > 0, `without the ceiling the sum would clip (${open.toFixed(2)} dBFS)`);
  assert.ok(limited <= -1, `with the ceiling the sum peaks at ${limited.toFixed(2)} dBFS`);
});

test("the music joins the cue bus on one context through the shared mix input", async () => {
  const context = addWaveShaper(createOfflineAudioContext({ sampleRate: 44100, seconds: 0.2 }));
  const audio = createAudio({ context, engine: false });
  assert.equal(audio.mixBus(), null);
  audio.unlock();
  const mix = audio.mixBus();
  assert.equal(mix.context, context);
  const before = mix.input.inputs.length;
  const bgm = createBgm({ createElement: () => ({ play: () => Promise.resolve(), pause() {} }), context, mix: () => audio.mixBus() });
  bgm.unlock();
  assert.equal(bgm.context(), context);
  assert.equal(bgm.snapshot().mixed, true);
  assert.equal(mix.input.inputs.length, before + 1);
  assert.equal(context.destination.inputs.length, 1);
});

test("recipes render in slices before any gesture, and the gesture renders none of them again", () => {
  const queue = [];
  const gaps = [];
  let now = 0;
  const audio = makeAudio({
    schedule: (task, gap) => {
      queue.push(task);
      gaps.push(gap);
    },
    now: () => {
      now += 1;
      return now;
    },
    loadStem: () => new Promise(() => {}),
  });
  assert.equal(audio.warming(), false);
  audio.prepare();
  audio.prepare();
  const queued = audio.snapshot().warm.pending;
  assert.ok(queued > 40, `prepare queued ${queued} renders`);
  assert.equal(queue.length, 1);
  assert.equal(audio.warming(), true);
  while (queue.length > 0) queue.shift()();
  assert.equal(audio.warming(), false);
  const rendered = audio.snapshot().warm.rendered;
  assert.ok(rendered > 40 && rendered <= queued, `${rendered} recipes rendered`);
  assert.equal(audio.snapshot().contextState, "none");
  assert.equal(FakeAudioContext.instances.length, 0);
  assert.ok(gaps.every((gap) => gap === 0), "no frame is on screen yet, so the slices run back to back");
  gaps.length = 0;
  audio.unlock();
  assert.equal(audio.warming(), true);
  while (queue.length > 0) queue.shift()();
  assert.equal(audio.warming(), false);
  assert.ok(gaps.length > 0 && gaps.every((gap) => gap > 0), "after the gesture each slice leaves the frame a gap");
  assert.equal(audio.snapshot().warm.rendered, rendered);
  assert.equal(audio.snapshot().lastError, null);
  assert.deepEqual(audio.playEvents([{ type: "shot-fired" }]), ["player-shot"]);
});

test("procedural buffers warm up in short slices after the gesture and cues never wait for them", () => {
  const queue = [];
  let now = 0;
  const audio = makeAudio({
    schedule: (task) => queue.push(task),
    now: () => {
      now += 1;
      return now;
    },
  });
  audio.unlock();
  const queued = audio.snapshot().warm.pending;
  assert.ok(queued > 40, `warm-up queued ${queued} renders`);
  assert.equal(queue.length, 1);
  assert.equal(audio.snapshot().engine.active, false);
  assert.deepEqual(audio.playEvents([{ type: "shot-fired" }]), ["player-shot"]);
  let pumps = 0;
  while (queue.length > 0 && pumps < 500) {
    const before = audio.snapshot().warm.done;
    const task = queue.shift();
    task();
    pumps += 1;
    const done = audio.snapshot().warm.done;
    assert.ok(done > before && done - before <= 2, `one slice ran ${done - before} renders`);
    assert.ok(queue.length <= 1, "one slice is pending at a time");
  }
  assert.ok(pumps >= queued / 2, `${queued} renders spread over ${pumps} slices`);
  assert.equal(audio.snapshot().warm.pending, 0);
  assert.equal(audio.snapshot().warm.done, queued);
  assert.equal(audio.snapshot().engine.active, true);
  assert.equal(audio.snapshot().lastError, null);
});

test("the baked engine loop wraps without a step and the stem loop points are whole cycles", () => {
  const rate = 44100;
  const hz = 200 / (ENGINE_STEM_LOOP.to - ENGINE_STEM_LOOP.from);
  const source = new Float32Array(3 * rate);
  for (let i = 0; i < source.length; i += 1) source[i] = 0.6 * Math.sin((2 * Math.PI * hz * i) / rate) * (0.8 + 0.2 * Math.sin(i / 9000));
  const loop = bakeLoop(source, rate, ENGINE_STEM_LOOP.from, ENGINE_STEM_LOOP.to, ENGINE_STEM_LOOP.fade);
  assert.equal(loop.length, Math.round((ENGINE_STEM_LOOP.to - ENGINE_STEM_LOOP.from) * rate));
  let inner = 0;
  for (let i = 1; i < loop.length; i += 1) inner = Math.max(inner, Math.abs(loop[i] - loop[i - 1]));
  const seam = Math.abs(loop[0] - loop[loop.length - 1]);
  assert.ok(seam <= inner * 1.05, `seam step ${seam} against the largest inner step ${inner}`);
  assert.ok(hz > 80 && hz < 92, `loop length holds 200 cycles of ${hz.toFixed(2)} Hz`);
  const short = bakeLoop(new Float32Array(1000).fill(0.25), 1000, 0.2, 2.5, 0.05);
  assert.ok(short.length > 0 && short.length <= 800);
  for (const value of short) assert.ok(Math.abs(value - 0.25) < 1e-6);
});

test("procedural recipes are deterministic, bounded and cached", () => {
  const names = synthNames();
  assert.ok(names.length >= 60, `${names.length} recipes`);
  assert.equal(SYNTH_RATE, 44100);
  for (const name of names) {
    const samples = renderSynth(name);
    assert.ok(samples instanceof Float32Array && samples.length > 0, `${name} renders`);
    assert.equal(renderSynth(name), samples, `${name} is cached`);
    let peak = 0;
    for (let i = 0; i < samples.length; i += 1) {
      assert.ok(Number.isFinite(samples[i]), `${name} sample ${i}`);
      peak = Math.max(peak, Math.abs(samples[i]));
    }
    assert.ok(peak > 0.2 && peak <= 0.95, `${name} peak ${peak}`);
    if (!synthLoops(name)) continue;
    let inner = 0;
    for (let i = 1; i < samples.length; i += 1) inner = Math.max(inner, Math.abs(samples[i] - samples[i - 1]));
    assert.ok(Math.abs(samples[0] - samples[samples.length - 1]) <= inner * 1.05, `${name} loops without a step`);
  }
  assert.equal(renderSynth("no-such-recipe"), null);
});

test("the reverb impulse is a decaying decorrelated stereo tail", () => {
  const [left, right] = renderImpulse(44100);
  assert.equal(left.length, right.length);
  assert.ok(left.length > 44100, "longer than a second");
  assert.equal(renderImpulse(44100)[0], left);
  const head = energyOf(left.subarray(0, 22050));
  const tail = energyOf(left.subarray(left.length - 22050));
  assert.ok(head > tail * 100, `tail energy ${tail} against head ${head}`);
  assert.ok(energyOf(left) > 0.05 && energyOf(left) < 1, `impulse energy ${energyOf(left)}`);
  let cross = 0;
  for (let i = 0; i < left.length; i += 1) cross += left[i] * right[i];
  assert.ok(Math.abs(cross) / Math.sqrt(energyOf(left) * energyOf(right)) < 0.2, "channels are decorrelated");
  assert.equal(left[0], 0);
});

test("guns, armour hits and enemy rail fire choose cues by their event fields", () => {
  assert.equal(cueForEvent({ type: "shot-fired", source: "player", lob: true }), "heavy-shot");
  assert.equal(cueForEvent({ type: "shot-fired", source: "enemy", heavy: true }), "enemy-shot");
  assert.equal(cueForEvent({ type: "enemy-shot-fired", special: "rail", source: "enemy" }), "rail-crack");
  assert.equal(cueForEvent({ type: "enemy-shot-fired" }), "enemy-shot");
  assert.equal(cueForEvent({ type: "armour-hit", multiplier: 1, damage: 2, ricochet: false }), "armour-pierce");
  assert.equal(cueForEvent({ type: "armour-hit", multiplier: 1.5, damage: 3, ricochet: false }), "weak-hit");
  assert.equal(cueForEvent({ type: "armour-hit", multiplier: 0, damage: 0, ricochet: false, collar: true }), "tank-clank");
  assert.equal(cueForEvent({ type: "armour-hit", multiplier: 0, damage: 0, ricochet: true }), null);
  assert.equal(cueForEvent({ type: "armour-hit" }), "tank-clank");
  assert.equal(cueForEvent({ type: "tank-hit", cause: "shell", damage: 2, blocked: false }), null);
  assert.equal(cueForEvent({ type: "tank-hit", cause: "shell", damage: 0, blocked: true }), "tank-clank");
  assert.equal(cueForEvent({ type: "tank-hit", cause: "beam", damage: 3, blocked: false }), "armour-pierce");
  assert.equal(cueForEvent({ type: "tank-hit", cause: "splash", damage: 1, blocked: false }), "tank-clank");
  assert.equal(cueForEvent({ type: "tank-hit", weak: true }), "weak-hit");
  assert.equal(cueForEvent({ type: "tank-hit" }), "tank-clank");
  const audio = makeAudio();
  audio.unlock();
  assert.deepEqual(
    audio.playEvents([
      { type: "armour-hit", multiplier: 0, damage: 0, ricochet: true },
      { type: "shell-ricochet", speed: 20 },
    ]),
    ["ricochet-ping"],
  );
  assert.deepEqual(
    audio.playEvents([
      { type: "armour-hit", multiplier: 1, damage: 2, ricochet: false },
      { type: "tank-hit", cause: "shell", damage: 2, blocked: false },
    ]),
    ["armour-pierce"],
  );
  assert.ok(CUE_PRIORITY["armour-pierce"] > CUE_PRIORITY["tank-clank"]);
  assert.ok(CUE_PRIORITY["armour-pierce"] < CUE_PRIORITY["weak-hit"]);
});

test("cannon fire hits within five milliseconds, carries low end and scales with the gun", async () => {
  const options = { seconds: 1.4, random: () => 0.5 };
  const player = (await renderEvents([{ type: "shot-fired" }], options)).buffer.getChannelData(0);
  const heavy = (await renderEvents([{ type: "shot-fired", lob: true }], options)).buffer.getChannelData(0);
  const enemy = (await renderEvents([{ type: "shot-fired", source: "enemy" }], options)).buffer.getChannelData(0);
  const rail = (await renderEvents([{ type: "shot-fired", special: "rail" }], options)).buffer.getChannelData(0);
  for (const [name, samples] of [["player", player], ["heavy", heavy], ["enemy", enemy], ["rail", rail]]) {
    assert.ok(attackSeconds(samples) <= 0.005, `${name} shot attack ${attackSeconds(samples)}`);
    assert.ok(lowShare(samples) > 0.4, `${name} shot low-end share ${lowShare(samples)}`);
  }
  assert.ok(energyOf(heavy) > energyOf(player) * 2, "the heavy gun outweighs the main gun");
  assert.ok(energyOf(player) > energyOf(enemy) * 1.5, "the main gun outweighs enemy fire");
  assert.ok(rmsBetween(heavy, 0.3, 0.5) > rmsBetween(player, 0.3, 0.5) * 2, "the heavy gun rings longer");
  assert.ok(spectralCentroid(rail, 44100, { offset: 441 }) > spectralCentroid(heavy, 44100, { offset: 441 }) * 1.5, "the rail shot is brighter");
});

test("a ricochet rings high while a penetration lands low", async () => {
  const options = { seconds: 0.9, random: () => 0.5 };
  const ricochet = (await renderEvents([{ type: "shell-ricochet", speed: 16 }], options)).buffer.getChannelData(0);
  const pierce = (await renderEvents([{ type: "armour-hit", multiplier: 1, damage: 2, ricochet: false }], options)).buffer.getChannelData(0);
  const ricochetCentroid = spectralCentroid(ricochet, 44100, { offset: 441 });
  const pierceCentroid = spectralCentroid(pierce, 44100, { offset: 441 });
  assert.ok(ricochetCentroid > pierceCentroid * 3, `ricochet ${ricochetCentroid} against penetration ${pierceCentroid}`);
  assert.ok(lowShare(ricochet) < 0.05, `ricochet low-end share ${lowShare(ricochet)}`);
  assert.ok(lowShare(pierce) > 0.3, `penetration low-end share ${lowShare(pierce)}`);
});

test("explosions scale from a mine to a tank to a boss", async () => {
  const options = { seconds: 2.4, random: () => 0.5 };
  const mine = (await renderEvents([{ type: "mine-detonated" }], options)).buffer.getChannelData(0);
  const barrel = (await renderEvents([{ type: "prop-triggered", kind: "barrel", state: "spent", blast: 3 }], options)).buffer.getChannelData(0);
  const tank = (await renderEvents([{ type: "tank-destroyed", target: { variant: "basic" } }], options)).buffer.getChannelData(0);
  const dump = (await renderEvents([{ type: "prop-triggered", kind: "ammo-dump", state: "spent", blast: 5 }], options)).buffer.getChannelData(0);
  const boss = (await renderEvents([{ type: "boss-destroyed" }], options)).buffer.getChannelData(0);
  assert.ok(energyOf(tank) > energyOf(mine) * 1.3, "a tank kill outweighs a mine");
  assert.ok(energyOf(dump) > energyOf(barrel) * 1.3, "an ammo dump outweighs a barrel");
  assert.ok(energyOf(boss) > energyOf(tank) * 2, "a boss kill outweighs a tank kill");
  assert.ok(rmsBetween(boss, 1, 1.5) > rmsBetween(tank, 1, 1.5) * 3, "the boss blast rolls on longer");
  for (const samples of [mine, barrel, tank, dump, boss]) assert.ok(lowShare(samples) > 0.5, "blasts are low-heavy");
});
