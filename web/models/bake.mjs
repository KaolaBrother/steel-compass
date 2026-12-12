import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { glbPrimitives } from "../glb-geometry.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = join(HERE, "src");
export const ORDNANCE_DIR = join(SOURCE_DIR, "ordnance");
const SETS = Object.freeze({
  units: Object.freeze({ dir: SOURCE_DIR, output: join(HERE, "units.glb"), slots: Object.freeze(["hull", "turret", "track"]) }),
  ordnance: Object.freeze({ dir: ORDNANCE_DIR, output: join(HERE, "ordnance.glb"), slots: Object.freeze(["body"]) }),
});
const KIT = "kit.forma";
const SLOTS = Object.freeze(["hull", "turret", "track"]);
const BODY = "body";
const TRIANGLE_BUDGET = Object.freeze({ default: 4200, warden: 9000, marshal: 9000, crown: 12000 });
const AO = Object.freeze({ rays: 40, reach: 1.1, floor: 0.42, gamma: 0.85, bias: 0.006, ground: 0.78, groundReach: 0.8 });

export function sourceDigest(directory = SOURCE_DIR) {
  const hash = createHash("sha256");
  for (const file of readdirSync(directory).filter((f) => f.endsWith(".forma")).sort()) {
    hash.update(file);
    hash.update("\0");
    hash.update(readFileSync(join(directory, file)));
    hash.update("\0");
  }
  return hash.digest("hex");
}

async function loadFormaEngine() {
  const located = process.env.FORMA_LIB ? pathToFileURL(process.env.FORMA_LIB).href : "forma-3d";
  const { loadForma } = await import(located);
  return loadForma();
}

function bounds(primitives) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of primitives) {
    for (let i = 0; i < p.position.length; i += 3) {
      for (let k = 0; k < 3; k += 1) {
        const v = p.position[i + k];
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
    }
  }
  return { min, max, centre: min.map((v, k) => (v + max[k]) / 2), size: min.map((v, k) => max[k] - v) };
}

function translate(primitives, dx, dy, dz) {
  for (const p of primitives) {
    for (let i = 0; i < p.position.length; i += 3) {
      p.position[i] += dx;
      p.position[i + 1] += dy;
      p.position[i + 2] += dz;
    }
  }
}

function triangleSoup(sets) {
  let count = 0;
  for (const { primitives } of sets) for (const p of primitives) count += p.index.length / 3;
  const tris = new Float32Array(count * 9);
  let o = 0;
  for (const { primitives, offset, mirror } of sets) {
    for (const p of primitives) {
      for (let i = 0; i < p.index.length; i += 1) {
        const v = p.index[i] * 3;
        tris[o] = (mirror ? -1 : 1) * (p.position[v] + offset[0]);
        tris[o + 1] = p.position[v + 1] + offset[1];
        tris[o + 2] = p.position[v + 2] + offset[2];
        o += 3;
      }
    }
  }
  return tris;
}

function buildBvh(tris) {
  const count = tris.length / 9;
  const order = new Uint32Array(count);
  const centre = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    order[i] = i;
    for (let k = 0; k < 3; k += 1) centre[i * 3 + k] = (tris[i * 9 + k] + tris[i * 9 + 3 + k] + tris[i * 9 + 6 + k]) / 3;
  }
  const nodes = [];
  const build = (start, end) => {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = start; i < end; i += 1) {
      const t = order[i] * 9;
      for (let v = 0; v < 9; v += 1) {
        const k = v % 3;
        if (tris[t + v] < min[k]) min[k] = tris[t + v];
        if (tris[t + v] > max[k]) max[k] = tris[t + v];
      }
    }
    const node = { min, max, start, end, left: -1, right: -1 };
    const id = nodes.push(node) - 1;
    if (end - start > 6) {
      const axis = max[0] - min[0] > max[1] - min[1] ? (max[0] - min[0] > max[2] - min[2] ? 0 : 2) : max[1] - min[1] > max[2] - min[2] ? 1 : 2;
      const slice = Array.from(order.subarray(start, end)).sort((a, b) => centre[a * 3 + axis] - centre[b * 3 + axis]);
      order.set(slice, start);
      const mid = (start + end) >> 1;
      node.left = build(start, mid);
      node.right = build(mid, end);
    }
    return id;
  };
  build(0, count);
  return { nodes, order, tris };
}

function occluded(bvh, ox, oy, oz, dx, dy, dz, reach) {
  const { nodes, order, tris } = bvh;
  const stack = [0];
  let nearest = Infinity;
  while (stack.length) {
    const node = nodes[stack.pop()];
    let t0 = 0;
    let t1 = Math.min(reach, nearest);
    const o = [ox, oy, oz];
    const d = [dx, dy, dz];
    let hit = true;
    for (let k = 0; k < 3; k += 1) {
      if (Math.abs(d[k]) < 1e-9) {
        if (o[k] < node.min[k] || o[k] > node.max[k]) {
          hit = false;
          break;
        }
        continue;
      }
      let a = (node.min[k] - o[k]) / d[k];
      let b = (node.max[k] - o[k]) / d[k];
      if (a > b) [a, b] = [b, a];
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) {
        hit = false;
        break;
      }
    }
    if (!hit) continue;
    if (node.left >= 0) {
      stack.push(node.left, node.right);
      continue;
    }
    for (let i = node.start; i < node.end; i += 1) {
      const t = order[i] * 9;
      const e1x = tris[t + 3] - tris[t];
      const e1y = tris[t + 4] - tris[t + 1];
      const e1z = tris[t + 5] - tris[t + 2];
      const e2x = tris[t + 6] - tris[t];
      const e2y = tris[t + 7] - tris[t + 1];
      const e2z = tris[t + 8] - tris[t + 2];
      const px = dy * e2z - dz * e2y;
      const py = dz * e2x - dx * e2z;
      const pz = dx * e2y - dy * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-10) continue;
      const inv = 1 / det;
      const sx = ox - tris[t];
      const sy = oy - tris[t + 1];
      const sz = oz - tris[t + 2];
      const u = (sx * px + sy * py + sz * pz) * inv;
      if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y;
      const qy = sz * e1x - sx * e1z;
      const qz = sx * e1y - sy * e1x;
      const v = (dx * qx + dy * qy + dz * qz) * inv;
      if (v < 0 || u + v > 1) continue;
      const dist = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (dist > 1e-5 && dist < nearest) nearest = dist;
    }
  }
  return nearest;
}

function hemisphere(count) {
  const out = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i += 1) {
    const u = (i + 0.5) / count;
    const r = Math.sqrt(u);
    const phi = i * golden;
    out.push([r * Math.cos(phi), r * Math.sin(phi), Math.sqrt(1 - u)]);
  }
  return out;
}

const SAMPLES = hemisphere(AO.rays);

function bakeOcclusion(primitives, offset, bvh, { grounded = true } = {}) {
  for (const p of primitives) {
    const count = p.position.length / 3;
    p.shade = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      const nx = p.normal[i * 3];
      const ny = p.normal[i * 3 + 1];
      const nz = p.normal[i * 3 + 2];
      const ax = Math.abs(nx) < 0.9 ? 1 : 0;
      const ay = ax ? 0 : 1;
      let tx = ay * nz;
      let ty = -ax * nz;
      let tz = ax * ny - ay * nx;
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      const bx = ny * tz - nz * ty;
      const by = nz * tx - nx * tz;
      const bz = nx * ty - ny * tx;
      const ox = p.position[i * 3] + offset[0] + nx * AO.bias;
      const oy = p.position[i * 3 + 1] + offset[1] + ny * AO.bias;
      const oz = p.position[i * 3 + 2] + offset[2] + nz * AO.bias;
      let open = 0;
      for (const [sx, sy, sz] of SAMPLES) {
        const dx = tx * sx + bx * sy + nx * sz;
        const dy = ty * sx + by * sy + ny * sz;
        const dz = tz * sx + bz * sy + nz * sz;
        let reach = AO.reach;
        let groundHit = Infinity;
        if (grounded && dy < -1e-4) groundHit = Math.max(0, -oy / dy);
        const dist = Math.min(occluded(bvh, ox, oy, oz, dx, dy, dz, reach), groundHit < AO.groundReach ? groundHit : Infinity);
        open += dist >= reach ? 1 : (dist / reach) ** 0.6;
      }
      const visibility = open / SAMPLES.length;
      const lift = grounded ? Math.min(1, Math.max(0, oy / 0.9)) : 1;
      const ground = AO.ground + (1 - AO.ground) * lift * lift * (3 - 2 * lift);
      p.shade[i] = (AO.floor + (1 - AO.floor) * visibility ** AO.gamma) * ground;
    }
  }
}

function slotOf(name) {
  const head = name.split("_")[0];
  return head === "mark" || head === BODY || SLOTS.includes(head) ? head : null;
}

function bakeModel(engine, name, kit, dir = SOURCE_DIR) {
  const session = engine.createSession();
  const observation = session.eval(`${kit}\n${readFileSync(join(dir, `${name}.forma`), "utf8")}`, { strict: true });
  if (!observation.ok) throw new Error(`${name}: ${observation.text ?? JSON.stringify(observation).slice(0, 600)}`);
  const primitives = glbPrimitives(session.exportSceneBytes());
  const preview = process.env.PREVIEW ? session.exportScenePngBytes(Number(process.env.PREVIEW_SIZE ?? 900)) : null;
  const slots = { hull: [], turret: [], track: [] };
  const body = [];
  const marks = {};
  for (const p of primitives) {
    const slot = slotOf(p.node);
    if (slot === null) throw new Error(`${name}: part ${p.node} has no slot prefix (hull_, turret_, track_, body_, mark_)`);
    if (!p.normal) throw new Error(`${name}: part ${p.node} has no normals`);
    if (slot === "mark") marks[p.node.slice(5)] = bounds([p]).centre;
    else if (slot === BODY) body.push(p);
    else slots[slot].push(p);
  }
  if (body.length > 0) return bakeBody(name, body, slots, preview);
  for (const slot of SLOTS) if (slots[slot].length === 0) throw new Error(`${name}: no ${slot}_ part`);
  if (!marks.pivot || !marks.muzzle) throw new Error(`${name}: mark_pivot and mark_muzzle are required`);
  const pivot = [0, marks.pivot[1], marks.pivot[2]];
  const track = bounds(slots.track);
  const trackCentre = [track.centre[0], track.centre[1], 0];
  const soup = triangleSoup([
    { primitives: slots.hull, offset: [0, 0, 0] },
    { primitives: slots.turret, offset: [0, 0, 0] },
    { primitives: slots.track, offset: [0, 0, 0] },
    { primitives: slots.track, offset: [0, 0, 0], mirror: true },
  ]);
  const bvh = buildBvh(soup);
  for (const slot of SLOTS) bakeOcclusion(slots[slot], [0, 0, 0], bvh);
  translate(slots.turret, -pivot[0], -pivot[1], -pivot[2]);
  translate(slots.track, -trackCentre[0], -trackCentre[1], -trackCentre[2]);
  const triangles = Object.fromEntries(SLOTS.map((slot) => [slot, slots[slot].reduce((s, p) => s + p.index.length / 3, 0)]));
  const total = triangles.hull + triangles.turret + triangles.track * 2;
  const budget = TRIANGLE_BUDGET[name] ?? TRIANGLE_BUDGET.default;
  if (total > budget) throw new Error(`${name}: ${total} triangles exceed the ${budget} budget`);
  const round = (v) => Math.round(v * 10000) / 10000;
  const extras = {
    turret: pivot.map(round),
    muzzle: [marks.muzzle[0] - pivot[0], marks.muzzle[1] - pivot[1], marks.muzzle[2] - pivot[2]].map(round),
    track: { x: round(-trackCentre[0]), y: round(trackCentre[1]), length: round(track.size[2]), width: round(track.size[0]), height: round(track.size[1]) },
    triangles: total,
  };
  for (const [key, centre] of Object.entries(marks)) {
    if (key !== "pivot" && key !== "muzzle") extras[key] = centre.map(round);
  }
  return { name, slots, extras, triangles, preview };
}

function bakeBody(name, body, slots, preview) {
  for (const slot of SLOTS) if (slots[slot].length > 0) throw new Error(`${name}: body_ parts cannot mix with ${slot}_ parts`);
  bakeOcclusion(body, [0, 0, 0], buildBvh(triangleSoup([{ primitives: body, offset: [0, 0, 0] }])), { grounded: false });
  const triangles = body.reduce((s, p) => s + p.index.length / 3, 0);
  const budget = TRIANGLE_BUDGET[name] ?? TRIANGLE_BUDGET.default;
  if (triangles > budget) throw new Error(`${name}: ${triangles} triangles exceed the ${budget} budget`);
  const box = bounds(body);
  const round = (v) => Math.round(v * 10000) / 10000;
  return { name, slots: { [BODY]: body }, extras: { body: { size: box.size.map(round) }, triangles }, triangles: { [BODY]: triangles }, preview };
}

function mergeByRole(primitives) {
  const roles = new Map();
  for (const p of primitives) {
    const role = p.material.name || "hull";
    if (!roles.has(role)) roles.set(role, { role, color: p.material.color, position: [], normal: [], shade: [], index: [] });
    const target = roles.get(role);
    const base = target.position.length / 3;
    for (const v of p.position) target.position.push(v);
    for (const v of p.normal) target.normal.push(v);
    for (const v of p.shade) target.shade.push(v);
    for (const v of p.index) target.index.push(base + v);
  }
  return [...roles.values()].sort((a, b) => (a.role < b.role ? -1 : 1));
}

function writeGlb(models, digest, slots = SLOTS) {
  const json = {
    asset: { version: "2.0", generator: "steel-compass bake", extras: { source: digest, slots } },
    extensionsUsed: ["KHR_mesh_quantization"],
    extensionsRequired: ["KHR_mesh_quantization"],
    scene: 0,
    scenes: [{ nodes: [] }],
    nodes: [],
    meshes: [],
    materials: [],
    accessors: [],
    bufferViews: [],
    buffers: [{ byteLength: 0 }],
  };
  const chunks = [];
  let length = 0;
  const push = (bytes, target, stride) => {
    const pad = (4 - (length % 4)) % 4;
    if (pad) {
      chunks.push(new Uint8Array(pad));
      length += pad;
    }
    const view = { buffer: 0, byteOffset: length, byteLength: bytes.byteLength, target };
    if (stride) view.byteStride = stride;
    chunks.push(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    length += bytes.byteLength;
    return json.bufferViews.push(view) - 1;
  };
  const materialIndex = new Map();
  const material = (role, color) => {
    if (!materialIndex.has(role)) {
      materialIndex.set(role, json.materials.push({ name: role, pbrMetallicRoughness: { baseColorFactor: color.map((v) => Math.round(v * 1000) / 1000), metallicFactor: 0.1, roughnessFactor: 0.7 } }) - 1);
    }
    return materialIndex.get(role);
  };
  for (const model of models) {
    const children = [];
    for (const slot of Object.keys(model.slots)) {
      const roles = mergeByRole(model.slots[slot]);
      const box = bounds(roles.map((r) => ({ position: r.position })));
      const half = box.size.map((s) => Math.max(s / 2, 1e-4));
      const primitives = roles.map((r) => {
        const count = r.position.length / 3;
        const packed = new Int16Array(count * 4);
        const normals = new Int8Array(count * 4);
        const colors = new Uint8Array(count * 4);
        for (let i = 0; i < count; i += 1) {
          for (let k = 0; k < 3; k += 1) {
            packed[i * 4 + k] = Math.round(Math.max(-1, Math.min(1, (r.position[i * 3 + k] - box.centre[k]) / half[k])) * 32767);
            normals[i * 4 + k] = Math.round(Math.max(-1, Math.min(1, r.normal[i * 3 + k])) * 127);
          }
          const shade = Math.round(Math.max(0, Math.min(1, r.shade[i])) * 255);
          colors[i * 4] = shade;
          colors[i * 4 + 1] = shade;
          colors[i * 4 + 2] = shade;
          colors[i * 4 + 3] = 255;
        }
        const wide = count > 65535;
        const indices = wide ? Uint32Array.from(r.index) : Uint16Array.from(r.index);
        const accessor = (bufferView, componentType, type, extra = {}) => json.accessors.push({ bufferView, componentType, count, type, ...extra }) - 1;
        return {
          attributes: {
            POSITION: accessor(push(packed, 34962, 8), 5122, "VEC3", { normalized: true, min: [-1, -1, -1], max: [1, 1, 1] }),
            NORMAL: accessor(push(normals, 34962, 4), 5120, "VEC3", { normalized: true }),
            COLOR_0: accessor(push(colors, 34962, 4), 5121, "VEC4", { normalized: true }),
          },
          indices: json.accessors.push({ bufferView: push(indices, 34963), componentType: wide ? 5125 : 5123, count: indices.length, type: "SCALAR" }) - 1,
          material: material(r.role, r.color),
          mode: 4,
        };
      });
      const mesh = json.meshes.push({ name: `${model.name}:${slot}`, primitives }) - 1;
      children.push(json.nodes.push({ name: slot, mesh, translation: box.centre.map((v) => Math.round(v * 1e6) / 1e6), scale: half.map((v) => Math.round(v * 1e6) / 1e6) }) - 1);
    }
    json.scenes[0].nodes.push(json.nodes.push({ name: model.name, children, extras: model.extras }) - 1);
  }
  json.buffers[0].byteLength = length;
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonPad = (4 - (text.byteLength % 4)) % 4;
  const binPad = (4 - (length % 4)) % 4;
  const total = 12 + 8 + text.byteLength + jsonPad + 8 + length + binPad;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, text.byteLength + jsonPad, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(text, 20);
  out.fill(0x20, 20 + text.byteLength, 20 + text.byteLength + jsonPad);
  let offset = 20 + text.byteLength + jsonPad;
  view.setUint32(offset, length + binPad, true);
  view.setUint32(offset + 4, 0x004e4942, true);
  offset += 8;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const setAt = args.indexOf("--set");
  const set = SETS[setAt >= 0 ? args.splice(setAt, 2)[1] : "units"];
  if (!set) throw new Error(`--set takes ${Object.keys(SETS).join(" or ")}`);
  const outAt = args.indexOf("--out");
  const output = outAt >= 0 ? args.splice(outAt, 2)[1] : set.output;
  const engine = await loadFormaEngine();
  const kit = readFileSync(join(SOURCE_DIR, KIT), "utf8");
  const all = readdirSync(set.dir).filter((f) => f.endsWith(".forma") && f !== KIT).map((f) => f.slice(0, -6)).sort();
  const names = args.length > 0 ? all.filter((name) => args.includes(name)) : all;
  if (args.length > 0 && output === set.output) throw new Error("a partial bake needs --out <file>; a shipped file always holds every model of its set");
  const models = [];
  for (const name of names) {
    const model = bakeModel(engine, name, kit, set.dir);
    models.push(model);
    console.log(`${name}: ${model.extras.triangles} triangles (${Object.entries(model.triangles).map(([slot, n]) => `${slot} ${n}${slot === "track" ? " x2" : ""}`).join(", ")})`);
    if (model.preview) {
      mkdirSync(process.env.PREVIEW, { recursive: true });
      writeFileSync(join(process.env.PREVIEW, `${name}.png`), model.preview);
    }
  }
  const bytes = writeGlb(models, sourceDigest(set.dir), set.slots);
  writeFileSync(output, bytes);
  console.log(`${output}: ${models.length} models, ${bytes.byteLength} bytes`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
