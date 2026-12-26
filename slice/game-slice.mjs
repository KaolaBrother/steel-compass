import { arenaRevision, compileArena, navCellCentre, navCellIndex } from "./arena/compile.mjs";
import { canSee } from "./ai/perception.mjs";
import { createDirector, phaseMarks, phaseSpent, progressPaced, squadRoom, startPhase, stepDirector } from "./ai/director.mjs";
import { createBrain, createSquad, fireSquad, releaseToken, roleOf, rolesOf, thinkSquad, twinsApart, twinsTogether } from "./ai/roles.mjs";
import { aceBonus, aceTrait, crownAce, stepAces } from "./aces.mjs";
import { armTank, createShellState, fireShell, splash, stepShells } from "./ballistics.mjs";
import { concealedAt, findPath } from "./nav.mjs";
import { createTank, spinAt, stepTanks, tierAt, updateTier } from "./kinematics.mjs";
import { createBigGun, equipLoadout, playerBigGun, firePlayerGun, normalizeLoadout, startSupport, stepBigGun, stepPlayerGun, stepSupports } from "./loadout.mjs";
import { createArenaMissileContext, createMissileState, finishMissile, stepArenaMissiles, stepMissileEffects } from "./missiles.mjs";
import { droneWeapon, levelsOf, normalizeLevels, upgraded } from "./arsenal.mjs";
import { createDrones, stepDrones, strikeLasers } from "./drone.mjs";
import { createDuel } from "./duel.mjs";
import { bossKind } from "./bosses.mjs";
import { enterCopter, flyCopters } from "./copters.mjs";
import { flyFlights, strikeFlights } from "./wasps.mjs";
import { beaconsOf, createBeacon, createConvoy, createGunboat, createObjective, createStrongpoint, huntEscaping, markTarget, objectiveSpan, stepGunboat, stepObjective } from "./objectives.mjs";
import { absorbBeaconHit, createPickupState, firePickupShell, grantSupportCharge, spawnPickup, stepPickupEffects, stepPickups } from "./pickups.mjs";
import { disbandLanes, dismissTroop, laneFront, musterTroop, startLanes, stepLanes } from "./lanes.mjs";
import { pinTurrets, turretsOf } from "./turrets.mjs";
import { companionStaysOut, dismissCompanion, flyCompanion, startCompanion, stepCompanion } from "./companions.mjs";
import { manStrongpoint, startWaves, stepWaves } from "./waves.mjs";
import { fireTroops, thinkTroops, troopDamage } from "./ai/troops.mjs";
import { startIntercept, startRescue, stepIntercept, stepRescue } from "./missions.mjs";
import { startSpecialAttack, stepSpecialAttacks } from "./special-attacks.mjs";
import { applyRank, normalizeRank } from "./service.mjs";
import { burstRams, stepSpecialists } from "./specialists.mjs";
import { STAKES, createTally, drawSupportCharge, enemyScore, recordKill, settleStage } from "./stakes.mjs";
import { createField, spillGifts, stepField } from "./field-events.mjs";
import { createFireControl, shootsUp, stepFireControl, threatAhead } from "./fire-control.mjs";
import { ACES, BIG_GUN, COMPANIONS, DIRECTOR, DRIVE, DUEL, GHOST, GUNS, LOADOUT, NAV_COST, PICKUP, ROLES, SIM, STAGE, TANK, TRAIN, UNITS, UPGRADES, VETERANS, difficultyKey, difficultyPace } from "./tuning.mjs";
import { applyBuild, cardLevel, countCards, createUpgradeState, createUpgrades, killSupply, normalizeBuild, oweSupply, settleSupply, stepCards, stepUpgrades } from "./upgrades.mjs";
import { raisedArmour } from "./ballistics.mjs";
import { createWorldProps, createWorldPropsState, lightBridge, onActiveDeck, stepWorldProps } from "./world-props.mjs";

const EPS = 1e-9;
const SECOND_BEACON = -3;
const compiledArenas = new WeakMap();

export function compiledArena(spec) {
  let arena = compiledArenas.get(spec);
  if (!arena) {
    arena = compileArena(spec);
    compiledArenas.set(spec, arena);
  }
  return arena;
}

export function stageRevision(stage) {
  return arenaRevision({ arena: compiledArena(stage.arena).revision, id: stage.id, level: stage.level, par: stage.par ?? null, phases: stage.phases, ...(stage.allies ? { allies: stage.allies } : {}) });
}

function mix(seed, salt) {
  return (Math.imul((seed >>> 0) ^ salt, 0x9e3779b1) >>> 0) || salt;
}

function escortPaths(stage, compiled) {
  const paths = [];
  for (const phase of stage.phases ?? []) {
    const objective = phase.objective;
    if (objective?.kind !== "escort") continue;
    const path = objective.path ?? compiled.markers.convoy;
    if (Array.isArray(path) && path.length >= 2) paths.push(path);
  }
  return paths;
}

function markRoadLanes(nav, paths) {
  const band = 2 * TANK.radius + 1 + nav.cell;
  const band2 = band * band;
  for (let i = 0; i < nav.columns * nav.rows; i += 1) {
    if (nav.lane[i] !== 0) continue;
    const [x, y] = navCellCentre(nav, i);
    for (const path of paths) {
      for (let k = 0; k + 1 < path.length; k += 1) {
        const [ax, ay] = path[k];
        const [bx, by] = path[k + 1];
        const ex = bx - ax;
        const ey = by - ay;
        const l2 = ex * ex + ey * ey;
        let t = l2 === 0 ? 0 : ((x - ax) * ex + (y - ay) * ey) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = ax + ex * t - x;
        const dy = ay + ey * t - y;
        if (dx * dx + dy * dy <= band2) {
          nav.lane[i] = 2;
          k = path.length;
          break;
        }
      }
      if (nav.lane[i] !== 0) break;
    }
  }
}

export function createArenaContext(stage) {
  const compiled = compiledArena(stage.arena);
  const props = createWorldProps(compiled);
  const roads = escortPaths(stage, compiled);
  if (roads.length > 0) markRoadLanes(props.planner.nav, roads);
  const box = { state: null };
  const random = () => {
    const state = box.state;
    let t = (state.rng + 0x6d2b79f5) >>> 0;
    state.rng = t;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    stage,
    compiled,
    props,
    arena: props.arena,
    planner: props.planner,
    world: props.world,
    ballistics: props.ballistics,
    missiles: createArenaMissileContext(props.arena, props.world),
    upgrades: createUpgrades({ compiled, ballistics: props.ballistics, isActive: props.isActive }),
    isActive: props.isActive,
    pads: props.emplacements.flatMap((em, id) => (em && compiled.props[id].crew ? [em.pad] : [])),
    visible: (a, b) => canSee(props.planner, a, b) || ((a?.ghost === true || b?.ghost === true) && a?.hidden !== true && b?.hidden !== true),
    random,
    bind: (state) => {
      box.state = state;
    },
  };
}

function supplyPlan(stage, carried) {
  const gaps = stage.phases.length - 1;
  const supplies = carried < UPGRADES.steady.from ? UPGRADES.supplies : UPGRADES.steady.supplies;
  const kills = UPGRADES.kills.slice(0, Math.max(0, supplies - gaps));
  return { drops: gaps + kills.length, kills };
}

function cardKit({ stage, state }) {
  const { support, companion } = state.loadout;
  const friends = companion !== undefined || support === "turret" || stage.allies !== undefined || stage.phases.some((p) => p.objective.kind === "push");
  return { support, companion, friends };
}

export function moraleOf(state) {
  const level = cardLevel(state.upgrades.picked, "morale");
  if (level === 0 || !state.alive) return null;
  return { x: state.player.x, y: state.player.y, reach: UPGRADES.morale.reach, reload: UPGRADES.morale.reload[level - 1] };
}

export function createArenaSlice(stage, { seed = 1, lives = null, score = 0, loadout = null, phase = 0, difficulty = null, levels = null, build = null, rank = 1 } = {}) {
  const key = difficulty === null ? null : difficultyKey(difficulty);
  const pace = difficultyPace(key);
  const startLives = lives ?? Math.min(STAKES.maxLives, STAKES.startLives + (pace?.lives ?? 0));
  const state = { rng: seed >>> 0 };
  const ctx = createArenaContext(stage);
  ctx.bind(state);
  const { compiled, world } = ctx;
  const [sx, sy] = compiled.markers.start;
  const heading = compiled.markers.beacon ? [compiled.markers.beacon[0] - sx, compiled.markers.beacon[1] - sy] : [0, 1];
  const kit = normalizeLoadout(loadout);
  if (kit.companion !== undefined && companionStaysOut(stage, kit.companion)) delete kit.companion;
  const lv = normalizeLevels(levels);
  const { drone, ...plain } = kit;
  const player = equipLoadout(armTank(createTank(world, { id: 0, faction: "player", hull: kit.hull, x: sx, y: sy, fx: heading[0], fy: heading[1] }), "player"), kit);
  player.invincible = STAGE.spawnInvincible;
  player.invincibleSource = "spawn";
  const needsBeacon = stage.phases.some((p) => p.objective.kind === "defend");
  const beacon = needsBeacon ? createBeacon(world, compiled.markers.beacon) : null;
  Object.assign(state, {
    seed: seed >>> 0,
    step: 0,
    time: 0,
    outcome: null,
    cause: null,
    score,
    livesLost: 0,
    tally: createTally(),
    player,
    alive: true,
    respawnAt: null,
    spawnHeading: [player.fx, player.fy],
    playerFc: createFireControl(),
    bigGun: null,
    drones: createDrones(droneWeapon(drone, lv.drone).count),
    supportWas: false,
    loadout: drone === LOADOUT.start.drone ? plain : kit,
    ...(upgraded(lv) ? { levels: lv } : {}),
    strike: null,
    air: null,
    lobs: [],
    charge: null,
    enemies: [],
    brains: [],
    nextId: 1,
    beacon,
    ...(beacon && compiled.markers.secondBeacon ? { secondBeacon: createBeacon(world, compiled.markers.secondBeacon, { id: SECOND_BEACON }) } : {}),
    convoy: null,
    strongpoints: [],
    gunboat: null,
    duel: null,
    twins: null,
    squad: null,
    shells: createShellState(),
    world: createWorldPropsState(ctx.props, { seed: mix(seed, 0x51ed270b) }),
    missiles: createMissileState(),
    pickups: createPickupState({ lives: startLives }),
    upgrades: createUpgradeState(ctx.upgrades, { seed: mix(seed, 0x2c1b3c6d), support: kit.support, ...supplyPlan(stage, normalizeBuild(build).length) }),
    phase: 0,
    objective: null,
    intermission: null,
    director: createDirector(),
    result: null,
    mutators: stage.mutators ?? null,
    rain: stage.mutators?.ironRain ? { mark: null, next: stage.mutators.ironRain.first } : null,
  });
  if (key) state.difficulty = key;
  const field = createField(stage.events, mix(seed, 0x6a09e667));
  if (field !== null) state.field = field;
  const service = normalizeRank(rank);
  if (service > 1) {
    state.rank = service;
    applyRank(player, service);
  }
  const carried = normalizeBuild(build);
  if (carried.length > 0) state.build = carried;
  if (carriedCards(state) > 0) player.tough = 1 / (1 + VETERANS.bite * carriedCards(state));
  if (carried.length > 0 || service > 1) applyBuild(state.upgrades, player, carried, cardKit({ stage, state }));
  state.bigGun = createBigGun(playerBigGun(state).max);
  state.squad = createSquad(ctx.arena, ctx.planner, { level: stage.level ?? 1, intel: player, target: beacon, difficulty: pace ? key : null });
  if (key === "normal" && stage.aces > 0) state.director.reinforce = true;
  if (carriedCards(state) > 0) state.squad.cap += Math.floor(carriedCards(state) / VETERANS.gun);
  const events = [];
  const start = Number.isInteger(phase) && phase > 0 && phase < stage.phases.length ? phase : 0;
  beginPhase({ stage, ctx, state }, start, events);
  if (kit.companion !== undefined) startCompanion({ stage, ctx, state }, kit.companion, events);
  return { stage, ctx, state, events };
}

function beginPhase(sim, index, events) {
  const { stage, ctx, state } = sim;
  const spec = stage.phases[index];
  state.phase = index;
  if (state.lanes) disbandLanes(state, ctx.compiled.markers.start);
  state.objective = createObjective(ctx.compiled, spec.objective.kind === "hunt" ? { ...spec.objective, marks: Math.max(1, phaseMarks(spec)) } : spec.objective);
  state.intermission = null;
  state.convoy = null;
  state.strongpoints = [];
  state.gunboat = null;
  state.duel = spec.objective.kind === "hunt" && spec.objective.boss ? createDuel(stage.arena, ctx.compiled, spec.objective.boss) : null;
  startPhase(state.director, stage, index, state.time);
  state.squad.hunting = spec.objective.kind === "hunt";
  if (spec.objective.kind === "defend" && state.beacon) {
    state.squad.objective = [state.beacon.x, state.beacon.y];
    state.squad.target = state.beacon;
  } else if (spec.objective.kind === "escort") {
    state.convoy = createConvoy(ctx.world, state.objective.path, { id: state.nextId, sp: state.objective.convoySp });
    state.nextId += 1;
    state.squad.objective = [state.convoy.x, state.convoy.y];
    state.squad.target = state.convoy;
  } else if (spec.objective.kind === "breach") {
    state.strongpoints = state.objective.points.map((pt) => {
      const s = createStrongpoint(ctx.world, pt, { id: state.nextId });
      state.nextId += 1;
      if (pt.gun) manStrongpoint(state, s, pt.gun);
      return harden(state, s);
    });
    state.squad.objective = state.strongpoints.length > 0 ? [state.strongpoints[0].x, state.strongpoints[0].y] : null;
    state.squad.target = null;
  } else if (spec.objective.kind === "push") {
    startLanes(sim, (tank) => harden(state, tank, VETERANS.base));
  } else if (spec.objective.kind === "rescue") {
    startRescue(sim, events, (entry, at) => spawnUnit(sim, entry, at, events));
  } else if (spec.objective.kind === "intercept") {
    startIntercept(sim);
  } else if (spec.objective.kind === "hold") {
    const zone = state.objective.zones[0];
    state.squad.objective = [zone.at[0], zone.at[1]];
    state.squad.target = null;
  } else {
    state.squad.target = null;
    if (spec.objective.gunboat) {
      const gunners = ctx.compiled.props.filter((q) => q.kind === "emplacement" && q.crew).map((q) => `prop:${q.id}`);
      state.gunboat = createGunboat(ctx.world, spec.objective.gunboat, { id: state.nextId, gunners });
      state.nextId += 1;
      markTarget(state.objective, state.gunboat, state.time);
    }
  }
  startWaves(sim);
  events.push({ type: "phase-changed", at: state.time, phase: index, phases: stage.phases.length, objective: spec.objective.kind });
  for (const ally of stage.allies ?? []) if ((ally.phase ?? 0) === index) musterTroop(sim, { side: "own", unit: ally.unit, at: ally.at, facing: ally.facing ?? state.spawnHeading, sp: ally.sp ?? null, order: ally.order, speed: ally.speed ?? null }, events);
}

function stepIronRain(sim, events) {
  const { ctx, state } = sim;
  const rain = state.rain;
  if (rain === null) return;
  const spec = state.mutators.ironRain;
  const at = state.time;
  if (rain.mark !== null) {
    if (at + EPS < rain.mark.until) return;
    const m = rain.mark;
    rain.mark = null;
    const hits = splash(ctx.ballistics, liveTanks(state), m.x, m.y, spec.blast, spec.damage, events, { at, source: "iron-rain" });
    events.push({ type: "iron-rain-shell", at, x: m.x, y: m.y, radius: spec.blast, hits });
    rain.next = at + spec.interval;
    return;
  }
  if (!state.alive || state.intermission !== null || at + EPS < rain.next) return;
  const p = state.player;
  const angle = ctx.random() * Math.PI * 2;
  const dist = ctx.random() * spec.reach;
  const x = p.x + Math.cos(angle) * dist;
  const y = p.y + Math.sin(angle) * dist;
  rain.mark = { x, y, until: at + spec.warn, radius: spec.blast };
  events.push({ type: "iron-rain-mark", at, x, y, until: rain.mark.until, radius: spec.blast });
}

function liveTanks(state) {
  const tanks = state.alive ? [state.player, ...state.enemies] : [...state.enemies];
  if (state.convoy) tanks.push(state.convoy);
  for (const s of state.strongpoints) tanks.push(s);
  if (state.gunboat) tanks.push(state.gunboat);
  if (state.allies) for (const t of state.allies) tanks.push(t);
  return tanks;
}

function squadSize(state) {
  return state.troops ? state.enemies.filter((t) => t.troop !== true).length : state.enemies.length;
}

function placeEnemy(sim, entry) {
  const { ctx, state } = sim;
  const nav = ctx.planner.nav;
  const gates = entry.gates.map((name) => ctx.compiled.markers.gates.find((g) => g.name === name).at);
  const tanks = liveTanks(state);
  const start = entry.gate ? entry.gates.indexOf(entry.gate) : Math.floor(ctx.random() * gates.length);
  const each = Math.ceil(DIRECTOR.spawnTries / gates.length);
  for (let tries = 0; tries < DIRECTOR.spawnTries; tries += 1) {
    const [gx, gy] = gates[(start + Math.floor(tries / each)) % gates.length];
    const x = gx + (ctx.random() * 2 - 1) * DIRECTOR.spawnSpread;
    const y = gy + (ctx.random() * 2 - 1) * DIRECTOR.spawnSpread;
    const i = navCellIndex(nav, x, y);
    if (i < 0 || nav.blocked[i] !== 0) continue;
    if (tanks.some((t) => (t.x - x) * (t.x - x) + (t.y - y) * (t.y - y) < DIRECTOR.spawnGap * DIRECTOR.spawnGap)) continue;
    return [x, y];
  }
  return null;
}

function carriedCards(state) {
  const [free, most] = VETERANS.cards;
  return Math.min(state.build?.length ?? 0, most) - free;
}

function harden(state, tank, share = 1) {
  const extra = carriedCards(state);
  if (extra > 0) tank.tough = 1 + VETERANS.tough * share * extra;
  return tank;
}

function spawnEnemy(sim, entry, [x, y], events) {
  const { stage, ctx, state } = sim;
  const goal = state.beacon && state.objective.kind === "defend" ? state.squad.target : state.player;
  const id = state.nextId;
  state.nextId += 1;
  const tank = armTank(createTank(ctx.world, { id, faction: "enemy", hull: UNITS[entry.unit].hull, x, y, fx: goal.x - x, fy: goal.y - y }), entry.unit);
  if (state.mutators?.elite) tank.armor = raisedArmour(tank.armor, 1);
  if (entry.sp > 0) {
    tank.sp = entry.mark && state.director.reinforce ? entry.sp * ACES.standardSp : entry.sp;
    tank.spMax = tank.sp;
  }
  harden(state, tank);
  if (entry.carrier) tank.carrier = entry.carrier;
  const pace = difficultyPace(state.difficulty);
  if (pace) tank.pace = { speed: pace.speed, turret: pace.turret };
  const ace = aceTrait(state, stage.aces, entry, id);
  if (ace !== null) crownAce(tank, ace, state.seed, state.director.reinforce);
  if (entry.mark) tank.marked = true;
  if (entry.escort) tank.escort = true;
  if (entry.relief && state.duel.encounter === "train") tank.relief = true;
  const flier = UNITS[entry.unit].flies === true;
  const role = flier ? null : entry.role ?? roleOf(entry.unit, Math.floor(ctx.random() * rolesOf(entry.unit).length));
  if (role === "ghost") {
    tank.ghost = true;
    tank.hidden = concealedAt(ctx.arena, tank.x, tank.y) !== null;
  }
  state.enemies.push(tank);
  if (flier) enterCopter(tank, ctx.random);
  else state.brains.push(createBrain(tank, role, ctx.random));
  if (entry.mark) markTarget(state.objective, tank, state.time);
  events.push({
    type: "enemy-spawned",
    at: state.time,
    enemy: id,
    unit: entry.unit,
    variant: entry.unit,
    role,
    x,
    y,
    heading: { x: tank.fx, y: tank.fy },
    carrier: tank.carrier ?? null,
    ace,
    marked: entry.mark === true,
    escort: entry.escort === true,
    phase: state.phase,
  });
  return tank;
}

function spawnUnit(sim, entry, place, events) {
  return spawnEnemy(sim, { role: null, gates: [], mark: false, carrier: null, escort: false, ...entry }, place, events);
}

function duelBoss(state) {
  const duel = state.duel;
  if (!duel || duel.boss === null) return null;
  return state.enemies.find((t) => t.id === duel.boss) ?? null;
}

function bossSpot(state, duel) {
  const [gx, gy] = duel.gate;
  const dx = duel.floor[0] - gx;
  const dy = duel.floor[1] - gy;
  const length = Math.sqrt(dx * dx + dy * dy);
  const tanks = liveTanks(state);
  for (let along = 0; along <= length; along += TANK.radius) {
    const x = gx + (dx / length) * along;
    const y = gy + (dy / length) * along;
    if (!tanks.some((t) => (t.x - x) * (t.x - x) + (t.y - y) * (t.y - y) < DIRECTOR.spawnGap * DIRECTOR.spawnGap)) return [x, y];
  }
  return null;
}

function stepDuelArrival(sim, events) {
  const { ctx, state } = sim;
  const duel = state.duel;
  const at = state.time;
  if (duel.stage === "waiting") {
    if (state.intermission !== null) return;
    duel.t += SIM.dt;
    if (state.enemies.some((t) => t.swarm !== true) && duel.t < DUEL.wait - EPS) return;
    duel.stage = "incoming";
    duel.t = 0;
    events.push({ type: "boss-incoming", at, encounter: duel.encounter, x: duel.gate[0], y: duel.gate[1], duration: DUEL.incoming });
    return;
  }
  if (duel.stage !== "incoming") return;
  duel.t += SIM.dt;
  if (duel.t < DUEL.incoming - EPS) return;
  const spot = bossSpot(state, duel);
  if (spot === null) return;
  const id = state.nextId;
  state.nextId += 1;
  const boss = bossKind(duel.encounter).create(ctx.world, spot, { id, heading: [duel.floor[0] - spot[0], duel.floor[1] - spot[1]] });
  const pace = difficultyPace(state.difficulty);
  if (pace) boss.pace = { speed: pace.speed, turret: pace.turret, glint: pace.glint, reload: pace.reload };
  state.enemies.push(harden(state, boss));
  duel.boss = id;
  duel.stage = "entrance";
  duel.t = 0;
  setEscorts(duel, 0);
  markTarget(state.objective, boss, at);
  events.push({ type: "enemy-spawned", at, enemy: id, unit: duel.encounter, variant: "boss", role: null, x: boss.x, y: boss.y, heading: { x: boss.fx, y: boss.fy }, carrier: null, marked: true, escort: false, phase: state.phase });
}

function clearEnemyShells(state) {
  const shells = state.shells.shells;
  let kept = 0;
  for (const shell of shells) if (shell.faction !== "enemy") shells[kept++] = shell;
  const cleared = shells.length - kept;
  shells.length = kept;
  return cleared;
}

function clearEnemyMissiles(state, events, at) {
  const gone = state.missiles.missiles.filter((m) => m.source?.faction === "enemy");
  for (const m of gone) {
    finishMissile(state.missiles, m, "cleared");
    events.push({ type: "missile-expired", at, id: m.id, x: m.x, y: m.y, altitude: m.altitude, cause: "cleared" });
  }
  return gone.length;
}

function setEscorts(duel, phase) {
  duel.escorts = (bossKind(duel.encounter).spec.escorts[phase] ?? []).map((u) => ({ unit: u.unit, role: u.role ?? null }));
}

function stepEscorts(sim, events) {
  const { stage, state } = sim;
  const { duel, director, enemies, time } = state;
  const gate = stage.arena.boss.gate;
  let room = Infinity;
  if (director.reinforce) {
    const { cap, every, units } = DUEL.relief;
    const coach = duel.encounter === "train" && enemies.some((t) => t.unit === "troop-car");
    const active = enemies.filter((t) => coach ? t.relief : t.escort && !t.car && !t.flies).length;
    room = cap - active - (coach ? TRAIN.drop.most : 0);
    if (room <= 0) return;
    if (time >= (duel.reliefAt ?? 0) && room > duel.escorts.length) {
      for (const unit of units.slice(0, room - duel.escorts.length)) duel.escorts.push({ unit, role: "hunter", relief: true });
      duel.reliefAt = time + every;
    }
  }
  const left = [];
  for (const slot of duel.escorts) {
    const gates = slot.relief ? sim.ctx.compiled.markers.gates.map((g) => g.name) : [gate];
    const entry = { unit: slot.unit, role: slot.role, gates, mark: false, carrier: null, escort: true, relief: slot.relief, sp: slot.relief ? 2 : null };
    const place = room > 0 && placeEnemy(sim, entry);
    if (place) {
      spawnEnemy(sim, entry, place, events);
      room -= 1;
    } else left.push(slot);
  }
  state.duel.escorts = left;
}

function troopShell(state, shooter) {
  const target = state.troops.find((troop) => troop.id === shooter.id)?.aim.target;
  const flak = target?.flies === true ? COMPANIONS.crew[shooter.companion]?.flak ?? 1 : 1;
  return { damage: troopDamage(shooter) * flak, from: shooter.air, high: shootsUp(shooter) && target?.air > 0 };
}

function withdraw(state, tank, at) {
  if (tank.troop === true) {
    dismissTroop(state, tank, state.enemies);
    return;
  }
  state.enemies.splice(state.enemies.indexOf(tank), 1);
  const b = state.brains.findIndex((x) => x.id === tank.id);
  if (b >= 0) state.brains.splice(b, 1);
  releaseToken(state.squad, tank.id, at);
  state.squad.flankers.delete(tank.id);
}

function haul(sim, gate, exit, events) {
  const entry = { unit: "hauler", role: "hauler", gates: [gate], mark: false, carrier: null, escort: false };
  const place = placeEnemy(sim, entry);
  if (place === null) return null;
  const tank = spawnEnemy(sim, entry, place, events);
  sim.state.brains.find((b) => b.id === tank.id).exit = [...exit];
  return tank;
}

function removeEscorts(sim, events) {
  const { state } = sim;
  const at = state.time;
  for (const tank of state.enemies.filter((t) => t.escort === true)) {
    withdraw(state, tank, at);
    events.push({ type: "duel-escort-removed", at, enemy: tank.id, variant: tank.unit, x: tank.x, y: tank.y });
  }
  state.duel.escorts = [];
}

function settleDuel(sim, events) {
  const { state } = sim;
  const duel = state.duel;
  const boss = duelBoss(state);
  if (!boss) return;
  const at = state.time;
  const kind = bossKind(duel.encounter);
  if (duel.stage === "entrance") {
    duel.t += SIM.dt;
    const reach = duel.floor[2] * DUEL.entranceReach;
    if (Math.hypot(boss.x - duel.floor[0], boss.y - duel.floor[1]) <= reach + EPS || duel.t >= DUEL.entrance - EPS) {
      duel.stage = "fight";
      duel.t = 0;
      boss.invincible = 0;
      events.push({ type: "duel-entrance-completed", at, enemy: boss.id, x: boss.x, y: boss.y });
    }
    return;
  }
  if (duel.stage === "break") {
    duel.t += SIM.dt;
    if (duel.t < DUEL.phaseCue - EPS) return;
    duel.phase += 1;
    kind.phase(boss, duel);
    duel.stage = "fight";
    duel.t = 0;
    boss.invincible = 0;
    events.push({ type: "boss-phase-changed", at, enemy: boss.id, encounter: duel.encounter, phase: duel.phase });
    setEscorts(duel, duel.phase);
  } else if (duel.stage === "finale") {
    duel.t += SIM.dt;
    if (duel.t < DUEL.finale - EPS) return;
    duel.stage = "done";
    boss.sp = 0;
    events.push({ type: "tank-destroyed", at, x: boss.x, y: boss.y, target: boss.id, faction: boss.faction, source: "player", owner: state.player.id, by: null });
    events.push({ type: "boss-destroyed", at, enemy: boss.id, encounter: duel.encounter, x: boss.x, y: boss.y, cause: kind.cause(boss) });
    return;
  }
  if (duel.stage !== "fight") return;
  if (duel.escorts.length > 0 || (state.director.reinforce && at >= (duel.reliefAt ?? 0))) stepEscorts(sim, events);
  const last = duel.phase >= duel.phases - 1;
  if (!last && kind.broken(boss, duel)) {
    kind.interrupt(boss, events, at, "phase-break");
    duel.stage = "break";
    duel.t = 0;
    boss.invincible = Infinity;
    const shellsCleared = clearEnemyShells(state);
    const missilesCleared = clearEnemyMissiles(state, events, at);
    events.push({ type: "duel-phase-broken", at, enemy: boss.id, encounter: duel.encounter, phase: duel.phase + 1, x: boss.x, y: boss.y, duration: DUEL.phaseCue, shellsCleared, missilesCleared });
  } else if (last && kind.down(boss, duel)) {
    kind.interrupt(boss, events, at, "finale");
    duel.stage = "finale";
    duel.t = 0;
    boss.sp = 0;
    boss.invincible = Infinity;
    const shellsCleared = clearEnemyShells(state);
    const missilesCleared = clearEnemyMissiles(state, events, at);
    removeEscorts(sim, events);
    events.push({ type: "duel-finale-started", at, enemy: boss.id, encounter: duel.encounter, x: boss.x, y: boss.y, duration: DUEL.finale, shellsCleared, missilesCleared });
  }
}

function playerReload(state) {
  const p = state.player;
  if (p.rapidFire === true && p.mods) p.mods.reload *= PICKUP.rapidFireReload;
}

function supplySpot(sim, tank) {
  const { planner, props } = sim.ctx;
  const { player } = sim.state;
  const i = navCellIndex(planner.nav, tank.x, tank.y);
  if (i < 0 || planner.nav.blocked[i] !== 0 || onActiveDeck(props, tank.x, tank.y)) return null;
  return findPath(planner, [player.x, player.y], [tank.x, tank.y]) === null ? null : [tank.x, tank.y];
}

function reap(sim, from, events) {
  const { state } = sim;
  const at = state.time;
  const end = events.length;
  for (let k = from; k < end; k += 1) {
    const e = events[k];
    if (e.type !== "tank-destroyed") continue;
    if (e.target === state.player.id && state.alive) {
      state.alive = false;
      state.livesLost += 1;
      state.pickups.lives -= 1;
      state.charge = null;
      events.push({ type: "player-destroyed", at, x: state.player.x, y: state.player.y, lives: state.pickups.lives, score: state.score, phase: state.phase });
      if (state.pickups.lives <= 0) finish(sim, "game-over", "lives", events);
      else state.respawnAt = at + STAGE.respawnDelay;
      continue;
    }
    const ally = state.allies?.find((t) => t.id === e.target);
    if (ally?.companion !== undefined) {
      dismissCompanion(sim, ally, events);
      continue;
    }
    if (ally) {
      dismissTroop(state, ally, state.allies);
      events.push({ type: "ally-destroyed", at, ally: ally.id, unit: ally.unit, x: ally.x, y: ally.y });
      continue;
    }
    const tank = state.enemies.find((t) => t.id === e.target);
    if (!tank) continue;
    if (e.owner === state.player.id || e.by === state.player.id || turretsOf(state).some((t) => t.id === e.owner) || (state.companion && e.owner === state.companion.id)) {
      const value = enemyScore(tank.unit);
      const bonus = aceBonus(tank, value);
      const multiplier = state.upgrades.momentum.chain.multiplier;
      state.score += (value + bonus) * multiplier;
      recordKill(state.tally, tank.unit, value, multiplier, bonus);
      if (tank.ace !== undefined) events.push({ type: "ace-destroyed", at, enemy: tank.id, unit: tank.unit, trait: tank.ace, x: tank.x, y: tank.y });
      if (tank.unit === "command") events.push({ type: "command-destroyed", at, enemy: tank.id, x: tank.x, y: tank.y });
      if (tank.unit === "drone-truck") events.push({ type: "drone-truck-destroyed", at, enemy: tank.id, x: tank.x, y: tank.y });
      if (tank.unit === "hauler") events.push({ type: "hauler-destroyed", at, enemy: tank.id, x: tank.x, y: tank.y });
      const count = Object.values(state.tally.kills).reduce((sum, n) => sum + n, 0);
      killSupply(sim.ctx.upgrades, state.upgrades, events, at, state.player.gun, count, supplySpot(sim, tank));
    }
    if (tank.carrier) spawnPickup(state.pickups, tank.carrier, tank.x, tank.y, events, { at, enemy: tank.id });
    if (tank.loot) spillGifts(state, tank.loot, tank.x, tank.y, events, { at, enemy: tank.id });
    withdraw(state, tank, at);
  }
  if (state.outcome !== null) return;
  if (!state.alive && state.respawnAt !== null && at >= state.respawnAt - EPS) respawn(sim, events);
  const p = state.player;
  if (p.invincibleSource === "spawn" && p.invincible > 0) {
    p.invincible = Math.max(0, p.invincible - SIM.dt);
    if (p.invincible === 0) p.invincibleSource = null;
  }
}

function syncGhosts(sim, events) {
  const { ctx, state } = sim;
  const at = state.time;
  for (const t of state.enemies) {
    if (t.ghost !== true) continue;
    if (t.attack && t.attack.stage !== "aim") t.revealUntil = at + t.attack.remaining + GHOST.reveal;
    const concealed = concealedAt(ctx.arena, t.x, t.y) !== null;
    const hidden = concealed && at >= (t.revealUntil ?? -Infinity);
    if (hidden !== (t.hidden === true)) {
      t.hidden = hidden;
      if (hidden) events.push({ type: "ghost-hidden", at, enemy: t.id, x: t.x, y: t.y });
      else events.push({ type: "ghost-revealed", at, enemy: t.id, x: t.x, y: t.y });
    }
    if (!concealed) {
      t.trackAcc = 0;
      continue;
    }
    t.trackAcc = (t.trackAcc ?? 0) + Math.hypot(t.x - (t.trackX ?? t.x), t.y - (t.trackY ?? t.y));
    t.trackX = t.x;
    t.trackY = t.y;
    if (t.trackAcc >= GHOST.trackStep) {
      t.trackAcc = 0;
      events.push({ type: "ghost-track", at, enemy: t.id, x: t.x, y: t.y, fx: t.fx, fy: t.fy });
    }
  }
}

function syncTwins(sim, events) {
  const { ctx, state } = sim;
  const at = state.time;
  const nav = ctx.planner.nav;
  const twins = [];
  for (const b of state.brains) {
    if (b.role !== "twin") continue;
    const t = state.enemies.find((e) => e.id === b.id);
    if (!t || !(t.sp > 0)) continue;
    if (spinAt(ctx.world, t.x, t.y)) t.spunAt = at;
    const i = navCellIndex(nav, t.x, t.y);
    if (i >= 0 && nav.cost[i] >= NAV_COST.molten && nav.cost[i] < Infinity) t.moltenAt = at;
    twins.push(t);
  }
  if (twins.length !== 2) return;
  const [leader, follower] = twins[0].id < twins[1].id ? twins : [twins[1], twins[0]];
  const pair = state.twins ?? (state.twins = { together: false, split: null });
  const x = (leader.x + follower.x) / 2;
  const y = (leader.y + follower.y) / 2;
  const enemies = [leader.id, follower.id];
  if (!pair.together) {
    if (!twinsTogether(leader, follower)) return;
    pair.together = true;
    if (pair.split) events.push({ type: "twins-joined", at, enemies, cause: pair.split, x, y });
    pair.split = null;
    return;
  }
  if (!twinsApart(leader, follower)) return;
  pair.together = false;
  const recent = (key) => twins.some((t) => at - (t[key] ?? -Infinity) <= ROLES.twin.cause);
  const cause = recent("spunAt") ? "turntable" : recent("moltenAt") ? "pour" : null;
  if (cause === null) return;
  pair.split = cause;
  events.push({ type: "twins-split", at, enemies, cause, x, y });
}

function respawn(sim, events) {
  const { ctx, state } = sim;
  const p = state.player;
  const [sx, sy] = ctx.compiled.markers.start;
  p.x = sx;
  p.y = sy;
  p.fx = state.spawnHeading[0];
  p.fy = state.spawnHeading[1];
  p.tx = p.fx;
  p.ty = p.fy;
  p.vx = 0;
  p.vy = 0;
  p.drive = 0;
  p.reverseTimer = 0;
  p.tier = tierAt(ctx.world, sx, sy);
  updateTier(ctx.world, p);
  p.sp = p.spMax;
  p.invincible = STAGE.spawnInvincible;
  p.invincibleSource = "spawn";
  state.alive = true;
  state.respawnAt = null;
  events.push({ type: "player-respawned", at: state.time, x: p.x, y: p.y, sp: p.sp, invincible: p.invincible, lives: state.pickups.lives });
}

function finish(sim, outcome, cause, events) {
  const { stage, state } = sim;
  if (state.outcome !== null) return;
  state.outcome = outcome;
  state.cause = cause;
  state.respawnAt = null;
  if (outcome === "game-over") {
    events.push({ type: "game-over", at: state.time, cause, score: state.score, lives: state.pickups.lives, phase: state.phase });
    return;
  }
  const result = settleStage({ time: state.time, par: stage.par ?? null, livesLost: state.livesLost, lives: state.pickups.lives });
  state.score += result.bonusScore;
  const scoreMultiplier = state.mutators?.multiplier ?? 1;
  if (scoreMultiplier !== 1) state.score = Math.round(state.score * scoreMultiplier);
  state.pickups.lives = result.lives;
  state.result = result;
  events.push({
    type: "level-complete",
    at: state.time,
    score: state.score,
    lives: state.pickups.lives,
    timeSeconds: result.timeSeconds,
    parSeconds: result.parSeconds,
    bonuses: result.bonuses,
    bonusScore: result.bonusScore,
    stars: result.stars,
    scoreMultiplier,
  });
}

function advancePhase(sim, events) {
  const { stage, ctx, state } = sim;
  const objective = state.objective;
  if (state.intermission !== null) {
    const picked = events.some((e) => e.type === "upgrade-picked");
    const offer = state.upgrades.drop?.phase === "offer";
    if (picked || (!offer && state.time >= state.intermission.until - EPS)) beginPhase(sim, state.phase + 1, events);
    return;
  }
  if (objective.status === "lost") {
    finish(sim, "game-over", objective.cause, events);
    return;
  }
  if (objective.status !== "won") return;
  if (state.phase >= stage.phases.length - 1) {
    finish(sim, "level-complete", objective.cause, events);
    return;
  }
  oweSupply(ctx.upgrades, state.upgrades, events, state.time, state.player.gun);
  state.intermission = { until: state.time + DIRECTOR.intermission };
}

function axis(v) {
  const n = Math.round(Number(v) || 0);
  return n > DRIVE.axisMax ? DRIVE.axisMax : n < -DRIVE.axisMax ? -DRIVE.axisMax : n;
}

function stick(v) {
  return v && typeof v === "object" ? { x: axis(v.x), y: axis(v.y) } : null;
}

export function normalizeAction(action) {
  const a = action ?? {};
  const point = a.aimPoint && Number.isFinite(a.aimPoint.x) && Number.isFinite(a.aimPoint.y) ? { x: a.aimPoint.x, y: a.aimPoint.y } : null;
  return {
    move: stick(a.move) ?? { x: 0, y: 0 },
    aim: stick(a.aim),
    assist: a.assist === true,
    aimPoint: point,
    fire: a.fire === true,
    ability: a.ability === true,
    support: a.support === true,
    pick: a.pick === 0 || a.pick === 1 || a.pick === 2 ? a.pick : null,
    ...(a.command === true ? { command: true } : {}),
  };
}

export function stepArenaSlice(sim, input = null) {
  const { stage, ctx, state } = sim;
  const events = [];
  if (state.outcome !== null) return events;
  const action = normalizeAction(input);
  const p = state.player;
  const at = state.time;
  if (state.upgrades.drop?.phase === "offer") {
    stepUpgrades(ctx.upgrades, state.upgrades, liveTanks(state), state.shells, events, { action, player: p, kit: cardKit(sim) });
    playerReload(state);
    if (state.intermission !== null) advancePhase(sim, events);
    return events;
  }

  const playerAction = state.alive ? action : null;

  if (state.intermission === null) {
    const view = {
      time: at,
      dt: SIM.dt,
      active: squadSize(state),
      progress: state.objective.progress,
      span: objectiveSpan(state.objective),
      random: ctx.random,
      place: (entry) => placeEnemy(sim, entry),
    };
    const arrivals = stepDirector(state.director, stage, view, events);
    if (state.objective.twin) turnAssault(sim, events, at);
    for (const { entry, tank } of arrivals) spawnEnemy(sim, entry, tank, events);
    if (state.duel) stepDuelArrival(sim, events);
    if (state.lanes) stepLanes(sim, events, liveTanks);
    if (state.waves) stepWaves(sim, events, liveTanks);
  }
  stepCompanion(sim, playerAction, events, liveTanks);
  const all = liveTanks(state);
  const beacons = state.objective.kind === "defend" ? beaconsOf(state) : [];
  const allTargets = beacons.length > 0 ? [...all, ...beacons] : all;
  if (state.objective.kind === "escort" && state.convoy) {
    state.squad.objective = [state.convoy.x, state.convoy.y];
  }

  if (huntEscaping(state.objective, at)) {
    const runner = state.brains.find((b) => b.id === state.objective.target);
    if (runner && runner.role !== "runner") {
      runner.role = "runner";
      runner.exit = state.objective.escape.at;
      events.push({ type: "target-escaping", at, enemy: runner.id, x: runner.exit[0], y: runner.exit[1] });
    }
  }
  const awake = state.brains.filter((b) => {
    const t = state.enemies.find((e) => e.id === b.id);
    return t && t.frozen !== true;
  });
  const ground = all.some((t) => t.flies === true) ? all.filter((t) => t.flies !== true) : all;
  const enemyActions = thinkSquad(state.squad, awake, ground, p, at, state.step, events);
  const troopers = state.troops ? [...state.enemies, ...state.allies, ...state.strongpoints] : null;
  if (troopers) for (const [id, order] of thinkTroops(ctx, state.troops, troopers, all, { time: at, step: state.step, leader: state.alive ? p : null, front: laneFront(state), events })) enemyActions.set(id, order);
  const boss = duelBoss(state);
  const duelView = boss ? { at, step: state.step, player: state.alive ? p : null, tanks: all, visible: ctx.visible } : null;
  const bossHooks = boss ? bossKind(state.duel.encounter) : null;
  if (boss) {
    bossHooks.live?.(sim, boss, events, { tanksOf: liveTanks, spawn: (entry, place) => spawnUnit(sim, entry, place, events) });
    enemyActions.set(boss.id, bossHooks.action(ctx, state.duel, boss, duelView, events));
    bossHooks.beforeDrive(ctx, state, state.duel, boss, events, at);
  }
  flyFlights(state, events, at);
  flyCopters(sim, events, at);
  flyCompanion(sim);
  const steering = playerAction !== null && (playerAction.move.x !== 0 || playerAction.move.y !== 0);
  const driveAction = steering && threatAhead(p, all, ctx.visible) ? { ...playerAction, hold: true } : playerAction;
  const actions = all.map((t) => (t === p ? driveAction : enemyActions.get(t.id) ?? null));
  stepTanks(ctx.world, all, actions);
  pinTurrets(state);
  if (boss) bossHooks.afterDrive(boss, ctx, state);
  syncTwins(sim, events);

  syncGhosts(sim, events);

  let lasers = [];
  if (state.alive) {
    const lv = levelsOf(state);
    const big = playerBigGun(state);
    stepBigGun(state.bigGun, big);
    if (stepFireControl(state.playerFc, p, playerAction, { tanks: all, visible: ctx.visible, big: state.bigGun.charges >= 1 })) {
      const point = playerAction.aimPoint;
      const range = point ? Math.max(1, Math.hypot(point.x - p.x, point.y - p.y)) : undefined;
      const rocket = p.gun === "rocket";
      if (firePlayerGun(sim, playerAction, events, at, big, (damage) => firePickupShell(state.pickups, state.shells, p, events, { at, damage, kind: rocket ? "rocket" : "big", breach: true, splash: rocket ? GUNS.rocket.splash : BIG_GUN.splash, range }))) state.bigGun.charges -= 1;
    }
    lasers = stepDrones(state.drones, p, state.shells, { tanks: all, visible: ctx.visible, planner: ctx.planner, at, weapon: droneWeapon(state.loadout.drone ?? LOADOUT.start.drone, lv.drone), missiles: state.missiles }, events);
    const support = playerAction?.support === true;
    if (support && !state.supportWas) startSupport(sim, events);
    state.supportWas = support;
  } else {
    state.supportWas = false;
  }
  for (const b of awake) {
    if (!b.special || b.special.kind !== "barrage") continue;
    const tank = state.enemies.find((e) => e.id === b.id);
    startSpecialAttack(allTargets, tank, "mortar", { x: b.special.at[0], y: b.special.at[1] }, events, { at, missiles: state.missiles.missiles });
  }
  for (const shooter of fireSquad(state.squad, awake, all, p, at, events)) {
    if (shooter.unit === "rail") {
      const b = awake.find((x) => x.id === shooter.id);
      const target = b?.order.target ?? null;
      if (target) startSpecialAttack(allTargets, shooter, "rail", target, events, { at, missiles: state.missiles.missiles });
      continue;
    }
    fireShell(state.shells, shooter, events, { at });
  }
  if (troopers) for (const shooter of fireTroops(state.troops, troopers, { time: at, events, difficulty: state.difficulty, morale: moraleOf(state) })) fireShell(state.shells, shooter, events, { at, ...troopShell(state, shooter) });
  if (boss && state.duel.stage === "fight") bossHooks.fire(ctx, state, state.duel, boss, duelView, events);

  const from = events.length;
  if (state.intermission === null) stepIronRain(sim, events);
  stepField(sim, events, at, { haul: (gate, exit) => haul(sim, gate, exit, events), withdraw: (tank) => withdraw(state, tank, at) });
  stepAces(state, at);
  strikeFlights(state, { at, tanks: all }, events);
  if (boss) bossHooks.impact(ctx, state, state.duel, boss, duelView, events);
  for (const beacon of beacons) beacon.absorb = state.pickups.beaconWard === true;
  strikeLasers(lasers, events);
  stepShells(ctx.ballistics, state.shells, allTargets, events, { at, active: ctx.isActive });
  stepSpecialAttacks(ctx.ballistics, allTargets, events, { at, active: ctx.isActive });
  stepSupports(sim, allTargets, events);
  stepPlayerGun(sim, allTargets, events, at);
  stepArenaMissiles(ctx.missiles, state.missiles, SIM.dt, events, { at, active: ctx.isActive });
  stepMissileEffects(state.missiles, SIM.dt, events, { at });
  if (state.gunboat) stepGunboat(state.gunboat, { at, dt: SIM.dt, player: state.alive ? p : null, pads: ctx.pads, targets: allTargets, ballistics: ctx.ballistics, active: ctx.isActive }, events);
  const struck = beacons.length > 0 ? [...all, ...beacons] : all;
  stepSpecialists(sim, struck, events, at, { spawn: (entry, place) => spawnUnit(sim, entry, place, events) });
  burstRams(sim, struck, events, at, from);
  for (const beacon of beacons) {
    if (state.pickups.beaconWard === true && beacon.absorb !== true) {
      const hit = events.findLast((e) => e.type === "tank-hit" && e.target === beacon.id && e.absorbed === true);
      absorbBeaconHit(state.pickups, events, { at, x: beacon.x, y: beacon.y, source: hit?.source ?? null });
    }
    beacon.absorb = false;
  }

  const escort = state.objective.kind === "escort" && state.objective.status === "active" ? state.objective : null;
  stepWorldProps(ctx.props, state.world, ground, state.shells, events, { from, road: escort });
  stepCards(ctx.upgrades, state.upgrades, { tanks: all, pickups: state.pickups.pickups, player: state.alive ? p : null, owner: p.id, at }, events);
  burstRams(sim, struck, events, at, from);
  if (boss) {
    bossHooks.hits(ctx, state, state.duel, boss, events, from, at);
    settleDuel(sim, events);
  }

  if (state.objective.kind === "rescue") stepRescue(sim, events);
  else if (state.objective.kind === "intercept") stepIntercept(sim, events, { tanksOf: liveTanks, withdraw: (tank) => withdraw(state, tank, at) });
  stepObjective(state.objective, {
    at,
    time: at,
    dt: SIM.dt,
    events: events.slice(from),
    beacon: state.beacon,
    secondBeacon: state.secondBeacon,
    shells: state.shells.shells,
    tanks: ground,
    player: state.alive ? p : null,
    convoy: state.convoy,
    strongpoints: state.strongpoints,
    world: ctx.world,
    nav: ctx.planner.nav,
    active: ctx.isActive,
    spent: state.intermission === null && phaseSpent(state.director) && state.enemies.every((t) => t.unit === "hauler" || t.swarm === true),
  }, events);

  if (state.objective.charge?.at === at) lightBridge(ctx.props, state.world, p.id, events, at);

  if (state.alive) {
    stepPickups(state.pickups, p, state.enemies, events, { at });
    stepPickupEffects(state.pickups, p, state.enemies, events, { at });
  }
  stepUpgrades(ctx.upgrades, state.upgrades, all, state.shells, events, { action: playerAction, player: state.alive ? p : null });
  countCards(state.upgrades, { tanks: all, world: state.world, player: state.alive ? p : null, owner: p.id, from, at }, events);
  settleSupply(ctx.upgrades, state.upgrades, events, at, p.gun);
  if (drawSupportCharge(state.upgrades.momentum, state.pickups.supportCharges < PICKUP.supportChargeMax)) grantSupportCharge(state.pickups, events, { at, source: "momentum" });
  playerReload(state);

  reap(sim, from, events);
  state.step += 1;
  state.time = state.step * SIM.dt;
  if (state.outcome === null) advancePhase(sim, events);
  return events;
}

function turnAssault({ stage, state }, events, at) {
  const { squad, objective } = state;
  for (const { beat } of events.filter((e) => e.type === "beat-started")) {
    const side = stage.phases[state.phase].beats.find((b) => b.id === beat).focus;
    const target = beaconsOf(state)[side];
    if (!target || target === squad.target) continue;
    squad.target = target;
    squad.objective = [target.x, target.y];
    events.push({ type: "assault-shifted", at, beacon: target.id, side, name: objective.names?.[side] ?? null, x: target.x, y: target.y });
  }
}

function gateMarkers(sim) {
  const { state, ctx } = sim;
  const front = state.director.queue[0] ?? null;
  const active = squadSize(state);
  const opening = front !== null
    && state.intermission === null
    && !progressPaced(state.director, sim.stage, { progress: state.objective.progress, time: state.time, span: objectiveSpan(state.objective) })
    && squadRoom(state.director, active)
    && (active === 0 || state.director.timer <= DIRECTOR.gateWarning + EPS);
  return ctx.compiled.markers.gates.map((gate) => ({ name: gate.name, state: opening && gate.name === front.gate ? "warning" : "idle" }));
}

function zoneMarkers(sim) {
  const { state, stage } = sim;
  const out = [];
  stage.phases.forEach((phase, p) => {
    if (phase.objective.kind !== "hold") return;
    const live = p === state.phase && state.objective.kind === "hold" ? state.objective : null;
    phase.objective.zones.forEach((zone, i) => {
      const held = p < state.phase || (live !== null && (i < live.index || live.status === "won"));
      const current = live !== null && i === live.index && live.status === "active";
      const fill = held ? 1 : current ? live.zones[i].fill / live.zones[i].seconds : 0;
      out.push({ name: zone.name, state: held ? "held" : current ? (live.contested ? "contested" : "active") : "idle", fill });
    });
  });
  return out;
}

function outpostMarkers(sim) {
  const { state, stage } = sim;
  const out = [];
  stage.phases.forEach((phase, p) => {
    if (phase.objective.kind !== "push") return;
    const live = p === state.phase ? state.lanes ?? null : null;
    phase.objective.lanes.forEach((lane, k) => {
      const post = live?.outposts[k] ?? null;
      out.push({ name: lane.name, at: lane.outpost, live: post !== null, owner: post?.owner ?? null, fill: post?.fill ?? 0, contested: post?.contested ?? false });
    });
  });
  return out;
}

export function arenaMarkers(sim) {
  return { beacon: sim.state.beacon, ...(sim.state.secondBeacon ? { secondBeacon: sim.state.secondBeacon } : {}), gates: gateMarkers(sim), zones: zoneMarkers(sim), outposts: outpostMarkers(sim) };
}

export function arenaView(sim) {
  const { state } = sim;
  const tanks = liveTanks(state);
  return {
    time: state.time,
    phase: state.phase,
    phases: sim.stage.phases.length,
    outcome: state.outcome,
    score: state.score,
    lives: state.pickups.lives,
    tanks,
    beacon: state.beacon,
    shells: state.shells.shells.map((s) => ({ id: s.id, x: s.x, y: s.y, h: s.h, dx: s.dx, dy: s.dy, faction: s.faction })),
    chunks: state.world.chunks.map((c) => ({ id: c.id, state: c.state })),
    props: state.world.props.map((q) => ({ id: q.id, kind: q.kind, state: q.state, t: q.t })),
    cover: state.world.cover.map((c) => ({ id: c.id, kind: c.kind, state: c.state, t: c.t })),
    objective: { kind: state.objective.kind, status: state.objective.status, progress: state.objective.progress, markers: state.objective.markers },
    gates: gateMarkers(sim),
    worldRevision: state.world.worldRevision,
    sightRevision: state.world.sightRevision,
    supply: state.upgrades.drop,
    duel: duelSummary(state),
  };
}

function duelSummary(state) {
  const duel = state.duel;
  if (!duel) return null;
  const boss = duelBoss(state);
  return {
    encounter: duel.encounter,
    stage: duel.stage,
    phase: duel.phase,
    phases: duel.phases,
    boss: duel.boss,
    ...bossKind(duel.encounter).summary(boss),
  };
}
