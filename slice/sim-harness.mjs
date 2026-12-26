import { repairSpots } from "./lanes.mjs";
import { canSee } from "./ai/perception.mjs";
import { createBrain, createSquad, fireSquad, inRearArc, roleOf, rolesOf, thinkSquad } from "./ai/roles.mjs";
import { createNavigator, faceMove, toMove, findPathAvoiding, navigate } from "./ai/steering.mjs";
import { compileArena, navCellIndex } from "./arena/compile.mjs";
import { PROVING_GROUND } from "./arenas/proving-ground.mjs";
import { armTank, createBallistics, createShellState, fireShell, stepShells } from "./ballistics.mjs";
import { createSeededRng } from "./bomber-pass.mjs";
import { createFireControl, stepFireControl } from "./fire-control.mjs";
import { pointInPolygon } from "./geom.mjs";
import { createTank, stepTanks, tierAt } from "./kinematics.mjs";
import { createPlanner, findPath, lineOfSight } from "./nav.mjs";
import { railEscape } from "./rails.mjs";
import { ARMOUR, CROWN, DRIVE, DUEL, FIRE, LANES, NAV_COST, OBJECTIVES, PICKUP, PROPS, SIM as STEP, SPECIALS, STALL, TANK, TOKENS, UNITS } from "./tuning.mjs";
import { DUEL_SPECS } from "./duel.mjs";
import { lakeOf } from "./hive.mjs";
import { railOf, trackAt } from "./train.mjs";
import { turretCap, turretsOf } from "./turrets.mjs";
import { CARDS } from "./upgrades.mjs";
import { evaluateMedals } from "./medals.mjs";
import { hitWarned } from "./objectives.mjs";
import { arenaHash } from "./arena-snapshot.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function fmt(value, digits = 0) {
  if (value === null || value === undefined) return "—";
  return value.toFixed(digits);
}

export const ARENA_SIM = Object.freeze({
  seconds: 60,
  seeds: 200,
  enemies: 6,
  seedBase: 1,
  stallLimit: 4,
  flankWindow: 20,
  flankShare: 0.7,
  bulwarkCone: 25,
  bulwarkShare: 0.8,
  overlapSlack: 0.1,
  spawnSpread: 4,
  spawnGap: 2.4,
  guardRadius: 1.5,
  huntRadius: 8,
});

export const ARENA_BOTS = Object.freeze(["idle", "defender", "hunter"]);

const ARENA_ROSTER = Object.freeze(["basic", "power", "mortar", "rail", "armor", "sapper", "fast", "bulwark"]);
const GLINT_STEPS = Math.round(FIRE.glint / STEP.dt);
const BULWARK_COS = Math.cos((ARENA_SIM.bulwarkCone * Math.PI) / 180);
const compiledArenas = new WeakMap();

function compiledArena(spec) {
  let arena = compiledArenas.get(spec);
  if (!arena) {
    arena = compileArena(spec);
    compiledArenas.set(spec, arena);
  }
  return arena;
}

function arenaUnits(rng, count) {
  const units = ["fast", "bulwark"];
  while (units.length < count) units.push(ARENA_ROSTER[Math.floor(rng() * ARENA_ROSTER.length)]);
  return units.slice(0, count);
}

function spawnPoint(planner, rng, gate, placed) {
  const nav = planner.nav;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const x = gate[0] + (rng() * 2 - 1) * ARENA_SIM.spawnSpread;
    const y = gate[1] + (rng() * 2 - 1) * ARENA_SIM.spawnSpread;
    const i = navCellIndex(nav, x, y);
    if (i < 0 || nav.blocked[i] !== 0) continue;
    if (placed.some((p) => Math.hypot(p.x - x, p.y - y) < ARENA_SIM.spawnGap)) continue;
    return [x, y];
  }
  throw new Error(`no spawn point near ${gate}`);
}

function arenaBot(mode, planner, arena) {
  const navigator = createNavigator();
  const fc = createFireControl();
  if (mode === "idle") return { fc, act: () => ({ move: { x: 0, y: 0 }, aim: null, assist: false, fire: false }) };
  if (mode === "defender") {
    const b = arena.markers.beacon ?? arena.markers.start;
    const s = arena.markers.start;
    const guard = [b[0] + (s[0] - b[0]) * 0.5, b[1] + (s[1] - b[1]) * 0.5];
    const goal = { at: guard, radius: ARENA_SIM.guardRadius };
    return {
      fc,
      act: (sim) => {
        const move = navigate(planner, sim.world, navigator, sim.player, sim.tanks, goal, sim.time, sim.step, null);
        return { move: move ?? { x: 0, y: 0 }, aim: null, assist: false, fire: fc.target !== null };
      },
    };
  }
  if (mode === "hunter") {
    return {
      fc,
      act: (sim) => {
        let near = null;
        let best = Infinity;
        for (const t of sim.tanks) {
          if (t.faction === sim.player.faction || !(t.sp > 0)) continue;
          const d = Math.hypot(t.x - sim.player.x, t.y - sim.player.y);
          if (d < best) {
            best = d;
            near = t;
          }
        }
        const goal = near ? { at: [near.x, near.y], radius: ARENA_SIM.huntRadius } : null;
        const move = navigate(planner, sim.world, navigator, sim.player, sim.tanks, goal, sim.time, sim.step, null);
        return { move: move ?? { x: 0, y: 0 }, aim: null, assist: false, fire: fc.target !== null };
      },
    };
  }
  throw new Error(`unknown arena bot ${mode}`);
}

export function runArenaRound(options = {}) {
  const spec = options.arena ?? PROVING_GROUND;
  const arena = compiledArena(spec);
  const seed = options.seed ?? ARENA_SIM.seedBase;
  const count = options.enemies ?? ARENA_SIM.enemies;
  const seconds = options.seconds ?? ARENA_SIM.seconds;
  const rng = createSeededRng(seed);
  const planner = createPlanner(arena);
  const world = planner.world;
  const ctx = createBallistics(arena, world);
  const shells = createShellState();

  const heading = rng() * 2 * Math.PI;
  const [sx, sy] = arena.markers.start;
  const player = armTank(createTank(world, { id: 0, faction: "player", hull: UNITS.player.hull, x: sx, y: sy, fx: Math.cos(heading), fy: Math.sin(heading) }), "player");
  const tanks = [player];
  const brains = [];
  const gates = arena.markers.gates.map((g) => g.at);
  arenaUnits(rng, count).forEach((unit, k) => {
    const [x, y] = spawnPoint(planner, rng, gates[k % gates.length], tanks);
    const [px, py] = [player.x - x, player.y - y];
    const tank = armTank(createTank(world, { id: k + 1, faction: "enemy", hull: UNITS[unit].hull, x, y, fx: px, fy: py }), unit);
    tanks.push(tank);
    brains.push(createBrain(tank, roleOf(unit, Math.floor(rng() * rolesOf(unit).length)), rng));
  });
  if (options.lethal !== true) for (const t of tanks) t.invincible = Infinity;

  const squad = createSquad(arena, planner, { level: options.level ?? spec.level ?? 1, intel: player });
  const bot = arenaBot(options.bot ?? "idle", planner, arena);
  const visible = (a, b) => canSee(planner, a, b);
  const sim = { world, player, tanks, time: 0, step: 0 };
  const outline = arena.outline;
  const r2 = 2 * TANK.radius;

  const stall = brains.map((b) => ({ id: b.id, ax: 0, ay: 0, at: 0, max: 0 }));
  const glintAt = new Map();
  const m = {
    seed,
    bot: options.bot ?? "idle",
    units: tanks.slice(1).map((t, k) => `${t.unit}:${brains[k].role}`),
    maxStall: 0,
    stallId: null,
    outside: 0,
    maxOverlap: 0,
    overlapSteps: 0,
    tokenMax: 0,
    tokenOver: 0,
    specialOver: 0,
    specials: 0,
    glintOver: 0,
    flankAt: null,
    bulwarkEngaged: 0,
    bulwarkFacing: 0,
    enemyShots: 0,
    playerShots: 0,
    enemyHits: 0,
    playerHits: 0,
    stalls: 0,
    cap: squad.cap,
  };
  const steps = Math.round(seconds / STEP.dt);
  let specialUntil = -Infinity;
  for (let step = 0; step < steps; step += 1) {
    const time = step * STEP.dt;
    sim.time = time;
    sim.step = step;
    const events = [];
    const playerAction = bot.act(sim);
    const enemyActions = thinkSquad(squad, brains, tanks, player, time, step, events);
    const actions = tanks.map((t) => (t === player ? playerAction : enemyActions.get(t.id) ?? null));
    stepTanks(world, tanks, actions);

    if (stepFireControl(bot.fc, player, playerAction, { tanks, visible })) {
      fireShell(shells, player, events, { at: time });
      m.playerShots += 1;
    }
    const glintsBefore = events.length;
    for (const shooter of fireSquad(squad, brains, tanks, player, time, events)) {
      fireShell(shells, shooter, events, { at: time });
      m.enemyShots += 1;
      if (glintAt.get(shooter.id) !== step - GLINT_STEPS) m.glintOver += 1;
    }
    for (let e = glintsBefore; e < events.length; e += 1) {
      const ev = events[e];
      if (ev.type !== "barrel-glint") continue;
      glintAt.set(ev.owner, step);
      if (ev.target === player.id) {
        const p = brains.find((b) => b.id === ev.owner).perception;
        if (!(time - p.sightAt >= p.delay - 1e-9)) m.glintOver += 1;
      }
    }
    stepShells(ctx, shells, tanks, events, { at: time });

    for (const ev of events) {
      if (ev.type === "enemy-stalled") m.stalls += 1;
      else if (ev.type === "armour-hit") {
        if (ev.source === "enemy") m.enemyHits += 1;
        else m.playerHits += 1;
      }
    }
    for (const b of brains) {
      if (!b.special) continue;
      m.specials += 1;
      if (time < specialUntil - 1e-9) m.specialOver += 1;
      specialUntil = time + TOKENS.windup;
    }
    m.tokenMax = Math.max(m.tokenMax, squad.tokens.size);
    if (squad.tokens.size > squad.cap) m.tokenOver += 1;

    let stepOverlap = 0;
    for (let i = 0; i < tanks.length; i += 1) {
      const a = tanks[i];
      if (!pointInPolygon(outline, a.x, a.y)) m.outside += 1;
      for (let j = i + 1; j < tanks.length; j += 1) {
        const b = tanks[j];
        const o = r2 - Math.hypot(b.x - a.x, b.y - a.y);
        if (o > stepOverlap) stepOverlap = o;
      }
    }
    if (stepOverlap > m.maxOverlap) m.maxOverlap = stepOverlap;
    if (stepOverlap > ARENA_SIM.overlapSlack) m.overlapSteps += 1;

    brains.forEach((b, k) => {
      const tank = tanks[k + 1];
      const s = stall[k];
      const moved = Math.hypot(tank.x - s.ax, tank.y - s.ay) >= STALL.progress;
      if (!b.navigator.wants || moved || step === 0) {
        s.ax = tank.x;
        s.ay = tank.y;
        s.at = time;
      } else if (time - s.at > s.max) {
        s.max = time - s.at;
        if (s.max > m.maxStall) {
          m.maxStall = s.max;
          m.stallId = b.id;
        }
      }
      if (b.role === "flanker" && m.flankAt === null && inRearArc(player, tank.x, tank.y) && visible(tank, player)) m.flankAt = time;
      if (b.role === "bulwark" && b.perception.sees) {
        m.bulwarkEngaged += 1;
        const dx = player.x - tank.x;
        const dy = player.y - tank.y;
        const l = Math.hypot(dx, dy);
        if (l > 0 && (tank.fx * dx + tank.fy * dy) / l >= BULWARK_COS) m.bulwarkFacing += 1;
      }
    });
  }
  m.bulwarkEngaged *= STEP.dt;
  m.bulwarkFacing *= STEP.dt;
  return m;
}

export function runArenaSweep(options = {}) {
  const seeds = options.seeds ?? ARENA_SIM.seeds;
  const base = options.seedBase ?? ARENA_SIM.seedBase;
  const bots = options.bots ?? ARENA_BOTS;
  const rows = [];
  for (const bot of bots) {
    const runs = [];
    for (let k = 0; k < seeds; k += 1) runs.push(runArenaRound({ ...options, bot, seed: base + k }));
    rows.push(summarizeArena(bot, runs));
  }
  return { arena: options.arena?.name ?? null, seeds, enemies: options.enemies ?? ARENA_SIM.enemies, seconds: options.seconds ?? ARENA_SIM.seconds, rows };
}

export function summarizeArena(bot, runs) {
  const sum = (f) => runs.reduce((a, r) => a + f(r), 0);
  const worst = runs.reduce((w, r) => (r.maxStall > w.maxStall ? r : w), runs[0]);
  const flank = runs.filter((r) => r.flankAt !== null && r.flankAt <= ARENA_SIM.flankWindow).length;
  const engaged = sum((r) => r.bulwarkEngaged);
  return {
    bot,
    seeds: runs.length,
    maxStall: worst.maxStall,
    worstSeed: worst.seed,
    stalledSeeds: runs.filter((r) => r.maxStall > ARENA_SIM.stallLimit).map((r) => r.seed),
    outside: sum((r) => r.outside),
    maxOverlap: Math.max(...runs.map((r) => r.maxOverlap)),
    overlapSeeds: runs.filter((r) => r.overlapSteps > 0).map((r) => r.seed),
    tokenMax: Math.max(...runs.map((r) => r.tokenMax)),
    cap: runs[0].cap,
    tokenOver: sum((r) => r.tokenOver),
    specials: sum((r) => r.specials),
    specialOver: sum((r) => r.specialOver),
    glintOver: sum((r) => r.glintOver),
    flankShare: flank / runs.length,
    flankMissed: runs.filter((r) => r.flankAt === null || r.flankAt > ARENA_SIM.flankWindow).map((r) => r.seed),
    bulwarkShare: engaged > 0 ? sum((r) => r.bulwarkFacing) / engaged : null,
    bulwarkEngaged: engaged,
    stalls: sum((r) => r.stalls),
    enemyShots: sum((r) => r.enemyShots),
    enemyHits: sum((r) => r.enemyHits),
    playerShots: sum((r) => r.playerShots),
    playerHits: sum((r) => r.playerHits),
  };
}

function seedList(list) {
  if (list.length === 0) return "none";
  const head = list.slice(0, 12).join(" ");
  return list.length > 12 ? `${head} …(+${list.length - 12})` : head;
}

export function formatArenaSweep(table) {
  const lines = [`arena sweep: ${table.arena ?? "proving ground"}, ${table.seeds} seeds × ${table.enemies} enemies × ${table.seconds} s per bot`];
  lines.push("bot       | max stall s (seed) | >4 s | exits | max overlap m | tokens max/cap over | specials over | glint over | flank ≤20 s | bulwark facing | stall events | enemy shots/hits | player shots/hits");
  for (const r of table.rows) {
    lines.push(
      [
        r.bot.padEnd(9),
        `${r.maxStall.toFixed(2)} (${r.worstSeed})`.padEnd(18),
        String(r.stalledSeeds.length).padStart(4),
        String(r.outside).padStart(5),
        r.maxOverlap.toFixed(3).padStart(13),
        `${r.tokenMax}/${r.cap} ${r.tokenOver}`.padStart(19),
        `${r.specials} ${r.specialOver}`.padStart(13),
        String(r.glintOver).padStart(10),
        `${(r.flankShare * 100).toFixed(1)} %`.padStart(11),
        (r.bulwarkShare === null ? "-" : `${(r.bulwarkShare * 100).toFixed(1)} %`).padStart(14),
        String(r.stalls).padStart(12),
        `${r.enemyShots}/${r.enemyHits}`.padStart(16),
        `${r.playerShots}/${r.playerHits}`.padStart(17),
      ].join(" | "),
    );
  }
  for (const r of table.rows) {
    lines.push(`${r.bot}: seeds stalled > ${ARENA_SIM.stallLimit} s: ${seedList(r.stalledSeeds)}; overlap > ${ARENA_SIM.overlapSlack} m: ${seedList(r.overlapSeeds)}; flank missed: ${seedList(r.flankMissed)}`);
  }
  return lines.join("\n");
}

export const ARENA_STAGE_SIM = Object.freeze({
  seconds: 300,
  seeds: 50,
  seedBase: 1,
  guardShare: 0.5,
  supplyReach: 0.5,
  supplyDetour: 30,
  huntPicks: Object.freeze(["ap-core", "bank-shot", "fast-traverse"]),
  escortReach: 12,
  circleCos: -0.5,
  flankRange: 4,
  aimTolerance: 4,
  convoyGuard: 3,
  holdSlack: 1,
  clearProbe: 3,
  clearAhead: 9,
  padSlack: 0.5,
  markClear: 1,
  dodge: 1,
  duck: 10,
});

export const OBJECTIVE_BOTS = Object.freeze(["escort", "breach", "hold", "push", "rescue", "intercept"]);
export const DUEL_BOTS = Object.freeze(["front"]);
export const STAGE_BOT = "stage";
export const DUEL_SIM = Object.freeze({ seeds: 50, seedBase: 1, seconds: 300, frontRange: 9, frontSlack: 1.5, bots: Object.freeze(["idle", "hunter", "front"]) });
export const CROWN_SIM = Object.freeze({ range: 7, lead: 0.6, gapSlack: 0.1, sweepMargin: 2.5, markMargin: 2.2, sternRange: 6.5 });
export const DUEL_EVENTS = Object.freeze(["boss-incoming", "duel-entrance-completed", "duel-phase-broken", "boss-phase-changed", "duel-finale-started", "boss-destroyed", "level-complete"]);

function duelTarget(state) {
  const duel = state.duel;
  if (!duel || duel.boss === null) return null;
  return state.enemies.find((t) => t.id === duel.boss && t.sp > 0) ?? null;
}

function frontAction(sim, navigator) {
  const { state, ctx } = sim;
  const p = state.player;
  const boss = duelTarget(state);
  if (!boss) return { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false };
  const goal = { at: [boss.x + boss.fx * DUEL_SIM.frontRange, boss.y + boss.fy * DUEL_SIM.frontRange], radius: DUEL_SIM.frontSlack };
  const move = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies], goal, state.time, state.step, null) ?? faceMove(p, boss.x - p.x, boss.y - p.y) ?? { x: 0, y: 0 };
  const { aim, aligned } = stageAim(p, boss);
  return { move, aim, assist: true, fire: aligned };
}

function createSupplyDetour() {
  let asked = null;
  let worth = false;
  return (sim) => {
    const drop = sim.state.upgrades.drop;
    if (drop === null || drop.phase !== "ground") return false;
    if (sim.state.intermission !== null) return true;
    if (sim.state.objective.waiting === true) return false;
    if (asked !== drop.id) {
      asked = drop.id;
      const { x, y } = sim.state.player;
      const path = findPath(sim.ctx.planner, [x, y], [drop.x, drop.y]);
      worth = path !== null && path.points.slice(1).reduce((sum, p, k) => sum + Math.hypot(p[0] - path.points[k][0], p[1] - path.points[k][1]), 0) <= ARENA_STAGE_SIM.supplyDetour;
    }
    return worth;
  };
}

function stageGoal(mode, sim) {
  const { state, ctx } = sim;
  const drop = state.upgrades.drop;
  if (drop && drop.phase === "ground") return { at: [drop.x, drop.y], radius: ARENA_STAGE_SIM.supplyReach };
  const p = state.player;
  if (mode === "defender") {
    const s = ctx.compiled.markers.start;
    const b = ctx.compiled.markers.beacon ?? s;
    const k = ARENA_STAGE_SIM.guardShare;
    return { at: [b[0] + (s[0] - b[0]) * k, b[1] + (s[1] - b[1]) * k], radius: ARENA_SIM.guardRadius };
  }
  if (OBJECTIVE_BOTS.includes(mode) && state.objective && state.intermission === null) {
    const o = state.objective;
    if (o.kind === "hold") {
      const zone = o.zones[o.index];
      if (zone) return { at: zone.at, radius: ARENA_STAGE_SIM.holdSlack };
    }
    if (o.kind === "breach") {
      const s = state.strongpoints.find((t) => t.sp > 0);
      if (s) return { at: [s.x - s.fx * ARENA_STAGE_SIM.flankRange, s.y - s.fy * ARENA_STAGE_SIM.flankRange], radius: ARENA_SIM.guardRadius };
    }
    if (o.kind === "escort" && state.convoy && state.convoy.sp > 0) return { at: convoyGuardPoint(o), radius: ARENA_SIM.guardRadius };
  }
  const marked = state.objective.kind === "hunt" && state.objective.target !== null ? state.enemies.find((t) => t.id === state.objective.target) : null;
  let near = marked ?? null;
  if (!near) {
    let best = Infinity;
    const grounded = state.enemies.some((t) => t.flies !== true);
    for (const t of state.enemies) {
      if (t.swarm === true || (grounded && t.flies === true)) continue;
      const d = Math.hypot(t.x - p.x, t.y - p.y);
      if (d < best) {
        best = d;
        near = t;
      }
    }
  }
  if (near && !ctx.visible(p, near)) {
    const spot = firingSpot(sim, p, near);
    if (spot !== null) return { at: spot, radius: ARENA_SIM.guardRadius };
  }
  return near ? { at: [near.x, near.y], radius: ARENA_SIM.huntRadius } : null;
}

function pickFor(mode, state) {
  if ((mode !== "defender" && mode !== STAGE_BOT && !OBJECTIVE_BOTS.includes(mode)) || !state.objective) return 0;
  const cards = state.upgrades.drop.cards.map((i) => CARDS[i].id);
  for (const id of ARENA_STAGE_SIM.huntPicks) {
    const k = cards.indexOf(id);
    if (k >= 0) return k;
  }
  return 0;
}

function armourZone(target, x, y) {
  const dx = x - target.x;
  const dy = y - target.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 1e-9) return "front";
  const c = (dx * target.fx + dy * target.fy) / d;
  const arc = UNITS[target.unit]?.frontArc ?? ARMOUR.frontArc;
  if (c >= Math.cos((arc * Math.PI) / 180)) return "front";
  if (-c >= Math.cos((ARMOUR.rearArc * Math.PI) / 180)) return "rear";
  return "side";
}

function stageAim(p, target) {
  const dx = target.x - p.x;
  const dy = target.y - p.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  const aim = { x: Math.round((dx / d) * DRIVE.axisMax), y: Math.round((dy / d) * DRIVE.axisMax) };
  const aligned = (p.tx * dx + p.ty * dy) / d >= Math.cos((ARENA_STAGE_SIM.aimTolerance * Math.PI) / 180);
  return { aim, aligned };
}

function flankGoal(p, marked) {
  const dx = p.x - marked.x;
  const dy = p.y - marked.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  const side = dx * -marked.fy + dy * marked.fx >= 0 ? 1 : -1;
  const c = ARENA_STAGE_SIM.circleCos;
  const sn = Math.sqrt(1 - c * c) * side;
  const r = ARENA_STAGE_SIM.flankRange;
  const ux = dx / d;
  const uy = dy / d;
  return [marked.x + (ux * c - uy * sn) * r, marked.y + (ux * sn + uy * c) * r];
}

function nearestShooter(sim, p) {
  let near = null;
  let best = FIRE.range;
  for (const t of sim.state.enemies) {
    if (!(t.sp > 0) || !sim.ctx.visible(p, t)) continue;
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d < best) {
      best = d;
      near = t;
    }
  }
  return near;
}

function wantsSupport(state) {
  const { supportCharges } = state.pickups;
  if (supportCharges === 0 || state.enemies.length < 3) return false;
  return state.loadout.support !== "turret" || supportCharges === PICKUP.supportChargeMax || turretsOf(state).length < turretCap(state);
}

function gunboatAction(sim, navigator, boat) {
  const { state, ctx } = sim;
  const p = state.player;
  let gun = null;
  let best = Infinity;
  ctx.compiled.props.forEach((q) => {
    if (q.kind !== "emplacement" || !q.crew || state.world.props[q.id].state !== "active") return;
    const d = Math.hypot(boat.x - q.at[0], boat.y - q.at[1]);
    if (d < best) {
      best = d;
      gun = q;
    }
  });
  const support = wantsSupport(state);
  if (!gun) return { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false, support };
  const pad = ctx.props.emplacements[gun.id].pad;
  let goal = { at: pad, radius: ARENA_STAGE_SIM.padSlack };
  const mark = boat.mark;
  if (mark) {
    const reach = OBJECTIVES.gunboat.blast + ARENA_STAGE_SIM.markClear;
    const dx = p.x - mark.x;
    const dy = p.y - mark.y;
    const d = Math.hypot(dx, dy);
    if (d < reach || Math.hypot(pad[0] - mark.x, pad[1] - mark.y) < reach) {
      const ux = d > 1e-6 ? dx / d : 1;
      const uy = d > 1e-6 ? dy / d : 0;
      goal = { at: [mark.x + ux * (reach + 0.5), mark.y + uy * (reach + 0.5)], radius: ARENA_SIM.guardRadius };
    }
  }
  const move = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies], goal, state.time, state.step, null) ?? { x: 0, y: 0 };
  const shooter = nearestShooter(sim, p);
  if (!shooter) return { move, aim: null, assist: false, fire: false, support };
  const { aim, aligned } = stageAim(p, shooter);
  return { move, aim, assist: true, fire: aligned, support };
}

function crownGoal(p, boss) {
  const c = boss.crown;
  const a = c.attack;
  const dx = p.x - boss.x;
  const dy = p.y - boss.y;
  const d = Math.hypot(dx, dy) || 1;
  const m = c.mark;
  const md = m ? Math.hypot(p.x - m.x, p.y - m.y) : Infinity;
  if (md < m?.radius + CROWN_SIM.markMargin) {
    const [ux, uy] = md > 0.3 ? [(p.x - m.x) / md, (p.y - m.y) / md] : [-dy / d, dx / d];
    const r = m.radius + CROWN_SIM.markMargin + 1;
    return [m.x + ux * r, m.y + uy * r];
  }
  if (a && a.kind === "sweep" && d < CROWN.sweep.range + CROWN_SIM.sweepMargin) {
    const r = CROWN.sweep.range + CROWN_SIM.sweepMargin + 1;
    return [boss.x + (dx / d) * r, boss.y + (dy / d) * r];
  }
  if (boss.gap !== undefined) {
    const k = CROWN.collar.turn * (Math.PI / 180) * CROWN_SIM.lead;
    const gx = boss.gap.x * Math.cos(k) - boss.gap.y * Math.sin(k);
    const gy = boss.gap.y * Math.cos(k) + boss.gap.x * Math.sin(k);
    return [boss.x + gx * CROWN_SIM.range, boss.y + gy * CROWN_SIM.range];
  }
  if (boss.weak.side === 0) return [boss.x - boss.fx * CROWN_SIM.sternRange, boss.y - boss.fy * CROWN_SIM.sternRange];
  return flankGoal(p, boss);
}

function crownOpen(p, boss) {
  if (boss.gap !== undefined) {
    const dx = p.x - boss.x;
    const dy = p.y - boss.y;
    const d = Math.hypot(dx, dy) || 1;
    return boss.gap.multiplier > 0 && (dx * boss.gap.x + dy * boss.gap.y) / d >= boss.gap.cos + CROWN_SIM.gapSlack;
  }
  const zone = armourZone(boss, p.x, p.y);
  return boss.weak.side === 0 ? zone === "rear" : zone !== "front";
}

const HIVE_SIM = Object.freeze({ sky: 13, crew: 12, behind: 4.6, weave: 1.1, duck: 8 });
export const TRAIN_SIM = Object.freeze({ ahead: 11, clear: 3.6, stand: 8, near: 4, weave: 1.4 });

function offRail(sim, train, x, y) {
  const rail = railOf(sim.ctx);
  const w = train.train;
  const sign = w.speed < 0 ? -1 : 1;
  for (let d = -TRAIN_SIM.near; d <= TRAIN_SIM.ahead; d += 1) {
    const [rx, ry] = trackAt(rail, w.route, w.s + d * sign);
    const dx = x - rx;
    const dy = y - ry;
    const gap = Math.hypot(dx, dy);
    if (gap >= TRAIN_SIM.clear) continue;
    return gap > 1e-6 ? [dx / gap, dy / gap] : [0, 1];
  }
  return null;
}

function trainHunt(sim, navigator, train) {
  const { state, ctx } = sim;
  const p = state.player;
  const rail = railOf(ctx);
  const w = train.train;
  const escape = offRail(sim, train, p.x, p.y);
  const seen = state.enemies.filter((t) => t.sp > 0 && ctx.visible(p, t));
  const rank = (t) => (t === train ? (w.route !== null ? -20 : 12) : 0) + Math.hypot(t.x - p.x, t.y - p.y);
  const target = seen.sort((a, b) => rank(a) - rank(b))[0] ?? null;
  const lever = w.route === null && w.levers !== null ? rail.spurs.map((spur, k) => ({ spur, state: w.levers[k] })).filter((q) => !q.state.thrown && q.state.lock <= 0 && q.state.armed !== false) : [];
  const thrown = w.levers?.some((l) => l.thrown) === true;
  const loot = (state.pickups.pickups ?? []).filter((q) => q.kind === "repair" || q.kind === "shield").sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0] ?? null;
  let goal = null;
  if (loot !== null && p.sp <= p.spMax / 2) goal = { at: [loot.x, loot.y], radius: 0.5 };
  else if (w.route !== null) goal = { at: [train.x, train.y], radius: TRAIN_SIM.stand };
  else if (!thrown && lever.length > 0) {
    const pick = lever.sort((a, b) => Math.hypot(a.spur.lever[0] - p.x, a.spur.lever[1] - p.y) - Math.hypot(b.spur.lever[0] - p.x, b.spur.lever[1] - p.y))[0];
    goal = { at: pick.spur.lever, radius: 1 };
  } else if (thrown) {
    const k = w.levers.findIndex((l) => l.thrown);
    const end = rail.spurs[k].track.line.at(-1);
    goal = { at: [end[0] * 0.5 + rail.spurs[k].lever[0] * 0.5, end[1] * 0.5 + rail.spurs[k].lever[1] * 0.5 + 2], radius: 2.5 };
  } else if (target === null) goal = { at: [train.x, train.y], radius: TRAIN_SIM.stand };
  const drive = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies], goal, state.time, state.step, null);
  const turn = Math.floor(state.time / TRAIN_SIM.weave) % 2 === 0 ? 1 : -1;
  const reach = target !== null ? Math.hypot(target.x - p.x, target.y - p.y) || 1 : 1;
  const weave = target !== null ? toMove((-(target.y - p.y) * turn) / reach, ((target.x - p.x) * turn) / reach) : null;
  const move = escape !== null ? { x: Math.round(escape[0] * 127), y: Math.round(escape[1] * 127) } : drive ?? weave ?? { x: 0, y: 0 };
  if (target === null) return { move, aim: null, assist: true, fire: false };
  const { aim, aligned } = stageAim(p, target);
  return { move, aim, assist: true, fire: aligned };
}

function hiveHunt(sim, navigator, hive) {
  const { state, ctx } = sim;
  const p = state.player;
  const h = hive.hive;
  const far = (t) => Math.hypot(t.x - p.x, t.y - p.y);
  const seen = state.enemies.filter((t) => t.sp > 0 && ctx.visible(p, t)).sort((a, b) => far(a) - far(b));
  const wasps = seen.filter((t) => t.swarm === true && far(t) <= HIVE_SIM.sky);
  const bare = h.open || (h.ashore && armourZone(hive, p.x, p.y) !== "front");
  const crew = seen.find((t) => t !== hive && t.swarm !== true && far(t) <= HIVE_SIM.crew) ?? null;
  const target = (h.open ? null : wasps[0]) ?? (bare && seen.includes(hive) ? hive : null) ?? crew ?? wasps[0] ?? null;
  const centres = lakeOf(ctx).landings.map(({ track }) => {
    const ring = track.line.slice(1, -1);
    return [ring.reduce((n, q) => n + q[0], 0) / ring.length, ring.reduce((n, q) => n + q[1], 0) / ring.length];
  });
  const loot = (state.pickups.pickups ?? []).filter((q) => q.kind === "repair" || q.kind === "shield").sort((a, b) => far(a) - far(b))[0] ?? null;
  let goal = null;
  if (loot !== null && p.sp <= p.spMax / 2) goal = { at: [loot.x, loot.y], radius: 0.5 };
  else if (h.ashore) goal = { at: [hive.x - hive.fx * HIVE_SIM.behind, hive.y - hive.fy * HIVE_SIM.behind], radius: 1 };
  else if (h.attack?.kind === "land") goal = { at: centres[h.attack.landing], radius: 1 };
  else goal = { at: [...centres].sort((a, b) => Math.hypot(a[0] - hive.x, a[1] - hive.y) - Math.hypot(b[0] - hive.x, b[1] - hive.y))[0], radius: 1.5 };
  const drive = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies.filter((t) => t.swarm !== true)], goal, state.time, state.step, null);
  const turn = Math.floor(state.time / HIVE_SIM.weave) % 2 === 0 ? 1 : -1;
  const l = far(hive) || 1;
  const diver = h.swarm.find((w) => (w.stage === "dive" || w.stage === "mark") && Math.hypot(w.x - p.x, w.y - p.y) <= HIVE_SIM.duck);
  const side = diver ? (p.vx * -diver.fy + p.vy * diver.fx >= 0 ? 1 : -1) : 0;
  const move = diver ? toMove(-diver.fy * side, diver.fx * side) : drive ?? toMove((-(hive.y - p.y) * turn) / l, ((hive.x - p.x) * turn) / l);
  const support = state.pickups.supportCharges > 0 && (h.open || state.enemies.length >= 3);
  if (target === null) return { move, aim: null, assist: true, fire: false, support };
  const { aim, aligned } = stageAim(p, target);
  return { move, aim, assist: true, fire: aligned, support };
}

function huntAction(sim, navigator) {
  const { state, ctx } = sim;
  const engine = state.duel ? duelTarget(state) : null;
  if (engine?.train) return trainHunt(sim, navigator, engine);
  if (engine?.hive) return hiveHunt(sim, navigator, engine);
  if (state.gunboat && state.gunboat.sp > 0) return gunboatAction(sim, navigator, state.gunboat);
  const p = state.player;
  const objective = state.objective;
  const marked = objective.target !== null ? state.enemies.find((t) => t.id === objective.target) : null;
  const tanks = [p, ...state.enemies];
  const bounces = (t) => ARMOUR.classes[t.armor]?.front === 0 && !(p.mods?.frontShift > 0);
  const front = (t) => bounces(t) && armourZone(t, p.x, p.y) === "front";
  let escort = null;
  let best = ARENA_STAGE_SIM.escortReach;
  for (const t of state.enemies) {
    if (t === marked || t.swarm === true || !ctx.visible(p, t)) continue;
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d < best) {
      best = d;
      escort = t;
    }
  }
  let goal = null;
  const crown = marked?.crown ? marked : null;
  if (crown) {
    goal = { at: crownGoal(p, crown), radius: ARENA_SIM.guardRadius };
  } else if (marked) {
    const at = flankGoal(p, marked);
    goal = { at, radius: ARENA_SIM.guardRadius };
  } else if (escort === null) {
    goal = stageGoal("hunter", sim);
  }
  const move = navigate(ctx.planner, ctx.world, navigator, p, tanks, goal, state.time, state.step, null) ?? { x: 0, y: 0 };
  const support = wantsSupport(state);
  const target = escort ?? (marked && ctx.visible(p, marked) ? marked : null);
  if (crown && target === crown) {
    const { aim, aligned } = stageAim(p, crown);
    return { move, aim, assist: true, fire: aligned && crownOpen(p, crown), support };
  }
  if (!target) return { move, aim: null, assist: false, fire: state.playerFc.target !== null && !(state.playerFc.target === marked && front(marked)), support };
  const { aim, aligned } = stageAim(p, target);
  return { move, aim, assist: true, fire: aligned && !front(target), support };
}

function pathPoint(objective, along) {
  const path = objective.path;
  const d = Math.max(0, Math.min(objective.total, along));
  let leg = 0;
  while (leg + 1 < objective.cum.length && objective.cum[leg + 1] < d) leg += 1;
  const seg = objective.cum[leg + 1] - objective.cum[leg];
  const t = seg > 0 ? (d - objective.cum[leg]) / seg : 0;
  const x = path[leg][0] + (path[leg + 1][0] - path[leg][0]) * t;
  const y = path[leg][1] + (path[leg + 1][1] - path[leg][1]) * t;
  return [x, y];
}

function convoyGuardPoint(objective) {
  return pathPoint(objective, objective.distance - ARENA_STAGE_SIM.convoyGuard);
}

function escortAction(sim, navigator) {
  const { state, ctx } = sim;
  const p = state.player;
  const convoy = state.convoy;
  const support = wantsSupport(state);
  if (!convoy || !(convoy.sp > 0)) return { move: { x: 0, y: 0 }, aim: null, assist: false, fire: state.playerFc.target !== null, support };
  let threat = null;
  let best = Infinity;
  const waiting = state.objective.waiting === true;
  for (const t of state.enemies) {
    if (!(t.sp > 0)) continue;
    const d = Math.hypot(t.x - convoy.x, t.y - convoy.y);
    const firing = canSee(ctx.planner, t, convoy);
    if (!ctx.visible(p, t) && !firing && d >= TANK.radius * 4) continue;
    if (d >= ARENA_STAGE_SIM.escortReach && !(waiting && firing)) continue;
    if (d < best) {
      best = d;
      threat = t;
    }
  }
  let goal = { at: threat ? flankGoal(p, threat) : convoyGuardPoint(state.objective), radius: ARENA_SIM.guardRadius };
  if (threat !== null && !ctx.visible(p, threat) && findPathAvoiding(ctx.planner, [p.x, p.y], goal.at, [], {}) === null) {
    const spot = firingSpot(sim, p, threat);
    if (spot !== null) goal = { at: spot, radius: ARENA_SIM.guardRadius };
  }
  const b = state.objective.blockedAt;
  const nav = ctx.planner.nav;
  const bi = b !== null ? navCellIndex(nav, b[0], b[1]) : -1;
  const bSafe = bi >= 0 && nav.blocked[bi] === 0 && nav.cost[bi] < Math.min(NAV_COST.molten, NAV_COST.danger);
  const nearB = b !== null && Math.hypot(p.x - b[0], p.y - b[1]) < ARENA_STAGE_SIM.clearProbe;
  const enemyB = b !== null && state.enemies.some((t) => t.sp > 0 && Math.hypot(t.x - b[0], t.y - b[1]) < 2 * TANK.radius + TANK.radius);
  const hidden = enemyB && !nearB && threat !== null && !ctx.visible(p, threat);
  const engaged = state.objective.waiting && b !== null && bSafe && !hidden && (nearB || enemyB || navigator.escortSide !== 0 || navigator.escortAhead === true);
  if (engaged) {
    const next = pathPoint(state.objective, state.objective.distance + ARENA_STAGE_SIM.clearProbe);
    const step = Math.hypot(next[0] - convoy.x, next[1] - convoy.y) || 1;
    const fx = (next[0] - convoy.x) / step;
    const fy = (next[1] - convoy.y) / step;
    const px = -fy;
    const py = fx;
    const s = ARENA_STAGE_SIM.convoyGuard;
    const ahead = (p.x - convoy.x) * fx + (p.y - convoy.y) * fy > 0 && (state.enemies.length === 0 || Math.hypot(p.x - b[0], p.y - b[1]) >= 2 * TANK.radius);
    const clearAt = pathPoint(state.objective, state.objective.distance + ARENA_STAGE_SIM.clearAhead);
    const ci = navCellIndex(ctx.planner.nav, clearAt[0], clearAt[1]);
    const clearSafe = Math.hypot(clearAt[0] - b[0], clearAt[1] - b[1]) >= 2 * ARENA_STAGE_SIM.clearProbe && ci >= 0 && ctx.planner.nav.blocked[ci] === 0 && ctx.planner.nav.cost[ci] < Math.min(NAV_COST.molten, NAV_COST.danger);
    if (ahead && clearSafe) {
      goal = { at: clearAt, radius: ARENA_SIM.guardRadius };
      navigator.escortAhead = true;
      navigator.escortSide = 0;
    } else {
      const spot = (side) => [convoy.x + px * side * s - fx, convoy.y + py * side * s - fy];
      const open = (at) => {
        const i = navCellIndex(ctx.planner.nav, at[0], at[1]);
        return i >= 0 && ctx.planner.nav.blocked[i] === 0;
      };
      if (navigator.escortSide && !open(spot(navigator.escortSide))) navigator.escortSide = 0;
      if (!navigator.escortSide) {
        const o1 = open(spot(1));
        const o2 = open(spot(-1));
        navigator.escortSide = o1 !== o2 ? (o1 ? 1 : -1) : (p.x - b[0]) * px + (p.y - b[1]) * py >= 0 ? 1 : -1;
      }
      goal = { at: spot(navigator.escortSide), radius: ARENA_SIM.guardRadius * 0.5 };
      navigator.escortAhead = false;
    }
  } else {
    navigator.escortSide = 0;
    navigator.escortAhead = false;
  }
  let move = navigate(ctx.planner, ctx.world, navigator, p, [p, convoy, ...state.enemies], goal, state.time, state.step, null);
  if (!move && engaged && nearB) {
    const d = Math.hypot(p.x - b[0], p.y - b[1]) || 1;
    move = { x: Math.round(((p.x - b[0]) / d) * DRIVE.axisMax), y: Math.round(((p.y - b[1]) / d) * DRIVE.axisMax) };
  }
  return { move: move ?? { x: 0, y: 0 }, aim: null, assist: false, fire: state.playerFc.target !== null, support };
}

function firingSpot(sim, p, threat) {
  const { ctx } = sim;
  const planner = ctx.planner;
  const nav = planner.nav;
  const ft = tierAt(ctx.world, threat.x, threat.y);
  const cand = [];
  for (const r of [6, 9, 12, 16, 20]) {
    for (let k = 0; k < 12; k += 1) {
      const a = (Math.PI * 2 * k) / 12;
      const x = threat.x + Math.cos(a) * r;
      const y = threat.y + Math.sin(a) * r;
      const i = navCellIndex(nav, x, y);
      if (i < 0 || nav.blocked[i] !== 0) continue;
      if (!lineOfSight(planner, x, y, tierAt(ctx.world, x, y), threat.x, threat.y, ft)) continue;
      cand.push([Math.hypot(x - p.x, y - p.y), x, y]);
    }
  }
  cand.sort((a, b) => a[0] - b[0]);
  for (const [, x, y] of cand.slice(0, 8)) {
    if (findPathAvoiding(planner, [p.x, p.y], [x, y], [], {}) !== null) return [x, y];
  }
  return null;
}

function screenedBy(p, t, cover) {
  const dx = t.x - p.x;
  const dy = t.y - p.y;
  const l2 = dx * dx + dy * dy || 1;
  for (const c of cover) {
    if (!(c.sp > 0)) continue;
    const k = Math.max(0, Math.min(1, ((c.x - p.x) * dx + (c.y - p.y) * dy) / l2));
    if (Math.hypot(p.x + dx * k - c.x, p.y + dy * k - c.y) < TANK.radius * 1.5) return c;
  }
  return null;
}

function interceptAction(sim, navigator) {
  const { state } = sim;
  const trucks = state.enemies.filter((t) => state.objective.trucks.includes(t.id));
  if (trucks.length > 0) return breachAction(sim, navigator, trucks);
  return holdAction(sim, navigator, { at: state.objective.path[Math.floor(state.objective.path.length / 2)], radius: OBJECTIVES.hold.radius });
}

function breachAction(sim, navigator, marks = sim.state.strongpoints) {
  const { state, ctx } = sim;
  const p = state.player;
  let s = null;
  let best = Infinity;
  for (const t of marks) {
    if (!(t.sp > 0) || t.faction !== "enemy" || t.invincible === Infinity) continue;
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d < best) {
      best = d;
      s = t;
    }
  }
  if (!s) return { move: { x: 0, y: 0 }, aim: null, assist: false, fire: state.playerFc.target !== null, support: wantsSupport(state) };
  let threat = null;
  let near = FIRE.range;
  for (const t of state.enemies) {
    if (!(t.sp > 0) || !ctx.visible(p, t)) continue;
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d < near) {
      near = d;
      threat = t;
    }
  }
  const screen = threat ? screenedBy(p, threat, state.strongpoints) : null;
  const r = ARENA_STAGE_SIM.flankRange;
  const tanks = [p, ...state.enemies, ...state.strongpoints];
  const ahead = (p.x - s.x) * s.fx + (p.y - s.y) * s.fy > 0;
  const rear = [s.x - s.fx * r, s.y - s.fy * r];
  let goal = { at: screen ? flankGoal(p, screen) : ahead ? flankGoal(p, s) : rear, radius: ARENA_SIM.guardRadius };
  let move = navigate(ctx.planner, ctx.world, navigator, p, tanks, goal, state.time, state.step, null);
  if (!move) {
    goal = { at: ahead ? rear : flankGoal(p, s), radius: ARENA_SIM.guardRadius };
    move = navigate(ctx.planner, ctx.world, navigator, p, tanks, goal, state.time, state.step, null);
  }
  const mark = threat ?? s;
  const bounces = ARMOUR.classes[mark.armor]?.front === 0 && !(p.mods?.frontShift > 0);
  const front = bounces && armourZone(mark, p.x, p.y) === "front";
  const { aim, aligned } = stageAim(p, mark);
  return {
    move: move ?? { x: 0, y: 0 },
    aim,
    assist: true,
    fire: (aligned && !front) || state.playerFc.target !== null,
    support: wantsSupport(state),
  };
}

function pushAction(sim, navigator) {
  const { state } = sim;
  const p = state.player;
  if (p.sp < p.spMax * 0.45) navigator.mending = true;
  else if (p.sp >= p.spMax * 0.9) navigator.mending = false;
  if (navigator.mending === true) {
    const [at] = repairSpots(state, "own").sort((a, b) => Math.hypot(a[0] - p.x, a[1] - p.y) - Math.hypot(b[0] - p.x, b[1] - p.y));
    if (at) return holdAction(sim, navigator, { at, radius: LANES.repair.radius * 0.6 });
  }
  const open = state.strongpoints.filter((s) => s.base === "foe" && s.sp > 0 && s.invincible !== Infinity);
  const led = open.filter((s) => state.allies.filter((t) => Math.hypot(t.x - s.x, t.y - s.y) <= ARENA_STAGE_SIM.escortReach).length >= 2);
  if (led.length > 0) return breachAction(sim, navigator, led);
  const posts = state.objective.lanes.filter((_, k) => state.lanes.outposts[k].owner !== "own").map((l) => ({ at: l.outpost, radius: LANES.outpost.radius }));
  posts.sort((a, b) => Math.hypot(a.at[0] - p.x, a.at[1] - p.y) - Math.hypot(b.at[0] - p.x, b.at[1] - p.y));
  if (posts.length > 0) return holdAction(sim, navigator, posts[0]);
  const front = open.map((s) => state.objective.lanes[Math.max(0, state.lanes.barracks.foe.indexOf(s.id))].outpost);
  return holdAction(sim, navigator, { at: front[0] ?? state.objective.lanes[0].outpost, radius: LANES.outpost.radius });
}

function holdAction(sim, navigator, zone = sim.state.objective.zones?.[sim.state.objective.index]) {
  const { state, ctx } = sim;
  const p = state.player;
  if (!zone) return huntAction(sim, navigator);
  const move = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies], { at: zone.at, radius: ARENA_STAGE_SIM.holdSlack }, state.time, state.step, null);
  let mark = null;
  let best = Infinity;
  for (const t of state.enemies) {
    if (!(t.sp > 0)) continue;
    const d = Math.hypot(t.x - zone.at[0], t.y - zone.at[1]);
    if (d <= zone.radius + ARENA_STAGE_SIM.holdSlack && d < best && ctx.visible(p, t)) {
      best = d;
      mark = t;
    }
  }
  if (!mark) {
    for (const t of state.enemies) {
      if (!(t.sp > 0) || !ctx.visible(p, t)) continue;
      const d = Math.hypot(t.x - p.x, t.y - p.y);
      if (d < best) {
        best = d;
        mark = t;
      }
    }
  }
  if (!mark) return { move: move ?? { x: 0, y: 0 }, aim: null, assist: false, fire: state.playerFc.target !== null, support: wantsSupport(state) };
  const { aim, aligned } = stageAim(p, mark);
  return { move: move ?? { x: 0, y: 0 }, aim, assist: true, fire: aligned, support: wantsSupport(state) };
}

function faceThreat(sim) {
  const { state, ctx } = sim;
  const p = state.player;
  let near = null;
  let best = Infinity;
  for (const t of state.enemies) {
    if (!ctx.visible(p, t)) continue;
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d < best) {
      best = d;
      near = t;
    }
  }
  return near ? faceMove(p, near.x - p.x, near.y - p.y) : null;
}

function stageMode(state) {
  const kind = state.objective?.kind;
  return OBJECTIVE_BOTS.includes(kind) ? kind : "hunter";
}

function shellMark(state) {
  const p = state.player;
  const marks = state.enemies.filter((t) => t.attack?.kind === "mortar" && t.attack.stage === "aim").map((t) => ({ at: t.attack.aim, blast: SPECIALS.mortar.blast }));
  const field = state.field?.live?.mark;
  if (field) marks.push({ at: field, blast: field.radius });
  for (const { at, blast } of marks) {
    const dx = p.x - at.x;
    const dy = p.y - at.y;
    const d = Math.hypot(dx, dy);
    if (d < blast + TANK.radius + ARENA_STAGE_SIM.dodge) return d > 1e-6 ? { at, blast, ux: dx / d, uy: dy / d } : { at, blast, ux: p.fx, uy: p.fy };
  }
  return null;
}

function dodgeShells(sim, navigator, action) {
  const { state, ctx } = sim;
  const mark = state.alive ? shellMark(state) : null;
  if (!mark) return action;
  const p = state.player;
  const out = mark.blast + TANK.radius + 2 * ARENA_STAGE_SIM.dodge;
  const goal = { at: [mark.at.x + mark.ux * out, mark.at.y + mark.uy * out], radius: ARENA_STAGE_SIM.padSlack };
  const move = navigate(ctx.planner, ctx.world, navigator, p, [p, ...state.enemies], goal, state.time, state.step, null) ?? { x: Math.round(mark.ux * DRIVE.axisMax), y: Math.round(mark.uy * DRIVE.axisMax) };
  return { ...action, move };
}

function dodgeTrains(sim, navigator, action) {
  const { state, ctx } = sim;
  const goal = state.alive ? railEscape(ctx.planner, state.player, PROPS.freight.alert) : null;
  const move = goal && navigate(ctx.planner, ctx.world, navigator, state.player, [state.player, ...state.enemies], goal, state.time, state.step, null);
  return move ? { ...action, move } : action;
}

function dodgeWasps(sim, action) {
  const { flights, player: p, alive } = sim.state;
  if (!flights || !alive) return action;
  const diver = flights.flatMap((f) => f.wasps).find((w) => (w.stage === "dive" || w.stage === "mark") && Math.hypot(w.x - p.x, w.y - p.y) <= ARENA_STAGE_SIM.duck);
  if (!diver) return action;
  const side = p.vx * -diver.fy + p.vy * diver.fx >= 0 ? 1 : -1;
  return { ...action, move: toMove(-diver.fy * side, diver.fx * side) };
}

export function createStageBot(bot) {
  if (bot !== STAGE_BOT && bot !== "unarmed" && !ARENA_BOTS.includes(bot) && !OBJECTIVE_BOTS.includes(bot) && !DUEL_BOTS.includes(bot)) throw new Error(`unknown arena bot ${bot}`);
  const navigator = createNavigator();
  const detour = createSupplyDetour();
  return (sim) => {
    if (bot === STAGE_BOT) return dodgeTrains(sim, navigator, dodgeShells(sim, navigator, dodgeWasps(sim, act(sim, stageMode(sim.state)))));
    return act(sim, bot);
  };
  function act(sim, mode) {
    const { state, ctx } = sim;
    if (state.upgrades.drop?.phase === "offer") return { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false, pick: pickFor(bot === STAGE_BOT ? bot : mode, state) };
    if (mode === "unarmed") {
      state.playerFc.reload = Infinity;
      for (const drone of state.drones) drone.reload = Infinity;
    }
    if (mode === "idle" || mode === "unarmed" || !state.alive) return { move: { x: 0, y: 0 }, aim: null, assist: false, fire: false };
    if (mode === "front") return frontAction(sim, navigator);
    if ((mode === "defender" || mode === "hunter" || OBJECTIVE_BOTS.includes(mode)) && state.objective.kind === "hunt" && state.intermission === null && (state.upgrades.drop?.phase ?? "none") !== "ground") return huntAction(sim, navigator);
    if (OBJECTIVE_BOTS.includes(mode) && state.objective.kind === mode && !detour(sim)) {
      if (mode === "escort") return escortAction(sim, navigator);
      if (mode === "breach") return breachAction(sim, navigator);
      if (mode === "push") return pushAction(sim, navigator);
      if (mode === "rescue") return holdAction(sim, navigator, state.objective.captives.find((c) => !c.freed) ?? null);
      if (mode === "intercept") return interceptAction(sim, navigator);
      return holdAction(sim, navigator);
    }
    const tanks = state.enemies.length > 0 ? [state.player, ...state.enemies] : [state.player];
    let move = navigate(ctx.planner, ctx.world, navigator, state.player, tanks, stageGoal(mode, sim), state.time, state.step, null);
    if (!move && mode === "defender") move = faceThreat(sim);
    return { move: move ?? { x: 0, y: 0 }, aim: null, assist: false, fire: state.playerFc.target !== null, support: wantsSupport(state) };
  }
}

export function runArenaStage(options = {}) {
  const stage = options.stage ?? PROVING_STAGE;
  const seed = options.seed ?? ARENA_STAGE_SIM.seedBase;
  const mode = options.bot ?? "idle";
  const limit = Math.round((options.seconds ?? ARENA_STAGE_SIM.seconds) / STEP.dt);
  const sim = createArenaSlice(stage, { seed, phase: options.phase ?? 0, difficulty: options.difficulty });
  if (options.invinciblePlayer === true) {
    sim.state.player.invincible = Infinity;
    sim.state.player.invincibleSource = null;
  }
  const bot = createStageBot(mode);
  const sweep = options.sweep === true ? createStageSweep(sim) : null;
  const actions = options.record ? [] : null;
  const log = options.medals === true ? [...sim.events] : null;
  const m = {
    seed,
    bot: mode,
    outcome: "timeout",
    cause: null,
    time: 0,
    score: 0,
    livesLost: 0,
    stars: 0,
    phase: 0,
    beaconSp: null,
    spawned: 0,
    blocked: 0,
    maxActive: 0,
    overCap: 0,
    refillMax: 0,
    refillPending: 0,
    threats: 0,
    beaconHits: 0,
    unwarnedHits: 0,
    picks: [],
    duel: [],
    steps: 0,
  };
  const warnings = [];
  let emptyAt = null;
  for (let k = 0; k < limit && sim.state.outcome === null; k += 1) {
    const action = bot(sim);
    actions?.push(action);
    const events = stepArenaSlice(sim, action);
    log?.push(...events);
    const { state } = sim;
    for (const e of events) {
      if (e.type === "enemy-spawned") m.spawned += 1;
      else if (e.type === "enemy-spawn-blocked") m.blocked += 1;
      else if (e.type === "beacon-threatened") {
        m.threats += 1;
        warnings.push(e);
      } else if (e.type === "tank-hit" && state.beacon && e.target === state.beacon.id && e.damage > 0) {
        m.beaconHits += 1;
        if (!hitWarned(e, warnings)) m.unwarnedHits += 1;
      } else if (e.type === "upgrade-picked") m.picks.push(e.card);
      else if (state.duel && DUEL_EVENTS.includes(e.type)) m.duel.push({ type: e.type, at: e.at });
    }
    const active = state.enemies.length;
    if (active > m.maxActive) m.maxActive = active;
    if (state.intermission === null && active > state.director.cap) m.overCap += 1;
    const waiting = active === 0 && state.director.queue.length > 0 && state.intermission === null;
    if (waiting && emptyAt === null) emptyAt = state.step;
    if (!waiting && emptyAt !== null) {
      m.refillMax = Math.max(m.refillMax, state.step - emptyAt);
      emptyAt = null;
    }
    if (sweep) sweep.step(sim, events);
    m.steps += 1;
  }
  const { state } = sim;
  if (state.outcome !== null) {
    m.outcome = state.outcome;
    m.cause = state.cause;
  }
  m.time = state.time;
  m.score = state.score;
  m.livesLost = state.livesLost;
  m.stars = state.result?.stars ?? 0;
  m.phase = state.phase;
  m.beaconSp = state.beacon ? state.beacon.sp : null;
  m.refillPending = emptyAt === null ? 0 : state.step - emptyAt;
  m.hash = arenaHash(sim);
  if (actions) m.actions = actions;
  if (log) m.medals = evaluateMedals(log, state, stage.medals ?? []).filter((x) => x.earned).map((x) => x.id);
  if (sweep) m.sweep = sweep.done();
  return m;
}

function createStageSweep(sim) {
  const outline = sim.ctx.compiled.outline;
  const r2 = 2 * TANK.radius;
  const stall = new Map();
  const glints = new Set();
  const w = { maxStall: 0, stallId: null, outside: 0, maxOverlap: 0, overlapSteps: 0, tokenMax: 0, tokenOver: 0, specialOver: 0, glintOver: 0, enemyShots: 0, stalls: 0, cap: sim.state.squad.cap };
  return {
    step(s, events) {
      const { state } = s;
      const step = state.step - 1;
      const time = step * STEP.dt;
      for (const e of events) {
        if (e.type === "barrel-glint") glints.add(`${e.owner}:${step}`);
        else if (e.type === "enemy-stalled") w.stalls += 1;
        else if (e.type === "shot-fired" && e.source === "enemy" && typeof e.owner === "number" && e.special === undefined) {
          w.enemyShots += 1;
          if (!glints.has(`${e.owner}:${step - GLINT_STEPS}`)) w.glintOver += 1;
        }
      }
      const tanks = state.alive ? [state.player, ...state.enemies] : state.enemies;
      let overlap = 0;
      for (let i = 0; i < tanks.length; i += 1) {
        const a = tanks[i];
        if (!pointInPolygon(outline, a.x, a.y)) w.outside += 1;
        for (let j = i + 1; j < tanks.length; j += 1) {
          const o = r2 - Math.hypot(tanks[j].x - a.x, tanks[j].y - a.y);
          if (o > overlap) overlap = o;
        }
      }
      if (overlap > w.maxOverlap) w.maxOverlap = overlap;
      if (overlap > ARENA_SIM.overlapSlack) w.overlapSteps += 1;
      w.tokenMax = Math.max(w.tokenMax, state.squad.tokens.size);
      if (state.squad.tokens.size > state.squad.cap) w.tokenOver += 1;
      if (state.enemies.filter((t) => t.attack?.stage === "aim").length > 1) w.specialOver += 1;
      const ids = new Set();
      for (const b of state.brains) {
        const tank = state.enemies.find((t) => t.id === b.id);
        if (!tank) continue;
        ids.add(b.id);
        let t = stall.get(b.id);
        if (!t) {
          t = { ax: tank.x, ay: tank.y, at: time };
          stall.set(b.id, t);
        }
        const moved = Math.hypot(tank.x - t.ax, tank.y - t.ay) >= STALL.progress;
        if (!b.navigator.wants || moved || tank.frozen === true) {
          t.ax = tank.x;
          t.ay = tank.y;
          t.at = time;
        } else if (time - t.at > w.maxStall) {
          w.maxStall = time - t.at;
          w.stallId = b.id;
        }
      }
      const boss = state.duel && state.duel.boss !== null ? state.enemies.find((t) => t.id === state.duel.boss) : null;
      if (boss) {
        ids.add(boss.id);
        let t = stall.get(boss.id);
        if (!t) {
          t = { ax: boss.x, ay: boss.y, at: time };
          stall.set(boss.id, t);
        }
        if (!state.duel.navigator.wants || Math.hypot(boss.x - t.ax, boss.y - t.ay) >= STALL.progress) {
          t.ax = boss.x;
          t.ay = boss.y;
          t.at = time;
        } else if (time - t.at > w.maxStall) {
          w.maxStall = time - t.at;
          w.stallId = boss.id;
        }
      }
      for (const id of stall.keys()) if (!ids.has(id)) stall.delete(id);
    },
    done: () => w,
  };
}

export function runArenaStageSweep(options = {}) {
  const seeds = options.seeds ?? ARENA_SIM.seeds;
  const base = options.seedBase ?? ARENA_SIM.seedBase;
  const bots = options.bots ?? ARENA_BOTS;
  const seconds = options.seconds ?? ARENA_SIM.seconds;
  const rows = [];
  for (const bot of bots) {
    const runs = [];
    for (let k = 0; k < seeds; k += 1) runs.push(runArenaStage({ ...options, bot, seed: base + k, seconds, sweep: true, invinciblePlayer: true }));
    const sw = runs.map((r) => r.sweep);
    const worst = runs.reduce((a, r) => (r.sweep.maxStall > a.sweep.maxStall ? r : a), runs[0]);
    rows.push({
      bot,
      seeds: runs.length,
      maxStall: worst.sweep.maxStall,
      worstSeed: worst.seed,
      stalledSeeds: runs.filter((r) => r.sweep.maxStall > ARENA_SIM.stallLimit).map((r) => r.seed),
      outside: sw.reduce((a, x) => a + x.outside, 0),
      maxOverlap: Math.max(...sw.map((x) => x.maxOverlap)),
      overlapSeeds: runs.filter((r) => r.sweep.overlapSteps > 0).map((r) => r.seed),
      tokenMax: Math.max(...sw.map((x) => x.tokenMax)),
      cap: sw[0].cap,
      tokenOver: sw.reduce((a, x) => a + x.tokenOver, 0),
      specialOver: sw.reduce((a, x) => a + x.specialOver, 0),
      glintOver: sw.reduce((a, x) => a + x.glintOver, 0),
      enemyShots: sw.reduce((a, x) => a + x.enemyShots, 0),
      stalls: sw.reduce((a, x) => a + x.stalls, 0),
      spawned: runs.reduce((a, r) => a + r.spawned, 0),
      overCap: runs.reduce((a, r) => a + r.overCap, 0),
      refillMax: Math.max(...runs.map((r) => Math.max(r.refillMax, r.refillPending))),
    });
  }
  return { stage: options.stage?.id ?? PROVING_STAGE.id, seeds, seconds, rows };
}

export function formatArenaStageSweep(table) {
  const lines = [`director sweep: ${table.stage}, ${table.seeds} seeds × ${table.seconds} s per bot, enemies from the director, player invincible`];
  lines.push("bot       | max stall s (seed) | >4 s | exits | max overlap m | tokens max/cap over | specials over | glint over | enemy shots | stall events | spawned | over cap | refill steps");
  for (const r of table.rows) {
    lines.push(
      [
        r.bot.padEnd(9),
        `${r.maxStall.toFixed(2)} (${r.worstSeed})`.padEnd(18),
        String(r.stalledSeeds.length).padStart(4),
        String(r.outside).padStart(5),
        r.maxOverlap.toFixed(3).padStart(13),
        `${r.tokenMax}/${r.cap} ${r.tokenOver}`.padStart(19),
        String(r.specialOver).padStart(13),
        String(r.glintOver).padStart(10),
        String(r.enemyShots).padStart(11),
        String(r.stalls).padStart(12),
        String(r.spawned).padStart(7),
        String(r.overCap).padStart(8),
        String(r.refillMax).padStart(12),
      ].join(" | "),
    );
  }
  for (const r of table.rows) lines.push(`${r.bot}: seeds stalled > ${ARENA_SIM.stallLimit} s: ${seedList(r.stalledSeeds)}; overlap > ${ARENA_SIM.overlapSlack} m: ${seedList(r.overlapSeeds)}`);
  return lines.join("\n");
}

export function bossPhaseOf(stage) {
  return stage.phases.findIndex((p) => p.objective.kind === "hunt" && typeof p.objective.boss === "string");
}

export function duelOrder(stage, phase = bossPhaseOf(stage)) {
  const breaks = Math.max(0, DUEL_SPECS[stage.phases[phase].objective.boss].phases.length - 1);
  const order = ["boss-incoming", "duel-entrance-completed"];
  for (let k = 0; k < breaks; k += 1) order.push("duel-phase-broken", "boss-phase-changed");
  order.push("duel-finale-started", "boss-destroyed");
  if (phase === stage.phases.length - 1) order.push("level-complete");
  return order;
}

function duelOrderKept(log, order) {
  const types = log.map((e) => e.type);
  if (types.length > order.length) return false;
  for (let k = 0; k < types.length; k += 1) if (types[k] !== order[k]) return false;
  const finale = log.find((e) => e.type === "duel-finale-started");
  const down = log.find((e) => e.type === "boss-destroyed");
  if (finale && down && Math.abs(down.at - finale.at - DUEL.finale) > 2 * STEP.dt) return false;
  return true;
}

export function runDuelTable(options = {}) {
  const stage = options.stage;
  const phase = bossPhaseOf(stage);
  if (phase < 0) throw new Error(`${stage.id} has no boss duel`);
  const seeds = options.seeds ?? DUEL_SIM.seeds;
  const base = options.seedBase ?? DUEL_SIM.seedBase;
  const seconds = options.seconds ?? DUEL_SIM.seconds;
  const order = duelOrder(stage, phase);
  const rows = [];
  for (const bot of options.bots ?? DUEL_SIM.bots) {
    const runs = [];
    for (let k = 0; k < seeds; k += 1) runs.push(runArenaStage({ stage, bot, seed: base + k, seconds, phase }));
    const wins = runs.filter((r) => r.outcome === "level-complete");
    const losses = {};
    for (const r of runs) if (r.outcome !== "level-complete") losses[r.cause ?? r.outcome] = (losses[r.cause ?? r.outcome] ?? 0) + 1;
    rows.push({
      bot,
      seeds: runs.length,
      wins: wins.length,
      losses,
      medianClear: wins.length ? median(wins.map((r) => r.time)) : null,
      medianLivesLost: median(runs.map((r) => r.livesLost)),
      broken: runs.filter((r) => r.duel.some((e) => e.type === "duel-phase-broken")).length,
      orderBroken: runs.filter((r) => !duelOrderKept(r.duel, order)).map((r) => r.seed),
      hashes: runs.map((r) => r.hash),
    });
  }
  return { stage: stage.id, phase, seeds, seconds, order, rows };
}

export function formatDuelTable(table) {
  const lines = [`duel table: ${table.stage} from phase ${table.phase + 1}, ${table.seeds} seeds per bot, ${table.seconds} s limit`];
  lines.push("bot       | won   | losses                      | median clear s | lives lost | phase broken | event order broken");
  for (const r of table.rows) {
    const losses = Object.keys(r.losses).sort().map((k) => `${k} ${r.losses[k]}`).join(", ") || "none";
    lines.push([r.bot.padEnd(9), `${r.wins}/${r.seeds}`.padEnd(5), losses.padEnd(27), fmt(r.medianClear, 1).padStart(14), fmt(r.medianLivesLost).padStart(10), String(r.broken).padStart(12), seedList(r.orderBroken).padStart(18)].join(" | "));
  }
  lines.push(`event order: ${table.order.join(" → ")}`);
  lines.push(`run digest: ${arenaTableDigest(table)}`);
  return lines.join("\n");
}

export function runArenaSeedSet(options = {}) {
  const stage = options.stage ?? PROVING_STAGE;
  const seeds = options.seeds ?? ARENA_STAGE_SIM.seeds;
  const base = options.seedBase ?? ARENA_STAGE_SIM.seedBase;
  const bots = options.bots ?? ARENA_BOTS;
  const rows = [];
  for (const bot of bots) {
    const runs = [];
    for (let k = 0; k < seeds; k += 1) runs.push(runArenaStage({ ...options, stage, bot, seed: base + k }));
    rows.push(summarizeArenaStage(bot, runs));
  }
  return { stage: stage.id, seeds, seconds: options.seconds ?? ARENA_STAGE_SIM.seconds, rows };
}

export function summarizeArenaStage(bot, runs) {
  const count = (f) => runs.filter(f).length;
  const sum = (f) => runs.reduce((a, r) => a + f(r), 0);
  const wins = runs.filter((r) => r.outcome === "level-complete");
  const causes = {};
  for (const r of runs) if (r.outcome !== "level-complete") causes[r.cause ?? r.outcome] = (causes[r.cause ?? r.outcome] ?? 0) + 1;
  return {
    bot,
    seeds: runs.length,
    wins: wins.length,
    losses: causes,
    medianClear: wins.length ? median(wins.map((r) => r.time)) : null,
    medianTime: median(runs.map((r) => r.time)),
    medianScore: median(runs.map((r) => r.score)),
    medianLivesLost: median(runs.map((r) => r.livesLost)),
    stars: [1, 2, 3].map((s) => count((r) => r.stars === s)),
    reachedHunt: count((r) => r.phase >= 1),
    medianBeacon: median(runs.filter((r) => r.beaconSp !== null).map((r) => r.beaconSp)),
    maxActive: Math.max(...runs.map((r) => r.maxActive)),
    overCap: sum((r) => r.overCap),
    refillMax: Math.max(...runs.map((r) => Math.max(r.refillMax, r.refillPending))),
    spawned: sum((r) => r.spawned),
    blocked: sum((r) => r.blocked),
    beaconHits: sum((r) => r.beaconHits),
    unwarnedHits: sum((r) => r.unwarnedHits),
    hashes: runs.map((r) => r.hash),
  };
}

export function formatArenaStageTable(table) {
  const lines = [`arena bot table: ${table.stage}, ${table.seeds} seeds per bot, ${table.seconds} s limit`];
  lines.push("bot       | won   | losses                      | median clear s | median s | median score | lives lost | stars 1/2/3 | reached hunt | beacon SP | max active | over cap | refill steps | spawned/blocked | beacon hits (unwarned)");
  for (const r of table.rows) {
    const losses = Object.keys(r.losses).sort().map((k) => `${k} ${r.losses[k]}`).join(", ") || "none";
    lines.push(
      [
        r.bot.padEnd(9),
        `${r.wins}/${r.seeds}`.padEnd(5),
        losses.padEnd(27),
        fmt(r.medianClear, 1).padStart(14),
        fmt(r.medianTime, 1).padStart(8),
        fmt(r.medianScore).padStart(12),
        fmt(r.medianLivesLost).padStart(10),
        r.stars.join("/").padStart(11),
        String(r.reachedHunt).padStart(12),
        fmt(r.medianBeacon).padStart(9),
        String(r.maxActive).padStart(10),
        String(r.overCap).padStart(8),
        String(r.refillMax).padStart(12),
        `${r.spawned}/${r.blocked}`.padStart(15),
        `${r.beaconHits} (${r.unwarnedHits})`.padStart(22),
      ].join(" | "),
    );
  }
  const digest = arenaTableDigest(table);
  lines.push(`run digest: ${digest}`);
  return lines.join("\n");
}

export function arenaTableDigest(table) {
  let a = 0x811c9dc5;
  for (const r of table.rows) {
    for (const h of r.hashes) {
      for (let i = 0; i < h.length; i += 1) a = Math.imul(a ^ h.charCodeAt(i), 0x01000193) >>> 0;
    }
  }
  return a.toString(16).padStart(8, "0");
}

export const CAMPAIGN_SIM = Object.freeze({
  seeds: 50,
  seedBase: 1,
  seconds: 600,
  parQuantile: 0.75,
  parStep: 5,
  parShare: 0.5,
  bands: Object.freeze([
    Object.freeze({ from: 1, to: 1, clear: Object.freeze([0.94, 1]), lives: 1 }),
    Object.freeze({ from: 2, to: 3, clear: Object.freeze([0.76, 0.96]), lives: 2 }),
    Object.freeze({ from: 4, to: 6, clear: Object.freeze([0.66, 0.9]), lives: 2 }),
    Object.freeze({ from: 7, to: 9, clear: Object.freeze([0.56, 0.86]), lives: 2 }),
    Object.freeze({ from: 10, to: 10, clear: Object.freeze([0.46, 0.8]), lives: 2 }),
  ]),
  duels: Object.freeze({ train: 0.9, hive: 0.7, warden: 0.9, marshal: 0.8, crown: 0.6 }),
  duelFront: 0.1,
});

function quantile(values, q) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
}

export function campaignBand(level) {
  return CAMPAIGN_SIM.bands.find((b) => level >= b.from && level <= b.to) ?? null;
}

export function suggestedPar(p75) {
  const step = CAMPAIGN_SIM.parStep;
  return p75 === null ? null : Math.ceil(p75 / step) * step;
}

export function runCampaignTable(options = {}) {
  const seeds = options.seeds ?? CAMPAIGN_SIM.seeds;
  const base = options.seedBase ?? CAMPAIGN_SIM.seedBase;
  const seconds = options.seconds ?? CAMPAIGN_SIM.seconds;
  const rows = [];
  for (const entry of options.registry) {
    const stage = entry.stage;
    const runs = [];
    const idle = [];
    for (let k = 0; k < seeds; k += 1) {
      runs.push(runArenaStage({ stage, bot: STAGE_BOT, seed: base + k, seconds, medals: true }));
      idle.push(runArenaStage({ stage, bot: "idle", seed: base + k, seconds }));
    }
    const wins = runs.filter((r) => r.outcome === "level-complete");
    const clears = wins.map((r) => r.time);
    const losses = {};
    for (const r of runs) if (r.outcome !== "level-complete") losses[r.cause ?? r.outcome] = (losses[r.cause ?? r.outcome] ?? 0) + 1;
    const medals = (stage.medals ?? []).map((md) => ({ id: md.id, earned: runs.filter((r) => r.medals.includes(md.id)).length }));
    const band = campaignBand(stage.level);
    const share = wins.length / runs.length;
    const medianClear = median(clears);
    const p75 = quantile(clears, CAMPAIGN_SIM.parQuantile);
    const medianLives = median(runs.map((r) => r.livesLost));
    const suggested = suggestedPar(p75);
    const duel = bossPhaseOf(stage) >= 0 ? runDuelTable({ stage, seeds, seedBase: base }) : null;
    const boss = duel ? stage.phases[duel.phase].objective.boss : null;
    const duelRow = (bot) => duel.rows.find((r) => r.bot === bot);
    rows.push({
      number: entry.number,
      stage: stage.id,
      seeds: runs.length,
      wins: wins.length,
      losses,
      medianClear,
      p75,
      medianLives,
      medianScore: median(runs.map((r) => r.score)),
      stars: [1, 2, 3].map((n) => runs.filter((r) => r.stars === n).length),
      medals,
      idleWins: idle.filter((r) => r.outcome === "level-complete").length,
      par: stage.par,
      suggested,
      band,
      inBand: band !== null && share >= band.clear[0] - 1e-9 && share <= band.clear[1] + 1e-9 && medianLives <= band.lives,
      halfPar: medianClear !== null && medianClear >= CAMPAIGN_SIM.parShare * stage.par,
      duel: duel && { boss, hunter: duelRow("hunter").wins, front: duelRow("front").wins, idle: duelRow("idle").wins, seeds: duel.seeds, medianClear: duelRow("hunter").medianClear, medianLives: duelRow("hunter").medianLivesLost, inBand: duelRow("hunter").wins >= CAMPAIGN_SIM.duels[boss] * duel.seeds - 1e-9 && duelRow("front").wins <= CAMPAIGN_SIM.duelFront * duel.seeds + 1e-9 && duelRow("idle").wins === 0 },
      hashes: [...runs.map((r) => r.hash), ...idle.map((r) => r.hash), ...(duel ? duel.rows.flatMap((r) => r.hashes) : [])],
    });
  }
  return { seeds, seedBase: base, seconds, rows };
}

export function formatCampaignTable(table) {
  const lines = [`campaign table: stage bot and idle bot, ${table.seeds} seeds per stage from seed ${table.seedBase}, ${table.seconds} s limit; par from the ${CAMPAIGN_SIM.parQuantile * 100}th-percentile clear in ${CAMPAIGN_SIM.parStep} s steps`];
  lines.push("stage | won   | band        | lives (≤) | losses                     | median clear s | p75 s | par | suggested | ≥ ½ par | idle won | stars 1/2/3 | medals");
  for (const r of table.rows) {
    const losses = Object.keys(r.losses).sort().map((k) => `${k} ${r.losses[k]}`).join(", ") || "none";
    const band = r.band ? `${Math.round(r.band.clear[0] * r.seeds)}–${Math.round(r.band.clear[1] * r.seeds)}` : "—";
    lines.push(
      [
        String(r.number).padStart(5),
        `${r.wins}/${r.seeds}`.padEnd(5),
        `${band} ${r.inBand ? "ok" : "OUT"}`.padEnd(11),
        `${fmt(r.medianLives)} (${r.band?.lives ?? "—"})`.padStart(9),
        losses.padEnd(26),
        fmt(r.medianClear, 1).padStart(14),
        fmt(r.p75, 1).padStart(5),
        String(r.par).padStart(3),
        String(r.suggested ?? "—").padStart(9),
        (r.halfPar ? "ok" : "NO").padStart(7),
        `${r.idleWins}/${r.seeds}`.padStart(8),
        r.stars.join("/").padStart(11),
        r.medals.map((m) => `${m.id} ${m.earned}`).join(", "),
      ].join(" | "),
    );
  }
  for (const r of table.rows) {
    if (!r.duel) continue;
    const d = r.duel;
    lines.push(`duel ${r.number} ${d.boss}: hunter ${d.hunter}/${d.seeds} (≥ ${Math.round(CAMPAIGN_SIM.duels[d.boss] * d.seeds)}), median clear ${fmt(d.medianClear, 1)} s, lives lost ${fmt(d.medianLives)}; front ${d.front}/${d.seeds} (≤ ${Math.round(CAMPAIGN_SIM.duelFront * d.seeds)}); idle ${d.idle}/${d.seeds}; ${d.inBand ? "ok" : "OUT"}`);
  }
  lines.push(`run digest: ${arenaTableDigest(table)}`);
  return lines.join("\n");
}
