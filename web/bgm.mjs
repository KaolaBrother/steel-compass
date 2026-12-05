const TRACK_COUNT = 10;
export const BGM_VOLUME = 0.4;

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
  const volume = options.volume ?? BGM_VOLUME;
  let element = null;
  let stage = 1;
  let path = bgmTrackPath(stage);
  let loadedPath = null;
  let unlocked = false;
  let active = false;
  let muted = false;
  let hidden = false;
  let wanted = false;
  let needsPlay = false;
  let playRequests = 0;
  let pauseRequests = 0;
  let lastError = null;

  function shouldPlay() {
    return unlocked && active && !muted && !hidden;
  }

  function ensureElement() {
    if (element === null) {
      element = createElement();
      if (element === null || element === undefined) return null;
      element.loop = true;
      element.volume = volume;
      element.preload = "auto";
      element.muted = muted;
    }
    if (loadedPath !== path) {
      element.src = path;
      loadedPath = path;
      needsPlay = true;
    }
    return element;
  }

  function rememberError(err) {
    lastError = String(err?.message ?? err);
  }

  function requestPlay(target) {
    playRequests += 1;
    try {
      const playing = target.play();
      if (playing && typeof playing.catch === "function") {
        playing.catch((err) => rememberError(err));
      }
    } catch (err) {
      rememberError(err);
    }
  }

  function requestPause(target) {
    pauseRequests += 1;
    try {
      target.pause();
    } catch (err) {
      rememberError(err);
    }
  }

  function update() {
    const target = ensureElement();
    if (target === null) return;
    target.muted = muted;
    const nextWanted = shouldPlay();
    if (nextWanted) {
      if (!wanted || needsPlay || target.paused === true) requestPlay(target);
    } else if (wanted || target.paused === false) {
      requestPause(target);
    }
    wanted = nextWanted;
    needsPlay = false;
  }

  function unlock() {
    unlocked = true;
    update();
    return element !== null;
  }

  function setStage(nextStage) {
    const next = bgmTrackNumber(nextStage);
    if (next === stage) return;
    stage = next;
    path = bgmTrackPath(stage);
    update();
  }

  function setActive(value) {
    const next = Boolean(value);
    if (next === active) return;
    active = next;
    update();
  }

  function setMuted(value) {
    const next = Boolean(value);
    if (next === muted) return;
    muted = next;
    update();
  }

  function setBackgrounded(value) {
    const next = Boolean(value);
    if (next === hidden) return;
    hidden = next;
    update();
  }

  function snapshot() {
    return {
      stage,
      path,
      source: loadedPath,
      volume,
      loop: element?.loop ?? true,
      unlocked,
      active,
      muted,
      hidden,
      wanted,
      paused: element?.paused ?? null,
      playing: wanted && element !== null && element.paused === false,
      playRequests,
      pauseRequests,
      lastError,
    };
  }

  return {
    unlock,
    setStage,
    setActive,
    setMuted,
    setBackgrounded,
    snapshot,
    get muted() {
      return muted;
    },
  };
}
