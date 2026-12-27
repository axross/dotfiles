import assert from 'node:assert/strict';
import test from 'node:test';
import { CALLER_CONVERSATION, createWorld, newRequest, skip } from './fixtures/harness.mjs';

const onClaude = overrides => newRequest({ agent: { mode: 'auto', complexity: 'high' }, ...overrides });
const branch = name => ({ type: 'new_branch', branch: name });

test('the listing shows the parent and the children with their state, and others only on request', { skip }, async t => {
  const world = await createWorld(t);
  const caller = world.addSession();
  const parent = world.connect(caller, { waitMs: 20_000 });
  const running = await world.startAndAccept(parent, onClaude());
  world.addSession({ conversation: '22222222-2222-4222-8222-222222222222', host: 'codex' });

  world.addSession({ conversation: '44444444-4444-4444-8444-444444444444' });
  const second = world.connect(world.addSession({ conversation: '33333333-3333-4333-8333-333333333333' }));
  await second.call('start_session', onClaude({ workspace: branch('not-mine') }));

  const listed = await parent.call('list_sessions', {});
  assert.equal(listed.parent, undefined);
  assert.equal(listed.others, undefined);
  assert.equal(listed.children.length, 1);
  assert.deepEqual(listed.children[0], {
    launch_id: running.answer.launch_id, name: 'Trace retries', kind: 'child', state: 'running', unread: 0,
    agent: 'claude claude-opus-5-6', session: 'Main', pane: running.pane.block_id,
    worktree: running.answer.worktree, branch: 'fix/retries',
  });

  const fromChild = await running.child.call('list_sessions', {});
  assert.equal(fromChild.parent.host, 'claude');
  assert.equal(fromChild.parent.open, true);
  assert.equal(fromChild.parent.launch_id, running.answer.launch_id);
  assert.deepEqual(fromChild.children, []);

  const everything = await parent.call('list_sessions', { include_others: true });
  // the two other callers, and the session that one of them started; not this one or its own child.
  assert.equal(everything.others.length, 4);
  assert.ok(everything.others.every(other => other.name.startsWith('Main') && ['claude', 'codex'].includes(other.host) && other.folder.startsWith(world.repo)));
  assert.ok(everything.others.every(other => other.folder !== running.answer.worktree));
  const text = JSON.stringify([listed, fromChild, everything]);
  for (const block of world.read().blocks) assert.ok(!text.includes(block.conversation), 'a conversation id was listed');
  assert.ok(!text.includes(CALLER_CONVERSATION));

  // a program that ended with an error leaves its pane, which runs nothing.
  const before = world.read();
  world.exit(caller.blockId);
  assert.equal((await running.child.call('list_sessions', {})).parent.open, false);
  world.update(state => Object.assign(state, { blocks: before.blocks, processes: before.processes }));
  world.exit(running.pane.block_id);
  assert.equal((await parent.call('list_sessions', {})).children[0].state, 'ended');
  world.update(state => { state.blocks = state.blocks.filter(block => block.block_id !== running.pane.block_id); });
  assert.equal((await parent.call('list_sessions', {})).children[0].state, 'ended');
});

test('launches that are waiting, failed or unaccepted are listed to their starter', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  await parent.call('start_session', onClaude({ kind: 'independent', request_key: 'a', workspace: branch('a') }));
  world.update(state => { state.mise = 'untrusted'; });
  await parent.call('start_session', onClaude({ request_key: 'b', workspace: branch('b') }));
  world.update(state => { state.mise = 'trusted'; state.behaviour.screen = '  Invalid API key'; });
  await parent.call('start_session', onClaude({
    request_key: 'c', workspace: branch('c'), agent: { mode: 'named', host: 'claude', model: 'claude-sonnet-5-6', effort: 'high' },
  }));
  const { children } = await parent.call('list_sessions', {});
  assert.deepEqual(children.map(child => [child.kind, child.state]), [['independent', 'unconfirmed'], ['child', 'needs_human'], ['child', 'failed']]);

  // once accepted, an independent session is no longer its starter's to watch.
  const [pane] = world.launched();
  const independent = world.connect(world.sessionIn(pane.block_id));
  await independent.call('accept_assignment', { launch_id: world.launchIdOf(pane) });
  assert.equal((await parent.call('list_sessions', {})).children.length, 2);
  assert.equal((await independent.call('list_sessions', {})).parent, undefined);
});

test('a parent that was started from a shell and has exited is listed as closed', { skip }, async t => {
  const world = await createWorld(t);
  const caller = world.addSession();
  const running = await world.startAndAccept(world.connect(caller, { waitMs: 20_000 }), onClaude());
  assert.equal((await running.child.call('list_sessions', {})).parent.open, true);
  // the program ends and the shell that started it has the pane again.
  world.update(state => {
    const pane = state.blocks.find(block => block.block_id === caller.blockId);
    pane.foreground = { ...pane.child, cwd: world.repo };
    state.processes = state.processes.filter(entry => entry.pid !== caller.hostPid);
  });
  assert.equal((await running.child.call('list_sessions', {})).parent.open, false);
});
