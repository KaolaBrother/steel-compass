import { capsule, clipOutside, collapseSlab, crucibleSegments, deckPolygon, edgesOf, inChannel, inFall, maskOf, ringOf, shapePoints, turntableParapets, turntableTurns } from "./arena/compile.mjs";
import { applyDamage, breakableSolid, createBallistics, fireShell, refreshSolid, splash, splashBlocked } from "./ballistics.mjs";
import { circleContact, pointInPolygon, pointInShape, prepareShape, stepRotation, turnToward } from "./geom.mjs";
import { createWorld, heightAt, placeClear, tierAt } from "./kinematics.mjs";
import { createPlanner, lineCost, refreshNav } from "./nav.mjs";
import { freightCovers, freightCrushes, freightDone, liveRails, railParts } from "./rails.mjs";
import { ARENA, BURN, FIRE, GUNS, MASONRY, PROPS, SIM, TANK, UPGRADES } from "./tuning.mjs";
import { stormBand, stormCuts } from "./weather.mjs";

const DEG = Math.PI / 180;
const EPS = 1e-9;
const CHUNK_NEXT = Object.freeze({ whole: "cracked", cracked: "rubble", rubble: "cleared" });
const EMPLACEMENT_TURN = stepRotation(PROPS.emplacement.turnRate * DEG * SIM.dt);
const HOLD_COS = Math.cos(FIRE.holdCone * DEG);
const NAV_PAD = Math.max(ARENA.clearanceProbe, TANK.radius) + ARENA.navCell;
const TIDE_OPEN = Object.freeze(["low", "flooding"]);
const turned = { x: 0, y: 0 };
const touch = { nx: 0, ny: 0 };

function unit(x, y) {
  const l = Math.sqrt(x * x + y * y);
  return [x / l, y / l];
}

function clipInside(a, b, deck) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let enter = 0;
  let exit = 1;
  for (let i = 0; i < deck.n; i += 1) {
    const num = (deck.xs[i] - a[0]) * deck.nx[i] + (deck.ys[i] - a[1]) * deck.ny[i];
    const den = dx * deck.nx[i] + dy * deck.ny[i];
    if (den === 0) {
      if (num < 0) return null;
    } else if (den > 0) exit = Math.min(exit, num / den);
    else enter = Math.max(enter, num / den);
  }
  if (enter >= exit - EPS) return null;
  return [[a[0] + dx * enter, a[1] + dy * enter], [a[0] + dx * exit, a[1] + dy * exit]];
}

function onRing(ring, x, y) {
  for (const [a, b] of edgesOf(ring)) {
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const l2 = ex * ex + ey * ey;
    const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - a[0]) * ex + (y - a[1]) * ey) / l2));
    const dx = a[0] + ex * t - x;
    const dy = a[1] + ey * t - y;
    if (dx * dx + dy * dy <= 1e-12) return true;
  }
  return false;
}

function crosses(bank, deck) {
  const [x0, y0, x1, y1] = bank.capsule;
  return clipInside([x0, y0], [x1, y1], deck) !== null;
}

function markBanks(parts, banks, bodies, kept, prop, part) {
  for (const w of bodies) {
    if (w.depth !== "deep") continue;
    const ring = ringOf(w.shape);
    for (const bank of banks) {
      const [x0, y0, x1, y1] = bank.shape.capsule;
      const mx = (x0 + x1) / 2;
      const my = (y0 + y1) / 2;
      if (onRing(ring, mx, my) && !kept.some((other) => onRing(other, mx, my))) parts[bank.id] = { prop, part, dir: -1 };
    }
  }
}

function fallenShapes(p, dir) {
  const [dx, dy] = unit(p.falls[dir][0], p.falls[dir][1]);
  const length = PROPS.topple.length[p.form];
  const end = [p.at[0] + dx * length, p.at[1] + dy * length];
  if (p.becomes === "low-cover") return { shapes: [capsule([p.at, end], PROPS.topple.lowRadius)], height: "low", deck: null };
  if (p.becomes === "wall") return { shapes: [capsule([p.at, end], PROPS.topple.wallRadius)], height: "full", deck: null };
  const deck = deckPolygon(p.at, end, PROPS.topple.deckWidth);
  const r = PROPS.bridge.railRadius;
  return { shapes: [capsule([deck[0], deck[3]], r), capsule([deck[1], deck[2]], r)], height: PROPS.bridge.height, deck };
}

export function createWorldProps(compiled) {
  const solids = compiled.solids.map((s) => ({ ...s }));
  const props = compiled.props.map((p) => ({ ...p, solids: [...p.solids] }));
  const parts = solids.map(() => null);
  const baseHeight = solids.map((s) => s.height);
  const cuts = new Map();
  const terrain = createWorld({ solids: [], tiers: compiled.tiers, ramps: compiled.ramps, surfaces: compiled.surfaces });
  const add = (shape, material, height, tierMask, part) => {
    const id = solids.length;
    solids.push({ id, shape, material, height, tierMask, chunkOf: null });
    parts.push(part);
    baseHeight.push(height);
    return id;
  };
  const extra = (prop, shape, height, part) => {
    const id = add(shape, "prop", height, maskOf(terrain, shapePoints(shape)), part);
    props[prop].solids.push(id);
    return id;
  };

  const banks = compiled.solids.filter((s) => s.material === "water");
  const water = compiled.water.map((w) => ({ ...w }));
  const topples = [];
  const emplacements = [];
  const sluices = [];
  const tides = [];
  const turntables = [];
  const decks = [];
  const rails = [];
  for (const p of compiled.props) {
    for (const id of p.solids) parts[id] = { prop: p.id, part: p.kind === "bridge" ? "rail" : "body", dir: -1 };
    if (p.kind === "pipeline") p.sections.forEach((section, k) => {
      if (section.solid !== null) parts[section.solid] = { prop: p.id, part: "pipe", dir: -1, section: k };
    });
    if (p.kind === "topple") {
      const fallen = p.falls.map((_, dir) => {
        const { shapes, height, deck } = fallenShapes(p, dir);
        const ids = shapes.map((shape) => extra(p.id, shape, height, { prop: p.id, part: "fallen", dir }));
        const entry = { solids: ids, deck, cut: [], pieces: [] };
        if (deck) {
          const prepared = prepareShape({ polygon: deck });
          for (const bank of banks) {
            if (!crosses(bank.shape, prepared)) continue;
            entry.cut.push(bank.id);
            if (!cuts.has(bank.id)) cuts.set(bank.id, []);
            cuts.get(bank.id).push({ prop: p.id, dir });
            const [x0, y0, x1, y1] = bank.shape.capsule;
            for (const piece of clipOutside([x0, y0], [x1, y1], prepared)) {
              entry.pieces.push(add(capsule(piece, ARENA.bankRadius), "water", "none", bank.tierMask, { prop: p.id, part: "bank", dir }));
            }
          }
        }
        return entry;
      });
      topples[p.id] = { fallen };
    } else if (p.kind === "barrier" && p.trigger === "switch" && p.at) {
      extra(p.id, { circle: [p.at[0], p.at[1], PROPS.barrier.switchRadius] }, "full", { prop: p.id, part: "switch", dir: -1 });
    } else if (p.kind === "bridge") {
      const prepared = prepareShape({ polygon: p.deck });
      decks[p.id] = prepared;
      for (const w of compiled.water) {
        if (w.depth !== "deep") continue;
        const mask = maskOf(terrain, shapePoints(w.shape).slice(-1));
        for (const [a, b] of edgesOf(ringOf(w.shape))) {
          const piece = clipInside(a, b, prepared);
          if (piece) add(capsule(piece, ARENA.bankRadius), "water", "none", mask, { prop: p.id, part: "under", dir: -1 });
        }
      }
      if (p.drawbridge) extra(p.id, capsule([p.deck[0], p.deck[1]], PROPS.bridge.leafRadius), "full", { prop: p.id, part: "leaf", dir: -1 });
    } else if (p.kind === "sluice") {
      const byName = (name) => compiled.water.find((w) => w.name === name);
      const drains = p.drains.map(byName);
      const floods = p.floods.map(byName);
      const kept = compiled.water.filter((w) => w.depth === "deep" && !p.drains.includes(w.name)).map((w) => ringOf(w.shape));
      markBanks(parts, banks, drains, kept, p.id, "drain-bank");
      const decks = compiled.props.filter((q) => q.kind === "bridge").map((q) => prepareShape({ polygon: q.deck }));
      for (const w of floods) {
        if (w.depth === "deep") continue;
        const mask = maskOf(terrain, shapePoints(w.shape).slice(-1));
        let edges = edgesOf(ringOf(w.shape));
        for (const deck of decks) edges = edges.flatMap(([a, b]) => clipOutside(a, b, deck));
        for (const edge of edges) add(capsule(edge, ARENA.bankRadius), "water", "none", mask, { prop: p.id, part: "flood-bank", dir: -1 });
      }
      const gate = [];
      for (const seg of edgesOf(p.gate.polyline).slice(0, -1)) {
        gate.push(extra(p.id, capsule(seg, PROPS.sluice.gateRadius), "full", { prop: p.id, part: "gate", dir: -1 }));
      }
      sluices[p.id] = { drains: drains.map((w) => w.id), floods: floods.map((w) => w.id), gate };
    } else if (p.kind === "tide") {
      const byName = (name) => compiled.water.find((w) => w.name === name);
      const tidal = [...p.bars, ...p.quays];
      const kept = compiled.water.filter((w) => w.depth === "deep" && !tidal.includes(w.name)).map((w) => ringOf(w.shape));
      markBanks(parts, banks, tidal.map(byName), kept, p.id, "tide-bank");
      tides[p.id] = { bars: p.bars.map((n) => byName(n).id), quays: p.quays.map((n) => byName(n).id), drains: tidal.map((n) => byName(n).id), floods: [] };
    } else if (p.kind === "freight") {
      rails[p.id] = railParts(p.line).map((part, k) => ({ mid: part.mid, solid: extra(p.id, capsule([part.a, part.b], PROPS.freight.half), PROPS.freight.height, { prop: p.id, part: "car", dir: -1, section: k }) }));
    } else if (p.kind === "collapse") {
      for (const seg of collapseSlab(p)) extra(p.id, capsule(seg, PROPS.collapse.rubble), "low", { prop: p.id, part: "slab", dir: -1 });
    } else if (p.kind === "turntable") {
      const T = PROPS.turntable;
      const turns = turntableTurns();
      parts[p.solids[0]] = { prop: p.id, part: "post", dir: -1 };
      for (const id of p.solids.slice(1)) parts[id] = { prop: p.id, part: "parapet", dir: 0 };
      for (let k = 1; k < turns; k += 1) {
        for (const seg of turntableParapets(p, k)) extra(p.id, capsule(seg, T.parapetRadius), T.parapetHeight, { prop: p.id, part: "parapet", dir: k });
      }
      const steps = Math.round(T.travel / SIM.dt);
      const angle = (p.spin * T.step * DEG) / steps;
      turntables[p.id] = { turns, steps, cos: Math.cos(angle), sin: Math.sin(angle), rate: angle / SIM.dt, r2: p.radius * p.radius };
    } else if (p.kind === "emplacement") {
      const [fx, fy] = unit(p.facing[0], p.facing[1]);
      const pad = PROPS.emplacement.radius + PROPS.emplacement.padOffset;
      emplacements[p.id] = { fx, fy, cos: Math.cos((p.arc / 2) * DEG), pad: [p.at[0] - fx * pad, p.at[1] - fy * pad], own: new Set(p.solids), clear: null };
    }
  }

  const cover = compiled.cover.map((c) => ({ ...c, active: 1 }));
  const arena = { ...compiled, solids, props, water, cover };
  const planner = createPlanner(arena);
  const world = planner.world;
  for (let id = compiled.solids.length; id < solids.length; id += 1) {
    planner.active[id] = 0;
    world.masks[id] = 0;
  }
  if (rails.length > 0) planner.grounded = (id) => planner.active[id] === 1 && parts[id]?.part !== "car";
  for (const em of emplacements) if (em) em.clear = (k) => planner.isActive(k) && !em.own.has(k);
  return {
    compiled,
    arena,
    planner,
    world,
    ballistics: createBallistics(arena, world),
    parts,
    baseHeight,
    cuts,
    topples,
    emplacements,
    sluices,
    tides,
    turntables,
    decks,
    rails,
    isActive: planner.isActive,
  };
}

function initialProp(p) {
  const base = { id: p.id, kind: p.kind, t: 0 };
  if (p.kind === "barrel") return { ...base, state: "idle", fuse: null };
  if (p.kind === "ammo-dump") return { ...base, state: "intact", hits: 0 };
  if (p.kind === "topple") return { ...base, state: "standing", dir: -1 };
  if (p.kind === "barrier") return { ...base, state: p.open ? "open" : "closed" };
  if (p.kind === "bridge") return { ...base, state: p.drawbridge ? "lowered" : "intact", sp: PROPS.bridge.sp };
  if (p.kind === "emplacement") {
    const [fx, fy] = unit(p.facing[0], p.facing[1]);
    const gun = { ...base, state: "active", faction: "enemy", sp: PROPS.emplacement.sp, ax: fx, ay: fy, reload: 0, hold: 0, holder: null };
    return p.crew ? { ...gun, manned: false } : gun;
  }
  if (p.kind === "sluice") return { ...base, state: "idle" };
  if (p.kind === "pipeline") return { ...base, state: "intact", tick: null, sections: p.sections.map(() => ({ state: "intact", due: null, fire: null })) };
  if (p.kind === "turntable") return { ...base, state: "idle", index: 0, left: 0 };
  if (p.kind === "crucible") return { ...base, state: "cool", next: p.first };
  if (p.kind === "tide") return { ...base, state: "high", next: p.first };
  if (p.kind === "collapse") return { ...base, state: "standing" };
  if (p.kind === "freight") return { ...base, state: "clear", next: p.first };
  throw new Error(`unknown prop ${p.id}: ${p.kind}`);
}

export function createWorldPropsState(ctx, { seed = 1 } = {}) {
  const state = {
    step: 0,
    worldRevision: 0,
    sightRevision: 0,
    rng: seed >>> 0,
    nextFire: 1,
    chunks: ctx.compiled.chunks.map((c) => ({ id: c.id, state: "whole", hits: 0 })),
    props: ctx.compiled.props.map(initialProp),
    cover: ctx.compiled.cover.map((c) => ({ id: c.id, kind: c.kind, state: "intact", t: 0 })),
    fires: [],
    broken: [],
  };
  if (ctx.compiled.weather?.storm) state.storm = stormBand(ctx.compiled.weather.storm, 0);
  syncWorldProps(ctx, state);
  return state;
}

export function sluiceDrained(p) {
  return p.state === "drained" || p.state === "filling";
}

function deckOpen(p) {
  return p.state === "intact" || p.state === "lit" || p.state === "lowered" || p.state === "raising";
}

function wanted(ctx, state, id) {
  const solid = ctx.arena.solids[id];
  if (state.broken.includes(id)) return null;
  if (solid.chunkOf !== null) {
    const c = state.chunks[solid.chunkOf].state;
    return c === "cleared" ? null : c === "rubble" ? "low" : ctx.baseHeight[id];
  }
  const cut = ctx.cuts.get(id);
  if (cut) {
    for (const c of cut) {
      const p = state.props[c.prop];
      if (p.state === "fallen" && p.dir === c.dir) return null;
    }
  }
  const part = ctx.parts[id];
  if (!part) return ctx.baseHeight[id];
  const p = state.props[part.prop];
  const base = ctx.baseHeight[id];
  switch (part.part) {
    case "body":
      if (p.kind === "barrel" || p.kind === "ammo-dump") return p.state === "spent" ? null : base;
      if (p.kind === "topple") return p.state === "fallen" ? null : base;
      if (p.kind === "barrier") return p.state === "closed" ? base : null;
      if (p.kind === "emplacement") return p.state === "destroyed" ? "low" : base;
      return base;
    case "drain-bank":
      return sluiceDrained(p) ? null : base;
    case "flood-bank":
    case "gate":
      return sluiceDrained(p) ? base : null;
    case "fallen":
    case "bank":
      return p.state === "fallen" && p.dir === part.dir ? base : null;
    case "rail":
      return deckOpen(p) ? base : null;
    case "under":
      return deckOpen(p) ? null : base;
    case "leaf":
      return p.state === "raised" || p.state === "lowering" ? base : null;
    case "parapet":
      return p.state === "idle" && p.index === part.dir ? base : null;
    case "tide-bank":
      return tideOpen(p) ? null : base;
    case "slab":
      return p.state === "fallen" ? base : null;
    default:
      return base;
  }
}

function syncFlames(ctx, state) {
  for (const p of ctx.arena.props) {
    if (p.kind !== "pipeline") continue;
    const flames = [];
    state.props[p.id].sections.forEach((section, k) => {
      if (section.state === "burning") flames.push(k);
    });
    p.flames = flames;
  }
}

function syncDecks(ctx, state) {
  for (const p of ctx.arena.props) {
    if (p.kind !== "topple") continue;
    const s = state.props[p.id];
    const fallen = s.state === "fallen" ? ctx.topples[p.id].fallen[s.dir] : null;
    if (fallen?.deck) {
      p.deck = fallen.deck;
      p.deckSolid = fallen.solids[0];
    } else {
      delete p.deck;
      delete p.deckSolid;
    }
  }
}

export function crucibleMolten(s) {
  return s.state === "warning" || s.state === "pouring";
}

function syncMolten(ctx, state) {
  let any = false;
  for (const p of ctx.arena.props) {
    if (p.kind !== "crucible") continue;
    p.molten = crucibleMolten(state.props[p.id]);
    if (p.molten) any = true;
  }
  return any;
}

function syncSpins(ctx, state) {
  const spins = [];
  ctx.turntables.forEach((tt, id) => {
    if (!tt) return;
    const s = state.props[id];
    if (s.state !== "turning" || s.left <= 0) return;
    const [x, y] = ctx.arena.props[id].at;
    spins.push({ prop: id, x, y, r2: tt.r2, cos: tt.cos, sin: tt.sin, rate: tt.rate });
  });
  ctx.world.spins = spins;
}

export function tideOpen(s) {
  return TIDE_OPEN.includes(s.state);
}

function syncWater(ctx, state) {
  ctx.sluices.forEach((sl, id) => {
    if (!sl) return;
    const drained = sluiceDrained(state.props[id]);
    for (const w of sl.drains) ctx.arena.water[w].depth = drained ? "dry" : ctx.compiled.water[w].depth;
    for (const w of sl.floods) ctx.arena.water[w].depth = drained ? "deep" : ctx.compiled.water[w].depth;
  });
  ctx.tides.forEach((td, id) => {
    if (!td) return;
    const s = state.props[id];
    const open = tideOpen(s);
    for (const w of td.bars) ctx.arena.water[w].depth = open ? "dry" : ctx.compiled.water[w].depth;
    for (const w of td.quays) ctx.arena.water[w].depth = open ? "ford" : ctx.compiled.water[w].depth;
    for (const w of td.drains) ctx.arena.water[w].rising = s.state === "flooding";
  });
}

function syncDanger(ctx, state) {
  let any = false;
  for (const p of ctx.arena.props) {
    if (p.kind === "collapse") {
      p.warning = state.props[p.id].state === "warning";
      if (p.warning) any = true;
    } else if (p.kind === "tide" && state.props[p.id].state === "flooding") any = true;
  }
  return any;
}

function syncRails(ctx, state) {
  if (ctx.rails.length === 0) return;
  const time = state.step * SIM.dt;
  ctx.rails.forEach((parts, id) => {
    const q = ctx.arena.props[id];
    const s = state.props[id];
    for (const part of parts) {
      const on = freightCovers(q, s, part.mid, time) ? 1 : 0;
      ctx.planner.active[part.solid] = on;
      ctx.world.masks[part.solid] = on ? ctx.arena.solids[part.solid].tierMask : 0;
    }
  });
  ctx.planner.rails = liveRails(ctx.arena.props, state, time);
}

function grow(rect, box) {
  if (!rect) return box;
  return [Math.min(rect[0], box[0]), Math.min(rect[1], box[1]), Math.max(rect[2], box[2]), Math.max(rect[3], box[3])];
}

function shapeBox(shape, pad) {
  const pts = shapePoints(shape);
  let box = null;
  for (const [x, y] of pts) box = grow(box, [x - pad, y - pad, x + pad, y + pad]);
  if (shape.circle) {
    const [x, y, r] = shape.circle;
    box = grow(box, [x - r - pad, y - r - pad, x + r + pad, y + r + pad]);
  }
  return box;
}

function apply(ctx, state, ids, pad) {
  const { planner, world } = ctx;
  const solids = ctx.arena.solids;
  let rect = null;
  for (const id of ids) {
    const height = wanted(ctx, state, id);
    const on = height === null ? 0 : 1;
    let changed = false;
    if (planner.active[id] !== on) {
      planner.active[id] = on;
      world.masks[id] = on ? solids[id].tierMask : 0;
      changed = true;
    }
    if (height !== null && solids[id].height !== height) {
      solids[id].height = height;
      refreshSolid(ctx.ballistics, id);
      changed = true;
    }
    if (!changed) continue;
    const b = world.shapes[id];
    const r = Math.max(NAV_PAD, pad);
    if (!rect) rect = [b.minX - r, b.minY - r, b.maxX + r, b.maxY + r];
    else {
      rect[0] = Math.min(rect[0], b.minX - r);
      rect[1] = Math.min(rect[1], b.minY - r);
      rect[2] = Math.max(rect[2], b.maxX + r);
      rect[3] = Math.max(rect[3], b.maxY + r);
    }
  }
  return rect;
}

export function syncWorldProps(ctx, state) {
  syncDecks(ctx, state);
  syncWater(ctx, state);
  hardenChunks(ctx, state);
  for (const c of state.cover) ctx.arena.cover[c.id].active = c.state === "burned" ? 0 : 1;
  ctx.planner.storm = state.storm ?? null;
  const all = ctx.arena.solids.map((_, id) => id).filter((id) => ctx.parts[id]?.part !== "car");
  const rect = apply(ctx, state, all, PROPS.ammoDump.blast + ARENA.navCell);
  const flamed = ctx.arena.props.some((p) => p.kind === "pipeline" && state.props[p.id].state !== "intact");
  syncFlames(ctx, state);
  const molten = syncMolten(ctx, state);
  const danger = syncDanger(ctx, state);
  syncSpins(ctx, state);
  syncRails(ctx, state);
  if (flamed || molten || danger) refreshNav(ctx.planner, null);
  else if (rect) refreshNav(ctx.planner, rect);
}

function commitMolten(ctx, state, q) {
  syncMolten(ctx, state);
  const r = q.width / 2 + TANK.radius + NAV_PAD;
  let rect = null;
  for (const [a, b] of crucibleSegments(q)) {
    const box = [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r];
    rect = rect ? [Math.min(rect[0], box[0]), Math.min(rect[1], box[1]), Math.max(rect[2], box[2]), Math.max(rect[3], box[3])] : box;
  }
  refreshNav(ctx.planner, rect);
  state.worldRevision += 1;
  return state.worldRevision;
}

function commitArea(ctx, state, ids, area) {
  syncDecks(ctx, state);
  syncWater(ctx, state);
  syncDanger(ctx, state);
  refreshNav(ctx.planner, grow(apply(ctx, state, ids, 0), area));
  state.worldRevision += 1;
  return state.worldRevision;
}

function tideArea(ctx, q) {
  let rect = null;
  for (const w of ctx.tides[q.id].drains) rect = grow(rect, shapeBox(ctx.arena.water[w].shape, NAV_PAD));
  return rect;
}

function fallArea(q) {
  const r = ARENA.wallRadius.masonry + PROPS.collapse.reach + TANK.radius + NAV_PAD;
  let rect = null;
  for (const [a, b] of q.sections) rect = grow(rect, [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r]);
  return rect;
}

function commitFlames(ctx, state, q, k) {
  syncFlames(ctx, state);
  const { a, b } = q.sections[k];
  const r = PROPS.pipeline.fire + NAV_PAD;
  refreshNav(ctx.planner, [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r]);
  state.worldRevision += 1;
  return state.worldRevision;
}

function ignite(ctx, state, q, s, k, when, events, at) {
  const section = s.sections[k];
  if (section.state !== "intact") return;
  const { a, b } = q.sections[k];
  const x = (a[0] + b[0]) / 2;
  const y = (a[1] + b[1]) / 2;
  section.state = "burning";
  section.due = null;
  if (s.state === "intact") {
    setState(s, "burning");
    s.tick = when;
    triggered(events, at, s, { x, y, section: k });
  }
  const fire = { id: state.nextFire, x, y, radius: PROPS.pipeline.fire, until: when + PROPS.pipeline.burn, tick: when, pipe: q.id, section: k };
  state.nextFire += 1;
  section.fire = fire.id;
  state.fires.push(fire);
  const due = when + PROPS.pipeline.spread;
  for (const j of [k - 1, k + 1]) {
    const next = s.sections[j];
    if (!next || next.state !== "intact") continue;
    if (next.due === null || next.due > due) next.due = due;
  }
  events.push({ type: "fire-started", at, fire: fire.id, prop: q.id, x, y, radius: fire.radius, until: fire.until, section: k, revision: commitFlames(ctx, state, q, k) });
}

function burnOut(ctx, state, fire, events, at) {
  const q = ctx.arena.props[fire.pipe];
  const s = state.props[fire.pipe];
  const section = s.sections[fire.section];
  section.state = "burnt";
  section.fire = null;
  const revision = commitFlames(ctx, state, q, fire.section);
  events.push({ type: "fire-ended", at, fire: fire.id, x: fire.x, y: fire.y, prop: q.id, section: fire.section, revision });
  if (s.sections.some((c) => c.state === "burning" || c.due !== null)) return;
  setState(s, "spent");
  s.tick = null;
  settled(events, at, s, null, { x: fire.x, y: fire.y });
}

function burnPipeline(state, q, tanks, events, at, time) {
  const reach = PROPS.pipeline.fire + TANK.radius;
  for (const tank of tanks) {
    if (!live(tank)) continue;
    let near = null;
    let best = reach * reach;
    for (const fire of state.fires) {
      if (fire.pipe !== q.id || time >= fire.until - EPS) continue;
      const d = dist2(tank, fire.x, fire.y);
      if (d <= best) {
        best = d;
        near = fire;
      }
    }
    if (near) applyDamage(tank, BURN.damage, events, { at, x: near.x, y: near.y, cause: "fire", zone: null, shell: null, source: "prop", owner: `fire:${near.id}` });
  }
}

function stepPipelines(ctx, state, tanks, events, at, time) {
  for (const q of ctx.arena.props) {
    if (q.kind !== "pipeline") continue;
    const s = state.props[q.id];
    if (s.state !== "burning") continue;
    for (;;) {
      let next = -1;
      s.sections.forEach((c, k) => {
        if (c.state !== "intact" || c.due === null || c.due > time + EPS) return;
        if (next < 0 || c.due < s.sections[next].due) next = k;
      });
      if (next < 0) break;
      ignite(ctx, state, q, s, next, s.sections[next].due, events, at);
    }
    if (time >= s.tick - EPS) {
      s.tick += BURN.interval;
      burnPipeline(state, q, tanks, events, at, time);
    }
  }
}

function commit(ctx, state, ids, pad = 0) {
  syncDecks(ctx, state);
  syncWater(ctx, state);
  const rect = apply(ctx, state, ids, pad);
  if (!rect) return null;
  refreshNav(ctx.planner, rect);
  state.worldRevision += 1;
  state.sightRevision += 1;
  return state.worldRevision;
}

function commitCover(ctx, state, id) {
  const cover = ctx.arena.cover[id];
  if (!cover || cover.active === 0) return null;
  cover.active = 0;
  ctx.planner.revision += 1;
  state.worldRevision += 1;
  state.sightRevision += 1;
  return state.worldRevision;
}

function propSolids(ctx, id) {
  const out = [];
  ctx.parts.forEach((part, solid) => {
    if (part && part.prop === id) out.push(solid);
  });
  const topple = ctx.topples[id];
  if (topple) for (const f of topple.fallen) out.push(...f.cut);
  return out;
}

function random(state) {
  let t = (state.rng + 0x6d2b79f5) >>> 0;
  state.rng = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function dist2(tank, x, y) {
  const dx = tank.x - x;
  const dy = tank.y - y;
  return dx * dx + dy * dy;
}

function pointSegmentDistance2(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + dx * t - px;
  const y = ay + dy * t - py;
  return x * x + y * y;
}

function distanceToShape(shape, x, y) {
  if (shape.circle) {
    const [cx, cy, r] = shape.circle;
    return Math.max(0, Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) - r);
  }
  if (shape.capsule) {
    const [x0, y0, x1, y1, r] = shape.capsule;
    return Math.max(0, Math.sqrt(pointSegmentDistance2(x, y, x0, y0, x1, y1)) - r);
  }
  const ring = shape.polygon;
  if (pointInPolygon(ring, x, y)) return 0;
  let best = Infinity;
  for (let i = 0; i < ring.length; i += 1) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[(i + 1) % ring.length];
    const d2 = pointSegmentDistance2(x, y, ax, ay, bx, by);
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

function live(tank) {
  return tank.sp > 0;
}

function kill(tank, cause, events, info) {
  if (!live(tank)) return false;
  return applyDamage(tank, tank.sp * (tank.tough ?? 1), events, { zone: null, shell: null, ...info, cause });
}

function settled(events, at, p, revision, extra = {}) {
  events.push({ type: "prop-settled", at, prop: p.id, kind: p.kind, state: p.state, revision, ...extra });
}

function triggered(events, at, p, extra = {}) {
  events.push({ type: "prop-triggered", at, prop: p.id, kind: p.kind, state: p.state, ...extra });
}

function propAt(q) {
  if (Array.isArray(q.path) && q.path.length > 0) return q.path[Math.floor((q.path.length - 1) / 2)];
  if (Array.isArray(q.at)) return q.at;
  if (Array.isArray(q.from) && Array.isArray(q.to)) return [(q.from[0] + q.to[0]) / 2, (q.from[1] + q.to[1]) / 2];
  return null;
}

function propPos(q, extra = {}) {
  const at = propAt(q);
  return at === null ? extra : { x: at[0], y: at[1], ...extra };
}

function setState(p, next) {
  p.state = next;
  p.t = 0;
}

function chunkEvent(ctx, state, c, events, at) {
  const chunk = ctx.compiled.chunks[c.id];
  const x = (chunk.a[0] + chunk.b[0]) / 2;
  const y = (chunk.a[1] + chunk.b[1]) / 2;
  const info = { at, chunk: c.id, run: chunk.run, x, y, state: c.state };
  if (c.state === "cracked") events.push({ type: "chunk-cracked", ...info, revision: null });
  else if (c.state === "rubble") events.push({ type: "chunk-collapsed", ...info, revision: commit(ctx, state, [chunk.solid]) });
  else events.push({ type: "chunk-cleared", ...info, revision: commit(ctx, state, [chunk.solid]) });
}

function fortified(state, id) {
  return state.fortify !== undefined && state.fortify !== null && state.fortify.chunks.includes(id);
}

function hardenChunks(ctx, state) {
  const solids = ctx.arena.solids;
  for (const chunk of ctx.compiled.chunks) {
    const material = fortified(state, chunk.id) ? "steel" : ctx.compiled.solids[chunk.solid].material;
    if (solids[chunk.solid].material !== material) solids[chunk.solid].material = material;
  }
}

function raiseFortified(ctx, state, tanks, events, at) {
  const raised = [];
  for (const id of state.fortify.chunks) {
    const c = state.chunks[id];
    if (c.state === "whole") continue;
    const solid = ctx.compiled.chunks[id].solid;
    if (tanks.some((tank) => live(tank) && overlaps(ctx, [solid], tank))) continue;
    c.state = "whole";
    c.hits = 0;
    raised.push(id);
  }
  if (raised.length === 0) return;
  const revision = commit(ctx, state, raised.map((id) => ctx.compiled.chunks[id].solid));
  for (const id of raised) {
    const chunk = ctx.compiled.chunks[id];
    events.push({ type: "chunk-raised", at, chunk: id, run: chunk.run, x: (chunk.a[0] + chunk.b[0]) / 2, y: (chunk.a[1] + chunk.b[1]) / 2, state: "whole", revision });
  }
}

export function fortifyChunks(ctx, state, ids, until, tanks, events, at) {
  const chunks = ids.filter((id) => ctx.compiled.chunks[id] !== undefined);
  if (chunks.length === 0) return false;
  const merged = state.fortify ? [...new Set([...state.fortify.chunks, ...chunks])].sort((a, b) => a - b) : [...chunks].sort((a, b) => a - b);
  state.fortify = { chunks: merged, until: Math.max(until, state.fortify?.until ?? until) };
  hardenChunks(ctx, state);
  events.push({ type: "wall-kind-changed", at, chunks: [...chunks], kind: "steel", until: state.fortify.until });
  raiseFortified(ctx, state, tanks, events, at);
  return true;
}

function stepFortify(ctx, state, tanks, events, at, time) {
  if (!state.fortify) return;
  if (time >= state.fortify.until - EPS) {
    const chunks = state.fortify.chunks;
    state.fortify = null;
    hardenChunks(ctx, state);
    events.push({ type: "wall-kind-changed", at, chunks, kind: "masonry", until: null });
    return;
  }
  raiseFortified(ctx, state, tanks, events, at);
}

export function flattenChunks(ctx, state, ids, events, at, by = null) {
  const cleared = [];
  for (const id of ids) {
    const c = state.chunks[id];
    if (!c || c.state === "cleared" || fortified(state, id)) continue;
    c.state = "cleared";
    c.hits = 0;
    cleared.push(id);
  }
  if (cleared.length === 0) return [];
  const revision = commit(ctx, state, cleared.map((id) => ctx.compiled.chunks[id].solid));
  for (const id of cleared) {
    const chunk = ctx.compiled.chunks[id];
    events.push({ type: "chunk-cleared", at, chunk: id, run: chunk.run, x: (chunk.a[0] + chunk.b[0]) / 2, y: (chunk.a[1] + chunk.b[1]) / 2, state: "cleared", by, revision });
  }
  return cleared;
}

function hitChunk(ctx, state, id, events, at, he, breach) {
  const c = state.chunks[id];
  if (c.state === "cleared" || fortified(state, id)) return;
  if (breach === true) {
    c.hits = 0;
    c.state = "cleared";
    chunkEvent(ctx, state, c, events, at);
    return;
  }
  if (he === true) {
    c.hits = 0;
    c.state = c.state === "rubble" ? "cleared" : "rubble";
    chunkEvent(ctx, state, c, events, at);
    return;
  }
  c.hits += 1;
  if (c.hits < MASONRY.hits[c.state]) return;
  c.hits = 0;
  c.state = CHUNK_NEXT[c.state];
  chunkEvent(ctx, state, c, events, at);
}

function breakSolid(ctx, state, id, events, at) {
  if (state.broken.includes(id) || !breakableSolid(ctx.ballistics, id)) return;
  state.broken.push(id);
  const solid = ctx.arena.solids[id];
  const [x0, y0, x1, y1] = shapeBox(solid.shape, 0);
  events.push({ type: "solid-broken", at, solid: id, material: solid.material, x: (x0 + x1) / 2, y: (y0 + y1) / 2, revision: commit(ctx, state, [id]) });
}

function blastProps(ctx, state, tanks, shells, from, x, y, blast, when, events, at, by) {
  for (const q of ctx.arena.props) {
    if (q.id === from) continue;
    const s = state.props[q.id];
    if (q.kind !== "barrel" && q.kind !== "ammo-dump") continue;
    if (s.state === "spent") continue;
    const [qx, qy] = q.at;
    const d2 = (qx - x) * (qx - x) + (qy - y) * (qy - y);
    if (d2 > blast * blast) continue;
    if (splashBlocked(ctx.ballistics, x, y, qx, qy, ctx.isActive)) continue;
    if (q.kind === "barrel") {
      const due = when + PROPS.barrel.chain;
      if (s.state === "idle") {
        setState(s, "fused");
        s.by = by?.id ?? null;
      }
      if (s.fuse === null || s.fuse > due) s.fuse = due;
    } else hitDump(ctx, state, tanks, shells, q, s, events, at, by);
  }
}

function explode(ctx, state, tanks, shells, q, s, events, at, when, by = null) {
  const table = q.kind === "barrel" ? PROPS.barrel : PROPS.ammoDump;
  const demo = by?.mods?.demolition ?? 0;
  const blast = table.blast * (1 + UPGRADES.demolition.reach * demo);
  const [x, y] = q.at;
  setState(s, "spent");
  s.fuse = null;
  triggered(events, at, s, { x, y, blast });
  const revision = commit(ctx, state, propSolids(ctx, q.id), blast + ARENA.navCell);
  settled(events, at, s, revision, { x, y });
  splash(ctx.ballistics, tanks, x, y, blast, table.damage, events, {
    at,
    source: "prop",
    owner: `prop:${q.id}`,
    exclude: demo ? by.id : null,
    by: by?.id ?? null,
    active: ctx.isActive,
  });
  if (q.kind === "barrel") {
    const fire = { id: state.nextFire, x, y, radius: BURN.radius, until: when + BURN.time, tick: when };
    state.nextFire += 1;
    state.fires.push(fire);
    events.push({ type: "fire-started", at, fire: fire.id, prop: q.id, x, y, radius: fire.radius, until: fire.until });
  } else cookOff(ctx, state, shells, q, events, at);
  blastProps(ctx, state, tanks, shells, q.id, x, y, blast, when, events, at, by);
}

function cookOff(ctx, state, shells, q, events, at) {
  const table = PROPS.ammoDump.cookOff;
  const [x, y] = q.at;
  const shooter = { id: `prop:${q.id}`, faction: "neutral", gun: "light", x, y, tx: 1, ty: 0, h: heightAt(ctx.world, x, y), tier: tierAt(ctx.world, x, y) };
  for (let k = 0; k < table.shells; k += 1) {
    let dx = 0;
    let dy = 0;
    let d2 = 0;
    while (d2 <= table.spread * table.spread || d2 > 1) {
      dx = 2 * random(state) - 1;
      dy = 2 * random(state) - 1;
      d2 = dx * dx + dy * dy;
    }
    const shell = fireShell(shells, shooter, events, { at, dx, dy, speed: table.speed, damage: table.damage });
    shell.bounces = table.bounces;
  }
}

function hitDump(ctx, state, tanks, shells, q, s, events, at, by = null) {
  if (s.state === "spent") return;
  s.hits += 1;
  if (s.hits >= PROPS.ammoDump.hits) explode(ctx, state, tanks, shells, q, s, events, at, at, by);
  else {
    setState(s, "damaged");
    triggered(events, at, s, { x: q.at[0], y: q.at[1] });
  }
}

function nearestFall(p, hx, hy) {
  let best = 0;
  let bestDot = -Infinity;
  p.falls.forEach(([fx, fy], k) => {
    const l = Math.sqrt(fx * fx + fy * fy);
    const d = (hx * fx + hy * fy) / l;
    if (d > bestDot) {
      bestDot = d;
      best = k;
    }
  });
  return best;
}

function onRoad(ctx, q, road) {
  if (!road) return false;
  const deck = ctx.decks[q.id];
  for (let k = road.leg; k < road.path.length - 1; k += 1) {
    if (clipInside(road.path[k], road.path[k + 1], deck)) return true;
  }
  return false;
}

function hitProp(ctx, state, tanks, shells, e, events, at, road) {
  const part = ctx.parts[e.solid];
  if (!part) return;
  const q = ctx.arena.props[part.prop];
  const s = state.props[part.prop];
  const by = tanks.find((t) => t.id === e.owner) ?? null;
  if (q.kind === "barrel" && part.part === "body") {
    if (s.state !== "spent") explode(ctx, state, tanks, shells, q, s, events, at, at, by);
  } else if (q.kind === "ammo-dump" && part.part === "body") {
    hitDump(ctx, state, tanks, shells, q, s, events, at, by);
  } else if (q.kind === "topple" && part.part === "body" && s.state === "standing") {
    s.dir = nearestFall(q, e.heading.x, e.heading.y);
    s.by = by?.id ?? null;
    setState(s, "creaking");
    triggered(events, at, s, { x: q.at[0], y: q.at[1], dir: s.dir });
  } else if (q.kind === "barrier" && part.part === "switch") {
    if (s.state === "open") closeBarrier(q, s, events, at);
    else openBarrier(ctx, state, q, s, events, at);
  } else if (q.kind === "bridge" && part.part === "rail") {
    if (q.drawbridge) {
      if (s.state === "lowered") {
        setState(s, "raising");
        triggered(events, at, s, propPos(q));
      }
    } else if (s.state === "intact" && q.mined !== true && !onRoad(ctx, q, road)) {
      s.sp = Math.max(0, s.sp - (e.damage ?? 0));
      if (s.sp === 0) collapseBridge(ctx, state, tanks, q, s, events, at, "destroyed");
    }
  } else if (q.kind === "sluice" && part.part === "body" && s.state === "idle") {
    setState(s, "draining");
    s.by = by?.id ?? null;
    triggered(events, at, s, { x: q.at[0], y: q.at[1] });
  } else if (q.kind === "bridge" && part.part === "leaf" && s.state === "raised") {
    setState(s, "lowering");
    triggered(events, at, s, propPos(q));
  } else if (q.kind === "turntable" && part.part === "post" && s.state === "idle") {
    startTurn(ctx, state, q, s, events, at, by);
  } else if (q.kind === "pipeline" && part.part === "pipe") {
    ignite(ctx, state, q, s, part.section, at, events, at);
  } else if (q.kind === "emplacement" && part.part === "body" && s.state === "active") {
    const em = ctx.emplacements[q.id];
    if (-(e.heading.x * em.fx + e.heading.y * em.fy) >= em.cos) return;
    s.sp = Math.max(0, s.sp - (e.damage ?? 0));
    if (s.sp > 0) return;
    setState(s, "destroyed");
    triggered(events, at, s, { x: q.at[0], y: q.at[1] });
    settled(events, at, s, commit(ctx, state, propSolids(ctx, q.id)), { x: q.at[0], y: q.at[1] });
  }
}

function startTurn(ctx, state, q, s, events, at, by = null) {
  setState(s, "turning");
  s.left = ctx.turntables[q.id].steps;
  s.by = by?.id ?? null;
  triggered(events, at, s, { x: q.at[0], y: q.at[1], index: s.index, spin: q.spin, revision: commit(ctx, state, propSolids(ctx, q.id)) });
}

function stepTurntableCarry(ctx, state, events, at) {
  ctx.turntables.forEach((tt, id) => {
    if (!tt) return;
    const s = state.props[id];
    if (s.state !== "turning") return;
    if (s.left > 0) s.left -= 1;
    if (s.left > 0) return;
    const q = ctx.arena.props[id];
    s.index = (s.index + q.spin + tt.turns) % tt.turns;
    setState(s, "idle");
    s.by = null;
    settled(events, at, s, commit(ctx, state, propSolids(ctx, q.id)), { x: q.at[0], y: q.at[1], index: s.index });
  });
}

function stepTurntable(ctx, state, q, s, events, at) {
  if (q.period !== null && s.state === "idle" && s.t >= q.period - EPS) startTurn(ctx, state, q, s, events, at);
}

export function turntableAngle(q, s) {
  const T = PROPS.turntable;
  const steps = Math.round(T.travel / SIM.dt);
  const base = s.index * T.step;
  if (s.state !== "turning") return base * DEG;
  return (base + (q.spin * T.step * (steps - s.left)) / steps) * DEG;
}

function pour(ctx, q, s, tanks, events, at) {
  for (const tank of tanks) {
    if (!live(tank) || !inChannel(q, tank.x, tank.y)) continue;
    kill(tank, "pour", events, { at, x: tank.x, y: tank.y, source: "prop", owner: `prop:${q.id}` });
  }
}

function stepCrucible(ctx, state, tanks, q, s, events, at, time) {
  const C = PROPS.crucible;
  const pos = { x: q.at[0], y: q.at[1] };
  if (s.state === "cool" && time >= s.next - C.warn - EPS) {
    setState(s, "warning");
    triggered(events, at, s, { ...pos, until: s.next, revision: commitMolten(ctx, state, q) });
  }
  if (s.state === "warning" && time >= s.next - EPS) {
    setState(s, "pouring");
    triggered(events, at, s, { ...pos, until: s.next + C.pour });
  }
  if (s.state === "pouring") {
    if (time >= s.next + C.pour - EPS) {
      setState(s, "cooling");
      s.next += q.period;
      settled(events, at, s, commitMolten(ctx, state, q), pos);
    } else pour(ctx, q, s, tanks, events, at);
  }
  if (s.state === "cooling" && s.t >= C.cool - EPS) setState(s, "cool");
}

export function crucibleClock(q, s, time) {
  const C = PROPS.crucible;
  if (s.state === "pouring") return { pouring: true, seconds: Math.max(0, s.next + C.pour - time), total: C.pour };
  const total = s.next - q.period < 0 ? q.first : q.period;
  return { pouring: false, seconds: Math.max(0, s.next - time), total };
}

function openBarrier(ctx, state, q, s, events, at) {
  if (s.state === "open") return;
  const was = s.state;
  setState(s, "open");
  triggered(events, at, s, propPos(q, { trigger: q.trigger }));
  if (was === "closed") settled(events, at, s, commit(ctx, state, propSolids(ctx, q.id)), propPos(q));
}

function closeBarrier(q, s, events, at) {
  if (s.state !== "open") return;
  setState(s, "closing");
  triggered(events, at, s, propPos(q, { trigger: q.trigger }));
}

function onDeck(deck, tank) {
  return pointInPolygon(deck, tank.x, tank.y);
}

function reachBank(world, q, tank) {
  const [near, far] = dist2(tank, q.from[0], q.from[1]) <= dist2(tank, q.to[0], q.to[1]) ? [q.from, q.to] : [q.to, q.from];
  const length = Math.hypot(near[0] - far[0], near[1] - far[1]);
  tank.x = near[0] + ((near[0] - far[0]) / length) * TANK.radius * 1.5;
  tank.y = near[1] + ((near[1] - far[1]) / length) * TANK.radius * 1.5;
  tank.vx = 0;
  tank.vy = 0;
  placeClear(world, tank);
}

function collapseBridge(ctx, state, tanks, q, s, events, at, next, credit = {}) {
  setState(s, next);
  if (next === "destroyed") triggered(events, at, s, propPos(q));
  for (const tank of tanks) {
    if (live(tank) && onDeck(q.deck, tank)) kill(tank, "fall", events, { at, x: tank.x, y: tank.y, source: "prop", owner: `prop:${q.id}`, ...credit });
  }
  const revision = commit(ctx, state, propSolids(ctx, q.id));
  for (const tank of tanks) if (live(tank) && tank.spFloor === undefined && onDeck(q.deck, tank)) reachBank(ctx.world, q, tank);
  settled(events, at, s, revision, propPos(q));
}

export function lightBridge(ctx, state, by, events, at) {
  for (const q of ctx.arena.props) {
    const s = state.props[q.id];
    if (q.kind !== "bridge" || q.mined !== true || s.state !== "intact") continue;
    setState(s, "lit");
    s.by = by;
    s.blown = 0;
    triggered(events, at, s, propPos(q));
  }
}

function stepMined(ctx, state, tanks, q, s, events, at) {
  const { charges, fuse, gap, blast, finale } = PROPS.bridge;
  while (s.blown < charges && s.t >= fuse + s.blown * gap - EPS) {
    const k = (s.blown + 0.5) / charges;
    const [a, b] = s.blown % 2 === 0 ? [q.deck[0], q.deck[3]] : [q.deck[1], q.deck[2]];
    const along = (i) => q.from[i] + (q.to[i] - q.from[i]) * k;
    const aside = (i) => along(i) * 0.5 + (a[i] + (b[i] - a[i]) * k) * 0.5;
    s.blown += 1;
    triggered(events, at, s, { x: aside(0), y: aside(1), blast });
  }
  if (s.blown < charges) return;
  triggered(events, at, s, { ...propPos(q), blast: finale });
  const fallen = tanks.filter((t) => live(t) && t.faction === "enemy" && onDeck(q.deck, t));
  events.push({ type: "bridge-blown", at, prop: q.id, ...propPos(q), fallen: fallen.length, heavy: fallen.filter((t) => t.armor === "heavy").length });
  collapseBridge(ctx, state, tanks, q, s, events, at, "destroyed", { by: s.by });
}

function overlaps(ctx, ids, tank) {
  for (const id of ids) {
    if (circleContact(touch, ctx.world.shapes[id], tank.x, tank.y, TANK.radius) > 0) return true;
  }
  return false;
}

function fall(ctx, state, tanks, q, s, events, at) {
  const fallen = ctx.topples[q.id].fallen[s.dir];
  for (const tank of tanks) {
    if (!live(tank)) continue;
    if (overlaps(ctx, fallen.solids, tank) || (fallen.deck && onDeck(fallen.deck, tank))) {
      kill(tank, "crush", events, { at, x: tank.x, y: tank.y, source: "prop", owner: `prop:${q.id}`, by: s.by ?? null });
    }
  }
  setState(s, "fallen");
  const revision = commit(ctx, state, propSolids(ctx, q.id));
  for (const tank of tanks) if (live(tank)) placeClear(ctx.world, tank);
  settled(events, at, s, revision, propPos(q, { dir: s.dir }));
}

function stepBarrier(ctx, state, tanks, q, s, events, at) {
  if (q.trigger === "timer") {
    const period = q.period ?? PROPS.barrier.period;
    if (s.state === "open" && s.t >= period - EPS) closeBarrier(q, s, events, at);
    else if (s.state === "closed" && s.t >= period - EPS) openBarrier(ctx, state, q, s, events, at);
  } else if (q.trigger === "plate" && q.at) {
    const r = PROPS.barrier.plate;
    let held = false;
    for (const tank of tanks) {
      if (live(tank) && dist2(tank, q.at[0], q.at[1]) <= r * r) held = true;
    }
    if (held) openBarrier(ctx, state, q, s, events, at);
    else closeBarrier(q, s, events, at);
  }
  if (s.state === "closing" && !tanks.some((t) => live(t) && overlaps(ctx, q.solids, t))) {
    setState(s, "closed");
    settled(events, at, s, commit(ctx, state, propSolids(ctx, q.id)), propPos(q));
  }
}

function stepDrawbridge(ctx, state, tanks, q, s, events, at) {
  if (s.state === "raising" && s.t >= PROPS.bridge.travel - EPS) collapseBridge(ctx, state, tanks, q, s, events, at, "raised");
  else if (s.state === "lowering" && s.t >= PROPS.bridge.travel - EPS) {
    setState(s, "lowered");
    settled(events, at, s, commit(ctx, state, propSolids(ctx, q.id)), propPos(q));
  }
}

function stepEmplacement(ctx, state, tanks, shells, q, s, events, at) {
  if (s.state !== "active") return;
  const em = ctx.emplacements[q.id];
  const table = PROPS.emplacement;
  if (q.capture) {
    const r = table.pad;
    let faction = null;
    let mixed = false;
    for (const tank of tanks) {
      if (!live(tank) || dist2(tank, em.pad[0], em.pad[1]) > r * r) continue;
      if (faction !== null && faction !== tank.faction) mixed = true;
      faction = tank.faction;
    }
    if (faction !== null && !mixed && faction !== s.faction) {
      if (s.holder !== faction) s.hold = 0;
      s.holder = faction;
      s.hold += SIM.dt;
      if (s.hold >= table.capture - EPS) {
        s.faction = faction;
        s.hold = 0;
        s.holder = null;
        triggered(events, at, s, { x: q.at[0], y: q.at[1], faction, captured: true });
      }
    } else {
      s.hold = 0;
      s.holder = null;
    }
    if (q.crew) s.manned = faction !== null && !mixed && faction === s.faction;
  }
  if (s.reload > 0) s.reload = Math.max(0, s.reload - SIM.dt);
  if (q.crew && s.faction === "player" && !s.manned) return;
  const [x, y] = q.at;
  const tier = tierAt(ctx.world, x, y);
  let target = null;
  let best = table.range * table.range;
  for (const tank of tanks) {
    if (!live(tank) || tank.faction === s.faction) continue;
    const dx = tank.x - x;
    const dy = tank.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 > best || d2 === 0) continue;
    const d = Math.sqrt(d2);
    if ((dx * em.fx + dy * em.fy) / d < em.cos) continue;
    if (stormCuts(ctx.planner.storm, x, y, tank.x, tank.y)) continue;
    if (lineCost(ctx.planner.sight, ctx.arena.cover, x, y, tier, tank.x, tank.y, tank.tier, false, false, em.clear) !== 0) continue;
    best = d2;
    target = tank;
  }
  if (!target) return;
  const d = Math.sqrt(best);
  const ux = (target.x - x) / d;
  const uy = (target.y - y) / d;
  turnToward(turned, s.ax, s.ay, ux, uy, EMPLACEMENT_TURN.cos, EMPLACEMENT_TURN.sin);
  s.ax = turned.x;
  s.ay = turned.y;
  if (s.reload > 0 || s.ax * ux + s.ay * uy < HOLD_COS) return;
  const reach = table.radius + table.muzzle;
  const shooter = { id: `prop:${q.id}`, faction: s.faction, gun: table.gun, tx: s.ax, ty: s.ay, h: heightAt(ctx.world, x, y), tier };
  fireShell(shells, shooter, events, { at, x: x + s.ax * reach, y: y + s.ay * reach });
  s.reload = q.crew ? table.crewReload : GUNS[table.gun].reload;
}

function stepCover(ctx, state, events, at) {
  for (const s of state.cover) {
    if (s.kind !== "awning" || s.state === "burned") continue;
    const cover = ctx.arena.cover[s.id];
    if (s.state === "intact") {
      const catchFire = state.fires.some((fire) => distanceToShape(cover.shape, fire.x, fire.y) <= fire.radius + BURN.awning.beside + EPS);
      if (!catchFire) continue;
      setState(s, "burning");
      const [x, y] = shapePoints(cover.shape).at(-1);
      events.push({ type: "cover-triggered", at, cover: s.id, kind: s.kind, state: s.state, x, y });
    }
    if (s.state === "burning" && s.t >= BURN.awning.time - EPS) {
      setState(s, "burned");
      const [x, y] = shapePoints(cover.shape).at(-1);
      const revision = commitCover(ctx, state, s.id);
      events.push({ type: "cover-settled", at, cover: s.id, kind: s.kind, state: s.state, revision, sightRevision: state.sightRevision, x, y });
    }
  }
}

export function onActiveDeck(ctx, x, y) {
  for (const p of ctx.arena.props) {
    if (!p.deck) continue;
    if (!ctx.isActive(p.deckSolid ?? p.solids[0])) continue;
    if (pointInPolygon(p.deck, x, y)) return true;
  }
  return false;
}

function drown(ctx, sl, q, s, tanks, events, at) {
  const bodies = [...sl.drains, ...sl.floods].map((w) => ctx.arena.water[w]).filter((w) => w.depth === "deep");
  if (bodies.length === 0) return;
  for (const tank of tanks) {
    if (!live(tank)) continue;
    if (!bodies.some((w) => pointInShape(w.shape, tank.x, tank.y))) continue;
    if (onActiveDeck(ctx, tank.x, tank.y)) continue;
    kill(tank, "drown", events, { at, x: tank.x, y: tank.y, source: "prop", owner: `prop:${q.id}`, by: s.by ?? null });
  }
}

function stepSluice(ctx, state, tanks, q, s, events, at) {
  const table = PROPS.sluice;
  if (s.state === "draining" && s.t >= table.travel - EPS) {
    setState(s, "drained");
    settled(events, at, s, commit(ctx, state, propSolids(ctx, q.id)), { x: q.at[0], y: q.at[1] });
  } else if (s.state === "drained" && s.t >= table.hold - EPS) {
    setState(s, "filling");
    triggered(events, at, s, { x: q.at[0], y: q.at[1] });
  } else if (s.state === "filling" && s.t >= table.travel - EPS) {
    setState(s, "idle");
    s.by = null;
    settled(events, at, s, commit(ctx, state, propSolids(ctx, q.id)), { x: q.at[0], y: q.at[1] });
  }
  drown(ctx, ctx.sluices[q.id], q, s, tanks, events, at);
}

function stepTide(ctx, state, tanks, q, s, events, at, time) {
  const T = PROPS.tide;
  const pos = { x: q.at[0], y: q.at[1] };
  if (s.state === "high" && time >= s.next - EPS) {
    setState(s, "ebbing");
    triggered(events, at, s, { ...pos, until: s.next + T.travel });
  } else if (s.state === "ebbing" && s.t >= T.travel - EPS) {
    setState(s, "low");
    settled(events, at, s, commitArea(ctx, state, propSolids(ctx, q.id), tideArea(ctx, q)), pos);
  } else if (s.state === "low" && s.t >= T.low - EPS) {
    setState(s, "flooding");
    triggered(events, at, s, { ...pos, until: at + T.travel, revision: commitArea(ctx, state, [], tideArea(ctx, q)) });
  } else if (s.state === "flooding" && s.t >= T.travel - EPS) {
    setState(s, "high");
    s.next += q.period;
    settled(events, at, s, commitArea(ctx, state, propSolids(ctx, q.id), tideArea(ctx, q)), pos);
  }
  drown(ctx, ctx.tides[q.id], q, s, tanks, events, at);
}

export function tideLevel(s) {
  const T = PROPS.tide;
  if (s.state === "ebbing") return Math.min(1, s.t / T.travel);
  if (s.state === "low") return 1;
  if (s.state === "flooding") return Math.max(0, 1 - s.t / T.travel);
  return 0;
}

export function tideClock(q, s, time) {
  const T = PROPS.tide;
  if (tideOpen(s)) return { open: true, state: s.state, seconds: Math.max(0, s.next + 2 * T.travel + T.low - time), total: T.low + T.travel };
  const total = s.next - q.period < 0 ? q.first + T.travel : q.period - T.low - T.travel;
  return { open: false, state: s.state, seconds: Math.max(0, s.next + T.travel - time), total };
}

export function tideWaters(arena) {
  const out = [];
  for (const p of arena.props) {
    if (p.kind !== "tide") continue;
    const id = (name) => arena.water.findIndex((w) => w.name === name);
    out.push({ prop: p.id, bars: p.bars.map(id), quays: p.quays.map(id) });
  }
  return out;
}

function stepCollapse(ctx, state, tanks, q, s, events, at, time) {
  if (s.state === "standing" && time >= q.time - q.warn - EPS) {
    setState(s, "warning");
    triggered(events, at, s, { x: q.at[0], y: q.at[1], until: q.time, revision: commitArea(ctx, state, [], fallArea(q)) });
  }
  if (s.state !== "warning" || time < q.time - EPS) return;
  for (const tank of tanks) {
    if (live(tank) && inFall(q, tank.x, tank.y, TANK.radius)) kill(tank, "crush", events, { at, x: tank.x, y: tank.y, source: "prop", owner: `prop:${q.id}` });
  }
  setState(s, "fallen");
  const cleared = [];
  for (const id of q.chunks) {
    const c = state.chunks[id];
    if (c.state === "cleared") continue;
    c.state = "cleared";
    c.hits = 0;
    cleared.push(id);
  }
  const ids = [...cleared.map((id) => ctx.compiled.chunks[id].solid), ...propSolids(ctx, q.id)];
  const revision = commitArea(ctx, state, ids, fallArea(q));
  for (const tank of tanks) if (live(tank)) placeClear(ctx.world, tank);
  for (const id of cleared) {
    const chunk = ctx.compiled.chunks[id];
    events.push({ type: "chunk-cleared", at, chunk: id, run: chunk.run, x: (chunk.a[0] + chunk.b[0]) / 2, y: (chunk.a[1] + chunk.b[1]) / 2, state: "cleared", prop: q.id, revision: null });
  }
  settled(events, at, s, revision, { x: q.at[0], y: q.at[1], chunks: cleared });
}

function stepFreight(tanks, q, s, events, at, time) {
  const F = PROPS.freight;
  const [x, y] = q.path.polyline[0];
  if (s.state === "clear" && time >= s.next - F.warn - EPS) {
    setState(s, "warning");
    triggered(events, at, s, { x, y, until: s.next });
  }
  if (s.state === "warning" && time >= s.next - EPS) {
    setState(s, "passing");
    triggered(events, at, s, { x, y, until: s.next + (q.line.span + q.length) / q.speed });
  }
  if (s.state !== "passing") return;
  for (const tank of tanks) {
    if (live(tank) && freightCrushes(q, s, tank, time)) kill(tank, "crush", events, { at, x: tank.x, y: tank.y, source: "prop", owner: `prop:${q.id}` });
  }
  if (!freightDone(q, s, time)) return;
  setState(s, "clear");
  s.next += q.period;
  settled(events, at, s, null, { x, y });
}

export function collapseClock(arena, state, time) {
  let best = null;
  for (const q of arena.props) {
    if (q.kind !== "collapse" || state.props[q.id].state === "fallen") continue;
    if (best === null || q.time < best.time) best = q;
  }
  if (best === null) return null;
  return { prop: best.id, warning: state.props[best.id].state === "warning", seconds: Math.max(0, best.time - time), total: best.time };
}

export function sluiceWaters(arena) {
  const out = [];
  for (const p of arena.props) {
    if (p.kind !== "sluice") continue;
    const id = (name) => arena.water.findIndex((w) => w.name === name);
    out.push({ prop: p.id, drains: p.drains.map(id), floods: p.floods.map(id) });
  }
  return out;
}

export function sluiceClosure(s) {
  const table = PROPS.sluice;
  if (s.state === "draining") return Math.min(1, s.t / table.travel);
  if (s.state === "drained") return 1;
  if (s.state === "filling") return Math.max(0, 1 - s.t / table.travel);
  return 0;
}

export function waterLevels(arena, state) {
  const levels = arena.water.map(() => 0);
  for (const sl of sluiceWaters(arena)) {
    const k = sluiceClosure(state.props[sl.prop]);
    if (k === 0) continue;
    for (const w of sl.drains) levels[w] = -PROPS.sluice.drop * k;
    for (const w of sl.floods) levels[w] = PROPS.sluice.rise * k;
  }
  for (const td of tideWaters(arena)) {
    const k = tideLevel(state.props[td.prop]);
    if (k === 0) continue;
    for (const w of [...td.bars, ...td.quays]) levels[w] = -PROPS.tide.drop * k;
  }
  return levels;
}

function stepFires(ctx, state, tanks, events, at, time) {
  let kept = 0;
  for (const fire of state.fires) {
    if (time >= fire.until - EPS) {
      if (fire.pipe !== undefined) burnOut(ctx, state, fire, events, at);
      else events.push({ type: "fire-ended", at, fire: fire.id, x: fire.x, y: fire.y });
      continue;
    }
    if (fire.pipe === undefined && time >= fire.tick - EPS) {
      fire.tick += BURN.interval;
      const reach = fire.radius + TANK.radius;
      for (const tank of tanks) {
        if (!live(tank)) continue;
        if (tank.faction === fire.spare || dist2(tank, fire.x, fire.y) > reach * reach) continue;
        const from = fire.spare === undefined ? { damage: BURN.damage, cause: "fire", source: "prop", owner: `fire:${fire.id}` } : { damage: UPGRADES.ignite.damage, cause: "burn", source: "burn", owner: fire.owner };
        applyDamage(tank, from.damage, events, { at, x: fire.x, y: fire.y, cause: from.cause, zone: null, shell: null, source: from.source, owner: from.owner });
      }
    }
    state.fires[kept] = fire;
    kept += 1;
  }
  state.fires.length = kept;
}

export function stepWorldProps(ctx, state, tanks, shells, events, { from = 0, road = null } = {}) {
  const time = state.step * SIM.dt;
  const at = time;
  const end = events.length;
  stepTurntableCarry(ctx, state, events, at);
  for (let k = from; k < end; k += 1) {
    const e = events[k];
    if (e.type !== "wall-hit" || e.kind === "drone") continue;
    if (e.chunk !== null && e.chunk !== undefined) hitChunk(ctx, state, e.chunk, events, at, e.he, e.breach);
    else if (e.prop !== null && e.prop !== undefined) hitProp(ctx, state, tanks, shells, e, events, at, road);
    else if (e.breach === true) breakSolid(ctx, state, e.solid, events, at);
  }
  for (;;) {
    let next = null;
    for (const q of ctx.arena.props) {
      const s = state.props[q.id];
      if (q.kind !== "barrel" || s.state !== "fused" || s.fuse > time + EPS) continue;
      if (!next || s.fuse < state.props[next.id].fuse) next = q;
    }
    if (!next) break;
    const s = state.props[next.id];
    const by = s.by === undefined || s.by === null ? null : tanks.find((t) => t.id === s.by) ?? null;
    explode(ctx, state, tanks, shells, next, s, events, at, s.fuse, by);
  }
  for (const q of ctx.arena.props) {
    const s = state.props[q.id];
    if (q.kind === "topple" && s.state === "creaking" && s.t >= PROPS.topple.creak - EPS) fall(ctx, state, tanks, q, s, events, at);
    else if (q.kind === "barrier") stepBarrier(ctx, state, tanks, q, s, events, at);
    else if (q.kind === "bridge" && q.drawbridge) stepDrawbridge(ctx, state, tanks, q, s, events, at);
    else if (q.kind === "bridge" && s.state === "lit") stepMined(ctx, state, tanks, q, s, events, at);
    else if (q.kind === "emplacement") stepEmplacement(ctx, state, tanks, shells, q, s, events, at);
    else if (q.kind === "sluice") stepSluice(ctx, state, tanks, q, s, events, at);
    else if (q.kind === "turntable") stepTurntable(ctx, state, q, s, events, at);
    else if (q.kind === "crucible") stepCrucible(ctx, state, tanks, q, s, events, at, time);
    else if (q.kind === "tide") stepTide(ctx, state, tanks, q, s, events, at, time);
    else if (q.kind === "collapse") stepCollapse(ctx, state, tanks, q, s, events, at, time);
    else if (q.kind === "freight") stepFreight(tanks, q, s, events, at, time);
  }
  stepCover(ctx, state, events, at);
  stepPipelines(ctx, state, tanks, events, at, time);
  stepFires(ctx, state, tanks, events, at, time);
  stepFortify(ctx, state, tanks, events, at, time);
  for (const s of state.props) s.t += SIM.dt;
  for (const s of state.cover) s.t += SIM.dt;
  state.step += 1;
  syncSpins(ctx, state);
  syncRails(ctx, state);
  if (state.storm !== undefined) {
    const band = stormBand(ctx.compiled.weather.storm, state.step * SIM.dt);
    if (band !== null && state.storm === null) events.push({ type: "storm-front", at, front: band.front });
    state.storm = band;
    ctx.planner.storm = state.storm;
  }
  return state.worldRevision;
}
