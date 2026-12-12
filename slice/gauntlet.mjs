import { createArenaSlice } from "./game-slice.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { MUTATOR_ORDER, applyMutators } from "./mutators.mjs";
import { STAKES } from "./stakes.mjs";
import { CARDS, applyUpgradeCarry, upgradeCarry } from "./upgrades.mjs";

export const GAUNTLET = Object.freeze({ version: 1, mutators: 2 });

const CARD_IDS = new Set(CARDS.map((card) => card.id));

function random(state) {
  let t = (state.rng + 0x6d2b79f5) >>> 0;
  state.rng = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function mix(seed, salt) {
  return (Math.imul((seed >>> 0) ^ salt, 0x9e3779b1) >>> 0) || salt;
}

function hashKey(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function gauntletDayKey(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function gauntletDay(key = gauntletDayKey()) {
  const seed = hashKey(String(key));
  const state = { rng: seed };
  const pool = [...MUTATOR_ORDER];
  const mutators = [];
  while (mutators.length < GAUNTLET.mutators && pool.length > 0) {
    mutators.push(pool.splice(Math.floor(random(state) * pool.length), 1)[0]);
  }
  return { key: String(key), seed, mutators };
}

export function gauntletStageSeed(day, index) {
  return mix(day.seed, index + 1);
}

function cleanDay(value) {
  if (!isPlainObject(value) || typeof value.key !== "string" || value.key.length === 0 || value.key.length > 24) return null;
  if (!Number.isFinite(value.seed)) return null;
  if (!Array.isArray(value.mutators)) return null;
  const mutators = value.mutators.filter((id) => MUTATOR_ORDER.includes(id));
  if (mutators.length !== value.mutators.length) return null;
  return { key: value.key, seed: value.seed >>> 0 || 1, mutators };
}

function cleanMods(value) {
  if (!isPlainObject(value)) return null;
  if (!Object.values(value).every((v) => v === null || typeof v === "number" || typeof v === "boolean")) return null;
  return { ...value };
}

function cleanCarry(value) {
  if (!isPlainObject(value)) return null;
  if (!Array.isArray(value.deck) || !value.deck.every((i) => Number.isInteger(i) && i >= 0 && i < CARDS.length)) return null;
  if (!Array.isArray(value.picked) || !value.picked.every((id) => CARD_IDS.has(id))) return null;
  if (!Number.isInteger(value.mineCharges) || value.mineCharges < 0) return null;
  const mods = value.mods === null || value.mods === undefined ? null : cleanMods(value.mods);
  if (mods === null && value.mods !== null && value.mods !== undefined) return null;
  return {
    deck: [...value.deck],
    picked: [...value.picked],
    mineCharges: value.mineCharges,
    drone: value.drone === true,
    plate: value.plate === true,
    mods,
  };
}

export function parseGauntlet(value) {
  if (!isPlainObject(value) || value.v !== GAUNTLET.version) return null;
  const day = cleanDay(value.day);
  if (day === null) return null;
  if (!Number.isInteger(value.index) || value.index < 0) return null;
  if (!Number.isInteger(value.cleared) || value.cleared < 0 || value.cleared > value.index) return null;
  if (!Number.isFinite(value.score) || value.score < 0) return null;
  if (!Number.isInteger(value.lives) || value.lives < 0 || value.lives > STAKES.maxLives) return null;
  if (!Number.isFinite(value.time) || value.time < 0) return null;
  const outcome = value.outcome === "cleared" || value.outcome === "game-over" ? value.outcome : null;
  if (value.outcome !== null && outcome === null) return null;
  const carry = value.carry === null || value.carry === undefined ? null : cleanCarry(value.carry);
  if (carry === null && value.carry !== null && value.carry !== undefined) return null;
  return { day, index: value.index, cleared: value.cleared, score: value.score, lives: value.lives, time: value.time, outcome, carry };
}

export function createGauntlet({ day = gauntletDay(), registry = ARENA_REGISTRY, state = null } = {}) {
  const run = {
    day,
    registry,
    index: 0,
    cleared: 0,
    score: 0,
    lives: STAKES.startLives,
    time: 0,
    carry: null,
    outcome: null,
    entryScore: 0,
  };
  if (state !== null) {
    run.day = state.day;
    run.index = Math.min(state.index, registry.length);
    run.cleared = Math.min(state.cleared, registry.length);
    run.score = state.score;
    run.lives = state.lives;
    run.time = state.time;
    run.carry = state.carry;
    run.outcome = state.outcome;
    if (run.index >= registry.length && run.outcome === null) run.outcome = "cleared";
  }
  const stages = new Map();

  function entry() {
    return run.index < registry.length ? registry[run.index] : null;
  }

  function stage() {
    const current = entry();
    if (current === null) return null;
    if (!stages.has(run.index)) stages.set(run.index, applyMutators(current.stage, run.day.mutators));
    return stages.get(run.index);
  }

  function begin({ loadout = null, levels = null } = {}) {
    const current = stage();
    if (current === null || run.outcome !== null) return null;
    const sim = createArenaSlice(current, {
      seed: gauntletStageSeed(run.day, run.index),
      score: run.score,
      lives: run.lives,
      loadout,
      levels,
    });
    if (run.carry !== null) applyUpgradeCarry(sim.state.upgrades, sim.state.player, run.carry);
    run.entryScore = run.score;
    return sim;
  }

  function settle(sim) {
    const s = sim?.state;
    if (!s || s.outcome === null || run.outcome !== null || sim.stage !== stage()) return false;
    run.time += s.time;
    run.score = s.score;
    run.lives = s.pickups.lives;
    run.carry = upgradeCarry(s.upgrades, s.player);
    if (s.outcome === "level-complete") {
      run.cleared = Math.max(run.cleared, run.index + 1);
      if (run.index + 1 >= registry.length) run.outcome = "cleared";
      else run.index += 1;
    } else {
      run.outcome = "game-over";
    }
    return true;
  }

  function result() {
    return {
      day: run.day.key,
      cleared: run.cleared,
      score: run.score,
      time: Math.round(run.time * 1000) / 1000,
      mutators: [...run.day.mutators],
      outcome: run.outcome,
    };
  }

  function snapshot() {
    return {
      day: run.day.key,
      index: run.index,
      stage: Math.min(run.index + 1, registry.length),
      count: registry.length,
      cleared: run.cleared,
      score: run.score,
      lives: run.lives,
      time: Math.round(run.time * 1000) / 1000,
      outcome: run.outcome,
      mutators: [...run.day.mutators],
      picked: run.carry === null ? [] : [...run.carry.picked],
    };
  }

  function serialize() {
    return {
      v: GAUNTLET.version,
      day: { key: run.day.key, seed: run.day.seed, mutators: [...run.day.mutators] },
      index: run.index,
      cleared: run.cleared,
      score: run.score,
      lives: run.lives,
      time: run.time,
      outcome: run.outcome,
      carry: run.carry,
    };
  }

  return {
    get day() { return run.day; },
    get index() { return run.index; },
    get cleared() { return run.cleared; },
    get score() { return run.score; },
    get lives() { return run.lives; },
    get time() { return run.time; },
    get outcome() { return run.outcome; },
    get carry() { return run.carry; },
    get entryScore() { return run.entryScore; },
    entry,
    stage,
    begin,
    settle,
    result,
    snapshot,
    serialize,
  };
}

export function serializeGauntlet(run) {
  return run.serialize();
}
