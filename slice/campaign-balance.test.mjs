import test from "node:test";
import assert from "node:assert/strict";

import { ENCOUNTERS } from "./encounters.mjs";
import { SIM, balanceTable, formatBalanceTable } from "./sim-harness.mjs";

const TABLE = balanceTable({ seeds: SIM.seeds });
const ROW = Object.fromEntries(TABLE.rows.map((row) => [row.level, row]));
const LEVELS = TABLE.rows.map((row) => row.level);

const IDLE_MEDIAN = {
  1: [80, 125],
  2: [55, 85],
  3: [50, 80],
  4: [50, 78],
  5: [38, 62],
  6: [34, 56],
  7: [42, 66],
  8: [32, 55],
  9: [38, 62],
  10: [35, 60],
};

const DEFENDER_CLEARED = {
  1: [0.85, 1],
  2: [0.75, 1],
  3: [0.6, 1],
  4: [0.6, 0.95],
  5: [0.75, 1],
  6: [0.6, 0.95],
  7: [0, 0.15],
  8: [0.3, 0.75],
  9: [0.2, 0.55],
  10: [0.2, 0.6],
};

const HUNTER_EAGLE_LOST = { 5: 0.7, 6: 0.6, 7: 0.4, 8: 0.15, 9: 0.15, 10: 0.15 };

const BIOMES = [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10]];

function within(value, [low, high], label) {
  assert.ok(value !== null && value >= low && value <= high, `${label}: ${value} outside ${low}-${high}`);
}

test("the table covers ten stages with every bot on the same seeds", () => {
  assert.deepEqual(LEVELS, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (const row of TABLE.rows) {
    for (const bot of ["idle", "defender", "hunter"]) assert.equal(row[bot].runs, SIM.seeds, `stage ${row.level} ${bot}`);
  }
});

test("an idle player loses the Eagle on every stage on a falling clock", () => {
  for (const level of LEVELS) {
    assert.equal(ROW[level].idle.lostPct, 1, `stage ${level} idle loss rate`);
    within(ROW[level].idle.medianLoss, IDLE_MEDIAN[level], `stage ${level} idle median loss`);
  }
  for (let i = 1; i < LEVELS.length; i += 1) {
    const rise = ROW[LEVELS[i]].idle.medianLoss - ROW[LEVELS[i - 1]].idle.medianLoss;
    assert.ok(rise <= 15, `stage ${LEVELS[i]} idle median rises ${rise}s`);
  }
  assert.ok(ROW[1].idle.medianLoss - ROW[10].idle.medianLoss >= 30);
});

test("the defender clears each stage inside its band and keeps its lives early", () => {
  for (const level of LEVELS) {
    within(ROW[level].defender.clearedPct, DEFENDER_CLEARED[level], `stage ${level} defender cleared`);
    if (level <= 5) assert.ok(ROW[level].defender.livesLost <= 1.5, `stage ${level} lives lost ${ROW[level].defender.livesLost}`);
  }
  within(ROW[1].defender.medianClear, [55, 90], "stage 1 defender median clear");
  within(ROW[10].defender.medianClear, [170, 240], "stage 10 defender median clear");
});

test("a hunter that ignores the base pays for it from stage 5 on", () => {
  for (const [level, floor] of Object.entries(HUNTER_EAGLE_LOST)) {
    assert.ok(ROW[level].hunter.lostPct >= floor, `stage ${level} hunter eagle loss ${ROW[level].hunter.lostPct}`);
  }
});

test("par sits near 0.85 of the defender median clear", () => {
  for (const level of LEVELS) {
    const { par } = ENCOUNTERS[level - 1];
    const median = ROW[level].defender.medianClear;
    if (median === null) continue;
    assert.ok(Math.abs(par - 0.85 * median) <= 0.2 * par, `stage ${level} par ${par} against median ${median}`);
  }
});

test("the defender meets more Eagle threats in the second stage of a biome and most on stage 10", () => {
  const rate = (level) => ROW[level].defender.threatsPerMinute;
  for (const [first, second] of BIOMES) assert.ok(rate(second) >= rate(first), `stages ${first}-${second}: ${rate(first)} then ${rate(second)}`);
  for (const level of LEVELS.slice(0, -1)) assert.ok(rate(10) >= rate(level), `stage 10 ${rate(10)} under stage ${level} ${rate(level)}`);
});

test("each boss duel lasts 35 to 70 seconds when the bot fires only in weak windows", () => {
  for (const [boss, duel] of Object.entries(TABLE.duels)) {
    assert.equal(duel.won, duel.runs, `${boss} won`);
    within(duel.median, [35, 70], `${boss} median duel`);
  }
});

test("two runs on the same seeds print the same table", () => {
  const options = { seeds: 3, levels: [4, 10], duelSeeds: 2 };
  assert.equal(formatBalanceTable(balanceTable(options)), formatBalanceTable(balanceTable(options)));
});
