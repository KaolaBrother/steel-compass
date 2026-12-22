export const MATERIALS = Object.freeze(["masonry", "steel", "rock", "timber", "sandbag"]);
export const HEIGHTS = Object.freeze(["low", "full"]);
export const WATER_DEPTHS = Object.freeze(["deep", "ford"]);
export const COVER_KINDS = Object.freeze(["canopy", "awning", "smoke-vent", "fog"]);
export const TOPPLE_FORMS = Object.freeze(["tower", "chimney", "crane", "tree"]);
export const TOPPLE_RESULTS = Object.freeze(["low-cover", "wall", "bridge"]);
export const TRIGGERS = Object.freeze(["switch", "plate", "timer"]);

function point(p, what) {
  if (!Array.isArray(p) || p.length !== 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
    throw new Error(`${what} needs a point [x, y], got ${JSON.stringify(p)}`);
  }
  return [p[0], p[1]];
}

function points(list, min, what) {
  if (!Array.isArray(list) || list.length < min) throw new Error(`${what} needs at least ${min} points`);
  return list.map((p) => point(p, what));
}

function oneOf(value, allowed, what) {
  if (!allowed.includes(value)) throw new Error(`${what} must be one of ${allowed.join(", ")}, got ${value}`);
  return value;
}

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

export function polygon(list) {
  return { polygon: points(list, 3, "polygon") };
}

export function circle(x, y, r) {
  if (!(r > 0)) throw new Error(`circle needs a positive radius, got ${r}`);
  return { circle: [...point([x, y], "circle"), r] };
}

export function box(cx, cy, w, h, angle = 0) {
  const a = (angle * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const hw = w / 2;
  const hh = h / 2;
  return polygon([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]));
}

export function polyline(list) {
  return { polyline: points(list, 2, "polyline") };
}

export function arc(cx, cy, r, from, to) {
  if (!(r > 0) || !Number.isFinite(from) || !Number.isFinite(to) || from === to) {
    throw new Error(`arc needs a positive radius and two different angles`);
  }
  return { arc: [cx, cy, r, from, to] };
}

export function plateau({ tier, shape }) {
  if (!Number.isInteger(tier) || tier < 1 || tier > 2) throw new Error(`plateau tier must be 1 or 2, got ${tier}`);
  if (!shape?.polygon) throw new Error("plateau shape must be a polygon");
  return { terrain: "plateau", tier, shape };
}

export function ramp({ from, to, quad }) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from === to) throw new Error("ramp joins two different tiers");
  return { terrain: "ramp", from, to, quad: points(quad, 4, "ramp quad").slice(0, 4) };
}

function named(name, what) {
  if (name === undefined || name === null) return {};
  if (typeof name !== "string" || name.length === 0) throw new Error(`${what} name must be a non-empty string`);
  return { name };
}

export function water({ shape, depth, flow = [0, 0], name }) {
  return { terrain: "water", depth: oneOf(depth, WATER_DEPTHS, "water depth"), flow: point(flow, "water flow"), shape, ...named(name, "water") };
}

export function ravine({ shape, name }) {
  if (!shape?.polygon && !shape?.circle) throw new Error("ravine shape must be a polygon or a circle");
  return { terrain: "ravine", shape, ...named(name, "ravine") };
}

export function surface({ kind, shape }) {
  return { terrain: "surface", kind, shape };
}

export function wall({ material, height, path }) {
  if (!path?.polyline && !path?.arc) throw new Error("wall path must be a polyline or an arc");
  return {
    solid: "wall",
    material: oneOf(material, MATERIALS, "wall material"),
    height: oneOf(height, HEIGHTS, "wall height"),
    path,
  };
}

export function block({ material, height, shape }) {
  if (!shape?.polygon && !shape?.circle) throw new Error("block shape must be a polygon or a circle");
  return {
    solid: "block",
    material: oneOf(material, MATERIALS, "block material"),
    height: oneOf(height, HEIGHTS, "block height"),
    shape,
  };
}

export function barrel(x, y) {
  return { prop: "barrel", at: point([x, y], "barrel") };
}

export function ammoDump(x, y, angle = 0) {
  return { prop: "ammo-dump", at: point([x, y], "ammo dump"), angle };
}

export function topple({ form, at, falls, becomes, arm = null }) {
  const mast = {
    prop: "topple",
    form: oneOf(form, TOPPLE_FORMS, "topple form"),
    at: point(at, "topple"),
    falls: points(falls, 1, "topple falls"),
    becomes: oneOf(becomes, TOPPLE_RESULTS, "topple result"),
  };
  return arm === null ? mast : { ...mast, arm: point(arm, "topple arm") };
}

export function tower(options) {
  return topple({ ...options, form: "tower" });
}

export function barrier({ path, trigger, at = null, period = null, open = false }) {
  if (!path?.polyline) throw new Error("barrier path must be a polyline");
  return {
    prop: "barrier",
    path,
    trigger: oneOf(trigger, TRIGGERS, "barrier trigger"),
    at: at === null ? null : point(at, "barrier switch"),
    period,
    open: Boolean(open),
  };
}

export function bridge({ from, to, width, drawbridge = false, mined = false }) {
  if (!(width > 0)) throw new Error("bridge needs a positive width");
  return { prop: "bridge", from: point(from, "bridge"), to: point(to, "bridge"), width, drawbridge: Boolean(drawbridge), ...(mined ? { mined: true } : {}) };
}

function names(list, what) {
  if (!Array.isArray(list) || list.some((n) => typeof n !== "string" || n.length === 0)) throw new Error(`${what} must be a list of water names`);
  return [...list];
}

export function sluice({ at, drains, floods = [], gate }) {
  if (!gate?.polyline) throw new Error("sluice gate must be a polyline");
  const drained = names(drains, "sluice drains");
  if (drained.length === 0) throw new Error("a sluice drains at least one water body");
  return { prop: "sluice", at: point(at, "sluice wheel"), drains: drained, floods: names(floods, "sluice floods"), gate };
}

export function tree(options) {
  return topple({ ...options, form: "tree" });
}

export function emplacement({ at, facing, arc: sweep = 120, capture = false, crew = false }) {
  const gun = { prop: "emplacement", at: point(at, "emplacement"), facing: point(facing, "emplacement facing"), arc: sweep, capture: Boolean(capture) || Boolean(crew) };
  return crew ? { ...gun, crew: true } : gun;
}

export function pipeline({ path, buried = [] }) {
  if (!path?.polyline) throw new Error("pipeline path must be a polyline");
  const spans = buried.map((span) => {
    if (!Array.isArray(span) || span.length !== 2 || !(span[0] >= 0) || !(span[1] > span[0])) {
      throw new Error(`a buried pipeline span is [from, to] in metres along the path, got ${JSON.stringify(span)}`);
    }
    return [span[0], span[1]];
  });
  return { prop: "pipeline", path, buried: spans };
}

export function turntable({ at, post, radius = null, axis = [1, 0], spin = 1, period = null }) {
  const [ax, ay] = point(axis, "turntable axis");
  if (ax === 0 && ay === 0) throw new Error("turntable axis must not be zero");
  if (radius !== null && !(radius > 0)) throw new Error(`turntable needs a positive radius, got ${radius}`);
  if (spin !== 1 && spin !== -1) throw new Error(`turntable spin is 1 or -1, got ${spin}`);
  if (period !== null && !(period > 0)) throw new Error(`turntable period must be positive, got ${period}`);
  return { prop: "turntable", at: point(at, "turntable"), post: point(post, "turntable post"), radius, axis: [ax, ay], spin, period };
}

export function crucible({ at, path, width = null, period = null, first = null }) {
  if (!path?.polyline) throw new Error("crucible channel must be a polyline");
  if (width !== null && !(width > 0)) throw new Error(`crucible channel needs a positive width, got ${width}`);
  if (period !== null && !(period > 0)) throw new Error(`crucible period must be positive, got ${period}`);
  if (first !== null && !(first >= 0)) throw new Error(`crucible first pour must not be negative, got ${first}`);
  return { prop: "crucible", at: point(at, "crucible"), path, width, period, first };
}

export function tide({ at, bars, quays = [], period = null, first = null }) {
  const opened = names(bars, "tide bars");
  if (opened.length === 0) throw new Error("a tide uncovers at least one sandbar");
  if (period !== null && !(period > 0)) throw new Error(`tide period must be positive, got ${period}`);
  if (first !== null && !(first >= 0)) throw new Error(`tide first ebb must not be negative, got ${first}`);
  return { prop: "tide", at: point(at, "tide gauge"), bars: opened, quays: names(quays, "tide quays"), period, first };
}

export function collapse({ path, side = 1, time }) {
  if (!path?.polyline && !path?.arc) throw new Error("a collapsing wall section follows a polyline or an arc");
  if (side !== 1 && side !== -1) throw new Error(`a collapsing wall falls to side 1 or -1, got ${side}`);
  if (!Number.isFinite(time) || time < 0) throw new Error(`a collapsing wall needs a time of zero or more seconds, got ${time}`);
  return { prop: "collapse", path, side, time };
}

export function freight({ path, sidings = [], length = null, speed = null, period = null, first = null }) {
  if (path?.polyline?.length !== 2) throw new Error("a goods train runs on one straight track of two points");
  if (sidings.some((s) => s?.polyline?.length !== 2)) throw new Error("a siding is one straight track of two points");
  for (const [name, v] of Object.entries({ length, speed, period })) if (v !== null && !(v > 0)) throw new Error(`freight ${name} must be positive, got ${v}`);
  if (first !== null && !(first >= 0)) throw new Error(`the first goods train must not come before the start, got ${first}`);
  return { prop: "freight", path, sidings: [...sidings], length, speed, period, first };
}

export function sandstorm({ heading, first }) {
  const [x, y] = point(heading, "sandstorm heading");
  if (x === 0 && y === 0) throw new Error("sandstorm heading must not be zero");
  if (first === undefined) return { storm: "sand", heading: [x, y] };
  if (!Number.isFinite(first) || first < 0) throw new Error("sandstorm first front must be a time of zero or more seconds");
  return { storm: "sand", heading: [x, y], first };
}

export function concealment(kind, shape) {
  return { cover: oneOf(kind, COVER_KINDS, "concealment kind"), shape };
}

export function canopy(shape) {
  return concealment("canopy", shape);
}

export function awning(shape) {
  return concealment("awning", shape);
}

export function smokeVent(shape) {
  return concealment("smoke-vent", shape);
}

export function fogBank(shape) {
  return concealment("fog", shape);
}

export function gate(name, at) {
  return { name, at: point(at, `gate ${name}`) };
}

export function objective(name, at, extra = {}) {
  const entry = { name, at: point(at, `objective ${name}`) };
  if (extra.facing) entry.facing = point(extra.facing, `objective ${name} facing`);
  for (const key of ["armor", "sp", "radius", "seconds", "form"]) {
    if (extra[key] !== undefined) entry[key] = extra[key];
  }
  return entry;
}

export function arena(spec) {
  const markers = spec.markers ?? {};
  return deepFreeze({
    level: spec.level,
    name: spec.name,
    biome: spec.biome,
    landmark: spec.landmark,
    tacticalIdea: spec.tacticalIdea,
    size: { w: spec.size.w, h: spec.size.h },
    outline: spec.outline,
    terrain: [...(spec.terrain ?? [])],
    solids: [...(spec.solids ?? [])],
    props: [...(spec.props ?? [])],
    cover: [...(spec.cover ?? [])],
    lamps: (spec.lamps ?? []).map((p) => point(p, "lamp")),
    ...(spec.weather ? { weather: spec.weather } : {}),
    markers: {
      start: point(markers.start, "start"),
      beacon: markers.beacon ? point(markers.beacon, "beacon") : null,
      ...(markers.secondBeacon ? { secondBeacon: point(markers.secondBeacon, "second beacon") } : {}),
      gates: [...(markers.gates ?? [])],
      perches: (markers.perches ?? []).map((p) => point(p, "perch")),
      supply: (markers.supply ?? []).map((p) => point(p, "supply")),
      objectives: [...(markers.objectives ?? [])],
      convoy: (markers.convoy ?? []).map((p) => point(p, "convoy")),
    },
    boss: spec.boss ? { gate: spec.boss.gate, floor: spec.boss.floor, ...(spec.boss.rail ? { rail: spec.boss.rail } : {}), ...(spec.boss.lake ? { lake: spec.boss.lake } : {}) } : null,
    ...(spec.look ? { look: spec.look } : {}),
  });
}
