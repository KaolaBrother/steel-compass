import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { BOSS_KINDS } from "../slice/bosses.mjs";
import { createOfflineAudioContext } from "./audio-offline.mjs";
import { BGM_VOLUME, CHUNK_FRAMES, DUCK_LEVEL, EDGE_FRAMES, SEAM_SECONDS, TALK_LEVEL, chunkPlan, createBgm } from "./bgm.mjs";
import { FRAME_SAMPLES, cutFrames, indexFrames } from "./mp3-frames.mjs";
import { SCORE, battleCue, chapterTracks, cueOf, scorePath, stageCues } from "./score.mjs";

const FRAME_BYTES = 576;
const FRAME_SECONDS = FRAME_SAMPLES / 48000;

function reel(frames) {
  const bytes = new Uint8Array(frames * FRAME_BYTES);
  for (let k = 0; k < frames; k += 1) bytes.set([0xff, 0xfb, 0xb4, 0x00, k >> 8, k & 0xff], k * FRAME_BYTES);
  return bytes;
}

const PIECES = Object.freeze({
  long: { file: "long.mp3", from: 2.4, to: null, join: 0.48, level: 1, enter: 1, once: false },
  other: { file: "other.mp3", from: 0, to: null, join: 0.48, level: 0.5, enter: 0.6, once: false },
  short: { file: "short.mp3", from: 0, to: null, join: 0.48, level: 1, enter: 0.6, once: true },
  gone: { file: "gone.mp3", from: 0, to: null, join: 0.48, level: 1, enter: 0.6, once: false },
  torn: { file: "torn.mp3", from: 0, to: null, join: 0.48, level: 1, enter: 0.6, once: false },
});

const FILES = { "long.mp3": reel(1000), "other.mp3": reel(700), "short.mp3": reel(120), "torn.mp3": new Uint8Array(400) };

async function settle() {
  for (let k = 0; k < 4; k += 1) await new Promise((resolve) => setImmediate(resolve));
}

function booth(extra = {}) {
  const context = createOfflineAudioContext({ sampleRate: 48000, seconds: 0.1 });
  const timers = new Set();
  const asked = [];
  const decoded = [];
  context.state = "running";
  context.decodeAudioData = async (buffer) => {
    const bytes = new Uint8Array(buffer);
    const { count } = indexFrames(bytes);
    decoded.push(count);
    const out = context.createBuffer(2, 8, 48000);
    out.firstFrame = (bytes[4] << 8) | bytes[5];
    out.frames = count;
    return out;
  };
  const bgm = createBgm({
    score: PIECES,
    context,
    fetch: async (path) => {
      const file = path.split("/").at(-1);
      asked.push(path);
      const bytes = FILES[file];
      return bytes ? { ok: true, arrayBuffer: async () => bytes.slice().buffer } : { ok: false, status: 404 };
    },
    setTimeout(fn, ms) {
      const entry = { fn, at: context.currentTime + ms / 1000 };
      timers.add(entry);
      return entry;
    },
    clearTimeout: (entry) => timers.delete(entry),
    ...extra,
  });
  return {
    bgm,
    context,
    asked,
    decoded,
    timers,
    async run(seconds) {
      const until = context.currentTime + seconds;
      await settle();
      for (;;) {
        const due = [...timers].filter((entry) => entry.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        timers.delete(due);
        context.advanceTo(Math.max(context.currentTime, due.at));
        due.fn();
        await settle();
      }
      context.advanceTo(until);
      await settle();
    },
    laid: () => context.sources.map((source) => ({ at: source.startedAt, until: source.stoppedAt, from: source.buffer.firstFrame * FRAME_SECONDS + source.offset })),
  };
}

test("an MP3 is cut at its frames, with or without a leading tag", () => {
  const bytes = reel(20);
  const index = indexFrames(bytes);
  assert.deepEqual([index.count, index.rate, index.offsets[3]], [20, 48000, 3 * FRAME_BYTES]);
  assert.equal(indexFrames(new Uint8Array(cutFrames(bytes, index, 5, 9))).count, 4);
  const tagged = new Uint8Array(10 + 200 + bytes.length);
  tagged.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 1, 72]);
  tagged.set(bytes, 210);
  assert.equal(indexFrames(tagged).offsets[0], 210);
  assert.equal(indexFrames(tagged).count, 20);
  assert.throws(() => indexFrames(new Uint8Array(500)));
});

test("a piece is planned as chunks that meet, and no chunk is too short to prepare the next one", () => {
  const index = indexFrames(FILES["long.mp3"]);
  const plan = chunkPlan(index, PIECES.long);
  let from = 0;
  for (let k = 0; k < 12; k += 1) {
    const chunk = plan.chunk(from);
    assert.ok(chunk.seconds >= (CHUNK_FRAMES * FRAME_SECONDS) / 2, `chunk ${k} lasts ${chunk.seconds}`);
    assert.ok(chunk.last <= index.count);
    assert.ok(chunk.first === Math.max(0, from - EDGE_FRAMES));
    from = chunk.next;
  }
  assert.equal(plan.home, 100);
  assert.ok(Math.abs(plan.end + plan.join + EDGE_FRAMES * FRAME_SECONDS - index.count * FRAME_SECONDS) < 1e-9);
  const exact = chunkPlan(index, { ...PIECES.long, from: 2.41, to: 20.005 });
  const close = exact.chunk(700);
  assert.ok(Math.abs(700 * FRAME_SECONDS + close.seconds - 20.005) < 1e-9);
  const head = exact.chunk(close.next, close.skip);
  assert.ok(Math.abs(head.first * FRAME_SECONDS + head.lead - 2.41) < 1e-9, "the loop meets its points to the sample, not to the frame");
});

test("a long piece plays chunk after chunk without a hole and returns to its loop point under a cross-fade", async () => {
  const { bgm, run, laid, decoded } = booth();
  bgm.play("long");
  bgm.unlock();
  await run(70);
  const list = laid();
  let loops = 0;
  for (let k = 1; k < list.length; k += 1) {
    const [a, b] = [list[k - 1], list[k]];
    const moved = b.at - a.at;
    if (b.from > a.from) {
      assert.ok(Math.abs(b.from - a.from - moved) < 1e-6, `chunk ${k} carries on where the last one ends`);
      assert.ok(Math.abs(a.until - b.at - SEAM_SECONDS) < 1e-6);
    } else {
      loops += 1;
      assert.ok(Math.abs(b.from - PIECES.long.from) < 1e-6);
      assert.ok(Math.abs(a.until - b.at - PIECES.long.join) < 1e-6);
    }
  }
  assert.equal(loops, 3);
  assert.ok(Math.max(...decoded) * FRAME_SECONDS < 10, "never the whole piece at once");
  assert.ok(bgm.snapshot().laid <= 3);
});

test("nothing plays before the first gesture, and the piece asked for starts with it", async () => {
  const { bgm, run, asked, context } = booth();
  bgm.play("long");
  await run(1);
  assert.deepEqual([asked.length, bgm.snapshot().playing], [0, false]);
  assert.equal(bgm.unlock(), true);
  await run(1);
  assert.deepEqual(asked, [scorePath("long.mp3")]);
  assert.equal(bgm.snapshot().heard, "long");
  assert.equal(context.destination.inputs.length, 1);
});

test("a new piece takes over only when it is ready, and the old one fades out under it", async () => {
  const { bgm, run, context } = booth();
  bgm.play("long");
  bgm.unlock();
  await run(3);
  bgm.play("other");
  assert.equal(bgm.snapshot().heard, "long");
  await run(0.1);
  assert.equal(bgm.snapshot().heard, "other");
  await run(2);
  const live = context.sources.filter((source) => !source.ended);
  assert.ok(live.length > 0 && live.every((source) => source.buffer.firstFrame < 700));
  assert.equal(bgm.snapshot().laid, live.length);
});

test("a piece that is missing or broken leaves the one before it playing", async () => {
  const { bgm, run, asked } = booth();
  bgm.play("long");
  bgm.unlock();
  await run(1);
  for (const cue of ["gone", "torn"]) {
    bgm.play(cue);
    await run(8);
    assert.deepEqual([bgm.snapshot().heard, bgm.snapshot().playing], ["long", true], cue);
  }
  bgm.play("gone");
  await run(1);
  assert.equal(asked.filter((path) => path.endsWith("gone.mp3")).length, 1);
  bgm.play("long");
  await run(1);
  assert.equal(bgm.snapshot().heard, "long");
});

test("a short piece plays once and stays silent", async () => {
  const { bgm, run, context } = booth();
  bgm.play("short");
  bgm.unlock();
  await run(10);
  assert.equal(context.sources.length, 1);
  assert.equal(bgm.snapshot().playing, false);
  bgm.setMuted(true);
  bgm.setMuted(false);
  await run(5);
  assert.equal(context.sources.length, 1);
});

test("mute and a hidden page stop the piece, and it goes on from the same place", async () => {
  const { bgm, run, laid } = booth();
  bgm.play("long");
  bgm.unlock();
  await run(9);
  const before = bgm.snapshot().seconds;
  for (const [off, on] of [[() => bgm.setMuted(true), () => bgm.setMuted(false)], [() => bgm.setBackgrounded(true), () => bgm.setBackgrounded(false)]]) {
    off();
    assert.equal(bgm.snapshot().playing, false);
    await run(30);
    on();
    await run(0.05);
    assert.equal(bgm.snapshot().playing, true);
    assert.ok(Math.abs(laid().at(-2).from - before) < 0.2, `${laid().at(-2).from} against ${before}`);
  }
});

test("pause closes the filter, speech steps the music back and a heavy cue ducks it", async () => {
  const { bgm, run, context } = booth();
  bgm.play("long");
  bgm.unlock();
  await run(1);
  const filter = context.nodes.find((node) => node.type === "lowpass");
  bgm.setPaused(true);
  await run(1);
  assert.ok(filter.frequency.valueAt(context.currentTime) < 2000);
  bgm.setPaused(false);
  await run(1);
  assert.ok(filter.frequency.valueAt(context.currentTime) > 10000);
  const targets = context.nodes.flatMap((node) => node.gain?.events ?? []).map((event) => event.value);
  assert.ok(targets.includes(BGM_VOLUME));
  bgm.setTalking(true);
  bgm.duck();
  const after = context.nodes.flatMap((node) => node.gain?.events ?? []).map((event) => event.value);
  assert.ok(after.includes(BGM_VOLUME * TALK_LEVEL));
  assert.ok(after.includes(DUCK_LEVEL));
});

test("the music joins a shared mix on its context and otherwise keeps its own output", () => {
  const { context } = booth();
  const input = context.createGain();
  const shared = createBgm({ score: PIECES, fetch: async () => ({ ok: false }), mix: () => ({ context, input }) });
  shared.unlock();
  assert.deepEqual([shared.context(), shared.snapshot().mixed, input.inputs.length], [context, true, 1]);
  const own = booth({ mix: () => null });
  own.bgm.unlock();
  assert.equal(own.bgm.snapshot().mixed, false);
  assert.equal(own.context.destination.inputs.length, 1);
});

test("without an audio context the page runs on in silence", () => {
  const bgm = createBgm({ AudioContext: null, fetch: async () => ({ ok: false }) });
  bgm.play("title");
  assert.equal(bgm.unlock(), false);
  bgm.setMuted(true);
  bgm.setTalking(true);
  bgm.duck();
  assert.equal(bgm.snapshot().playing, false);
});

test("every piece of the score is an MP3 of independent frames that reaches its loop point", () => {
  for (const [cue, piece] of Object.entries(SCORE)) {
    const index = indexFrames(new Uint8Array(readFileSync(new URL(scorePath(piece.file), import.meta.url))));
    const seconds = index.count * index.frameSeconds;
    assert.equal(index.rate, 48000, cue);
    assert.ok(piece.from < seconds / 2 && (piece.to ?? 0) + piece.join <= seconds, cue);
    const bytes = readFileSync(new URL(scorePath(piece.file), import.meta.url));
    for (let k = 0; k < index.count; k += 1) {
      const side = index.offsets[k] + 4;
      assert.equal((bytes[side] << 1) | (bytes[side + 1] >> 7), 0, `${cue} frame ${k} needs no earlier frame`);
    }
  }
});

test("each chapter has two pieces of its own, neighbours differ, and each boss has one", () => {
  ARENA_REGISTRY.forEach((entry, k) => {
    assert.ok(chapterTracks(entry.chapter).includes(entry.track), `${entry.name} plays a piece of its chapter`);
    if (k > 0) assert.notEqual(entry.track, ARENA_REGISTRY[k - 1].track, entry.name);
  });
  for (const kind of Object.keys(BOSS_KINDS)) assert.ok(SCORE[`boss-${kind}`], kind);
});

test("the screen, the stage and the duel choose the piece", () => {
  const duel = { stage: "waiting", encounter: "train" };
  assert.equal(cueOf({ screen: "intro", track: 3 }), "title");
  assert.equal(cueOf({ screen: "scene", track: 3 }), "talk");
  assert.equal(cueOf({ screen: "play", track: 3 }), "battle-3");
  assert.equal(cueOf({ screen: "pick", track: 13 }), "battle-3");
  assert.equal(cueOf({ screen: "play", track: 3, duel }), "battle-3");
  for (const stage of ["incoming", "entrance", "fight", "break", "finale"]) assert.equal(cueOf({ screen: "paused", track: 3, duel: { ...duel, stage } }), "boss-train");
  assert.equal(cueOf({ screen: "play", track: 3, duel: { ...duel, stage: "done" } }), "battle-3");
  assert.equal(cueOf({ screen: "complete", track: 3, duel }), "victory");
  assert.equal(cueOf({ screen: "over", track: 3, duel }), "defeat");
  assert.equal(battleCue(Number.NaN), "battle-1");
  assert.deepEqual(ARENA_REGISTRY.filter((entry) => stageCues(entry).length > 4).map((entry) => [entry.number, stageCues(entry)[2]]), [[5, "boss-train"], [10, "boss-warden"], [15, "boss-hive"], [20, "boss-marshal"], [25, "boss-crown"]]);
});
