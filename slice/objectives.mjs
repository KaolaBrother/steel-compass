import { navCellIndex } from "./arena/compile.mjs";
import { rayTankHitbox, splash, tankHullDistance } from "./ballistics.mjs";
import { circleContact, queryCircle } from "./geom.mjs";
import { createTank, tierAt, updateTier } from "./kinematics.mjs";
import { GUNS, INTERCEPT, LANES, NAV_COST, OBJECTIVES, PROPS, RESCUE, SPECIALS, TANK } from "./tuning.mjs";

export const OBJECTIVE_KINDS = Object.freeze(["defend", "hunt", "escort", "breach", "hold", "push", "rescue", "intercept"]);

const EPS = 1e-9;
const LETHAL = Math.min(NAV_COST.molten, NAV_COST.danger);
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

export function beaconsOf({ beacon, secondBeacon }) {
  return [beacon, secondBeacon].filter(Boolean);
}

export function createObjective(arena, spec) {
  if (!OBJECTIVE_KINDS.includes(spec.kind)) throw new Error(`unknown objective ${spec.kind}`);
  if (spec.kind === "defend") {
    const at = spec.at ?? arena.markers.beacon;
    if (!at) throw new Error("a defend objective needs a beacon marker");
    const twin = spec.at ? null : arena.markers.secondBeacon ?? null;
    return { kind: "defend", status: "active", progress: 0, markers: twin ? [at, twin] : [at], cause: null, warned: [], ...(twin ? { twin: { warned: [] } } : {}), ...(spec.names ? { names: [...spec.names] } : {}) };
  }
  if (spec.kind === "escort") return escortObjective(arena, spec);
  if (spec.kind === "breach") return breachObjective(arena, spec);
  if (spec.kind === "hold") return holdObjective(arena, spec);
  if (spec.kind === "push") return pushObjective(spec);
  if (spec.kind === "rescue") return rescueObjective(arena, spec);
  if (spec.kind === "intercept") return interceptObjective(spec);
  const escape = spec.escape ? { at: gateAt(arena, spec.escape.gate), after: spec.escape.after } : null;
  if (spec.gunboat && !(Array.isArray(spec.gunboat.stations) && spec.gunboat.stations.length >= 2)) throw new Error("a gunboat needs two stations or more");
  return { kind: "hunt", status: "active", progress: 0, markers: [], cause: null, target: null, targets: [], marks: spec.marks ?? 1, down: 0, escape, escapeAt: null, sp: 0, spMax: 0 };
}

function escortObjective(arena, spec) {
  const src = spec.path ?? arena.markers.convoy;
  if (!Array.isArray(src) || src.length < 2) throw new Error("an escort objective needs a convoy path");
  const path = src.map((p) => [p[0], p[1]]);
  const cum = [0];
  for (let i = 0; i + 1 < path.length; i += 1) {
    cum.push(cum[i] + Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]));
  }
  const total = cum[cum.length - 1];
  if (!(total > 0)) throw new Error("an escort objective needs a non-empty convoy path");
  return {
    kind: "escort",
    status: "active",
    progress: 0,
    markers: [path[0], path[path.length - 1]],
    cause: null,
    path,
    cum,
    total,
    leg: 0,
    distance: 0,
    speed: spec.speed > 0 ? spec.speed : OBJECTIVES.escort.speed,
    convoySp: spec.convoySp > 0 ? spec.convoySp : OBJECTIVES.escort.sp,
    waiting: false,
    blockedAt: null,
  };
}

function unitFacing(arena, at, facing) {
  if (facing) {
    const l = Math.hypot(facing[0], facing[1]);
    if (l > EPS) return [facing[0] / l, facing[1] / l];
  }
  const dx = arena.markers.start[0] - at[0];
  const dy = arena.markers.start[1] - at[1];
  const d = Math.hypot(dx, dy);
  return d > EPS ? [dx / d, dy / d] : [0, -1];
}

function breachObjective(arena, spec) {
  const src = spec.points ?? arena.markers.objectives;
  if (!Array.isArray(src) || src.length === 0) throw new Error("a breach objective needs strongpoint markers");
  const points = src.map((p, i) => ({
    name: p.name ?? `point-${i}`,
    at: [p.at[0], p.at[1]],
    facing: unitFacing(arena, p.at, p.facing),
    armor: p.armor ?? OBJECTIVES.strongpoint.armor,
    sp: p.sp ?? OBJECTIVES.strongpoint.sp,
    form: p.form ?? null,
  }));
  return {
    kind: "breach",
    status: "active",
    progress: 0,
    markers: points.map((p) => p.at),
    cause: null,
    points,
    total: points.length,
    destroyed: 0,
    sp: points.reduce((n, p) => n + p.sp, 0),
    spMax: points.reduce((n, p) => n + p.sp, 0),
  };
}

function holdObjective(arena, spec) {
  const src = spec.zones ?? arena.markers.objectives;
  if (!Array.isArray(src) || src.length === 0) throw new Error("a hold objective needs zone markers");
  const zones = src.map((z, i) => ({
    name: z.name ?? `zone-${i}`,
    at: [z.at[0], z.at[1]],
    radius: z.radius ?? OBJECTIVES.hold.radius,
    seconds: z.seconds ?? OBJECTIVES.hold.seconds,
    form: z.form ?? null,
    fill: 0,
    ...(z.blows ? { blows: true } : {}),
  }));
  return { kind: "hold", status: "active", progress: 0, markers: [zones[0].at], cause: null, zones, index: 0, contested: false };
}

function pushSide(spec, lanes, side) {
  const plan = spec[side];
  if (!plan?.hq || !Array.isArray(plan.barracks) || plan.barracks.length !== lanes) throw new Error(`a push objective needs a headquarters and one barracks per lane for ${side}`);
  const base = (b) => ({ name: b.name, at: [b.at[0], b.at[1]], facing: b.facing ? [b.facing[0], b.facing[1]] : null, sp: b.sp ?? null });
  return { hq: base(plan.hq), barracks: plan.barracks.map(base) };
}

function pushObjective(spec) {
  if (!Array.isArray(spec.lanes) || spec.lanes.length === 0) throw new Error("a push objective needs lanes");
  if (!Array.isArray(spec.squads) || spec.squads.length === 0) throw new Error("a push objective needs squads");
  const lanes = spec.lanes.map((lane) => {
    if (!Array.isArray(lane.path) || lane.path.length < 2) throw new Error(`lane ${lane.name} needs a path`);
    return { name: lane.name, path: lane.path.map((p) => [p[0], p[1]]), outpost: [lane.outpost[0], lane.outpost[1]], ...(lane.held ? { held: lane.held } : {}) };
  });
  return {
    kind: "push",
    status: "active",
    progress: 0,
    markers: [],
    cause: null,
    lanes,
    own: pushSide(spec, lanes.length, "own"),
    foe: pushSide(spec, lanes.length, "foe"),
    squads: spec.squads.map((squad) => [...squad]),
    interval: spec.interval ?? LANES.interval,
    sp: 0,
    spMax: 0,
    home: 0,
    homeMax: 0,
  };
}

function rescueObjective(arena, spec) {
  if (!Array.isArray(spec.captives) || spec.captives.length === 0) throw new Error("a rescue objective needs captives");
  const captives = spec.captives.map((c, k) => ({
    name: c.name ?? null,
    unit: c.unit ?? "basic",
    at: [c.at[0], c.at[1]],
    facing: unitFacing(arena, c.at, c.facing),
    sp: c.sp ?? RESCUE.sp,
    radius: c.radius ?? RESCUE.radius,
    seconds: c.seconds ?? RESCUE.seconds,
    lasts: c.lasts ?? RESCUE.lasts,
    guards: (c.guards ?? []).map((g) => ({ unit: g.unit, role: g.role ?? null, sp: g.sp ?? null, at: [g.at[0], g.at[1]] })),
    order: c.order ? { ...c.order } : { kind: "follow", side: k % 2 === 0 ? 1 : -1 },
    id: null,
    fill: 0,
    brink: 0,
    freed: false,
    contested: false,
  }));
  return { kind: "rescue", status: "active", progress: 0, markers: captives.map((c) => c.at), cause: null, captives };
}

function interceptObjective(spec) {
  if (!Array.isArray(spec.path) || spec.path.length < 2) throw new Error("an intercept objective needs a road");
  if (!(spec.count > 0)) throw new Error("an intercept objective needs trucks");
  const path = spec.path.map((p) => [p[0], p[1]]);
  return {
    kind: "intercept",
    status: "active",
    progress: 0,
    markers: [path[path.length - 1]],
    cause: null,
    path,
    count: spec.count,
    limit: spec.limit ?? INTERCEPT.limit,
    first: spec.first ?? INTERCEPT.first,
    gap: spec.gap ?? INTERCEPT.gap,
    speed: spec.speed ?? INTERCEPT.speed,
    truckSp: spec.truckSp ?? INTERCEPT.sp,
    ...(spec.guard ? { guard: [...spec.guard] } : {}),
    trucks: [],
    next: 0,
    sent: 0,
    down: 0,
    escaped: 0,
  };
}

export function createConvoy(world, path, { id = -2, sp = OBJECTIVES.escort.sp } = {}) {
  const [x, y] = path[0];
  const convoy = createTank(world, { id, faction: "player", hull: OBJECTIVES.escort.hull, x, y, fx: path[1][0] - x, fy: path[1][1] - y });
  convoy.unit = "convoy";
  convoy.armor = OBJECTIVES.escort.armor;
  convoy.gun = null;
  convoy.convoy = true;
  convoy.sp = sp;
  convoy.spMax = sp;
  return convoy;
}

export function createStrongpoint(world, point, { id, faction = "enemy" }) {
  const t = createTank(world, { id, faction, hull: OBJECTIVES.strongpoint.hull, x: point.at[0], y: point.at[1], fx: point.facing[0], fy: point.facing[1] });
  t.unit = "strongpoint";
  t.armor = point.armor;
  t.gun = null;
  t.strongpoint = true;
  t.name = point.name;
  t.form = point.form ?? null;
  t.hx = t.x;
  t.hy = t.y;
  t.sp = point.sp;
  t.spMax = point.sp;
  return t;
}

export function createGunboat(world, spec, { id, gunners }) {
  const G = OBJECTIVES.gunboat;
  const stations = spec.stations.map((p) => [p[0], p[1]]);
  const [x, y] = stations[0];
  const boat = createTank(world, { id, faction: "enemy", hull: G.hull, x, y, fx: stations[1][0] - x, fy: stations[1][1] - y });
  boat.unit = "gunboat";
  boat.armor = G.armor;
  boat.gun = null;
  boat.gunboat = true;
  boat.length = G.length;
  boat.width = G.width;
  boat.gunners = [...gunners];
  boat.sp = G.salvos * GUNS[PROPS.emplacement.gun].damage;
  boat.spMax = boat.sp;
  boat.stations = stations;
  boat.station = 1;
  boat.moored = null;
  boat.salvo = 0;
  boat.mark = null;
  return boat;
}

function markGround(boat, view, events, at) {
  const p = view.player;
  const pads = view.pads ?? [];
  let aim = p && p.sp > 0 ? [p.x, p.y] : null;
  if (aim === null && pads.length > 0) aim = pads[boat.salvo % pads.length];
  if (aim === null) return;
  const G = OBJECTIVES.gunboat;
  boat.salvo += 1;
  boat.mark = { x: aim[0], y: aim[1], until: at + G.warn, salvo: boat.salvo };
  events.push({ type: "gunboat-marked", at, enemy: boat.id, x: aim[0], y: aim[1], radius: G.blast, until: boat.mark.until, salvo: boat.salvo });
}

export function stepGunboat(boat, view, events) {
  if (!boat || !(boat.sp > 0)) return;
  const G = OBJECTIVES.gunboat;
  const at = view.at;
  boat.vx = 0;
  boat.vy = 0;
  if (boat.mark && at >= boat.mark.until - EPS) {
    const m = boat.mark;
    boat.mark = null;
    events.push({ type: "gunboat-shelled", at, enemy: boat.id, x: m.x, y: m.y, radius: G.blast, salvo: m.salvo });
    splash(view.ballistics, view.targets, m.x, m.y, G.blast, G.damage, events, { at, source: "enemy", owner: boat.id, spare: boat.faction, exclude: boat.id, active: view.active });
  }
  if (boat.moored !== null) {
    const was = boat.moored;
    boat.moored += view.dt;
    if (was < G.mark && boat.moored >= G.mark - EPS && boat.mark === null) markGround(boat, view, events, at);
    if (boat.moored >= G.hold - EPS) {
      boat.moored = null;
      boat.station = (boat.station + 1) % boat.stations.length;
    }
    return;
  }
  const [tx, ty] = boat.stations[boat.station];
  const dx = tx - boat.x;
  const dy = ty - boat.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const move = G.speed * view.dt;
  if (d <= move + EPS) {
    boat.x = tx;
    boat.y = ty;
    boat.moored = 0;
    return;
  }
  boat.fx = dx / d;
  boat.fy = dy / d;
  boat.tx = boat.fx;
  boat.ty = boat.fy;
  boat.x += boat.fx * move;
  boat.y += boat.fy * move;
}

export function markTarget(objective, tank, time) {
  if (objective.kind !== "hunt" || objective.targets.length >= objective.marks) return false;
  objective.targets.push(tank.id);
  objective.sp += tank.sp;
  objective.spMax += tank.spMax;
  if (objective.target !== null) return true;
  objective.target = tank.id;
  objective.markers = [[tank.x, tank.y]];
  if (objective.escape) objective.escapeAt = time + objective.escape.after;
  return true;
}

export function settle(objective, status, cause, events, at) {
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
  events.push({ type: "beacon-threatened", at, side: null, source: fresh.source, x: fresh.x, y: fresh.y, beacon: beacon.id, shells: fresh.shells, enemies: fresh.enemies });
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
    const beacons = beaconsOf(view);
    for (const e of view.events) {
      if (e.type !== "tank-hit" || !(e.damage > 0)) continue;
      const beacon = beacons.find((b) => b.id === e.target);
      if (!beacon) continue;
      objective.progress = Math.max(...beacons.map((b) => 1 - b.sp / b.spMax));
      events.push({ type: "objective-progress", at, kind: "defend", status: "active", progress: objective.progress, cause: e.cause, sp: beacon.sp, spMax: beacon.spMax, ...(objective.twin ? { beacon: beacon.id } : {}) });
    }
    if (beacons.some((b) => !(b.sp > 0))) {
      settle(objective, "lost", "beacon", events, at);
      return objective.status;
    }
    if (view.spent) {
      settle(objective, "won", "spent", events, at);
      return objective.status;
    }
    warnBeacon(objective, beacons[0], view.shells, view.tanks, events, at);
    if (objective.twin) warnBeacon(objective.twin, beacons[1], view.shells, view.tanks, events, at);
    return objective.status;
  }
  if (objective.kind === "escort") return stepEscort(objective, view, events, at);
  if (objective.kind === "breach") return stepBreach(objective, view, events, at);
  if (objective.kind === "hold") return stepHold(objective, view, events, at);
  if (objective.kind === "push") return stepPush(objective, view, events, at);
  if (objective.kind === "rescue" || objective.kind === "intercept") return objective.status;
  if (objective.target === null) return objective.status;
  for (const e of view.events) {
    if (e.type === "tank-destroyed" && objective.targets.includes(e.target)) objective.down += 1;
  }
  if (objective.down >= objective.marks) {
    objective.sp = 0;
    objective.progress = 1;
    settle(objective, "won", "destroyed", events, at);
    return objective.status;
  }
  const live = view.tanks.filter((t) => objective.targets.includes(t.id) && t.sp > 0);
  if (live.length === 0) return objective.status;
  if (!live.some((t) => t.id === objective.target)) objective.target = live[0].id;
  const tank = live.find((t) => t.id === objective.target);
  const marks = live.filter((t) => t.hidden !== true).map((t) => [t.x, t.y]);
  if (marks.length > 0) objective.markers = marks;
  let sp = 0;
  for (const t of live) sp += t.sp;
  if (sp !== objective.sp) {
    objective.sp = sp;
    objective.progress = 1 - sp / objective.spMax;
    events.push({ type: "objective-progress", at, kind: "hunt", status: "active", progress: objective.progress, cause: "hit", sp, spMax: objective.spMax });
  }
  const escape = objective.escape;
  if (escape && view.time >= objective.escapeAt - EPS) {
    const dx = tank.x - escape.at[0];
    const dy = tank.y - escape.at[1];
    if (dx * dx + dy * dy <= OBJECTIVES.hunt.escapeReach * OBJECTIVES.hunt.escapeReach) settle(objective, "lost", "escaped", events, at);
  }
  return objective.status;
}

export function objectiveSpan(objective) {
  if (objective.kind === "hold") return objective.zones.reduce((sum, z) => sum + z.seconds, 0);
  if (objective.kind === "escort") return objective.total / objective.speed;
  return null;
}

export function huntEscaping(objective, time) {
  return objective.kind === "hunt" && objective.status === "active" && objective.escape !== null && objective.escapeAt !== null && time >= objective.escapeAt - EPS;
}

const roadContact = { x: 0, y: 0, nx: 0, ny: 0 };

function lethalAt(nav, x, y) {
  const i = navCellIndex(nav, x, y);
  return i >= 0 && nav.cost[i] >= LETHAL && nav.cost[i] < Infinity;
}

function roadBlocked(objective, view, convoy, x, y) {
  const world = view.world;
  if (!world) return false;
  if (view.nav && lethalAt(view.nav, x, y) && !lethalAt(view.nav, convoy.x, convoy.y)) return true;
  const r = TANK.radius + OBJECTIVES.escort.blockGap;
  const bit = 1 << convoy.tier;
  const list = world.candidates;
  queryCircle(world.hash, x, y, r, list);
  for (const i of list) {
    if ((world.masks[i] & bit) === 0) continue;
    if (view.active && !view.active(i)) continue;
    if (circleContact(roadContact, world.shapes[i], x, y, r) > 0) return true;
  }
  for (const t of view.tanks ?? []) {
    if (t === convoy || !(t.sp > 0) || t.yields === true) continue;
    const dx = t.x - x;
    const dy = t.y - y;
    if (dx * dx + dy * dy < 4 * TANK.radius * TANK.radius) return true;
  }
  return false;
}

function stepEscort(objective, view, events, at) {
  const convoy = view.convoy;
  if (!convoy || !(convoy.sp > 0)) {
    settle(objective, "lost", "convoy", events, at);
    return objective.status;
  }
  for (const e of view.events) {
    if (e.type !== "tank-hit" || e.target !== convoy.id || !(e.damage > 0)) continue;
    events.push({ type: "objective-progress", at, kind: "escort", status: "active", progress: objective.progress, cause: e.cause, sp: convoy.sp, spMax: convoy.spMax });
  }
  convoy.x = objective.markers[0][0];
  convoy.y = objective.markers[0][1];
  const path = objective.path;
  const next = path[objective.leg + 1];
  const dx = next[0] - convoy.x;
  const dy = next[1] - convoy.y;
  const d = Math.hypot(dx, dy);
  let blocked = false;
  if (d <= OBJECTIVES.escort.waypointReach) {
    objective.leg += 1;
    if (objective.leg >= path.length - 1) {
      objective.progress = 1;
      objective.distance = objective.total;
      objective.markers = [[convoy.x, convoy.y]];
      settle(objective, "won", "arrived", events, at);
      return objective.status;
    }
  } else {
    const ux = dx / d;
    const uy = dy / d;
    const ahead = Math.min(OBJECTIVES.escort.lookAhead, d);
    const px = convoy.x + ux * ahead;
    const py = convoy.y + uy * ahead;
    blocked = roadBlocked(objective, view, convoy, px, py);
    if (blocked) objective.blockedAt = [px, py];
    else {
      const move = Math.min(objective.speed * view.dt, d);
      convoy.x += ux * move;
      convoy.y += uy * move;
      convoy.fx = ux;
      convoy.fy = uy;
      convoy.tx = ux;
      convoy.ty = uy;
      updateTier(view.world, convoy);
      const leg = objective.leg;
      objective.distance = objective.cum[leg] + Math.hypot(convoy.x - path[leg][0], convoy.y - path[leg][1]);
      objective.progress = Math.min(1, objective.distance / objective.total);
    }
  }
  if (blocked !== objective.waiting) {
    objective.waiting = blocked;
    events.push({ type: "objective-progress", at, kind: "escort", status: "active", progress: objective.progress, cause: blocked ? "blocked" : "resumed" });
  }
  if (!blocked) objective.blockedAt = null;
  objective.markers = [[convoy.x, convoy.y], path[path.length - 1]];
  return objective.status;
}

function stepBreach(objective, view, events, at) {
  const strongpoints = view.strongpoints ?? [];
  for (const s of strongpoints) {
    s.x = s.hx;
    s.y = s.hy;
  }
  let sp = 0;
  for (const s of strongpoints) sp += Math.max(0, s.sp);
  if (sp !== objective.sp) {
    objective.sp = sp;
    events.push({ type: "objective-progress", at, kind: "breach", status: "active", progress: objective.progress, cause: "hit", sp, spMax: objective.spMax });
  }
  for (const e of view.events) {
    if (e.type !== "tank-destroyed" || !strongpoints.some((s) => s.id === e.target)) continue;
    objective.destroyed += 1;
    objective.progress = objective.destroyed / objective.total;
    objective.markers = strongpoints.filter((s) => s.sp > 0).map((s) => [s.x, s.y]);
    events.push({ type: "objective-progress", at, kind: "breach", status: "active", progress: objective.progress, cause: "destroyed", destroyed: objective.destroyed, total: objective.total });
  }
  if (objective.destroyed >= objective.total) {
    objective.progress = 1;
    settle(objective, "won", "destroyed", events, at);
  }
  return objective.status;
}

function stepPush(objective, view, events, at) {
  let sp = 0;
  let home = 0;
  let own = false;
  let foe = false;
  const markers = [];
  for (const s of view.strongpoints ?? []) {
    s.x = s.hx;
    s.y = s.hy;
    const left = Math.max(0, s.sp);
    if (s.base === "foe") {
      sp += left;
      if (left > 0 && s.invincible !== Infinity) markers.push([s.x, s.y]);
      if (left > 0 && s.form === "hq") foe = true;
    } else {
      home += left;
      if (left > 0 && s.form === "hq") own = true;
    }
  }
  objective.markers = markers;
  objective.home = home;
  if (sp !== objective.sp) {
    objective.sp = sp;
    objective.progress = 1 - sp / objective.spMax;
    events.push({ type: "objective-progress", at, kind: "push", status: "active", progress: objective.progress, cause: "hit", sp, spMax: objective.spMax });
  }
  if (!foe) {
    objective.progress = 1;
    settle(objective, "won", "headquarters", events, at);
  } else if (!own) settle(objective, "lost", "headquarters", events, at);
  return objective.status;
}

function stepHold(objective, view, events, at) {
  const zones = objective.zones;
  const zone = zones[objective.index];
  if (objective.charge) {
    if (at < objective.charge.ends - EPS) return objective.status;
    objective.index += 1;
    settle(objective, "won", "captured", events, at);
    return objective.status;
  }
  const p = view.player;
  const playerIn = p !== null && p !== undefined && p.sp > 0 && within(p.x, p.y, zone);
  let enemyIn = false;
  for (const t of view.tanks ?? []) {
    if (t.faction !== "enemy" || t.strongpoint === true || !(t.sp > 0)) continue;
    if (within(t.x, t.y, zone)) {
      enemyIn = true;
      break;
    }
  }
  objective.contested = enemyIn;
  if (playerIn && !enemyIn) zone.fill = Math.min(zone.seconds, zone.fill + view.dt);
  if (zone.fill >= zone.seconds - EPS) {
    zone.fill = zone.seconds;
    if (zone.blows) {
      objective.charge = { at, ends: at + PROPS.bridge.aftermath };
      objective.progress = 1;
      return objective.status;
    }
    objective.index += 1;
    objective.progress = objective.index / zones.length;
    if (objective.index >= zones.length) {
      objective.markers = [zone.at];
      settle(objective, "won", "captured", events, at);
      return objective.status;
    }
    events.push({ type: "objective-progress", at, kind: "hold", status: "active", progress: objective.progress, cause: "captured", zone: zone.name, index: objective.index });
    objective.markers = [zones[objective.index].at];
    return objective.status;
  }
  objective.progress = (objective.index + zone.fill / zone.seconds) / zones.length;
  objective.markers = [zone.at];
  return objective.status;
}

function within(x, y, zone) {
  const dx = x - zone.at[0];
  const dy = y - zone.at[1];
  return dx * dx + dy * dy <= zone.radius * zone.radius;
}
