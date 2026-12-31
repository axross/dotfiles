// MCP server for agent sessions in Rex: starting them, accepting an assignment, listing them, carrying messages
// between them and releasing them. its two arguments come from its registration alone.
import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { parseArgs } from 'node:util';
import { checkTestArguments } from './rex-sessions/launch.mjs';
import { createServer } from './rex-sessions/server.mjs';

const USAGE = 'Usage: rex-sessions.mjs [--state-dir <absolute path>] [--test-launch-args <JSON file>]';

try {
  const { values } = parseArgs({ options: { 'state-dir': { type: 'string' }, 'test-launch-args': { type: 'string' } } });
  const stateRoot = values['state-dir'];
  if (stateRoot !== undefined && !isAbsolute(stateRoot)) throw new Error(USAGE);
  const file = values['test-launch-args'];
  const testLaunchArgs = file === undefined ? {} : checkTestArguments(JSON.parse(await readFile(file, 'utf8')));
  createServer({ input: process.stdin, output: process.stdout, stateRoot, testLaunchArgs });
} catch (error) {
  process.stderr.write(`rex-sessions: ${error.message}\n`);
  process.exitCode = 2;
}
