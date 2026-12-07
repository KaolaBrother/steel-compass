import { resolveAudioContextCtor } from "./audio.mjs";

const TRACK_COUNT = 10;
export const BGM_VOLUME = 0.4;
export const MENU_TRACK = 1;
export const MENU_FILTER_HZ = 1200;
export const PAUSE_FILTER_HZ = 900;
export const OPEN_FILTER_HZ = 18000;
export const MENU_LEVEL = 0.5;
export const DUCK_LEVEL = 0.5012;
export const DUCK_SECONDS = 0.4;
export const CROSSFADE_SECONDS = 0.6;
export const FILTER_TAU = 0.08;
export const DUCK_TAU = 0.012;
export const DUCK_RETURN_TAU = 0.03;
export const DUCK_RETURN_LEAD = 0.08;
const DECK_COUNT = 2;
const AUTOMATION_LOG = 60;
const SCENES = new Set(["off", "menu", "stage"]);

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
  let ctx = null;
  let master = null;
  let compressor = null;
  let filter = null;
  let sceneGain = null;
  let duckGain = null;
  const decks = [];
  let routed = false;
  let mediaBroken = false;
  let stage = 1;
  let scene = "off";
  let paused = false;
  let muted = false;
  let hidden = false;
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
      decks.push({ element, source: null, gain: null, track: null, path: null, playing: false });
    }
    return true;
  }

  function ensureGraph() {
    if (ctx !== null) return true;
    if (suppliedContext !== null) {
      ctx = suppliedContext;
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
    compressor.connect(ctx.destination);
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

  function tryRoute() {
    if (routed || mediaBroken || ctx === null || decks.length === 0) return routed;
    if (typeof ctx.createMediaElementSource !== "function") {
      mediaBroken = true;
      return false;
    }
    try {
      for (const deck of decks) {
        deck.source = ctx.createMediaElementSource(deck.element);
        deck.gain = ctx.createGain();
        deck.gain.gain.value = 0;
        deck.source.connect(deck.gain);
        deck.gain.connect(filter);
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
    return volume * (scene === "menu" ? MENU_LEVEL : 1);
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
      if (deck.playing && decks[owner] !== deck) requestPause(deck);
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

  function plainLevel() {
    if (!shouldPlay()) return 0;
    let level = volume * (scene === "menu" ? MENU_LEVEL : 1);
    if (plainDuck) level *= DUCK_LEVEL;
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
    if (routed && ctx !== null) {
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
    tryRoute();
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

  function duck(seconds = DUCK_SECONDS) {
    const hold = Number.isFinite(seconds) ? Math.max(0.05, seconds) : DUCK_SECONDS;
    if (routed && ctx !== null && duckGain !== null) {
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
      playing: decks.some((deck) => deck.playing && deck.element.paused === false),
      playRequests,
      pauseRequests,
      lastError,
      routed,
      plain: ctx !== null && !routed,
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
