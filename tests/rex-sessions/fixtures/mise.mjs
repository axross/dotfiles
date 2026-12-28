// stands in for `mise -C <directory> trust --show`.
import { readFileSync } from 'node:fs';
import { sleepSync } from './sleep-sync.mjs';

const [file, ...args] = process.argv.slice(2);
const world = JSON.parse(readFileSync(file, 'utf8'));
if (world.mise === 'hang') sleepSync(30_000);
if (world.mise === 'fail') process.exit(1);
process.stdout.write(world.mise === 'untrusted' ? `${args[1]}: untrusted\n` : 'No trusted config files found.\n');
