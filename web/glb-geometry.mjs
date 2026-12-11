const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

const COMPONENTS = Object.freeze({
  5120: { array: Int8Array, size: 1, scale: 1 / 127 },
  5121: { array: Uint8Array, size: 1, scale: 1 / 255 },
  5122: { array: Int16Array, size: 2, scale: 1 / 32767 },
  5123: { array: Uint16Array, size: 2, scale: 1 / 65535 },
  5125: { array: Uint32Array, size: 4, scale: 1 },
  5126: { array: Float32Array, size: 4, scale: 1 },
});

const TYPE_SIZE = Object.freeze({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 });

export function parseGlb(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== GLB_MAGIC) throw new Error("not a GLB container");
  if (view.getUint32(4, true) !== 2) throw new Error(`unsupported GLB version ${view.getUint32(4, true)}`);
  const total = Math.min(view.getUint32(8, true), bytes.byteLength);
  let json = null;
  let bin = null;
  let offset = 12;
  while (offset + 8 <= total) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + length > bytes.byteLength) throw new Error("truncated GLB chunk");
    if (type === CHUNK_JSON && json === null) json = JSON.parse(new TextDecoder().decode(bytes.subarray(start, start + length)));
    else if (type === CHUNK_BIN && bin === null) bin = bytes.subarray(start, start + length);
    offset = start + length + ((4 - (length % 4)) % 4);
  }
  if (json === null) throw new Error("GLB has no JSON chunk");
  return { json, bin };
}

export function readAccessor(glb, index, { float = false } = {}) {
  const accessor = glb.json.accessors?.[index];
  if (!accessor) throw new Error(`missing accessor ${index}`);
  const component = COMPONENTS[accessor.componentType];
  const itemSize = TYPE_SIZE[accessor.type];
  if (!component || !itemSize) throw new Error(`unsupported accessor ${index}`);
  const count = accessor.count;
  const out = new component.array(count * itemSize);
  if (accessor.bufferView !== undefined) {
    const bufferView = glb.json.bufferViews[accessor.bufferView];
    if ((bufferView.buffer ?? 0) !== 0 || glb.bin === null) throw new Error("only the embedded GLB buffer is supported");
    const base = glb.bin.byteOffset + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const stride = bufferView.byteStride ?? component.size * itemSize;
    const view = new DataView(glb.bin.buffer, base, (count - 1) * stride + component.size * itemSize);
    const read = {
      5120: (o) => view.getInt8(o),
      5121: (o) => view.getUint8(o),
      5122: (o) => view.getInt16(o, true),
      5123: (o) => view.getUint16(o, true),
      5125: (o) => view.getUint32(o, true),
      5126: (o) => view.getFloat32(o, true),
    }[accessor.componentType];
    for (let i = 0; i < count; i += 1) {
      for (let k = 0; k < itemSize; k += 1) out[i * itemSize + k] = read(i * stride + k * component.size);
    }
  }
  if (!float || accessor.componentType === 5126) return { array: out, itemSize, count };
  const scaled = new Float32Array(out.length);
  const k = accessor.normalized ? component.scale : 1;
  for (let i = 0; i < out.length; i += 1) scaled[i] = accessor.normalized && k !== 1 ? Math.max(-1, out[i] * k) : out[i];
  return { array: scaled, itemSize, count };
}

function composeMatrix(node) {
  if (node.matrix) return Float64Array.from(node.matrix);
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [qx, qy, qz, qw] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const xx = qx * qx;
  const yy = qy * qy;
  const zz = qz * qz;
  const xy = qx * qy;
  const xz = qx * qz;
  const yz = qy * qz;
  const wx = qw * qx;
  const wy = qw * qy;
  const wz = qw * qz;
  return Float64Array.from([
    (1 - 2 * (yy + zz)) * sx, 2 * (xy + wz) * sx, 2 * (xz - wy) * sx, 0,
    2 * (xy - wz) * sy, (1 - 2 * (xx + zz)) * sy, 2 * (yz + wx) * sy, 0,
    2 * (xz + wy) * sz, 2 * (yz - wx) * sz, (1 - 2 * (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ]);
}

function multiply(a, b) {
  const out = new Float64Array(16);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      let s = 0;
      for (let k = 0; k < 4; k += 1) s += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = s;
    }
  }
  return out;
}

function normalMatrix(m) {
  const a = m[0], b = m[1], c = m[2];
  const d = m[4], e = m[5], f = m[6];
  const g = m[8], h = m[9], i = m[10];
  const det = a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e);
  const k = det !== 0 ? 1 / det : 0;
  return [
    (e * i - f * h) * k, (c * h - b * i) * k, (b * f - c * e) * k,
    (f * g - d * i) * k, (a * i - c * g) * k, (c * d - a * f) * k,
    (d * h - e * g) * k, (b * g - a * h) * k, (a * e - b * d) * k,
  ];
}

function transformPositions(array, m) {
  for (let i = 0; i < array.length; i += 3) {
    const x = array[i];
    const y = array[i + 1];
    const z = array[i + 2];
    array[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
    array[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    array[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
}

function transformNormals(array, m) {
  const n = normalMatrix(m);
  for (let i = 0; i < array.length; i += 3) {
    const x = array[i];
    const y = array[i + 1];
    const z = array[i + 2];
    const nx = n[0] * x + n[1] * y + n[2] * z;
    const ny = n[3] * x + n[4] * y + n[5] * z;
    const nz = n[6] * x + n[7] * y + n[8] * z;
    const l = Math.hypot(nx, ny, nz) || 1;
    array[i] = nx / l;
    array[i + 1] = ny / l;
    array[i + 2] = nz / l;
  }
}

function materialOf(json, index) {
  const material = json.materials?.[index];
  if (!material) return { name: "", color: [1, 1, 1, 1], metallic: 1, roughness: 1 };
  const pbr = material.pbrMetallicRoughness ?? {};
  return {
    name: material.name ?? "",
    color: pbr.baseColorFactor ? [...pbr.baseColorFactor] : [1, 1, 1, 1],
    metallic: pbr.metallicFactor ?? 1,
    roughness: pbr.roughnessFactor ?? 1,
  };
}

export function glbPrimitives(input, { applyTransforms = true } = {}) {
  const glb = input?.json ? input : parseGlb(input);
  const { json } = glb;
  const out = [];
  const visit = (index, parent, path) => {
    const node = json.nodes[index];
    const local = composeMatrix(node);
    const world = parent ? multiply(parent, local) : local;
    const names = node.name ? [...path, node.name] : path;
    if (node.mesh !== undefined) {
      const mesh = json.meshes[node.mesh];
      mesh.primitives.forEach((primitive, slot) => {
        if ((primitive.mode ?? 4) !== 4) return;
        const attributes = primitive.attributes ?? {};
        if (attributes.POSITION === undefined) return;
        const position = readAccessor(glb, attributes.POSITION, { float: true }).array;
        const normal = attributes.NORMAL !== undefined ? readAccessor(glb, attributes.NORMAL, { float: true }).array : null;
        const uv = attributes.TEXCOORD_0 !== undefined ? readAccessor(glb, attributes.TEXCOORD_0, { float: true }).array : null;
        let color = null;
        if (attributes.COLOR_0 !== undefined) {
          const raw = readAccessor(glb, attributes.COLOR_0, { float: true });
          color = new Float32Array(raw.count * 3);
          for (let i = 0; i < raw.count; i += 1) {
            color[i * 3] = raw.array[i * raw.itemSize];
            color[i * 3 + 1] = raw.array[i * raw.itemSize + 1];
            color[i * 3 + 2] = raw.array[i * raw.itemSize + 2];
          }
        }
        const count = position.length / 3;
        let index32;
        if (primitive.indices !== undefined) index32 = Uint32Array.from(readAccessor(glb, primitive.indices).array);
        else {
          index32 = new Uint32Array(count);
          for (let i = 0; i < count; i += 1) index32[i] = i;
        }
        if (applyTransforms) {
          transformPositions(position, world);
          if (normal) transformNormals(normal, world);
        }
        out.push({
          node: node.name ?? "",
          path: names,
          mesh: mesh.name ?? "",
          slot,
          extras: node.extras ?? null,
          material: materialOf(json, primitive.material),
          position,
          normal,
          uv,
          color,
          index: index32,
          matrix: world,
        });
      });
    }
    for (const child of node.children ?? []) visit(child, world, names);
  };
  const scene = json.scenes?.[json.scene ?? 0];
  const roots = scene?.nodes ?? json.nodes.map((_, i) => i).filter((i) => !json.nodes.some((n) => n.children?.includes(i)));
  for (const root of roots) visit(root, null, []);
  return out;
}

export function glbNodes(input) {
  const glb = input?.json ? input : parseGlb(input);
  return glb.json.nodes.map((node) => ({ name: node.name ?? "", extras: node.extras ?? null, children: node.children ?? [] }));
}
