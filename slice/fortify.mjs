import { TILE_RULES } from "./stage-layouts.mjs";

export function setWallKind(wall, kind) {
  const rules = TILE_RULES[kind];
  wall.element = kind;
  wall.passable = rules.passable;
  wall.shotPasses = rules.shotPasses;
  wall.destructible = rules.destructible;
  wall.health = rules.health;
  wall.colliderHeight = rules.colliderHeight;
  wall.colliderAltitude = rules.colliderAltitude;
  wall.missileHits = 0;
  wall.alive = true;
}

function wallKey(wall) {
  return `${wall.column},${wall.row}`;
}

function ringKeys(stage) {
  const walls = [...stage.walls.values()];
  const eagle = walls.find((wall) => wall.element === "eagle");
  if (!eagle) return [];
  return walls
    .filter((wall) => wall.element === "brick"
      && Math.abs(wall.column - eagle.column) <= 1
      && Math.abs(wall.row - eagle.row) <= 1)
    .map(wallKey);
}

function change(slice, walls, kind, until, events, at) {
  if (walls.length === 0) return;
  for (const wall of walls) setWallKind(wall, kind);
  slice.stage.wallRevision = (slice.stage.wallRevision ?? 0) + 1;
  events.push({
    type: "wall-kind-changed",
    at: at(),
    cells: walls.map((wall) => ({ column: wall.column, row: wall.row })),
    kind,
    until,
  });
}

export function startFortify(slice, duration, occupied, events, at) {
  if (!slice.stage) return;
  const keys = new Set([...(slice.fortify?.cells ?? []), ...ringKeys(slice.stage)]);
  if (keys.size === 0) return;
  slice.fortify = { timer: duration, cells: [...keys] };
  const free = slice.fortify.cells
    .map((key) => slice.stage.walls.get(key))
    .filter((wall) => !occupied(wall));
  change(slice, free, "steel", at() + duration, events, at);
}

export function stepFortify(slice, dt, occupied, events, at) {
  const fortify = slice.fortify;
  if (!fortify) return;
  fortify.timer = Math.max(0, fortify.timer - dt);
  const walls = fortify.cells.map((key) => slice.stage.walls.get(key));
  if (fortify.timer > 0) {
    const late = walls.filter((wall) => wall.element === "brick" && !occupied(wall));
    change(slice, late, "steel", at() + fortify.timer, events, at);
    return;
  }
  const free = walls.filter((wall) => !occupied(wall));
  change(slice, free, "brick", at(), events, at);
  const restored = new Set(free.map(wallKey));
  fortify.cells = fortify.cells.filter((key) => !restored.has(key));
  if (fortify.cells.length === 0) slice.fortify = null;
}
