import { ARENA_VIEW, DUEL, HULLS, INTERCEPT, LANES, SPECIALISTS, TRAIN, UNITS } from "../../slice/tuning.mjs";
import { allyKind } from "./sides.mjs";

const WRECK_ROOM = 2;

function marchPeak(objective) {
  const peak = {};
  for (const squad of objective.squads) {
    const here = {};
    for (const unit of squad) here[unit] = (here[unit] ?? 0) + 2 * objective.lanes.length;
    here[LANES.bonus] = (here[LANES.bonus] ?? 0) + objective.lanes.length;
    for (const [unit, count] of Object.entries(here)) peak[unit] = Math.min(LANES.cap, Math.max(peak[unit] ?? 0, count));
  }
  return peak;
}

function pathLength(path) {
  return path.slice(1).reduce((sum, [x, y], k) => sum + Math.hypot(x - path[k][0], y - path[k][1]), 0);
}

export function trucksAtOnce(objective) {
  const speed = HULLS[UNITS.truck.hull].topSpeed * (objective.speed ?? INTERCEPT.speed);
  const ride = pathLength(objective.path) / speed;
  return Math.min(objective.count, Math.ceil(ride / (objective.gap ?? INTERCEPT.gap)) + 1);
}

function missionRoster(stage) {
  const own = {};
  const foe = {};
  for (const { objective } of stage.phases ?? []) {
    for (const { unit = "basic", guards = [] } of objective?.captives ?? []) {
      own[unit] = (own[unit] ?? 0) + 1;
      for (const guard of guards) foe[guard.unit] = (foe[guard.unit] ?? 0) + 1;
    }
    if (objective?.kind === "intercept") foe.truck = Math.max(foe.truck ?? 0, trucksAtOnce(objective));
  }
  return { own, foe };
}

function troopRoster(stage) {
  const own = {};
  const foe = {};
  for (const { objective } of stage.phases ?? []) {
    if (objective?.kind !== "push") continue;
    for (const [unit, count] of Object.entries(marchPeak(objective))) {
      own[unit] = Math.max(own[unit] ?? 0, count);
      foe[unit] = Math.max(foe[unit] ?? 0, count);
    }
  }
  for (const { unit } of stage.allies ?? []) own[unit] = (own[unit] ?? 0) + 1;
  return { own, foe };
}

function trainCars(stage) {
  return (stage.phases ?? []).some((phase) => phase.objective?.boss === "train") ? TRAIN.cars.length : 0;
}

function isPush(stage) {
  return (stage.phases ?? []).some((phase) => phase.objective?.kind === "push");
}

function missionCrowd(stage) {
  const own = (stage.phases ?? []).reduce((sum, { objective }) => sum + (objective?.captives?.length ?? 0), 0);
  const foe = (stage.phases ?? []).map(({ objective, beats = [] }) => {
    const guards = (objective?.captives ?? []).reduce((sum, { guards: watch = [] }) => sum + watch.length, 0);
    const trucks = objective?.kind === "intercept" ? trucksAtOnce(objective) : 0;
    const riders = beats.some(({ units = [] }) => units.some(({ unit }) => unit === "transport")) ? SPECIALISTS.transport.squad.length : 0;
    return guards + trucks + riders;
  });
  return own + Math.max(0, ...foe);
}

export function poolBudget(stage, companions = 0) {
  const allies = (stage.allies?.length ?? 0) + missionCrowd(stage);
  const guests = trainCars(stage) + companions + (stage.aces > 0 ? 1 : 0);
  if (!isPush(stage) && allies === 0) return guests === 0 ? {} : { size: ARENA_VIEW.budget.tanks + guests, ...(companions === 0 ? {} : { stock: ARENA_VIEW.budget.tankStock + companions }) };
  const count = Object.values(stageRoster(stage)).reduce((sum, n) => sum + n, 0);
  return {
    size: ARENA_VIEW.budget.tanks + allies + guests + (isPush(stage) ? 2 * LANES.cap : 0),
    stock: Math.max(ARENA_VIEW.budget.tankStock, count + WRECK_ROOM) + companions,
    slim: true,
  };
}

export function stageRoster(stage, present = []) {
  const total = {};
  const peak = {};
  const note = (kind, count) => {
    peak[kind] = Math.max(peak[kind] ?? 0, count);
  };
  for (const phase of stage.phases ?? []) {
    let last = {};
    for (const beat of phase.beats ?? []) {
      const here = {};
      for (const { unit } of beat.units ?? []) {
        here[unit] = (here[unit] ?? 0) + 1;
        total[unit] = (total[unit] ?? 0) + 1;
        if (unit !== "transport") continue;
        for (const rider of SPECIALISTS.transport.squad) {
          here[rider] = (here[rider] ?? 0) + 1;
          total[rider] = (total[rider] ?? 0) + 1;
        }
      }
      for (const kind of new Set([...Object.keys(last), ...Object.keys(here)])) note(kind, (last[kind] ?? 0) + (here[kind] ?? 0));
      last = here;
    }
    const { boss, gunboat } = phase.objective ?? {};
    if (boss) note(boss, 1);
    if (gunboat) note("gunboat", 1);
    if (boss === "train") for (const unit of TRAIN.cars) note(unit, TRAIN.cars.filter((car) => car === unit).length);
  }
  if (stage.events?.includes("hauler")) note("hauler", 1);
  const roster = {};
  for (const kind of present) roster[kind] = (roster[kind] ?? 0) + 1;
  for (const [kind, count] of Object.entries(peak)) roster[kind] = Math.max(roster[kind] ?? 0, Math.min(count + Math.max(1, Math.floor(count / 2)), total[kind] ?? count));
  if (stage.aces > 0) {
    roster.basic = (roster.basic ?? 0) + 1;
    if (stage.phases.some((phase) => phase.objective.boss)) {
      for (const unit of DUEL.relief.units) roster[unit] = Math.max(roster[unit] ?? 0, DUEL.relief.cap);
    }
  }
  const troops = troopRoster(stage);
  for (const [unit, count] of Object.entries(troops.foe)) roster[unit] = (roster[unit] ?? 0) + count;
  for (const [unit, count] of Object.entries(troops.own)) roster[allyKind(unit)] = Math.max(roster[allyKind(unit)] ?? 0, count);
  const missions = missionRoster(stage);
  for (const [unit, count] of Object.entries(missions.foe)) roster[unit] = Math.max(roster[unit] ?? 0, count);
  for (const [unit, count] of Object.entries(missions.own)) roster[allyKind(unit)] = Math.max(roster[allyKind(unit)] ?? 0, count);
  return Object.fromEntries(Object.entries(roster).sort((a, b) => a[1] - b[1]));
}
