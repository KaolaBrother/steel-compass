import test from "node:test";
import assert from "node:assert/strict";
import { ENCOUNTERS } from "./encounters.mjs";
import { GRID, STAGES } from "./stage-layouts.mjs";
import {
  BREACH_BANDS,
  breachCost,
  canopy,
  digDistance,
  evaluateStages,
  fortressCells,
  fortressPattern,
  longestOpenRun,
  mirrorRatio,
  rulesBroken,
  stageFailures,
} from "./stage-rules.mjs";

const ALLOWED_FAILURES = new Map([
  [3, ["asymmetry", "fair-start", "one-player-spawn"]],
  [4, ["asymmetry", "fair-start", "identity", "one-player-spawn"]],
  [7, ["asymmetry", "breach-cost", "identity", "one-player-spawn"]],
  [8, ["asymmetry", "breach-cost", "fair-start", "one-player-spawn"]],
  [9, ["asymmetry", "breach-cost", "fair-start", "one-player-spawn"]],
  [10, ["asymmetry", "breach-cost", "identity", "one-player-spawn"]],
]);

const CELLS = {
  ".": "empty",
  B: "brick",
  S: "steel",
  W: "water",
  T: "trees",
  E: "eagle",
  P: "player_spawn",
  X: "enemy_spawn",
};

function markers(cells, element) {
  const found = [];
  for (let row = 0; row < cells.length; row += 1) {
    for (let column = 0; column < cells[row].length; column += 1) {
      if (cells[row][column] === element) found.push({ column, row });
    }
  }
  return found;
}

function makeStage({ level = 1, rows, landmark = "landmark", tacticalIdea = "idea", bossGate }) {
  const cells = rows.map((row) => {
    const list = row.split("");
    assert.equal(list.length, GRID.columns, `row "${row}" width`);
    return list.map((ch) => {
      assert.ok(ch in CELLS, `unknown cell code ${ch}`);
      return CELLS[ch];
    });
  });
  assert.equal(cells.length, GRID.rows, "row count");
  const eagles = markers(cells, "eagle");
  return {
    level,
    cells,
    landmark,
    tacticalIdea,
    ...(bossGate ? { bossGate } : {}),
    base: eagles.length === 1 ? eagles[0] : null,
    spawns: { player: markers(cells, "player_spawn"), enemy: markers(cells, "enemy_spawn") },
  };
}

const EMPTY_ROW = ".".repeat(GRID.columns);

function openRows(count, prefix = "") {
  return Array.from({ length: count }, () => prefix.padEnd(GRID.columns, "."));
}

function failuresByRule(stage, options) {
  return rulesBroken(stageFailures(stage, options));
}

test("breach cost counts the dug path plus the bricks on the fire line", () => {
  const stage = makeStage({
    level: 1,
    rows: [
      "X............",
      ...openRows(9),
      ".....BBB.....",
      ".....B.B.....",
      "....PBE.B....",
    ],
  });
  assert.equal(breachCost(stage), 1);
});

test("breach cost is zero on an open board", () => {
  const stage = makeStage({
    level: 1,
    rows: ["X............", ...openRows(11), "....P.E......"],
  });
  assert.equal(breachCost(stage), 0);
});

test("breach cost counts digging to a covered firing cell", () => {
  const stage = makeStage({
    level: 3,
    rows: [
      "X............",
      ...openRows(9),
      ".....BBB.....",
      ".....BEB.....",
      "....PBB.B....",
    ],
  });
  const dist = digDistance(stage);
  assert.equal(dist[12 * GRID.columns + 6], 2);
  assert.equal(breachCost(stage), 1);
});

test("reach reports a gate sealed off by steel and a single shared lane", () => {
  const stage = makeStage({
    level: 4,
    rows: [
      "XSSSSSSSSSSSX",
      "SSSSSSSSSSSSS",
      ...openRows(10),
      "....P.E......",
    ],
  });
  const failures = stageFailures(stage);
  const reach = failures.filter((f) => f.rule === "reach");
  assert.ok(reach.some((f) => f.cells.some(([c, r]) => c === 0 && r === 0)), "sealed west gate named");
  assert.ok(reach.some((f) => f.cells.some(([c, r]) => c === 12 && r === 0)), "sealed east gate named");
  assert.ok(reach.every((f) => f.stage === 4), "failures carry the stage");
});

test("reach needs two lanes that share no cell outside the fortress", () => {
  const rows = [
    "XSSSSSSSSSSSX",
    ...Array.from({ length: 11 }, () => ".SSSSSSSSSSS."),
    "....P.ESSSSSS",
  ];
  const stage = makeStage({ level: 5, rows });
  const reach = stageFailures(stage).filter((f) => f.rule === "reach");
  assert.ok(reach.some((f) => /approach lane/.test(f.detail)), "lane count reported");
});

test("a mirrored board breaks asymmetry unless it is stage one", () => {
  const rows = [
    "X...........X",
    ".BBB.....BBB.",
    ".B.........B.",
    ".B.........B.",
    ".............",
    ".............",
    ".............",
    ".............",
    ".............",
    ".............",
    ".............",
    ".B.........B.",
    "....P.E......",
  ];
  assert.equal(mirrorRatio(makeStage({ level: 5, rows })), 1);
  assert.ok(failuresByRule(makeStage({ level: 5, rows })).includes("asymmetry"));
  assert.ok(!failuresByRule(makeStage({ level: 1, rows })).includes("asymmetry"));
});

test("fair start wants two exits and no open lane from a gate", () => {
  const boxed = makeStage({
    level: 2,
    rows: [
      "X............",
      ...openRows(10),
      "....B........",
      "...BPBE......",
    ],
  });
  const rules = failuresByRule(boxed);
  assert.ok(rules.includes("fair-start"), "boxed spawn fails");
  const lined = makeStage({
    level: 2,
    rows: [
      "....X........",
      ...openRows(11),
      "....P.E......",
    ],
  });
  const aligned = stageFailures(lined).filter((f) => f.rule === "fair-start" && /line of fire/.test(f.detail));
  assert.equal(aligned.length, 1, "gate lane to spawn reported");
  assert.deepEqual(aligned[0].cells, [[4, 0], [4, 12]]);
});

test("two player spawns break the one-spawn rule", () => {
  const stage = makeStage({
    level: 2,
    rows: ["X............", ...openRows(11), "...P..E..P..."],
  });
  const failures = stageFailures(stage).filter((f) => f.rule === "one-player-spawn");
  assert.equal(failures.length, 1);
  assert.deepEqual(failures[0].cells, [[3, 12], [9, 12]]);
});

test("identity wants a landmark, a tactical idea and an open boss arena", () => {
  const rows = [
    "X............",
    ...openRows(11),
    "....P.E......",
  ];
  const missing = failuresByRule(makeStage({ level: 4, rows, landmark: "", tacticalIdea: "" }), { encounters: ENCOUNTERS });
  assert.ok(missing.includes("identity"), "undeclared identity fails");
  const gated = makeStage({ level: 4, rows, bossGate: { column: 6, row: 0 } });
  assert.ok(!failuresByRule(gated, { encounters: ENCOUNTERS }).includes("identity"), "open arena passes");
  const blockedRows = [...rows];
  blockedRows[2] = "......B......";
  const blocked = makeStage({ level: 4, rows: blockedRows, bossGate: { column: 6, row: 0 } });
  const identity = stageFailures(blocked, { encounters: ENCOUNTERS }).filter((f) => f.rule === "identity");
  assert.ok(identity.some((f) => f.cells.some(([c, r]) => c === 6 && r === 2)), "blocked arena cell named");
});

test("identical fortress windows break unique-fortress on the second stage", () => {
  const rows = [
    "X............",
    ...openRows(9),
    ".....BBB.....",
    ".....B.B.....",
    "....PBE.B....",
  ];
  const a = makeStage({ level: 1, rows });
  const b = makeStage({ level: 2, rows });
  assert.deepEqual(fortressPattern(a), fortressPattern(b));
  assert.ok(failuresByRule(b, { stages: [a, b] }).includes("unique-fortress"));
});

test("failures name the stage, the rule and the cell", () => {
  const stage = makeStage({
    level: 9,
    rows: [
      "X............",
      ...openRows(11),
      "...P..E......",
    ],
  });
  for (const failure of stageFailures(stage)) {
    assert.equal(failure.stage, 9);
    assert.equal(typeof failure.rule, "string");
    assert.ok(failure.rule.length > 0);
    assert.equal(typeof failure.detail, "string");
    assert.ok(failure.detail.length > 0);
    assert.ok(Array.isArray(failure.cells));
    for (const cell of failure.cells) {
      assert.equal(cell.length, 2);
      assert.ok(cell.every((v) => Number.isInteger(v)), `cell ${cell}`);
    }
  }
});

test("the allow-list names exactly stages three, four and seven to ten", () => {
  assert.deepEqual([...ALLOWED_FAILURES.keys()].sort((a, b) => a - b), [3, 4, 7, 8, 9, 10]);
});

test("every stage satisfies the design rules or is allow-listed with the rule each one breaks", () => {
  const report = evaluateStages();
  const lines = [];
  for (const [level, failures] of report) {
    for (const failure of failures) {
      lines.push(`stage ${level} ${failure.rule}: ${failure.detail} cells ${JSON.stringify(failure.cells)}`);
    }
  }
  for (const [level, failures] of report) {
    const broken = rulesBroken(failures);
    if (!ALLOWED_FAILURES.has(level)) {
      assert.deepEqual(broken, [], `stage ${level} fails the rules: ${lines.join(" | ")}`);
      continue;
    }
    assert.deepEqual(
      broken,
      [...ALLOWED_FAILURES.get(level)].sort(),
      `stage ${level} breaks different rules than allow-listed: ${lines.join(" | ")}`,
    );
  }
});

test("breach bands rise with the stage", () => {
  assert.deepEqual(BREACH_BANDS.map((band) => [band.min, band.max]), [[1, 1], [1, 2], [2, 3]]);
});

test("the longest open run counts the cells of a sight line between two lane cells", () => {
  const stage = makeStage({
    level: 5,
    rows: [
      "X............",
      ".............",
      ".W...........",
      ".............",
      ".B...........",
      ...openRows(7),
      "....P.E......",
    ],
  });
  assert.equal(longestOpenRun(stage, [[1, 0], [1, 3]]), 4);
  assert.equal(longestOpenRun(stage, [[1, 0], [1, 6]]), 0);
  assert.equal(longestOpenRun(stage, [[0, 1], [12, 1], [1, 6]]), 13);
});

test("stage 5 breaks both main lanes into open runs of at most six cells", () => {
  const stage = STAGES[4];
  assert.equal(stage.lanes.length, 2);
  for (const lane of stage.lanes) {
    assert.ok(lane.length >= 8, `a main lane of ${lane.length} cells`);
    for (const [column, row] of lane) {
      const element = stage.cells[row][column];
      assert.ok(element === "empty" || element === "trees", `lane cell (${column},${row}) is ${element}`);
    }
  }
  assert.ok(longestOpenRun(stage, stage.lanes.flat()) <= 6);
});

test("canopy counts tree cells and their edge-connected groves", () => {
  const stage = makeStage({
    level: 6,
    rows: [
      "XTT..........",
      ".T...........",
      "..T..........",
      ...openRows(9),
      "....P.E......",
    ],
  });
  const measure = canopy(stage);
  assert.equal(measure.cells, 4);
  assert.equal(measure.groves, 2);
  assert.equal(measure.share, 4 / (GRID.columns * GRID.rows));
});

test("stage 6 grows its canopy into a few groves around four declared clearings", () => {
  const stage = STAGES[5];
  const measure = canopy(stage);
  assert.ok(measure.share >= 0.3 && measure.share <= 0.4, `canopy share ${measure.share}`);
  assert.ok(measure.groves <= 5, `${measure.groves} groves`);
  assert.equal(stage.clearings.length, 4);
  for (const [column, row] of stage.clearings) {
    assert.equal(stage.cells[row][column], "empty", `clearing (${column},${row})`);
    const canopySides = [[0, -1], [0, 1], [-1, 0], [1, 0]]
      .filter(([dc, dr]) => stage.cells[row + dr]?.[column + dc] === "trees").length;
    assert.ok(canopySides >= 2, `clearing (${column},${row}) borders ${canopySides} canopy cells`);
  }
  const fortress = new Set(fortressCells(stage).map(({ column, row }) => `${column},${row}`));
  const touching = stage.cells.some((cells, row) => cells.some((element, column) => element === "trees"
    && [[0, -1], [0, 1], [-1, 0], [1, 0]].some(([dc, dr]) => fortress.has(`${column + dc},${row + dr}`))));
  assert.ok(touching, "a grove touches the fortress");
});
