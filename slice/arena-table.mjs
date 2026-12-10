import { ARENA_BOTS, formatArenaStageSweep, formatArenaStageTable, formatCampaignTable, formatDuelTable, runArenaSeedSet, runArenaStageSweep, runCampaignTable, runDuelTable } from "./sim-harness.mjs";
import { CITADEL_PROVING_STAGE } from "./arenas/citadel-proving.mjs";
import { SIEGE_PROVING_STAGE } from "./arenas/siege-proving.mjs";
import { PROVING_STAGE } from "./arenas/proving-stage.mjs";
import { BREACH_PROVING, ESCORT_PROVING, HOLD_PROVING } from "./arenas/proving-objectives.mjs";
import { ARENA_REGISTRY, registeredStage } from "./arenas/registry.mjs";

const TABLE_REGISTRY = Object.freeze([
  ...ARENA_REGISTRY,
  ...[ESCORT_PROVING, BREACH_PROVING, HOLD_PROVING, CITADEL_PROVING_STAGE, SIEGE_PROVING_STAGE].map((stage) => Object.freeze({ number: stage.id, stage })),
]);

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const number = (name) => (arg(name) === undefined ? undefined : Number(arg(name)));
if (process.argv.includes("--campaign")) {
  process.stdout.write(`${formatCampaignTable(runCampaignTable({ registry: ARENA_REGISTRY, seeds: number("--seeds"), seedBase: number("--seed-base"), seconds: number("--seconds") }))}\n`);
  process.exit(0);
}
const bots = arg("--bots") === undefined ? ARENA_BOTS : arg("--bots").split(",");
const asked = arg("--stage");
const stage = asked === undefined || asked === PROVING_STAGE.id ? PROVING_STAGE : registeredStage(asked, TABLE_REGISTRY)?.stage;
if (!stage) throw new Error(`unknown stage ${asked}; one of ${[PROVING_STAGE.id, ...TABLE_REGISTRY.map((e) => `${e.number} (${e.stage.id})`)].join(", ")}`);
const phase = number("--phase") === undefined ? undefined : number("--phase") - 1;
const options = { stage, seeds: number("--seeds"), seconds: number("--seconds"), seedBase: number("--seed-base"), bots, phase };
const duel = () => formatDuelTable(runDuelTable({ ...options, bots: arg("--bots") === undefined ? undefined : bots }));
const table = process.argv.includes("--duel") ? duel() : process.argv.includes("--sweep") ? formatArenaStageSweep(runArenaStageSweep(options)) : formatArenaStageTable(runArenaSeedSet(options));
process.stdout.write(`${table}\n`);
