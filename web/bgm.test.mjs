import assert from "node:assert/strict";
import { statSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { BGM_VOLUME, bgmTrackNumber, bgmTrackPath, createBgm } from "./bgm.mjs";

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

function makeBgm() {
  const elements = [];
  const bgm = createBgm({
    createElement() {
      const element = new FakeAudioElement();
      elements.push(element);
      return element;
    },
  });
  return {
    bgm,
    element() {
      assert.equal(elements.length, 1);
      return elements[0];
    },
  };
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
  for (let stage = 1; stage <= 10; stage += 1) {
    assert.match(bgmTrackPath(stage), /^\.\/audio\/bgm\/stage-\d\d\.mp3$/);
  }
});

test("all ten local MP3 assets are present for offline playback", () => {
  for (let stage = 1; stage <= 10; stage += 1) {
    const name = `stage-${String(stage).padStart(2, "0")}.mp3`;
    const file = fileURLToPath(new URL(`./audio/bgm/${name}`, import.meta.url));
    const stat = statSync(file);
    assert.equal(stat.size, 481004);
  }
});

test("playback waits for the first user gesture and configures a quiet loop", () => {
  const { bgm, element } = makeBgm();
  bgm.setStage(1);
  bgm.setActive(true);
  assert.equal(element().playCount, 0);
  assert.equal(element().loop, true);
  assert.equal(element().volume, BGM_VOLUME);
  assert.equal(element().preload, "auto");
  assert.equal(element().src, "./audio/bgm/stage-01.mp3");
  assert.equal(bgm.unlock(), true);
  assert.equal(element().playCount, 1);
  assert.equal(element().paused, false);
  assert.equal(bgm.snapshot().playing, true);
});

test("entering a new stage switches the track and restarts playback", () => {
  const { bgm, element } = makeBgm();
  bgm.setStage(3);
  bgm.setActive(true);
  bgm.unlock();
  assert.equal(element().src, "./audio/bgm/stage-03.mp3");
  assert.equal(element().playCount, 1);
  bgm.setStage(4);
  assert.equal(element().src, "./audio/bgm/stage-04.mp3");
  assert.equal(element().playCount, 2);
  assert.equal(element().paused, false);
  assert.equal(bgm.snapshot().stage, 4);
});

test("leaving the playing screen pauses and returning resumes the same track", () => {
  const { bgm, element } = makeBgm();
  bgm.setStage(2);
  bgm.setActive(true);
  bgm.unlock();
  bgm.setActive(false);
  assert.equal(element().pauseCount, 1);
  assert.equal(element().paused, true);
  assert.equal(bgm.snapshot().playing, false);
  bgm.setActive(true);
  assert.equal(element().playCount, 2);
  assert.equal(element().src, "./audio/bgm/stage-02.mp3");
  assert.equal(element().paused, false);
});

test("backgrounding pauses and visibility return resumes", () => {
  const { bgm, element } = makeBgm();
  bgm.setActive(true);
  bgm.unlock();
  bgm.setBackgrounded(true);
  assert.equal(element().pauseCount, 1);
  assert.equal(element().paused, true);
  bgm.setBackgrounded(false);
  assert.equal(element().playCount, 2);
  assert.equal(element().paused, false);
});

test("the shared mute toggle pauses the music and unmuting resumes it", () => {
  const { bgm, element } = makeBgm();
  bgm.setActive(true);
  bgm.unlock();
  bgm.setMuted(true);
  assert.equal(element().muted, true);
  assert.equal(element().pauseCount, 1);
  assert.equal(element().paused, true);
  bgm.setMuted(false);
  assert.equal(element().muted, false);
  assert.equal(element().playCount, 2);
  assert.equal(element().paused, false);
});

test("autoplay rejections are captured without escaping as unhandled rejections", async () => {
  const { bgm, element } = makeBgm();
  bgm.setActive(true);
  element().rejectNextPlay = new Error("gesture required");
  bgm.unlock();
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(bgm.snapshot().lastError, /gesture required/);
  assert.equal(element().paused, true);
  bgm.unlock();
  assert.equal(element().playCount, 2);
  assert.equal(element().paused, false);
});
