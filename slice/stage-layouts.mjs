export const ELEMENTS = Object.freeze({
  empty: 0,
  brick: 1,
  steel: 2,
  water: 3,
  trees: 4,
  eagle: 5,
  player_spawn: 6,
  enemy_spawn: 7
});

export const GRID = Object.freeze({
  columns: 13,
  rows: 13,
  cellSize: 2,
  origin: Object.freeze({ x: -12, y: -12 }),
  bounds: Object.freeze({ x: -13, y: -13, w: 26, h: 26 })
});

export const TILE_RULES = Object.freeze({
  brick: Object.freeze({ passable: false, shotPasses: false, destructible: true, health: 2, colliderHeight: 1.5, colliderAltitude: 0 }),
  steel: Object.freeze({ passable: false, shotPasses: false, destructible: false, health: 999, colliderHeight: 1.5, colliderAltitude: 0 }),
  water: Object.freeze({ passable: false, shotPasses: true, destructible: false, health: 999, colliderHeight: 0.5, colliderAltitude: 0 }),
  trees: Object.freeze({ passable: true, shotPasses: true, destructible: true, health: 1, colliderHeight: 2, colliderAltitude: 0.5 }),
  eagle: Object.freeze({ passable: false, shotPasses: false, destructible: true, health: 1, colliderHeight: 2, colliderAltitude: 0 })
});

const TABLES = Object.freeze([
  {
    level: 1,
    table: "LEVEL_1_MAP",
    cells: Object.freeze([
      ["enemy_spawn", "empty", "empty", "empty", "empty", "empty", "enemy_spawn", "empty", "empty", "empty", "empty", "empty", "enemy_spawn"],
      ["empty", "empty", "brick", "empty", "empty", "empty", "brick", "empty", "empty", "empty", "brick", "empty", "empty"],
      ["empty", "brick", "brick", "brick", "empty", "brick", "brick", "brick", "empty", "brick", "brick", "brick", "empty"],
      ["empty", "brick", "trees", "brick", "empty", "brick", "trees", "brick", "empty", "brick", "trees", "brick", "empty"],
      ["empty", "brick", "brick", "brick", "brick", "brick", "brick", "brick", "brick", "brick", "brick", "brick", "empty"],
      ["empty", "empty", "empty", "brick", "empty", "trees", "trees", "trees", "empty", "brick", "empty", "empty", "empty"],
      ["brick", "brick", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "brick", "brick"],
      ["steel", "steel", "empty", "brick", "brick", "water", "water", "water", "brick", "brick", "empty", "steel", "steel"],
      ["empty", "empty", "empty", "brick", "empty", "brick", "steel", "brick", "empty", "brick", "empty", "empty", "empty"],
      ["empty", "brick", "empty", "brick", "empty", "brick", "brick", "brick", "empty", "brick", "empty", "brick", "empty"],
      ["empty", "brick", "trees", "trees", "empty", "empty", "empty", "empty", "empty", "trees", "trees", "brick", "empty"],
      ["empty", "brick", "empty", "brick", "empty", "brick", "brick", "brick", "empty", "brick", "empty", "brick", "empty"],
      ["empty", "empty", "empty", "brick", "player_spawn", "brick", "eagle", "brick", "empty", "brick", "empty", "empty", "empty"]
    ])
  },
  {
    level: 2,
    table: "LEVEL_2_MAP",
    cells: Object.freeze([
      ["enemy_spawn", "empty", "empty", "brick", "empty", "empty", "enemy_spawn", "empty", "empty", "steel", "empty", "empty", "enemy_spawn"],
      ["empty", "brick", "brick", "brick", "empty", "brick", "trees", "brick", "empty", "brick", "brick", "brick", "empty"],
      ["empty", "brick", "empty", "empty", "empty", "brick", "trees", "brick", "empty", "empty", "empty", "brick", "empty"],
      ["steel", "brick", "empty", "brick", "brick", "brick", "brick", "brick", "brick", "brick", "empty", "brick", "steel"],
      ["empty", "brick", "brick", "brick", "empty", "brick", "trees", "brick", "empty", "brick", "empty", "brick", "empty"],
      ["empty", "brick", "brick", "brick", "empty", "brick", "trees", "brick", "empty", "brick", "empty", "brick", "empty"],
      ["trees", "trees", "trees", "trees", "empty", "brick", "steel", "brick", "empty", "trees", "trees", "trees", "trees"],
      ["brick", "brick", "brick", "trees", "empty", "water", "trees", "water", "water", "trees", "brick", "brick", "brick"],
      ["water", "water", "water", "trees", "empty", "water", "water", "water", "empty", "trees", "brick", "brick", "brick"],
      ["empty", "empty", "empty", "empty", "empty", "brick", "water", "brick", "empty", "empty", "trees", "trees", "empty"],
      ["empty", "brick", "brick", "brick", "empty", "brick", "brick", "brick", "empty", "brick", "brick", "brick", "empty"],
      ["empty", "brick", "empty", "brick", "empty", "brick", "brick", "brick", "empty", "brick", "brick", "brick", "empty"],
      ["empty", "steel", "empty", "brick", "player_spawn", "brick", "eagle", "brick", "player_spawn", "brick", "trees", "trees", "empty"]
    ])
  },
  {
    level: 3,
    table: "LEVEL_3_MAP",
    cells: Object.freeze([
      ["enemy_spawn", "empty", "enemy_spawn", "empty", "empty", "empty", "enemy_spawn", "empty", "empty", "empty", "enemy_spawn", "empty", "enemy_spawn"],
      ["empty", "steel", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty"],
      ["empty", "steel", "steel", "steel", "empty", "steel", "steel", "steel", "empty", "steel", "steel", "empty", "empty"],
      ["empty", "empty", "steel", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "steel", "steel", "empty"],
      ["empty", "empty", "empty", "empty", "trees", "trees", "trees", "trees", "trees", "empty", "empty", "empty", "empty"],
      ["empty", "steel", "empty", "trees", "brick", "brick", "brick", "brick", "brick", "trees", "empty", "empty", "empty"],
      ["empty", "steel", "empty", "trees", "brick", "steel", "steel", "steel", "brick", "trees", "empty", "steel", "steel"],
      ["empty", "empty", "empty", "trees", "brick", "steel", "steel", "steel", "brick", "trees", "empty", "empty", "empty"],
      ["brick", "brick", "empty", "trees", "brick", "brick", "brick", "brick", "brick", "trees", "empty", "brick", "brick"],
      ["brick", "steel", "steel", "water", "empty", "empty", "empty", "empty", "empty", "water", "steel", "steel", "brick"],
      ["empty", "steel", "steel", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "steel", "empty", "empty"],
      ["empty", "steel", "empty", "empty", "brick", "brick", "brick", "brick", "brick", "steel", "brick", "brick", "empty"],
      ["empty", "empty", "empty", "empty", "player_spawn", "brick", "eagle", "brick", "player_spawn", "empty", "brick", "brick", "empty"]
    ])
  },
  {
    level: 4,
    table: "LEVEL_4_MAP",
    cells: Object.freeze([
      ["enemy_spawn", "empty", "empty", "enemy_spawn", "empty", "empty", "enemy_spawn", "empty", "empty", "enemy_spawn", "empty", "empty", "enemy_spawn"],
      ["empty", "brick", "empty", "empty", "empty", "brick", "empty", "brick", "empty", "empty", "empty", "brick", "empty"],
      ["empty", "brick", "empty", "water", "empty", "brick", "empty", "brick", "empty", "water", "empty", "brick", "empty"],
      ["empty", "empty", "empty", "water", "empty", "empty", "empty", "empty", "empty", "water", "empty", "empty", "empty"],
      ["empty", "empty", "empty", "water", "empty", "empty", "empty", "empty", "empty", "water", "empty", "empty", "empty"],
      ["water", "water", "trees", "water", "empty", "brick", "steel", "brick", "empty", "water", "trees", "water", "water"],
      ["empty", "empty", "empty", "water", "empty", "steel", "steel", "steel", "empty", "water", "empty", "empty", "empty"],
      ["empty", "empty", "empty", "water", "empty", "brick", "steel", "brick", "empty", "water", "empty", "empty", "empty"],
      ["empty", "brick", "water", "water", "water", "brick", "empty", "brick", "water", "water", "water", "brick", "empty"],
      ["empty", "brick", "empty", "empty", "trees", "trees", "trees", "trees", "trees", "empty", "empty", "brick", "empty"],
      ["empty", "brick", "empty", "brick", "brick", "brick", "trees", "brick", "brick", "brick", "empty", "brick", "empty"],
      ["brick", "empty", "empty", "brick", "empty", "brick", "brick", "brick", "empty", "brick", "empty", "empty", "brick"],
      ["brick", "empty", "empty", "brick", "player_spawn", "brick", "eagle", "brick", "player_spawn", "brick", "empty", "empty", "brick"]
    ])
  },
  {
    level: 5,
    table: "LEVEL_5_MAP",
    cells: Object.freeze([
      ["enemy_spawn", "empty", "enemy_spawn", "empty", "enemy_spawn", "empty", "enemy_spawn", "empty", "enemy_spawn", "empty", "enemy_spawn", "empty", "enemy_spawn"],
      ["empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty"],
      ["empty", "steel", "empty", "brick", "empty", "steel", "empty", "steel", "empty", "brick", "empty", "steel", "empty"],
      ["empty", "steel", "empty", "brick", "empty", "steel", "trees", "steel", "empty", "brick", "empty", "steel", "empty"],
      ["empty", "empty", "empty", "empty", "empty", "trees", "trees", "trees", "empty", "empty", "empty", "empty", "empty"],
      ["empty", "brick", "steel", "brick", "empty", "steel", "trees", "steel", "empty", "brick", "steel", "brick", "empty"],
      ["empty", "empty", "empty", "empty", "empty", "empty", "brick", "empty", "empty", "empty", "empty", "empty", "empty"],
      ["water", "water", "water", "empty", "brick", "brick", "brick", "brick", "brick", "empty", "water", "water", "water"],
      ["empty", "empty", "empty", "empty", "brick", "empty", "empty", "empty", "brick", "empty", "empty", "empty", "empty"],
      ["empty", "steel", "empty", "empty", "brick", "empty", "brick", "empty", "brick", "empty", "empty", "steel", "empty"],
      ["empty", "steel", "empty", "brick", "brick", "empty", "empty", "empty", "brick", "brick", "empty", "steel", "empty"],
      ["empty", "empty", "empty", "brick", "empty", "brick", "brick", "brick", "empty", "brick", "empty", "empty", "empty"],
      ["empty", "empty", "empty", "brick", "player_spawn", "brick", "eagle", "brick", "player_spawn", "brick", "empty", "empty", "empty"]
    ])
  },
  {
    level: 6,
    table: "LEVEL_6_MAP",
    cells: Object.freeze([
      ["enemy_spawn", "empty", "empty", "empty", "enemy_spawn", "empty", "enemy_spawn", "empty", "enemy_spawn", "empty", "empty", "empty", "enemy_spawn"],
      ["empty", "trees", "trees", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "trees", "trees", "empty"],
      ["empty", "trees", "brick", "brick", "empty", "steel", "steel", "steel", "empty", "brick", "brick", "trees", "empty"],
      ["empty", "empty", "brick", "empty", "empty", "steel", "empty", "steel", "empty", "empty", "brick", "empty", "empty"],
      ["empty", "empty", "empty", "empty", "trees", "trees", "trees", "trees", "trees", "empty", "empty", "empty", "empty"],
      ["steel", "empty", "brick", "trees", "brick", "brick", "empty", "brick", "brick", "trees", "brick", "empty", "steel"],
      ["empty", "empty", "empty", "trees", "empty", "empty", "empty", "empty", "empty", "trees", "empty", "empty", "empty"],
      ["empty", "trees", "trees", "trees", "empty", "brick", "brick", "brick", "empty", "trees", "trees", "trees", "empty"],
      ["empty", "trees", "empty", "empty", "empty", "brick", "steel", "brick", "empty", "empty", "empty", "trees", "empty"],
      ["empty", "trees", "empty", "steel", "steel", "brick", "empty", "brick", "steel", "steel", "empty", "trees", "empty"],
      ["empty", "empty", "empty", "steel", "water", "water", "empty", "water", "water", "steel", "empty", "empty", "empty"],
      ["brick", "brick", "empty", "empty", "water", "brick", "brick", "brick", "water", "empty", "empty", "brick", "brick"],
      ["empty", "empty", "empty", "empty", "player_spawn", "brick", "eagle", "brick", "player_spawn", "empty", "empty", "empty", "empty"]
    ])
  },
  {
    level: 7,
    table: "LEVEL_7_MAP",
    cells: Object.freeze([
      ["enemy_spawn", "empty", "enemy_spawn", "empty", "empty", "empty", "enemy_spawn", "empty", "empty", "empty", "enemy_spawn", "empty", "enemy_spawn"],
      ["empty", "empty", "empty", "empty", "brick", "empty", "empty", "empty", "brick", "empty", "empty", "empty", "empty"],
      ["empty", "steel", "steel", "steel", "brick", "steel", "empty", "steel", "brick", "steel", "steel", "steel", "empty"],
      ["empty", "steel", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "steel", "empty"],
      ["empty", "steel", "empty", "brick", "brick", "brick", "steel", "brick", "brick", "brick", "empty", "steel", "empty"],
      ["empty", "empty", "empty", "brick", "water", "water", "water", "water", "water", "brick", "empty", "empty", "empty"],
      ["brick", "empty", "empty", "steel", "water", "steel", "steel", "steel", "water", "steel", "empty", "empty", "brick"],
      ["empty", "empty", "empty", "brick", "water", "water", "water", "water", "water", "brick", "empty", "empty", "empty"],
      ["empty", "steel", "empty", "brick", "brick", "brick", "empty", "brick", "brick", "brick", "empty", "steel", "empty"],
      ["empty", "steel", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "steel", "empty"],
      ["empty", "steel", "steel", "steel", "empty", "steel", "steel", "steel", "empty", "steel", "steel", "steel", "empty"],
      ["empty", "empty", "empty", "empty", "empty", "steel", "brick", "steel", "empty", "empty", "empty", "empty", "empty"],
      ["empty", "empty", "empty", "empty", "player_spawn", "brick", "eagle", "brick", "player_spawn", "empty", "empty", "empty", "empty"]
    ])
  },
  {
    level: 8,
    table: "LEVEL_8_MAP",
    cells: Object.freeze([
      ["enemy_spawn", "empty", "empty", "enemy_spawn", "empty", "empty", "enemy_spawn", "empty", "empty", "enemy_spawn", "empty", "empty", "enemy_spawn"],
      ["empty", "empty", "empty", "empty", "empty", "trees", "trees", "trees", "empty", "empty", "empty", "empty", "empty"],
      ["empty", "brick", "empty", "brick", "empty", "trees", "empty", "trees", "empty", "brick", "empty", "brick", "empty"],
      ["empty", "empty", "steel", "empty", "empty", "trees", "empty", "trees", "empty", "empty", "steel", "empty", "empty"],
      ["empty", "brick", "empty", "brick", "empty", "empty", "empty", "empty", "empty", "brick", "empty", "brick", "empty"],
      ["empty", "empty", "empty", "empty", "empty", "steel", "steel", "steel", "empty", "empty", "empty", "empty", "empty"],
      ["empty", "trees", "trees", "trees", "empty", "steel", "water", "steel", "empty", "trees", "trees", "trees", "empty"],
      ["empty", "trees", "empty", "trees", "empty", "steel", "steel", "steel", "empty", "trees", "empty", "trees", "empty"],
      ["empty", "trees", "empty", "trees", "empty", "empty", "empty", "empty", "empty", "trees", "empty", "trees", "empty"],
      ["empty", "empty", "empty", "empty", "empty", "brick", "empty", "brick", "empty", "empty", "empty", "empty", "empty"],
      ["brick", "brick", "empty", "brick", "brick", "brick", "empty", "brick", "brick", "brick", "empty", "brick", "brick"],
      ["brick", "empty", "empty", "empty", "brick", "brick", "brick", "brick", "brick", "empty", "empty", "empty", "brick"],
      ["brick", "empty", "empty", "empty", "player_spawn", "brick", "eagle", "brick", "player_spawn", "empty", "empty", "empty", "brick"]
    ])
  },
  {
    level: 9,
    table: "LEVEL_9_MAP",
    cells: Object.freeze([
      ["enemy_spawn", "empty", "empty", "empty", "enemy_spawn", "empty", "enemy_spawn", "empty", "enemy_spawn", "empty", "empty", "empty", "enemy_spawn"],
      ["empty", "water", "water", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "water", "water", "empty"],
      ["empty", "water", "empty", "empty", "empty", "brick", "empty", "brick", "empty", "empty", "empty", "water", "empty"],
      ["empty", "empty", "empty", "water", "water", "brick", "empty", "brick", "water", "water", "empty", "empty", "empty"],
      ["steel", "empty", "empty", "water", "empty", "empty", "empty", "empty", "empty", "water", "empty", "empty", "steel"],
      ["steel", "brick", "empty", "water", "empty", "steel", "steel", "steel", "empty", "water", "empty", "brick", "steel"],
      ["empty", "brick", "empty", "water", "water", "steel", "steel", "steel", "water", "water", "empty", "brick", "empty"],
      ["empty", "empty", "empty", "empty", "water", "empty", "empty", "empty", "water", "empty", "empty", "empty", "empty"],
      ["empty", "brick", "brick", "empty", "water", "brick", "brick", "brick", "water", "empty", "brick", "brick", "empty"],
      ["empty", "brick", "steel", "empty", "empty", "empty", "trees", "empty", "empty", "empty", "steel", "brick", "empty"],
      ["empty", "empty", "steel", "empty", "brick", "brick", "trees", "brick", "brick", "empty", "steel", "empty", "empty"],
      ["brick", "empty", "empty", "empty", "brick", "brick", "brick", "brick", "brick", "empty", "empty", "empty", "brick"],
      ["brick", "empty", "empty", "empty", "player_spawn", "brick", "eagle", "brick", "player_spawn", "empty", "empty", "empty", "brick"]
    ])
  },
  {
    level: 10,
    table: "LEVEL_10_MAP",
    cells: Object.freeze([
      ["enemy_spawn", "empty", "enemy_spawn", "empty", "enemy_spawn", "empty", "enemy_spawn", "empty", "enemy_spawn", "empty", "enemy_spawn", "empty", "enemy_spawn"],
      ["empty", "empty", "empty", "empty", "empty", "water", "water", "water", "empty", "empty", "empty", "empty", "empty"],
      ["empty", "steel", "empty", "steel", "empty", "water", "empty", "water", "empty", "steel", "empty", "steel", "empty"],
      ["empty", "steel", "trees", "steel", "empty", "empty", "empty", "empty", "empty", "steel", "trees", "steel", "empty"],
      ["empty", "empty", "trees", "empty", "empty", "brick", "brick", "brick", "empty", "empty", "trees", "empty", "empty"],
      ["brick", "empty", "empty", "empty", "brick", "steel", "steel", "steel", "brick", "empty", "empty", "empty", "brick"],
      ["brick", "steel", "empty", "steel", "brick", "steel", "steel", "steel", "brick", "steel", "empty", "steel", "brick"],
      ["brick", "empty", "empty", "empty", "brick", "brick", "empty", "brick", "brick", "empty", "empty", "empty", "brick"],
      ["empty", "empty", "water", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "water", "empty", "empty"],
      ["empty", "steel", "water", "steel", "empty", "brick", "empty", "brick", "empty", "steel", "water", "steel", "empty"],
      ["empty", "steel", "empty", "steel", "empty", "brick", "brick", "brick", "empty", "steel", "empty", "steel", "empty"],
      ["empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty"],
      ["empty", "empty", "empty", "empty", "player_spawn", "brick", "eagle", "brick", "player_spawn", "empty", "empty", "empty", "empty"]
    ])
  }
]);

export function cellCenter(column, row) {
  return {
    x: GRID.origin.x + column * GRID.cellSize,
    y: GRID.origin.y + row * GRID.cellSize
  };
}

export function elementAt(stage, column, row) {
  if (!Number.isInteger(column) || !Number.isInteger(row)) return null;
  if (row < 0 || row >= stage.cells.length) return null;
  const rowCells = stage.cells[row];
  if (column < 0 || column >= rowCells.length) return null;
  return rowCells[column];
}

function markerAt(column, row) {
  return Object.freeze({ column, row, ...cellCenter(column, row) });
}

function markersOf(cells, element) {
  const markers = [];
  for (let row = 0; row < cells.length; row += 1) {
    for (let column = 0; column < cells[row].length; column += 1) {
      if (cells[row][column] === element) markers.push(markerAt(column, row));
    }
  }
  return Object.freeze(markers);
}

function buildStage({ level, table, cells, bossGate }) {
  const eagles = markersOf(cells, "eagle");
  return Object.freeze({
    level,
    table,
    cells,
    ...(bossGate ? { bossGate: Object.freeze({ ...bossGate }) } : {}),
    base: eagles.length === 1 ? eagles[0] : null,
    spawns: Object.freeze({
      player: markersOf(cells, "player_spawn"),
      enemy: markersOf(cells, "enemy_spawn")
    })
  });
}

export const STAGES = Object.freeze(TABLES.map(buildStage));
