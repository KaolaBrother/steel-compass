import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { BOUNDARY_INNER_FACE } from "../slice/game-slice.mjs";
import { flatRingGeometry, uv2BoxGeometry } from "./fx-cards.mjs";
import { facingYaw } from "./tank-models.mjs";

export const TELEGRAPH_CANOPY_CLEAR_Y = 1.85;
export const TELEGRAPH_RAIL_MAX_WIDTH = 0.24;
export const TELEGRAPH_RAIL_MIN_WIDTH = 0.12;

const LANE_START_OFFSET = 1.1;
const CHEVRON_ANGLE = 0.62;
const BULWARK_PLATE_OFFSET = 1.18;
const MORTAR_GROUND_RING_SCALE = 1.3;

const MATERIAL_DEFS = Object.freeze({
  mortarOuter: Object.freeze({
    color: 0xffa030,
    emissive: 0xff7000,
    emissiveIntensity: 2.5,
    transparent: true,
    opacity: 0.85,
    roughness: 0.4,
  }),
  mortarInner: Object.freeze({
    color: 0xffe8a0,
    emissive: 0xffb830,
    emissiveIntensity: 3.0,
    transparent: true,
    opacity: 0.9,
    roughness: 0.35,
  }),
  mortarCanopy: Object.freeze({
    color: 0xffc060,
    emissive: 0xff8818,
    emissiveIntensity: 2.8,
    transparent: true,
    opacity: 0.72,
    roughness: 0.35,
  }),
  railBeam: Object.freeze({
    color: 0x60d0ff,
    emissive: 0x1ca0ff,
    emissiveIntensity: 2.6,
    transparent: true,
    opacity: 0.78,
    roughness: 0.35,
  }),
  railCanopy: Object.freeze({
    color: 0xd8f4ff,
    emissive: 0x48b8ff,
    emissiveIntensity: 3.0,
    transparent: true,
    opacity: 0.68,
    roughness: 0.3,
  }),
  railTip: Object.freeze({
    color: 0xffffff,
    emissive: 0x78dcff,
    emissiveIntensity: 3.4,
    transparent: true,
    opacity: 0.95,
    roughness: 0.25,
  }),
  guardPip: Object.freeze({
    color: 0xfff0a8,
    emissive: 0xffc838,
    emissiveIntensity: 3.4,
    transparent: true,
    opacity: 0.95,
    roughness: 0.25,
  }),
  bulwarkPlate: Object.freeze({
    color: 0xffc870,
    emissive: 0xff8820,
    emissiveIntensity: 2.7,
    transparent: true,
    opacity: 0.88,
    roughness: 0.35,
  }),
  bulwarkClamp: Object.freeze({
    color: 0xfff5d6,
    emissive: 0xffb840,
    emissiveIntensity: 3.3,
    transparent: true,
    opacity: 0.95,
    roughness: 0.25,
  }),
  missileRing: Object.freeze({
    color: 0xff3020,
    emissive: 0xff1800,
    emissiveIntensity: 2.6,
    transparent: true,
    opacity: 0.85,
    roughness: 0.4,
  }),
  missileMarker: Object.freeze({
    color: 0xff4030,
    emissive: 0xff2000,
    emissiveIntensity: 3.0,
    transparent: true,
    opacity: 1.0,
    roughness: 0.3,
  }),
});

export function railLaneLength(enemy, direction, boundaryFace = BOUNDARY_INNER_FACE) {
  let best = Infinity;
  if (direction.x > 0) best = Math.min(best, (boundaryFace - enemy.x) / direction.x);
  else if (direction.x < 0) best = Math.min(best, (-boundaryFace - enemy.x) / direction.x);
  if (direction.y > 0) best = Math.min(best, (boundaryFace - enemy.y) / direction.y);
  else if (direction.y < 0) best = Math.min(best, (-boundaryFace - enemy.y) / direction.y);
  return Math.max(0.5, best - LANE_START_OFFSET);
}

function pulseOf(remaining, duration) {
  const safeDuration = Math.max(0.001, duration);
  const fraction = Math.max(0, Math.min(1, remaining / safeDuration));
  const elapsed = Math.max(0, safeDuration - remaining);
  return {
    fraction,
    progress: 1 - fraction,
    pulse: 1 - Math.abs(1 - ((elapsed * (4 + (1 - fraction) * 8)) % 2)),
  };
}

function isTelegraphedAttack(attack) {
  if (!attack) return false;
  if (attack.stage === "aim") return true;
  if (attack.kind === "guard-double" && attack.stage === "volley") return true;
  return false;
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

function setOpacity(material, opacity) {
  if (material.opacity !== opacity) {
    material.opacity = opacity;
    return true;
  }
  return false;
}

export function createTelegraphFx(scene, options = {}) {
  const groundTop = options.groundTop ?? -0.55;
  const canopyClearY = options.canopyClearY ?? TELEGRAPH_CANOPY_CLEAR_Y;
  const materials = new Map();
  const meshes = new Map();

  let state = {
    mode: "none",
    enemy: null,
    encounter: null,
    attackKind: null,
    attackStage: null,
    frozen: false,
    progress: 0,
    remaining: null,
    duration: null,
    position: null,
    direction: null,
    laneLength: null,
    doubleShotPips: 0,
    missileWarning: false,
  };

  function material(key) {
    let cached = materials.get(key);
    if (!cached) {
      cached = new MeshStandardMaterial(MATERIAL_DEFS[key]);
      materials.set(key, cached);
    }
    return cached;
  }

  function ensureMesh(key, geometry, materialKey) {
    let mesh = meshes.get(key);
    if (!mesh) {
      mesh = new Mesh(geometry, material(materialKey));
      mesh.name = `fx:telegraph:${key}`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.visible = false;
      meshes.set(key, mesh);
      scene.add(mesh);
    }
    return mesh;
  }

  function hideAllExcept(keep) {
    let dirty = false;
    for (const [key, mesh] of meshes) {
      if (keep.has(key)) continue;
      if (setVisible(mesh, false)) dirty = true;
    }
    return dirty;
  }

  function poseMortar(enemy, attack, keep) {
    let dirty = false;
    const { fraction, progress, pulse } = pulseOf(attack.remaining, attack.duration);
    const x = attack.aim.x;
    const z = attack.aim.y;

    const outer = ensureMesh("mortarOuter", flatRingGeometry(1, 0.85, 32), "mortarOuter");
    const inner = ensureMesh("mortarInner", flatRingGeometry(1, 0.78, 32), "mortarInner");
    const canopy = ensureMesh("mortarCanopy", flatRingGeometry(1, 0.88, 32), "mortarCanopy");
    const drop = ensureMesh("mortarDrop", uv2BoxGeometry(1, 1, 1), "mortarInner");
    keep.add("mortarOuter");
    keep.add("mortarInner");
    keep.add("mortarCanopy");
    keep.add("mortarDrop");

    if (setVisible(outer, true)) dirty = true;
    if (setPosition(outer, x, groundTop + 0.06, z)) dirty = true;
    if (setScale(outer, MORTAR_GROUND_RING_SCALE, 1, MORTAR_GROUND_RING_SCALE)) dirty = true;
    if (setOpacity(outer.material, 0.55 + pulse * 0.35)) dirty = true;

    const innerRadius = 0.18 + fraction * 0.74;
    if (setVisible(inner, true)) dirty = true;
    if (setPosition(inner, x, groundTop + 0.08, z)) dirty = true;
    if (setScale(inner, innerRadius, 1, innerRadius)) dirty = true;
    if (setOpacity(inner.material, 0.65 + pulse * 0.35)) dirty = true;

    if (setVisible(canopy, true)) dirty = true;
    if (setPosition(canopy, x, canopyClearY, z)) dirty = true;
    if (setScale(canopy, 0.94, 1, 0.94)) dirty = true;
    if (setOpacity(canopy.material, 0.5 + pulse * 0.35)) dirty = true;

    if (setVisible(drop, true)) dirty = true;
    if (setPosition(drop, x, canopyClearY + 0.1 + fraction * 0.65, z)) dirty = true;
    if (setScale(drop, 0.24, 0.24, 0.24)) dirty = true;
    if (setRotationY(drop, Math.PI / 4)) dirty = true;

    state = {
      mode: "mortar",
      enemy: enemy.id,
      encounter: enemy.encounter ?? null,
      attackKind: attack.kind,
      attackStage: attack.stage,
      frozen: enemy.frozen === true,
      progress,
      remaining: attack.remaining,
      duration: attack.duration,
      position: { x, y: z },
      direction: null,
      laneLength: null,
      doubleShotPips: 0,
      missileWarning: false,
    };
    return dirty;
  }

  function poseRailLane(enemy, attack, keep) {
    let dirty = false;
    const { fraction, progress, pulse } = pulseOf(attack.remaining, attack.duration);
    const dir = attack.direction ?? enemy.direction;
    const len = railLaneLength(enemy, dir);
    const yaw = facingYaw(dir.x, dir.y);
    const rightX = -dir.y;
    const rightZ = dir.x;
    const midDist = LANE_START_OFFSET + len / 2;
    const midX = enemy.x + dir.x * midDist;
    const midZ = enemy.y + dir.y * midDist;
    const beamWidth = TELEGRAPH_RAIL_MIN_WIDTH + fraction * (TELEGRAPH_RAIL_MAX_WIDTH - TELEGRAPH_RAIL_MIN_WIDTH);
    const canopyWidth = Math.max(0.1, beamWidth * 0.65);

    const groundBeam = ensureMesh("railGround", uv2BoxGeometry(1, 1, 1), "railBeam");
    const canopyBeam = ensureMesh("railCanopy", uv2BoxGeometry(1, 1, 1), "railCanopy");
    const tipLeft = ensureMesh("railTipLeft", uv2BoxGeometry(1, 1, 1), "railTip");
    const tipRight = ensureMesh("railTipRight", uv2BoxGeometry(1, 1, 1), "railTip");
    const sweepLeft = ensureMesh("railSweepLeft", uv2BoxGeometry(1, 1, 1), "railTip");
    const sweepRight = ensureMesh("railSweepRight", uv2BoxGeometry(1, 1, 1), "railTip");
    keep.add("railGround");
    keep.add("railCanopy");
    keep.add("railTipLeft");
    keep.add("railTipRight");
    keep.add("railSweepLeft");
    keep.add("railSweepRight");

    if (setVisible(groundBeam, true)) dirty = true;
    if (setPosition(groundBeam, midX, groundTop + 0.08, midZ)) dirty = true;
    if (setScale(groundBeam, beamWidth, 0.05, len)) dirty = true;
    if (setRotationY(groundBeam, yaw)) dirty = true;
    if (setOpacity(groundBeam.material, 0.45 + pulse * 0.4)) dirty = true;

    if (setVisible(canopyBeam, true)) dirty = true;
    if (setPosition(canopyBeam, midX, canopyClearY, midZ)) dirty = true;
    if (setScale(canopyBeam, canopyWidth, 0.04, len)) dirty = true;
    if (setRotationY(canopyBeam, yaw)) dirty = true;
    if (setOpacity(canopyBeam.material, 0.42 + pulse * 0.36)) dirty = true;

    const tipDist = LANE_START_OFFSET + Math.max(0.4, len - 0.25);
    const tipBack = tipDist - 0.28;
    const tipOffset = 0.2;
    if (setVisible(tipLeft, true)) dirty = true;
    if (setPosition(tipLeft, enemy.x + dir.x * tipBack - rightX * tipOffset, canopyClearY + 0.03, enemy.y + dir.y * tipBack - rightZ * tipOffset)) dirty = true;
    if (setScale(tipLeft, 0.12, 0.07, 0.68)) dirty = true;
    if (setRotationY(tipLeft, yaw - CHEVRON_ANGLE)) dirty = true;
    if (setOpacity(tipLeft.material, 0.65 + pulse * 0.35)) dirty = true;

    if (setVisible(tipRight, true)) dirty = true;
    if (setPosition(tipRight, enemy.x + dir.x * tipBack + rightX * tipOffset, canopyClearY + 0.03, enemy.y + dir.y * tipBack + rightZ * tipOffset)) dirty = true;
    if (setScale(tipRight, 0.12, 0.07, 0.68)) dirty = true;
    if (setRotationY(tipRight, yaw + CHEVRON_ANGLE)) dirty = true;

    const sweepStart = LANE_START_OFFSET + 0.35;
    const sweepEnd = Math.max(sweepStart, tipDist - 0.45);
    const sweepDist = sweepStart + progress * (sweepEnd - sweepStart);
    const sweepBack = sweepDist - 0.2;
    const sweepOffset = 0.16;
    if (setVisible(sweepLeft, true)) dirty = true;
    if (setPosition(sweepLeft, enemy.x + dir.x * sweepBack - rightX * sweepOffset, canopyClearY + 0.05, enemy.y + dir.y * sweepBack - rightZ * sweepOffset)) dirty = true;
    if (setScale(sweepLeft, 0.1, 0.06, 0.5)) dirty = true;
    if (setRotationY(sweepLeft, yaw - CHEVRON_ANGLE)) dirty = true;

    if (setVisible(sweepRight, true)) dirty = true;
    if (setPosition(sweepRight, enemy.x + dir.x * sweepBack + rightX * sweepOffset, canopyClearY + 0.05, enemy.y + dir.y * sweepBack + rightZ * sweepOffset)) dirty = true;
    if (setScale(sweepRight, 0.1, 0.06, 0.5)) dirty = true;
    if (setRotationY(sweepRight, yaw + CHEVRON_ANGLE)) dirty = true;

    let doubleShotPips = 0;
    if (attack.kind === "guard-double") {
      const remainingShots = Array.isArray(attack.shots)
        ? attack.shots.length
        : (attack.stage === "volley" ? 1 : 2);
      doubleShotPips = Math.max(0, Math.min(2, remainingShots));
      const pipForward = 0.85;
      const pipSpread = 0.52;
      const pipY = canopyClearY + 0.22;
      if (doubleShotPips >= 2) {
        const pipLeft = ensureMesh("guardPipLeft", uv2BoxGeometry(1, 1, 1), "guardPip");
        keep.add("guardPipLeft");
        if (setVisible(pipLeft, true)) dirty = true;
        if (setPosition(pipLeft, enemy.x + dir.x * pipForward - rightX * pipSpread, pipY, enemy.y + dir.y * pipForward - rightZ * pipSpread)) dirty = true;
        if (setScale(pipLeft, 0.3, 0.3, 0.3)) dirty = true;
        if (setRotationY(pipLeft, yaw + Math.PI / 4)) dirty = true;
        if (setOpacity(pipLeft.material, 0.65 + pulse * 0.35)) dirty = true;
      }
      if (doubleShotPips >= 1) {
        const pipRight = ensureMesh("guardPipRight", uv2BoxGeometry(1, 1, 1), "guardPip");
        keep.add("guardPipRight");
        if (setVisible(pipRight, true)) dirty = true;
        if (setPosition(pipRight, enemy.x + dir.x * pipForward + rightX * pipSpread, pipY, enemy.y + dir.y * pipForward + rightZ * pipSpread)) dirty = true;
        if (setScale(pipRight, 0.3, 0.3, 0.3)) dirty = true;
        if (setRotationY(pipRight, yaw + Math.PI / 4)) dirty = true;
        if (setOpacity(pipRight.material, 0.65 + pulse * 0.35)) dirty = true;
      }
    }

    state = {
      mode: "rail",
      enemy: enemy.id,
      encounter: enemy.encounter ?? null,
      attackKind: attack.kind,
      attackStage: attack.stage,
      frozen: enemy.frozen === true,
      progress,
      remaining: attack.remaining,
      duration: attack.duration,
      position: { x: enemy.x, y: enemy.y },
      direction: { x: dir.x, y: dir.y },
      laneLength: len,
      doubleShotPips,
      missileWarning: false,
    };
    return dirty;
  }

  function poseBulwark(enemy, attack, keep) {
    let dirty = false;
    const { fraction, progress, pulse } = pulseOf(attack.remaining, attack.duration);
    const dir = attack.direction ?? enemy.direction;
    const yaw = facingYaw(dir.x, dir.y);
    const rightX = -dir.y;
    const rightZ = dir.x;
    const plateX = enemy.x + dir.x * BULWARK_PLATE_OFFSET;
    const plateZ = enemy.y + dir.y * BULWARK_PLATE_OFFSET;

    const plateBar = ensureMesh("bulwarkPlate", uv2BoxGeometry(1, 1, 1), "bulwarkPlate");
    const canopyBar = ensureMesh("bulwarkCanopy", uv2BoxGeometry(1, 1, 1), "bulwarkPlate");
    const centerPip = ensureMesh("bulwarkCenter", uv2BoxGeometry(1, 1, 1), "bulwarkClamp");
    const clampLeft = ensureMesh("bulwarkClampLeft", uv2BoxGeometry(1, 1, 1), "bulwarkClamp");
    const clampRight = ensureMesh("bulwarkClampRight", uv2BoxGeometry(1, 1, 1), "bulwarkClamp");
    keep.add("bulwarkPlate");
    keep.add("bulwarkCanopy");
    keep.add("bulwarkCenter");
    keep.add("bulwarkClampLeft");
    keep.add("bulwarkClampRight");

    if (setVisible(plateBar, true)) dirty = true;
    if (setPosition(plateBar, plateX, groundTop + 0.72, plateZ)) dirty = true;
    if (setScale(plateBar, 2.45, 0.18, 0.18)) dirty = true;
    if (setRotationY(plateBar, yaw)) dirty = true;
    if (setOpacity(plateBar.material, 0.55 + pulse * 0.35)) dirty = true;

    if (setVisible(canopyBar, true)) dirty = true;
    if (setPosition(canopyBar, plateX, canopyClearY, plateZ)) dirty = true;
    if (setScale(canopyBar, 2.2, 0.08, 0.14)) dirty = true;
    if (setRotationY(canopyBar, yaw)) dirty = true;

    if (setVisible(centerPip, true)) dirty = true;
    if (setPosition(centerPip, plateX + dir.x * 0.24, canopyClearY + 0.04, plateZ + dir.y * 0.24)) dirty = true;
    if (setScale(centerPip, 0.22, 0.14, 0.44)) dirty = true;
    if (setRotationY(centerPip, yaw)) dirty = true;
    if (setOpacity(centerPip.material, 0.65 + pulse * 0.35)) dirty = true;

    const clampOffset = 0.26 + fraction * 0.78;
    if (setVisible(clampLeft, true)) dirty = true;
    if (setPosition(clampLeft, plateX - rightX * clampOffset, canopyClearY + 0.08, plateZ - rightZ * clampOffset)) dirty = true;
    if (setScale(clampLeft, 0.18, 0.2, 0.32)) dirty = true;
    if (setRotationY(clampLeft, yaw)) dirty = true;

    if (setVisible(clampRight, true)) dirty = true;
    if (setPosition(clampRight, plateX + rightX * clampOffset, canopyClearY + 0.08, plateZ + rightZ * clampOffset)) dirty = true;
    if (setScale(clampRight, 0.18, 0.2, 0.32)) dirty = true;
    if (setRotationY(clampRight, yaw)) dirty = true;

    state = {
      mode: "bulwark",
      enemy: enemy.id,
      encounter: enemy.encounter ?? null,
      attackKind: attack.kind,
      attackStage: attack.stage,
      frozen: enemy.frozen === true,
      progress,
      remaining: attack.remaining,
      duration: attack.duration,
      position: { x: plateX, y: plateZ },
      direction: { x: dir.x, y: dir.y },
      laneLength: null,
      doubleShotPips: 0,
      missileWarning: false,
    };
    return dirty;
  }

  function poseMissileWarning(warning, keep) {
    let dirty = false;
    const boss = warning.enemy;
    const { fraction, progress, pulse } = pulseOf(warning.remaining, warning.duration);

    const ring = ensureMesh("missileRing", flatRingGeometry(1, 0.86, 32), "missileRing");
    const canopyRing = ensureMesh("missileCanopy", flatRingGeometry(1, 0.88, 32), "missileRing");
    const marker = ensureMesh("missileMarker", uv2BoxGeometry(0.4, 0.4, 0.4), "missileMarker");
    keep.add("missileRing");
    keep.add("missileCanopy");
    keep.add("missileMarker");

    const ringRadius = 0.45 + fraction * 1.1;
    if (setVisible(ring, true)) dirty = true;
    if (setPosition(ring, boss.x, groundTop + 0.05, boss.y)) dirty = true;
    if (setScale(ring, ringRadius, 1, ringRadius)) dirty = true;
    if (setOpacity(ring.material, 0.4 + pulse * 0.45)) dirty = true;

    const canopyRadius = 0.45 + fraction * 0.85;
    if (setVisible(canopyRing, true)) dirty = true;
    if (setPosition(canopyRing, boss.x, canopyClearY, boss.y)) dirty = true;
    if (setScale(canopyRing, canopyRadius, 1, canopyRadius)) dirty = true;

    if (setVisible(marker, true)) dirty = true;
    if (setPosition(marker, boss.x, groundTop + 2.3 + (1 - fraction) * 0.35, boss.y)) dirty = true;
    if (setScale(marker, 1, 1, 1)) dirty = true;
    if (setRotationY(marker, Math.PI / 4)) dirty = true;
    if (setOpacity(marker.material, 0.35 + pulse * 0.65)) dirty = true;

    state = {
      mode: "missile",
      enemy: boss.id,
      encounter: boss.encounter ?? null,
      attackKind: "missile",
      attackStage: "missile",
      frozen: boss.frozen === true,
      progress,
      remaining: warning.remaining,
      duration: warning.duration,
      position: { x: boss.x, y: boss.y },
      direction: null,
      laneLength: null,
      doubleShotPips: 0,
      missileWarning: true,
    };
    return dirty;
  }

  function resetState() {
    state = {
      mode: "none",
      enemy: null,
      encounter: null,
      attackKind: null,
      attackStage: null,
      frozen: false,
      progress: 0,
      remaining: null,
      duration: null,
      position: null,
      direction: null,
      laneLength: null,
      doubleShotPips: 0,
      missileWarning: false,
    };
  }

  function sync(slice) {
    const keep = new Set();
    let dirty = false;
    if (!slice || slice.outcome !== null) {
      resetState();
      return hideAllExcept(keep);
    }
    const warning = slice.missileWarning;
    if (warning && warning.enemy && warning.enemy.alive !== false) {
      if (poseMissileWarning(warning, keep)) dirty = true;
      if (hideAllExcept(keep)) dirty = true;
      return dirty;
    }
    const attacker = slice.enemies.find((enemy) => enemy.alive !== false && isTelegraphedAttack(enemy.attack));
    if (attacker) {
      const attack = attacker.attack;
      if (attack.kind === "mortar" && attack.aim) {
        if (poseMortar(attacker, attack, keep)) dirty = true;
      } else if (attack.kind === "rail" || attack.lane === true) {
        if (poseRailLane(attacker, attack, keep)) dirty = true;
      } else if (attack.kind === "bulwark") {
        if (poseBulwark(attacker, attack, keep)) dirty = true;
      } else {
        resetState();
      }
      if (hideAllExcept(keep)) dirty = true;
      return dirty;
    }
    resetState();
    return hideAllExcept(keep);
  }

  function dispose() {
    let dirty = false;
    for (const mesh of meshes.values()) {
      scene.remove(mesh);
      dirty = true;
    }
    meshes.clear();
    resetState();
    return dirty;
  }

  function snapshot() {
    let visibleMeshes = 0;
    for (const mesh of meshes.values()) {
      if (mesh.visible) visibleMeshes += 1;
    }
    return {
      ...state,
      position: state.position ? { ...state.position } : null,
      direction: state.direction ? { ...state.direction } : null,
      visibleMeshes,
      allocatedMeshes: meshes.size,
      materials: materials.size,
      canopyClearY,
    };
  }

  return {
    sync,
    clear: dispose,
    dispose,
    snapshot,
  };
}
