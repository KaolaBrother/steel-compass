import { Mesh, MeshStandardMaterial, Quaternion, Vector3 } from "@vrpai/sdk";
import { createWorld, heightAt } from "../../slice/kinematics.mjs";
import { ARENA, ARENA_VIEW, PROPS } from "../../slice/tuning.mjs";
import { collapseSlab, crucibleSegments, railLine, turntableParapets } from "../../slice/arena/compile.mjs";
import { freightNose } from "../../slice/rails.mjs";
import { sluiceClosure, tideLevel, turntableAngle } from "../../slice/world-props.mjs";
import { palm } from "./desert.mjs";
import { FREIGHT_LOOK, freightBody, layRails, signalBody } from "./freight-models.mjs";
import { gantryBody } from "./gantry-model.mjs";
import { createBuilder, shapeRing, toGeometry } from "./mesh-builder.mjs";

const DEG = Math.PI / 180;
const W = ARENA_VIEW.world;
const UP = new Vector3(0, 1, 0);
const AXIS_Z = new Vector3(0, 0, 1);

export const TOY_LOOK = Object.freeze({
  freightBlink: 14,
  barrel: Object.freeze({ body: Object.freeze([0.74, 0.2, 0.14]), hoop: Object.freeze([0.3, 0.3, 0.32]), height: 1.1 }),
  "ammo-dump": Object.freeze({ body: Object.freeze([0.36, 0.42, 0.26]), lid: Object.freeze([0.5, 0.52, 0.32]), mark: Object.freeze([0.86, 0.7, 0.2]) }),
  topple: Object.freeze({ body: Object.freeze([0.62, 0.56, 0.48]), band: Object.freeze([0.46, 0.4, 0.34]), roof: Object.freeze([0.5, 0.24, 0.18]), width: 1.4 }),
  barrier: Object.freeze({ body: Object.freeze([0.85, 0.7, 0.2]), band: Object.freeze([0.16, 0.16, 0.18]), height: 1.3 }),
  bridge: Object.freeze({ deck: Object.freeze([0.46, 0.33, 0.21]), rail: Object.freeze([0.36, 0.26, 0.17]), thick: 0.25, railHeight: 0.6, keg: Object.freeze([0.78, 0.16, 0.12]), wire: Object.freeze([0.95, 0.78, 0.22]), kegRadius: 0.3, kegHeight: 0.8 }),
  emplacement: Object.freeze({ base: Object.freeze([0.42, 0.44, 0.4]), gun: Object.freeze([0.3, 0.32, 0.3]), height: 0.7 }),
  tree: Object.freeze({
    bark: Object.freeze([0.34, 0.24, 0.16]),
    crown: Object.freeze([Object.freeze([0.18, 0.36, 0.17]), Object.freeze([0.22, 0.42, 0.2]), Object.freeze([0.15, 0.3, 0.15])]),
    mark: Object.freeze([0.95, 0.52, 0.12]),
    trunk: 0.32,
    crownRadius: 1.5,
    markAt: 1,
    markHeight: 0.28,
  }),
  derrick: Object.freeze({
    steel: Object.freeze([0.3, 0.25, 0.22]),
    rust: Object.freeze([0.58, 0.28, 0.14]),
    crown: Object.freeze([0.42, 0.2, 0.12]),
    foot: 1.15,
    head: 0.3,
    leg: 0.11,
    brace: 0.06,
    bays: 4,
    pipe: 0.13,
  }),
  sluice: Object.freeze({
    leaf: Object.freeze([0.44, 0.32, 0.2]),
    band: Object.freeze([0.22, 0.22, 0.24]),
    post: Object.freeze([0.26, 0.25, 0.26]),
    wheel: Object.freeze([0.2, 0.2, 0.22]),
    hub: Object.freeze([0.86, 0.2, 0.14]),
    height: 1.8,
    thick: 0.24,
    postHeight: 1.1,
    wheelRadius: 0.75,
    spokes: 6,
  }),
  pipeline: Object.freeze({ pipe: Object.freeze([0.4, 0.38, 0.34]), flange: Object.freeze([0.62, 0.5, 0.22]), sleeper: Object.freeze([0.46, 0.4, 0.33]), marker: Object.freeze([0.92, 0.74, 0.16]), plate: Object.freeze([0.36, 0.34, 0.31]), lift: 0.22, size: 0.5, flangeSize: 0.66, flangeLength: 0.14, sleeperHeight: 0.24, markerHeight: 0.9 }),
  turntable: Object.freeze({
    deck: Object.freeze([0.36, 0.36, 0.38]),
    rim: Object.freeze([0.22, 0.22, 0.24]),
    tread: Object.freeze([0.46, 0.45, 0.43]),
    parapet: Object.freeze([0.5, 0.53, 0.6]),
    stripe: Object.freeze([0.9, 0.68, 0.14]),
    hub: Object.freeze([0.62, 0.2, 0.14]),
    house: Object.freeze([0.34, 0.36, 0.4]),
    deckTop: 0.03,
    rimWidth: 0.3,
    treadWidth: 0.5,
    hubRadius: 0.55,
    stripeHeight: 0.14,
    houseSize: 0.9,
    houseHeight: 1.3,
  }),
  crucible: Object.freeze({
    metal: Object.freeze([0.8, 0.5, 0.3]),
    kerb: Object.freeze([0.3, 0.29, 0.29]),
    kerbTop: Object.freeze([0.5, 0.36, 0.22]),
    bed: Object.freeze([0.12, 0.11, 0.11]),
    vessel: Object.freeze([0.28, 0.26, 0.26]),
    lip: Object.freeze([0.95, 0.5, 0.16]),
    frame: Object.freeze([0.36, 0.34, 0.36]),
    kerbWidth: 0.3,
    kerbHeight: 0.22,
    thick: 0.06,
    inset: 0.18,
    vesselHeight: 1.8,
    frameHeight: 2.6,
    level: Object.freeze({ cool: -0.05, warning: 0.0, pouring: 0.09, cooling: 0.03 }),
  }),
  tide: Object.freeze({
    post: Object.freeze([0.86, 0.86, 0.82]),
    mark: Object.freeze([0.7, 0.16, 0.14]),
    float: Object.freeze([0.95, 0.62, 0.16]),
    cap: Object.freeze([0.2, 0.2, 0.22]),
    postHeight: 2.2,
    postWidth: 0.22,
    marks: 5,
    floatSize: 0.42,
    floatHeight: 0.2,
    top: 1.7,
    bottom: 0.35,
    offset: 0.32,
  }),
  collapse: Object.freeze({
    stone: Object.freeze([0.6, 0.55, 0.5]),
    crack: Object.freeze([0.3, 0.2, 0.16]),
    cap: Object.freeze([0.46, 0.42, 0.38]),
    pad: 0.07,
    cracks: 3,
    tilt: 0.55,
  }),
  fixture: Object.freeze({ post: Object.freeze([0.3, 0.3, 0.34]), lamp: Object.freeze([0.95, 0.75, 0.2]), plate: Object.freeze([0.55, 0.55, 0.5]), pad: Object.freeze([0.3, 0.55, 0.5]) }),
});

const MATERIAL_DEFS = Object.freeze({
  toy: { color: 0xffffff, roughness: 0.8, metalness: 0.05 },
  hot: { color: 0xffffff, emissive: 0xff5a1a, emissiveIntensity: 1.4, roughness: 0.6, metalness: 0.05 },
  scorched: { color: 0x9a8a7a, roughness: 0.9, metalness: 0 },
  charred: { color: 0x6e6259, roughness: 0.95, metalness: 0 },
  ally: { color: 0x9cf0dc, emissive: 0x0b4a40, emissiveIntensity: 0.6, roughness: 0.7, metalness: 0.1 },
  molten: { color: 0x5a2a10, emissive: 0xff5010, emissiveIntensity: 1.5, roughness: 0.4, metalness: 0.1 },
  signal: { color: 0xff3a22, emissive: 0xff1c08, emissiveIntensity: 1.1, roughness: 0.6, metalness: 0 },
  crust: { color: 0x4a4440, roughness: 0.95, metalness: 0.1 },
});

const materials = new Map();

export function toyMaterial(name) {
  if (!materials.has(name)) materials.set(name, new MeshStandardMaterial({ vertexColors: true, ...MATERIAL_DEFS[name] }));
  return materials.get(name);
}

export function yawOf(dx, dy) {
  return Math.atan2(-dy, dx);
}

function ease(t) {
  const k = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return k * k * (3 - 2 * k);
}

function unit(x, y) {
  const l = Math.sqrt(x * x + y * y) || 1;
  return [x / l, y / l];
}

function ring(cx, cy, r, n = 12) {
  return shapeRing({ circle: [cx, cy, r] }, n);
}

function barrelBody() {
  const look = TOY_LOOK.barrel;
  const r = PROPS.barrel.radius;
  const g = createBuilder();
  g.prism(ring(0, 0, r), 0, look.height, look.body);
  for (const y of [0.18, look.height - 0.26]) g.prism(ring(0, 0, r + 0.03), y, y + 0.08, look.hoop);
  return { g };
}

function dumpBody() {
  const look = TOY_LOOK["ammo-dump"];
  const [w, d] = PROPS.ammoDump.size;
  const g = createBuilder();
  g.box(-w / 4, 0, 0, w / 2 - 0.06, 0.6, d, 0, look.body);
  g.box(w / 4, 0, 0, w / 2 - 0.06, 0.6, d, 0, look.body);
  g.box(-0.1, 0.6, 0.05, w * 0.42, 0.45, d * 0.7, 0.12, look.lid);
  g.box(-0.1, 1.05, 0.05, 0.3, 0.02, 0.3, 0.12, look.mark);
  return { g };
}

function treeBody(prop) {
  const look = TOY_LOOK.tree;
  const length = PROPS.topple.length[prop.form];
  const g = createBuilder();
  g.prism(ring(0, 0, look.trunk, 8), 0, length * 0.62, look.bark);
  g.prism(ring(0, 0, look.trunk + 0.04, 8), look.markAt, look.markAt + look.markHeight, look.mark);
  const tiers = look.crown.length;
  for (let k = 0; k < tiers; k += 1) {
    const base = length * (0.32 + 0.2 * k);
    const r = look.crownRadius * (1 - 0.26 * k);
    g.prism(ring(0, 0, r, 9), base, base + length * 0.26, look.crown[k]);
  }
  return { g };
}

function sluiceBody(prop, world) {
  const look = TOY_LOOK.sluice;
  const points = prop.gate.polyline;
  const [ox, oy] = points[0];
  const base = heightAt(world, ox, oy);
  const g = createBuilder();
  for (let i = 0; i + 1 < points.length; i += 1) {
    const a = [points[i][0] - ox, points[i][1] - oy];
    const b = [points[i + 1][0] - ox, points[i + 1][1] - oy];
    const leaf = shapeRing({ capsule: [a[0], a[1], b[0], b[1], look.thick / 2] });
    g.prism(leaf, 0, look.height - 0.25, look.leaf);
    g.prism(leaf, look.height - 0.25, look.height, look.band);
    g.prism(shapeRing({ capsule: [a[0], a[1], b[0], b[1], look.thick / 2 + 0.02] }), look.height * 0.45, look.height * 0.45 + 0.12, look.band);
  }
  return { g, pivot: [ox, oy], base };
}

function palmBody(prop) {
  const look = TOY_LOOK.tree;
  const g = createBuilder();
  palm(g, 0, 0, 0, PROPS.topple.length[prop.form] - 0.5, prop.id);
  g.prism(ring(0, 0, look.trunk + 0.06, 8), look.markAt, look.markAt + look.markHeight, look.mark);
  return { g };
}

function strut(g, a, b, r, color) {
  const at = ([x, y, z]) => [[x - r, y, z - r], [x + r, y, z - r], [x + r, y, z + r], [x - r, y, z + r]];
  const [p, q] = [at(a), at(b)];
  for (const [i, j, out] of [[0, 1, [0, 0, -1]], [1, 2, [1, 0, 0]], [2, 3, [0, 0, 1]], [3, 0, [-1, 0, 0]]]) g.quad(p[i], p[j], q[j], q[i], color, out);
}

function derrickBody(prop) {
  const look = TOY_LOOK.derrick;
  const top = PROPS.topple.length[prop.form] - 1;
  const g = createBuilder();
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const at = ([x, z], t) => {
    const half = look.foot + (look.head - look.foot) * t;
    return [x * half, top * t, z * half];
  };
  for (const leg of legs) strut(g, at(leg, 0), at(leg, 1), look.leg, look.steel);
  for (let k = 0; k < look.bays; k += 1) {
    const [low, high] = [k / look.bays, (k + 1) / look.bays];
    legs.forEach((leg, i) => {
      const next = legs[(i + 1) % 4];
      strut(g, at(leg, high), at(next, high), look.brace, look.rust);
      strut(g, at(leg, low), at(next, high), look.brace, look.rust);
    });
  }
  g.box(0, top, 0, look.head * 2.6, 0.5, look.head * 2.6, 0, look.crown);
  g.box(0, top + 0.5, 0, look.head * 3.4, 0.22, 0.3, 0, look.steel);
  g.prism(ring(0, 0, look.pipe, 8), 0, top, look.crown);
  return { g };
}

function toppleBody(prop, dress) {
  if (prop.form === "tree") return dress === "oasis" ? palmBody(prop) : treeBody(prop);
  if (prop.form === "crane" && dress === "salt") return derrickBody(prop);
  if (prop.arm) return { g: gantryBody(PROPS.topple.length[prop.form], prop.arm) };
  const look = TOY_LOOK.topple;
  const length = PROPS.topple.length[prop.form];
  const half = look.width / 2;
  const square = [[-half, -half], [half, -half], [half, half], [-half, half]];
  const g = createBuilder();
  g.prism(square, 0, length - 1, look.body);
  for (const y of [length * 0.35, length * 0.7]) g.prism(square.map(([x, z]) => [x * 1.08, z * 1.08]), y, y + 0.22, look.band);
  g.prism(square.map(([x, z]) => [x * 1.15, z * 1.15]), length - 1, length - 0.75, look.band);
  g.prism(square.map(([x, z]) => [x * 0.55, z * 0.55]), length - 0.75, length, look.roof);
  return { g };
}

function barrierBody(prop, world) {
  const look = TOY_LOOK.barrier;
  const points = prop.path.polyline;
  const [ox, oy] = points[0];
  const base = heightAt(world, ox, oy);
  const g = createBuilder();
  for (let i = 0; i + 1 < points.length; i += 1) {
    const a = [points[i][0] - ox, points[i][1] - oy];
    const b = [points[i + 1][0] - ox, points[i + 1][1] - oy];
    const leaf = shapeRing({ capsule: [a[0], a[1], b[0], b[1], PROPS.barrier.radius] });
    g.prism(leaf, 0, look.height - 0.3, look.body);
    g.prism(leaf, look.height - 0.3, look.height, look.band);
  }
  return { g, pivot: [ox, oy], base };
}

function mineBridge(g, look, span, half) {
  const { charges } = PROPS.bridge;
  for (const side of [-1, 1]) {
    g.box(span / 2, look.railHeight, side * (half - 0.15), span, 0.07, 0.07, 0, look.wire);
    for (let k = 0; k < charges; k += 1) g.prism(ring(((k + 0.5) / charges) * span, side * (half - 0.62), look.kegRadius, 8), 0, look.kegHeight, look.keg);
  }
}

function bridgeBody(prop, world) {
  const look = TOY_LOOK.bridge;
  const [sx, sy] = unit(prop.to[0] - prop.from[0], prop.to[1] - prop.from[1]);
  const span = Math.hypot(prop.to[0] - prop.from[0], prop.to[1] - prop.from[1]);
  const half = prop.width / 2;
  const deck = Math.max(heightAt(world, prop.from[0], prop.from[1]), heightAt(world, prop.to[0], prop.to[1])) + 0.12;
  const g = createBuilder();
  g.box(span / 2, -look.thick, 0, span, look.thick, prop.width, 0, look.deck);
  for (const side of [-1, 1]) g.box(span / 2, 0, side * (half - 0.15), span, look.railHeight, 0.3, 0, look.rail);
  if (prop.mined) mineBridge(g, look, span, half);
  return { g, pivot: [prop.from[0], prop.from[1]], base: deck, yaw: yawOf(sx, sy) };
}

function emplacementBody() {
  const look = TOY_LOOK.emplacement;
  const r = PROPS.emplacement.radius;
  const g = createBuilder();
  g.prism(ring(0, 0, r, 14), 0, look.height, look.base);
  g.box(0, look.height, 0, 1.2, 0.5, 1.1, 0, look.gun);
  g.box(1.1, look.height + 0.12, 0, 1.6, 0.22, 0.22, 0, look.gun);
  return { g };
}

function pipelineBody(prop, world) {
  const look = TOY_LOOK.pipeline;
  const [ox, oy] = prop.sections[0].a;
  const base = heightAt(world, ox, oy);
  const g = createBuilder();
  const ground = (x, y) => heightAt(world, x, y) - base;
  prop.sections.forEach((section, k) => {
    const [ax, ay] = section.a;
    const [bx, by] = section.b;
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy);
    const yaw = yawOf(dx, dy);
    const mx = (ax + bx) / 2 - ox;
    const my = (ay + by) / 2 - oy;
    const h = ground((ax + bx) / 2, (ay + by) / 2);
    if (section.buried) {
      g.box(mx, h + 0.005, my, length, 0.03, look.size * 2.2, yaw, look.plate);
      const next = prop.sections[k + 1];
      const prev = prop.sections[k - 1];
      for (const [end, other] of [[section.a, prev], [section.b, next]]) {
        if (!other || other.buried) continue;
        const [ex, ey] = end;
        const eh = ground(ex, ey);
        for (const side of [-1, 1]) {
          const px = ex + (-dy / length) * side * look.size * 1.4 - ox;
          const py = ey + (dx / length) * side * look.size * 1.4 - oy;
          g.box(px, eh, py, 0.16, look.markerHeight, 0.16, yaw, look.marker);
        }
      }
      return;
    }
    g.box(mx, h + look.lift, my, length, look.size, look.size, yaw, look.pipe);
    g.box(ax - ox, ground(ax, ay) + look.lift - 0.08, ay - oy, look.flangeLength, look.flangeSize, look.flangeSize, yaw, look.flange);
    g.box(mx, h, my, 0.3, look.sleeperHeight, look.size * 1.8, yaw, look.sleeper);
    const next = prop.sections[k + 1];
    if (!next || next.buried) g.box(bx - ox, ground(bx, by) + look.lift - 0.08, by - oy, look.flangeLength, look.flangeSize, look.flangeSize, yaw, look.flange);
  });
  return { g, pivot: [ox, oy], base };
}

function turntableBody(prop, world) {
  const look = TOY_LOOK.turntable;
  const T = PROPS.turntable;
  const r = prop.radius;
  const [cx, cy] = prop.at;
  const g = createBuilder();
  g.prism(ring(0, 0, r, 32), -0.04, look.deckTop, look.rim);
  g.prism(ring(0, 0, r - look.rimWidth, 32), look.deckTop, look.deckTop + 0.005, look.deck);
  g.prism(ring(0, 0, look.hubRadius, 16), look.deckTop, look.deckTop + 0.06, look.hub);
  const [ux, uy] = prop.axis;
  const half = Math.sqrt(r * r - T.lane * T.lane) - T.rimGap;
  for (const side of [-0.5, 0.5]) {
    const ox = -uy * T.lane * side;
    const oy = ux * T.lane * side;
    g.prism(shapeRing({ capsule: [ox - ux * half, oy - uy * half, ox + ux * half, oy + uy * half, look.treadWidth / 2] }, 6), look.deckTop, look.deckTop + 0.01, look.tread);
  }
  const top = ARENA_VIEW.heights[T.parapetHeight] ?? ARENA_VIEW.heights.low;
  for (const [a, b] of turntableParapets(prop, 0)) {
    const seg = [a[0] - cx, a[1] - cy, b[0] - cx, b[1] - cy];
    g.prism(shapeRing({ capsule: [...seg, T.parapetRadius] }, 8), look.deckTop, top - look.stripeHeight, look.parapet);
    g.prism(shapeRing({ capsule: [...seg, T.parapetRadius + 0.01] }, 8), top - look.stripeHeight, top, look.stripe);
  }
  return { g, base: heightAt(world, cx, cy) };
}

function crucibleBody(prop, world) {
  const look = TOY_LOOK.crucible;
  const [ox, oy] = prop.at;
  const base = heightAt(world, ox, oy);
  const g = createBuilder();
  for (const [a, b] of crucibleSegments(prop)) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    const mx = (a[0] + b[0]) / 2 - ox;
    const my = (a[1] + b[1]) / 2 - oy;
    g.box(mx, 0, my, length + prop.width - 2 * look.inset, look.thick, prop.width - 2 * look.inset, yawOf(dx, dy), look.metal);
  }
  return { g, pivot: [ox, oy], base };
}

function tideBody() {
  const look = TOY_LOOK.tide;
  const g = createBuilder();
  const h = look.floatSize / 2;
  g.prism([[look.offset - h, -h], [look.offset + h, -h], [look.offset + h, h], [look.offset - h, h]], 0, look.floatHeight, look.float);
  return { g };
}

function centreline(prop) {
  const C = PROPS.collapse;
  const out = [];
  let s0 = 0;
  for (const [a, b] of prop.sections) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const lo = Math.max(0, (C.inset - s0) / l);
    const hi = Math.min(1, (prop.length - C.inset - s0) / l);
    s0 += l;
    if (!(hi > lo) || l === 0) continue;
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    out.push([at(lo), at(hi)]);
  }
  return out;
}

function mean(segments) {
  let x = 0;
  let y = 0;
  for (const [a, b] of segments) {
    x += (a[0] + b[0]) / (2 * segments.length);
    y += (a[1] + b[1]) / (2 * segments.length);
  }
  return [x, y];
}

function collapseBody(prop, world) {
  const look = TOY_LOOK.collapse;
  const line = centreline(prop);
  const [ox, oy] = mean(line);
  const [sx, sy] = mean(collapseSlab(prop));
  const base = heightAt(world, ox, oy);
  const top = ARENA_VIEW.heights.full;
  const r = ARENA.wallRadius.masonry + look.pad;
  const g = createBuilder();
  line.forEach(([a, b], k) => {
    const seg = [a[0] - ox, a[1] - oy, b[0] - ox, b[1] - oy];
    g.prism(shapeRing({ capsule: [...seg, r] }, 6), -0.02, top - 0.18, look.stone);
    g.prism(shapeRing({ capsule: [...seg, r + 0.01] }, 6), top - 0.18, top + 0.02, look.cap);
    for (let c = 1; c <= look.cracks; c += 1) {
      const t = (c + 0.5 * (k % 2)) / (look.cracks + 1);
      const cx = seg[0] + (seg[2] - seg[0]) * t;
      const cy = seg[1] + (seg[3] - seg[1]) * t;
      g.box(cx, 0.1 + 0.3 * (c % 2), cy, 0.08, top - 0.6, 2 * r + 0.04, yawOf(seg[2] - seg[0], seg[3] - seg[1]), look.crack);
    }
  });
  return { g, pivot: [ox, oy], base, slide: [sx - ox, sy - oy] };
}

function bodyOf(prop, world, look) {
  if (prop.kind === "tide") return tideBody();
  if (prop.kind === "collapse") return collapseBody(prop, world);
  if (prop.kind === "turntable") return turntableBody(prop, world);
  if (prop.kind === "crucible") return crucibleBody(prop, world);
  if (prop.kind === "pipeline") return pipelineBody(prop, world);
  if (prop.kind === "barrel") return barrelBody();
  if (prop.kind === "ammo-dump") return dumpBody();
  if (prop.kind === "topple") return toppleBody(prop, look);
  if (prop.kind === "barrier") return barrierBody(prop, world);
  if (prop.kind === "bridge") return bridgeBody(prop, world);
  if (prop.kind === "emplacement") return emplacementBody();
  if (prop.kind === "sluice") return sluiceBody(prop, world);
  if (prop.kind === "freight") return { g: freightBody(prop), pivot: [prop.line.ax, prop.line.ay], yaw: yawOf(prop.line.ux, prop.line.uy) };
  throw new Error(`no toy view for ${prop.kind}`);
}

export function fixtureBuilder(arena, world) {
  const look = TOY_LOOK.fixture;
  const g = createBuilder();
  for (const prop of arena.props) {
    if (prop.kind === "barrier" && prop.at && prop.trigger === "switch") {
      const [x, y] = prop.at;
      const base = heightAt(world, x, y);
      g.prism(ring(x, y, PROPS.barrier.switchRadius, 10), base, base + 1.1, look.post);
      g.prism(ring(x, y, PROPS.barrier.switchRadius * 0.7, 10), base + 1.1, base + 1.35, look.lamp);
    } else if (prop.kind === "barrier" && prop.at && prop.trigger === "plate") {
      const [x, y] = prop.at;
      const base = heightAt(world, x, y);
      g.prism(ring(x, y, PROPS.barrier.plate, 16), base, base + 0.05, look.plate);
    } else if (prop.kind === "sluice") {
      const s = TOY_LOOK.sluice;
      const [x, y] = prop.at;
      const base = heightAt(world, x, y);
      const top = base + s.postHeight;
      g.prism(ring(x, y, 0.2, 8), base, top, s.post);
      g.prism(ring(x, y, s.wheelRadius, 16), top, top + 0.06, s.wheel);
      g.prism(ring(x, y, s.wheelRadius - 0.14, 16), top + 0.005, top + 0.065, s.post);
      for (let k = 0; k < s.spokes; k += 1) {
        const a = (2 * Math.PI * k) / s.spokes;
        const ex = x + Math.cos(a) * (s.wheelRadius - 0.1);
        const ey = y + Math.sin(a) * (s.wheelRadius - 0.1);
        g.prism(shapeRing({ capsule: [x, y, ex, ey, 0.05] }, 6), top + 0.06, top + 0.12, s.wheel);
      }
      g.prism(ring(x, y, 0.2, 10), top + 0.06, top + 0.2, s.hub);
    } else if (prop.kind === "tide") {
      const t = TOY_LOOK.tide;
      const [x, y] = prop.at;
      const base = heightAt(world, x, y);
      const w = t.postWidth / 2;
      g.prism([[x - w, y - w], [x + w, y - w], [x + w, y + w], [x - w, y + w]], base, base + t.postHeight, t.post);
      for (let k = 0; k < t.marks; k += 1) {
        const h = base + t.bottom + ((t.top - t.bottom) * k) / (t.marks - 1);
        g.prism([[x - w - 0.02, y - w - 0.02], [x + w + 0.02, y - w - 0.02], [x + w + 0.02, y + w + 0.02], [x - w - 0.02, y + w + 0.02]], h - 0.05, h + 0.05, t.mark);
      }
      g.prism(ring(x, y, w * 1.6, 8), base + t.postHeight, base + t.postHeight + 0.12, t.cap);
    } else if (prop.kind === "turntable") {
      const t = TOY_LOOK.turntable;
      const [x, y] = prop.post;
      const base = heightAt(world, x, y);
      const h = t.houseSize / 2;
      g.prism([[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h]], base, base + t.houseHeight, t.house);
      g.prism(ring(x, y, PROPS.turntable.postRadius * 0.8, 10), base + t.houseHeight, base + t.houseHeight + 0.25, look.lamp);
    } else if (prop.kind === "crucible") {
      const c = TOY_LOOK.crucible;
      const [x, y] = prop.at;
      const base = heightAt(world, x, y);
      const r = PROPS.crucible.radius;
      g.prism(ring(x, y, r, 14), base, base + c.vesselHeight, c.vessel);
      g.prism(ring(x, y, r * 0.78, 14), base + c.vesselHeight, base + c.vesselHeight + 0.06, c.lip);
      for (const [px, py] of [[x - r - 0.25, y], [x + r + 0.25, y]]) g.prism(ring(px, py, 0.14, 6), base, base + c.frameHeight, c.frame);
      g.prism(shapeRing({ capsule: [x - r - 0.25, y, x + r + 0.25, y, 0.1] }, 6), base + c.frameHeight - 0.2, base + c.frameHeight, c.frame);
      for (const [a, b] of crucibleSegments(prop)) {
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const l = Math.hypot(dx, dy) || 1;
        const nx = -dy / l;
        const ny = dx / l;
        const half = prop.width / 2;
        const bed = [[a[0] + nx * half, a[1] + ny * half], [b[0] + nx * half, b[1] + ny * half], [b[0] - nx * half, b[1] - ny * half], [a[0] - nx * half, a[1] - ny * half]];
        g.prism(bed, base - 0.01, base + 0.004, c.bed);
        for (const side of [1, -1]) {
          const o = side * (half + c.kerbWidth / 2);
          g.prism(shapeRing({ capsule: [a[0] + nx * o, a[1] + ny * o, b[0] + nx * o, b[1] + ny * o, c.kerbWidth / 2] }, 6), base, base + c.kerbHeight, c.kerb, c.kerbTop);
        }
      }
    } else if (prop.kind === "emplacement" && prop.capture) {
      const [fx, fy] = unit(prop.facing[0], prop.facing[1]);
      const off = PROPS.emplacement.radius + PROPS.emplacement.padOffset;
      const x = prop.at[0] - fx * off;
      const y = prop.at[1] - fy * off;
      const base = heightAt(world, x, y);
      g.prism(ring(x, y, PROPS.emplacement.pad, 16), base, base + 0.04, look.pad);
    }
  }
  layRails(g, arena, world, railLine);
  return g;
}

function createToy(prop, world, look) {
  const body = bodyOf(prop, world, look);
  const mesh = new Mesh(toGeometry(body.g), toyMaterial("toy"));
  mesh.name = `arena:toy:${prop.id}:${prop.kind}`;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const [x, y] = body.pivot ?? prop.at;
  const base = body.base ?? heightAt(world, x, y);
  const rest = {
    x,
    y,
    base,
    yaw: body.yaw ?? (prop.kind === "ammo-dump" ? -(prop.angle ?? 0) * DEG : prop.kind === "emplacement" ? yawOf(...unit(prop.facing[0], prop.facing[1])) : 0),
  };
  mesh.position.set(rest.x, rest.base, rest.y);
  mesh.rotation.set(0, rest.yaw, 0);
  if (body.slide) rest.slide = body.slide;
  return { prop, mesh, rest, material: "toy", seen: null, done: false, rising: false, writes: 0 };
}

const qa = new Quaternion();
const qb = new Quaternion();
const dir = new Vector3();

function setMaterial(toy, name) {
  if (toy.material === name) return false;
  toy.material = name;
  toy.mesh.material = toyMaterial(name);
  return true;
}

function place(toy, dx = 0, dy = 0, dz = 0) {
  toy.mesh.position.set(toy.rest.x + dx, toy.rest.base + dy, toy.rest.y + dz);
}

function poseBarrel(toy, s, time) {
  if (s.state === "spent") {
    setMaterial(toy, "charred");
    toy.mesh.scale.set(1.3, 0.16, 1.3);
    toy.mesh.rotation.set(0, toy.rest.yaw, 0);
    return;
  }
  if (s.state === "fused") {
    setMaterial(toy, "hot");
    const k = 1.05 + 0.05 * Math.sin(time * 70);
    toy.mesh.scale.set(k, k, k);
    return;
  }
  setMaterial(toy, "toy");
  toy.mesh.scale.set(1, 1, 1);
}

function poseDump(toy, s) {
  if (s.state === "spent") {
    setMaterial(toy, "charred");
    toy.mesh.scale.set(1.15, 0.22, 1.15);
    toy.mesh.rotation.set(0, toy.rest.yaw, 0);
    return;
  }
  if (s.state === "damaged") {
    setMaterial(toy, "scorched");
    toy.mesh.scale.set(1, 0.9, 1);
    toy.mesh.rotation.set(0, toy.rest.yaw, 0.07);
    return;
  }
  setMaterial(toy, "toy");
  toy.mesh.scale.set(1, 1, 1);
  toy.mesh.rotation.set(0, toy.rest.yaw, 0);
}

function lateFall(t, end) {
  const k = Math.min(1, Math.max(0, 1 - (end - t) / W.fall));
  return k * k;
}

export function wallFall(prop, s) {
  return s.state === "warning" ? lateFall(s.t, prop.warn) : s.state === "fallen" ? 1 : 0;
}

function poseTopple(toy, s, time) {
  const prop = toy.prop;
  if (s.state === "standing") {
    toy.mesh.quaternion.set(0, 0, 0, 1);
    place(toy);
    return;
  }
  const [fx, fy] = unit(prop.falls[Math.max(0, s.dir)][0], prop.falls[Math.max(0, s.dir)][1]);
  const k = s.state === "creaking" ? lateFall(s.t, PROPS.topple.creak) : 1;
  const wobble = W.creakWobble * (0.5 + 0.5 * Math.sin(time * W.creakRate * 2 * Math.PI));
  const angle = wobble * (1 - k) + (Math.PI / 2) * k;
  dir.set(Math.sin(angle) * fx, Math.cos(angle), Math.sin(angle) * fy);
  toy.mesh.quaternion.setFromUnitVectors(UP, dir);
  place(toy, 0, (TOY_LOOK.topple.width / 2) * Math.sin(angle), 0);
}

function poseBarrier(toy, s) {
  const sink = TOY_LOOK.barrier.height + 0.05;
  let k = 0;
  if (s.state === "open") k = toy.seen === null ? 1 : ease(s.t / W.gateTravel);
  else if (s.state === "closing") k = 1;
  else if (toy.seen === "closing" || toy.seen === "open" || toy.rising) {
    toy.rising = s.t < W.gateTravel;
    k = 1 - ease(s.t / W.gateTravel);
  }
  setMaterial(toy, s.state === "closing" ? "hot" : "toy");
  place(toy, 0, -sink * k, 0);
}

function poseBridge(toy, s) {
  const travel = PROPS.bridge.travel;
  const top = W.drawbridgeAngle * DEG;
  let pitch = 0;
  let drop = 0;
  if (s.state === "destroyed") {
    setMaterial(toy, "charred");
    pitch = -0.12 * ease(s.t / W.fall);
    drop = -W.bridgeSag * ease(s.t / W.fall);
  } else {
    setMaterial(toy, s.state === "lit" ? "hot" : "toy");
    if (s.state === "raising") pitch = top * ease(s.t / travel);
    else if (s.state === "raised") pitch = top;
    else if (s.state === "lowering") pitch = top * (1 - ease(s.t / travel));
  }
  qa.setFromAxisAngle(UP, toy.rest.yaw);
  qb.setFromAxisAngle(AXIS_Z, pitch);
  toy.mesh.quaternion.multiplyQuaternions(qa, qb);
  place(toy, 0, drop, 0);
}

function poseSluice(toy, s) {
  const sink = TOY_LOOK.sluice.height + 0.05;
  place(toy, 0, -sink * (1 - sluiceClosure(s)), 0);
}

function poseEmplacement(toy, s) {
  if (s.state === "destroyed") {
    setMaterial(toy, "charred");
    toy.mesh.scale.set(1, 0.45, 1);
    toy.mesh.rotation.set(0, yawOf(s.ax, s.ay), 0.15);
    return;
  }
  setMaterial(toy, s.faction === "player" ? "ally" : "toy");
  toy.mesh.scale.set(1, 1, 1);
  toy.mesh.rotation.set(0, yawOf(s.ax, s.ay), 0);
}

function poseTurntable(toy, s) {
  toy.mesh.rotation.set(0, toy.rest.yaw - turntableAngle(toy.prop, s), 0);
}

const CRUCIBLE_MATERIAL = Object.freeze({ cool: "crust", warning: "hot", pouring: "molten", cooling: "hot" });

function poseCrucible(toy, s) {
  setMaterial(toy, CRUCIBLE_MATERIAL[s.state]);
  place(toy, 0, TOY_LOOK.crucible.level[s.state], 0);
}

function posePipeline(toy, s) {
  setMaterial(toy, s.state === "burning" ? "hot" : s.state === "spent" ? "charred" : "toy");
}

function poseTide(toy, s) {
  const look = TOY_LOOK.tide;
  setMaterial(toy, s.state === "flooding" ? "hot" : "toy");
  place(toy, 0, look.top - (look.top - look.bottom) * tideLevel(s), 0);
}

function poseCollapse(toy, s, time) {
  const [vx, vy] = toy.rest.slide;
  const [fx, fy] = unit(vx, vy);
  if (s.state === "standing") {
    setMaterial(toy, "toy");
    toy.mesh.scale.set(1, 1, 1);
    toy.mesh.quaternion.set(0, 0, 0, 1);
    place(toy, 0, -ARENA_VIEW.heights.full - 0.1, 0);
    return;
  }
  const k = wallFall(toy.prop, s);
  setMaterial(toy, k >= 1 ? "charred" : k > 0 ? "scorched" : "hot");
  const wobble = W.creakWobble * (0.5 + 0.5 * Math.sin(time * W.creakRate * 2 * Math.PI));
  const angle = wobble * (1 - k) + TOY_LOOK.collapse.tilt * Math.sin(Math.PI * k);
  const squash = 1 - (1 - ARENA_VIEW.heights.low / ARENA_VIEW.heights.full) * k;
  dir.set(Math.sin(angle) * fx, Math.cos(angle), Math.sin(angle) * fy);
  toy.mesh.quaternion.setFromUnitVectors(UP, dir);
  toy.mesh.scale.set(1, squash, 1);
  place(toy, vx * k, 0, vy * k);
}

function poseFreight(toy, s, time) {
  if (s.state !== "passing") {
    place(toy, 0, FREIGHT_LOOK.parked, 0);
    return;
  }
  const nose = freightNose(toy.prop, s, time);
  place(toy, toy.prop.line.ux * nose, 0, toy.prop.line.uy * nose);
}

const POSE = Object.freeze({
  freight: poseFreight,
  tide: poseTide,
  collapse: poseCollapse,
  pipeline: posePipeline,
  barrel: poseBarrel,
  "ammo-dump": poseDump,
  topple: poseTopple,
  barrier: poseBarrier,
  bridge: poseBridge,
  emplacement: poseEmplacement,
  sluice: poseSluice,
  turntable: poseTurntable,
  crucible: poseCrucible,
});

const MOVING = Object.freeze({
  freight: (s) => s.state === "passing",
  tide: (s) => s.state === "ebbing" || s.state === "flooding",
  collapse: (s) => s.state === "warning",
  pipeline: () => false,
  barrel: (s) => s.state === "fused",
  "ammo-dump": () => false,
  topple: (s) => s.state === "creaking",
  barrier: (s, toy) => (s.state === "open" && s.t < W.gateTravel) || toy.rising === true,
  bridge: (s) => s.state === "raising" || s.state === "lowering" || (s.state === "destroyed" && s.t < W.fall),
  emplacement: (s) => s.state === "active",
  sluice: (s) => s.state === "draining" || s.state === "filling",
  turntable: (s) => s.state === "turning",
  crucible: () => false,
});

const INITIAL = Object.freeze({ tide: Object.freeze({ state: "high", t: 0 }), collapse: Object.freeze({ state: "standing", t: 0 }), freight: Object.freeze({ state: "clear", t: 0 }) });

function createSignals(prop, world) {
  const mesh = new Mesh(toGeometry(signalBody(prop, world)), toyMaterial("toy"));
  mesh.name = `arena:toy:${prop.id}:signals`;
  mesh.receiveShadow = true;
  return { mesh, material: "toy" };
}

function lightSignals(signals, s, time) {
  if (signals) setMaterial(signals, s.state === "passing" || (s.state === "warning" && Math.sin(time * TOY_LOOK.freightBlink) > 0) ? "signal" : "toy");
}

export function createToyViews(arena, { look = null } = {}) {
  const world = createWorld(arena);
  const toys = arena.view.props.map((index) => createToy(arena.props[index], world, look));
  const fixtures = fixtureBuilder(arena, world);
  let fixtureMesh = null;
  if (fixtures.vertexCount > 0) {
    fixtureMesh = new Mesh(toGeometry(fixtures), toyMaterial("toy"));
    fixtureMesh.name = "arena:toy-fixtures";
    fixtureMesh.castShadow = true;
    fixtureMesh.receiveShadow = true;
  }
  for (const toy of toys) if (toy.prop.kind in INITIAL) POSE[toy.prop.kind](toy, INITIAL[toy.prop.kind], 0);
  const byProp = new Map(toys.map((toy) => [toy.prop.id, toy]));
  const signals = new Map(arena.props.filter((p) => p.kind === "freight").map((p) => [p.id, createSignals(p, world)]));
  let poses = 0;
  return {
    toys,
    fixtures: fixtureMesh,
    meshes: [...toys, ...signals.values(), ...(fixtureMesh ? [{ mesh: fixtureMesh }] : [])].map((toy) => toy.mesh),
    sync(props, time = 0) {
      let posed = 0;
      for (const s of props) {
        const toy = byProp.get(s.id);
        if (!toy) continue;
        lightSignals(signals.get(s.id), s, time);
        const changed = toy.seen !== s.state;
        const moving = MOVING[toy.prop.kind](s, toy);
        if (!changed && !moving && toy.done) continue;
        POSE[toy.prop.kind](toy, s, time);
        toy.seen = s.state;
        toy.done = !moving;
        toy.writes += 1;
        posed += 1;
      }
      poses += posed;
      return posed;
    },
    reset() {
      for (const lamp of signals.values()) setMaterial(lamp, "toy");
      for (const toy of toys) {
        toy.seen = null;
        toy.done = false;
        toy.rising = false;
        setMaterial(toy, "toy");
        toy.mesh.scale.set(1, 1, 1);
        toy.mesh.quaternion.set(0, 0, 0, 1);
        toy.mesh.rotation.set(0, toy.rest.yaw, 0);
        place(toy);
        if (toy.prop.kind in INITIAL) POSE[toy.prop.kind](toy, INITIAL[toy.prop.kind], 0);
      }
    },
    snapshot() {
      return {
        toys: toys.length,
        fixtures: fixtureMesh ? 1 : 0,
        poses,
        states: toys.map((toy) => ({ id: toy.prop.id, kind: toy.prop.kind, state: toy.seen, material: toy.material })),
      };
    },
  };
}
