// a pane that the human moved to another tab or rex session is still the launch's.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { YES, createWorld, named, newRequest, skip, LIMIT, again } from './fixtures/harness.mjs';
import { note, read } from './fixtures/messages.mjs';

const onNamedClaude = newRequest({ agent: named('claude') });

async function waiting(t) {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  assert.equal((await parent.call('start_session', onNamedClaude)).status, 'unconfirmed');
  const [{ block_id: blockId }] = world.launched();
  world.move(blockId);
  const [{ session_id: session, window_id: window }] = world.launched();
  return { world, parent, blockId, session, window };
}

test('a pane moved before acceptance is followed, and the record says where it is', { skip }, async t => {
  const { world, parent, blockId, session, window } = await waiting(t);
  const answer = await parent.call('start_session', again);
  assert.equal(answer.status, 'unconfirmed', JSON.stringify(answer));
  assert.deepEqual(answer.session, { name: 'Elsewhere', id: session });
  assert.equal(answer.tab.id, window);
  const [record] = await world.records();
  assert.deepEqual([record.pane.session, record.pane.window, record.pane.block], [session, window, blockId]);
});

test('a moved pane that shows an error is closed where it is now', { skip }, async t => {
  const { world, parent, blockId } = await waiting(t);
  world.update(state => { state.blocks.find(block => block.block_id === blockId).screen = LIMIT; });
  const answer = await parent.call('start_session', again);
  assert.equal(answer.status, 'failed', JSON.stringify(answer));
  assert.match(answer.reason, /reached a usage limit/);
  assert.equal(answer.kept, undefined);
  assert.equal(world.launched().length, 0);
});

test('while rex cannot say where the pane is, the launch is unconfirmed and kept', { skip }, async t => {
  const { world, parent, blockId } = await waiting(t);
  // the pane is listed among all blocks, but by no session.
  world.update(state => { state.sessions = state.sessions.filter(session => session.label !== 'Elsewhere'); });
  const answer = await parent.call('start_session', again);
  assert.equal(answer.status, 'unconfirmed', JSON.stringify(answer));
  assert.equal(world.launched().length, 1);
  assert.equal(world.launched()[0].block_id, blockId);
});

test('a moved child is listed where it is, is seen to end there and still gets messages', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession(), { waitMs: 20_000 });
  const { answer, pane, child, session } = await world.startAndAccept(parent, onNamedClaude);
  world.move(pane.block_id);
  const [listed] = (await parent.call('list_sessions', {})).children;
  assert.deepEqual([listed.state, listed.session], ['running', 'Elsewhere']);
  world.takeNotices(session.conversation);
  const sent = await parent.call('send_message', note(answer.launch_id));
  assert.equal(sent.status, 'pending', JSON.stringify(sent));
  assert.equal((await child.call('read_message', read(sent.message_id))).status, 'read');
  const continued = await parent.call('start_session', again);
  assert.deepEqual([continued.status, continued.session.name], ['started', 'Elsewhere']);
  world.exit(pane.block_id);
  assert.equal((await parent.call('list_sessions', {})).children[0].state, 'ended');
});

test('a parent that is moved while a question is open gets its child beside it', { skip }, async t => {
  const world = await createWorld(t);
  const caller = world.addSession();
  const parent = world.connect(caller, {
    answer: () => {
      world.move(caller.blockId);
      return YES;
    },
  });
  const workspace = { type: 'new_branch', branch: 'topic', worktree_path: join(world.root, 'elsewhere') };
  const answer = await parent.call('start_session', newRequest({ agent: named('claude'), workspace }));
  assert.equal(answer.status, 'unconfirmed', JSON.stringify(answer));
  assert.equal(answer.session.name, 'Elsewhere');
  assert.equal(world.launched()[0].session_id, world.read().blocks.find(block => block.block_id === caller.blockId).session_id);
});

test('a moved parent is still open to its child', { skip }, async t => {
  const world = await createWorld(t);
  const caller = world.addSession();
  const parent = world.connect(caller, { waitMs: 20_000 });
  const { child } = await world.startAndAccept(parent, onNamedClaude);
  world.move(caller.blockId);
  assert.equal((await child.call('list_sessions', {})).parent.session, 'Elsewhere');
  world.exit(caller.blockId);
  assert.equal((await child.call('list_sessions', {})).parent.open, false);
});

const inNewSession = newRequest({ agent: named('claude'), placement: 'new_session' });
const sessionsOf = world => world.read().sessions.map(session => session.label);
const kills = world => world.read().log.filter(args => args[0] === 'kill');

test('a failed launch ends the empty session that it created', { skip }, async t => {
  for (const [name, behaviour, reason] of [['an error', { screen: LIMIT }, /reached a usage limit/], ['the pane goes with its program', { run: 'exit' }, /ended before it accepted/]]) {
    await t.test(name, async tt => {
      const world = await createWorld(tt);
      world.update(state => { state.behaviour = behaviour; });
      const answer = await world.connect(world.addSession(), { waitMs: 20_000 }).call('start_session', inNewSession);
      assert.equal(answer.status, 'failed', JSON.stringify(answer));
      assert.match(answer.reason, reason);
      assert.deepEqual(sessionsOf(world), ['Main']);
      assert.equal(kills(world).length, 1);
    });
  }
});

test('a session that holds anything, or that the launch did not create, is never ended', { skip }, async t => {
  await t.test('a pane of the human in the created session', async tt => {
    const world = await createWorld(tt);
    const parent = world.connect(world.addSession());
    await parent.call('start_session', inNewSession);
    world.update(state => {
      const [pane] = state.blocks.filter(block => block.command);
      pane.screen = LIMIT;
      state.blocks.push({ block_id: 'block-human', session_id: pane.session_id, window_id: pane.window_id, label: 'mine' });
    });
    assert.match((await parent.call('start_session', again)).reason, /reached a usage limit/);
    assert.equal(sessionsOf(world).length, 2);
    assert.equal(kills(world).length, 0);
  });
  await t.test('a session that the pane was moved to', async tt => {
    const { world, parent, blockId } = await waiting(tt);
    world.update(state => { state.blocks.find(block => block.block_id === blockId).screen = LIMIT; });
    assert.match((await parent.call('start_session', again)).reason, /reached a usage limit/);
    assert.deepEqual(sessionsOf(world), ['Main', 'Elsewhere']);
    assert.equal(kills(world).length, 0);
  });
});
