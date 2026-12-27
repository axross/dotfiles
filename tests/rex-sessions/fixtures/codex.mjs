// stands in for `codex app-server`.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const world = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const send = message => process.stdout.write(`${JSON.stringify(message)}\n`);
createInterface({ input: process.stdin }).on('line', line => {
  const { id } = JSON.parse(line);
  if (id === 1) send({ id, result: {} });
  if (id === 2) send({ id, result: world.codexAccount });
  if (id === 3) send({ id, result: world.codexLimits });
  if (id === 4) send(world.codexModels ? { id, result: { data: world.codexModels } } : { id, error: { code: -32601, message: 'method not found' } });
});
