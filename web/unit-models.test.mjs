import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Scene } from "@vrpai/sdk";
import { TANK_VIEW_KINDS, createTankView, tankModelName } from "./arena/tank-view.mjs";
import { UNIT_MODELS_URL, UNIT_MODEL_SLOTS, UNIT_ROLE_COLORS, clearUnitModels, installUnitModels, loadUnitModels, unitGeometry, unitModel, unitModelDigest, unitModelNames } from "./arena/unit-models.mjs";
import { glbNodes, glbPrimitives, parseGlb, readAccessor } from "./glb-geometry.mjs";
import { createShellFx } from "./shell-fx.mjs";
import { sourceDigest } from "./models/bake.mjs";

const UNITS = new URL("./models/units.glb", import.meta.url);
const SOURCES = new URL("./models/src/", import.meta.url);
const BUILT_VIEW_KINDS = ["command", "transport", "truck", "drone-truck", "copter"];
const BUDGET = { default: 4200, warden: 9000, marshal: 9000, crown: 12000 };
const ROLES = new Set(["hull", "turret", "accent", "blade", ...Object.keys(UNIT_ROLE_COLORS)]);

function pad4(bytes, fill) {
  const out = new Uint8Array(Math.ceil(bytes.length / 4) * 4).fill(fill);
  out.set(bytes);
  return out;
}

function tinyGlb() {
  const bin = new Uint8Array(32);
  const view = new DataView(bin.buffer);
  [[0, 0, 0], [32767, 0, 0], [0, 32767, 0]].forEach((p, i) => p.forEach((v, k) => view.setInt16(i * 8 + k * 2, v, true)));
  [0, 1, 2].forEach((v, i) => view.setUint16(24 + i * 2, v, true));
  const json = {
    asset: { version: "2.0", extras: { source: "abc" } },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: "unit", children: [1], extras: { turret: [0, 1, 0] } }, { name: "hull", mesh: 0, translation: [10, 0, 0], scale: [2, 4, 1] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ name: "accent", pbrMetallicRoughness: { baseColorFactor: [0.2, 0.4, 0.6, 1] } }],
    accessors: [
      { bufferView: 0, componentType: 5122, normalized: true, count: 3, type: "VEC3" },
      { bufferView: 1, componentType: 5123, count: 3, type: "SCALAR" },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 24, byteStride: 8 }, { buffer: 0, byteOffset: 24, byteLength: 6 }],
    buffers: [{ byteLength: 32 }],
  };
  const text = pad4(new TextEncoder().encode(JSON.stringify(json)), 0x20);
  const out = new Uint8Array(12 + 8 + text.length + 8 + bin.length);
  const head = new DataView(out.buffer);
  head.setUint32(0, 0x46546c67, true);
  head.setUint32(4, 2, true);
  head.setUint32(8, out.length, true);
  head.setUint32(12, text.length, true);
  head.setUint32(16, 0x4e4f534a, true);
  out.set(text, 20);
  head.setUint32(20 + text.length, bin.length, true);
  head.setUint32(24 + text.length, 0x004e4942, true);
  out.set(bin, 28 + text.length);
  return out;
}

function shipped() {
  clearUnitModels();
  return installUnitModels(new Uint8Array(readFileSync(UNITS)));
}

test("the GLB reader decodes quantised accessors and applies the node hierarchy", () => {
  const glb = parseGlb(tinyGlb());
  assert.equal(glb.json.asset.extras.source, "abc");
  const indices = readAccessor(glb, 1);
  assert.deepEqual([indices.itemSize, indices.count, ...indices.array], [1, 3, 0, 1, 2]);
  const raw = readAccessor(glb, 0, { float: true });
  assert.equal(raw.itemSize, 3);
  assert.ok(Math.abs(raw.array[3] - 1) < 1e-6 && Math.abs(raw.array[7] - 1) < 1e-6);
  const [primitive] = glbPrimitives(glb);
  assert.deepEqual(primitive.path, ["unit", "hull"]);
  assert.equal(primitive.material.name, "accent");
  assert.deepEqual(primitive.material.color.slice(0, 3), [0.2, 0.4, 0.6]);
  assert.deepEqual(Array.from(primitive.position).map((v) => Math.round(v * 1000) / 1000), [10, 0, 0, 12, 0, 0, 10, 4, 0]);
  assert.deepEqual(Array.from(primitive.index), [0, 1, 2]);
  const flat = glbPrimitives(glb, { applyTransforms: false })[0];
  assert.ok(Math.abs(flat.position[3] - 1) < 1e-6);
  assert.deepEqual(glbNodes(glb).map((node) => node.name), ["unit", "hull"]);
  const broken = tinyGlb();
  broken[0] = 0;
  assert.throws(() => parseGlb(broken));
});

test("the shipped unit models are baked from the checked-in Forma sources", () => {
  assert.equal(UNIT_MODELS_URL, "./models/units.glb");
  const count = shipped();
  const authored = readdirSync(SOURCES).filter((f) => f.endsWith(".forma") && f !== "kit.forma").map((f) => f.slice(0, -6)).sort();
  assert.deepEqual(unitModelNames().sort(), authored);
  assert.equal(count, authored.length);
  assert.equal(unitModelDigest(), sourceDigest(), "run web/models/bake.mjs after editing a .forma source");
  for (const file of readdirSync(SOURCES).filter((f) => f.endsWith(".forma"))) assert.doesNotMatch(readFileSync(new URL(file, SOURCES), "utf8"), /^\s*#|https?:/m, `${file} carries no comment or URL`);
  assert.ok(readFileSync(UNITS).byteLength <= 1600000, "units.glb stays under 1.6 MB");
});

test("every baked tank view kind has a model inside its triangle budget with a pivot, a muzzle and a track", () => {
  shipped();
  const baked = TANK_VIEW_KINDS.filter((kind) => !BUILT_VIEW_KINDS.includes(kind));
  assert.equal(baked.length + BUILT_VIEW_KINDS.length, TANK_VIEW_KINDS.length);
  const wanted = [...new Set([...baked, "convoy"].flatMap((kind) => [tankModelName(kind), tankModelName(kind, "courtyard")]))];
  for (const name of wanted) {
    const model = unitModel(name);
    assert.ok(model, `${name} has a model`);
    const e = model.extras;
    assert.ok(e.triangles > 0 && e.triangles <= (BUDGET[name] ?? BUDGET.default), `${name} uses ${e.triangles} triangles`);
    assert.equal(e.turret.length, 3);
    assert.equal(e.turret[0], 0, `${name} turret axis sits on the centre line`);
    assert.equal(e.muzzle.length, 3);
    assert.ok(e.track.x > 0 && e.track.length > 0 && e.track.height > 0, `${name} track`);
    const lift = { hull: 0, turret: e.turret[1], track: e.track.y };
    let triangles = 0;
    for (const slot of UNIT_MODEL_SLOTS) {
      for (const p of model.slots[slot]) {
        assert.ok(ROLES.has(p.material.name), `${name} ${slot} role ${p.material.name}`);
        assert.equal(p.color.length, p.position.length, `${name} ${slot} carries a baked shade`);
        for (let i = 0; i < p.color.length; i += 3) assert.ok(p.color[i] > 0.05 && p.color[i] <= 1, `${name} ${slot} shade ${p.color[i]}`);
        for (let i = 1; i < p.position.length; i += 3) assert.ok(p.position[i] + lift[slot] > -0.05, `${name} ${slot} stays above the ground`);
        triangles += (p.index.length / 3) * (slot === "track" ? 2 : 1);
      }
    }
    assert.equal(triangles, e.triangles);
    for (const p of model.slots.track) for (let i = 0; i < p.position.length; i += 3) assert.ok(Math.abs(p.position[i]) <= e.track.width / 2 + 1e-3 && e.track.width < e.track.x * 2, `${name} authors one track, centred on itself`);
  }
});

test("a kind without a model is built in code inside the same budget and above the ground", () => {
  shipped();
  for (const kind of BUILT_VIEW_KINDS) {
    assert.equal(unitModel(tankModelName(kind)), null, kind);
    const view = createTankView({ kind, id: 1 });
    const meshes = [...view.meshes, ...(view.ramp ? [view.ramp] : [])];
    assert.ok(meshes.reduce((sum, mesh) => sum + mesh.geometry.getIndex().count / 3, 0) <= BUDGET.default, kind);
    for (const mesh of view.meshes) {
      const { array } = mesh.geometry.getAttribute("position");
      for (let i = 1; i < array.length; i += 3) assert.ok(array[i] + mesh.position.y > -0.05, `${mesh.name} stays above the ground`);
    }
  }
});

test("unit geometry tints roles, keeps the engine layout and mirrors the right track", () => {
  shipped();
  const model = unitModel("vanguard");
  const colorOf = (role, authored) => ({ hull: [0.5, 0.25, 0.125] })[role] ?? UNIT_ROLE_COLORS[role] ?? authored;
  const left = unitGeometry(model, "track", colorOf);
  const right = unitGeometry(model, "track", colorOf, { mirror: true });
  const count = left.getAttribute("position").count;
  for (const key of ["normal", "uv", "uv2", "color"]) assert.equal(left.getAttribute(key).count, count, key);
  const a = left.getAttribute("position").array;
  const b = right.getAttribute("position").array;
  const na = left.getAttribute("normal").array;
  const nb = right.getAttribute("normal").array;
  for (let i = 0; i < a.length; i += 3) {
    assert.equal(b[i], -a[i]);
    assert.equal(b[i + 1], a[i + 1]);
    assert.equal(nb[i], -na[i]);
  }
  const ia = left.getIndex().array;
  const ib = right.getIndex().array;
  assert.deepEqual([ib[0], ib[1], ib[2]], [ia[0], ia[2], ia[1]]);
  const hull = unitGeometry(model, "hull", colorOf);
  const first = model.slots.hull.find((p) => p.material.name === "hull");
  let offset = 0;
  for (const p of model.slots.hull) {
    if (p === first) break;
    offset += p.position.length;
  }
  const tint = hull.getAttribute("color").array;
  assert.ok(Math.abs(tint[offset] - 0.5 * first.color[0]) < 1e-6);
  assert.ok(Math.abs(tint[offset + 2] - 0.125 * first.color[0]) < 1e-6);
});

test("the tank view draws the model when one is installed and the procedural build otherwise", () => {
  clearUnitModels();
  const plain = createTankView({ kind: "fast", id: 901 });
  const plainCount = plain.meshes.map((mesh) => mesh.geometry.getAttribute("position").count);
  shipped();
  const view = createTankView({ kind: "fast", id: 902 });
  assert.equal(view.meshes.length, plain.meshes.length);
  const model = unitModel("fast");
  const hullVertices = model.slots.hull.reduce((sum, p) => sum + p.position.length / 3, 0);
  const counts = view.meshes.map((mesh) => mesh.geometry.getAttribute("position").count);
  assert.ok(counts.includes(hullVertices), "the hull mesh is the model's hull");
  assert.notDeepEqual(counts, plainCount);
  for (const mesh of view.meshes) for (const key of ["normal", "uv", "uv2", "color"]) assert.ok(mesh.geometry.getAttribute(key), `${mesh.name} ${key}`);
  clearUnitModels();
});

test("a failed model fetch leaves the procedural tanks in place", async () => {
  clearUnitModels();
  assert.equal(await loadUnitModels({ fetch: async () => ({ ok: false }) }), 0);
  assert.equal(await loadUnitModels({ fetch: async () => { throw new Error("offline"); } }), 0);
  assert.equal(await loadUnitModels({ fetch: null }), 0);
  assert.equal(unitModelNames().length, 0);
  const bytes = new Uint8Array(readFileSync(UNITS));
  const calls = [];
  const loaded = await loadUnitModels({ fetch: async (url) => { calls.push(url); return { ok: true, arrayBuffer: async () => bytes.buffer }; } });
  assert.ok(loaded >= 20);
  assert.deepEqual(calls, ["./models/units.glb"]);
  clearUnitModels();
});

test("a shell flies at barrel height for the gun tanks", () => {
  shipped();
  const fx = createShellFx(new Scene());
  fx.update({ shots: [{ id: 1, x: 0, y: 0, dx: 0, dy: 1, faction: "enemy" }] }, [], 0);
  const { y } = fx.drawn().find((node) => node.name.startsWith("fx:shell:body:")).position;
  for (const kind of ["basic", "fast", "power", "armor", "rail", "vanguard", "scout", "bastion"]) {
    const { turret, muzzle } = unitModel(tankModelName(kind)).extras;
    assert.ok(Math.abs(turret[1] + muzzle[1] - y) <= 0.3, `${kind} muzzle at ${turret[1] + muzzle[1]}, shell at ${y}`);
  }
});

test("a hull built in code has closed sides", () => {
  clearUnitModels();
  const view = createTankView({ kind: "basic", id: "closed" });
  const geometry = view.meshes[0].geometry;
  const p = geometry.getAttribute("position").array;
  const index = geometry.getIndex().array;
  let side = 0;
  for (let i = 0; i < 12 * 3; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((n) => p[index[i + k] * 3 + n]));
    const u = b.map((v, n) => v - a[n]);
    const w = c.map((v, n) => v - a[n]);
    const cross = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (let n = 0; n < 3; n += 1) side += cross[n];
  }
  assert.ok(Math.abs(side) < 1e-4, `the hull shell leaves ${side} open`);
});
