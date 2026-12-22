import { TRAIN } from "../../slice/tuning.mjs";
import { measureRail, trackAt } from "../../slice/train.mjs";
import { createBuilder, toGeometry } from "./mesh-builder.mjs";

export const TRAIN_VIEW_KINDS = Object.freeze(["train", "gun-car", "troop-car"]);

const DARK = [0.07, 0.07, 0.08];
const IRON = [0.15, 0.15, 0.16];
const BRASS = [0.62, 0.45, 0.16];
const UP = [0, 1, 0];

export const TRAIN_LOOK = Object.freeze({
  gauge: 0.8,
  rail: Object.freeze({ width: 0.13, base: 0.03, top: 0.14, color: Object.freeze([0.34, 0.34, 0.35]) }),
  sleeper: Object.freeze({ every: 0.98, width: 2.3, depth: 0.28, top: 0.062, color: Object.freeze([0.27, 0.22, 0.175]) }),
  bed: Object.freeze({ width: 2.5, shoulder: 0.42, lift: 0.026, sunk: 0.005, color: Object.freeze([0.37, 0.335, 0.285]), edge: Object.freeze([0.44, 0.395, 0.325]) }),
  sample: 0.9,
  fork: 2.9,
  blade: Object.freeze({ length: 2.8, y: 0.16, steel: Object.freeze([0.7, 0.72, 0.75]), mark: Object.freeze([1, 1, 1]) }),
  lever: Object.freeze({ post: 1.9, head: 2.0, arm: 1.7, stone: Object.freeze([0.4, 0.38, 0.35]), hazard: Object.freeze([0.86, 0.62, 0.14]) }),
  tunnel: Object.freeze({ half: 1.95, wall: 0.75, depth: 2.7, height: 3.15, stone: Object.freeze([0.42, 0.4, 0.37]), stoneDark: Object.freeze([0.3, 0.285, 0.265]), turf: Object.freeze([0.27, 0.34, 0.2]) }),
  stop: Object.freeze({ gap: 0.75, beam: Object.freeze([0.66, 0.16, 0.1]) }),
  boiler: Object.freeze({ y: 1.42, r: 0.6, from: -1.75, to: 0.6 }),
  flap: Object.freeze({ hinge: 0.86, y: 1.0, r: 0.8, color: Object.freeze([0.2, 0.2, 0.22]), band: Object.freeze([0.62, 0.2, 0.12]) }),
  wheel: Object.freeze({ r: 0.46, crank: 0.2, x: 1.06, y: 0.6 }),
  mark: Object.freeze({ half: 1.0, deep: 0.62, band: 0.42, y: 0.17 }),
});

export function trainBuilds({ box, drum, barrel, frustumGeometry }) {
  const wheel = (z, r, y = 0) => [
    drum(r, r, 0.16, 16, { y, z, rz: Math.PI / 2, color: IRON }),
    drum(r * 0.42, r * 0.42, 0.22, 10, { y, z, rz: Math.PI / 2, color: DARK }),
  ];
  const bogies = [-1.55, -0.85, 0.85, 1.55].flatMap((z) => wheel(z, 0.33));
  const coupling = box(0.24, 0.14, 0.8, { y: 0.52, z: -2.4, color: DARK });
  return {
    train(c) {
      const B = TRAIN_LOOK.boiler;
      const middle = (B.from + B.to) / 2;
      const long = B.to - B.from;
      const plough = [[-1.24, -1.72], [1.24, -1.72], [0, -2.72]];
      const ploughTop = [[-0.92, -1.72], [0.92, -1.72], [0, -2.12]];
      const cabB = [[-1.12, 2.16], [1.12, 2.16], [1.12, 0.66], [-1.12, 0.66]];
      const cabT = [[-1.0, 2.1], [1.0, 2.1], [1.0, 0.76], [-1.0, 0.76]];
      return {
        hull: [
          box(1.76, 0.3, 4.0, { y: 0.66, z: 0.1, color: DARK }),
          { geometry: frustumGeometry(0.1, 0.98, plough, ploughTop), color: c.blade },
          box(1.5, 0.12, 0.1, { x: -0.62, y: 0.86, z: -2.06, ry: 0.68, color: c.accent }),
          box(1.5, 0.12, 0.1, { x: 0.62, y: 0.86, z: -2.06, ry: -0.68, color: c.accent }),
          box(2.3, 0.08, 2.5, { y: 0.96, z: middle, color: c.hull }),
          drum(B.r, B.r, long, 18, { y: B.y, z: middle, rx: Math.PI / 2, color: IRON }),
          drum(B.r + 0.07, B.r + 0.07, 0.34, 18, { y: B.y, z: B.from - 0.05, rx: Math.PI / 2, color: c.hull }),
          drum(0.44, 0.44, 0.08, 14, { y: B.y, z: B.from - 0.25, rx: Math.PI / 2, color: c.accent }),
          drum(0.27, 0.33, 0.34, 12, { y: B.y + B.r + 0.1, z: -0.35, color: BRASS }),
          { geometry: frustumGeometry(0.8, 2.34, cabB, cabT), color: c.hull },
          box(2.32, 0.12, 1.78, { y: 2.4, z: 1.42, color: DARK }),
          box(1.5, 0.05, 1.0, { y: 2.48, z: 1.42, color: c.accent }),
          box(2.26, 0.34, 0.1, { y: 0.62, z: 2.16, color: c.accent }),
        ],
        turret: [
          drum(0.22, 0.28, 0.62, 12, { y: 0.3, color: c.hull }),
          drum(0.36, 0.24, 0.24, 14, { y: 0.7, color: DARK }),
          drum(0.38, 0.38, 0.06, 14, { y: 0.84, color: c.accent }),
          drum(0.26, 0.26, 0.02, 12, { y: 0.88, color: DARK }),
        ],
        sides: [...wheel(-1.05, TRAIN_LOOK.wheel.r), ...wheel(-0.05, TRAIN_LOOK.wheel.r), ...wheel(0.95, TRAIN_LOOK.wheel.r), ...wheel(-1.78, 0.28, -0.18), ...wheel(1.78, 0.28, -0.18)],
        track: { x: 0.9, h: TRAIN_LOOK.wheel.y * 2, len: 4.2 },
        muzzle: { x: 0, y: 0.8, z: 0 },
        turretY: B.y + B.r - 0.06,
        turretZ: -1.42,
      };
    },
    "gun-car"(c) {
      const low = [[-1.16, 2.1], [1.16, 2.1], [1.16, -2.1], [-1.16, -2.1]];
      const top = [[-0.98, 1.86], [0.98, 1.86], [0.98, -1.86], [-0.98, -1.86]];
      return {
        hull: [
          box(1.7, 0.26, 4.1, { y: 0.56, color: DARK }),
          { geometry: frustumGeometry(0.62, 1.26, low, top), color: c.hull },
          box(1.9, 0.07, 0.2, { y: 1.28, z: -1.66, color: c.accent }),
          box(1.9, 0.07, 0.2, { y: 1.28, z: 1.66, color: c.accent }),
          box(2.4, 0.14, 0.12, { y: 0.78, z: -2.08, color: c.accent }),
          box(2.4, 0.14, 0.12, { y: 0.78, z: 2.08, color: c.accent }),
          drum(1.0, 1.06, 0.12, 18, { y: 1.3, color: DARK }),
          coupling,
        ],
        turret: [
          drum(0.74, 0.88, 0.5, 14, { y: 0.24, color: c.turret }),
          box(1.16, 0.42, 0.9, { y: 0.28, z: -0.34, color: c.turret }),
          barrel(0.1, 1.6, -0.27, 0.3, -1.42, { color: IRON }),
          barrel(0.1, 1.6, 0.27, 0.3, -1.42, { color: IRON }),
          drum(0.15, 0.15, 0.22, 10, { x: -0.27, y: 0.3, z: -2.14, rx: -Math.PI / 2, color: DARK }),
          drum(0.15, 0.15, 0.22, 10, { x: 0.27, y: 0.3, z: -2.14, rx: -Math.PI / 2, color: DARK }),
          box(0.86, 0.06, 0.6, { y: 0.52, z: 0.1, color: c.accent }),
        ],
        sides: bogies,
        track: { x: 0.86, h: 0.94, len: 4.0 },
        muzzle: { x: 0, y: 0.3, z: -2.3 },
        turretY: 1.34,
      };
    },
    "troop-car"(c) {
      const low = [[-1.14, 2.12], [1.14, 2.12], [1.14, -2.12], [-1.14, -2.12]];
      const top = [[-1.02, 2.0], [1.02, 2.0], [1.02, -2.0], [-1.02, -2.0]];
      const slits = [-1.45, 1.45].flatMap((z) => [-1, 1].map((side) => box(0.06, 0.14, 0.7, { x: side * 1.08, y: 1.66, z, color: DARK })));
      return {
        hull: [
          box(1.7, 0.26, 4.1, { y: 0.56, color: DARK }),
          { geometry: frustumGeometry(0.62, 2.0, low, top), color: c.hull },
          box(2.2, 0.98, 1.3, { y: 1.2, color: DARK }),
          box(1.7, 0.1, 3.7, { y: 2.03, color: c.turret }),
          box(1.72, 0.05, 0.26, { y: 2.09, z: -1.5, color: c.accent }),
          box(1.72, 0.05, 0.26, { y: 2.09, z: -0.5, color: c.accent }),
          ...slits,
          coupling,
        ],
        turret: [
          drum(0.4, 0.46, 0.28, 12, { y: 0.14, color: c.turret }),
          drum(0.3, 0.3, 0.06, 12, { y: 0.3, color: c.accent }),
        ],
        sides: bogies,
        track: { x: 0.86, h: 0.94, len: 4.0 },
        muzzle: { x: 0, y: 0.2, z: -0.4 },
        turretY: 2.08,
        turretZ: 1.1,
      };
    },
  };
}

function samplesOf(at, length) {
  const n = Math.max(1, Math.ceil(length / TRAIN_LOOK.sample));
  const out = [];
  for (let k = 0; k <= n; k += 1) out.push(at((length * k) / n));
  return out.filter((p, k) => k === 0 || k === n || Math.abs(p.fx * out[k - 1].fy - p.fy * out[k - 1].fx) > 1e-4 || Math.abs(p.fx * out[k + 1].fy - p.fy * out[k + 1].fx) > 1e-4);
}

function poseOn(track, lo, hi) {
  return (s) => {
    const [x, y] = track(s);
    const [ax, ay] = track(Math.min(hi, s + 0.8));
    const [bx, by] = track(Math.max(lo, s - 0.8));
    const d = Math.hypot(ax - bx, ay - by) || 1;
    return { x, y, fx: (ax - bx) / d, fy: (ay - by) / d };
  };
}

export function railTracks(boss) {
  const rail = measureRail(boss);
  const { entry, loop } = rail;
  return [
    { kind: "loop", length: loop.length, clear: [0, 0], at: poseOn((s) => trackAt(rail, null, entry.length + ((s % loop.length) + loop.length) % loop.length), -Infinity, Infinity) },
    { kind: "entry", length: entry.length, clear: [0, TRAIN_LOOK.fork], at: poseOn((s) => trackAt(rail, null, s), 0, entry.length) },
    ...rail.spurs.map((spur, k) => ({
      kind: "spur",
      length: spur.track.length,
      clear: [TRAIN_LOOK.fork, 0],
      at: poseOn((s) => trackAt(rail, { spur: k, at: 0 }, Math.max(1e-6, s)), 0, spur.track.length),
    })),
  ];
}

function ribbon(g, points, from, to, y, color, height) {
  for (let k = 1; k < points.length; k += 1) {
    const a = points[k - 1];
    const b = points[k];
    const p = (q, o) => {
      const x = q.x - q.fy * o;
      const z = q.y + q.fx * o;
      return [x, height(x, z) + y, z];
    };
    g.quad(p(a, from), p(b, from), p(b, to), p(a, to), color, UP);
  }
}

function edge(g, points, o, low, high, sign, color, height) {
  for (let k = 1; k < points.length; k += 1) {
    const a = points[k - 1];
    const b = points[k];
    const p = (q, y) => {
      const x = q.x - q.fy * o;
      const z = q.y + q.fx * o;
      return [x, height(x, z) + y, z];
    };
    g.quad(p(a, low), p(b, low), p(b, high), p(a, high), color, [-a.fy * sign, 0, a.fx * sign]);
  }
}

export function railGeometry(boss, height = () => 0, L = TRAIN_LOOK) {
  const g = createBuilder();
  for (const track of railTracks(boss)) {
    const points = samplesOf(track.at, track.length);
    const half = L.bed.width / 2;
    const lift = L.bed.lift - (track.kind === "loop" ? 0 : L.bed.sunk);
    ribbon(g, points, -half, half, lift, L.bed.color, height);
    ribbon(g, points, -half - L.bed.shoulder, -half, lift - 0.002, L.bed.edge, height);
    ribbon(g, points, half, half + L.bed.shoulder, lift - 0.002, L.bed.edge, height);
    const n = Math.floor((track.length - track.clear[0] - track.clear[1]) / L.sleeper.every);
    for (let k = 0; k < n; k += 1) {
      const p = track.at(track.clear[0] + (k + 0.5) * L.sleeper.every);
      sleeper(g, p, height(p.x, p.y), L.sleeper);
    }
    for (const side of [-L.gauge, L.gauge]) {
      const r = L.rail;
      ribbon(g, points, side - r.width / 2, side + r.width / 2, r.top, r.color, height);
      edge(g, points, side - r.width / 2, r.base, r.top, -1, r.color, height);
      edge(g, points, side + r.width / 2, r.base, r.top, 1, r.color, height);
    }
  }
  return toGeometry(g);
}

function sleeper(g, p, base, S) {
  const at = (u, v, y) => [p.x + p.fx * u - p.fy * v, base + y, p.y + p.fy * u + p.fx * v];
  const u = S.depth / 2;
  const v = S.width / 2;
  g.quad(at(-u, -v, S.top), at(u, -v, S.top), at(u, v, S.top), at(-u, v, S.top), S.color, UP);
  g.quad(at(u, -v, 0), at(u, v, 0), at(u, v, S.top), at(u, -v, S.top), S.color, [p.fx, 0, p.fy]);
  g.quad(at(-u, -v, 0), at(-u, v, 0), at(-u, v, S.top), at(-u, -v, S.top), S.color, [-p.fx, 0, -p.fy]);
}

function yawOf(fx, fy) {
  return Math.atan2(-fx, -fy);
}

function kitAt(g, p, base) {
  const yaw = yawOf(p.fx, p.fy);
  return (right, y, ahead, sx, sy, sz, color) => g.box(p.x + p.fx * ahead - p.fy * right, base + y, p.y + p.fy * ahead + p.fx * right, sx, sy, sz, yaw, color);
}

function tunnel(g, p, base, T) {
  const put = kitAt(g, p, base);
  const wide = 2 * (T.half + T.wall);
  for (const side of [-1, 1]) {
    put(side * (T.half + T.wall / 2), 0, 0, T.wall, T.height, T.depth * 2, T.stone);
    put(side * (T.half + T.wall / 2), 0, T.depth - 0.1, T.wall + 0.24, T.height + 0.3, 0.6, T.stoneDark);
  }
  put(0, T.height, 0, wide, 0.55, T.depth * 2, T.stone);
  put(0, T.height + 0.55, -0.3, wide - 0.5, 0.35, T.depth * 2 - 0.9, T.turf);
  put(0, T.height, T.depth - 0.1, wide + 0.3, 0.8, 0.6, T.stoneDark);
  put(0, 0, -T.depth + 0.1, wide, T.height, 0.2, [0.02, 0.02, 0.025]);
}

function buffer(g, p, base, S) {
  const put = kitAt(g, p, base);
  for (const side of [-0.8, 0.8]) put(side, 0, S.gap + 0.25, 0.26, 1.0, 0.7, IRON);
  put(0, 0.72, S.gap, 2.5, 0.42, 0.24, S.beam);
  put(0, 0.84, S.gap - 0.13, 0.9, 0.18, 0.04, [0.9, 0.86, 0.76]);
}

function stand(g, x, y, base, L) {
  g.box(x, base, y, 1.5, 0.16, 1.5, 0, L.stone);
  g.box(x, base + 0.16, y, 1.1, 0.06, 1.1, 0, L.hazard);
  g.box(x, base + 0.22, y, 0.62, 0.62, 0.62, 0, IRON);
  g.box(x, base + 0.84, y, 0.2, L.post - 0.84, 0.2, 0, IRON);
  g.box(x, base + 1.5, y, 0.36, 0.14, 0.36, 0, L.hazard);
}

export function worksGeometry(boss, height = () => 0, L = TRAIN_LOOK) {
  const g = createBuilder();
  const rail = measureRail(boss);
  const [, entry, ...spurs] = railTracks(boss);
  const mouth = entry.at(0);
  tunnel(g, mouth, height(mouth.x, mouth.y), L.tunnel);
  for (const spur of spurs) {
    const end = spur.at(spur.length);
    buffer(g, end, height(end.x, end.y), L.stop);
  }
  for (const { lever: [x, y] } of rail.spurs) stand(g, x, y, height(x, y), L.lever);
  return toGeometry(g);
}

function chevron(g, z, w, d, t, y, color) {
  for (const side of [-1, 1]) g.quad([0, y, z - d], [side * w, y, z], [side * w, y, z + t], [0, y, z + t - d], color, UP);
}

export function bladeGeometry(L = TRAIN_LOOK) {
  const g = createBuilder();
  const B = L.blade;
  for (const side of [-L.gauge, L.gauge]) g.box(side, B.y - 0.1, -B.length / 2, 0.15, 0.14, B.length, 0, B.steel);
  chevron(g, -0.9, 0.5, 0.45, 0.3, B.y, B.mark);
  chevron(g, -1.8, 0.5, 0.45, 0.3, B.y, B.mark);
  return toGeometry(g);
}

export function signalGeometry(L = TRAIN_LOOK.lever) {
  const g = createBuilder();
  const ring = Array.from({ length: 10 }, (_, k) => [Math.cos((k * Math.PI) / 5) * 0.34, Math.sin((k * Math.PI) / 5) * 0.34]);
  g.prism(ring, -0.1, 0.5, [1, 1, 1]);
  const y = 0.1;
  g.box(0, y, -L.arm / 2, 0.26, 0.12, L.arm * 0.7, 0, [1, 1, 1]);
  const tip = [[-0.48, -L.arm * 0.72], [0.48, -L.arm * 0.72], [0, -L.arm - 0.25]];
  g.prism(tip, y, y + 0.12, [1, 1, 1]);
  return toGeometry(g);
}

export function flapGeometry(L = TRAIN_LOOK) {
  const g = createBuilder();
  const F = L.flap;
  const half = (L.boiler.to - L.boiler.from) / 2;
  const steps = 5;
  const point = (k, r) => {
    const a = (k / steps) * 1.36 - 0.12;
    return [Math.cos(a) * r - F.hinge, L.boiler.y - F.y + Math.sin(a) * r];
  };
  for (let k = 0; k < steps; k += 1) {
    const [x0, y0] = point(k, F.r);
    const [x1, y1] = point(k + 1, F.r);
    const [u0, v0] = point(k, F.r - 0.07);
    const [u1, v1] = point(k + 1, F.r - 0.07);
    const out = [y1 - y0, x0 - x1, 0];
    const color = k === 2 ? F.band : F.color;
    g.quad([x0, y0, -half], [x0, y0, half], [x1, y1, half], [x1, y1, -half], color, out);
    g.quad([u0, v0, -half], [u0, v0, half], [u1, v1, half], [u1, v1, -half], IRON, [-out[0], -out[1], 0]);
    for (const z of [-half, half]) g.quad([x0, y0, z], [x1, y1, z], [u1, v1, z], [u0, v0, z], F.color, [0, 0, z]);
  }
  return toGeometry(g);
}

export function glowGeometry(L = TRAIN_LOOK.boiler) {
  const g = createBuilder();
  const n = 14;
  const r = L.r + 0.03;
  const from = L.from + 0.2;
  const to = L.to - 0.06;
  for (let k = 0; k < n; k += 1) {
    const a = (k * 2 * Math.PI) / n;
    const b = ((k + 1) * 2 * Math.PI) / n;
    const mid = (a + b) / 2;
    g.quad([Math.cos(a) * r, L.y + Math.sin(a) * r, from], [Math.cos(b) * r, L.y + Math.sin(b) * r, from], [Math.cos(b) * r, L.y + Math.sin(b) * r, to], [Math.cos(a) * r, L.y + Math.sin(a) * r, to], [1, 1, 1], [Math.cos(mid), Math.sin(mid), 0]);
  }
  return toGeometry(g);
}

export function lightsGeometry(L = TRAIN_LOOK.boiler) {
  const g = createBuilder();
  const ring = Array.from({ length: 10 }, (_, k) => [Math.cos((k * Math.PI) / 5) * 0.2, Math.sin((k * Math.PI) / 5) * 0.2]);
  for (let k = 0; k < ring.length; k += 1) {
    const a = ring[k];
    const b = ring[(k + 1) % ring.length];
    const at = ([x, y], z) => [x, L.y + 0.74 + y, z];
    g.tri([0, L.y + 0.74, L.from - 0.34], at(a, L.from - 0.34), at(b, L.from - 0.34), [1, 1, 1], [0, 0, -1]);
    g.quad(at(a, L.from - 0.34), at(b, L.from - 0.34), at(b, L.from), at(a, L.from), [1, 1, 1], [a[0] + b[0], a[1] + b[1], 0]);
  }
  for (const side of [-1, 1]) g.quad([side * 1.08, 1.6, 1.0], [side * 1.08, 1.6, 1.7], [side * 1.06, 1.95, 1.7], [side * 1.06, 1.95, 1.0], [1, 1, 1], [side, 0, 0]);
  return toGeometry(g);
}

export function beamGeometry() {
  const g = createBuilder();
  const y = 0.2;
  g.quad([-0.5, y, -2.9], [0.5, y, -2.9], [1.9, y, -9.4], [-1.9, y, -9.4], [1, 1, 1], UP);
  return toGeometry(g);
}

export function rodGeometry(L = TRAIN_LOOK.wheel) {
  const g = createBuilder();
  for (const side of [-1, 1]) {
    g.box(side * L.x, -0.07, -0.05, 0.08, 0.14, 2.3, 0, BRASS);
    for (const z of [-1.05, -0.05, 0.95]) g.box(side * L.x, -0.11, z, 0.12, 0.22, 0.22, 0, DARK);
  }
  return toGeometry(g);
}

export function doorGeometry() {
  const g = createBuilder();
  for (const side of [-1, 1]) {
    g.box(side * 1.14, 0.68, 0, 0.08, 1.04, 1.36, 0, [0.24, 0.24, 0.27]);
    g.box(side * 1.17, 0.74, 0, 0.08, 0.08, 1.24, 0, [0.72, 0.5, 0.12]);
    g.box(side * 1.17, 1.56, 0, 0.08, 0.08, 1.24, 0, [0.72, 0.5, 0.12]);
    g.box(side * 1.18, 1.1, 0.42, 0.06, 0.1, 0.24, 0, [0.72, 0.5, 0.12]);
  }
  return toGeometry(g);
}

export function frameGeometry() {
  const g = createBuilder();
  const soot = [0.06, 0.055, 0.05];
  const ash = [0.13, 0.115, 0.1];
  for (const side of [-0.7, 0.7]) g.box(side, 0.44, 0, 0.2, 0.2, 4.1, 0, ash);
  g.box(0, 0.44, 2.4, 0.2, 0.14, 0.7, 0, soot);
  g.box(0, 0.44, -2.4, 0.2, 0.14, 0.8, 0, soot);
  for (const z of [-1.9, 0, 1.9]) g.box(0, 0.46, z, 1.5, 0.14, 0.22, 0, ash);
  for (const z of [-1.2, 1.2]) for (const side of [-0.86, 0.86]) for (const d of [-0.36, 0.36]) g.box(side, 0.14, z + d, 0.16, 0.56, 0.56, 0, soot);
  g.box(0.35, 0.58, -0.8, 0.7, 0.16, 0.5, 0.5, soot);
  g.box(-0.4, 0.58, 0.9, 0.5, 0.12, 0.8, -0.4, soot);
  return toGeometry(g);
}

export function markGeometry(L = TRAIN_LOOK.mark) {
  const g = createBuilder();
  chevron(g, 0.1, L.half, L.deep, L.band, L.y, [1, 1, 1]);
  return toGeometry(g);
}

export const TRAIN_NOSE = TRAIN.length / 2 + 0.5;
