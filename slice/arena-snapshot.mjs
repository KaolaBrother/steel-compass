import { buildField } from "./nav.mjs";
import { createArenaContext, createArenaSlice, stageRevision } from "./game-slice.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { ARENA_REGISTRY, LEGACY_STAGE_IDS } from "./arenas/registry.mjs";
import { SnapshotError, hydrateCampaignSnapshot } from "./campaign-snapshot.mjs";
import { createDrones } from "./drone.mjs";
import { createBigGun } from "./loadout.mjs";
import { MUTATOR_ORDER, applyMutators } from "./mutators.mjs";
import { SCREENS } from "./screens.mjs";
import { STAKES } from "./stakes.mjs";
import { LOADOUT } from "./tuning.mjs";
import { syncWorldProps } from "./world-props.mjs";

export const ARENA_SNAPSHOT_VERSION = 2;
export const ARENA_CAMPAIGN_KIND = "campaign";
export const ARENA_STAGES = Object.freeze([PROVING_STAGE, ...ARENA_REGISTRY.map((entry) => entry.stage)]);

const ARENA_CHECKPOINT_SCREENS = new Set(["play", "pick", "paused"]);
const V1_CHECKPOINT_SCREENS = Object.freeze({
  [SCREENS.playing]: "play",
  [SCREENS.paused]: "paused",
  [SCREENS.levelComplete]: "play",
});

const TYPED = Object.freeze({ Float64Array, Float32Array, Int32Array, Int16Array, Int8Array, Uint8Array, Uint16Array, Uint32Array });
const EXTERNALS = Object.freeze(["arena", "planner", "world", "random"]);

function fail(code, message) {
  throw new SnapshotError(code, message);
}

function externalsOf(ctx) {
  return new Map([[ctx.arena, "arena"], [ctx.planner, "planner"], [ctx.world, "world"], [ctx.random, "random"]]);
}

function plain(value) {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function encodeGraph(root, externals) {
  const seen = new Map();
  const visit = (v) => {
    if (v === null || typeof v !== "object" || externals.has(v)) return;
    const n = seen.get(v) ?? 0;
    seen.set(v, n + 1);
    if (n > 0 || ArrayBuffer.isView(v)) return;
    if (v instanceof Map) {
      for (const [k, x] of v) {
        visit(k);
        visit(x);
      }
    } else if (v instanceof Set) {
      for (const x of v) visit(x);
    } else if (Array.isArray(v)) {
      for (const x of v) visit(x);
    } else {
      for (const k of Object.keys(v)) visit(v[k]);
    }
  };
  visit(root);
  const ids = new Map();
  const table = [];
  for (const [obj, n] of seen) {
    if (n > 1) {
      ids.set(obj, table.length);
      table.push(null);
    }
  }
  const value = (v) => {
    if (typeof v === "number") {
      if (Object.is(v, -0)) return { $n: "-0" };
      return Number.isFinite(v) ? v : { $n: String(v) };
    }
    if (v === undefined) return { $u: 1 };
    if (typeof v === "function") {
      const token = externals.get(v);
      if (token === undefined) throw new Error("state holds an unknown function");
      return { $x: token };
    }
    if (v === null || typeof v !== "object") return v;
    if (externals.has(v)) return { $x: externals.get(v) };
    if (ids.has(v)) return { $r: ids.get(v) };
    return body(v);
  };
  const body = (v) => {
    if (ArrayBuffer.isView(v)) return { $t: v.constructor.name, v: Array.from(v, value) };
    if (v instanceof Map) return { $m: [...v].map(([k, x]) => [value(k), value(x)]) };
    if (v instanceof Set) return { $s: [...v].map(value) };
    if (Array.isArray(v)) return v.map(value);
    if (!plain(v)) throw new Error("state holds a class instance");
    const out = {};
    for (const k of Object.keys(v)) {
      if (k.startsWith("$")) throw new Error(`state key ${k} is reserved`);
      out[k] = value(v[k]);
    }
    return out;
  };
  for (const [obj, id] of ids) table[id] = body(obj);
  return { table, root: value(root) };
}

function shellOf(entry) {
  if (Array.isArray(entry)) return [];
  if (entry && typeof entry === "object") {
    if ("$m" in entry) return new Map();
    if ("$s" in entry) return new Set();
    if ("$t" in entry) {
      const T = TYPED[entry.$t];
      if (!T || !Array.isArray(entry.v)) fail("invalid-shape", `unknown typed array ${entry.$t}`);
      return new T(entry.v.length);
    }
    return {};
  }
  fail("invalid-shape", "a shared entry must be an object");
}

export function decodeGraph(graph, externals) {
  if (!graph || typeof graph !== "object" || !Array.isArray(graph.table)) fail("invalid-shape", "state graph is malformed");
  const made = graph.table.map(shellOf);
  const value = (v) => {
    if (v === null || typeof v !== "object") return v;
    if (Array.isArray(v)) return v.map(value);
    if ("$n" in v) {
      const n = v.$n === "-0" ? -0 : Number(v.$n);
      if (Number.isNaN(n) && v.$n !== "NaN") fail("invalid-number", `bad number ${v.$n}`);
      return n;
    }
    if ("$u" in v) return undefined;
    if ("$x" in v) {
      if (!externals.has(v.$x)) fail("invalid-shape", `unknown external ${v.$x}`);
      return externals.get(v.$x);
    }
    if ("$r" in v) {
      if (!Number.isInteger(v.$r) || v.$r < 0 || v.$r >= made.length) fail("invalid-shape", `bad reference ${v.$r}`);
      return made[v.$r];
    }
    return fill(shellOf(v), v);
  };
  const fill = (target, entry) => {
    if (Array.isArray(entry)) {
      for (const x of entry) target.push(value(x));
    } else if (target instanceof Map) {
      for (const [k, x] of entry.$m) target.set(value(k), value(x));
    } else if (target instanceof Set) {
      for (const x of entry.$s) target.add(value(x));
    } else if (ArrayBuffer.isView(target)) {
      entry.v.forEach((x, i) => {
        target[i] = value(x);
      });
    } else {
      for (const k of Object.keys(entry)) target[k] = value(entry[k]);
    }
    return target;
  };
  graph.table.forEach((entry, i) => fill(made[i], entry));
  return value(graph.root);
}

function navRecord(planner) {
  const fields = [];
  for (const [key, f] of planner.fields) {
    const rec = { key, revision: f.revision, goal: f.goal, at: [f.at[0], f.at[1]], radius: f.radius, breach: f.breach, step: f.step };
    if (f.revision !== planner.revision) rec.dist = encodeGraph(f.dist, new Map()).root;
    fields.push(rec);
  }
  return { revision: planner.revision, lastBuild: planner.lastBuild, builds: planner.builds, fields };
}

function restoreNav(planner, rec) {
  planner.revision = rec.revision;
  planner.fields.clear();
  for (const r of rec.fields) {
    let field;
    if (r.dist === undefined) {
      field = buildField(planner, r.at, { radius: r.radius, breach: r.breach });
      if (field.goal !== r.goal) fail("stale-nav", `field ${r.key} rebuilt to another goal`);
    } else {
      field = { revision: r.revision, goal: r.goal, at: [r.at[0], r.at[1]], radius: r.radius, breach: r.breach, dist: decodeGraph({ table: [], root: r.dist }, new Map()), step: null };
    }
    field.step = r.step;
    planner.fields.set(r.key, field);
  }
  planner.lastBuild = rec.lastBuild;
  planner.builds = rec.builds;
}

export function encodeArenaState(sim) {
  return { state: encodeGraph(sim.state, externalsOf(sim.ctx)), nav: navRecord(sim.ctx.planner) };
}

export function arenaHash(sim) {
  const text = JSON.stringify(encodeArenaState(sim));
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
    b = (b ^ (b >>> 13)) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

export function captureArenaSnapshot(sim) {
  const { stage, ctx, state } = sim;
  if (state.outcome !== null) fail("invalid-checkpoint", `cannot capture a finished stage (${state.outcome})`);
  return {
    version: ARENA_SNAPSHOT_VERSION,
    kind: "arena",
    stage: stage.id,
    level: stage.level ?? null,
    mutators: validMutatorIds(stage.mutators?.ids ?? [], "stage.mutators.ids"),
    arena: { name: stage.arena.name, revision: ctx.compiled.revision },
    revision: stageRevision(stage),
    score: state.score,
    lives: state.pickups.lives,
    seed: state.seed,
    loadout: { ...state.loadout },
    ...(state.difficulty ? { difficulty: state.difficulty } : {}),
    ...(state.levels ? { levels: { ...state.levels } } : {}),
    ...(state.build ? { build: [...state.build] } : {}),
    ...(state.rank ? { rank: state.rank } : {}),
    ...encodeArenaState(sim),
  };
}

function stageStart(stage, snapshot) {
  const score = Number.isInteger(snapshot.score) && snapshot.score >= 0 ? snapshot.score : 0;
  const lives = Number.isInteger(snapshot.lives) && snapshot.lives > 0 ? Math.min(snapshot.lives, STAKES.maxLives) : STAKES.startLives;
  const seed = Number.isInteger(snapshot.seed) && snapshot.seed >= 0 ? snapshot.seed : 1;
  const sim = createArenaSlice(stage, { seed, score, lives, loadout: snapshot.loadout ?? null, difficulty: snapshot.difficulty ?? null, levels: snapshot.levels ?? null, build: snapshot.build ?? null, rank: snapshot.rank ?? 1 });
  sim.stageStart = true;
  return sim;
}

function validLoadout(value) {
  return value !== null
    && typeof value === "object"
    && !Array.isArray(value)
    && typeof value.hull === "string"
    && typeof value.gun === "string"
    && typeof value.support === "string"
    && (value.drone === undefined || typeof value.drone === "string")
    && (value.companion === undefined || typeof value.companion === "string");
}

function sameLoadout(a, b) {
  return validLoadout(a) && validLoadout(b) && a.hull === b.hull && a.gun === b.gun && a.support === b.support && a.drone === b.drone && a.companion === b.companion;
}

function validMutatorIds(value, path) {
  if (!Array.isArray(value)) fail("invalid-shape", `${path} must be a mutator list`);
  const seen = new Set();
  for (const id of value) {
    if (typeof id !== "string" || !MUTATOR_ORDER.includes(id)) fail("invalid-shape", `${path} names an unknown mutator`);
    if (seen.has(id)) fail("invalid-shape", `${path} repeats ${id}`);
    seen.add(id);
  }
  return MUTATOR_ORDER.filter((id) => seen.has(id));
}

function sameIds(a, b) {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

function stageForSnapshot(base, ids, stageId) {
  const existing = validMutatorIds(base.mutators?.ids ?? [], "stage.mutators.ids");
  if (sameIds(existing, ids)) return base;
  if (existing.length > 0) fail("invalid-stage", `arena stage ${stageId} has no matching mutator variant`);
  return ids.length === 0 ? base : applyMutators(base, ids);
}

function validateArenaSnapshotSummary(snapshot) {
  if (!Number.isInteger(snapshot.score) || snapshot.score < 0) fail("invalid-number", "snapshot.score must be a non-negative integer");
  if (!Number.isInteger(snapshot.lives) || snapshot.lives < 1) fail("invalid-number", "snapshot.lives must be a life count");
  if (!Number.isInteger(snapshot.seed) || snapshot.seed < 0) fail("invalid-number", "snapshot.seed must be a non-negative integer");
  if (!validLoadout(snapshot.loadout)) fail("invalid-shape", "snapshot loadout is malformed");
}

function validateSnapshotMutatorState(state, ids) {
  if (!("mutators" in state) || !("rain" in state)) fail("invalid-shape", "snapshot state is missing its mutator fields");
  if (state.mutators !== null && (typeof state.mutators !== "object" || Array.isArray(state.mutators))) {
    fail("invalid-shape", "snapshot state mutators are malformed");
  }
  const stateIds = validMutatorIds(state.mutators?.ids ?? [], "state.mutators.ids");
  if (!sameIds(stateIds, ids)) fail("invalid-checkpoint", "arena snapshot mutators do not match its state");
  const hasRain = state.rain !== null && typeof state.rain === "object" && !Array.isArray(state.rain);
  if (ids.includes("ironRain") ? !hasRain : state.rain !== null) fail("invalid-checkpoint", "arena snapshot iron-rain state does not match its mutators");
}

export function hydrateArenaSnapshot(snapshot, options = {}) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) fail("invalid-shape", "snapshot must be an object");
  if (snapshot.version !== ARENA_SNAPSHOT_VERSION) fail("unsupported-version", `unsupported snapshot version: ${snapshot.version}`);
  if (snapshot.kind !== "arena") fail("invalid-shape", `version 2 snapshot kind ${snapshot.kind} is not arena`);
  validateArenaSnapshotSummary(snapshot);
  const ids = validMutatorIds(snapshot.mutators, "snapshot.mutators");
  const stages = options.stages ?? ARENA_STAGES;
  const base = stages.find((s) => s.id === snapshot.stage);
  if (!base) fail("invalid-stage", `unknown arena stage ${snapshot.stage}`);
  const stage = stageForSnapshot(base, ids, snapshot.stage);
  if (snapshot.revision !== stageRevision(stage)) return stageStart(stage, snapshot);
  if (!snapshot.state || !snapshot.nav || !Array.isArray(snapshot.nav.fields)) fail("invalid-shape", "snapshot state is missing");
  const ctx = createArenaContext(stage);
  const state = decodeGraph(snapshot.state, new Map(EXTERNALS.map((k) => [k, ctx[k]])));
  if (!state || typeof state !== "object" || !Number.isInteger(state.rng)) fail("invalid-shape", "snapshot state has no random source");
  if (state.outcome !== null) fail("invalid-checkpoint", `cannot hydrate a finished stage (${state.outcome})`);
  if (state.score !== snapshot.score || state.pickups?.lives !== snapshot.lives || state.seed !== snapshot.seed || !sameLoadout(state.loadout, snapshot.loadout)) {
    fail("invalid-checkpoint", "arena snapshot summary does not match its state");
  }
  validateSnapshotMutatorState(state, ids);
  if (!LOADOUT.supports.includes(state.loadout.support)) state.loadout.support = LOADOUT.start.support;
  delete state.world.smoke;
  delete state.world.nextSmoke;
  state.bigGun ??= createBigGun();
  state.drones ??= createDrones();
  state.world.broken ??= [];
  state.upgrades.due ??= 0;
  state.upgrades.kills ??= [];
  ctx.bind(state);
  syncWorldProps(ctx.props, state.world);
  restoreNav(ctx.planner, snapshot.nav);
  return { stage, ctx, state, events: [], stageStart: false };
}

export function captureArenaCampaignSnapshot(sim, options = {}) {
  const screen = options.screen ?? "play";
  if (!ARENA_CHECKPOINT_SCREENS.has(screen)) fail("invalid-checkpoint", `arena screen ${screen} is not a saveable checkpoint`);
  const arena = captureArenaSnapshot(sim);
  if (!Number.isInteger(arena.level) || arena.level < 1) fail("invalid-stage", `arena stage ${arena.stage} has no campaign level`);
  return {
    version: ARENA_SNAPSHOT_VERSION,
    kind: ARENA_CAMPAIGN_KIND,
    screen,
    level: arena.level,
    score: arena.score,
    lives: arena.lives,
    medalEvents: copyMedalEvents(options.medalEvents ?? []),
    arena,
  };
}

function copyMedalEvents(value) {
  if (!Array.isArray(value)) fail("invalid-shape", "snapshot medalEvents must be a list");
  let text;
  try {
    text = JSON.stringify(value);
  } catch {
    fail("invalid-shape", "snapshot medalEvents are not JSON data");
  }
  if (text === undefined) fail("invalid-shape", "snapshot medalEvents are not JSON data");
  return JSON.parse(text);
}

function checkpointScore(value, path) {
  if (!Number.isInteger(value) || value < 0) fail("invalid-number", `${path} must be a non-negative integer`);
  return value;
}

function checkpointLives(value, path) {
  if (!Number.isInteger(value) || value < 1) fail("invalid-number", `${path} must be a life count`);
  return value;
}

function hydrateVersion2ArenaCampaign(snapshot, options) {
  if (snapshot.kind !== ARENA_CAMPAIGN_KIND) fail("invalid-shape", `version 2 snapshot kind ${snapshot.kind} is not campaign`);
  if (!ARENA_CHECKPOINT_SCREENS.has(snapshot.screen)) fail("invalid-checkpoint", `unsupported arena checkpoint screen: ${snapshot.screen}`);
  const level = snapshot.level;
  if (!Number.isInteger(level) || level < 1) fail("invalid-stage", `unknown arena campaign level: ${level}`);
  const score = checkpointScore(snapshot.score, "snapshot.score");
  const lives = checkpointLives(snapshot.lives, "snapshot.lives");
  const medalEvents = copyMedalEvents(snapshot.medalEvents);
  const arena = hydrateArenaSnapshot(snapshot.arena, options);
  const raw = snapshot.arena;
  if (raw.level !== level || raw.score !== score || raw.lives !== lives) {
    fail("invalid-checkpoint", "arena campaign summary does not match its arena snapshot");
  }
  return {
    version: ARENA_SNAPSHOT_VERSION,
    sourceVersion: ARENA_SNAPSHOT_VERSION,
    kind: ARENA_CAMPAIGN_KIND,
    screen: snapshot.screen,
    stage: arena.stage.id,
    level,
    score,
    lives,
    medalEvents: arena.stageStart === true ? [] : medalEvents,
    arena,
    stageStart: arena.stageStart === true,
  };
}

function hydrateVersion1ArenaCampaign(snapshot, options) {
  const legacy = hydrateCampaignSnapshot(snapshot);
  const stages = options.stages ?? ARENA_REGISTRY.map((entry) => entry.stage);
  const stage = stages.find((s) => s.id === LEGACY_STAGE_IDS[legacy.level]);
  if (!stage) fail("invalid-stage", `unknown arena campaign level: ${legacy.level}`);
  const seed = snapshot.slice.rng.state;
  const lives = legacy.slice.lives;
  const sim = createArenaSlice(stage, { seed, score: legacy.slice.score, lives });
  sim.stageStart = true;
  return {
    version: ARENA_SNAPSHOT_VERSION,
    sourceVersion: 1,
    kind: ARENA_CAMPAIGN_KIND,
    screen: V1_CHECKPOINT_SCREENS[legacy.screen] ?? "play",
    stage: stage.id,
    level: legacy.level,
    score: legacy.slice.score,
    lives,
    medalEvents: [],
    arena: sim,
    stageStart: true,
  };
}

export function hydrateArenaCampaignSnapshot(snapshot, options = {}) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) fail("invalid-shape", "snapshot must be an object");
  if (snapshot.version === ARENA_SNAPSHOT_VERSION) return hydrateVersion2ArenaCampaign(snapshot, options);
  if (snapshot.version === 1) return hydrateVersion1ArenaCampaign(snapshot, options);
  fail("unsupported-version", `unsupported snapshot version: ${snapshot.version}`);
}

export function readSnapshot(snapshot, options = {}) {
  if (snapshot && typeof snapshot === "object" && snapshot.version === ARENA_SNAPSHOT_VERSION && snapshot.kind === "arena") {
    return { version: ARENA_SNAPSHOT_VERSION, kind: "arena", arena: hydrateArenaSnapshot(snapshot, options) };
  }
  if (snapshot && typeof snapshot === "object" && snapshot.version === ARENA_SNAPSHOT_VERSION && snapshot.kind === ARENA_CAMPAIGN_KIND) {
    return { version: ARENA_SNAPSHOT_VERSION, kind: ARENA_CAMPAIGN_KIND, campaign: hydrateArenaCampaignSnapshot(snapshot, options) };
  }
  return { version: 1, campaign: hydrateCampaignSnapshot(snapshot, options) };
}
