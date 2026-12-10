import { ARENA_BOTS, formatArenaStageSweep, formatArenaStageTable, runArenaSeedSet, runArenaStageSweep } from "./sim-harness.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { ARENA_REGISTRY, registeredStage } from "./arenas/registry.mjs";

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const number = (name) => (arg(name) === undefined ? undefined : Number(arg(name)));
const bots = arg("--bots") === undefined ? ARENA_BOTS : arg("--bots").split(",");
const asked = arg("--stage");
const stage = asked === undefined || asked === PROVING_STAGE.id ? PROVING_STAGE : registeredStage(asked)?.stage;
if (!stage) throw new Error(`unknown stage ${asked}; one of ${[PROVING_STAGE.id, ...ARENA_REGISTRY.map((e) => `${e.number} (${e.stage.id})`)].join(", ")}`);
const options = { stage, seeds: number("--seeds"), seconds: number("--seconds"), seedBase: number("--seed-base"), bots };
const table = process.argv.includes("--sweep") ? formatArenaStageSweep(runArenaStageSweep(options)) : formatArenaStageTable(runArenaSeedSet(options));
process.stdout.write(`${table}\n`);
