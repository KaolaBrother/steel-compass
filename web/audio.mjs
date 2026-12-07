export const CUE_BUS_GAIN = 0.4;
export const TOTAL_VOICE_CAP = 8;
export const ENGINE_IDLE_HZ = 55;
export const ENGINE_TOP_HZ = 104;
export const ENGINE_IDLE_GAIN = 0.008;
export const ENGINE_MOVE_GAIN = 0.03;

const CUE_JITTER_CENTS = 18;
const DEFAULT_CUE_LIMIT = 2;
const LOOKAHEAD_SECONDS = 0.01;

const CUE_LIMITS = Object.freeze({
  "player-shot": 3,
  "enemy-shot": 3,
  "heavy-shot": 2,
  "brick-hit": 4,
  "steel-ping": 4,
  "shell-pop": 4,
  "tank-clank": 3,
  "weak-hit": 3,
  siren: 1,
  launch: 3,
  warning: 2,
  "pickup-defensive": 2,
  "pickup-offensive": 2,
  "pickup-ability": 2,
  "pickup-life": 2,
});

const WALL_CUES = Object.freeze({
  brick: Object.freeze(["brick-hit", "brick-break"]),
  trees: Object.freeze(["brick-hit", "brick-break"]),
  steel: Object.freeze(["steel-ping", "steel-break"]),
  eagle: Object.freeze(["tank-clank", "eagle-destroy"]),
  boundary: Object.freeze(["shell-pop", "shell-pop"]),
});

const BONUS_CUES = Object.freeze({
  invincibility: "pickup-defensive",
  "rapid-fire": "pickup-offensive",
  "eagle-ward": "pickup-defensive",
  "freeze-enemies": "pickup-defensive",
  "heavy-shell": "pickup-offensive",
  "missile-strike": "pickup-ability",
  "air-support": "pickup-ability",
  "extra-life": "pickup-life",
});

function wallCue(event) {
  const pair = WALL_CUES[event.element] ?? WALL_CUES.boundary;
  return event.destroyed === true ? pair[1] : pair[0];
}

function bonusCue(event) {
  return BONUS_CUES[event.bonusType] ?? "pickup-defensive";
}

function specialCue(event) {
  if (event.kind === "rail") return "rail-charge";
  if (event.kind === "mortar") return "mortar-launch";
  return "special-warning";
}

export const EVENT_CUES = Object.freeze({
  "shot-fired": (event) => (event.heavy === true ? "heavy-shot" : "player-shot"),
  "enemy-shot-fired": (event) => (event.special === "rail" ? "rail-crack" : "enemy-shot"),
  "special-windup-started": specialCue,
  "mortar-impact": "mortar-blast",
  "brick-hit": "brick-break",
  "brick-removed": "brick-break",
  "wall-hit": wallCue,
  "wall-destroyed": wallCue,
  "tank-hit": (event) => (event.weak === true ? "weak-hit" : "tank-clank"),
  "tank-destroyed": (event) => (event.target?.variant === "boss" ? "boss-destroy" : "tank-destroy"),
  "enemy-destroyed": (event) => (event.variant === "boss" ? "boss-destroy" : "tank-destroy"),
  "player-destroyed": "tank-destroy",
  "boss-destroyed": "boss-destroy",
  "shots-collided": "shell-pop",
  "shot-expired": "shell-pop",
  "bonus-collected": bonusCue,
  "missile-launched": "launch",
  "missile-strike-started": "launch",
  "air-support-called": "launch",
  "missile-warning-started": "warning",
  "boss-incoming": "siren",
  "missile-impact": "destroy",
  "missile-wall-impact": "destroy",
  "missile-ground-impact": "destroy",
  "bomb-exploded": "big-destroy",
});

export function cueForEvent(event) {
  if (event === null || typeof event !== "object" || typeof event.type !== "string") return null;
  const entry = EVENT_CUES[event.type];
  if (entry === undefined) return null;
  const cue = typeof entry === "function" ? entry(event) : entry;
  return typeof cue === "string" ? cue : null;
}

export const CUE_PRIORITY = Object.freeze({
  "eagle-destroy": 100,
  "boss-destroy": 95,
  "big-destroy": 90,
  "tank-destroy": 85,
  siren: 82,
  warning: 80,
  "mortar-blast": 75,
  "rail-crack": 75,
  destroy: 70,
  "heavy-shot": 65,
  "steel-break": 60,
  "brick-break": 55,
  "weak-hit": 52,
  "pickup-life": 50,
  "pickup-ability": 48,
  "pickup-offensive": 46,
  "pickup-defensive": 44,
  "tank-clank": 40,
  "steel-ping": 38,
  "brick-hit": 36,
  "shell-pop": 34,
  "mortar-launch": 33,
  "rail-charge": 33,
  "special-warning": 33,
  launch: 30,
  "player-shot": 28,
  "enemy-shot": 28,
});

export function resolveAudioContextCtor() {
  if (typeof window === "undefined") return null;
  return window.AudioContext ?? window.webkitAudioContext ?? null;
}

export function createAudio(options = {}) {
  const AudioContextCtor = options.AudioContext ?? resolveAudioContextCtor();
  const suppliedContext = options.context ?? null;
  const engineEnabled = options.engine !== false;
  const random = typeof options.random === "function" ? options.random : Math.random;
  let ctx = null;
  let master = null;
  let compressor = null;
  let noise = null;
  let engine = null;
  let engineLevel = 0;
  let muted = false;
  let gestureSeen = false;
  let playedCount = 0;
  let lastError = null;
  let peakVoices = 0;
  let serial = 0;
  const recentCues = [];
  const voices = [];
  const variation = { pitch: 1, gain: 1, offset: 0 };

  function getNoise() {
    if (noise === null) {
      const length = Math.floor(ctx.sampleRate);
      noise = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = random() * 2 - 1;
    }
    return noise;
  }

  function renderMode() {
    return suppliedContext !== null;
  }

  function ready() {
    return ctx !== null && (renderMode() || ctx.state === "running");
  }

  function frequency(value) {
    return Math.max(1, value * variation.pitch);
  }

  function tone({ type, from, to = null, at, dur, peak, attack = 0.004 }) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency(from), at);
    if (to !== null && to !== from) {
      osc.frequency.exponentialRampToValueAtTime(frequency(to), at + dur);
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * variation.gain), at + attack);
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
    source.playbackRate.value = (0.9 + random() * 0.2) * variation.pitch;
    const biquad = ctx.createBiquadFilter();
    biquad.type = filter;
    biquad.frequency.value = frequency(freq);
    biquad.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * variation.gain), at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    source.connect(biquad);
    biquad.connect(gain);
    gain.connect(master);
    source.start(at, variation.offset);
    source.stop(at + dur + 0.05);
    return { nodes: [source, biquad, gain], sources: [source] };
  }

  function held(seconds) {
    const value = Number(seconds);
    if (!Number.isFinite(value)) return 0.4;
    return Math.min(3, Math.max(0.15, value));
  }

  const CUE_BUILDERS = Object.freeze({
    "player-shot"(at) {
      return [
        tone({ type: "sine", from: 200, to: 64, at, dur: 0.12, peak: 0.5, attack: 0.002 }),
        noiseBurst({ at, dur: 0.035, peak: 0.22, filter: "highpass", freq: 2800, q: 0.7 }),
        tone({ type: "square", from: 1240, to: 860, at, dur: 0.022, peak: 0.09 }),
      ];
    },
    "heavy-shot"(at) {
      return [
        tone({ type: "sine", from: 150, to: 38, at, dur: 0.34, peak: 0.62, attack: 0.003 }),
        noiseBurst({ at, dur: 0.2, peak: 0.3, filter: "lowpass", freq: 620, q: 0.8 }),
        tone({ type: "square", from: 980, to: 180, at, dur: 0.14, peak: 0.16 }),
      ];
    },
    "enemy-shot"(at) {
      return [
        tone({ type: "triangle", from: 132, to: 46, at, dur: 0.19, peak: 0.32, attack: 0.006 }),
        noiseBurst({ at, dur: 0.12, peak: 0.1, filter: "lowpass", freq: 460, q: 0.6 }),
      ];
    },
    "rail-charge"(at, event) {
      const dur = held(event?.duration);
      return [
        tone({ type: "sawtooth", from: 300, to: 1900, at, dur, peak: 0.055, attack: dur * 0.7 }),
        tone({ type: "sine", from: 620, to: 3900, at, dur, peak: 0.04, attack: dur * 0.75 }),
      ];
    },
    "rail-crack"(at) {
      return [
        noiseBurst({ at, dur: 0.06, peak: 0.36, filter: "highpass", freq: 3200, q: 0.5 }),
        tone({ type: "square", from: 2600, to: 320, at, dur: 0.09, peak: 0.2 }),
        tone({ type: "sine", from: 160, to: 48, at, dur: 0.16, peak: 0.26 }),
      ];
    },
    "mortar-launch"(at, event) {
      const dur = held(event?.duration);
      return [
        tone({ type: "sine", from: 92, to: 42, at, dur: 0.22, peak: 0.4, attack: 0.004 }),
        noiseBurst({ at, dur: 0.16, peak: 0.18, filter: "lowpass", freq: 340, q: 0.8 }),
        tone({ type: "sine", from: 1650, to: 430, at, dur, peak: 0.05, attack: dur * 0.6 }),
      ];
    },
    "mortar-blast"(at) {
      return [
        noiseBurst({ at, dur: 0.52, peak: 0.46, filter: "lowpass", freq: 520, q: 0.7 }),
        tone({ type: "sine", from: 84, to: 26, at, dur: 0.62, peak: 0.36 }),
        tone({ type: "triangle", from: 240, to: 60, at, dur: 0.3, peak: 0.12 }),
      ];
    },
    "special-warning"(at) {
      return [
        tone({ type: "triangle", from: 520, to: 940, at, dur: 0.3, peak: 0.11, attack: 0.02 }),
        tone({ type: "square", from: 1560, at: at + 0.3, dur: 0.05, peak: 0.06 }),
      ];
    },
    launch(at) {
      return [
        tone({ type: "sawtooth", from: 240, to: 760, at, dur: 0.32, peak: 0.07 }),
        noiseBurst({ at, dur: 0.3, peak: 0.05, filter: "bandpass", freq: 1400, q: 0.6 }),
      ];
    },
    warning(at) {
      return [
        tone({ type: "square", from: 1180, to: 720, at, dur: 0.07, peak: 0.15 }),
        tone({ type: "square", from: 1180, to: 720, at: at + 0.11, dur: 0.07, peak: 0.15 }),
      ];
    },
    "brick-hit"(at) {
      return [
        noiseBurst({ at, dur: 0.15, peak: 0.32, filter: "lowpass", freq: 700, q: 0.9 }),
        noiseBurst({ at: at + 0.02, dur: 0.03, peak: 0.08, filter: "bandpass", freq: 1500, q: 1.6 }),
        tone({ type: "sine", from: 180, to: 88, at, dur: 0.055, peak: 0.12 }),
      ];
    },
    "brick-break"(at) {
      return [
        noiseBurst({ at, dur: 0.5, peak: 0.34, filter: "lowpass", freq: 1350, q: 0.8 }),
        tone({ type: "sine", from: 132, to: 46, at, dur: 0.34, peak: 0.24 }),
        noiseBurst({ at: at + 0.06, dur: 0.05, peak: 0.14, filter: "bandpass", freq: 2200, q: 1.4 }),
        noiseBurst({ at: at + 0.15, dur: 0.05, peak: 0.11, filter: "bandpass", freq: 1750, q: 1.4 }),
        noiseBurst({ at: at + 0.27, dur: 0.06, peak: 0.09, filter: "bandpass", freq: 2400, q: 1.4 }),
      ];
    },
    "steel-ping"(at) {
      const semitones = random() * 4 - 2;
      const base = 1500 * 2 ** (semitones / 12);
      return [
        tone({ type: "sine", from: base, at, dur: 0.5, peak: 0.2, attack: 0.002 }),
        tone({ type: "sine", from: base * 2.76, at, dur: 0.32, peak: 0.1, attack: 0.002 }),
        noiseBurst({ at, dur: 0.022, peak: 0.12, filter: "highpass", freq: 4200, q: 0.5 }),
      ];
    },
    "steel-break"(at) {
      const semitones = random() * 4 - 2;
      const base = 1500 * 2 ** (semitones / 12);
      return [
        tone({ type: "sine", from: base, at, dur: 0.4, peak: 0.18, attack: 0.002 }),
        noiseBurst({ at, dur: 0.38, peak: 0.3, filter: "lowpass", freq: 2400, q: 0.7 }),
        tone({ type: "sine", from: 150, to: 42, at, dur: 0.4, peak: 0.24 }),
      ];
    },
    siren(at, event) {
      const dur = held(event?.duration);
      const sweeps = Math.max(2, Math.round(dur / 0.75));
      const parts = [];
      for (let i = 0; i < sweeps; i += 1) {
        const slot = dur / sweeps;
        const rise = i % 2 === 0;
        parts.push(tone({ type: "sawtooth", from: rise ? 620 : 940, to: rise ? 940 : 620, at: at + i * slot, dur: slot * 0.62, peak: 0.12, attack: 0.03 }));
        parts.push(tone({ type: "sine", from: rise ? 310 : 470, to: rise ? 470 : 310, at: at + i * slot, dur: slot * 0.62, peak: 0.1, attack: 0.03 }));
      }
      return parts;
    },
    "weak-hit"(at) {
      return [
        tone({ type: "square", from: 540, to: 210, at, dur: 0.11, peak: 0.2 }),
        noiseBurst({ at, dur: 0.13, peak: 0.3, filter: "bandpass", freq: 3400, q: 0.8 }),
        tone({ type: "sine", from: 2250, to: 1760, at, dur: 0.22, peak: 0.12, attack: 0.002 }),
      ];
    },
    "tank-clank"(at) {
      return [
        tone({ type: "square", from: 320, to: 140, at, dur: 0.09, peak: 0.16 }),
        noiseBurst({ at, dur: 0.09, peak: 0.22, filter: "bandpass", freq: 2200, q: 0.9 }),
        tone({ type: "sine", from: 1460, to: 1180, at, dur: 0.16, peak: 0.07, attack: 0.002 }),
      ];
    },
    "shell-pop"(at) {
      return [
        noiseBurst({ at, dur: 0.05, peak: 0.22, filter: "highpass", freq: 1700, q: 0.6 }),
        tone({ type: "sine", from: 720, to: 340, at, dur: 0.05, peak: 0.1 }),
      ];
    },
    "tank-destroy"(at) {
      return [
        noiseBurst({ at, dur: 0.05, peak: 0.3, filter: "highpass", freq: 3600, q: 0.5 }),
        noiseBurst({ at: at + 0.01, dur: 0.55, peak: 0.4, filter: "lowpass", freq: 720, q: 0.7 }),
        tone({ type: "sine", from: 118, to: 34, at: at + 0.01, dur: 0.55, peak: 0.3 }),
        noiseBurst({ at: at + 0.12, dur: 0.05, peak: 0.12, filter: "bandpass", freq: 1900, q: 1.2 }),
        noiseBurst({ at: at + 0.24, dur: 0.05, peak: 0.1, filter: "bandpass", freq: 2500, q: 1.2 }),
        noiseBurst({ at: at + 0.4, dur: 0.06, peak: 0.08, filter: "bandpass", freq: 1500, q: 1.2 }),
      ];
    },
    "boss-destroy"(at) {
      return [
        noiseBurst({ at, dur: 0.07, peak: 0.34, filter: "highpass", freq: 3200, q: 0.5 }),
        noiseBurst({ at: at + 0.02, dur: 1.2, peak: 0.44, filter: "lowpass", freq: 360, q: 0.7 }),
        tone({ type: "sine", from: 72, to: 24, at: at + 0.02, dur: 1.4, peak: 0.34 }),
        tone({ type: "sine", from: 41, to: 18, at: at + 0.2, dur: 1.6, peak: 0.3 }),
        noiseBurst({ at: at + 0.5, dur: 0.06, peak: 0.1, filter: "bandpass", freq: 1700, q: 1.2 }),
        noiseBurst({ at: at + 0.78, dur: 0.06, peak: 0.08, filter: "bandpass", freq: 1200, q: 1.2 }),
      ];
    },
    "eagle-destroy"(at) {
      return [
        tone({ type: "sine", from: 160, to: 36, at, dur: 1.0, peak: 0.42, attack: 0.005 }),
        tone({ type: "sine", from: 440, to: 110, at: at + 0.04, dur: 0.9, peak: 0.18 }),
        noiseBurst({ at, dur: 0.6, peak: 0.3, filter: "lowpass", freq: 420, q: 0.7 }),
      ];
    },
    destroy(at) {
      return [
        noiseBurst({ at, dur: 0.38, peak: 0.32, filter: "lowpass", freq: 820, q: 0.7 }),
        tone({ type: "sine", from: 126, to: 40, at, dur: 0.4, peak: 0.24 }),
      ];
    },
    "big-destroy"(at) {
      return [
        noiseBurst({ at, dur: 1.0, peak: 0.44, filter: "lowpass", freq: 420, q: 0.7 }),
        tone({ type: "sine", from: 82, to: 26, at, dur: 1.05, peak: 0.34 }),
        tone({ type: "sine", from: 44, to: 20, at: at + 0.1, dur: 1.1, peak: 0.24 }),
      ];
    },
    "pickup-defensive"(at) {
      return [
        tone({ type: "triangle", from: 523, at, dur: 0.1, peak: 0.16 }),
        tone({ type: "triangle", from: 659, at: at + 0.07, dur: 0.1, peak: 0.15 }),
        tone({ type: "triangle", from: 784, at: at + 0.14, dur: 0.14, peak: 0.15 }),
      ];
    },
    "pickup-offensive"(at) {
      return [
        tone({ type: "square", from: 392, at, dur: 0.09, peak: 0.11 }),
        tone({ type: "square", from: 523, at: at + 0.07, dur: 0.09, peak: 0.11 }),
        tone({ type: "square", from: 659, at: at + 0.14, dur: 0.12, peak: 0.12 }),
        noiseBurst({ at, dur: 0.03, peak: 0.1, filter: "highpass", freq: 3200, q: 0.6 }),
      ];
    },
    "pickup-ability"(at) {
      return [
        tone({ type: "sine", from: 520, to: 1420, at, dur: 0.26, peak: 0.14, attack: 0.02 }),
        tone({ type: "triangle", from: 1046, at: at + 0.2, dur: 0.1, peak: 0.12 }),
        tone({ type: "triangle", from: 1318, at: at + 0.27, dur: 0.12, peak: 0.1 }),
      ];
    },
    "pickup-life"(at) {
      return [
        tone({ type: "triangle", from: 523, at, dur: 0.12, peak: 0.16 }),
        tone({ type: "triangle", from: 659, at: at + 0.08, dur: 0.12, peak: 0.15 }),
        tone({ type: "triangle", from: 784, at: at + 0.16, dur: 0.12, peak: 0.15 }),
        tone({ type: "triangle", from: 1046, at: at + 0.24, dur: 0.2, peak: 0.16 }),
      ];
    },
  });

  function detach(voice) {
    const index = voices.indexOf(voice);
    if (index >= 0) voices.splice(index, 1);
  }

  function registerVoice(cue, nodes, sources) {
    serial += 1;
    const voice = { cue, serial, stopped: false, remaining: sources.length };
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
    if (voices.length > peakVoices) peakVoices = voices.length;
  }

  function lowestVoice() {
    let victim = null;
    for (const voice of voices) {
      if (victim === null) {
        victim = voice;
        continue;
      }
      const priority = CUE_PRIORITY[voice.cue] ?? 0;
      const victimPriority = CUE_PRIORITY[victim.cue] ?? 0;
      if (priority < victimPriority || (priority === victimPriority && voice.serial < victim.serial)) {
        victim = voice;
      }
    }
    return victim;
  }

  function makeRoom(cue) {
    const limit = CUE_LIMITS[cue] ?? DEFAULT_CUE_LIMIT;
    while (true) {
      const same = voices.filter((voice) => voice.cue === cue);
      if (same.length < limit) break;
      same[0].stop();
    }
    while (voices.length >= TOTAL_VOICE_CAP) {
      const victim = lowestVoice();
      if (victim === null) break;
      if ((CUE_PRIORITY[cue] ?? 0) <= (CUE_PRIORITY[victim.cue] ?? 0)) return false;
      victim.stop();
    }
    return true;
  }

  function playCue(cue, at, event) {
    const builder = CUE_BUILDERS[cue];
    if (typeof builder !== "function") return false;
    if (!makeRoom(cue)) return false;
    playedCount += 1;
    recentCues.push(cue);
    if (recentCues.length > 8) recentCues.splice(0, recentCues.length - 8);
    const cents = (random() * 2 - 1) * CUE_JITTER_CENTS;
    variation.pitch = 2 ** (cents / 1200);
    variation.gain = 0.9 + random() * 0.2;
    variation.offset = random() * 0.4;
    const parts = builder(at, event);
    const nodes = [];
    const sources = [];
    for (const part of parts) {
      nodes.push(...part.nodes);
      sources.push(...part.sources);
    }
    registerVoice(cue, nodes, sources);
    return true;
  }

  function applyEngine() {
    if (engine === null) return;
    const t = ctx.currentTime;
    const frequencyValue = ENGINE_IDLE_HZ + (ENGINE_TOP_HZ - ENGINE_IDLE_HZ) * engineLevel;
    const gainValue = ENGINE_IDLE_GAIN + (ENGINE_MOVE_GAIN - ENGINE_IDLE_GAIN) * engineLevel;
    engine.osc.frequency.setTargetAtTime(frequencyValue, t, 0.06);
    engine.gain.gain.setTargetAtTime(gainValue, t, 0.08);
  }

  function startEngine() {
    if (!engineEnabled || ctx === null || engine !== null) return;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(ENGINE_IDLE_HZ, ctx.currentTime);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(340, ctx.currentTime);
    filter.Q.setValueAtTime(1.2, ctx.currentTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    osc.start(ctx.currentTime);
    engine = { osc, filter, gain };
    applyEngine();
  }

  function initContext() {
    if (ctx !== null) return;
    ctx = suppliedContext ?? new AudioContextCtor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : CUE_BUS_GAIN;
    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 4;
    compressor.ratio.value = 12;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.12;
    master.connect(compressor);
    compressor.connect(ctx.destination);
    startEngine();
  }

  function unlock() {
    if (suppliedContext === null && AudioContextCtor === null) return false;
    initContext();
    gestureSeen = true;
    if (!renderMode() && ctx.state === "suspended" && typeof ctx.resume === "function") {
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
      const cue = cueForEvent(event);
      if (cue === null || played.has(cue)) continue;
      played.add(cue);
      playCue(cue, at, event);
    }
  }

  function setEngine(level) {
    const value = Number(level);
    engineLevel = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
    if (ctx !== null) applyEngine();
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (ctx !== null && master !== null) {
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(muted ? 0 : CUE_BUS_GAIN, t, 0.015);
    }
  }

  function setBackgrounded(hidden) {
    if (ctx === null || renderMode()) return;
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
      peakVoices,
      played: playedCount,
      recent: [...recentCues],
      lastError,
      engine: {
        level: engineLevel,
        frequency: ENGINE_IDLE_HZ + (ENGINE_TOP_HZ - ENGINE_IDLE_HZ) * engineLevel,
        gain: ENGINE_IDLE_GAIN + (ENGINE_MOVE_GAIN - ENGINE_IDLE_GAIN) * engineLevel,
        active: engine !== null,
      },
    };
  }

  return {
    unlock,
    playEvents,
    setMuted,
    setBackgrounded,
    setEngine,
    snapshot,
    get muted() {
      return muted;
    },
  };
}
