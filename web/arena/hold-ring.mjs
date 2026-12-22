import { Mesh, MeshBasicMaterial } from "@vrpai/sdk";
import { flatRingGeometry } from "../fx-cards.mjs";
import { enter, leave, stow } from "../fx-park.mjs";

export const HOLD_RING = Object.freeze({ lift: 0.1, band: 0.3, segments: 48, ready: 0xffda45, busy: 0xff6a4a, opacity: 0.85, fill: 0.34, least: 0.01 });

export function liveZone(objective, zones) {
  if (objective?.kind !== "hold" || !zones) return null;
  const k = zones.findIndex((z) => z.state === "active" || z.state === "contested");
  const spot = objective.zones?.[k] ?? null;
  return spot === null ? null : { x: spot.at[0], y: spot.at[1], radius: spot.radius, fill: zones[k].fill, contested: zones[k].state === "contested" };
}

export function hasHoldRing(stage) {
  return stage.phases.some((phase) => phase.objective?.kind === "hold");
}

export function createHoldRing(scene, { height = () => 0, F = HOLD_RING } = {}) {
  const flat = (color, opacity) => new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const tints = { ready: flat(F.ready, F.opacity), busy: flat(F.busy, F.opacity) };
  const make = (role, geometry, material) => {
    const mesh = new Mesh(geometry, material);
    mesh.name = `arena:hold:${role}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    return mesh;
  };
  const ring = make("ring", flatRingGeometry(1, 1 - F.band / 4, F.segments), tints.ready);
  const fill = make("fill", flatRingGeometry(1, 0.02, F.segments), flat(F.ready, F.fill));

  function show(mesh, on, zone, lift, radius) {
    if (!on) {
      leave(mesh);
      return;
    }
    enter(scene, mesh);
    mesh.position.set(zone.x, height(zone.x, zone.y) + lift, zone.y);
    mesh.scale.set(radius, 1, radius);
  }

  return {
    prepare() {
      stow(scene, ring);
      stow(scene, fill);
    },
    frame(objective, zones) {
      const zone = liveZone(objective, zones);
      show(ring, zone !== null, zone, F.lift, zone?.radius);
      show(fill, zone !== null && zone.fill > F.least, zone, F.lift - 0.02, zone === null ? 0 : (zone.radius - F.band) * Math.sqrt(zone.fill));
      if (zone !== null) ring.material = zone.contested ? tints.busy : tints.ready;
      return zone;
    },
    clear() {
      leave(ring);
      leave(fill);
    },
    meshes: [ring, fill],
  };
}
