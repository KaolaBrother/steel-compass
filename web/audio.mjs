const EVENT_CUES = Object.freeze({
  "shot-fired": "shot",
  "enemy-shot-fired": "enemyShot",
  "missile-launched": "launch",
  "missile-strike-started": "launch",
  "air-support-called": "launch",
  "missile-warning-started": "warning",
  "brick-hit": "impact",
  "brick-removed": "destroy",
  "wall-hit": "impact",
  "wall-destroyed": "destroy",
  "tank-hit": "impact",
  "tank-destroyed": "destroy",
  "enemy-destroyed": "destroy",
  "player-destroyed": "destroy",
  "boss-destroyed": "bigDestroy",
  "missile-impact": "destroy",
  "missile-wall-impact": "destroy",
  "missile-ground-impact": "destroy",
  "bomb-exploded": "bigDestroy",
  "target-damaged": "impact",
  "shots-collided": "impact",
  "bonus-collected": "pickup",
});

const CUE_CAP = Object.freeze({
  shot: 4,
  enemyShot: 4,
  launch: 3,
  impact: 6,
  destroy: 4,
  bigDestroy: 2,
  pickup: 3,
  warning: 2,
});

const TOTAL_VOICE_CAP = 20;
const LOOKAHEAD_SECONDS = 0.01;

function resolveAudioContextCtor() {
  if (typeof window === "undefined") return null;
  return window.AudioContext ?? window.webkitAudioContext ?? null;
}

export function createAudio(options = {}) {
  const AudioContextCtor = options.AudioContext ?? resolveAudioContextCtor();
  let ctx = null;
  let master = null;
  let compressor = null;
  let noise = null;
  let muted = false;
  let gestureSeen = false;
  let playedCount = 0;
  let lastError = null;
  const recentCues = [];
  const voices = [];

  function getNoise() {
    if (noise === null) {
      const length = Math.floor(ctx.sampleRate);
      noise = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    }
    return noise;
  }

  function ready() {
    return ctx !== null && ctx.state === "running";
  }

  function tone({ type, from, to = null, at, dur, peak, attack = 0.004 }) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    if (to !== null && to !== from) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(to, 1), at + dur);
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(at);
    osc.stop(at + dur + 0.05);
    return { nodes: [osc, gain], sources: [osc] };
  }

  function noiseBurst({ at, dur, peak, attack = 0.003, filter = "lowpass", freq = 1000, q = 0.7 }) {
    const source = ctx.createBufferSource();
    source.buffer = getNoise();
    source.playbackRate.value = 0.9 + Math.random() * 0.2;
    const biquad = ctx.createBiquadFilter();
    biquad.type = filter;
    biquad.frequency.value = freq;
    biquad.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    source.connect(biquad);
    biquad.connect(gain);
    gain.connect(master);
    source.start(at, Math.random() * 0.4);
    source.stop(at + dur + 0.05);
    return { nodes: [source, biquad, gain], sources: [source] };
  }

  const CUE_BUILDERS = Object.freeze({
    shot(at) {
      return [tone({ type: "square", from: 940, to: 320, at, dur: 0.09, peak: 0.16 })];
    },
    enemyShot(at) {
      return [tone({ type: "triangle", from: 560, to: 170, at, dur: 0.12, peak: 0.15 })];
    },
    launch(at) {
      return [
        tone({ type: "sawtooth", from: 240, to: 760, at, dur: 0.32, peak: 0.07 }),
        noiseBurst({ at, dur: 0.3, peak: 0.05, filter: "bandpass", freq: 1400, q: 0.6 }),
      ];
    },
    impact(at) {
      return [
        noiseBurst({ at, dur: 0.07, peak: 0.24, filter: "bandpass", freq: 2600, q: 1.1 }),
        tone({ type: "square", from: 240, to: 90, at, dur: 0.06, peak: 0.09 }),
      ];
    },
    destroy(at) {
      return [
        noiseBurst({ at, dur: 0.4, peak: 0.32, filter: "lowpass", freq: 900 }),
        tone({ type: "sine", from: 140, to: 42, at, dur: 0.45, peak: 0.24 }),
      ];
    },
    bigDestroy(at) {
      return [
        noiseBurst({ at, dur: 0.85, peak: 0.42, filter: "lowpass", freq: 480 }),
        tone({ type: "sine", from: 88, to: 30, at, dur: 0.9, peak: 0.3 }),
      ];
    },
    pickup(at) {
      return [
        tone({ type: "triangle", from: 660, at, dur: 0.08, peak: 0.13 }),
        tone({ type: "triangle", from: 990, at: at + 0.08, dur: 0.12, peak: 0.13 }),
      ];
    },
    warning(at) {
      return [
        tone({ type: "square", from: 1180, to: 720, at, dur: 0.07, peak: 0.15 }),
        tone({ type: "square", from: 1180, to: 720, at: at + 0.11, dur: 0.07, peak: 0.15 }),
      ];
    },
  });

  function detach(voice) {
    const index = voices.indexOf(voice);
    if (index >= 0) voices.splice(index, 1);
  }

  function registerVoice(cue, nodes, sources) {
    const voice = { cue, stopped: false, remaining: sources.length };
    for (const source of sources) {
      source.onended = () => {
        voice.remaining -= 1;
        if (voice.remaining <= 0) detach(voice);
      };
    }
    voice.stop = () => {
      if (voice.stopped) return;
      voice.stopped = true;
      detach(voice);
      for (const node of nodes) {
        try {
          node.stop?.();
        } catch {}
        try {
          node.disconnect();
        } catch {}
      }
    };
    voices.push(voice);
  }

  function playCue(cue, at) {
    playedCount += 1;
    recentCues.push(cue);
    if (recentCues.length > 8) recentCues.splice(0, recentCues.length - 8);
    const cap = CUE_CAP[cue] ?? 3;
    let active = 0;
    for (const voice of voices) {
      if (voice.cue === cue) active += 1;
    }
    while (active >= cap) {
      const victim = voices.find((voice) => voice.cue === cue);
      if (!victim) break;
      victim.stop();
      active -= 1;
    }
    while (voices.length >= TOTAL_VOICE_CAP) voices[0].stop();
    const parts = CUE_BUILDERS[cue](at);
    const nodes = [];
    const sources = [];
    for (const part of parts) {
      nodes.push(...part.nodes);
      sources.push(...part.sources);
    }
    registerVoice(cue, nodes, sources);
  }

  function unlock() {
    if (AudioContextCtor === null) return false;
    if (ctx === null) {
      ctx = new AudioContextCtor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 1;
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 24;
      compressor.ratio.value = 8;
      compressor.attack.value = 0.002;
      compressor.release.value = 0.18;
      master.connect(compressor);
      compressor.connect(ctx.destination);
    }
    gestureSeen = true;
    if (ctx.state === "suspended") {
      const resumed = ctx.resume();
      if (resumed && typeof resumed.catch === "function") {
        resumed.catch((err) => {
          lastError = String(err?.message ?? err);
        });
      }
    }
    return true;
  }

  function playEvents(events) {
    if (muted || !ready() || !Array.isArray(events)) return;
    const at = ctx.currentTime + LOOKAHEAD_SECONDS;
    const played = new Set();
    for (const event of events) {
      const cue = EVENT_CUES[event?.type];
      if (cue === undefined || played.has(cue)) continue;
      played.add(cue);
      playCue(cue, at);
    }
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (ctx !== null && master !== null) {
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(muted ? 0 : 1, t, 0.015);
    }
  }

  function setBackgrounded(hidden) {
    if (ctx === null) return;
    if (hidden) {
      if (ctx.state === "running") {
        const suspended = ctx.suspend();
        if (suspended && typeof suspended.catch === "function") suspended.catch(() => {});
      }
    } else if (gestureSeen && ctx.state === "suspended") {
      const resumed = ctx.resume();
      if (resumed && typeof resumed.catch === "function") resumed.catch(() => {});
    }
  }

  function snapshot() {
    return {
      muted,
      contextState: ctx === null ? "none" : ctx.state,
      gestureSeen,
      voices: voices.length,
      played: playedCount,
      recent: [...recentCues],
      lastError,
    };
  }

  return {
    unlock,
    playEvents,
    setMuted,
    setBackgrounded,
    snapshot,
    get muted() {
      return muted;
    },
  };
}
