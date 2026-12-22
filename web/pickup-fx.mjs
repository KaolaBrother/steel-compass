import { CanvasTexture, DoubleSide, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { PICKUP_VISUALS } from "./pickup-symbols.mjs";
import { PICKUP_ICONS, iconPath } from "./icons.mjs";
import { flatCardGeometry, flatRingGeometry, uv2BoxGeometry, uv2PlaneGeometry } from "./fx-cards.mjs";
import { enter, leave, stow } from "./fx-park.mjs";
import { facingYaw } from "./tank-models.mjs";
import { removeSubtree } from "./bomber-pass-view.mjs";

const PICKUP_LIFETIME = 15;
const BLINK_BELOW = 5;

export const PICKUP_FX_CAPS = Object.freeze({
  beacons: 8,
  bursts: 4,
  carriers: 8,
  protection: 1,
  frost: 8,
});

export const PICKUP_FX_EVENT_TYPES = Object.freeze(["bonus-collected"]);

const LEAVES_PER_BEACON = 4;
const LEAVES_PER_BURST = 6;
const LEAVES_PER_CARRIER = 1;
const LEAVES_PER_PROTECTION = 5;
const LEAVES_PER_FROST = 2;

const BURST_DURATION = 0.55;
const DROP_DURATION = 0.4;
const MAGNET_RADIUS = 2.2;
const MAGNET_OFFSET = 0.5;
const PLATE_TILT = (25 * Math.PI) / 180;
const SPARK_ANGLES = Object.freeze([Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]);

const PICKUP_CATEGORIES = Object.freeze({
  shield: "defence",
  "beacon-ward": "defence",
  repair: "defence",
  "extra-life": "defence",
  "rapid-fire": "firepower",
  "heavy-shell": "firepower",
  freeze: "firepower",
  "support-charge": "ability",
});

const PLATE_SHAPES = Object.freeze({
  defence: "round",
  firepower: "hex",
  ability: "diamond",
});

const iconTextures = new Map();
const iconMaterials = new Map();
const plateMaterials = new Map();
const plateGeometries = new Map();

const PROTECTION_STYLES = Object.freeze({
  pickup: Object.freeze({
    haloColor: 0xffcc00,
    haloEmissive: 0xffb800,
    haloIntensity: 2.1,
    haloOpacity: 0.54,
    haloScale: 1.0,
    arcColor: 0xffe066,
    arcEmissive: 0xffb800,
    arcIntensity: 2.2,
    arcOpacity: 0.72,
    arcCount: 4,
    arcRadius: 1.46,
    arcHeight: 0.62,
    arcScaleX: 1.0,
    arcScaleY: 1.0,
    arcScaleZ: 1.0,
    orbitSpeed: 2.4,
    pulseHz: 2.2,
    pulseFloor: 0.88,
    warnBelow: 2.0,
    warnHz: 5.0,
    warnFloor: 0.35,
  }),
  spawn: Object.freeze({
    haloColor: 0xc8f0ff,
    haloEmissive: 0x80d8ff,
    haloIntensity: 1.5,
    haloOpacity: 0.48,
    haloScale: 0.88,
    arcColor: 0xdcf5ff,
    arcEmissive: 0x88dcff,
    arcIntensity: 1.45,
    arcOpacity: 0.56,
    arcCount: 2,
    arcRadius: 1.32,
    arcHeight: 0.34,
    arcScaleX: 0.76,
    arcScaleY: 0.52,
    arcScaleZ: 0.85,
    orbitSpeed: 1.2,
    pulseHz: 5.0,
    pulseFloor: 0.58,
    warnBelow: 0,
    warnHz: 0,
    warnFloor: 1.0,
  }),
  hit: Object.freeze({
    haloColor: 0xffe4b5,
    haloEmissive: 0xffc470,
    haloIntensity: 1.3,
    haloOpacity: 0.4,
    haloScale: 0.84,
    arcColor: 0xffe4b5,
    arcEmissive: 0xffc470,
    arcIntensity: 1.2,
    arcOpacity: 0.36,
    arcCount: 0,
    arcRadius: 1.32,
    arcHeight: 0.34,
    arcScaleX: 0.7,
    arcScaleY: 0.45,
    arcScaleZ: 0.8,
    orbitSpeed: 0,
    pulseHz: 8.0,
    pulseFloor: 0.45,
    warnBelow: 0,
    warnHz: 0,
    warnFloor: 1.0,
  }),
});

const FROST_PAD_COLOR = 0x66e0ff;
const FROST_PAD_EMISSIVE = 0x33ccff;
const FROST_COLLAR_COLOR = 0x99eeff;
const FROST_COLLAR_EMISSIVE = 0x44ccff;

function fxMesh(name, geometry, material) {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.visible = false;
  return mesh;
}

function setVisible(mesh, visible) {
  if (mesh.visible !== visible) {
    mesh.visible = visible;
    return true;
  }
  return false;
}

function setPosition(mesh, x, y, z) {
  if (mesh.position.x !== x || mesh.position.y !== y || mesh.position.z !== z) {
    mesh.position.set(x, y, z);
    return true;
  }
  return false;
}

function setScale(mesh, x, y, z) {
  if (mesh.scale.x !== x || mesh.scale.y !== y || mesh.scale.z !== z) {
    mesh.scale.set(x, y, z);
    return true;
  }
  return false;
}

function setRotationY(mesh, y) {
  if (mesh.rotation.y !== y) {
    mesh.rotation.y = y;
    return true;
  }
  return false;
}

function setEuler(obj, x, y, z) {
  let changed = false;
  if (obj.rotation.x !== x) {
    obj.rotation.x = x;
    changed = true;
  }
  if (obj.rotation.y !== y) {
    obj.rotation.y = y;
    changed = true;
  }
  if (obj.rotation.z !== z) {
    obj.rotation.z = z;
    changed = true;
  }
  return changed;
}

function setMaterialAppearance(material, state, color, emissive, emissiveIntensity, opacity) {
  let changed = false;
  if (state.color !== color) {
    material.color = color;
    state.color = color;
    changed = true;
  }
  if (state.emissive !== emissive) {
    material.emissive = emissive;
    state.emissive = emissive;
    changed = true;
  }
  if (state.emissiveIntensity !== emissiveIntensity) {
    material.emissiveIntensity = emissiveIntensity;
    state.emissiveIntensity = emissiveIntensity;
    changed = true;
  }
  if (opacity !== null && state.opacity !== opacity) {
    material.opacity = opacity;
    state.opacity = opacity;
    changed = true;
  }
  return changed;
}

export function bonusColor(type) {
  return PICKUP_VISUALS[type]?.color ?? 0xffffff;
}

function pickupIconName(type) {
  const mapped = PICKUP_ICONS[type];
  if (mapped) return mapped;
  return iconPath(type) ? type : null;
}

function pickupIconTexture(type) {
  const name = pickupIconName(type);
  if (!name) return null;
  const path = iconPath(name);
  if (!path) return null;
  const key = `pickup-icon:${name}`;
  if (iconTextures.has(key)) return iconTextures.get(key);
  if (typeof document === "undefined" || typeof Path2D === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, 128, 128);
  ctx.save();
  ctx.translate(8, 8);
  ctx.scale(112 / 24, 112 / 24);
  ctx.fillStyle = "#ffffff";
  ctx.fill(new Path2D(path));
  ctx.restore();
  const texture = new CanvasTexture(canvas);
  iconTextures.set(key, texture);
  return texture;
}

function pickupIconMaterial(type) {
  if (iconMaterials.has(type)) return iconMaterials.get(type);
  const material = new MeshStandardMaterial({
    color: 0xffffff,
    map: pickupIconTexture(type),
    alphaTest: 0.42,
    side: DoubleSide,
    roughness: 0.35,
    metalness: 0.05,
    emissive: 0xffffff,
    emissiveIntensity: 0.55,
  });
  iconMaterials.set(type, material);
  return material;
}

function pickupPlateMaterial(type) {
  if (plateMaterials.has(type)) return plateMaterials.get(type);
  const color = bonusColor(type);
  const material = new MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.5,
    metalness: 0.55,
    roughness: 0.32,
  });
  plateMaterials.set(type, material);
  return material;
}

function pickupCategory(type) {
  return PICKUP_CATEGORIES[type] ?? "ability";
}

function platePoints(shape) {
  if (shape === "hex") {
    const points = [];
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2;
      points.push([Math.cos(angle) * 0.72, Math.sin(angle) * 0.72]);
    }
    return points;
  }
  if (shape === "diamond") {
    return [[0, 0.72], [0.72, 0], [0, -0.72], [-0.72, 0]];
  }
  const points = [];
  for (let i = 0; i < 36; i += 1) {
    const angle = (i / 36) * Math.PI * 2;
    points.push([Math.cos(angle) * 0.72, Math.sin(angle) * 0.72]);
  }
  return points;
}

function plateGeometry(shape) {
  if (!plateGeometries.has(shape)) {
    plateGeometries.set(shape, new ExtrudeGeometry(
      { points: platePoints(shape) },
      { depth: 0.12, bevelEnabled: false, steps: 1 },
    ));
  }
  return plateGeometries.get(shape);
}

function dropLift(age) {
  if (age >= DROP_DURATION) return 0;
  const p = age / DROP_DURATION;
  if (p < 0.45) return 0.85 * Math.sin((p / 0.45) * (Math.PI / 2));
  if (p < 0.75) return 0.85 * Math.cos(((p - 0.45) / 0.3) * (Math.PI / 2));
  return 0.18 * Math.sin(((p - 0.75) / 0.25) * Math.PI);
}

function magnetPull(player, bonus) {
  if (!player || player.active === false || !Number.isFinite(player.x) || !Number.isFinite(player.y)) {
    return { active: false, dx: 0, dz: 0, distance: 0, offset: 0, lean: 0 };
  }
  const dx = player.x - bonus.x;
  const dz = player.y - bonus.y;
  const distance = Math.hypot(dx, dz);
  if (distance >= MAGNET_RADIUS || distance < 0.0001) {
    return { active: false, dx, dz, distance, offset: 0, lean: 0 };
  }
  const pull = 1 - distance / MAGNET_RADIUS;
  return {
    active: true,
    dx,
    dz,
    distance,
    offset: MAGNET_OFFSET * pull,
    lean: pull,
  };
}

export function createPickupFx(scene, options = {}) {
  const groundTop = options.groundTop ?? -0.55;
  const beaconRingGeometry = flatRingGeometry(1.0, 0.78, 28);
  const beaconSpireGeometry = uv2PlaneGeometry(1.15, 2.4);
  const beaconIconGeometry = uv2PlaneGeometry(0.92, 0.92);
  const burstWaveGeometry = flatCardGeometry(1.4, 1.4);
  const burstSparkGeometry = uv2BoxGeometry(0.24, 0.24, 0.24);
  const burstIconGeometry = uv2PlaneGeometry(0.9, 0.9);
  const carrierGeometry = flatRingGeometry(1.05, 0.84, 24);
  const haloGeometry = flatCardGeometry(2.7, 2.7);
  const arcGeometry = uv2BoxGeometry(1.15, 0.52, 0.16);
  const frostPadGeometry = flatCardGeometry(2.35, 2.35);
  const frostCollarGeometry = uv2BoxGeometry(2.08, 0.4, 2.28);

  const beacons = [];
  const bursts = [];
  const carriers = [];
  const frosts = [];
  let protection = null;
  let protectionMode = "none";
  let protectionPhase = 0;
  let burstSeq = 0;

  const peak = {
    beacons: 0,
    bursts: 0,
    carriers: 0,
    protection: 0,
    frost: 0,
    totalSlots: 0,
    totalLeaves: 0,
  };

  function allocateBeacon(index) {
    const slot = {
      index,
      active: false,
      ownerId: null,
      bonusType: null,
      category: null,
      root: null,
      emblem: null,
      plate: null,
      icon: null,
      ring: null,
      spire: null,
      ringState: { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.8, opacity: 0.5 },
      spireState: { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.2, opacity: 0.24 },
    };
    beacons.push(slot);
    return slot;
  }

  function buildBeaconMeshes(slot, category, type) {
    if (slot.root) removeSubtree(scene, slot.root);
    const root = new Group();
    root.name = `fx:pickup:beacon:${slot.index}`;
    const emblem = new Group();
    const shape = PLATE_SHAPES[category] ?? "diamond";
    const plate = fxMesh(`fx:pickup:beacon:plate:${slot.index}`, plateGeometry(shape), pickupPlateMaterial(type));
    plate.position.z = -0.06;
    const icon = fxMesh(`fx:pickup:beacon:icon:${slot.index}`, beaconIconGeometry, pickupIconMaterial(type));
    icon.position.z = 0.07;
    emblem.add(plate);
    emblem.add(icon);
    const ringMat = new MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 1.8,
      transparent: true,
      opacity: 0.5,
      side: DoubleSide,
      roughness: 0.3,
    });
    const ring = fxMesh(`fx:pickup:beacon:ring:${slot.index}`, beaconRingGeometry, ringMat);
    ring.position.y = 0.05;
    const spireMat = new MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 2.2,
      transparent: true,
      opacity: 0.24,
      side: DoubleSide,
      depthWrite: false,
      roughness: 0.3,
    });
    const spire = fxMesh(`fx:pickup:beacon:spire:${slot.index}`, beaconSpireGeometry, spireMat);
    spire.position.y = 1.2;
    root.add(emblem);
    root.add(ring);
    root.add(spire);
    enter(scene, root);
    slot.root = root;
    slot.emblem = emblem;
    slot.plate = plate;
    slot.icon = icon;
    slot.ring = ring;
    slot.spire = spire;
    slot.category = category;
    slot.bonusType = type;
    slot.ringState = { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.8, opacity: 0.5 };
    slot.spireState = { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.2, opacity: 0.24 };
  }

  function ensureBeacon(slot, bonus) {
    const category = pickupCategory(bonus.type);
    if (slot.category !== category || !slot.root) {
      buildBeaconMeshes(slot, category, bonus.type);
    } else if (slot.bonusType !== bonus.type) {
      slot.plate.material = pickupPlateMaterial(bonus.type);
      slot.icon.material = pickupIconMaterial(bonus.type);
      slot.icon.visible = pickupIconTexture(bonus.type) != null;
      slot.bonusType = bonus.type;
    }
    return category;
  }

  function allocateBurst(index) {
    const waveMat = new MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 2.4,
      transparent: true,
      opacity: 0.78,
      roughness: 0.3,
    });
    const wave = fxMesh(`fx:pickup:burst:wave:${index}`, burstWaveGeometry, waveMat);
    enter(scene, wave);
    const sparks = [];
    for (let i = 0; i < SPARK_ANGLES.length; i += 1) {
      const sparkMat = new MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 2.6,
        roughness: 0.25,
      });
      const mesh = fxMesh(`fx:pickup:burst:spark:${index}:${i}`, burstSparkGeometry, sparkMat);
      enter(scene, mesh);
      sparks.push({
        mesh,
        angle: SPARK_ANGLES[i],
        state: { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.6, opacity: null },
      });
    }
    const iconMat = new MeshStandardMaterial({
      color: 0xffffff,
      map: null,
      alphaTest: 0.35,
      side: DoubleSide,
      transparent: true,
      opacity: 0.95,
      emissive: 0xffffff,
      emissiveIntensity: 1.4,
      roughness: 0.3,
    });
    const icon = fxMesh(`fx:pickup:burst:icon:${index}`, burstIconGeometry, iconMat);
    enter(scene, icon);
    const slot = {
      index,
      active: false,
      seq: 0,
      bonusType: null,
      color: 0xffffff,
      x: 0,
      y: 0,
      age: 0,
      duration: BURST_DURATION,
      wave,
      waveState: { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.4, opacity: 0.78 },
      sparks,
      icon,
    };
    bursts.push(slot);
    return slot;
  }

  function ensureProtection() {
    if (protection) return protection;
    const haloMat = new MeshStandardMaterial({
      color: PROTECTION_STYLES.pickup.haloColor,
      emissive: PROTECTION_STYLES.pickup.haloEmissive,
      emissiveIntensity: PROTECTION_STYLES.pickup.haloIntensity,
      transparent: true,
      opacity: PROTECTION_STYLES.pickup.haloOpacity,
      roughness: 0.3,
    });
    const halo = fxMesh("fx:pickup:protection:halo", haloGeometry, haloMat);
    const arcs = [];
    for (let i = 0; i < 4; i += 1) {
      const arcMat = new MeshStandardMaterial({
        color: PROTECTION_STYLES.pickup.arcColor,
        emissive: PROTECTION_STYLES.pickup.arcEmissive,
        emissiveIntensity: PROTECTION_STYLES.pickup.arcIntensity,
        transparent: true,
        opacity: PROTECTION_STYLES.pickup.arcOpacity,
        roughness: 0.3,
      });
      const mesh = fxMesh(`fx:pickup:protection:arc:${i}`, arcGeometry, arcMat);
      arcs.push({
        mesh,
        state: {
          color: PROTECTION_STYLES.pickup.arcColor,
          emissive: PROTECTION_STYLES.pickup.arcEmissive,
          emissiveIntensity: PROTECTION_STYLES.pickup.arcIntensity,
          opacity: PROTECTION_STYLES.pickup.arcOpacity,
        },
      });
    }
    protection = {
      active: false,
      halo,
      haloState: {
        color: PROTECTION_STYLES.pickup.haloColor,
        emissive: PROTECTION_STYLES.pickup.haloEmissive,
        emissiveIntensity: PROTECTION_STYLES.pickup.haloIntensity,
        opacity: PROTECTION_STYLES.pickup.haloOpacity,
      },
      arcs,
    };
    return protection;
  }

  function allocateFrost(index) {
    const padMat = new MeshStandardMaterial({
      color: FROST_PAD_COLOR,
      emissive: FROST_PAD_EMISSIVE,
      emissiveIntensity: 1.4,
      transparent: true,
      opacity: 0.48,
      roughness: 0.3,
    });
    const collarMat = new MeshStandardMaterial({
      color: FROST_COLLAR_COLOR,
      emissive: FROST_COLLAR_EMISSIVE,
      emissiveIntensity: 1.2,
      transparent: true,
      opacity: 0.42,
      roughness: 0.25,
    });
    const pad = fxMesh(`fx:pickup:frost:pad:${index}`, frostPadGeometry, padMat);
    const collar = fxMesh(`fx:pickup:frost:collar:${index}`, frostCollarGeometry, collarMat);
    enter(scene, pad);
    enter(scene, collar);
    const slot = {
      index,
      active: false,
      enemyId: null,
      pad,
      collar,
    };
    frosts.push(slot);
    return slot;
  }

  function allocateCarrier(index) {
    const mat = new MeshStandardMaterial({
      color: 0xffe28a,
      emissive: 0xffb347,
      emissiveIntensity: 2.0,
      transparent: true,
      opacity: 0.55,
      side: DoubleSide,
      roughness: 0.3,
    });
    const mesh = fxMesh(`fx:pickup:carrier:${index}`, carrierGeometry, mat);
    enter(scene, mesh);
    const slot = {
      index,
      active: false,
      enemyId: null,
      mesh,
      state: { color: 0xffe28a, emissive: 0xffb347, emissiveIntensity: 2.0, opacity: 0.55 },
    };
    carriers.push(slot);
    return slot;
  }

  function hideBeacon(slot) {
    let changed = false;
    if (slot.plate && setVisible(slot.plate, false)) changed = true;
    if (slot.icon && setVisible(slot.icon, false)) changed = true;
    if (slot.ring && setVisible(slot.ring, false)) changed = true;
    if (slot.spire && setVisible(slot.spire, false)) changed = true;
    slot.active = false;
    slot.ownerId = null;
    slot.bonusType = null;
    return changed;
  }

  function hideBurst(slot) {
    let changed = false;
    if (setVisible(slot.wave, false)) changed = true;
    for (const spark of slot.sparks) {
      if (setVisible(spark.mesh, false)) changed = true;
    }
    if (setVisible(slot.icon, false)) changed = true;
    slot.active = false;
    slot.bonusType = null;
    return changed;
  }

  function hideCarrier(slot) {
    let changed = false;
    if (setVisible(slot.mesh, false)) changed = true;
    slot.active = false;
    slot.enemyId = null;
    return changed;
  }

  function showProtection(mesh, visible) {
    const changed = setVisible(mesh, visible);
    return (visible ? enter(scene, mesh) : leave(mesh)) || changed;
  }

  function hideProtection() {
    protectionMode = "none";
    if (!protection) return false;
    let changed = false;
    if (showProtection(protection.halo, false)) changed = true;
    for (const arc of protection.arcs) {
      if (showProtection(arc.mesh, false)) changed = true;
    }
    protection.active = false;
    return changed;
  }

  function hideFrost(slot) {
    let changed = false;
    if (setVisible(slot.pad, false)) changed = true;
    if (setVisible(slot.collar, false)) changed = true;
    slot.active = false;
    slot.enemyId = null;
    return changed;
  }

  function poseBurst(slot) {
    let changed = false;
    const t = Math.max(0, Math.min(1, slot.age / slot.duration));
    const waveScale = 0.65 + t * 2.05;
    const waveOpacity = Math.max(0.02, 0.78 * (1 - t));
    if (setPosition(slot.wave, slot.x, groundTop + 0.07, slot.y)) changed = true;
    if (setScale(slot.wave, waveScale, 1, waveScale)) changed = true;
    if (setRotationY(slot.wave, t * 0.9)) changed = true;
    if (setMaterialAppearance(slot.wave.material, slot.waveState, slot.color, slot.color, 2.4, waveOpacity)) changed = true;
    if (setVisible(slot.wave, true)) changed = true;

    const radius = 0.35 + t * 1.5;
    const sparkY = groundTop + 0.5 + 1.15 * Math.sin(Math.PI * t);
    const sparkScale = Math.max(0.15, 1.0 - 0.8 * t);
    for (const spark of slot.sparks) {
      const sx = slot.x + Math.cos(spark.angle) * radius;
      const sz = slot.y + Math.sin(spark.angle) * radius;
      if (setPosition(spark.mesh, sx, sparkY, sz)) changed = true;
      if (setScale(spark.mesh, sparkScale, sparkScale, sparkScale)) changed = true;
      if (setRotationY(spark.mesh, spark.angle + t * 3.0)) changed = true;
      if (setMaterialAppearance(spark.mesh.material, spark.state, slot.color, slot.color, 2.6, null)) changed = true;
      if (setVisible(spark.mesh, true)) changed = true;
    }

    const iconY = groundTop + 0.95 + 1.7 * t;
    const iconScale = 0.45 + 1.15 * t;
    const iconOpacity = Math.max(0.05, 0.95 * (1 - t));
    if (setPosition(slot.icon, slot.x, iconY, slot.y)) changed = true;
    if (setScale(slot.icon, iconScale, iconScale, iconScale)) changed = true;
    if (slot.icon.material.opacity !== iconOpacity) {
      slot.icon.material.opacity = iconOpacity;
      changed = true;
    }
    if (setVisible(slot.icon, pickupIconTexture(slot.bonusType) != null)) changed = true;
    return changed;
  }

  function triggerCollectBurst(x, y, bonusType) {
    let slot = bursts.find((entry) => !entry.active);
    if (!slot) {
      if (bursts.length < PICKUP_FX_CAPS.bursts) {
        slot = allocateBurst(bursts.length);
      } else {
        slot = bursts.reduce((oldest, entry) => (entry.seq < oldest.seq ? entry : oldest), bursts[0]);
      }
    }
    slot.active = true;
    slot.seq = ++burstSeq;
    slot.bonusType = bonusType ?? null;
    slot.color = bonusColor(bonusType);
    slot.x = x;
    slot.y = y;
    slot.age = 0;
    slot.duration = BURST_DURATION;
    slot.icon.rotation.x = -1.05;
    slot.icon.rotation.y = 0;
    slot.icon.rotation.z = 0;
    slot.icon.material.map = pickupIconTexture(bonusType);
    slot.icon.material.needsUpdate = true;
    slot.icon.material.opacity = 0.95;
    const changed = poseBurst(slot);
    updatePeak();
    return changed;
  }

  function triggerEvents(events) {
    if (!Array.isArray(events) || events.length === 0) return false;
    let changed = false;
    for (const event of events) {
      if (event.type === "bonus-collected") {
        if (triggerCollectBurst(event.x, event.y, event.bonusType)) changed = true;
      }
    }
    return changed;
  }

  function syncBeacons(bonuses, player) {
    let changed = false;
    const liveIds = new Set();
    for (const bonus of bonuses) {
      liveIds.add(bonus.id);
    }
    for (const slot of beacons) {
      if (slot.active && !liveIds.has(slot.ownerId)) {
        if (hideBeacon(slot)) changed = true;
      }
    }
    for (const bonus of bonuses) {
      let slot = beacons.find((entry) => entry.active && entry.ownerId === bonus.id);
      if (!slot) {
        const category = pickupCategory(bonus.type);
        slot = beacons.find((entry) => !entry.active && entry.category === category);
        if (!slot && beacons.length < PICKUP_FX_CAPS.beacons) {
          slot = allocateBeacon(beacons.length);
        }
        slot ??= beacons.find((entry) => !entry.active);
        if (!slot) continue;
        slot.active = true;
        slot.ownerId = bonus.id;
      }
      ensureBeacon(slot, bonus);
      const color = bonusColor(bonus.type);
      const age = bonus.age ?? 0;
      const spin = bonus.spin ?? 0;
      const visible = bonus.visible !== false;
      const pulse = Math.sin(age * 5.0);
      const lifetime = bonus.lifetime ?? PICKUP_LIFETIME;
      const timerScale = lifetime >= BLINK_BELOW
        ? 1
        : Math.max(0, Math.min(1, lifetime / BLINK_BELOW));
      const ringScale = Math.max(0.001, timerScale * (0.92 + 0.18 * pulse));
      const ringOpacity = 0.5 + 0.12 * pulse;
      const spireScaleY = 0.9 + 0.2 * pulse;
      const spireOpacity = 0.22 + 0.08 * pulse;
      const magnet = magnetPull(player, bonus);
      const slideX = magnet.distance > 0.0001 ? (magnet.dx / magnet.distance) * magnet.offset : 0;
      const slideZ = magnet.distance > 0.0001 ? (magnet.dz / magnet.distance) * magnet.offset : 0;
      const emblemY = 0.9 + (bonus.bob ?? 0) * 0.6 + dropLift(age);
      const leanX = magnet.lean * 0.35 * (magnet.distance > 0.0001 ? magnet.dz / magnet.distance : 0);
      const leanZ = magnet.lean * 0.35 * (magnet.distance > 0.0001 ? magnet.dx / magnet.distance : 0);
      const iconVisible = visible && pickupIconTexture(bonus.type) != null;
      slot.timerScale = timerScale;
      slot.magnet = magnet;

      if (setPosition(slot.root, bonus.x, groundTop, bonus.y)) changed = true;
      if (setPosition(slot.emblem, slideX, emblemY, slideZ)) changed = true;
      if (setEuler(slot.emblem, PLATE_TILT + leanX, spin, leanZ)) changed = true;
      if (setVisible(slot.plate, visible)) changed = true;
      if (setVisible(slot.icon, iconVisible)) changed = true;
      if (setScale(slot.ring, ringScale, 1, ringScale)) changed = true;
      if (setMaterialAppearance(slot.ring.material, slot.ringState, color, color, 1.8 + 0.4 * pulse, ringOpacity)) changed = true;
      if (setVisible(slot.ring, visible)) changed = true;
      if (setScale(slot.spire, 1, spireScaleY, 1)) changed = true;
      if (setMaterialAppearance(slot.spire.material, slot.spireState, color, color, 2.2 + 0.5 * pulse, spireOpacity)) changed = true;
      if (setVisible(slot.spire, visible)) changed = true;
    }
    return changed;
  }

  function syncBursts(dt) {
    let changed = false;
    for (const slot of bursts) {
      if (!slot.active) continue;
      if (dt > 0) slot.age += dt;
      if (slot.age >= slot.duration) {
        if (hideBurst(slot)) changed = true;
      } else if (dt > 0) {
        if (poseBurst(slot)) changed = true;
      }
    }
    return changed;
  }

  function syncProtection(player, dt) {
    if (!player || player.active === false || !(player.invincible > 0)) {
      return hideProtection();
    }
    const mode = player.invincibleSource === "pickup"
      ? "pickup"
      : player.invincibleSource === "hit"
        ? "hit"
        : "spawn";
    const style = PROTECTION_STYLES[mode];
    const rig = ensureProtection();
    rig.active = true;
    protectionMode = mode;
    if (dt > 0) protectionPhase += dt;

    let changed = false;
    const warning = style.warnBelow > 0 && player.invincible <= style.warnBelow;
    const waveHz = warning ? style.warnHz : style.pulseHz;
    const waveFloor = warning ? style.warnFloor : style.pulseFloor;
    const wave = 0.5 + 0.5 * Math.cos(protectionPhase * Math.PI * 2 * waveHz);
    const alphaScale = waveFloor + (1 - waveFloor) * wave;

    const pulse = 1 + 0.06 * Math.sin(protectionPhase * 4.5);
    const haloScale = style.haloScale * pulse;
    if (setPosition(rig.halo, player.x, groundTop + 0.06, player.y)) changed = true;
    if (setScale(rig.halo, haloScale, 1, haloScale)) changed = true;
    if (setRotationY(rig.halo, protectionPhase * 0.7)) changed = true;
    if (
      setMaterialAppearance(
        rig.halo.material,
        rig.haloState,
        style.haloColor,
        style.haloEmissive,
        style.haloIntensity,
        style.haloOpacity * alphaScale,
      )
    ) {
      changed = true;
    }
    if (showProtection(rig.halo, true)) changed = true;

    const orbit = protectionPhase * style.orbitSpeed;
    for (let i = 0; i < rig.arcs.length; i += 1) {
      const arc = rig.arcs[i];
      const useArc = style.arcCount === 4 || (style.arcCount === 2 && i % 2 === 0);
      if (!useArc) {
        if (showProtection(arc.mesh, false)) changed = true;
        continue;
      }
      const angle = orbit + (i * Math.PI) / 2;
      const ax = player.x + Math.sin(angle) * style.arcRadius;
      const az = player.y + Math.cos(angle) * style.arcRadius;
      if (setPosition(arc.mesh, ax, groundTop + style.arcHeight, az)) changed = true;
      if (setScale(arc.mesh, style.arcScaleX, style.arcScaleY, style.arcScaleZ)) changed = true;
      if (setRotationY(arc.mesh, angle)) changed = true;
      if (
        setMaterialAppearance(
          arc.mesh.material,
          arc.state,
          style.arcColor,
          style.arcEmissive,
          style.arcIntensity,
          style.arcOpacity * alphaScale,
        )
      ) {
        changed = true;
      }
      if (showProtection(arc.mesh, true)) changed = true;
    }
    return changed;
  }

  function syncFrosts(enemies) {
    let changed = false;
    const frozenList = enemies.filter((enemy) => enemy.alive && enemy.frozen);
    const frozenIds = new Set(frozenList.map((enemy) => enemy.id));
    for (const slot of frosts) {
      if (slot.active && !frozenIds.has(slot.enemyId)) {
        if (hideFrost(slot)) changed = true;
      }
    }
    for (const enemy of frozenList) {
      let slot = frosts.find((entry) => entry.active && entry.enemyId === enemy.id);
      if (!slot) {
        slot = frosts.find((entry) => !entry.active);
        if (!slot && frosts.length < PICKUP_FX_CAPS.frost) {
          slot = allocateFrost(frosts.length);
        }
        if (!slot) continue;
        slot.active = true;
        slot.enemyId = enemy.id;
      }
      const yaw = facingYaw(enemy.direction.x, enemy.direction.y);
      if (setPosition(slot.pad, enemy.x, groundTop + 0.05, enemy.y)) changed = true;
      if (setRotationY(slot.pad, yaw)) changed = true;
      if (setVisible(slot.pad, true)) changed = true;
      if (setPosition(slot.collar, enemy.x, groundTop + 0.24, enemy.y)) changed = true;
      if (setRotationY(slot.collar, yaw)) changed = true;
      if (setVisible(slot.collar, true)) changed = true;
    }
    return changed;
  }

  function syncCarriers(enemies, time = 0) {
    let changed = false;
    const carrierList = enemies.filter((enemy) => enemy.alive && enemy.carrier);
    const carrierIds = new Set(carrierList.map((enemy) => enemy.id));
    for (const slot of carriers) {
      if (slot.active && !carrierIds.has(slot.enemyId)) {
        if (hideCarrier(slot)) changed = true;
      }
    }
    for (const enemy of carrierList) {
      let slot = carriers.find((entry) => entry.active && entry.enemyId === enemy.id);
      if (!slot) {
        slot = carriers.find((entry) => !entry.active);
        if (!slot && carriers.length < PICKUP_FX_CAPS.carriers) {
          slot = allocateCarrier(carriers.length);
        }
        if (!slot) continue;
        slot.active = true;
        slot.enemyId = enemy.id;
      }
      const direction = enemy.direction ?? { x: 0, y: 1 };
      const yaw = facingYaw(direction.x, direction.y);
      const pulse = 0.5 + 0.5 * Math.sin((time ?? 0) * 6 + slot.index * 0.7);
      const scale = 1 + 0.12 * pulse;
      const color = bonusColor(enemy.carrier);
      if (setPosition(slot.mesh, enemy.x, groundTop + 0.09, enemy.y)) changed = true;
      if (setRotationY(slot.mesh, yaw)) changed = true;
      if (setScale(slot.mesh, scale, 1, scale)) changed = true;
      if (setMaterialAppearance(slot.mesh.material, slot.state, color, color, 1.6 + 0.8 * pulse, 0.45 + 0.2 * pulse)) changed = true;
      if (setVisible(slot.mesh, true)) changed = true;
    }
    return changed;
  }

  function liveCounts() {
    const liveBeacons = beacons.filter((slot) => slot.active).length;
    const liveBursts = bursts.filter((slot) => slot.active).length;
    const liveCarriers = carriers.filter((slot) => slot.active).length;
    const liveProtection = protection?.active ? 1 : 0;
    const liveFrost = frosts.filter((slot) => slot.active).length;
    const visibleProtectionLeaves = protection?.active
      ? (protection.halo.visible ? 1 : 0) + protection.arcs.filter((arc) => arc.mesh.visible).length
      : 0;
    const totalSlots = liveBeacons + liveBursts + liveCarriers + liveProtection + liveFrost;
    const totalLeaves = liveBeacons * LEAVES_PER_BEACON
      + liveBursts * LEAVES_PER_BURST
      + liveCarriers * LEAVES_PER_CARRIER
      + visibleProtectionLeaves
      + liveFrost * LEAVES_PER_FROST;
    return {
      beacons: liveBeacons,
      bursts: liveBursts,
      carriers: liveCarriers,
      protection: liveProtection,
      frost: liveFrost,
      totalSlots,
      totalLeaves,
    };
  }

  function updatePeak() {
    const live = liveCounts();
    if (live.beacons > peak.beacons) peak.beacons = live.beacons;
    if (live.bursts > peak.bursts) peak.bursts = live.bursts;
    if (live.carriers > peak.carriers) peak.carriers = live.carriers;
    if (live.protection > peak.protection) peak.protection = live.protection;
    if (live.frost > peak.frost) peak.frost = live.frost;
    if (live.totalSlots > peak.totalSlots) peak.totalSlots = live.totalSlots;
    if (live.totalLeaves > peak.totalLeaves) peak.totalLeaves = live.totalLeaves;
  }

  function sync(slice, dt = 0) {
    if (!slice) return false;
    let changed = false;
    if (syncBeacons(slice.bonuses ?? [], slice.player)) changed = true;
    if (syncBursts(dt)) changed = true;
    if (syncProtection(slice.player, dt)) changed = true;
    if (syncCarriers(slice.enemies ?? [], slice.time ?? 0)) changed = true;
    if (syncFrosts(slice.enemies ?? [])) changed = true;
    updatePeak();
    return changed;
  }

  function clear() {
    for (const slot of beacons) hideBeacon(slot);
    for (const slot of bursts) hideBurst(slot);
    for (const slot of carriers) hideCarrier(slot);
    for (const slot of frosts) hideFrost(slot);
    hideProtection();
    protectionPhase = 0;
    resetPeak();
  }

  function prepareFrosts(count) {
    while (frosts.length < Math.min(count, PICKUP_FX_CAPS.frost)) hideFrost(allocateFrost(frosts.length));
  }

  function prepare() {
    for (const type of ["shield", "rapid-fire", "support-charge", "shield", "rapid-fire"]) {
      const slot = allocateBeacon(beacons.length);
      ensureBeacon(slot, { type });
      hideBeacon(slot);
    }
    hideBurst(allocateBurst(bursts.length));
    for (let i = 0; i < 2; i += 1) hideCarrier(allocateCarrier(carriers.length));
    const { halo, arcs } = ensureProtection();
    for (const mesh of [halo, ...arcs.map((arc) => arc.mesh)]) stow(scene, mesh);
  }

  function resetPeak() {
    peak.beacons = 0;
    peak.bursts = 0;
    peak.carriers = 0;
    peak.protection = 0;
    peak.frost = 0;
    peak.totalSlots = 0;
    peak.totalLeaves = 0;
  }

  function snapshot() {
    const live = liveCounts();
    return {
      capacity: {
        beacons: PICKUP_FX_CAPS.beacons,
        bursts: PICKUP_FX_CAPS.bursts,
        carriers: PICKUP_FX_CAPS.carriers,
        protection: PICKUP_FX_CAPS.protection,
        frost: PICKUP_FX_CAPS.frost,
        totalSlots: PICKUP_FX_CAPS.beacons + PICKUP_FX_CAPS.bursts + PICKUP_FX_CAPS.carriers + PICKUP_FX_CAPS.protection + PICKUP_FX_CAPS.frost,
        totalLeaves: PICKUP_FX_CAPS.beacons * LEAVES_PER_BEACON
          + PICKUP_FX_CAPS.bursts * LEAVES_PER_BURST
          + PICKUP_FX_CAPS.carriers * LEAVES_PER_CARRIER
          + PICKUP_FX_CAPS.protection * LEAVES_PER_PROTECTION
          + PICKUP_FX_CAPS.frost * LEAVES_PER_FROST,
      },
      allocated: {
        beacons: beacons.length,
        bursts: bursts.length,
        carriers: carriers.length,
        protection: protection ? 1 : 0,
        frost: frosts.length,
        totalSlots: beacons.length + bursts.length + carriers.length + (protection ? 1 : 0) + frosts.length,
        totalLeaves: beacons.length * LEAVES_PER_BEACON
          + bursts.length * LEAVES_PER_BURST
          + carriers.length * LEAVES_PER_CARRIER
          + (protection ? LEAVES_PER_PROTECTION : 0)
          + frosts.length * LEAVES_PER_FROST,
      },
      live,
      peak: { ...peak },
      protectionMode,
      activeBeacons: beacons
        .filter((slot) => slot.active)
        .map((slot) => ({
          id: slot.ownerId,
          type: slot.bonusType,
          category: slot.category,
          visible: slot.root?.visible ?? false,
          meshCount: slot.root ? 4 : 0,
          timerScale: slot.timerScale ?? 1,
          magnet: slot.magnet ?? null,
          plateEntity: slot.plate?._serverId ?? null,
          iconEntity: slot.icon?._serverId ?? null,
          ringEntity: slot.ring?._serverId ?? null,
          spireEntity: slot.spire?._serverId ?? null,
        })),
      activeBursts: bursts
        .filter((slot) => slot.active)
        .map((slot) => ({
          type: slot.bonusType,
          age: slot.age,
          duration: slot.duration,
          x: slot.x,
          y: slot.y,
          waveEntity: slot.wave._serverId ?? null,
          iconEntity: slot.icon?._serverId ?? null,
        })),
      carrierEnemies: carriers
        .filter((slot) => slot.active)
        .map((slot) => ({
          id: slot.enemyId,
          meshEntity: slot.mesh._serverId ?? null,
        })),
      frozenEnemies: frosts
        .filter((slot) => slot.active)
        .map((slot) => ({
          id: slot.enemyId,
          padEntity: slot.pad._serverId ?? null,
          collarEntity: slot.collar._serverId ?? null,
        })),
      pointLights: 0,
    };
  }

  return {
    triggerEvents,
    triggerCollectBurst,
    sync,
    clear,
    prepareFrosts,
    prepare,
    resetPeak,
    snapshot,
  };
}
