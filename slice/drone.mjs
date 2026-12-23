import { droneWeapon } from "./arsenal.mjs";
import { applyDamage, fireShell } from "./ballistics.mjs";
import { candidatesFor, intercept, selectTarget } from "./fire-control.mjs";
import { launchHomingMissile } from "./missiles.mjs";
import { lineOfFire, lineOfSight } from "./nav.mjs";
import { DRONE, SHELL, SIM } from "./tuning.mjs";

const BASE = droneWeapon();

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

function fireLaser(tank, from, target, weapon, events, at) {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const l = Math.sqrt(dx * dx + dy * dy) || 1;
  events.push({ type: "shot-fired", at, shell: null, x: from.x, y: from.y, heading: { x: dx / l, y: dy / l }, source: tank.faction, owner: tank.id, kind: "drone", beam: true, laser: true, end: { x: target.x, y: target.y }, target: target.id });
  return { target, damage: weapon.damage, info: { at, x: target.x, y: target.y, cause: "laser", zone: null, shell: null, source: tank.faction, owner: tank.id, ...(tank.mods?.ignite ? { ignite: true } : {}) } };
}

export function strikeLasers(hits, events) {
  for (const hit of hits) if (hit.target.sp > 0) applyDamage(hit.target, hit.damage, events, hit.info);
}

function launchMicro(missiles, tank, from, target, weapon, events, at) {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const base = Math.atan2(dy, dx);
  const h = tank.h ?? 0;
  for (let k = 0; k < weapon.volley; k += 1) {
    const a = base + (k - (weapon.volley - 1) / 2) * weapon.spread;
    const missile = launchHomingMissile(missiles, {
      position: { x: from.x, y: from.y, altitude: h + DRONE.altitude },
      heading: { x: Math.cos(a), y: Math.sin(a), altitude: 0.5 },
      target,
      damage: weapon.damage,
      source: tank,
      speed: weapon.missileSpeed,
      turnRate: weapon.turn,
      lifetime: weapon.lifetime,
      explosionRadius: weapon.blast,
      initialHeight: h + weapon.loft.apex,
      loft: weapon.loft,
    });
    missile.kind = "drone";
    if (tank.mods?.ignite) missile.ignite = true;
    events.push({ type: "missile-launched", at, id: missile.id, x: missile.x, y: missile.y, altitude: missile.altitude, damage: missile.damage, target: target.id, targetPresent: true, source: tank.faction, owner: tank.id, kind: "drone" });
  }
}

export function stepDrones(drones, tank, shells, view, events) {
  const weapon = view.weapon ?? BASE;
  const lofted = weapon.variant === "micro";
  const overLow = (a, b) => view.visible(a, b) || (view.planner && lineOfSight(view.planner, a.x, a.y, a.tier + 1, b.x, b.y, b.tier + 1));
  const candidates = candidatesFor(tank, view.tanks ?? [], lofted && view.visible ? overLow : view.visible, weapon.range);
  const open = (x, y, t) => t.air > 0 || !view.planner || clearShot(view.planner, x, y, tank.tier, t.x, t.y, t.tier);
  const lasers = [];
  for (const drone of drones) {
    drone.reload = drone.reload > SIM.dt ? drone.reload - SIM.dt : 0;
    const pose = dronePose(drone, tank, view.at);
    const from = open(tank.x, tank.y, { x: pose.x, y: pose.y, tier: tank.tier }) ? pose : tank;
    const within = lofted ? candidates : candidates.filter((t) => open(from.x, from.y, t));
    const flyers = within.filter((t) => t.flies === true);
    const target = selectTarget(drone, tank, flyers.length > 0 ? flyers : within);
    if (target === null || drone.reload > 0) continue;
    if (weapon.variant === "laser") {
      drone.reload = weapon.reload * (tank.mods?.reload ?? 1);
      lasers.push(fireLaser(tank, from, target, weapon, events, view.at));
      continue;
    }
    if (lofted) {
      drone.reload = weapon.reload * (tank.mods?.reload ?? 1);
      launchMicro(view.missiles, tank, from, target, weapon, events, view.at);
      continue;
    }
    if (!intercept(aim, from.x, from.y, target.x, target.y, target.vx ?? 0, target.vy ?? 0, weapon.speed)) continue;
    drone.reload = weapon.reload * (tank.mods?.reload ?? 1);
    fireShell(shells, tank, events, { at: view.at, x: from.x, y: from.y, dx: aim.x, dy: aim.y, speed: weapon.speed, damage: weapon.damage, kind: "drone", high: target.air > 0 });
  }
  return lasers;
}
