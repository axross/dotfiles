// stands in for `gh pr list` over the pull requests that the world holds.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const [file, ...args] = process.argv.slice(2);
const world = JSON.parse(readFileSync(file, 'utf8'));
const option = name => args[args.indexOf(name) + 1];
writeFileSync(`${file}.gh`, `${JSON.stringify({ args, cwd: process.cwd() })}\n`, { flag: 'a' });
if (world.behaviour.gh === 'fail') process.exit(1);
if (world.behaviour.gh === 'hang') Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30_000);
// what a test lets happen while the pull request is looked up.
if (world.behaviour.atGh) execFileSync('/bin/sh', ['-c', world.behaviour.atGh], {
  cwd: world.home, env: { HOME: world.home, PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1' },
});
const repository = option('--repo').replace(/^github\.com\//, '');
const state = args.includes('--state') ? option('--state').toUpperCase() : 'OPEN';
process.stdout.write(JSON.stringify((world.pulls ?? [])
  .map((pull, index) => ({ ...pull, number: pull.number ?? index + 1 }))
  .filter(pull => (pull.repository ?? 'acme/widgets') === repository && pull.branch === option('--head'))
  .filter(pull => state === 'ALL' || pull.state === state)
  .slice(0, args.includes('--limit') ? Number(option('--limit')) : 30)
  .map(pull => ({ number: pull.number, state: pull.state, headRefOid: pull.head, headRepositoryOwner: { login: pull.owner ?? 'acme' } }))));
