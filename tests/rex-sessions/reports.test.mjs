// a failure that no answer carries leaves a fixed line on standard error: no content, id or path.
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { claudeSessionFile } from '../../config/dot_agents/bin/rex-sessions/identity.mjs';
import { createMessages } from '../../config/dot_agents/bin/rex-sessions/messages.mjs';
import { isPresent, predecessors } from '../../config/dot_agents/bin/rex-sessions/presence.mjs';
import { createStore, namesIn } from '../../config/dot_agents/bin/rex-sessions/store.mjs';
import { CALLER_CONVERSATION, createWorld, skip } from './fixtures/harness.mjs';
import { OTHER } from './fixtures/messages.mjs';

// what `action` writes to standard error.
async function reported(t, action) {
  const written = [];
  const spy = t.mock.method(process.stderr, 'write', text => {
    written.push(String(text));
    return true;
  });
  try { await action(); }
  finally { spy.mock.restore(); }
  return written;
}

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
