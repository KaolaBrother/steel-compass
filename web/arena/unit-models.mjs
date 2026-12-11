import { BufferAttribute, BufferGeometry } from "@vrpai/sdk";
import { glbPrimitives, parseGlb } from "../glb-geometry.mjs";

export const UNIT_MODELS_URL = "./models/units.glb";
export const UNIT_MODEL_SLOTS = Object.freeze(["hull", "turret", "track"]);

export const UNIT_ROLE_COLORS = Object.freeze({
  dark: Object.freeze([0.07, 0.07, 0.08]),
  track: Object.freeze([0.12, 0.12, 0.13]),
  steel: Object.freeze([0.34, 0.35, 0.38]),
  lamp: Object.freeze([1, 0.86, 0.52]),
  glass: Object.freeze([0.16, 0.3, 0.38]),
  canvas: Object.freeze([0.42, 0.4, 0.28]),
});

const models = new Map();
let digest = null;

export function installUnitModels(bytes) {
  const glb = parseGlb(bytes);
  const next = new Map();
  for (const primitive of glbPrimitives(glb)) {
    const [name, slot] = primitive.path;
    if (!name || !UNIT_MODEL_SLOTS.includes(slot)) continue;
    if (!next.has(name)) next.set(name, { name, extras: null, slots: { hull: [], turret: [], track: [] } });
    next.get(name).slots[slot].push(primitive);
  }
  for (const node of glb.json.nodes) {
    if (node.extras && next.has(node.name)) next.get(node.name).extras = node.extras;
  }
  models.clear();
  for (const [name, model] of next) {
    if (model.extras && UNIT_MODEL_SLOTS.every((slot) => model.slots[slot].length > 0)) models.set(name, model);
  }
  digest = glb.json.asset?.extras?.source ?? null;
  return models.size;
}

export function clearUnitModels() {
  models.clear();
  digest = null;
}

export async function loadUnitModels({ fetch: fetcher = globalThis.fetch, url = UNIT_MODELS_URL } = {}) {
  if (typeof fetcher !== "function") return 0;
  try {
    const response = await fetcher(url);
    if (!response.ok) return 0;
    return installUnitModels(new Uint8Array(await response.arrayBuffer()));
  } catch {
    return 0;
  }
}

export function unitModel(name) {
  return models.get(name) ?? null;
}

export function unitModelNames() {
  return [...models.keys()];
}

export function unitModelDigest() {
  return digest;
}

export function unitGeometry(model, slot, colorOf, { mirror = false } = {}) {
  const primitives = model.slots[slot];
  let vertices = 0;
  let indices = 0;
  for (const p of primitives) {
    vertices += p.position.length / 3;
    indices += p.index.length;
  }
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const color = new Float32Array(vertices * 3);
  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  const sign = mirror ? -1 : 1;
  let v = 0;
  let o = 0;
  for (const p of primitives) {
    const tint = colorOf(p.material.name, p.material.color);
    const count = p.position.length / 3;
    for (let i = 0; i < count; i += 1) {
      const t = (v + i) * 3;
      position[t] = p.position[i * 3] * sign;
      position[t + 1] = p.position[i * 3 + 1];
      position[t + 2] = p.position[i * 3 + 2];
      normal[t] = (p.normal ? p.normal[i * 3] : 0) * sign;
      normal[t + 1] = p.normal ? p.normal[i * 3 + 1] : 1;
      normal[t + 2] = p.normal ? p.normal[i * 3 + 2] : 0;
      const shade = p.color ? p.color[i * 3] : 1;
      color[t] = tint[0] * shade;
      color[t + 1] = tint[1] * shade;
      color[t + 2] = tint[2] * shade;
    }
    for (let i = 0; i < p.index.length; i += 3) {
      index[o + i] = v + p.index[i];
      index[o + i + 1] = v + p.index[i + (mirror ? 2 : 1)];
      index[o + i + 2] = v + p.index[i + (mirror ? 1 : 2)];
    }
    v += count;
    o += p.index.length;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("normal", new BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(vertices * 2), 2));
  geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(vertices * 2), 2));
  geometry.setAttribute("color", new BufferAttribute(color, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  return geometry;
}
