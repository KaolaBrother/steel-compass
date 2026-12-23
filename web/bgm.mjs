import { resolveAudioContextCtor } from "./audio.mjs";
import { cutFrames, indexFrames } from "./mp3-frames.mjs";
import { SCORE, scorePath } from "./score.mjs";

export const BGM_VOLUME = 0.4;
export const PAUSE_FILTER_HZ = 900;
export const OPEN_FILTER_HZ = 18000;
export const DUCK_LEVEL = 0.5012;
export const TALK_LEVEL = 0.4;
export const DUCK_SECONDS = 0.4;
export const FILTER_TAU = 0.08;
export const DUCK_TAU = 0.012;
export const CHUNK_FRAMES = 240;
export const EDGE_FRAMES = 3;
export const SEAM_SECONDS = 0.008;
const LEAD_SECONDS = 0.03;
const HALF_POWER = Math.SQRT1_2;
const LOG_LIMIT = 60;

export function chunkPlan(index, piece) {
  const { count, frameSeconds } = index;
  const join = piece.once ? 0 : piece.join;
  const last = (count - EDGE_FRAMES) * frameSeconds - join;
  const end = Math.min(last, piece.to ?? last);
  const home = Math.floor(piece.from / frameSeconds);
  return {
    end,
    home,
    join,
    chunk(from, skip = 0) {
      const closes = end - from * frameSeconds < CHUNK_FRAMES * 1.5 * frameSeconds;
      const to = closes ? end : (from + CHUNK_FRAMES) * frameSeconds;
      const tail = closes && join > 0 ? join : SEAM_SECONDS;
      const first = Math.max(0, from - EDGE_FRAMES);
      return {
        from,
        closes,
        first,
        last: Math.min(count, Math.ceil((to + tail) / frameSeconds) + EDGE_FRAMES),
        lead: (from - first) * frameSeconds + skip,
        seconds: to - from * frameSeconds - skip,
        tail,
        next: closes ? home : from + CHUNK_FRAMES,
        skip: closes ? piece.from - home * frameSeconds : 0,
      };
    },
  };
}

function shape(param, at, fadeIn, seconds, tail, joins) {
  param.setValueAtTime(0, at);
  if (joins.head) param.linearRampToValueAtTime(HALF_POWER, at + fadeIn / 2);
  param.linearRampToValueAtTime(1, at + fadeIn);
  param.setValueAtTime(1, at + seconds);
  if (joins.tail) param.linearRampToValueAtTime(HALF_POWER, at + seconds + tail / 2);
  param.linearRampToValueAtTime(0, at + seconds + tail);
}

export function createBgm(options = {}) {
  const score = options.score ?? SCORE;
  const AudioContextCtor = options.AudioContext ?? resolveAudioContextCtor();
  const suppliedContext = options.context ?? null;
  const volume = options.volume ?? BGM_VOLUME;
  const setTimer = options.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimeout ?? ((id) => clearTimeout(id));
  const fetcher = options.fetch ?? (typeof fetch === "function" ? fetch.bind(globalThis) : null);
  const sharedMix = typeof options.mix === "function" ? options.mix : null;
  const tapes = new Map();
  const log = [];
  let ctx = null;
  let master = null;
  let filter = null;
  let sceneGain = null;
  let duckGain = null;
  let mixed = false;
  let cue = null;
  let paused = false;
  let muted = false;
  let hidden = false;
  let talking = false;
  let unlocked = false;
  let deck = null;
  let coming = null;
  let place = null;
  let lastError = null;

  function note(kind, detail = {}) {
    log.push({ t: ctx === null ? 0 : ctx.currentTime, kind, ...detail });
    if (log.length > LOG_LIMIT) log.shift();
  }

  function ensureGraph() {
    if (ctx !== null) return true;
    const shared = sharedMix?.() ?? null;
    if (suppliedContext !== null) ctx = suppliedContext;
    else if (shared !== null) ctx = shared.context;
    else if (AudioContextCtor !== null) {
      try {
        ctx = new AudioContextCtor();
      } catch (err) {
        lastError = String(err?.message ?? err);
      }
    }
    if (ctx === null) return false;
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 4;
    compressor.ratio.value = 12;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.12;
    filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = OPEN_FILTER_HZ;
    filter.Q.value = 0.7;
    sceneGain = ctx.createGain();
    sceneGain.gain.value = 0;
    duckGain = ctx.createGain();
    duckGain.gain.value = 1;
    filter.connect(sceneGain);
    sceneGain.connect(duckGain);
    duckGain.connect(master);
    master.connect(compressor);
    mixed = shared !== null && shared.context === ctx;
    compressor.connect(mixed ? shared.input : ctx.destination);
    return true;
  }

  function tape(file) {
    if (!tapes.has(file)) {
      const entry = { status: "loading", bytes: null, index: null, ready: null };
      entry.ready = Promise.resolve()
        .then(() => fetcher(scorePath(file)))
        .then((response) => {
          if (response.ok === false) throw new Error(`${file}: ${response.status}`);
          return response.arrayBuffer();
        })
        .then((buffer) => {
          entry.bytes = new Uint8Array(buffer);
          entry.index = indexFrames(entry.bytes);
          entry.status = "ready";
        })
        .catch((err) => {
          entry.status = "failed";
          entry.bytes = null;
          lastError = String(err?.message ?? err);
          note("lost", { file });
        });
      tapes.set(file, entry);
    }
    return tapes.get(file);
  }

  function decode(bytes) {
    return new Promise((resolve, reject) => {
      const result = ctx.decodeAudioData(bytes, resolve, reject);
      result?.then?.(resolve, reject);
    });
  }

  function lay(d, chunk, buffer) {
    const now = ctx.currentTime;
    const at = d.next === null ? now + LEAD_SECONDS : Math.max(d.next, now + SEAM_SECONDS);
    const source = ctx.createBufferSource();
    const envelope = ctx.createGain();
    source.buffer = buffer;
    source.connect(envelope);
    envelope.connect(d.gain);
    shape(envelope.gain, at, d.fadeIn, chunk.seconds, chunk.tail, { head: d.joined, tail: chunk.closes && !d.piece.once });
    source.start(at, chunk.lead, chunk.seconds + chunk.tail);
    const laid = { at, from: chunk.from, until: at + chunk.seconds + chunk.tail, source, envelope };
    source.onended = () => {
      source.disconnect();
      envelope.disconnect();
      d.laid.delete(laid);
      if (!d.live && d.laid.size === 0) d.gain.disconnect();
    };
    d.laid.add(laid);
    d.next = at + chunk.seconds;
    d.frame = chunk.next;
    d.skip = chunk.skip;
    d.joined = chunk.closes;
    d.fadeIn = chunk.closes ? chunk.tail : SEAM_SECONDS;
    if (chunk.closes) note(d.piece.once ? "last" : "loop", { cue: d.cue, at: d.next });
    if (chunk.closes && d.piece.once) {
      d.done = true;
      return;
    }
    d.timer = setTimer(() => {
      d.timer = null;
      pump(d);
    }, Math.max(0, at - now) * 1000);
  }

  function pump(d) {
    const chunk = d.plan.chunk(d.frame, d.skip);
    return decode(cutFrames(d.tape.bytes, d.tape.index, chunk.first, chunk.last)).then(
      (buffer) => {
        if (d.live) lay(d, chunk, buffer);
      },
      (err) => {
        lastError = String(err?.message ?? err);
        d.tape.status = "failed";
        note("lost", { file: d.piece.file });
        throw err;
      },
    ).catch(() => {
      d.done = true;
    });
  }

  function placeOf(d) {
    const now = ctx.currentTime;
    let best = null;
    for (const laid of d.laid) if (laid.at <= now && (best === null || laid.at > best.at)) best = laid;
    return best === null ? d.start : best.from + Math.floor((now - best.at) / d.tape.index.frameSeconds);
  }

  function halt(d, seconds = 0) {
    d.live = false;
    if (d.timer !== null) clearTimer(d.timer);
    d.timer = null;
    const at = ctx.currentTime + seconds;
    for (const laid of d.laid) {
      try {
        laid.source.stop(at);
      } catch {}
    }
  }

  function fade(param, target, seconds) {
    const at = ctx.currentTime;
    param.cancelScheduledValues(at);
    param.setValueAtTime(param.value, at);
    param.linearRampToValueAtTime(target, at + seconds);
  }

  function begin(next, from) {
    const piece = score[next];
    const entry = tape(piece.file);
    const wait = { cue: next };
    coming = wait;
    entry.ready.then(() => {
      if (coming !== wait || entry.status !== "ready") return null;
      const plan = chunkPlan(entry.index, piece);
      const start = Math.min(from, Math.floor(plan.end / entry.index.frameSeconds) - 1);
      const d = { cue: next, piece, tape: entry, plan, start, frame: start, skip: 0, next: null, fadeIn: SEAM_SECONDS, joined: false, gain: ctx.createGain(), laid: new Set(), timer: null, live: true, done: false };
      d.gain.gain.value = 0;
      d.gain.connect(filter);
      return pump(d).then(() => {
        if (coming !== wait || d.laid.size === 0) {
          halt(d);
          return;
        }
        const seconds = piece.enter;
        if (deck !== null) {
          fade(deck.gain.gain, 0, seconds);
          halt(deck, seconds + 0.05);
        }
        fade(d.gain.gain, piece.level, deck === null ? SEAM_SECONDS : seconds);
        deck = d;
        note("enter", { cue: next, from: start });
      });
    }).finally(() => {
      if (coming === wait) coming = null;
    });
  }

  function heard() {
    return unlocked && ctx !== null && cue !== null && !muted && !hidden;
  }

  function update() {
    if (ctx === null) return;
    const at = ctx.currentTime;
    filter.frequency.setTargetAtTime(paused ? PAUSE_FILTER_HZ : OPEN_FILTER_HZ, at, FILTER_TAU);
    sceneGain.gain.setTargetAtTime(cue === null ? 0 : volume * (talking ? TALK_LEVEL : 1), at, FILTER_TAU);
    if (!heard()) {
      coming = null;
      if (deck !== null) {
        if (!deck.done) place = { cue: deck.cue, frame: placeOf(deck) };
        halt(deck);
        if (!deck.done) deck = null;
      }
      return;
    }
    if (deck?.cue === cue) {
      coming = null;
      return;
    }
    if (coming?.cue === cue || tapes.get(score[cue].file)?.status === "failed") return;
    begin(cue, place?.cue === cue ? place.frame : 0);
    place = null;
  }

  function unlock() {
    unlocked = true;
    if (!ensureGraph() || typeof ctx.decodeAudioData !== "function" || fetcher === null) return false;
    if (suppliedContext === null && ctx.state === "suspended") ctx.resume?.()?.catch?.((err) => {
      lastError = String(err?.message ?? err);
    });
    update();
    return true;
  }

  function play(next) {
    if (next === cue || (next !== null && score[next] === undefined)) return;
    cue = next;
    place = null;
    update();
  }

  function setMuted(value) {
    if (Boolean(value) === muted) return;
    muted = Boolean(value);
    master?.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.015);
    note("mute", { muted });
    update();
  }

  function duck(seconds = DUCK_SECONDS) {
    if (ctx === null) return;
    const hold = Number.isFinite(seconds) ? Math.max(0.05, seconds) : DUCK_SECONDS;
    const at = ctx.currentTime;
    const param = duckGain.gain;
    param.cancelScheduledValues(at);
    param.setValueAtTime(param.value, at);
    param.linearRampToValueAtTime(DUCK_LEVEL, at + DUCK_TAU);
    param.exponentialRampToValueAtTime(1, at + hold);
    note("duck", { at, seconds: hold });
  }

  return {
    unlock,
    play,
    setMuted,
    duck,
    prepare(cues) {
      for (const name of cues) if (score[name] !== undefined && fetcher !== null) tape(score[name].file);
    },
    setPaused(value) {
      if (Boolean(value) === paused) return;
      paused = Boolean(value);
      update();
    },
    setBackgrounded(value) {
      if (Boolean(value) === hidden) return;
      hidden = Boolean(value);
      update();
    },
    setTalking(value) {
      if (Boolean(value) === talking) return;
      talking = Boolean(value);
      update();
    },
    context: () => ctx,
    bus: () => master,
    snapshot() {
      return {
        cue,
        heard: deck?.cue ?? null,
        path: deck === null ? null : scorePath(deck.piece.file),
        playing: deck !== null && deck.laid.size > 0,
        seconds: deck === null || deck.laid.size === 0 ? null : placeOf(deck) * deck.tape.index.frameSeconds,
        laid: deck?.laid.size ?? 0,
        paused,
        talking,
        unlocked,
        muted,
        hidden,
        mixed,
        lastError,
        tapes: Object.fromEntries([...tapes].map(([file, entry]) => [file, entry.status])),
        automation: log.map((entry) => ({ ...entry })),
      };
    },
  };
}
