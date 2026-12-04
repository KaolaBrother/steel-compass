import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { ELEMENTS, GRID, STAGES, cellCenter, elementAt } from "./stage-layouts.mjs";

const REFERENCE_ELEMENTS = [
  "empty",
  "brick",
  "steel",
  "water",
  "trees",
  "eagle",
  "player_spawn",
  "enemy_spawn",
];

const REFERENCE_GRID = {
  columns: 13,
  rows: 13,
  cellSize: 2,
  origin: { x: -12, y: -12 },
  bounds: { x: -13, y: -13, w: 26, h: 26 },
};

const REFERENCE_STAGES = [
  {
    level: 1,
    table: "LEVEL_1_MAP",
    hash: "c5f474970ce9736eb5ec0ccde73e0e9197b8c4a2e2825cd1560b293a7a9b1aff",
    counts: { empty: 83, brick: 63, steel: 5, water: 3, trees: 10, eagle: 1, player_spawn: 1, enemy_spawn: 3 },
    base: [6, 12],
    playerSpawns: [[4, 12]],
    enemySpawns: [[0, 0], [6, 0], [12, 0]],
  },
  {
    level: 2,
    table: "LEVEL_2_MAP",
    hash: "450343efc03c51541d23bc4a2d7b41584f8bc69176cf14025893b4d8e61c1362",
    counts: { empty: 57, brick: 70, steel: 5, water: 10, trees: 21, eagle: 1, player_spawn: 2, enemy_spawn: 3 },
    base: [6, 12],
    playerSpawns: [[4, 12], [8, 12]],
    enemySpawns: [[0, 0], [6, 0], [12, 0]],
  },
  {
    level: 3,
    table: "LEVEL_3_MAP",
    hash: "e68cb717044b24f36071331f59498efd49e155ecc40fe7e296fc8c5fc65e7167",
    counts: { empty: 84, brick: 31, steel: 31, water: 2, trees: 13, eagle: 1, player_spawn: 2, enemy_spawn: 5 },
    base: [6, 12],
    playerSpawns: [[4, 12], [8, 12]],
    enemySpawns: [[0, 0], [2, 0], [6, 0], [10, 0], [12, 0]],
  },
  {
    level: 4,
    table: "LEVEL_4_MAP",
    hash: "5f6288c02689f72de2cac6adc64274ac65c25d83e9e9491709a703427c5b968d",
    counts: { empty: 87, brick: 39, steel: 5, water: 22, trees: 8, eagle: 1, player_spawn: 2, enemy_spawn: 5 },
    base: [6, 12],
    playerSpawns: [[4, 12], [8, 12]],
    enemySpawns: [[0, 0], [3, 0], [6, 0], [9, 0], [12, 0]],
  },
  {
    level: 5,
    table: "LEVEL_5_MAP",
    hash: "ed2a23b31ec0d9474522119c9b1a57e38d8687299c6a26e6ef86c420043fed7e",
    counts: { empty: 100, brick: 32, steel: 16, water: 6, trees: 5, eagle: 1, player_spawn: 2, enemy_spawn: 7 },
    base: [6, 12],
    playerSpawns: [[4, 12], [8, 12]],
    enemySpawns: [[0, 0], [2, 0], [4, 0], [6, 0], [8, 0], [10, 0], [12, 0]],
  },
  {
    level: 6,
    table: "LEVEL_6_MAP",
    hash: "b0ed07a980c548500bf81422a0c75179c90b67ccfc82668bb06134fa7517d368",
    counts: { empty: 88, brick: 28, steel: 14, water: 6, trees: 25, eagle: 1, player_spawn: 2, enemy_spawn: 5 },
    base: [6, 12],
    playerSpawns: [[4, 12], [8, 12]],
    enemySpawns: [[0, 0], [4, 0], [6, 0], [8, 0], [12, 0]],
  },
  {
    level: 7,
    table: "LEVEL_7_MAP",
    hash: "0b67311f705bbad996cfcc52987c7dead664598b40600dcc27215d168eaf7de9",
    counts: { empty: 91, brick: 25, steel: 33, water: 12, trees: 0, eagle: 1, player_spawn: 2, enemy_spawn: 5 },
    base: [6, 12],
    playerSpawns: [[4, 12], [8, 12]],
    enemySpawns: [[0, 0], [2, 0], [6, 0], [10, 0], [12, 0]],
  },
  {
    level: 8,
    table: "LEVEL_8_MAP",
    hash: "46b74ea0862ed78e7ba8680311001002a0636bd3148826cc2856b8f1e5a243a3",
    counts: { empty: 98, brick: 31, steel: 10, water: 1, trees: 21, eagle: 1, player_spawn: 2, enemy_spawn: 5 },
    base: [6, 12],
    playerSpawns: [[4, 12], [8, 12]],
    enemySpawns: [[0, 0], [3, 0], [6, 0], [9, 0], [12, 0]],
  },
  {
    level: 9,
    table: "LEVEL_9_MAP",
    hash: "7496568bea21513759a45820f796e62820dd2801d842aec47551115809671cdf",
    counts: { empty: 91, brick: 32, steel: 14, water: 22, trees: 2, eagle: 1, player_spawn: 2, enemy_spawn: 5 },
    base: [6, 12],
    playerSpawns: [[4, 12], [8, 12]],
    enemySpawns: [[0, 0], [4, 0], [6, 0], [8, 0], [12, 0]],
  },
  {
    level: 10,
    table: "LEVEL_10_MAP",
    hash: "2bf5126eed2a0f1c789cd26ffe6821996999fcf474f10884f6b7bbc85d68be3f",
    counts: { empty: 96, brick: 24, steel: 26, water: 9, trees: 4, eagle: 1, player_spawn: 2, enemy_spawn: 7 },
    base: [6, 12],
    playerSpawns: [[4, 12], [8, 12]],
    enemySpawns: [[0, 0], [2, 0], [4, 0], [6, 0], [8, 0], [10, 0], [12, 0]],
  },
];

function cellPosition(column, row) {
  return {
    x: REFERENCE_GRID.origin.x + column * REFERENCE_GRID.cellSize,
    y: REFERENCE_GRID.origin.y + row * REFERENCE_GRID.cellSize,
  };
}

function markerEntry([column, row]) {
  return { column, row, ...cellPosition(column, row) };
}

function markersOf(cells, element) {
  const markers = [];
  for (let row = 0; row < cells.length; row += 1) {
    for (let column = 0; column < cells[row].length; column += 1) {
      if (cells[row][column] === element) markers.push({ column, row, ...cellPosition(column, row) });
    }
  }
  return markers;
}

test("element identities match the reference enum", () => {
  assert.deepEqual(Object.keys(ELEMENTS), REFERENCE_ELEMENTS);
  REFERENCE_ELEMENTS.forEach((name, ordinal) => {
    assert.equal(ELEMENTS[name], ordinal, `ordinal of ${name}`);
  });
});

test("grid scale matches the reference map constants", () => {
  assert.equal(GRID.columns, REFERENCE_GRID.columns);
  assert.equal(GRID.rows, REFERENCE_GRID.rows);
  assert.equal(GRID.cellSize, REFERENCE_GRID.cellSize);
  assert.deepEqual({ ...GRID.origin }, REFERENCE_GRID.origin);
  assert.deepEqual({ ...GRID.bounds }, REFERENCE_GRID.bounds);
  assert.deepEqual(cellCenter(0, 0), cellPosition(0, 0));
  assert.deepEqual(cellCenter(REFERENCE_GRID.columns - 1, REFERENCE_GRID.rows - 1), cellPosition(REFERENCE_GRID.columns - 1, REFERENCE_GRID.rows - 1));
  assert.deepEqual(cellCenter(3, 5), cellPosition(3, 5));
});

test("stage lookup works by cell identity", () => {
  const stage = STAGES[0];
  assert.equal(elementAt(stage, 0, 0), "enemy_spawn");
  assert.equal(elementAt(stage, stage.cells[0].length - 1, stage.cells.length - 1), stage.cells[stage.cells.length - 1][stage.cells[0].length - 1]);
  assert.equal(elementAt(stage, -1, 0), null);
  assert.equal(elementAt(stage, 0, -1), null);
  assert.equal(elementAt(stage, stage.cells[0].length, 0), null);
  assert.equal(elementAt(stage, 0, stage.cells.length), null);
  assert.equal(elementAt(stage, 1.5, 0), null);
});

test("ten stages are carried in level order", () => {
  assert.equal(STAGES.length, REFERENCE_STAGES.length);
  REFERENCE_STAGES.forEach((expected, index) => {
    assert.equal(STAGES[index].level, expected.level, `stage ${index + 1} level`);
    assert.equal(STAGES[index].table, expected.table, `stage ${index + 1} table name`);
  });
});

for (const expected of REFERENCE_STAGES) {
  test(`stage ${expected.level} matches ${expected.table}`, () => {
    const stage = STAGES[expected.level - 1];
    assert.ok(stage, `stage ${expected.level} exists`);
    assert.equal(stage.cells.length, REFERENCE_GRID.rows, `${expected.table} row count`);
    stage.cells.forEach((row, rowIndex) => {
      assert.equal(row.length, REFERENCE_GRID.columns, `${expected.table} row ${rowIndex} length`);
      row.forEach((element, columnIndex) => {
        assert.ok(REFERENCE_ELEMENTS.includes(element), `${expected.table} cell (${columnIndex}, ${rowIndex})`);
        assert.equal(elementAt(stage, columnIndex, rowIndex), element);
      });
    });
    const digest = createHash("sha256").update(JSON.stringify(stage.cells)).digest("hex");
    assert.equal(digest, expected.hash, `${expected.table} layout digest`);
    for (const element of REFERENCE_ELEMENTS) {
      const actualCount = stage.cells.flat().filter((cell) => cell === element).length;
      assert.equal(actualCount, expected.counts[element], `${expected.table} ${element} count`);
    }
    const eagles = markersOf(stage.cells, "eagle");
    assert.equal(eagles.length, 1, `stage ${expected.level} has one eagle cell`);
    assert.deepEqual(stage.base, markerEntry(expected.base), `stage ${expected.level} base`);
    assert.deepEqual(stage.spawns.player, expected.playerSpawns.map(markerEntry), `stage ${expected.level} player spawns`);
    assert.deepEqual(stage.spawns.enemy, expected.enemySpawns.map(markerEntry), `stage ${expected.level} enemy spawns`);
  });
}
