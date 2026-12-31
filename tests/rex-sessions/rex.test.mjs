import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createRex } from '../../config/dot_agents/bin/rex-sessions/rex.mjs';
import { createWorld, skip } from './fixtures/harness.mjs';

test('only an exact, empty session is killed and a retry recognizes its absence', { skip }, async t => {
  const world = await createWorld(t);
  world.addSession();
  world.update(state => {
    state.sessions.push({ session_id: 'session-10', label: 'Empty' }, { session_id: 'session-11', label: 'Occupied' });
    state.blocks.push({ block_id: 'block-human', session_id: 'session-11' });
  });
  const rex = createRex({ executable: join(world.stubs, 'rex'), env: world.env, cwd: world.home });

  assert.equal(await rex.endEmptySession('session', 'session-1'), 'gone');
  assert.equal(await rex.endEmptySession('session-1', 'session-1'), 'nonempty');
  assert.equal(await rex.endEmptySession('session-11', 'session-1'), 'nonempty');
  assert.equal(await rex.endEmptySession('session-10', 'session-1'), 'ended');
  assert.equal(await rex.endEmptySession('session-10', 'session-1'), 'gone');
  assert.deepEqual(world.read().log.filter(args => args[0] === 'kill'), [['kill', 'session-10']]);
  assert.deepEqual(world.read().sessions.map(entry => entry.session_id), ['session-1', 'session-11']);
});

test('unreadable or malformed listings and a failed kill leave cleanup pending', { skip }, async t => {
  const world = await createWorld(t);
  const executable = join(world.stubs, 'cleanup-rex');
  const log = join(world.home, 'calls');
  writeFileSync(executable, `#!/bin/sh
printf '%s\\n' "$1" >> calls
case "$1" in
  session) printf '%s' "$SESSIONS"; exit "$SESSION_EXIT" ;;
  block) printf '%s' "$BLOCKS"; exit "$BLOCK_EXIT" ;;
  kill) exit 1 ;;
esac
`, { mode: 0o755 });
  const sessions = '{"sessions":[{"session_id":"session-1"},{"session_id":"session-10"}]}';
  const blocks = '{"blocks":[]}';
  for (const [overrides, expectedCalls] of [
    [{ SESSION_EXIT: '1' }, ['session']],
    [{ SESSIONS: 'invalid' }, ['session']],
    [{ SESSIONS: '{"sessions":null}' }, ['session']],
    [{ SESSIONS: '{"sessions":[]}' }, ['session']],
    [{ SESSIONS: '{"sessions":[{"session_id":"session-2"}]}' }, ['session']],
    [{ SESSIONS: '{"sessions":[{"session_id":"session-1"},{}]}' }, ['session']],
    [{ SESSIONS: '{"sessions":[{"session_id":"session-1"},{"session_id":" "}]}' }, ['session']],
    [{ SESSIONS: '{"sessions":[{"session_id":"session-1"},{"session_id":"session-10"},{"session_id":"session-10"}]}' }, ['session']],
    [{ BLOCK_EXIT: '1' }, ['session', 'block']],
    [{ BLOCKS: '' }, ['session', 'block']],
    [{ BLOCKS: '{}' }, ['session', 'block']],
    [{ BLOCKS: '{"blocks":[null]}' }, ['session', 'block']],
    [{}, ['session', 'block', 'kill']],
  ]) {
    writeFileSync(log, '');
    const env = { ...world.env, SESSIONS: sessions, BLOCKS: blocks, SESSION_EXIT: '0', BLOCK_EXIT: '0', ...overrides };
    const rex = createRex({ executable, env, cwd: world.home });
    assert.equal(await rex.endEmptySession('session-10', 'session-1'), 'failed');
    assert.equal(readFileSync(log, 'utf8'), expectedCalls.join('\n') + '\n');
  }
});
