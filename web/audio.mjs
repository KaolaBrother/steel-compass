import { SYNTH_RATE, bakeLoop, renderImpulse, renderSynth } from "./audio/sfx-synth.mjs";

export const CUE_BUS_GAIN = 0.75;
export const CUE_TALK_LEVEL = 0.5;
export const TOTAL_VOICE_CAP = 8;
export const ENGINE_IDLE_HZ = 55;
export const ENGINE_TOP_HZ = 104;
export const ENGINE_LOOP_HZ = 86;
export const ENGINE_IDLE_GAIN = 0.05;
export const ENGINE_MOVE_GAIN = 0.16;
export const ENGINE_TURN_GAIN = 0.27;
export const PLACEMENT_ROLLOFF = 0.5;
export const RUMBLE_GAIN = 0.34;
export const RUMBLE_RATE = Object.freeze([0.42, 0.72]);
export const ROTOR_GAIN = 0.3;
const HUMS = Object.freeze({
  rumble: Object.freeze({ synth: "tread", gain: RUMBLE_GAIN, rate: RUMBLE_RATE, cutoff: 420 }),
  rotor: Object.freeze({ synth: "rotor", gain: ROTOR_GAIN, rate: Object.freeze([0.94, 1.06]), cutoff: 1500 }),
});
export const BGM_DUCK_PRIORITY = 60;
export const OUTPUT_CEILING = 0.885;
export const REVERB_RETURN = 1;
export const SFX_STEMS = Object.freeze([
  "player-shot",
  "heavy-shot",
  "enemy-shot",
  "rail-crack",
  "tank-clank",
  "ricochet-ping",
  "weak-hit",
  "tank-destroy",
  "boss-destroy",
  "mortar-blast",
  "masonry-collapse",
  "reload-click",
  "stage-clear",
  "engine-loop",
]);
export const ENGINE_STEM = "engine-loop";
export const ENGINE_STEM_LOOP = Object.freeze({ from: 0.2, to: 2.52202, fade: 0.05 });
export const SILENT_EVENT_TYPES = Object.freeze([
  "missile-cleanup",
  "explosion-cleaned",
  "enemy-stalled",
  "fire-ended",
]);

const CUE_JITTER_CENTS = 30;
const TONAL_JITTER_CENTS = 5;
const DEFAULT_CUE_LIMIT = 2;
const LOOKAHEAD_SECONDS = 0.01;
const PENDING_CUE_CAP = 16;
const EXCERPT_FADE_SECONDS = 0.05;
const CEILING_KNEE = 0.7;
const CEILING_RANGE = 2;
const CEILING_POINTS = 2049;
const WARM_SLICE_MS = 4;
const WARM_GAP_MS = 24;
const ENGINE_DRIVE_REST = 0.35;
const ENGINE_DRIVE_LOAD = 0.45;
const ENGINE_DRIVE_CURVE = 2.2;
const ENGINE_LOAD_SECONDS = 0.6;
const ENGINE_TURN_LOAD = 0.3;
const BUS_THRESHOLD_DB = -3;
const BUS_KNEE_DB = 4;
const BUS_RATIO = 8;
const BUS_ATTACK_SECONDS = 0.003;
const BUS_RELEASE_SECONDS = 0.2;
const VOICE_TAIL_SECONDS = 0.02;

export function sfxStemPath(name) {
  return `./audio/sfx/${name}.mp3`;
}

function ricochetPitch(event) {
  const speed = Number(event?.speed);
  const t = Math.min(26, Math.max(6, Number.isFinite(speed) ? speed : 16));
  return 2 ** ((t - 16) / 20);
}

const STYLE_LAYERS = Object.freeze({
  crush: Object.freeze([{ synth: "sting-crush", gain: 0.34 }]),
  chain: Object.freeze([{ synth: "sting-chain", gain: 0.3 }]),
  ricochet: Object.freeze([{ synth: "sting-ricochet", gain: 0.26 }]),
  kill: Object.freeze([{ synth: "sting-kill", gain: 0.3 }]),
});

function styleLayers(event) {
  return STYLE_LAYERS[event?.kind] ?? STYLE_LAYERS.kill;
}

export const CUE_LAYERS = Object.freeze({
  "player-shot": {
    send: 0.3,
    layers: [{ stem: "player-shot", gain: 2.4, synthGain: 0.4 }, { stem: "heavy-shot", gain: 0.3, synthGain: 0.3, rate: 1.25 }, { synth: "shot-crack", gain: 0.5 }],
  },
  "heavy-shot": { send: 0.34, layers: [{ stem: "heavy-shot", gain: 0.8, synthGain: 1.05 }, { synth: "shot-crack", gain: 0.3, rate: 0.8 }] },
  "enemy-shot": { send: 0.3, layers: [{ stem: "enemy-shot", gain: 3.8, synthGain: 0.4 }, { synth: "enemy-crack", gain: 0.4 }] },
  "rail-crack": { send: 0.36, layers: [{ stem: "rail-crack", gain: 1.7, synthGain: 0.6 }, { synth: "rail-zap", gain: 0.7 }] },
  "rail-charge": { send: 0.2, tonal: true, hold: 0.4, layers: [{ synth: "charge-whine", gain: 0.26, loop: true, glide: [0.6, 3.4], shape: [0.8, 0.08] }] },
  "mortar-launch": {
    send: 0.3,
    tonal: true,
    hold: 0.4,
    layers: [{ synth: "mortar-thump", gain: 0.6 }, { synth: "whistle", gain: 0.12, loop: true, glide: [1, 0.26], shape: [0.6, 0.4] }],
  },
  "mortar-blast": { send: 0.36, layers: [{ stem: "mortar-blast", gain: 0.8, synthGain: 0.9 }] },
  "special-warning": { send: 0.18, tonal: true, layers: [{ synth: "special-warning", gain: 0.26 }] },
  launch: { send: 0.3, layers: [{ synth: "launch", gain: 0.5 }] },
  warning: { send: 0.18, tonal: true, layers: [{ synth: "warning", gain: 0.39 }] },
  "brick-hit": { send: 0.22, layers: [{ stem: "masonry-collapse", synth: "brick-hit", gain: 0.4, synthGain: 0.5, rate: 1.3, dur: 0.2 }] },
  "steel-ping": { send: 0.32, jitter: 120, layers: [{ synth: "steel-ping", gain: 0.47 }] },
  "steel-break": { send: 0.3, layers: [{ stem: "tank-clank", gain: 0.45, synthGain: 0.45, rate: 0.8 }, { stem: "weak-hit", gain: 1, synthGain: 0.4, rate: 0.75 }] },
  siren: { send: 0.2, tonal: true, hold: 0.75, layers: [{ synth: "siren", gain: 0.36, loop: true, shape: [0.05, 0.12] }] },
  "weak-hit": { send: 0.26, layers: [{ stem: "weak-hit", gain: 1.6, synthGain: 0.76 }] },
  "tank-clank": { send: 0.22, layers: [{ stem: "tank-clank", gain: 0.46, synthGain: 0.56 }] },
  "armour-pierce": { send: 0.24, layers: [{ stem: "tank-clank", gain: 0.4, synthGain: 0.42, rate: 0.75 }, { synth: "pierce-tear", gain: 0.45 }] },
  "shell-pop": { send: 0.2, layers: [{ synth: "shell-pop", gain: 0.3 }] },
  "tank-destroy": { send: 0.36, layers: [{ stem: "tank-destroy", gain: 0.72, synthGain: 0.9 }] },
  "boss-destroy": {
    send: 0.38,
    layers: [{ stem: "boss-destroy", gain: 1, synthGain: 1.15 }, { stem: "tank-destroy", gain: 0.5, synthGain: 0.55, rate: 0.7, at: 0.25 }],
  },
  "beacon-destroy": { send: 0.4, layers: [{ stem: "boss-destroy", gain: 1, synthGain: 1.15, rate: 0.82 }] },
  destroy: { send: 0.34, layers: [{ stem: "mortar-blast", gain: 0.6, synthGain: 0.86, rate: 1.2 }] },
  "big-destroy": { send: 0.38, layers: [{ stem: "mortar-blast", gain: 0.95, synthGain: 1, rate: 0.8 }] },
  "pickup-defensive": { send: 0.24, tonal: true, layers: [{ synth: "pickup-defensive", gain: 0.38 }] },
  "pickup-offensive": { send: 0.24, tonal: true, layers: [{ synth: "pickup-offensive", gain: 0.38 }] },
  "pickup-ability": { send: 0.24, tonal: true, layers: [{ synth: "pickup-ability", gain: 0.38 }] },
  "pickup-life": { send: 0.26, tonal: true, layers: [{ synth: "pickup-life", gain: 0.4 }] },
  "stage-start": { send: 0.26, tonal: true, layers: [{ synth: "stage-start", gain: 0.5 }] },
  "stage-clear": { send: 0.3, tonal: true, wide: true, layers: [{ stem: "stage-clear", gain: 1.6, synthGain: 0.7 }, { synth: "fanfare", gain: 0.4 }] },
  "game-over": { send: 0.3, tonal: true, layers: [{ synth: "game-over", gain: 0.45 }] },
  "ui-confirm": { send: 0.08, tonal: true, layers: [{ synth: "ui-confirm", gain: 0.26 }] },
  spawn: { send: 0.2, layers: [{ synth: "spawn", gain: 0.22 }] },
  "spawn-block": { send: 0.08, layers: [{ synth: "spawn-block", gain: 0.12 }] },
  "ward-absorb": { send: 0.3, layers: [{ synth: "ward-absorb", gain: 0.38 }] },
  "windup-cancel": { send: 0.16, layers: [{ synth: "windup-cancel", gain: 0.2 }] },
  "bonus-spawn": { send: 0.24, tonal: true, layers: [{ synth: "bonus-spawn", gain: 0.22 }] },
  "bonus-fade": { send: 0.16, tonal: true, layers: [{ synth: "bonus-fade", gain: 0.12 }] },
  "bonus-apply": { send: 0.22, tonal: true, layers: [{ synth: "bonus-apply", gain: 0.28 }] },
  "ability-complete": { send: 0.18, tonal: true, layers: [{ synth: "ability-complete", gain: 0.16 }] },
  "player-respawn": { send: 0.24, tonal: true, layers: [{ synth: "player-respawn", gain: 0.32 }] },
  fortify: { send: 0.22, layers: [{ stem: "tank-clank", gain: 0.3, synthGain: 0.32, rate: 1.2 }] },
  "fortify-off": { send: 0.14, layers: [{ synth: "fortify-off", gain: 0.2 }] },
  threat: { send: 0.18, tonal: true, layers: [{ synth: "threat", gain: 0.26 }] },
  "bomb-drop": { send: 0.2, tonal: true, layers: [{ synth: "bomb-drop", gain: 0.2 }] },
  flyby: { send: 0.24, layers: [{ synth: "flyby", gain: 0.4 }] },
  "target-lock": { send: 0.1, tonal: true, layers: [{ synth: "target-lock", gain: 0.16 }] },
  "duel-open": { send: 0.26, tonal: true, layers: [{ synth: "duel-open", gain: 0.3 }] },
  "duel-close": { send: 0.16, tonal: true, layers: [{ synth: "duel-close", gain: 0.22 }] },
  "duel-break": { send: 0.32, layers: [{ stem: "tank-clank", gain: 0.5, synthGain: 0.5, rate: 0.7 }, { synth: "duel-break", gain: 0.55 }] },
  "duel-commit": { send: 0.18, tonal: true, layers: [{ synth: "duel-commit", gain: 0.24 }] },
  "duel-finale": { send: 0.3, tonal: true, layers: [{ synth: "duel-finale", gain: 0.5 }] },
  "duel-land": { send: 0.3, layers: [{ synth: "duel-land", gain: 0.6 }] },
  "duel-phase": { send: 0.26, tonal: true, layers: [{ synth: "duel-phase", gain: 0.34 }] },
  "turret-servo": { send: 0.1, hold: 0.35, layers: [{ synth: "servo", gain: 0.16, loop: true, glide: [0.8, 1.25], shape: [0.3, 0.3] }] },
  "reload-click": { send: 0.1, layers: [{ stem: "reload-click", gain: 0.22, synthGain: 0.22, offset: 0.195 }] },
  "ricochet-ping": {
    send: 0.36,
    pitch: ricochetPitch,
    layers: [{ stem: "ricochet-ping", gain: 1.9, synthGain: 0.52, glide: [1.08, 0.9, 0.3] }],
  },
  "style-sting": { send: 0.24, tonal: true, layers: styleLayers },
  "masonry-crack": { send: 0.24, layers: [{ stem: "masonry-collapse", synth: "brick-hit", gain: 0.45, synthGain: 0.45, rate: 1.12, dur: 0.32 }] },
  "masonry-collapse": { send: 0.32, layers: [{ stem: "masonry-collapse", gain: 0.7, synthGain: 0.9 }] },
  "barrel-blast": { send: 0.34, layers: [{ stem: "mortar-blast", gain: 0.75, synthGain: 0.95, rate: 1.3 }] },
  "dump-blast": {
    send: 0.38,
    layers: [{ stem: "tank-destroy", gain: 0.85, synthGain: 0.95, rate: 0.85 }, { stem: "mortar-blast", gain: 0.5, synthGain: 0.52, rate: 1.1, at: 0.12 }],
  },
  "topple-creak": { send: 0.24, layers: [{ synth: "topple-creak", gain: 0.34 }] },
  "topple-crash": { send: 0.32, layers: [{ stem: "masonry-collapse", gain: 0.75, synthGain: 0.8, rate: 0.78 }] },
  gate: { send: 0.24, layers: [{ stem: "tank-clank", gain: 0.35, synthGain: 0.36, rate: 0.6 }] },
  "bridge-break": {
    send: 0.34,
    layers: [{ stem: "masonry-collapse", gain: 0.75, synthGain: 0.8, rate: 0.7 }, { stem: "tank-clank", gain: 0.3, synthGain: 0.3, rate: 0.55, at: 0.08 }],
  },
  "tide-bell": { send: 0.36, tonal: true, layers: [{ synth: "tide-bell", gain: 0.34 }] },
  "pour-hiss": { send: 0.2, layers: [{ synth: "pour-hiss", gain: 0.34 }] },
  "freight-pass": { send: 0.3, layers: [{ synth: "freight-roll", gain: 0.5 }] },
  "fire-ignite": { send: 0.22, layers: [{ synth: "fire-ignite", gain: 0.42 }] },
  sandstorm: { send: 0.12, layers: [{ synth: "sandstorm", gain: 0.4 }] },
  "supply-drop": { send: 0.26, tonal: true, layers: [{ synth: "supply-drop", gain: 0.45 }] },
  "upgrade-picked": { send: 0.24, tonal: true, layers: [{ synth: "upgrade-picked", gain: 0.3 }] },
  overdrive: { send: 0.24, tonal: true, layers: [{ synth: "overdrive", gain: 0.4 }] },
  "overdrive-end": { send: 0.2, tonal: true, layers: [{ synth: "overdrive-end", gain: 0.28 }] },
  "mine-drop": { send: 0.14, layers: [{ synth: "mine-drop", gain: 0.26 }] },
  "train-whistle": { send: 0.4, tonal: true, layers: [{ synth: "steam-whistle", gain: 0.36 }] },
  "train-brake": { send: 0.3, layers: [{ synth: "brake-squeal", gain: 0.26 }, { stem: "tank-clank", gain: 0.3, synthGain: 0.3, rate: 0.55 }] },
  "switch-throw": { send: 0.24, layers: [{ stem: "tank-clank", gain: 0.42, synthGain: 0.42, rate: 0.7 }, { stem: "reload-click", gain: 0.26, synthGain: 0.26, offset: 0.195, at: 0.12 }] },
  "train-ram": { send: 0.32, layers: [{ stem: "tank-clank", gain: 0.6, synthGain: 0.6, rate: 0.6 }, { stem: "weak-hit", gain: 1.1, synthGain: 0.45, rate: 0.7 }] },
  rescue: { send: 0.3, tonal: true, layers: [{ synth: "pickup-life", gain: 0.42 }, { synth: "duel-open", gain: 0.3, at: 0.34 }] },
});

export function cueLayers(cue, event) {
  const definition = CUE_LAYERS[cue];
  if (definition === undefined) return null;
  return typeof definition.layers === "function" ? definition.layers(event) : definition.layers;
}

export function layerSynth(layer) {
  return layer.synth ?? layer.stem;
}

const CUE_LIMITS = Object.freeze({
  "player-shot": 3,
  "enemy-shot": 3,
  "heavy-shot": 2,
  "brick-hit": 4,
  "steel-ping": 4,
  "shell-pop": 4,
  "tank-clank": 3,
  "armour-pierce": 3,
  "weak-hit": 3,
  siren: 1,
  launch: 3,
  warning: 2,
  "pickup-defensive": 2,
  "pickup-offensive": 2,
  "pickup-ability": 2,
  "pickup-life": 2,
  "stage-start": 1,
  "stage-clear": 1,
  "game-over": 1,
  "ui-confirm": 3,
  spawn: 3,
  "spawn-block": 1,
  "ward-absorb": 3,
  "bonus-spawn": 2,
  "bonus-fade": 2,
  "bonus-apply": 2,
  "ability-complete": 1,
  "player-respawn": 2,
  fortify: 2,
  "fortify-off": 1,
  threat: 2,
  "bomb-drop": 4,
  flyby: 1,
  "target-lock": 2,
  "duel-open": 2,
  "duel-close": 1,
  "duel-break": 1,
  "duel-commit": 2,
  "duel-finale": 1,
  "duel-land": 1,
  "duel-phase": 1,
  "turret-servo": 4,
  "reload-click": 1,
  "ricochet-ping": 4,
  "style-sting": 2,
  "masonry-crack": 3,
  "masonry-collapse": 2,
  "barrel-blast": 3,
  "dump-blast": 2,
  "topple-creak": 2,
  "topple-crash": 2,
  gate: 2,
  "bridge-break": 2,
  "tide-bell": 1,
  "pour-hiss": 2,
  "freight-pass": 2,
  "fire-ignite": 3,
  sandstorm: 1,
  "supply-drop": 2,
  "upgrade-picked": 1,
  overdrive: 1,
  "overdrive-end": 1,
  "mine-drop": 3,
  "train-whistle": 1,
  "train-brake": 1,
  "switch-throw": 2,
  "train-ram": 2,
  rescue: 1,
});

const WALL_CUES = Object.freeze({
  masonry: "brick-hit",
  sandbag: "brick-hit",
  steel: "steel-ping",
  rock: "tank-clank",
  boundary: "shell-pop",
});

const BONUS_CUES = Object.freeze({
  shield: "pickup-defensive",
  "rapid-fire": "pickup-offensive",
  "beacon-ward": "pickup-defensive",
  freeze: "pickup-defensive",
  "heavy-shell": "pickup-offensive",
  "support-charge": "pickup-ability",
  "extra-life": "pickup-life",
  repair: "pickup-defensive",
});

function wallCue(event) {
  return WALL_CUES[event.material] ?? WALL_CUES.boundary;
}

function bonusCue(event) {
  return BONUS_CUES[event.bonusType] ?? "pickup-defensive";
}

function specialCue(event) {
  if (event.kind === "rail") return "rail-charge";
  if (event.kind === "mortar") return "mortar-launch";
  return "special-warning";
}

function propTriggerCue(event) {
  if (event.kind === "barrel" || event.kind === "ammo-dump") {
    if (event.blast === undefined) return "tank-clank";
    return event.kind === "ammo-dump" ? "dump-blast" : "barrel-blast";
  }
  if (event.kind === "topple" || event.kind === "collapse") return "topple-creak";
  if (event.kind === "bridge" && event.blast !== undefined) return "dump-blast";
  if (event.kind === "tide") return "tide-bell";
  if (event.kind === "barrier" || event.kind === "bridge") return event.state === "destroyed" ? "bridge-break" : "gate";
  if (event.kind === "pipeline") return "pour-hiss";
  if (event.kind === "crucible") return event.state === "pouring" ? "pour-hiss" : "tide-bell";
  if (event.kind === "freight") return event.state === "passing" ? "freight-pass" : "tide-bell";
  if (event.kind === "turntable") return "gate";
  return event.blast ? "big-destroy" : "steel-ping";
}

function propSettleCue(event) {
  if (event.kind === "topple" || event.kind === "collapse") return "topple-crash";
  if (event.kind === "tide") return "gate";
  if (event.kind === "barrel") return "barrel-blast";
  if (event.kind === "ammo-dump") return "dump-blast";
  if (event.kind === "bridge") {
    if (event.state === "destroyed") return "bridge-break";
    return event.state === "raised" ? "tide-bell" : "gate";
  }
  if (event.kind === "barrier") return "gate";
  if (event.kind === "pipeline") return "pour-hiss";
  if (event.kind === "crucible" || event.kind === "turntable" || event.kind === "freight") return "gate";
  return event.state === "destroyed" ? "destroy" : "shell-pop";
}

function fireCue(event) {
  return event.section !== undefined && event.section !== null ? "pour-hiss" : "fire-ignite";
}

function fortifyCue(event) {
  return event.kind === "steel" ? "fortify" : "fortify-off";
}

function targetDamageCue(event) {
  return event.destroyed === true ? "destroy" : "tank-clank";
}

function shotCue(event) {
  if (event.special === "rail") return "rail-crack";
  if (event.type === "enemy-shot-fired" || event.helper === true || event.source === "enemy" || event.source === "neutral") return "enemy-shot";
  return event.heavy === true || event.lob === true || event.kind === "big" || event.kind === "rocket" ? "heavy-shot" : "player-shot";
}

function tankHitCue(event) {
  if (event.cause === "burn") return null;
  if (event.absorbed === true && event.faction === "enemy") return "ward-absorb";
  if (event.weak === true) return "weak-hit";
  if (event.blocked === true) return "tank-clank";
  if (event.cause === "shell" || event.cause === "laser") return null;
  return event.cause === "beam" && event.damage > 0 ? "armour-pierce" : "tank-clank";
}

function destroyCue(event) {
  if (event.fort) return event.fort.form === "hq" ? "boss-destroy" : "big-destroy";
  return event.target?.variant === "boss" ? "boss-destroy" : "tank-destroy";
}

function outpostCue(event) {
  if (event.owner === "own") return "duel-open";
  return event.owner === "foe" || event.from === "own" ? "threat" : "duel-close";
}

function baseShieldCue(event) {
  if (event.open !== true) return "fortify";
  return event.side === "foe" ? "duel-break" : "siren";
}

function armourCue(event) {
  if (event.ricochet === true) return null;
  if (!(event.damage > 0)) return "tank-clank";
  return event.multiplier > 1 || event.flank === true ? "weak-hit" : "armour-pierce";
}

export const EVENT_CUES = Object.freeze({
  "shot-fired": shotCue,
  "enemy-shot-fired": shotCue,
  "rail-charge-started": "rail-charge",
  "fortify-started": "fortify",
  "chunk-raised": "fortify",
  "beat-started": "warning",
  "barrel-glint": "turret-servo",
  "reload-ready": "reload-click",
  "storm-front": "sandstorm",
  "special-windup-started": specialCue,
  "special-windup-cancelled": "windup-cancel",
  "mortar-impact": "mortar-blast",
  "gunboat-marked": "warning",
  "gunboat-shelled": "mortar-blast",
  "iron-rain-mark": "warning",
  "iron-rain-shell": "mortar-blast",
  "wall-hit": wallCue,
  "wall-kind-changed": fortifyCue,
  "beacon-ward-absorbed": "ward-absorb",
  "beacon-threatened": "threat",
  "tank-hit": tankHitCue,
  "armour-hit": armourCue,
  "shell-ricochet": "ricochet-ping",
  "chunk-cracked": "masonry-crack",
  "chunk-collapsed": "masonry-collapse",
  "chunk-cleared": "masonry-collapse",
  "solid-broken": "masonry-collapse",
  "prop-triggered": propTriggerCue,
  "prop-settled": propSettleCue,
  "bridge-blown": "big-destroy",
  "assault-shifted": "warning",
  "cover-triggered": "fire-ignite",
  "cover-settled": "masonry-crack",
  "fire-started": fireCue,
  "tank-destroyed": destroyCue,
  "player-destroyed": "tank-destroy",
  "player-respawned": "player-respawn",
  "boss-destroyed": "boss-destroy",
  "shots-collided": "shell-pop",
  "shot-expired": "shell-pop",
  "bonus-collected": bonusCue,
  "bonus-spawned": "bonus-spawn",
  "bonus-expired": "bonus-fade",
  "bonus-effect-applied": "bonus-apply",
  "bonus-effect-expired": "bonus-fade",
  "enemy-spawned": (event) => (event.unit === "wasp" ? "launch" : "spawn"),
  "ally-spawned": "spawn",
  "ally-destroyed": "shell-pop",
  "wave-marched": "turret-servo",
  "breach-opened": "duel-open",
  "outpost-changed": outpostCue,
  "base-shield": baseShieldCue,
  "base-destroyed": "masonry-collapse",
  "enemy-spawn-blocked": "spawn-block",
  "missile-launched": "launch",
  "missile-strike-started": "launch",
  "missile-strike-complete": "ability-complete",
  "tower-watch-fired": "launch",
  "turret-placed": "fortify",
  "companion-joined": "player-respawn",
  "companion-down": "threat",
  "companion-returning": "warning",
  "companion-order": "ui-confirm",
  "companion-mended": "ability-complete",
  "target-marked": "target-lock",
  "turret-removed": "fortify-off",
  "turret-refused": "spawn-block",
  "air-support-called": "launch",
  "air-support-complete": "ability-complete",
  "boss-incoming": (event) => (event.encounter === "train" ? "train-whistle" : "siren"),
  "missile-impact": "destroy",
  "missile-wall-impact": "destroy",
  "missile-ground-impact": "destroy",
  "missile-expired": "shell-pop",
  "missile-homing": "target-lock",
  "missile-target-lost": "target-lock",
  "bomb-exploded": "big-destroy",
  "bomb-dropped": "bomb-drop",
  "bomber-entered-map": "flyby",
  "bomber-exited-map": "flyby",
  "bomber-despawned": "flyby",
  "target-damage-ignored": "steel-ping",
  "target-damaged": targetDamageCue,
  "field-event": (event) => (event.event === "airdrop" ? "supply-drop" : event.event === "hauler" ? "target-lock" : "siren"),
  "field-shell-mark": "warning",
  "field-shell": "mortar-blast",
  "hauler-escaped": "windup-cancel",
  "hauler-destroyed": "style-sting",
  "ace-destroyed": "style-sting",
  "captive-freed": "rescue",
  "command-destroyed": "style-sting",
  "truck-escaped": "threat",
  "transport-opening": "gate",
  "drones-readied": "gate",
  "drones-launched": "warning",
  "drone-truck-destroyed": "style-sting",
  "wasp-marked": "target-lock",
  "transport-emptied": "tank-clank",
  "unit-rallied": "target-lock",
  "supply-landed": "supply-drop",
  "upgrade-offered": "ui-confirm",
  "upgrade-picked": "upgrade-picked",
  "mine-dropped": "mine-drop",
  "chain-blast": "barrel-blast",
  "tank-ignited": "fire-ignite",
  "last-stand-started": "overdrive",
  "last-stand-ended": "overdrive-end",
  "salvage-repaired": "ability-complete",
  "pickup-pulled": "target-lock",
  "shock-wave": "duel-land",
  "ghost-hidden": "windup-cancel",
  "ward-raised": "fortify",
  "ward-dropped": "fortify-off",
  "unit-mended": "reload-click",
  "ram-armed": "threat",
  "ram-blast": "barrel-blast",
  "ghost-revealed": "target-lock",
  "ghost-track": "ricochet-ping",
  "mine-detonated": "destroy",
  "style-kill": "style-sting",
  "overdrive-started": "overdrive",
  "overdrive-ended": "overdrive-end",
  "duel-commitment-started": (event) => (event.kind === "volley" || event.kind === "sweep" || event.kind === "swarm" ? "warning" : "duel-commit"),
  "duel-weak-window-opened": "duel-open",
  "duel-weak-window-closed": (event) => (event.cause === "siding" ? "train-whistle" : "duel-close"),
  "switch-thrown": "switch-throw",
  "train-diverted": "train-brake",
  "train-unloaded": "gate",
  "train-rammed": "train-ram",
  "car-destroyed": "steel-break",
  "duel-phase-broken": "duel-break",
  "duel-finale-started": "duel-finale",
  "duel-escort-removed": "tank-destroy",
  "duel-entrance-completed": "duel-land",
  "boss-phase-changed": "duel-phase",
  "warden-charge": "overdrive",
  "warden-charge-ended": (event) => (event.stunned === true ? "steel-break" : "tank-clank"),
  "warden-track-hit": "weak-hit",
  "marshal-reposition": "tank-clank",
  "marshal-rack-lost": "steel-break",
  "crown-turret-lost": "steel-break",
  "crown-sweep-started": "rail-charge",
  "crown-sweep-ended": "duel-close",
  "crown-beam-blocked": "masonry-crack",
  "crown-beam-hit": "rail-crack",
  "crown-shelling-marked": "warning",
  "crown-shelled": "mortar-blast",
  "hive-landing": "siren",
  "hive-landed": "duel-land",
  "hive-afloat": "duel-close",
  "hive-rammed": "steel-break",
  "hive-beached": "steel-break",
  "wasp-struck": "tank-clank",
  "swarm-cleared": "style-sting",
  "twins-split": "duel-break",
  "twins-joined": "duel-close",
  "level-complete": "stage-clear",
  "game-over": "game-over",
  "phase-changed": "stage-start",
  "objective-progress": (event) => (event.status === "lost" ? "beacon-destroy" : event.status === "won" ? "ability-complete" : "warning"),
  "target-escaping": "siren",
});

export function cueForEvent(event) {
  if (event === null || typeof event !== "object" || typeof event.type !== "string") return null;
  const entry = EVENT_CUES[event.type];
  if (entry === undefined) return null;
  const cue = typeof entry === "function" ? entry(event) : entry;
  return typeof cue === "string" ? cue : null;
}

export function ducksBgm(cues) {
  if (!Array.isArray(cues)) return false;
  return cues.some((cue) => (CUE_PRIORITY[cue] ?? 0) >= BGM_DUCK_PRIORITY);
}

export const CUE_PRIORITY = Object.freeze({
  "beacon-destroy": 100,
  "boss-destroy": 95,
  "game-over": 93,
  "stage-clear": 92,
  "big-destroy": 90,
  "tank-destroy": 85,
  "duel-finale": 84,
  siren: 82,
  warning: 80,
  "duel-break": 78,
  "mortar-blast": 75,
  "rail-crack": 75,
  destroy: 70,
  "stage-start": 68,
  rescue: 67,
  "duel-open": 66,
  "heavy-shot": 65,
  "duel-land": 64,
  "ward-absorb": 62,
  "steel-break": 60,
  "duel-phase": 58,
  fortify: 55,
  "bonus-apply": 54,
  "weak-hit": 52,
  "player-respawn": 52,
  "pickup-life": 50,
  "pickup-ability": 48,
  "duel-commit": 48,
  "pickup-offensive": 46,
  threat: 45,
  "pickup-defensive": 44,
  "armour-pierce": 42,
  "tank-clank": 40,
  "steel-ping": 38,
  "brick-hit": 36,
  "bonus-spawn": 36,
  flyby: 35,
  "shell-pop": 34,
  "bomb-drop": 34,
  "duel-close": 34,
  "mortar-launch": 33,
  "rail-charge": 33,
  "special-warning": 33,
  spawn: 32,
  "windup-cancel": 31,
  launch: 30,
  "fortify-off": 30,
  "player-shot": 28,
  "enemy-shot": 28,
  "target-lock": 24,
  "ability-complete": 22,
  "bonus-fade": 18,
  "ui-confirm": 12,
  "dump-blast": 88,
  "barrel-blast": 74,
  "bridge-break": 68,
  "topple-crash": 60,
  "style-sting": 57,
  "masonry-collapse": 56,
  overdrive: 54,
  "upgrade-picked": 53,
  "tide-bell": 46,
  "freight-pass": 45,
  "supply-drop": 44,
  "topple-creak": 42,
  "masonry-crack": 41,
  "ricochet-ping": 38,
  "spawn-block": 12,
  gate: 36,
  "fire-ignite": 35,
  "pour-hiss": 34,
  "turret-servo": 33,
  "overdrive-end": 32,
  sandstorm: 30,
  "mine-drop": 30,
  "reload-click": 14,
  "train-whistle": 81,
  "train-ram": 72,
  "train-brake": 56,
  "switch-throw": 53,
});

const PROCEDURAL_SYNTHS = [HUMS.rotor.synth];
const STEM_FALLBACKS = new Map();
for (const definition of Object.values(CUE_LAYERS)) {
  const groups = typeof definition.layers === "function" ? Object.values(STYLE_LAYERS) : [definition.layers];
  for (const layers of groups) {
    for (const layer of layers) {
      const synth = layerSynth(layer);
      if (layer.stem === undefined) {
        if (!PROCEDURAL_SYNTHS.includes(synth)) PROCEDURAL_SYNTHS.push(synth);
      } else {
        const known = STEM_FALLBACKS.get(layer.stem) ?? [];
        if (!known.includes(synth)) known.push(synth);
        STEM_FALLBACKS.set(layer.stem, known);
      }
    }
  }
}

export function resolveAudioContextCtor() {
  if (typeof window === "undefined") return null;
  return window.AudioContext ?? window.webkitAudioContext ?? null;
}

export function ceilingCurve() {
  const curve = new Float32Array(CEILING_POINTS);
  const span = OUTPUT_CEILING - CEILING_KNEE;
  for (let i = 0; i < CEILING_POINTS; i += 1) {
    const x = ((i / (CEILING_POINTS - 1)) * 2 - 1) * CEILING_RANGE;
    const size = Math.abs(x);
    const y = size <= CEILING_KNEE ? size : CEILING_KNEE + span * Math.tanh((size - CEILING_KNEE) / span);
    curve[i] = x < 0 ? -y : y;
  }
  return curve;
}

function engineCurve() {
  const curve = new Float32Array(1025);
  for (let i = 0; i < curve.length; i += 1) curve[i] = Math.tanh(ENGINE_DRIVE_CURVE * ((i / (curve.length - 1)) * 2 - 1));
  return curve;
}

function defaultSchedule() {
  if (typeof window === "undefined" || typeof setTimeout !== "function") return null;
  return (task, gap = WARM_GAP_MS) => setTimeout(task, gap);
}

function defaultClock() {
  return typeof performance === "object" && typeof performance.now === "function" ? performance.now() : Date.now();
}

function pin(param, value, at = 0) {
  param.setValueAtTime(value, at);
}

function unit(value) {
  return Math.min(1, Math.max(0, value));
}

export function createAudio(options = {}) {
  const AudioContextCtor = options.AudioContext ?? resolveAudioContextCtor();
  const suppliedContext = options.context ?? null;
  const engineEnabled = options.engine !== false;
  const stemsEnabled = options.stems !== false;
  const random = typeof options.random === "function" ? options.random : Math.random;
  const fetcher = options.fetch ?? (typeof fetch === "function" ? fetch.bind(globalThis) : null);
  const suppliedLoader = typeof options.loadStem === "function" ? options.loadStem : null;
  const schedule = typeof options.schedule === "function" ? options.schedule : defaultSchedule();
  const clock = typeof options.now === "function" ? options.now : defaultClock;
  let ctx = null;
  let mix = null;
  let master = null;
  let talking = false;
  let compressor = null;
  let bus = null;
  let reverb = null;
  let ceiling = null;
  let engine = null;
  const hums = {};
  let engineLevel = 0;
  let muted = false;
  let gestureSeen = false;
  let hidden = false;
  let turnLevel = 0;
  let playedCount = 0;
  let lastError = null;
  let peakVoices = 0;
  let serial = 0;
  let settled = null;
  let warming = false;
  let prepared = false;
  let warmed = 0;
  let warmWorstMs = 0;
  let warmTotalMs = 0;
  const recentCues = [];
  const pendingCues = new Map();
  const voices = [];
  const buffers = new Map();
  const rendered = new Map();
  const stems = new Map();
  const warmQueue = [];

  function renderMode() {
    return suppliedContext !== null;
  }

  function inline() {
    return renderMode() || schedule === null;
  }

  function running() {
    return ctx !== null && (renderMode() || ctx.state === "running");
  }

  function remember(err) {
    lastError = String(err?.message ?? err);
  }

  function warmGap() {
    return ctx === null ? 0 : WARM_GAP_MS;
  }

  function pump() {
    const started = clock();
    while (warmQueue.length > 0) {
      const task = warmQueue.shift();
      const before = clock();
      try {
        task();
      } catch (err) {
        remember(err);
      }
      const spent = clock() - before;
      warmed += 1;
      warmTotalMs += spent;
      if (spent > warmWorstMs) warmWorstMs = spent;
      if (clock() - started >= WARM_SLICE_MS) break;
    }
    if (warmQueue.length > 0) schedule(pump, warmGap());
    else warming = false;
  }

  function defer(task) {
    if (inline()) {
      task();
      return;
    }
    warmQueue.push(task);
    if (!warming) {
      warming = true;
      schedule(pump, warmGap());
    }
  }

  function samplesOf(name) {
    if (!rendered.has(name)) rendered.set(name, renderSynth(name));
    return rendered.get(name);
  }

  function prepare() {
    if (prepared || inline()) return;
    prepared = true;
    if (engineEnabled) defer(() => samplesOf("tread"));
    for (const synth of PROCEDURAL_SYNTHS) defer(() => samplesOf(synth));
    for (const synths of STEM_FALLBACKS.values()) for (const synth of synths) defer(() => samplesOf(synth));
  }

  function bufferOf(name) {
    const known = buffers.get(name);
    if (known !== undefined) return known;
    const samples = samplesOf(name);
    if (samples === null) return null;
    const buffer = ctx.createBuffer(1, samples.length, SYNTH_RATE);
    buffer.getChannelData(0).set(samples);
    const entry = { buffer, seconds: samples.length / SYNTH_RATE, stem: false };
    buffers.set(name, entry);
    return entry;
  }

  function installImpulse() {
    if (reverb === null) return;
    const [left, right] = renderImpulse(ctx.sampleRate);
    const buffer = ctx.createBuffer(2, left.length, ctx.sampleRate);
    buffer.getChannelData(0).set(left);
    buffer.getChannelData(1).set(right);
    reverb.buffer = buffer;
  }

  function held(seconds) {
    const value = Number(seconds);
    if (!Number.isFinite(value)) return 0.4;
    return Math.min(3, Math.max(0.15, value));
  }

  function detach(voice) {
    const index = voices.indexOf(voice);
    if (index >= 0) voices.splice(index, 1);
  }

  function unplug(nodes) {
    for (const node of nodes) {
      try {
        node.disconnect();
      } catch {}
    }
  }

  function registerVoice(cue, nodes, sources) {
    serial += 1;
    const voice = { cue, serial, stopped: false, remaining: sources.length };
    for (const source of sources) {
      source.onended = () => {
        voice.remaining -= 1;
        if (voice.remaining > 0 || voice.stopped) return;
        voice.stopped = true;
        detach(voice);
        unplug(nodes);
      };
    }
    voice.stop = () => {
      if (voice.stopped) return;
      voice.stopped = true;
      detach(voice);
      for (const source of sources) {
        try {
          source.stop();
        } catch {}
      }
      unplug(nodes);
    };
    voices.push(voice);
    if (voices.length > peakVoices) peakVoices = voices.length;
  }

  function lowestVoice() {
    let victim = null;
    for (const voice of voices) {
      if (victim === null) {
        victim = voice;
        continue;
      }
      const priority = CUE_PRIORITY[voice.cue] ?? 0;
      const victimPriority = CUE_PRIORITY[victim.cue] ?? 0;
      if (priority < victimPriority || (priority === victimPriority && voice.serial < victim.serial)) {
        victim = voice;
      }
    }
    return victim;
  }

  function makeRoom(cue) {
    const limit = CUE_LIMITS[cue] ?? DEFAULT_CUE_LIMIT;
    while (true) {
      const same = voices.filter((voice) => voice.cue === cue);
      if (same.length < limit) break;
      same[0].stop();
    }
    while (voices.length >= TOTAL_VOICE_CAP) {
      const victim = lowestVoice();
      if (victim === null) break;
      if ((CUE_PRIORITY[cue] ?? 0) <= (CUE_PRIORITY[victim.cue] ?? 0)) return false;
      victim.stop();
    }
    return true;
  }

  function pick(layer) {
    if (layer.stem !== undefined) {
      const entry = stems.get(layer.stem);
      if (entry !== undefined && entry.status === "ready") return entry;
    }
    return bufferOf(layerSynth(layer));
  }

  function playCue(cue, at, event, placement) {
    const definition = CUE_LAYERS[cue];
    if (definition === undefined) return false;
    const layers = cueLayers(cue, event);
    const picked = [];
    for (const layer of layers) {
      const source = pick(layer);
      if (source !== null) picked.push([layer, source]);
    }
    if (picked.length === 0) return false;
    if (!makeRoom(cue)) return false;
    playedCount += 1;
    recentCues.push(cue);
    if (recentCues.length > 8) recentCues.splice(0, recentCues.length - 8);
    const cents = (random() * 2 - 1) * (definition.jitter ?? (definition.tonal === true ? TONAL_JITTER_CENTS : CUE_JITTER_CENTS));
    const pitch = 2 ** (cents / 1200) * (typeof definition.pitch === "function" ? definition.pitch(event) : 1);
    const level = (0.9 + random() * 0.2) * (placement === null ? Math.SQRT1_2 : unit(Number(placement.level) || 0));
    const span = definition.hold === undefined ? 0 : held(event?.duration ?? definition.hold);
    const voice = ctx.createGain();
    pin(voice.gain, level, at);
    if (definition.wide !== true) {
      voice.channelCount = 1;
      voice.channelCountMode = "explicit";
    }
    const nodes = [voice];
    const sources = [];
    let tail = voice;
    if (placement !== null && typeof ctx.createStereoPanner === "function") {
      const panner = ctx.createStereoPanner();
      pin(panner.pan, Math.min(1, Math.max(-1, Number(placement.pan) || 0)), at);
      voice.connect(panner);
      tail = panner;
      nodes.push(panner);
    }
    tail.connect(bus);
    if (reverb !== null && definition.send > 0) {
      const send = ctx.createGain();
      pin(send.gain, definition.send, at);
      voice.connect(send);
      send.connect(reverb);
      nodes.push(send);
    }
    for (const [layer, chosen] of picked) {
      const source = ctx.createBufferSource();
      source.buffer = chosen.buffer;
      const start = at + (layer.at ?? 0);
      const rate = (layer.rate ?? 1) * pitch;
      const gain = chosen.stem ? layer.gain : layer.synthGain ?? layer.gain;
      const offset = chosen.stem ? layer.offset ?? 0 : 0;
      const shaped = layer.shape !== undefined && span > 0;
      let slowest = rate;
      if (layer.glide !== undefined) {
        source.playbackRate.setValueAtTime(rate * layer.glide[0], start);
        source.playbackRate.exponentialRampToValueAtTime(rate * layer.glide[1], start + (layer.glide[2] ?? span));
        slowest = rate * Math.min(layer.glide[0], layer.glide[1]);
      } else {
        pin(source.playbackRate, rate, start);
      }
      const trim = ctx.createGain();
      let life = (chosen.seconds - offset) / slowest;
      if (shaped) {
        source.loop = layer.loop === true;
        trim.gain.setValueAtTime(0.0001, start);
        trim.gain.linearRampToValueAtTime(gain, start + span * layer.shape[0]);
        trim.gain.setValueAtTime(gain, start + span * (1 - layer.shape[1]));
        trim.gain.linearRampToValueAtTime(0.0001, start + span);
        life = span;
      } else if (layer.dur !== undefined) {
        trim.gain.setValueAtTime(gain, start);
        trim.gain.setValueAtTime(gain, start + layer.dur);
        trim.gain.linearRampToValueAtTime(0.0001, start + layer.dur + EXCERPT_FADE_SECONDS);
        life = Math.min(life, layer.dur + EXCERPT_FADE_SECONDS);
      } else {
        pin(trim.gain, gain, start);
      }
      source.connect(trim);
      trim.connect(voice);
      source.start(start, offset);
      source.stop(start + life + VOICE_TAIL_SECONDS);
      nodes.push(source, trim);
      sources.push(source);
    }
    registerVoice(cue, nodes, sources);
    return true;
  }

  function applyEngine() {
    if (engine === null) return;
    const t = ctx.currentTime;
    const elapsed = Math.max(0, t - engine.heardAt);
    engine.heardAt = t;
    engine.heard += (engineLevel - engine.heard) * (1 - Math.exp(-elapsed / ENGINE_LOAD_SECONDS));
    const load = unit((engineLevel - engine.heard) * 2 + turnLevel * ENGINE_TURN_LOAD);
    const key = Math.round(engineLevel * 255) * 65536 + Math.round(turnLevel * 255) * 256 + Math.round(load * 255);
    if (key === engine.key) return;
    engine.key = key;
    const frequency = ENGINE_IDLE_HZ + (ENGINE_TOP_HZ - ENGINE_IDLE_HZ) * engineLevel;
    const gain = ENGINE_IDLE_GAIN + (ENGINE_MOVE_GAIN - ENGINE_IDLE_GAIN) * engineLevel;
    engine.source.playbackRate.setTargetAtTime(frequency / ENGINE_LOOP_HZ, t, 0.09);
    engine.gain.gain.setTargetAtTime(gain * (1 + 0.3 * load), t, 0.1);
    engine.filter.frequency.setTargetAtTime(280 + 620 * engineLevel + 900 * load, t, 0.12);
    if (engine.shaped) engine.drive.gain.setTargetAtTime(ENGINE_DRIVE_REST + ENGINE_DRIVE_LOAD * load, t, 0.12);
    engine.scrub.gain.setTargetAtTime(ENGINE_TURN_GAIN * turnLevel, t, 0.07);
  }

  function startEngine(stemBuffer) {
    if (!engineEnabled || ctx === null || engine !== null) return;
    const buffer = stemBuffer ?? bufferOf(ENGINE_STEM)?.buffer ?? null;
    const tread = bufferOf("tread")?.buffer ?? null;
    if (buffer === null || tread === null) return;
    const t = ctx.currentTime;
    const shaped = typeof ctx.createWaveShaper === "function";
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    pin(source.playbackRate, ENGINE_IDLE_HZ / ENGINE_LOOP_HZ, t);
    const drive = ctx.createGain();
    pin(drive.gain, shaped ? ENGINE_DRIVE_REST : 1, t);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    pin(filter.frequency, 280, t);
    pin(filter.Q, 0.7, t);
    const gain = ctx.createGain();
    pin(gain.gain, 0.0001, t);
    source.connect(drive);
    if (shaped) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = engineCurve();
      drive.connect(shaper);
      shaper.connect(filter);
    } else {
      drive.connect(filter);
    }
    filter.connect(gain);
    gain.connect(bus);
    source.start(t);
    const scrubSource = ctx.createBufferSource();
    scrubSource.buffer = tread;
    scrubSource.loop = true;
    const scrub = ctx.createGain();
    pin(scrub.gain, 0.0001, t);
    scrubSource.connect(scrub);
    scrub.connect(bus);
    scrubSource.start(t);
    engine = { source, drive, filter, gain, scrub, shaped, stem: stemBuffer !== null, heard: engineLevel, heardAt: t, key: -1 };
    applyEngine();
  }

  function startHum({ synth, rate, cutoff }) {
    const buffer = bufferOf(synth)?.buffer ?? null;
    if (buffer === null) return null;
    const t = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    pin(source.playbackRate, rate[0], t);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    pin(filter.frequency, cutoff, t);
    const gain = ctx.createGain();
    pin(gain.gain, 0.0001, t);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    source.start(t);
    return { source, gain, key: -1 };
  }

  function setHum(name, level, pace = 0) {
    const value = Number.isFinite(level) ? unit(level) : 0;
    if (ctx === null || (!hums[name] && (value === 0 || !running()))) return;
    const spec = HUMS[name];
    hums[name] ??= startHum(spec);
    const hum = hums[name];
    if (hum === null) return;
    const speed = Number.isFinite(pace) ? unit(pace) : 0;
    const key = Math.round(value * 64) * 256 + Math.round(speed * 64);
    if (key === hum.key) return;
    hum.key = key;
    const t = ctx.currentTime;
    hum.gain.gain.setTargetAtTime(spec.gain * value, t, 0.12);
    hum.source.playbackRate.setTargetAtTime(spec.rate[0] + (spec.rate[1] - spec.rate[0]) * speed, t, 0.15);
  }

  function decodeAudio(bytes) {
    return new Promise((resolve, reject) => {
      try {
        const result = ctx.decodeAudioData(bytes, resolve, reject);
        if (result && typeof result.then === "function") result.then(resolve, reject);
      } catch (err) {
        reject(err);
      }
    });
  }

  function stemLoader() {
    if (!stemsEnabled) return null;
    if (suppliedLoader !== null) return suppliedLoader;
    if (fetcher === null || typeof ctx.decodeAudioData !== "function") return null;
    return async (path) => {
      const response = await fetcher(path);
      if (response?.ok === false) throw new Error(`SFX fetch failed with ${response.status}`);
      if (typeof response?.arrayBuffer !== "function") throw new Error("SFX fetch returned no bytes");
      return decodeAudio(await response.arrayBuffer());
    };
  }

  function adoptStem(name, decoded) {
    const entry = stems.get(name);
    if (name !== ENGINE_STEM) {
      entry.buffer = decoded;
      entry.seconds = decoded.length / decoded.sampleRate;
      entry.status = "ready";
      return;
    }
    const loop = bakeLoop(decoded.getChannelData(0), decoded.sampleRate, ENGINE_STEM_LOOP.from, ENGINE_STEM_LOOP.to, ENGINE_STEM_LOOP.fade);
    const buffer = ctx.createBuffer(1, loop.length, decoded.sampleRate);
    buffer.getChannelData(0).set(loop);
    entry.buffer = buffer;
    entry.seconds = loop.length / decoded.sampleRate;
    entry.status = "ready";
    startEngine(buffer);
  }

  function dropStem(name, err) {
    const entry = stems.get(name);
    entry.status = "failed";
    entry.error = String(err?.message ?? err);
    if (err !== null) remember(err);
    if (name === ENGINE_STEM) {
      defer(() => startEngine(null));
      return;
    }
    if (inline()) return;
    for (const synth of STEM_FALLBACKS.get(name) ?? []) defer(() => bufferOf(synth));
  }

  function loadStems() {
    const loader = stemLoader();
    for (const name of SFX_STEMS) stems.set(name, { status: loader === null ? "failed" : "loading", buffer: null, seconds: 0, stem: true, error: null });
    if (loader === null) {
      settled = Promise.resolve();
      for (const name of SFX_STEMS) dropStem(name, null);
      return;
    }
    settled = Promise.all(SFX_STEMS.map((name) => Promise.resolve()
      .then(() => loader(sfxStemPath(name), ctx))
      .then((decoded) => adoptStem(name, decoded))
      .catch((err) => dropStem(name, err)))).then(() => {});
  }

  function initContext() {
    if (ctx !== null) return;
    try {
      ctx = suppliedContext ?? new AudioContextCtor();
    } catch (err) {
      remember(err);
      return;
    }
    mix = ctx.createGain();
    if (typeof ctx.createWaveShaper === "function") {
      const trim = ctx.createGain();
      pin(trim.gain, 1 / CEILING_RANGE);
      ceiling = ctx.createWaveShaper();
      ceiling.curve = ceilingCurve();
      mix.connect(trim);
      trim.connect(ceiling);
      ceiling.connect(ctx.destination);
    } else {
      mix.connect(ctx.destination);
    }
    master = ctx.createGain();
    pin(master.gain, cueLevel());
    master.connect(mix);
    compressor = ctx.createDynamicsCompressor();
    pin(compressor.threshold, BUS_THRESHOLD_DB);
    pin(compressor.knee, BUS_KNEE_DB);
    pin(compressor.ratio, BUS_RATIO);
    pin(compressor.attack, BUS_ATTACK_SECONDS);
    pin(compressor.release, BUS_RELEASE_SECONDS);
    compressor.connect(master);
    bus = ctx.createGain();
    bus.connect(compressor);
    if (typeof ctx.createConvolver === "function") {
      reverb = ctx.createConvolver();
      reverb.normalize = false;
      const wet = ctx.createGain();
      pin(wet.gain, REVERB_RETURN);
      reverb.connect(wet);
      wet.connect(compressor);
      defer(installImpulse);
    }
    ctx.onstatechange = () => flushPending();
    loadStems();
    if (inline()) return;
    if (engineEnabled) defer(() => bufferOf("tread"));
    for (const synth of PROCEDURAL_SYNTHS) defer(() => bufferOf(synth));
  }

  function queueEvents(events) {
    for (const event of events) {
      const cue = cueForEvent(event);
      if (cue === null) continue;
      pendingCues.delete(cue);
      pendingCues.set(cue, event);
      if (pendingCues.size > PENDING_CUE_CAP) {
        pendingCues.delete(pendingCues.keys().next().value);
      }
    }
  }

  function flushPending() {
    if (pendingCues.size === 0 || !running() || muted) return;
    const events = [...pendingCues.values()];
    pendingCues.clear();
    playEvents(events);
  }

  function resumeContext() {
    if (ctx === null || renderMode() || ctx.state === "running" || typeof ctx.resume !== "function") return;
    try {
      const resumed = ctx.resume();
      if (resumed && typeof resumed.then === "function") {
        resumed.then(() => flushPending()).catch((err) => remember(err));
      }
    } catch (err) {
      remember(err);
    }
  }

  function unlock() {
    if (suppliedContext === null && AudioContextCtor === null) return false;
    initContext();
    if (ctx === null) return false;
    gestureSeen = true;
    resumeContext();
    flushPending();
    return true;
  }

  function placementOf(event, locate) {
    if (typeof locate !== "function") return null;
    if (typeof event.x !== "number" || typeof event.y !== "number") return null;
    if (!Number.isFinite(event.x) || !Number.isFinite(event.y)) return null;
    const placement = locate(event.x, event.y);
    if (placement === null || typeof placement !== "object") return null;
    return placement;
  }

  function playEvents(events, locate) {
    if (muted || !Array.isArray(events)) return [];
    if (!running()) {
      if (ctx !== null && gestureSeen && !hidden) queueEvents(events);
      return [];
    }
    const at = ctx.currentTime + LOOKAHEAD_SECONDS;
    const played = new Set();
    const cues = [];
    for (const event of events) {
      const cue = cueForEvent(event);
      if (cue === null || played.has(cue)) continue;
      played.add(cue);
      if (playCue(cue, at, event, placementOf(event, locate))) cues.push(cue);
    }
    return cues;
  }

  function setEngine(level, turn) {
    const value = Number(level);
    engineLevel = Number.isFinite(value) ? unit(value) : 0;
    const turnValue = Number(turn);
    turnLevel = Number.isFinite(turnValue) ? unit(turnValue) : 0;
    if (ctx !== null) applyEngine();
  }

  function cueLevel() {
    return muted ? 0 : CUE_BUS_GAIN * (talking ? CUE_TALK_LEVEL : 1);
  }

  function glide(tau) {
    if (ctx === null || master === null) return;
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setTargetAtTime(cueLevel(), t, tau);
  }

  function setMuted(value) {
    muted = Boolean(value);
    glide(0.015);
  }

  function setTalking(value) {
    if (talking === value) return;
    talking = value;
    glide(talking ? 0.06 : 0.2);
  }

  function setBackgrounded(value) {
    const next = Boolean(value);
    if (hidden !== next) {
      hidden = next;
      if (hidden) pendingCues.clear();
    }
    if (ctx === null || renderMode()) return;
    if (hidden) {
      if (ctx.state === "running" && typeof ctx.suspend === "function") {
        try {
          const suspended = ctx.suspend();
          if (suspended && typeof suspended.catch === "function") suspended.catch(() => {});
        } catch {}
      }
    } else if (gestureSeen) {
      resumeContext();
    }
  }

  function stemCount(status) {
    let count = 0;
    for (const entry of stems.values()) if (entry.status === status) count += 1;
    return count;
  }

  function snapshot() {
    return {
      muted,
      contextState: ctx === null ? "none" : ctx.state,
      gestureSeen,
      pending: pendingCues.size,
      voices: voices.length,
      peakVoices,
      played: playedCount,
      recent: [...recentCues],
      lastError,
      stems: { total: SFX_STEMS.length, ready: stemCount("ready"), failed: stemCount("failed") },
      warm: { pending: warmQueue.length, done: warmed, rendered: rendered.size, totalMs: warmTotalMs, worstMs: warmWorstMs },
      reverb: reverb !== null && reverb.buffer !== null && reverb.buffer !== undefined,
      ceiling: ceiling !== null,
      engine: {
        level: engineLevel,
        turn: turnLevel,
        frequency: ENGINE_IDLE_HZ + (ENGINE_TOP_HZ - ENGINE_IDLE_HZ) * engineLevel,
        gain: ENGINE_IDLE_GAIN + (ENGINE_MOVE_GAIN - ENGINE_IDLE_GAIN) * engineLevel,
        active: engine !== null,
        source: engine === null ? null : engine.stem ? "stem" : "synth",
      },
    };
  }

  return {
    unlock,
    prepare,
    warming() {
      return warming;
    },
    playEvents,
    setMuted,
    setTalking,
    setBackgrounded,
    setEngine,
    setRumble: (level, pace) => setHum("rumble", level, pace),
    setRotor: (level, pace) => setHum("rotor", level, pace),
    snapshot,
    ready() {
      return settled ?? Promise.resolve();
    },
    mixBus() {
      return ctx === null || mix === null ? null : { context: ctx, input: mix };
    },
    get muted() {
      return muted;
    },
  };
}
