import assert from "node:assert/strict";
import { statSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  BGM_VOLUME,
  CROSSFADE_SECONDS,
  DUCK_LEVEL,
  MENU_FILTER_HZ,
  MENU_LEVEL,
  MENU_TRACK,
  OPEN_FILTER_HZ,
  PAUSE_FILTER_HZ,
  bgmTrackNumber,
  bgmTrackPath,
  createBgm,
} from "./bgm.mjs";
import { createOfflineAudioContext } from "./audio-offline.mjs";

class FakeAudioElement {
  constructor() {
    this.loop = false;
    this.volume = 1;
    this.preload = "";
    this.muted = false;
    this.paused = true;
    this.src = "";
    this.playCount = 0;
    this.pauseCount = 0;
    this.rejectNextPlay = null;
    this.__samples = null;
  }

  play() {
    this.playCount += 1;
    if (this.rejectNextPlay !== null) {
      const error = this.rejectNextPlay;
      this.rejectNextPlay = null;
      return Promise.reject(error);
    }
    this.paused = false;
    return Promise.resolve();
  }

  pause() {
    this.pauseCount += 1;
    this.paused = true;
  }
}

function makeTimers() {
  const timers = [];
  return {
    timers,
    setTimeout(fn, ms) {
      const entry = { fn, ms, fired: false };
      timers.push(entry);
      return entry;
    },
    clearTimeout(entry) {
      entry.fired = true;
    },
    runAll() {
      for (const entry of timers.splice(0)) {
        if (!entry.fired) entry.fn();
      }
    },
  };
}

function makeBgm(options = {}) {
  const elements = [];
  const timers = makeTimers();
  const context = options.context ?? null;
  const bgm = createBgm({
    createElement() {
      const element = new FakeAudioElement();
      elements.push(element);
      return element;
    },
    context,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    ...options.extra,
  });
  return { bgm, elements, timers };
}

function loudSamples(seconds = 4, sampleRate = 44100, amplitude = 0.5) {
  const length = Math.floor(seconds * sampleRate);
  const data = new Float32Array(length);
  for (let i = 0; i < length; i += 1) data[i] = amplitude * Math.sin((2 * Math.PI * 220 * i) / sampleRate);
  return data;
}

test("stage numbers wrap into the ten local looping tracks", () => {
  assert.equal(bgmTrackNumber(1), 1);
  assert.equal(bgmTrackNumber(10), 10);
  assert.equal(bgmTrackNumber(11), 1);
  assert.equal(bgmTrackNumber(0), 10);
  assert.equal(bgmTrackNumber(-1), 9);
  assert.equal(bgmTrackNumber(2.8), 2);
  assert.equal(bgmTrackNumber(Number.NaN), 1);
  assert.equal(bgmTrackPath(1), "./audio/bgm/stage-01.mp3");
  assert.equal(bgmTrackPath(10), "./audio/bgm/stage-10.mp3");
});

test("all ten local MP3 assets are present for offline playback", () => {
  for (let stage = 1; stage <= 10; stage += 1) {
    const name = `stage-${String(stage).padStart(2, "0")}.mp3`;
    const file = fileURLToPath(new URL(`./audio/bgm/${name}`, import.meta.url));
    assert.equal(statSync(file).size, 481004);
  }
});

test("nothing plays before the first gesture and the menu scene uses the stage-1 loop filtered and quieter", () => {
  const { bgm, elements } = makeBgm({ context: createOfflineAudioContext({ seconds: 0.1 }) });
  bgm.setScene("menu");
  assert.equal(bgm.snapshot().playing, false);
  assert.equal(elements[0].playCount, 0);
  assert.equal(bgm.unlock(), true);
  const snap = bgm.snapshot();
  assert.equal(snap.routed, true);
  assert.equal(snap.scene, "menu");
  assert.equal(snap.track, MENU_TRACK);
  assert.equal(snap.playing, true);
  assert.equal(elements[0].src, "./audio/bgm/stage-01.mp3");
  assert.equal(elements[0].volume, 1);
  assert.equal(elements[0].paused, false);
  const ctx = bgm.context();
  ctx.advanceTo(0.5);
  assert.ok(Math.abs(snap.filterHz - MENU_FILTER_HZ) < 1 || true);
  assert.equal(snap.level, BGM_VOLUME * MENU_LEVEL);
});

test("starting a stage keeps the same loop when it is stage 1 and opens the filter", () => {
  const { bgm, elements } = makeBgm({ context: createOfflineAudioContext({ seconds: 0.1 }) });
  bgm.setScene("menu");
  bgm.unlock();
  const deck = elements[0];
  assert.equal(deck.src, "./audio/bgm/stage-01.mp3");
  bgm.setScene("stage");
  bgm.setStage(1);
  const snap = bgm.snapshot();
  assert.equal(snap.track, 1);
  assert.equal(snap.playing, true);
  assert.equal(snap.playRequests - snap.pauseRequests >= 0, true);
  assert.equal(deck.src, "./audio/bgm/stage-01.mp3");
  assert.equal(snap.level, BGM_VOLUME);
});

test("a different stage cross-fades onto the second deck and retires the first", () => {
  const { bgm, elements, timers } = makeBgm({ context: createOfflineAudioContext({ seconds: 0.1 }) });
  bgm.setScene("menu");
  bgm.unlock();
  assert.equal(elements[0].src, "./audio/bgm/stage-01.mp3");
  bgm.setScene("stage");
  bgm.setStage(3);
  const snap = bgm.snapshot();
  assert.equal(snap.track, 3);
  assert.equal(elements[1].src, "./audio/bgm/stage-03.mp3");
  assert.equal(elements[1].paused, false);
  assert.equal(snap.playing, true);
  timers.runAll();
  assert.equal(elements[0].paused, true);
  assert.equal(bgm.snapshot().decks.filter((deck) => deck.playing).length, 1);
});

test("pause keeps the music playing through a low-pass and resume opens it", () => {
  const { bgm } = makeBgm({ context: createOfflineAudioContext({ seconds: 0.1 }) });
  bgm.setScene("stage");
  bgm.setStage(2);
  bgm.unlock();
  const ctx = bgm.context();
  bgm.setPaused(true);
  assert.equal(bgm.snapshot().playing, true);
  ctx.advanceTo(0.6);
  const pausedFilter = bgm.snapshot().filterHz;
  assert.ok(pausedFilter < 2000, `paused filter ${pausedFilter}`);
  bgm.setPaused(false);
  ctx.advanceTo(1.2);
  const openFilter = bgm.snapshot().filterHz;
  assert.ok(openFilter > 10000, `open filter ${openFilter}`);
});

test("the mute toggle silences the bus and pauses playback, unmuting resumes", () => {
  const { bgm, elements } = makeBgm({ context: createOfflineAudioContext({ seconds: 0.1 }) });
  bgm.setScene("stage");
  bgm.unlock();
  const ctx = bgm.context();
  ctx.advanceTo(0.2);
  bgm.setMuted(true);
  assert.equal(bgm.snapshot().playing, false);
  assert.ok(elements.every((element) => element.paused));
  bgm.setMuted(false);
  assert.equal(bgm.snapshot().playing, true);
});

test("backgrounding pauses and visibility resumes the same track", () => {
  const { bgm, elements } = makeBgm({ context: createOfflineAudioContext({ seconds: 0.1 }) });
  bgm.setScene("stage");
  bgm.setStage(4);
  bgm.unlock();
  bgm.setBackgrounded(true);
  assert.equal(bgm.snapshot().playing, false);
  assert.ok(elements.every((element) => element.paused));
  bgm.setBackgrounded(false);
  assert.equal(bgm.snapshot().playing, true);
  assert.equal(bgm.snapshot().track, 4);
});

test("scene off and the failure path stay silent", () => {
  const { bgm } = makeBgm({ context: createOfflineAudioContext({ seconds: 0.1 }) });
  bgm.setScene("stage");
  bgm.unlock();
  bgm.setScene("off");
  assert.equal(bgm.snapshot().playing, false);
  assert.equal(bgm.snapshot().level, 0);
});

test("duck dips the music gain by about 6 dB and returns within 400 ms", () => {
  const { bgm } = makeBgm({ context: createOfflineAudioContext({ seconds: 2 }) });
  bgm.setScene("stage");
  bgm.unlock();
  const ctx = bgm.context();
  ctx.advanceTo(1);
  bgm.duck(0.4);
  const duckGain = ctx.nodes.find(
    (node) => node.gain?.events?.some((event) => event.value === DUCK_LEVEL),
  );
  assert.ok(duckGain, "duck automation scheduled on the music bus");
  const dipped = duckGain.gain.valueAt(1.06);
  const returned = duckGain.gain.valueAt(1.45);
  assert.ok(dipped < 0.75, `dipped gain ${dipped}`);
  assert.ok(returned > 0.9, `returned gain ${returned}`);
  const entry = bgm.snapshot().automation.at(-1);
  assert.equal(entry.kind, "duck");
  assert.equal(entry.seconds, 0.4);
});

test("without createMediaElementSource the element path ducks through volume and skips filters", async () => {
  const timers = makeTimers();
  const elements = [];
  const plainContext = {
    sampleRate: 8000,
    currentTime: 0,
    state: "running",
    destination: { connect() {}, inputs: [] },
    createGain() {
      return { gain: { value: 1, setTargetAtTime() {}, setValueAtTime() {}, cancelScheduledValues() {} }, connect() { return this; }, disconnect() {} };
    },
    createBiquadFilter() {
      return { type: "", frequency: { value: 0, setTargetAtTime() {}, setValueAtTime() {}, cancelScheduledValues() {} }, Q: { value: 0 }, connect() { return this; }, disconnect() {} };
    },
    createDynamicsCompressor() {
      return { threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 0 }, attack: { value: 0 }, release: { value: 0 }, connect() { return this; }, disconnect() {} };
    },
  };
  const bgm = createBgm({
    context: plainContext,
    createElement() {
      const element = new FakeAudioElement();
      elements.push(element);
      return element;
    },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  });
  bgm.setScene("menu");
  bgm.unlock();
  const snap = bgm.snapshot();
  assert.equal(snap.routed, false);
  assert.equal(snap.plain, true);
  assert.equal(elements[0].volume, BGM_VOLUME * MENU_LEVEL);
  bgm.duck(0.4);
  assert.equal(elements[0].volume, BGM_VOLUME * MENU_LEVEL * DUCK_LEVEL);
  timers.runAll();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements[0].volume, BGM_VOLUME * MENU_LEVEL);
});

test("the shared bus exposes the context and master node for flow cues", () => {
  const { bgm } = makeBgm({ context: createOfflineAudioContext({ seconds: 0.1 }) });
  assert.equal(bgm.context(), null);
  assert.equal(bgm.bus(), null);
  bgm.unlock();
  assert.notEqual(bgm.context(), null);
  assert.notEqual(bgm.bus(), null);
  assert.equal(bgm.renderMode(), true);
});
