import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from "@vrpai/sdk";

export const TANK_KINDS = Object.freeze(["player", "basic", "fast", "power", "armor", "boss"]);

export const TANK_KIND_LABELS = Object.freeze({
  player: "PLAYER",
  basic: "BASIC",
  fast: "FAST",
  power: "POWER",
  armor: "ARMOR",
  boss: "BOSS",
});

const KIND_RGB = {
  player: [0.0, 0.7, 0.0],
  basic: [0.7, 0.7, 0.7],
  fast: [0.0, 0.7, 0.7],
  power: [0.7, 0.0, 0.0],
  armor: [0.7, 0.7, 0.0],
  boss: [0.7, 0.0, 0.7],
};

const TRACK_RGB = [0.2, 0.2, 0.2];
const DAMAGE_RGB = [0.8, 0.2, 0.2];
const BOSS_HUE_INTERVAL = 0.05;
const BOSS_HUE_STEP = 0.01;
const BOSS_HUE_SATURATION = 0.8;
const BOSS_HUE_VALUE = 0.8;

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
  turretBase: null,
  barrel: null,
  smoke: new Map(),
};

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

function tankBarrelGeometry() {
  if (!TANK_GEOMETRIES.barrel) TANK_GEOMETRIES.barrel = new CylinderGeometry(0.2, 0.2, 1.5, 8);
  return TANK_GEOMETRIES.barrel;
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
  model.add(chassis);

  const trackGeometry = tankTrackGeometry();
  const leftTrack = new Mesh(trackGeometry, trackMaterial);
  leftTrack.name = `LeftTrack_${tag}`;
  leftTrack.position.set(-0.8, -0.3, 0);
  const rightTrack = new Mesh(trackGeometry, trackMaterial);
  rightTrack.name = `RightTrack_${tag}`;
  rightTrack.position.set(0.8, -0.3, 0);
  model.add(leftTrack, rightTrack);

  const turret = new Group();
  turret.name = `Turret_${tag}`;
  turret.position.set(0, 0.6, 0);
  model.add(turret);

  const turretBase = new Mesh(tankTurretBaseGeometry(), turretMaterial);
  turretBase.name = `TurretBase_${tag}`;
  const barrel = new Mesh(tankBarrelGeometry(), turretMaterial);
  barrel.name = `Barrel_${tag}`;
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0, -0.8);
  turret.add(turretBase, barrel);

  const shootPoint = new Group();
  shootPoint.name = `ShootPoint_${tag}`;
  shootPoint.position.set(0, -1.6, 0);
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
  let lastChassisColor = chassisMaterial.color;
  let lastTurretColor = turretMaterial.color;
  let lastTrackColor = trackMaterial.color;
  let lastEmissive = isBoss ? chassisMaterial.emissive : null;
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

  function applyBaseColors() {
    return setColors(hexOf(baseRgb), hexOf(darkened(baseRgb, 0.2)), hexOf(TRACK_RGB));
  }

  function applyDamageColors(ratio) {
    const hex = hexOf(damageColor(ratio));
    return setColors(hex, hex, hex);
  }

  function applyBossHue(offset) {
    const rgb = hsv(offset, BOSS_HUE_SATURATION, BOSS_HUE_VALUE);
    const hex = hexOf(rgb);
    let changed = setColors(hex, hex, hex);
    const emission = hexOf(lightened(rgb, 0.5));
    if (lastEmissive !== emission) {
      chassisMaterial.emissive = emission;
      turretMaterial.emissive = emission;
      lastEmissive = emission;
      changed = true;
    }
    return changed;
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
    if (ratio <= 0) {
      const colorChanged = applyBaseColors();
      const smokeChanged = setSmoke(null);
      return colorChanged || smokeChanged;
    }
    const colorChanged = applyDamageColors(ratio);
    const smokeChanged = ratio > 0.5 ? setSmoke("damaged") : false;
    return colorChanged || smokeChanged;
  }

  function setBossHueOffset(offset) {
    cycling = false;
    hueOffset = offset;
    if (isBoss) applyBossHue(offset);
  }

  function setCycling(next) {
    cycling = Boolean(next) && isBoss;
  }

  function update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return false;
    let changed = false;
    if (smoke) {
      updateSmoke(smoke, dt);
      changed = true;
    }
    if (!isBoss || !cycling) return changed;
    hueClock += dt;
    while (hueClock >= BOSS_HUE_INTERVAL) {
      hueClock -= BOSS_HUE_INTERVAL;
      hueOffset += BOSS_HUE_STEP;
      if (hueOffset > 1) hueOffset = 0;
      if (applyBossHue(hueOffset)) changed = true;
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
    setBossHueOffset,
    setCycling,
    update,
    hasSmoke: () => smoke !== null,
    isCycling: () => cycling,
    dispose,
    materials,
  };
}
