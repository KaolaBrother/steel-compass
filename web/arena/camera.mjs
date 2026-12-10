import { ARENA_VIEW } from "../../slice/tuning.mjs";
import { frameView } from "../stage-plan.mjs";

const C = ARENA_VIEW.camera;

export function viewClass(shortSide) {
  return Number.isFinite(shortSide) && shortSide >= C.largeScreen.minShortSide ? "large" : "standard";
}

export function groundWidth(aspect, shortSide) {
  const table = viewClass(shortSide) === "large" ? C.largeScreen.groundWidth : C.groundWidth;
  return aspect >= 1 ? table.landscape : table.portrait;
}

export function fitFollowView({ aspect, shortSide = null, viewport = null, obstacles = null, insets = null }) {
  const width = groundWidth(aspect, shortSide);
  const plan = { bounds: { x: -width / 2, y: 0, w: width, h: 0 } };
  const options = { fov: C.fov, elevation: C.elevation, margin: 0, height: 0, near: C.near, far: C.far };
  if (viewport && obstacles) Object.assign(options, { viewport, obstacles, insets: insets ?? undefined, clearance: 0 });
  const view = frameView(plan, aspect, options);
  return {
    aspect,
    width,
    class: viewClass(shortSide),
    fov: C.fov,
    near: C.near,
    far: C.far,
    tanX: view.tanX,
    tanY: view.tanY,
    look: { ...view.target },
    eye: { ...view.position },
  };
}

function basis(eye, look) {
  let fx = look.x - eye.x;
  let fy = look.y - eye.y;
  let fz = look.z - eye.z;
  const l = Math.sqrt(fx * fx + fy * fy + fz * fz);
  fx /= l;
  fy /= l;
  fz /= l;
  let rx = -fz;
  let rz = fx;
  const rl = Math.sqrt(rx * rx + rz * rz) || 1;
  rx /= rl;
  rz /= rl;
  const ux = -rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy;
  return { f: [fx, fy, fz], r: [rx, 0, rz], u: [ux, uy, uz] };
}

export function viewFootprint(fit, dolly = 1, ground = 0) {
  const eye = {
    x: fit.look.x + (fit.eye.x - fit.look.x) * dolly,
    y: fit.look.y + (fit.eye.y - fit.look.y) * dolly,
    z: fit.look.z + (fit.eye.z - fit.look.z) * dolly,
  };
  const { f, r, u } = basis(eye, fit.look);
  const rect = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const dx = f[0] + r[0] * sx * fit.tanX + u[0] * sy * fit.tanY;
    const dy = f[1] + r[1] * sx * fit.tanX + u[1] * sy * fit.tanY;
    const dz = f[2] + r[2] * sx * fit.tanX + u[2] * sy * fit.tanY;
    if (!(dy < -1e-6)) throw new Error("the view does not meet the ground");
    const t = (ground - eye.y) / dy;
    const x = eye.x + dx * t;
    const z = eye.z + dz * t;
    if (x < rect.minX) rect.minX = x;
    if (x > rect.maxX) rect.maxX = x;
    if (z < rect.minZ) rect.minZ = z;
    if (z > rect.maxZ) rect.maxZ = z;
  }
  return rect;
}

export function outlineLimits(outline, margin = C.outlineMargin) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of outline) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX: minX - margin, maxX: maxX + margin, minZ: minY - margin, maxZ: maxY + margin };
}

function clampAxis(value, low, high, footLow, footHigh) {
  const min = low - footLow;
  const max = high - footHigh;
  if (min > max) return (min + max) / 2;
  return Math.min(max, Math.max(min, value));
}

export function clampFocus(focus, footprint, limits) {
  return {
    x: clampAxis(focus.x, limits.minX, limits.maxX, footprint.minX, footprint.maxX),
    y: clampAxis(focus.y, limits.minZ, limits.maxZ, footprint.minZ, footprint.maxZ),
  };
}

export function springStep(position, velocity, target, omega, dt) {
  const y = position - target;
  const e = Math.exp(-omega * dt);
  const temp = (velocity + omega * y) * dt;
  return [target + (y + temp) * e, (velocity - omega * temp) * e];
}

export function dollyAt(progress) {
  const p = Math.min(1, Math.max(0, progress));
  const s = p * p * (3 - 2 * p);
  return C.dolly.near + (C.dolly.far - C.dolly.near) * s;
}

export function followTarget(subject) {
  return {
    x: subject.x + subject.tx * C.aimLead + subject.vx * C.velocityLead,
    y: subject.y + subject.ty * C.aimLead + subject.vy * C.velocityLead,
  };
}

export function poseFor(view, focus, dolly, footprint = viewFootprint(view, dolly)) {
  const ox = focus.x;
  const oz = focus.y;
  return {
    dolly,
    focus: { x: focus.x, y: focus.y },
    target: { x: view.look.x + ox, y: view.look.y, z: view.look.z + oz },
    position: {
      x: view.look.x + (view.eye.x - view.look.x) * dolly + ox,
      y: view.look.y + (view.eye.y - view.look.y) * dolly,
      z: view.look.z + (view.eye.z - view.look.z) * dolly + oz,
    },
    footprint: {
      minX: footprint.minX + ox,
      maxX: footprint.maxX + ox,
      minZ: footprint.minZ + oz,
      maxZ: footprint.maxZ + oz,
    },
  };
}

export function createFollowCamera({ outline, fit, start }) {
  const limits = outlineLimits(outline);
  let view = fit;
  let progress = 0;
  let footprint = viewFootprint(view, dollyAt(progress));
  const focus = clampFocus({ x: start.x, y: start.y }, footprint, limits);
  const velocity = { x: 0, y: 0 };
  let pinned = null;
  function pose() {
    return poseFor(view, focus, dollyAt(progress), footprint);
  }
  return {
    limits,
    get fit() {
      return view;
    },
    refit(next) {
      view = next;
      footprint = viewFootprint(view, dollyAt(progress));
      Object.assign(focus, clampFocus(focus, footprint, limits));
      return pose();
    },
    pin(point) {
      pinned = point ? { x: point.x, y: point.y } : null;
    },
    snap(subject) {
      const goal = pinned ?? followTarget(subject);
      Object.assign(focus, clampFocus(goal, footprint, limits));
      velocity.x = 0;
      velocity.y = 0;
      return pose();
    },
    step(dt, subject, { zoom = false } = {}) {
      progress += (zoom ? dt : -dt) / C.dolly.time;
      progress = Math.min(1, Math.max(0, progress));
      footprint = viewFootprint(view, dollyAt(progress));
      const goal = pinned ?? followTarget(subject);
      const [x, vx] = springStep(focus.x, velocity.x, goal.x, C.spring, dt);
      const [y, vy] = springStep(focus.y, velocity.y, goal.y, C.spring, dt);
      const clamped = clampFocus({ x, y }, footprint, limits);
      velocity.x = clamped.x === x ? vx : 0;
      velocity.y = clamped.y === y ? vy : 0;
      focus.x = clamped.x;
      focus.y = clamped.y;
      return pose();
    },
    pose,
  };
}
