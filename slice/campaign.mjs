import {
  SNAPSHOT_VERSION,
  SnapshotError,
  captureCampaignSnapshot,
  hydrateCampaignSnapshot,
} from "./campaign-snapshot.mjs";
import { BOSSES } from "./encounters.mjs";
import { BOSS_DUELS, abilityStatuses, createSlice, stepSlice } from "./game-slice.mjs";
import {
  ACTIONS,
  BONUS_BANNER_DURATION,
  BONUS_HUD_MESSAGES,
  LABELS,
  SCREENS,
  abilityBanner,
  createScreenState,
} from "./screens.mjs";
import { STAGES } from "./stage-layouts.mjs";
import { STAKES } from "./stakes.mjs";

export { SNAPSHOT_VERSION, SnapshotError, captureCampaignSnapshot };

const MAP_EXITS = new Set([SCREENS.paused, SCREENS.gameOver, SCREENS.levelComplete]);
const RESTARTABLE = new Set([SCREENS.paused, SCREENS.levelComplete]);

export function createCampaign(options = {}) {
  const campaign = {
    state: createScreenState({ screen: SCREENS.menu }),
    level: 1,
    slice: null,
    maxEnemies: 0,
    bonusBanner: null,
  };

  function sliceOptions() {
    const seeded = {};
    if (options.enemySeed !== undefined) seeded.enemySeed = options.enemySeed;
    if (options.rng !== undefined) seeded.rng = options.rng;
    return seeded;
  }

  function activeBossHud(slice) {
    if (!slice || slice.outcome !== null) return null;
    const boss = slice.enemies.find(
      (enemy) => enemy.alive && enemy.variant === "boss" && enemy.encounter && BOSS_DUELS[enemy.encounter],
    );
    if (!boss) return null;
    const spec = BOSS_DUELS[boss.encounter];
    const info = BOSSES[boss.encounter];
    const cue = boss.attack?.kind === "phase-cue" && boss.attack?.stage === "cue"
      ? {
          nextPhase: boss.attack.phase ?? ((boss.duel?.phase ?? 0) + 1),
          remaining: Math.max(0, boss.attack.remaining),
          duration: boss.attack.duration,
        }
      : null;
    return {
      encounter: boss.encounter,
      name: info?.name ?? boss.encounter,
      health: Math.max(0, boss.health),
      maxHealth: boss.maxHealth,
      phase: boss.duel?.phase ?? 0,
      phaseCount: spec.phases.length,
      thresholds: [...spec.thresholds],
      phaseCue: cue,
    };
  }

  function sameBossHud(a, b) {
    if (a === b) return true;
    if (a === null || b === null) return false;
    if (
      a.encounter !== b.encounter
      || a.name !== b.name
      || a.health !== b.health
      || a.maxHealth !== b.maxHealth
      || a.phase !== b.phase
      || a.phaseCount !== b.phaseCount
      || a.thresholds.length !== b.thresholds.length
    ) {
      return false;
    }
    for (let i = 0; i < a.thresholds.length; i += 1) {
      if (a.thresholds[i] !== b.thresholds[i]) return false;
    }
    if (a.phaseCue === b.phaseCue) return true;
    if (a.phaseCue === null || b.phaseCue === null) return false;
    return (
      a.phaseCue.nextPhase === b.phaseCue.nextPhase
      && a.phaseCue.remaining === b.phaseCue.remaining
      && a.phaseCue.duration === b.phaseCue.duration
    );
  }

  function hudEnemies() {
    const wave = campaign.slice?.wave;
    return wave ? wave.remaining + wave.active : 0;
  }

  function hudHealth(slice) {
    const player = slice.player;
    if (!player) return 0;
    return player.active === false ? 0 : Math.max(0, player.health);
  }

  function hudChain(slice) {
    return slice.chain?.multiplier ?? 1;
  }

  function enter(level, run) {
    campaign.level = level;
    campaign.bonusBanner = null;
    campaign.slice = createSlice({
      stage: level,
      wave: { score: run.score, lives: run.lives, encounter: level },
      abilityCharges: run.abilityCharges,
      ...sliceOptions(),
    });
    campaign.maxEnemies = campaign.slice.wave.remaining;
    campaign.state = createScreenState({
      screen: SCREENS.playing,
      level,
      score: campaign.slice.score,
      lives: campaign.slice.lives,
      enemies: hudEnemies(),
      health: hudHealth(campaign.slice),
      chain: hudChain(campaign.slice),
      boss: activeBossHud(campaign.slice),
      abilities: abilityStatuses(campaign.slice),
    });
  }

  function freshRun() {
    return { score: 0, lives: STAKES.startLives };
  }

  function retryRun() {
    const entry = campaign.slice?.entry;
    return {
      score: entry?.score ?? 0,
      lives: STAKES.startLives,
      abilityCharges: entry ? { ...entry.abilityCharges } : undefined,
    };
  }

  function carriedRun() {
    return {
      score: campaign.slice?.score ?? 0,
      lives: campaign.slice?.lives ?? STAKES.startLives,
      abilityCharges: campaign.slice ? { ...campaign.slice.abilityCharges } : undefined,
    };
  }

  function toMenu() {
    campaign.slice = null;
    campaign.maxEnemies = 0;
    campaign.bonusBanner = null;
    campaign.state = createScreenState({
      ...campaign.state,
      screen: SCREENS.menu,
      bonus: null,
      countdown: null,
      warning: null,
      boss: null,
      buffs: [],
      heavyShell: 0,
      eagleWard: false,
      abilities: null,
    });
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
      if (state.screen === SCREENS.menu) {
        show(SCREENS.levelSelect);
      } else if (MAP_EXITS.has(state.screen)) {
        toMenu();
        show(SCREENS.levelSelect);
      }
    } else if (type === ACTIONS.restart) {
      if (RESTARTABLE.has(state.screen)) enter(state.level, retryRun());
    } else if (type === ACTIONS.back) {
      if (state.screen === SCREENS.levelSelect) toMenu();
    } else if (type === ACTIONS.selectLevel) {
      enter(request.level, freshRun());
    } else if (type === ACTIONS.pause) {
      if (state.screen === SCREENS.playing) show(SCREENS.paused);
      else if (state.screen === SCREENS.paused) show(SCREENS.playing);
      else if (state.screen === SCREENS.gameOver) enter(state.level, retryRun());
    } else if (type === ACTIONS.resume) {
      if (state.screen === SCREENS.paused) show(SCREENS.playing);
    } else if (type === ACTIONS.retry) {
      if (state.screen === SCREENS.gameOver) enter(state.level, retryRun());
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

  function activeBuffs(slice) {
    const buffs = [];
    const player = slice.player;
    if (player && player.active !== false) {
      if (player.invincible > 0 && player.invincibleSource === "pickup") {
        buffs.push({ label: LABELS.buffInvincibility, seconds: player.invincible });
      }
      if (player.rapidFire) {
        let rapidTimer = Number.POSITIVE_INFINITY;
        for (const entry of slice.activeBonuses) {
          if (entry.type === "rapid-fire" && entry.timer > 0 && entry.timer < rapidTimer) {
            rapidTimer = entry.timer;
          }
        }
        if (Number.isFinite(rapidTimer)) {
          buffs.push({ label: LABELS.buffRapidFire, seconds: rapidTimer });
        }
      }
    }
    if (slice.fortify && slice.fortify.timer > 0) {
      buffs.push({ label: LABELS.buffFortify, seconds: slice.fortify.timer });
    }
    let freezeTimer = 0;
    for (const enemy of slice.enemies) {
      if (enemy.alive && enemy.frozen && enemy.frozenTimer > freezeTimer) {
        freezeTimer = enemy.frozenTimer;
      }
    }
    if (freezeTimer > 0) {
      buffs.push({ label: LABELS.buffFreeze, seconds: freezeTimer });
    }
    return buffs;
  }

  function sameBuffs(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i].label !== b[i].label || a[i].seconds !== b[i].seconds) return false;
    }
    return true;
  }

  function sameAbilities(a, b) {
    for (const key of ["missileStrike", "airSupport"]) {
      const left = a[key];
      const right = b[key];
      if (left.count !== right.count || left.usable !== right.usable || left.reason !== right.reason) {
        return false;
      }
    }
    return true;
  }

  function step(input, dt) {
    const slice = campaign.slice;
    if (campaign.state.screen !== SCREENS.playing || slice === null || slice.outcome !== null) {
      return [];
    }
    const events = stepSlice(slice, input, dt);
    if (campaign.bonusBanner !== null) {
      campaign.bonusBanner.timer -= dt;
      if (campaign.bonusBanner.timer <= 0) campaign.bonusBanner = null;
    }
    let transition = null;
    for (const event of events) {
      if (event.type === "bonus-collected") {
        const message = event.ability !== undefined
          ? abilityBanner(event.ability, event.count, event.full)
          : (BONUS_HUD_MESSAGES[event.bonusType] ?? null);
        if (message !== null) {
          campaign.bonusBanner = { text: message, timer: BONUS_BANNER_DURATION };
        }
      } else if (event.type === "player-destroyed") {
        campaign.bonusBanner = null;
      } else if (event.type === "game-over") {
        campaign.bonusBanner = null;
        transition = {
          screen: SCREENS.gameOver,
          gameOverMessage: event.cause === "eagle" ? LABELS.eagleDestroyed : LABELS.tankDestroyed,
          stats: { ...campaign.state.stats, stageScore: slice.score - slice.entry.score },
        };
      } else if (event.type === "level-complete") {
        campaign.bonusBanner = null;
        transition = {
          screen: SCREENS.levelComplete,
          stats: {
            score: slice.score,
            tanksDestroyed: campaign.maxEnemies - slice.wave.remaining,
            timeSeconds: event.timeSeconds,
            stageScore: slice.score - slice.entry.score,
            stars: event.stars,
            bonuses: { ...event.bonuses },
          },
        };
      }
    }
    const respawnTimer = transition === null ? (slice.wave?.respawnTimer ?? null) : null;
    const buffs = transition === null && respawnTimer === null ? activeBuffs(slice) : [];
    const countdown = respawnTimer !== null
      ? { label: LABELS.respawning, seconds: respawnTimer }
      : buffs.length > 0
        ? { label: buffs[0].label, seconds: buffs[0].seconds }
        : null;
    const bonus = transition === null ? (campaign.bonusBanner?.text ?? null) : null;
    const warning = transition === null && slice.missileWarning !== null ? LABELS.missileWarning : null;
    const boss = transition === null ? activeBossHud(slice) : null;
    const state = campaign.state;
    const patch = {
      ...state,
      ...(transition ?? {}),
      score: slice.score,
      lives: slice.lives,
      enemies: hudEnemies(),
      health: hudHealth(slice),
      chain: hudChain(slice),
      bonus,
      warning,
      boss,
      countdown,
      buffs,
      heavyShell: slice.heavyShell ?? 0,
      eagleWard: slice.eagleWard === true,
      abilities: abilityStatuses(slice),
    };
    if (
      patch.screen !== state.screen
      || patch.score !== state.score
      || patch.lives !== state.lives
      || patch.enemies !== state.enemies
      || patch.health !== state.health
      || patch.chain !== state.chain
      || patch.heavyShell !== state.heavyShell
      || patch.eagleWard !== state.eagleWard
      || patch.gameOverMessage !== state.gameOverMessage
      || patch.bonus !== state.bonus
      || patch.warning !== state.warning
      || !sameBossHud(patch.boss, state.boss)
      || patch.countdown?.label !== state.countdown?.label
      || patch.countdown?.seconds !== state.countdown?.seconds
      || !sameBuffs(patch.buffs, state.buffs)
      || !sameAbilities(patch.abilities, state.abilities)
      || patch.stats.score !== state.stats.score
      || patch.stats.tanksDestroyed !== state.stats.tanksDestroyed
      || patch.stats.timeSeconds !== state.stats.timeSeconds
    ) {
      campaign.state = createScreenState(patch);
    }
    return events;
  }

  function buildScreenStateFrom(hydrated) {
    const slice = hydrated.slice;
    const isComplete = hydrated.screen === SCREENS.levelComplete;
    const respawnTimer = isComplete ? null : (slice.wave?.respawnTimer ?? null);
    const buffs = !isComplete && respawnTimer === null ? activeBuffs(slice) : [];
    const countdown = respawnTimer !== null
      ? { label: LABELS.respawning, seconds: respawnTimer }
      : buffs.length > 0
        ? { label: buffs[0].label, seconds: buffs[0].seconds }
        : null;
    const bonus = isComplete ? null : (hydrated.bonusBanner?.text ?? null);
    const warning = !isComplete && slice.missileWarning !== null ? LABELS.missileWarning : null;
    const boss = isComplete ? null : activeBossHud(slice);
    const enemies = slice.wave ? slice.wave.remaining + slice.wave.active : 0;
    return createScreenState({
      screen: hydrated.screen,
      level: hydrated.level,
      score: slice.score,
      lives: slice.lives,
      enemies,
      health: hudHealth(slice),
      chain: hudChain(slice),
      bonus,
      warning,
      boss,
      countdown,
      buffs,
      heavyShell: slice.heavyShell ?? 0,
      eagleWard: slice.eagleWard === true,
      abilities: abilityStatuses(slice),
      stats: {
        score: hydrated.stats.score,
        tanksDestroyed: hydrated.stats.tanksDestroyed,
        timeSeconds: hydrated.stats.timeSeconds,
        stageScore: hydrated.stats.stageScore,
        stars: hydrated.stats.stars,
        bonuses: { ...hydrated.stats.bonuses },
      },
    });
  }

  function capture() {
    return captureCampaignSnapshot(campaign);
  }

  function restore(snapshot) {
    const hydrated = hydrateCampaignSnapshot(snapshot);
    const nextState = buildScreenStateFrom(hydrated);
    campaign.level = hydrated.level;
    campaign.slice = hydrated.slice;
    campaign.maxEnemies = hydrated.maxEnemies;
    campaign.bonusBanner = hydrated.bonusBanner;
    campaign.state = nextState;
    return handle;
  }

  function sync() {
    const slice = campaign.slice;
    if (slice === null) return campaign.state;
    const screen = campaign.state.screen;
    const active = screen === SCREENS.playing || screen === SCREENS.paused;
    const boss = active ? activeBossHud(slice) : null;
    const warning = active && slice.outcome === null && slice.missileWarning !== null ? LABELS.missileWarning : null;
    if (sameBossHud(boss, campaign.state.boss) && warning === campaign.state.warning) {
      return campaign.state;
    }
    campaign.state = createScreenState({
      ...campaign.state,
      boss,
      warning,
    });
    return campaign.state;
  }

  const handle = {
    campaign,
    action,
    step,
    sync,
    capture,
    restore,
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

  return handle;
}

export function restoreCampaignSnapshot(snapshot, options = {}) {
  const handle = createCampaign(options);
  return handle.restore(snapshot);
}
