export const ARENA_FLOW = Object.freeze({
  introSeconds: 3.2,
  endSeconds: 1.6,
  chapterSeconds: 5,
  nextSeconds: 10,
});

export const FLOW_SCREENS = Object.freeze(["chapter", "scene", "intro", "play", "pick", "paused", "complete", "over"]);

const RUNNING = new Set(["play", "pick"]);
const INTERLUDES = new Set(["chapter", "scene"]);

export function createArenaFlow({ introSeconds = ARENA_FLOW.introSeconds, endSeconds = ARENA_FLOW.endSeconds } = {}) {
  let screen = "intro";
  let clock = 0;
  let resumeTo = "play";
  let ending = null;
  const log = [];

  function go(next, cause) {
    if (next === screen) return false;
    log.push({ from: screen, to: next, cause });
    if (log.length > 40) log.shift();
    screen = next;
    clock = 0;
    return true;
  }

  return {
    get screen() {
      return screen;
    },
    get clock() {
      return clock;
    },
    running() {
      return RUNNING.has(screen);
    },
    skip() {
      return screen === "intro" ? go("play", "skip") : false;
    },
    interlude(next) {
      return INTERLUDES.has(next) && !RUNNING.has(screen) && screen !== "paused" ? go(next, "story") : false;
    },
    togglePause() {
      if (RUNNING.has(screen)) {
        resumeTo = screen;
        return go("paused", "pause");
      }
      if (screen === "paused") return go(resumeTo, "resume");
      return false;
    },
    restart() {
      ending = null;
      resumeTo = "play";
      go("intro", "restart");
      clock = 0;
      return true;
    },
    restore(next = "play", { resumeTo: resume = null } = {}) {
      if (!RUNNING.has(next) && next !== "paused") return false;
      ending = null;
      resumeTo = resume === "pick" ? "pick" : "play";
      go(next, "restore");
      clock = 0;
      return true;
    },
    update(dt, { outcome = null, offer = false } = {}) {
      clock += dt > 0 ? dt : 0;
      if (screen === "intro" && clock >= introSeconds) go("play", "timer");
      if (screen === "paused") return screen;
      if (outcome !== null && (screen === "play" || screen === "pick")) {
        if (ending === null) ending = { outcome, left: endSeconds };
        ending.left -= dt > 0 ? dt : 0;
        if (ending.left <= 0) go(ending.outcome === "level-complete" ? "complete" : "over", ending.outcome);
        return screen;
      }
      if (screen === "play" && offer) go("pick", "offer");
      else if (screen === "pick" && !offer) go("play", "picked");
      return screen;
    },
    snapshot() {
      return { screen, clock, ending: ending ? { ...ending } : null, log: log.map((e) => ({ ...e })) };
    },
  };
}
