import { fireShell } from "./ballistics.mjs";
import { candidatesFor, intercept, selectTarget } from "./fire-control.mjs";
import { lineOfFire } from "./nav.mjs";
import { DRONE, SHELL, SIM } from "./tuning.mjs";

const TAU = Math.PI * 2;
const aim = { x: 0, y: 0, t: 0, exact: false };

export function createDrones(count = DRONE.count) {
  return Array.from({ length: count }, (_, k) => ({ phase: (TAU * k) / count, target: null, reload: 0 }));
}

export function dronePose(drone, tank, time) {
  const a = drone.phase + DRONE.spin * time;
  return { x: tank.x + Math.cos(a) * DRONE.orbit, y: tank.y + Math.sin(a) * DRONE.orbit, heading: a };
}

function clearShot(planner, ax, ay, atier, bx, by, btier) {
  const dx = bx - ax;
  const dy = by - ay;
  const l = Math.sqrt(dx * dx + dy * dy);
  if (l === 0) return true;
  const nx = (-dy / l) * SHELL.radius;
  const ny = (dx / l) * SHELL.radius;
  return lineOfFire(planner, ax, ay, atier, bx, by, btier)
    && lineOfFire(planner, ax + nx, ay + ny, atier, bx + nx, by + ny, btier)
    && lineOfFire(planner, ax - nx, ay - ny, atier, bx - nx, by - ny, btier);
}

export function stepDrones(drones, tank, shells, view, events) {
  const candidates = candidatesFor(tank, view.tanks ?? [], view.visible, DRONE.range);
  const open = (x, y, t) => !view.planner || clearShot(view.planner, x, y, tank.tier, t.x, t.y, t.tier);
  for (const drone of drones) {
    drone.reload = drone.reload > SIM.dt ? drone.reload - SIM.dt : 0;
    const pose = dronePose(drone, tank, view.at);
    const from = open(tank.x, tank.y, { x: pose.x, y: pose.y, tier: tank.tier }) ? pose : tank;
    const target = selectTarget(drone, tank, candidates.filter((t) => open(from.x, from.y, t)));
    if (target === null || drone.reload > 0) continue;
    if (!intercept(aim, from.x, from.y, target.x, target.y, target.vx ?? 0, target.vy ?? 0, DRONE.speed)) continue;
    drone.reload = DRONE.reload * (tank.mods?.reload ?? 1);
    fireShell(shells, tank, events, { at: view.at, x: from.x, y: from.y, dx: aim.x, dy: aim.y, speed: DRONE.speed, damage: DRONE.damage, kind: "drone" });
  }
}
