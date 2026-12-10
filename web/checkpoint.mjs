export const CHECKPOINT_VERSION = 1;
export const CHECKPOINT_KEY = "3dbattlecity:checkpoint:v1";
export const CHECKPOINT_INTERVAL_MS = 2000;

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch (err) {
    return null;
  }
}

function defaultEvents() {
  return typeof globalThis.addEventListener === "function" ? globalThis : null;
}

function defaultDocument() {
  return typeof globalThis.document === "object" && globalThis.document !== null
    ? globalThis.document
    : null;
}

export function createCheckpointSaver(options = {}) {
  const key = options.key ?? CHECKPOINT_KEY;
  const version = options.version ?? CHECKPOINT_VERSION;
  const intervalMs = options.intervalMs ?? CHECKPOINT_INTERVAL_MS;
  const capture = options.capture ?? (() => null);
  const decode = options.decode ?? null;
  const stringify = options.stringify ?? JSON.stringify;
  const now = options.now ?? (() => Date.now());
  const storage = options.storage !== undefined ? options.storage : defaultStorage();
  const events = options.events !== undefined ? options.events : defaultEvents();
  const doc = options.document !== undefined ? options.document : defaultDocument();
  const isHidden =
    options.isHidden ?? (() => doc !== null && doc.visibilityState === "hidden");

  let dirty = false;
  let dirtyTick = null;
  let dirtySince = null;
  let savedTick = null;
  let disposed = false;
  let captures = 0;
  let writes = 0;
  let clears = 0;
  let lastError = null;
  let captureMs = 0;
  let writeMs = 0;
  let lastCaptureMs = 0;
  let lastWriteMs = 0;
  let maxWriteMs = 0;

  function rememberError(err) {
    lastError = String(err?.message ?? err);
  }

  function writeNow() {
    if (storage === null) {
      lastError = "storage-unavailable";
      dirtySince = now();
      return false;
    }
    const tick = dirtyTick;
    const captureStarted = now();
    let captured;
    try {
      captures += 1;
      captured = capture();
    } catch (err) {
      rememberError(err);
      dirtySince = now();
      return false;
    }
    const captureEnded = now();
    lastCaptureMs = Math.max(0, captureEnded - captureStarted);
    captureMs += lastCaptureMs;
    const writeStarted = now();
    let text;
    try {
      text = stringify({ v: version, tick, state: captured });
    } catch (err) {
      rememberError(err);
      dirtySince = now();
      return false;
    }
    try {
      storage.setItem(key, text);
    } catch (err) {
      rememberError(err);
      dirtySince = now();
      return false;
    }
    const writeEnded = now();
    lastWriteMs = Math.max(0, writeEnded - writeStarted);
    writeMs += lastWriteMs;
    maxWriteMs = Math.max(maxWriteMs, lastWriteMs);
    dirty = false;
    savedTick = tick;
    writes += 1;
    lastError = null;
    return true;
  }

  function markDirty(tick = null) {
    if (disposed) return;
    if (tick !== null && savedTick !== null && tick <= savedTick) return;
    if (!dirty) {
      dirty = true;
      dirtySince = now();
      dirtyTick = tick ?? savedTick ?? 0;
    } else if (tick !== null && (dirtyTick === null || tick > dirtyTick)) {
      dirtyTick = tick;
    }
  }

  function update() {
    if (disposed || !dirty) return false;
    if (now() - dirtySince < intervalMs) return false;
    return writeNow();
  }

  function transition(tick) {
    if (disposed) return false;
    if (!dirty && savedTick !== null && tick <= savedTick) return false;
    markDirty(tick);
    return writeNow();
  }

  function flush() {
    if (disposed || !dirty) return false;
    return writeNow();
  }

  function load() {
    if (storage === null) return null;
    let raw;
    try {
      raw = storage.getItem(key);
    } catch (err) {
      rememberError(err);
      return null;
    }
    if (typeof raw !== "string") return null;
    let record;
    try {
      record = JSON.parse(raw);
    } catch (err) {
      return null;
    }
    if (
      record === null ||
      typeof record !== "object" ||
      record.v !== version ||
      !Number.isFinite(record.tick)
    ) {
      return null;
    }
    if (decode === null) return { tick: record.tick, state: record.state };
    let decoded;
    try {
      decoded = decode(record.state);
    } catch (err) {
      rememberError(err);
      return null;
    }
    if (!decoded) return null;
    return { tick: record.tick, state: decoded === true ? record.state : decoded };
  }

  function clear() {
    dirty = false;
    dirtyTick = null;
    dirtySince = null;
    savedTick = null;
    clears += 1;
    if (storage === null) return;
    try {
      storage.removeItem(key);
    } catch (err) {
      rememberError(err);
    }
  }

  function onVisibilityChange() {
    if (isHidden()) flush();
  }

  function onUnload() {
    flush();
  }

  if (doc !== null && typeof doc.addEventListener === "function") {
    doc.addEventListener("visibilitychange", onVisibilityChange);
  }
  if (events !== null && typeof events.addEventListener === "function") {
    events.addEventListener("pagehide", onUnload);
    events.addEventListener("beforeunload", onUnload);
  }

  function dispose() {
    if (doc !== null && typeof doc.removeEventListener === "function") {
      doc.removeEventListener("visibilitychange", onVisibilityChange);
    }
    if (events !== null && typeof events.removeEventListener === "function") {
      events.removeEventListener("pagehide", onUnload);
      events.removeEventListener("beforeunload", onUnload);
    }
    disposed = true;
    dirty = false;
  }

  function snapshot() {
    return {
      key,
      intervalMs,
      dirty,
      dirtyTick,
      dirtySince,
      savedTick,
      disposed,
      captures,
      writes,
      clears,
      lastError,
      durations: {
        captureMs,
        writeMs,
        lastCaptureMs,
        lastWriteMs,
        maxWriteMs,
      },
      storageAvailable: storage !== null,
    };
  }

  return {
    markDirty,
    update,
    transition,
    flush,
    load,
    clear,
    dispose,
    snapshot,
    get dirty() {
      return dirty;
    },
  };
}
