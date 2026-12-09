import { ARENA_VIEW } from "../../slice/tuning.mjs";

const EPSILON = 1e-9;

export function createFixedLoop({ dt, step, capture, maxSteps = ARENA_VIEW.loop.maxSteps }) {
  if (!(dt > 0)) throw new Error(`the fixed loop needs a positive dt, got ${dt}`);
  let accumulator = 0;
  let steps = 0;
  let dropped = 0;
  let previous = capture();
  let current = previous;
  return {
    get steps() {
      return steps;
    },
    get time() {
      return steps * dt;
    },
    get dropped() {
      return dropped;
    },
    get previous() {
      return previous;
    },
    get current() {
      return current;
    },
    frame(seconds) {
      if (seconds > 0) accumulator += seconds;
      let ran = 0;
      while (accumulator + EPSILON >= dt && ran < maxSteps) {
        step(dt);
        previous = current;
        current = capture();
        accumulator -= dt;
        ran += 1;
        steps += 1;
      }
      if (accumulator + EPSILON >= dt) {
        const behind = Math.floor((accumulator + EPSILON) / dt);
        dropped += behind;
        accumulator -= behind * dt;
      }
      if (accumulator < 0) accumulator = 0;
      return { steps: ran, alpha: Math.min(1, accumulator / dt), previous, current };
    },
  };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function nlerp(ax, ay, bx, by, t) {
  const x = lerp(ax, bx, t);
  const y = lerp(ay, by, t);
  const l = Math.sqrt(x * x + y * y);
  if (l < 1e-9) return [bx, by];
  return [x / l, y / l];
}

export function blendPose(a, b, t) {
  const [fx, fy] = nlerp(a.fx, a.fy, b.fx, b.fy, t);
  const [tx, ty] = nlerp(a.tx, a.ty, b.tx, b.ty, t);
  return {
    id: b.id,
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    h: lerp(a.h, b.h, t),
    vx: lerp(a.vx, b.vx, t),
    vy: lerp(a.vy, b.vy, t),
    fx,
    fy,
    tx,
    ty,
  };
}
