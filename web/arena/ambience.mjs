import { BufferAttribute, BufferGeometry, DataTexture, InstancedMesh, MeshStandardMaterial } from "@vrpai/sdk";
import { createWorld, heightAt } from "../../slice/kinematics.mjs";
import { pointInPolygon } from "../../slice/geom.mjs";
import { flatCardGeometry } from "../fx-cards.mjs";
import { counterClockwise, shapeCentre, shapeRing } from "./mesh-builder.mjs";
import { chance } from "./solid-forms.mjs";
import { shapeDistance } from "./world-detail.mjs";

export const AMBIENCE = Object.freeze({
  caps: Object.freeze({
    high: Object.freeze({ ripples: 72, motes: 48, mist: 9, every: 2 }),
    medium: Object.freeze({ ripples: 44, motes: 28, mist: 5, every: 2 }),
    low: Object.freeze({ ripples: 18, motes: 8, mist: 0, every: 3 }),
  }),
  hidden: 0.001,
  reach: 6,
  wind: Object.freeze([0.9, 0.42]),
  sites: 6,
  ripple: Object.freeze({ lift: 0.075, life: Object.freeze([2.8, 4.6]), travel: 1.3, length: Object.freeze([1.7, 3.4]), width: 0.36, edge: 0.45, color: 0xd6ecff, opacity: 0.62, glow: 0.16, sunk: -0.05, room: 7 }),
  lap: Object.freeze({ share: 0.4, from: 1.5, to: 0.55, length: 2.4 }),
  mist: Object.freeze({ lift: 1.5, step: 0.06, size: Object.freeze([7, 11]), drift: 1.6, period: Object.freeze([26, 44]), opacity: 0.42, color: 0xdfe8f2 }),
});

export const MOTES = Object.freeze({
  dust: Object.freeze({ size: Object.freeze([0.14, 0.24]), life: Object.freeze([6, 11]), low: 0.5, high: 3.6, climb: 0.05, drift: 0.55, sway: 0.35, color: 0xfff0cf, glow: 0.5 }),
  sand: Object.freeze({ size: Object.freeze([0.14, 0.24]), life: Object.freeze([3, 5.5]), low: 0.25, high: 1.6, climb: 0.02, drift: 2.1, sway: 0.2, color: 0xf2d49a, glow: 0.35 }),
  leaf: Object.freeze({ size: Object.freeze([0.34, 0.52]), life: Object.freeze([5, 9]), low: 0.15, high: 4.2, climb: -1, drift: 0.7, sway: 0.7, color: 0xd98a3a, glow: 0.12 }),
  pine: Object.freeze({ size: Object.freeze([0.3, 0.44]), life: Object.freeze([6, 10]), low: 0.15, high: 4, climb: -1, drift: 0.4, sway: 0.6, color: 0x7fae5a, glow: 0.12 }),
  firefly: Object.freeze({ size: Object.freeze([0.22, 0.34]), life: Object.freeze([4, 8]), low: 0.5, high: 1.9, climb: 0.06, drift: 0.08, sway: 1.1, color: 0xd8ff7a, glow: 3.2, blink: 5 }),
  ember: Object.freeze({ size: Object.freeze([0.18, 0.32]), life: Object.freeze([2.6, 5]), low: 0.1, high: 1.4, climb: 0.95, drift: 0.7, sway: 0.4, color: 0xff8a34, glow: 3 }),
  ash: Object.freeze({ size: Object.freeze([0.14, 0.24]), life: Object.freeze([6, 10]), low: 0.3, high: 4, climb: -0.6, drift: 0.5, sway: 0.4, color: 0xc9ced8, glow: 0.3 }),
});

export const STAGE_AIR = Object.freeze({
  courtyard: Object.freeze({ motes: Object.freeze(["dust"]) }),
  desert: Object.freeze({ motes: Object.freeze(["sand"]) }),
  salt: Object.freeze({ motes: Object.freeze(["sand"]) }),
  oasis: Object.freeze({ motes: Object.freeze(["sand"]) }),
  gorge: Object.freeze({ motes: Object.freeze(["sand"]) }),
  river: Object.freeze({ motes: Object.freeze(["leaf"]) }),
  fort: Object.freeze({ motes: Object.freeze(["leaf"]) }),
  forest: Object.freeze({ motes: Object.freeze(["firefly", "pine"]) }),
  citadel: Object.freeze({ motes: Object.freeze(["ash"]) }),
  forecourt: Object.freeze({ motes: Object.freeze(["ash"]) }),
  foundry: Object.freeze({ motes: Object.freeze(["ember"]) }),
  harbour: Object.freeze({ motes: Object.freeze([]), mist: "water" }),
  siege: Object.freeze({ motes: Object.freeze(["ember"]) }),
  beach: Object.freeze({ motes: Object.freeze(["sand"]) }),
});

const LEAVES = new Set(["leaf", "pine"]);
const TAU = Math.PI * 2;

function between([lo, hi], k) {
  return lo + (hi - lo) * k;
}

function smooth(t) {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
}

export function swell(t) {
  return smooth(t / 0.3) * smooth((1 - t) / 0.35);
}

function geometryFrom(points, faces) {
  const positions = [];
  const normals = [];
  for (const [a, b, c] of faces) {
    const [p, q, r] = [points[a], points[b], points[c]];
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    for (const w of [p, q, r]) {
      positions.push(...w);
      normals.push(n[0] / l, n[1] / l, n[2] / l);
    }
  }
  const count = positions.length / 3;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(count * 2), 2));
  geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(count * 2), 2));
  geometry.setIndex(new BufferAttribute(Uint16Array.from({ length: count }, (_, i) => i), 1));
  return geometry;
}

export function crestGeometry(steps = 8) {
  const points = [];
  const faces = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = t - 0.5;
    const bow = 0.9 * (1 - (2 * t - 1) ** 2);
    const half = 0.5 * Math.sin(Math.PI * Math.min(0.97, Math.max(0.03, t)));
    points.push([x, 0, bow - half], [x, 0, bow + half]);
    if (i === 0) continue;
    const k = i * 2;
    faces.push([k - 2, k - 1, k + 1], [k - 2, k + 1, k]);
  }
  return geometryFrom(points, faces);
}

export function speckGeometry() {
  const p = [[0.5, 0, 0], [-0.5, 0, 0], [0, 0.5, 0], [0, -0.5, 0], [0, 0, 0.5], [0, 0, -0.5]];
  return geometryFrom(p, [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]]);
}

export function leafGeometry() {
  const p = [[-0.5, 0, 0], [0, 0.08, 0.26], [0.5, 0, 0], [0, 0.08, -0.26], [0, -0.04, 0]];
  return geometryFrom(p, [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4], [1, 0, 4], [2, 1, 4], [3, 2, 4], [0, 3, 4]]);
}

export function mistPixels(size = 64) {
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const v = ((y + 0.5) / size) * 2 - 1;
      const wave = 0.12 * Math.sin(u * 5 + v * 3) + 0.1 * Math.sin(v * 7 - u * 2);
      const k = smooth(1 - Math.hypot(u, v) * (1.02 + wave * 0.6));
      const i = (y * size + x) * 4;
      out[i] = 255;
      out[i + 1] = 255;
      out[i + 2] = 255;
      out[i + 3] = Math.round(255 * k * (0.85 + wave));
    }
  }
  return out;
}

function writeMatrix(out, x, y, z, yaw, sx, sy, sz, tilt = 0) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const p = Math.cos(tilt);
  const q = Math.sin(tilt);
  out[0] = c * sx; out[1] = 0; out[2] = -s * sx; out[3] = 0;
  out[4] = s * q * sy; out[5] = p * sy; out[6] = c * q * sy; out[7] = 0;
  out[8] = s * p * sz; out[9] = -q * sz; out[10] = c * p * sz; out[11] = 0;
  out[12] = x; out[13] = y; out[14] = z; out[15] = 1;
  for (let i = 0; i < 15; i += 1) out[i] = Math.round(out[i] * 1000) / 1000;
  return out;
}

function hide(out, x, y, z) {
  return writeMatrix(out, x, y, z, 0, AMBIENCE.hidden, AMBIENCE.hidden, AMBIENCE.hidden);
}

function box(shape) {
  const ring = shapeRing(shape, 16);
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function areaOf(shape) {
  const ring = counterClockwise(shapeRing(shape, 16));
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
}

export function shoreEdges(arena, water, step = 1.1) {
  const ring = counterClockwise(shapeRing(water.shape, 20));
  const others = arena.water.filter((w) => w !== water && !w.ravine);
  const out = [];
  for (let i = 0; i < ring.length; i += 1) {
    const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1e-6) continue;
    const u = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    const n = [u[1], -u[0]];
    const parts = Math.max(1, Math.round(length / step));
    for (let k = 0; k < parts; k += 1) {
      const t = (k + 0.5) / parts;
      const x = a[0] + (b[0] - a[0]) * t;
      const y = a[1] + (b[1] - a[1]) * t;
      const open = others.some((w) => shapeDistance(w.shape, x + n[0] * 0.3, y + n[1] * 0.3) < 0);
      if (!open) out.push({ edge: i, x, y, u, n, length: length / parts, from: k / parts, to: (k + 1) / parts });
    }
  }
  return out;
}

export function rippleSites(arena, count) {
  const R = AMBIENCE.ripple;
  const waters = arena.water.map((water, id) => ({ water, id })).filter(({ water }) => !water.ravine);
  if (waters.length === 0 || count === 0) return [];
  const areas = waters.map(({ water }) => Math.sqrt(areaOf(water.shape)));
  const total = areas.reduce((a, b) => a + b, 0);
  const dry = (x, y) => arena.solids.some((s) => shapeDistance(s.shape, x, y) < 0.25);
  const out = [];
  waters.forEach(({ water, id }, w) => {
    const share = Math.min(Math.ceil(areas[w] ** 2 / AMBIENCE.ripple.room), Math.max(2, Math.floor((count * areas[w]) / total)));
    const shore = shoreEdges(arena, water);
    const [x0, y0, x1, y1] = box(water.shape);
    const fl = Math.hypot(water.flow?.[0] ?? 0, water.flow?.[1] ?? 0);
    const wl = Math.hypot(...AMBIENCE.wind);
    const dir = fl > 0 ? [water.flow[0] / fl, water.flow[1] / fl] : [AMBIENCE.wind[0] / wl, AMBIENCE.wind[1] / wl];
    const inside = (x, y, room) => shapeDistance(water.shape, x, y) < -room && !dry(x, y);
    for (let i = 0; i < share && out.length < count; i += 1) {
      const lap = shore.length > 0 && chance(id * 61 + 5, i) < AMBIENCE.lap.share;
      const sites = [];
      for (let k = 0; k < AMBIENCE.sites * 12 && sites.length < AMBIENCE.sites; k += 1) {
        const salt = id * 997 + i * 31;
        if (lap) {
          const e = shore[Math.floor(chance(salt, k) * shore.length)];
          const L = AMBIENCE.lap;
          const [fx, fy] = [e.x - e.n[0] * L.from, e.y - e.n[1] * L.from];
          if (inside(fx, fy, R.edge * 0.6)) sites.push({ x: fx, y: fy, dx: e.n[0] * (L.from - L.to), dy: e.n[1] * (L.from - L.to), length: Math.min(L.length, e.length * 2.2) });
          continue;
        }
        const x = x0 + (x1 - x0) * chance(salt, k * 2);
        const y = y0 + (y1 - y0) * chance(salt + 1, k * 2 + 1);
        const travel = R.travel * (0.7 + 0.6 * chance(salt + 2, k));
        const length = between(R.length, chance(salt + 3, k));
        const room = R.edge + length * 0.3;
        if (inside(x, y, room) && inside(x + dir[0] * travel, y + dir[1] * travel, room)) sites.push({ x, y, dx: dir[0] * travel, dy: dir[1] * travel, length });
      }
      if (sites.length > 0) out.push({ water: id, lap, sites, life: between(R.life, chance(id * 13 + 7, i)), phase: chance(id * 17 + 3, i) });
    }
  });
  return out;
}

export function airSites(arena, count, salt = 1) {
  const [x0, y0, x1, y1] = box({ polygon: arena.outline });
  const out = [];
  for (let k = 0; k < count * 20 && out.length < count; k += 1) {
    const x = x0 + (x1 - x0) * chance(salt, k * 2);
    const y = y0 + (y1 - y0) * chance(salt + 1, k * 2 + 1);
    if (pointInPolygon(arena.outline, x, y)) out.push([x, y]);
  }
  return out;
}

export function mistBanks(arena, look, count) {
  const fog = arena.cover.filter((c) => c.kind === "fog").map((c) => c.shape);
  const over = STAGE_AIR[look]?.mist === "water" ? arena.water.filter((w) => !w.ravine).map((w) => w.shape) : [];
  const shapes = [...fog, ...over];
  const out = [];
  for (let i = 0; i < count && shapes.length > 0; i += 1) {
    const shape = shapes[i % shapes.length];
    const [x0, y0, x1, y1] = box(shape);
    let at = shapeCentre(shape);
    for (let k = 0; k < 24 && i >= shapes.length; k += 1) {
      const p = [x0 + (x1 - x0) * chance(i * 7 + 1, k * 2), y0 + (y1 - y0) * chance(i * 7 + 2, k * 2 + 1)];
      if (shapeDistance(shape, p[0], p[1]) < -1.2) {
        at = p;
        break;
      }
    }
    const M = AMBIENCE.mist;
    const reach = Math.min(x1 - x0, y1 - y0);
    out.push({ x: at[0], y: at[1], size: Math.min(between(M.size, chance(i, 71)), Math.max(4, reach * 1.3)), period: between(M.period, chance(i, 72)), phase: chance(i, 73) * TAU, yaw: chance(i, 74) * TAU });
  }
  return out;
}

function material(options) {
  return new MeshStandardMaterial({ roughness: 1, metalness: 0, transparent: true, depthWrite: false, ...options });
}

function layer(name, geometry, surface, count, [x0, y0, x1, y1]) {
  const mesh = new InstancedMesh(geometry, surface, count);
  mesh.name = `air:${name}`;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  const scratch = new Array(16);
  for (let i = 0; i < count; i += 1) mesh.setMatrixAt(i, writeMatrix(scratch, i % 2 === 0 ? x0 : x1, i % 4 < 2 ? 0 : AMBIENCE.reach, i % 4 === 0 || i % 4 === 3 ? y0 : y1, 0, AMBIENCE.hidden, AMBIENCE.hidden, AMBIENCE.hidden));
  return mesh;
}

export function createAmbience(arena, { look = null, quality = null, isReducedMotion = () => false } = {}) {
  const world = createWorld(arena);
  const height = (x, y) => heightAt(world, x, y);
  const top = AMBIENCE.caps.high;
  const caps = () => AMBIENCE.caps[quality?.preset?.name] ?? top;
  const air = STAGE_AIR[look] ?? STAGE_AIR.courtyard;
  const ripples = rippleSites(arena, top.ripples);
  const banks = mistBanks(arena, look, top.mist);
  const spots = airSites(arena, 160, arena.outline.length * 7 + 3);
  const span = box({ polygon: arena.outline });
  const meshes = [];
  const R = AMBIENCE.ripple;
  const M = AMBIENCE.mist;
  const scratch = new Array(16);

  const rippleMesh = ripples.length === 0 ? null : layer("ripples", crestGeometry(), material({ color: R.color, emissive: R.color, emissiveIntensity: R.glow, opacity: R.opacity, roughness: 0.4 }), ripples.length, span);
  if (rippleMesh) meshes.push(rippleMesh);
  const swarms = air.motes.map((kind) => {
    const K = MOTES[kind];
    const count = Math.floor(top.motes / air.motes.length);
    const mesh = layer(kind, LEAVES.has(kind) ? leafGeometry() : speckGeometry(), material({ color: K.color, emissive: K.color, emissiveIntensity: K.glow, opacity: 0.92 }), count, span);
    meshes.push(mesh);
    return { kind, K, mesh, count, order: Math.floor(chance(count, kind.length) * 1000) };
  });
  const mistMesh = banks.length === 0 ? null : layer("mist", flatCardGeometry(1, 1), material({ color: M.color, emissive: M.color, emissiveIntensity: 0.06, opacity: M.opacity, map: new DataTexture(mistPixels(), 64, 64) }), banks.length, span);
  if (mistMesh) meshes.push(mistMesh);

  let clock = 0;
  let frames = 0;
  let writes = 0;
  let still = false;
  const shown = { ripples: 0, motes: 0, mist: 0 };

  function drawRipples(limit, levelOf) {
    if (!rippleMesh) return;
    shown.ripples = 0;
    ripples.forEach((r, i) => {
      const pace = clock / r.life + r.phase;
      const turn = Math.floor(pace);
      const t = pace - turn;
      const site = r.sites[turn % r.sites.length];
      const level = levelOf(r.water);
      const grown = swell(t);
      const spare = limit < ripples.length && Math.floor(((i + 1) * limit) / ripples.length) === Math.floor((i * limit) / ripples.length);
      if (spare || level < R.sunk || grown < 0.02) {
        rippleMesh.setMatrixAt(i, hide(scratch, site.x, height(site.x, site.y), site.y));
        return;
      }
      const x = site.x + site.dx * t;
      const z = site.y + site.dy * t;
      const yaw = Math.atan2(site.dx, site.dy);
      rippleMesh.setMatrixAt(i, writeMatrix(scratch, x, height(site.x, site.y) + R.lift + level, z, yaw, site.length * (0.55 + 0.45 * grown), 1, R.width * grown * (r.lap ? 1.35 : 1)));
      shown.ripples += 1;
    });
    writes += 1;
  }

  function drawSwarm(swarm, limit) {
    const { K, mesh, count, order } = swarm;
    for (let i = 0; i < count; i += 1) {
      if (i >= limit) {
        const [hx, hz] = spots[i % spots.length];
        mesh.setMatrixAt(i, hide(scratch, hx, height(hx, hz), hz));
        continue;
      }
      const life = between(K.life, chance(order, i));
      const pace = clock / life + chance(order + 1, i);
      const turn = Math.floor(pace);
      const t = pace - turn;
      const age = t * life;
      const salt = order + i * 53 + turn * 7;
      const [px, pz] = spots[Math.floor(chance(salt, 1) * spots.length) % spots.length];
      const a = chance(salt, 2) * TAU;
      const rise = K.climb < 0 ? K.high + (K.low - K.high) * t * Math.min(1, -K.climb) : between([K.low, K.high], chance(salt, 3)) + K.climb * age;
      const x = px + AMBIENCE.wind[0] * K.drift * age + Math.sin(age * 1.3 + a) * K.sway;
      const z = pz + AMBIENCE.wind[1] * K.drift * age + Math.cos(age * 1.1 + a) * K.sway;
      const beat = K.blink ? 0.35 + 0.65 * Math.max(0, Math.sin(age * K.blink + a)) : 1;
      const s = Math.max(0.001, between(K.size, chance(salt, 4)) * swell(t) * beat);
      mesh.setMatrixAt(i, writeMatrix(scratch, x, height(px, pz) + rise, z, a + age * 1.4, s, s, s, Math.sin(age * 2.1 + a) * 0.8));
      shown.motes += 1;
    }
    writes += 1;
  }

  function drawMist(limit) {
    if (!mistMesh) return;
    shown.mist = 0;
    banks.forEach((b, i) => {
      if (i >= limit) {
        mistMesh.setMatrixAt(i, hide(scratch, b.x, height(b.x, b.y), b.y));
        return;
      }
      const a = (clock / b.period) * TAU + b.phase;
      const breath = 1 + 0.1 * Math.sin(a * 1.7);
      mistMesh.setMatrixAt(i, writeMatrix(scratch, b.x + Math.cos(a) * M.drift, height(b.x, b.y) + M.lift + i * M.step, b.y + Math.sin(a) * M.drift * 0.7, b.yaw + Math.sin(a) * 0.2, b.size * breath, 1, b.size * breath * 0.8));
      shown.mist += 1;
    });
    writes += 1;
  }

  return {
    meshes,
    step(dt, levelOf = () => 0) {
      const cap = caps();
      const calm = Boolean(isReducedMotion());
      if (calm && still) return false;
      if (!calm) clock += Math.min(0.1, Math.max(0, dt));
      const beat = frames % cap.every;
      frames += 1;
      if (calm || beat === 0) drawRipples(cap.ripples, levelOf);
      if (calm || beat === 1) {
        shown.motes = 0;
        for (const swarm of swarms) drawSwarm(swarm, calm ? 0 : Math.floor(cap.motes / swarms.length));
        drawMist(cap.mist);
      }
      still = calm;
      return true;
    },
    snapshot() {
      return { clock, writes, ripples: ripples.length, banks: banks.length, shown: { ...shown }, meshes: meshes.map((m) => m.name) };
    },
  };
}
