import {
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  CylinderGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from "@vrpai/sdk";
import { mergeUv2Geometries, uv2BoxGeometry, uv2CylinderGeometry, uv2SphereGeometry } from "./fx-cards.mjs";
import { SCENERY, colorHex, colorValue, planStage } from "./stage-plan.mjs";
import { stageTheme } from "./stage-themes.mjs";

const UNIT_SCALE = Object.freeze({ x: 1, y: 1, z: 1 });
const textures = new Map();
const materials = new Map();
const geometries = new Map();
const shells = new WeakMap();
const SKIRT = Object.freeze({ size: 240, thickness: 0.1, drop: 0.02 });

function mixColor(color, target, amount) {
  return {
    r: color.r + (target.r - color.r) * amount,
    g: color.g + (target.g - color.g) * amount,
    b: color.b + (target.b - color.b) * amount,
  };
}

const WHITE = Object.freeze({ r: 1, g: 1, b: 1 });
const BLACK = Object.freeze({ r: 0, g: 0, b: 0 });

function paletteKey(palette) {
  return Object.values(palette).map(colorHex).join("");
}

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

function brickTexture(palette) {
  return canvasTexture(`brick:${colorHex(palette.brick)}:${colorHex(palette.mortar)}`, (g, width, height) => {
    g.fillStyle = colorHex(palette.brick);
    g.fillRect(0, 0, width, height);
    for (let index = 0; index < 420; index += 1) {
      const x = (index * 53 + 11) % width;
      const y = (index * 97 + 7) % height;
      g.fillStyle = index % 3 === 0 ? "rgba(0,0,0,0.20)" : "rgba(255,255,255,0.10)";
      g.fillRect(x, y, 2 + (index % 4), 1 + (index % 3));
    }
    const course = height / 8;
    g.strokeStyle = colorHex(palette.mortar);
    g.lineWidth = 3;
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
    g.strokeStyle = "rgba(255,220,190,0.35)";
    g.lineWidth = 1;
    for (let row = 0; row < 8; row += 1) {
      g.beginPath();
      g.moveTo(0, row * course + 2);
      g.lineTo(width, row * course + 2);
      g.stroke();
    }
    g.fillStyle = "rgba(255,255,255,0.08)";
    g.fillRect(0, 0, width, 3);
    g.fillStyle = "rgba(0,0,0,0.16)";
    g.fillRect(0, height - 3, width, 3);
  });
}

function steelTexture(color) {
  return canvasTexture(`steel:${colorHex(color)}`, (g, width, height) => {
    g.fillStyle = colorHex(color);
    g.fillRect(0, 0, width, height);
    g.strokeStyle = colorHex(mixColor(color, WHITE, 0.45));
    g.lineWidth = 6;
    g.strokeRect(3, 3, width - 6, height - 6);
    g.strokeStyle = "rgba(0,0,0,0.35)";
    g.lineWidth = 2;
    g.strokeRect(8, 8, width - 16, height - 16);
    g.fillStyle = "rgba(255,255,255,0.28)";
    g.fillRect(8, 8, width - 16, 3);
    g.strokeStyle = "rgba(255,255,255,0.3)";
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(14, height - 18);
    g.lineTo(width * 0.45, 14);
    g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.16)";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(width * 0.42, height - 12);
    g.lineTo(width - 12, height * 0.5);
    g.stroke();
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

function groundTexture(palette) {
  const key = `ground:${colorHex(palette.ground)}`;
  if (textures.has(key)) return textures.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext("2d");
  g.fillStyle = colorHex(palette.ground);
  g.fillRect(0, 0, 512, 512);
  for (let index = 0; index < 2600; index += 1) {
    const x = (index * 73 + 17) % 512;
    const y = (index * 151 + 29) % 512;
    g.fillStyle = index % 2 === 0 ? "rgba(0,0,0,0.10)" : "rgba(255,255,255,0.05)";
    g.fillRect(x, y, 2, 2);
  }
  g.strokeStyle = colorHex(mixColor(palette.ground, BLACK, 0.1));
  g.lineWidth = 1.5;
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
  const pxPerUnit = 512 / SCENERY.ground.width;
  const rimMargin = ((SCENERY.ground.width - SCENERY.boundary.span) / 2) * pxPerUnit;
  const wallMargin = ((SCENERY.ground.width - SCENERY.boundary.span - SCENERY.boundary.offset * 2) / 2) * pxPerUnit;
  const apronCenter = (rimMargin + wallMargin) / 2;
  g.strokeStyle = "rgba(0,0,0,0.22)";
  g.lineWidth = rimMargin - wallMargin;
  g.strokeRect(apronCenter, apronCenter, 512 - apronCenter * 2, 512 - apronCenter * 2);
  g.strokeStyle = "rgba(0,0,0,0.5)";
  g.lineWidth = 2.5;
  g.strokeRect(rimMargin, rimMargin, 512 - rimMargin * 2, 512 - rimMargin * 2);
  g.strokeStyle = "rgba(255,255,255,0.1)";
  g.lineWidth = 1.4;
  const bevelMargin = rimMargin - 2.6;
  g.strokeRect(bevelMargin, bevelMargin, 512 - bevelMargin * 2, 512 - bevelMargin * 2);
  const texture = new CanvasTexture(canvas);
  textures.set(key, texture);
  return texture;
}

function waterTexture(color) {
  return canvasTexture(`water:${colorHex(color)}`, (g, width, height) => {
    g.fillStyle = colorHex(color);
    g.fillRect(0, 0, width, height);
    const band = height / 8;
    for (let row = 0; row < 8; row += 1) {
      const offset = row % 2 === 0 ? 0 : width / 8;
      g.fillStyle = "rgba(0,0,60,0.22)";
      g.fillRect(0, row * band, width, 2);
      g.fillStyle = "rgba(190,220,255,0.5)";
      for (let column = 0; column < 4; column += 1) {
        const x = column * (width / 4) + offset + 8;
        g.fillRect(x % width, row * band + band / 2 - 1, 14, 3);
      }
    }
    for (let index = 0; index < 60; index += 1) {
      const x = (index * 61 + 23) % width;
      const y = (index * 83 + 11) % height;
      g.fillStyle = "rgba(200,230,255,0.28)";
      g.fillRect(x, y, 3, 1);
    }
  });
}

function material(name, create) {
  if (materials.has(name)) return materials.get(name);
  const created = create();
  materials.set(name, created);
  return created;
}

function brickMaterial(palette) {
  return material(`brick:${colorHex(palette.brick)}:${colorHex(palette.mortar)}`, () => new MeshStandardMaterial({
    color: 0xffffff,
    map: brickTexture(palette),
    roughness: 0.9,
  }));
}

function steelMaterial(color) {
  return material(`steel:${colorHex(color)}`, () => new MeshStandardMaterial({
    color: 0xffffff,
    map: steelTexture(color),
    emissive: colorValue(mixColor(color, WHITE, 0.45)),
    emissiveIntensity: 0.12,
    metalness: SCENERY.steelRenderMetalness,
    roughness: SCENERY.steelRenderRoughness,
  }));
}

function waterMaterial(color) {
  return material(`water:${colorHex(color)}`, () => new MeshStandardMaterial({
    color: 0xffffff,
    map: waterTexture(color),
    transparent: true,
    opacity: SCENERY.waterOpacity,
    metalness: SCENERY.waterMetallic,
    roughness: SCENERY.waterRoughness,
  }));
}

function glintMaterial() {
  return material("water:glint", () => new MeshStandardMaterial({
    color: colorValue(SCENERY.glint.color),
    emissive: colorValue(SCENERY.glint.color),
    emissiveIntensity: 0.7,
    transparent: true,
    opacity: SCENERY.glint.opacity,
    roughness: 0.2,
    metalness: 0.2,
  }));
}

function waterClusters(waterTiles) {
  const byCell = new Map(waterTiles.map((tile) => [`${tile.column},${tile.row}`, tile]));
  const visited = new Set();
  const clusters = [];
  for (const tile of waterTiles) {
    const key = `${tile.column},${tile.row}`;
    if (visited.has(key)) continue;
    const cluster = [];
    const queue = [tile];
    visited.add(key);
    while (queue.length > 0) {
      const next = queue.pop();
      cluster.push(next);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const neighborKey = `${next.column + dc},${next.row + dr}`;
        const neighbor = byCell.get(neighborKey);
        if (neighbor && !visited.has(neighborKey)) {
          visited.add(neighborKey);
          queue.push(neighbor);
        }
      }
    }
    clusters.push(cluster);
  }
  return clusters;
}

function plainMaterial(name, color, options = {}) {
  return material(name, () => new MeshStandardMaterial({ color: colorValue(color), ...options }));
}

function partMaterial(part, palette) {
  if (part.texture === "brick") return brickMaterial(palette);
  if (part.texture === "steel") return steelMaterial(palette.steel);
  if (part.kind === "water") return waterMaterial(palette.water);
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

function partMesh(tile, part, index, palette, shadows = {}) {
  const mesh = new Mesh(partGeometry(part), partMaterial({ ...part, kind: tile.kind }, palette));
  mesh.name = `${tile.kind}:${tile.column}:${tile.row}:${index}`;
  mesh.castShadow = Boolean(shadows.castShadow);
  mesh.receiveShadow = Boolean(shadows.receiveShadow);
  mesh.position.set(tile.x + part.x, part.y, tile.z + part.z);
  if (part.rotationZ) mesh.rotation.z = part.rotationZ;
  return mesh;
}

function sharedMeshes(namePrefix, instances, geometry, materialOf, shadows = {}) {
  const sharedMaterial = materialOf();
  const castShadow = Boolean(shadows.castShadow);
  const receiveShadow = Boolean(shadows.receiveShadow);
  const meshes = [];
  for (let index = 0; index < instances.length; index += 1) {
    const instance = instances[index];
    const mesh = new Mesh(geometry, sharedMaterial);
    mesh.name = instance.name ?? `${namePrefix}:${index}`;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    const { position, scale = UNIT_SCALE } = instance;
    mesh.position.set(position.x, position.y, position.z);
    if (scale !== UNIT_SCALE) mesh.scale.set(scale.x, scale.y, scale.z);
    meshes.push(mesh);
  }
  return meshes;
}

function getShell(app, plan, palette) {
  const key = paletteKey(palette);
  let shell = shells.get(app.scene);
  if (shell && shell.key !== key) {
    for (const object of shell.objects) app.scene.remove(object);
    shell = null;
  }
  if (!shell) {
    const objects = [];
    const skirt = new Mesh(
      boxGeometry(SKIRT.size, SKIRT.thickness, SKIRT.size),
      plainMaterial(`skirt:${colorHex(palette.groundAccent)}`, palette.groundAccent, { roughness: 1 }),
    );
    skirt.name = "ground:skirt";
    skirt.castShadow = false;
    skirt.receiveShadow = false;
    skirt.position.set(0, SCENERY.ground.y + (SCENERY.ground.thickness - SKIRT.thickness) / 2 - SKIRT.drop, 0);
    app.scene.add(skirt);
    objects.push(skirt);

    const ground = new Mesh(
      boxGeometry(SCENERY.ground.width, SCENERY.ground.thickness, SCENERY.ground.depth),
      material(`ground:${colorHex(palette.ground)}`, () => new MeshStandardMaterial({ color: 0xffffff, map: groundTexture(palette), roughness: 1 })),
    );
    ground.name = "ground";
    ground.castShadow = false;
    ground.receiveShadow = true;
    ground.position.set(0, SCENERY.ground.y, 0);
    app.scene.add(ground);
    objects.push(ground);

    const horizontal = [];
    const vertical = [];
    for (const wall of plan.boundary) {
      const entry = {
        name: wall.name,
        position: { x: wall.x, y: wall.height / 2, z: wall.z },
        scale: UNIT_SCALE,
      };
      if (wall.width >= wall.depth) horizontal.push({ wall, entry });
      else vertical.push({ wall, entry });
    }
    if (horizontal.length > 0) {
      const sample = horizontal[0].wall;
      for (const mesh of sharedMeshes(
        "boundary:horizontal",
        horizontal.map((item) => item.entry),
        boxGeometry(sample.width, sample.height, sample.depth),
        () => steelMaterial(palette.perimeter),
        { castShadow: true, receiveShadow: true },
      )) {
        app.scene.add(mesh);
        objects.push(mesh);
      }
    }
    if (vertical.length > 0) {
      const sample = vertical[0].wall;
      for (const mesh of sharedMeshes(
        "boundary:vertical",
        vertical.map((item) => item.entry),
        boxGeometry(sample.width, sample.height, sample.depth),
        () => steelMaterial(palette.perimeter),
        { castShadow: true, receiveShadow: true },
      )) {
        app.scene.add(mesh);
        objects.push(mesh);
      }
    }
    shell = { key, objects };
    shells.set(app.scene, shell);
  }
  for (const object of shell.objects) {
    if (!object.visible) object.visible = true;
  }
  return shell;
}

export function buildStageScene(stage, grid, app, theme = stageTheme(stage.level)) {
  const plan = planStage(stage, grid);
  const { palette } = theme;
  const shell = getShell(app, plan, palette);
  const stageObjects = [];
  let glintTime = 0;
  const cells = new Map();
  const removedCells = new Map();
  const add = (object) => {
    app.scene.add(object);
    stageObjects.push(object);
    return object;
  };

  const brickTiles = [];
  const steelTiles = [];
  const waterTiles = [];
  const treeTiles = [];
  const treePlates = [];

  for (const tile of plan.tiles) {
    if (tile.kind === "brick") {
      brickTiles.push(tile);
      continue;
    }
    if (tile.kind === "steel") {
      steelTiles.push(tile);
      continue;
    }
    if (tile.kind === "water") {
      waterTiles.push(tile);
      continue;
    }
    if (tile.kind === "trees") {
      treeTiles.push(tile);
      cells.set(`${tile.column},${tile.row}`, { tile, objects: [] });
      for (const [index, part] of tile.parts.entries()) {
        treePlates.push({
          name: `trees:plate:${tile.column}:${tile.row}:${index}`,
          cellKey: `${tile.column},${tile.row}`,
          position: { x: tile.x + part.x, y: part.y, z: tile.z + part.z },
          scale: UNIT_SCALE,
          part,
        });
      }
      continue;
    }
    const tileObjects = [];
    const tileShadows = tile.kind === "eagle"
      ? { castShadow: true, receiveShadow: true }
      : { castShadow: false, receiveShadow: false };
    for (const [index, part] of tile.parts.entries()) {
      tileObjects.push(add(partMesh(tile, part, index, palette, tileShadows)));
    }
    cells.set(`${tile.column},${tile.row}`, { tile, objects: tileObjects });
  }

  if (brickTiles.length > 0) {
    const sample = brickTiles[0].parts[0];
    const brickMeshes = sharedMeshes(
      "brick",
      brickTiles.map((tile) => ({
        name: `brick:${tile.column}:${tile.row}`,
        position: { x: tile.x + tile.parts[0].x, y: tile.parts[0].y, z: tile.z + tile.parts[0].z },
        scale: UNIT_SCALE,
      })),
      partGeometry(sample),
      () => brickMaterial(palette),
      { castShadow: true, receiveShadow: true },
    );
    for (let index = 0; index < brickTiles.length; index += 1) {
      const tile = brickTiles[index];
      cells.set(`${tile.column},${tile.row}`, { tile, mesh: add(brickMeshes[index]) });
    }
  }

  if (steelTiles.length > 0) {
    const sample = steelTiles[0].parts[0];
    const steelMeshes = sharedMeshes(
      "steel",
      steelTiles.map((tile) => ({
        name: `steel:${tile.column}:${tile.row}`,
        position: { x: tile.x + tile.parts[0].x, y: tile.parts[0].y, z: tile.z + tile.parts[0].z },
        scale: UNIT_SCALE,
      })),
      partGeometry(sample),
      () => steelMaterial(palette.steel),
      { castShadow: true, receiveShadow: true },
    );
    for (let index = 0; index < steelTiles.length; index += 1) {
      const tile = steelTiles[index];
      cells.set(`${tile.column},${tile.row}`, { tile, mesh: add(steelMeshes[index]) });
    }
  }

  if (waterTiles.length > 0) {
    const sample = waterTiles[0].parts[0];
    const waterMeshes = sharedMeshes(
      "water",
      waterTiles.map((tile) => ({
        name: `water:${tile.column}:${tile.row}`,
        position: { x: tile.x + tile.parts[0].x, y: tile.parts[0].y, z: tile.z + tile.parts[0].z },
        scale: UNIT_SCALE,
      })),
      uv2BoxGeometry(sample.width, sample.height, sample.depth),
      () => waterMaterial(palette.water),
      { castShadow: false, receiveShadow: false },
    );
    for (let index = 0; index < waterTiles.length; index += 1) {
      const tile = waterTiles[index];
      cells.set(`${tile.column},${tile.row}`, { tile, mesh: add(waterMeshes[index]) });
    }
  }

  const glints = [];
  const half = SCENERY.footprint / 2;
  for (const [index, cluster] of waterClusters(waterTiles).entries()) {
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minZ = Number.POSITIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;
    for (const tile of cluster) {
      minX = Math.min(minX, tile.x - half);
      maxX = Math.max(maxX, tile.x + half);
      minZ = Math.min(minZ, tile.z - half);
      maxZ = Math.max(maxZ, tile.z + half);
    }
    const sweepX = maxX - minX >= maxZ - minZ;
    const crossLength = sweepX ? maxZ - minZ : maxX - minX;
    const geometry = sweepX
      ? uv2BoxGeometry(SCENERY.glint.width, SCENERY.glint.height, crossLength)
      : uv2BoxGeometry(crossLength, SCENERY.glint.height, SCENERY.glint.width);
    const mesh = new Mesh(geometry, glintMaterial());
    mesh.name = `water:glint:${index}`;
    mesh.position.set((minX + maxX) / 2, SCENERY.glint.lift, (minZ + maxZ) / 2);
    const edge = SCENERY.glint.width / 2 + SCENERY.glint.edge;
    glints.push({
      mesh,
      axis: sweepX ? "x" : "z",
      from: (sweepX ? minX : minZ) + edge,
      to: (sweepX ? maxX : maxZ) - edge,
      phase: index * 1.7,
    });
    add(mesh);
  }

  if (treeTiles.length > 0) {
    const trunkBase = uv2CylinderGeometry(SCENERY.tree.trunkRadius, SCENERY.tree.trunkRadius, SCENERY.tree.trunkHeight, 8);
    const crownBase = uv2SphereGeometry(SCENERY.tree.crownRadius, 10, 6);
    const plateSample = treePlates[0]?.part;
    const plateBase = plateSample
      ? uv2BoxGeometry(plateSample.width, plateSample.height, plateSample.depth)
      : null;
    const trunkMat = plainMaterial("tree:trunk", SCENERY.colors.trunk, { roughness: 0.95 });
    const crownMat = plainMaterial(`tree:crown:${colorHex(palette.canopy)}`, palette.canopy, { roughness: 0.8 });
    for (const tile of treeTiles) {
      const cellKey = `${tile.column},${tile.row}`;
      const cellEntry = cells.get(cellKey);
      const trunkGeoKey = `tree:trunk:${stage.level}:${cellKey}`;
      let trunkGeo = geometries.get(trunkGeoKey);
      if (!trunkGeo) {
        const trunkTransforms = tile.trees.map((tree) => ({
          x: tree.x - tile.x,
          y: tree.trunk.y,
          z: tree.z - tile.z,
          sx: tree.scale.x,
          sy: tree.scale.y,
          sz: tree.scale.z,
        }));
        const trunksOnly = mergeUv2Geometries(trunkBase, trunkTransforms);
        if (plateBase && tile.parts[0]) {
          const p = tile.parts[0];
          const plateOnly = mergeUv2Geometries(plateBase, [{ x: p.x, y: p.y, z: p.z }]);
          const pA = trunksOnly.getAttribute("position").array;
          const nA = trunksOnly.getAttribute("normal").array;
          const uA = trunksOnly.getAttribute("uv").array;
          const iA = trunksOnly.getIndex().array;
          const pB = plateOnly.getAttribute("position").array;
          const nB = plateOnly.getAttribute("normal").array;
          const uB = plateOnly.getAttribute("uv").array;
          const iB = plateOnly.getIndex().array;
          const vA = pA.length / 3;
          const pos = new Float32Array(pA.length + pB.length);
          pos.set(pA, 0);
          pos.set(pB, pA.length);
          const norm = new Float32Array(nA.length + nB.length);
          norm.set(nA, 0);
          norm.set(nB, nA.length);
          const uv = new Float32Array(uA.length + uB.length);
          uv.set(uA, 0);
          uv.set(uB, uA.length);
          const uv2 = new Float32Array(uv.length);
          const idx = new Uint16Array(iA.length + iB.length);
          idx.set(iA, 0);
          for (let k = 0; k < iB.length; k += 1) idx[iA.length + k] = iB[k] + vA;
          trunkGeo = trunksOnly;
          trunkGeo.setAttribute("position", new BufferAttribute(pos, 3));
          trunkGeo.setAttribute("normal", new BufferAttribute(norm, 3));
          trunkGeo.setAttribute("uv", new BufferAttribute(uv, 2));
          trunkGeo.setAttribute("uv2", new BufferAttribute(uv2, 2));
          trunkGeo.setIndex(new BufferAttribute(idx, 1));
        } else {
          trunkGeo = trunksOnly;
        }
        geometries.set(trunkGeoKey, trunkGeo);
      }
      const trunkMesh = new Mesh(trunkGeo, trunkMat);
      trunkMesh.name = `trees:trunk:${tile.column}:${tile.row}`;
      trunkMesh.castShadow = false;
      trunkMesh.receiveShadow = true;
      trunkMesh.position.set(tile.x, 0, tile.z);
      add(trunkMesh);
      cellEntry?.objects.push(trunkMesh);

      const crownTransforms = tile.trees.map((tree) => ({
        x: tree.x - tile.x,
        y: tree.crown.y,
        z: tree.z - tile.z,
        sx: tree.scale.x,
        sy: tree.scale.y,
        sz: tree.scale.z,
      }));
      const crownGeoKey = `tree:crown:${stage.level}:${cellKey}`;
      let crownGeo = geometries.get(crownGeoKey);
      if (!crownGeo) {
        crownGeo = mergeUv2Geometries(crownBase, crownTransforms);
        geometries.set(crownGeoKey, crownGeo);
      }
      const crownMesh = new Mesh(crownGeo, crownMat);
      crownMesh.name = `trees:crown:${tile.column}:${tile.row}`;
      crownMesh.castShadow = true;
      crownMesh.receiveShadow = false;
      crownMesh.position.set(tile.x, 0, tile.z);
      add(crownMesh);
      cellEntry?.objects.push(crownMesh);
    }
  }

  const markerY = SCENERY.ground.y + SCENERY.ground.thickness / 2 + SCENERY.spawnMarker.lift;
  const spawnsByKind = new Map();
  for (const spawn of plan.spawns) {
    let group = spawnsByKind.get(spawn.kind);
    if (!group) {
      group = { color: spawn.marker.color, instances: [] };
      spawnsByKind.set(spawn.kind, group);
    }
    group.instances.push({
      name: `spawn:${spawn.kind}:${spawn.column}:${spawn.row}`,
      position: { x: spawn.x, y: markerY, z: spawn.z },
      scale: UNIT_SCALE,
    });
  }
  const markerGeometry = cylinderGeometry(
    SCENERY.spawnMarker.radius,
    SCENERY.spawnMarker.radius,
    SCENERY.spawnMarker.height,
  );
  for (const [kind, group] of spawnsByKind) {
    for (const mesh of sharedMeshes(
      `spawn:${kind}`,
      group.instances,
      markerGeometry,
      () => plainMaterial(`spawn:${kind}`, group.color, {
        emissive: colorValue(group.color),
        roughness: 0.6,
      }),
    )) {
      add(mesh);
    }
  }

  const objects = [...shell.objects, ...stageObjects];

  return {
    plan,
    objects,
    cells,
    update(dt) {
      if (glints.length === 0) return false;
      glintTime += dt;
      for (const glint of glints) {
        const u = 0.5 - 0.5 * Math.cos(glintTime * SCENERY.glint.speed + glint.phase);
        const p = glint.from + (glint.to - glint.from) * u;
        if (glint.axis === "x") glint.mesh.position.x = p;
        else glint.mesh.position.z = p;
      }
      return true;
    },
    remove(object) {
      const stageIndex = stageObjects.indexOf(object);
      if (stageIndex >= 0) stageObjects.splice(stageIndex, 1);
      const index = objects.indexOf(object);
      if (index >= 0) objects.splice(index, 1);
      app.scene.remove(object);
    },
    removeCell(key) {
      const entry = cells.get(key);
      if (!entry) return false;
      if (entry.mesh) {
        entry.mesh.visible = false;
      } else if (entry.objects) {
        for (const object of entry.objects) {
          const stageIndex = stageObjects.indexOf(object);
          if (stageIndex >= 0) stageObjects.splice(stageIndex, 1);
          const index = objects.indexOf(object);
          if (index >= 0) objects.splice(index, 1);
          app.scene.remove(object);
        }
      }
      cells.delete(key);
      removedCells.set(key, entry);
      return true;
    },
    reset() {
      for (const [key, entry] of removedCells) {
        if (entry.mesh) {
          entry.mesh.visible = true;
        } else if (entry.objects) {
          for (const object of entry.objects) {
            add(object);
            objects.push(object);
          }
        }
        cells.set(key, entry);
      }
      removedCells.clear();
    },
    dispose() {
      for (const object of stageObjects.splice(0)) app.scene.remove(object);
      for (const object of shell.objects) {
        if (object.visible) object.visible = false;
      }
      objects.length = 0;
      cells.clear();
      removedCells.clear();
    },
  };
}
