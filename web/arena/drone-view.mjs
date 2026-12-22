import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { dronePose } from "../../slice/drone.mjs";
import { enter, leave, stow } from "../fx-park.mjs";
import { circleRing, createBuilder, toGeometry } from "./mesh-builder.mjs";

export const DRONE_VIEW = Object.freeze({
  hover: 1.7,
  bob: 0.08,
  bobRate: 3.1,
  rotorRate: 40,
  tilt: 0.18,
  body: Object.freeze([0.24, 0.27, 0.22]),
  arm: Object.freeze([0.12, 0.12, 0.13]),
  rotor: Object.freeze([0.78, 0.8, 0.82]),
  stripe: Object.freeze([1, 0.78, 0.24]),
});

const ARMS = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
const REACH = 0.42;

export function droneGeometry() {
  const b = createBuilder();
  b.box(0, -0.06, 0, 0.42, 0.16, 0.5, 0, DRONE_VIEW.body);
  b.box(0, 0.1, 0.06, 0.2, 0.06, 0.24, 0, DRONE_VIEW.stripe);
  b.box(0, -0.12, -0.24, 0.12, 0.1, 0.1, 0, DRONE_VIEW.arm);
  for (const a of ARMS) {
    b.box((Math.cos(a) * REACH) / 2, 0, (Math.sin(a) * REACH) / 2, REACH, 0.05, 0.06, -a, DRONE_VIEW.arm);
    b.prism(circleRing(Math.cos(a) * REACH, Math.sin(a) * REACH, 0.2, 12), 0.04, 0.07, DRONE_VIEW.rotor);
  }
  return toGeometry(b);
}

export function createDroneView(scene, { height = () => 0 } = {}) {
  const geometry = droneGeometry();
  const material = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.55, metalness: 0.3, emissive: 0x2a1c00, emissiveIntensity: 0.6 });
  const meshes = [];

  function mesh(index) {
    while (meshes.length <= index) {
      const m = new Mesh(geometry, material);
      m.name = `drone:${meshes.length}`;
      m.castShadow = false;
      m.receiveShadow = false;
      meshes.push(m);
    }
    return meshes[index];
  }

  function park(from = 0) {
    for (let k = from; k < meshes.length; k += 1) leave(meshes[k]);
  }

  function prepare(count) {
    for (let k = 0; k < count; k += 1) stow(scene, mesh(k));
  }

  function frame({ drones, player, time, targets = [] }) {
    if (!player || !drones) return park();
    drones.forEach((drone, index) => {
      const m = mesh(index);
      enter(scene, m);
      const pose = dronePose(drone, player, time);
      const ground = Number.isFinite(player.h) ? player.h : height(pose.x, pose.y);
      const y = ground + DRONE_VIEW.hover + Math.sin(time * DRONE_VIEW.bobRate + index * 2.1) * DRONE_VIEW.bob;
      const target = drone.target === null ? null : targets.find((t) => t.id === drone.target) ?? null;
      const fx = target ? target.x - pose.x : -Math.sin(pose.heading);
      const fy = target ? target.y - pose.y : Math.cos(pose.heading);
      m.position.set(pose.x, y, pose.y);
      m.rotation.set(DRONE_VIEW.tilt, Math.atan2(-fx, -fy), 0, "YXZ");
    });
    park(drones.length);
  }

  function dispose() {
    park();
    geometry.dispose?.();
    material.dispose?.();
  }

  return { prepare, frame, park, dispose, meshes };
}
