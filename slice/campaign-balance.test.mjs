import test from "node:test";
import assert from "node:assert/strict";

import { ENCOUNTERS } from "./encounters.mjs";
import { SIM, balanceTable, formatBalanceTable } from "./sim-harness.mjs";

const TABLE = balanceTable({ seeds: SIM.tableSeeds });
const ROW = Object.fromEntries(TABLE.rows.map((row) => [row.level, row]));
const LEVELS = TABLE.rows.map((row) => row.level);

const IDLE_MEDIAN = {
  1: [80, 125],
  2: [20, 35],
  3: [18, 32],
  4: [17, 32],
  5: [16, 30],
  6: [17, 31],
  7: [20, 38],
  8: [17, 32],
  9: [17, 32],
  10: [16, 30],
};

const DEFENDER_CLEARED = {
  1: [0.8, 1],
  2: [0.55, 0.9],
  3: [0.4, 0.8],
  4: [0.55, 0.9],
  5: [0.6, 0.95],
  6: [0.3, 0.65],
  7: [0.02, 0.15],
  8: [0.2, 0.55],
  9: [0.12, 0.45],
  10: [0.18, 0.55],
};

const HUNTER_EAGLE_LOST = { 5: 0.7, 6: 0.5, 7: 0.2, 8: 0.15, 9: 0.15, 10: 0.15 };

const BIOMES = [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10]];

function within(value, [low, high], label) {
  assert.ok(value !== null && value >= low && value <= high, `${label}: ${value} outside ${low}-${high}`);
}

test("the table covers ten stages with every bot on the same seeds", () => {
  assert.deepEqual(LEVELS, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (const row of TABLE.rows) {
    for (const bot of ["idle", "defender", "hunter"]) assert.equal(row[bot].runs, SIM.tableSeeds, `stage ${row.level} ${bot}`);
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
  within(ROW[1].defender.medianClear, [80, 120], "stage 1 defender median clear");
  within(ROW[10].defender.medianClear, [150, 210], "stage 10 defender median clear");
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
