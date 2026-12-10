import { ARENA_BOTS, formatArenaStageSweep, formatArenaStageTable, runArenaSeedSet, runArenaStageSweep } from "./sim-harness.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { BREACH_PROVING, ESCORT_PROVING, HOLD_PROVING } from "./arenas/proving-objectives.mjs";
import { STAGE_01_ENCOUNTER } from "./arenas/stage-01.mjs";

const STAGES = Object.freeze({
  [PROVING_STAGE.id]: PROVING_STAGE,
  [STAGE_01_ENCOUNTER.id]: STAGE_01_ENCOUNTER,
  [ESCORT_PROVING.id]: ESCORT_PROVING,
  [BREACH_PROVING.id]: BREACH_PROVING,
  [HOLD_PROVING.id]: HOLD_PROVING,
});

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const number = (name) => (arg(name) === undefined ? undefined : Number(arg(name)));
const bots = arg("--bots") === undefined ? ARENA_BOTS : arg("--bots").split(",");
const stage = STAGES[arg("--stage") ?? PROVING_STAGE.id];
if (!stage) throw new Error(`unknown stage ${arg("--stage")}; one of ${Object.keys(STAGES).join(", ")}`);
const options = { stage, seeds: number("--seeds"), seconds: number("--seconds"), seedBase: number("--seed-base"), bots };
const table = process.argv.includes("--sweep") ? formatArenaStageSweep(runArenaStageSweep(options)) : formatArenaStageTable(runArenaSeedSet(options));
process.stdout.write(`${table}\n`);
