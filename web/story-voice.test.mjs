import assert from "node:assert/strict";
import test from "node:test";

import { createStorySwitches } from "./story/settings.mjs";
import { VOICE, createVoice } from "./story/voice.mjs";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function fakeParam(value = 1) {
  return {
    value,
    setValueAtTime(next) {
      this.value = next;
    },
    linearRampToValueAtTime(next) {
      this.value = next;
    },
    setTargetAtTime(next) {
      this.value = next;
    },
  };
}

function fakeContext(state = "running") {
  const context = {
    state,
    currentTime: 0,
    sources: [],
    gains: [],
    createGain() {
      const node = { context, gain: fakeParam(), connect() {}, disconnect() {} };
      context.gains.push(node);
      return node;
    },
    createBufferSource() {
      const node = {
        context,
        connect() {},
        disconnect() {},
        start(at, offset) {
          node.started = offset;
        },
        stop(at) {
          node.stopped = at;
        },
      };
      context.sources.push(node);
      return node;
    },
    decodeAudioData: async (bytes) => {
      if (bytes === "broken") throw new Error("no audio");
      return { bytes };
    },
  };
  return context;
}

function booth({ state = "running", files = { a: "a", b: "b", bad: "broken", "en/a": "a in English" }, lines = { a: {}, b: {}, bad: {}, gone: {} }, ...options } = {}) {
  const context = fakeContext(state);
  const asked = [];
  const talk = [];
  const fetch = async (path) => {
    asked.push(path);
    if (path.endsWith("manifest.json")) return lines === null ? { ok: false, status: 404 } : { ok: true, json: async () => ({ format: "mp3", lines }) };
    const id = path.slice(6, -4);
    return files[id] === undefined ? { ok: false, status: 404 } : { ok: true, arrayBuffer: async () => files[id] };
  };
  const mix = { open: true };
  const voice = createVoice({ mix: () => (mix.open ? { context, input: {} } : null), fetch, base: "voice/", onSpeak: (on) => talk.push(on), ...options });
  const play = async (id) => {
    voice.say(id);
    for (let k = 0; k < 6; k += 1) {
      await settle();
      voice.step();
    }
    return voice.step();
  };
  return { voice, context, asked, talk, mix, play };
}

test("a recording is fetched once, plays, tells the music and ends", async () => {
  const { voice, context, asked, talk, play } = booth();
  assert.equal(asked.length, 0);
  assert.equal(await play("a"), "on");
  assert.deepEqual(asked, ["voice/manifest.json", "voice/a.mp3"]);
  context.sources[0].onended();
  assert.equal(voice.step(), "done");
  assert.equal(await play("a"), "on");
  assert.equal(asked.length, 2);
  assert.deepEqual(talk, [true, false, true]);
});

test("a missing manifest, line or file leaves the text alone", async () => {
  const bare = booth({ lines: null });
  assert.equal(await bare.play("a"), "none");
  assert.equal(await bare.play("b"), "none");
  assert.deepEqual(bare.asked, ["voice/manifest.json"]);
  const { play, context, asked } = booth();
  assert.equal(await play("unknown"), "none");
  assert.deepEqual(asked, ["voice/manifest.json"]);
  assert.equal(await play("gone"), "none");
  assert.equal(await play("bad"), "none");
  assert.equal(context.sources.length, 0);
});

test("each recording plays at the level its line lists", async () => {
  const { voice, context, play } = booth({ lines: { a: { gain: 2.5 }, b: {} } });
  await play("a");
  assert.equal(context.gains.at(-1).gain.value, 2.5);
  await play("b");
  assert.equal(context.gains.at(-1).gain.value, 1);
  voice.stop();
});

test("the next line cuts the one before it and skipping stops the voice", async () => {
  const { voice, context, talk, play } = booth();
  await play("a");
  const first = context.sources[0];
  context.currentTime = 1;
  await play("b");
  assert.ok(first.stopped > 1);
  first.onended();
  assert.equal(voice.step(), "on");
  voice.stop();
  assert.equal(voice.step(), "none");
  assert.deepEqual(talk, [true, false, true, false]);
});

test("a line waits for the first gesture and then speaks", async () => {
  const { voice, context, mix, play } = booth({ state: "suspended" });
  mix.open = false;
  assert.equal(await play("a"), "wait");
  assert.equal(voice.locked(), true);
  mix.open = true;
  assert.equal(voice.locked(), true);
  context.state = "running";
  for (let k = 0; k < 3; k += 1) {
    voice.step();
    await settle();
  }
  assert.equal(voice.step(), "on");
  assert.equal(voice.locked(), false);
  assert.equal(await play("unknown"), "none");
  assert.equal(voice.locked(), false);
});

test("the pause screen holds the line and goes on from the same place", async () => {
  const { voice, context, play } = booth();
  await play("a");
  context.currentTime = 1.5;
  voice.setPaused(true);
  assert.equal(voice.step(), "wait");
  assert.equal(context.sources.length, 1);
  voice.setPaused(false);
  assert.equal(voice.step(), "on");
  assert.equal(context.sources[1].started, 1.5);
});

test("mute silences the voice and the switch asks for nothing", async () => {
  const muted = booth();
  await muted.play("a");
  muted.voice.setMuted(true);
  assert.equal(muted.context.gains[0].gain.value, 0);
  assert.equal(await muted.play("b"), "none");
  muted.voice.setMuted(false);
  assert.equal(muted.context.gains[0].gain.value, 1);
  const off = booth({ on: false });
  assert.equal(await off.play("a"), "none");
  assert.deepEqual(off.asked, []);
  off.voice.setOn(true);
  assert.equal(await off.play("a"), "on");
  off.voice.setOn(false);
  assert.equal(off.voice.step(), "none");
});

test("another language says the line again from its own folder, and a line it does not have is text only", async () => {
  const { voice, context, asked, play } = booth();
  await play("a");
  context.currentTime = 1;
  voice.setPaused(true);
  voice.setBase("voice/en/");
  assert.equal(voice.step(), "wait");
  voice.setPaused(false);
  for (let k = 0; k < 6; k += 1) {
    await settle();
    voice.step();
  }
  assert.equal(voice.step(), "on");
  assert.deepEqual([context.sources[1].buffer.bytes, context.sources[1].started], ["a in English", 0]);
  assert.deepEqual(asked, ["voice/manifest.json", "voice/a.mp3", "voice/en/manifest.json", "voice/en/a.mp3"]);
  assert.equal(await play("b"), "none");
  voice.setBase("voice/");
  assert.equal(await play("b"), "on");
  context.sources.at(-1).onended();
  voice.setBase("voice/en/");
  assert.deepEqual([voice.step(), asked.length], ["done", 6]);
});

test("the soft setting halves the voice and the row steps through on, soft and off", async () => {
  const { voice, context, play } = booth({ on: "soft" });
  await play("a");
  assert.equal(context.gains[0].gain.value, VOICE.soft);
  voice.setOn(true);
  assert.equal(context.gains[0].gain.value, 1);
  const element = () => ({ dataset: {}, children: [], attributes: {}, setAttribute(key, value) { this.attributes[key] = value; }, append(...nodes) { this.children.push(...nodes); }, addEventListener(type, run) { this.press = run; } });
  const values = { dialogue: true, voice: true, language: "zh" };
  const row = createStorySwitches({ createElement: element }, { read: (key) => values[key], onChange: (key, value) => { values[key] = value; } });
  const [, dialogue, button, language] = row.children;
  const seen = [button.textContent];
  for (let k = 0; k < 3; k += 1) {
    button.press();
    seen.push(button.textContent);
  }
  assert.deepEqual(seen, ["配音 开", "配音 轻", "配音 关", "配音 开"]);
  dialogue.press();
  assert.deepEqual([dialogue.textContent, values.dialogue], ["对白 关", false]);
  const spoken = [language.textContent];
  for (let k = 0; k < 2; k += 1) {
    language.press();
    spoken.push(language.textContent);
  }
  assert.deepEqual(spoken, ["语言 中文", "语言 English", "语言 中文"]);
});
