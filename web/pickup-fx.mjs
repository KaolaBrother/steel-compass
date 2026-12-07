import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { BONUS_VISUALS } from "../slice/game-slice.mjs";
import { flatCardGeometry, uv2BoxGeometry } from "./fx-cards.mjs";
import { facingYaw } from "./tank-models.mjs";

export const PICKUP_FX_CAPS = Object.freeze({
  beacons: 6,
  bursts: 4,
  protection: 1,
  frost: 8,
});

export const PICKUP_FX_EVENT_TYPES = Object.freeze(["bonus-collected"]);

const LEAVES_PER_BEACON = 2;
const LEAVES_PER_BURST = 5;
const LEAVES_PER_PROTECTION = 5;
const LEAVES_PER_FROST = 2;

const BURST_DURATION = 0.55;
const SPARK_ANGLES = Object.freeze([Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]);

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
  return BONUS_VISUALS[type]?.color ?? 0xffffff;
}

export function createPickupFx(scene, options = {}) {
  const groundTop = options.groundTop ?? -0.55;
  const beaconPadGeometry = flatCardGeometry(1.75, 1.75);
  const beaconSpireGeometry = uv2BoxGeometry(0.18, 1.45, 0.18);
  const burstWaveGeometry = flatCardGeometry(1.4, 1.4);
  const burstSparkGeometry = uv2BoxGeometry(0.24, 0.24, 0.24);
  const haloGeometry = flatCardGeometry(2.7, 2.7);
  const arcGeometry = uv2BoxGeometry(1.15, 0.52, 0.16);
  const frostPadGeometry = flatCardGeometry(2.35, 2.35);
  const frostCollarGeometry = uv2BoxGeometry(2.08, 0.4, 2.28);

  const beacons = [];
  const bursts = [];
  const frosts = [];
  let protection = null;
  let protectionMode = "none";
  let protectionPhase = 0;
  let burstSeq = 0;

  const peak = {
    beacons: 0,
    bursts: 0,
    protection: 0,
    frost: 0,
    totalSlots: 0,
    totalLeaves: 0,
  };

  function allocateBeacon(index) {
    const padMat = new MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 1.6,
      transparent: true,
      opacity: 0.54,
      roughness: 0.35,
    });
    const spireMat = new MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 1.9,
      transparent: true,
      opacity: 0.44,
      roughness: 0.35,
    });
    const pad = fxMesh(`fx:pickup:beacon:pad:${index}`, beaconPadGeometry, padMat);
    const spire = fxMesh(`fx:pickup:beacon:spire:${index}`, beaconSpireGeometry, spireMat);
    scene.add(pad);
    scene.add(spire);
    const slot = {
      index,
      active: false,
      ownerId: null,
      bonusType: null,
      pad,
      spire,
      padState: { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.6, opacity: 0.54 },
      spireState: { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.9, opacity: 0.44 },
    };
    beacons.push(slot);
    return slot;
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
    scene.add(wave);
    const sparks = [];
    for (let i = 0; i < SPARK_ANGLES.length; i += 1) {
      const sparkMat = new MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 2.6,
        roughness: 0.25,
      });
      const mesh = fxMesh(`fx:pickup:burst:spark:${index}:${i}`, burstSparkGeometry, sparkMat);
      scene.add(mesh);
      sparks.push({
        mesh,
        angle: SPARK_ANGLES[i],
        state: { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.6, opacity: null },
      });
    }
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
    scene.add(halo);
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
      scene.add(mesh);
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
    scene.add(pad);
    scene.add(collar);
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

  function hideBeacon(slot) {
    let changed = false;
    if (setVisible(slot.pad, false)) changed = true;
    if (setVisible(slot.spire, false)) changed = true;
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
    slot.active = false;
    slot.bonusType = null;
    return changed;
  }

  function hideProtection() {
    protectionMode = "none";
    if (!protection) return false;
    let changed = false;
    if (setVisible(protection.halo, false)) changed = true;
    for (const arc of protection.arcs) {
      if (setVisible(arc.mesh, false)) changed = true;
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

  function syncBeacons(bonuses) {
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
        slot = beacons.find((entry) => !entry.active);
        if (!slot && beacons.length < PICKUP_FX_CAPS.beacons) {
          slot = allocateBeacon(beacons.length);
        }
        if (!slot) continue;
        slot.active = true;
        slot.ownerId = bonus.id;
      }
      slot.bonusType = bonus.type;
      const color = bonusColor(bonus.type);
      const age = bonus.age ?? 0;
      const pulse = Math.sin(age * 5.0);
      const padScale = 0.96 + 0.16 * pulse;
      const spireScaleY = 0.88 + 0.18 * pulse;
      const visible = bonus.visible !== false;
      const padOpacity = 0.5 + 0.08 * pulse;
      const spireOpacity = 0.42 + 0.08 * pulse;

      if (setPosition(slot.pad, bonus.x, groundTop + 0.04, bonus.y)) changed = true;
      if (setScale(slot.pad, padScale, 1, padScale)) changed = true;
      if (setRotationY(slot.pad, -(bonus.spin ?? 0) * 0.5)) changed = true;
      if (setMaterialAppearance(slot.pad.material, slot.padState, color, color, 1.6, padOpacity)) changed = true;
      if (setVisible(slot.pad, visible)) changed = true;

      if (setPosition(slot.spire, bonus.x, groundTop + 0.85, bonus.y)) changed = true;
      if (setScale(slot.spire, 1, spireScaleY, 1)) changed = true;
      if (setRotationY(slot.spire, bonus.spin ?? 0)) changed = true;
      if (setMaterialAppearance(slot.spire.material, slot.spireState, color, color, 1.9, spireOpacity)) changed = true;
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
    if (setVisible(rig.halo, true)) changed = true;

    const orbit = protectionPhase * style.orbitSpeed;
    for (let i = 0; i < rig.arcs.length; i += 1) {
      const arc = rig.arcs[i];
      const useArc = style.arcCount === 4 || (style.arcCount === 2 && i % 2 === 0);
      if (!useArc) {
        if (setVisible(arc.mesh, false)) changed = true;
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
      if (setVisible(arc.mesh, true)) changed = true;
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

  function liveCounts() {
    const liveBeacons = beacons.filter((slot) => slot.active).length;
    const liveBursts = bursts.filter((slot) => slot.active).length;
    const liveProtection = protection?.active ? 1 : 0;
    const liveFrost = frosts.filter((slot) => slot.active).length;
    const visibleProtectionLeaves = protection?.active
      ? (protection.halo.visible ? 1 : 0) + protection.arcs.filter((arc) => arc.mesh.visible).length
      : 0;
    const totalSlots = liveBeacons + liveBursts + liveProtection + liveFrost;
    const totalLeaves = liveBeacons * LEAVES_PER_BEACON
      + liveBursts * LEAVES_PER_BURST
      + visibleProtectionLeaves
      + liveFrost * LEAVES_PER_FROST;
    return {
      beacons: liveBeacons,
      bursts: liveBursts,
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
    if (live.protection > peak.protection) peak.protection = live.protection;
    if (live.frost > peak.frost) peak.frost = live.frost;
    if (live.totalSlots > peak.totalSlots) peak.totalSlots = live.totalSlots;
    if (live.totalLeaves > peak.totalLeaves) peak.totalLeaves = live.totalLeaves;
  }

  function sync(slice, dt = 0) {
    if (!slice) return false;
    let changed = false;
    if (syncBeacons(slice.bonuses ?? [])) changed = true;
    if (syncBursts(dt)) changed = true;
    if (syncProtection(slice.player, dt)) changed = true;
    if (syncFrosts(slice.enemies ?? [])) changed = true;
    updatePeak();
    return changed;
  }

  function clear() {
    for (const slot of beacons) {
      scene.remove(slot.pad);
      scene.remove(slot.spire);
    }
    beacons.length = 0;
    for (const slot of bursts) {
      scene.remove(slot.wave);
      for (const spark of slot.sparks) scene.remove(spark.mesh);
    }
    bursts.length = 0;
    if (protection) {
      scene.remove(protection.halo);
      for (const arc of protection.arcs) scene.remove(arc.mesh);
      protection = null;
    }
    for (const slot of frosts) {
      scene.remove(slot.pad);
      scene.remove(slot.collar);
    }
    frosts.length = 0;
    protectionMode = "none";
    protectionPhase = 0;
    resetPeak();
  }

  function resetPeak() {
    peak.beacons = 0;
    peak.bursts = 0;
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
        protection: PICKUP_FX_CAPS.protection,
        frost: PICKUP_FX_CAPS.frost,
        totalSlots: PICKUP_FX_CAPS.beacons + PICKUP_FX_CAPS.bursts + PICKUP_FX_CAPS.protection + PICKUP_FX_CAPS.frost,
        totalLeaves: PICKUP_FX_CAPS.beacons * LEAVES_PER_BEACON
          + PICKUP_FX_CAPS.bursts * LEAVES_PER_BURST
          + PICKUP_FX_CAPS.protection * LEAVES_PER_PROTECTION
          + PICKUP_FX_CAPS.frost * LEAVES_PER_FROST,
      },
      allocated: {
        beacons: beacons.length,
        bursts: bursts.length,
        protection: protection ? 1 : 0,
        frost: frosts.length,
        totalSlots: beacons.length + bursts.length + (protection ? 1 : 0) + frosts.length,
        totalLeaves: beacons.length * LEAVES_PER_BEACON
          + bursts.length * LEAVES_PER_BURST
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
          visible: slot.pad.visible,
          padEntity: slot.pad._serverId ?? null,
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
    resetPeak,
    snapshot,
  };
}
