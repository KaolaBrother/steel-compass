import { resolveAudioContextCtor } from "../audio.mjs";

export const VOICE = Object.freeze({ bases: Object.freeze({ zh: "./story/voice/", en: "./story/voice/en/" }), gain: 1, battle: 1.5, soft: 0.5, fade: 0.05 });

export function readVoiceManifest(value) {
  const { format, lines } = value ?? {};
  if (typeof format !== "string" || !/^[a-z0-9]{2,5}$/.test(format)) return null;
  return lines !== null && typeof lines === "object" && !Array.isArray(lines) ? { format, lines } : null;
}

export function createOwnMix(AudioContextCtor = resolveAudioContextCtor()) {
  let context = null;

  function wake() {
    if (context === null || context.state === "running") return;
    context.resume().catch(() => {});
  }

  return {
    mix: () => (context === null ? null : { context, input: context.destination }),
    unlock() {
      if (AudioContextCtor === null) return;
      try {
        context ??= new AudioContextCtor();
      } catch {
        return;
      }
      wake();
    },
    setBackgrounded(hidden) {
      if (hidden) context?.suspend().catch(() => {});
      else wake();
    },
  };
}

function decode(context, bytes) {
  return new Promise((resolve, reject) => {
    const result = context.decodeAudioData(bytes, resolve, reject);
    if (typeof result?.then === "function") result.then(resolve, reject);
  });
}

export function createVoice({ mix, fetch: fetcher = globalThis.fetch?.bind(globalThis), base = VOICE.bases.zh, on = true, gain: full = VOICE.gain, onSpeak = () => {} }) {
  let setting = on;
  let muted = false;
  let paused = false;
  let speaking = false;
  let gain = null;
  let now = null;
  const shelves = new Map();

  function speak(value) {
    if (value === speaking) return;
    speaking = value;
    onSpeak(value);
  }

  function level() {
    return muted ? 0 : full * (setting === "soft" ? VOICE.soft : 1);
  }

  function glide() {
    if (gain !== null) gain.gain.setTargetAtTime(level(), gain.context.currentTime, 0.015);
  }

  function output() {
    const shared = mix();
    if (shared === null) return null;
    if (gain === null) {
      gain = shared.context.createGain();
      gain.gain.value = level();
      gain.connect(shared.input);
    }
    return shared.context;
  }

  async function read(path, as) {
    const response = await fetcher(path);
    if (response.ok === false) throw new Error(`${path} ${response.status}`);
    return response[as]();
  }

  function shelf() {
    if (!shelves.has(base)) {
      const manifest = read(`${base}manifest.json`, "json").then(readVoiceManifest).catch(() => null);
      shelves.set(base, { from: base, manifest, takes: new Map() });
    }
    return shelves.get(base);
  }

  function load(id) {
    if (setting === false) return Promise.resolve(null);
    const { from, manifest, takes } = shelf();
    if (!takes.has(id)) {
      takes.set(id, manifest
        .then(async (table) => {
          const entry = table?.lines[id];
          if (entry === undefined) return null;
          const bytes = await read(`${from}${id}.${table.format}`, "arrayBuffer");
          return { bytes, gain: entry.gain ?? 1, buffer: null, broken: false };
        })
        .catch(() => null));
    }
    return takes.get(id);
  }

  function unpack(take, context) {
    if (take.bytes === null) return;
    const { bytes } = take;
    take.bytes = null;
    decode(context, bytes).then(
      (buffer) => {
        take.buffer = buffer;
      },
      () => {
        take.broken = true;
      },
    );
  }

  function begin(line, context) {
    const source = context.createBufferSource();
    const loud = context.createGain();
    source.buffer = line.take.buffer;
    loud.gain.value = line.take.gain;
    source.connect(loud);
    loud.connect(gain);
    source.onended = () => {
      source.disconnect();
      loud.disconnect();
      if (line.source !== source) return;
      line.source = null;
      line.state = "done";
      speak(false);
    };
    source.start(0, line.offset);
    Object.assign(line, { source, loud, from: context.currentTime, state: "on" });
    speak(true);
  }

  function halt(line) {
    if (line?.source == null) return;
    const { source, loud } = line;
    const at = source.context.currentTime;
    line.offset += at - line.from;
    line.source = null;
    loud.gain.setValueAtTime(line.take.gain, at);
    loud.gain.linearRampToValueAtTime(0, at + VOICE.fade);
    source.stop(at + VOICE.fade);
    speak(false);
  }

  function stop() {
    halt(now);
    now = null;
  }

  function step() {
    if (now === null) return "none";
    if (now.state !== "wait" || now.take === null) return now.state;
    const context = output();
    if (context === null) return now.state;
    if (now.take.broken) now.state = "none";
    else if (now.take.buffer === null) unpack(now.take, context);
    else if (context.state === "running" && !paused) begin(now, context);
    return now.state;
  }

  function say(id) {
    stop();
    if (setting === false || muted) return;
    const line = { id, state: "wait", take: null, source: null, loud: null, from: 0, offset: 0 };
    now = line;
    load(id).then((take) => {
      if (take === null) line.state = "none";
      else line.take = take;
    });
  }

  return {
    load,
    say,
    stop,
    step,
    locked: () => now !== null && now.state === "wait" && now.take !== null && mix()?.context.state !== "running",
    setPaused(value) {
      if (value === paused) return;
      paused = value;
      if (!paused || now?.state !== "on") return;
      halt(now);
      now.state = "wait";
    },
    setMuted(value) {
      muted = value;
      glide();
    },
    setBase(value) {
      if (value === base) return;
      base = value;
      if (now !== null && now.state !== "done") say(now.id);
    },
    setOn(value) {
      setting = value;
      if (setting === false) stop();
      glide();
    },
    snapshot: () => ({ on: setting, muted, paused, speaking, line: now?.id ?? null, state: now?.state ?? "none" }),
  };
}
