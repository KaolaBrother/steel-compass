import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PointLight,
  SphereGeometry,
} from "@vrpai/sdk";

let sharedBomberAssets = null;
let sharedBombAssets = null;
let sharedExplosionGeometry = null;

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

function explosionSphereGeometry() {
  if (!sharedExplosionGeometry) sharedExplosionGeometry = new SphereGeometry(1, 16, 12);
  return sharedExplosionGeometry;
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

export function createExplosionVisual(initialState) {
  const root = new Group();
  const material = new MeshStandardMaterial({
    color: 0xff8000,
    emissive: 0xff8000,
    emissiveIntensity: initialState?.emissionEnergy ?? 3.0,
    roughness: 0.35,
  });
  const sphere = new Mesh(explosionSphereGeometry(), material);
  const r = initialState?.radius ?? 0.1;
  sphere.scale.set(r, r, r);

  const light = new PointLight(
    0xff8000,
    initialState?.lightEnergy ?? 8.0,
    initialState?.lightRange ?? 5.0,
  );
  light.position.set(0, 0.5, 0);

  root.add(sphere, light);
  return { root, sphere, material, light };
}

export function removeSubtree(parent, node) {
  for (const child of [...node.children]) {
    removeSubtree(node, child);
  }
  parent.remove(node);
}

export function createBomberPassView(scene) {
  let bomberMesh = null;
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
      const p = pass.bomber.position;
      if (bomberMesh.position.x !== p.x || bomberMesh.position.y !== p.y || bomberMesh.position.z !== p.z) {
        bomberMesh.position.set(p.x, p.y, p.z);
        dirty = true;
      }
      if (bomberMesh.rotation.y !== pass.bomber.yaw) {
        bomberMesh.rotation.y = pass.bomber.yaw;
        dirty = true;
      }
    } else if (bomberMesh) {
      removeSubtree(scene, bomberMesh);
      bomberMesh = null;
      dirty = true;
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
        visual = createExplosionVisual(explosion);
        visual.root.position.set(explosion.position.x, explosion.position.y, explosion.position.z);
        scene.add(visual.root);
        explosionVisuals.set(explosion.id, visual);
        dirty = true;
      }
      const r = Math.max(0.01, explosion.radius);
      if (visual.sphere.scale.x !== r) {
        visual.sphere.scale.set(r, r, r);
        dirty = true;
      }
      if (visual.material.emissiveIntensity !== explosion.emissionEnergy) {
        visual.material.emissiveIntensity = explosion.emissionEnergy;
        dirty = true;
      }
      if (visual.light.intensity !== explosion.lightEnergy) {
        visual.light.intensity = explosion.lightEnergy;
        dirty = true;
      }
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
    return {
      bomber: bomberMesh ? 1 : 0,
      bombs: bombMeshes.size,
      explosions: explosionVisuals.size,
    };
  }

  function dispose() {
    let dirty = false;
    if (bomberMesh) {
      removeSubtree(scene, bomberMesh);
      bomberMesh = null;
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
