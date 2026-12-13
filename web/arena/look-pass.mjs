import { EffectComposer, ShaderPass } from "@vrpai/sdk";

export const LOOK_WGSL = `fn look_view_z(px: vec2<i32>) -> f32 {
    let size = vec2<i32>(max(frame.resolution, vec2<f32>(1.0)));
    let p = clamp(px, vec2<i32>(0), size - vec2<i32>(1));
    return abs(viewZFromDepth(textureLoad(tDepth, p, 0)));
}

fn look_hash(p: vec2<f32>) -> f32 {
    let q = fract(p * vec2<f32>(0.1031, 0.1030));
    let r = q + dot(q, q.yx + 33.33);
    return fract((r.x + r.y) * r.x);
}

fn look_noise(p: vec2<f32>) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let u = f * f * (3.0 - 2.0 * f);
    let a = look_hash(i);
    let b = look_hash(i + vec2<f32>(1.0, 0.0));
    let c = look_hash(i + vec2<f32>(0.0, 1.0));
    let d = look_hash(i + vec2<f32>(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

@fragment
fn fs_look(in: VertexOut) -> @location(0) vec4<f32> {
    let res = max(frame.resolution, vec2<f32>(1.0));
    let px = vec2<i32>(in.uv * res);
    let src = textureSampleLevel(tDiffuse, texSampler, in.uv, 0.0);
    var color = src.rgb;
    let raw = textureLoad(tDepth, clamp(px, vec2<i32>(0), vec2<i32>(res) - vec2<i32>(1)), 0);
    let d0 = abs(viewZFromDepth(raw));
    let unit = res.y / 720.0;

    let e = max(1, i32(round(uniforms.edge.x * unit)));
    let dn = look_view_z(px + vec2<i32>(0, -e));
    let ds = look_view_z(px + vec2<i32>(0, e));
    let dw = look_view_z(px + vec2<i32>(-e, 0));
    let de = look_view_z(px + vec2<i32>(e, 0));
    let nearest = min(min(dn, ds), min(dw, de));
    let gap = d0 - nearest;
    let ink = smoothstep(uniforms.edge.y, uniforms.edge.z, gap) * uniforms.edge.w;

    let ndc = vec4<f32>(in.uv.x * 2.0 - 1.0, 1.0 - in.uv.y * 2.0, raw, 1.0);
    let vp = frame.projectionMatrixInverse * ndc;
    let world = frame.cameraWorldMatrix * vec4<f32>(vp.xyz / max(vp.w, 1e-6), 1.0);
    let drift = vec2<f32>(frame.time * uniforms.cloud.y, frame.time * uniforms.cloud.y * 0.6);
    let cp = world.xz * uniforms.cloud.x + drift;
    let cloud = smoothstep(0.42, 0.78, look_noise(cp) * 0.65 + look_noise(cp * 2.3 + vec2<f32>(7.1, 3.7)) * 0.35);
    let geometry = step(raw, 0.99999);
    color = color * (1.0 - cloud * uniforms.cloud.z * geometry);

    color = mix(color, color * uniforms.ink.rgb, ink * geometry);

    let luma = dot(color, vec3<f32>(0.2126, 0.7152, 0.0722));
    let toned = mix(uniforms.shadowTint.rgb, uniforms.lightTint.rgb, smoothstep(0.05, 0.85, luma));
    color = mix(color, color * toned, uniforms.grade.x);
    let curved = color * color * (3.0 - 2.0 * color);
    color = mix(color, curved, uniforms.grade.y);
    let grey = dot(color, vec3<f32>(0.2126, 0.7152, 0.0722));
    color = mix(vec3<f32>(grey), color, uniforms.grade.z);

    let grain = (look_hash(in.uv * res + vec2<f32>(fract(frame.time * 7.3) * 91.0, fract(frame.time * 3.1) * 57.0)) - 0.5) * uniforms.grade.w;
    color = clamp(color + vec3<f32>(grain), vec3<f32>(0.0), vec3<f32>(1.0));
    return vec4<f32>(color, src.a);
}
`;

export const LOOK_DEFAULTS = Object.freeze({
  edge: Object.freeze([1, 0.22, 0.6, 0.55]),
  cloud: Object.freeze([0.045, 0.02, 0.16]),
  ink: Object.freeze([0.32, 0.26, 0.3]),
  shadowTint: Object.freeze([0.94, 0.97, 1.08]),
  lightTint: Object.freeze([1.05, 1.01, 0.95]),
  grade: Object.freeze([0.5, 0.25, 1.1, 0.012]),
});

export const LOOK_VEIL = Object.freeze({ steps: 4 });

export function veilLevel(k, steps = LOOK_VEIL.steps) {
  return Math.round(Math.min(1, Math.max(0, Number.isFinite(k) ? k : 0)) * steps) / steps;
}

export function veiledLook(overrides = {}, level = 0) {
  if (!(level > 0)) return overrides;
  const edge = overrides.edge ?? LOOK_DEFAULTS.edge;
  const cloud = overrides.cloud ?? LOOK_DEFAULTS.cloud;
  const clear = (1 - Math.min(1, level)) ** 2;
  return { ...overrides, edge: [edge[0], edge[1], edge[2], edge[3] * clear], cloud: [cloud[0], cloud[1], cloud[2] * clear] };
}

export function lookUniforms(overrides = {}) {
  const merged = { ...LOOK_DEFAULTS, ...overrides };
  return {
    edge: { value: [...merged.edge] },
    cloud: { value: [...merged.cloud, 0] },
    ink: { value: [...merged.ink, 1] },
    shadowTint: { value: [...merged.shadowTint, 1] },
    lightTint: { value: [...merged.lightTint, 1] },
    grade: { value: [...merged.grade] },
  };
}

export function createLookComposer(overrides = {}) {
  const pass = new ShaderPass({ name: "look", fragmentShader: LOOK_WGSL, uniforms: lookUniforms(overrides) });
  return { composer: new EffectComposer(pass), pass };
}

export function applyLook(engine, preset, overrides = {}) {
  if (typeof engine?.set_composer_chain !== "function") return null;
  const body = preset?.look ? createLookComposer(overrides).composer._toJSON() : { passes: [], textures: {} };
  try {
    return { look: Boolean(preset?.look), ...JSON.parse(engine.set_composer_chain(JSON.stringify(body))) };
  } catch (err) {
    return { look: Boolean(preset?.look), ok: false, error: String(err?.message ?? err) };
  }
}

export function lookFailed(result) {
  if (result === null || typeof result !== "object") return false;
  if (result.ok === false) return true;
  return Array.isArray(result.results) && result.results.some((entry) => entry?.ok === false);
}

export function applyLookSafe(engine, preset, overrides = {}) {
  const result = applyLook(engine, preset, overrides);
  if (!preset?.look || !lookFailed(result)) return result;
  const cleared = applyLook(engine, { ...preset, look: false });
  return { ...cleared, fallback: { error: result.error ?? null, results: result.results ?? null } };
}

export function composerReady(engine) {
  if (typeof engine?.composer_pass_readiness !== "function") return null;
  try {
    return JSON.parse(engine.composer_pass_readiness());
  } catch (err) {
    return { ok: false, error: String(err?.message ?? err) };
  }
}
