import { createWorld, heightAt } from "../../slice/kinematics.mjs";

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function createRoute(waypoints, samplesPerSpan = 48) {
  const n = waypoints.length;
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = waypoints[(i - 1 + n) % n];
    const p1 = waypoints[i];
    const p2 = waypoints[(i + 1) % n];
    const p3 = waypoints[(i + 2) % n];
    for (let k = 0; k < samplesPerSpan; k += 1) points.push(catmull(p0, p1, p2, p3, k / samplesPerSpan));
  }
  const lengths = [0];
  for (let i = 1; i <= points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i % points.length];
    lengths.push(lengths[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = lengths[points.length];
  function at(distance) {
    const d = ((distance % total) + total) % total;
    let low = 0;
    let high = points.length;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (lengths[mid] <= d) low = mid;
      else high = mid;
    }
    const a = points[low];
    const b = points[(low + 1) % points.length];
    const span = lengths[low + 1] - lengths[low] || 1;
    const t = (d - lengths[low]) / span;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return { x: a[0] + dx * t, y: a[1] + dy * t, dx: dx / l, dy: dy / l };
  }
  return { points, total, at };
}

export function createPoseScript(arena, tanks) {
  const world = createWorld(arena);
  const routes = tanks.map((tank) => createRoute(tank.route));
  let steps = 0;
  let dt = 0;
  function poseOf(index) {
    const tank = tanks[index];
    const route = routes[index];
    const t = steps * dt;
    const travelled = tank.offset + tank.speed * t;
    const p = route.at(travelled);
    const ahead = route.at(travelled + 0.6);
    let fx = ahead.x - p.x;
    let fy = ahead.y - p.y;
    const fl = Math.hypot(fx, fy) || 1;
    fx /= fl;
    fy /= fl;
    const angle = tank.turretPhase + tank.turretRate * t;
    return {
      id: tank.id,
      x: p.x,
      y: p.y,
      h: heightAt(world, p.x, p.y),
      fx,
      fy,
      tx: Math.cos(angle),
      ty: Math.sin(angle),
      vx: fx * tank.speed,
      vy: fy * tank.speed,
    };
  }
  return {
    routes,
    get steps() {
      return steps;
    },
    step(seconds) {
      dt = seconds;
      steps += 1;
    },
    capture() {
      return tanks.map((_, index) => poseOf(index));
    },
  };
}
