// the test worlds and the commands that stand in for Rex and gh.
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createWorld, skip } from './fixtures/harness.mjs';

test('concurrent worlds keep their remotes, sessions and shell hooks separate', { skip }, async t => {
  const [first, second] = await Promise.all([createWorld(t), createWorld(t)]);
  for (const world of [first, second]) assert.equal(world.git(world.repo, 'remote', 'get-url', 'origin'), world.origin);
  first.git(first.repo, 'push', 'origin', 'HEAD:only-here');
  assert.equal(second.git(second.origin, 'branch', '--list', 'only-here'), '');
  first.addSession();
  assert.deepEqual(second.read().blocks, []);

  const run = promisify(execFile);
  await Promise.all([first, second].map(async world => {
    const other = world === first ? second : first;
    const hook = name => `printf '%s\\n' "$PWD" "$HOME" "$GIT_DIR" "$GIT_CONFIG_GLOBAL" "$PATH" "$GIT_CONFIG_NOSYSTEM" > "$HOME/${name}"`;
    world.update(state => {
      state.behaviour.at = { 'session ls': { run: `test ! -e ../world.json.lock && ${hook('rex')}` } };
      state.behaviour.atGh = hook('gh');
    });
    const options = {
      cwd: other.repo,
      env: {
        HOME: other.home, PATH: other.stubs, GIT_CONFIG_NOSYSTEM: '0',
        GIT_DIR: join(other.repo, '.git'), GIT_CONFIG_GLOBAL: '/dev/null',
      },
    };
    await Promise.all([
      run(join(world.stubs, 'rex'), ['session', 'ls'], options),
      run(join(world.stubs, 'gh'), ['pr', 'list', '--repo', 'acme/widgets', '--head', 'main'], options),
    ]);
    for (const name of ['rex', 'gh']) {
      assert.equal(readFileSync(join(world.home, name), 'utf8'), `${world.home}\n${world.home}\n\n\n/usr/bin:/bin\n1\n`);
    }
    assert.deepEqual(world.read().log, [['session', 'ls']]);
  }));
});

test('gh filters pull requests by state before applying the limit', { skip }, async t => {
  const world = await createWorld(t);
  world.update(value => {
    value.pulls = ['OPEN', 'MERGED', 'OPEN'].map(state => ({ branch: 'main', state }));
    value.pulls[0].number = 7;
  });
  const list = (...options) => {
    const result = spawnSync(join(world.stubs, 'gh'), ['pr', 'list', '--repo', 'acme/widgets', '--head', 'main', ...options],
      { cwd: world.home, env: world.env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).map(pull => [pull.number, pull.state]);
  };
  assert.deepEqual(list('--limit', '2'), [[7, 'OPEN'], [3, 'OPEN']]);
  assert.deepEqual(list('--state', 'open'), [[7, 'OPEN'], [3, 'OPEN']]);
  assert.deepEqual(list('--state', 'merged', '--limit', '1'), [[2, 'MERGED']]);
  assert.deepEqual(list('--state', 'all'), [[7, 'OPEN'], [2, 'MERGED'], [3, 'OPEN']]);
});

test('rex fails promptly when the world lock has no parent directory', { skip }, async t => {
  const world = await createWorld(t);
  const rex = fileURLToPath(new URL('./fixtures/rex.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [rex, join(world.root, 'missing', 'world.json')], {
    env: world.env, encoding: 'utf8', timeout: 2000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ENOENT.*world\.json\.lock/);
});
