import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from "@vrpai/sdk";
import { SCENERY, colorHex, colorValue, planStage } from "./stage-plan.mjs";

const IDENTITY = Object.freeze({ x: 0, y: 0, z: 0, w: 1 });
const textures = new Map();
const materials = new Map();
const geometries = new Map();

function canvasTexture(name, draw) {
  if (textures.has(name)) return textures.get(name);
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  draw(canvas.getContext("2d"), canvas.width, canvas.height);
  const texture = new CanvasTexture(canvas);
  textures.set(name, texture);
  return texture;
}

function brickTexture() {
  return canvasTexture("brick", (g, width, height) => {
    g.fillStyle = colorHex(SCENERY.colors.brick);
    g.fillRect(0, 0, width, height);
    for (let index = 0; index < 420; index += 1) {
      const x = (index * 53 + 11) % width;
      const y = (index * 97 + 7) % height;
      g.fillStyle = index % 3 === 0 ? "rgba(0,0,0,0.20)" : "rgba(255,255,255,0.10)";
      g.fillRect(x, y, 2 + (index % 4), 1 + (index % 3));
    }
    const course = height / 8;
    g.strokeStyle = "#cbbfa8";
    g.lineWidth = 2;
    for (let row = 0; row <= 8; row += 1) {
      g.beginPath();
      g.moveTo(0, row * course);
      g.lineTo(width, row * course);
      g.stroke();
    }
    for (let row = 0; row < 8; row += 1) {
      const offset = row % 2 === 0 ? 0 : width / 8;
      for (let column = 0; column <= 8; column += 1) {
        const x = column * (width / 4) + offset;
        g.beginPath();
        g.moveTo(x, row * course);
        g.lineTo(x, (row + 1) * course);
        g.stroke();
      }
    }
    g.fillStyle = "rgba(255,255,255,0.08)";
    g.fillRect(0, 0, width, 3);
    g.fillStyle = "rgba(0,0,0,0.16)";
    g.fillRect(0, height - 3, width, 3);
  });
}

function steelTexture() {
  return canvasTexture("steel", (g, width, height) => {
    g.fillStyle = colorHex(SCENERY.colors.steel);
    g.fillRect(0, 0, width, height);
    g.strokeStyle = colorHex(SCENERY.colors.steelEdge);
    g.lineWidth = 6;
    g.strokeRect(3, 3, width - 6, height - 6);
    g.strokeStyle = "rgba(0,0,0,0.35)";
    g.lineWidth = 2;
    g.strokeRect(8, 8, width - 16, height - 16);
    g.fillStyle = "rgba(255,255,255,0.12)";
    g.fillRect(8, 8, width - 16, 3);
    for (const [x, y] of [[16, 16], [width - 16, 16], [16, height - 16], [width - 16, height - 16], [width / 2, height / 2]]) {
      g.beginPath();
      g.arc(x, y, 4, 0, Math.PI * 2);
      g.fillStyle = "rgba(30,30,45,0.65)";
      g.fill();
      g.beginPath();
      g.arc(x - 1, y - 1, 2, 0, Math.PI * 2);
      g.fillStyle = "rgba(255,255,255,0.25)";
      g.fill();
    }
  });
}

function groundTexture() {
  if (textures.has("ground")) return textures.get("ground");
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext("2d");
  g.fillStyle = colorHex(SCENERY.ground.color);
  g.fillRect(0, 0, 512, 512);
  for (let index = 0; index < 2600; index += 1) {
    const x = (index * 73 + 17) % 512;
    const y = (index * 151 + 29) % 512;
    g.fillStyle = index % 2 === 0 ? "rgba(0,0,0,0.10)" : "rgba(255,255,255,0.05)";
    g.fillRect(x, y, 2, 2);
  }
  g.strokeStyle = colorHex(SCENERY.ground.gridColor);
  g.lineWidth = 2;
  for (let line = 0; line <= SCENERY.ground.columns; line += 1) {
    const offset = Math.round((line * 512) / SCENERY.ground.columns);
    g.beginPath();
    g.moveTo(offset, 0);
    g.lineTo(offset, 512);
    g.stroke();
    g.beginPath();
    g.moveTo(0, offset);
    g.lineTo(512, offset);
    g.stroke();
  }
  const texture = new CanvasTexture(canvas);
  textures.set("ground", texture);
  return texture;
}

function material(name, create) {
  if (materials.has(name)) return materials.get(name);
  const created = create();
  materials.set(name, created);
  return created;
}

function brickMaterial() {
  return material("brick", () => new MeshStandardMaterial({
    color: 0xffffff,
    map: brickTexture(),
    roughness: 0.9,
  }));
}

function steelMaterial() {
  return material("steel", () => new MeshStandardMaterial({
    color: 0xffffff,
    map: steelTexture(),
    emissive: 0xffffff,
    emissiveMap: steelTexture(),
    emissiveIntensity: 0.06,
    metalness: SCENERY.steelRenderMetalness,
    roughness: SCENERY.steelRenderRoughness,
  }));
}

function waterMaterial() {
  return material("water", () => new MeshStandardMaterial({
    color: colorValue(SCENERY.colors.water),
    transparent: true,
    opacity: SCENERY.waterOpacity,
    metalness: SCENERY.waterMetallic,
    roughness: SCENERY.waterRoughness,
  }));
}

function plainMaterial(name, color, options = {}) {
  return material(name, () => new MeshStandardMaterial({ color: colorValue(color), ...options }));
}

function partMaterial(part) {
  if (part.texture === "brick") return brickMaterial();
  if (part.texture === "steel") return steelMaterial();
  if (part.kind === "water") return waterMaterial();
  return plainMaterial(`part:${colorHex(part.color)}`, part.color, {
    roughness: part.roughness ?? 0.85,
    ...(part.emissive ? { emissive: colorValue(part.color) } : {}),
  });
}

function boxGeometry(width, height, depth) {
  const key = `box:${width}:${height}:${depth}`;
  if (!geometries.has(key)) geometries.set(key, new BoxGeometry(width, height, depth));
  return geometries.get(key);
}

function cylinderGeometry(radiusTop, radiusBottom, height) {
  const key = `cylinder:${radiusTop}:${radiusBottom}:${height}`;
  if (!geometries.has(key)) {
    geometries.set(key, new CylinderGeometry(radiusTop, radiusBottom, height, 12));
  }
  return geometries.get(key);
}

function sphereGeometry(radius) {
  const key = `sphere:${radius}`;
  if (!geometries.has(key)) geometries.set(key, new SphereGeometry(radius, 12, 8));
  return geometries.get(key);
}

function partGeometry(part) {
  if (part.shape === "box") return boxGeometry(part.width, part.height, part.depth);
  if (part.shape === "cylinder") {
    return cylinderGeometry(part.radiusTop, part.radiusBottom, part.height);
  }
  if (part.shape === "sphere") return sphereGeometry(part.radius);
  throw new Error(`unsupported scenery part: ${part.shape}`);
}

function partMesh(tile, part, index) {
  const mesh = new Mesh(partGeometry(part), partMaterial({ ...part, kind: tile.kind }));
  mesh.name = `${tile.kind}:${tile.column}:${tile.row}:${index}`;
  mesh.position.set(tile.x + part.x, part.y, tile.z + part.z);
  if (part.rotationZ) mesh.rotation.z = part.rotationZ;
  return mesh;
}

function treeInstances(tiles) {
  const trunks = [];
  const crowns = [];
  for (const tile of tiles) {
    for (const tree of tile.trees) {
      const scale = { x: tree.scale.x, y: tree.scale.y, z: tree.scale.z };
      trunks.push({
        position: { x: tree.x, y: tree.trunk.y, z: tree.z },
        scale,
      });
      crowns.push({
        position: { x: tree.x, y: tree.crown.y, z: tree.z },
        scale,
      });
    }
  }
  return { trunks, crowns };
}

function instanced(name, instances, geometry, materialOf) {
  const mesh = new InstancedMesh(geometry, materialOf(), instances.length);
  mesh.name = name;
  for (let index = 0; index < instances.length; index += 1) {
    const instance = instances[index];
    mesh.setMatrixAt(index, new Matrix4().compose(instance.position, IDENTITY, instance.scale));
  }
  mesh.computeBoundingSphere();
  return mesh;
}

export function buildStageScene(stage, grid, app) {
  const plan = planStage(stage, grid);
  const objects = [];
  const cells = new Map();
  const add = (object) => {
    app.scene.add(object);
    objects.push(object);
    return object;
  };

  const ground = new Mesh(
    boxGeometry(SCENERY.ground.width, SCENERY.ground.thickness, SCENERY.ground.depth),
    material("ground", () => new MeshStandardMaterial({ color: 0xffffff, map: groundTexture(), roughness: 1 })),
  );
  ground.name = "ground";
  ground.position.set(0, SCENERY.ground.y, 0);
  add(ground);

  for (const wall of plan.boundary) {
    const mesh = new Mesh(boxGeometry(wall.width, wall.height, wall.depth), steelMaterial());
    mesh.name = wall.name;
    mesh.position.set(wall.x, wall.height / 2, wall.z);
    add(mesh);
  }

  const treeTiles = [];
  for (const tile of plan.tiles) {
    if (tile.kind === "trees") {
      treeTiles.push(tile);
      for (const [index, part] of tile.parts.entries()) {
        add(partMesh(tile, part, index));
      }
      continue;
    }
    const tileObjects = [];
    for (const [index, part] of tile.parts.entries()) {
      tileObjects.push(add(partMesh(tile, part, index)));
    }
    cells.set(`${tile.column},${tile.row}`, { tile, objects: tileObjects });
  }

  if (treeTiles.length > 0) {
    const { trunks, crowns } = treeInstances(treeTiles);
    add(instanced(
      "trees:trunks",
      trunks,
      cylinderGeometry(SCENERY.tree.trunkRadius, SCENERY.tree.trunkRadius, SCENERY.tree.trunkHeight),
      () => plainMaterial("tree:trunk", SCENERY.colors.trunk, { roughness: 0.95 }),
    ));
    add(instanced(
      "trees:crowns",
      crowns,
      sphereGeometry(SCENERY.tree.crownRadius),
      () => plainMaterial("tree:crown", SCENERY.colors.trees, { roughness: 0.8 }),
    ));
  }

  const markerY = SCENERY.ground.y + SCENERY.ground.thickness / 2 + SCENERY.spawnMarker.lift;
  for (const spawn of plan.spawns) {
    const marker = new Mesh(
      cylinderGeometry(SCENERY.spawnMarker.radius, SCENERY.spawnMarker.radius, SCENERY.spawnMarker.height),
      plainMaterial(`spawn:${spawn.kind}`, spawn.marker.color, {
        emissive: colorValue(spawn.marker.color),
        roughness: 0.6,
      }),
    );
    marker.name = `spawn:${spawn.kind}:${spawn.column}:${spawn.row}`;
    marker.position.set(spawn.x, markerY, spawn.z);
    add(marker);
  }

  return {
    plan,
    objects,
    cells,
    remove(object) {
      const index = objects.indexOf(object);
      if (index >= 0) objects.splice(index, 1);
      app.scene.remove(object);
    },
    removeCell(key) {
      const entry = cells.get(key);
      if (!entry) return false;
      for (const object of entry.objects) {
        const index = objects.indexOf(object);
        if (index >= 0) objects.splice(index, 1);
        app.scene.remove(object);
      }
      cells.delete(key);
      return true;
    },
    dispose() {
      for (const object of objects.splice(0)) app.scene.remove(object);
      cells.clear();
    },
  };
}
