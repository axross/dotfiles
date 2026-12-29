// one server in its own process, for tests that stop it or run two at once.
import { readFileSync } from 'node:fs';
import { createServer } from '../../../config/dot_agents/bin/rex-sessions/server.mjs';
import { processTableOf } from './world-table.mjs';

const settings = JSON.parse(process.argv[2]);
createServer({ ...settings, input: process.stdin, output: process.stdout, ...processTableOf(() => JSON.parse(readFileSync(settings.world, 'utf8'))) });
