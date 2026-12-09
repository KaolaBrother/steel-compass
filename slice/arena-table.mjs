import { ARENA_BOTS, formatArenaStageSweep, formatArenaStageTable, runArenaSeedSet, runArenaStageSweep } from "./sim-harness.mjs";

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const number = (name) => (arg(name) === undefined ? undefined : Number(arg(name)));
const bots = arg("--bots") === undefined ? ARENA_BOTS : arg("--bots").split(",");
const options = { seeds: number("--seeds"), seconds: number("--seconds"), seedBase: number("--seed-base"), bots };
const table = process.argv.includes("--sweep") ? formatArenaStageSweep(runArenaStageSweep(options)) : formatArenaStageTable(runArenaSeedSet(options));
process.stdout.write(`${table}\n`);
