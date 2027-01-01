import assert from 'node:assert/strict';
import { appendFileSync, existsSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createWorld, failAfter, named, newRequest, skip, LIMIT, onClaude, again, continuing, quoted } from './fixtures/harness.mjs';

async function start(t, screens, request = onClaude()) {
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
  const failed = await parent.call('start_session', continuing(answer.launch_id));
  assert.equal(failed.status, 'failed');
  assert.equal(failed.attempts.length, 2);
  assert.deepEqual(failed.pane_text_as_data, [LIMIT.trim()]);
  assert.equal(failed.kept, undefined);
  assert.equal(failed.worktree, undefined);
  assert.equal(world.launched().length, 0);
  assert.deepEqual(world.branches(), ['main']);
  assert.deepEqual(readdirSync(join(world.home, '.codex', 'worktrees')), []);
  // continuing again changes nothing.
  assert.deepEqual(await parent.call('start_session', again), failed);
});

test('a failed session lookup after close holds the fallback until cleanup resumes', { skip }, async t => {
  const world = await createWorld(t);
  world.update(state => { state.behaviour.screens = { claude: LIMIT }; });
  const rex = join(world.stubs, 'rex');
  const standIn = join(world.stubs, 'stand-in-rex');
  renameSync(rex, standIn);
  await world.script(rex, `
if [ "$1 $2" = "block close" ]; then touch closed; fi
if [ "$1 $2" = "session ls" ] && [ -f closed ]; then
  rm closed
  exit 1
fi
exec ${quoted(standIn)} "$@"
`);
  const parent = world.connect(world.addSession());
  const pending = await parent.call('start_session', onClaude({ placement: 'new_session' }));
  assert.equal(pending.status, 'unconfirmed');
  assert.match(pending.reason, /session could not be cleaned up/);
  const [record] = await world.records();
  assert.equal(record.stage, 'failing');
  const session = record.pane.created_session;
  assert.ok(world.read().sessions.some(entry => entry.session_id === session));
  assert.equal(world.launched().length, 0);
  assert.ok(existsSync(pending.worktree));
  assert.equal(world.read().log.filter(args => args[0] === 'new').length, 1);

  const resumed = await parent.call('start_session', continuing(pending.launch_id));
  assert.equal(resumed.agent.host, 'codex');
  assert.equal(resumed.attempts.length, 1);
  assert.equal(world.launched().length, 1);
  assert.equal(world.read().sessions.some(entry => entry.session_id === session), false);
  assert.deepEqual(world.read().log.filter(args => args[0] === 'kill'), [['kill', session]]);
});

test('an error of the provider that names no cause cleans up the launch and tries no other one', { skip }, async t => {
  const { world, answer } = await start(t, { claude: 'API Error: 500 {"type":"error"}' });
  assert.equal(answer.status, 'failed', JSON.stringify(answer));
  assert.deepEqual(answer.attempts.map(attempt => attempt.error), ['provider_error']);
  assert.equal(world.launched().length, 0);
  assert.equal(answer.worktree, undefined);
  assert.deepEqual(world.branches(), ['main']);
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
  const answer = await world.connect(world.addSession()).call('start_session', onClaude());
  assert.equal(answer.status, 'failed');
  assert.equal(world.launched().length, 0);
  assert.ok(existsSync(join(answer.worktree, 'changed.txt')));
  assert.deepEqual(world.branches().sort(), ['fix/retries', 'main']);
  assert.match(answer.kept[0], /fix\/retries/);
});

for (const stale of [false, true]) {
  test(stale ? 'a stale registration keeps staged work after a failed start' : 'a missing registration is reported after a failed start', { skip }, async t => {
    const world = await createWorld(t);
    world.update(state => { state.behaviour.screens = {}; });
    const parent = world.connect(world.addSession(), { waitMs: 0 });
    const pending = await parent.call('start_session', onClaude());
    assert.equal(pending.status, 'unconfirmed');
    if (stale) {
      writeFileSync(join(pending.worktree, 'README.md'), 'saved');
      world.git(pending.worktree, 'add', 'README.md');
      rmSync(pending.worktree, { recursive: true });
    } else world.git(world.repo, 'worktree', 'remove', '--', pending.worktree);
    world.update(state => { state.blocks.find(block => block.command).screen = LIMIT; });
    const failed = await parent.call('start_session', continuing(pending.launch_id));
    assert.equal(failed.status, 'failed');
    assert.match(failed.kept[0], stale ? /Keep the registration.*staged work/ : /registration is missing/);
    assert.equal(world.git(world.repo, 'worktree', 'list', '--porcelain').includes(pending.worktree), stale);
    assert.ok(world.branches().includes('fix/retries'));
  });
}

test('a file that git ignores is a change too: the worktree is kept, and the answer says why', { skip }, async t => {
  const world = await createWorld(t);
  appendFileSync(join(world.repo, '.git', 'info', 'exclude'), '.env\n');
  const failed = await failAfter(world, tree => writeFileSync(join(tree, '.env'), 'mine\n'));
  assert.equal(failed.status, 'failed', JSON.stringify(failed));
  assert.equal(failed.attempts.length, 1);
  assert.ok(existsSync(join(failed.worktree, '.env')));
  assert.match(failed.kept[0], /fix\/retries, because .*ignored files included/);
});

test('a worktree whose files were all deleted keeps what is staged in it', { skip }, async t => {
  const world = await createWorld(t);
  const failed = await failAfter(world, tree => {
    writeFileSync(join(tree, 'mine.txt'), 'mine\n');
    world.git(tree, 'add', 'mine.txt');
    for (const name of readdirSync(tree)) if (name !== '.git') rmSync(join(tree, name), { recursive: true });
  });
  assert.equal(failed.status, 'failed', JSON.stringify(failed));
  assert.match(failed.kept?.[0] ?? '', /fix\/retries, because something in it was added/);
  assert.equal(world.git(failed.worktree, 'diff', '--cached', '--name-only', '--diff-filter=A'), 'mine.txt');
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
    // at the left edge behind a notice mark, so that only the exclusions can leave these lines out.
    ['⚠ MCP server "docs" failed: authentication required\n\n  API error 529, retrying in 5s', false],
    ['  Claude\'s safeguards flagged this message.\n  Switched to Claude Opus 4.8 for this reply.', true],
  ]) {
    await t.test(screen.slice(0, 20), async tt => {
      const { world, answer } = await start(tt, { claude: screen });
      assert.equal(answer.status, 'unconfirmed');
      // a launch that failed and was tried on the other provider answers `unconfirmed` too.
      assert.equal(answer.attempts, undefined, JSON.stringify(answer.attempts));
      assert.equal(Boolean(answer.pane_text_as_data), notice);
      assert.equal(world.launched().length, 1);
    });
  }
});

test('a task or reply that holds the error phrases does not fail a launch, before or after it is accepted', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  const task = 'Find why users hit your usage limit reached and see the api error.';
  const screen = `❯ ${task}\n\n⏺ The log shows an api error: please run /login, you have hit your usage limit reached.`;
  world.update(state => { state.behaviour.screens = { claude: screen }; });
  const waiting = await parent.call('start_session', newRequest({ task, agent: named('claude') }));
  assert.equal(waiting.status, 'unconfirmed', JSON.stringify(waiting));
  const [pane] = world.launched();
  await world.connect(world.sessionIn(pane.block_id)).call('accept_assignment', { launch_id: waiting.launch_id });
  const answer = await parent.call('start_session', continuing(waiting.launch_id));
  assert.equal(answer.status, 'started', JSON.stringify(answer));
  assert.equal(answer.warning, undefined);
  assert.equal(world.launched().length, 1);
});

test('a notice of another model is a failed start before acceptance and a warning after it', { skip }, async t => {
  const notice = '  model rerouted to claude-haiku';
  const early = await start(t, { claude: notice }, newRequest({ agent: named('claude') }));
  assert.equal(early.answer.status, 'failed', JSON.stringify(early.answer));
  assert.deepEqual(early.answer.pane_text_as_data, [notice.trim()]);
  assert.equal(early.world.launched().length, 0);

  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  const waiting = await parent.call('start_session', onClaude());
  const [pane] = world.launched();
  await world.connect(world.sessionIn(pane.block_id)).call('accept_assignment', { launch_id: waiting.launch_id });
  world.update(state => { state.blocks.find(block => block.block_id === pane.block_id).screen = `${LIMIT}\n\n${notice}`; });
  const answer = await parent.call('start_session', continuing(waiting.launch_id));
  assert.equal(answer.status, 'started');
  assert.match(answer.warning, /tell the human/);
  assert.equal(world.launched().length, 1);
  assert.deepEqual(world.branches().sort(), ['fix/retries', 'main']);
});

test('an accepted session whose pane cannot be read is started with a warning', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession(), { waitMs: 20_000 });
  const { answer } = await world.startAndAccept(parent, newRequest({ agent: named('claude') }));
  assert.equal(answer.status, 'started', JSON.stringify(answer));
  world.update(state => { state.blocks = state.blocks.filter(block => !block.command); });
  const later = await parent.call('start_session', again);
  assert.equal(later.status, 'started', JSON.stringify(later));
  assert.match(later.warning ?? '', /could not be read, so it was not checked for errors/);
});

test('an untrusted mise configuration stops the launch, and the same launch continues once trusted', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  for (const mode of ['untrusted', 'fail']) {
    world.update(state => { state.mise = mode; });
    const answer = await parent.call('start_session', onClaude());
    assert.equal(answer.status, 'needs_human');
    assert.ok(existsSync(answer.worktree));
    assert.equal(world.launched().length, 0);
  }
  world.update(state => { state.mise = 'trusted'; });
  const answer = await parent.call('start_session', again);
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
