import { rayTankHitbox, tankHullDistance } from "./ballistics.mjs";
import { tierAt, updateTier } from "./kinematics.mjs";
import { OBJECTIVES, SPECIALS } from "./tuning.mjs";

export const OBJECTIVE_KINDS = Object.freeze(["defend", "hunt"]);

const EPS = 1e-9;
const ray = { s: 0, nx: 0, ny: 0 };

function gateAt(arena, name) {
  const gate = arena.markers.gates.find((g) => g.name === name);
  if (!gate) throw new Error(`unknown gate ${name}`);
  return gate.at;
}

export function createBeacon(world, at, { id = -1, sp = OBJECTIVES.beacon.sp } = {}) {
  const beacon = {
    id,
    faction: "player",
    unit: "beacon",
    armor: "structure",
    beacon: true,
    x: at[0],
    y: at[1],
    tier: tierAt(world, at[0], at[1]),
    h: 0,
    fx: 1,
    fy: 0,
    tx: 1,
    ty: 0,
    vx: 0,
    vy: 0,
    sp,
    spMax: sp,
    invincible: 0,
  };
  updateTier(world, beacon);
  return beacon;
}

export function createObjective(arena, spec) {
  if (!OBJECTIVE_KINDS.includes(spec.kind)) throw new Error(`unknown objective ${spec.kind}`);
  if (spec.kind === "defend") {
    const at = spec.at ?? arena.markers.beacon;
    if (!at) throw new Error("a defend objective needs a beacon marker");
    return { kind: "defend", status: "active", progress: 0, markers: [at], cause: null, warned: [] };
  }
  const escape = spec.escape ? { at: gateAt(arena, spec.escape.gate), after: spec.escape.after } : null;
  return { kind: "hunt", status: "active", progress: 0, markers: [], cause: null, target: null, escape, escapeAt: null, sp: 0, spMax: 0 };
}

export function markTarget(objective, tank, time) {
  if (objective.kind !== "hunt" || objective.target !== null) return false;
  objective.target = tank.id;
  objective.sp = tank.sp;
  objective.spMax = tank.spMax;
  objective.markers = [[tank.x, tank.y]];
  if (objective.escape) objective.escapeAt = time + objective.escape.after;
  return true;
}

function settle(objective, status, cause, events, at) {
  objective.status = status;
  objective.cause = cause;
  events.push({ type: "objective-progress", at, kind: objective.kind, status, progress: objective.progress, cause });
}

function shellThreat(beacon, shell) {
  const reach = shell.speed * OBJECTIVES.warning.lead;
  return rayTankHitbox(ray, beacon, shell.x, shell.y, shell.dx, shell.dy, reach, shell.radius + OBJECTIVES.warning.margin);
}

function attackThreat(beacon, attack, tank) {
  if (attack.stage !== "aim") return false;
  if (attack.kind === "mortar") return tankHullDistance(beacon, attack.aim.x, attack.aim.y) <= SPECIALS.mortar.blast + OBJECTIVES.warning.margin;
  const d = attack.direction;
  return d !== null && rayTankHitbox(ray, beacon, tank.x, tank.y, d.x, d.y, SPECIALS.rail.range, OBJECTIVES.warning.margin);
}

export function warnBeacon(objective, beacon, shells, tanks, events, at) {
  const seen = [];
  const warned = new Set(objective.warned);
  const fresh = { shells: [], enemies: [], source: null, x: 0, y: 0 };
  const note = (source, x, y) => {
    if (fresh.source !== null) return;
    fresh.source = source;
    fresh.x = x;
    fresh.y = y;
  };
  for (const shell of shells) {
    if (shell.faction === beacon.faction || !shellThreat(beacon, shell)) continue;
    const key = `shell:${shell.id}`;
    seen.push(key);
    if (warned.has(key)) continue;
    fresh.shells.push(shell.id);
    note("shell", shell.x, shell.y);
  }
  for (const tank of tanks) {
    if (tank.faction === beacon.faction || !tank.attack || !attackThreat(beacon, tank.attack, tank)) continue;
    const key = `attack:${tank.id}:${tank.attack.shot}`;
    seen.push(key);
    if (warned.has(key)) continue;
    fresh.enemies.push(tank.id);
    note(tank.attack.kind, tank.x, tank.y);
  }
  objective.warned = seen;
  if (fresh.source === null) return false;
  events.push({ type: "eagle-threatened", at, side: null, source: fresh.source, x: fresh.x, y: fresh.y, beacon: beacon.id, shells: fresh.shells, enemies: fresh.enemies });
  return true;
}

export function hitWarned(hit, warnings) {
  for (const w of warnings) {
    if (!(w.at < hit.at)) continue;
    if (hit.shell !== undefined && hit.shell !== null ? w.shells.includes(hit.shell) : w.enemies.includes(hit.owner)) return true;
  }
  return false;
}

export function stepObjective(objective, view, events) {
  const at = view.at;
  if (objective.status !== "active") return objective.status;
  if (objective.kind === "defend") {
    const beacon = view.beacon;
    for (const e of view.events) {
      if (e.type !== "tank-hit" || e.target !== beacon.id || !(e.damage > 0)) continue;
      objective.progress = 1 - beacon.sp / beacon.spMax;
      events.push({ type: "objective-progress", at, kind: "defend", status: "active", progress: objective.progress, cause: e.cause, sp: beacon.sp, spMax: beacon.spMax });
    }
    if (!(beacon.sp > 0)) {
      settle(objective, "lost", "beacon", events, at);
      return objective.status;
    }
    if (view.spent) {
      settle(objective, "won", "spent", events, at);
      return objective.status;
    }
    warnBeacon(objective, beacon, view.shells, view.tanks, events, at);
    return objective.status;
  }
  if (objective.target === null) return objective.status;
  for (const e of view.events) {
    if (e.type === "tank-destroyed" && e.target === objective.target) {
      objective.sp = 0;
      objective.progress = 1;
      settle(objective, "won", "destroyed", events, at);
      return objective.status;
    }
  }
  const tank = view.tanks.find((t) => t.id === objective.target);
  if (!tank) return objective.status;
  objective.markers = [[tank.x, tank.y]];
  if (tank.sp !== objective.sp) {
    objective.sp = tank.sp;
    objective.progress = 1 - tank.sp / tank.spMax;
    events.push({ type: "objective-progress", at, kind: "hunt", status: "active", progress: objective.progress, cause: "hit", sp: tank.sp, spMax: tank.spMax });
  }
  const escape = objective.escape;
  if (escape && view.time >= objective.escapeAt - EPS) {
    const dx = tank.x - escape.at[0];
    const dy = tank.y - escape.at[1];
    if (dx * dx + dy * dy <= OBJECTIVES.hunt.escapeReach * OBJECTIVES.hunt.escapeReach) settle(objective, "lost", "escaped", events, at);
  }
  return objective.status;
}

export function huntEscaping(objective, time) {
  return objective.kind === "hunt" && objective.status === "active" && objective.escape !== null && objective.escapeAt !== null && time >= objective.escapeAt - EPS;
}
