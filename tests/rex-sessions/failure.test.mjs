import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createWorld, named, newRequest, skip } from './fixtures/harness.mjs';

const LIMIT = "  You've hit your weekly limit - resets Friday";
const onClaude = newRequest({ agent: { mode: 'auto', complexity: 'high' } });

async function start(t, screens, request = onClaude) {
  const world = await createWorld(t);
  world.update(state => { state.behaviour.screens = screens; });
  const parent = world.connect(world.addSession());
  return { world, parent, answer: await parent.call('start_session', request) };
}

test('a usage limit cleans up the launch and tries the other provider once', { skip }, async t => {
  const { world, parent, answer } = await start(t, { claude: LIMIT });
  assert.equal(answer.status, 'unconfirmed');
  assert.equal(answer.agent.host, 'codex');
  assert.deepEqual(answer.attempts, [{ host: 'claude', model: 'claude-opus-5-6', effort: 'medium', error: 'usage_limit' }]);
  assert.equal(world.launched().length, 1);
  assert.equal(world.launched()[0].host, 'codex');
  assert.ok(!existsSync(join(world.repo, '.claude', 'worktrees', 'fix-retries')));
  assert.ok(!existsSync(join(world.repo, '.claude', 'worktrees', 'fix-retries.brief.md')));

  // the replacement fails the same way: nothing is left, and no third try is made.
  world.update(state => { state.blocks.find(block => block.command).screen = LIMIT; });
  const failed = await parent.call('start_session', { request: { action: 'continue', launch_id: answer.launch_id } });
  assert.equal(failed.status, 'failed');
  assert.equal(failed.attempts.length, 2);
  assert.deepEqual(failed.pane_text_as_data, [LIMIT.trim()]);
  assert.equal(failed.kept, undefined);
  assert.equal(failed.worktree, undefined);
  assert.equal(world.launched().length, 0);
  assert.deepEqual(world.branches(), ['main']);
  assert.deepEqual(readdirSync(join(world.home, '.codex', 'worktrees')), []);
  // continuing again changes nothing.
  assert.deepEqual(await parent.call('start_session', { request: { action: 'continue', request_key: 'key-1' } }), failed);
});

test('a named host is not replaced, and a sign-in failure carries the recovery step', { skip }, async t => {
  const { world, answer } = await start(t, { claude: 'Please run /login to sign in' }, newRequest({ agent: named('claude') }));
  assert.equal(answer.status, 'failed');
  assert.equal(answer.attempts.length, 1);
  assert.match(answer.recovery, /\/login/);
  assert.equal(world.launched().length, 0);
  assert.deepEqual(world.branches(), ['main']);
});

test('a worktree in which anything changed is kept, and nothing replaces it', { skip }, async t => {
  const world = await createWorld(t);
  world.update(state => { state.behaviour = { screen: LIMIT, change: true }; });
  const answer = await world.connect(world.addSession()).call('start_session', onClaude);
  assert.equal(answer.status, 'failed');
  assert.equal(world.launched().length, 0);
  assert.ok(existsSync(join(answer.worktree, 'changed.txt')));
  assert.deepEqual(world.branches().sort(), ['fix/retries', 'main']);
  assert.match(answer.kept[0], /fix\/retries/);
});

test('an existing branch survives the clean-up of its launch', { skip }, async t => {
  const world = await createWorld(t);
  world.git(world.repo, 'branch', 'existing');
  world.update(state => { state.behaviour.screen = 'API error: 500'; });
  const answer = await world.connect(world.addSession()).call('start_session',
    newRequest({ agent: named('claude'), workspace: { type: 'existing_branch', branch: 'existing' } }));
  assert.equal(answer.status, 'failed');
  assert.deepEqual(world.branches().sort(), ['existing', 'main']);
  assert.ok(!existsSync(join(world.repo, '.claude', 'worktrees', 'existing')));
});

test('integration errors, retried errors and a safety classifier\'s switch do not fail a launch', { skip }, async t => {
  for (const [screen, notice] of [
    ['  MCP server "docs" failed: authentication required\n\n  API error 529, retrying in 5s', false],
    ['  Claude\'s safeguards flagged this message.\n  Switched to Claude Opus 4.8 for this reply.', true],
  ]) {
    await t.test(screen.slice(0, 20), async tt => {
      const { world, answer } = await start(tt, { claude: screen });
      assert.equal(answer.status, 'unconfirmed');
      assert.equal(Boolean(answer.pane_text_as_data), notice);
      assert.equal(world.launched().length, 1);
    });
  }
});

test('a task or reply that holds the error phrases does not fail a launch that was accepted', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession(), { waitMs: 20_000 });
  const task = 'Find why users hit your usage limit reached and see the api error.';
  const pending = parent.call('start_session', newRequest({ task, agent: named('claude') }));
  const pane = await world.until(() => world.launched()[0], 'a pane');
  const child = world.connect(world.sessionIn(pane.block_id));
  await child.call('accept_assignment', { launch_id: world.launchIdOf(pane) });
  world.update(state => { state.blocks.find(block => block.block_id === pane.block_id).screen = `  ${task}`; });
  const answer = await pending;
  assert.equal(answer.status, 'started');
  assert.equal(world.launched().length, 1);
});

test('a notice of another model is a failed start before acceptance and a warning after it', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  const waiting = await parent.call('start_session', onClaude);
  const [pane] = world.launched();
  await world.connect(world.sessionIn(pane.block_id)).call('accept_assignment', { launch_id: waiting.launch_id });
  world.update(state => { state.blocks.find(block => block.block_id === pane.block_id).screen = `${LIMIT}\n\n  model rerouted to claude-haiku`; });
  const answer = await parent.call('start_session', { request: { action: 'continue', launch_id: waiting.launch_id } });
  assert.equal(answer.status, 'started');
  assert.match(answer.warning, /tell the human/);
  assert.equal(world.launched().length, 1);
  assert.deepEqual(world.branches().sort(), ['fix/retries', 'main']);
});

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

test('an untrusted mise configuration stops the launch, and the same launch continues once trusted', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  for (const mode of ['untrusted', 'fail']) {
    world.update(state => { state.mise = mode; });
    const answer = await parent.call('start_session', onClaude);
    assert.equal(answer.status, 'needs_human');
    assert.ok(existsSync(answer.worktree));
    assert.equal(world.launched().length, 0);
  }
  world.update(state => { state.mise = 'trusted'; });
  const answer = await parent.call('start_session', { request: { action: 'continue', request_key: 'key-1' } });
  assert.equal(answer.status, 'unconfirmed');
  assert.equal(world.launched().length, 1);
  assert.equal((await world.records()).length, 1);
  assert.equal((await parent.call('list_sessions', {})).children[0].state, 'unconfirmed');
});

test('what a session says and reads before it accepts does not fail its launch', { skip }, async t => {
  const screen = '⏺ Bash(treemd --version)\n  ⎿  treemd: command not found, not logged in\n\n⏺ The treemd tool is not available here.';
  const { world, answer } = await start(t, { claude: screen }, newRequest({ agent: named('claude') }));
  assert.equal(answer.status, 'unconfirmed', JSON.stringify(answer));
  assert.equal(world.launched().length, 1);
});

test('a branch that is named like a word of an error does not hide the error', { skip }, async t => {
  const request = newRequest({ agent: named('claude'), workspace: { type: 'new_branch', branch: 'limit' } });
  const { world, answer } = await start(t, { claude: LIMIT }, request);
  assert.equal(answer.status, 'failed', JSON.stringify(answer));
  assert.deepEqual(answer.attempts.map(attempt => attempt.error), ['usage_limit']);
  assert.equal(world.launched().length, 0);
});

test('a sign-in failure keeps its recovery step after the other provider was tried', { skip }, async t => {
  const { answer } = await start(t, { claude: 'Please run /login to sign in' });
  assert.equal(answer.agent.host, 'codex', JSON.stringify(answer));
  assert.match(answer.attempts[0].recovery, /\/login/);
});
