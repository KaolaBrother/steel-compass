import { captureArenaCampaignSnapshot, hydrateArenaCampaignSnapshot } from "../../slice/arena-snapshot.mjs";
import { ARENA_REGISTRY } from "../../slice/arenas/registry.mjs";
import { LABELS } from "../../slice/screens.mjs";
import { createCheckpointSaver } from "../checkpoint.mjs";

export const ARENA_CHECKPOINT = Object.freeze({
  key: "3dbattlecity:checkpoint:v2",
  legacyKey: "3dbattlecity:checkpoint:v1",
  version: 2,
  legacyVersion: 1,
});

const SAVEABLE_SCREENS = new Set(["play", "pick", "paused"]);
const TERMINAL_EVENTS = new Set(["game-over", "level-complete"]);
const BOUNDARY_EVENTS = new Set([
  "phase-changed",
  "player-destroyed",
  "player-respawned",
  "bonus-collected",
  "missile-strike-started",
  "air-support-called",
  "boss-destroyed",
  "upgrade-offered",
  "upgrade-picked",
  "supply-landed",
]);

export function validateArenaCheckpointSnapshot(state) {
  try {
    hydrateArenaCampaignSnapshot(state);
    return true;
  } catch {
    return false;
  }
}

function stageTitle(level) {
  return ARENA_REGISTRY.find((entry) => entry.number === level)?.title ?? `第${level}关`;
}

export function arenaCheckpointSummary(snapshot) {
  if (snapshot === null || typeof snapshot !== "object") return null;
  let hydrated;
  try {
    hydrated = hydrateArenaCampaignSnapshot(snapshot);
  } catch {
    return null;
  }
  const stage = stageTitle(hydrated.level);
  const named = hydrated.stageStart ? `${stage}（${LABELS.stageRestart}）` : stage;
  return {
    level: hydrated.level,
    score: hydrated.score,
    lives: hydrated.lives,
    screen: hydrated.screen,
    stageStart: hydrated.stageStart,
    sourceVersion: hydrated.sourceVersion,
    label: `${LABELS.resume} · ${named} · ${LABELS.score} ${hydrated.score} · ${LABELS.lives} ${hydrated.lives}`,
  };
}

function boundaryEvent(event, sim) {
  if (BOUNDARY_EVENTS.has(event.type)) return true;
  if (event.type === "tank-destroyed" && event.faction === "enemy") return true;
  return event.type === "tank-hit" && event.target === sim.state.player.id && event.damage > 0;
}

export function sameArenaCheckpointMutators(snapshot, ids) {
  const saved = snapshot?.version === ARENA_CHECKPOINT.version && Array.isArray(snapshot.arena?.mutators) ? snapshot.arena.mutators : [];
  const wanted = Array.isArray(ids) ? ids : [];
  return saved.length === wanted.length && saved.every((id) => wanted.includes(id));
}

export function createArenaCheckpoint(options = {}) {
  const current = options.current ?? (() => null);
  const restore = options.restore ?? (() => false);
  const levelOf = options.level ?? (() => current()?.sim?.stage?.level ?? null);
  const accepts = options.accepts ?? (() => true);
  const enabled = options.enabled !== false;
  let flow = null;
  const legacy = createCheckpointSaver({
    key: options.legacyKey ?? ARENA_CHECKPOINT.legacyKey,
    version: ARENA_CHECKPOINT.legacyVersion,
    storage: options.storage,
    events: null,
    document: null,
    now: options.now ?? (() => performance.now()),
    capture: () => null,
    decode: validateArenaCheckpointSnapshot,
  });
  const saver = createCheckpointSaver({
    key: options.key ?? ARENA_CHECKPOINT.key,
    version: ARENA_CHECKPOINT.version,
    intervalMs: options.intervalMs,
    storage: options.storage,
    events: options.events,
    document: options.document,
    now: options.now ?? (() => performance.now()),
    stringify: options.stringify,
    isHidden: options.isHidden,
    capture: () => flow.captureState(),
    decode: validateArenaCheckpointSnapshot,
  });

  let revision = 0;
  let offered = null;
  let lastCapture = null;
  let lastRestoreError = null;

  function nextRevision() {
    revision += 1;
    return revision;
  }

  function currentLevel() {
    const level = levelOf();
    return Number.isInteger(level) && level > 0 ? level : null;
  }

  function saveable() {
    if (!enabled) return false;
    const level = currentLevel();
    const c = current();
    if (level === null || c?.sim?.stage?.level !== level) return false;
    if (!SAVEABLE_SCREENS.has(c.screen)) return false;
    return c.sim.state.outcome === null;
  }

  function captureState() {
    if (!saveable()) throw new Error("arena is not at a saveable checkpoint");
    const c = current();
    lastCapture = captureArenaCampaignSnapshot(c.sim, { screen: c.screen, medalEvents: c.medalEvents });
    return lastCapture;
  }

  function noteWritten() {
    if (lastCapture === null) return;
    const tick = saver.snapshot().savedTick;
    offered = {
      tick,
      snapshot: lastCapture,
      summary: arenaCheckpointSummary(lastCapture),
    };
  }

  function writeCheckpoint(tick = null) {
    if (!saveable()) return false;
    const written = saver.transition(tick ?? nextRevision());
    if (written) noteWritten();
    return written;
  }

  function clear() {
    if (!enabled) return false;
    saver.clear();
    offered = null;
    lastCapture = null;
    return true;
  }

  function loadOffer() {
    if (!enabled) {
      offered = null;
      return null;
    }
    const loaded = saver.load() ?? legacy.load();
    const level = currentLevel();
    if (loaded === null || loaded.state.level !== level || !accepts(loaded.state)) {
      offered = null;
      return null;
    }
    revision = Math.max(revision, loaded.tick);
    offered = {
      tick: loaded.tick,
      snapshot: loaded.state,
      summary: arenaCheckpointSummary(loaded.state),
    };
    return offered;
  }

  function continueSaved() {
    const record = loadOffer();
    if (record === null) return { restored: false, missing: true };
    let restored;
    try {
      restored = restore(record.snapshot, record);
      lastRestoreError = restored === false ? "restore-refused" : null;
    } catch (err) {
      restored = false;
      lastRestoreError = String(err?.stack ?? err);
    }
    if (restored === false) return { restored: false, tick: record.tick, error: lastRestoreError };
    revision = Math.max(revision, record.tick);
    return { restored: true, tick: record.tick };
  }

  function afterStep(events = []) {
    if (!enabled) return events;
    const c = current();
    if (!c?.sim) return events;
    const tick = nextRevision();
    saver.markDirty(tick);
    if (events.some((event) => TERMINAL_EVENTS.has(event.type)) || c.sim.state.outcome !== null) {
      clear();
      return events;
    }
    if (events.some((event) => boundaryEvent(event, c.sim))) writeCheckpoint(tick);
    return events;
  }

  function update() {
    if (!enabled) return false;
    const written = saver.update();
    if (written) noteWritten();
    return written;
  }

  function summary() {
    return offered?.summary ?? null;
  }

  function snapshot() {
    return {
      enabled,
      revision,
      offered: offered === null
        ? null
        : { tick: offered.tick, summary: offered.summary },
      saver: saver.snapshot(),
      lastRestoreError,
    };
  }

  flow = {
    afterStep,
    update,
    summary,
    refresh: loadOffer,
    continueSaved,
    captureState,
    saveable,
    writeCheckpoint,
    clear,
    flush: () => {
      const written = saver.flush();
      if (written) noteWritten();
      return written;
    },
    snapshot,
    dispose: () => {
      saver.dispose();
      legacy.dispose();
    },
    get enabled() {
      return enabled;
    },
  };
  loadOffer();
  return flow;
}
