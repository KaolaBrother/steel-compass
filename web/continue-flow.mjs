import { hydrateCampaignSnapshot } from "../slice/campaign-snapshot.mjs";
import { ACTIONS, LABELS, SCREENS, stageLabel } from "../slice/screens.mjs";
import { STAGES } from "../slice/stage-layouts.mjs";
import { createCheckpointSaver } from "./checkpoint.mjs";

const SAVEABLE_SCREENS = new Set([
  SCREENS.playing,
  SCREENS.paused,
  SCREENS.levelComplete,
]);

const BOUNDARY_EVENTS = new Set([
  "player-destroyed",
  "player-respawned",
  "bonus-collected",
  "missile-strike-started",
  "air-support-called",
  "enemy-destroyed",
  "boss-destroyed",
  "level-complete",
]);

export function validateCheckpointSnapshot(state) {
  try {
    hydrateCampaignSnapshot(state);
    return true;
  } catch {
    return false;
  }
}

export function checkpointSummary(snapshot) {
  if (
    snapshot === null
    || typeof snapshot !== "object"
    || !Number.isInteger(snapshot.level)
    || snapshot.slice === null
    || typeof snapshot.slice !== "object"
  ) {
    return null;
  }
  const level = snapshot.level;
  const score = snapshot.slice.score;
  let lives = snapshot.slice.lives;
  if (!Number.isFinite(score) || !Number.isFinite(lives) || level < 1 || level > STAGES.length) {
    return null;
  }
  let stageStart = false;
  try {
    const hydrated = hydrateCampaignSnapshot(snapshot);
    stageStart = hydrated.stageStart === true;
    lives = hydrated.slice.lives;
  } catch {
    stageStart = false;
  }
  const stage = stageStart ? `${stageLabel(level)}（${LABELS.stageRestart}）` : stageLabel(level);
  return {
    level,
    score,
    lives,
    screen: snapshot.screen,
    stageStart,
    label: `${LABELS.resume} · ${stage} · ${LABELS.score} ${score} · ${LABELS.lives} ${lives}`,
  };
}

export function hasDirectStageQuery(search) {
  const params = new URLSearchParams(search ?? "");
  return params.has("stage") || params.has("level");
}

function terminalEvent(campaign, events) {
  for (const event of events) {
    if (event.type === "game-over") return true;
    if (event.type === "level-complete" && campaign.level >= STAGES.length) return true;
  }
  return false;
}

function boundaryEvent(event) {
  if (BOUNDARY_EVENTS.has(event.type)) return true;
  return event.type === "tank-hit" && event.target === "player";
}

export function createContinueFlow(options = {}) {
  const campaign = options.campaign;
  if (!campaign) throw new TypeError("createContinueFlow needs a campaign");
  const search = options.search ?? "";
  const isolated = hasDirectStageQuery(search);
  const enabled = options.enabled !== false && !isolated;
  let flow = null;
  const saver = createCheckpointSaver({
    key: options.key,
    intervalMs: options.intervalMs,
    storage: options.storage,
    events: options.events,
    document: options.document,
    now: options.now,
    stringify: options.stringify,
    isHidden: options.isHidden,
    capture: () => flow.captureState(),
    decode: validateCheckpointSnapshot,
  });

  let revision = 0;
  let offered = null;
  let lastCapture = null;

  function nextRevision() {
    revision += 1;
    return revision;
  }

  function saveable() {
    if (!enabled || campaign.slice === null || campaign.slice === undefined) return false;
    const screen = campaign.state.screen;
    if (!SAVEABLE_SCREENS.has(screen)) return false;
    return !(screen === SCREENS.levelComplete && campaign.level >= STAGES.length);
  }

  function captureState() {
    if (!saveable()) throw new Error("campaign is not at a saveable checkpoint");
    lastCapture = campaign.capture();
    return lastCapture;
  }

  function noteWritten() {
    if (lastCapture === null) return;
    const tick = saver.snapshot().savedTick;
    offered = {
      tick,
      snapshot: lastCapture,
      summary: checkpointSummary(lastCapture),
    };
  }

  function writeCheckpoint(tick = nextRevision()) {
    if (!saveable()) return false;
    const written = saver.transition(tick);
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
    const loaded = saver.load();
    if (loaded === null) {
      offered = null;
      return null;
    }
    revision = Math.max(revision, loaded.tick);
    offered = {
      tick: loaded.tick,
      snapshot: loaded.state,
      summary: checkpointSummary(loaded.state),
    };
    return offered;
  }

  function action(request) {
    const type = request?.type;
    if (type === ACTIONS.continueSaved) {
      const record = loadOffer();
      if (record === null) {
        return { state: campaign.state, restored: false, missing: true };
      }
      campaign.restore(record.snapshot);
      revision = Math.max(revision, record.tick);
      return { state: campaign.state, restored: true, tick: record.tick };
    }

    const before = {
      screen: campaign.state.screen,
      slice: campaign.slice,
    };
    if ((type === ACTIONS.menu || type === ACTIONS.levelSelect) && saveable()) writeCheckpoint();
    campaign.action(request);

    const entered = campaign.slice !== null
      && campaign.slice !== before.slice
      && campaign.state.screen === SCREENS.playing;
    const carriedAdvance = type === ACTIONS.continue
      && before.screen === SCREENS.levelComplete
      && entered;
    if (entered) {
      if (!carriedAdvance) clear();
      writeCheckpoint();
    } else if (
      type === ACTIONS.pause
      && before.screen === SCREENS.playing
      && campaign.state.screen === SCREENS.paused
    ) {
      writeCheckpoint();
    }
    return { state: campaign.state, restored: false, entered, carriedAdvance };
  }

  function afterStep(events = []) {
    if (!enabled || campaign.slice === null || campaign.slice === undefined) return events;
    const tick = nextRevision();
    saver.markDirty(tick);
    if (terminalEvent(campaign, events)) {
      clear();
      return events;
    }
    if (events.some(boundaryEvent)) writeCheckpoint(tick);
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
      isolated,
      revision,
      offered: offered === null
        ? null
        : { tick: offered.tick, summary: offered.summary },
      saver: saver.snapshot(),
    };
  }

  function dispose() {
    saver.dispose();
  }

  flow = {
    action,
    afterStep,
    update,
    summary,
    refresh: loadOffer,
    captureState,
    saveable,
    clear,
    flush: () => {
      const written = saver.flush();
      if (written) noteWritten();
      return written;
    },
    snapshot,
    dispose,
    get enabled() {
      return enabled;
    },
    get isolated() {
      return isolated;
    },
  };
  loadOffer();
  return flow;
}
