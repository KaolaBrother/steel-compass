export const READOUT = Object.freeze({ frames: 240, refreshMs: 250 });

export function percentile(samples, p) {
  if (samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))];
}

export function countMeshes(root) {
  const out = { meshes: 0, instanced: 0, instances: 0, materials: new Set() };
  const walk = (node) => {
    if (node.visible && (node._type === "Mesh" || node._type === "InstancedMesh")) {
      out.meshes += 1;
      if (node.material) out.materials.add(node.material);
      if (node._type === "InstancedMesh") {
        out.instanced += 1;
        out.instances += node.count;
      }
    }
    for (const child of node.children ?? []) walk(child);
  };
  walk(root);
  return { meshes: out.meshes, instanced: out.instanced, instances: out.instances, materials: out.materials.size };
}

const MESH_GROUPS = Object.freeze([["tanks", "arena:tank:"], ["world", "arena:"], ["world", "air:"], ["scars", "scar:"], ["effects", "fx:"]]);

export function meshGroups(root) {
  const out = { world: 0, tanks: 0, scars: 0, effects: 0, other: 0 };
  const walk = (node) => {
    if (node.visible && (node._type === "Mesh" || node._type === "InstancedMesh")) {
      const group = MESH_GROUPS.find(([, prefix]) => node.name.startsWith(prefix));
      out[group ? group[0] : "other"] += 1;
    }
    for (const child of node.children ?? []) walk(child);
  };
  walk(root);
  return out;
}

export function installPassCounter(scope = globalThis) {
  const Encoder = scope.GPUCommandEncoder;
  const Pass = scope.GPURenderPassEncoder;
  if (!Encoder || !Pass || Encoder.prototype.__arenaCounted) return null;
  Encoder.prototype.__arenaCounted = true;
  const DRAWS = ["draw", "drawIndexed", "drawIndirect", "drawIndexedIndirect", "multiDrawIndirect", "multiDrawIndexedIndirect"];
  let current = [];
  let last = [];
  let encoded = 0;
  let lastEncoded = 0;
  const begin = Encoder.prototype.beginRenderPass;
  Encoder.prototype.beginRenderPass = function beginRenderPass(descriptor) {
    const pass = begin.call(this, descriptor);
    const record = { label: descriptor?.label ?? "", draws: 0, bundled: 0 };
    current.push(record);
    pass.__arenaRecord = record;
    return pass;
  };
  for (const name of DRAWS) {
    const original = Pass.prototype[name];
    if (typeof original !== "function") continue;
    Pass.prototype[name] = function counted(...args) {
      if (this.__arenaRecord) this.__arenaRecord.draws += 1;
      return original.apply(this, args);
    };
  }
  const execute = Pass.prototype.executeBundles;
  if (typeof execute === "function") {
    Pass.prototype.executeBundles = function executeBundles(bundles) {
      if (this.__arenaRecord) for (const bundle of bundles) this.__arenaRecord.bundled += bundle.__arenaDraws ?? 0;
      return execute.call(this, bundles);
    };
  }
  const Bundle = scope.GPURenderBundleEncoder;
  if (Bundle) {
    for (const name of DRAWS) {
      const original = Bundle.prototype[name];
      if (typeof original !== "function") continue;
      Bundle.prototype[name] = function counted(...args) {
        this.__arenaDraws = (this.__arenaDraws ?? 0) + 1;
        return original.apply(this, args);
      };
    }
    const finish = Bundle.prototype.finish;
    Bundle.prototype.finish = function finished(...args) {
      const bundle = finish.apply(this, args);
      bundle.__arenaDraws = this.__arenaDraws ?? 0;
      encoded += 1;
      return bundle;
    };
  }
  return {
    endFrame() {
      if (current.length > 0) {
        last = current;
        current = [];
        lastEncoded = encoded;
        encoded = 0;
      }
      return last;
    },
    last: () => last.map((pass) => ({ ...pass })),
    bundlesEncoded: () => lastEncoded,
  };
}

export function createFrameStats(limit = READOUT.frames) {
  const intervals = [];
  let previous = null;
  return {
    sample(now) {
      if (previous !== null) {
        intervals.push(now - previous);
        if (intervals.length > limit) intervals.shift();
      }
      previous = now;
    },
    reset() {
      intervals.length = 0;
      previous = null;
    },
    snapshot() {
      return { frames: intervals.length, p50: percentile(intervals, 0.5), p95: percentile(intervals, 0.95) };
    },
  };
}

export function formatReadout({ scene, meshes, passes, frames, camera, steps }) {
  const fmt = (v) => (v === null || v === undefined ? "—" : v.toFixed(1));
  const lines = [
    `scene    ${scene}`,
    `meshes   ${meshes.meshes} (${meshes.instanced} instanced, ${meshes.instances} instances) · materials ${meshes.materials}`,
    `frame    p50 ${fmt(frames.p50)} ms · p95 ${fmt(frames.p95)} ms · n ${frames.frames}`,
    `sim      ${steps.steps} steps · dropped ${steps.dropped}`,
  ];
  if (camera) lines.push(`camera   focus ${camera.focus.x.toFixed(1)}, ${camera.focus.y.toFixed(1)} · dolly ${camera.dolly.toFixed(2)}`);
  for (const pass of passes) {
    if (pass.draws === 0 && pass.bundled === 0) continue;
    if (pass.draws <= 1 && pass.bundled === 0 && /bloom|composite|fxaa|ssao|gtao/.test(pass.label)) continue;
    lines.push(`pass     ${(pass.label || "(unlabelled)").padEnd(24)} draws ${pass.draws}${pass.bundled ? ` + bundled ${pass.bundled}` : ""}`);
  }
  return lines.join("\n");
}
