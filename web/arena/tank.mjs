import { Group, Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { createBuilder, toGeometry } from "./mesh-builder.mjs";

export const STAND_IN = Object.freeze({
  hull: Object.freeze({ length: 2.2, height: 0.62, width: 1.3, lift: 0.26 }),
  track: Object.freeze({ length: 2.3, height: 0.52, width: 0.34, offset: 0.66 }),
  turret: Object.freeze({ length: 1.15, height: 0.42, width: 0.95, barrel: 1.35, bore: 0.16, back: 0.15 }),
  colors: Object.freeze({
    player: Object.freeze([0.36, 0.5, 0.3]),
    enemy: Object.freeze([0.55, 0.36, 0.28]),
    track: Object.freeze([0.16, 0.16, 0.17]),
    turret: Object.freeze({ player: Object.freeze([0.44, 0.58, 0.36]), enemy: Object.freeze([0.64, 0.44, 0.32]) }),
  }),
});

const geometries = new Map();
const materials = new Map();

function cached(map, key, make) {
  if (!map.has(key)) map.set(key, make());
  return map.get(key);
}

function hullGeometry(faction) {
  return cached(geometries, `hull:${faction}`, () => {
    const g = createBuilder();
    const h = STAND_IN.hull;
    g.box(0, h.lift, 0, h.length, h.height, h.width, 0, STAND_IN.colors[faction]);
    g.box(h.length * 0.38, h.lift + h.height, 0, h.length * 0.18, 0.08, h.width * 0.8, 0, STAND_IN.colors.turret[faction]);
    return toGeometry(g);
  });
}

function trackGeometry() {
  return cached(geometries, "track", () => {
    const g = createBuilder();
    const t = STAND_IN.track;
    g.box(0, 0, 0, t.length, t.height, t.width, 0, STAND_IN.colors.track);
    return toGeometry(g);
  });
}

function turretGeometry(faction) {
  return cached(geometries, `turret:${faction}`, () => {
    const g = createBuilder();
    const t = STAND_IN.turret;
    const color = STAND_IN.colors.turret[faction];
    g.box(-t.back, 0, 0, t.length, t.height, t.width, 0, color);
    g.box(t.length / 2 - t.back + t.barrel / 2, t.height * 0.45, 0, t.barrel, t.bore, t.bore, 0, color);
    return toGeometry(g);
  });
}

function material(key) {
  return cached(materials, key, () => new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.7, metalness: 0.15 }));
}

export function headingYaw(x, y) {
  return Math.atan2(-y, x);
}

export function createStandInTank({ id, faction = "player" }) {
  const root = new Group();
  root.name = `arena:tank:${id}`;
  const hull = new Mesh(hullGeometry(faction), material("tank"));
  const left = new Mesh(trackGeometry(), material("tank"));
  const right = new Mesh(trackGeometry(), material("tank"));
  const turret = new Mesh(turretGeometry(faction), material("tank"));
  hull.name = `arena:tank:${id}:hull`;
  left.name = `arena:tank:${id}:track-left`;
  right.name = `arena:tank:${id}:track-right`;
  turret.name = `arena:tank:${id}:turret`;
  left.position.set(0, 0, -STAND_IN.track.offset);
  right.position.set(0, 0, STAND_IN.track.offset);
  turret.position.set(0, STAND_IN.hull.lift + STAND_IN.hull.height, 0);
  for (const mesh of [hull, left, right, turret]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  const meshes = [hull, left, right, turret];
  return {
    id,
    root,
    meshes,
    pose(p) {
      const hullYaw = headingYaw(p.fx, p.fy);
      root.position.set(p.x, p.h, p.y);
      root.rotation.y = hullYaw;
      turret.rotation.y = headingYaw(p.tx, p.ty) - hullYaw;
    },
  };
}
