import { ARENA_BOTS, formatArenaSweep, runArenaSweep } from "./sim-harness.mjs";
import { PROVING_GROUND } from "./arenas/proving-ground.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";

const ARENAS = Object.freeze(Object.fromEntries([["proving-ground", PROVING_GROUND], ...ARENA_REGISTRY.flatMap((e) => [[e.stage.id, e.stage.arena], [String(e.number), e.stage.arena]])]));

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const seeds = arg("--seeds") === undefined ? undefined : Number(arg("--seeds"));
const enemies = arg("--enemies") === undefined ? undefined : Number(arg("--enemies"));
const seconds = arg("--seconds") === undefined ? undefined : Number(arg("--seconds"));
const bots = arg("--bots") === undefined ? ARENA_BOTS : arg("--bots").split(",");
const name = arg("--arena");
const arena = name === undefined ? undefined : ARENAS[name];
if (name !== undefined && !arena) throw new Error(`unknown arena ${name}; one of ${Object.keys(ARENAS).join(", ")}`);
process.stdout.write(`${formatArenaSweep(runArenaSweep({ seeds, enemies, seconds, bots, arena }))}\n`);
