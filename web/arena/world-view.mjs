import { pointInPolygon } from "../../slice/geom.mjs";
import { createWorld, heightAt, staticPenetration, tierAt } from "../../slice/kinematics.mjs";
import { crucibleSegments } from "../../slice/arena/compile.mjs";
import { ARENA_VIEW, PROPS } from "../../slice/tuning.mjs";
import { sluiceDrained, sluiceWaters, tideWaters, waterLevels } from "../../slice/world-props.mjs";
import { createAmbience } from "./ambience.mjs";
import { createBattleScars } from "../battle-scars.mjs";
import { createCombatFx } from "../combat-fx.mjs";
import { createDestructionFx } from "../destruction-fx.mjs";
import { prefersReducedMotion } from "../feel.mjs";
import { enter } from "../fx-park.mjs";
import { createShellFx } from "../shell-fx.mjs";
import { createCoverViews } from "./covers.mjs";
import { createExplosions } from "./explosions.mjs";
import { createFirePool } from "./fires.mjs";
import { MASONRY_LOOK, createInstancedMasonry } from "./masonry.mjs";
import { createMarkerViews } from "./markers.mjs";
import { createToyViews, wallFall } from "./toys.mjs";
import { createBreakableMeshes, createWorldMeshes, sluiceLayerKey, tideLayerKey, worldMaterial } from "./world-mesh.mjs";
import { createWrecks } from "./wrecks.mjs";

export const WORLD_EVENTS = Object.freeze([
  "chunk-cracked",
  "chunk-collapsed",
  "solid-broken",
  "prop-triggered",
  "prop-settled",
  "cover-triggered",
  "cover-settled",
  "fire-started",
  "fire-ended",
  "shell-ricochet",
  "armour-hit",
]);

const WRECK_ROOM = 0.6;

function unit(x, y) {
  const l = Math.sqrt(x * x + y * y) || 1;
  return { x: x / l, y: y / l };
}

export function enrichWorldEvents(arena, events) {
  const headings = new Map();
  const solids = new Map();
  for (const event of events) {
    if (event.type === "wall-hit" && Number.isInteger(event.chunk) && event.heading) headings.set(event.chunk, event.heading);
    if (event.type === "wall-hit" && event.breach === true && event.heading) solids.set(event.solid, event.heading);
  }
  return events.map((event) => {
    if (event.type === "solid-broken" && !event.heading && solids.has(event.solid)) return { ...event, heading: solids.get(event.solid) };
    if ((event.type === "chunk-collapsed" || event.type === "chunk-cleared") && !event.heading && headings.has(event.chunk)) {
      return { ...event, heading: headings.get(event.chunk) };
    }
    if (event.type === "prop-settled" && event.kind === "topple" && event.state === "fallen" && Number.isInteger(event.dir)) {
      const prop = arena.props[event.prop];
      const [fx, fy] = prop.falls[event.dir];
      return { ...event, x: prop.at[0], y: prop.at[1], heading: unit(fx, fy), length: PROPS.topple.length[prop.form] };
    }
    return event;
  });
}

export function createWorldView({ scene, arena, lightPool = null, quality = null, isReducedMotion = undefined, look = null, tanks = null, playerPalette = undefined, outposts = [] }) {
  const world = createWorld(arena);
  const height = (x, y) => heightAt(world, x, y);
  const statics = createWorldMeshes(arena, { look });
  const water = statics.find((mesh) => mesh.name === "arena:water") ?? null;
  const sluices = sluiceWaters(arena).map((sl) => {
    const find = (role) => statics.find((mesh) => mesh.name === `arena:${sluiceLayerKey(sl.prop, role)}`) ?? null;
    const flood = find("flood");
    return {
      prop: sl.prop,
      drain: find("drain"),
      flood,
      body: { drain: sl.drains[0] ?? null, flood: sl.floods[0] ?? null },
      wet: flood ? flood.material : null,
      deep: flood ? worldMaterial(sluiceLayerKey(sl.prop, "flood"), "flooded") : null,
      level: { drain: 0, flood: 0 },
    };
  });
  const tides = tideWaters(arena).map((td) => ({
    prop: td.prop,
    mesh: statics.find((mesh) => mesh.name === `arena:${tideLayerKey(td.prop)}`) ?? null,
    body: td.bars[0] ?? td.quays[0],
    level: 0,
  }));
  const masonry = createInstancedMasonry(arena, []);
  const toys = createToyViews(arena, { look });
  const markers = createMarkerViews(arena, { outposts });
  const covers = createCoverViews(scene, arena);
  const breakables = createBreakableMeshes(arena, { look });
  const ambience = createAmbience(arena, { look, quality, isReducedMotion: isReducedMotion ?? prefersReducedMotion });
  const meshes = [...statics, ...masonry.meshes, ...breakables.map((b) => b.mesh), ...toys.meshes, ...covers.meshes, ...markers.meshes, ...ambience.meshes];
  for (const mesh of meshes) enter(scene, mesh);
  const fires = createFirePool(scene, { lightPool, height });
  fires.prepare(ARENA_VIEW.budget.firesReady);
  const shellFx = createShellFx(scene, { groundTop: 0, lightPool, quality });
  const combatFx = createCombatFx(scene, { groundTop: 0 });
  const explosions = createExplosions(scene, { height, quality, lightPool });
  const destructionFx = createDestructionFx(scene, { explosions, groundTop: 0, playerPalette, ...(isReducedMotion ? { isReducedMotion } : {}) });
  const wrecks = createWrecks(scene, { explosions, height, open: clearAt, look, ...(tanks ? { tanks } : {}) });
  const scars = createBattleScars(scene, { groundTop: 0 });
  const drawn = Object.fromEntries(WORLD_EVENTS.map((type) => [type, 0]));
  const glows = new Map(arena.props.filter((p) => p.kind === "crucible").map((p) => {
    const segments = crucibleSegments(p);
    const [a, b] = segments[Math.floor(segments.length / 2)];
    const x = (a[0] + b[0]) / 2;
    const y = (a[1] + b[1]) / 2;
    return [p.id, { x, y, z: height(x, y) }];
  }));
  let pours = 0;
  let waterLevel = 0;
  let levels = [];
  const levelOf = (id) => waterLevel + (levels[id] ?? 0);

  function glowPour(event) {
    const at = glows.get(event.prop);
    if (!lightPool || !at) return;
    const P = ARENA_VIEW.world.pourPulse;
    const id = lightPool.pulse({ x: at.x, y: at.z + P.lift, z: at.y, color: P.color, intensity: P.intensity, range: P.range, duration: PROPS.crucible.pour, priority: P.priority });
    if (id !== null && id !== undefined) pours += 1;
  }
  let frames = 0;
  const parked = new Set();
  const fallingWalls = arena.props.filter((prop) => prop.kind === "collapse").map((prop) => ({
    prop,
    pieces: prop.sections.map(([a, b], k) => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return { chunk: prop.chunks[k], dir: [((a[1] - b[1]) / length) * prop.side, ((b[0] - a[0]) / length) * prop.side] };
    }),
  }));

  function clearAt(x, y) {
    if (arena.outline && !pointInPolygon(arena.outline, x, y)) return false;
    return staticPenetration(world, { x, y, body: WRECK_ROOM, tier: tierAt(world, x, y) }) === 0;
  }

  function syncBroken(broken) {
    if (broken.length === parked.size) return;
    for (const b of breakables) {
      const gone = broken.includes(b.solid);
      if (gone === parked.has(b.solid)) continue;
      b.mesh.position.y = gone ? MASONRY_LOOK.park : 0;
      if (gone) parked.add(b.solid);
      else parked.delete(b.solid);
    }
  }

  function syncFallingWalls(worldState) {
    for (const wall of fallingWalls) {
      const state = worldState.props[wall.prop.id];
      const angle = state.state === "warning" ? (Math.PI / 2) * wallFall(wall.prop, state) : 0;
      for (const { chunk, dir } of wall.pieces) masonry.tip(chunk, dir, angle);
    }
  }

  function syncSluices(worldState) {
    levels = waterLevels(arena, worldState);
    for (const sl of sluices) {
      for (const role of ["drain", "flood"]) {
        const mesh = sl[role];
        const body = sl.body[role];
        if (!mesh || body === null) continue;
        const y = levels[body];
        if (sl.level[role] !== y) {
          sl.level[role] = y;
          mesh.position.y = waterLevel + y;
        }
      }
      if (sl.flood) {
        const want = sluiceDrained(worldState.props[sl.prop]) ? sl.deep : sl.wet;
        if (sl.flood.material !== want) sl.flood.material = want;
      }
    }
    for (const td of tides) {
      const y = levels[td.body];
      if (!td.mesh || td.level === y) continue;
      td.level = y;
      td.mesh.position.y = waterLevel + y;
    }
  }

  return {
    meshes,
    masonry,
    breakables,
    toys,
    markers,
    covers,
    fires,
    water,
    sluices,
    tides,
    explosions,
    ambience,
    wreck(kind, pose) {
      return destructionFx.calm() ? false : wrecks.start(kind, pose);
    },
    frame({ dt = 0, time = 0, world: worldState = null, shells = [], events = [], markers: markerCues = null }) {
      const enriched = enrichWorldEvents(arena, events);
      for (const event of enriched) {
        if (event.type in drawn) drawn[event.type] += 1;
        if (event.type === "prop-triggered" && event.kind === "crucible" && event.state === "pouring") glowPour(event);
        if (event.type === "player-respawned") wrecks.yieldTo(event.x, event.y);
      }
      if (worldState) {
        masonry.sync(worldState.chunks);
        syncFallingWalls(worldState);
        syncBroken(worldState.broken ?? []);
        toys.sync(worldState.props, time);
        syncSluices(worldState);
        fires.sync(worldState.fires, time);
        covers.sync(worldState.cover, time);
        markers.sync(markerCues, time);
      }
      shellFx.update({ shots: shells }, enriched, dt);
      combatFx.handleEvents(enriched);
      combatFx.update(dt);
      destructionFx.handleEvents(enriched);
      destructionFx.update(dt);
      wrecks.step(dt);
      explosions.step(dt);
      scars.update(dt, enriched, null);
      ambience.step(dt, levelOf);
      frames += 1;
      return enriched;
    },
    setWaterLevel(level) {
      if (!water || level === waterLevel) return false;
      waterLevel = level;
      water.position.y = level;
      for (const sl of sluices) {
        if (sl.drain) sl.drain.position.y = level + sl.level.drain;
        if (sl.flood) sl.flood.position.y = level + sl.level.flood;
      }
      for (const td of tides) if (td.mesh) td.mesh.position.y = level + td.level;
      return true;
    },
    reset() {
      levels = [];
      for (let id = 0; id < masonry.count; id += 1) masonry.set(id, "whole");
      syncBroken([]);
      toys.reset();
      markers.reset();
      covers.reset();
      for (const sl of sluices) {
        sl.level.drain = 0;
        sl.level.flood = 0;
        if (sl.drain) sl.drain.position.y = waterLevel;
        if (sl.flood) {
          sl.flood.position.y = waterLevel;
          sl.flood.material = sl.wet;
        }
      }
      for (const td of tides) {
        td.level = 0;
        if (td.mesh) td.mesh.position.y = waterLevel;
      }
      fires.clear();
      destructionFx.clear();
      wrecks.clear();
      explosions.clear();
      scars.clear();
    },
    snapshot() {
      return {
        frames,
        drawn: { ...drawn },
        masonry: { ...masonry.shown(), moves: masonry.moves },
        toys: toys.snapshot(),
        markers: markers.snapshot(),
        covers: covers.snapshot(),
        fires: fires.snapshot(),
        waterLevel,
        pours,
        broken: breakables.filter((b) => parked.has(b.solid)).map((b) => ({ solid: b.solid, y: b.mesh.position.y })),
        tides: tides.map((td) => ({ prop: td.prop, level: td.level, y: td.mesh ? td.mesh.position.y : null })),
        sluices: sluices.map((sl) => ({ prop: sl.prop, drain: sl.level.drain, flood: sl.level.flood, flooded: sl.flood ? sl.flood.material === sl.deep : false })),
        shellFx: shellFx.snapshot(),
        combatFx: combatFx.snapshot(),
        destructionFx: destructionFx.snapshot(),
        wrecks: wrecks.snapshot(),
        ambience: ambience.snapshot(),
        scars: (({ scorch, chunkScars }) => ({ scorch, chunkScars: chunkScars.length }))(scars.snapshot()),
      };
    },
  };
}
