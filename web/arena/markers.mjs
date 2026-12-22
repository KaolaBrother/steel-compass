import { Mesh, MeshBasicMaterial, MeshStandardMaterial } from "@vrpai/sdk";
import { createWorld, heightAt } from "../../slice/kinematics.mjs";
import { LANES } from "../../slice/tuning.mjs";
import { flatRingGeometry } from "../fx-cards.mjs";
import { enter, leave } from "../fx-park.mjs";
import { FOUNDRY_LOOK } from "./citadel.mjs";
import { createBuilder, shapeRing, toGeometry } from "./mesh-builder.mjs";
import { SIDE_LOOK } from "./sides.mjs";

export const MARKER_LOOK = Object.freeze({
  stone: Object.freeze([0.56, 0.52, 0.44]),
  stoneDark: Object.freeze([0.36, 0.33, 0.29]),
  brass: Object.freeze([0.78, 0.58, 0.22]),
  beacon: Object.freeze([0.35, 0.78, 0.9]),
  beaconCore: Object.freeze([0.9, 0.96, 0.78]),
  start: Object.freeze([0.24, 0.56, 0.32]),
  startMark: Object.freeze([0.78, 0.9, 0.52]),
  gate: Object.freeze([0.52, 0.2, 0.16]),
  gateBand: Object.freeze([0.86, 0.58, 0.2]),
  lamp: Object.freeze([1, 0.72, 0.28]),
});

const MATERIAL_DEFS = Object.freeze({
  marker: { color: 0xffffff, roughness: 0.78, metalness: 0.08 },
  worn: { color: 0xffd18a, emissive: 0x5a2600, emissiveIntensity: 0.35, roughness: 0.72, metalness: 0.08 },
  critical: { color: 0xff8a70, emissive: 0xa81400, emissiveIntensity: 0.9, roughness: 0.68, metalness: 0.06 },
  charred: { color: 0x4a4038, roughness: 0.95, metalness: 0 },
  warning: { color: 0xffd68a, emissive: 0xff6a12, emissiveIntensity: 1.1, roughness: 0.6, metalness: 0.08 },
  live: { color: 0xd8f4ff, emissive: 0x1d7fd0, emissiveIntensity: 1.2, roughness: 0.6, metalness: 0.1 },
  held: { color: 0xc8ffd0, emissive: 0x1f9a3a, emissiveIntensity: 0.9, roughness: 0.66, metalness: 0.1 },
});

export const OUTPOST_LOOK = Object.freeze({
  lift: 0.09,
  band: 0.34,
  segments: 40,
  mast: 4.2,
  low: 1.15,
  high: 4.1,
  ring: Object.freeze({ opacity: 0.85, pulse: 5 }),
  fill: Object.freeze({ opacity: 0.3 }),
});

const RELAY_MATERIALS = Object.freeze({ idle: "marker", active: "live", contested: "warning", held: "held" });

const materials = new Map();
const geometries = new Map();

export function markerMaterial(name) {
  if (!materials.has(name)) materials.set(name, new MeshStandardMaterial({ vertexColors: true, ...MATERIAL_DEFS[name] }));
  return materials.get(name);
}

function ring(x, z, r, n = 12) {
  return shapeRing({ circle: [x, z, r] }, n);
}

function prismCircle(g, x, z, r, y0, y1, color, n = 12) {
  g.prism(ring(x, z, r, n), y0, y1, color);
}

function startGeometry() {
  const L = MARKER_LOOK;
  const g = createBuilder();
  prismCircle(g, 0, 0, 1.35, 0, 0.1, L.stoneDark, 8);
  prismCircle(g, 0, 0, 1.12, 0.1, 0.16, L.start, 8);
  prismCircle(g, 0, 0, 1.36, 0.02, 0.08, L.brass, 8);
  g.fill([[-0.55, -0.36], [0.55, -0.36], [0, 0.74]], () => 0.18, L.startMark);
  return g;
}

function beaconGeometry() {
  const L = MARKER_LOOK;
  const g = createBuilder();
  prismCircle(g, 0, 0, 0.82, 0, 0.18, L.stoneDark, 8);
  prismCircle(g, 0, 0, 0.62, 0.18, 0.42, L.stone, 8);
  prismCircle(g, 0, 0, 0.42, 0.42, 0.56, L.brass, 8);
  prismCircle(g, 0, 0, 0.2, 0.56, 2.0, L.brass, 8);
  prismCircle(g, 0, 0, 0.5, 1.9, 2.05, L.brass, 8);
  prismCircle(g, 0, 0, 0.44, 2.05, 2.76, L.beacon, 6);
  prismCircle(g, 0, 0, 0.23, 2.16, 2.88, L.beaconCore, 6);
  prismCircle(g, 0, 0, 0.16, 2.76, 2.94, L.brass, 8);
  return g;
}

function gateGeometry() {
  const L = MARKER_LOOK;
  const g = createBuilder();
  g.box(0, 0, 0, 2.78, 0.08, 0.92, 0, L.stoneDark);
  g.box(0, 0.08, 0, 2.36, 0.045, 0.58, 0, L.stone);
  g.fill([[-0.58, -0.24], [0.58, -0.24], [0, 0.38]], () => 0.14, L.gate);
  for (const side of [-1, 1]) {
    g.box(side * 1.15, 0.08, 0, 0.42, 0.12, 0.5, 0, L.stoneDark);
    g.box(side * 1.15, 0.2, 0, 0.32, 1.78, 0.36, 0, L.gate);
    g.box(side * 1.15, 1.22, 0, 0.4, 0.18, 0.42, 0, L.gateBand);
  }
  g.box(0, 1.86, 0, 2.7, 0.28, 0.44, 0, L.gate);
  g.box(0, 2.02, 0, 2.2, 0.16, 0.5, 0, L.gateBand);
  prismCircle(g, 0, 0, 0.26, 1.25, 1.68, L.lamp, 8);
  prismCircle(g, 0, 0, 0.32, 1.68, 1.8, L.gateBand, 8);
  return g;
}

function relayGeometry() {
  const F = FOUNDRY_LOOK;
  const g = createBuilder();
  g.box(0, 0, 0, 1.9, 0.22, 1.9, 0, F.deck);
  g.box(0, 0.22, 0, 1.5, 0.08, 1.5, 0, F.hazard);
  g.box(0, 0.3, 0, 1.1, 0.5, 1.1, 0, F.strut);
  prismCircle(g, 0, 0, 0.16, 0.8, 2.9, F.post, 8);
  for (const y of [1.3, 1.75, 2.2]) prismCircle(g, 0, 0, 0.42, y, y + 0.12, MARKER_LOOK.brass, 10);
  for (const side of [-1, 1]) g.box(side * 0.5, 2.55, 0, 0.9, 0.08, 0.1, 0, F.strut);
  prismCircle(g, 0, 0, 0.3, 2.9, 3.3, F.flame, 8);
  prismCircle(g, 0, 0, 0.36, 3.3, 3.4, F.post, 8);
  return g;
}

function plungerGeometry() {
  const L = MARKER_LOOK;
  const F = FOUNDRY_LOOK;
  const g = createBuilder();
  g.box(0, 0, 0, 1.3, 0.12, 1.3, 0, L.stoneDark);
  g.box(0, 0.12, 0, 0.96, 0.72, 0.96, 0, F.hazard);
  g.box(0, 0.3, 0, 1, 0.12, 1, 0, F.strut);
  g.box(0, 0.6, 0, 1, 0.12, 1, 0, F.strut);
  prismCircle(g, 0, 0, 0.12, 0.84, 1.62, F.post, 8);
  g.box(0, 1.6, 0, 1.3, 0.2, 0.24, 0, L.gate);
  return g;
}

function mastGeometry() {
  const L = MARKER_LOOK;
  const g = createBuilder();
  prismCircle(g, 0, 0, 0.62, 0, 0.12, L.stoneDark, 8);
  prismCircle(g, 0, 0, 0.36, 0.12, 0.3, L.stone, 8);
  prismCircle(g, 0, 0, 0.075, 0.3, OUTPOST_LOOK.mast, FOUNDRY_LOOK.post, 8);
  prismCircle(g, 0, 0, 0.15, OUTPOST_LOOK.mast, OUTPOST_LOOK.mast + 0.18, L.brass, 8);
  return g;
}

function flagGeometry() {
  const g = createBuilder();
  const white = [1, 1, 1];
  const shade = [0.72, 0.72, 0.72];
  const rows = [[0.05, 0], [0.75, 0.16], [1.45, 0.02], [2.1, 0.18]];
  for (const want of [[0, 0, 1], [0, 0, -1]]) {
    for (let i = 0; i < rows.length - 1; i += 1) {
      const [x0, z0] = rows[i];
      const [x1, z1] = rows[i + 1];
      g.quad([x0, -1.15, z0], [x1, -1.15, z1], [x1, 0, z1], [x0, 0, z0], i === 1 ? shade : white, want);
    }
  }
  return g;
}

function builderOf(kind) {
  if (kind === "mast") return mastGeometry();
  if (kind === "flag") return flagGeometry();
  if (kind === "relay") return relayGeometry();
  if (kind === "plunger") return plungerGeometry();
  if (kind === "start") return startGeometry();
  if (kind === "beacon") return beaconGeometry();
  return gateGeometry();
}

export function markerGeometry(kind) {
  if (!geometries.has(kind)) geometries.set(kind, toGeometry(builderOf(kind)));
  return geometries.get(kind);
}

function centreOf(outline) {
  let x = 0;
  let y = 0;
  for (const p of outline) {
    x += p[0];
    y += p[1];
  }
  return [x / outline.length, y / outline.length];
}

function inward(arena, at) {
  const [cx, cy] = centreOf(arena.outline);
  const dx = cx - at[0];
  const dy = cy - at[1];
  const d = Math.hypot(dx, dy);
  return d > 1e-6 ? [dx / d, dy / d] : [0, 1];
}

function yawAlong(dx, dy) {
  return Math.atan2(dx, dy);
}

function makeMesh(kind, name, x, y, base, yaw, castShadow) {
  const mesh = new Mesh(markerGeometry(kind), markerMaterial("marker"));
  mesh.name = name;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  mesh.position.set(x, base, y);
  mesh.rotation.y = yaw;
  return { kind, name, mesh, material: "marker", state: "idle", writes: 0 };
}

function setMaterial(entry, name) {
  if (entry.material === name) return false;
  entry.material = name;
  entry.mesh.material = markerMaterial(name);
  entry.writes += 1;
  return true;
}

function beaconMaterial(beacon) {
  if (!beacon || beacon.spMax <= 0) return "marker";
  if (beacon.sp <= 0) return "charred";
  const ratio = beacon.sp / beacon.spMax;
  if (ratio <= 1 / 3) return "critical";
  if (ratio <= 2 / 3) return "worn";
  return "marker";
}

const sideMaterials = new Map();

function sideMaterial(role, side) {
  const key = `${role}:${side}`;
  if (!sideMaterials.has(key)) {
    const { color } = SIDE_LOOK[side];
    sideMaterials.set(key, role === "flag"
      ? new MeshStandardMaterial({ color, vertexColors: true, emissive: color, emissiveIntensity: 0.35, roughness: 0.8, metalness: 0 })
      : new MeshBasicMaterial({ color, transparent: true, opacity: OUTPOST_LOOK[role].opacity, depthWrite: false }));
  }
  return sideMaterials.get(key);
}

function createOutpostView(world, { name, at: [x, y] }) {
  const L = OUTPOST_LOOK;
  const { radius } = LANES.outpost;
  const ground = heightAt(world, x, y);
  const make = (role, geometry, material, lift, shadow) => {
    const mesh = new Mesh(geometry, material);
    mesh.name = `arena:outpost:${name}:${role}`;
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    mesh.position.set(x, ground + lift, y);
    return mesh;
  };
  const mast = make("mast", markerGeometry("mast"), markerMaterial("marker"), 0.02, true);
  const flag = make("flag", markerGeometry("flag"), sideMaterial("flag", "none"), L.low, true);
  const ring = make("ring", flatRingGeometry(1, 1 - L.band / radius, L.segments), sideMaterial("ring", "none"), L.lift, false);
  const fill = make("fill", flatRingGeometry(1, 0.02, L.segments), sideMaterial("fill", "none"), L.lift - 0.02, false);
  ring.scale.set(radius, 1, radius);
  fill.scale.set(0.01, 1, 0.01);
  const state = { name, live: true, owner: null, side: "none", fill: 0, contested: false };

  function wear(mesh, role, side) {
    const next = sideMaterial(role, side);
    if (mesh.material !== next) mesh.material = next;
  }

  return {
    state,
    meshes: [mast, ring, fill, flag],
    sync(post, time) {
      const live = post?.live === true;
      if (live !== state.live) {
        state.live = live;
        for (const mesh of [mast, ring, fill, flag]) {
          if (live) enter(null, mesh);
          else leave(mesh);
        }
      }
      if (!live) return;
      const amount = Math.round(Math.abs(post.fill) * 50) / 50;
      const side = amount === 0 ? "none" : post.fill > 0 ? "own" : "foe";
      Object.assign(state, { owner: post.owner, contested: post.contested });
      wear(ring, "ring", post.contested && Math.sin(time * L.ring.pulse) > 0 ? "none" : post.owner ?? "none");
      if (amount === state.fill && side === state.side) return;
      state.fill = amount;
      state.side = side;
      wear(flag, "flag", side);
      wear(fill, "fill", side);
      const reach = Math.max(0.01, (radius - L.band) * amount);
      fill.scale.set(reach, 1, reach);
      flag.position.y = ground + L.low + (L.high - L.low) * amount;
    },
  };
}

export function createMarkerViews(arena, { outposts = [] } = {}) {
  const world = createWorld(arena);
  const m = arena.markers;
  const centre = centreOf(arena.outline);
  const entries = [];
  const startDir = m.beacon ? [m.beacon[0] - m.start[0], m.beacon[1] - m.start[1]] : [centre[0] - m.start[0], centre[1] - m.start[1]];
  const startLen = Math.hypot(...startDir) || 1;
  entries.push(makeMesh("start", "arena:marker:start", m.start[0], m.start[1], heightAt(world, m.start[0], m.start[1]) + 0.01, yawAlong(startDir[0] / startLen, startDir[1] / startLen), false));
  if (m.beacon) entries.push(makeMesh("beacon", "arena:marker:beacon", m.beacon[0], m.beacon[1], heightAt(world, m.beacon[0], m.beacon[1]), 0, true));
  if (m.secondBeacon) entries.push(makeMesh("beacon", "arena:marker:second-beacon", m.secondBeacon[0], m.secondBeacon[1], heightAt(world, m.secondBeacon[0], m.secondBeacon[1]), 0, true));
  for (const gate of m.gates) {
    const [dx, dy] = inward(arena, gate.at);
    entries.push(makeMesh("gate", `arena:marker:gate:${gate.name}`, gate.at[0] + dx * 0.55, gate.at[1] + dy * 0.55, heightAt(world, gate.at[0], gate.at[1]) + 0.01, yawAlong(dx, dy), true));
  }
  for (const o of m.objectives ?? []) {
    if (o.form !== "relay" && o.form !== "plunger") continue;
    entries.push(makeMesh(o.form, `arena:marker:relay:${o.name}`, o.at[0], o.at[1], heightAt(world, o.at[0], o.at[1]), yawAlong(...inward(arena, o.at)), true));
  }
  const gates = new Map(entries.filter((entry) => entry.kind === "gate").map((entry) => [entry.name.slice("arena:marker:gate:".length), entry]));
  const relays = new Map(entries.filter((entry) => entry.kind === "relay" || entry.kind === "plunger").map((entry) => [entry.name.slice("arena:marker:relay:".length), entry]));
  const beacons = entries.filter((entry) => entry.kind === "beacon");
  const posts = outposts.map((post) => createOutpostView(world, post));
  let writes = 0;
  return {
    entries,
    meshes: [...entries.map((entry) => entry.mesh), ...posts.flatMap((post) => post.meshes)],
    enter(scene) {
      for (const entry of entries) enter(scene, entry.mesh);
      for (const mesh of posts.flatMap((post) => post.meshes)) enter(scene, mesh);
    },
    sync(cues = null, time = 0) {
      let changed = 0;
      beacons.forEach((beacon, side) => {
        const material = beaconMaterial((side === 0 ? cues?.beacon : cues?.secondBeacon) ?? null);
        changed += setMaterial(beacon, material) ? 1 : 0;
        beacon.state = material;
      });
      for (const [name, entry] of gates) {
        const state = cues?.gates?.find((gate) => gate.name === name)?.state ?? "idle";
        const warning = state === "warning";
        changed += setMaterial(entry, warning ? "warning" : "marker") ? 1 : 0;
        const pulse = warning ? 1 + 0.035 * Math.sin(time * 12) : 1;
        entry.mesh.scale.set(pulse, 1, pulse);
        entry.state = state;
      }
      for (const [name, entry] of relays) {
        const zone = cues?.zones?.find((z) => z.name === name) ?? null;
        const state = zone?.state ?? "idle";
        changed += setMaterial(entry, RELAY_MATERIALS[state] ?? "marker") ? 1 : 0;
        const pulse = state === "active" || state === "contested" ? 1 + 0.04 * Math.sin(time * 6) : 1;
        entry.mesh.scale.set(pulse, 1, pulse);
        entry.state = state;
      }
      posts.forEach((post, k) => post.sync(cues?.outposts?.[k] ?? null, time));
      writes += changed;
      return changed;
    },
    reset() {
      for (const entry of entries) {
        setMaterial(entry, "marker");
        entry.state = "idle";
        entry.mesh.scale.set(1, 1, 1);
      }
    },
    snapshot() {
      return {
        markers: entries.length,
        writes,
        states: entries.map((entry) => ({ kind: entry.kind, name: entry.name, state: entry.state, material: entry.material })),
        ...(posts.length > 0 ? { outposts: posts.map((post) => ({ ...post.state })) } : {}),
      };
    },
  };
}
