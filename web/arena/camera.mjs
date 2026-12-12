import { ARENA_VIEW } from "../../slice/tuning.mjs";

const C = ARENA_VIEW.camera;

export function viewClass(shortSide) {
  return Number.isFinite(shortSide) && shortSide >= C.largeScreen.minShortSide ? "large" : "standard";
}

export function groundWidth(aspect, shortSide) {
  const table = viewClass(shortSide) === "large" ? C.largeScreen.groundWidth : C.groundWidth;
  return aspect >= 1 ? table.landscape : table.portrait;
}

function playWindow(aspect, play) {
  if (!(aspect < 1) || !play) return null;
  const top = Math.min(0.45, Math.max(0, Number(play.top) || 0));
  const bottom = Math.min(0.45, Math.max(0, Number(play.bottom) || 0));
  return top > 0 || bottom > 0 ? { top, bottom } : null;
}

export function fitFollowView({ aspect, shortSide = null, viewport = null, obstacles = null, insets = null, play = null }) {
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
    play: playWindow(aspect, play),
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

function dollyEye(fit, dolly) {
  return {
    x: fit.look.x + (fit.eye.x - fit.look.x) * dolly,
    y: fit.look.y + (fit.eye.y - fit.look.y) * dolly,
    z: fit.look.z + (fit.eye.z - fit.look.z) * dolly,
  };
}

function groundPoint(fit, eye, frame, sx, sy, ground) {
  const { f, r, u } = frame;
  const dx = f[0] + r[0] * sx * fit.tanX + u[0] * sy * fit.tanY;
  const dy = f[1] + r[1] * sx * fit.tanX + u[1] * sy * fit.tanY;
  const dz = f[2] + r[2] * sx * fit.tanX + u[2] * sy * fit.tanY;
  if (!(dy < -1e-6)) throw new Error("the view does not meet the ground");
  const t = (ground - eye.y) / dy;
  return { x: eye.x + dx * t, z: eye.z + dz * t };
}

export function viewFootprint(fit, dolly = 1, ground = 0) {
  const eye = dollyEye(fit, dolly);
  const frame = basis(eye, fit.look);
  const rect = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const { x, z } = groundPoint(fit, eye, frame, sx, sy, ground);
    if (x < rect.minX) rect.minX = x;
    if (x > rect.maxX) rect.maxX = x;
    if (z < rect.minZ) rect.minZ = z;
    if (z > rect.maxZ) rect.maxZ = z;
  }
  return rect;
}

export function playFootprint(fit, dolly = 1, ground = 0) {
  const followDolly = dolly / C.viewScale;
  if (!fit.play) return viewFootprint(fit, followDolly, ground);
  const eye = dollyEye(fit, followDolly);
  const frame = basis(eye, fit.look);
  const topRow = 1 - 2 * fit.play.top;
  const bottomRow = -1 + 2 * fit.play.bottom;
  const left = groundPoint(fit, eye, frame, -1, bottomRow, ground);
  const right = groundPoint(fit, eye, frame, 1, bottomRow, ground);
  const top = groundPoint(fit, eye, frame, 0, topRow, ground);
  return {
    minX: Math.min(left.x, right.x),
    maxX: Math.max(left.x, right.x),
    minZ: Math.min(top.z, left.z),
    maxZ: Math.max(top.z, left.z),
  };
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
  let bounds = playFootprint(view, dollyAt(progress));
  const focus = clampFocus({ x: start.x, y: start.y }, bounds, limits);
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
      bounds = playFootprint(view, dollyAt(progress));
      Object.assign(focus, clampFocus(focus, bounds, limits));
      return pose();
    },
    pin(point) {
      pinned = point ? { x: point.x, y: point.y } : null;
    },
    snap(subject) {
      const goal = pinned ?? followTarget(subject);
      Object.assign(focus, clampFocus(goal, bounds, limits));
      velocity.x = 0;
      velocity.y = 0;
      return pose();
    },
    step(dt, subject, { zoom = false } = {}) {
      progress += (zoom ? dt : -dt) / C.dolly.time;
      progress = Math.min(1, Math.max(0, progress));
      footprint = viewFootprint(view, dollyAt(progress));
      bounds = playFootprint(view, dollyAt(progress));
      const goal = pinned ?? followTarget(subject);
      const [x, vx] = springStep(focus.x, velocity.x, goal.x, C.spring, dt);
      const [y, vy] = springStep(focus.y, velocity.y, goal.y, C.spring, dt);
      const clamped = clampFocus({ x, y }, bounds, limits);
      velocity.x = clamped.x === x ? vx : 0;
      velocity.y = clamped.y === y ? vy : 0;
      focus.x = clamped.x;
      focus.y = clamped.y;
      return pose();
    },
    pose,
  };
}

const FRAME = Object.freeze({ fov: 36, elevation: 68, margin: 2.5, height: 2, near: 0.1, far: 500, clearance: 4 });

function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function hullPoints(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper = [];
  for (const point of [...sorted].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop();
    upper.push(point);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

function rectSeparation(polygon, rect) {
  const axes = [{ x: 1, y: 0 }, { x: 0, y: 1 }];
  for (let index = 0; index < polygon.length; index += 1) {
    const next = polygon[(index + 1) % polygon.length];
    const edge = { x: next.x - polygon[index].x, y: next.y - polygon[index].y };
    const length = Math.hypot(edge.x, edge.y) || 1;
    axes.push({ x: -edge.y / length, y: edge.x / length });
  }
  let best = null;
  const rectCorners = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.w, y: rect.y },
    { x: rect.x, y: rect.y + rect.h },
    { x: rect.x + rect.w, y: rect.y + rect.h },
  ];
  for (const axis of axes) {
    let polyMin = Number.POSITIVE_INFINITY;
    let polyMax = Number.NEGATIVE_INFINITY;
    for (const point of polygon) {
      const along = point.x * axis.x + point.y * axis.y;
      if (along < polyMin) polyMin = along;
      if (along > polyMax) polyMax = along;
    }
    let rectMin = Number.POSITIVE_INFINITY;
    let rectMax = Number.NEGATIVE_INFINITY;
    for (const point of rectCorners) {
      const along = point.x * axis.x + point.y * axis.y;
      if (along < rectMin) rectMin = along;
      if (along > rectMax) rectMax = along;
    }
    const overlap = Math.min(polyMax, rectMax) - Math.max(polyMin, rectMin);
    if (overlap <= 0) return null;
    const sign = polyMin + polyMax > rectMin + rectMax ? 1 : -1;
    if (!best || overlap < best.depth) {
      best = { depth: overlap, x: axis.x * sign, y: axis.y * sign };
    }
  }
  return best;
}

function frameCorners(frame, height) {
  const corners = [];
  for (const y of [0, height]) {
    for (const [x, z] of [
      [frame.x, frame.y],
      [frame.x + frame.w, frame.y],
      [frame.x, frame.y + frame.h],
      [frame.x + frame.w, frame.y + frame.h],
    ]) {
      corners.push({ x, y, z });
    }
  }
  return corners;
}

function frameView(plan, aspect, options = {}) {
  const fov = options.fov ?? FRAME.fov;
  const elevation = ((options.elevation ?? FRAME.elevation) * Math.PI) / 180;
  const margin = options.margin ?? FRAME.margin;
  const height = options.height ?? FRAME.height;
  const near = options.near ?? FRAME.near;
  const far = options.far ?? FRAME.far;
  if (!Number.isFinite(aspect) || aspect <= 0) {
    throw new Error(`frameView needs a positive aspect, got ${aspect}`);
  }
  const bounds = plan.bounds;
  const frame = {
    x: bounds.x - margin,
    y: bounds.y - margin,
    w: bounds.w + margin * 2,
    h: bounds.h + margin * 2,
  };
  const target = { x: bounds.x + bounds.w / 2, y: 0, z: bounds.y + bounds.h / 2 };
  const direction = { x: 0, y: Math.sin(elevation), z: Math.cos(elevation) };
  const forward = { x: -direction.x, y: -direction.y, z: -direction.z };
  const right = { x: 1, y: 0, z: 0 };
  const up = {
    x: right.y * forward.z - right.z * forward.y,
    y: right.z * forward.x - right.x * forward.z,
    z: right.x * forward.y - right.y * forward.x,
  };
  const corners = frameCorners(frame, height);
  const tanY = Math.tan((fov * Math.PI) / 360);
  const tanX = tanY * aspect;
  const viewport = options.viewport;
  const obstacles = viewport && options.obstacles ? options.obstacles : null;
  if (!obstacles) {
    const view = (distance) => {
      const position = {
        x: target.x + direction.x * distance,
        y: target.y + direction.y * distance,
        z: target.z + direction.z * distance,
      };
      let worst = 0;
      for (const corner of corners) {
        const rel = { x: corner.x - position.x, y: corner.y - position.y, z: corner.z - position.z };
        const depth = dot(rel, forward);
        if (depth <= near) return Number.POSITIVE_INFINITY;
        const ndcX = dot(rel, right) / (depth * tanX);
        const ndcY = dot(rel, up) / (depth * tanY);
        worst = Math.max(worst, Math.abs(ndcX), Math.abs(ndcY));
      }
      return worst;
    };
    let low = 0.001;
    let high = far;
    for (let index = 0; index < 60; index += 1) {
      const middle = (low + high) / 2;
      if (view(middle) > 0.98) low = middle;
      else high = middle;
    }
    const distance = high;
    const position = {
      x: target.x + direction.x * distance,
      y: target.y + direction.y * distance,
      z: target.z + direction.z * distance,
    };
    const projected = corners.map((corner) => {
      const rel = { x: corner.x - position.x, y: corner.y - position.y, z: corner.z - position.z };
      const depth = dot(rel, forward);
      return {
        x: dot(rel, right) / (depth * tanX),
        y: dot(rel, up) / (depth * tanY),
        depth,
      };
    });
    const coverage = projected.reduce(
      (worst, point) => Math.max(worst, Math.abs(point.x), Math.abs(point.y)),
      0,
    );
    return {
      fov,
      aspect,
      near,
      far,
      elevation: (elevation * 180) / Math.PI,
      margin,
      distance,
      target,
      position,
      shift: { x: 0, y: 0 },
      frame,
      corners,
      projected,
      coverage,
      tanY,
      tanX,
    };
  }
  const viewportWidth = viewport.width;
  const viewportHeight = viewport.height;
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0 || !Number.isFinite(viewportHeight) || viewportHeight <= 0) {
    throw new Error(`frameView needs a positive viewport, got ${viewportWidth}x${viewportHeight}`);
  }
  const clearance = options.clearance ?? FRAME.clearance;
  const insets = options.insets ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const shake = options.shake ?? { x: 0, y: 0, z: 0 };
  let margins = { x: clearance, y: clearance };
  const makeConstraints = () => ({
    canvas: {
      x: Math.max(margins.x, insets.left ?? 0),
      y: Math.max(margins.y, insets.top ?? 0),
      w: viewportWidth - Math.max(margins.x, insets.left ?? 0) - Math.max(margins.x, insets.right ?? 0),
      h: viewportHeight - Math.max(margins.y, insets.top ?? 0) - Math.max(margins.y, insets.bottom ?? 0),
    },
    inflated: obstacles.map((rect) => ({
      x: rect.x - margins.x,
      y: rect.y - margins.y,
      w: rect.w + margins.x * 2,
      h: rect.h + margins.y * 2,
    })),
  });
  let { canvas, inflated } = makeConstraints();
  const projectCss = (distance, shiftX, shiftY) => {
    const position = {
      x: target.x + direction.x * distance + shiftX * right.x + shiftY * up.x,
      y: target.y + direction.y * distance + shiftX * right.y + shiftY * up.y,
      z: target.z + direction.z * distance + shiftX * right.z + shiftY * up.z,
    };
    return {
      position,
      points: corners.map((corner) => {
        const rel = { x: corner.x - position.x, y: corner.y - position.y, z: corner.z - position.z };
        const depth = dot(rel, forward);
        const ndcX = dot(rel, right) / (depth * tanX);
        const ndcY = dot(rel, up) / (depth * tanY);
        return { x: ((ndcX + 1) * viewportWidth) / 2, y: ((1 - ndcY) * viewportHeight) / 2, depth };
      }),
    };
  };
  const displacement = (distance, shiftX, shiftY) => {
    const { points } = projectCss(distance, shiftX, shiftY);
    const polygon = hullPoints(points);
    let moveX = 0;
    let moveY = 0;
    let blocked = false;
    for (const point of points) {
      if (point.depth <= near) blocked = true;
    }
    for (const rect of inflated) {
      const separation = rectSeparation(polygon, rect);
      if (separation) {
        blocked = true;
        moveX += separation.x * separation.depth;
        moveY += separation.y * separation.depth;
      }
    }
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const point of polygon) {
      if (point.x < minX) minX = point.x;
      if (point.x > maxX) maxX = point.x;
      if (point.y < minY) minY = point.y;
      if (point.y > maxY) maxY = point.y;
    }
    if (minX < canvas.x) { moveX += canvas.x - minX; blocked = true; }
    if (maxX > canvas.x + canvas.w) { moveX -= maxX - (canvas.x + canvas.w); blocked = true; }
    if (minY < canvas.y) { moveY += canvas.y - minY; blocked = true; }
    if (maxY > canvas.y + canvas.h) { moveY -= maxY - (canvas.y + canvas.h); blocked = true; }
    return { moveX, moveY, blocked, polygon };
  };
  let shiftX = 0;
  let shiftY = 0;
  const settle = (distance, iterations = 40) => {
    shiftX = 0;
    shiftY = 0;
    for (let index = 0; index < iterations; index += 1) {
      const step = displacement(distance, shiftX, shiftY);
      if (!step.blocked) return step.polygon;
      shiftX -= (step.moveX * 2 * distance * tanX) / viewportWidth;
      shiftY += (step.moveY * 2 * distance * tanY) / viewportHeight;
    }
    return null;
  };
  let distance = far;
  let polygon = null;
  for (let pass = 0; pass < 3; pass += 1) {
    ({ canvas, inflated } = makeConstraints());
    let low = near + 0.001;
    let high = far;
    let bestPolygon = null;
    for (let index = 0; index < 48; index += 1) {
      const middle = (low + high) / 2;
      const found = settle(middle);
      if (found) {
        high = middle;
        bestPolygon = found;
      } else {
        low = middle;
      }
    }
    distance = high;
    const settled = settle(distance, 80) ?? bestPolygon;
    const probe = projectCss(distance, shiftX, shiftY);
    polygon = settled ?? hullPoints(probe.points);
    const minDepth = Math.max(
      near + 0.001,
      Math.min(...probe.points.map((point) => point.depth)),
    );
    const next = {
      x: clearance + (Math.abs(shake.x) * viewportWidth) / (2 * minDepth * tanX),
      y: clearance
        + ((Math.abs(shake.y) + Math.abs(shake.z * up.z)) * viewportHeight) / (2 * minDepth * tanY),
    };
    if (next.x <= margins.x && next.y <= margins.y) break;
    margins = { x: Math.max(next.x, margins.x), y: Math.max(next.y, margins.y) };
  }
  const { position, points } = projectCss(distance, shiftX, shiftY);
  const projected = points.map((point) => ({
    x: (point.x * 2) / viewportWidth - 1,
    y: 1 - (point.y * 2) / viewportHeight,
    depth: point.depth,
  }));
  const coverage = projected.reduce(
    (worst, point) => Math.max(worst, Math.abs(point.x), Math.abs(point.y)),
    0,
  );
  const shiftedTarget = {
    x: target.x + shiftX * right.x + shiftY * up.x,
    y: target.y + shiftX * right.y + shiftY * up.y,
    z: target.z + shiftX * right.z + shiftY * up.z,
  };
  return {
    fov,
    aspect,
    near,
    far,
    elevation: (elevation * 180) / Math.PI,
    margin,
    clearance,
    distance,
    target: shiftedTarget,
    position,
    shift: { x: shiftX, y: shiftY },
    frame,
    corners,
    projected,
    coverage,
    tanY,
    tanX,
    viewport: { width: viewportWidth, height: viewportHeight },
    obstacles: obstacles.map((rect) => ({ ...rect })),
    canvas,
    margins: { ...margins },
    polygon,
  };
}

export function fogScaleForView(plan, distance) {
  const reference = frameView(plan, 16 / 9).distance;
  return distance > reference ? reference / distance : 1;
}

export { frameView };
