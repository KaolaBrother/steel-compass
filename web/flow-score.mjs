import { SCREENS } from "../slice/screens.mjs";
import { tallyFrame } from "./stage-flow.mjs";

export const FLOW_BUS_GAIN = 0.5;
export const VOICE_CAP = 8;
export const LOOKAHEAD_SECONDS = 0.01;
export const ALARM_SECONDS = 0.95;
export const HEARTBEAT_PERIOD = 0.9;
export const STAGGER_SECONDS = 0.045;
export const FOCUS_SUPPRESS_MS = 400;
export const CUE_SUPPRESS_MS = 120;
export const DUCK_EVENT_SECONDS = 0.4;
export const INTRO_DUCK_SECONDS = 1.2;
export const FANFARE_DUCK_SECONDS = 2.0;

const DUCK_EVENT_TYPES = new Set([
  "bomb-exploded",
  "boss-destroyed",
  "tank-destroyed",
  "enemy-destroyed",
  "player-destroyed",
  "missile-impact",
  "missile-wall-impact",
  "missile-ground-impact",
  "mortar-impact",
]);

const BACK_CONTROLS = new Set(["level-select-back", "campaign-close"]);
const CUE_RECENT = 10;

function chainFrequency(multiplier) {
  const step = Math.max(2, Math.min(5, Math.trunc(multiplier)));
  return 523.25 * 2 ** ((step - 2) * 3 / 12);
}

export function createFlowScore(options = {}) {
  const campaign = options.campaign ?? null;
  const stageFlow = options.stageFlow ?? null;
  const bgm = options.bgm ?? null;
  const suppliedContext = options.context ?? null;
  const suppliedBus = options.bus ?? null;
  const doc = options.document ?? globalThis.document ?? null;
  const target = options.target ?? doc?.defaultView ?? globalThis.window ?? null;
  const now = typeof options.now === "function" ? options.now : () => Date.now();
  const random = typeof options.random === "function" ? options.random : Math.random;
  let ctx = null;
  let busNode = null;
  let flowMaster = null;
  let noise = null;
  let muted = false;
  const voices = [];
  const recent = [];
  let serial = 0;
  let playedCount = 0;
  let lastError = null;
  let lastScreen = campaign?.state?.screen ?? null;
  let introSeen = false;
  let tally = null;
  let heartClock = 0;
  let alarmUntil = -1;
  let lastPointerAt = -Infinity;
  let lastCueAt = -Infinity;

  function context() {
    if (suppliedContext !== null) return suppliedContext;
    return bgm?.context?.() ?? null;
  }

  function bus() {
    if (suppliedBus !== null && typeof suppliedBus === "object") return suppliedBus;
    if (typeof suppliedBus === "function") return suppliedBus();
    return bgm?.bus?.() ?? null;
  }

  function renderMode() {
    return suppliedContext !== null || bgm?.renderMode?.() === true;
  }

  function ready() {
    const active = context();
    return active !== null && (renderMode() || active.state === "running");
  }

  function getNoise() {
    if (noise === null) {
      const length = Math.floor(ctx.sampleRate);
      noise = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = random() * 2 - 1;
    }
    return noise;
  }

  function tone({ type, from, to = null, at, dur, peak, attack = 0.004 }) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    if (to !== null && to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), at + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(gain);
    gain.connect(flowMaster);
    osc.start(at);
    osc.stop(at + dur + 0.05);
    return { nodes: [osc, gain], sources: [osc] };
  }

  function noiseBurst({ at, dur, peak, attack = 0.003, filter = "lowpass", freq = 1000, q = 0.7 }) {
    const source = ctx.createBufferSource();
    source.buffer = getNoise();
    const biquad = ctx.createBiquadFilter();
    biquad.type = filter;
    biquad.frequency.value = freq;
    biquad.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    source.connect(biquad);
    biquad.connect(gain);
    gain.connect(flowMaster);
    source.start(at, random() * 0.4);
    source.stop(at + dur + 0.05);
    return { nodes: [source, biquad, gain], sources: [source] };
  }

  const CUE_BUILDERS = Object.freeze({
    "ui-focus"(at) {
      return [tone({ type: "sine", from: 1900, to: 1600, at, dur: 0.035, peak: 0.05, attack: 0.002 })];
    },
    "ui-confirm"(at) {
      return [
        tone({ type: "triangle", from: 620, at, dur: 0.07, peak: 0.11, attack: 0.003 }),
        tone({ type: "triangle", from: 930, at: at + 0.06, dur: 0.09, peak: 0.11, attack: 0.003 }),
      ];
    },
    "ui-back"(at) {
      return [
        tone({ type: "triangle", from: 540, at, dur: 0.07, peak: 0.1, attack: 0.003 }),
        tone({ type: "triangle", from: 400, at: at + 0.06, dur: 0.09, peak: 0.1, attack: 0.003 }),
      ];
    },
    "ui-locked"(at) {
      return [
        tone({ type: "sine", from: 150, to: 82, at, dur: 0.13, peak: 0.24, attack: 0.004 }),
        noiseBurst({ at, dur: 0.09, peak: 0.14, filter: "lowpass", freq: 320, q: 0.8 }),
      ];
    },
    "stinger-intro"(at) {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      return notes.flatMap((freq, index) => [
        tone({ type: "triangle", from: freq, at: at + index * 0.14, dur: 0.22, peak: 0.14, attack: 0.01 }),
        tone({ type: "sine", from: freq * 2, at: at + index * 0.14, dur: 0.18, peak: 0.05, attack: 0.01 }),
      ]);
    },
    fanfare(at) {
      const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
      const parts = notes.flatMap((freq, index) => [
        tone({ type: "square", from: freq, at: at + index * 0.11, dur: 0.16, peak: 0.07, attack: 0.005 }),
        tone({ type: "triangle", from: freq, at: at + index * 0.11, dur: 0.2, peak: 0.12, attack: 0.005 }),
      ]);
      parts.push(tone({ type: "sine", from: 130.8, at: at + 0.6, dur: 0.9, peak: 0.16, attack: 0.02 }));
      parts.push(tone({ type: "sine", from: 196, at: at + 0.6, dur: 0.9, peak: 0.12, attack: 0.02 }));
      return parts;
    },
    "tally-tick"(at) {
      return [tone({ type: "square", from: 1250, at, dur: 0.045, peak: 0.07, attack: 0.002 })];
    },
    "tally-stamp"(at) {
      return [
        tone({ type: "sine", from: 240, to: 90, at, dur: 0.16, peak: 0.2, attack: 0.003 }),
        noiseBurst({ at, dur: 0.07, peak: 0.12, filter: "lowpass", freq: 900, q: 0.8 }),
      ];
    },
    "sting-down"(at) {
      const notes = [392, 329.6, 261.6, 196];
      return notes.flatMap((freq, index) => [
        tone({ type: "sawtooth", from: freq, at: at + index * 0.3, dur: 0.34, peak: 0.09, attack: 0.02 }),
        tone({ type: "sine", from: freq / 2, at: at + index * 0.3, dur: 0.4, peak: 0.12, attack: 0.02 }),
      ]);
    },
    alarm(at) {
      const parts = [];
      for (let i = 0; i < 3; i += 1) {
        const slot = at + i * 0.3;
        parts.push(tone({ type: "square", from: 740, at: slot, dur: 0.13, peak: 0.09, attack: 0.004 }));
        parts.push(tone({ type: "square", from: 587, at: slot + 0.14, dur: 0.13, peak: 0.09, attack: 0.004 }));
      }
      return parts;
    },
    heartbeat(at) {
      return [
        tone({ type: "sine", from: 72, to: 44, at, dur: 0.11, peak: 0.07, attack: 0.004 }),
        tone({ type: "sine", from: 66, to: 40, at: at + 0.17, dur: 0.13, peak: 0.055, attack: 0.004 }),
      ];
    },
    chain(at, event) {
      return [
        tone({ type: "sine", from: chainFrequency(event?.multiplier), at, dur: 0.13, peak: 0.13, attack: 0.004 }),
        tone({ type: "triangle", from: chainFrequency(event?.multiplier) * 2, at, dur: 0.1, peak: 0.05, attack: 0.004 }),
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
  }

  function makeRoom() {
    while (voices.length >= VOICE_CAP) {
      let victim = voices[0];
      for (const voice of voices) {
        if (voice.serial < victim.serial) victim = voice;
      }
      victim.stop();
    }
  }

  function playCue(cue, event = null, delay = 0) {
    const active = context();
    if (active === null || !ready() || muted) return false;
    const output = bus();
    if (output === null || output === undefined) return false;
    if (ctx === null || flowMaster === null) {
      ctx = active;
      flowMaster = ctx.createGain();
      flowMaster.gain.value = FLOW_BUS_GAIN;
      flowMaster.connect(output);
    }
    const builder = CUE_BUILDERS[cue];
    if (typeof builder !== "function") return false;
    makeRoom();
    playedCount += 1;
    recent.push(cue);
    if (recent.length > CUE_RECENT) recent.splice(0, recent.length - CUE_RECENT);
    const at = ctx.currentTime + LOOKAHEAD_SECONDS + delay;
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

  function uiCue(cue) {
    lastCueAt = now();
    playCue(cue);
  }

  function onPointerDown() {
    lastPointerAt = now();
  }

  function onFocusIn(event) {
    const element = event.target;
    if (!(element instanceof (doc?.defaultView?.HTMLElement ?? Object))) return;
    if (now() - lastPointerAt < FOCUS_SUPPRESS_MS) return;
    if (now() - lastCueAt < CUE_SUPPRESS_MS) return;
    uiCue("ui-focus");
  }

  function onClick(event) {
    const control = event.target?.closest?.("button, [data-control]");
    if (!control) return;
    if (control.dataset?.locked === "true" || control.closest?.("[data-locked='true']")) {
      uiCue("ui-locked");
      return;
    }
    uiCue(BACK_CONTROLS.has(control.dataset?.control) ? "ui-back" : "ui-confirm");
  }

  if (target !== null && typeof target.addEventListener === "function" && doc !== null) {
    const host = options.root ?? doc;
    host.addEventListener?.("focusin", onFocusIn);
    host.addEventListener?.("click", onClick);
    target.addEventListener("pointerdown", onPointerDown, true);
  }

  function bind() {
    introSeen = false;
    tally = null;
    heartClock = 0;
  }

  function stepTally(frame) {
    if (tally === null || tally.slice !== campaign?.slice) {
      tally = { slice: campaign?.slice ?? null, rows: 0, total: false, stars: 0, stagger: 0 };
    }
    const shown = frame.rows.reduce((count, row) => count + (row.shown ? 1 : 0), 0);
    while (tally.rows < shown) {
      tally.rows += 1;
      playCue("tally-tick", null, tally.stagger * STAGGER_SECONDS);
      tally.stagger += 1;
    }
    if (!tally.total && frame.rows.length > 0 && frame.rows.every((row) => row.shown)) {
      tally.total = true;
      playCue("tally-tick", null, tally.stagger * STAGGER_SECONDS);
      tally.stagger += 1;
    }
    while (tally.stars < frame.stars) {
      tally.stars += 1;
      playCue("tally-stamp", null, tally.stagger * STAGGER_SECONDS);
      tally.stagger += 1;
    }
  }

  function stepEvents(events, at) {
    if (!Array.isArray(events)) return;
    let alarmed = false;
    for (const event of events) {
      if (event === null || typeof event !== "object") continue;
      if (event.type === "eagle-threatened") {
        if (!alarmed && at >= alarmUntil && playCue("alarm")) {
          alarmed = true;
          alarmUntil = at + ALARM_SECONDS;
        }
      } else if (event.type === "chain-changed" && event.cause === "kill") {
        playCue("chain", event);
      } else if (
        DUCK_EVENT_TYPES.has(event.type)
        || (event.type === "wall-destroyed" && event.element === "eagle")
      ) {
        bgm?.duck?.(DUCK_EVENT_SECONDS);
      }
    }
  }

  function update(dt, events = []) {
    muted = bgm?.muted === true;
    const screen = campaign?.state?.screen ?? null;
    if (screen !== lastScreen) {
      if (screen === SCREENS.levelComplete) {
        playCue("fanfare");
        bgm?.duck?.(FANFARE_DUCK_SECONDS);
      } else if (screen === SCREENS.gameOver) {
        playCue("sting-down");
      }
      lastScreen = screen;
    }
    const snapshot = stageFlow?.snapshot?.() ?? null;
    const intro = snapshot?.intro ?? null;
    if (intro !== null && !introSeen) {
      introSeen = true;
      playCue("stinger-intro");
      bgm?.duck?.(INTRO_DUCK_SECONDS);
    } else if (intro === null) {
      introSeen = false;
    }
    const tallySnapshot = snapshot?.tally ?? null;
    if (screen === SCREENS.levelComplete && tallySnapshot !== null) {
      stepTally(tallyFrame(tallySnapshot.model, tallySnapshot.elapsed));
    } else {
      tally = null;
    }
    const slice = campaign?.slice ?? null;
    const player = slice?.player ?? null;
    const critical = screen === SCREENS.playing
      && player !== null
      && player.active !== false
      && player.health > 0
      && player.health <= 1;
    if (critical) {
      heartClock += dt;
      if (heartClock >= HEARTBEAT_PERIOD) {
        heartClock = 0;
        playCue("heartbeat");
      }
    } else {
      heartClock = 0;
    }
    stepEvents(events, ctx === null ? 0 : ctx.currentTime);
  }

  function snapshot() {
    return {
      muted,
      contextState: ctx === null ? "none" : ctx.state,
      voices: voices.length,
      played: playedCount,
      recent: [...recent],
      lastError,
      screen: lastScreen,
      introSeen,
      tally: tally === null ? null : { rows: tally.rows, total: tally.total, stars: tally.stars },
      heartbeat: { clock: heartClock, active: heartClock > 0 },
      alarmUntil,
    };
  }

  return {
    bind,
    update,
    snapshot,
    playCue,
    get muted() {
      return muted;
    },
  };
}
