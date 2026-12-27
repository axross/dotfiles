// stands in for `claude auth status --json`.
import { readFileSync } from 'node:fs';

const world = JSON.parse(readFileSync(process.argv[2], 'utf8'));
process.stdout.write(JSON.stringify(world.claudeAuth));
