import { balanceTable, formatBalanceTable } from "./sim-harness.mjs";

const seedsArg = process.argv.indexOf("--seeds");
const seeds = seedsArg >= 0 ? Number(process.argv[seedsArg + 1]) : undefined;
process.stdout.write(`${formatBalanceTable(balanceTable({ seeds }))}\n`);
