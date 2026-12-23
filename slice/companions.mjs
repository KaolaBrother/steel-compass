import { navCellIndex } from "./arena/compile.mjs";
import { flyTo, hover, takeOff } from "./copters.mjs";
import { rampAt, spinAt, tierAt } from "./kinematics.mjs";
import { dismissTroop, enlist, freeSpot, musterTroop } from "./lanes.mjs";
import { homeOf, lineDistance } from "./launch-tower.mjs";
import { lineOfFire } from "./nav.mjs";
import { COMPANIONS, COPTER, HULLS, NAV_COST, SIM, TANK, UNITS, UPGRADES } from "./tuning.mjs";
import { cardLevel } from "./upgrades.mjs";
import { onActiveDeck } from "./world-props.mjs";

const EPS = 1e-9;
const LOOK = Math.round(COMPANIONS.look / SIM.dt);
const LETHAL = Math.min(NAV_COST.molten, NAV_COST.danger);
const AROUND = Object.freeze(Array.from({ length: 12 }, (_, k) => Object.freeze([Math.cos((k * Math.PI) / 6), Math.sin((k * Math.PI) / 6)])));

export const COMPANION_IDS = Object.freeze(Object.keys(COMPANIONS.crew));

function better(state, key, plain) {
  return UPGRADES.sideBySide[key][cardLevel(state.upgrades.picked, "side-by-side") - 1] ?? plain;
}

function gate(who, registry) {
  return registry.findIndex((entry) => entry.stage.id === COMPANIONS.crew[who].from);
}

export function companionGate(who, registry) {
  const k = gate(who, registry);
  return k > 0 ? registry[k - 1] : null;
}

export function openCompanions(passed, registry) {
  return COMPANION_IDS.filter((who) => {
    const before = companionGate(who, registry);
    return before !== null && (passed.includes(before.stage.id) || passed.includes(COMPANIONS.crew[who].from));
  });
}

export function companionStaysOut(stage, who) {
  const name = COMPANIONS.crew[who]?.name;
  return stage.phases.some(({ objective }) => (objective.captives ?? []).some((captive) => captive.name === name));
}

export function companionTank(state) {
  const id = state.companion?.id ?? null;
  return id === null ? null : state.allies.find((t) => t.id === id) ?? null;
}

function roadsOf(state) {
  const { objective } = state;
  return [...(objective.lanes ?? []), ...(objective.kind === "intercept" ? [objective] : [])].map((road) => road.path);
}

function crowding(state, self) {
  const tanks = [state.player, ...state.enemies, ...state.strongpoints, ...state.allies];
  for (const t of [state.convoy, state.gunboat, state.beacon]) if (t) tanks.push(t);
  return tanks.filter((t) => t !== self && t.sp > 0 && t.flies !== true);
}

export function offRoad(sim, x, y) {
  const { nav } = sim.ctx.planner;
  const i = navCellIndex(nav, x, y);
  return i >= 0 && nav.lane[i] === 0 && !roadsOf(sim.state).some((path) => lineDistance(path, x, y) < COMPANIONS.road);
}

function standable(sim, tanks, x, y) {
  const { props, planner: { nav }, world } = sim.ctx;
  const i = navCellIndex(nav, x, y);
  if (i < 0 || nav.blocked[i] !== 0 || nav.cost[i] >= LETHAL) return false;
  if (rampAt(world, x, y) || spinAt(world, x, y) || onActiveDeck(props, x, y)) return false;
  if (tanks.some((t) => Math.hypot(t.x - x, t.y - y) < (t.body ?? TANK.radius) + TANK.radius + COMPANIONS.gap)) return false;
  return offRoad(sim, x, y);
}

function settleSpot(sim, tanks, x, y) {
  const { step, rings } = COMPANIONS.settle;
  if (standable(sim, tanks, x, y)) return [x, y];
  for (let ring = 1; ring <= rings; ring += 1) {
    for (const [c, s] of AROUND) if (standable(sim, tanks, x + c * ring * step, y + s * ring * step)) return [x + c * ring * step, y + s * ring * step];
  }
  return null;
}

function sideSpot(sim, tank, tanks) {
  const { ctx: { planner, world }, state } = sim;
  const { turns, ahead } = COMPANIONS.follow;
  const { angle, rings = COMPANIONS.follow.rings } = COMPANIONS.crew[state.companion.who];
  const p = state.player;
  const near = (tank.x - p.x) * -p.ty + (tank.y - p.y) * p.tx >= 0 ? 1 : -1;
  for (const reach of rings) {
    for (const turn of turns) {
      for (const side of [near, -near]) {
        const a = ((angle + turn) * side * Math.PI) / 180;
        const c = Math.cos(a);
        if (c > ahead) continue;
        const s = Math.sin(a);
        const x = p.x + (p.tx * c - p.ty * s) * reach;
        const y = p.y + (p.ty * c + p.tx * s) * reach;
        if (standable(sim, tanks, x, y) && lineOfFire(planner, p.x, p.y, p.tier, x, y, tierAt(world, x, y))) return [x, y];
      }
    }
  }
  return null;
}

function holdsBeside(sim, tanks, [x, y]) {
  const p = sim.state.player;
  const { far, cross } = COMPANIONS.follow;
  const { near = COMPANIONS.follow.near } = COMPANIONS.crew[sim.state.companion.who];
  const dx = x - p.x;
  const dy = y - p.y;
  const d = Math.hypot(dx, dy);
  return d >= near && d <= far && dx * p.tx + dy * p.ty <= d * cross && standable(sim, tanks, x, y);
}

function placeCompanion(sim, tank) {
  const { state } = sim;
  const { companion } = state;
  const troop = state.troops.find((t) => t.id === tank.id);
  const { spot } = companion;
  const tanks = crowding(state, tank);
  let next;
  if (companion.order === "hold") next = spot !== null && standable(sim, tanks, ...spot) ? spot : settleSpot(sim, tanks, ...companion.at);
  else if (!state.alive) next = spot;
  else if (spot !== null && holdsBeside(sim, tanks, spot)) next = spot;
  else next = sideSpot(sim, tank, tanks) ?? settleSpot(sim, tanks, state.player.x, state.player.y);
  if (next === spot || next === null) return;
  companion.spot = next;
  troop.order.at = next;
}

function enter(sim, events, at) {
  const { ctx, state } = sim;
  const { companion } = state;
  const crew = COMPANIONS.crew[companion.who];
  const spot = freeSpot(ctx, crowding(state, null), at[0], at[1]);
  if (spot === null) return false;
  const tank = musterTroop(sim, { unit: crew.unit, side: "own", at: spot, facing: state.spawnHeading, sp: crew.sp, order: { kind: "guard", at: [...spot], radius: COMPANIONS.stand, ...(crew.keen ? { keen: true } : {}), ...(crew.sight ? { sight: crew.sight } : {}), ...(crew.sky ? { sky: crew.sky } : {}) } }, events);
  Object.assign(tank, { companion: companion.who, yields: true, mods: { speed: crew.speed, reload: crew.reload } });
  if (crew.draw) tank.draw = crew.draw;
  if (crew.gun) tank.gun = crew.gun;
  if (UNITS[crew.unit].flies === true) takeOff(tank);
  Object.assign(companion, { id: tank.id, spot: null, backAt: null, warned: false });
  placeCompanion(sim, tank);
  events.push({ type: "companion-joined", at: state.time, who: companion.who, ally: tank.id, x: tank.x, y: tank.y });
  return true;
}

export function startCompanion(sim, who, events) {
  const { ctx, state } = sim;
  enlist(state);
  state.companion = { who, id: null, order: "follow", at: null, spot: null, backAt: 0, warned: true, was: false, stirred: state.time };
  if (who === "sparrow") state.companion.mark = null;
  if (who === "wrench") state.companion.mendAt = 0;
  const [sx, sy] = ctx.compiled.markers.start;
  const [fx, fy] = state.spawnHeading;
  const back = COMPANIONS.follow.rings[0];
  if (!enter(sim, events, [sx - fx * back, sy - fy * back])) enter(sim, events, [sx, sy]);
}

export function companionFell(sim, tank, events) {
  const { state } = sim;
  const { companion } = state;
  const seconds = better(state, "back", COMPANIONS.back);
  Object.assign(companion, { id: null, spot: null, backAt: state.time + seconds, warned: false });
  if (companion.mark) clearMark(state);
  events.push({ type: "companion-down", at: state.time, who: companion.who, ally: tank.id, x: tank.x, y: tank.y, seconds });
}

function comeBack(sim, events) {
  const { ctx, state } = sim;
  const { companion } = state;
  const home = homeOf(ctx.stage, ctx.compiled.markers);
  if (!companion.warned && state.time >= companion.backAt - COMPANIONS.warn - EPS) {
    companion.warned = true;
    events.push({ type: "companion-returning", at: state.time, who: companion.who, x: home[0], y: home[1], seconds: COMPANIONS.warn });
  }
  if (state.time >= companion.backAt - EPS) enter(sim, events, home);
}

function takeOrder(sim, pressed, events) {
  const { state } = sim;
  const { companion } = state;
  const fresh = pressed && !companion.was;
  companion.was = pressed;
  if (!fresh) return false;
  const hold = companion.order === "follow";
  companion.order = hold ? "hold" : "follow";
  companion.at = hold ? [state.player.x, state.player.y] : null;
  companion.spot = null;
  events.push({ type: "companion-order", at: state.time, who: companion.who, order: companion.order, x: state.player.x, y: state.player.y });
  return true;
}

function clearMark(state) {
  const { companion } = state;
  const tank = state.enemies.concat(state.gunboat ?? []).find((t) => t.id === companion.mark.id);
  if (tank) delete tank.spotted;
  companion.mark = null;
}

function stepMark(sim, tank, tanks, events) {
  const { state } = sim;
  const { companion } = state;
  const at = state.time;
  const { mark } = companion;
  if (mark !== null && (at >= mark.until - EPS || !tanks.some((t) => t.id === mark.id && t.sp > 0))) clearMark(state);
  const troop = tank === null ? null : state.troops.find((t) => t.id === tank.id);
  if (!troop?.aim.ready || troop.order.silent || troop.aim.target?.id !== troop.target) return;
  const target = tanks.find((t) => t.id === troop.target && t.sp > 0);
  if (!target || target.strongpoint === true || target.swarm === true) return;
  if (companion.mark?.id === target.id) {
    companion.mark.until = at + COMPANIONS.mark.seconds;
    return;
  }
  if (companion.mark !== null) clearMark(state);
  target.spotted = better(state, "mark", COMPANIONS.mark.damage);
  companion.mark = { id: target.id, until: at + COMPANIONS.mark.seconds };
  events.push({ type: "target-marked", at, enemy: target.id, unit: target.unit ?? null, x: target.x, y: target.y, seconds: COMPANIONS.mark.seconds });
}

function patientOf(state, tank) {
  const { reach, wait } = COMPANIONS.mend;
  const hurt = (t) => t.sp > 0 && t.sp < t.spMax - EPS && Math.hypot(t.x - tank.x, t.y - tank.y) <= reach + (t.body ?? 0);
  if (state.alive && hurt(state.player) && state.time - state.upgrades.drone.lastHit >= wait - EPS) return { kind: "player", patient: state.player };
  if (state.beacon && state.objective.kind === "defend" && hurt(state.beacon)) return { kind: "beacon", patient: state.beacon };
  let best = null;
  for (const t of [...state.allies, ...state.strongpoints.filter((s) => s.base === "own")]) {
    if (t === tank || t.captive === true || !hurt(t)) continue;
    if (best === null || t.sp / t.spMax < best.sp / best.spMax) best = t;
  }
  return best === null ? null : { kind: "ally", patient: best };
}

function stepMend(sim, tank, events) {
  const { state } = sim;
  const { companion } = state;
  const at = state.time;
  if (tank === null || at < companion.mendAt - EPS) return;
  const found = patientOf(state, tank);
  if (found === null) return;
  const { kind, patient } = found;
  const amount = Math.min(COMPANIONS.mend.sp, patient.spMax - patient.sp);
  patient.sp += amount;
  companion.mendAt = at + COMPANIONS.mend.interval[kind] * better(state, "mend", 1);
  events.push({ type: "companion-mended", at, by: tank.id, target: patient.id, kind, amount, sp: patient.sp, x: patient.x, y: patient.y });
}

function acts(action) {
  return action !== null && Boolean(action.move.x || action.move.y || action.aim || action.aimPoint || action.fire || action.ability || action.support || action.command);
}

function rests(state, tank) {
  const resting = state.time - state.companion.stirred >= COMPANIONS.rest - EPS;
  if (tank !== null) state.troops.find((t) => t.id === tank.id).order.silent = resting;
  return resting;
}

export function stepCompanion(sim, action, events, tanksOf) {
  const { state } = sim;
  const { companion } = state;
  if (!companion) return;
  if (acts(action)) companion.stirred = state.time;
  const ordered = takeOrder(sim, action?.command === true, events);
  if (companion.id === null) comeBack(sim, events);
  const tank = companionTank(state);
  if (tank?.draw !== undefined) tank.draw = COMPANIONS.crew[companion.who].draw + better(state, "draw", 0);
  if (tank?.flies === true) tank.mods.reload = COMPANIONS.crew[companion.who].reload * better(state, "guns", 1);
  if (tank !== null && (ordered || (state.step + tank.id) % LOOK === 0)) placeCompanion(sim, tank);
  const resting = rests(state, tank);
  if (companion.mark !== undefined) stepMark(sim, tank, tanksOf(state), events);
  if (companion.mendAt !== undefined && !resting) stepMend(sim, tank, events);
}

export function flyCompanion(sim) {
  const { ctx, state } = sim;
  const tank = state.companion ? companionTank(state) : null;
  if (tank?.flies !== true) return;
  if (tank.frozen === true) {
    tank.vx = 0;
    tank.vy = 0;
    return;
  }
  const { order: { at: [x, y] }, aim } = state.troops.find((t) => t.id === tank.id);
  const { tx, ty } = tank;
  if (Math.hypot(x - tank.x, y - tank.y) < COMPANIONS.stand) hover(ctx, tank, aim.target);
  else {
    const open = lineOfFire(ctx.planner, tank.x, tank.y, tank.tier, x, y, tierAt(ctx.world, x, y));
    flyTo(ctx, tank, { x, y }, { speed: HULLS.copter.topSpeed * tank.mods.speed, air: open ? COPTER.air.low : COPTER.air.cruise, face: aim.target, others: [state.player] });
  }
  Object.assign(tank, { tx, ty });
}

export function dismissCompanion(sim, tank, events) {
  dismissTroop(sim.state, tank, sim.state.allies);
  companionFell(sim, tank, events);
}
