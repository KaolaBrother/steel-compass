import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ELEMENTS, GRID, STAGES, cellCenter, elementAt } from "./stage-layouts.mjs";

const sourceUrl = new URL("../scripts/generators/map_generator.gd", import.meta.url);
const sourceLabel = "scripts/generators/map_generator.gd";
const sourceText = readFileSync(sourceUrl, "utf8");

function parseEnum() {
  const match = sourceText.match(/enum\s+MapElement\s*\{([^}]*)\}/);
  assert.ok(match, "MapElement enum found in the source");
  return match[1].split(",").map((name) => name.trim()).filter(Boolean);
}

function parseConstants() {
  const size = sourceText.match(/const\s+MAP_SIZE\s*=\s*Vector2\(\s*(\d+)\s*,\s*(\d+)\s*\)/);
  const cell = sourceText.match(/const\s+CELL_SIZE\s*=\s*([0-9.]+)/);
  assert.ok(size, "MAP_SIZE found in the source");
  assert.ok(cell, "CELL_SIZE found in the source");
  return { columns: Number(size[1]), rows: Number(size[2]), cellSize: Number(cell[1]) };
}

function parseTables(elementNames) {
  const tables = [];
  for (const match of sourceText.matchAll(/const\s+(LEVEL_(\d+)_MAP)\s*=\s*\[([\s\S]*?)\n\]/g)) {
    const cells = [];
    for (const rowMatch of match[3].matchAll(/\[([^\[\]]+)\]/g)) {
      cells.push(rowMatch[1].split(",").map((value) => {
        const element = Number(value.trim());
        assert.ok(Number.isInteger(element) && element >= 0 && element < elementNames.length, `${match[1]} element ${value.trim()} inside the enum`);
        return elementNames[element];
      }));
    }
    tables.push({ level: Number(match[2]), table: match[1], cells });
  }
  tables.sort((left, right) => left.level - right.level);
  return tables;
}

const enumNames = parseEnum();
const elementNames = enumNames.map((name) => name.toLowerCase());
const { columns, rows, cellSize } = parseConstants();
const origin = { x: -(columns * cellSize) / 2 + cellSize / 2, y: -(rows * cellSize) / 2 + cellSize / 2 };
const bounds = { x: -(columns * cellSize) / 2, y: -(rows * cellSize) / 2, w: columns * cellSize, h: rows * cellSize };
const tables = parseTables(elementNames);

function cellPosition(column, row) {
  return { x: origin.x + column * cellSize, y: origin.y + row * cellSize };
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

const CODES = { empty: ".", brick: "B", steel: "S", water: "W", trees: "T", eagle: "E", player_spawn: "P", enemy_spawn: "N" };
const report = [];
report.push(`source ${sourceLabel}`);
report.push(`elements ${elementNames.map((name, ordinal) => `${name}=${ordinal}`).join(" ")}`);
report.push(`grid ${columns} columns x ${rows} rows, cell size ${cellSize}, origin (${origin.x}, ${origin.y}), bounds (${bounds.x}, ${bounds.y}, ${bounds.w}, ${bounds.h})`);
report.push(`legend ${Object.entries(CODES).map(([element, code]) => `${code} ${element}`).join("  ")}`);

for (const table of tables) {
  report.push("");
  report.push(`stage ${table.level} ${table.table}`);
  report.push(`  dimensions ${table.cells.length} rows x ${table.cells[0].length} columns, cell size ${cellSize}, bounds (${bounds.x}, ${bounds.y}, ${bounds.w}, ${bounds.h})`);
  const header = ["    "];
  for (let column = 0; column < table.cells[0].length; column += 1) header.push(`c${String(column).padStart(2, "0")}`);
  report.push(header.join(" "));
  table.cells.forEach((row, rowIndex) => {
    report.push(`  r${String(rowIndex).padStart(2, "0")}${row.map((element) => ` ${CODES[element]}`).join(" ")}`);
  });
  report.push(`  counts ${elementNames.map((element) => `${element} ${table.cells.flat().filter((cell) => cell === element).length}`).join(", ")}`);
  const eagles = markersOf(table.cells, "eagle");
  for (const eagle of eagles) report.push(`  base column ${eagle.column} row ${eagle.row} position (${eagle.x}, ${eagle.y})`);
  for (const kind of ["player", "enemy"]) {
    const markers = markersOf(table.cells, kind === "player" ? "player_spawn" : "enemy_spawn");
    const listed = markers.map((marker) => `column ${marker.column} row ${marker.row} position (${marker.x}, ${marker.y})`).join("; ");
    report.push(`  ${kind} spawns (${markers.length}) ${listed}`);
  }
}

console.log(report.join("\n"));

test("element identities match the source enum", () => {
  assert.deepEqual(Object.keys(ELEMENTS), elementNames);
  enumNames.forEach((upper, ordinal) => {
    assert.equal(ELEMENTS[elementNames[ordinal]], ordinal, `ordinal of ${elementNames[ordinal]}`);
  });
});

test("grid scale matches the source map constants", () => {
  assert.equal(GRID.columns, columns);
  assert.equal(GRID.rows, rows);
  assert.equal(GRID.cellSize, cellSize);
  assert.deepEqual({ ...GRID.origin }, origin);
  assert.deepEqual({ ...GRID.bounds }, bounds);
  assert.deepEqual(cellCenter(0, 0), cellPosition(0, 0));
  assert.deepEqual(cellCenter(columns - 1, rows - 1), cellPosition(columns - 1, rows - 1));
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
  assert.equal(tables.length, 10, "source stage tables");
  assert.equal(STAGES.length, tables.length, "stages in the representation");
  tables.forEach((table, index) => {
    assert.equal(STAGES[index].level, table.level, `stage ${index + 1} level`);
    assert.equal(STAGES[index].table, table.table, `stage ${index + 1} source table name`);
  });
});

for (const table of tables) {
  test(`stage ${table.level} matches ${table.table}`, () => {
    const stage = STAGES[table.level - 1];
    assert.ok(stage, `stage ${table.level} exists`);
    assert.equal(table.cells.length, rows, `${table.table} row count`);
    table.cells.forEach((sourceRow, row) => {
      assert.equal(sourceRow.length, columns, `${table.table} row ${row} length`);
      sourceRow.forEach((sourceElement, column) => {
        assert.equal(elementAt(stage, column, row), sourceElement, `stage ${table.level} row ${row} column ${column}`);
      });
    });
    const eagles = markersOf(table.cells, "eagle");
    assert.equal(eagles.length, 1, `stage ${table.level} has one eagle cell`);
    assert.deepEqual(stage.base, eagles[0], `stage ${table.level} base`);
    for (const kind of ["player", "enemy"]) {
      const sourceMarkers = markersOf(table.cells, kind === "player" ? "player_spawn" : "enemy_spawn");
      assert.deepEqual(stage.spawns[kind], sourceMarkers, `stage ${table.level} ${kind} spawns`);
    }
  });
}
