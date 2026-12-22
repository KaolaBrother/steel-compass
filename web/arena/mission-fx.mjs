import { Mesh, MeshBasicMaterial, MeshStandardMaterial } from "@vrpai/sdk";
import { INTERCEPT, RESCUE } from "../../slice/tuning.mjs";
import { linearRgb } from "../fx-batch.mjs";
import { flatRingGeometry } from "../fx-cards.mjs";
import { enter, leave, stow } from "../fx-park.mjs";
import { createBuilder, toGeometry } from "./mesh-builder.mjs";
import { captiveStates } from "./session.mjs";
import { SIDE_LOOK } from "./sides.mjs";

export const MISSION_FX = Object.freeze({
  ring: Object.freeze({ lift: 0.1, band: 0.3, segments: 48, opacity: 0.85, pulse: 5 }),
  fill: Object.freeze({ lift: 0.08, opacity: 0.34 }),
  pen: Object.freeze({ reach: 1.75, stake: 1.15 }),
  thanks: Object.freeze({ seconds: 1.1, reach: 2.2, tall: 9, wide: 1.5, opacity: 0.6, light: Object.freeze({ color: Object.freeze([0.45, 0.8, 1]), intensity: 46, range: 13, duration: 1, priority: 6 }) }),
  road: Object.freeze({ lift: 0.07, width: 1.35, edge: 0.14, step: 1, every: 5, chevron: 0.95, thick: 0.42, opacity: 0.55 }),
  exit: Object.freeze({ band: 0.4, post: 2.6 }),
});

const UP = Object.freeze([0, 1, 0]);
const ROAD_TINT = Object.freeze({ bed: 0x3a2a22, line: 0xff8a5a, exit: 0xff5a2e });

function flatMesh(geometry, material, name) {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

export function penGeometry(P = MISSION_FX.pen) {
  const g = createBuilder();
  const wood = linearRgb(0x8a6a42);
  const wire = linearRgb(0xc8c2b0);
  const count = 8;
  const at = (k) => [P.reach * Math.cos(((k + 0.5) / count) * 2 * Math.PI), P.reach * Math.sin(((k + 0.5) / count) * 2 * Math.PI)];
  for (let k = 0; k < count; k += 1) {
    const [x, z] = at(k);
    const [nx, nz] = at(k + 1);
    g.box(x, 0, z, 0.17, P.stake, 0.17, 0, wood);
    const run = Math.hypot(nx - x, nz - z);
    const yaw = Math.atan2(-(nz - z), nx - x);
    for (const y of [0.42, 0.86]) g.box((x + nx) / 2, y, (z + nz) / 2, run, 0.06, 0.06, yaw, wire);
  }
  return toGeometry(g);
}

export function roadPoints(path, step = MISSION_FX.road.step) {
  const out = [];
  let run = 0;
  for (let i = 1; i < path.length; i += 1) {
    const [x0, y0] = path[i - 1];
    const [x1, y1] = path[i];
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (!(length > 0)) continue;
    const parts = Math.max(1, Math.round(length / step));
    const ux = (x1 - x0) / length;
    const uy = (y1 - y0) / length;
    for (let k = out.length === 0 ? 0 : 1; k <= parts; k += 1) out.push({ x: x0 + (ux * length * k) / parts, y: y0 + (uy * length * k) / parts, ux, uy, run: run + (length * k) / parts });
    run += length;
  }
  return out;
}

export function roadGeometry(path, height = () => 0, F = MISSION_FX) {
  const R = F.road;
  const g = createBuilder();
  const bed = linearRgb(ROAD_TINT.bed);
  const line = linearRgb(ROAD_TINT.line);
  const exit = linearRgb(ROAD_TINT.exit);
  const points = roadPoints(path, R.step);
  const spot = (p, along, across, lift = 0) => {
    const x = p.x + p.ux * along - p.uy * across;
    const y = p.y + p.uy * along + p.ux * across;
    return [x, height(x, y) + R.lift + lift, y];
  };
  const strip = (a, b, from, to, color, lift) => g.quad(spot(a, 0, from, lift), spot(b, 0, from, lift), spot(b, 0, to, lift), spot(a, 0, to, lift), color, UP);
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    strip(a, b, -R.width, R.width, bed, 0);
    for (const side of [-1, 1]) strip(a, b, side * R.width, side * (R.width - R.edge), line, 0.01);
  }
  const end = points[points.length - 1];
  for (const p of points) {
    if (p.run % R.every >= R.step || p.run < R.every / 2 || end.run - p.run < INTERCEPT.reach + 1) continue;
    for (const side of [-1, 1]) g.quad(spot(p, R.chevron * 0.6, 0, 0.02), spot(p, R.chevron * 0.6 - R.thick, 0, 0.02), spot(p, -R.chevron * 0.4 - R.thick, side * R.chevron, 0.02), spot(p, -R.chevron * 0.4, side * R.chevron, 0.02), line, UP);
  }
  const segments = 28;
  for (let k = 0; k < segments; k += 1) {
    const corner = (at, r) => {
      const a = (at / segments) * 2 * Math.PI;
      const x = end.x + r * Math.cos(a);
      const y = end.y + r * Math.sin(a);
      return [x, height(x, y) + R.lift + 0.02, y];
    };
    if (k % 4 === 3) continue;
    g.quad(corner(k, INTERCEPT.reach), corner(k + 1, INTERCEPT.reach), corner(k + 1, INTERCEPT.reach - F.exit.band), corner(k, INTERCEPT.reach - F.exit.band), exit, UP);
  }
  const yaw = Math.atan2(-end.uy, end.ux);
  for (const side of [-1, 1]) {
    const [x, y, z] = spot(end, 0, side * INTERCEPT.reach);
    for (let k = 0; k < 4; k += 1) g.box(x, y + k * (F.exit.post / 4), z, 0.26, F.exit.post / 4, 0.26, yaw, k % 2 === 0 ? exit : linearRgb(0xf4ecd8));
  }
  return toGeometry(g);
}

export function createMissionFx(scene, { height = () => 0, lights = null, F = MISSION_FX } = {}) {
  const camps = [];
  const roads = [];
  const stats = { freed: 0 };
  const tints = new Map();
  let thanks = null;

  function tint(role, side) {
    const key = `${role}:${side}`;
    if (!tints.has(key)) tints.set(key, new MeshBasicMaterial({ color: SIDE_LOOK[side].color, transparent: true, opacity: F[role].opacity, depthWrite: false }));
    return tints.get(key);
  }

  function wear(mesh, material) {
    if (mesh.material !== material) mesh.material = material;
  }

  function campSlot() {
    const k = camps.length;
    const pen = new Mesh(penGeometry(F.pen), new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.8, metalness: 0.05 }));
    pen.name = `fx:arena:captive:${k}:pen`;
    pen.castShadow = true;
    pen.receiveShadow = true;
    const slot = {
      id: null,
      pen,
      ring: flatMesh(flatRingGeometry(1, 1 - F.ring.band / RESCUE.radius, F.ring.segments), tint("ring", "own"), `fx:arena:captive:${k}:ring`),
      fill: flatMesh(flatRingGeometry(1, 0.02, F.ring.segments), tint("fill", "own"), `fx:arena:captive:${k}:fill`),
      state: null,
    };
    camps.push(slot);
    return slot;
  }

  function dropCamp(slot) {
    slot.id = null;
    slot.state = null;
    for (const mesh of [slot.pen, slot.ring, slot.fill]) leave(mesh);
  }

  function placeCamp(slot, captive) {
    slot.id = captive.id;
    const ground = height(captive.x, captive.y);
    slot.pen.position.set(captive.x, ground, captive.y);
    slot.ring.position.set(captive.x, ground + F.ring.lift, captive.y);
    slot.ring.scale.set(captive.radius, 1, captive.radius);
    slot.fill.position.set(captive.x, ground + F.fill.lift, captive.y);
    slot.fill.scale.set(0.01, 1, 0.01);
    for (const mesh of [slot.pen, slot.ring, slot.fill]) enter(scene, mesh);
  }

  function syncCamps(state, time) {
    const captives = captiveStates(state);
    for (const slot of camps) if (slot.id !== null && !captives.some((c) => c.id === slot.id)) dropCamp(slot);
    for (const captive of captives) {
      let slot = camps.find((s) => s.id === captive.id);
      if (!slot) {
        slot = camps.find((s) => s.id === null) ?? campSlot();
        placeCamp(slot, captive);
      }
      slot.state = captive.contested ? "held" : captive.inside ? "freeing" : "open";
      const blink = captive.contested && captive.inside && Math.sin(time * F.ring.pulse) > 0;
      wear(slot.ring, tint("ring", blink ? "none" : captive.contested ? "foe" : "own"));
      const reach = Math.max(0.01, (captive.radius - F.ring.band) * captive.fill);
      if (Math.abs(slot.fill.scale.x - reach) > 0.02) slot.fill.scale.set(reach, 1, reach);
    }
  }

  function buildThanks() {
    const material = () => new MeshBasicMaterial({ color: SIDE_LOOK.own.color, transparent: true, opacity: F.thanks.opacity, depthWrite: false });
    const beam = createBuilder();
    const sides = 14;
    const tip = 0.12;
    for (let k = 0; k < sides; k += 1) {
      const a = (k / sides) * 2 * Math.PI;
      const b = ((k + 1) / sides) * 2 * Math.PI;
      beam.quad([Math.cos(a), 0, Math.sin(a)], [Math.cos(b), 0, Math.sin(b)], [tip * Math.cos(b), 1, tip * Math.sin(b)], [tip * Math.cos(a), 1, tip * Math.sin(a)], [1, 1, 1], [Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2)]);
    }
    return {
      wave: flatMesh(flatRingGeometry(1, 0.84, F.ring.segments), material(), "fx:arena:rescue:wave"),
      beam: flatMesh(toGeometry(beam), material(), "fx:arena:rescue:beam"),
      at: null,
    };
  }

  function startThanks(event, time) {
    thanks ??= buildThanks();
    const ground = height(event.x, event.y);
    thanks.at = time;
    thanks.wave.position.set(event.x, ground + F.ring.lift, event.y);
    thanks.beam.position.set(event.x, ground, event.y);
    enter(scene, thanks.wave);
    enter(scene, thanks.beam);
    stats.freed += 1;
    lights?.pulse({ x: event.x, y: ground + 2.4, z: event.y, ...F.thanks.light });
  }

  function stopThanks() {
    if (thanks === null || thanks.at === null) return;
    thanks.at = null;
    leave(thanks.wave);
    leave(thanks.beam);
  }

  function syncThanks(time) {
    if (thanks === null || thanks.at === null) return;
    const T = F.thanks;
    const k = (time - thanks.at) / T.seconds;
    if (k >= 1 || k < 0) {
      stopThanks();
      return;
    }
    const reach = RESCUE.radius * (0.4 + (T.reach - 0.4) * (1 - (1 - k) * (1 - k)));
    const fade = Math.max(0.02, T.opacity * (1 - k));
    thanks.wave.scale.set(reach, 1, reach);
    thanks.wave.material.opacity = fade;
    thanks.beam.scale.set(T.wide * (1 - 0.7 * k), T.tall, T.wide * (1 - 0.7 * k));
    thanks.beam.material.opacity = fade * 0.7;
  }

  function roadSlot(path) {
    const material = new MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: F.road.opacity, depthWrite: false });
    const slot = { key: JSON.stringify(path), shown: false, mesh: flatMesh(roadGeometry(path, height, F), material, `fx:arena:road:${roads.length}`) };
    roads.push(slot);
    return slot;
  }

  function syncRoads(objective) {
    const key = objective.kind === "intercept" ? JSON.stringify(objective.path) : null;
    if (key !== null && !roads.some((r) => r.key === key)) roadSlot(objective.path);
    for (const slot of roads) {
      if (slot.shown === (slot.key === key)) continue;
      slot.shown = slot.key === key;
      if (slot.shown) enter(scene, slot.mesh);
      else leave(slot.mesh);
    }
  }

  return {
    prepare(stage) {
      const objectives = (stage.phases ?? []).map((phase) => phase.objective);
      const captives = Math.max(0, ...objectives.map((o) => o.captives?.length ?? 0));
      while (camps.length < captives) {
        const slot = campSlot();
        for (const mesh of [slot.pen, slot.ring, slot.fill]) stow(scene, mesh);
      }
      if (captives > 0) {
        thanks = buildThanks();
        stow(scene, thanks.wave);
        stow(scene, thanks.beam);
      }
      for (const o of objectives) if (o.kind === "intercept") stow(scene, roadSlot(o.path.map(([x, y]) => [x, y])).mesh);
    },
    frame({ state, events = [] }) {
      for (const e of events) if (e.type === "captive-freed") startThanks(e, state.time);
      syncCamps(state, state.time);
      syncThanks(state.time);
      syncRoads(state.objective);
    },
    clear() {
      for (const slot of camps) dropCamp(slot);
      stopThanks();
      for (const slot of roads) {
        slot.shown = false;
        leave(slot.mesh);
      }
    },
    snapshot() {
      return {
        camps: camps.filter((s) => s.id !== null).map((s) => s.state),
        roads: roads.filter((r) => r.shown).length,
        thanks: thanks !== null && thanks.at !== null,
        pool: { camps: camps.length, roads: roads.length },
        started: { ...stats },
      };
    },
  };
}
