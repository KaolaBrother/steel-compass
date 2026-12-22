import { ARENA_VIEW, LANES } from "../../slice/tuning.mjs";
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

function isPush(stage) {
  return (stage.phases ?? []).some((phase) => phase.objective?.kind === "push");
}

export function poolBudget(stage) {
  const allies = stage.allies?.length ?? 0;
  if (!isPush(stage) && allies === 0) return {};
  const count = Object.values(stageRoster(stage)).reduce((sum, n) => sum + n, 0);
  return {
    size: ARENA_VIEW.budget.tanks + allies + (isPush(stage) ? 2 * LANES.cap : 0),
    stock: Math.max(ARENA_VIEW.budget.tankStock, count + WRECK_ROOM),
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
      }
      for (const kind of new Set([...Object.keys(last), ...Object.keys(here)])) note(kind, (last[kind] ?? 0) + (here[kind] ?? 0));
      last = here;
    }
    const { boss, gunboat } = phase.objective ?? {};
    if (boss) note(boss, 1);
    if (gunboat) note("gunboat", 1);
  }
  if (stage.events?.includes("hauler")) note("hauler", 1);
  const roster = {};
  for (const kind of present) roster[kind] = (roster[kind] ?? 0) + 1;
  for (const [kind, count] of Object.entries(peak)) roster[kind] = Math.max(roster[kind] ?? 0, Math.min(count + Math.max(1, Math.floor(count / 2)), total[kind] ?? count));
  const troops = troopRoster(stage);
  for (const [unit, count] of Object.entries(troops.foe)) roster[unit] = (roster[unit] ?? 0) + count;
  for (const [unit, count] of Object.entries(troops.own)) roster[allyKind(unit)] = Math.max(roster[allyKind(unit)] ?? 0, count);
  return Object.fromEntries(Object.entries(roster).sort((a, b) => a[1] - b[1]));
}
