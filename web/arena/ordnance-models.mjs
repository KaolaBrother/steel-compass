import { glbPrimitives, parseGlb } from "../glb-geometry.mjs";
import { circleRing, createBuilder, toGeometry } from "./mesh-builder.mjs";
import { unitGeometry } from "./unit-models.mjs";

export const ORDNANCE_MODELS_URL = "./models/ordnance.glb";
export const ORDNANCE_KINDS = Object.freeze(["missile", "bomb", "bomber"]);
export const BAKED_FORWARD = Object.freeze({ x: 0, y: 0, z: -1 });
export const DRAWN_FORWARD = Object.freeze({ missile: Object.freeze({ x: 0, y: 1, z: 0 }), bomb: Object.freeze({ x: 0, y: 1, z: 0 }), bomber: Object.freeze({ x: 0, y: 0, z: -1 }) });

const baked = new Map();
const shapes = new Map();
let digest = null;

export function installOrdnanceModels(bytes) {
  const glb = parseGlb(bytes);
  const next = new Map();
  for (const primitive of glbPrimitives(glb)) {
    const [name, slot] = primitive.path;
    if (!ORDNANCE_KINDS.includes(name) || slot !== "body") continue;
    if (!next.has(name)) next.set(name, { name, slots: { body: [] } });
    next.get(name).slots.body.push(primitive);
  }
  baked.clear();
  shapes.clear();
  for (const [name, model] of next) baked.set(name, model);
  digest = glb.json.asset?.extras?.source ?? null;
  return baked.size;
}

export function clearOrdnanceModels() {
  baked.clear();
  shapes.clear();
  digest = null;
}

export async function loadOrdnanceModels({ fetch: fetcher = globalThis.fetch, url = ORDNANCE_MODELS_URL } = {}) {
  if (typeof fetcher !== "function") return 0;
  try {
    const response = await fetcher(url);
    if (!response.ok) return 0;
    return installOrdnanceModels(new Uint8Array(await response.arrayBuffer()));
  } catch {
    return 0;
  }
}

export function ordnanceDigest() {
  return digest;
}

function cone(b, r, y0, y1, color, segments = 10) {
  const ring = circleRing(0, 0, r, segments);
  for (let i = 0; i < ring.length; i += 1) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[(i + 1) % ring.length];
    b.tri([ax, y0, az], [bx, y0, bz], [0, y1, 0], color, [ax + bx, Math.sign(y1 - y0) * r, az + bz]);
  }
}

function crossFins(b, y, span, height, color) {
  b.box(0, y, 0, span, height, 0.02, Math.PI / 4, color);
  b.box(0, y, 0, span, height, 0.02, -Math.PI / 4, color);
}

const SKIN = [0.78, 0.8, 0.76];
const RED = [0.86, 0.18, 0.12];
const DARK = [0.07, 0.07, 0.08];
const OLIVE = [0.3, 0.33, 0.22];
const YELLOW = [0.9, 0.72, 0.12];

function drawnMissile() {
  const b = createBuilder();
  b.prism(circleRing(0, 0, 0.1, 12), -0.5, 0.34, SKIN);
  b.prism(circleRing(0, 0, 0.104, 12), 0.24, 0.31, RED);
  cone(b, 0.1, 0.34, 0.68, SKIN, 12);
  b.prism(circleRing(0, 0, 0.075, 10), -0.6, -0.5, DARK);
  crossFins(b, -0.5, 0.5, 0.24, DARK);
  return toGeometry(b);
}

function drawnBomb() {
  const b = createBuilder();
  b.prism(circleRing(0, 0, 0.16, 14), -0.24, 0.24, OLIVE);
  b.prism(circleRing(0, 0, 0.165, 14), 0.14, 0.2, YELLOW);
  cone(b, 0.16, 0.24, 0.47, OLIVE, 14);
  cone(b, 0.16, -0.24, -0.4, OLIVE, 14);
  crossFins(b, -0.52, 0.4, 0.22, DARK);
  return toGeometry(b);
}

function drawnBomber() {
  const b = createBuilder();
  const olive = [0.33, 0.37, 0.27];
  b.box(0, -0.4, 0, 0.8, 0.8, 4.4, 0, olive);
  b.box(0, -0.12, 0.1, 6.2, 0.12, 1.1, 0, olive);
  b.box(-1.25, -0.3, -0.6, 0.4, 0.4, 1.3, 0, olive);
  b.box(1.25, -0.3, -0.6, 0.4, 0.4, 1.3, 0, olive);
  b.box(0, 0, 1.95, 2.4, 0.08, 0.6, 0, olive);
  b.box(0, 0, 2.05, 0.08, 0.95, 0.6, 0, olive);
  b.box(0, 0.0, -1.1, 0.5, 0.3, 0.7, 0, [0.16, 0.3, 0.38]);
  return toGeometry(b);
}

const DRAWN = Object.freeze({ missile: drawnMissile, bomb: drawnBomb, bomber: drawnBomber });

export function ordnanceShape(kind) {
  if (!ORDNANCE_KINDS.includes(kind)) throw new Error(`unknown ordnance ${kind}`);
  if (!shapes.has(kind)) {
    const model = baked.get(kind);
    shapes.set(kind, model
      ? { kind, baked: true, forward: BAKED_FORWARD, geometry: unitGeometry(model, "body", (_, color) => color) }
      : { kind, baked: false, forward: DRAWN_FORWARD[kind], geometry: DRAWN[kind]() });
  }
  return shapes.get(kind);
}
