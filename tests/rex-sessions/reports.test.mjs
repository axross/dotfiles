import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { claudeSessionFile } from '../../config/dot_agents/bin/rex-sessions/identity.mjs';
import { createMessages } from '../../config/dot_agents/bin/rex-sessions/messages.mjs';
import { isPresent, predecessors } from '../../config/dot_agents/bin/rex-sessions/presence.mjs';
import { createStore, namesIn } from '../../config/dot_agents/bin/rex-sessions/store.mjs';
import { CALLER_CONVERSATION, createWorld, reported, skip } from './fixtures/harness.mjs';
import { OTHER } from './fixtures/messages.mjs';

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
    const hook = name => `printf '%s\\n' "$PWD" "$HOME" "$GIT_DIR" "$GIT_CONFIG_GLOBAL" > "$HOME/${name}"`;
    world.update(state => {
      state.behaviour.at = { 'session ls': { run: `test ! -e ../world.json.lock && ${hook('rex')}` } };
      state.behaviour.atGh = hook('gh');
    });
    const options = { cwd: other.repo, env: { HOME: other.home, GIT_DIR: join(other.repo, '.git'), GIT_CONFIG_GLOBAL: '/dev/null' } };
    await Promise.all([
      run(join(world.stubs, 'rex'), ['session', 'ls'], options),
      run(join(world.stubs, 'gh'), ['pr', 'list', '--repo', 'acme/widgets', '--head', 'main'], options),
    ]);
    for (const name of ['rex', 'gh']) {
      assert.equal(readFileSync(join(world.home, name), 'utf8'), `${world.home}\n${world.home}\n\n\n`);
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

// a failure that no answer carries leaves a fixed line on standard error: no content, id or path.
const line = failure => `rex-sessions: ${failure}\n`;

async function stateOf(t) {
  const world = await createWorld(t);
  const store = createStore({ root: world.stateRoot });
  await store.init();
  return { world, store };
}

test('a stored file that cannot be read is reported, and a missing one is not', { skip }, async t => {
  const { world, store } = await stateOf(t);
  const messages = createMessages({ store });
  const id = 'msg-0123456789abcdef';
  assert.deepEqual(await reported(t, async () => {
    assert.equal(await messages.read(id), null);
    assert.deepEqual(await predecessors(world.stateRoot, CALLER_CONVERSATION), []);
    assert.equal(await claudeSessionFile(1, { env: {}, home: world.home }), undefined);
    assert.equal(await store.isLocked('nothing'), false);
    assert.deepEqual(await namesIn(join(world.stateRoot, 'nowhere')), []);
  }), []);

  const message = join(world.stateRoot, 'messages', `${id}.json`);
  for (const content of ['{ broken', JSON.stringify({ version: 1, message_id: id })]) {
    writeFileSync(message, content);
    assert.deepEqual(await reported(t, async () => assert.equal(await messages.read(id), null)), [line('a message file is unreadable')]);
  }

  const move = join(world.stateRoot, 'moves', `${CALLER_CONVERSATION}.json`);
  for (const content of ['{ broken', JSON.stringify({ from: OTHER, to: OTHER }), JSON.stringify({ from: OTHER, to: CALLER_CONVERSATION, more: 'x'.repeat(2000) })]) {
    writeFileSync(move, content);
    assert.deepEqual(await reported(t, async () => assert.deepEqual(await predecessors(world.stateRoot, CALLER_CONVERSATION), [])), [line('a move record is unreadable')]);
  }

  writeFileSync(join(world.home, '.claude', 'sessions', '1.json'), '{ broken');
  assert.deepEqual(await reported(t, async () => assert.equal(await claudeSessionFile(1, { env: {}, home: world.home }), undefined)),
    [line('a session file of Claude Code is unreadable')]);

  writeFileSync(join(world.stateRoot, 'records', 'launch-0000000000000000.json'), '{ broken');
  assert.deepEqual(await reported(t, async () => assert.deepEqual(await store.list(), [])), [line('a launch record is unreadable')]);

  await (await store.tryLock('held'))();
  const [folder] = await namesIn(join(world.stateRoot, 'locks'));
  writeFileSync(join(world.stateRoot, 'locks', folder, '1'), '{ broken');
  assert.deepEqual(await reported(t, async () => assert.equal(await store.isLocked('held'), false)), [line('a lock file is unreadable')]);

  assert.deepEqual(await reported(t, async () => assert.deepEqual(await namesIn(message), [])), [line('a state folder cannot be listed')]);
});

test('a presence mark that cannot be read is reported', { skip: skip || process.getuid?.() === 0 }, async t => {
  const { world } = await stateOf(t);
  const folder = join(world.stateRoot, 'presence');
  const asked = () => reported(t, async () => assert.equal(await isPresent(world.stateRoot, OTHER), false));
  assert.deepEqual(await asked(), []);
  chmodSync(folder, 0o000);
  try { assert.deepEqual(await asked(), [line('a presence mark cannot be read')]); }
  finally { chmodSync(folder, 0o700); }
});

test('a clean-up of old files that fails is reported, and the call goes on', { skip }, async t => {
  const world = await createWorld(t);
  const client = world.connect(world.addSession());
  await client.call('list_sessions', {});
  // the sweep removes what has no message's name, which a folder refuses.
  const stray = join(world.stateRoot, 'messages', 'stray');
  mkdirSync(stray);
  utimesSync(stray, 0, 0);
  const written = await reported(t, async () => assert.deepEqual((await client.call('list_sessions', {})).children, []));
  assert.deepEqual(written, [line('the clean-up of old files failed')]);
});
