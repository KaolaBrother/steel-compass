import assert from "node:assert/strict";
import test from "node:test";
import { createAudio } from "./audio.mjs";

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
    this.disconnected = false;
  }

  connect(node) {
    this.connections.push(node);
    return node;
  }

  disconnect() {
    this.disconnected = true;
  }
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

test("unlock creates a running context and playEvents stays silent before it", () => {
  const audio = makeAudio();
  audio.playEvents([{ type: "shot-fired" }]);
  assert.equal(audio.snapshot().voices, 0);
  assert.equal(audio.snapshot().contextState, "none");
  assert.equal(audio.unlock(), true);
  assert.equal(audio.snapshot().contextState, "running");
  assert.equal(audio.snapshot().gestureSeen, true);
});

test("each event group maps to a distinct cue and repeats dedupe per batch", () => {
  const audio = makeAudio();
  audio.unlock();
  audio.playEvents([
    { type: "shot-fired" },
    { type: "shot-fired" },
    { type: "enemy-shot-fired" },
    { type: "missile-launched" },
    { type: "brick-hit" },
    { type: "wall-destroyed" },
    { type: "tank-destroyed" },
    { type: "boss-destroyed" },
    { type: "bomb-exploded" },
    { type: "bonus-collected" },
    { type: "game-over" },
    { type: "enemy-spawned" },
  ]);
  assert.equal(audio.snapshot().voices, 7);
});

test("a boss missile warning plays its own cue once per warning and stays mute-aware", () => {
  const audio = makeAudio();
  audio.unlock();
  audio.playEvents([{ type: "missile-warning-started" }, { type: "missile-warning-started" }]);
  assert.equal(audio.snapshot().voices, 1);
  const built = liveContext().sources.length;
  assert.equal(built, 2);
  audio.setMuted(true);
  audio.playEvents([{ type: "missile-warning-started" }]);
  assert.equal(liveContext().sources.length, built);
  audio.setMuted(false);
  audio.playEvents([{ type: "missile-warning-started" }]);
  assert.equal(audio.snapshot().recent.at(-1), "warning");
});

test("a missile wall impact uses the destroy cue", () => {
  const audio = makeAudio();
  audio.unlock();
  audio.playEvents([{ type: "missile-wall-impact" }]);
  assert.equal(audio.snapshot().voices, 1);
});

test("unmapped event types produce no voices", () => {
  const audio = makeAudio();
  audio.unlock();
  audio.playEvents([{ type: "game-over" }, { type: "level-complete" }, { type: "direction" }, { type: "commit-error" }]);
  assert.equal(audio.snapshot().voices, 0);
});

test("muted audio drops events without building voices", () => {
  const audio = makeAudio();
  audio.unlock();
  audio.setMuted(true);
  assert.equal(audio.muted, true);
  audio.playEvents([{ type: "shot-fired" }, { type: "bonus-collected" }]);
  assert.equal(audio.snapshot().voices, 0);
  assert.equal(liveContext().sources.length, 0);
  audio.setMuted(false);
  audio.playEvents([{ type: "shot-fired" }]);
  assert.equal(audio.snapshot().voices, 1);
});

test("overlapping rapid fire stays bounded per cue and in total", () => {
  const audio = makeAudio();
  audio.unlock();
  for (let i = 0; i < 10; i += 1) audio.playEvents([{ type: "shot-fired" }]);
  assert.equal(audio.snapshot().voices, 4);
  for (let i = 0; i < 10; i += 1) audio.playEvents([{ type: "brick-hit" }]);
  assert.equal(audio.snapshot().voices, 10);
  for (let i = 0; i < 10; i += 1) audio.playEvents([{ type: "tank-destroyed" }]);
  for (let i = 0; i < 10; i += 1) audio.playEvents([{ type: "boss-destroyed" }]);
  for (let i = 0; i < 10; i += 1) audio.playEvents([{ type: "bonus-collected" }]);
  for (let i = 0; i < 10; i += 1) audio.playEvents([{ type: "missile-launched" }]);
  assert.equal(audio.snapshot().voices, 20);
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

test("voices detach when their sources end", () => {
  const audio = makeAudio();
  audio.unlock();
  audio.playEvents([{ type: "bonus-collected" }]);
  assert.equal(audio.snapshot().voices, 1);
  for (const source of liveContext().sources) source.onended?.();
  assert.equal(audio.snapshot().voices, 0);
});
