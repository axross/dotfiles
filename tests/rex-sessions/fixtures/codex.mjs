// stands in for `codex app-server` and `codex queue`.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { lockWorld } from './world-lock.mjs';

const [file, command, ...args] = process.argv.slice(2);
const read = () => JSON.parse(readFileSync(file, 'utf8'));

if (command === 'queue') {
  const unlock = lockWorld(file);
  const world = read();
  world.queued = [...world.queued ?? [], { thread: args[args.indexOf('--thread') + 1], message: args[args.indexOf('--message') + 1], args }];
  writeFileSync(`${file}.queue`, JSON.stringify(world));
  renameSync(`${file}.queue`, file);
  unlock();
  const mode = world.behaviour.queue;
  if (mode === 'hang') Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60_000);
  // 'refuse' is the unknown id, 'crash' an end that says nothing about the queue.
  process.exit(mode === 'refuse' ? 1 : mode === 'crash' ? 101 : 0);
}

const world = read();
const send = message => process.stdout.write(`${JSON.stringify(message)}\n`);
createInterface({ input: process.stdin }).on('line', line => {
  const { id } = JSON.parse(line);
  if (id === 1) send({ id, result: {} });
  if (id === 2) send({ id, result: world.codexAccount });
  if (id === 3) send({ id, result: world.codexLimits });
  if (id === 4) send(world.codexModels ? { id, result: { data: world.codexModels } } : { id, error: { code: -32601, message: 'method not found' } });
});
