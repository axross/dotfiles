// sessions that end before they accept, and panes and programs that are not as the launch expects them.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createWorld, named, newRequest, skip } from './fixtures/harness.mjs';

const LIMIT = "  You've hit your weekly limit - resets Friday";
const onClaude = newRequest({ agent: { mode: 'auto', complexity: 'high' } });
const BROKEN = 'Loading\n\n  cannot open the state file: disk full\n';

test('a session that ends before accepting is reported at once, with what its pane last showed', { skip }, async t => {
  for (const [name, behaviour] of [
    ['an error exit keeps the pane', { exits: { claude: 1 } }],
    ['a zero exit that keeps the pane', { exits: { claude: 0 } }],
    ['the pane goes with the program', { run: 'exit' }],
  ]) {
    await t.test(name, async tt => {
      const world = await createWorld(tt);
      world.update(state => { state.behaviour = { screen: BROKEN, ...behaviour }; });
      const answer = await world.connect(world.addSession(), { waitMs: 20_000 }).call('start_session', onClaude);
      assert.equal(answer.status, 'failed', JSON.stringify(answer));
      assert.match(answer.reason, /ended before/);
      assert.deepEqual(answer.pane_text_as_data, behaviour.run ? undefined : ['Loading', 'cannot open the state file: disk full']);
      assert.equal(answer.attempts.length, 1);
      assert.ok(existsSync(answer.worktree));
      assert.equal(answer.kept.length, 1, 'the pane is closed and the worktree is kept');
      assert.equal(world.launched().length, 0);
      assert.equal(world.read().log.filter(args => args[0] === 'run').length, 1);
    });
  }
});

test('an error printed before the program exited keeps its category and its fallback', { skip }, async t => {
  await t.test('a usage limit leads to the other provider', async tt => {
    const world = await createWorld(tt);
    world.update(state => { state.behaviour = { screens: { claude: LIMIT }, exits: { claude: 1 } }; });
    const answer = await world.connect(world.addSession()).call('start_session', onClaude);
    assert.equal(answer.status, 'unconfirmed', JSON.stringify(answer));
    assert.equal(answer.agent.host, 'codex');
    assert.deepEqual(answer.attempts.map(attempt => attempt.error), ['usage_limit']);
    assert.equal(world.launched().length, 1);
  });
  await t.test('a sign-in error says how to recover, and leaves nothing', async tt => {
    const world = await createWorld(tt);
    world.update(state => { state.behaviour = { screen: 'Please run /login to sign in', exits: { claude: 1 } }; });
    const answer = await world.connect(world.addSession()).call('start_session', newRequest({ agent: named('claude') }));
    assert.equal(answer.status, 'failed');
    assert.match(answer.recovery, /\/login/);
    assert.equal(answer.kept, undefined);
    assert.equal(world.launched().length, 0);
    assert.deepEqual(world.branches(), ['main']);
  });
});

test('a later check of an unconfirmed launch finds that its program ended', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  const waiting = await parent.call('start_session', onClaude);
  assert.equal(waiting.status, 'unconfirmed');
  const [pane] = world.launched();
  world.update(state => { state.blocks.find(block => block.block_id === pane.block_id).screen = BROKEN; });
  world.exit(pane.block_id);
  const answer = await parent.call('start_session', { request: { action: 'continue', launch_id: waiting.launch_id } });
  assert.equal(answer.status, 'failed', JSON.stringify(answer));
  assert.match(answer.reason, /ended before/);
  assert.equal(answer.pane_text_as_data.at(-1), 'cannot open the state file: disk full');
  assert.equal(world.launched().length, 0);
});

test('a pane in which another program runs by now is not closed', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  const waiting = await parent.call('start_session', onClaude);
  const [pane] = world.launched();
  world.update(state => {
    const block = state.blocks.find(entry => entry.block_id === pane.block_id);
    block.child = { pid: 99_999, name: 'zsh' };
    block.screen = LIMIT;
  });
  const answer = await parent.call('start_session', { request: { action: 'continue', launch_id: waiting.launch_id } });
  assert.equal(answer.status, 'failed');
  assert.match(answer.kept[0], /pane/);
  assert.equal(world.launched().length, 1);
});

test('a missing command of one host leads to the other provider', { skip }, async t => {
  const world = await createWorld(t);
  const { rm } = await import('node:fs/promises');
  await rm(join(world.stubs, 'claude'));
  const answer = await world.connect(world.addSession()).call('start_session', onClaude);
  assert.equal(answer.status, 'unconfirmed');
  assert.equal(answer.agent.host, 'codex');
  assert.equal(answer.attempts[0].error, 'missing_cli');
});

test('a pane that cannot be proven closed is kept with its worktree', { skip }, async t => {
  const world = await createWorld(t);
  world.update(state => { state.behaviour = { screen: LIMIT, close: 'ignore' }; });
  const answer = await world.connect(world.addSession()).call('start_session', onClaude);
  assert.equal(answer.status, 'failed');
  assert.equal(answer.kept.length, 2);
  assert.equal(world.launched().length, 1);
  assert.ok(existsSync(answer.worktree));
});
