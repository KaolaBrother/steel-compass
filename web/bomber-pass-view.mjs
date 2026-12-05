import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from "@vrpai/sdk";
import { flatCardGeometry, flatRingGeometry, uv2BoxGeometry } from "./fx-cards.mjs";
import { BLAST, blastChannels } from "./blast-fx.mjs";

let sharedBomberAssets = null;
let sharedBombAssets = null;
let sharedFlashGeometry = null;
let sharedCueMaterial = null;

function bomberAssets() {
  if (!sharedBomberAssets) {
    sharedBomberAssets = {
      material: new MeshStandardMaterial({ color: 0x33334d, roughness: 0.65 }),
      fuselage: new BoxGeometry(4, 1, 2),
      wing: new BoxGeometry(1, 0.2, 6),
      tail: new BoxGeometry(0.5, 1, 1),
      tailVertical: new BoxGeometry(0.5, 1, 0.2),
      propeller: new CylinderGeometry(0.8, 0.8, 0.1, 16),
    };
  }
  return sharedBomberAssets;
}

function bombAssets() {
  if (!sharedBombAssets) {
    sharedBombAssets = {
      material: new MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.5 }),
      body: new SphereGeometry(0.3, 12, 10),
      finZ: new BoxGeometry(0.1, 0.25, 0.25),
      finX: new BoxGeometry(0.25, 0.25, 0.1),
    };
  }
  return sharedBombAssets;
}

function flashGeometry() {
  if (!sharedFlashGeometry) sharedFlashGeometry = new SphereGeometry(1, 16, 12);
  return sharedFlashGeometry;
}

function cueMaterial() {
  if (!sharedCueMaterial) {
    sharedCueMaterial = new MeshStandardMaterial({
      color: 0xff4030,
      emissive: 0xff4030,
      emissiveIntensity: 1.6,
      transparent: true,
      opacity: 0.4,
      roughness: 0.5,
    });
  }
  return sharedCueMaterial;
}

export function createGroundCue() {
  const mesh = new Mesh(flatRingGeometry(1, 0.55, 24), cueMaterial());
  mesh.name = "bomber:ground-cue";
  return mesh;
}

export function createBomberMesh() {
  const root = new Group();
  const assets = bomberAssets();

  const fuselage = new Mesh(assets.fuselage, assets.material);
  fuselage.position.set(0, 0, 0);

  const wing = new Mesh(assets.wing, assets.material);
  wing.position.set(0, 0.2, 0);

  const tail = new Mesh(assets.tail, assets.material);
  tail.position.set(-2, 0.3, 0);

  const tailVertical = new Mesh(assets.tailVertical, assets.material);
  tailVertical.position.set(-2, 0.8, 0);

  const propeller = new Mesh(assets.propeller, assets.material);
  propeller.position.set(2.1, 0, 0);
  propeller.rotation.z = Math.PI / 2;

  root.add(fuselage, wing, tail, tailVertical, propeller);
  return root;
}

export function createBombMesh() {
  const root = new Group();
  const assets = bombAssets();

  const body = new Mesh(assets.body, assets.material);
  const fin1 = new Mesh(assets.finZ, assets.material);
  fin1.position.set(0, 0, 0.25);

  const fin2 = new Mesh(assets.finZ, assets.material);
  fin2.position.set(0, 0, -0.25);

  const fin3 = new Mesh(assets.finX, assets.material);
  fin3.position.set(0.25, 0, 0);

  const fin4 = new Mesh(assets.finX, assets.material);
  fin4.position.set(-0.25, 0, 0);

  root.add(body, fin1, fin2, fin3, fin4);
  return root;
}

export function createExplosionVisual(initialState, options = {}) {
  const groundY = options.groundY ?? 0;
  const root = new Group();

  const flashMaterial = new MeshStandardMaterial({
    color: 0xff8000,
    emissive: 0xff8000,
    emissiveIntensity: initialState?.emissionEnergy ?? 3.0,
    transparent: true,
    opacity: 1,
    roughness: 0.35,
  });
  const flash = new Mesh(flashGeometry(), flashMaterial);
  flash.scale.setScalar(Math.max(0.01, initialState?.radius ?? 0.1));

  const ringMaterial = new MeshStandardMaterial({
    color: 0xffa050,
    emissive: 0xff7830,
    emissiveIntensity: 2.4,
    transparent: true,
    opacity: BLAST.ringOpacity,
    roughness: 0.5,
  });
  const ring = new Mesh(flatRingGeometry(1, BLAST.ringInner, 28), ringMaterial);
  ring.position.y = groundY - (initialState?.position?.y ?? 0) + 0.03;

  const scorchMaterial = new MeshStandardMaterial({
    color: 0x14100c,
    emissive: 0x000000,
    transparent: true,
    opacity: BLAST.scorchOpacity,
    roughness: 1,
  });
  const scorch = new Mesh(flatCardGeometry(1, 1), scorchMaterial);
  scorch.position.y = ring.position.y - 0.005;

  const debrisMaterial = new MeshStandardMaterial({
    color: 0x2a1a10,
    emissive: 0xff5000,
    emissiveIntensity: 0.6,
    transparent: true,
    roughness: 0.9,
  });
  const debris = [];
  for (let i = 0; i < BLAST.debrisCount; i += 1) {
    const chip = new Mesh(uv2BoxGeometry(BLAST.debrisSize, BLAST.debrisSize, BLAST.debrisSize), debrisMaterial);
    debris.push(chip);
    root.add(chip);
  }

  root.add(flash, ring, scorch);
  return { root, flash, flashMaterial, ring, ringMaterial, scorch, scorchMaterial, debris, debrisMaterial };
}

export function syncExplosionVisual(visual, explosion) {
  const channels = blastChannels(explosion.age ?? 0, explosion.duration ?? 1, explosion.maxRadius ?? 1, {
    seed: explosion.id ?? 0,
    simRadius: explosion.radius,
  });
  visual.flash.scale.setScalar(channels.flash.scale);
  visual.flashMaterial.emissiveIntensity = explosion.emissionEnergy ?? channels.flash.emissiveIntensity;
  visual.flashMaterial.opacity = channels.flash.opacity;
  visual.ring.scale.set(channels.ring.radius, 1, channels.ring.radius);
  visual.ringMaterial.opacity = channels.ring.opacity;
  visual.scorch.scale.set(channels.scorch.scale, 1, channels.scorch.scale);
  visual.scorchMaterial.opacity = channels.scorch.opacity;
  for (let i = 0; i < visual.debris.length; i += 1) {
    const chip = visual.debris[i];
    const d = channels.debris[i];
    chip.position.set(d.x, d.y, d.z);
    chip.rotation.set(d.spin, d.spin * 0.7, 0);
  }
  visual.debrisMaterial.opacity = channels.debrisOpacity;
  return true;
}

export function removeSubtree(parent, node) {
  for (const child of [...node.children]) {
    removeSubtree(node, child);
  }
  parent.remove(node);
}

export function createBomberPassView(scene, options = {}) {
  const groundY = options.groundY ?? 0;
  let bomberMesh = null;
  let groundCue = null;
  const bombMeshes = new Map();
  const explosionVisuals = new Map();

  function sync(pass) {
    let dirty = false;

    if (pass && pass.bomber && pass.bomber.active) {
      if (!bomberMesh) {
        bomberMesh = createBomberMesh();
        scene.add(bomberMesh);
        dirty = true;
      }
      if (!groundCue) {
        groundCue = createGroundCue();
        groundCue.scale.set(1.4, 1, 1.4);
        scene.add(groundCue);
        dirty = true;
      }
      const p = pass.bomber.position;
      if (bomberMesh.position.x !== p.x || bomberMesh.position.y !== p.y || bomberMesh.position.z !== p.z) {
        bomberMesh.position.set(p.x, p.y, p.z);
        dirty = true;
      }
      if (bomberMesh.rotation.y !== pass.bomber.yaw) {
        bomberMesh.rotation.y = pass.bomber.yaw;
        dirty = true;
      }
      if (groundCue.position.x !== p.x || groundCue.position.z !== p.z) {
        groundCue.position.set(p.x, groundY + 0.03, p.z);
        dirty = true;
      }
    } else {
      if (bomberMesh) {
        removeSubtree(scene, bomberMesh);
        bomberMesh = null;
        dirty = true;
      }
      if (groundCue) {
        scene.remove(groundCue);
        groundCue = null;
        dirty = true;
      }
    }

    const activeBombIds = new Set();
    for (const bomb of pass?.bombs ?? []) {
      activeBombIds.add(bomb.id);
      let mesh = bombMeshes.get(bomb.id);
      if (!mesh) {
        mesh = createBombMesh();
        scene.add(mesh);
        bombMeshes.set(bomb.id, mesh);
        dirty = true;
      }
      const p = bomb.position;
      if (mesh.position.x !== p.x || mesh.position.y !== p.y || mesh.position.z !== p.z) {
        mesh.position.set(p.x, p.y, p.z);
        dirty = true;
      }
      if (mesh.rotation.z !== bomb.rotationZ) {
        mesh.rotation.z = bomb.rotationZ;
        dirty = true;
      }
    }
    for (const [id, mesh] of bombMeshes.entries()) {
      if (!activeBombIds.has(id)) {
        removeSubtree(scene, mesh);
        bombMeshes.delete(id);
        dirty = true;
      }
    }

    const activeExplosionIds = new Set();
    for (const explosion of pass?.explosions ?? []) {
      activeExplosionIds.add(explosion.id);
      let visual = explosionVisuals.get(explosion.id);
      if (!visual) {
        visual = createExplosionVisual(explosion, { groundY });
        visual.root.position.set(explosion.position.x, explosion.position.y, explosion.position.z);
        scene.add(visual.root);
        explosionVisuals.set(explosion.id, visual);
        dirty = true;
      }
      if (syncExplosionVisual(visual, explosion)) dirty = true;
    }
    for (const [id, visual] of explosionVisuals.entries()) {
      if (!activeExplosionIds.has(id)) {
        removeSubtree(scene, visual.root);
        explosionVisuals.delete(id);
        dirty = true;
      }
    }

    return dirty;
  }

  function counts() {
    let blastParts = 0;
    for (const visual of explosionVisuals.values()) {
      blastParts += 3 + visual.debris.length;
    }
    return {
      bomber: bomberMesh ? 1 : 0,
      groundCue: groundCue ? 1 : 0,
      bombs: bombMeshes.size,
      explosions: explosionVisuals.size,
      blastParts,
      lights: 0,
    };
  }

  function dispose() {
    let dirty = false;
    if (bomberMesh) {
      removeSubtree(scene, bomberMesh);
      bomberMesh = null;
      dirty = true;
    }
    if (groundCue) {
      scene.remove(groundCue);
      groundCue = null;
      dirty = true;
    }
    for (const mesh of bombMeshes.values()) {
      removeSubtree(scene, mesh);
      dirty = true;
    }
    bombMeshes.clear();
    for (const visual of explosionVisuals.values()) {
      removeSubtree(scene, visual.root);
      dirty = true;
    }
    explosionVisuals.clear();
    return dirty;
  }

  return { sync, counts, dispose };
}
