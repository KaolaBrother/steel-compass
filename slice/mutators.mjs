import { ARENA, MUTATORS, UNLOCKS } from "./tuning.mjs";
import { mirrorWaves } from "./waves.mjs";

export const MUTATOR_ORDER = Object.freeze(["mirror", "elite", "ironRain", "blackout", "rush"]);

export const MUTATOR_CHOICES = Object.freeze(
  MUTATOR_ORDER.map((id) =>
    Object.freeze({
      id,
      icon: { mirror: "mirror", elite: "front-shield", ironRain: "heavy-shell", blackout: "moon", rush: "speed" }[id],
      name: { mirror: "镜像", elite: "精英", ironRain: "铁雨", blackout: "夜战", rush: "急行" }[id],
      en: { mirror: "Mirror", elite: "Elite", ironRain: "Iron rain", blackout: "Blackout", rush: "Rush" }[id],
      desc: {
        mirror: "竞技场左右翻转",
        elite: "敌军装甲高一级",
        ironRain: "随机标记炮击",
        blackout: "照明熄灭",
        rush: "增援提前 30%",
      }[id],
      multiplier: MUTATORS[id].multiplier,
    }),
  ),
);

export function mutatorChoice(id) {
  return MUTATOR_CHOICES.find((c) => c.id === id) ?? null;
}

function medalCount(medals) {
  return typeof medals === "number" && medals > 0 ? medals : 0;
}

export function mutatorUnlockPrice(id, table = UNLOCKS) {
  const entry = table.mutator?.[id];
  return entry ? entry.medals : null;
}

export function mutatorUnlocks(medals, table = UNLOCKS) {
  const have = medalCount(medals);
  const out = {};
  for (const id of MUTATOR_ORDER) {
    const price = mutatorUnlockPrice(id, table);
    out[id] = { price, unlocked: price !== null && have >= price };
  }
  return out;
}

export function isMutatorUnlocked(id, medals, table = UNLOCKS) {
  const price = mutatorUnlockPrice(id, table);
  return price !== null && medalCount(medals) >= price;
}

export function normalizeMutators(value, { medals = Infinity, table = UNLOCKS } = {}) {
  const asked = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[\s,;+]+/).filter((s) => s.length > 0)
      : [];
  const seen = new Set(asked);
  return MUTATOR_ORDER.filter(
    (id) => seen.has(id) && (medals === Infinity || isMutatorUnlocked(id, medals, table)),
  );
}

export function mutatorMultiplier(ids, mutatorTable = MUTATORS) {
  let product = 1;
  for (const id of ids ?? []) {
    const m = mutatorTable[id]?.multiplier;
    if (Number.isFinite(m)) product *= m;
  }
  return product;
}

function mirrorX(spec) {
  const cell = ARENA.navCell;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const [x] of spec.outline.polygon) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
  }
  const origin = Math.floor(minX / cell) * cell;
  const columns = Math.ceil((maxX - origin) / cell);
  return 2 * origin + columns * cell;
}

function mirrorShape(shape, mx) {
  if (shape?.polygon) return { polygon: shape.polygon.map(mx) };
  if (shape?.circle) return { circle: [mx([shape.circle[0], shape.circle[1]])[0], shape.circle[1], shape.circle[2]] };
  return shape;
}

function mirrorPath(path, mx) {
  if (path?.polyline) return { polyline: path.polyline.map(mx) };
  if (path?.arc) {
    const [cx, cy, r, from, to] = path.arc;
    return { arc: [mx([cx, cy])[0], cy, r, 180 - to, 180 - from] };
  }
  return path;
}

function mirrorSolid(s, mx) {
  const out = { ...s };
  if (out.path) out.path = mirrorPath(out.path, mx);
  if (out.shape) out.shape = mirrorShape(out.shape, mx);
  return out;
}

function mirrorProp(p, mx, mv) {
  const out = { ...p };
  for (const key of ["at", "post", "from", "to"]) if (Array.isArray(out[key])) out[key] = mx(out[key]);
  if (out.prop === "ammo-dump") out.angle = -out.angle;
  if (out.prop === "topple") out.falls = out.falls.map(mv);
  if (out.arm) out.arm = mv(out.arm);
  if (out.prop === "emplacement") out.facing = mv(out.facing);
  if (out.prop === "turntable") {
    out.axis = mv(out.axis);
    out.spin = -out.spin;
  }
  if (out.prop === "collapse") out.side = -out.side;
  if (out.path) out.path = mirrorPath(out.path, mx);
  if (out.sidings) out.sidings = out.sidings.map((s) => mirrorPath(s, mx));
  if (out.gate) out.gate = mirrorPath(out.gate, mx);
  return out;
}

function mirrorMarkers(markers, mx, mv) {
  const mxm = (p) => [mx(p)[0] - ARENA.navCell * 1e-6, p[1]];
  return {
    start: mxm(markers.start),
    beacon: markers.beacon ? mxm(markers.beacon) : null,
    ...(markers.secondBeacon ? { secondBeacon: mxm(markers.secondBeacon) } : {}),
    gates: markers.gates.map((g) => ({ ...g, at: mxm(g.at) })),
    perches: markers.perches.map(mxm),
    supply: markers.supply.map(mxm),
    objectives: markers.objectives.map((o) => {
      const out = { ...o, at: mxm(o.at) };
      if (out.facing) out.facing = mv(out.facing);
      return out;
    }),
    convoy: markers.convoy.map(mx),
  };
}

function mirrorRail(rail, mx) {
  return {
    entry: rail.entry.map(mx),
    loop: rail.loop.map(mx),
    spurs: rail.spurs.map((spur) => ({ ...spur, lever: mx(spur.lever), path: spur.path.map(mx) })),
  };
}

function mirrorLake(lake, mx) {
  return { entry: mx(lake.entry), stations: lake.stations.map(mx), landings: lake.landings.map((l) => ({ ...l, path: l.path.map(mx) })) };
}

export function mirrorArenaSpec(spec) {
  const c = mirrorX(spec);
  const mx = (p) => [c - p[0], p[1]];
  const mv = (v) => [-v[0], v[1]];
  return {
    ...spec,
    outline: mirrorShape(spec.outline, mx),
    terrain: spec.terrain.map((t) => {
      const out = { ...t };
      if (out.shape) out.shape = mirrorShape(out.shape, mx);
      if (out.quad) out.quad = out.quad.map(mx);
      if (out.flow) out.flow = mv(out.flow);
      return out;
    }),
    solids: spec.solids.map((s) => mirrorSolid(s, mx)),
    props: spec.props.map((p) => mirrorProp(p, mx, mv)),
    cover: spec.cover.map((c) => ({ ...c, shape: mirrorShape(c.shape, mx) })),
    lamps: spec.lamps.map(mx),
    ...(spec.weather ? { weather: { ...spec.weather, heading: mv(spec.weather.heading) } } : {}),
    markers: mirrorMarkers(spec.markers, mx, mv),
    boss: spec.boss ? { gate: spec.boss.gate, floor: mirrorShape(spec.boss.floor, mx), ...(spec.boss.rail ? { rail: mirrorRail(spec.boss.rail, mx) } : {}), ...(spec.boss.lake ? { lake: mirrorLake(spec.boss.lake, mx) } : {}) } : null,
  };
}

function mirrorPlace(q, mx, mv) {
  const next = { ...q, at: mx(q.at) };
  if (next.facing) next.facing = mv(next.facing);
  if (next.order?.at) next.order = { ...next.order, at: mx(next.order.at) };
  if (next.order?.path) next.order = { ...next.order, path: next.order.path.map(mx) };
  return next;
}

function mirrorObjective(objective, mx, mv) {
  const out = { ...objective };
  if (Array.isArray(out.path)) out.path = out.path.map(mx);
  if (Array.isArray(out.guard)) out.guard = mx(out.guard);
  if (Array.isArray(out.zones)) out.zones = out.zones.map((z) => ({ ...z, at: mx(z.at) }));
  const turned = (q) => mirrorPlace(q, mx, mv);
  if (Array.isArray(out.points)) out.points = out.points.map(turned);
  if (Array.isArray(out.lanes)) out.lanes = out.lanes.map((lane) => ({ ...lane, path: lane.path.map(mx), outpost: mx(lane.outpost) }));
  for (const side of ["own", "foe"]) if (out[side]?.hq) out[side] = { ...out[side], hq: turned(out[side].hq), barracks: out[side].barracks.map(turned) };
  if (Array.isArray(out.captives)) out.captives = out.captives.map((c) => ({ ...turned(c), ...(c.guards ? { guards: c.guards.map(turned) } : {}) }));
  if (out.gunboat?.stations) out.gunboat = { ...out.gunboat, stations: out.gunboat.stations.map(mx) };
  return out;
}

export function applyMutators(stage, ids, { mutatorTable = MUTATORS } = {}) {
  const picked = MUTATOR_ORDER.filter((id) => (ids ?? []).includes(id) && mutatorTable[id]);
  const mirrored = picked.includes("mirror");
  const rush = picked.includes("rush");
  const pace = mutatorTable.rush?.pace ?? 1;
  const c = mirrored ? mirrorX(stage.arena) : 0;
  const mx = (p) => [c - p[0], p[1]];
  const mv = (v) => [-v[0], v[1]];
  const phases = stage.phases.map((phase) => {
    const objective = mirrored ? mirrorObjective(phase.objective, mx, mv) : phase.objective;
    const beats = rush
      ? phase.beats.map((beat) =>
          beat.trigger && Number.isFinite(beat.trigger.at) ? { ...beat, trigger: { ...beat.trigger, at: beat.trigger.at * pace } } : beat,
        )
      : phase.beats;
    return objective === phase.objective && beats === phase.beats ? phase : { ...phase, objective, beats, ...(mirrored && phase.waves ? { waves: mirrorWaves(phase.waves, mx) } : {}) };
  });
  return {
    ...stage,
    arena: mirrored ? mirrorArenaSpec(stage.arena) : stage.arena,
    ...(mirrored && stage.allies ? { allies: stage.allies.map((ally) => mirrorPlace(ally, mx, mv)) } : {}),
    phases,
    mutators: {
      ids: picked,
      multiplier: mutatorMultiplier(picked, mutatorTable),
      mirror: mirrored,
      elite: picked.includes("elite"),
      ironRain: picked.includes("ironRain") ? mutatorTable.ironRain : null,
      blackout: picked.includes("blackout"),
      rush,
    },
  };
}
