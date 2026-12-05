import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from "@vrpai/sdk";
import { PICKUPS } from "../slice/encounters.mjs";
import { createPickupGlyph } from "./pickup-symbols.mjs";

export const TANK_CLASSIC_KINDS = Object.freeze(["basic", "fast", "power", "armor"]);
export const TANK_SPECIALIST_KINDS = Object.freeze(["mortar", "rail", "bulwark"]);
export const TANK_STAGE_BOSS_KINDS = Object.freeze(["guard", "marshal", "crown"]);
const STAGE_BOSS_KIND_SET = new Set(TANK_STAGE_BOSS_KINDS);

export function tankModelKindForEnemy(enemy) {
  if (enemy?.variant === "boss" && STAGE_BOSS_KIND_SET.has(enemy.encounter)) {
    return enemy.encounter;
  }
  return enemy?.variant ?? "basic";
}
export const TANK_FAMILY_KINDS = Object.freeze([
  ...TANK_CLASSIC_KINDS,
  ...TANK_SPECIALIST_KINDS,
  ...TANK_STAGE_BOSS_KINDS,
]);

export const TANK_KINDS = Object.freeze([
  "player",
  ...TANK_CLASSIC_KINDS,
  "boss",
  ...TANK_SPECIALIST_KINDS,
  ...TANK_STAGE_BOSS_KINDS,
]);

export const TANK_KIND_LABELS = Object.freeze({
  player: "PLAYER",
  basic: "BASIC",
  fast: "FAST",
  power: "POWER",
  armor: "ARMOR",
  boss: "BOSS",
  mortar: "MORTAR",
  rail: "RAIL",
  bulwark: "BULWARK",
  guard: "GUARD",
  marshal: "MARSHAL",
  crown: "CROWN",
});

const KIND_RGB = {
  player: [0.0, 0.7, 0.0],
  basic: [0.7, 0.7, 0.7],
  fast: [0.0, 0.7, 0.7],
  power: [0.7, 0.0, 0.0],
  armor: [0.7, 0.7, 0.0],
  boss: [0.7, 0.0, 0.7],
  mortar: [0.85, 0.45, 0.1],
  rail: [0.22, 0.48, 0.88],
  bulwark: [0.62, 0.42, 0.2],
  guard: [0.3, 0.55, 0.62],
  marshal: [0.52, 0.28, 0.82],
  crown: [0.82, 0.22, 0.34],
};

const TRACK_RGB = [0.2, 0.2, 0.2];
const DAMAGE_RGB = [0.8, 0.2, 0.2];
const FROST_RGB = [0.55, 0.9, 1.0];
const FROST_BLEND = 0.28;
const FROST_EMISSIVE = 0x2a7fa0;
const FROST_EMISSIVE_INTENSITY = 0.45;
const BOSS_FROST_EMISSIVE_INTENSITY = 0.85;
const BOSS_HUE_INTERVAL = 0.05;
const BOSS_HUE_STEP = 0.01;
const BOSS_HUE_SATURATION = 0.8;
const BOSS_HUE_VALUE = 0.8;
const BOSS_DAMAGE_DARKEN = 0.55;
const TRACK_SIDE_X = 0.8;
const TRACK_CENTER_Y = -0.3;
const TRACK_PAD_COUNT = 2;
const TRACK_LOOP_RADIUS = 0.24;
const TRACK_LOOP_HALF = 1.1;
const TRACK_LOOP_STRAIGHT = 2 * TRACK_LOOP_HALF;
const TRACK_LOOP_ARC = Math.PI * TRACK_LOOP_RADIUS;
const TRACK_LOOP_LENGTH = 2 * TRACK_LOOP_STRAIGHT + 2 * TRACK_LOOP_ARC;
const BARREL_POSITION_Z = -0.8;
const RAIL_BARREL_POSITION_Z = -0.95;
const MUZZLE_Z = 2.4;
const RECOIL_TIME = 0.18;
const RECOIL_DEPTH = 0.28;

const KIND_MODEL_PROFILES = {
  player: { chassis: [1, 1, 1], turret: [1, 1, 1] },
  basic: { chassis: [1, 1, 1], turret: [1, 1, 1] },
  fast: { chassis: [0.78, 0.72, 1], turret: [0.68, 0.75, 0.68] },
  power: { chassis: [0.98, 1.04, 0.96], turret: [1.26, 0.95, 1.12] },
  armor: { chassis: [0.96, 1.1, 0.98], turret: [1, 1, 1] },
  boss: { chassis: [1, 1.08, 1], turret: [1.1, 1, 1.1] },
  mortar: { chassis: [1, 0.94, 1.06], turret: [0.92, 0.82, 0.92] },
  rail: { chassis: [0.9, 0.96, 1.02], turret: [0.8, 0.9, 0.82] },
  bulwark: { chassis: [1.14, 1.1, 1.02], turret: [1.04, 1, 1.02] },
  guard: { chassis: [1.2, 1.04, 1], turret: [1.22, 0.95, 1.08] },
  marshal: { chassis: [1, 1.08, 1.02], turret: [0.92, 1, 0.92] },
  crown: { chassis: [1.06, 1, 1.06], turret: [0.62, 0.58, 0.62] },
};

function setSubtreeVisible(node, visible) {
  let changed = false;
  if (node._type !== "Group" && node.visible !== visible) {
    node.visible = visible;
    changed = true;
  }
  if (node.children) {
    for (const child of node.children) {
      if (setSubtreeVisible(child, visible)) changed = true;
    }
  }
  return changed;
}

function hexOf(rgb) {
  return (
    (Math.round(Math.max(0, Math.min(1, rgb[0])) * 255) << 16)
    | (Math.round(Math.max(0, Math.min(1, rgb[1])) * 255) << 8)
    | Math.round(Math.max(0, Math.min(1, rgb[2])) * 255)
  );
}

function darkened(rgb, amount) {
  return rgb.map((c) => c * (1 - amount));
}

function lightened(rgb, amount) {
  return rgb.map((c) => c + (1 - c) * amount);
}

function mixRgb(a, b, amount) {
  return [
    a[0] + (b[0] - a[0]) * amount,
    a[1] + (b[1] - a[1]) * amount,
    a[2] + (b[2] - a[2]) * amount,
  ];
}

function hsv(h, s, v) {
  const f = ((h % 1) + 1) % 1 * 6;
  const i = Math.floor(f) % 6;
  const p = v * (1 - s);
  const q = v * (1 - f % 1 * s);
  const t = v * (1 - (1 - f % 1) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, v, q], [t, p, v], [v, p, q]][i];
}

function damageColor(ratio) {
  return darkened(DAMAGE_RGB, 0.5 - ratio * 0.5);
}

const SMOKE_DEFS = {
  damaged: { puffs: 6, color: 0x808080, opacity: 0.55, rise: 1.1, speed: 0.5, baseSize: 0.16, grow: 0.05, position: [0, 1.0, 0] },
  blue: { puffs: 5, color: 0x7fbfbf, opacity: 0.5, rise: 0.9, speed: 0.4, baseSize: 0.12, grow: 0.04, position: [0, 0.9, -0.3] },
  black: { puffs: 7, color: 0x1a1a1a, opacity: 0.7, rise: 1.3, speed: 0.55, baseSize: 0.18, grow: 0.07, position: [0, 0.9, -0.3] },
};

const TANK_GEOMETRIES = {
  chassis: null,
  track: null,
  trackPad: null,
  turretBase: null,
  barrel: null,
  fastRearWing: null,
  powerMuzzle: null,
  armorSkirt: null,
  armorFrontPlate: null,
  armorTurret: null,
  bossLauncherRack: null,
  bossLauncherTube: null,
  mortarCup: null,
  mortarBore: null,
  mortarStabilizer: null,
  railBarrel: null,
  railProng: null,
  bulwarkPlate: null,
  bulwarkWing: null,
  carrierBandSide: null,
  carrierBandFront: null,
  smoke: new Map(),
};
let sharedBandMaterial = null;

function tankChassisGeometry() {
  if (!TANK_GEOMETRIES.chassis) TANK_GEOMETRIES.chassis = new BoxGeometry(1.8, 0.8, 2.0);
  return TANK_GEOMETRIES.chassis;
}

function tankTrackGeometry() {
  if (!TANK_GEOMETRIES.track) TANK_GEOMETRIES.track = new BoxGeometry(0.4, 0.4, 2.2);
  return TANK_GEOMETRIES.track;
}

function tankTurretBaseGeometry() {
  if (!TANK_GEOMETRIES.turretBase) TANK_GEOMETRIES.turretBase = new CylinderGeometry(0.7, 0.7, 0.5, 8);
  return TANK_GEOMETRIES.turretBase;
}

function tankTrackPadGeometry() {
  if (!TANK_GEOMETRIES.trackPad) TANK_GEOMETRIES.trackPad = new BoxGeometry(0.46, 0.08, 0.34);
  return TANK_GEOMETRIES.trackPad;
}

function tankBarrelGeometry() {
  if (!TANK_GEOMETRIES.barrel) TANK_GEOMETRIES.barrel = new CylinderGeometry(0.2, 0.2, 1.5, 8);
  return TANK_GEOMETRIES.barrel;
}

function tankFastRearWingGeometry() {
  if (!TANK_GEOMETRIES.fastRearWing) TANK_GEOMETRIES.fastRearWing = new BoxGeometry(1.9, 0.16, 0.32);
  return TANK_GEOMETRIES.fastRearWing;
}

function tankPowerMuzzleGeometry() {
  if (!TANK_GEOMETRIES.powerMuzzle) TANK_GEOMETRIES.powerMuzzle = new CylinderGeometry(0.42, 0.42, 0.5, 8);
  return TANK_GEOMETRIES.powerMuzzle;
}

function tankArmorSkirtGeometry() {
  if (!TANK_GEOMETRIES.armorSkirt) TANK_GEOMETRIES.armorSkirt = new BoxGeometry(0.3, 0.5, 1.9);
  return TANK_GEOMETRIES.armorSkirt;
}

function tankArmorFrontPlateGeometry() {
  if (!TANK_GEOMETRIES.armorFrontPlate) TANK_GEOMETRIES.armorFrontPlate = new BoxGeometry(1.55, 0.42, 0.22);
  return TANK_GEOMETRIES.armorFrontPlate;
}

function tankArmorTurretGeometry() {
  if (!TANK_GEOMETRIES.armorTurret) TANK_GEOMETRIES.armorTurret = new BoxGeometry(1.35, 0.45, 1.1);
  return TANK_GEOMETRIES.armorTurret;
}

function tankBossLauncherRackGeometry() {
  if (!TANK_GEOMETRIES.bossLauncherRack) TANK_GEOMETRIES.bossLauncherRack = new BoxGeometry(0.86, 0.22, 0.58);
  return TANK_GEOMETRIES.bossLauncherRack;
}

function tankBossLauncherTubeGeometry() {
  if (!TANK_GEOMETRIES.bossLauncherTube) TANK_GEOMETRIES.bossLauncherTube = new CylinderGeometry(0.16, 0.16, 0.92, 8);
  return TANK_GEOMETRIES.bossLauncherTube;
}

function tankMortarCupGeometry() {
  if (!TANK_GEOMETRIES.mortarCup) TANK_GEOMETRIES.mortarCup = new CylinderGeometry(0.38, 0.3, 0.62, 10);
  return TANK_GEOMETRIES.mortarCup;
}

function tankMortarBoreGeometry() {
  if (!TANK_GEOMETRIES.mortarBore) TANK_GEOMETRIES.mortarBore = new CylinderGeometry(0.2, 0.2, 0.1, 10);
  return TANK_GEOMETRIES.mortarBore;
}

function tankMortarStabilizerGeometry() {
  if (!TANK_GEOMETRIES.mortarStabilizer) TANK_GEOMETRIES.mortarStabilizer = new BoxGeometry(0.44, 0.24, 0.44);
  return TANK_GEOMETRIES.mortarStabilizer;
}

function tankRailBarrelGeometry() {
  if (!TANK_GEOMETRIES.railBarrel) TANK_GEOMETRIES.railBarrel = new CylinderGeometry(0.085, 0.085, 2.9, 8);
  return TANK_GEOMETRIES.railBarrel;
}

function tankRailProngGeometry() {
  if (!TANK_GEOMETRIES.railProng) TANK_GEOMETRIES.railProng = new BoxGeometry(0.18, 0.18, 0.95);
  return TANK_GEOMETRIES.railProng;
}

function tankBulwarkPlateGeometry() {
  if (!TANK_GEOMETRIES.bulwarkPlate) TANK_GEOMETRIES.bulwarkPlate = new BoxGeometry(2.3, 0.5, 0.26);
  return TANK_GEOMETRIES.bulwarkPlate;
}

function tankBulwarkWingGeometry() {
  if (!TANK_GEOMETRIES.bulwarkWing) TANK_GEOMETRIES.bulwarkWing = new BoxGeometry(0.72, 0.62, 0.22);
  return TANK_GEOMETRIES.bulwarkWing;
}

function attachmentLeaf(mesh) {
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

function addFastRearWing(model, material, tag) {
  const wing = attachmentLeaf(new Mesh(tankFastRearWingGeometry(), material));
  wing.name = `FastRearWing_${tag}`;
  wing.position.set(0, 0.3, 1.0);
  model.add(wing);
}

function addPowerMuzzle(barrel, material, tag) {
  const muzzle = attachmentLeaf(new Mesh(tankPowerMuzzleGeometry(), material));
  muzzle.name = `PowerMuzzle_${tag}`;
  muzzle.position.set(0, -0.58, 0);
  barrel.add(muzzle);
}

function addArmorPlates(model, material, tag) {
  for (const side of [-0.84, 0.84]) {
    const skirt = attachmentLeaf(new Mesh(tankArmorSkirtGeometry(), material));
    skirt.name = `ArmorSkirt_${tag}_${side < 0 ? "L" : "R"}`;
    skirt.position.set(side, -0.15, 0);
    model.add(skirt);
  }
  const front = attachmentLeaf(new Mesh(tankArmorFrontPlateGeometry(), material));
  front.name = `ArmorFrontPlate_${tag}`;
  front.position.set(0, 0, -1.02);
  model.add(front);
}

function addBossLauncher(turret, material, tag) {
  const rack = attachmentLeaf(new Mesh(tankBossLauncherRackGeometry(), material));
  rack.name = `BossLauncherRack_${tag}`;
  rack.position.set(0, 0.34, 0.28);
  turret.add(rack);
  for (const side of [-0.22, 0.22]) {
    const tube = attachmentLeaf(new Mesh(tankBossLauncherTubeGeometry(), material));
    tube.name = `BossLauncherTube_${tag}_${side < 0 ? "L" : "R"}`;
    tube.rotation.x = Math.PI / 2;
    tube.position.set(side, 0.52, 0.05);
    turret.add(tube);
  }
}

function addMortarCup(turret, cupMaterial, boreMaterial, tag, height, z, scaleY = 1) {
  const cup = attachmentLeaf(new Mesh(tankMortarCupGeometry(), cupMaterial));
  cup.name = `MortarCup_${tag}`;
  cup.scale.y = scaleY;
  cup.position.set(0, height, z);
  turret.add(cup);
  const bore = attachmentLeaf(new Mesh(tankMortarBoreGeometry(), boreMaterial));
  bore.name = `MortarBore_${tag}`;
  bore.position.set(0, height + 0.29 * scaleY, z);
  turret.add(bore);
}

function addMortarStabilizers(model, material, tag) {
  for (const [side, end] of [[-1, "L"], [1, "R"]]) {
    for (const z of [-0.72, 0.72]) {
      const stabilizer = attachmentLeaf(new Mesh(tankMortarStabilizerGeometry(), material));
      stabilizer.name = `MortarStabilizer_${tag}_${end}_${z < 0 ? "F" : "B"}`;
      stabilizer.position.set(side * 1.04, 0.34, z);
      model.add(stabilizer);
    }
  }
}

function addRailFork(turret, material, tag) {
  for (const side of [-1, 1]) {
    const prong = attachmentLeaf(new Mesh(tankRailProngGeometry(), material));
    prong.name = `RailProng_${tag}_${side < 0 ? "L" : "R"}`;
    prong.position.set(side * 0.24, 0, -2.62);
    prong.rotation.y = side * 0.38;
    turret.add(prong);
  }
}

function addBulwarkArmor(model, material, tag) {
  const plate = attachmentLeaf(new Mesh(tankBulwarkPlateGeometry(), material));
  plate.name = `BulwarkPlate_${tag}`;
  plate.position.set(0, 0.14, -1.04);
  model.add(plate);
  for (const side of [-1, 1]) {
    const wing = attachmentLeaf(new Mesh(tankBulwarkWingGeometry(), material));
    wing.name = `BulwarkWing_${tag}_${side < 0 ? "L" : "R"}`;
    wing.position.set(side * 1.0, 0.3, -0.5);
    wing.rotation.y = side * 0.55;
    model.add(wing);
  }
}

function addGuardSecondBarrel(turret, material, tag) {
  const second = attachmentLeaf(new Mesh(tankBarrelGeometry(), material));
  second.name = `TwinBarrel_${tag}`;
  second.rotation.x = Math.PI / 2;
  second.position.set(0.32, 0, BARREL_POSITION_Z);
  turret.add(second);
}

function addMarshalRack(turret, rackMaterial, tubeMaterial, tag) {
  const rack = attachmentLeaf(new Mesh(tankBossLauncherRackGeometry(), rackMaterial));
  rack.name = `MarshalRack_${tag}`;
  rack.position.set(0, 0.38, 0.26);
  turret.add(rack);
  const tube = attachmentLeaf(new Mesh(tankBossLauncherTubeGeometry(), tubeMaterial));
  tube.name = `MarshalTube_${tag}`;
  tube.rotation.x = Math.PI / 2;
  tube.position.set(0, 0.64, 0.2);
  turret.add(tube);
}

function addCrownLobes(turret, material, tag) {
  for (let index = 0; index < 3; index += 1) {
    const angle = (Math.PI * 2 * index) / 3;
    const lobe = attachmentLeaf(new Mesh(tankTurretBaseGeometry(), material));
    lobe.name = `CrownLobe_${tag}_${index}`;
    lobe.scale.setScalar(0.46);
    lobe.position.set(Math.cos(angle) * 0.42, 0, Math.sin(angle) * 0.42);
    turret.add(lobe);
  }
}

function trackLoopPoint(travel) {
  let s = ((travel % TRACK_LOOP_LENGTH) + TRACK_LOOP_LENGTH) % TRACK_LOOP_LENGTH;
  if (s < TRACK_LOOP_STRAIGHT) {
    return { y: -TRACK_LOOP_RADIUS, z: -TRACK_LOOP_HALF + s, rot: 0 };
  }
  s -= TRACK_LOOP_STRAIGHT;
  if (s < TRACK_LOOP_ARC) {
    const a = s / TRACK_LOOP_RADIUS;
    return {
      y: -TRACK_LOOP_RADIUS * Math.cos(a),
      z: TRACK_LOOP_HALF + TRACK_LOOP_RADIUS * Math.sin(a),
      rot: -a,
    };
  }
  s -= TRACK_LOOP_ARC;
  if (s < TRACK_LOOP_STRAIGHT) {
    return { y: TRACK_LOOP_RADIUS, z: TRACK_LOOP_HALF - s, rot: Math.PI };
  }
  s -= TRACK_LOOP_STRAIGHT;
  const a = s / TRACK_LOOP_RADIUS;
  return {
    y: TRACK_LOOP_RADIUS * Math.cos(a),
    z: -TRACK_LOOP_HALF - TRACK_LOOP_RADIUS * Math.sin(a),
    rot: Math.PI - a,
  };
}

function smokePuffGeometry(size) {
  let geometry = TANK_GEOMETRIES.smoke.get(size);
  if (!geometry) {
    geometry = new SphereGeometry(size, 12);
    TANK_GEOMETRIES.smoke.set(size, geometry);
  }
  return geometry;
}

function makeSmoke(kind, tag) {
  const def = SMOKE_DEFS[kind];
  const group = new Group();
  group.name = `Smoke_${kind}_${tag}`;
  group.position.set(def.position[0], def.position[1], def.position[2]);
  const puffs = [];
  for (let i = 0; i < def.puffs; i += 1) {
    const size = def.baseSize + i * def.grow;
    const material = new MeshStandardMaterial({
      color: def.color,
      transparent: true,
      opacity: def.opacity * (1 - i / (def.puffs + 1)),
      roughness: 1,
      metalness: 0,
    });
    const puff = new Mesh(smokePuffGeometry(size), material);
    puff.name = `SmokePuff_${kind}_${tag}_${i}`;
    puff.castShadow = false;
    puff.receiveShadow = false;
    puff.position.set(Math.sin(i * 2.4) * 0.14, i * 0.16, Math.cos(i * 2.4) * 0.12);
    group.add(puff);
    puffs.push({ mesh: puff, baseX: puff.position.x, phase: i * 0.37 });
  }
  group.userData.smoke = { def, puffs, clock: Math.PI };
  return group;
}

function updateSmoke(group, dt) {
  const state = group.userData.smoke;
  if (!state) return;
  state.clock += dt * state.def.speed;
  const rise = state.def.rise;
  for (const puff of state.puffs) {
    const t = (state.clock + puff.phase) % rise;
    const f = t / rise;
    puff.mesh.position.y = t;
    puff.mesh.position.x = puff.baseX + Math.sin(state.clock * 3 + puff.phase * 7) * 0.05;
    const scale = 0.6 + f * 0.9;
    puff.mesh.scale.setScalar(scale);
    puff.mesh.material.opacity = state.def.opacity * (1 - f);
  }
}

let tankSeq = 0;

export function facingYaw(dx, dz) {
  return Math.atan2(-dx, -dz);
}

export function createTankModel(kind) {
  if (!TANK_KINDS.includes(kind)) {
    throw new Error(`unknown tank kind: ${kind}`);
  }
  const baseRgb = KIND_RGB[kind];
  const profile = KIND_MODEL_PROFILES[kind];
  const isBoss = kind === "boss";
  const tag = ++tankSeq;

  const chassisMaterial = new MeshStandardMaterial({
    color: hexOf(baseRgb),
    roughness: 1.0,
    metalness: 0,
  });
  const turretMaterial = new MeshStandardMaterial({
    color: hexOf(darkened(baseRgb, 0.2)),
    roughness: 1.0,
    metalness: 0,
  });
  const trackMaterial = new MeshStandardMaterial({
    color: hexOf(TRACK_RGB),
    roughness: 1.0,
    metalness: 0,
  });
  if (isBoss) {
    const emission = hexOf(lightened(baseRgb, 0.5));
    chassisMaterial.emissive = emission;
    chassisMaterial.emissiveIntensity = 1.0;
    turretMaterial.emissive = emission;
    turretMaterial.emissiveIntensity = 1.0;
  }
  const materials = [chassisMaterial, turretMaterial, trackMaterial];

  const root = new Group();
  root.name = `Tank_${tag}`;
  const model = new Group();
  model.name = `Model_${tag}`;
  root.add(model);

  const chassis = new Mesh(tankChassisGeometry(), chassisMaterial);
  chassis.name = `Chassis_${tag}`;
  chassis.scale.set(profile.chassis[0], profile.chassis[1], profile.chassis[2]);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  model.add(chassis);

  const trackGeometry = tankTrackGeometry();
  const leftTrack = new Mesh(trackGeometry, trackMaterial);
  leftTrack.name = `LeftTrack_${tag}`;
  leftTrack.castShadow = true;
  leftTrack.receiveShadow = true;
  leftTrack.position.set(-TRACK_SIDE_X, TRACK_CENTER_Y, 0);
  const rightTrack = new Mesh(trackGeometry, trackMaterial);
  rightTrack.name = `RightTrack_${tag}`;
  rightTrack.castShadow = true;
  rightTrack.receiveShadow = true;
  rightTrack.position.set(TRACK_SIDE_X, TRACK_CENTER_Y, 0);
  model.add(leftTrack, rightTrack);

  const trackPadGeometry = tankTrackPadGeometry();
  const trackPads = [];
  for (const side of [-TRACK_SIDE_X, TRACK_SIDE_X]) {
    for (let i = 0; i < TRACK_PAD_COUNT; i += 1) {
      const pad = new Mesh(trackPadGeometry, trackMaterial);
      pad.name = `TrackPad_${tag}_${side < 0 ? "L" : "R"}_${i}`;
      pad.castShadow = false;
      pad.receiveShadow = false;
      model.add(pad);
      trackPads.push({ mesh: pad, side, phase: i / TRACK_PAD_COUNT });
    }
  }
  let trackTravel = 0;
  function layoutTrackPads() {
    for (const pad of trackPads) {
      const point = trackLoopPoint(trackTravel + pad.phase * TRACK_LOOP_LENGTH);
      pad.mesh.position.set(pad.side, TRACK_CENTER_Y + point.y, point.z);
      pad.mesh.rotation.x = point.rot;
    }
  }
  layoutTrackPads();

  const turret = new Group();
  turret.name = `Turret_${tag}`;
  turret.position.set(0, 0.6, 0);
  model.add(turret);

  const turretBase = new Mesh(
    kind === "armor" || kind === "guard" ? tankArmorTurretGeometry() : tankTurretBaseGeometry(),
    turretMaterial,
  );
  turretBase.name = `TurretBase_${tag}`;
  turretBase.scale.set(profile.turret[0], profile.turret[1], profile.turret[2]);
  turretBase.castShadow = true;
  turretBase.receiveShadow = true;
  const barrelHomeZ = kind === "rail" ? RAIL_BARREL_POSITION_Z : BARREL_POSITION_Z;
  const barrel = new Mesh(kind === "rail" ? tankRailBarrelGeometry() : tankBarrelGeometry(), turretMaterial);
  barrel.name = `Barrel_${tag}`;
  barrel.castShadow = true;
  barrel.receiveShadow = true;
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0, barrelHomeZ);
  turret.add(turretBase, barrel);
  if (kind === "fast") addFastRearWing(model, chassisMaterial, tag);
  if (kind === "power") addPowerMuzzle(barrel, trackMaterial, tag);
  if (kind === "armor") addArmorPlates(model, turretMaterial, tag);
  if (isBoss) addBossLauncher(turret, trackMaterial, tag);
  if (kind === "mortar") {
    addMortarCup(turret, turretMaterial, trackMaterial, tag, 0.5, 0.3);
    addMortarStabilizers(model, trackMaterial, tag);
  }
  if (kind === "rail") addRailFork(turret, chassisMaterial, tag);
  if (kind === "bulwark") addBulwarkArmor(model, turretMaterial, tag);
  if (kind === "guard") {
    barrel.position.x = -0.32;
    addGuardSecondBarrel(turret, turretMaterial, tag);
  }
  if (kind === "marshal") addMarshalRack(turret, trackMaterial, turretMaterial, tag);
  if (kind === "crown") {
    addCrownLobes(turret, turretMaterial, tag);
    addMortarCup(turret, turretMaterial, trackMaterial, tag, 0.28, 0, 0.55);
  }

  if (!sharedBandMaterial) {
    sharedBandMaterial = new MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffd75e,
      emissiveIntensity: 1.5,
      roughness: 0.45,
      metalness: 0.1,
    });
  }
  const bandMaterial = sharedBandMaterial;
  materials.push(bandMaterial);

  const carrierBadge = new Group();
  carrierBadge.name = `CarrierBadge_${tag}`;
  const carrierBand = new Group();
  carrierBand.name = `CarrierBand_${tag}`;
  carrierBand.scale.set(profile.chassis[0], profile.chassis[1], profile.chassis[2]);
  if (!TANK_GEOMETRIES.carrierBandSide) TANK_GEOMETRIES.carrierBandSide = new BoxGeometry(0.1, 0.14, 2.15);
  if (!TANK_GEOMETRIES.carrierBandFront) TANK_GEOMETRIES.carrierBandFront = new BoxGeometry(2.05, 0.14, 0.1);
  const bandSide = TANK_GEOMETRIES.carrierBandSide;
  const bandFront = TANK_GEOMETRIES.carrierBandFront;
  for (const side of [-1, 1]) {
    const sideBar = new Mesh(bandSide, bandMaterial);
    sideBar.name = `CarrierBandSide_${tag}_${side < 0 ? "L" : "R"}`;
    sideBar.position.set(side * 0.93, 0.1, 0);
    sideBar.castShadow = false;
    sideBar.receiveShadow = false;
    carrierBand.add(sideBar);
    const frontBar = new Mesh(bandFront, bandMaterial);
    frontBar.name = `CarrierBandFront_${tag}_${side < 0 ? "B" : "F"}`;
    frontBar.position.set(0, 0.1, side * 1.03);
    frontBar.castShadow = false;
    frontBar.receiveShadow = false;
    carrierBand.add(frontBar);
  }
  carrierBadge.add(carrierBand);

  const carrierGlyph = new Group();
  carrierGlyph.name = `CarrierGlyph_${tag}`;
  carrierGlyph.position.set(0, 1.7, 0);
  carrierBadge.add(carrierGlyph);
  model.add(carrierBadge);
  setSubtreeVisible(carrierBadge, false);

  const shootPoint = new Group();
  shootPoint.name = `ShootPoint_${tag}`;
  shootPoint.position.set(-barrel.position.x, -(MUZZLE_Z + barrelHomeZ), 0);
  barrel.add(shootPoint);

  let missileLaunchPoint = null;
  if (isBoss) {
    missileLaunchPoint = new Group();
    missileLaunchPoint.name = `MissileLaunchPoint_${tag}`;
    missileLaunchPoint.position.set(0, 0.5, 0);
    turretBase.add(missileLaunchPoint);
  }

  let smoke = null;
  let smokeKind = null;
  let hueOffset = 0;
  let hueClock = 0;
  let cycling = isBoss;
  let bossHueApplied = false;
  let frozen = false;
  let damageRatio = 0;
  let carrierType = null;
  let carrierClock = 0;
  let recoilClock = 0;
  let lastChassisColor = chassisMaterial.color;
  let lastTurretColor = turretMaterial.color;
  let lastTrackColor = trackMaterial.color;
  let lastEmissive = isBoss ? chassisMaterial.emissive : 0;
  let lastEmissiveIntensity = chassisMaterial.emissiveIntensity;
  let lastHealth = null;
  let lastMaxHealth = null;

  function setColors(chassisHex, turretHex, trackHex) {
    let changed = false;
    if (lastChassisColor !== chassisHex) {
      chassisMaterial.color = chassisHex;
      lastChassisColor = chassisHex;
      changed = true;
    }
    if (lastTurretColor !== turretHex) {
      turretMaterial.color = turretHex;
      lastTurretColor = turretHex;
      changed = true;
    }
    if (lastTrackColor !== trackHex) {
      trackMaterial.color = trackHex;
      lastTrackColor = trackHex;
      changed = true;
    }
    return changed;
  }

  function setEmissive(emissiveHex, intensity) {
    let changed = false;
    if (lastEmissive !== emissiveHex) {
      chassisMaterial.emissive = emissiveHex;
      turretMaterial.emissive = emissiveHex;
      lastEmissive = emissiveHex;
      changed = true;
    }
    if (lastEmissiveIntensity !== intensity) {
      chassisMaterial.emissiveIntensity = intensity;
      turretMaterial.emissiveIntensity = intensity;
      lastEmissiveIntensity = intensity;
      changed = true;
    }
    return changed;
  }

  function removeSubtree(parent, node) {
    for (const child of [...node.children]) {
      removeSubtree(node, child);
    }
    parent.remove(node);
  }

  function setSmoke(nextKind) {
    if (smokeKind === nextKind) return false;
    if (smoke) {
      removeSubtree(root, smoke);
      smoke = null;
      smokeKind = null;
    }
    if (nextKind) {
      smoke = makeSmoke(nextKind, tag);
      smokeKind = nextKind;
      root.add(smoke);
    }
    return true;
  }

  function resolveAppearance() {
    if (isBoss) {
      if (bossHueApplied) {
        const rgb = hsv(hueOffset, BOSS_HUE_SATURATION, BOSS_HUE_VALUE);
        const tinted = damageRatio > 0 ? darkened(rgb, damageRatio * BOSS_DAMAGE_DARKEN) : rgb;
        return {
          chassis: tinted,
          turret: tinted,
          track: tinted,
          emissiveRgb: lightened(tinted, 0.5),
          emissiveIntensity: 1.0,
        };
      }
      if (damageRatio > 0) {
        const damaged = damageColor(damageRatio);
        return {
          chassis: damaged,
          turret: damaged,
          track: damaged,
          emissiveRgb: lightened(baseRgb, 0.5),
          emissiveIntensity: 1.0,
        };
      }
      return {
        chassis: baseRgb,
        turret: darkened(baseRgb, 0.2),
        track: TRACK_RGB,
        emissiveRgb: lightened(baseRgb, 0.5),
        emissiveIntensity: 1.0,
      };
    }
    if (damageRatio > 0) {
      const damaged = damageColor(damageRatio);
      return {
        chassis: damaged,
        turret: damaged,
        track: damaged,
        emissiveRgb: null,
        emissiveIntensity: 1.0,
      };
    }
    return {
      chassis: baseRgb,
      turret: darkened(baseRgb, 0.2),
      track: TRACK_RGB,
      emissiveRgb: null,
      emissiveIntensity: 1.0,
    };
  }

  function applyAppearance() {
    const base = resolveAppearance();
    const chassisRgb = frozen ? mixRgb(base.chassis, FROST_RGB, FROST_BLEND) : base.chassis;
    const turretRgb = frozen ? mixRgb(base.turret, FROST_RGB, FROST_BLEND) : base.turret;
    const trackRgb = frozen ? mixRgb(base.track, FROST_RGB, FROST_BLEND) : base.track;
    const colorChanged = setColors(hexOf(chassisRgb), hexOf(turretRgb), hexOf(trackRgb));
    let emissiveHex = base.emissiveRgb ? hexOf(base.emissiveRgb) : 0;
    let emissiveIntensity = base.emissiveIntensity;
    if (frozen) {
      if (base.emissiveRgb) {
        emissiveHex = hexOf(mixRgb(base.emissiveRgb, FROST_RGB, 0.35));
        emissiveIntensity = BOSS_FROST_EMISSIVE_INTENSITY;
      } else {
        emissiveHex = FROST_EMISSIVE;
        emissiveIntensity = FROST_EMISSIVE_INTENSITY;
      }
    }
    const emissiveChanged = setEmissive(emissiveHex, emissiveIntensity);
    return colorChanged || emissiveChanged;
  }

  function setDamage(health, maxHealth = 3) {
    if (health === lastHealth && maxHealth === lastMaxHealth) return false;
    lastHealth = health;
    lastMaxHealth = maxHealth;
    if (kind === "player") {
      if (health <= 1) return setSmoke("black");
      if (health === 2) return setSmoke("blue");
      return setSmoke(null);
    }
    const ratio = Math.max(0, Math.min(1, 1 - health / Math.max(1, maxHealth)));
    damageRatio = ratio;
    if (isBoss && cycling) bossHueApplied = true;
    const colorChanged = applyAppearance();
    const smokeChanged = ratio <= 0 ? setSmoke(null) : ratio > 0.5 ? setSmoke("damaged") : false;
    return colorChanged || smokeChanged;
  }

  function setFrozen(next) {
    const target = Boolean(next);
    if (frozen === target) return false;
    frozen = target;
    return applyAppearance();
  }

  function advance(distance) {
    if (!Number.isFinite(distance) || distance === 0) return false;
    trackTravel += distance;
    layoutTrackPads();
    return true;
  }

  function recoil() {
    recoilClock = RECOIL_TIME;
    return true;
  }

  function setBossHueOffset(offset) {
    cycling = false;
    hueOffset = offset;
    if (isBoss) {
      bossHueApplied = true;
      applyAppearance();
    }
  }

  function setCycling(next) {
    cycling = Boolean(next) && isBoss;
  }

  function setCarrier(type) {
    const next = typeof type === "string" && PICKUPS.includes(type) ? type : null;
    if (next === carrierType) return false;
    carrierType = next;
    setSubtreeVisible(carrierBadge, next !== null);
    if (next !== null) {
      for (const child of [...carrierGlyph.children]) carrierGlyph.remove(child);
      const glyph = createPickupGlyph(next, `${next}_${tag}`);
      glyph.scale.setScalar(0.8);
      carrierGlyph.add(glyph);
    }
    return true;
  }

  function hasCarrier() {
    return carrierType !== null;
  }

  function update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return false;
    let changed = false;
    if (smoke) {
      updateSmoke(smoke, dt);
      changed = true;
    }
    if (recoilClock > 0) {
      recoilClock = Math.max(0, recoilClock - dt);
      const t = 1 - recoilClock / RECOIL_TIME;
      barrel.position.z = barrelHomeZ + RECOIL_DEPTH * Math.sin(Math.PI * t);
      changed = true;
    }
    if (carrierType !== null) {
      carrierClock += dt;
      carrierGlyph.rotation.y = carrierClock * 2.4;
      carrierGlyph.position.y = 1.7 + Math.sin(carrierClock * 2.2) * 0.06;
      changed = true;
    }
    if (!isBoss || !cycling || frozen) return changed;
    hueClock += dt;
    while (hueClock >= BOSS_HUE_INTERVAL) {
      hueClock -= BOSS_HUE_INTERVAL;
      hueOffset += BOSS_HUE_STEP;
      if (hueOffset > 1) hueOffset = 0;
      bossHueApplied = true;
      if (applyAppearance()) changed = true;
    }
    return changed;
  }

  function dispose() {
    if (root.parent) removeSubtree(root.parent, root);
  }

  return {
    kind,
    root,
    model,
    turret,
    shootPoint,
    missileLaunchPoint,
    setDamage,
    setFrozen,
    setCarrier,
    hasCarrier,
    setBossHueOffset,
    setCycling,
    advance,
    recoil,
    update,
    hasSmoke: () => smoke !== null,
    isCycling: () => cycling,
    isFrozen: () => frozen,
    dispose,
    materials,
  };
}
