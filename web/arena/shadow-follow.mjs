import { ARENA_VIEW } from "../../slice/tuning.mjs";

const S = ARENA_VIEW.shadow;

export function sunBasis(azimuthDeg, elevationDeg) {
  const a = (azimuthDeg * Math.PI) / 180;
  const e = (elevationDeg * Math.PI) / 180;
  const d = [-Math.cos(e) * Math.cos(a), -Math.sin(e), -Math.cos(e) * Math.sin(a)];
  let r = [-d[2], 0, d[0]];
  const rl = Math.hypot(r[0], r[2]) || 1;
  r = [r[0] / rl, 0, r[2] / rl];
  const u = [r[1] * d[2] - r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1] - r[1] * d[0]];
  return { d, r, u };
}

export function shadowTexel(half = S.half, mapSize = S.mapSize) {
  return (2 * half) / mapSize;
}

export function snapShadowTarget(point, basis, texel) {
  const dot = (v) => point[0] * v[0] + point[1] * v[1] + point[2] * v[2];
  const pr = dot(basis.r);
  const pu = dot(basis.u);
  const sr = Math.round(pr / texel) * texel - pr;
  const su = Math.round(pu / texel) * texel - pu;
  return [
    point[0] + basis.r[0] * sr + basis.u[0] * su,
    point[1] + basis.r[1] * sr + basis.u[1] * su,
    point[2] + basis.r[2] * sr + basis.u[2] * su,
  ];
}

export function createShadowFollow(engine, { sun, half = S.half, mapSize = S.mapSize }) {
  const basis = sunBasis(sun.azimuthDeg, sun.elevationDeg);
  const texel = shadowTexel(half, mapSize);
  let last = null;
  let writes = 0;
  return {
    texel,
    basis,
    frame() {
      if (typeof engine?.set_shadow_frustum === "function") engine.set_shadow_frustum(-half, half, half, -half, S.near, S.far);
      last = null;
    },
    update(x, y, z) {
      const target = snapShadowTarget([x, y, z], basis, texel);
      if (last && last[0] === target[0] && last[1] === target[1] && last[2] === target[2]) return false;
      last = target;
      if (typeof engine?.set_shadow_target === "function") engine.set_shadow_target(target[0], target[1], target[2]);
      writes += 1;
      return true;
    },
    snapshot() {
      return { texel, target: last ? [...last] : null, writes };
    },
  };
}
