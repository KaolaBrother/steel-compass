import { TILE_RULES } from "../slice/stage-layouts.mjs";

export const ELEMENT_ORDER = Object.freeze([
  "empty",
  "brick",
  "steel",
  "water",
  "trees",
  "eagle",
  "player_spawn",
  "enemy_spawn",
]);

export const SCENERY = Object.freeze({
  cellSize: 2,
  footprint: 1.8,
  ground: Object.freeze({
    width: 29.9,
    depth: 29.9,
    thickness: 0.1,
    y: -0.6,
    columns: 13,
    rows: 13,
    gridLine: 0.02,
  }),
  boundary: Object.freeze({
    span: 26,
    length: 27,
    thickness: 2,
    height: 2,
    offset: 0.5,
  }),
  heights: Object.freeze({ brick: 1.5, steel: 1.5, water: 0.5, trees: 2, eagle: 2 }),
  colors: Object.freeze({
    brick: Object.freeze({ r: 0.7, g: 0.3, b: 0.2 }),
    steel: Object.freeze({ r: 0.5, g: 0.5, b: 0.6 }),
    steelEdge: Object.freeze({ r: 0.72, g: 0.72, b: 0.8 }),
    water: Object.freeze({ r: 0.2, g: 0.4, b: 0.8 }),
    trees: Object.freeze({ r: 0.2, g: 0.5, b: 0.2 }),
    trunk: Object.freeze({ r: 0.4, g: 0.3, b: 0.2 }),
    treeGround: Object.freeze({ r: 0.3, g: 0.2, b: 0.1 }),
    eagle: Object.freeze({ r: 0.8, g: 0.7, b: 0.2 }),
    eagleHead: Object.freeze({ r: 0.92, g: 0.88, b: 0.7 }),
    eagleBase: Object.freeze({ r: 0.24, g: 0.24, b: 0.3 }),
    playerSpawn: Object.freeze({ r: 0, g: 1, b: 0 }),
    enemySpawn: Object.freeze({ r: 1, g: 0, b: 0 }),
  }),
  waterOpacity: 0.7,
  waterMetallic: 0.1,
  waterRoughness: 0.35,
  glint: Object.freeze({
    width: 0.42,
    height: 0.05,
    lift: 0.3,
    edge: 0.2,
    opacity: 0.3,
    speed: 0.45,
    color: Object.freeze({ r: 0.75, g: 0.9, b: 1 }),
  }),
  steelMetallic: 0.8,
  steelRoughness: 0.2,
  steelRenderMetalness: 0.35,
  steelRenderRoughness: 0.4,
  tree: Object.freeze({
    count: 5,
    inset: 0.3,
    scaleMin: 0.7,
    scaleMax: 1.35,
    trunkRadius: 0.1,
    trunkHeight: 0.5,
    crownRadius: 0.4,
    crownY: 0.55,
    plateThickness: 0.1,
  }),
  spawnMarker: Object.freeze({ radius: 0.5, height: 0.02, lift: 0.02 }),
  frame: Object.freeze({ fov: 36, elevation: 68, margin: 2.5, height: 2, near: 0.1, far: 500, clearance: 4 }),
  rules: Object.freeze(
    Object.fromEntries(
      Object.entries(TILE_RULES).map(([kind, rule]) => [
        kind,
        Object.freeze({ passable: rule.passable, destructible: rule.destructible, health: rule.health }),
      ]),
    ),
  ),
});

export function colorValue(color) {
  const channel = (value) => Math.max(0, Math.min(255, Math.round(value * 255)));
  return (channel(color.r) << 16) | (channel(color.g) << 8) | channel(color.b);
}

export function colorHex(color) {
  const channel = (value) => {
    const byte = Math.max(0, Math.min(255, Math.round(value * 255)));
    return byte.toString(16).padStart(2, "0");
  };
  return `#${channel(color.r)}${channel(color.g)}${channel(color.b)}`;
}

export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function cellCenter(grid, column, row) {
  return {
    x: grid.origin.x + column * grid.cellSize,
    y: grid.origin.y + row * grid.cellSize,
  };
}

function tileParts(kind, x, z, color) {
  if (kind === "brick") {
    const height = SCENERY.heights.brick;
    return {
      passable: SCENERY.rules.brick.passable,
      destructible: SCENERY.rules.brick.destructible,
      health: SCENERY.rules.brick.health,
      size: { width: SCENERY.footprint, height, depth: SCENERY.footprint },
      parts: [
        {
          shape: "box",
          width: SCENERY.footprint,
          height,
          depth: SCENERY.footprint,
          x: 0,
          y: height / 2,
          z: 0,
          color,
          texture: "brick",
        },
      ],
    };
  }
  if (kind === "steel") {
    const height = SCENERY.heights.steel;
    return {
      passable: SCENERY.rules.steel.passable,
      destructible: SCENERY.rules.steel.destructible,
      health: SCENERY.rules.steel.health,
      size: { width: SCENERY.footprint, height, depth: SCENERY.footprint },
      parts: [
        {
          shape: "box",
          width: SCENERY.footprint,
          height,
          depth: SCENERY.footprint,
          x: 0,
          y: height / 2,
          z: 0,
          color,
          texture: "steel",
          metallic: SCENERY.steelMetallic,
          roughness: SCENERY.steelRoughness,
        },
      ],
    };
  }
  if (kind === "water") {
    const height = SCENERY.heights.water;
    return {
      passable: SCENERY.rules.water.passable,
      destructible: SCENERY.rules.water.destructible,
      health: SCENERY.rules.water.health,
      size: { width: SCENERY.footprint, height, depth: SCENERY.footprint },
      parts: [
        {
          shape: "box",
          width: SCENERY.footprint,
          height,
          depth: SCENERY.footprint,
          x: 0,
          y: 0,
          z: 0,
          color,
          opacity: SCENERY.waterOpacity,
          metallic: SCENERY.waterMetallic,
          roughness: SCENERY.waterRoughness,
        },
      ],
    };
  }
  if (kind === "eagle") {
    const height = SCENERY.heights.eagle;
    return {
      passable: SCENERY.rules.eagle.passable,
      destructible: SCENERY.rules.eagle.destructible,
      health: SCENERY.rules.eagle.health,
      size: { width: SCENERY.footprint, height, depth: SCENERY.footprint },
      parts: [
        {
          shape: "box",
          width: SCENERY.footprint,
          height: height * 0.2,
          depth: SCENERY.footprint,
          x: 0,
          y: -height * 0.4,
          z: 0,
          color: SCENERY.colors.eagleBase,
        },
        {
          shape: "cylinder",
          radiusTop: SCENERY.footprint * 0.3,
          radiusBottom: SCENERY.footprint * 0.3,
          height: height * 0.6,
          x: 0,
          y: -height * 0.1,
          z: 0,
          color: SCENERY.colors.eagle,
        },
        {
          shape: "sphere",
          radius: SCENERY.footprint * 0.2,
          widthSegments: 12,
          heightSegments: 8,
          x: 0,
          y: height * 0.2,
          z: 0,
          color: SCENERY.colors.eagleHead,
        },
        {
          shape: "box",
          width: SCENERY.footprint * 0.72,
          height: height * 0.08,
          depth: SCENERY.footprint * 0.34,
          x: -SCENERY.footprint * 0.42,
          y: height * 0.04,
          z: 0,
          rotationZ: (32 * Math.PI) / 180,
          color: SCENERY.colors.eagle,
        },
        {
          shape: "box",
          width: SCENERY.footprint * 0.72,
          height: height * 0.08,
          depth: SCENERY.footprint * 0.34,
          x: SCENERY.footprint * 0.42,
          y: height * 0.04,
          z: 0,
          rotationZ: (-32 * Math.PI) / 180,
          color: SCENERY.colors.eagle,
        },
      ],
    };
  }
  if (kind === "trees") {
    const height = SCENERY.heights.trees;
    const seed = Math.trunc(SCENERY.footprint * 1000 + SCENERY.footprint * 100)
      + Math.round((x + 64) * 97 + (z + 64) * 389);
    const random = mulberry32(seed);
    const trees = [];
    const inset = SCENERY.footprint / 2 - SCENERY.tree.inset;
    for (let index = 0; index < SCENERY.tree.count; index += 1) {
      const tx = -inset + random() * inset * 2;
      const tz = -inset + random() * inset * 2;
      const sx = SCENERY.tree.scaleMin + random() * (SCENERY.tree.scaleMax - SCENERY.tree.scaleMin);
      const sy = SCENERY.tree.scaleMin + random() * (SCENERY.tree.scaleMax - SCENERY.tree.scaleMin);
      const sz = SCENERY.tree.scaleMin + random() * (SCENERY.tree.scaleMax - SCENERY.tree.scaleMin);
      trees.push({
        x: x + tx,
        z: z + tz,
        scale: { x: sx, y: sy, z: sz },
        trunk: {
          radius: SCENERY.tree.trunkRadius,
          height: SCENERY.tree.trunkHeight,
          y: 0.5 + (SCENERY.tree.trunkHeight / 2) * sy,
        },
        crown: {
          radius: SCENERY.tree.crownRadius,
          y: 0.5 + SCENERY.tree.crownY * sy,
        },
      });
    }
    const plateY = 0.5 - height / 2 + SCENERY.tree.plateThickness / 2;
    let canopyBottom = Number.POSITIVE_INFINITY;
    let canopyTop = Number.NEGATIVE_INFINITY;
    for (const tree of trees) {
      canopyBottom = Math.min(canopyBottom, tree.crown.y - tree.crown.radius * tree.scale.y);
      canopyTop = Math.max(canopyTop, tree.crown.y + tree.crown.radius * tree.scale.y);
    }
    return {
      passable: SCENERY.rules.trees.passable,
      destructible: SCENERY.rules.trees.destructible,
      health: SCENERY.rules.trees.health,
      size: { width: SCENERY.footprint, height, depth: SCENERY.footprint },
      parts: [
        {
          shape: "box",
          width: SCENERY.footprint,
          height: SCENERY.tree.plateThickness,
          depth: SCENERY.footprint,
          x: 0,
          y: plateY,
          z: 0,
          color: SCENERY.colors.treeGround,
        },
      ],
      trees,
      concealment: {
        passable: SCENERY.rules.trees.passable,
        trees: trees.length,
        canopyBottom,
        canopyTop,
      },
    };
  }
  throw new Error(`unsupported scenery tile: ${kind}`);
}

function boundaryWalls() {
  const { span, length, thickness, height, offset } = SCENERY.boundary;
  const outer = span / 2 + offset + thickness / 2;
  return [
    { name: "boundary-north", x: 0, z: -outer, width: length, height, depth: thickness },
    { name: "boundary-south", x: 0, z: outer, width: length, height, depth: thickness },
    { name: "boundary-west", x: -outer, z: 0, width: thickness, height, depth: length },
    { name: "boundary-east", x: outer, z: 0, width: thickness, height, depth: length },
  ];
}

function countElements(cells) {
  const counts = Object.fromEntries(ELEMENT_ORDER.map((element) => [element, 0]));
  for (const row of cells) {
    for (const element of row) {
      if (counts[element] === undefined) {
        throw new Error(`unknown map element: ${element}`);
      }
      counts[element] += 1;
    }
  }
  return counts;
}

export function planStage(stage, grid) {
  if (!stage || !Array.isArray(stage.cells)) {
    throw new Error("planStage needs a stage with cells");
  }
  if (!grid || !grid.origin) {
    throw new Error("planStage needs the shared GRID");
  }
  const tiles = [];
  const spawns = [];
  for (let row = 0; row < stage.cells.length; row += 1) {
    const cells = stage.cells[row];
    for (let column = 0; column < cells.length; column += 1) {
      const element = cells[column];
      const center = cellCenter(grid, column, row);
      if (element === "player_spawn" || element === "enemy_spawn") {
        spawns.push({
          kind: element,
          column,
          row,
          x: center.x,
          z: center.y,
          marker: {
            radius: SCENERY.spawnMarker.radius,
            height: SCENERY.spawnMarker.height,
            color: element === "player_spawn" ? SCENERY.colors.playerSpawn : SCENERY.colors.enemySpawn,
            emissive: true,
          },
        });
        continue;
      }
      if (element === "empty") continue;
      const base = tileParts(element, center.x, center.y, SCENERY.colors[element]);
      tiles.push({
        kind: element,
        element,
        column,
        row,
        x: center.x,
        z: center.y,
        ...base,
      });
    }
  }
  const counts = countElements(stage.cells);
  return {
    level: stage.level,
    table: stage.table,
    columns: stage.cells[0].length,
    rows: stage.cells.length,
    cellSize: grid.cellSize,
    origin: { x: grid.origin.x, y: grid.origin.y },
    bounds: { x: grid.bounds.x, y: grid.bounds.y, w: grid.bounds.w, h: grid.bounds.h },
    ground: {
      ...SCENERY.ground,
      x: 0,
      z: 0,
      grid: {
        columns: SCENERY.ground.columns,
        rows: SCENERY.ground.rows,
        cellSize: SCENERY.cellSize,
        line: SCENERY.ground.gridLine,
      },
    },
    boundary: boundaryWalls(),
    tiles,
    obstacles: tiles.filter((tile) => !tile.passable),
    cover: tiles.filter((tile) => tile.passable),
    spawns,
    counts,
    base: stage.base,
  };
}

export function stageLevelFromSearch(search) {
  const params = new URLSearchParams(search ?? "");
  const raw = params.get("stage") ?? params.get("level");
  if (raw === null || !/^\d+$/.test(raw)) return 1;
  const level = Number(raw);
  return level >= 1 && level <= 10 ? level : 1;
}

function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function hullPoints(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper = [];
  for (const point of [...sorted].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop();
    upper.push(point);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

function rectSeparation(polygon, rect) {
  const axes = [{ x: 1, y: 0 }, { x: 0, y: 1 }];
  for (let index = 0; index < polygon.length; index += 1) {
    const next = polygon[(index + 1) % polygon.length];
    const edge = { x: next.x - polygon[index].x, y: next.y - polygon[index].y };
    const length = Math.hypot(edge.x, edge.y) || 1;
    axes.push({ x: -edge.y / length, y: edge.x / length });
  }
  let best = null;
  const rectCorners = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.w, y: rect.y },
    { x: rect.x, y: rect.y + rect.h },
    { x: rect.x + rect.w, y: rect.y + rect.h },
  ];
  for (const axis of axes) {
    let polyMin = Number.POSITIVE_INFINITY;
    let polyMax = Number.NEGATIVE_INFINITY;
    for (const point of polygon) {
      const along = point.x * axis.x + point.y * axis.y;
      if (along < polyMin) polyMin = along;
      if (along > polyMax) polyMax = along;
    }
    let rectMin = Number.POSITIVE_INFINITY;
    let rectMax = Number.NEGATIVE_INFINITY;
    for (const point of rectCorners) {
      const along = point.x * axis.x + point.y * axis.y;
      if (along < rectMin) rectMin = along;
      if (along > rectMax) rectMax = along;
    }
    const overlap = Math.min(polyMax, rectMax) - Math.max(polyMin, rectMin);
    if (overlap <= 0) return null;
    const sign = polyMin + polyMax > rectMin + rectMax ? 1 : -1;
    if (!best || overlap < best.depth) {
      best = { depth: overlap, x: axis.x * sign, y: axis.y * sign };
    }
  }
  return best;
}

function frameCorners(frame, height) {
  const corners = [];
  for (const y of [0, height]) {
    for (const [x, z] of [
      [frame.x, frame.y],
      [frame.x + frame.w, frame.y],
      [frame.x, frame.y + frame.h],
      [frame.x + frame.w, frame.y + frame.h],
    ]) {
      corners.push({ x, y, z });
    }
  }
  return corners;
}

function frameView(plan, aspect, options = {}) {
  const fov = options.fov ?? SCENERY.frame.fov;
  const elevation = ((options.elevation ?? SCENERY.frame.elevation) * Math.PI) / 180;
  const margin = options.margin ?? SCENERY.frame.margin;
  const height = options.height ?? SCENERY.frame.height;
  const near = options.near ?? SCENERY.frame.near;
  const far = options.far ?? SCENERY.frame.far;
  if (!Number.isFinite(aspect) || aspect <= 0) {
    throw new Error(`frameView needs a positive aspect, got ${aspect}`);
  }
  const bounds = plan.bounds;
  const frame = {
    x: bounds.x - margin,
    y: bounds.y - margin,
    w: bounds.w + margin * 2,
    h: bounds.h + margin * 2,
  };
  const target = { x: bounds.x + bounds.w / 2, y: 0, z: bounds.y + bounds.h / 2 };
  const direction = { x: 0, y: Math.sin(elevation), z: Math.cos(elevation) };
  const forward = { x: -direction.x, y: -direction.y, z: -direction.z };
  const right = { x: 1, y: 0, z: 0 };
  const up = {
    x: right.y * forward.z - right.z * forward.y,
    y: right.z * forward.x - right.x * forward.z,
    z: right.x * forward.y - right.y * forward.x,
  };
  const corners = frameCorners(frame, height);
  const tanY = Math.tan((fov * Math.PI) / 360);
  const tanX = tanY * aspect;
  const viewport = options.viewport;
  const obstacles = viewport && options.obstacles ? options.obstacles : null;
  if (!obstacles) {
    const view = (distance) => {
      const position = {
        x: target.x + direction.x * distance,
        y: target.y + direction.y * distance,
        z: target.z + direction.z * distance,
      };
      let worst = 0;
      for (const corner of corners) {
        const rel = { x: corner.x - position.x, y: corner.y - position.y, z: corner.z - position.z };
        const depth = dot(rel, forward);
        if (depth <= near) return Number.POSITIVE_INFINITY;
        const ndcX = dot(rel, right) / (depth * tanX);
        const ndcY = dot(rel, up) / (depth * tanY);
        worst = Math.max(worst, Math.abs(ndcX), Math.abs(ndcY));
      }
      return worst;
    };
    let low = 0.001;
    let high = far;
    for (let index = 0; index < 60; index += 1) {
      const middle = (low + high) / 2;
      if (view(middle) > 0.98) low = middle;
      else high = middle;
    }
    const distance = high;
    const position = {
      x: target.x + direction.x * distance,
      y: target.y + direction.y * distance,
      z: target.z + direction.z * distance,
    };
    const projected = corners.map((corner) => {
      const rel = { x: corner.x - position.x, y: corner.y - position.y, z: corner.z - position.z };
      const depth = dot(rel, forward);
      return {
        x: dot(rel, right) / (depth * tanX),
        y: dot(rel, up) / (depth * tanY),
        depth,
      };
    });
    const coverage = projected.reduce(
      (worst, point) => Math.max(worst, Math.abs(point.x), Math.abs(point.y)),
      0,
    );
    return {
      fov,
      aspect,
      near,
      far,
      elevation: (elevation * 180) / Math.PI,
      margin,
      distance,
      target,
      position,
      shift: { x: 0, y: 0 },
      frame,
      corners,
      projected,
      coverage,
      tanY,
      tanX,
    };
  }
  const viewportWidth = viewport.width;
  const viewportHeight = viewport.height;
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0 || !Number.isFinite(viewportHeight) || viewportHeight <= 0) {
    throw new Error(`frameView needs a positive viewport, got ${viewportWidth}x${viewportHeight}`);
  }
  const clearance = options.clearance ?? SCENERY.frame.clearance;
  const insets = options.insets ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const shake = options.shake ?? { x: 0, y: 0, z: 0 };
  let margins = { x: clearance, y: clearance };
  const makeConstraints = () => ({
    canvas: {
      x: Math.max(margins.x, insets.left ?? 0),
      y: Math.max(margins.y, insets.top ?? 0),
      w: viewportWidth - Math.max(margins.x, insets.left ?? 0) - Math.max(margins.x, insets.right ?? 0),
      h: viewportHeight - Math.max(margins.y, insets.top ?? 0) - Math.max(margins.y, insets.bottom ?? 0),
    },
    inflated: obstacles.map((rect) => ({
      x: rect.x - margins.x,
      y: rect.y - margins.y,
      w: rect.w + margins.x * 2,
      h: rect.h + margins.y * 2,
    })),
  });
  let { canvas, inflated } = makeConstraints();
  const projectCss = (distance, shiftX, shiftY) => {
    const position = {
      x: target.x + direction.x * distance + shiftX * right.x + shiftY * up.x,
      y: target.y + direction.y * distance + shiftX * right.y + shiftY * up.y,
      z: target.z + direction.z * distance + shiftX * right.z + shiftY * up.z,
    };
    return {
      position,
      points: corners.map((corner) => {
        const rel = { x: corner.x - position.x, y: corner.y - position.y, z: corner.z - position.z };
        const depth = dot(rel, forward);
        const ndcX = dot(rel, right) / (depth * tanX);
        const ndcY = dot(rel, up) / (depth * tanY);
        return { x: ((ndcX + 1) * viewportWidth) / 2, y: ((1 - ndcY) * viewportHeight) / 2, depth };
      }),
    };
  };
  const displacement = (distance, shiftX, shiftY) => {
    const { points } = projectCss(distance, shiftX, shiftY);
    const polygon = hullPoints(points);
    let moveX = 0;
    let moveY = 0;
    let blocked = false;
    for (const point of points) {
      if (point.depth <= near) blocked = true;
    }
    for (const rect of inflated) {
      const separation = rectSeparation(polygon, rect);
      if (separation) {
        blocked = true;
        moveX += separation.x * separation.depth;
        moveY += separation.y * separation.depth;
      }
    }
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const point of polygon) {
      if (point.x < minX) minX = point.x;
      if (point.x > maxX) maxX = point.x;
      if (point.y < minY) minY = point.y;
      if (point.y > maxY) maxY = point.y;
    }
    if (minX < canvas.x) { moveX += canvas.x - minX; blocked = true; }
    if (maxX > canvas.x + canvas.w) { moveX -= maxX - (canvas.x + canvas.w); blocked = true; }
    if (minY < canvas.y) { moveY += canvas.y - minY; blocked = true; }
    if (maxY > canvas.y + canvas.h) { moveY -= maxY - (canvas.y + canvas.h); blocked = true; }
    return { moveX, moveY, blocked, polygon };
  };
  let shiftX = 0;
  let shiftY = 0;
  const settle = (distance, iterations = 40) => {
    shiftX = 0;
    shiftY = 0;
    for (let index = 0; index < iterations; index += 1) {
      const step = displacement(distance, shiftX, shiftY);
      if (!step.blocked) return step.polygon;
      shiftX -= (step.moveX * 2 * distance * tanX) / viewportWidth;
      shiftY += (step.moveY * 2 * distance * tanY) / viewportHeight;
    }
    return null;
  };
  let distance = far;
  let polygon = null;
  for (let pass = 0; pass < 3; pass += 1) {
    ({ canvas, inflated } = makeConstraints());
    let low = near + 0.001;
    let high = far;
    let bestPolygon = null;
    for (let index = 0; index < 48; index += 1) {
      const middle = (low + high) / 2;
      const found = settle(middle);
      if (found) {
        high = middle;
        bestPolygon = found;
      } else {
        low = middle;
      }
    }
    distance = high;
    const settled = settle(distance, 80) ?? bestPolygon;
    const probe = projectCss(distance, shiftX, shiftY);
    polygon = settled ?? hullPoints(probe.points);
    const minDepth = Math.max(
      near + 0.001,
      Math.min(...probe.points.map((point) => point.depth)),
    );
    const next = {
      x: clearance + (Math.abs(shake.x) * viewportWidth) / (2 * minDepth * tanX),
      y: clearance
        + ((Math.abs(shake.y) + Math.abs(shake.z * up.z)) * viewportHeight) / (2 * minDepth * tanY),
    };
    if (next.x <= margins.x && next.y <= margins.y) break;
    margins = { x: Math.max(next.x, margins.x), y: Math.max(next.y, margins.y) };
  }
  const { position, points } = projectCss(distance, shiftX, shiftY);
  const projected = points.map((point) => ({
    x: (point.x * 2) / viewportWidth - 1,
    y: 1 - (point.y * 2) / viewportHeight,
    depth: point.depth,
  }));
  const coverage = projected.reduce(
    (worst, point) => Math.max(worst, Math.abs(point.x), Math.abs(point.y)),
    0,
  );
  const shiftedTarget = {
    x: target.x + shiftX * right.x + shiftY * up.x,
    y: target.y + shiftX * right.y + shiftY * up.y,
    z: target.z + shiftX * right.z + shiftY * up.z,
  };
  return {
    fov,
    aspect,
    near,
    far,
    elevation: (elevation * 180) / Math.PI,
    margin,
    clearance,
    distance,
    target: shiftedTarget,
    position,
    shift: { x: shiftX, y: shiftY },
    frame,
    corners,
    projected,
    coverage,
    tanY,
    tanX,
    viewport: { width: viewportWidth, height: viewportHeight },
    obstacles: obstacles.map((rect) => ({ ...rect })),
    canvas,
    margins: { ...margins },
    polygon,
  };
}

export function fogScaleForView(plan, distance) {
  const reference = frameView(plan, 16 / 9).distance;
  return distance > reference ? reference / distance : 1;
}

export { frameView };
