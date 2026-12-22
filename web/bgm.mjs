import { resolveAudioContextCtor } from "./audio.mjs";

const TRACK_COUNT = 10;
export const BGM_VOLUME = 0.4;
export const MENU_TRACK = 1;
export const MENU_FILTER_HZ = 1200;
export const PAUSE_FILTER_HZ = 900;
export const OPEN_FILTER_HZ = 18000;
export const MENU_LEVEL = 0.5;
export const DUCK_LEVEL = 0.5012;
export const TALK_LEVEL = 0.4;
export const DUCK_SECONDS = 0.4;
export const CROSSFADE_SECONDS = 0.6;
export const FILTER_TAU = 0.08;
export const DUCK_TAU = 0.012;
export const DUCK_RETURN_TAU = 0.03;
export const DUCK_RETURN_LEAD = 0.08;
const DECK_COUNT = 2;
const AUTOMATION_LOG = 60;
const SCENES = new Set(["off", "menu", "stage"]);
export const LOOP_CROSSFADE_SECONDS = 0.5;
export const SILENCE_THRESHOLD = 10 ** (-45 / 20);
const EDGE_PADDING_SECONDS = 0.006;
const HALF_PI = Math.PI / 2;

export function audibleFrameBounds(channels, sampleRate, options = {}) {
  const threshold = options.threshold ?? SILENCE_THRESHOLD;
  const padding = Math.max(0, Math.round((options.paddingSeconds ?? EDGE_PADDING_SECONDS) * sampleRate));
  const length = channels.reduce((best, channel) => Math.min(best, channel.length), Infinity);
  if (!Number.isFinite(length) || length <= 0) return { start: 0, end: 0 };
  let first = length;
  let last = -1;
  for (const channel of channels) {
    for (let index = 0; index < length; index += 1) {
      if (Math.abs(channel[index]) >= threshold) {
        first = Math.min(first, index);
        break;
      }
    }
    for (let index = length - 1; index >= 0; index -= 1) {
      if (Math.abs(channel[index]) >= threshold) {
        last = Math.max(last, index);
        break;
      }
    }
  }
  if (first === length || last < first) return { start: 0, end: length };
  return {
    start: Math.max(0, first - padding),
    end: Math.min(length, last + 1 + padding),
  };
}

export function prepareGaplessLoop(context, decoded, options = {}) {
  const sampleRate = decoded.sampleRate;
  const channels = [];
  for (let channel = 0; channel < decoded.numberOfChannels; channel += 1) {
    channels.push(decoded.getChannelData(channel));
  }
  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || channels.length === 0) {
    throw new Error("decoded BGM has no playable channel");
  }
  const bounds = audibleFrameBounds(channels, sampleRate, options);
  const length = bounds.end - bounds.start;
  if (length < 8) throw new Error("decoded BGM is too short");
  const requestedFade = Math.round((options.crossfadeSeconds ?? LOOP_CROSSFADE_SECONDS) * sampleRate);
  const fade = Math.max(1, Math.min(requestedFade, Math.floor(length / 4)));
  const body = length - fade;
  const crossStart = body - fade;
  const buffer = context.createBuffer(channels.length, length, sampleRate);
  for (let channel = 0; channel < channels.length; channel += 1) {
    const input = channels[channel];
    const output = buffer.getChannelData(channel);
    for (let index = 0; index < fade; index += 1) {
      output[index] = input[bounds.start + index];
    }
    for (let index = 0; index < body; index += 1) {
      let value;
      if (index < crossStart) {
        value = input[bounds.start + fade + index];
      } else {
        const step = index - crossStart;
        const amount = (step + 1) / fade;
        const tail = input[bounds.start + length - fade + step];
        const head = input[bounds.start + step];
        value = tail * Math.cos(amount * HALF_PI) + head * Math.sin(amount * HALF_PI);
      }
      output[fade + index] = value;
    }
  }
  return {
    buffer,
    loopStart: fade / sampleRate,
    loopEnd: length / sampleRate,
    trimStart: bounds.start / sampleRate,
    trimEnd: bounds.end / sampleRate,
    crossfadeSeconds: fade / sampleRate,
    duration: length / sampleRate,
  };
}

export function bgmTrackNumber(stage) {
  if (!Number.isFinite(stage)) return 1;
  const value = Math.trunc(stage);
  return ((((value - 1) % TRACK_COUNT) + TRACK_COUNT) % TRACK_COUNT) + 1;
}

export function bgmTrackPath(stage) {
  return `./audio/bgm/stage-${String(bgmTrackNumber(stage)).padStart(2, "0")}.mp3`;
}

function defaultElement() {
  if (typeof document === "undefined") return null;
  return document.createElement("audio");
}

export function createBgm(options = {}) {
  const createElement = options.createElement ?? defaultElement;
  const AudioContextCtor = options.AudioContext ?? resolveAudioContextCtor();
  const suppliedContext = options.context ?? null;
  const volume = options.volume ?? BGM_VOLUME;
  const setTimer = options.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimeout ?? ((id) => clearTimeout(id));
  const fetcher = options.fetch ?? (typeof fetch === "function" ? fetch.bind(globalThis) : null);
  const suppliedTrackLoader = typeof options.loadTrack === "function" ? options.loadTrack : null;
  const loopOptions = options.loop ?? {};
  const sharedMix = typeof options.mix === "function" ? options.mix : null;
  let ctx = null;
  let master = null;
  let compressor = null;
  let filter = null;
  let sceneGain = null;
  let duckGain = null;
  const decks = [];
  const loopTracks = new Map();
  let routed = false;
  let mixed = false;
  let mediaBroken = false;
  let buffered = false;
  let bufferBroken = false;
  let stage = 1;
  let scene = "off";
  let paused = false;
  let muted = false;
  let hidden = false;
  let talking = false;
  let unlocked = false;
  let gestureSeen = false;
  let owner = -1;
  let plainDuck = false;
  let duckTimer = null;
  let playRequests = 0;
  let pauseRequests = 0;
  let lastError = null;
  const log = [];

  function rememberError(err) {
    lastError = String(err?.message ?? err);
  }

  function note(kind, detail = {}) {
    log.push({ t: ctx === null ? 0 : ctx.currentTime, kind, ...detail });
    if (log.length > AUTOMATION_LOG) log.splice(0, log.length - AUTOMATION_LOG);
  }

  function renderMode() {
    return suppliedContext !== null;
  }

  function ensureDecks() {
    if (decks.length > 0) return decks.length === DECK_COUNT;
    for (let index = 0; index < DECK_COUNT; index += 1) {
      const element = createElement();
      if (element === null || element === undefined) return false;
      element.loop = true;
      element.volume = 1;
      element.preload = "auto";
      element.muted = false;
      decks.push({
        element,
        source: null,
        gain: null,
        track: null,
        path: null,
        playing: false,
        player: null,
        startedAt: 0,
        startOffset: 0,
      });
    }
    return true;
  }

  function ensureGraph() {
    if (ctx !== null) return true;
    const shared = sharedMix === null ? null : sharedMix() ?? null;
    if (suppliedContext !== null) {
      ctx = suppliedContext;
    } else if (shared !== null) {
      ctx = shared.context;
    } else if (AudioContextCtor !== null) {
      try {
        ctx = new AudioContextCtor();
      } catch (err) {
        rememberError(err);
      }
    }
    if (ctx === null) return false;
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    compressor = ctx.createDynamicsCompressor();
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

  function salvageSources() {
    for (const deck of decks) {
      if (deck.source === null) continue;
      try {
        deck.gain?.disconnect();
      } catch {}
      try {
        deck.source.disconnect();
      } catch {}
      try {
        deck.source.connect(master);
      } catch {}
      deck.gain = null;
    }
  }

  function ensureDeckGains() {
    if (ctx === null || filter === null) return;
    for (const deck of decks) {
      if (deck.gain !== null) continue;
      deck.gain = ctx.createGain();
      deck.gain.gain.value = 0;
      deck.gain.connect(filter);
    }
  }

  function tryRoute() {
    if (routed || mediaBroken || ctx === null || decks.length === 0) return routed;
    if (typeof ctx.createMediaElementSource !== "function") {
      mediaBroken = true;
      return false;
    }
    try {
      ensureDeckGains();
      for (const deck of decks) {
        deck.source = ctx.createMediaElementSource(deck.element);
        deck.source.connect(deck.gain);
        deck.element.volume = 1;
        deck.element.muted = false;
      }
      routed = true;
    } catch (err) {
      rememberError(err);
      mediaBroken = true;
      salvageSources();
    }
    return routed;
  }

  function decodeAudio(bytes) {
    return new Promise((resolve, reject) => {
      try {
        const result = ctx.decodeAudioData(bytes, resolve, reject);
        if (result && typeof result.then === "function") result.then(resolve, reject);
      } catch (err) {
        reject(err);
      }
    });
  }

  function trackLoader() {
    if (suppliedTrackLoader !== null) return suppliedTrackLoader;
    if (fetcher === null || ctx === null || typeof ctx.decodeAudioData !== "function") return null;
    return async (path) => {
      const response = await fetcher(path);
      if (response === null || typeof response.arrayBuffer !== "function") {
        throw new Error("BGM fetch returned no bytes");
      }
      if (response.ok === false) throw new Error(`BGM fetch failed with ${response.status}`);
      return decodeAudio(await response.arrayBuffer());
    };
  }

  function canBuffer() {
    return !bufferBroken
      && ctx !== null
      && typeof ctx.createBufferSource === "function"
      && typeof ctx.createBuffer === "function"
      && trackLoader() !== null;
  }

  function enableBuffering() {
    if (!buffered && canBuffer()) {
      buffered = true;
      ensureDeckGains();
    }
    return buffered;
  }

  function normalizeLoopPosition(prepared, position) {
    if (!Number.isFinite(position) || position < 0) return 0;
    if (position < prepared.loopEnd) return position;
    const span = Math.max(0.001, prepared.loopEnd - prepared.loopStart);
    return prepared.loopStart + ((position - prepared.loopStart) % span);
  }

  function playerPosition(deck) {
    const entry = deck.track === null ? null : loopTracks.get(deck.track);
    if (entry?.prepared == null || deck.player === null || ctx === null) return deck.startOffset;
    const elapsed = Math.max(0, ctx.currentTime - deck.startedAt);
    return normalizeLoopPosition(entry.prepared, deck.startOffset + elapsed);
  }

  function stopBuffer(deck, preservePosition = true) {
    if (preservePosition && deck.player !== null) deck.startOffset = playerPosition(deck);
    const player = deck.player;
    if (player !== null) {
      try {
        player.stop(ctx.currentTime);
      } catch {}
      try {
        player.disconnect();
      } catch {}
    }
    deck.player = null;
    deck.playing = false;
    if (!preservePosition) deck.startOffset = 0;
  }

  function startBuffer(deck, prepared, position = deck.startOffset) {
    if (ctx === null || deck.gain === null) return false;
    if (deck.player !== null) stopBuffer(deck, true);
    const source = ctx.createBufferSource();
    source.buffer = prepared.buffer;
    source.loop = true;
    source.loopStart = prepared.loopStart;
    source.loopEnd = prepared.loopEnd;
    const offset = normalizeLoopPosition(prepared, position);
    try {
      source.connect(deck.gain);
      source.start(ctx.currentTime, offset);
    } catch (err) {
      rememberError(err);
      try {
        source.disconnect();
      } catch {}
      return false;
    }
    deck.player = source;
    deck.startedAt = ctx.currentTime;
    deck.startOffset = offset;
    deck.playing = true;
    note("buffer-start", { track: deck.track, at: ctx.currentTime, offset });
    return true;
  }

  function breakBuffered(err) {
    bufferBroken = true;
    rememberError(err);
    if (buffered) {
      buffered = false;
      for (const deck of decks) {
        stopBuffer(deck, false);
        deck.track = null;
        deck.path = null;
      }
      owner = -1;
    }
    tryRoute();
    update();
  }

  function loadLoopTrack(track) {
    const existing = loopTracks.get(track);
    if (existing !== undefined) return existing;
    const entry = { status: "loading", prepared: null, error: null, promise: null };
    loopTracks.set(track, entry);
    const loader = trackLoader();
    if (loader === null) {
      entry.status = "unavailable";
      entry.error = "decode unavailable";
      return entry;
    }
    entry.promise = Promise.resolve()
      .then(() => loader(bgmTrackPath(track), ctx))
      .then((decoded) => prepareGaplessLoop(ctx, decoded, loopOptions))
      .then(
        (prepared) => {
          entry.status = "ready";
          entry.prepared = prepared;
          note("loop-ready", {
            track,
            trimStart: prepared.trimStart,
            trimEnd: prepared.trimEnd,
            crossfadeSeconds: prepared.crossfadeSeconds,
          });
          update();
        },
        (err) => {
          entry.status = "failed";
          entry.error = String(err?.message ?? err);
          breakBuffered(err);
        },
      )
      .catch((err) => rememberError(err));
    return entry;
  }

  function desiredTrack() {
    if (scene === "menu") return MENU_TRACK;
    if (scene === "stage") return stage;
    return null;
  }

  function desiredFilter() {
    if (scene === "menu") return MENU_FILTER_HZ;
    if (scene === "stage" && paused) return PAUSE_FILTER_HZ;
    return OPEN_FILTER_HZ;
  }

  function desiredLevel() {
    if (scene === "off") return 0;
    return volume * (scene === "menu" ? MENU_LEVEL : 1) * (talking ? TALK_LEVEL : 1);
  }

  function shouldPlay() {
    return unlocked && scene !== "off" && !muted && !hidden;
  }

  function requestPlay(deck) {
    playRequests += 1;
    try {
      const playing = deck.element.play();
      if (playing && typeof playing.catch === "function") {
        playing.catch((err) => rememberError(err));
      }
    } catch (err) {
      rememberError(err);
    }
    deck.playing = true;
  }

  function requestPause(deck) {
    pauseRequests += 1;
    try {
      deck.element.pause();
    } catch (err) {
      rememberError(err);
    }
    deck.playing = false;
  }

  function ramp(param, target, at, seconds) {
    param.cancelScheduledValues(at);
    param.setValueAtTime(param.value, at);
    if (seconds <= 0) {
      param.setValueAtTime(target, at);
      return;
    }
    param.linearRampToValueAtTime(target, at + seconds);
  }

  function scheduleDeckPause(deck, seconds) {
    setTimer(() => {
      if (decks[owner] === deck) return;
      if (deck.player !== null) stopBuffer(deck, false);
      else if (deck.playing) requestPause(deck);
    }, seconds * 1000);
  }

  function loadDeck(deck, track) {
    const path = bgmTrackPath(track);
    if (deck.path !== path) {
      deck.element.src = path;
      deck.path = path;
    }
    deck.track = track;
    if (!deck.playing || deck.element.paused === true) requestPlay(deck);
    else deck.playing = true;
  }

  function updateRouted() {
    const at = ctx.currentTime;
    filter.frequency.setTargetAtTime(desiredFilter(), at, FILTER_TAU);
    sceneGain.gain.setTargetAtTime(desiredLevel(), at, FILTER_TAU);
    const track = desiredTrack();
    const audible = shouldPlay() && track !== null;
    if (!audible) {
      for (const deck of decks) {
        if (deck.playing) requestPause(deck);
      }
      owner = -1;
      return;
    }
    let carrier = -1;
    for (let index = 0; index < decks.length; index += 1) {
      if (decks[index].track === track) {
        carrier = index;
        break;
      }
    }
    if (carrier === -1) {
      const victim = owner === -1 ? 0 : 1 - owner;
      loadDeck(decks[victim], track);
      ramp(decks[victim].gain.gain, 1, at, CROSSFADE_SECONDS);
      const previous = owner === -1 ? null : decks[owner];
      if (previous !== null && previous !== decks[victim]) {
        ramp(previous.gain.gain, 0, at, CROSSFADE_SECONDS);
        scheduleDeckPause(previous, CROSSFADE_SECONDS + 0.05);
      }
      owner = victim;
      note("crossfade", { track, at });
      return;
    }
    if (carrier !== owner) {
      ramp(decks[carrier].gain.gain, 1, at, FILTER_TAU * 4);
      if (owner !== -1 && decks[owner] !== decks[carrier]) {
        ramp(decks[owner].gain.gain, 0, at, FILTER_TAU * 4);
        scheduleDeckPause(decks[owner], FILTER_TAU * 4 + 0.05);
      }
      owner = carrier;
    }
    const deck = decks[owner];
    if (!deck.playing || deck.element.paused === true) requestPlay(deck);
    ramp(deck.gain.gain, 1, at, FILTER_TAU * 4);
    for (let index = 0; index < decks.length; index += 1) {
      if (index !== owner && decks[index].gain.gain.value !== 0) {
        ramp(decks[index].gain.gain, 0, at, FILTER_TAU * 4);
      }
    }
  }

  function updateBuffered() {
    const at = ctx.currentTime;
    filter.frequency.setTargetAtTime(desiredFilter(), at, FILTER_TAU);
    sceneGain.gain.setTargetAtTime(desiredLevel(), at, FILTER_TAU);
    const track = desiredTrack();
    const audible = shouldPlay() && track !== null;
    if (!audible) {
      for (const deck of decks) {
        if (deck.player !== null) stopBuffer(deck, true);
      }
      owner = -1;
      return;
    }
    const entry = loadLoopTrack(track);
    let carrier = -1;
    for (let index = 0; index < decks.length; index += 1) {
      if (decks[index].track === track) {
        carrier = index;
        break;
      }
    }
    if (carrier === -1) {
      const victim = owner === -1 ? 0 : 1 - owner;
      const deck = decks[victim];
      if (deck.player !== null) stopBuffer(deck, false);
      deck.track = track;
      deck.path = bgmTrackPath(track);
      deck.startOffset = 0;
      if (entry.status === "ready") startBuffer(deck, entry.prepared, 0);
      ramp(deck.gain.gain, 1, at, CROSSFADE_SECONDS);
      const previous = owner === -1 ? null : decks[owner];
      if (previous !== null && previous !== deck) {
        ramp(previous.gain.gain, 0, at, CROSSFADE_SECONDS);
        scheduleDeckPause(previous, CROSSFADE_SECONDS + 0.05);
      }
      owner = victim;
      note("crossfade", { track, at, buffered: true });
      return;
    }
    if (carrier !== owner) {
      ramp(decks[carrier].gain.gain, 1, at, FILTER_TAU * 4);
      if (owner !== -1 && decks[owner] !== decks[carrier]) {
        ramp(decks[owner].gain.gain, 0, at, FILTER_TAU * 4);
        scheduleDeckPause(decks[owner], FILTER_TAU * 4 + 0.05);
      }
      owner = carrier;
    }
    const deck = decks[owner];
    if (entry.status === "ready" && deck.player === null) {
      startBuffer(deck, entry.prepared, deck.startOffset);
    }
    ramp(deck.gain.gain, 1, at, FILTER_TAU * 4);
    for (let index = 0; index < decks.length; index += 1) {
      if (index !== owner && decks[index].gain.gain.value !== 0) {
        ramp(decks[index].gain.gain, 0, at, FILTER_TAU * 4);
      }
    }
  }

  function plainLevel() {
    if (!shouldPlay()) return 0;
    let level = volume * (scene === "menu" ? MENU_LEVEL : 1);
    if (plainDuck) level *= DUCK_LEVEL;
    if (talking) level *= TALK_LEVEL;
    return level;
  }

  function updatePlain() {
    if (!ensureDecks()) return;
    const deck = decks[0];
    const track = desiredTrack();
    const level = plainLevel();
    deck.element.volume = Math.min(1, level);
    deck.element.muted = muted;
    if (track === null || level === 0) {
      if (deck.playing) requestPause(deck);
      return;
    }
    const path = bgmTrackPath(track);
    if (deck.path !== path) {
      deck.element.src = path;
      deck.path = path;
      deck.track = track;
      requestPlay(deck);
    } else if (!deck.playing || deck.element.paused === true) {
      requestPlay(deck);
    }
  }

  function update() {
    if (buffered && ctx !== null) {
      updateBuffered();
    } else if (routed && ctx !== null) {
      updateRouted();
    } else {
      updatePlain();
    }
  }

  function unlock() {
    if (!ensureDecks()) return false;
    unlocked = true;
    gestureSeen = true;
    ensureGraph();
    if (!enableBuffering()) tryRoute();
    if (ctx !== null && !renderMode() && ctx.state === "suspended" && typeof ctx.resume === "function") {
      const resumed = ctx.resume();
      if (resumed && typeof resumed.catch === "function") {
        resumed.catch((err) => rememberError(err));
      }
    }
    update();
    return true;
  }

  function setStage(nextStage) {
    const next = bgmTrackNumber(nextStage);
    if (next === stage) return;
    stage = next;
    update();
  }

  function setScene(next) {
    if (!SCENES.has(next) || next === scene) return;
    scene = next;
    update();
  }

  function setPaused(value) {
    const next = Boolean(value);
    if (next === paused) return;
    paused = next;
    update();
  }

  function setMuted(value) {
    const next = Boolean(value);
    if (next === muted) return;
    muted = next;
    if (ctx !== null && master !== null) {
      master.gain.setTargetAtTime(next ? 0 : 1, ctx.currentTime, 0.015);
      note("mute", { muted: next });
    }
    update();
  }

  function setBackgrounded(value) {
    const next = Boolean(value);
    if (next === hidden) return;
    hidden = next;
    update();
  }

  function setTalking(value) {
    const next = Boolean(value);
    if (next === talking) return;
    talking = next;
    update();
  }

  function duck(seconds = DUCK_SECONDS) {
    const hold = Number.isFinite(seconds) ? Math.max(0.05, seconds) : DUCK_SECONDS;
    if ((routed || buffered) && ctx !== null && duckGain !== null) {
      const at = ctx.currentTime;
      const param = duckGain.gain;
      param.cancelScheduledValues(at);
      param.setValueAtTime(param.value, at);
      param.linearRampToValueAtTime(DUCK_LEVEL, at + DUCK_TAU);
      param.exponentialRampToValueAtTime(1, at + hold);
      note("duck", { at, seconds: hold });
      return;
    }
    plainDuck = true;
    if (duckTimer !== null) clearTimer(duckTimer);
    duckTimer = setTimer(() => {
      duckTimer = null;
      plainDuck = false;
      update();
    }, hold * 1000);
    update();
  }

  function snapshot() {
    const track = desiredTrack();
    const level = shouldPlay() ? volume * (scene === "menu" ? MENU_LEVEL : 1) : 0;
    return {
      stage,
      scene,
      paused,
      talking,
      track,
      path: track === null ? null : bgmTrackPath(track),
      source: decks.find((deck) => deck.playing)?.path ?? null,
      volume,
      level,
      loop: true,
      unlocked,
      muted,
      hidden,
      wanted: shouldPlay(),
      playing: decks.some((deck) => deck.playing && (deck.player !== null || deck.element.paused === false)),
      playRequests,
      pauseRequests,
      lastError,
      routed,
      buffered,
      plain: ctx !== null && !routed && !buffered,
      mixed,
      contextState: ctx === null ? "none" : ctx.state,
      renderMode: renderMode(),
      gestureSeen,
      filterHz: filter === null
        ? null
        : (typeof filter.frequency.valueAt === "function" ? filter.frequency.valueAt(ctx.currentTime) : filter.frequency.value),
      duckGain: duckGain === null ? null : duckGain.gain.value,
      owner,
      decks: decks.map((deck) => ({
        track: deck.track,
        path: deck.path,
        playing: deck.playing,
        paused: deck.element.paused ?? null,
        gain: deck.gain === null ? null : deck.gain.gain.value,
        buffered: deck.player !== null,
        position: playerPosition(deck),
      })),
      automation: log.map((entry) => ({ ...entry })),
    };
  }

  return {
    unlock,
    setStage,
    setScene,
    setPaused,
    setMuted,
    setBackgrounded,
    setTalking,
    duck,
    snapshot,
    context() {
      return ctx;
    },
    bus() {
      return master;
    },
    renderMode() {
      return renderMode();
    },
    get muted() {
      return muted;
    },
  };
}
