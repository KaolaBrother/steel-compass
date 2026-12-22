import { Group, Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { SUPPORT } from "../../slice/tuning.mjs";
import { enter } from "../fx-park.mjs";
import { hash } from "./explosions.mjs";
import { circleRing, createBuilder, toGeometry } from "./mesh-builder.mjs";
import { PAINTS } from "./paints.mjs";

const { hull: GOLD, accent: TEAL } = PAINTS[0];
const PAD = Object.freeze([0.3, 0.3, 0.28]);
const STEEL = Object.freeze([0.17, 0.19, 0.22]);
const DARK = Object.freeze([0.05, 0.05, 0.06]);
const WHITE = Object.freeze([0.86, 0.86, 0.82]);
const RED = Object.freeze([0.82, 0.12, 0.07]);
const AMBER = Object.freeze([0.95, 0.62, 0.08]);

export const TOWER_VIEW = Object.freeze({
  hinge: 1.12,
  lid: 4.42,
  swing: 1.95,
  open: 0.16,
  close: 0.7,
  hold: 0.9,
  flash: Object.freeze({ life: 0.26, size: Object.freeze([0.5, 1.5]), color: 0xfff0c0, emissive: 0xffa53a, heat: Object.freeze([4.6, 0.3]) }),
  exhaust: Object.freeze({ count: Object.freeze({ high: 4, low: 2 }), life: 1.1, size: Object.freeze([0.5, 1.7]), speed: 3.4, lift: 2.4, color0: 0xffb45a, color1: 0xc4bcae }),
  light: Object.freeze({ color: Object.freeze([1, 0.66, 0.3]), intensity: 30, range: 10, duration: 0.4, priority: 4, gap: 0.5 }),
});

export function towerGeometry() {
  const b = createBuilder();
  b.prism(circleRing(0, 0, 1.75, 8), 0, 0.14, PAD);
  for (let k = 0; k < 8; k += 2) {
    const a = ((k + 0.5) * Math.PI) / 4;
    b.box(Math.cos(a) * 1.42, 0.14, Math.sin(a) * 1.42, 0.62, 0.03, 0.22, -a, AMBER);
  }
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.box(x * 0.95, 0.1, z * 0.95, 0.26, 2.6, 0.26, 0, STEEL);
  for (const y of [0.85, 1.75]) {
    for (const s of [-1, 1]) {
      b.box(0, y, s * 0.95, 1.7, 0.13, 0.13, 0, STEEL);
      b.box(s * 0.95, y, 0, 0.13, 0.13, 1.7, 0, STEEL);
    }
  }
  b.box(0, 0.14, 0, 0.7, 2.5, 0.7, 0, DARK);
  b.box(0, 2.6, 0, 2.7, 0.24, 2.7, 0, STEEL);
  b.box(0, 2.84, 0, 2.1, 1.2, 2.1, 0, GOLD);
  b.box(0, 3.26, 0, 2.2, 0.3, 2.2, 0, TEAL);
  for (const s of [-1, 1]) {
    b.box(0, 4.04, s * 1, 2.2, 0.36, 0.2, 0, GOLD);
    b.box(s * 1, 4.04, 0, 0.2, 0.36, 1.8, 0, GOLD);
  }
  b.box(0, 4.04, 0, 1.8, 0.02, 1.8, 0, DARK);
  for (const x of [-0.45, 0.45]) {
    for (const z of [-0.45, 0.45]) {
      b.prism(circleRing(x, z, 0.24, 10), 4.06, 4.18, RED);
      const ring = circleRing(x, z, 0.24, 10);
      ring.forEach(([ax, az], i) => {
        const [bx, bz] = ring[(i + 1) % ring.length];
        b.tri([ax, 4.18, az], [bx, 4.18, bz], [x, 4.4, z], WHITE, [ax + bx - 2 * x, 0.4, az + bz - 2 * z]);
      });
    }
  }
  b.box(1.2, 2.84, 1.2, 0.12, 3.1, 0.12, 0, STEEL);
  b.box(1.2, 5.94, 1.2, 0.26, 0.26, 0.26, 0, RED);
  for (const side of [1, -1]) b.tri([1.2, 5.85, 1.2], [1.2, 5.15, 1.2], [2.35, 5.5, 1.2], TEAL, [0, 0, side]);
  return toGeometry(b);
}

export function hatchGeometry() {
  const b = createBuilder();
  b.box(0.55, 0, 0, 1.08, 0.12, 2.24, 0, GOLD);
  b.box(0.55, 0.12, 0, 0.92, 0.02, 2.02, 0, TEAL);
  for (const s of [-1, 1]) b.box(0.62, 0.14, s * 0.32, 0.92, 0.02, 0.2, s * 0.7, WHITE);
  return toGeometry(b);
}

export function createTowerView(scene, { spot, explosions, lightPool = null }) {
  const material = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.2 });
  const root = new Group();
  root.name = "arena:launch-tower";
  root.position.set(spot.x, spot.h, spot.y);
  const body = new Mesh(towerGeometry(), material);
  body.name = "arena:launch-tower:body";
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);
  const hatch = hatchGeometry();
  const doors = [0, Math.PI].map((yaw, i) => {
    const side = new Group();
    side.rotation.y = yaw;
    const door = new Mesh(hatch, material);
    door.name = `arena:launch-tower:hatch:${i}`;
    door.castShadow = false;
    door.receiveShadow = true;
    door.position.set(-TOWER_VIEW.hinge, TOWER_VIEW.lid, 0);
    side.add(door);
    root.add(side);
    return door;
  });
  enter(scene, root);
  let gape = 0;
  let hold = 0;
  let glow = 0;
  let shots = 0;

  function swing(next) {
    if (next === gape) return;
    gape = next;
    for (const door of doors) door.rotation.z = TOWER_VIEW.swing * gape;
  }

  function fire(event) {
    shots += 1;
    const { flash, exhaust, light } = TOWER_VIEW;
    explosions.spawn("flash", { x: spot.x, y: event.altitude, z: spot.y, life: flash.life, s0: flash.size[0], s1: flash.size[1], color0: flash.color, emissive: flash.emissive, e0: flash.heat[0], e1: flash.heat[1], opacity: 0.85, fadeAt: 0.25 });
    const n = exhaust.count[explosions.tier()];
    for (let i = 0; i < n; i += 1) {
      const angle = ((i + hash(shots, i) * 0.7) / n) * Math.PI * 2;
      explosions.spawn("puff", {
        x: spot.x + Math.cos(angle) * 1.2,
        y: spot.h + exhaust.lift,
        z: spot.y + Math.sin(angle) * 1.2,
        vx: Math.cos(angle) * exhaust.speed,
        vy: -1.1,
        vz: Math.sin(angle) * exhaust.speed,
        floor: spot.h + 0.4,
        life: exhaust.life,
        s0: exhaust.size[0],
        s1: exhaust.size[1],
        color0: exhaust.color0,
        color1: exhaust.color1,
        emissive: 0xff7a18,
        heat: 0.2,
        e0: 1.8,
        e1: 0,
        opacity: 0.7,
        fadeAt: 0.35,
      });
    }
    if (glow > 0 || !lightPool) return;
    glow = light.gap;
    lightPool.pulse({ x: spot.x, y: event.altitude + 0.6, z: spot.y, color: light.color, intensity: light.intensity, range: light.range, duration: light.duration, priority: light.priority });
  }

  return {
    root,
    frame({ dt = 0, events = [] }) {
      for (const event of events) {
        if (event.type === "missile-strike-started" || event.type === "tower-watch-fired") hold = SUPPORT.lead + TOWER_VIEW.hold;
        else if (event.type === "missile-launched" && event.tower === true) {
          hold = Math.max(hold, TOWER_VIEW.hold);
          fire(event);
        }
      }
      glow = Math.max(0, glow - dt);
      swing(hold > 0 ? Math.min(1, gape + dt / TOWER_VIEW.open) : Math.max(0, gape - dt / TOWER_VIEW.close));
      hold = Math.max(0, hold - dt);
    },
    clear() {
      hold = 0;
      glow = 0;
      swing(0);
    },
    snapshot() {
      return { at: [spot.x, spot.y], open: gape, shots };
    },
  };
}
