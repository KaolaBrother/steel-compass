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
    name: "砖墙庭院 · Brick Courtyard",
    landmark: "the brick U",
    tacticalIdea: "three lanes, one base — watch all three",
    cells: Object.freeze([
      ["enemy_spawn", "empty", "empty", "empty", "empty", "empty", "enemy_spawn", "empty", "empty", "empty", "empty", "empty", "enemy_spawn"],
      ["empty", "empty", "brick", "brick", "empty", "empty", "brick", "empty", "empty", "brick", "brick", "empty", "empty"],
      ["empty", "empty", "brick", "brick", "empty", "empty", "empty", "empty", "empty", "brick", "brick", "empty", "empty"],
      ["empty", "empty", "empty", "empty", "empty", "brick", "brick", "brick", "empty", "empty", "empty", "empty", "empty"],
      ["empty", "brick", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "brick", "empty"],
      ["empty", "brick", "empty", "empty", "empty", "water", "water", "water", "empty", "empty", "empty", "brick", "empty"],
      ["empty", "brick", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "brick", "empty"],
      ["empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty"],
      ["steel", "trees", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty"],
      ["trees", "trees", "brick", "brick", "empty", "brick", "brick", "brick", "brick", "brick", "empty", "empty", "empty"],
      ["empty", "empty", "brick", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "brick", "empty", "empty"],
      ["empty", "empty", "brick", "empty", "empty", "brick", "brick", "brick", "empty", "empty", "brick", "empty", "empty"],
      ["player_spawn", "empty", "brick", "empty", "empty", "brick", "eagle", "brick", "empty", "empty", "brick", "empty", "empty"]
    ])
  },
  {
    level: 2,
    table: "LEVEL_2_MAP",
    name: "老城小巷 · Old Town Alleys",
    landmark: "the long street",
    tacticalIdea: "the fast ones take the long street",
    cells: Object.freeze([
      ["enemy_spawn", "brick", "brick", "brick", "brick", "brick", "enemy_spawn", "empty", "empty", "steel", "empty", "empty", "enemy_spawn"],
      ["empty", "empty", "empty", "empty", "brick", "empty", "trees", "brick", "empty", "brick", "brick", "brick", "empty"],
      ["empty", "brick", "empty", "empty", "brick", "empty", "trees", "brick", "empty", "empty", "empty", "brick", "empty"],
      ["brick", "empty", "brick", "brick", "empty", "empty", "brick", "brick", "brick", "empty", "empty", "brick", "steel"],
      ["brick", "empty", "brick", "brick", "brick", "empty", "trees", "brick", "empty", "brick", "empty", "brick", "empty"],
      ["brick", "empty", "brick", "brick", "brick", "empty", "trees", "brick", "empty", "brick", "empty", "brick", "empty"],
      ["brick", "brick", "brick", "trees", "brick", "empty", "steel", "brick", "empty", "trees", "trees", "trees", "trees"],
      ["empty", "empty", "empty", "trees", "empty", "brick", "trees", "water", "water", "trees", "brick", "brick", "brick"],
      ["water", "water", "water", "trees", "brick", "brick", "water", "water", "empty", "trees", "brick", "brick", "brick"],
      ["empty", "empty", "empty", "empty", "empty", "steel", "water", "steel", "brick", "empty", "empty", "empty", "empty"],
      ["empty", "brick", "empty", "brick", "empty", "brick", "brick", "brick", "brick", "brick", "brick", "empty", "empty"],
      ["empty", "empty", "empty", "brick", "empty", "brick", "brick", "brick", "steel", "brick", "brick", "brick", "empty"],
      ["empty", "steel", "empty", "empty", "player_spawn", "brick", "eagle", "empty", "brick", "empty", "empty", "empty", "empty"]
    ])
  },
  {
    level: 3,
    table: "LEVEL_3_MAP",
    name: "沙漠碉堡线 · Bunker Line",
    landmark: "the steel bunker line",
    tacticalIdea: "steel stops your shells, not a mortar — leave cover and hunt it",
    cells: Object.freeze([
      ["enemy_spawn", "empty", "empty", "empty", "empty", "empty", "enemy_spawn", "empty", "empty", "empty", "empty", "empty", "enemy_spawn"],
      ["empty", "empty", "brick", "brick", "empty", "empty", "empty", "empty", "empty", "empty", "brick", "trees", "empty"],
      ["empty", "empty", "brick", "empty", "empty", "empty", "empty", "empty", "brick", "empty", "brick", "empty", "empty"],
      ["trees", "trees", "empty", "empty", "empty", "brick", "empty", "empty", "brick", "empty", "empty", "empty", "empty"],
      ["empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "trees", "trees"],
      ["empty", "steel", "steel", "empty", "empty", "empty", "steel", "steel", "empty", "empty", "empty", "empty", "empty"],
      ["empty", "empty", "empty", "empty", "steel", "steel", "empty", "empty", "empty", "steel", "steel", "empty", "steel"],
      ["empty", "brick", "trees", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "trees", "trees"],
      ["empty", "brick", "trees", "trees", "trees", "empty", "empty", "brick", "brick", "empty", "empty", "brick", "trees"],
      ["water", "water", "brick", "brick", "empty", "empty", "empty", "empty", "empty", "empty", "brick", "brick", "empty"],
      ["trees", "trees", "empty", "empty", "empty", "steel", "steel", "steel", "empty", "empty", "empty", "empty", "empty"],
      ["steel", "steel", "brick", "empty", "empty", "brick", "brick", "brick", "steel", "steel", "steel", "steel", "empty"],
      ["empty", "empty", "brick", "empty", "player_spawn", "brick", "eagle", "empty", "empty", "empty", "brick", "empty", "empty"]
    ])
  },
  {
    level: 4,
    table: "LEVEL_4_MAP",
    name: "运河大桥 · The Bridge",
    landmark: "the bridge",
    tacticalIdea: "hold the bridge, but watch the ford",
    bossGate: Object.freeze({ column: 6, row: 3 }),
    cells: Object.freeze([
      ["enemy_spawn", "empty", "empty", "steel", "enemy_spawn", "empty", "empty", "empty", "enemy_spawn", "empty", "empty", "empty", "enemy_spawn"],
      ["empty", "empty", "empty", "steel", "empty", "empty", "empty", "empty", "empty", "empty", "brick", "brick", "empty"],
      ["trees", "trees", "empty", "steel", "brick", "brick", "empty", "empty", "empty", "empty", "brick", "brick", "trees"],
      ["trees", "trees", "empty", "steel", "empty", "empty", "empty", "empty", "empty", "empty", "trees", "trees", "empty"],
      ["water", "empty", "water", "water", "water", "empty", "empty", "empty", "water", "water", "water", "water", "water"],
      ["water", "empty", "water", "water", "water", "empty", "empty", "empty", "water", "water", "water", "water", "water"],
      ["trees", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "trees", "trees", "trees", "empty"],
      ["empty", "brick", "brick", "empty", "empty", "empty", "brick", "empty", "brick", "brick", "empty", "empty", "steel"],
      ["empty", "empty", "steel", "empty", "empty", "empty", "brick", "empty", "empty", "empty", "empty", "steel", "steel"],
      ["trees", "trees", "steel", "brick", "empty", "empty", "empty", "empty", "brick", "brick", "empty", "brick", "trees"],
      ["empty", "empty", "empty", "empty", "brick", "brick", "brick", "brick", "brick", "empty", "brick", "empty", "empty"],
      ["empty", "empty", "trees", "empty", "brick", "brick", "brick", "brick", "empty", "empty", "steel", "steel", "empty"],
      ["empty", "empty", "empty", "player_spawn", "empty", "brick", "eagle", "brick", "brick", "empty", "empty", "empty", "empty"]
    ])
  },
  {
    level: 5,
    table: "LEVEL_5_MAP",
    name: "河畔要塞 · River Fortress",
    landmark: "the moat crossings",
    tacticalIdea: "break the line of sight — a rail tank owns any lane it can see along",
    lanes: Object.freeze([
      Object.freeze([[1, 4], [2, 4], [3, 4], [2, 5], [3, 5], [1, 6], [2, 6], [1, 7], [3, 7], [1, 8], [2, 8], [3, 8], [1, 9], [2, 9], [1, 10], [2, 10], [3, 10], [1, 11], [2, 11], [3, 11]]),
      Object.freeze([[10, 4], [11, 4], [10, 5], [11, 6], [10, 7], [11, 7], [10, 8], [10, 9], [8, 9], [9, 9]]),
    ]),
    cells: Object.freeze([
      ["enemy_spawn", "empty", "empty", "empty", "empty", "empty", "empty", "enemy_spawn", "empty", "empty", "empty", "empty", "enemy_spawn"],
      ["empty", "empty", "trees", "empty", "brick", "brick", "empty", "empty", "empty", "empty", "empty", "trees", "empty"],
      ["empty", "steel", "empty", "empty", "empty", "empty", "empty", "steel", "steel", "empty", "empty", "trees", "empty"],
      ["water", "water", "empty", "empty", "water", "water", "water", "water", "water", "water", "empty", "water", "water"],
      ["empty", "empty", "empty", "empty", "steel", "empty", "empty", "empty", "brick", "empty", "empty", "empty", "trees"],
      ["empty", "brick", "empty", "empty", "empty", "empty", "trees", "trees", "steel", "empty", "empty", "brick", "trees"],
      ["empty", "empty", "empty", "brick", "empty", "brick", "steel", "empty", "empty", "empty", "steel", "empty", "trees"],
      ["empty", "empty", "brick", "empty", "empty", "empty", "empty", "steel", "empty", "empty", "empty", "empty", "trees"],
      ["steel", "empty", "empty", "empty", "brick", "brick", "empty", "empty", "empty", "trees", "empty", "brick", "empty"],
      ["empty", "empty", "empty", "brick", "brick", "empty", "empty", "brick", "empty", "empty", "empty", "water", "empty"],
      ["empty", "empty", "empty", "empty", "steel", "empty", "empty", "empty", "empty", "empty", "trees", "empty", "water"],
      ["empty", "empty", "empty", "empty", "brick", "brick", "brick", "brick", "brick", "empty", "brick", "empty", "empty"],
      ["empty", "empty", "empty", "empty", "steel", "brick", "eagle", "brick", "steel", "player_spawn", "empty", "trees", "empty"]
    ])
  },
  {
    level: 6,
    table: "LEVEL_6_MAP",
    name: "暮色森林 · Twilight Forest",
    landmark: "the lantern clearings",
    tacticalIdea: "you cannot see them until they fire — fight from the clearings",
    clearings: Object.freeze([[4, 3], [8, 6], [3, 8], [8, 9]]),
    cells: Object.freeze([
      ["enemy_spawn", "empty", "empty", "empty", "empty", "empty", "enemy_spawn", "empty", "empty", "empty", "empty", "empty", "enemy_spawn"],
      ["empty", "trees", "trees", "trees", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty"],
      ["empty", "trees", "trees", "trees", "empty", "empty", "steel", "empty", "trees", "trees", "trees", "empty", "empty"],
      ["empty", "trees", "trees", "trees", "empty", "empty", "steel", "empty", "trees", "trees", "trees", "trees", "empty"],
      ["empty", "empty", "empty", "empty", "trees", "empty", "empty", "empty", "empty", "trees", "trees", "trees", "empty"],
      ["steel", "empty", "empty", "trees", "trees", "trees", "trees", "empty", "trees", "trees", "trees", "empty", "empty"],
      ["empty", "empty", "trees", "trees", "trees", "trees", "trees", "trees", "empty", "empty", "steel", "brick", "empty"],
      ["empty", "empty", "empty", "trees", "trees", "empty", "empty", "empty", "empty", "empty", "trees", "trees", "trees"],
      ["trees", "trees", "trees", "empty", "empty", "empty", "empty", "brick", "trees", "trees", "trees", "trees", "trees"],
      ["trees", "trees", "trees", "empty", "steel", "empty", "empty", "empty", "empty", "trees", "trees", "trees", "empty"],
      ["trees", "trees", "trees", "trees", "empty", "empty", "brick", "empty", "empty", "empty", "trees", "empty", "empty"],
      ["empty", "trees", "trees", "trees", "empty", "brick", "brick", "brick", "empty", "empty", "empty", "empty", "empty"],
      ["empty", "empty", "empty", "player_spawn", "brick", "brick", "eagle", "brick", "brick", "empty", "steel", "empty", "empty"]
    ])
  },
  {
    level: 7,
    table: "LEVEL_7_MAP",
    name: "钢铁城门 · Citadel Gate",
    landmark: "the citadel gate",
    tacticalIdea: "its front is a wall — go round",
    bossGate: Object.freeze({ column: 6, row: 1 }),
    cells: Object.freeze([
      ["enemy_spawn", "empty", "empty", "enemy_spawn", "empty", "empty", "enemy_spawn", "empty", "empty", "enemy_spawn", "empty", "empty", "enemy_spawn"],
      ["empty", "empty", "empty", "empty", "empty", "empty", "empty", "steel", "steel", "empty", "steel", "steel", "empty"],
      ["empty", "empty", "steel", "brick", "empty", "empty", "empty", "empty", "steel", "empty", "empty", "empty", "empty"],
      ["empty", "empty", "steel", "steel", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "steel"],
      ["empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "steel", "steel", "empty", "steel"],
      ["steel", "steel", "steel", "steel", "empty", "steel", "empty", "steel", "empty", "empty", "empty", "empty", "steel"],
      ["steel", "empty", "empty", "steel", "empty", "empty", "empty", "empty", "empty", "empty", "steel", "steel", "brick"],
      ["empty", "empty", "empty", "steel", "empty", "steel", "empty", "steel", "empty", "empty", "empty", "steel", "brick"],
      ["empty", "empty", "steel", "steel", "empty", "empty", "empty", "steel", "steel", "empty", "empty", "steel", "steel"],
      ["steel", "steel", "empty", "empty", "empty", "empty", "brick", "steel", "steel", "steel", "steel", "empty", "empty"],
      ["empty", "empty", "empty", "empty", "brick", "steel", "brick", "steel", "brick", "empty", "empty", "empty", "empty"],
      ["empty", "empty", "empty", "empty", "brick", "brick", "brick", "brick", "brick", "empty", "empty", "empty", "empty"],
      ["empty", "empty", "empty", "player_spawn", "brick", "brick", "eagle", "brick", "brick", "empty", "empty", "empty", "empty"]
    ])
  },
  {
    level: 8,
    table: "LEVEL_8_MAP",
    name: "铸造厂火线 · Foundry Crossfire",
    landmark: "the crossing fire lanes",
    tacticalIdea: "two fire lanes cross in the middle — never stop on the crossing",
    cells: Object.freeze([
      ["enemy_spawn", "empty", "empty", "empty", "empty", "empty", "enemy_spawn", "empty", "empty", "empty", "empty", "empty", "enemy_spawn"],
      ["steel", "empty", "empty", "brick", "brick", "empty", "empty", "brick", "steel", "empty", "brick", "empty", "empty"],
      ["steel", "trees", "empty", "empty", "brick", "empty", "brick", "empty", "empty", "brick", "empty", "empty", "trees"],
      ["steel", "empty", "empty", "empty", "empty", "steel", "empty", "empty", "brick", "empty", "empty", "trees", "steel"],
      ["empty", "steel", "empty", "empty", "empty", "empty", "empty", "steel", "empty", "empty", "trees", "empty", "trees"],
      ["steel", "empty", "trees", "empty", "trees", "empty", "empty", "empty", "empty", "empty", "brick", "trees", "empty"],
      ["empty", "empty", "empty", "brick", "empty", "empty", "empty", "empty", "brick", "empty", "trees", "steel", "empty"],
      ["steel", "empty", "trees", "trees", "empty", "empty", "empty", "empty", "empty", "empty", "steel", "empty", "brick"],
      ["brick", "empty", "empty", "empty", "empty", "empty", "steel", "empty", "empty", "empty", "trees", "empty", "empty"],
      ["brick", "empty", "empty", "empty", "steel", "empty", "steel", "empty", "empty", "empty", "empty", "empty", "empty"],
      ["brick", "empty", "empty", "empty", "empty", "empty", "brick", "empty", "empty", "empty", "empty", "empty", "trees"],
      ["empty", "empty", "brick", "empty", "brick", "brick", "brick", "brick", "brick", "brick", "empty", "empty", "empty"],
      ["empty", "empty", "empty", "player_spawn", "brick", "brick", "eagle", "brick", "brick", "empty", "empty", "empty", "empty"]
    ])
  },
  {
    level: 9,
    table: "LEVEL_9_MAP",
    name: "月下港湾 · Flooded Harbour",
    landmark: "the two causeways",
    tacticalIdea: "narrow ground — whoever holds a causeway holds everything behind it",
    cells: Object.freeze([
      ["enemy_spawn", "empty", "empty", "empty", "enemy_spawn", "empty", "empty", "enemy_spawn", "empty", "empty", "empty", "empty", "enemy_spawn"],
      ["empty", "brick", "brick", "empty", "empty", "water", "water", "empty", "empty", "empty", "trees", "trees", "empty"],
      ["empty", "empty", "trees", "empty", "empty", "water", "water", "empty", "empty", "brick", "empty", "empty", "empty"],
      ["water", "empty", "empty", "empty", "empty", "empty", "empty", "brick", "empty", "empty", "empty", "water", "water"],
      ["water", "empty", "water", "water", "water", "water", "water", "water", "water", "empty", "empty", "water", "water"],
      ["water", "empty", "water", "water", "water", "water", "water", "water", "water", "empty", "empty", "water", "water"],
      ["water", "empty", "water", "water", "water", "water", "water", "water", "water", "empty", "empty", "water", "water"],
      ["empty", "empty", "brick", "empty", "empty", "empty", "empty", "empty", "brick", "brick", "empty", "empty", "empty"],
      ["trees", "trees", "empty", "empty", "empty", "empty", "empty", "brick", "brick", "empty", "empty", "empty", "empty"],
      ["water", "water", "empty", "empty", "empty", "empty", "brick", "empty", "empty", "empty", "brick", "brick", "empty"],
      ["water", "water", "empty", "empty", "steel", "brick", "brick", "brick", "steel", "water", "water", "water", "empty"],
      ["water", "empty", "empty", "empty", "steel", "brick", "brick", "brick", "steel", "water", "water", "empty", "empty"],
      ["water", "player_spawn", "empty", "empty", "steel", "brick", "eagle", "brick", "steel", "water", "empty", "empty", "empty"]
    ])
  },
  {
    level: 10,
    table: "LEVEL_10_MAP",
    name: "最后的围城 · The Last Siege",
    landmark: "the broken ring",
    tacticalIdea: "everything at once, and the walls are already failing",
    bossGate: Object.freeze({ column: 6, row: 0 }),
    cells: Object.freeze([
      ["enemy_spawn", "empty", "enemy_spawn", "empty", "empty", "empty", "enemy_spawn", "empty", "empty", "enemy_spawn", "empty", "empty", "enemy_spawn"],
      ["trees", "trees", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "brick", "empty"],
      ["trees", "trees", "brick", "brick", "empty", "empty", "empty", "empty", "brick", "empty", "empty", "brick", "empty"],
      ["empty", "empty", "empty", "empty", "brick", "empty", "empty", "empty", "empty", "empty", "water", "water", "empty"],
      ["empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "brick", "water", "water", "empty"],
      ["water", "water", "empty", "empty", "empty", "empty", "brick", "empty", "empty", "empty", "empty", "empty", "empty"],
      ["water", "water", "water", "empty", "empty", "empty", "empty", "empty", "empty", "brick", "empty", "empty", "empty"],
      ["water", "water", "empty", "empty", "empty", "empty", "brick", "empty", "empty", "empty", "empty", "trees", "trees"],
      ["empty", "empty", "brick", "brick", "brick", "brick", "empty", "empty", "brick", "brick", "empty", "trees", "trees"],
      ["empty", "empty", "brick", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "trees", "trees", "empty"],
      ["trees", "empty", "brick", "empty", "steel", "brick", "steel", "brick", "steel", "empty", "empty", "empty", "empty"],
      ["trees", "trees", "empty", "empty", "brick", "brick", "brick", "brick", "brick", "empty", "brick", "empty", "empty"],
      ["trees", "trees", "empty", "player_spawn", "steel", "brick", "eagle", "brick", "steel", "empty", "brick", "empty", "empty"]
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

function buildStage({ level, table, name, landmark, tacticalIdea, cells, bossGate, lanes, clearings }) {
  const eagles = markersOf(cells, "eagle");
  return Object.freeze({
    level,
    table,
    name,
    landmark,
    tacticalIdea,
    cells,
    ...(bossGate ? { bossGate: Object.freeze({ ...bossGate }) } : {}),
    ...(lanes ? { lanes } : {}),
    ...(clearings ? { clearings } : {}),
    base: eagles.length === 1 ? eagles[0] : null,
    spawns: Object.freeze({
      player: markersOf(cells, "player_spawn"),
      enemy: markersOf(cells, "enemy_spawn")
    })
  });
}

export const STAGES = Object.freeze(TABLES.map(buildStage));
