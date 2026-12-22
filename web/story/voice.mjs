import { resolveAudioContextCtor } from "../audio.mjs";

export const VOICE = Object.freeze({ base: "./story/voice/", gain: 1, fade: 0.05 });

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

export function createVoice({ mix, fetch: fetcher = globalThis.fetch?.bind(globalThis), base = VOICE.base, on = true, onSpeak = () => {} }) {
  let enabled = on;
  let muted = false;
  let paused = false;
  let speaking = false;
  let gain = null;
  let manifest = null;
  let now = null;
  const takes = new Map();

  function speak(value) {
    if (value === speaking) return;
    speaking = value;
    onSpeak(value);
  }

  function output() {
    const shared = mix();
    if (shared === null) return null;
    if (gain === null) {
      gain = shared.context.createGain();
      gain.gain.value = muted ? 0 : VOICE.gain;
      gain.connect(shared.input);
    }
    return shared.context;
  }

  async function read(path, as) {
    const response = await fetcher(`${base}${path}`);
    if (response.ok === false) throw new Error(`${path} ${response.status}`);
    return response[as]();
  }

  function load(id) {
    if (!enabled) return Promise.resolve(null);
    manifest ??= read("manifest.json", "json").then(readVoiceManifest).catch(() => null);
    if (!takes.has(id)) {
      takes.set(id, manifest
        .then((table) => (table === null || table.lines[id] === undefined ? null : read(`${id}.${table.format}`, "arrayBuffer")))
        .then((bytes) => (bytes === null ? null : { bytes, buffer: null, broken: false }))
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
    const level = context.createGain();
    source.buffer = line.take.buffer;
    source.connect(level);
    level.connect(gain);
    source.onended = () => {
      source.disconnect();
      level.disconnect();
      if (line.source !== source) return;
      line.source = null;
      line.state = "done";
      speak(false);
    };
    source.start(0, line.offset);
    Object.assign(line, { source, level, from: context.currentTime, state: "on" });
    speak(true);
  }

  function halt(line) {
    if (line?.source == null) return;
    const { source, level } = line;
    const at = source.context.currentTime;
    line.offset += at - line.from;
    line.source = null;
    level.gain.setValueAtTime(1, at);
    level.gain.linearRampToValueAtTime(0, at + VOICE.fade);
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

  return {
    load,
    say(id) {
      stop();
      if (!enabled || muted) return;
      const line = { id, state: "wait", take: null, source: null, level: null, from: 0, offset: 0 };
      now = line;
      load(id).then((take) => {
        if (take === null) line.state = "none";
        else line.take = take;
      });
    },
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
      if (gain !== null) gain.gain.setTargetAtTime(muted ? 0 : VOICE.gain, gain.context.currentTime, 0.015);
    },
    setOn(value) {
      enabled = value;
      if (!enabled) stop();
    },
    snapshot: () => ({ on: enabled, muted, paused, speaking, line: now?.id ?? null, state: now?.state ?? "none" }),
  };
}
