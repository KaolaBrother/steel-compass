import { createSlice, stepSlice, WAVE } from "./game-slice.mjs";
import {
  ACTIONS,
  DEFAULT_TIME_SECONDS,
  LABELS,
  SCREENS,
  createScreenState,
} from "./screens.mjs";
import { STAGES } from "./stage-layouts.mjs";

export function createCampaign(options = {}) {
  const campaign = {
    state: createScreenState({ screen: SCREENS.menu }),
    level: 1,
    slice: null,
    maxEnemies: 0,
  };

  function sliceOptions() {
    const seeded = {};
    if (options.enemySeed !== undefined) seeded.enemySeed = options.enemySeed;
    if (options.rng !== undefined) seeded.rng = options.rng;
    return seeded;
  }

  function hudEnemies() {
    const wave = campaign.slice?.wave;
    return wave ? wave.remaining + wave.active : 0;
  }

  function enter(level, run) {
    campaign.level = level;
    campaign.slice = createSlice({
      stage: level,
      wave: { score: run.score, lives: run.lives },
      ...sliceOptions(),
    });
    campaign.maxEnemies = campaign.slice.wave.remaining;
    campaign.state = createScreenState({
      screen: SCREENS.playing,
      level,
      score: campaign.slice.score,
      lives: campaign.slice.lives,
      enemies: hudEnemies(),
    });
  }

  function freshRun() {
    return { score: 0, lives: WAVE.lives };
  }

  function carriedRun() {
    return {
      score: campaign.slice?.score ?? 0,
      lives: campaign.slice?.lives ?? WAVE.lives,
    };
  }

  function toMenu() {
    campaign.slice = null;
    campaign.maxEnemies = 0;
    campaign.state = createScreenState({ ...campaign.state, screen: SCREENS.menu });
  }

  function show(screen) {
    campaign.state = createScreenState({ ...campaign.state, screen });
  }

  function action(request) {
    const type = request?.type;
    const state = campaign.state;
    if (type === ACTIONS.start) {
      enter(1, freshRun());
    } else if (type === ACTIONS.levelSelect) {
      if (state.screen === SCREENS.menu) show(SCREENS.levelSelect);
    } else if (type === ACTIONS.back) {
      if (state.screen === SCREENS.levelSelect) toMenu();
    } else if (type === ACTIONS.selectLevel) {
      enter(request.level, freshRun());
    } else if (type === ACTIONS.pause) {
      if (state.screen === SCREENS.playing) show(SCREENS.paused);
      else if (state.screen === SCREENS.paused) show(SCREENS.playing);
      else if (state.screen === SCREENS.gameOver) enter(state.level, freshRun());
    } else if (type === ACTIONS.resume) {
      if (state.screen === SCREENS.paused) show(SCREENS.playing);
    } else if (type === ACTIONS.retry) {
      if (state.screen === SCREENS.gameOver) enter(state.level, freshRun());
    } else if (type === ACTIONS.menu) {
      toMenu();
    } else if (type === ACTIONS.continue) {
      if (state.screen === SCREENS.levelComplete) {
        if (state.level >= STAGES.length) toMenu();
        else enter(state.level + 1, carriedRun());
      }
    }
    return campaign.state;
  }

  function step(input, dt) {
    const slice = campaign.slice;
    if (campaign.state.screen !== SCREENS.playing || slice === null || slice.outcome !== null) {
      return [];
    }
    const events = stepSlice(slice, input, dt);
    let transition = null;
    for (const event of events) {
      if (event.type === "game-over") {
        transition = {
          screen: SCREENS.gameOver,
          gameOverMessage: event.cause === "eagle" ? LABELS.eagleDestroyed : LABELS.tankDestroyed,
        };
      } else if (event.type === "level-complete") {
        transition = {
          screen: SCREENS.levelComplete,
          stats: {
            score: slice.score,
            tanksDestroyed: campaign.maxEnemies - slice.wave.remaining,
            timeSeconds: DEFAULT_TIME_SECONDS,
          },
        };
      }
    }
    const respawnTimer = slice.wave?.respawnTimer ?? null;
    const state = campaign.state;
    const patch = {
      ...state,
      ...(transition ?? {}),
      score: slice.score,
      lives: slice.lives,
      enemies: hudEnemies(),
      countdown: respawnTimer === null ? null : { label: LABELS.respawning, seconds: respawnTimer },
    };
    if (
      patch.screen !== state.screen
      || patch.score !== state.score
      || patch.lives !== state.lives
      || patch.enemies !== state.enemies
      || patch.gameOverMessage !== state.gameOverMessage
      || patch.countdown?.seconds !== state.countdown?.seconds
      || patch.stats.score !== state.stats.score
      || patch.stats.tanksDestroyed !== state.stats.tanksDestroyed
      || patch.stats.timeSeconds !== state.stats.timeSeconds
    ) {
      campaign.state = createScreenState(patch);
    }
    return events;
  }

  return {
    campaign,
    action,
    step,
    get state() {
      return campaign.state;
    },
    get level() {
      return campaign.level;
    },
    get slice() {
      return campaign.slice;
    },
  };
}
